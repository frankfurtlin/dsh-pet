#!/usr/bin/env python3
"""
cut-state-loop.py —— 从一条动作视频里切出一段能首尾相接的循环，当「状态视频」用。

为什么要它：图集协议一个状态只有 4~6 帧、`steps(1)` 硬切，看久了是幻灯片；而图集是
扁平 2D、动作视频是 3D 渲染，agent 一开始干活画风就会跳一次。所以常驻状态也走视频：
同一套 384×416 画布，换状态 = 换一条循环，画风和 idle 始终一致。

素材从已有的动作视频里切（那些是 3D、透明、同画布），切之前先扫一遍找「首尾帧最像」
的窗口，否则循环会跳一下。

用法：
  python3 scripts/cut-state-loop.py --src assets/anim-hop.webm   --frames 0:16  --out assets/state-hop.webm
  python3 scripts/cut-state-loop.py --src assets/anim-cheer.webm --frames 17:44 --out assets/state-cheer.webm
  python3 scripts/cut-state-loop.py --src assets/anim-cheer.webm --scan     # 只扫窗口，不产出

注意：**必须显式用 libvpx-vp9 解码**（`-c:v libvpx-vp9`）。ffmpeg 默认的 VP9 解码器会
丢掉 AlphaMode 那个透明层，重新编码出来的视频在浏览器里会变成一块绿底方块。
"""
from __future__ import annotations

import argparse
import pathlib
import subprocess
import sys

import numpy as np

CANVAS_W, CANVAS_H = 384, 416
FRAME_BYTES = CANVAS_W * CANVAS_H * 4


def decode_rgba(path: pathlib.Path) -> np.ndarray:
    """解码成 (n, H, W, 4) 的 RGBA。显式指定 libvpx-vp9 才能拿到 alpha。"""
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-c:v", "libvpx-vp9", "-i", str(path),
         "-pix_fmt", "rgba", "-f", "rawvideo", "-"],
        capture_output=True, check=True,
    ).stdout
    count = len(raw) // FRAME_BYTES
    if count == 0:
        sys.exit(f"解码失败或没有帧：{path}")
    return np.frombuffer(raw[: count * FRAME_BYTES], dtype=np.uint8).reshape(
        count, CANVAS_H, CANVAS_W, 4)


def seam_report(frames: np.ndarray) -> None:
    """扫所有长度 >= 一半的窗口，按首尾差排序 —— 用来挑循环段。"""
    total = len(frames)
    rows = []
    for length in range(max(6, total // 2), total + 1):
        for start in range(0, total - length + 1):
            seam = float(np.abs(
                frames[start].astype(np.float32) - frames[start + length - 1].astype(np.float32)
            ).mean())
            rows.append((seam, length, start))
    rows.sort()
    print(f"{'首尾差':>8}{'长度':>6}{'起点':>6}{'时长':>8}")
    for seam, length, start in rows[:10]:
        print(f"{seam:>8.2f}{length:>6}{start:>6}{length / 24:>7.2f}s")


def cut(src: pathlib.Path, start: int, end: int, out: pathlib.Path, crf: int) -> None:
    out.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run([
        "ffmpeg", "-v", "error", "-y",
        "-c:v", "libvpx-vp9", "-i", str(src),
        "-vf", f"trim=start_frame={start}:end_frame={end},setpts=PTS-STARTPTS",
        "-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-auto-alt-ref", "0",
        "-b:v", "0", "-crf", str(crf), "-row-mt", "1", "-an",
        str(out),
    ], check=True)
    frames = decode_rgba(out)
    seam = float(np.abs(
        frames[0].astype(np.float32) - frames[-1].astype(np.float32)).mean())
    coverage = float((frames[..., 3] > 16).mean())
    print(f"✓ {out}  {len(frames)} 帧 @24fps = {len(frames) / 24:.2f}s，"
          f"首尾差 {seam:.2f}，alpha 覆盖 {coverage:.3f}，"
          f"{out.stat().st_size / 1024:.0f}KB")


def main() -> None:
    root = pathlib.Path(__file__).resolve().parent.parent
    ap = argparse.ArgumentParser(description="从动作视频切出状态循环")
    ap.add_argument("--src", required=True, help="源动作视频，如 assets/anim-hop.webm")
    ap.add_argument("--frames", help="帧区间 start:end（end 不含），如 0:16")
    ap.add_argument("--out", help="产物路径，默认 assets/<src 名去掉 anim- 前缀>-loop.webm")
    ap.add_argument("--crf", type=int, default=34, help="VP9 质量，越小越清晰越大")
    ap.add_argument("--scan", action="store_true", help="只扫描最佳循环窗口")
    a = ap.parse_args()

    src = pathlib.Path(a.src)
    if not src.exists():
        src = root / a.src
    if not src.exists():
        sys.exit(f"找不到源视频：{a.src}")

    if a.scan:
        seam_report(decode_rgba(src))
        return
    if not a.frames:
        sys.exit("切循环要给 --frames start:end（先跑 --scan 挑窗口）")
    start_s, _, end_s = a.frames.partition(":")
    out = pathlib.Path(a.out) if a.out else root / "assets" / src.name.replace("anim-", "state-")
    cut(src, int(start_s), int(end_s), out, a.crf)


if __name__ == "__main__":
    main()
