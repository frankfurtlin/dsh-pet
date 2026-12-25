/**
 * 值守小工具回归：
 * - watchdog-prompt.py：6 装扮 × 6 状态都能生成，且必须带上绿幕/身份/镜头约束
 *   （2026-12-24 backpack:idle 两版报废、12-25 sleep 等踩过的坑固化在模板里）。
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = join(HERE, '..')
const OUTFITS = ['scarf', 'beret', 'glasses', 'headphones', 'santa', 'backpack']
const STATES = ['idle', 'sleep', 'focus', 'thinking', 'alert', 'celebrate']

function gen(args) {
  return execFileSync('python3', [join(REPO, 'scripts/watchdog-prompt.py'), ...args], { encoding: 'utf8' })
}

test('watchdog-prompt：6×6 全组合都带身份/绿幕/镜头约束，不留占位符', () => {
  for (const outfit of OUTFITS) {
    for (const state of STATES) {
      const prompt = gen(['--outfit', outfit, '--state', state])
      assert.ok(!/\{[^}]*\}/.test(prompt), `${outfit}:${state} 不应留占位符`)
      assert.match(prompt, /首帧中这只.+的橙色卡通水豚保持完全不变/)
      assert.match(prompt, /角色全程是同一只水豚，脸型、五官和身体比例绝不改变/)
      assert.match(prompt, /镜头完全静止不动/)
      assert.match(prompt, /背景从第一帧到最后一帧都是同一种均匀平涂的纯绿色/)
      assert.match(prompt, /不要变暗、不要打光、不要暗角、不要滤镜/)
      assert.match(prompt, /动作：/)
    }
  }
})

test('watchdog-prompt：sleep/celebrate 用验证过的动作段（防夜景诱导、防蹦跳撑大）', () => {
  const sleep = gen(['--outfit', 'backpack', '--state', 'sleep'])
  assert.match(sleep, /然后又慢慢抬起一点/)
  assert.ok(!sleep.includes('像快睡着了'))
  const celebrate = gen(['--outfit', 'backpack', '--state', 'celebrate'])
  assert.match(celebrate, /蹦跳只做一次，幅度不要过大，最后回到正面站好/)
})

test('watchdog-prompt：TapNow 版本带首帧前缀与 Seedance 2.0 Mini 指令，即梦版本不带', () => {
  const jimeng = gen(['--outfit', 'backpack', '--state', 'focus'])
  const tapnow = gen(['--outfit', 'backpack', '--state', 'focus', '--platform', 'tapnow'])
  assert.ok(!jimeng.startsWith('用上面这张图做首帧'))
  assert.match(tapnow, /^用上面这张图做首帧，生成一条 5 秒、1:1 的动画：/)
  assert.match(tapnow, /请用 Seedance 2\.0 Mini（480p、1:1、5 秒），只做这一条，预算 30 Tapies 左右。/)
  assert.ok(tapnow.includes(jimeng.trim()), 'TapNow 只是在外层包首帧指令，主体必须同源')
})

test('watchdog-prompt：--list 可查装扮/状态；非法参数非 0 退出', () => {
  const list = gen(['--list'])
  for (const outfit of OUTFITS) assert.ok(list.includes(`${outfit}:`))
  for (const state of STATES) assert.ok(list.includes(`${state}:`))
  assert.throws(() => gen(['--outfit', 'scarf', '--state', 'bogus']), /non-zero|Error/)
})
