#!/usr/bin/env python3
"""值守用提示词生成器：装扮 × 状态 → 可直接粘进即梦 / TapNow 的中文提示词。

把踩坑总结固化成模板，值守不再每轮临场重写：
- 身份不变：同一只角色、脸型五官比例不变（防换脸/走形）
- 绿幕锁定：背景第一帧到最后一帧同一种均匀平涂纯绿；不偏色/泛黄/变暖/变暗/打光/暗角/滤镜
- 镜头锁定：完全静止，不推拉摇移；角色大小位置不变、全身含脚在画面内
- 动作段：用验证过的版本（sleep 结尾用「然后又慢慢抬起一点」避免诱导夜景；
  celebrate 明确「只蹦一次、幅度别过大、最后回到正面站好」防并集撑大）

用法：
  python3 scripts/watchdog-prompt.py --outfit backpack --state focus
  python3 scripts/watchdog-prompt.py --outfit backpack --state focus --platform tapnow
  python3 scripts/watchdog-prompt.py --list
"""
from __future__ import annotations

import argparse
import sys

# 与 docs/outfit-video-queue.md 的装扮描述一致（首帧 images/outfits/<outfit>-01.png 就是照它们出的）
OUTFITS = {
    "scarf": "脖子上围着一条红色围巾，围巾尾端自然垂下",
    "beret": "头上（橘子上方）歪戴着一顶深蓝色贝雷帽",
    "glasses": "戴着一副圆框眼镜",
    "headphones": "戴着一副头戴式耳机，横跨头顶",
    "santa": "戴着一顶红色圣诞帽，帽尖带白色绒球",
    "backpack": "背着一只蓝色小书包，肩带在胸前",
}

ACTIONS = {
    "idle": "安静地站着缓慢呼吸，身体轻微起伏，偶尔眨眼。",
    "sleep": "困了打瞌睡，眼睛闭起来，头一点一点往下垂，身体轻轻晃动，然后又慢慢抬起一点。",
    "focus": "专心盯着正前方，眉头微微皱起，身体一动不动，只有眼睛偶尔快速扫视。",
    "thinking": "低头思考，眼神左右游移，一只前爪轻轻托着下巴。",
    "alert": "突然抬头，眼睛睁大，抬起一只前爪朝前招呼，像在着急提醒别人。",
    "celebrate": "非常开心地原地蹦跳一次，双手拍手，笑得很开。蹦跳只做一次，幅度不要过大，最后回到正面站好。",
}

GREEN_SCREEN_RULES = (
    "背景从第一帧到最后一帧都是同一种均匀平涂的纯绿色，不允许偏色、泛黄、变暖、"
    "明暗变化、渐变、阴影或其它物体；整个画面亮度与色彩饱和度全程完全一致，"
    "不要变暗、不要打光、不要暗角、不要滤镜。"
)

IDENTITY_RULE = "角色全程是同一只水豚，脸型、五官和身体比例绝不改变。"


def build_prompt(outfit: str, state: str, platform: str = "jimeng") -> str:
    if outfit not in OUTFITS:
        raise ValueError(f"未知装扮 {outfit!r}（可选：{', '.join(OUTFITS)}）")
    if state not in ACTIONS:
        raise ValueError(f"未知状态 {state!r}（可选：{', '.join(ACTIONS)}）")
    outfit_desc = OUTFITS[outfit]
    action = ACTIONS[state]
    body = (
        f"首帧中这只{outfit_desc}的橙色卡通水豚保持完全不变：同一只角色、同样的配色与比例，"
        "戴橙色小帽子、穿橙色短裤，站在纯绿色背景前。镜头完全静止不动，角色大小和位置保持不变，"
        "全身（含脚）始终在画面内，背景保持纯绿色，不出现其它物体。"
        f"{IDENTITY_RULE}动作：{action}\n{GREEN_SCREEN_RULES}"
    )
    if platform == "jimeng":
        return body
    if platform == "tapnow":
        return (
            "用上面这张图做首帧，生成一条 5 秒、1:1 的动画："
            f"{body}\n请用 Seedance 2.0 Mini（480p、1:1、5 秒），只做这一条，预算 30 Tapies 左右。"
        )
    raise ValueError(f"未知平台 {platform!r}（可选：jimeng, tapnow）")


def main() -> int:
    ap = argparse.ArgumentParser(description="生成梦见 / TapNow 的装扮状态提示词")
    ap.add_argument("--outfit", choices=list(OUTFITS), help="装扮")
    ap.add_argument("--state", choices=list(ACTIONS), help="状态")
    ap.add_argument("--platform", choices=["jimeng", "tapnow"], default="jimeng")
    ap.add_argument("--list", action="store_true", help="列出装扮/状态/动作")
    args = ap.parse_args()
    if args.list:
        print("outfits: " + ", ".join(OUTFITS))
        for key, value in OUTFITS.items():
            print(f"  {key}: {value}")
        print("states: " + ", ".join(ACTIONS))
        for key, value in ACTIONS.items():
            print(f"  {key}: {value}")
        return 0
    if not args.outfit or not args.state:
        ap.error("需要 --outfit 和 --state（或用 --list 查看）")
    try:
        print(build_prompt(args.outfit, args.state, args.platform))
    except ValueError as e:
        print(str(e), file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
