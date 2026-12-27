#!/usr/bin/env python3
"""值守用提示词生成器：装扮 × 状态 / 装扮 × 动作 → 可直接粘进即梦 / TapNow 的中文提示词。

把踩坑总结固化成模板，值守不再每轮临场重写：
- 身份不变：同一只角色、脸型五官比例不变（防换脸/走形）
- 绿幕锁定：背景第一帧到最后一帧同一种均匀平涂纯绿；不偏色/泛黄/变暖/变暗/打光/暗角/滤镜
- 镜头锁定：完全静止，不推拉摇移；角色大小位置不变、全身含脚在画面内
- 动作段：用验证过的版本（sleep 结尾用「然后又慢慢抬起一点」避免诱导夜景；
  celebrate 明确「只蹦一次、幅度别过大、最后回到正面站好」防并集撑大）
- 装扮动作（2026-12-27 起）：每个动作都明确「装扮全程保持原样」；动作视频要回到
  正面站好，并写明开头约 N 秒内完成，方便截出和 PET_ACTIONS.seconds 一致的片段

用法：
  python3 scripts/watchdog-prompt.py --outfit backpack --state focus
  python3 scripts/watchdog-prompt.py --outfit scarf --action dumpling
  python3 scripts/watchdog-prompt.py --outfit backpack --state focus --platform tapnow
  python3 scripts/watchdog-prompt.py --outfit scarf --action hop --platform tapnow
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

# 动作素材（assets/outfit-<装扮>-<动作>.webm）的动作段。
# objects 填进「背景保持纯绿色，<objects>」；action 是「动作：…」后面的正文。
# 时长提示用 PET_ACTIONS.seconds 的近似值，方便截成和原动作一致的窗口。
ACTION_PROMPTS = {
    "dumpling": {
        "objects": "除噜噜和它手中的白色饺子外不出现其它物体",
        "action": "噜噜双手捧着一只白色饺子，笑着把它举到嘴边，张大嘴咬掉一大口，闭着眼睛开心地咀嚼，脸颊一鼓一鼓地嚼几下，然后满足地笑着回到正面站好。动作简洁，在开头约 2 秒内完成，之后保持正面站好不动。",
    },
    "hop": {
        "objects": "不出现其它物体",
        "action": "噜噜开心地原地蹦跶两下：向上跳两次，每次落地站稳；跳完立刻站住，之后一直保持正面站好不动。动作简洁，在开头约 1.1 秒内完成，后面保持正面站好不动。",
    },
    "spin": {
        "objects": "不出现其它物体",
        "action": "原地慢慢转一整圈，身体和衣服一起转，最后回到正面站好，不要扭曲身体。动作简洁，在开头约 1.4 秒内完成，之后保持正面站好不动。",
    },
    "roll": {
        "objects": "不出现其它物体",
        "action": "侧身躺下，就地滚一圈（身体保持完整、不要拉长），然后自己站起来回到正面。动作简洁，在开头约 2 秒内完成，之后保持正面站好不动。",
    },
    "cheer": {
        "objects": "不出现其它物体",
        "action": "噜噜开心地笑着，双手在胸前拍手鼓掌，身体轻轻左右摇晃，然后回到正面站好。动作简洁，在开头约 1.6 秒内完成，之后保持正面站好不动。",
    },
    "shy": {
        "objects": "不出现其它物体",
        "action": "噜噜害羞地用两只小爪子捂住脸，眼睛弯弯地笑，身体轻轻左右扭两下，然后把手放下回到正面站好。动作简洁，在开头约 1.6 秒内完成，之后保持正面站好不动。",
    },
    "dizzy": {
        "objects": "不出现其它物体",
        "action": "噜噜晕乎乎地原地晃来晃去，身体越歪越厉害，眼睛转圈圈，头顶冒出几颗小星星，然后勉强站稳回到正面站好。动作简洁，在开头约 1.8 秒内完成，之后保持正面站好不动。",
    },
    "newyear": {
        "objects": "不出现其它物体",
        "action": "噜噜双手在胸前抱拳，开心地笑着，微微低头作揖拜年，然后直起身回到正面站好。动作简洁，在开头约 2 秒内完成，之后保持正面站好不动。",
    },
    "redpacket": {
        "objects": "除噜噜和它手中的红包外不出现其它物体",
        "action": "噜噜双手捧着一个红色红包，开心地把它举到胸前晃一晃，笑得眼睛弯弯，然后回到正面站好。动作简洁，在开头约 2 秒内完成，之后保持正面站好不动。",
    },
    "fu": {
        "objects": "除噜噜和它手中的福字纸外不出现其它物体",
        "action": "噜噜双手拿着一张红底金字的方形「福」字纸，开心地把它举到胸前展示，笑得眼睛弯弯，然后回到正面站好。动作简洁，在开头约 2 秒内完成，之后保持正面站好不动。",
    },
    "fireworks": {
        "objects": "不出现其它物体",
        "action": "噜噜开心地双手举起来，抬头看着上方，眼睛亮亮的，嘴巴张成小圆形，身边绽放着彩色烟花，开心地轻轻摇晃身体，然后笑着回到正面站好。动作简洁，在开头约 2 秒内完成，之后保持正面站好不动。",
    },
    "lion": {
        "objects": "除噜噜和它头上戴着的彩色舞狮狮头外不出现其它物体",
        "action": "噜噜双手撑起一个彩色的舞狮狮头，开心地上下摆动、左右摇晃，轻轻跳两下，然后放下狮头回到正面站好。动作简洁，在开头约 2.2 秒内完成，之后保持正面站好不动。",
    },
    "pat": {
        "objects": "不出现其它物体",
        "action": "噜噜开心地眯起眼睛、笑起来，头轻轻向一侧歪，再慢慢直回来，身体跟着轻轻左右摇晃，两只小爪子举到胸前，像被摸头一样很享受；动作结束后回到正面站好。动作简洁，在开头约 2 秒内完成，之后保持正面站好不动。",
    },
    "feed": {
        "objects": "除噜噜和它面前的一根带绿叶的小胡萝卜外不出现其它物体",
        "action": "噜噜低头看见面前一根带绿叶的小胡萝卜，眼睛亮起来，开心地用两只小爪子捧起胡萝卜，张大嘴咬一口，眯起眼睛嚼嚼嚼，露出满足的笑容，最后开心地回到正面站好。动作简洁，在开头约 2 秒内完成，之后保持正面站好不动。",
    },
}

GREEN_SCREEN_RULES = (
    "背景从第一帧到最后一帧都是同一种均匀平涂的纯绿色，不允许偏色、泛黄、变暖、"
    "明暗变化、渐变、阴影或其它物体；整个画面亮度与色彩饱和度全程完全一致，"
    "不要变暗、不要打光、不要暗角、不要滤镜。"
)

IDENTITY_RULE = "角色全程是同一只水豚，脸型、五官和身体比例绝不改变。"


def _wrap_platform(body: str, platform: str) -> str:
    if platform == "jimeng":
        return body
    if platform == "tapnow":
        return (
            "用上面这张图做首帧，生成一条 5 秒、1:1 的动画："
            f"{body}\n请用 Seedance 2.0 Mini（480p、1:1、5 秒），只做这一条，预算 30 Tapies 左右。"
        )
    raise ValueError(f"未知平台 {platform!r}（可选：jimeng, tapnow）")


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
    return _wrap_platform(body, platform)


def build_action_prompt(outfit: str, action: str, platform: str = "jimeng") -> str:
    if outfit not in OUTFITS:
        raise ValueError(f"未知装扮 {outfit!r}（可选：{', '.join(OUTFITS)}）")
    if action not in ACTION_PROMPTS:
        raise ValueError(f"未知动作 {action!r}（可选：{', '.join(ACTION_PROMPTS)}）")
    outfit_desc = OUTFITS[outfit]
    spec = ACTION_PROMPTS[action]
    body = (
        f"首帧中这只{outfit_desc}的橙色卡通水豚保持完全不变：同一只角色、同样的配色与比例，"
        "戴橙色小帽子、穿橙色短裤，站在纯绿色背景前。镜头完全静止不动，角色大小和位置保持不变，"
        f"全身（含脚）始终在画面内，背景保持纯绿色，{spec['objects']}。"
        f"{IDENTITY_RULE}装扮全程保持原样，不能消失、改变颜色或位置。"
        f"动作：{spec['action']}\n{GREEN_SCREEN_RULES}"
    )
    return _wrap_platform(body, platform)


def main() -> int:
    ap = argparse.ArgumentParser(description="生成即梦 / TapNow 的装扮状态/动作提示词")
    ap.add_argument("--outfit", choices=list(OUTFITS), help="装扮")
    ap.add_argument("--state", help="状态（也兼容直接传动作 id）")
    ap.add_argument("--action", choices=list(ACTION_PROMPTS), help="动作")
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
        print("actions: " + ", ".join(ACTION_PROMPTS))
        for key, value in ACTION_PROMPTS.items():
            print(f"  {key}: {value['action']}")
        return 0
    if not args.outfit or (not args.state and not args.action):
        ap.error("需要 --outfit 和 --state 或 --action（或用 --list 查看）")
    if args.state and args.action:
        ap.error("--state 和 --action 只能二选一")
    try:
        if args.action:
            print(build_action_prompt(args.outfit, args.action, args.platform))
        elif args.state in ACTIONS:
            print(build_prompt(args.outfit, args.state, args.platform))
        else:
            # 兼容值守提示词里的 --state <动作 id>（例如 outfit-action 队列项）
            print(build_action_prompt(args.outfit, args.state, args.platform))
    except ValueError as e:
        print(str(e), file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
