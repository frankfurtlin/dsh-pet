# 装扮动作素材：6 件 × 14 个动作（84 条）生成队列

> **2026-12-27 建立**。用户反馈「加了装扮的动作都没带装扮」：`anim-*.webm` 是空装主角色的
> 出片，播动作时 CSS 还会把 SVG 装扮层藏起来；36 条装扮素材只覆盖了六个**状态**
> （`outfit-<装扮>-<状态>.webm`）。用户选择**全量 6 × 12 + pat/feed 排队出装扮动作视频**，
> 不用 2D SVG 罩层。本文件是这一队列的唯一真相源，机器接口：
> `python3 scripts/asset-queue.py next --json`（item id `outfit-action:<装扮>:<动作>`）。

## 为什么不能用 2D SVG 罩层

`docs/outfit-video-queue.md` 已经结论过：装扮 SVG 的 100×100 坐标是对着 2D 图集量的，
本体换成 3D 状态视频后比例/落位都变了，**叠层会穿模**（围巾飘在腰外、贝雷帽浮在头顶）。
所以 2026-12-13 起 36 条装扮状态视频把装扮渲进了画面。动作同理：装扮在动作里要真出现，
只能出 `outfit-<装扮>-<动作>.webm`，不能拿 SVG 罩层假装；未出的组合继续播无装扮的
通用 `anim-<动作>.webm`，这是用户已接受的过渡状态。

## 范围、成本、优先级

- 6 件装扮 × 14 个动作（12 个菜单动作 + 隐藏的 `pat` / `feed`）= **84 条**。
- 即梦 Seedance 1.0 Fast：**10 积分 / 5s / 条**，全量约 **840 积分**；按每日 +40 约
  **21 天**。默认红围巾 14 条 ≈ 140 积分 ≈ 3–4 天。TapNow / LibTV 等只作补充，不充值/不买会员。
- 首帧统一 `images/outfits/<装扮>-01.png`（Seedream 已出，1536²，带即梦水印；
  **直接当首帧**，出片后按 `--mask "0,0,340,200;700,780,260,180"` 挖掉两角水印；
  TapNow 走 `scripts/clean-first-frame.py` 先清角）。
- 目标时长对齐 `client-src/actions.js` 的 `PET_ACTIONS.seconds`（下表）。
- **优先级**：先默认 `scarf`，再到 `beret` / `glasses` / `headphones` / `santa` / `backpack`；
  同一装扮内先 `dumpling`（用户刚点播的）+ 空闲自演的 6 个动作（`hop` / `spin` / `roll` /
  `cheer` / `shy` / `dizzy`），再春节动作，最后 `pat` / `feed`。有可用额度就连续做，
  慢队列 30 分钟未出片记 `pending`，不重复提交。

## 队列

| # | 装扮 | 动作 | status | 备注 |
|---|---|---|---|---|
| 1 | scarf | dumpling | **done (2026-12-27)** | 即梦 Seedance 1.0 Fast，10 分；`--fps 137` 整段重定时 2.20s；`--key-mode adaptive --erode 1 --fill-inner-green`；QC ok 398px/54%/diff 2.082/2.20s；人眼通过（首末帧站立）。 |
| 2 | scarf | hop | **done (2026-12-28)** | 首版即梦 5s 连续蹦到 4.2s，截不出 1.2s 的起站→落站（只有最后 ~0.8s 是站姿）；重出用**首尾帧**（首=尾=`images/outfits/scarf-01.png`）并写「只蹦两下就立刻站住」。；即梦 Seedance 1.0 Fast，10 分；源 5s 蹦了 5 下，截 2.30–3.70s 两次完整蹦跳（--start 138 --frames 85 --fps 70.83 → 1.20s），首末帧正面站立；QC ok 347px/65%/diff 4.006/1.20s；人眼通过 |
| 3 | scarf | spin | **done (2026-12-27)** | 即梦 Seedance 1.0 Fast，10 分；`--start 0 --frames 180 --fps 115.4` → 1.56s（源 5s，取到 3.0s 正面回正）；QC ok 398px/54%/diff 1.517/1.56s；人眼通过。 |
| 4 | scarf | roll | **done (2026-12-28)** |；即梦 Seedance 1.0 Fast，10 分；--frames 264 @120fps = 2.20s（源 0–4.38s），--fit-height 396；QC 例外：躺倒姿态（height 321 / aspectMax 1.605 按手册豁免；透明 60%/diff 2.505/2.20s 通过）；人眼通过（身体未拉长、围巾跟身）；固定高度定标下滚动极值帧边缘略有裁切（同旧 anim-roll） |
| 5 | scarf | cheer | **done (2026-12-28)** |；即梦 Seedance 1.0 Fast，10 分；首提「生成失败，本次不消耗积分」，重新生成 1 版采用；整段 301 帧 @167.2fps = 1.80s；QC ok 397px（384–408）/透明 56%/diff 2.855/1.80s；人眼通过（末帧站定、围巾在） |
| 6 | scarf | shy | **done (2026-12-28)** |；即梦 Seedance 1.0 Fast，10 分；--start 0 --frames 216 @120fps = 1.80s（源 0–3.6s）；QC ok 391px（378–408）/透明 53%/diff 2.316/1.80s；人眼通过（捂脸→眼弯笑→放下手站好，围巾在）；慢队列 99% 停留约 10 分钟后约 19 分钟出片 |
| 7 | scarf | dizzy | **done (2026-12-29)** |；本轮余额耗尽：即梦 00:05 回补 40 已用在 hop/roll/cheer/shy 各 10 分 → 0；TapNow 6<30、LibTV 21<32、可灵 0、海螺 0、万相 0、清影角色走形不可用；等 12-29 00:00 即梦回补 40；即梦 Seedance 1.0 Fast，10 分；取 0–2.5s（--start 0 --frames 150 --fps 75 = 2.00s），--key-mode adaptive --erode 1 --fill-inner-green；QC ok 380px/65%/diff 1.663/2.00s；人眼通过（首末帧正面站立、围巾全程在）；源片后半段起跳找平衡，截到站稳前；闸门 68/68 + 166/166、真机 dizzy 验证通过 |
| 8 | scarf | newyear | **done (2026-12-29)** |；06:05 复查无可用额度：即梦 0(<10，12-29 00:00 回补 40)、TapNow 6(<30)、LibTV 21(<32)、可灵/海螺/万相 0、秒哒 0、VidMuse 503、清影角色走形；pending 0；即梦 Seedance 1.0 Fast，10 分；取 0–2.8s（--start 0 --frames 168 --fps 76.3636 = 2.20s），--key-mode adaptive --erode 1 --fill-inner-green；QC ok 382px/56%/diff 1.422/2.20s；人眼通过（抱拳低头作揖→起身微笑站定）；闸门 68/68 + 166/166、真机 newyear 验证通过 |
| 9 | scarf | redpacket | **done (2026-12-29)** |；即梦 Seedance 1.0 Fast，10 分；取 0–4.0s（--start 0 --frames 240 --fps 109.0909 = 2.20s），--key-mode adaptive --erode 1 --fill-inner-green；QC ok 397px/48%/diff 3.409/2.20s；人眼通过（举红包晃、末帧正面站定红包仍在）；闸门 68/68 + 166/166、真机 redpacket 验证通过 |
| 10 | scarf | fu | **done (2026-12-29)** |；即梦 Seedance 1.0 Fast，10 分；取 0–3.6s（--start 0 --frames 216 --fps 90 = 2.40s），--key-mode adaptive --erode 1 --fill-inner-green；QC ok 349px/63%/diff 1.796/2.40s；人眼通过（福字纸完整可读、末帧正面站定）；闸门 68/68 + 166/166、真机 fu 验证通过 |
| 11 | scarf | fireworks | **done (2026-12-30)** |；01:40 无可用额度：即梦 0（12-30 00:00 回补 40）、TapNow 6<30、LibTV 21<32、可灵/海螺/万相 0、清影角色走形、秒哒 0、VidMuse 503；即梦 Seedance 1.0 Fast，10 分；整段 301 帧 @125.42fps = 2.40s；--key-mode adaptive --erode 1 --fill-inner-green；真烟花→--kind scene；QC ok 227px/84%/diff 4.342/2.40s；人眼通过（首末帧正面站立、围巾全程在、烟花真实存在）；闸门 68/68 + 166/166、真机 fireworks 验证通过 |
| 12 | scarf | lion | **done (2026-12-30)** |；06:05 复查无可用额度：即梦 0（12-30 00:00 回补 40）、TapNow 6<30、LibTV 21<32、可灵/海螺/万相 0、清影角色走形、秒哒 0、VidMuse 503；pending 0；即梦 Seedance 1.0 Fast，10 分；整段 301 帧 @115.77fps = 2.60s；--key-mode adaptive --erode 1（不用 --fill-inner-green，否则狮头纯绿眼球被挖洞）；QC ok 389px/59%/diff 5.745/2.60s；人眼通过（狮头+围巾在、无水印/穿模；末帧狮头仍在但正面站定——模型未按提示放下狮头）；闸门 68/68 + 166/166、真机 lion 验证通过 |
| 13 | scarf | pat | **done (2026-12-30)** |；即梦 Seedance 1.0 Fast，10 分；整段 301 帧 @119.44fps = 2.52s；--key-mode adaptive --erode 1 --fill-inner-green；QC ok 397px/52%/diff 2.262/2.52s；人眼通过（首末帧站姿、围巾全程在）；verify-ui 的 pat/feed 断言更新为接受装扮版；闸门 68/68 + 166/166、真机摸摸验证通过 |
| 14 | scarf | feed | **done (2026-12-30)** |；即梦 Seedance 1.0 Fast，10 分；整段 301 帧 @119.44fps = 2.52s；--key-mode adaptive --erode 1（不用 --fill-inner-green，保胡萝卜绿叶）；QC ok 389px/53%/diff 2.053/2.52s；人眼通过（胡萝卜绿叶完整、围巾在、末帧抱胡萝卜正面站立）；闸门 68/68 + 166/166、真机喂食验证通过 |
| 15 | beret | dumpling | **blocked** |；12-30 01:15 无可用额度：即梦 0（今日 40 已用完，等 12-31 00:00 回补 40）、TapNow 6<30、LibTV 21<32、可灵/海螺/万相/秒哒 0、清影走形、VidMuse 503 |
| 16 | beret | hop | **blocked** |；12-30 06:05 复查无可用额度：即梦 0（今日 40 已用完，等 12-31 00:00 回补 40）、TapNow 6<30、LibTV 21<32、可灵/海螺/万相/秒哒 0、清影走形、VidMuse 503；pending 0 |
| 17 | beret | spin | todo |  |
| 18 | beret | roll | todo |  |
| 19 | beret | cheer | todo |  |
| 20 | beret | shy | todo |  |
| 21 | beret | dizzy | todo |  |
| 22 | beret | newyear | todo |  |
| 23 | beret | redpacket | todo |  |
| 24 | beret | fu | todo |  |
| 25 | beret | fireworks | todo |  |
| 26 | beret | lion | todo |  |
| 27 | beret | pat | todo |  |
| 28 | beret | feed | todo |  |
| 29 | glasses | dumpling | todo |  |
| 30 | glasses | hop | todo |  |
| 31 | glasses | spin | todo |  |
| 32 | glasses | roll | todo |  |
| 33 | glasses | cheer | todo |  |
| 34 | glasses | shy | todo |  |
| 35 | glasses | dizzy | todo |  |
| 36 | glasses | newyear | todo |  |
| 37 | glasses | redpacket | todo |  |
| 38 | glasses | fu | todo |  |
| 39 | glasses | fireworks | todo |  |
| 40 | glasses | lion | todo |  |
| 41 | glasses | pat | todo |  |
| 42 | glasses | feed | todo |  |
| 43 | headphones | dumpling | todo |  |
| 44 | headphones | hop | todo |  |
| 45 | headphones | spin | todo |  |
| 46 | headphones | roll | todo |  |
| 47 | headphones | cheer | todo |  |
| 48 | headphones | shy | todo |  |
| 49 | headphones | dizzy | todo |  |
| 50 | headphones | newyear | todo |  |
| 51 | headphones | redpacket | todo |  |
| 52 | headphones | fu | todo |  |
| 53 | headphones | fireworks | todo |  |
| 54 | headphones | lion | todo |  |
| 55 | headphones | pat | todo |  |
| 56 | headphones | feed | todo |  |
| 57 | santa | dumpling | todo |  |
| 58 | santa | hop | todo |  |
| 59 | santa | spin | todo |  |
| 60 | santa | roll | todo |  |
| 61 | santa | cheer | todo |  |
| 62 | santa | shy | todo |  |
| 63 | santa | dizzy | todo |  |
| 64 | santa | newyear | todo |  |
| 65 | santa | redpacket | todo |  |
| 66 | santa | fu | todo |  |
| 67 | santa | fireworks | todo |  |
| 68 | santa | lion | todo |  |
| 69 | santa | pat | todo |  |
| 70 | santa | feed | todo |  |
| 71 | backpack | dumpling | todo |  |
| 72 | backpack | hop | todo |  |
| 73 | backpack | spin | todo |  |
| 74 | backpack | roll | todo |  |
| 75 | backpack | cheer | todo |  |
| 76 | backpack | shy | todo |  |
| 77 | backpack | dizzy | todo |  |
| 78 | backpack | newyear | todo |  |
| 79 | backpack | redpacket | todo |  |
| 80 | backpack | fu | todo |  |
| 81 | backpack | fireworks | todo |  |
| 82 | backpack | lion | todo |  |
| 83 | backpack | pat | todo |  |
| 84 | backpack | feed | todo |  |

## 每个动作的出片规格

| 动作 | 目标时长 | QC kind | 转码/验收备注 |
|---|---|---|---|
| `dumpling` 吃饺子 | 2.20s | outfit-action | `--fill-inner-green`（白色饺子不是绿；内部绿缝要抠） |
| `hop` 蹦跶 | 1.20s | outfit-action | 一律含脚、回到正面站好；`--fill-inner-green` |
| `spin` 转圈 | 1.56s | outfit-action | 正面→侧面→背面→正面，角色宽高比不能崩；`--fill-inner-green` |
| `roll` 打滚 | 2.20s | outfit-action（**躺倒例外**） | 加 `--fit-height 396`；躺着时高度/宽高比指标不适用，QC 会在高度/宽高比报红——人眼确认身体完整、没拉长、装扮跟身，日志写 `QC 例外：躺倒姿态`，**别改阈值** |
| `cheer` 鼓掌 | 1.80s | outfit-action | `--fill-inner-green` |
| `shy` 害羞 | 1.80s | outfit-action | 捂脸会挡脸，装扮在肩上仍要可见；`--fill-inner-green` |
| `dizzy` 转晕 | 2.00s | outfit-action | 头上有小星星，角色不能离开画面；`--fill-inner-green` |
| `newyear` 拜年 | 2.20s | outfit-action | 双手抱拳低头；`--fill-inner-green` |
| `redpacket` 收红包 | 2.20s | outfit-action | 背景漂移用 `--key-mode adaptive`；`--fill-inner-green` |
| `fu` 写福字 | 2.40s | outfit-action | 福字纸完整可读；`--fill-inner-green` |
| `fireworks` 放烟花 | 2.40s | scene / outfit-action | 当前无装扮版是 scene（画面里有真烟花）；若新片也带烟花就 `--kind scene`，否则按 outfit-action。两种都接受，按实际选 |
| `lion` 舞狮 | 2.60s | outfit-action | 狮头大、会盖住帽子；围巾/眼镜/耳机等仍要在；**不要 `--fill-inner-green`**（2026-12-30 `scarf:lion` 实测：狮头有纯绿眼球，会被当内部绿抠成透明洞；用默认抠像 + `--key-mode adaptive --erode 1` 即可） |
| `pat` 摸摸 | 2.52s | outfit-action | 参考 `pat` 的 2× 整段重定时；`--fill-inner-green` |
| `feed` 喂食 | 2.52s | outfit-action | **不要 `--fill-inner-green`**（胡萝卜绿叶会被抠成透明洞）；参考 `feed` 的 2× 整段重定时 |

通用参数：即梦 960²/60fps 源，`--mask "0,0,340,200;700,780,260,180"`；输出来源/转码后
跑 `python3 scripts/asset-qc.py assets/outfit-<装扮>-<动作>.webm --kind <kind> --json`，
再做白底 15 帧拼图人眼（无水印/黑边/绿边/穿模，角色比例不变，首末帧回到正面站立）。
源片 5s 内动作若在开头就完成，用 `--start`/`--frames` 截到目标；若动作铺满整段，
按 `--fps = 源帧数 / 目标秒` 全段重定时，别为了凑时长截掉「回到正面」的尾巴。

## 每条的完整流程

1. `python3 scripts/asset-queue.py next --json` 取 `outfit-action:<装扮>:<动作>`，按
   `source:line` 读本文件对应行；`pending` 优先复查。
2. 提示词：`python3 scripts/watchdog-prompt.py --outfit <装扮> --action <动作>`（即梦）或
   `--platform tapnow`（TapNow），**不手拼**。
3. 生成 5s / 1:1：即梦 Seedance 1.0 Fast（10 积分；上传首帧后会自动跳回 Seedance 2.6，
   提交前重新选回 1.0 Fast，别选贵模型）；或 TapNow Seedance 2.0 Mini（30 Tapies，
   先 `clean-first-frame.py` 清首帧水印）。不勾「去 AI 水印」、不充值/注册。
   - 即梦页面/操作见 `docs/state-video-runbook.md` 与 `docs/pet-watchdog.md`。
   - **短动作截不出干净的站姿起止时**（2026-12-27 `scarf:hop` 首版：5s 里连续蹦到
     4.2s，最后只有 0.8s 是站姿）：
     - 先确认即梦能否真的用「首尾帧」：**2026-12-28 实测**免费号选回 Seedance 1.0 Fast
       后尾帧槽会被清空（只保留首帧）；Seedance 2.0 mini / 2.6 Flash 等支持首尾帧的模型
       点生成会弹「升级会员即可解锁」（会员专属，不充值）。所以首尾帧（首=尾=同一张首帧）
       在免费号走不通。
     - 可用的替代：从源片里数落地帧，**截两次完整蹦跳**。`scarf:hop` 第二版源片（5s）
       蹦了 5 下、每次之间有落地站立帧，选 2.30–3.70s 的两次完整蹦跳 →
       `--start 138 --frames 85 --fps 70.83` = 1.20s，首末帧都是正面站立；
       QC ok 347px/65%/diff 4.006。不要硬截半跳经窗；一条重出最多两版。
     - 队列行会写 `needs-reshoot` 并注明原因；重出后把实测结论补进备注。
   - 慢队列 30 分钟未出片：`asset-queue.py mark outfit-action:<装扮>:<动作> --status pending
     --note "workspace=… 提交=HH:MM"`，下轮先复查，不重复提交。
4. 下载源片 → `scripts/video-to-webm.py` 转码：
   `--action outfit-<装扮>-<动作> --fps <对齐帧率> --crf 34 --erode 1
    --fill-inner-green --mask "…" --out assets/outfit-<装扮>-<动作>.webm`（按上表加减）。
5. QC（上表 kind）+ 白底拼图人眼；`roll` 按表里的躺倒例外记录。
6. 接线：`client-src/characters.js` 的 `PET_OUTFIT_ACTION_VIDEOS` 加
   `<装扮>: { <动作>: { url: '__DSH_PET_ASSET_OUTFIT_<OUTFIT>_<ACTION>__', seconds: <asset-qc 时长> } }`；
   只有命中装扮动作表时 `setVideoAction` 才会优先播它，否则回落通用动作视频。**不用改
   `PET_ACTIONS.seconds`**（装扮视频都截到同一时长）。素材放 `assets/`，构建期自动校验
   占位符文件存在与 768KB 预算。
7. `npm run gate`（build + 单测 + Playwright 验收）；真机刷新 `http://127.0.0.1:3080`，
   右键 → 动作，确认戴着当前装扮播的是 `outfit-<装扮>-<动作>.webm`。
8. `asset-queue.py mark outfit-action:<装扮>:<动作> --status done --note "<来源> <参数> <QC 数字>"`；
   追加 `/root/logs/pet-watchdog/<日期>.md`；更新 `/root/logs/checkin/latest.json` 对应余额。
   只提交本条的素材/接线/日志，别 `git add -A`；**永不 push**。

## 完成判据

- 84 行全部 `done`（含 `pat`/`feed`）；每条 `outfit-<装扮>-<动作>.webm` 存在且被
  `PET_OUTFIT_ACTION_VIDEOS` 命中；
- `asset-qc` 按上表通过（`roll` 的人眼例外已写备注；`fireworks` 的 scene/action 按实际选对）；
- 白底拼图人眼通过（无装扮消失、无穿模、无绿边/黑边、首末帧正面站立）；
- `npm run gate` 全绿，真机 6 件装扮 × 14 个动作都能播对应装扮版；
- 队列 `asset-queue.py next` 返回 `done: true` 后提醒用户暂停/删除值守任务。
