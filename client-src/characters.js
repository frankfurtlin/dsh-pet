/**
 * 形象注册表：内置 1 只位图噜噜（+ 可选用户自备图片/动图形象）。
 *
 * 「专属动作」不再用 SVG 零件拼：每个动作是一条带 alpha 的透明 VP9 WebM
 * （assets/anim-*.webm，由 scripts/video-to-webm.py 从绿幕视频逐帧抠像生成），
 * 闲时再叠一条 3.75s 的常驻 idle 视频循环（assets/idle-loop.webm）。视频统一按
 * 384×416 画布出（角色高 396、脚底基线 406），渲染层当作 192×208 的层铺在位图本体上，
 * 所以动作 ↔ 待机切换不跳位置；播不了时退回胶片条（clip-cheer.webp）或程序化演出。
 *
 * 位图图集（assets/lulu.webp）：8 列 × **9 行**、单格 192×208、RGBA —— 行 0–8 是 9 组状态
 * 动作（idle / 跑 / 挥手 / 跳 / 失败 / 等待 / 工作中 / 审阅…）。
 *
 * 2026-12-13：图集改成**从上面那批透明状态视频抽帧拼的**（scripts/webm-to-atlas.py）。
 * 之前用的是上游 HatchPet 的 2D 大眼噜噜，和运行时这套 3D 视频不是同一只，用户看到
 * 设置页预览/拖拽/视频没接上时的 2D 版直说「太丑」，所以整张换掉。代价是**没有 16 向
 * 注视帧**（行 9–10，视频里没有可控眼球）：协议仍支持（rows: 11 + gaze: true，
 * 用户自备 11 行图集照旧可用），只是内置噜噜不再挂 gaze，注视退化成一直正面看。
 *
 * 图集负责拖拽、以及视频覆盖不到的状态切换；矢量形象（petSvg 兜底）与用户自备
 * 形象走同一套 class 骨架，状态差异只体现在 root 的 data-state 上。
 *
 * 坐标系统一为 viewBox="0 0 100 100"，脚底贴 y=95，方便气泡/进度环对齐。
 */

/** 状态叠加件（思考点、感叹号、爱心、Zzz）——所有角色共用。 */
const PET_STATE_DECOR = `
  <g class="dsh-pet-think">
    <circle class="dsh-pet-think-dot" cx="78" cy="30" r="2.4"/>
    <circle class="dsh-pet-think-dot" cx="85" cy="23" r="3"/>
    <circle class="dsh-pet-think-dot" cx="92" cy="15" r="3.6"/>
  </g>
  <g class="dsh-pet-alert">
    <circle class="dsh-pet-alert-mark" cx="26" cy="30" r="7.5"/>
    <path class="dsh-pet-alert-glyph" d="M26 26.2v4.8"/>
    <circle class="dsh-pet-alert-glyph-dot" cx="26" cy="34.2" r="1"/>
  </g>
  <g class="dsh-pet-happy">
    <path class="dsh-pet-heart" d="M72 30c-2.6-3.4-8-1.4-6.8 2.6.8 2.6 4.4 4.8 6.8 7.4 2.4-2.6 6-4.8 6.8-7.4C80 28.6 74.6 26.6 72 30Z"/>
    <path class="dsh-pet-heart dsh-pet-heart-2" d="M84 20c-1.7-2.2-5.2-.9-4.4 1.7.5 1.7 2.9 3.1 4.4 4.8 1.5-1.7 3.9-3.1 4.4-4.8.8-2.6-2.7-3.9-4.4-1.7Z"/>
  </g>
  <g class="dsh-pet-zzz">
    <text class="dsh-pet-z" x="74" y="40" font-size="9">Z</text>
    <text class="dsh-pet-z" x="80" y="31" font-size="11">Z</text>
    <text class="dsh-pet-z" x="88" y="21" font-size="13">Z</text>
  </g>
`

/** 表情：眼睛（含高光）+ 嘴 + 腮红。三只角色共用，只是位置按脸型微调。 */
function petFace({ eyeY = 64, eyeGap = 9, mouthY = 73, cheekY = 71, cheekX = 32 } = {}) {
  const left = 50 - eyeGap
  const right = 50 + eyeGap
  return `
    <g class="dsh-pet-blink">
      <ellipse class="dsh-pet-eyewhite" cx="${left}" cy="${eyeY}" rx="6.1" ry="7.2"/>
      <ellipse class="dsh-pet-eyewhite" cx="${right}" cy="${eyeY}" rx="6.1" ry="7.2"/>
      <circle class="dsh-pet-line dsh-pet-pupil" cx="${left + 0.8}" cy="${eyeY + 0.6}" r="2.8"/>
      <circle class="dsh-pet-line dsh-pet-pupil" cx="${right - 0.8}" cy="${eyeY + 0.6}" r="2.8"/>
      <circle class="dsh-pet-glint" cx="${left + 2}" cy="${eyeY - 2}" r="0.95"/>
      <circle class="dsh-pet-glint" cx="${right}" cy="${eyeY - 2}" r="0.95"/>
    </g>
    <circle class="dsh-pet-accent dsh-pet-cheek" cx="${cheekX}" cy="${cheekY}" r="3.1"/>
    <circle class="dsh-pet-accent dsh-pet-cheek" cx="${100 - cheekX}" cy="${cheekY}" r="3.1"/>
    <path class="dsh-pet-mouth" d="M${50 - 4} ${mouthY} q4 4.2 8 0"/>
  `
}

/**
 * 位图形象（spritesheet）的动画表。
 *
 * 取自 Codex pet 协议 v2 的全局 `ANIMATIONS` 表：单帧时长(ms)按行列出，行内有效帧数
 * 与协议一致（idle 6 / run 8 / wave 4 / jump 5 / failed 8 / waiting 6 / working 6 /
 * review 6）。Codex pet 协议 v2 的图集是 8 列 × 11 行（行 0–8 是动作，行 9–10 是 16 向
 * 注视格）；内置噜噜从 3D 状态视频抽帧后只保留 9 行动作，没有注视行（gaze 表只给
 * `rows: 11` 的自备图集用）。所有行数都按 `sprite.frameH` 的绝对像素取格。
 */
const PET_SPRITE_ACTIONS = {
  idle: { row: 0, steps: [280, 110, 110, 140, 140, 320] },
  runRight: { row: 1, steps: [120, 120, 120, 120, 120, 120, 120, 220] },
  runLeft: { row: 2, steps: [120, 120, 120, 120, 120, 120, 120, 220] },
  wave: { row: 3, steps: [140, 140, 140, 280] },
  jump: { row: 4, steps: [140, 140, 140, 140, 280] },
  failed: { row: 5, steps: [140, 140, 140, 140, 140, 140, 140, 240] },
  waiting: { row: 6, steps: [150, 150, 150, 150, 150, 260] },
  working: { row: 7, steps: [120, 120, 120, 120, 120, 220] },
  review: { row: 8, steps: [150, 150, 150, 150, 150, 280] },
}

/** 睡觉用 idle 的帧序放慢 1.8 倍，比另做一套睡眠图务实。 */
const PET_SPRITE_IDLE_SLOW = { row: 0, steps: [504, 198, 198, 252, 252, 576] }

/**
 * 16 向注视帧（Codex pet 协议 v2 的行 9–10）：8 列 × 2 行，第 i 格 → row `9+i//8`、col `i%8`。
 *
 * `originDeg` 是第 0 格朝向的屏幕角度（0°=右、90°=下，即 atan2(dy,dx) 的坐标系）。
 * 在源素材上实测瞳孔偏移：i=0 朝上（≈-84°）、i=8 朝下（≈+92°），也就是
 * 「从正上方开始、每格顺时针 22.5°」，和作者 README 的「16 个顺时针环视方向」一致。
 *
 * `deadZonePx`：指针进入宠物中心这个半径内就回到 idle 动画（原版插件也是 28px），
 * 否则一直盯着光标会显得呆。
 */
const PET_SPRITE_GAZE = {
  rows: [9, 10],
  count: 16,
  originDeg: -90,
  stepDeg: 22.5,
  deadZonePx: 28,
}

/**
 * 一套标准 Codex pet 图集 → 角色的 `sprite` 配置。
 *
 * 协议里行 0–8 的动作与帧数、每帧时长都是固定的，各家的图集只是画风不同，
 * 所以这里把「协议」和「素材」拆开：新加一只位图宠物只要 `petSpritePack(url, { rows })`。
 * 只有 11 行（多出第 9–10 行 16 向注视帧）的图集才挂 `gaze`。
 */
function petSpritePack(url, { rows = 9, gaze = false } = {}) {
  const sprite = {
    /**
     * 素材占位符：构建时由 scripts/build.mjs 换成 `/pet/assets/<名字>.webp`。
     *
     * 2026-11-05 之前是 base64 内联（单文件部署、刷新即生效），但 12 条动作视频被两只
     * 形象共用、同一份素材内联两遍，bundle 涨到 3.8MB；改成 host 半的 ASSETS_PATH
     * 白名单直供（带 ETag 回源校验）后 bundle 只剩代码。代价：补丁式插件加路由要重启
     * 一次 DSH 才生效（没有 HMR）。
     */
    url,
    frameW: 192,
    frameH: 208,
    cols: 8,
    rows,
    actions: PET_SPRITE_ACTIONS,
    idleSlow: PET_SPRITE_IDLE_SLOW,
    /** 宠物状态 → 图集动作。 */
    states: {
      idle: 'idle',
      thinking: 'working',
      alert: 'waiting',
      celebrate: 'jump',
      happy: 'wave',
      sleep: 'idleSlow',
      focus: 'working',
      drag: 'runRight',
    },
  }
  if (gaze) sprite.gaze = PET_SPRITE_GAZE
  return sprite
}

/**
 * 内置角色清单。`ears` / `tail` 决定骨架变体，`palette` 是浅色主题取值，
 * `paletteDark` 可选覆盖（深色下压暗身体、提亮肚皮，避免整只糊成一团）。
 *
 * `kind: 'sprite'` 的角色走位图分支（见下方 petSprite* 系列），`palette` 对它没用，
 * 配色已经烘焙在素材里。
 */
const PET_CHARACTERS = [
  {
    // 内置形象：位图图集 + 12 条透明 WebM 动作 + 常驻 idle 视频循环（见下方各表）
    id: 'lulu',
    label: { zh: '噜噜', en: 'Lulu' },
    kind: 'sprite',
    // 9 行图集（0–8 行是 9 组状态动作）；没有注视帧，所以不传 gaze
    sprite: petSpritePack('__DSH_PET_ASSET_LULU__', { rows: 9 }),
  },
]

/**
 * 用户自备形象（可选）：`generated-images.js` 里的 PET_USER_IMAGES。
 *
 * 素材来自 /opt/dsh/dsh-pet/images/，经 scripts/import-lulu.py 抠底、裁边、
 * 缩到 320px 后以 data URI 内联（插件仍是单文件部署，不加 host 静态路由）。
 * 这类形象是**静态画**：不假装有 9 组动作，只做呼吸起伏 + 轻微视线跟随，
 * 所以单独走 `kind: 'image'` 分支，和矢量/位图并列。
 */
function petImagePack(image) {
  return {
    id: image.id,
    label: { zh: image.label, en: image.label },
    kind: 'image',
    image: { url: image.url, width: image.width, height: image.height },
  }
}

function petRegisterImages(images) {
  if (!Array.isArray(images)) return []
  const added = []
  for (const image of images) {
    if (!image || typeof image.id !== 'string' || typeof image.url !== 'string') continue
    // id 由 import 脚本生成（u- 前缀），挡住手写坏数据进渲染层
    if (!/^u-[a-z0-9-]{1,40}$/.test(image.id)) continue
    if (!Number.isFinite(image.width) || !Number.isFinite(image.height)) continue
    if (image.width < 16 || image.height < 16) continue
    if (PET_CHARACTERS.some((character) => character.id === image.id)) continue
    PET_CHARACTERS.push(petImagePack(image))
    added.push(image.id)
  }
  return added
}

petRegisterImages(typeof PET_USER_IMAGES === 'undefined' ? [] : PET_USER_IMAGES)

/**
 * 用户自备**动图**形象（可选）：`generated-anims.js` 里的 `PET_USER_ANIMS`。
 *
 * 来源是小红书/表情包里的动图或短视频，经 scripts/import-anim.py 逐帧抠底、对齐基线、
 * 拼成横向胶片条再内联成 data URI。播放靠一张 keyframes 逐帧推 background-position，
 * 和位图噜噜同一套思路 —— 不用 GIF 解码器，也不会因为 GIF 调色板而发灰。
 */
function petAnimPack(anim) {
  return {
    id: anim.id,
    label: { zh: anim.label, en: anim.label },
    kind: 'anim',
    anim: {
      url: anim.url,
      frameW: anim.frameW,
      frameH: anim.frameH,
      frames: anim.frames,
      durations: anim.durations.slice(),
    },
  }
}

function petRegisterAnims(anims) {
  if (!Array.isArray(anims)) return []
  const added = []
  for (const anim of anims) {
    if (!anim || typeof anim.id !== 'string' || typeof anim.url !== 'string') continue
    // id 由 import 脚本生成（a- 前缀），挡住手写坏数据进渲染层
    if (!/^a-[a-z0-9-]{1,40}$/.test(anim.id)) continue
    if (!/^data:image\//.test(anim.url)) continue
    if (!Number.isFinite(anim.frameW) || !Number.isFinite(anim.frameH)) continue
    if (anim.frameW < 16 || anim.frameH < 16) continue
    if (!Number.isInteger(anim.frames) || anim.frames < 2 || anim.frames > 48) continue
    if (!Array.isArray(anim.durations) || anim.durations.length !== anim.frames) continue
    if (PET_CHARACTERS.some((character) => character.id === anim.id)) continue
    PET_CHARACTERS.push(petAnimPack(anim))
    added.push(anim.id)
  }
  return added
}

petRegisterAnims(typeof PET_USER_ANIMS === 'undefined' ? [] : PET_USER_ANIMS)

function petAnim(id) {
  const character = PET_CHARACTERS.find((c) => c.id === id && c.kind === 'anim')
  return character ? character.anim : null
}

function petIsAnim(id) {
  return Boolean(petAnim(id))
}

/** 动图形象的 DOM：一个空白 div，胶片条由 CSS 背景推着走。 */
function petAnimMarkup(id) {
  const anim = petAnim(id)
  if (!anim) return ''
  return `<div class="dsh-pet-anim" data-anim="${id}" aria-hidden="true"></div>`
}

/** 缩放比：element 原始像素高 → --pet-size。和位图同一套夹取区间。 */
function petAnimScale(id, size) {
  const anim = petAnim(id)
  if (!anim) return 1
  return Math.max(0.2, Math.min(2, size / anim.frameH))
}

/**
 * 动图角色需要的 CSS：一条 keyframes 逐帧推 background-position，帧时长来自素材本身。
 *
 * 为什么不用 GIF：GIF 只有 256 色、边缘发灰；也不便按角色切换速度。存成一张横向
 * webp 胶片条，浏览器解码一次，之后只是背景位移。
 */
function petAnimCss() {
  const blocks = []
  for (const character of PET_CHARACTERS) {
    const anim = character.anim
    if (!anim) continue
    const total = anim.durations.reduce((sum, ms) => sum + ms, 0)
    blocks.push(
      `[data-char='${character.id}'] .dsh-pet-anim, [data-char='${character.id}'] .dsh-pet-anim-thumb { background-image: url("${anim.url}"); background-size: ${anim.frames * 100}% 100%; }`,
    )
    blocks.push(
      `[data-char='${character.id}'] .dsh-pet-anim { width: ${anim.frameW}px; height: ${anim.frameH}px; margin-left: ${-anim.frameW / 2}px; }`,
    )
    blocks.push(`[data-char='${character.id}'] .dsh-pet-anim-thumb { aspect-ratio: ${anim.frameW} / ${anim.frameH}; }`)
    let elapsed = 0
    const steps = anim.durations.map((ms, index) => {
      const at = (elapsed / total) * 100
      elapsed += ms
      // 第一帧写 0 而不是 -0：CSS 里 -0px 合法但没必要，也避免测试里 deepStrictEqual 的坑
      return `  ${at.toFixed(3)}% { background-position: ${index === 0 ? 0 : -index * anim.frameW}px 0; }`
    })
    blocks.push(`@keyframes dsh-pet-anim-${character.id} {\n${steps.join('\n')}\n}`)
    blocks.push(
      `[data-char='${character.id}'] .dsh-pet-anim { animation-name: dsh-pet-anim-${character.id}; animation-duration: ${total}ms; }`,
    )
  }
  return blocks.join('\n')
}

function petImage(id) {
  const character = PET_CHARACTERS.find((c) => c.id === id && c.kind === 'image')
  return character ? character.image : null
}

function petIsImage(id) {
  return Boolean(petImage(id))
}

/** 静态形象的 DOM：一张 <img>，呼吸/跟随由 CSS 变量驱动。 */
function petImageMarkup(id) {
  const image = petImage(id)
  if (!image) return ''
  return `<img class="dsh-pet-image" data-image="${id}" src="${image.url}" alt="" draggable="false" aria-hidden="true">`
}

/** 按 id 取角色；未知 id 回落到第一只，避免坏掉的本地配置把宠物整只弄没。 */
function petCharacter(id) {
  return PET_CHARACTERS.find((c) => c.id === id) ?? PET_CHARACTERS[0]
}

/**
 * 手臂：两条能绕肩旋转的胳膊 + 圆手。
 *
 * 外层 `<g transform="translate(x y)">` 把局部原点搬到肩上，内层形状再按自己的
 * bbox 顶边旋转（CSS `transform-box: fill-box; transform-origin: 50% 0%`），
 * 所以动作只要改 `rotate` 就能让手抬起来 —— 这是「动作要能看出手在动」的骨架。
 */
function petArms(x, y) {
  const side = (name, shoulderX) => `
    <g class="dsh-pet-arm" data-arm="${name}" transform="translate(${shoulderX} ${y})">
      <g class="dsh-pet-arm-shape">
        <rect class="dsh-pet-limb" x="-3.8" y="-1.2" width="7.6" height="12.6" rx="3.8"/>
        <circle class="dsh-pet-hand" cx="0" cy="12.6" r="4.3"/>
      </g>
    </g>`
  return `${side('l', x)}${side('r', 100 - x)}`
}

/** 耳朵 / 尾巴等骨架差异。 */
function petBodyShape(kind) {
  if (kind === 'penguin') {
    return {
      ears: `
        <path class="dsh-pet-body" d="M42 44 q8 -7 16 0 q-8 3 -16 0Z"/>
      `,
      tail: '',
      armAnchor: [27.4, 68.4],
      face: petFace({ eyeGap: 8.6, cheekX: 33 }),
    }
  }
  if (kind === 'fox') {
    return {
      ears: `
        <path class="dsh-pet-body" d="M27 52 L25 24 L48 43 Z"/>
        <path class="dsh-pet-body" d="M73 52 L75 24 L52 43 Z"/>
        <path class="dsh-pet-accent" d="M30 47 L29.4 32 L43 44 Z"/>
        <path class="dsh-pet-accent" d="M70 47 L70.6 32 L57 44 Z"/>
      `,
      tail: `
        <g class="dsh-pet-tail">
          <path class="dsh-pet-body" d="M74 80 q17 -5 15 -23 q1 14 -13 17 z"/>
          <path class="dsh-pet-accent" d="M89 57 q3 9 -5 14 q5 -6 5 -14 z"/>
        </g>
      `,
      armAnchor: [27.4, 68.6],
      face: petFace({ eyeGap: 9.4, cheekX: 30.5 }),
    }
  }
  if (kind === 'capybara') {
    return {
      // 水豚没有明显的尾巴
      tail: '',
      // 耳朵小而圆，画在身体后面、只露出上半截（画在前面会变成两个球）
      back: `
        <ellipse class="dsh-pet-body" cx="24.6" cy="43.6" rx="7" ry="6.4"/>
        <ellipse class="dsh-pet-body" cx="75.4" cy="43.6" rx="7" ry="6.4"/>
        <ellipse class="dsh-pet-line" cx="25" cy="43.8" rx="3" ry="2.6" opacity=".16"/>
        <ellipse class="dsh-pet-line" cx="75" cy="43.8" rx="3" ry="2.6" opacity=".16"/>
      `,
      ears: '',
      // 水豚身体更宽更矮，肩点要往外放一点，不然手臂插在身体里
      armAnchor: [24.4, 69.2],
      // 水豚的头比猫宽，方一点才像水豚
      body: '<ellipse class="dsh-pet-body" cx="50" cy="66.4" rx="27.4" ry="24.6"/>',
      // 水豚的灵魂是大鼻子：一块比身体略深的吻部，压在肚皮上、脸下面，带两个鼻孔
      muzzle: `
        <ellipse class="dsh-pet-muzzle" cx="50" cy="70.6" rx="15.4" ry="10"/>
        <ellipse class="dsh-pet-nostril" cx="45.8" cy="66.8" rx="1.15" ry="0.85"/>
        <ellipse class="dsh-pet-nostril" cx="54.2" cy="66.8" rx="1.15" ry="0.85"/>
      `,
      face: petFace({ eyeY: 60.4, eyeGap: 10.6, mouthY: 74.4, cheekY: 67.4, cheekX: 30 }),
      // 头上一颗小橘子 + 橙色短裤（噜噜的招牌）
      details: `
        <g class="dsh-pet-hat">
          <circle class="dsh-pet-accent" cx="50" cy="21.4" r="7.6"/>
          <path class="dsh-pet-hat-stem" d="M50 14.2 q1 -4.2 4.2 -5.8"/>
          <path class="dsh-pet-leaf" d="M55.2 8.8 q5.4 -1.4 6.6 2.8 q-5.2 2 -6.6 -2.8Z"/>
          <ellipse class="dsh-pet-hat-shine" cx="47.4" cy="19" rx="2.2" ry="1.5"/>
        </g>
        <path class="dsh-pet-accent dsh-pet-shorts" d="M30 81 q20 5 40 0 q1.6 7.6 -1.2 13.6 q-18.8 4 -37.6 -0.2 q-2.8 -6 -1.2 -13.4Z"/>
        <path class="dsh-pet-shorts-line" d="M50 86 v9"/>
      `,
    }
  }
  // cat（默认）
  return {
    ears: `
      <path class="dsh-pet-body" d="M29 51 L31 28 L47 43 Z"/>
      <path class="dsh-pet-body" d="M71 51 L69 28 L53 43 Z"/>
      <path class="dsh-pet-accent" d="M32.6 47 L33.4 34 L43.6 43.4 Z"/>
      <path class="dsh-pet-accent" d="M67.4 47 L66.6 34 L56.4 43.4 Z"/>
    `,
    tail: `
      <g class="dsh-pet-tail">
        <path class="dsh-pet-body" d="M75 84 q12 -4 8 -18 q6 13 -6 16 z"/>
      </g>
    `,
    armAnchor: [26.8, 68.8],
    face: petFace(),
  }
}

/**
 * 渲染一只宠物的完整 SVG。
 *
 * **角色配色不写在这里**：颜色由 CSS 根据宿主元素的 `data-char` 属性注入
 * （见 styles/pet.css 的「角色配色」段），这样切深色主题时不用 JS 重绘 SVG，
 * 设置页的小预览也走同一套颜色规则，不会出现「预览和实际不一样」。
 *
 * @param {string} id 角色 id
 * @param {{decor?: boolean}} [options] decor=false 时不带状态叠加件（设置页预览用）
 * @returns {string} SVG 标记
 */
function petSvg(id, options = {}) {
  const character = petCharacter(id)
  const { decor = true } = options
  const shape = petBodyShape(character.kind)
  return `<svg class="dsh-pet-svg" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
    <ellipse class="dsh-pet-shadow" cx="50" cy="95.5" rx="23" ry="3.4"/>
    <g class="dsh-pet-breathe">
      ${shape.tail}
      ${shape.back ?? ''}
      ${shape.body ?? '<ellipse class="dsh-pet-body" cx="50" cy="67" rx="26" ry="24"/>'}
      <ellipse class="dsh-pet-belly" cx="50" cy="75" rx="14.6" ry="13"/>
      ${shape.muzzle ?? ''}
      ${shape.ears}
      ${shape.face}
      ${shape.details ?? ''}
      ${shape.arms ?? petArms(shape.armAnchor[0], shape.armAnchor[1])}
    </g>
    ${decor ? PET_STATE_DECOR : ''}
  </svg>`
}

/* ── 位图形象分支 ─────────────────────────────────────────────────────── */

/** 取位图描述；矢量角色返回 null。 */
function petSprite(id) {
  return petCharacter(id).sprite ?? null
}

function petIsSprite(id) {
  return petSprite(id) !== null
}

/**
 * 状态 → 图集动作。`direction` 只在拖拽时有用（往左拖放 runLeft，往右 runRight）。
 * 未知状态回落到 idle，保证图集换了行数也不会「整只不动」。
 */
function petSpriteAction(id, state, direction) {
  const sprite = petSprite(id)
  if (!sprite) return null
  if (state === 'drag') return direction === 'left' ? 'runLeft' : 'runRight'
  return sprite.states[state] ?? 'idle'
}

/** 位图在页面上渲染出来的高度 = --pet-size，因此缩放比 = size / frameH。 */
function petSpriteScale(id, size) {
  const sprite = petSprite(id)
  if (!sprite) return 1
  return Math.max(0.2, Math.min(2, size / sprite.frameH))
}

/** 这个位图角色有没有注视帧（矢量角色没有）。 */
function petSpriteGaze(id, sprite = petSprite(id)) {
  return sprite?.gaze ?? null
}

/**
 * 屏幕角度 → 注视帧序号。
 *
 * @param {string} id 角色 id
 * @param {number} angleDeg atan2(dy, dx) 转成的角度：0° 朝右、90° 朝下
 * @param {object} [sprite] 显式传入的图集配置（单测 / 自备 11 行图集用，默认按 id 查注册表）
 * @returns {number|null} 0–15；非位图/无注视帧时 null
 */
function petSpriteGazeIndex(id, angleDeg, sprite = petSprite(id)) {
  const gaze = petSpriteGaze(id, sprite)
  if (!gaze) return null
  const step = gaze.stepDeg || 22.5
  const count = gaze.count || 16
  const relative = angleDeg - (gaze.originDeg ?? -90)
  const wrapped = ((relative % 360) + 360) % 360
  return Math.round(wrapped / step) % count
}

/** 注视帧序号 → 图集格子（row/col 与像素偏移）。 */
function petSpriteGazeCell(id, index, sprite = petSprite(id)) {
  const gaze = petSpriteGaze(id, sprite)
  if (!sprite || !gaze || index === null || index === undefined) return null
  const count = gaze.count || 16
  const safe = ((index % count) + count) % count
  const row = (gaze.rows?.[0] ?? 9) + Math.floor(safe / (sprite.cols || 8))
  const col = safe % (sprite.cols || 8)
  // 用三元避免 -0（deepStrictEqual 里 -0 !== 0）
  return { index: safe, row, col, x: col === 0 ? 0 : -col * sprite.frameW, y: -row * sprite.frameH }
}

/**
 * 位图角色的 DOM。
 *
 * 外层 figure 仍是方形（气泡、进度环、徽标都按它定位），位图自己按 192×208 的原始
 * 尺寸排版、再用 transform: scale() 缩到 --pet-size 高——不用 background-size 做分数
 * 缩放，避免每换一档尺寸就重算一遍 background-position 的小数误差。
 */
function petSpriteMarkup(id) {
  const sprite = petSprite(id)
  if (!sprite) return ''
  // 后两层是「原生动作」：优先用一条透明视频（<video>），播不了再退回胶片条
  // （横向 WebP + 逐帧 background-position）。都是动作期间盖住位图本体。
  // 第三层是常驻 idle 视频：位图形象闲时用它顶掉图集 idle 帧，动作/注视/拖拽时让位
  const stateVideo = petStateVideo(id, 'idle')
  const stateLayer = stateVideo
    ? `<video class="dsh-pet-state" data-sprite-state="${id}" muted loop playsinline preload="none" aria-hidden="true"></video>`
    : ''
  return `<div class="dsh-pet-sprite" data-sprite="${id}" data-action="idle" aria-hidden="true"></div>`
    + `<div class="dsh-pet-clip" data-sprite-clip="${id}" aria-hidden="true"></div>`
    + `<video class="dsh-pet-video" data-sprite-video="${id}" muted playsinline preload="none" aria-hidden="true"></video>`
    + stateLayer
}

/** 设置页卡片里的小预览（矢量走 SVG，位图取图集第一格，自备图直接缩略）。 */
/**
 * id 是否登记为位图形象。
 *
 * 和 petIsSprite 的区别：这里不跟随 petCharacter 的「未知 id 回落默认形象」，
 * 所以未知 id 不会凭空拿到动作视频/胶片条/idle 视频（兜底只负责渲染层的默认外观）。
 */
function petRegisteredSprite(characterId) {
  return PET_CHARACTERS.some((character) => character.id === characterId && character.kind === 'sprite')
}

/**
 * 胶片条回退表：actionId → 横向整条 WebP。
 *
 * 平时动作走透明 WebM；这里只在「关掉动效」或视频解码失败时顶上，渲染层逐帧推
 * background-position（不走 GIF 解码），帧数/时长与 actions.js 对齐，两条链路看不出跳变。
 */
// 12 帧 × 150ms = 1800ms，贴着「鼓掌」的 1.8s 动作
const CLIP_CHEER = { url: '__DSH_PET_ASSET_CLIP_CHEER__', frameW: 192, frameH: 208, frames: 12, stepMs: 150 }

// 「蹦跶」也做过一版 i2v 胶片条，但模型没守住「大小不变」：12 帧全是头肩大特写、帽子与脚
// 出画，铺上去比程序化演出更像 bug —— 素材已删，hop 继续走 actions.js 的 effect 表演。
const PET_ACTION_CLIPS = { cheer: CLIP_CHEER }

function petActionClip(characterId, actionId) {
  if (!petRegisteredSprite(characterId)) return null
  return PET_ACTION_CLIPS[actionId] ?? null
}

/**
 * 原生动作视频表：actionId → 一条带 alpha 的 VP9 WebM。
 *
 * 一动作一条（MiniMax-Video-H3-Max 480P/5s 绿幕 → scripts/video-to-webm.py 抠像压缩），
 * 画布 384×416（单格 192×208 的 2 倍）、角色高 396、脚底基线 406，和 .dsh-pet-sprite 同构；
 * seconds 贴近 actions.js 的动作时长（渲染层按动作时长收尾，多出来的帧会被截掉）。
 */
const PET_ACTION_VIDEOS = {
  newyear: { url: '__DSH_PET_ASSET_ANIM_NEWYEAR__', seconds: 2.21 },
  lion: { url: '__DSH_PET_ASSET_ANIM_LION__', seconds: 2.58 },
  fireworks: { url: '__DSH_PET_ASSET_ANIM_FIREWORKS__', seconds: 2.42 },
  redpacket: { url: '__DSH_PET_ASSET_ANIM_REDPACKET__', seconds: 2.21 },
  fu: { url: '__DSH_PET_ASSET_ANIM_FU__', seconds: 2.42 },
  dumpling: { url: '__DSH_PET_ASSET_ANIM_DUMPLING__', seconds: 2.21 },
  shy: { url: '__DSH_PET_ASSET_ANIM_SHY__', seconds: 1.79 },
  cheer: { url: '__DSH_PET_ASSET_ANIM_CHEER__', seconds: 1.83 },
  dizzy: { url: '__DSH_PET_ASSET_ANIM_DIZZY__', seconds: 2.0 },
  spin: { url: '__DSH_PET_ASSET_ANIM_SPIN__', seconds: 1.56 },
  roll: { url: '__DSH_PET_ASSET_ANIM_ROLL__', seconds: 2.2 },
  hop: { url: '__DSH_PET_ASSET_ANIM_HOP__', seconds: 1.21 },
  pat: { url: '__DSH_PET_ASSET_ANIM_PAT__', seconds: 2.52 },
  feed: { url: '__DSH_PET_ASSET_ANIM_FEED__', seconds: 2.52 },
}

function petActionVideo(characterId, actionId) {
  if (!petRegisteredSprite(characterId)) return null
  return PET_ACTION_VIDEOS[actionId] ?? null
}

/**
 * 装扮版动作视频：`装扮 → 动作 → 素材`（2026-12-27 新增，队列见
 * docs/outfit-action-queue.md）。
 *
 * 为什么要这张表：动作视频当初是空装生成的，播动作时 CSS 又会把 SVG 装扮层藏起来，
 * 所以「戴围巾点吃饺子」装扮会在动作期间消失。装扮 SVG 的坐标对着 2D 图集量，
 * 叠到 3D 动作视频上会穿模（见 docs/outfit-video-queue.md），正路是把装扮渲进动作视频：
 * 每件装扮 × 每个动作各出一条，时长截到和 `PET_ACTIONS.seconds` 一致。
 *
 * 未登记的装扮/动作组合继续回落到通用 `anim-<动作>.webm`（当前无装扮的样子）；
 * 只有命中这张表才给根节点挂 `data-outfit-action-video`，并隐藏 SVG 装扮层（由
 * `data-clip-active` 的 CSS 兜底）。有额度时一条一条补，随时可发版。
 */
const PET_OUTFIT_ACTION_VIDEOS = {
  // 加一条的步骤：素材放 assets/outfit-<装扮>-<动作>.webm，然后在这里写成
  //   <装扮>: { <动作>: { url: <该文件的素材占位符>, seconds: <asset-qc.py 报的时长> } }
  // 占位符规则见 docs/pet-watchdog.md 第 6 步（构建会逐个校验文件存在与体积）。
  // 别把占位符字面量写进注释：构建扫描整份 bundle，会当成真实引用去 assets/ 找文件。
  //
  // 2026-12-27 第一批（默认红围巾）：即梦 Seedance 1.0 Fast，首帧
  // images/outfits/scarf-01.png。dumpling 整段 --fps 137 压到 2.20s（背景漂移用
  // adaptive + fill-inner-green），spin 取前 180 帧 @115.4fps = 1.56s；两条 QC ok：
  // dumpling 398px/54%/diff 2.082，spin 398px/54%/diff 1.517。hop 首版 5s 连续蹦到
  // 4.2s 截不出 1.2s 的起站→落站；第二版（12-28）源片蹦了 5 下，截 2.30–3.70s
  // 的两次完整蹦跳（--start 138 --frames 85 @70.83fps = 1.20s）首末帧都是正面站立，
  // QC ok 347px/65%/diff 4.006，人眼通过。roll（12-28）源片 5s 边滚边走位，截
  // 0–4.38s（--frames 264 @120fps = 2.20s），--fit-height 396（躺倒例外；
  // QC 高度/宽高比按手册报红，人眼确认没拉长、装扮跟身）。cheer（12-28）整段
  // 301 帧 @167.2fps = 1.80s（源 5s 全程拍手），QC 397px/56%/diff 2.855；
  // shy（12-28）取 0–3.6s（--frames 216 @120fps = 1.80s），QC 391px/53%/diff 2.316。
  // dizzy（12-29）取 0–2.5s（--frames 150 @75fps = 2.00s），QC 380px/65%/diff 1.663；
  // 源片后半段人物跳起找平衡、并集过高会压小角色，截到站稳前一刻即可首末帧站立。
  // newyear（12-29）取 0–2.8s（--frames 168 @76.36fps = 2.20s），QC 382px/56%/diff 1.422。
  // redpacket（12-29）取 0–4.0s（--frames 240 @109.09fps = 2.20s），QC 397px/48%/diff 3.409。
  // fu（12-29）取 0–3.6s（--frames 216 @90fps = 2.40s），QC 349px/63%/diff 1.796。
  // fireworks（12-30）整段 301 帧 @125.42fps = 2.40s（带真烟花 → scene 类），
  // QC ok 227px/84%/diff 4.342，烟花场景并集较大，角色同通用 fireworks 一样落 227px。
  // lion（12-30）整段 301 帧 @115.77fps = 2.60s；**不加 --fill-inner-green**（狮头两个
  // 纯绿眼球会被当内部绿抠成透明洞），QC ok 389px/59%/diff 5.745。
  // pat（12-30）整段 301 帧 @119.44fps = 2.52s（眯眼笑→歪头→举爪→回正），
  // QC ok 397px/52%/diff 2.262。
  // feed（12-30）整段 301 帧 @119.44fps = 2.52s；**不加 --fill-inner-green**（胡萝卜绿叶
  // 会被抠成透明洞），QC ok 389px/53%/diff 2.053。
  scarf: {
    dumpling: { url: '__DSH_PET_ASSET_OUTFIT_SCARF_DUMPLING__', seconds: 2.2 },
    hop: { url: '__DSH_PET_ASSET_OUTFIT_SCARF_HOP__', seconds: 1.2 },
    roll: { url: '__DSH_PET_ASSET_OUTFIT_SCARF_ROLL__', seconds: 2.2 },
    cheer: { url: '__DSH_PET_ASSET_OUTFIT_SCARF_CHEER__', seconds: 1.8 },
    shy: { url: '__DSH_PET_ASSET_OUTFIT_SCARF_SHY__', seconds: 1.8 },
    dizzy: { url: '__DSH_PET_ASSET_OUTFIT_SCARF_DIZZY__', seconds: 2.0 },
    newyear: { url: '__DSH_PET_ASSET_OUTFIT_SCARF_NEWYEAR__', seconds: 2.2 },
    redpacket: { url: '__DSH_PET_ASSET_OUTFIT_SCARF_REDPACKET__', seconds: 2.2 },
    fu: { url: '__DSH_PET_ASSET_OUTFIT_SCARF_FU__', seconds: 2.4 },
    fireworks: { url: '__DSH_PET_ASSET_OUTFIT_SCARF_FIREWORKS__', seconds: 2.4 },
    lion: { url: '__DSH_PET_ASSET_OUTFIT_SCARF_LION__', seconds: 2.6 },
    pat: { url: '__DSH_PET_ASSET_OUTFIT_SCARF_PAT__', seconds: 2.52 },
    feed: { url: '__DSH_PET_ASSET_OUTFIT_SCARF_FEED__', seconds: 2.52 },
    spin: { url: '__DSH_PET_ASSET_OUTFIT_SCARF_SPIN__', seconds: 1.56 },
  },
}

function petOutfitActionVideo(characterId, actionId, outfitId) {
  if (!petRegisteredSprite(characterId)) return null
  if (!outfitId || outfitId === 'none') return null
  return PET_OUTFIT_ACTION_VIDEOS[outfitId]?.[actionId] ?? null
}

/**
 * 状态视频表：state → 一条循环播放的透明 WebM。
 *
 * 为什么状态也要视频：图集协议一个状态只有 4~6 帧，`steps(1)` 换帧就是幻灯片；而且图集是
 * 扁平 2D、动作视频是 3D 渲染，agent 一开始干活（thinking）画风就跳一次。把常驻状态也交给
 * 视频后，同一套 384×416 画布、同一种渲染风格，换状态只是换一条循环 —— 任何状态下噜噜都在动。
 *
 * `rate` 是同一段素材在不同状态下的播放速度：睡觉放慢像犯困、专注略慢、干活略快。
 * 六个状态现在都有专属素材，不再复用 idle（focus 是最后接上的一条）。
 *
 * 素材：idle/state-hop/state-cheer 都是 384×416 的透明 VP9（与动作视频同一套画布协议），
 * 由动作视频切出能首尾相接的循环段（hop 0–15 帧、cheer 17–43 帧），`scripts/` 下可复现。
 *
 * `framing`：**旧状态视频的站位归一化**（idle/thinking/sleep/focus 是左偏且偏小的一代：
 * cx≈112、基线≈344、站立身高≈337；装扮 SVG 坐标按规范站位 x=192 / 基线 406 /
 * 身高 396 量的）。不归一化时，无装扮视频覆盖的画面（`outfit: none`、背包 focus 回落）
 * 整只会偏左 ~20px；图集抽帧也会带着偏移，拖拽/点击 2D 回退时围巾飘到肚子边。
 * 值由 `scripts/webm-to-atlas.py` 量同一批素材算出并打印（改素材后重跑、抄回这里）；
 * 归一化公式：输出 = (源像素 - (cx, bottom)) * scale + (192, target)，视频本地 CSS 坐标
 * 里由 `syncStateVideo` 写进 `--pet-state-*`（见 overlay.js / styles/pet.css）。
 */
const PET_STATE_VIDEOS = {
  idle: {
    url: '__DSH_PET_ASSET_STATE_IDLE__',
    seconds: 5.02,
    framing: { cx: 113.5, bottom: 344, scale: 1.1647, target: 406 },
  },
  // 打瞌睡：闭眼、头一点一点（专属素材，不再复用 idle 放慢）
  sleep: {
    url: '__DSH_PET_ASSET_STATE_SLEEP__',
    seconds: 5.02,
    rate: 0.9,
    framing: { cx: 114, bottom: 343, scale: 1.1613, target: 406 },
  },
  // 专注：抬头盯着屏幕、轻微点头（state-focus.webm 2026-12-02 就生成了，一直没接线，
  // 2026-12-13 接上；之前是复用 idle 放慢 0.85×）
  focus: {
    url: '__DSH_PET_ASSET_STATE_FOCUS__',
    seconds: 5.02,
    rate: 1.0,
    // 整段在缓慢向下漂（底边 350→377），target 抬到 399.24 保证帧脚不出 416 画布
    framing: { cx: 122, bottom: 362, scale: 1.0504, target: 399.24 },
  },
  thinking: {
    url: '__DSH_PET_ASSET_STATE_THINKING__',
    seconds: 5.02,
    rate: 1.0,
    framing: { cx: 112, bottom: 343, scale: 1.1681, target: 406 },
  },
  // 提醒（待审批 / 出错）：抬头抬起前爪招呼
  alert: { url: '__DSH_PET_ASSET_STATE_ALERT__', seconds: 5.02, rate: 0.9 },
  // 完成：原地蹦跳拍手
  celebrate: { url: '__DSH_PET_ASSET_STATE_CELEBRATE__', seconds: 5.02 },
}

/**
 * 装扮版状态视频：`装扮 → 状态 → 素材`。
 *
 * 为什么要有这张表：装扮层是 **100×100 的 SVG**，坐标是对着 2D 图集量的；本体换成
 * 3D 视频之后六件装扮全部穿模（围巾飘在腰外、贝雷帽浮在头顶）。根治办法是把装扮
 * **渲进画面**——每件装扮 × 六个状态各出一条 5s 循环（36 条，见
 * `docs/outfit-video-queue.md` 与 `docs/pet-watchdog.md`）。
 *
 * 约定：表里没有的组合一律回落到共用状态视频，所以可以先做一条接一条、随时可发版；
 * 只有命中装扮版时才挂 `data-outfit-video`，同时把 SVG 装扮层藏起来（避免画两遍）。
 */
const PET_OUTFIT_STATE_VIDEOS = {
  // 加一条的步骤：素材放 assets/outfit-<装扮>-<状态>.webm，然后在这里写成
  //   <装扮>: { <状态>: { url: <该文件的素材占位符>, seconds: <asset-qc.py 报的时长> } }
  // 占位符规则见 docs/pet-watchdog.md 第 6 步（构建会逐个校验文件存在与体积）。
  // 别把占位符字面量写进注释：构建扫描整份 bundle，会当成真实引用去 assets/ 找文件。
  //
  // 2026-12-13 第一条：红围巾 + 待机（即梦 Seedream 出「戴着围巾」的绿幕首帧，再拿它当
  // Seedance 1.0 Fast 的首帧出 5s 循环）。其余 5 个状态与其它装扮暂时走 SVG 层。
  scarf: {
    idle: { url: '__DSH_PET_ASSET_OUTFIT_SCARF_IDLE__', seconds: 5.02 },
    // 2026-12-14 第一条走 LibTV CLI（Seedance 2.0 Mini / 480p / 4s）：CLI 无头出片，
    // 不占浏览器内存；源片 24fps，转码时要 --fps 24 才对得上时长
    thinking: { url: '__DSH_PET_ASSET_OUTFIT_SCARF_THINKING__', seconds: 4.04 },
    // 2026-12-14 海螺 AI（MiniMax H3 / 768p / 5s / 1:1，35 积分一条）：
    // 源片底部有品牌水印，用 --mask 挖掉；跳得高，定格高度 357px（比基准小 10%），
    // 属于「动作幅度换来的代价」，celebrate 是瞬时状态，可接受
    celebrate: { url: '__DSH_PET_ASSET_OUTFIT_SCARF_CELEBRATE__', seconds: 5.17 },
    // 2026-12-14 即梦 Seedance 1.0 Fast（960² 源、121 帧 @60fps）。第一版成片背景从纯绿
    // 一路变暗到灰褐（角点 (19,223,21) → (166,118,100)），整条报废；提示词补
    // 「亮度/饱和度全程不变，不要变暗、熄灯、暗角、滤镜」后第二版角点全程 (5,229,14) 稳定。
    // 打瞌睡会低头伏身，定格高度 376px（比基准小 5%），属预期。
    sleep: { url: '__DSH_PET_ASSET_OUTFIT_SCARF_SLEEP__', seconds: 5.02 },
    // 2026-12-14 即梦 Seedance 1.0 Fast（960² 源、60fps；角点全程 (10,223,14)→(2,233,12)，
    // 没有再渗出/变暗）。源片前 0.4s 有推进式变焦（角色 305→382px），循环会闪一下，
    // 所以 --start 26 切掉，剩 275 帧 = 4.58s，首尾差 11.3（与 idle 的 8.9 同档）。
    // 抬爪「招呼」定格高度 396px，透明 54%。
    alert: { url: '__DSH_PET_ASSET_OUTFIT_SCARF_ALERT__', seconds: 4.58 },
    // 2026-12-14 海螺 AI（MiniMax H3 / 768² / 24fps / 5.17s，35 贝壳一条）：
    // 源片角点 (0,228,7)→(0,226,9) 全程稳；提示词里写了「不许推近也不许拉远」，
    // 角色高度 93–95px 全程不漂（没有 alert 那条的推进变焦）。底部品牌条
    // (328,684,400,46) 与右下「AI生成」(598,608,122,40) 两处都用 --mask 挖掉，
    // **没有勾**「去除AI生成水印」。首尾差 1.88，循环最干净的一条。
    focus: { url: '__DSH_PET_ASSET_OUTFIT_SCARF_FOCUS__', seconds: 5.17 },
  },
  // 2026-12-15 第二件装扮（贝雷帽）开工。首帧 = 即梦 Seedream 5.5 图片模型现出的
  // 「戴深蓝贝雷帽」绿幕图（4 积分），再拿它当 Seedance 1.0 Fast 的首帧。
  beret: {
    // 即梦 Seedance 1.0 Fast（960²/60fps，5.02s）。源片角色高度 73–75/120 全程不漂，
    // 角点 G 223–230 稳；左上「AI生成」+ 右下「即梦AI」两处水印用 --mask 挖掉。
    // idle 只动呼吸和眨眼，平均绝对差 0.566（阈值 0.3），首尾差 7.86（与围巾 idle 8.9 同档）。
    idle: { url: '__DSH_PET_ASSET_OUTFIT_BERET_IDLE__', seconds: 5.02 },
    // 2026-12-15 即梦 Seedance 1.0 Fast（960²/60fps，5.02s 源）。低头思考时前爪慢慢合到
    // 胸前，源片首尾姿态差 14.98（近「有跳变」线），--start 30 切掉前 0.5s 后首尾差 11.3、
    // 剩 271 帧 = 4.52s；角点 G 222–231 稳，角色高度 72–75/120 不漂，平均绝对差 0.631。
    thinking: { url: '__DSH_PET_ASSET_OUTFIT_BERET_THINKING__', seconds: 4.52 },
    // 2026-12-15 即梦 Seedance 1.0 Fast（960²/60fps，5.02s）。提示词写死「纯绿+亮度饱和度
    // 全程不变 + 不许推近拉远」，角点 (48,199,30)±3 稳、角色高度 111/120 全程一致（无变焦）；
    // 平均绝对差 0.609，透明 55%，角色高 379–398px（中位 392），首尾差 8.60。
    sleep: { url: '__DSH_PET_ASSET_OUTFIT_BERET_SLEEP__', seconds: 5.02 },
    // 2026-12-16 即梦 Seedance 1.0 Fast（960²/60fps，5.02s 源）。角点 G 214–234 全程稳
    // （无渗出/变暗），角色高度 598–613/960 全程不漂（无变焦）；开头 0.75s 是抬头入戏，
    // 源片首尾差 12.18，--start 45 --frames 240 取 4.00s 后白底首尾差 7.01；
    // 平均绝对差 1.046，透明 56%，角色高 392–396px（中位 394）。
    alert: { url: '__DSH_PET_ASSET_OUTFIT_BERET_ALERT__', seconds: 4.0 },
    // 2026-12-16 即梦 Seedance 1.0 Fast（960²/60fps，5.02s 源）。角点 G 224–237 全程稳
    // （无渗出/变暗），角色高度 586–624/960（跳跃位移，无变焦）；源片首尾差 10.31（240p）。
    // 平均绝对差 4.141（蹦跳动作幅度大），透明 59%，角色高 367–398px（中位 386）。
    // 末帧是张嘴笑、首帧闭嘴站姿，循环接缝 11.96（与 thinking 11.19 同档，低于 15 跳变线）。
    celebrate: { url: '__DSH_PET_ASSET_OUTFIT_BERET_CELEBRATE__', seconds: 5.02 },
    // 2026-12-16 即梦 Seedance 1.0 Fast（960²/60fps，5.02s 源）。角点全程 G 224–237 稳
    // （t=0 略低 (48,198,32)，1s 起稳定 (67,200,26)±3，无渗出/变暗），角色高度 592–598/960
    // 全程不漂（无变焦）；首尾差 6.04，平均绝对差 0.613，透明 55%，角色高 393–398px（中位 396）。
    focus: { url: '__DSH_PET_ASSET_OUTFIT_BERET_FOCUS__', seconds: 5.02 },
  },
  // 2026-12-17 第三件装扮（圆框眼镜）开工：首帧用即梦 Seedream 5.5 参考 ref-768 现出
  // （4 积分），再拿它当 Seedance 1.0 Fast 的首帧。源片 960²/60fps/5.02s，角点全程
  // R 16–23 / G 218–226 / B 26–35 稳（无渗出/变暗），角色高度 565–569/960 不漂（无变焦）；
  // 左上「AI生成」+ 右下「即梦AI」两处水印用 --mask 挖掉。平均绝对差 1.198，透明 54%，
  // 角色高 393–400px（中位 395），白底首尾差 4.143。
  glasses: {
    idle: { url: '__DSH_PET_ASSET_OUTFIT_GLASSES_IDLE__', seconds: 5.02 },
    // 2026-12-17 即梦连续两次「视频生成失败」退款后，按值守手册换 LibTV CLI
    // （Seedance 2.0 Mini / 480p / 4s / 1:1 / 无声 → 640×640 24fps 无水印），
    // 复用同一张首帧 images/outfits/glasses-01.png（不重画）。角点全程稳、角色高度
    // 376–378/640 不漂（无变焦）；平均绝对差 1.204，透明 53%，角色高 394–397px（中位 395），
    // 首尾差 12.91（与已验收 beret:thinking 11.19 同档）。
    thinking: { url: '__DSH_PET_ASSET_OUTFIT_GLASSES_THINKING__', seconds: 4.04 },
    // 2026-12-17 即梦 Seedance 1.0 Fast（960² 源，121 帧 VFR 按 60fps 解码 301 帧 = 5.02s），
    // 复用 glasses-01.png 首帧。提示词写死镜头静止/不许变焦 + 背景与亮度饱和度全程不变，
    // 动作用「打瞌睡…然后又慢慢抬起一点」（避开「快睡着了」的夜景诱导词）；左上「AI生成」+
    // 右下「即梦AI」两处水印用 --mask 挖掉。角点稳定（t=0 略亮，1s 起稳定），无变焦；
    // 平均绝对差 1.012，透明 54%，角色高 390px（354–396，低头姿态），首尾差 7.33。
    sleep: { url: '__DSH_PET_ASSET_OUTFIT_GLASSES_SLEEP__', seconds: 5.02 },
    // 2026-12-18 即梦 Seedance 1.0 Fast（960² 源，121 帧 VFR 按 60fps 解码 301 帧 = 5.02s），
    // 复用 glasses-01.png 首帧。提示词写死镜头静止/不许变焦 + 背景与亮度饱和度全程不变；
    // --start 53 切掉开头 0.88s（源片首尾差 17.1，切后 4.98），剩 248 帧 = 4.13s。
    // 抬爪时手臂和脸之间夹住的内部纯绿缝用 --fill-inner-green inpaint 掉（逐帧检查 0 个绿像素）；
    // 左上「AI生成」+ 右下「即梦AI」两处水印用 --mask 挖掉。角点稳定、源片角色高度 896px 全程不漂（无变焦）；
    // 平均绝对差 1.298，透明 56%，角色高 394px（391–398），首尾差 4.98。
    alert: { url: '__DSH_PET_ASSET_OUTFIT_GLASSES_ALERT__', seconds: 4.13 },
    // 2026-12-18 即梦 Seedance 1.0 Fast（960² 源，121 帧 VFR 按 60fps 解码 301 帧 = 5.02s），
    // 复用 glasses-01.png 首帧。提示词写死镜头静止/不许变焦 + 背景与亮度饱和度全程不变；
    // 动作用「只蹦跳一次，然后回到正面站好」。左上「AI生成」+ 右下「即梦AI」用 --mask 挖掉，
    // 抬臂时被前景包住的内部纯绿用 --fill-inner-green inpaint（逐帧纯绿 0）。
    // 四角稳（G 216–223），角色高 358px（329–394，蹦跳中），透明 60%，平均绝对差 3.485，
    // 首尾差 11.36（与已验收 beret:celebrate 11.96 同档）。
    celebrate: { url: '__DSH_PET_ASSET_OUTFIT_GLASSES_CELEBRATE__', seconds: 5.02 },
    // 2026-12-19 即梦 Seedance 1.0 Fast（960² 源，121 帧 VFR 按 60fps 解码 301 帧 = 5.02s），
    // 复用 glasses-01-clean.png 首帧（12-18 10:30 Muse 去水印版）。提示词写死镜头静止/
    // 不许推近拉远 + 背景与亮度饱和度全程不变；源片前 1.25s 有轻微推进变焦（角色高
    // 568→600px），--start 75 切掉后剩 226 帧 = 3.77s，首尾差 6.75、角色高 389–398px（中位 393）。
    // 左上「AI生成」+ 右下「即梦AI」两处水印用 --mask 挖掉；--fill-inner-green 后逐帧纯绿残余 0。
    // 平均绝对差 0.745，透明 55%。
    focus: { url: '__DSH_PET_ASSET_OUTFIT_GLASSES_FOCUS__', seconds: 3.77 },
  },
  // 2026-12-19 第四件装扮（头戴式耳机）开工：Seedream 5.5 用 ref-768 现出
  // `images/outfits/headphones-01.png`（1536²，4 积分），再拿它当 Seedance 首帧。
  headphones: {
    // 2026-12-19 即梦 Seedance 1.0 Fast（960²/60fps，5.02s 源）。角点稳定（G 229±2），
    // 角色高度 644–658/960 全程不漂（无变焦）。头梁与头顶之间被围住的绿幕洞
    // 用 --fill-inner-green 的「大块内部绿挖透明」处理（<500px 的缝仍 inpaint）；
    // 左上「AI生成」+ 右下「即梦AI」两处水印用 --mask 挖掉。
    // 平均绝对差 1.110，透明 56%，角色高 394px（389–398），首尾差 12.17。
    idle: { url: '__DSH_PET_ASSET_OUTFIT_HEADPHONES_IDLE__', seconds: 5.02 },
    // 2026-12-20 即梦 Seedance 1.0 Fast（960²/60fps，5.02s，复用 headphones-01.png 首帧）。
    // 12-19 那条慢队列无成品未退款，12-20 00:00 回补后重提一次出片；角点稳定、无变焦；
    // --fill-inner-green 处理头梁内大块绿洞；QC 394px / 57% 透明 / 平均绝对差 0.576 / 5.02s。
    thinking: { url: '__DSH_PET_ASSET_OUTFIT_HEADPHONES_THINKING__', seconds: 5.02 },
    // 2026-12-20 即梦 Seedance 1.0 Fast（960²/60fps，5.02s，复用 headphones-01.png 首帧）。
    // 第一版背景从绿渗出成紫灰渐变（角点 (18,225,12)→(189,45,201)）整条报废；第二版
    // 提示词加「只能保持纯绿色，不要变成紫色、蓝色、灰色」后角点全程 G 231–247 稳定；
    // --fill-inner-green；QC 349px（342–397）/ 54% 透明 / 平均绝对差 1.026 / 5.02s；首尾差 8.93。
    sleep: { url: '__DSH_PET_ASSET_OUTFIT_HEADPHONES_SLEEP__', seconds: 5.02 },
    // 2026-12-20 即梦 Seedance 1.0 Fast（960²/60fps，5.02s，复用 headphones-01.png 首帧）。
    // 角点全程纯绿稳定（G 228–242），无变焦（角色高 383–397 稳定）；--fill-inner-green；
    // 左上「AI生成」+ 右下「即梦AI」--mask；QC 392px / 56% 透明 / 平均绝对差 2.284 / 5.02s；
    // 首尾差 13.80（与已验收 celebrate/thinking 同档）。
    alert: { url: '__DSH_PET_ASSET_OUTFIT_HEADPHONES_ALERT__', seconds: 5.02 },
    // 2026-12-22 即梦 Seedance 1.0 Fast（960²/60fps，复用 headphones-01.png 首帧）。
    // 源片末 0.8s 头转向侧面会让循环跳回正脸，--frames 260 切到 4.33s 后首尾差 9.43；
    // 角点 G 198–204 全程稳、无变焦；--fill-inner-green 处理头梁内绿洞；
    // QC 377px（346–393）/ 59% 透明 / 平均绝对差 6.552 / 4.33s。
    celebrate: { url: '__DSH_PET_ASSET_OUTFIT_HEADPHONES_CELEBRATE__', seconds: 4.33 },
    // 2026-12-22 即梦 Seedance 1.0 Fast（960²/60fps，5.02s，复用 headphones-01.png 首帧）。
    // 角点全程纯绿稳定（G 201–203），无变焦；--fill-inner-green 处理头梁内绿洞；
    // QC 393px（389–398）/ 56% 透明 / 平均绝对差 1.923 / 首尾差 5.58。
    focus: { url: '__DSH_PET_ASSET_OUTFIT_HEADPHONES_FOCUS__', seconds: 5.02 },
  },
  // 2026-12-21 第五件装扮（圣诞帽）首帧 `images/outfits/santa-01.png`（Seedream 5.5，4 积分）已出，
  // 2026-12-22 即梦 Seedance 1.0 Fast 从该首帧出第一条（idle）。
  santa: {
    // 2026-12-22 即梦 Seedance 1.0 Fast（960²/60fps，5.02s，复用 santa-01.png 首帧）。
    // 角点全程稳（G 183 左右）；--fill-inner-green；QC 392px（390–397）/ 56% 透明 /
    // 平均绝对差 0.765 / 首尾差 10.87。
    idle: { url: '__DSH_PET_ASSET_OUTFIT_SANTA_IDLE__', seconds: 5.02 },
    // 2026-12-22 即梦 Seedance 1.0 Fast（960²/60fps，复用 santa-01.png 首帧；01:12 提交的
    // 慢队列条目在 01:45 之后补出成品，12-22 06:00 轮下载）。源片 5.02s，全段首尾差 18.3，
    // --start 24 --frames 260 切到 4.33s 后首尾差 5.84；角点 G 182–186 全程稳、无变焦；
    // --fill-inner-green 处理前爪贴近脸颊的绿缝；QC 393px（390–397）/ 56% 透明 /
    // 平均绝对差 0.920 / 4.33s。
    thinking: { url: '__DSH_PET_ASSET_OUTFIT_SANTA_THINKING__', seconds: 4.33 },
    // 2026-12-23 即梦 Seedance 1.0 Fast（960²/60fps，5.02s，复用 santa-01.png 首帧）。
    // 角点全程稳（G 179–187）；--fill-inner-green；QC 381px（361–397，打哈欠/点头伏身）/
    // 56% 透明 / 平均绝对差 0.924 / 首尾差 12.01。
    sleep: { url: '__DSH_PET_ASSET_OUTFIT_SANTA_SLEEP__', seconds: 5.02 },
    // 2026-12-23 即梦 Seedance 1.0 Fast（960²/60fps，复用 santa-01.png 首帧）。
    // 全段 5.02s 首尾差 19.77，--start 58 --frames 221 切到 3.68s 后首尾差 10.08；
    // 角点 G 183–191 稳、无变焦；--fill-inner-green；QC 386px（376–397）/ 57% /
    // 平均绝对差 1.818 / 3.68s。
    alert: { url: '__DSH_PET_ASSET_OUTFIT_SANTA_ALERT__', seconds: 3.68 },
    // 2026-12-23 即梦 Seedance 1.0 Fast（960²/60fps，复用 santa-01.png 首帧）。
    // 全段 5.02s 首尾差 16.78，--start 67 --frames 232 切到 3.87s 后首尾差 13.01；
    // 角点 G 183–191 稳、无变焦；--fill-inner-green；QC 378px（358–396）/ 58% /
    // 平均绝对差 3.841 / 3.87s。
    celebrate: { url: '__DSH_PET_ASSET_OUTFIT_SANTA_CELEBRATE__', seconds: 3.87 },
    // 2026-12-23 即梦 Seedance 1.0 Fast（960²/60fps，复用 santa-01.png 首帧）。
    // 01:25 提交的慢队列条目满 30 分钟止损，06:00 复查已补出成品并下载；源片 5.02s
    // 全段首尾差 3.06（几乎静止，未切）；角点 G 179–189 稳、无变焦；--fill-inner-green；
    // QC 393px（388–398）/ 55% 透明 / 平均绝对差 0.742 / 5.02s。
    focus: { url: '__DSH_PET_ASSET_OUTFIT_SANTA_FOCUS__', seconds: 5.02 },
  },
  // 2026-12-24 第六件装扮（蓝色小书包）开工：首帧 `images/outfits/backpack-01.png`
  // 换成 Seedream 5.5 重画的正面版（4 积分；12-21 的 3/4 侧身旧版留 backpack-01-side.png），
  // 再拿它当 Seedance 1.0 Fast 的首帧。首条 idle 前两版各 10 分均报废（背景泛黄 / 角色走形），
  // 12-25 第 3 版通过；这里登记已验收的 idle / thinking / sleep / alert / celebrate。
  backpack: {
    // 2026-12-25 即梦 Seedance 1.0 Fast（960²/60fps，5.02s 源，复用正面 backpack-01.png 首帧）：
    // 第 3 版重出 idle（前两版报废：背景泛黄 / 0.5s 起角色走形）；提示词把颜色负向只约束
    // 背景（「不要偏色、泛黄或变暖」），并正面复述脸/五官/口鼻不变。角点全程 (64,205,25)
    // 稳；--fill-inner-green；全段首尾差 15.8，--start 26 --frames 275 切到 4.58s 后 3.16；
    // QC 392px（386–397）/ 55% 透明 / 平均绝对差 1.045 / 4.58s；白底拼图无绿缝/黑边/穿模。
    idle: { url: '__DSH_PET_ASSET_OUTFIT_BACKPACK_IDLE__', seconds: 4.58 },
    // 2026-12-25 即梦 Seedance 1.0 Fast（960²/60fps，5.02s 源，复用正面 backpack-01.png 首帧）：
    // 01:21 提交的慢队列在 06:00 复查已出片；角点 t=0 (69,204,27) → 全程 (64,205,22) 稳
    // （无泛黄/变紫）；--fill-inner-green；全段 301 帧 5.02s（未切）；QC 392px（350–397）/
    // 53% 透明 / 平均绝对差 0.824 / 5.02s；白底拼图无绿缝/黑边/穿模。
    sleep: { url: '__DSH_PET_ASSET_OUTFIT_BACKPACK_SLEEP__', seconds: 5.02 },
    // 2026-12-25 即梦 Seedance 1.0 Fast（960²/60fps，5.02s 源，复用正面 backpack-01.png 首帧）：
    // 06:06 提交、06:20 出片（约 14 分钟）；角点 (69,202,29) → (65,204,24) 稳；--fill-inner-green；
    // 全段首尾差 18.0，--start 9 --frames 240 切到 4.00s 后 12.48；QC 393px（384–398）/
    // 54% 透明 / 平均绝对差 1.160 / 4.00s；白底拼图无绿缝/黑边/穿模。
    alert: { url: '__DSH_PET_ASSET_OUTFIT_BACKPACK_ALERT__', seconds: 4.0 },
    // 2026-12-25 即梦 Seedance 1.0 Fast（960²/60fps，5.02s 源，复用正面 backpack-01.png 首帧）：
    // 06:37 提交、06:50 出片；角点 (68,202,29) → (63,204,24) 稳；--fill-inner-green；
    // 原片蹦跳的上下位移很大（并集 690px，按 396 定标会裁脚），改 --fit-height 358（缩放 0.603）
    // 把并集 416px 完整放进画布；全段 301 帧 5.02s，首尾差 5.35；QC 342px（316–360）/
    // 64% 透明 / 平均绝对差 3.460；白底拼图无绿缝/黑边/穿模，起跳/拍手/回正都在。
    celebrate: { url: '__DSH_PET_ASSET_OUTFIT_BACKPACK_CELEBRATE__', seconds: 5.02 },
    // 2026-12-24 即梦 Seedance 1.0 Fast（960²/60fps，5.02s 源，复用正面 backpack-01.png 首帧）：
    // 角点 (69,202,29) → 全程 (63,203,23) 稳（无泛黄/变暗）；--fill-inner-green；
    // 全段首尾差 19.6，--start 52 --frames 249 切到 4.15s 后 5.76；QC 387px（380–396）/
    // 51% 透明 / 平均绝对差 0.903 / 4.15s；白底拼图无绿缝/黑边/穿模。
    thinking: { url: '__DSH_PET_ASSET_OUTFIT_BACKPACK_THINKING__', seconds: 4.15 },
    // 2026-12-25 TapNow（Seedance 2.0 Mini / 1:1 / 480p / 5s，30 Tapies；640×640/24fps 源，
    // 首帧是清掉两角即梦水印后的 backpack-01）。提示词「专心盯着正前方，眉头微微皱起…」，
    // TapNow 自带的细眉线正好符合 focus 表情；--fps 24 --erode 1 --fill-inner-green（无水印，不用 --mask）；
    // 全段 121 帧 5.04s，首尾差 3.62；QC 397px（395–399）/ 52% 透明 / 平均绝对差 0.542 / 5.04s；
    // 白底拼图无绿缝/黑边/穿模。余额 121→88 Tapies。
    focus: { url: '__DSH_PET_ASSET_OUTFIT_BACKPACK_FOCUS__', seconds: 5.04 },
  },
}

function petStateVideo(characterId, state) {
  if (!petRegisteredSprite(characterId)) return null
  return PET_STATE_VIDEOS[state] ?? null
}

/** 装扮版状态视频；没有对应素材时返回 null（调用方回落到共用版）。 */
function petOutfitStateVideo(characterId, state, outfitId) {
  if (!petRegisteredSprite(characterId)) return null
  if (!outfitId || outfitId === 'none') return null
  return PET_OUTFIT_STATE_VIDEOS[outfitId]?.[state] ?? null
}

/** 闲时的状态视频（旧调用点 / 单测用这个名字）。 */
function petIdleVideo(characterId) {
  return petStateVideo(characterId, 'idle')
}

/** 胶片条 CSS：每只位图形象 × 每个回退动作各生成一份逐帧关键帧。 */
function petClipCss() {
  const blocks = []
  const characters = PET_CHARACTERS.filter((character) => character.kind === 'sprite').map((character) => character.id)
  for (const characterId of characters) {
    for (const [actionId, clip] of Object.entries(PET_ACTION_CLIPS)) {
      const total = clip.stepMs * clip.frames
      const name = `dsh-pet-clip-${characterId}-${actionId}`
      const frames = []
      for (let i = 0; i < clip.frames; i += 1) {
        const at = ((i * clip.stepMs) / total) * 100
        frames.push(`  ${at.toFixed(3)}% { background-position: ${-i * clip.frameW}px 0; }`)
      }
      blocks.push(`@keyframes ${name} {\n${frames.join('\n')}\n}`)
      blocks.push(
        `[data-char='${characterId}'] .dsh-pet-clip[data-clip='${actionId}'] { background-image: url("${clip.url}"); background-size: ${clip.frames * 100}% 100%; animation-name: ${name}; animation-duration: ${total}ms; }`,
      )
    }
  }
  return blocks.join('\n')
}

function petPreviewMarkup(id) {
  if (petIsSprite(id)) return '<span class="dsh-pet-sprite-thumb" aria-hidden="true"></span>'
  if (petIsAnim(id)) return '<span class="dsh-pet-anim-thumb" aria-hidden="true"></span>'
  const image = petImage(id)
  if (image) return `<img class="dsh-pet-image-thumb" src="${image.url}" alt="">`
  return petSvg(id, { decor: false })
}

/** 一个动作的 keyframes：每帧用 start% 定位，配合 steps(1, end) 得到离散换帧。 */
function petSpriteKeyframes(name, action, sprite) {
  const total = action.steps.reduce((sum, ms) => sum + ms, 0)
  let elapsed = 0
  const frames = action.steps.map((ms, col) => {
    const at = (elapsed / total) * 100
    elapsed += ms
    return `  ${at.toFixed(3)}% { background-position: ${-col * sprite.frameW}px ${-action.row * sprite.frameH}px; }`
  })
  return `@keyframes ${name} {\n${frames.join('\n')}\n}`
}

/**
 * 生成位图角色需要的全部 CSS（keyframes + 每个动作的 animation 绑定）。
 *
 * 为什么运行时生成而不是写死在 pet.css：动画表是「一份事实」，写两遍迟早对不上；
 * 这段 CSS 只有几 KB，注入一次留到页面生命周期结束。
 */
function petSpriteCss() {
  const blocks = []
  for (const character of PET_CHARACTERS) {
    const sprite = character.sprite
    if (!sprite) continue
    blocks.push(`[data-char='${character.id}'] .dsh-pet-sprite, [data-char='${character.id}'] .dsh-pet-sprite-thumb { background-image: url("${sprite.url}"); }`)
    // 缩略图按各自图集的列/行数缩放：写死 800%×1100% 只对 8×11 的图集成立
    blocks.push(
      `[data-char='${character.id}'] .dsh-pet-sprite-thumb { background-size: ${sprite.cols * 100}% ${sprite.rows * 100}%; }`,
    )
    const actions = { ...sprite.actions }
    if (sprite.idleSlow) actions.idleSlow = sprite.idleSlow
    for (const [key, action] of Object.entries(actions)) {
      const name = `dsh-pet-sprite-${character.id}-${key}`
      const total = action.steps.reduce((sum, ms) => sum + ms, 0)
      blocks.push(petSpriteKeyframes(name, action, sprite))
      blocks.push(
        `[data-char='${character.id}'] .dsh-pet-sprite[data-action='${key}'] { animation-name: ${name}; animation-duration: ${total}ms; }`,
      )
    }
  }
  return blocks.join('\n')
}

/**
 * 运行时注册自定义图集（图集导入用）。
 *
 * host 半把用户上传的图集存在 `~/.dsh/pet-skins/` 并通过 `/pet/skins` 列表返回；
 * 这里把它们当作 sprite 角色塞进 `PET_CHARACTERS`，之后 `petSpriteCss()` 会自然
 * 生成对应的 keyframes（overlay 里调一次 `petEnsureSpriteCss()` 即可生效）。
 *
 * 只接受 host 校验过的 id 形状（`skin-xxxxxxxx`），不认识的条目静默跳过 ——
 * 一条坏数据不该让整份皮肤列表失效。
 *
 * @param {Array<{id?: string, label?: string, rows?: number, mime?: string}>} skins
 * @returns {string[]} 实际新增的角色 id
 */
function petRegisterSkins(skins) {
  const added = []
  if (!Array.isArray(skins)) return added
  for (const skin of skins) {
    const id = String(skin?.id ?? '')
    if (!/^skin-[0-9a-f]{8}$/.test(id)) continue
    if (PET_CHARACTERS.some((character) => character.id === id)) continue
    const rows = Number(skin?.rows)
    if (!Number.isFinite(rows) || rows < 9 || rows > 11) continue
    // host 只保存 PNG / WebP；其它 mime 说明这条元数据已经坏了，注册出来只会是
    // 一只永远加载不出图的宠物，所以直接跳过。
    const mime = String(skin?.mime ?? 'image/webp')
    if (mime !== 'image/png' && mime !== 'image/webp') continue
    const ext = mime === 'image/png' ? 'png' : 'webp'
    const label = String(skin?.label ?? '').trim() || '自定义'
    PET_CHARACTERS.push({
      id,
      label: { zh: label, en: label },
      kind: 'sprite',
      custom: true,
      sprite: petSpritePack(`/pet/skins/${id}.${ext}`, { rows }),
    })
    added.push(id)
  }
  return added
}

/** 当前清单里所有位图角色（含运行时导入的），设置页用来区分「内置 / 自定义」。 */
function petSpriteIds() {
  return PET_CHARACTERS.filter((character) => character.sprite).map((character) => character.id)
}
