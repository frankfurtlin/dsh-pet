#!/usr/bin/env python3
"""
asset-queue.py —— 噜噜素材队列的机器接口（给「每 6 小时值守」用）

队列的唯一来源是人读的两份文档，不另建 JSON 真相源：

  docs/state-video-progress.md   状态视频（含动作素材的复查记录）
  docs/outfit-video-queue.md     六件装扮 × 六状态 = 36 条
  docs/outfit-action-queue.md    六件装扮 × 14 个动作 = 84 条（2026-12-27 新增）

这个脚本只做三件事，其余判断留给值守那轮：

  next            按优先级挑第一条还没做的，输出 JSON（含源文件行号，方便读对应提示词）
  list            列出全部条目与状态
  mark <id> ...   把某条的状态写回文档（人读的地方永远是准的）

条目 id：`state:focus` / `outfit:scarf:idle` / `outfit-action:scarf:dumpling`

用法：
  python3 scripts/asset-queue.py next --json
  python3 scripts/asset-queue.py list
  python3 scripts/asset-queue.py mark outfit:scarf:idle --status done --note "即梦 Seedance 1.0 Fast，6/6 状态已出"
  python3 scripts/asset-queue.py mark outfit-action:scarf:dumpling --status done --note "即梦 10 分，QC 1.8"
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

STATUS_DONE = {"done"}
STATUS_TODO = {"todo", "needs-reshoot", ""}

STATE_DOC = "docs/state-video-progress.md"
OUTFIT_DOC = "docs/outfit-video-queue.md"
OUTFIT_ACTION_DOC = "docs/outfit-action-queue.md"
# 装扮队列里「一行六个状态」的顺序（与队列表 1–6 行的写法一致）
STATES_ORDER = ["idle", "thinking", "sleep", "alert", "celebrate", "focus"]


def repo_root() -> Path:
    for parent in Path(__file__).resolve().parents:
        if (parent / "package.json").is_file():
            return parent
    sys.exit("找不到仓库根（没有 package.json）")


def clean(cell: str) -> str:
    """去掉 markdown 强调符和两边空白。"""
    return re.sub(r"[*`]", "", cell).strip()


def status_of(cell: str) -> str:
    text = clean(cell).lower()
    if text.startswith("done"):
        return "done"
    if text.startswith("needs-reshoot") or text.startswith("need-reshoot"):
        return "needs-reshoot"
    if text.startswith("pending"):
        return "pending"
    if text.startswith("blocked"):
        return "blocked"
    return "todo"


def parse_state_doc(root: Path) -> list[dict]:
    """状态素材表：| 优先级 | 状态 | 素材 | 来源 | status | 备注 |"""
    path = root / STATE_DOC
    items: list[dict] = []
    rows = path.read_text(encoding="utf-8").splitlines()
    in_state = False
    for index, line in enumerate(rows, start=1):
        if line.startswith("## "):
            in_state = line.strip() == "## 状态素材"
            continue
        if not in_state or not line.startswith("|"):
            continue
        cells = [cell for cell in line.strip().strip("|").split("|")]
        if len(cells) < 5:
            continue
        raw_state = cells[1].strip()
        priority, asset = clean(cells[0]), clean(cells[2])
        # 状态名在文档里写成 `focus`（反引号），clean() 会把反引号去掉，所以这里看原始格
        if not re.fullmatch(r"\d+", priority) or not (raw_state.startswith("`") and raw_state.endswith("`")):
            continue
        key = raw_state.strip("`")
        items.append({
            "id": f"state:{key}",
            "kind": "state",
            "key": key,
            "priority": int(priority),
            "asset": asset,
            "status": status_of(cells[4]),
            "status_cell": cells[4],
            "source": STATE_DOC,
            "line": index,
        })
    return items


def parse_outfit_doc(root: Path) -> list[dict]:
    """装扮队列表：| # | 装扮 | 状态 | status |"""
    path = root / OUTFIT_DOC
    items: list[dict] = []
    for index, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
        if not line.startswith("|"):
            continue
        cells = [cell for cell in line.strip().strip("|").split("|")]
        if len(cells) < 4:
            continue
        first, outfit, state = clean(cells[0]), clean(cells[1]), clean(cells[2])
        if not re.fullmatch(r"\d+|[\d]+–[\d]+", first):
            continue
        if not re.fullmatch(r"[a-z]+", outfit):
            continue
        status = status_of(cells[3])
        # 文档把「同一步的六个状态」压成一行区间：`| 7–12 | beret | idle…focus | todo |`
        if "–" in first:
            start, end = (int(part) for part in first.split("–"))
            states = [state] * (end - start + 1) if re.fullmatch(r"[a-z]+", state) else STATES_ORDER[: end - start + 1]
        else:
            start, states = int(first), [state]
        for offset, one in enumerate(states):
            items.append({
                "id": f"outfit:{outfit}:{one}",
                "kind": "outfit",
                "outfit": outfit,
                "state": one,
                "priority": 100 + start + offset,
                "status": status,
                "status_cell": cells[3],
                "source": OUTFIT_DOC,
                "line": index,
            })
    return items


def parse_outfit_action_doc(root: Path) -> list[dict]:
    """装扮动作队列表：| # | 装扮 | 动作 | status | 备注 |。

    84 条一行一条，不压区间；status 在第 4 格，备注在第 5 格（mark 的通用逻辑会
    把 --note 追加到最后一格）。文件不存在时当作空队列（临时测试仓库兼容）。
    """
    path = root / OUTFIT_ACTION_DOC
    if not path.is_file():
        return []
    items: list[dict] = []
    for index, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
        if not line.startswith("|"):
            continue
        cells = [cell for cell in line.strip().strip("|").split("|")]
        if len(cells) < 5:
            continue
        first, outfit, action = clean(cells[0]), clean(cells[1]), clean(cells[2])
        if not re.fullmatch(r"\d+", first):
            continue
        if not re.fullmatch(r"[a-z]+", outfit) or not re.fullmatch(r"[a-z]+", action):
            continue
        items.append({
            "id": f"outfit-action:{outfit}:{action}",
            "kind": "outfit-action",
            "outfit": outfit,
            "action": action,
            "priority": 200 + int(first),
            "status": status_of(cells[3]),
            "status_cell": cells[3],
            "source": OUTFIT_ACTION_DOC,
            "line": index,
        })
    return items


def load(root: Path) -> list[dict]:
    return parse_state_doc(root) + parse_outfit_doc(root) + parse_outfit_action_doc(root)


def cmd_list(root: Path, as_json: bool) -> int:
    items = load(root)
    if as_json:
        print(json.dumps(items, ensure_ascii=False, indent=2))
        return 0
    width = max(len(item["id"]) for item in items)
    for item in items:
        print(f"{item['id']:<{width}}  {item['status']:<14} {item['source']}:{item['line']}")
    open_count = sum(1 for item in items if item["status"] != "done")
    print(f"\n共 {len(items)} 条，未完成 {open_count} 条")
    return 0


def cmd_next(root: Path, as_json: bool, skip_blocked: bool = False, skip_pending: bool = False) -> int:
    items = [item for item in load(root) if item["status"] != "done"]
    if not items:
        print(json.dumps({"done": True, "message": "队列全部完成，可以删掉值守任务"}, ensure_ascii=False))
        return 0
    blocked = sum(1 for item in items if item["status"] == "blocked")
    pending = sum(1 for item in items if item["status"] == "pending")
    candidates = [
        item for item in items
        if not (skip_blocked and item["status"] == "blocked")
        and not (skip_pending and item["status"] == "pending")
    ]
    if not candidates:
        payload = {
            "done": False,
            "exhausted": True,
            "remaining": len(items),
            "blocked": blocked,
            "pending": pending,
            "message": f"剩余 {len(items)} 条全部是 blocked/pending，本轮没有可继续的条目",
        }
        if as_json:
            print(json.dumps(payload, ensure_ascii=False, indent=2))
        else:
            print(payload["message"])
        return 0
    # pending 先处理（复查上轮提交的慢队列，不要重复提交）；其余按队列序号，
    # needs-reshoot 排在同级前面。状态视频 priority 1–6，装扮 100+。
    candidates.sort(key=lambda item: (
        0 if item["status"] == "pending" else 1,
        item["priority"],
        0 if item["status"] == "needs-reshoot" else 1,
    ))
    item = candidates[0]
    item = {**item, "remaining": len(items), "blocked": blocked, "pending": pending, "done": False}
    if as_json:
        print(json.dumps(item, ensure_ascii=False, indent=2))
    else:
        print(f"下一条：{item['id']}（{item['status']}，剩 {item['remaining']} 条，blocked {blocked}，pending {pending}）→ {item['source']}:{item['line']}")
    return 0


def rewrite_cell(line: str, status_cell: str, new_value: str) -> str:
    """只替换状态那一格，其它列原样保留（包括带空格的备注）。"""
    parts = line.split("|")
    for index, part in enumerate(parts):
        if part.strip() == status_cell.strip():
            trailing = " " if part.endswith(" ") else ""
            parts[index] = f" **{new_value}**{trailing}" if not new_value.startswith("**") else f" {new_value}"
            break
    else:
        sys.exit(f"在行里找不到状态格：{status_cell!r}")
    return "|".join(parts)


def split_group_row(raw: str, target_state: str, value: str, note: str) -> list[str] | None:
    """把「一件装扮压成一行区间」的队列表行拆成逐状态的行。

    文档里 `| 7–12 | beret | idle…focus | todo |` 六条共用一格状态，直接改状态格
    会把六条一起标掉（2026-12-15 实测：标 beret:idle 后剩余条数凭空少 5）。
    这里只把目标状态写成新值，其余状态保留原来的状态文本。不是区间行返回 None。
    """
    parts = raw.split("|")
    if len(parts) < 6:
        return None
    match = re.fullmatch(r"(\d+)\s*[–-]\s*(\d+)", clean(parts[1]))
    if not match:
        return None
    start, end = int(match.group(1)), int(match.group(2))
    outfit, state_text, status_text = clean(parts[2]), clean(parts[3]), clean(parts[4])
    count = end - start + 1
    states = [state_text] * count if re.fullmatch(r"[a-z]+", state_text) else STATES_ORDER[:count]
    rows = []
    for offset, one in enumerate(states):
        if one == target_state:
            cell = f"**{value}**" if not value.startswith("**") else value
            if note:
                cell = f"{cell}；{note}"
        else:
            cell = status_text or "todo"
        rows.append(f"| {start + offset} | {outfit} | {one} | {cell} |")
    return rows


def cmd_mark(root: Path, item_id: str, status: str, note: str) -> int:
    items = load(root)
    target = next((item for item in items if item["id"] == item_id), None)
    if target is None:
        sys.exit(f"队列里没有 {item_id}")
    path = root / target["source"]
    lines = path.read_text(encoding="utf-8").splitlines(keepends=True)
    raw = lines[target["line"] - 1]
    value = status
    if status == "done":
        import datetime
        value = f"done ({datetime.date.today().isoformat()})"
    if target["kind"] == "outfit":
        grouped = split_group_row(raw.rstrip("\n"), target["state"], value, note)
        if grouped is not None:
            lines[target["line"] - 1 : target["line"]] = [row + "\n" for row in grouped]
            path.write_text("".join(lines), encoding="utf-8")
            print(f"✓ {item_id} → {value}（{target['source']}:{target['line']}，区间行已拆成 {len(grouped)} 行）")
            return 0
    new_line = rewrite_cell(raw.rstrip("\n"), target["status_cell"], value)
    if note:
        # 备注追加到该行最后一格（列数够才写，避免破坏表结构）
        cells = new_line.split("|")
        if len(cells) >= 7:
            cells[-2] = cells[-2].rstrip() + f"；{note} "
            new_line = "|".join(cells)
        elif target["kind"] == "outfit":
            # 装扮表只有四列，没有独立的备注列：把备注挂进状态格
            cells[4] = cells[4].rstrip() + f"；{note} "
            new_line = "|".join(cells)
    lines[target["line"] - 1] = new_line + ("\n" if raw.endswith("\n") else "")
    path.write_text("".join(lines), encoding="utf-8")
    print(f"✓ {item_id} → {value}（{target['source']}:{target['line']}）")
    return 0


def main() -> int:
    root = repo_root()
    ap = argparse.ArgumentParser(description="噜噜素材队列（状态视频 + 装扮视频）")
    sub = ap.add_subparsers(dest="cmd", required=True)
    for name in ("next", "list"):
        sp = sub.add_parser(name)
        sp.add_argument("--json", action="store_true")
        if name == "next":
            sp.add_argument("--skip-blocked", action="store_true", help="跳过 blocked 条目，本轮继续找可做的下一条")
            sp.add_argument("--skip-pending", action="store_true", help="跳过已提交等出片的 pending 条目，本轮继续找别的")
    mp = sub.add_parser("mark")
    mp.add_argument("item")
    mp.add_argument("--status", default="done", choices=["done", "todo", "needs-reshoot", "pending", "blocked"])
    mp.add_argument("--note", default="")
    args = ap.parse_args()

    if args.cmd == "list":
        return cmd_list(root, args.json)
    if args.cmd == "next":
        return cmd_next(root, args.json, args.skip_blocked, args.skip_pending)
    return cmd_mark(root, args.item, args.status, args.note)


if __name__ == "__main__":
    sys.exit(main())
