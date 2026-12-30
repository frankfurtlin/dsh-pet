/**
 * dsh-pet — `/pet/*` 鉴权闸门（`lib/index.js` 的 `framed()`）回归测试。
 *
 * 只构造 fake ctx/req，不启动 DSH、HTTP 服务、浏览器或外部进程；覆盖：
 *   · DSH <=0.3 的 requestRejection 旧路径与 0.4+ 的 isTrustedRequest +
 *     connection:authentication.authenticate 新路径；
 *   · 信任判定严格 true、认证结果形状、每请求惰性读服务；
 *   · 缺服务、缺方法、抛错与异常返回值全部 fail-closed。
 *
 * `framed()` 只返 boolean：true 放行，false 由 handleRequest 统一映射为 403；
 * 因此 401/503 等拒绝状态在布尔接口里都表现为 false。
 */

import test from 'node:test'
import assert from 'node:assert/strict'

import { framed } from '../lib/index.js'

const REQ = { url: '/pet/status', method: 'GET', headers: {} }

function fakeCtx({ connection, auth } = {}) {
  const reads = []
  return {
    reads,
    get(name, fallback) {
      reads.push(name)
      if (name === 'connection') return connection === undefined ? fallback : connection
      if (name === 'connection:authentication') return auth === undefined ? fallback : auth
      return fallback
    },
  }
}

test('0.3：requestRejection 返回 401/403 时拒绝，返回 undefined 时放行', () => {
  for (const rejection of [401, 403]) {
    const ctx = fakeCtx({ connection: { requestRejection: () => rejection } })
    assert.equal(framed(ctx, REQ), false, `rejection ${rejection} 必须拒绝`)
  }
  const ctx = fakeCtx({ connection: { requestRejection: () => undefined } })
  assert.equal(framed(ctx, REQ), true)
})

test('0.3：requestRejection 抛错时拒绝', () => {
  const ctx = fakeCtx({
    connection: {
      requestRejection: () => {
        throw new Error('boom')
      },
    },
  })
  assert.equal(framed(ctx, REQ), false)
})

test('0.3 路径优先：存在 requestRejection 时不看 isTrustedRequest / authenticate', () => {
  let trustedCalls = 0
  const ctx = fakeCtx({
    connection: {
      requestRejection: () => undefined,
      isTrustedRequest: () => {
        trustedCalls += 1
        return false
      },
    },
    auth: { authenticate: () => ({ rejection: 401 }) },
  })
  assert.equal(framed(ctx, REQ), true)
  assert.equal(trustedCalls, 0)
  assert.deepEqual(ctx.reads, ['connection'])
})

test('0.4：可信且 authenticate 返回 { peer } 时放行', () => {
  const ctx = fakeCtx({
    connection: { isTrustedRequest: () => true },
    auth: { authenticate: () => ({ peer: { id: 'p1' } }) },
  })
  assert.equal(framed(ctx, REQ), true)
})

test('0.4：isTrustedRequest 非严格 true 都拒绝，且不读 auth 服务', () => {
  for (const value of [false, undefined, null, 0, 1, 'true', {}]) {
    let authReads = 0
    const base = fakeCtx({
      connection: { isTrustedRequest: () => value },
      auth: { authenticate: () => ({ peer: { id: 'p1' } }) },
    })
    const ctx = {
      get(name, fallback) {
        if (name === 'connection:authentication') authReads += 1
        return base.get(name, fallback)
      },
    }
    assert.equal(framed(ctx, REQ), false, `isTrustedRequest() = ${String(value)} 必须拒绝`)
    assert.equal(authReads, 0)
  }
})

test('0.4：缺 isTrustedRequest 时拒绝，不再用 connection.admit 当版本标记', () => {
  let admitCalls = 0
  const ctx = fakeCtx({
    connection: {
      admit: () => {
        admitCalls += 1
        return true
      },
    },
    auth: { authenticate: () => ({ peer: { id: 'p1' } }) },
  })
  assert.equal(framed(ctx, REQ), false)
  assert.equal(admitCalls, 0)
  assert.deepEqual(ctx.reads, ['connection'])
})

test('0.4：缺 connection / 缺 authenticate() 都拒绝', () => {
  assert.equal(framed(fakeCtx(), REQ), false)
  assert.equal(framed(fakeCtx({ connection: { isTrustedRequest: () => true } }), REQ), false)
  assert.equal(
    framed(fakeCtx({ connection: { isTrustedRequest: () => true }, auth: { authenticate: 'nope' } }), REQ),
    false
  )
  assert.equal(
    framed(fakeCtx({ connection: { isTrustedRequest: () => true }, auth: {} }), REQ),
    false
  )
})

test('0.4：isTrustedRequest / authenticate 抛错时拒绝', () => {
  const trustedThrows = fakeCtx({
    connection: {
      isTrustedRequest: () => {
        throw new Error('trust boom')
      },
    },
  })
  assert.equal(framed(trustedThrows, REQ), false)

  const authThrows = fakeCtx({
    connection: { isTrustedRequest: () => true },
    auth: {
      authenticate: () => {
        throw new Error('auth boom')
      },
    },
  })
  assert.equal(framed(authThrows, REQ), false)

  const getThrows = {
    get() {
      throw new Error('service boom')
    },
  }
  assert.equal(framed(getThrows, REQ), false)
})

test('0.4：authenticate 的拒绝/放行形状严格判定', () => {
  const allow = [{ peer: { id: 'p1' } }, { peer: null }]
  for (const admission of allow) {
    const ctx = fakeCtx({
      connection: { isTrustedRequest: () => true },
      auth: { authenticate: () => admission },
    })
    assert.equal(framed(ctx, REQ), true, `应放行：${JSON.stringify(admission)}`)
  }

  const deny = [
    undefined,
    null,
    {},
    'peer',
    42,
    true,
    Promise.resolve({ peer: { id: 'p1' } }),
    { rejection: 401 },
    { rejection: 403 },
    { rejection: 503 },
    { rejection: '401' },
    { rejection: null },
    { peer: { id: 'p1' }, rejection: 401 },
  ]
  for (const admission of deny) {
    const ctx = fakeCtx({
      connection: { isTrustedRequest: () => true },
      auth: { authenticate: () => admission },
    })
    const label = admission instanceof Promise ? 'Promise' : JSON.stringify(admission)
    assert.equal(framed(ctx, REQ), false, `应拒绝：${label}`)
  }
})

test('0.4：connection:authentication 每请求惰性读取（服务晚启动也能放行）', () => {
  let auth
  const reads = []
  const ctx = {
    get(name, fallback) {
      reads.push(name)
      if (name === 'connection') return { isTrustedRequest: () => true }
      if (name === 'connection:authentication') return auth === undefined ? fallback : auth
      return fallback
    },
  }

  assert.equal(framed(ctx, REQ), false)
  auth = { authenticate: () => ({ peer: { id: 'p1' } }) }
  assert.equal(framed(ctx, REQ), true)
  assert.deepEqual(reads, ['connection', 'connection:authentication', 'connection', 'connection:authentication'])
})
