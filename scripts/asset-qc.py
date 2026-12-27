#!/usr/bin/env python3
"""
asset-qc.py —— 透明 WebM 素材的机器判据（值守流程里「验收」那一步）

人眼那关省不掉（水印、黑边、穿模），但可量化的几条先机读掉，别让值守 agent
靠感觉说「看着还行」：

  角色高度   状态/动作素材应为 390–400px（画布 416，脚底基线 406）
  透明比例   背景占 40–75%（抠像把整只缩太小或没抠干净都会掉出这个区）
  帧间差     换帧不能是「一张图静静放着」，低于下限说明动作糊成一帧
  宽高比     动作素材中位 ≤1.0、最大 ≤1.2（超过就是躺平/被拉横）
  时长       动作 1.0–2.2s；状态 4–6s
  场景动作   `--kind scene`（2026-12-26 起）：整幅场景/特效烘进视频时只量**最大连通
             主体**（角色）的高度/宽高比/帧间差；高度放宽到 200–412px（接受角色小一档）、
             透明 20%–95%。烟花等与角色不相连的额外物体不参与测量。
  装扮动作   `--kind outfit-action`（2026-12-27 起）：装扮动作视频与普通动作共用同一套
             动作判据，仅用于区分队列素材类型（时长 0.8–2.6s、高 340–412、宽高比 ≤1.0/1.2）。

阈值是拿**已经验收通过的素材**（assets/state-idle.webm、anim-cheer.webm 等）标定出来的，
换画布协议时记得重新标。

用法：
  python3 scripts/asset-qc.py assets/anim-cheer.webm --kind action
  python3 scripts/asset-qc.py assets/state-focus.webm --kind state --json
  python3 scripts/asset-qc.py assets/anim-fireworks.webm --kind scene --json
"""
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

try:
    from PIL import Image
except ImportError:  # pragma: no cover
    sys.exit("需要 Pillow：pip install pillow")

try:  # 有 numpy 就快 100 倍；没有退回 PIL 的 C 实现，判据不变
    import numpy as np
except ImportError:  # pragma: no cover
    np = None

try:  # --kind scene 用连通域找最大主体；其他 kind 不依赖 cv2
    import cv2
except ImportError:  # pragma: no cover
    cv2 = None

ALPHA_CUT = 8          # alpha 低于这个当背景
DIFF_PIXEL = 16        # 单通道差超过这个算「这个像素变了」（仅作参考值输出）

# 判据（拿已验收素材标定，见文件头）
LIMITS = {
    "height": (340, 412),        # 硬边界；状态素材另外要求离基准 396 不超过 10%
    "heightBaseline": 396,
    "heightTolerance": 0.10,
    "transparent": (0.30, 0.80),
    # 帧间差：**RGB 平均绝对差**（0–255 尺度），跟 docs/state-video-runbook.md 第 128 行
    # 打印的算法是同一个东西，下限 0.3 也是那三份文档写的那个数。
    # 2026-12-14 修正：这里原来卡的是「变化像素占比 ≥2%」（DIFF_PIXEL=16 的口径），
    # 那个下限从没跟已验收素材对过——实测九条已验收素材是 0.04%–11.7%，七条会误杀，
    # 连 assets/state-sleep.webm（0.041%）都过不了。静止对照（同一帧复制 301 次）是 0.000%。
    # 现在按文档口径卡 meanAbsDiff ≥ 0.3，变化像素占比只作为参考值输出。
    "meanAbsDiff": (0.3, None),
    "aspectMedian": (None, 1.0),
    "aspectMax": (None, 1.2),
    # 场景型动作片（整幅场景/特效烘进视频，用户 2026-12-26 确认）：
    # 只量最大连通主体，角色可以小一档（fireworks 实测 230px，正常 396px）。
    "scene": {
        "height": (200, 412),
        "transparent": (0.20, 0.95),
        "aspectMedian": (None, 1.0),
        "aspectMax": (None, 1.2),
        "meanAbsDiff": (0.3, None),
    },
    "duration": {
        "action": (0.8, 2.6),
        "outfit-action": (0.8, 2.6),
        "scene": (0.8, 2.6),
        "state": (3.5, 6.5),
        "outfit": (3.5, 6.5),
    },
}


def probe(path: Path) -> dict:
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0",
         "-show_entries", "stream=width,height,r_frame_rate,avg_frame_rate,nb_read_frames,duration",
         "-count_frames", "-of", "json", str(path)],
        capture_output=True, check=False,
    )
    if out.returncode != 0:
        sys.exit(f"ffprobe 失败：{out.stderr.decode('utf-8', 'replace')[:300]}")
    data = json.loads(out.stdout or "{}")
    stream = (data.get("streams") or [{}])[0]
    def rate(value: str | None) -> float:
        """`30000/1001` → 29.97；解析不了就当未知。"""
        try:
            num, _, den = (value or "").partition("/")
            return float(num) / float(den or 1)
        except (TypeError, ValueError, ZeroDivisionError):
            return 0.0

    frames = int(stream.get("nb_read_frames") or 0)
    duration = float(stream.get("duration") or 0)
    fps = rate(stream.get("avg_frame_rate")) or rate(stream.get("r_frame_rate"))
    # VP9 WebM 经常不写 duration 元素，这时只能用 帧数 / 帧率 推
    if duration <= 0 and frames and fps > 0:
        duration = frames / fps
    return {
        "width": stream.get("width"),
        "height": stream.get("height"),
        "frames": frames,
        "fps": round(fps, 3),
        "duration": round(duration, 3),
    }


def decode(path: Path, dest: Path) -> list[Path]:
    """带 alpha 解码：必须显式 libvpx-vp9，否则 alpha 会被丢掉。"""
    if not shutil.which("ffmpeg"):
        sys.exit("缺 ffmpeg")
    dest.mkdir(parents=True, exist_ok=True)
    proc = subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-c:v", "libvpx-vp9", "-i", str(path),
         "-pix_fmt", "rgba", str(dest / "%04d.png")],
        capture_output=True, check=False,
    )
    if proc.returncode != 0:
        sys.exit(f"解码失败：{proc.stderr.decode('utf-8', 'replace')[:300]}")
    return sorted(dest.glob("*.png"))


def measure(frames: list[Path]) -> dict:
    heights, aspects, transparent = [], [], []
    prev = None
    diffs = []
    means = []
    for path in frames:
        image = Image.open(path).convert("RGBA")
        alpha = image.getchannel("A")
        box = alpha.point(lambda v: 255 if v >= ALPHA_CUT else 0).getbbox() or (0, 0, 0, 0)
        width, height = box[2] - box[0], box[3] - box[1]
        if height > 0:
            heights.append(height)
            aspects.append(width / height)
        total = image.width * image.height
        # 直方图求和比逐像素 getdata 快一个数量级，长素材也扛得住
        histogram = alpha.histogram()
        opaque = sum(histogram[ALPHA_CUT:])
        transparent.append(1 - opaque / total)
        if prev is not None:
            changed, meanabs = frame_diff(prev, image)
            diffs.append(changed / total)
            means.append(meanabs)
        prev = image
    heights.sort()
    aspects.sort()
    return {
        "frames": len(frames),
        "heightMedian": heights[len(heights) // 2] if heights else 0,
        "heightMin": heights[0] if heights else 0,
        "heightMax": heights[-1] if heights else 0,
        "aspectMedian": round(aspects[len(aspects) // 2], 3) if aspects else 0,
        "aspectMax": round(aspects[-1], 3) if aspects else 0,
        "transparentMedian": round(sorted(transparent)[len(transparent) // 2], 3) if transparent else 0,
        "diffPixelsMedian": round(sorted(diffs)[len(diffs) // 2], 4) if diffs else 0,
        # 口径与 runbook 第 128 行一致：整段「相邻帧 RGB 平均绝对差」的均值
        "meanAbsDiff": round(sum(means) / len(means), 3) if means else 0,
    }


def measure_scene(frames: list[Path]) -> dict:
    """场景型动作片的主体检：每帧取 alpha 最大连通域当主体。

    - 高度/宽高比只量主体 bbox，不受与角色不相连的烟花/特效影响；
    - 帧间差只在前后两帧的主体像素并集上算（只有特效动、角色不动不会误过）；
    - 透明比例仍是整幅画面的参考值，范围由 judge 的 scene 规则放宽。
    """
    heights, aspects, transparent, diffs, changed_ratios = [], [], [], [], []
    prev_rgb = prev_mask = None
    for path in frames:
        rgba = np.asarray(Image.open(path).convert("RGBA"))
        mask = rgba[..., 3] >= ALPHA_CUT
        transparent.append(1 - float(mask.mean()))
        count, labels, stats, _ = cv2.connectedComponentsWithStats(mask.astype(np.uint8), 8)
        if count > 1:
            idx = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
            _, _, w, h, _ = (int(v) for v in stats[idx])
            heights.append(h)
            aspects.append(w / max(1, h))
            subj = labels == idx
        else:
            heights.append(0)
            aspects.append(0.0)
            subj = np.zeros(mask.shape, bool)
        if prev_rgb is not None:
            both = subj | prev_mask
            if both.any():
                delta = np.abs(prev_rgb.astype(np.int16) - rgba[..., :3].astype(np.int16))
                diffs.append(float(delta[both].mean()))
                changed_ratios.append(
                    float(((delta > DIFF_PIXEL).any(axis=2) & both).sum()) / max(1, int(both.sum()))
                )
        prev_rgb, prev_mask = rgba[..., :3].copy(), subj
    heights.sort()
    aspects.sort()
    transparent.sort()
    return {
        "frames": len(frames),
        "heightMedian": heights[len(heights) // 2] if heights else 0,
        "heightMin": heights[0] if heights else 0,
        "heightMax": heights[-1] if heights else 0,
        "aspectMedian": round(aspects[len(aspects) // 2], 3) if aspects else 0,
        "aspectMax": round(aspects[-1], 3) if aspects else 0,
        "transparentMedian": round(transparent[len(transparent) // 2], 3) if transparent else 0,
        "diffPixelsMedian": round(sorted(changed_ratios)[len(changed_ratios) // 2], 4) if changed_ratios else 0,
        "meanAbsDiff": round(sum(diffs) / len(diffs), 3) if diffs else 0,
    }


def frame_diff(prev: Image.Image, image: Image.Image) -> tuple[int, float]:
    """相邻两帧的（变化像素数, RGB 平均绝对差）。两个口径都留着：前者肉眼更直觉，
    后者才是 docs 里写的判据。"""
    if np is not None:
        delta = np.asarray(prev, dtype=np.int16) - np.asarray(image, dtype=np.int16)
        delta = np.abs(delta)
        changed = int((delta[..., :3] > DIFF_PIXEL).any(axis=2).sum())
        return changed, float(delta[..., :3].mean())
    from PIL import ImageChops, ImageStat
    diff = ImageChops.difference(prev.convert("RGB"), image.convert("RGB"))
    meanabs = sum(ImageStat.Stat(diff).mean) / 3
    a, b = prev.tobytes(), image.tobytes()
    changed = 0
    for i in range(0, len(a), 4):
        if (abs(a[i] - b[i]) > DIFF_PIXEL or abs(a[i + 1] - b[i + 1]) > DIFF_PIXEL
                or abs(a[i + 2] - b[i + 2]) > DIFF_PIXEL or abs(a[i + 3] - b[i + 3]) > DIFF_PIXEL):
            changed += 1
    return changed, meanabs


def judge(stats: dict, meta: dict, kind: str) -> list[dict]:
    checks = []
    scene = kind == "scene"
    hlimits = LIMITS["scene"] if scene else LIMITS

    def add(name, ok, detail):
        checks.append({"name": name, "ok": bool(ok), "detail": detail})

    low, high = hlimits["height"]
    add("主体高度" if scene else "角色高度", low <= stats["heightMedian"] <= high,
        f"中位 {stats['heightMedian']}px（{stats['heightMin']}–{stats['heightMax']}，期望 {low}–{high}）")
    if kind == "state":
        # 状态素材之间必须能无缝互切：并集 bbox 定标定歪了会整条小一档（celebrate 就是这么废的）
        baseline, tolerance = LIMITS["heightBaseline"], LIMITS["heightTolerance"]
        delta = abs(stats["heightMedian"] - baseline) / baseline
        add("与基准高度一致", delta <= tolerance,
            f"偏离 {delta:.1%}（基准 {baseline}px，容差 {tolerance:.0%}）")
    low, high = hlimits["transparent"]
    add("透明比例", low <= stats["transparentMedian"] <= high,
        f"{stats['transparentMedian']:.0%}（期望 {low:.0%}–{high:.0%}）")
    diff_min = hlimits["meanAbsDiff"][0]
    add("主体帧间差" if scene else "帧间差", stats["meanAbsDiff"] >= diff_min,
        f"平均绝对差 {stats['meanAbsDiff']:.3f}（下限 {diff_min}；"
        f"变化像素 {stats['diffPixelsMedian']:.2%}/帧 仅供参考）")
    if kind in ("action", "outfit-action", "scene"):
        prefix = "主体" if scene else ""
        add(prefix + "宽高比中位", stats["aspectMedian"] <= hlimits["aspectMedian"][1],
            f"{stats['aspectMedian']}（上限 {hlimits['aspectMedian'][1]}）")
        add(prefix + "宽高比最大", stats["aspectMax"] <= hlimits["aspectMax"][1],
            f"{stats['aspectMax']}（上限 {hlimits['aspectMax'][1]}）")
    duration_low, duration_high = LIMITS["duration"][kind if kind in LIMITS["duration"] else "state"]
    duration = meta["duration"]
    add("时长", duration_low <= duration <= duration_high,
        f"{duration:.2f}s（期望 {duration_low}–{duration_high}s）")
    add("画布", (meta["width"], meta["height"]) == (384, 416),
        f"{meta['width']}×{meta['height']}（协议 384×416）")
    return checks


def main() -> int:
    ap = argparse.ArgumentParser(description="透明 WebM 素材机读判据")
    ap.add_argument("video")
    ap.add_argument("--kind", default="action", choices=["action", "outfit-action", "state", "outfit", "scene"])
    ap.add_argument("--json", action="store_true", help="只输出 JSON（值守里好接）")
    ap.add_argument("--step", type=int, default=1, help="隔几帧采样一次（长素材省时间）")
    args = ap.parse_args()

    path = Path(args.video)
    if not path.is_file():
        sys.exit(f"没有这个文件：{path}")
    if args.kind == "scene" and (cv2 is None or np is None):
        sys.exit("--kind scene 需要 opencv-python（cv2）")
    meta = probe(path)
    with tempfile.TemporaryDirectory(prefix="qc-") as tmp:
        frames = decode(path, Path(tmp))
        sampled = frames[:: max(1, args.step)]
        stats = measure_scene(sampled) if args.kind == "scene" else measure(sampled)
    checks = judge({**stats, "frames": len(frames)}, meta, args.kind)
    ok = all(check["ok"] for check in checks)
    result = {"file": str(path), "kind": args.kind, "ok": ok, "meta": meta,
              "stats": {**stats, "frames": len(frames)}, "checks": checks}
    if args.json:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    else:
        print(f"{'✓' if ok else '✗'} {path.name}（{args.kind}，{meta['frames']} 帧 / {meta['duration']:.2f}s）")
        for check in checks:
            print(f"  {'✓' if check['ok'] else '✗'} {check['name']}：{check['detail']}")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
