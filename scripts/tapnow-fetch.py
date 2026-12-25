#!/usr/bin/env python3
"""从远端 webpilot 里已打开的 TapNow 画布页抓取最新视频并下载全尺寸 mp4。

背景（2026-12-25 实测）：
  TapNow 成片节点里的 <video currentSrc> 形如
    https://files.tapnow.plus/api/conversation/storage/uploads/<uuid>?variant_name=small
  带 ?variant_name=small 的是 42KB 预览；去掉 query 就是全尺寸源片（640×640 / 24fps / 5.04s）。
  无头 Chrome 里点节点工具栏的「下载」按钮不一定落盘；本脚本走 SSH→远端容器内 CDP
  读 DOM 里的 video.src 再在本地下载。不使用 webpilot_eval（无人值守不需要批准）。

前提：webpilot 的远端无头浏览器里已经打开 TapNow 项目页，且新视频节点已出现（标「新」）。
推荐流程（避免选错节点；DOM 顺序不固定）：
  1. 提交生成前记一份：  python3 scripts/tapnow-fetch.py --record /tmp/tapnow-before.json
  2. 生成完成后取新增的那条：
        python3 scripts/tapnow-fetch.py --new-vs /tmp/tapnow-before.json --out /tmp/pet-xxx.mp4
  也支持：
    python3 scripts/tapnow-fetch.py --list
    python3 scripts/tapnow-fetch.py --title 绿幕 --out /tmp/a.mp4
    python3 scripts/tapnow-fetch.py --index 0 --out /tmp/a.mp4
远端连接默认 10.1.12.12:2222 / root / 容器 webpilot-remote；可用环境变量覆盖：
  TAPNOW_SSH_HOST / TAPNOW_SSH_PORT / TAPNOW_SSH_USER / TAPNOW_CONTAINER
"""
import argparse
import json
import os
import subprocess
import sys
import urllib.parse
import urllib.request

DEFAULT_SSH_HOST = os.environ.get("TAPNOW_SSH_HOST", "10.1.12.12")
DEFAULT_SSH_PORT = os.environ.get("TAPNOW_SSH_PORT", "2222")
DEFAULT_SSH_USER = os.environ.get("TAPNOW_SSH_USER", "root")
DEFAULT_CONTAINER = os.environ.get("TAPNOW_CONTAINER", "webpilot-remote")

NODE_SCRIPT = r"""
(async () => {
  const out = (o) => console.log(JSON.stringify(o));
  try {
    const targets = await fetch('http://127.0.0.1:9222/json/list').then(r => r.json());
    const pages = targets.filter(t => t.type === 'page' && /tapnow\.plus/.test(t.url || ''));
    if (!pages.length) {
      out({ error: 'no-tapnow-tab', pages: targets.filter(t => t.type === 'page').map(t => t.url) });
      return;
    }
    const t = pages.find(x => /\/p\//.test(x.url)) || pages[0];
    const ws = new WebSocket(t.webSocketDebuggerUrl);
    let id = 0;
    const pending = new Map();
    const send = (method, params = {}, ms = 15000) => new Promise((res, rej) => {
      const i = ++id;
      pending.set(i, { res, rej });
      ws.send(JSON.stringify({ id: i, method, params }));
      setTimeout(() => { if (pending.has(i)) { pending.delete(i); rej(new Error('timeout ' + method)); } }, ms);
    });
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id && pending.has(m.id)) {
        const p = pending.get(m.id); pending.delete(m.id);
        m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result);
      }
    };
    await new Promise((r) => { ws.onopen = r; });
    const r = await send('Runtime.evaluate', {
      expression: `JSON.stringify([...document.querySelectorAll('video')].map((v, i) => {
        const node = v.closest('.react-flow__node');
        let title = '';
        if (node) {
          const lines = (node.innerText || '').split('\\n').map(s => s.trim()).filter(Boolean);
          title = (lines[0] || '').replace(/\\s*提示词\\s*$/, '');
        }
        return {
          index: i,
          src: v.currentSrc || v.src || '',
          duration: Number.isFinite(v.duration) ? +v.duration.toFixed(3) : null,
          width: v.videoWidth || null,
          height: v.videoHeight || null,
          title,
          nodeText: node ? (node.innerText || '').replace(/\\s+/g, ' ').slice(0, 120) : '',
        };
      }))`,
      returnByValue: true,
      awaitPromise: true,
    });
    out({ url: t.url, videos: JSON.parse(r.result.value || '[]') });
    ws.close();
  } catch (err) {
    out({ error: String((err && err.message) || err) });
  }
})();
"""


def fetch_videos(args):
    ssh_cmd = [
        "ssh", "-p", str(args.ssh_port), "-o", "BatchMode=yes",
        "-o", "StrictHostKeyChecking=no", "-o", "ConnectTimeout=10",
        f"{args.ssh_user}@{args.ssh_host}",
        f"docker exec -i {args.container} node -",
    ]
    p = subprocess.run(ssh_cmd, input=NODE_SCRIPT, text=True, capture_output=True, timeout=40)
    if p.returncode != 0:
        raise RuntimeError(f"ssh/node failed ({p.returncode}): {p.stderr.strip()[:500]}")
    lines = [ln for ln in p.stdout.splitlines() if ln.strip().startswith("{")]
    if not lines:
        raise RuntimeError(f"no JSON from remote: {p.stdout[:300]} {p.stderr[:300]}")
    data = json.loads(lines[-1])
    if data.get("error"):
        raise RuntimeError(f"remote: {data['error']} (pages={data.get('pages')})")
    return data


def video_ids(videos):
    return [(v.get("src", "").split("/")[-1].split("?")[0], v.get("src", "")) for v in videos]


def full_url(src: str) -> str:
    u = urllib.parse.urlsplit(src)
    if "files.tapnow.plus" not in u.netloc:
        raise ValueError(f"unexpected video host: {src}")
    return urllib.parse.urlunsplit((u.scheme, u.netloc, u.path, "", ""))


def download(url: str, out: str):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) dsh-pet"})
    with urllib.request.urlopen(req, timeout=180) as r:
        data = r.read()
    if len(data) < 200_000:
        raise RuntimeError(f"downloaded too small ({len(data)} B) from {url}")
    if not out.lower().endswith(".mp4"):
        out += ".mp4"
    tmp = out + ".part"
    with open(tmp, "wb") as f:
        f.write(data)
    os.replace(tmp, out)
    return out, len(data)


def main() -> int:
    ap = argparse.ArgumentParser(description="Fetch the newest TapNow video from the remote webpilot canvas")
    ap.add_argument("--list", action="store_true", help="只列出页面上的 video，不下载")
    ap.add_argument("--index", type=int, help="按 DOM 顺序选第几个 video（0 起）")
    ap.add_argument("--title", help="按节点标题子串选（要求唯一匹配）")
    ap.add_argument("--record", help="把当前 video id 清单写到这个 JSON 文件（生成前调用）")
    ap.add_argument("--new-vs", help="与之前 --record 的文件比较，选新增的那条 video")
    ap.add_argument("--out", help="输出 mp4 路径（需要下载时必填）")
    ap.add_argument("--ssh-host", default=DEFAULT_SSH_HOST)
    ap.add_argument("--ssh-port", default=DEFAULT_SSH_PORT)
    ap.add_argument("--ssh-user", default=DEFAULT_SSH_USER)
    ap.add_argument("--container", default=DEFAULT_CONTAINER)
    args = ap.parse_args()

    data = fetch_videos(args)
    vids = data.get("videos", [])
    print(f"page: {data.get('url')}  videos: {len(vids)}")
    for i, v in enumerate(vids):
        print(f"  [{i}] {v.get('title','')!r} {v.get('width')}x{v.get('height')} {v.get('duration')}s {v.get('src','')[:120]}")

    ids = [vid for vid, _ in video_ids(vids)]
    if args.record:
        with open(args.record, "w") as f:
            json.dump({"url": data.get("url"), "ids": ids}, f, ensure_ascii=False, indent=1)
        print(f"recorded {len(ids)} video(s) -> {args.record}")
        return 0
    if args.list:
        return 0
    if not vids:
        print("页面里还没有 <video>：确认新视频节点已出片（节点标「新」）再抓", file=sys.stderr)
        return 2

    picked = None
    if args.new_vs:
        prev = set(json.load(open(args.new_vs)).get("ids", []))
        fresh = [v for v, vid in zip(vids, ids) if vid and vid not in prev]
        if len(fresh) != 1:
            print(f"--new-vs 期望恰好 1 条新增 video，实际 {len(fresh)} 条：{[(v.get('title'), v.get('src','')[-60:]) for v in fresh]}", file=sys.stderr)
            return 2
        picked = fresh[0]
    elif args.title:
        hits = [v for v in vids if args.title in (v.get("title") or "")]
        if len(hits) != 1:
            print(f"--title {args.title!r} 匹配 {len(hits)} 条（需唯一）", file=sys.stderr)
            return 2
        picked = hits[0]
    elif args.index is not None:
        try:
            picked = vids[args.index]
        except IndexError:
            print(f"没有第 {args.index} 个 video", file=sys.stderr)
            return 2
    elif len(vids) == 1:
        picked = vids[0]
    else:
        print("有多个 video：用 --new-vs / --title / --index 指定（或 --list 查看）", file=sys.stderr)
        return 2

    if not picked.get("src"):
        print("该 video 没有 src", file=sys.stderr)
        return 2
    if not args.out:
        print("需要 --out /tmp/xxx.mp4", file=sys.stderr)
        return 2
    url = full_url(picked["src"])
    print(f"picked {picked.get('title','')!r} → {url}")
    out, n = download(url, args.out)
    print(f"saved {out}  {n} bytes")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as e:
        print(f"tapnow-fetch: {e}", file=sys.stderr)
        sys.exit(1)
