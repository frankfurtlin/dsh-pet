#!/usr/bin/env python3
"""
video-to-webm.py —— 把一段绿幕动作视频转成「原生动作视频」（透明 VP9 WebM）

背景：胶片条（video-to-clip.py）受 192×208 单格和固定帧数限制，动作看起来像
      「几张关键帧在跳」。这个脚本走另一条路：输出一条带 alpha 的 VP9 WebM，
      浏览器用 <video> 直接播，帧率、时长都不受图集协议约束。

用法：
  /usr/bin/python3 scripts/video-to-webm.py --video /tmp/cheer.mp4 --action cheer
  /usr/bin/python3 scripts/video-to-webm.py --video /tmp/cheer.mp4 --action cheer \
      --start 49 --frames 30
  # 绿幕中途变色/漂移（如 2026-12-26 redpacket 源片 1.6s 后变黄褐）：
  /usr/bin/python3 scripts/video-to-webm.py --video /tmp/drift.mp4 --action redpacket \
      --fps 137 --erode 1 --fill-inner-green --key-mode adaptive

约定（关键）：
  - 画布固定 384×416（= 位图单格 192×208 的 2 倍），角色高度 396px、脚底基线 406px
    —— 与图集「角色高 198 / 基线 203」完全同构，渲染层只要把 <video> 当 192×208
    的层摆（width:192px;height:208px），就会和 .dsh-pet-sprite 严丝合缝对齐。
  - 尺度全片段只算一次（取角色高度中位数），动作里的变大变小（跳起/下蹲）保留。
  - 抠像同 video-to-clip.py：只去掉与边界连通的绿底，避免误抠角色内部。
  - 产物默认 `assets/anim-<action>.webm`（扁平目录，build.mjs 的占位符只认这一层）。
"""
from __future__ import annotations

import argparse
import glob
import importlib.util
import pathlib
import subprocess
import sys
import tempfile

import cv2
import numpy as np

HERE = pathlib.Path(__file__).resolve().parent
_spec = importlib.util.spec_from_file_location("video_to_clip", HERE / "video-to-clip.py")
v2c = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(v2c)

CELL_W, CELL_H = 192, 208          # 与图集单格一致
CHAR_H, BASELINE = 198, 203        # 与图集里角色高度/脚底基线一致
SS = 2                             # 超采样倍率
CANVAS_W, CANVAS_H = CELL_W * SS, CELL_H * SS
CANVAS_CHAR_H, CANVAS_BASELINE = CHAR_H * SS, BASELINE * SS


def parse_masks(spec: str | None) -> list[tuple[int, int, int, int]]:
    """`--mask x,y,w,h`（可重复，分号分隔）：抠像后把这些矩形直接挖空。

    用途：生成模型常在画面角落压一个「AI生成」水印，抠绿抠不掉它（水印是半透明白，
    不是纯绿）。水印不会压在角色身上时，把这块 alpha 清零最干净。
    """
    if not spec:
        return []
    rects = []
    for part in spec.split(";"):
        part = part.strip()
        if not part:
            continue
        try:
            x, y, w, h = (int(v) for v in part.split(","))
        except ValueError:
            sys.exit(f"--mask 格式应为 x,y,w,h（可多个用 ; 分隔），收到：{part}")
        rects.append((x, y, w, h))
    return rects


INNER_HOLE_MIN = 500  # 源片分辨率下，>=500px 的内部纯绿视为「被轮廓包住的背景洞」，其余当细缝


def fill_inner_green(bgr: np.ndarray, rgba: np.ndarray, key_fn=None) -> np.ndarray:
    """处理被角色轮廓包住的纯绿区域。

    `key_green` 只从画面边界 flood fill 背景，内部绿区与外部背景不连通时会原样保留：
    - 细缝（如抬爪时手臂和脸之间的亮绿线，<= 几百 px）：膨胀 2px 后 inpaint 相邻角色色，
      再重新抠像；不改阈值、不碰外轮廓。
    - 大块（如耳机头梁与头顶之间被围住的绿幕洞，>= INNER_HOLE_MIN）：这不是「缝」，
      是应该透出背景的洞；inpaint 会糊成一片假色。直接挖掉 alpha（边缘轻微外扩 + 去绿溢），
      让它真正透明。
    输入 `rgba` 来自同帧 `v2c.key_green(bgr)`。
    """
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
    hh, ss, vv = cv2.split(hsv)
    inner = ((hh >= 35) & (hh <= 95) & (ss > 150) & (vv > 80) & (rgba[..., 3] > 200)).astype(np.uint8)
    if not inner.any():
        return rgba
    count, labels, stats, _ = cv2.connectedComponentsWithStats(inner, 8)
    small = np.zeros_like(inner)
    holes = []
    for index in range(1, count):
        if stats[index, cv2.CC_STAT_AREA] >= INNER_HOLE_MIN:
            holes.append(index)
        else:
            small[labels == index] = 1

    if small.any():
        mask = cv2.dilate(small, np.ones((5, 5), np.uint8)) * 255
        patched = cv2.inpaint(bgr, mask, 3, cv2.INPAINT_TELEA)
        rgba = (key_fn or v2c.key_green)(patched)

    if holes:
        hole = np.isin(labels, holes).astype(np.uint8)
        hole_d = cv2.dilate(hole, np.ones((5, 5), np.uint8)).astype(bool)
        rgba[..., 3][hole_d] = 0
        # 洞边缘的去绿溢：把 G 压到 max(R,B) 附近，避免一圈绿边留在白底上
        band = cv2.dilate(hole_d.astype(np.uint8), np.ones((7, 7), np.uint8)).astype(bool) & ~hole_d
        band &= rgba[..., 3] > 0
        rb = np.maximum(rgba[..., 0].astype(np.float32), rgba[..., 2].astype(np.float32))
        green = rgba[..., 1].astype(np.float32)
        rgba[..., 1] = np.clip(np.where(band, np.minimum(green, rb * 1.01), green), 0, 255).astype(np.uint8)
    return rgba


ADAPTIVE_BG_DIST = 42       # 与逐帧边缘背景色的最大 RGB 欧氏距离
ADAPTIVE_MIN_AREA = 500     # 低于此面积的孤立前景块当压缩噪点删掉（源片 960² 实测）


def key_adaptive(bgr: np.ndarray) -> np.ndarray:
    """逐帧从画面边缘估背景色的抠像（适配绿幕中途变色/漂移）。

    取边缘 8px 的中位色作为该帧背景色；与背景色距离 < ADAPTIVE_BG_DIST、且能从
    8 个边界种子 flood fill 到的区域记作背景；删掉 < ADAPTIVE_MIN_AREA 的孤立
    噪点块；前景边缘把颜色向背景反方向轻推（去混色溢色）。返回 RGBA，与
    v2c.key_green 同格式。源片必须背景均匀、角色与背景有颜色差，只适合
    「绿幕漂移/下半段变色」这类场景，不替代默认绿幕 key。
    """
    h, w = bgr.shape[:2]
    b = 8
    border = np.concatenate([
        bgr[:b].reshape(-1, 3), bgr[-b:].reshape(-1, 3),
        bgr[:, :b].reshape(-1, 3), bgr[:, -b:].reshape(-1, 3),
    ])
    bg = np.median(border, axis=0)
    diff = np.linalg.norm(bgr.astype(np.float32) - bg, axis=2)
    bgmask = (diff < ADAPTIVE_BG_DIST).astype(np.uint8)
    ff = bgmask.copy()
    m = np.zeros((h + 2, w + 2), np.uint8)
    for x, y in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1),
                 (w // 2, 0), (w // 2, h - 1), (0, h // 2), (w - 1, h // 2)]:
        if ff[y, x] == 1:
            cv2.floodFill(ff, m, (x, y), 2)
    bg2 = ff == 2
    fg = (~bg2).astype(np.uint8)
    count, labels, stats, _ = cv2.connectedComponentsWithStats(fg, 8)
    clean = np.zeros_like(fg)
    for idx in range(1, count):
        if stats[idx, cv2.CC_STAT_AREA] >= ADAPTIVE_MIN_AREA:
            clean[labels == idx] = 1
    band = (cv2.dilate(bg2.astype(np.uint8), np.ones((5, 5), np.uint8)) & clean).astype(bool)
    out = bgr.astype(np.float32).copy()
    delta = out - bg
    out[band] = np.clip(bg + delta[band] * 1.25, 0, 255)
    alpha = cv2.GaussianBlur(clean.astype(np.float32) * 255, (3, 3), 0)
    return np.dstack([out[..., 2], out[..., 1], out[..., 0], alpha]).astype(np.uint8)


def load_frames(video: pathlib.Path, tmp: pathlib.Path, masks: list[tuple[int, int, int, int]], erode: int = 0, fill_green: bool = False, key_mode: str = "green") -> list[np.ndarray]:
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(video), str(tmp / "f%04d.png")],
                   check=True)
    files = sorted(tmp.glob("f*.png"))
    if not files:
        sys.exit("抽帧失败")
    frames = []
    key_fn = key_adaptive if key_mode == "adaptive" else v2c.key_green
    for f in files:
        bgr = cv2.imread(str(f))
        rgba = key_fn(bgr)
        if fill_green:
            rgba = fill_inner_green(bgr, rgba, key_fn)
        for x, y, w, h in masks:
            rgba[max(0, y):max(0, y) + max(0, h), max(0, x):max(0, x) + max(0, w), 3] = 0
        if erode > 0:
            # 收边：抠像后轮廓外侧常留一圈「角色色 × 绿」的混色，浅色背景上看着像描边。
            # 把 alpha 腐蚀掉 1~2 像素，再柔和一下，比加大抠像阈值更不容易啃到主体。
            alpha = rgba[..., 3]
            alpha = cv2.erode(alpha, np.ones((3, 3), np.uint8), iterations=erode)
            rgba[..., 3] = cv2.GaussianBlur(alpha, (3, 3), 0)
        frames.append(rgba)
    return frames


def compose(keyed: list[np.ndarray], fit_height: float = 0) -> tuple[list[np.ndarray], float]:
    boxes = [v2c.bbox(rgba) for rgba in keyed]
    valid = [b for b in boxes if b]
    if not valid:
        sys.exit("整段都没抠出角色（alpha 全空）")
    heights = [b[3] - b[2] for b in valid]
    if fit_height > 0:
        # 固定高度模式：按「第一帧」（通常是站立静止帧）的角色高度定标，
        # 并集的宽/高都不再参与缩放。打滚、翻滚这类水平位移大的动作，
        # 并集会把整条压小一圈（实测压到 0.41），人看着就是「滚一下缩一半」。
        # 代价是躺倒的瞬间会超出画布被裁掉一点边，比整条缩水好得多。
        # 取「最高的一帧」当尺子：打滚/翻滚时大部分帧是躺倒的，第一帧往往已经
        # 开始侧身，按它定标会让站起来的帧顶出画布。最高的那帧就是站直的样子。
        tallest = max(valid, key=lambda b: b[3] - b[2])
        scale = fit_height / float(max(1, tallest[3] - tallest[2]))
    else:
        scale = CANVAS_CHAR_H / float(np.median(heights))

    # 全片段统一裁切区：并集 bbox，保住跳起/下蹲的位移
    x0 = min(b[0] for b in valid)
    x1 = max(b[1] for b in valid)
    y0 = min(b[2] for b in valid)
    y1 = max(b[3] for b in valid)

    nw = max(1, round((x1 - x0) * scale))
    if nw > CANVAS_W and fit_height <= 0:  # 手臂张太开时按宽度收一下（固定高度模式不缩）
        scale *= CANVAS_W / nw
        nw = CANVAS_W

    # 跳起/滚动这类位移大的动作，并集高度会超过画布：再按高度收一次，
    # 保证任何一帧都完整落在画布内（双脚贴基线，头顶留 4px 余量）。
    nh_union = max(1, round((y1 - y0) * scale))
    if nh_union > CANVAS_H - 8 and fit_height <= 0:
        scale *= (CANVAS_H - 8) / nh_union

    out = []
    for rgba in keyed:
        crop = rgba[y0:y1, x0:x1]
        nh = max(1, round(crop.shape[0] * scale))
        nw_i = max(1, round(crop.shape[1] * scale))
        interp = cv2.INTER_AREA if scale < 1 else cv2.INTER_LANCZOS4
        resized = cv2.resize(crop, (nw_i, nh), interpolation=interp)
        canvas = np.zeros((CANVAS_H, CANVAS_W, 4), np.uint8)
        px = (CANVAS_W - nw_i) // 2
        py = max(0, CANVAS_BASELINE - nh)
        # 固定高度模式下躺倒的帧会比画布宽（那是刻意的：宁可裁边也不整条缩水），
        # 这里按可见区域裁剪后贴上去，而不是让 numpy 直接越界报错。
        dx0, dy0 = max(0, px), max(0, py)
        dx1, dy1 = min(CANVAS_W, px + nw_i), min(CANVAS_H, py + nh)
        if dx1 > dx0 and dy1 > dy0:
            sx0, sy0 = dx0 - px, dy0 - py
            canvas[dy0:dy1, dx0:dx1] = resized[sy0:sy0 + (dy1 - dy0), sx0:sx0 + (dx1 - dx0)]
        out.append(canvas)
    return out, scale


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--video", required=True)
    ap.add_argument("--action", required=True, help="动作 id，如 cheer / hop / redpacket")
    ap.add_argument("--start", type=int, default=0, help="起始帧（0 起）")
    ap.add_argument("--frames", type=int, default=0, help="取多少帧，0 = 到结尾")
    ap.add_argument("--fps", type=float, default=16.0, help="源视频帧率（也写进 webm）")
    ap.add_argument("--crf", type=int, default=34, help="VP9 质量，越小越清晰越大")
    ap.add_argument("--erode", type=int, default=0, help="抠像后把 alpha 腐蚀几像素，去掉边缘混色描边（0 = 不处理）")
    ap.add_argument("--mask", help="抠像后挖空的矩形 x,y,w,h（水印位置；多个用 ; 分隔，坐标按源视频像素）")
    ap.add_argument("--fill-inner-green", action="store_true",
                    help="把被前景包住、边界 flood fill 抠不到的纯绿残块 inpaint 掉（抬爪贴近脸时常见）")
    ap.add_argument("--fit-height", type=float, default=0,
                    help="按第一帧的角色高度定标（像素），不随并集缩放；打滚这类横向位移大的动作用")
    ap.add_argument("--key-mode", choices=("green", "adaptive"), default="green",
                    help="抠像方式：green=原绿幕阈值（默认）；adaptive=逐帧从边缘估背景色，适配绿幕中途变色/漂移")
    ap.add_argument("--out")
    a = ap.parse_args()

    with tempfile.TemporaryDirectory() as td:
        keyed = load_frames(pathlib.Path(a.video), pathlib.Path(td), parse_masks(a.mask), a.erode, a.fill_inner_green, a.key_mode)

    span = keyed[a.start:]
    if a.frames > 0:
        span = span[:a.frames]
    if not span:
        sys.exit("取帧范围为空")
    frames, scale = compose(span, a.fit_height)

    cover = float(np.mean([(f[..., 3] > 20).mean() for f in frames]))
    print(f"{a.action}: {len(frames)} 帧 @ {a.fps:g}fps = {len(frames) / a.fps:.2f}s，"
          f"缩放 {scale:.3f}，画布 {CANVAS_W}×{CANVAS_H}，alpha 覆盖 {cover:.3f}")

    out = pathlib.Path(a.out or f"assets/anim-{a.action}.webm")
    out.parent.mkdir(parents=True, exist_ok=True)
    raw = b"".join(np.ascontiguousarray(f[..., [0, 1, 2, 3]]).tobytes() for f in frames)
    cmd = [
        "ffmpeg", "-y", "-loglevel", "error",
        "-f", "rawvideo", "-pix_fmt", "rgba",
        "-s", f"{CANVAS_W}x{CANVAS_H}", "-r", f"{a.fps:g}", "-i", "-",
        "-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-auto-alt-ref", "0",
        "-b:v", "0", "-crf", str(a.crf), "-row-mt", "1", "-an",
        str(out),
    ]
    subprocess.run(cmd, input=raw, check=True)
    print(f"视频 → {out}  {out.stat().st_size / 1024:.0f}KB")
    print(f"渲染条目：{{ url: 'assets/anim-{a.action}.webm', width: {CELL_W}, height: {CELL_H}, "
          f"seconds: {len(frames) / a.fps:.2f} }}")


if __name__ == "__main__":
    main()
