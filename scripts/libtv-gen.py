#!/usr/bin/env python3
"""
libtv-gen.py —— 用 LibTV 官方 CLI 出一段绿幕素材（首帧 → 视频 → 下载 mp4）

为什么要这层封装：`libtv` 本身是给 Agent 读文档用的（upload / project use / node create
分三条命令、stdout 是 JSON、进度走 stderr），值守每轮手敲很容易漏参数。这里把
「绑定画布 → 传首帧 → 建视频节点并 --run → 下载」压成一条命令，出片失败时把 CLI 的
原始错误原样带出来（尤其是「算力不足」，那是额度问题，不要重试）。

前置：`libtv` 已安装并登录（见 docs/platforms.md「LibTV CLI」一节）。

用法：
  python3 scripts/libtv-gen.py \
    --name scarf-celebrate \
    --first-frame images/outfits/scarf-01.png \
    --prompt "…保持同一只角色…原地蹦一下…背景全程纯绿…" \
    --out /tmp/scarf-celebrate.mp4

  # 首帧已经在画布上（节点名）
  python3 scripts/libtv-gen.py --name x --left 围巾首帧 --prompt "…" --out /tmp/x.mp4

实测成本（2026-12-14）：Seedance 2.0 Mini / 480p / 4s / 1:1 ≈ **32 积分**（45 → 13）。
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import urllib.request
from pathlib import Path

DEFAULT_PROJECT = "f02e0f6a48e341f2ad52d5c4f21fe9ef"  # 「dsh-pet 噜噜素材」画布
DEFAULT_MODEL = "Seedance 2.0 Mini"


def repo_root() -> Path:
    for parent in Path(__file__).resolve().parents:
        if (parent / "package.json").is_file():
            return parent
    sys.exit("找不到仓库根（没有 package.json）")


def libtv_bin() -> str:
    """优先 PATH，其次 /root/toolchain/libtv（安装脚本的落点）。"""
    found = shutil.which("libtv")
    if found:
        return found
    for cand in ("/root/toolchain/libtv/libtv", str(Path.home() / ".libtv" / "libtv")):
        if os.path.isfile(cand) and os.access(cand, os.X_OK):
            return cand
    sys.exit("找不到 libtv CLI：按 docs/platforms.md 的「LibTV CLI」一节安装")


def parse_output(text: str) -> dict:
    """libtv 的 `node create --run` 会按行输出多个 JSON（建节点 + 终态）。

    取最后一个带 data.url 的终态对象；没有就取最后一个合法对象，
    避免整段 json.loads 因「Extra data」失败、把已成功的出片误判为失败。
    """
    text = text.strip()
    if not text:
        return {}
    try:
        parsed = json.loads(text)
        if isinstance(parsed, dict):
            return parsed
    except json.JSONDecodeError:
        pass
    objects: list[dict] = []
    decoder = json.JSONDecoder()
    index = 0
    while index < len(text):
        start = text.find("{", index)
        if start < 0:
            break
        try:
            obj, end = decoder.raw_decode(text, start)
        except json.JSONDecodeError:
            index = start + 1
            continue
        if isinstance(obj, dict):
            objects.append(obj)
        index = end
    for obj in reversed(objects):
        if isinstance(obj.get("data"), dict) and obj["data"].get("url"):
            return obj
    if objects:
        return objects[-1]
    return {"raw": text}


def run(args: list[str], cwd: Path) -> dict:
    """跑一条 libtv 命令；stdout 是按行 JSON（可能多条），stderr 是进度/错误。"""
    binary = libtv_bin()
    proc = subprocess.run([binary, *args], cwd=str(cwd), capture_output=True, text=True)
    if proc.returncode != 0:
        detail = (proc.stderr or proc.stdout or "").strip().splitlines()
        tail = "\n".join(detail[-4:])
        if "算力不足" in tail or "算力不足" in (proc.stdout or ""):
            sys.exit(f"LibTV 额度不足（这条命令没扣费，别重试）:\n{tail}")
        sys.exit(f"libtv {' '.join(args[:2])} 失败:\n{tail}")
    return parse_output(proc.stdout or "")


def download(url: str, dest: Path) -> int:
    dest.parent.mkdir(parents=True, exist_ok=True)
    with urllib.request.urlopen(url, timeout=120) as resp, open(dest, "wb") as fh:
        shutil.copyfileobj(resp, fh)
    return dest.stat().st_size


def main() -> int:
    root = repo_root()
    ap = argparse.ArgumentParser(description="LibTV 首帧 → 绿幕视频 → 下载 mp4")
    ap.add_argument("--name", required=True, help="节点展示名（也会写进下载文件名建议）")
    src = ap.add_mutually_exclusive_group(required=True)
    src.add_argument("--first-frame", help="本地首帧图片路径（会先 upload 成节点）")
    src.add_argument("--left", help="画布上已有的首帧节点名")
    ap.add_argument("--prompt", required=True)
    ap.add_argument("--model", default=DEFAULT_MODEL)
    ap.add_argument("--duration", type=int, default=4)
    ap.add_argument("--ratio", default="1:1")
    ap.add_argument("--resolution", default="480p")
    ap.add_argument("--project", default=DEFAULT_PROJECT)
    ap.add_argument("--out", required=True, help="mp4 落盘路径")
    args = ap.parse_args()

    work = root / ".tmp"
    work.mkdir(exist_ok=True)

    run(["status"], work)                       # 顺带校验登录态
    run(["project", "use", args.project], work)

    left = args.left
    if args.first_frame:
        frame = Path(args.first_frame)
        if not frame.is_absolute():
            frame = root / frame
        if not frame.is_file():
            sys.exit(f"首帧不存在：{frame}")
        uploaded = run(["upload", f"{args.name}-首帧", "-t", "image", "--resource", str(frame)], work)
        left = f"{args.name}-首帧"
        print(f"· 首帧已上传：{uploaded.get('cdnUrl', '?')}", file=sys.stderr)

    print(f"· 生成中（{args.model} / {args.duration}s / {args.resolution}）…", file=sys.stderr)
    result = run([
        "node", "create", args.name, "-t", "video",
        "--left", left,
        "--prompt", args.prompt,
        "-s", f"model={args.model}",
        "-s", "modeType=singleImage2video",
        "-s", f"duration={args.duration}",
        "-s", f"ratio={args.ratio}",
        "-s", f"resolution={args.resolution}",
        "-s", "enableSound=off",
        "--run",
    ], work)

    data = result.get("data") or {}
    urls = data.get("url") or []
    if not urls:
        sys.exit(f"生成结束但没拿到视频 URL：{json.dumps(result, ensure_ascii=False)[:400]}")

    dest = Path(args.out)
    size = download(urls[0], dest)
    meta = (data.get("resourceMeta") or {}).get("items") or [{}]
    info = meta[0]
    print(json.dumps({
        "ok": True,
        "file": str(dest),
        "bytes": size,
        "url": urls[0],
        "nodeKey": result.get("nodeKey"),
        "width": info.get("width"),
        "height": info.get("height"),
        "durationSec": info.get("durationSec"),
    }, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
