/**
 * asset-qc 回归：
 * - `--kind scene`（2026-12-26 用户确认的 fireworks 场景片）：角色比常规小一档（~230px），
 *   QC 必须按最大连通主体测量，不能被满屏烟花撑大 bbox；高度/宽高比/帧间差都只看角色。
 * - `--kind action`：普通单主体动作片仍按整幅前景/角色高度量，不受 scene 分支影响。
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..')

function qc(args) {
  return JSON.parse(
    execFileSync('python3', [join(REPO, 'scripts/asset-qc.py'), ...args], {
      encoding: 'utf8',
      cwd: REPO,
      maxBuffer: 4 * 1024 * 1024,
    }),
  )
}

test('asset-qc：scene 按最大连通主体测量，烟花不撑大角色高度/宽高比', () => {
  const result = qc(['assets/anim-fireworks.webm', '--kind', 'scene', '--json'])
  assert.equal(result.kind, 'scene')
  assert.equal(result.ok, true, result.checks.filter((c) => !c.ok).map((c) => c.name).join(', '))
  assert.ok(
    result.stats.heightMedian >= 200 && result.stats.heightMedian < 300,
    `主体高度应量角色（实测约 230px），实际 ${result.stats.heightMedian}px`,
  )
  assert.ok(result.stats.aspectMedian <= 1.0 && result.stats.aspectMax <= 1.2)
  assert.ok(result.stats.meanAbsDiff > 0.3)
  assert.ok(result.checks.some((c) => c.name === '主体高度'))
  assert.ok(!result.checks.some((c) => c.name === '角色高度'))
})

test('asset-qc：普通 action 仍按整幅前景/角色高度（scene 分支不影响旧判据）', () => {
  const result = qc(['assets/anim-cheer.webm', '--kind', 'action', '--json'])
  assert.equal(result.kind, 'action')
  assert.equal(result.ok, true, result.checks.filter((c) => !c.ok).map((c) => c.name).join(', '))
  assert.ok(result.stats.heightMedian >= 340 && result.stats.heightMedian <= 412)
  assert.ok(result.checks.some((c) => c.name === '角色高度'))
  assert.ok(!result.checks.some((c) => c.name === '主体高度'))
})

test('asset-qc：outfit-action 和 action 同一套动作判据（2026-12-27 装扮动作队列）', () => {
  const result = qc(['assets/anim-cheer.webm', '--kind', 'outfit-action', '--json'])
  assert.equal(result.kind, 'outfit-action')
  assert.equal(result.ok, true, result.checks.filter((c) => !c.ok).map((c) => c.name).join(', '))
  assert.ok(result.checks.some((c) => c.name === '角色高度'))
  assert.ok(result.checks.some((c) => c.name === '时长'))
  assert.match(result.checks.find((c) => c.name === '时长').detail, /期望 0\.8–2\.6s/)
})
