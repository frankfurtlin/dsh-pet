/**
 * asset-queue.py 的回归测试：队列表里「一件装扮压成一行区间」时，
 * mark 必须只标记那一条，并把区间行拆成逐状态的行。
 *
 * 2026-12-15 实测踩到：`| 7–12 | beret | idle…focus | todo |` 六条共用一格状态，
 * 标记 beret:idle 会把整行（六条）一起打成 done，剩余条数凭空少 5 条。
 */

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = join(HERE, '..')

const OUTFIT_DOC = `# 装扮素材队列

| # | 装扮 | 状态 | status |
|---|---|---|---|
| 1 | scarf | idle | **done (2026-12-13)** |
| 2 | scarf | thinking | todo |
| 7–12 | beret | idle…focus | todo |
`

const OUTFIT_ACTION_DOC = `# 装扮动作素材队列

| # | 装扮 | 动作 | status | 备注 |
|---|---|---|---|---|
| 1 | scarf | dumpling | todo |  |
| 2 | scarf | hop | todo |  |
`

const STATE_DOC = `# 状态视频进度

## 状态素材

| 优先级 | 状态 | 素材 | 来源 | status | 备注 |
|---|---|---|---|---|---|
| 1 | \`idle\` | \`assets/state-idle.webm\` | 即梦 | done | — |
`

function makeRepo({ withActions = false } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'dsh-pet-queue-'))
  writeFileSync(join(root, 'package.json'), '{"name":"tmp"}\n')
  mkdirSync(join(root, 'docs'))
  mkdirSync(join(root, 'scripts'))
  writeFileSync(join(root, 'docs/outfit-video-queue.md'), OUTFIT_DOC)
  writeFileSync(join(root, 'docs/state-video-progress.md'), STATE_DOC)
  if (withActions) writeFileSync(join(root, 'docs/outfit-action-queue.md'), OUTFIT_ACTION_DOC)
  cpSync(join(REPO, 'scripts/asset-queue.py'), join(root, 'scripts/asset-queue.py'))
  return root
}

function run(root, args) {
  return execFileSync('python3', [join(root, 'scripts/asset-queue.py'), ...args], { encoding: 'utf8' })
}

test('真实队列：花环/领结/披风已移出，只剩 6 件装扮 × 6 状态', () => {
  const items = JSON.parse(execFileSync('python3', [join(REPO, 'scripts/asset-queue.py'), 'list', '--json'], { encoding: 'utf8' }))
  const outfits = items.filter((item) => item.kind === 'outfit')
  assert.deepEqual(
    [...new Set(outfits.map((item) => item.outfit))].sort(),
    ['backpack', 'beret', 'glasses', 'headphones', 'santa', 'scarf'],
  )
  assert.equal(outfits.length, 36, '6 件装扮 × 6 个状态')
  for (const retired of ['flower', 'bowtie', 'cape']) {
    assert.ok(!items.some((item) => item.outfit === retired), `${retired} 不应再在队列里`)
  }
})

test('mark 区间行里的第一条：只拆出逐状态行，其余状态仍是 todo', () => {
  const root = makeRepo()
  try {
    run(root, ['mark', 'outfit:beret:idle', '--status', 'done', '--note', 'test-note'])
    const text = readFileSync(join(root, 'docs/outfit-video-queue.md'), 'utf8')
    assert.ok(!text.includes('7–12'), '区间行应被拆掉')
    const rows = text.split('\n').filter((line) => line.startsWith('| 7 ') || /^\| (8|9|10|11|12) /.test(line))
    assert.equal(rows.length, 6, '应拆成 6 行')
    assert.match(rows[0], /\*\*done/, '第 7 行是 done')
    assert.match(rows[0], /test-note/, '备注写进状态格')
    for (const row of rows.slice(1)) {
      assert.match(row, /todo/, '其余 5 个状态仍是 todo')
      assert.ok(!row.includes('done'), '不能把别的状态也标成 done')
    }
    const next = JSON.parse(run(root, ['next', '--json']))
    assert.equal(next.id, 'outfit:scarf:thinking', '优先级更靠前的 scarf:thinking 仍是下一条')
    assert.equal(next.remaining, 6, '剩 1 条 scarf thinking + 5 条 beret 未做')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('mark 区间行最后一条：前面的是 todo，只有目标行是 done', () => {
  const root = makeRepo()
  try {
    run(root, ['mark', 'outfit:beret:focus', '--status', 'done'])
    const text = readFileSync(join(root, 'docs/outfit-video-queue.md'), 'utf8')
    const rows = text.split('\n').filter((line) => /^\| (8|9|10|11|12) /.test(line))
    assert.equal(rows.length, 5, '区间拆出 8..12 五行（7 不在拆分范围内时按原区间起止）')
    // 显式拆整段：idle 仍按原状态 todo，只有 focus 是 done
    const all = text.split('\n').filter((line) => /^\| (7|8|9|10|11|12) /.test(line))
    assert.equal(all.length, 6)
    assert.match(all[5], /done/)
    for (const row of all.slice(0, 5)) assert.match(row, /todo/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('next --skip-blocked：跳过 blocked 条目继续本轮，全部 blocked 时返回 exhausted 而非 done', () => {
  const root = makeRepo()
  try {
    run(root, ['mark', 'outfit:scarf:thinking', '--status', 'blocked', '--note', 'quota'])
    const normal = JSON.parse(run(root, ['next', '--json']))
    assert.equal(normal.id, 'outfit:scarf:thinking')
    assert.equal(normal.status, 'blocked')
    const skipped = JSON.parse(run(root, ['next', '--skip-blocked', '--json']))
    assert.equal(skipped.id, 'outfit:beret:idle')
    assert.equal(skipped.done, false)
    assert.equal(skipped.blocked, 1)
    for (const state of ['idle', 'thinking', 'sleep', 'alert', 'celebrate', 'focus']) {
      run(root, ['mark', `outfit:beret:${state}`, '--status', 'blocked'])
    }
    const exhausted = JSON.parse(run(root, ['next', '--skip-blocked', '--json']))
    assert.equal(exhausted.done, false)
    assert.equal(exhausted.exhausted, true)
    assert.equal(exhausted.remaining, 7)
    assert.equal(exhausted.blocked, 7)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('pending：next 先复查 pending，--skip-pending 继续本轮别的；pending 不算 blocked', () => {
  const root = makeRepo()
  try {
    run(root, ['mark', 'outfit:beret:focus', '--status', 'pending', '--note', 'workspace=test 等出片'])
    const first = JSON.parse(run(root, ['next', '--json']))
    assert.equal(first.id, 'outfit:beret:focus', 'pending 优先于更靠前的 todo')
    assert.equal(first.status, 'pending')
    assert.equal(first.pending, 1)
    assert.equal(first.blocked, 0)
    const skipped = JSON.parse(run(root, ['next', '--skip-pending', '--json']))
    assert.equal(skipped.id, 'outfit:scarf:thinking', '跳过 pending 后回到正常优先级')
    const skipBlocked = JSON.parse(run(root, ['next', '--skip-blocked', '--json']))
    assert.equal(skipBlocked.id, 'outfit:beret:focus', '--skip-blocked 不跳过 pending')
    for (const id of [
      'outfit:scarf:thinking',
      'outfit:beret:idle', 'outfit:beret:thinking', 'outfit:beret:sleep',
      'outfit:beret:alert', 'outfit:beret:celebrate',
    ]) {
      run(root, ['mark', id, '--status', 'blocked'])
    }
    const exhausted = JSON.parse(run(root, ['next', '--skip-blocked', '--skip-pending', '--json']))
    assert.equal(exhausted.exhausted, true)
    assert.equal(exhausted.blocked, 6)
    assert.equal(exhausted.pending, 1)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('真实队列：装扮动作 6 件 × 14 动作 = 84 条，默认围巾先出', () => {
  const items = JSON.parse(execFileSync('python3', [join(REPO, 'scripts/asset-queue.py'), 'list', '--json'], { encoding: 'utf8' }))
  const actions = items.filter((item) => item.kind === 'outfit-action')
  assert.equal(actions.length, 84, '6 件装扮 × 14 个动作')
  assert.deepEqual(
    [...new Set(actions.map((item) => item.outfit))].sort(),
    ['backpack', 'beret', 'glasses', 'headphones', 'santa', 'scarf'],
  )
  assert.equal(new Set(actions.map((item) => item.action)).size, 14)
  assert.deepEqual(actions.slice(0, 3).map((item) => item.id), [
    'outfit-action:scarf:dumpling',
    'outfit-action:scarf:hop',
    'outfit-action:scarf:spin',
  ], '先默认装扮，再吃饺子/空闲自演动作')
  assert.ok(actions.every((item) => item.priority >= 201), '装扮动作排在状态/装扮状态之后')
})

test('mark outfit-action：只改目标行，备注追加到最后一格', () => {
  const root = makeRepo({ withActions: true })
  try {
    run(root, ['mark', 'outfit-action:scarf:dumpling', '--status', 'pending', '--note', 'workspace=test'])
    const text = readFileSync(join(root, 'docs/outfit-action-queue.md'), 'utf8')
    const dumpling = text.split('\n').find((line) => line.includes('| scarf | dumpling |'))
    const hop = text.split('\n').find((line) => line.includes('| scarf | hop |'))
    assert.match(dumpling, /\*\*pending\*\*/)
    assert.match(dumpling, /workspace=test/)
    assert.match(hop, /\| todo \|/, '不能顺手把 hop 也改掉')
    const next = JSON.parse(run(root, ['next', '--json']))
    assert.equal(next.id, 'outfit-action:scarf:dumpling', 'pending 的装扮动作优先复查')
    assert.equal(next.pending, 1)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
