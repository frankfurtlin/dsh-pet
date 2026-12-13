/**
 * 手感层：视频负责「整只换姿势」，这一层负责「你碰它时的即时反馈」。
 *
 * 为什么需要它：状态/动作视频都是**预录的整段画面**，播放时组里上一个人能做的只有
 * `currentTime = 0`。点它、按它、把它甩出去都没有任何反馈，看起来就像在播片。
 * 官方 dsh-pet 用的是同一个办法：视频照播，另外在 `<video>` 外层用 rAF 写 transform
 * 做 Q 弹、倾斜、甩抛——视频不会知道这一层存在，两者也不打架。
 *
 * 本文件的边界：
 *   · 只写 figure 上的 `scale` / `rotate` 两个**独立 transform 属性**（不是 transform
 *     简写），所以 `.dsh-pet-figure` 原有的 `transform: scale(--pet-scale)` 和拖拽时的
 *     1.06 放大照常生效，互不覆盖；
 *   · 甩抛的位置积分是纯函数（petFeelFlightStep），不碰 DOM，单测直接喂边界；
 *   · 不碰视频元素本身：视频层内部怎么动由素材决定，这一层只在外面加"形变"。
 */

/** 手感参数。都是「看着差不多」的物理量，不是精密仿真。 */
const PET_FEEL = {
  /** 速度衰减（1/s）：v *= e^(-friction·dt)，4.5 大约 0.6s 甩出 220px。 */
  friction: 4.5,
  /** 撞到视口边缘的速度保留比例。 */
  restitution: 0.38,
  /** 低于这个速度（px/s）就算停下，别让最后一两像素抖着走。 */
  stopSpeed: 30,
  /** 甩抛初速上限（px/s）：再快也不是"甩宠物"，是扔飞镖。 */
  maxThrow: 1500,
  /** 松手前静止超过这么久（ms）就判定为「放下」，不是「甩出去」。 */
  throwHoldGap: 60,
  /** 速度取样窗口（ms）：只认最近这段时间里的位移。 */
  throwWindow: 160,
  /** 窗口内位移不足这么多像素也不甩，防手抖。 */
  throwMinDistance: 6,
  /** 触发甩抛的最低速度（px/s）。 */
  throwMinSpeed: 320,
  /** 拖拽倾斜的最大角度（deg）与达到最大值所需速度（px/s）。 */
  tiltMax: 8,
  tiltSpeed: 900,
  /** 各种挤压的最大压缩比例（0–1，0.14 = 压扁 14%）与时长（ms）。 */
  pressDepth: 0.07,
  pressMs: 160,
  tapDepth: 0.14,
  tapMs: 280,
  /** 落地/撞边的压缩比例 = 撞击速度 / landSpeed，夹在 [landMin, landMax]。 */
  landSpeed: 2600,
  landMin: 0.05,
  landMax: 0.26,
  landMs: 380,
}

/** 夹取。浮点玩具用，别用 Math.min/max 写三遍。 */
function petFeelClamp(value, min, max) {
  if (!Number.isFinite(value)) return min
  return value < min ? min : value > max ? max : value
}

/** 单调时钟（ms）：pointer 事件、rAF 与手感层共用同一个时间基准。 */
function petFeelNow() {
  return typeof performance === 'object' && performance && typeof performance.now === 'function'
    ? performance.now()
    : Date.now()
}

/**
 * 挤压曲线：0 → 1 → 0 的一个脉冲（sin 半周 + 一点反向回弹）。
 *
 * @param {number} t 归一化时间，0–1。
 * @returns {number} 0–1 的挤压量；区间外返回 0。
 */
function petFeelSquashAmount(t) {
  if (!(t > 0) || !(t < 1)) return 0
  return Math.sin(Math.PI * t)
}

/**
 * 拖拽倾斜角：横向速度 → 角度，左右对称，超过上限就钉住。
 *
 * @param {number} vx 水平速度（px/s）。
 * @returns {number} -tiltMax ~ +tiltMax 的角度。
 */
function petFeelTilt(vx) {
  const speed = Number(vx)
  if (!Number.isFinite(speed)) return 0
  return petFeelClamp(speed / PET_FEEL.tiltSpeed, -1, 1) * PET_FEEL.tiltMax
}

/**
 * 从指针采样里估一个甩抛速度。
 *
 * 三个"不甩"的条件，都是为了别把普通放置误判成甩：
 *   · 松手前已经停住（最后一帧距今 > throwHoldGap）；
 *   · 窗口里只有一个样本 / 采样间隔不足一帧；
 *   · 位移太小或速度低于 throwMinSpeed。
 *
 * @param {{ t: number, x: number, y: number }[]} samples 采样（按时间升序）。
 * @param {number} now 松手时刻（ms，与样本同一个时钟）。
 * @returns {{ vx: number, vy: number } | null} 速度（px/s），不甩时为 null。
 */
function petFeelThrowSpeed(samples, now) {
  const list = Array.isArray(samples) ? samples : []
  if (list.length < 2) return null
  const last = list[list.length - 1]
  const hold = now - last.t
  if (!(hold >= 0) || hold > PET_FEEL.throwHoldGap) return null
  let first = null
  for (let i = list.length - 2; i >= 0; i -= 1) {
    if (last.t - list[i].t > PET_FEEL.throwWindow) break
    first = list[i]
  }
  if (!first) return null
  const seconds = (last.t - first.t) / 1000
  // 采样间隔只挡"同一帧里的两个点"（浏览器合并事件时 dt 可能是 0）；真实用户与
  // 自动化各按自己的节奏给点，只要窗口里能连出一条线段就算得出来。
  if (seconds < 0.004) return null
  const dx = last.x - first.x
  const dy = last.y - first.y
  if (Math.hypot(dx, dy) < PET_FEEL.throwMinDistance) return null
  let vx = dx / seconds
  let vy = dy / seconds
  const speed = Math.hypot(vx, vy)
  if (speed < PET_FEEL.throwMinSpeed) return null
  if (speed > PET_FEEL.maxThrow) {
    const scale = PET_FEEL.maxThrow / speed
    vx *= scale
    vy *= scale
  }
  return { vx, vy }
}

/**
 * 甩抛的一帧：指数摩擦 + 撞边反弹。
 *
 * 纯函数：不读时钟、不摸 DOM，dt 与边界都由调用方给，所以单测可以逐帧推演。
 *
 * @param {{ x: number, y: number, vx: number, vy: number }} point 当前位置与速度（px、px/s）。
 * @param {number} dt 距上一帧的秒数（调用方已经夹过上限）。
 * @param {{ minX: number, maxX: number, minY: number, maxY: number }} bounds 可移动范围（px）。
 * @returns {{ x: number, y: number, vx: number, vy: number, bounce: number, stopped: boolean }}
 *   `bounce` 是这一帧撞边时的撞击速度（px/s），没撞就是 0，调用方拿它压扁一下。
 */
function petFeelFlightStep(point, dt, bounds) {
  const step = petFeelClamp(Number(dt), 0, 0.05)
  const friction = Math.exp(-PET_FEEL.friction * step)
  let vx = (Number(point.vx) || 0) * friction
  let vy = (Number(point.vy) || 0) * friction
  let x = (Number(point.x) || 0) + vx * step
  let y = (Number(point.y) || 0) + vy * step
  let bounce = 0

  if (bounds) {
    if (x < bounds.minX) {
      bounce = Math.max(bounce, Math.abs(vx))
      x = bounds.minX
      vx = Math.abs(vx) * PET_FEEL.restitution
    } else if (x > bounds.maxX) {
      bounce = Math.max(bounce, Math.abs(vx))
      x = bounds.maxX
      vx = -Math.abs(vx) * PET_FEEL.restitution
    }
    if (y < bounds.minY) {
      bounce = Math.max(bounce, Math.abs(vy))
      y = bounds.minY
      vy = Math.abs(vy) * PET_FEEL.restitution
    } else if (y > bounds.maxY) {
      bounce = Math.max(bounce, Math.abs(vy))
      y = bounds.maxY
      vy = -Math.abs(vy) * PET_FEEL.restitution
    }
  }

  const stopped = Math.hypot(vx, vy) < PET_FEEL.stopSpeed || step <= 0
  return { x, y, vx: stopped ? 0 : vx, vy: stopped ? 0 : vy, bounce, stopped }
}

/**
 * 浏览器能不能把「透明 webm」播成透明。
 *
 * 实测结论（官方 dsh-pet 的 README 也这么写）：macOS/iOS 的 WebKit 能解码 VP9，但会
 * **丢掉 alpha**，表现成一块黑底盖住宠物。这不是"能不能解码"的问题，`canPlayType`
 * 查不出来，只能按渲染引擎判断。所以 Safari 上干脆不放视频，退回图集——扁 2D 也比黑框好。
 *
 * @param {string} ua navigator.userAgent。
 * @returns {boolean} true = 透明视频可信；false = 应该退回图集。
 */
function petFeelVideoAlphaSafe(ua) {
  const text = String(ua ?? '')
  if (text === '') return true
  // iOS 上所有浏览器（含 CriOS / FxiOS / EdgiOS）都是 WebKit，同样丢 alpha。
  if (/iPhone|iPad|iPod/i.test(text)) return false
  // Chromium 系与 Firefox 原生支持 VP9-alpha（桌面端 Electron 也在这一支）。
  if (/Chrome|Chromium|Edg\/|OPR\/|Firefox\//i.test(text)) return true
  // 余下按 WebKit 处理，且只对 macOS 下结论。
  return !/Macintosh|Mac OS X/i.test(text)
}

/**
 * 手感驱动器：把挤压/倾斜写进 figure 的 CSS 变量，按需开 rAF、没事就停。
 *
 * 一个宠物一个实例。`motionOn()` 返回 false（关动效 / 系统 reduced motion）时
 * 所有方法都变成空操作，并把变量复位——用户要的是"别动"，不是"动得小一点"。
 *
 * @param {{ figure: HTMLElement, motionOn?: () => boolean }} options
 */
function petCreateFeel(options) {
  const figure = options?.figure ?? null
  const motionOn = typeof options?.motionOn === 'function' ? options.motionOn : () => true
  const rafOn = () => typeof requestAnimationFrame === 'function'
  const rafOff = () => typeof cancelAnimationFrame === 'function'

  /** 进行中的挤压脉冲：{ start, ms, depth }，null 表示没有。 */
  let pulse = null
  /** 当前倾斜角（deg）与目标角，指数趋近。 */
  let tilt = 0
  let tiltTarget = 0
  let raf = 0
  let lastFrame = 0

  const write = (sx, sy, deg) => {
    if (!figure || !figure.style) return
    figure.style.setProperty('--pet-sx', sx.toFixed(4))
    figure.style.setProperty('--pet-sy', sy.toFixed(4))
    figure.style.setProperty('--pet-tilt', `${deg.toFixed(2)}deg`)
  }

  const frame = (timestamp) => {
    const stamp = Number.isFinite(timestamp) ? timestamp : petFeelNow()
    const dt = petFeelClamp((stamp - lastFrame) / 1000, 0, 0.05)
    lastFrame = stamp
    if (pulse && stamp - pulse.start >= pulse.ms) pulse = null
    const amount = pulse ? petFeelSquashAmount((stamp - pulse.start) / pulse.ms) : 0
    const depth = pulse ? pulse.depth : 0
    const ease = Math.min(1, dt * 16)
    tilt += (tiltTarget - tilt) * ease
    write(1 + amount * depth * 0.75, 1 - amount * depth, tilt)
    // 挤压播完、倾斜也回正了，就把 rAF 停掉：桌宠常驻页面，不能留一条空转的循环。
    if (!pulse && Math.abs(tilt) < 0.05 && Math.abs(tiltTarget) < 0.05) {
      tilt = 0
      write(1, 1, 0)
      raf = 0
      return
    }
    raf = requestAnimationFrame(frame)
  }

  const ensure = () => {
    if (!figure || !figure.style || !motionOn() || !rafOn()) return
    if (raf) return
    lastFrame = petFeelNow()
    raf = requestAnimationFrame(frame)
  }

  const squash = (depth, ms) => {
    if (!motionOn()) return
    pulse = { start: petFeelNow(), ms: Math.max(80, Number(ms) || PET_FEEL.tapMs), depth: petFeelClamp(depth, 0, 1) }
    ensure()
  }

  return {
    /** 指针按下去：预压一下，让人知道"抓到了"。 */
    press() {
      squash(PET_FEEL.pressDepth, PET_FEEL.pressMs)
    },
    /** 点一下：回弹。 */
    tap() {
      squash(PET_FEEL.tapDepth, PET_FEEL.tapMs)
    },
    /** 落地/撞边：按撞击速度决定压多深。 */
    land(speed) {
      const depth = petFeelClamp(Number(speed) / PET_FEEL.landSpeed, PET_FEEL.landMin, PET_FEEL.landMax)
      squash(depth, PET_FEEL.landMs)
    },
    /** 拖拽倾斜（deg）。 */
    tiltTo(deg) {
      tiltTarget = petFeelClamp(Number(deg) || 0, -PET_FEEL.tiltMax, PET_FEEL.tiltMax)
      ensure()
    },
    /** 松手回正。 */
    stopTilt() {
      tiltTarget = 0
      ensure()
    },
    /** 立刻复位（隐藏标签页、关动效、卸载时用）。 */
    reset() {
      pulse = null
      tilt = 0
      tiltTarget = 0
      if (raf && rafOff()) cancelAnimationFrame(raf)
      raf = 0
      write(1, 1, 0)
    },
    destroy() {
      this.reset()
    },
  }
}
