# 装扮素材：六件 × 六状态（36 条）生成队列

> **2026-12-25 11:35：队列全部完成（36/36 装扮 + 6/6 状态 = 42/42）**。最后一条 `backpack:focus`
> 由 TapNow（Seedance 2.0 Mini，1:1/480p/5s，30 Tapies）出片，QC + 真机通过。
> 定时任务「噜噜素材值守」已暂停。
>
> 2026-12-25 起规则：提示词统一用 `python3 scripts/watchdog-prompt.py --outfit <装扮> --state <状态> [--platform jimeng|tapnow]`；
> 慢队列用 `pending`（`asset-queue.py next` 先复查 pending，等的时候 `--skip-pending`）；
> 余额只读 `/root/logs/checkin/latest.json`。详见 `docs/pet-watchdog.md`。

> 2026-12-25：TapNow 已接入值守（邮箱号 L，出完 focus 后余 88 Tapies，30 Tapies/条；绿幕状态素材
> 实测 QC 通过，详见 `docs/platforms.md` 与 `docs/pet-watchdog.md` §1「TapNow 操作」）。
> TapNow 用前先跑 `scripts/clean-first-frame.py` 清掉首帧两角的即梦水印。

> 2026-12-18：按用户要求去掉花环（flower）、领结（bowtie）、小披风（cape）三件装扮，
> 装扮层、样式、素材队列与本手册里的相关条目一并移除；队列从 54 条缩到 36 条，序号已重排。

## 为什么要做

装扮层（`client-src/outfits.js`）是 **100×100 的 SVG**，坐标是对着 **2D 图集**量的
（脖子 y58、短裤 y80–93…）。本体换成 3D 视频后，角色比例和落位都变了，六件装扮
**全部穿模**（围巾飘在腰外、贝雷帽浮在头顶上方）。2D 叠层修不好这件事，只能把装扮
**渲进画面**。

## 规模与成本

| 项 | 数量 | 单价 | 小计 |
|---|---|---|---|
| 每件装扮的「戴着它的绿幕首帧」 | 6 张图 | 即梦 Seedream 约 1 积分/张 | ~6 |
| 每件装扮 × 六个状态 | 36 条 5s 视频 | 即梦 Seedance 1.0 Fast 10 积分/条 | ~360 |

免费额度现实：即梦每日约 10–20 积分、可灵每日 50 起（只够 1 条）、LibTV 是一次性
赠送。**36 条不是一天能做完的**，必须按队列断点续做。

## 队列（按优先级）

先做默认装扮（围巾，scarf）——它是出厂默认、每张截图都看得到。

| # | 装扮 | 状态 | status |
|---|---|---|---|
| 1 | scarf | idle | **done (2026-12-13)** |
| 2 | scarf | thinking | **done (2026-12-14)** |
| 3 | scarf | sleep | **done (2026-12-14)** |
| 4 | scarf | alert | **done (2026-12-14)** |
| 5 | scarf | celebrate | **done (2026-12-14)** |
| 6 | scarf | focus | **done (2026-12-14)** |
| 7 | beret | idle | **done (2026-12-15)**；即梦 Seedream 5.5 出贝雷帽首帧(4分) + Seedance 1.0 Fast 960²/60fps 5.02s(10分)；QC 393px/56%/0.566；无变焦 |
| 8 | beret | thinking | **done (2026-12-15)**；即梦 Seedance 1.0 Fast 960²/60fps，--start 30 切掉前 0.5s（首尾差 14.98→11.3），271 帧 4.52s；QC 393px/57%/0.631 |
| 9 | beret | sleep | **done (2026-12-15)**；即梦 Seedance 1.0 Fast，960²/60fps，5.02s，396px；QC 392px/55%/0.609；首尾差 8.60，无变焦 |
| 10 | beret | alert | **done (2026-12-16)**；2026-12-16 即梦 Seedance 1.0 Fast 960²/60fps；--start 45 --frames 240 取 4.00s（源片首尾差 12.18→7.01）；QC 394px/56%/1.046；即梦余 30 |
| 11 | beret | celebrate | **done (2026-12-16)**；即梦 Seedance 1.0 Fast，960²/60fps，5.02s；QC 386px/59%/4.141；首尾差 11.96（thinking 同档）；余 20 积分 |
| 12 | beret | focus | **done (2026-12-16)**；2026-12-16 即梦 Seedance 1.0 Fast 960²/60fps 5.02s（源 nb_frames=121 按 60fps 解码 301 帧）；角点 G 224–237 稳（t=0 略低），角色高 592–598/960 全程不漂；QC 396px（393–398）/55%/平均绝对差 0.613/5.02s；首尾差 6.04；余 10 积分 |
| 13 | glasses | idle | **done (2026-12-17)**；2026-12-17 即梦 Seedream 5.5 出圆框眼镜绿幕首帧(4分) + Seedance 1.0 Fast 960²/60fps 5.02s(10分)；QC 395px/54%/1.198；角点稳无变焦，首尾差 4.143；即梦余 26 |
| 14 | glasses | thinking | **done (2026-12-17)**；LibTV Seedance 2.0 Mini（480p/4s/24fps/640²），复用 glasses-01.png 首帧；QC 395px/53%/平均绝对差 1.204/4.04s；首尾差 12.91（同档 beret:thinking 11.19）；LibTV 余 1 |
| 15 | glasses | sleep | **done (2026-12-17)**；即梦 Seedance 1.0 Fast（960²，5.02s），复用 glasses-01.png 首帧；QC 390px/54%/1.012，首尾差 7.33；即梦余 16 |
| 16 | glasses | alert | **done (2026-12-18)**；2026-12-18 即梦 Seedance 1.0 Fast（960²，5.02s 源，--start 53 取 4.13s），复用 glasses-01.png；--fill-inner-green 去掉抬爪与脸颊间的内部绿缝；QC 394px/56%/1.298，首尾差 4.98；即梦余 20 |
| 17 | glasses | celebrate | **done (2026-12-18)**；2026-12-18 即梦 Seedance 1.0 Fast 960²/60fps，301 帧 5.02s，复用 glasses-01.png 首帧；--fill-inner-green；QC 358px/60%/3.485，首尾差 11.36；即梦余 10 |
| 18 | glasses | focus | **done (2026-12-19)**；即梦 Seedance 1.0 Fast（960²，复用 glasses-01-clean.png 首帧）；源片 5.02s，前 1.25s 轻微推进变焦（568→600px），--start 75 切后 226 帧 3.77s；--fill-inner-green 后逐帧纯绿 0；QC 393px/55%/0.745，首尾差 6.75；即梦余 30 |
| 19 | headphones | idle | **done (2026-12-19)**；即梦 Seedream 5.5 首帧 headphones-01.png(4分) + Seedance 1.0 Fast 960²/60fps 5.02s(10分)；--fill-inner-green 大块内部绿挖透明（头梁与头顶之间）；QC 394px/56%/1.110，首尾差 12.17；即梦余 16 |
| 20 | headphones | thinking | **done (2026-12-20)**；2026-12-20 即梦 Seedance 1.0 Fast（960²/60fps，复用 headphones-01.png 首帧，10 积分，余额 40→30）；12-19 慢队列 workspace 26599310696972 无成品未退款；00:02 重提一次出片，--fill-inner-green，301 帧 5.02s；QC ok 394px/57%/0.576；首尾差 14.61；接线+gate 全绿 |
| 21 | headphones | sleep | **done (2026-12-20)**；2026-12-20 即梦 Seedance 1.0 Fast（960²/60fps，复用 headphones-01.png 首帧）；第一版背景渗紫报废（角点 G 225→45），第二版加「只能保持纯绿色，不要变成紫/蓝/灰」出片正常（G 231–247 稳）；--fill-inner-green；QC ok 349px(342–397)/54%/1.026/5.02s，首尾差 8.93；即梦余 10 |
| 22 | headphones | alert | **done (2026-12-20)**；2026-12-20 即梦 Seedance 1.0 Fast（960²/60fps，复用 headphones-01.png 首帧，10 积分，余额 10→0）；角点全程 G 228–242 稳无变焦；--fill-inner-green；QC ok 392px(383–397)/56%/2.284/5.02s，首尾差 13.80；接线+gate 全绿 |
| 23 | headphones | celebrate | **done (2026-12-22)**；2026-12-22 即梦 Seedance 1.0 Fast（960²/60fps，10分）重提一次出片；--frames 260 切到 4.33s（源片末段转头，首尾差 15.0→9.43），--fill-inner-green；QC 377px/59%/6.552/4.33s；gate 55/55、verify 157/157 |
| 24 | headphones | focus | **done (2026-12-22)**；2026-12-22 即梦 Seedance 1.0 Fast（960²/60fps，10分）重提一次出片；5.02s，--fill-inner-green；QC 393px(389–398)/56%/1.923/5.02s，首尾差 5.58；gate 55/55、verify 157/157 |
| 25 | santa | idle | **done (2026-12-22)**；2026-12-22 即梦 Seedance 1.0 Fast（960²/60fps，10分）重提一次出片；5.02s，--fill-inner-green；QC 392px(390–397)/56%/0.765/5.02s，首尾差 10.87；gate 55/55、verify 157/157 |
| 26 | santa | thinking | **done (2026-12-22)**；即梦 Seedance 1.0 Fast；12-22 01:12 提交的慢队列条目在 01:45 后补出成品，06:00 轮从 workspace 26631729705996 下载；源片 960²/60fps/5.02s，--start 24 --frames 260 切到 4.33s（全段首尾差 18.3→5.84）；--fill-inner-green；QC 393px（390–397）/56%/平均绝对差 0.920；1 版 |
| 27 | santa | sleep | **done (2026-12-23)**；2026-12-23 即梦 Seedance 1.0 Fast（960²/60fps/5.02s，10分，复用 santa-01.png 首帧）；--fill-inner-green；QC 381px(361–397)/56%/平均绝对差0.924/5.02s；首尾差 12.01；1 版；gate 55/55、verify 157/157 |
| 28 | santa | alert | **done (2026-12-23)**；2026-12-23 即梦 Seedance 1.0 Fast（960²/60fps，5.02s 源，10分，复用 santa-01.png 首帧）；--start 58 --frames 221 切到 3.68s（首尾差 19.77→10.08）；--fill-inner-green；QC 386px(376–397)/57%/平均绝对差1.818/3.68s；1 版；gate 55/55、verify 157/157 |
| 29 | santa | celebrate | **done (2026-12-23)**；2026-12-23 即梦 Seedance 1.0 Fast（960²/60fps，5.02s 源，10分，复用 santa-01.png 首帧）；--start 67 --frames 232 切到 3.87s（首尾差 16.78→13.01）；--fill-inner-green；QC 378px(358–396)/58%/平均绝对差3.841/3.87s；1 版；gate 55/55、verify 157/157 |
| 30 | santa | focus | **done (2026-12-23)**；2026-12-23 06:00 慢队列复查已补出成品并下载验收（即梦 Seedance 1.0 Fast，960²/60fps/5.02s，1 版，角点稳无变焦，--fill-inner-green；QC 393px(388–398)/55%/0.742/5.02s，首尾差 3.06，未切）；balance 0 |
| 31 | backpack | idle | **done (2026-12-25)**；2026-12-25 00:00 轮第 3 版重出并验收：即梦 Seedance 1.0 Fast（960²/60fps，源 5.02s，复用正面 backpack-01.png 首帧）；提示词颜色负向只约束背景并正面复述脸/五官/口鼻不变；角点 (64,205,25) 稳；--fill-inner-green，--start 26 --frames 275 切到 4.58s（首尾差 15.8→3.16）；QC 392px(386–397)/55%/平均绝对差 1.045；白底无绿缝/黑边/穿模，角色全程水豚；gate 160/160、真机通过；即梦余额 30 |
| 32 | backpack | thinking | **done (2026-12-24)**；2026-12-24 00:00 轮：即梦 Seedance 1.0 Fast（960²/60fps/5.02s 源，10 分，复用重画的正面 backpack-01.png 首帧）；角点全程稳；--fill-inner-green；--start 52 --frames 249 切到 4.15s（首尾差 19.6→5.76）；QC 387px(380–396)/51%/平均绝对差0.903/4.15s；1 版；gate 55/55、verify 157/157 |
| 33 | backpack | sleep | **done (2026-12-25)**；即梦 Seedance 1.0 Fast（960²/60fps，源 5.02s，复用正面 backpack-01.png 首帧；01:21 提交的慢队列 06:00 复查已出片，1 版）；角点 (69,204,27)→(64,205,22) 稳、--fill-inner-green；未切 301 帧 5.02s；QC 392px(350–397)/53%/平均绝对差 0.824；白底无绿缝/黑边/穿模；gate 157/157、真机通过 |
| 34 | backpack | alert | **done (2026-12-25)**；即梦 Seedance 1.0 Fast（960²/60fps，源 5.02s，复用正面 backpack-01.png 首帧；06:06 提交、06:20 出片，1 版）；角点 (69,202,29)→(65,204,24) 稳、--fill-inner-green；全段首尾差 18.0，--start 9 --frames 240 切到 4.00s 后 12.48；QC 393px(384–398)/54%/平均绝对差 1.160；白底无绿缝/黑边/穿模；gate 157/157、真机通过 |
| 35 | backpack | celebrate | **done (2026-12-25)**；即梦 Seedance 1.0 Fast（960²/60fps，源 5.02s，复用正面 backpack-01.png 首帧；06:37 提交、06:50 出片，1 版）；角点 (68,202,29)→(63,204,24) 稳、--fill-inner-green；原片蹦跳并集 690px，--fit-height 358（缩放 0.603）完整放进画布；全段 301 帧 5.02s、首尾差 5.35；QC 342px(316–360)/64%/平均绝对差 3.460；白底无绿缝/黑边/穿模，起跳/拍手/回正都在；gate 157/157、真机通过 |
| 36 | backpack | focus | **done (2026-12-25)**；2026-12-25 TapNow Seedance 2.0 Mini（1:1/480p/5s，30 Tapies；清角后的 backpack-01 作首帧；640×640/24fps；--fps 24 --erode 1 --fill-inner-green 无水印）；QC ok 397px/52%/平均绝对差 0.542/5.04s，首尾差 3.62；真机 focus+backpack 播放确认 |

## 每件装扮的三步流程

**第 1 步：生成「戴着它」的绿幕首帧**（即梦图片生成 / Seedream 5.5，实测 **4 积分/张**；12-15 记）

用 `images/state-src/ref-768.jpg` 做参考图，提示词：

```
保持这只橙色卡通水豚完全不变（同一只角色、同样的配色与比例、站在纯绿色背景前、镜头静止），
只给它<装扮描述>。背景仍然是均匀平涂的纯绿色，不要纹理、不要阴影、不要其它物体。
```

| 装扮 | 装扮描述 |
|---|---|
| scarf | 脖子上围一条红色围巾，围巾尾端自然垂下 |
| beret | 头上（橘子上方）歪戴一顶深蓝色贝雷帽 |
| glasses | 戴一副圆框眼镜 |
| headphones | 戴一副头戴式耳机，横跨头顶 |
| santa | 戴一顶红色圣诞帽，帽尖带白色绒球 |
| backpack | 背一只蓝色小书包，肩带在胸前 |

产物存 `images/outfits/<装扮>-ref.jpg`（不要提交，images/ 已 gitignore）。

**第 2 步：用它当首帧，跑六个状态**（每状态 1 条 5s）

提示词用 `python3 scripts/watchdog-prompt.py --outfit <装扮> --state <状态>` 生成（即梦版）；
TapNow 加 `--platform tapnow`（会带首帧/Seedance 2.0 Mini 指令）。不要临场手拼，脚本里固化了
身份/绿幕/镜头约束和验证过的动作段（`docs/state-video-runbook.md` §五 是同一份数据的说明）。

**第 3 步：后处理 + 接线**

```bash
python3 scripts/video-to-webm.py --video /tmp/<name>.mp4 --action outfit-<装扮>-<状态> \
    --fps 60 --crf 34 --erode 1 --mask "0,0,340,200" --out assets/outfit-<装扮>-<状态>.webm
```

接线方式（**2026-12-13 已实现**）：

1. `client-src/characters.js` 的 `PET_OUTFIT_STATE_VIDEOS = { <装扮>: { <状态>: { url, seconds } } }`，
   只登记**已经有素材**的组合；
2. `overlay.js` 的 `syncStateVideo()` 先查 `petOutfitStateVideo(char, state, 当前装扮)`，
   命中就用装扮版、并挂 `data-outfit-video`（CSS 会同时藏掉 SVG 装扮层，避免画两遍）；
   没命中回落到 `PET_STATE_VIDEOS`，SVG 装扮层照旧；
3. 所以可以一条一条加，随时发版；单测 `装扮版状态视频：命中就用装扮版…` 钉住回落规则。

## 中途状态怎么处理

- 装扮视频没做全之前，`data-outfit` 只影响 SVG 层；一旦某件装扮的某个状态有了视频，
  该状态优先播装扮版。
- 验收判据与状态素材一致：透明 40–75%、帧间差 >0.3、角色高 390–400、白底无水印无黑边。
