/**
 * dsh-pet — host 侧极简内存滑窗限流器（零依赖，可单测）。
 *
 * 只做一件事：给每个 key 记下窗口内最近 max 次调用时间；超了返回 allowed:false
 * 和距下次可用的毫秒数。状态只在当前 host 进程内存里，重启即清空；key 数量与
 * 每个 key 的时间戳数量都有上界，避免被随机 key/持续请求撑爆内存。
 */

/**
 * @param {{windowMs?: number, max?: number, maxKeys?: number, now?: () => number}} options
 */
export function createRateLimiter(options = {}) {
  const windowMs =
    Number.isFinite(options.windowMs) && options.windowMs > 0 ? options.windowMs : 60_000
  const max = Number.isInteger(options.max) && options.max > 0 ? options.max : 10
  const maxKeys = Number.isInteger(options.maxKeys) && options.maxKeys > 0 ? options.maxKeys : 256
  const now = typeof options.now === 'function' ? options.now : Date.now
  /** @type {Map<string, number[]>} */
  const hits = new Map()

  const prune = (current) => {
    const cutoff = current - windowMs
    for (const [key, timestamps] of hits) {
      const kept = timestamps.filter((at) => at > cutoff)
      if (kept.length === 0) hits.delete(key)
      else hits.set(key, kept)
    }
  }

  return {
    windowMs,
    max,
    /**
     * 记一次调用并判断是否放行；被拒绝的调用不占额度。
     * @param {string} key
     * @returns {{allowed: boolean, retryAfterMs: number, remaining: number}}
     */
    check(key) {
      const current = now()
      const cutoff = current - windowMs
      let timestamps = [...(hits.get(key) ?? [])].filter((at) => at > cutoff)

      if (timestamps.length >= max) {
        hits.set(key, timestamps)
        return {
          allowed: false,
          retryAfterMs: Math.max(0, timestamps[0] + windowMs - current),
          remaining: 0,
        }
      }

      // 被拒绝的 key 不新建条目；只有真正放行才可能新增 key
      if (!hits.has(key) && hits.size >= maxKeys) {
        prune(current)
        if (hits.size >= maxKeys) {
          // 仍然满：丢掉最早插入的 key（Map 保序），保住内存上界
          const oldest = hits.keys().next().value
          if (oldest !== undefined) hits.delete(oldest)
        }
      }

      timestamps.push(current)
      hits.set(key, timestamps)
      return { allowed: true, retryAfterMs: 0, remaining: max - timestamps.length }
    },
    reset() {
      hits.clear()
    },
    get size() {
      return hits.size
    },
  }
}
