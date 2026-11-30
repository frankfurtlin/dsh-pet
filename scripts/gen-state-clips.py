#!/usr/bin/env python3
"""
gen-state-clips.py —— 用硅基流动的 MiniMax-H3 出「状态循环视频」的原始片。

为什么是硅基流动：现有 12 条动作视频用的就是 MiniMax 这条线，换生成源画风会变；
硅基流动上的 `MiniMaxAI/MiniMax-H3` 支持首帧控制、默认不加 AIGC 水印、¥0.50/秒。

流程（脚本只做前两步，后处理交给现成脚本）：
  1. 从图集裁一帧 → 贴到 1024² 纯绿幕上（角色高约 62%、脚底留白）当 first_frame；
  2. 提交 → 轮询 → 下载 mp4 到 images/state-src/；
  3. 之后手动（或按脚本打印的命令）跑：
       python3 scripts/video-to-webm.py --video images/state-src/<state>.mp4 --action <state>
       python3 scripts/cut-state-loop.py --src assets/state-<state>.webm --scan
       → 再按扫出的窗口切一遍，最后改 client-src/characters.js 的 PET_STATE_VIDEOS

用法：
  python3 scripts/gen-state-clips.py --state thinking --state sleep --state alert --state celebrate
  python3 scripts/gen-state-clips.py --state thinking --dry-run     # 只构造请求，不花钱

Key：优先环境变量 SILICONFLOW_API_KEY，其次 ~/.dsh/.credentials.yaml 的 refs。
"""
from __future__ import annotations

import argparse
import base64
import json
import os
import pathlib
import re
import sys
import time
import urllib.error
import urllib.request

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent
ATLAS = ROOT / "assets" / "lulu.webp"
OUT_DIR = ROOT / "images" / "state-src"

SUBMIT_URL = "https://api.siliconflow.cn/v1/video/submit"
STATUS_URL = "https://api.siliconflow.cn/v1/video/status"
MODEL = "MiniMaxAI/MiniMax-H3"

# 每个状态一句提示词。共同约束放在 PREFIX：镜头静止、大小位置不变、全身在画面内、
# 背景纯绿、不要改角色外观 —— 这几条漏一条，出的片子就没法当循环用。
PREFIX = (
    "同一只圆润的橙色卡通水豚，戴一顶橙色小帽子，穿橙色短裤，站在纯绿色背景前。"
    "镜头完全静止，角色大小和位置保持不变，全身（含脚）都在画面内，"
    "背景保持纯绿色，不要改变角色的颜色、比例和画风。动作："
)
PROMPTS = {
    "idle": "安静站着，缓慢呼吸，身体轻微起伏，偶尔眨眼。",
    "thinking": "正在认真思考，微微低头，眼神左右转动，一只手轻轻抬起又放下。",
    "alert": "注意到急事，猛地抬头，眼睛睁大，抬起一只爪子朝前招呼。",
    "celebrate": "非常开心，原地轻轻蹦跳两次，拍手，笑得张嘴。",
    "focus": "专注做事，身体微微前倾，认真盯着前方，小幅点头。",
    "sleep": "困了打瞌睡，闭上眼睛，头一点一点，身体轻轻晃动。",
}


def api_key() -> str:
    value = os.environ.get("SILICONFLOW_API_KEY") or os.environ.get("SF_API_KEY")
    if value:
        return value.strip()
    cred = pathlib.Path.home() / ".dsh" / ".credentials.yaml"
    if cred.exists():
        text = cred.read_text(encoding="utf-8", errors="replace")
        for name in ("SILICONFLOW_API_KEY", "SF_API_KEY"):
            match = re.search(rf"^\s*{name}:\s*(\S+)\s*$", text, re.MULTILINE)
            if match:
                return match.group(1)
    sys.exit(
        "找不到硅基流动 API Key。\n"
        "  地址：https://cloud.siliconflow.cn/account/ak\n"
        "  export SILICONFLOW_API_KEY=sk-xxx\n"
        "  或写进 ~/.dsh/.credentials.yaml 的 refs：SILICONFLOW_API_KEY: sk-xxx"
    )


def green_first_frame(state: str, canvas: int = 1024, ratio: float = 0.62) -> pathlib.Path:
    """图集 idle 第 0 帧 → 纯绿幕首帧。必须用 PIL：cv2 读 WebP 会丢 alpha。"""
    from PIL import Image

    sheet = Image.open(ATLAS).convert("RGBA")
    cell = sheet.crop((0, 0, 192, 208))
    height = int(canvas * ratio)
    width = int(cell.width * height / cell.height)
    resized = cell.resize((width, height), Image.LANCZOS)
    frame = Image.new("RGBA", (canvas, canvas), (0, 255, 0, 255))
    frame.alpha_composite(resized, ((canvas - width) // 2, int(canvas * 0.86) - height))
    out = OUT_DIR / f"first-{state}.png"
    out.parent.mkdir(parents=True, exist_ok=True)
    frame.convert("RGB").save(out)
    return out


def data_uri(path: pathlib.Path) -> str:
    return "data:image/png;base64," + base64.b64encode(path.read_bytes()).decode()


def post(url: str, payload: dict, key: str, timeout: int) -> dict:
    request = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        method="POST",
        headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return json.loads(response.read().decode("utf-8"))


def submit(state: str, key: str, args: argparse.Namespace) -> str:
    first = green_first_frame(state)
    payload = {
        "model": MODEL,
        "prompt": PREFIX + PROMPTS.get(state, PROMPTS["idle"]),
        "images": [{"image": data_uri(first), "role": "first_frame"}],
        "duration": args.duration,
        "resolution": args.resolution,
        "ratio": args.ratio,
    }
    if args.dry_run:
        preview = json.loads(json.dumps(payload))
        preview["images"][0]["image"] = f"<base64 {len(payload['images'][0]['image']) // 1024}KB>"
        print(f"[dry-run] {state} → POST {SUBMIT_URL}")
        print(json.dumps(preview, ensure_ascii=False, indent=2))
        return ""

    print(f"→ {state}: 提交 …")
    data = post(SUBMIT_URL, payload, key, args.timeout)
    request_id = data.get("requestId") or data.get("request_id") or data.get("id")
    if not request_id:
        sys.exit(f"{state}: 提交失败 → {json.dumps(data, ensure_ascii=False)[:400]}")
    print(f"  requestId={request_id}")
    return request_id


def wait_and_download(state: str, request_id: str, key: str, args: argparse.Namespace) -> pathlib.Path:
    deadline = time.time() + args.timeout
    while time.time() < deadline:
        time.sleep(args.poll)
        data = post(STATUS_URL, {"requestId": request_id}, key, 60)
        status = data.get("status", "")
        if status in ("Succeed", "Failed"):
            break
        print(f"  {status or '…'}")
    else:
        sys.exit(f"{state}: 超时未完成")
    if status != "Succeed":
        sys.exit(f"{state}: 生成失败 → {json.dumps(data, ensure_ascii=False)[:400]}")

    videos = (data.get("results") or {}).get("videos") or []
    if not videos:
        sys.exit(f"{state}: 没拿到视频地址 → {json.dumps(data, ensure_ascii=False)[:400]}")
    url = videos[0]["url"]
    target = OUT_DIR / f"{state}.mp4"
    target.parent.mkdir(parents=True, exist_ok=True)
    with urllib.request.urlopen(url, timeout=300) as response:
        target.write_bytes(response.read())
    print(f"✓ {state} → {target}  {target.stat().st_size / 1024:.0f}KB")
    return target


def main() -> None:
    ap = argparse.ArgumentParser(description="用 MiniMax-H3 生成状态循环原始片")
    ap.add_argument("--state", action="append", required=True, choices=sorted(PROMPTS), help="可重复")
    ap.add_argument("--duration", type=int, default=5, help="秒数（5–15）")
    ap.add_argument("--resolution", default="480p", choices=["480p", "768p"])
    ap.add_argument("--ratio", default="1:1")
    ap.add_argument("--poll", type=int, default=10, help="轮询间隔秒")
    ap.add_argument("--timeout", type=int, default=900)
    ap.add_argument("--dry-run", action="store_true", help="只打印请求体，不提交")
    args = ap.parse_args()

    key = "" if args.dry_run else api_key()
    print(f"模型 {MODEL}｜{args.resolution}｜{args.duration}s｜{len(args.state)} 个状态")
    if not args.dry_run:
        print(f"预计费用：{len(args.state)} × {args.duration} 秒 × ¥0.5 = ¥{len(args.state) * args.duration * 0.5:.1f}")

    for state in args.state:
        request_id = submit(state, key, args)
        if args.dry_run:
            continue
        wait_and_download(state, request_id, key, args)

    if not args.dry_run:
        print("\n下一步（抠绿 → 透明 WebM → 切循环）：")
        for state in args.state:
            print(f"  python3 scripts/video-to-webm.py --video images/state-src/{state}.mp4 --action {state}")
            print(f"  python3 scripts/cut-state-loop.py --src assets/anim-{state}.webm --scan")


if __name__ == "__main__":
    main()
