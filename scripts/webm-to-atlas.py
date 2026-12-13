#!/usr/bin/env python3
"""
webm-to-atlas.py —— 用**透明状态视频**拼一张 8 列 × 9 行的位图图集（Codex pet 协议 v2 的行 0–8）

背景：2026-12-13 之前 `assets/lulu.webp` 是上游 HatchPet 的 2D 大眼噜噜，和运行时那套
3D 透明视频（`assets/state-*.webm` / `anim-*.webm`）不是同一只，用户在设置页预览、
拖拽、以及视频没接上时会看到那张丑的。这里改成从视频抽帧拼图集：

  - 单元格 192×208，8 列 × 9 行 = 1536×1872，RGBA；
  - 视频是 384×416、角色高 396、基线 406，**正好是单元格的 2 倍**，所以每帧只做
    `resize(192, 208)` 的等比缩小，位置和视频天然对齐，不做逐帧 bbox 归一化
    （那会让每帧独立缩放，播起来抖）；
  - 行 0–8 的帧数按协议写死（idle 6 / run 8 / wave 4 / jump 5 / failed 8 / waiting 6 /
    working 6 / review 6），一条视频不够这么多帧就循环取；
  - 没有「跑动」素材，runRight 用 idle 的帧（拖拽时至少是同一只 3D 噜噜），runLeft
    再把它水平镜像；
  - 图集不再带行 9–10 的 16 向注视帧（视频里没有可控眼球），`characters.js` 里相应改成
    `rows: 9`。

用法：
  python3 scripts/webm-to-atlas.py                       # → assets/lulu.webp
  python3 scripts/webm-to-atlas.py --out /tmp/atlas.webp --sheet /tmp/atlas-sheet.png
  python3 scripts/webm-to-atlas.py --budget-kb 520       # 体积上限（构建门禁 768KB）
"""
from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

try:
    from PIL import Image
except ImportError:  # pragma: no cover
    sys.exit("需要 Pillow：pip install pillow")

CELL_W, CELL_H = 192, 208
COLS, ROWS = 8, 9
SRC_W, SRC_H = 384, 416  # 视频画布；CELL 就是它的 0.5 倍

# 行 → (源视频, 帧数, 是否镜像)。帧数按 Codex pet 协议 v2 的行 0–8 写死。
ROW_PLAN = [
    ("idle", "state-idle.webm", 6, False),
    ("runRight", "state-idle.webm", 8, False),
    ("runLeft", "state-idle.webm", 8, True),
    ("wave", "state-alert.webm", 4, False),
    # jump 用 hop：celebrate 的成片帧角上有「AI生成」水印，拼进图集就洗不掉了
    ("jump", "anim-hop.webm", 5, False),
    # failed 用 shy（捂嘴 = 抱歉脸）：原 dizzy 素材镜头前有个绿色晕眩光环，静态帧很脏
    ("failed", "anim-shy.webm", 8, False),
    ("waiting", "state-alert.webm", 6, False),
    ("working", "state-thinking.webm", 6, False),
    ("review", "state-focus.webm", 6, False),
]


def repo_root() -> Path:
    """从脚本位置向上找 package.json（别数 dirname 层数）。"""
    for parent in Path(__file__).resolve().parents:
        if (parent / "package.json").is_file():
            return parent
    sys.exit("找不到仓库根（没有 package.json）")


def decode_webm(path: Path, dest: Path) -> list[Path]:
    """
    解一条带 alpha 的透明 WebM 成 PNG 序列。

    必须显式指定 `-c:v libvpx-vp9`：ffmpeg 自带的 vp9 解码器会把 alpha 通道丢掉
    （解出来整帧不透明），libvpx 才认 WebM 里的 alpha 边数据。
    """
    if not shutil.which("ffmpeg"):
        sys.exit("缺 ffmpeg（apt install ffmpeg）")
    dest.mkdir(parents=True, exist_ok=True)
    proc = subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-c:v", "libvpx-vp9", "-i", str(path),
         "-pix_fmt", "rgba", str(dest / "%04d.png")],
        capture_output=True, check=False,
    )
    if proc.returncode != 0:
        sys.exit(f"解码失败 {path.name}：{proc.stderr.decode('utf-8', 'replace')[:400]}")
    frames = sorted(dest.glob("*.png"))
    if not frames:
        sys.exit(f"{path.name} 没解出任何帧")
    return frames


def pick(frames: list[Path], wanted: int) -> list[Path]:
    """均匀取 wanted 帧；帧数不够就循环补齐（宁可可重复，不要空行）。"""
    if len(frames) >= wanted:
        # 末帧通常和首帧重合（循环素材），排掉它避免重帧
        pool = frames[:-1] if len(frames) > wanted else frames
        step = len(pool) / wanted
        return [pool[min(len(pool) - 1, int(i * step))] for i in range(wanted)]
    return [frames[i % len(frames)] for i in range(wanted)]


def compose(asset_dir: Path, tmp: Path) -> Image.Image:
    atlas = Image.new("RGBA", (CELL_W * COLS, CELL_H * ROWS), (0, 0, 0, 0))
    decoded: dict[str, list[Path]] = {}
    for row, (name, source, count, mirror) in enumerate(ROW_PLAN):
        webm = asset_dir / source
        if not webm.is_file():
            sys.exit(f"缺素材：{webm}")
        if source not in decoded:
            decoded[source] = decode_webm(webm, tmp / webm.stem)
        chosen = pick(decoded[source], count)
        for col, png in enumerate(chosen):
            frame = Image.open(png).convert("RGBA")
            if frame.size != (SRC_W, SRC_H):
                frame = frame.resize((SRC_W, SRC_H), Image.LANCZOS)
            cell = frame.resize((CELL_W, CELL_H), Image.LANCZOS)
            if mirror:
                cell = cell.transpose(Image.FLIP_LEFT_RIGHT)
            atlas.alpha_composite(cell, (col * CELL_W, row * CELL_H))
        print(f"  行 {row} {name:<9} ← {source:<22} {count} 帧{'（镜像）' if mirror else ''}")
    return atlas


def encode(atlas: Image.Image, out: Path, budget_kb: int) -> tuple[int, int]:
    """按体积预算挑 webp 质量档；预算内尽量高。返回 (质量, 字节数)。"""
    best: tuple[int, bytes] | None = None
    for q in (90, 86, 82, 76, 70, 62, 54):
        buf = tempfile.NamedTemporaryFile(suffix=".webp", delete=False)
        buf.close()
        atlas.save(buf.name, "WEBP", quality=q, method=6, exact=True)
        size = Path(buf.name).stat().st_size
        Path(buf.name).unlink()
        print(f"  q{q}: {size / 1024:.0f} KB")
        if size <= budget_kb * 1024:
            best = (q, size)
            break
    if best is None:
        sys.exit(f"压到 q54 仍超过 {budget_kb}KB，先降分辨率或减行")
    q, size = best
    buf = tempfile.NamedTemporaryFile(suffix=".webp", delete=False)
    buf.close()
    atlas.save(buf.name, "WEBP", quality=q, method=6, exact=True)
    out.parent.mkdir(parents=True, exist_ok=True)
    shutil.move(buf.name, out)
    return q, size


def sheet(atlas: Image.Image, dest: Path) -> None:
    """放大 2 倍的对照图，方便肉眼检查每行首帧（白底）。"""
    big = atlas.resize((atlas.width * 2 // 2, atlas.height * 2 // 2))
    bg = Image.new("RGBA", big.size, (255, 255, 255, 255))
    bg.alpha_composite(big)
    dest.parent.mkdir(parents=True, exist_ok=True)
    bg.convert("RGB").save(dest)


def main() -> int:
    root = repo_root()
    ap = argparse.ArgumentParser(description="透明状态视频 → 8×9 位图图集")
    ap.add_argument("--assets", default=str(root / "assets"), help="素材目录")
    ap.add_argument("--out", default=str(root / "assets" / "lulu.webp"))
    ap.add_argument("--budget-kb", type=int, default=520, help="图集体积上限（构建门禁 768）")
    ap.add_argument("--sheet", default="", help="额外的白底对照图输出路径（可选）")
    args = ap.parse_args()

    out = Path(args.out)
    with tempfile.TemporaryDirectory(prefix="atlas-") as tmp:
        print("解码 + 拼图：")
        atlas = compose(Path(args.assets), Path(tmp))
        q, size = encode(atlas, out, args.budget_kb)
    print(f"✓ {out}：{atlas.width}×{atlas.height}，q{q}，{size / 1024:.0f} KB")
    if args.sheet:
        sheet(atlas, Path(args.sheet))
        print(f"✓ 对照图：{args.sheet}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
