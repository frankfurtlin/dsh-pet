#!/usr/bin/env python3
"""清掉绿幕首帧里的图源水印（即梦「AI生成」/「即梦AI」），供不带水印的平台（TapNow 等）当参考首帧。

用法：
  python3 scripts/clean-first-frame.py <in.png> <out.png> [--boxes "x0,y0,x1,y1;..."] [--max-side 1024]

默认按 1536×1536 的 outfit 首帧布局清两个角：左上 (0,0)-(400,200)、右下 (1150,1300)-(1536,1536)。
水印都在绿色背景上、避开角色；填充色用全图绿背景像素的中位数。别拿它改「首帧」本体（images/ 下原图保留）。
"""
import argparse
import sys

from PIL import Image
import numpy as np

DEFAULT_BOXES = "0,0,400,200;1150,1300,1536,1536"


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("src")
    ap.add_argument("dst")
    ap.add_argument("--boxes", default=DEFAULT_BOXES,
                    help='多个矩形 "x0,y0,x1,y1;..."（按源图像素）')
    ap.add_argument("--max-side", type=int, default=1024, help="输出最长边（0=原尺寸）")
    args = ap.parse_args()

    im = Image.open(args.src).convert("RGB")
    a = np.asarray(im).copy()
    h, w = a.shape[:2]
    green = (a[..., 1] > 190) & (a[..., 0] < 80) & (a[..., 2] < 80)
    if green.sum() < 1000:
        print("没有找到足够的绿背景像素，拒绝清框", file=sys.stderr)
        return 1
    fill = np.median(a[green], axis=0).astype(np.uint8)
    boxes = []
    for spec in args.boxes.split(";"):
        if not spec.strip():
            continue
        x0, y0, x1, y1 = [int(v) for v in spec.split(",")]
        if not (0 <= x0 < x1 <= w and 0 <= y0 < y1 <= h):
            print(f"矩形越界: {spec}（图 {w}×{h}）", file=sys.stderr)
            return 1
        a[y0:y1, x0:x1] = fill
        boxes.append((x0, y0, x1, y1))

    out = Image.fromarray(a)
    if args.max_side and max(out.size) > args.max_side:
        s = args.max_side / max(out.size)
        out = out.resize((round(w * s), round(h * s)), Image.LANCZOS)
    out.save(args.dst, optimize=True)
    print(f"{args.src} -> {args.dst}  {w}x{h} -> {out.size[0]}x{out.size[1]}  fill={tuple(int(v) for v in fill)}  boxes={boxes}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
