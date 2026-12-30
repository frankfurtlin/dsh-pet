/**
 * dsh-pet — 上传配额 / 限流 / 索引并发锁回归测试（纯 Node，无浏览器、无 DSH、无网络）。
 *
 * 覆盖：
 *   · createRateLimiter 的滑窗、拒绝不占额度、key 数上界；
 *   · skins 的数量/总字节配额、失败不落半截文件、删除后恢复；
 *   · index.json.lock 的过期回收与等待持锁方释放；
 *   · 多进程并发 saveSkin 不丢条目、不共用 .tmp；
 *   · handleRequest 的 429（限流 + Retry-After）、413（配额）、按 peer 分桶与正常上传。
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

import { createRateLimiter } from '../lib/rate-limit.mjs'
import {
  DEFAULT_MAX_SKINS,
  DEFAULT_MAX_TOTAL_BYTES,
  MAX_SKIN_BYTES,
  SkinError,
  listSkins,
  removeSkin,
  saveSkin,
} from '../lib/skins.mjs'
import { handleRequest } from '../lib/index.js'

function tempDir(t, prefix = 'pet-limits-') {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

/** 只带合法 IHDR 头的 1536×2288 PNG（8 列 × 11 行），共 33 字节。 */
function pngSheet() {
  const buffer = Buffer.alloc(33)
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buffer, 0)
  buffer.writeUInt32BE(13, 8)
  buffer.write('IHDR', 12, 'ascii')
  buffer.writeUInt32BE(1536, 16)
  buffer.writeUInt32BE(2288, 20)
  buffer[24] = 8
  buffer[25] = 6
  return buffer
}

function isSkinError(code) {
  return (error) => error instanceof SkinError && error.code === code
}

function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
}

function waitForFile(file, timeoutMs = 5000) {
  const until = Date.now() + timeoutMs
  while (!existsSync(file)) {
    if (Date.now() > until) throw new Error(`timed out waiting for ${file}`)
    sleepSync(10)
  }
}

// ---------------------------------------------------------------- rate limiter

test('rate limiter：滑窗内限次、被拒调用不占额度、窗口过后恢复', () => {
  let clock = 1_000
  const limiter = createRateLimiter({ windowMs: 1_000, max: 2, now: () => clock })

  assert.deepEqual(limiter.check('a'), { allowed: true, retryAfterMs: 0, remaining: 1 })
  clock += 100
  assert.deepEqual(limiter.check('a'), { allowed: true, retryAfterMs: 0, remaining: 0 })
  const denied = limiter.check('a')
  assert.equal(denied.allowed, false)
  assert.ok(denied.retryAfterMs > 0 && denied.retryAfterMs <= 1_000)

  // 第一条在 t=1000 过期（cutoff=1000 不保留），剩 t=1100 一条；被拒那次没有占额度
  clock += 900
  assert.equal(limiter.check('a').allowed, true)
  assert.equal(limiter.check('b').allowed, true, '不同 key 互不影响')
})

test('rate limiter：key 数量有上界，满了淘汰最早的 key', () => {
  const limiter = createRateLimiter({ windowMs: 60_000, max: 1, maxKeys: 3, now: () => 0 })
  for (const key of ['a', 'b', 'c']) assert.equal(limiter.check(key).allowed, true)
  assert.equal(limiter.size, 3)

  assert.equal(limiter.check('d').allowed, true)
  assert.equal(limiter.size, 3)
  assert.equal(limiter.check('a').allowed, true, '最早的 key 已被淘汰，可以重新计数')
  assert.equal(limiter.size, 3)
})

// ---------------------------------------------------------------- skins 配额

test('skins：数量配额拦截超额上传，失败不留文件与锁，删除后恢复', (t) => {
  const root = tempDir(t)
  const data = pngSheet()

  const first = saveSkin(root, { data, label: '一号', maxSkins: 1 })
  assert.throws(
    () => saveSkin(root, { data, label: '二号', maxSkins: 1 }),
    isSkinError('QUOTA'),
  )
  assert.deepEqual(listSkins(root).map((skin) => skin.id), [first.id])
  assert.equal(existsSync(join(root, 'index.json.lock')), false, '配额失败后锁必须释放')
  assert.equal(
    readdirSync(root).filter((name) => name.startsWith('skin-')).length,
    1,
    '配额失败不能留下孤儿图集',
  )

  assert.equal(removeSkin(root, first.id), true)
  const second = saveSkin(root, { data, label: '二号', maxSkins: 1 })
  assert.deepEqual(listSkins(root).map((skin) => skin.id), [second.id])

  assert.throws(() => saveSkin(root, { data, maxSkins: 0 }), isSkinError('QUOTA'))
})

test('skins：总字节配额按真实文件占用计算，悬空索引条目不占配额', (t) => {
  const root = tempDir(t)
  const data = pngSheet()
  assert.equal(data.length, 33)

  assert.throws(
    () => saveSkin(root, { data, maxTotalBytes: 30 }),
    isSkinError('QUOTA'),
  )
  const first = saveSkin(root, { data, maxTotalBytes: 60 })
  assert.throws(
    () => saveSkin(root, { data, maxTotalBytes: 60 }),
    isSkinError('QUOTA'),
    '33 + 33 > 60',
  )

  // 手工把索引写成悬空条目：不应算进数量/字节配额
  const index = JSON.parse(readFileSync(join(root, 'index.json'), 'utf8'))
  index.skins.push({
    id: 'skin-deadbeef',
    label: '幽灵',
    mime: 'image/png',
    width: 1536,
    height: 2288,
    cols: 8,
    rows: 11,
    version: 'v2',
    bytes: 999_999,
    createdAt: 1,
  })
  writeFileSync(join(root, 'index.json'), JSON.stringify(index))

  const second = saveSkin(root, { data, maxTotalBytes: 66 })
  assert.deepEqual(
    listSkins(root).map((skin) => skin.id).sort(),
    [first.id, second.id].sort(),
  )

  assert.ok(DEFAULT_MAX_SKINS >= 1)
  assert.ok(DEFAULT_MAX_TOTAL_BYTES >= MAX_SKIN_BYTES)
})

// ---------------------------------------------------------------- 索引锁

test('skins：过期的 index.json.lock 会被回收，不阻塞后续写入', (t) => {
  const root = tempDir(t)
  const lock = join(root, 'index.json.lock')
  writeFileSync(lock, '999999\n')
  const old = (Date.now() - 60_000) / 1000
  utimesSync(lock, old, old)

  const meta = saveSkin(root, { data: pngSheet(), label: '过期锁' })
  assert.deepEqual(listSkins(root).map((skin) => skin.id), [meta.id])
  assert.equal(existsSync(lock), false)
})

test('skins：写入会等待其它进程释放 index.json.lock', async (t) => {
  const root = tempDir(t)
  const ready = join(root, 'lock-ready')
  const holder = spawn(
    process.execPath,
    [
      '-e',
      `
      const fs = require('node:fs');
      const path = require('node:path');
      const root = process.argv[1];
      fs.writeFileSync(path.join(root, 'index.json.lock'), String(process.pid), { flag: 'wx' });
      fs.writeFileSync(path.join(root, 'lock-ready'), '1');
      setTimeout(() => { try { fs.unlinkSync(path.join(root, 'index.json.lock')); } catch {} }, 400);
      `,
      root,
    ],
    { stdio: 'ignore' },
  )
  t.after(() => holder.kill('SIGKILL'))
  waitForFile(ready)

  const startedAt = Date.now()
  const meta = saveSkin(root, { data: pngSheet(), label: '等待锁' })
  const elapsed = Date.now() - startedAt
  assert.ok(elapsed >= 250, `应当等持锁方释放（实际 ${elapsed}ms）`)
  assert.deepEqual(listSkins(root).map((skin) => skin.id), [meta.id])
  assert.equal(existsSync(join(root, 'index.json.lock')), false)

  const exitCode = await new Promise((resolve) => holder.on('exit', resolve))
  assert.equal(exitCode, 0)
})

test('skins：多进程并发上传不丢条目、不共用临时文件', async (t) => {
  const root = tempDir(t, 'pet-skins-workers-')
  const moduleUrl = new URL('../lib/skins.mjs', import.meta.url).href
  const worker = `
    import { saveSkin } from ${JSON.stringify(moduleUrl)};
    const b = Buffer.alloc(33);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
    b.writeUInt32BE(13, 8);
    b.write('IHDR', 12, 'ascii');
    b.writeUInt32BE(1536, 16);
    b.writeUInt32BE(2288, 20);
    b[24] = 8;
    b[25] = 6;
    saveSkin(process.argv[1], { data: b, label: process.argv[2], maxSkins: 64 });
  `
  const workers = Array.from({ length: 10 }, (_, index) =>
    new Promise((resolve, reject) => {
      const child = spawn(
        process.execPath,
        ['--input-type=module', '-e', worker, root, `并发-${index}`],
        { stdio: ['ignore', 'ignore', 'pipe'] },
      )
      let stderr = ''
      child.stderr.on('data', (chunk) => {
        stderr += chunk
      })
      child.on('error', reject)
      child.on('exit', (code) => {
        if (code === 0) resolve()
        else reject(new Error(`worker ${index} exit ${code}: ${stderr}`))
      })
    }),
  )
  await Promise.all(workers)

  const skins = listSkins(root)
  assert.equal(skins.length, 10)
  assert.equal(new Set(skins.map((skin) => skin.id)).size, 10)
  assert.equal(existsSync(join(root, 'index.json.lock')), false)
  const names = readdirSync(root)
  assert.equal(names.filter((name) => name.endsWith('.tmp')).length, 0)
  assert.equal(names.filter((name) => name.startsWith('skin-')).length, 10)
})

// ---------------------------------------------------------------- HTTP 路由

function fakeCtx(peerId) {
  return {
    get(name, fallback) {
      if (name === 'connection') return { isTrustedRequest: () => true }
      if (name === 'connection:authentication') return { authenticate: () => ({ peer: { id: peerId } }) }
      return fallback
    },
  }
}

function fakeReq({ method = 'GET', url = '/pet/skins', body = null, headers = {} } = {}) {
  return {
    method,
    url,
    headers,
    socket: { remoteAddress: '127.0.0.1' },
    async *[Symbol.asyncIterator]() {
      if (body !== null) yield Buffer.isBuffer(body) ? body : Buffer.from(body)
    },
  }
}

function fakeRes() {
  return {
    statusCode: 200,
    headers: {},
    body: '',
    setHeader(name, value) {
      this.headers[String(name).toLowerCase()] = String(value)
    },
    end(chunk) {
      this.body = chunk === undefined ? '' : String(chunk)
    },
  }
}

function makeDeps(root, { peerId = 'peer-a', limiter, quota } = {}) {
  return {
    ctx: fakeCtx(peerId),
    live: { snapshot: () => ({ ok: true }) },
    diary: {},
    skinsDir: root,
    uploadLimiter: limiter ?? createRateLimiter({ windowMs: 60_000, max: 100 }),
    skinQuota: quota ?? { maxSkins: 10, maxTotalBytes: 10 * 1024 * 1024 },
  }
}

test('HTTP /pet/skins：配额返回 413、限流返回 429 + Retry-After，按 peer 分桶', async (t) => {
  const root = tempDir(t)
  const limiter = createRateLimiter({ windowMs: 60_000, max: 2 })
  const quota = { maxSkins: 1, maxTotalBytes: 1024 * 1024 }
  // 限流 key 从 ctx 的认证结果取，所以每次请求的 ctx 决定分桶
  const spellReq = (label) =>
    fakeReq({ method: 'POST', body: pngSheet(), headers: { 'x-pet-label': label } })

  const ctxA = fakeCtx('peer-a')
  const depsA = { ...makeDeps(root, { limiter, quota }), ctx: ctxA }

  const first = fakeRes()
  await handleRequest(spellReq('peer-a'), first, depsA)
  assert.equal(first.statusCode, 200)
  const firstBody = JSON.parse(first.body)
  assert.equal(firstBody.ok, true)
  assert.equal(firstBody.skins.length, 1)

  // 第二次：允许（第 2 次额度），但数量配额已满 → 413 QUOTA
  const second = fakeRes()
  await handleRequest(spellReq('peer-a'), second, depsA)
  assert.equal(second.statusCode, 413)
  assert.equal(JSON.parse(second.body).error, 'QUOTA')

  // 第三次：限流先于读 body / 配额检查 → 429 RATE_LIMITED
  const third = fakeRes()
  await handleRequest(spellReq('peer-a'), third, depsA)
  assert.equal(third.statusCode, 429)
  assert.equal(JSON.parse(third.body).error, 'RATE_LIMITED')
  assert.ok(Number(third.headers['retry-after']) >= 1)

  // 另一个 peer 有独立桶：删掉旧图集释放配额后可正常上传
  const removed = fakeRes()
  await handleRequest(
    fakeReq({ method: 'DELETE', url: `/pet/skins?id=${firstBody.skin.id}` }),
    removed,
    depsA,
  )
  assert.equal(removed.statusCode, 200)

  const other = fakeRes()
  await handleRequest(spellReq('peer-b'), other, {
    ...makeDeps(root, { limiter, quota }),
    ctx: fakeCtx('peer-b'),
  })
  assert.equal(other.statusCode, 200)
  assert.equal(JSON.parse(other.body).skins.length, 1)
})

test('HTTP /pet/skins：并发上传（同进程）条目全部保留', async (t) => {
  const root = tempDir(t)
  const limiter = createRateLimiter({ windowMs: 60_000, max: 100 })
  const deps = makeDeps(root, { limiter, quota: { maxSkins: 64, maxTotalBytes: 1024 * 1024 } })
  const responses = await Promise.all(
    Array.from({ length: 6 }, async (_, index) => {
      const res = fakeRes()
      await handleRequest(
        fakeReq({ method: 'POST', body: pngSheet(), headers: { 'x-pet-label': `并发-${index}` } }),
        res,
        deps,
      )
      return res
    }),
  )
  for (const res of responses) assert.equal(res.statusCode, 200)
  const skins = listSkins(root)
  assert.equal(skins.length, 6)
  assert.equal(new Set(skins.map((skin) => skin.id)).size, 6)
  assert.equal(existsSync(join(root, 'index.json.lock')), false)
})
