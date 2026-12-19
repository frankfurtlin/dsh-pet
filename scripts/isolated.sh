#!/bin/bash
# 用法：scripts/isolated.sh <command...>
#
# 把命令放进 pet-gate.slice 的临时 scope（MemoryMax=2G）里跑；如果已经在这个 slice 内，
# 就直接 exec，避免 npm run gate 里的 build/test/verify 再各自套一层。
#
# 背景：本地 Playwright 的 chrome-headless-shell 和构建进程如果留在 dsh 服务的 cgroup，
# 会计入它的 3G MemoryMax（2026-12-19 00:00 值守期间 verify 把 dsh anon 顶到 2417MB）。
set -euo pipefail

if grep -q '/pet.slice/pet-gate.slice/' /proc/self/cgroup 2>/dev/null; then
  exec "$@"
fi

exec systemd-run --scope --slice=pet-gate.slice \
  -p MemoryMax=2G -p MemorySwapMax=256M -- "$@"
