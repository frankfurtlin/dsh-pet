#!/bin/bash
# dsh-pet 验收闸门：build + test + verify 一起放进独立 scope（pet-gate.slice）。
#
# 本地 Playwright 的无头 Chromium（chrome-headless-shell）和构建进程如果留在 dsh 服务的
# cgroup，会计入它的 3G MemoryMax；2026-12-19 00:00 的值守就在 verify 期间把 dsh anon
# 顶到 2417MB。这里用和转码相同的 systemd-run --scope 隔离整条闸门。
#
# 用法：npm run gate   （在仓库根目录；PLAYWRIGHT_PATH 默认路径在 package.json 的 verify 脚本里）
set -euo pipefail

exec bash scripts/isolated.sh bash -c 'npm run build && npm test && npm run verify'
