# 噜噜素材值守（2026-12-25 改造：00:05 / 06:05 两轮）

> **2026-12-25 收尾**：42/42 条素材全部完成（最后一条 `backpack:focus` 由 TapNow 出）。
> 定时任务「噜噜素材值守」已 **暂停（active=false）**；提示词/规则已按 A–D 改造，恢复时按本手册跑。
>
> **2026-12-15 起定时任务每轮开新会话**（目标从本会话改成 `new`）：这个长会话累积到上万条 item 后，
> 服务商直接回 `400 invalid_request_error: too many items in prompt`（06:00、12:00 两轮就是因此秒挂），
> 每轮新会话从零开始，不会再撞。手动补跑时在**本会话**里跑也可以，只是别再把它挂回定时任务的 target。

定时任务「噜噜素材值守（每 6 小时）」照这份跑。目标是把噜噜的**状态视频**（6 条）和
**装扮视频**（六件装扮 × 六状态 = 36 条）补齐，每条都走完
生成 → 转码 → 机读 QC → 人眼 → 登记 → 构建 → 真机验收 → 回写队列。

一轮**有可用额度就连续做，不限条数**（2026-12-19 起）。每做完一条并收尾后立刻回到 §0
看下一条，够额度就继续，别做一条就等下一轮。免费额度有限（可灵 66/天≈1 条，即梦 10–40 积分/天），
所以单条仍要守住慢队列止损和「默认只生成一版」，别把额度耗在返工上。

**2026-12-25 起的四项约定**（A–D）：
- **A 调度**：每天 **00:05**（吃即梦当天回补的 40）与 **06:05**（收昨夜的慢队列）两轮；
  12:00 / 18:00 只在 TapNow / LibTV 等可用余额够时手动触发。不再每 6 小时空转 4 轮。
  **00:05 轮若 `latest.json` 还是前一天的 0，不要直接 mark blocked**：即梦每天 00:00 回补
  40 积分，先打开即梦确认当天回补已到账、更新 `latest.json` 再决定；06:05 轮主要复查 pending。
- **B pending**：已提交等出片的慢队列用 `mark <id> --status pending --note "workspace=… 提交=HH:MM"`
  记录；`next` 会先返回 pending，下一轮先复查，**等待期间不要重复提交**；要跳过 pending 做别的用
  `next --skip-pending --json`。
- **C 提示词模板**：状态用 `python3 scripts/watchdog-prompt.py --outfit <装扮> --state <状态> [--platform tapnow]`，
  动作（outfit-action 队列）用 `--action <动作>`；不再临场重写，绿幕/身份/镜头/装扮保持约束都固化在脚本里（见 §2）。
- **D 余额单源**：只信 `/root/logs/checkin/latest.json`（09:00 签到巡查唯一写入；缺失/超过 36h 才回退
  `docs/platforms.md` + 最新日志，并跑 `/root/scripts/checkin/validate-balances.py`）。
  消费/充值后谁动账谁改对应 `balance` 与 `asOf`。

## 每轮开局必读（2026-12-25 起）

新会话没有上文记忆。开始前读三样：

1. `python3 scripts/asset-queue.py next --json`（带 `source:line`，按行号去读条目里的提示词与要求；**pending 优先**）。
2. `docs/platforms.md`（只用它的平台可用性/成本/踩坑规则）+ **`/root/logs/checkin/latest.json`（唯一余额源）**。
   `latest.json` 缺失 / `asOf` 超过 36h 时，才读最新 `/root/logs/checkin/<日期>.md` 并跑
   `python3 /root/scripts/checkin/validate-balances.py` 核对；不要再把余额数字往 `platforms.md` 里同步。
3. 最新 `/root/logs/pet-watchdog/<日期>.md`（今天没有就看昨天）：上轮做到哪、各站剩多少、还剩几条。

被反馈同一类问题两次以上时，先归类根因再动手（见 `~/.agents/AGENTS.md`）。队列里只保留六件装扮
（scarf、beret、glasses、headphones、santa、backpack）；花环/领结/披风已移除，以队列文件为准。

## 无人值守会话的浏览器约定

- **不要用 `webpilot_eval`**：定时会话没人看批准框，会等约 60 秒后被拒。
- 看视频/画布/必须肉眼确认的内容：`webpilot_screenshot` + `read_image`；余额与页面文字优先 `webpilot_snapshot` / 正文。
- 按文字点不到时照常传 `text`（插件会做全文兜底扫描）；用坐标点击时看结果里的 `hit`，确认那一刻命中了哪个元素。
- 需要扫码/验证码/人工确认：`webpilot_ask_human`；不替用户勾选协议或「去 AI 水印」，不点购买/充值/开通/升级。
- 页面被弹层盖住先等它消失或重开，别硬点；慢队列每 10 分钟看一次进度即可，不要连续刷。

## 轮次循环与结束条件（2026-12-19 起）

定时任务每次唤醒算一轮，**一轮不是一条**。只要还有可用额度/平台，就按队列顺序连续做：

1. `next --json` 拿到队首；做完 §1–§8 并 commit、mark done、写日志后，立刻回到 §0 用
   `next --json` 看下一条；别停下来等下一轮。
2. `next --json` 返回 `done: true` ⇒ 队列全清，汇报「队列全部完成」并提醒用户删掉定时任务。
3. 下一条所有平台余额都不够（或都不可用）⇒ `mark <id> --status blocked --note "…余额…"`，收工。
4. 某条慢队列 30 分钟未出片 ⇒ `mark <id> --status pending --note "workspace=… 提交=HH:MM 已等 30m"`；
   本轮不再等/不再重复提交同一条。下一轮普通 `next --json` 会**先返回 pending** 复查该 workspace：
   出片就照常走完；仍未出片就保留 pending，用 `next --skip-pending --json` 继续做其它可做条目
   （pending 超过 24h 仍无成品/退款再 `mark blocked`，写清已等时长）。若别的平台余额够（如 TapNow），
   可直接换平台出同一条；被 pending 卡住且无其它条目时收工。
5. 整轮硬上限 **5 小时**（从本轮第一次工具调用算起），且距下一次定时触发不足 **30 分钟**时收尾；
   到点若当前条目做到一半，先按现有素材走到能走到的一步（缺接线/闸门记 blocked/needs-reshoot 写清缺哪步），
   剩余 `todo` 保持 `todo` 不动，不要标 blocked。
6. **默认每条只生成一版**。第一版出片后先跑 QC + 抽白底拼图看水印/黑边/绿缝/穿模；能靠确定性后处理
   修好的（裁剪开头/结尾、`--mask`、`--fill-inner-green`）直接修，不许为了「更完美」再花积分重出。
   只有问题确实不可后处理、且本轮剩余时间 ≥40 分钟时才允许第二版；每条最多重出一版。

## 0. 先看还剩什么

```bash
cd /root/workspace/plugins/dsh-pet
python3 scripts/asset-queue.py next          # 下一条 + 剩余条数（pending 优先）
python3 scripts/asset-queue.py next --json   # 值守脚本用这个
python3 scripts/asset-queue.py next --skip-pending --json   # 跳过待复查的 pending，本轮做别的
python3 scripts/asset-queue.py next --skip-blocked --json   # 某条 blocked 后，本轮继续找可做的下一条
```

队列的三份文档就是真相源，别另建 JSON：

- `docs/state-video-progress.md`（状态视频）
- `docs/outfit-video-queue.md`（装扮 × 状态 = 36 条）
- `docs/outfit-action-queue.md`（装扮 × 动作 = 84 条，2026-12-27 新增；item id
  `outfit-action:<装扮>:<动作>`，按 `source:line` 去读条目）

`next` 输出里带 `source` 与 `line`，直接按行号去读那一条的提示词与要求。
`--skip-blocked` / `--skip-pending` 若返回 `"exhausted": true` 表示剩余未完成条目全是 blocked/pending，本轮收工（不是队列全清）。

**outfit-action 队列要点**（完整手册在 `docs/outfit-action-queue.md`）：素材名
`outfit-<装扮>-<动作>.webm`，首帧 `images/outfits/<装扮>-01.png`，提示词用
`watchdog-prompt.py --outfit <装扮> --action <动作>`；每件装扮 × 14 个动作（12 菜单 + pat/feed），
先默认 `scarf`，同装扮内先 `dumpling` 与空闲自演池，再节日动作与 pat/feed。动作视频要截到
`PET_ACTIONS.seconds` 同一时长；接 `PET_OUTFIT_ACTION_VIDEOS`（不是 `PET_ACTION_VIDEOS`），
未登记的组合继续回落到通用 `anim-<动作>.webm`。`roll` 的躺倒姿态按队列手册里的「QC 例外」人眼验收，
`fireworks` 按成片是否有真烟花选 `--kind scene` 或 `action`，别硬改阈值。

## 1. 选平台（按 `docs/platforms.md` 的可用性表，先确认额度）

> 余额和可用性以 **`/root/logs/checkin/latest.json`** 为唯一余额源（09:00 签到巡查写入）；
> `docs/platforms.md` 只提供平台可用性/成本/踩坑规则和历史，不再作为当前余额的数字来源。
> 开工前先在 `latest.json` 里看哪些平台够成本；`latest.json` 缺失/过期才回退到最新签到日志并校验。
> **不要自己注册账号**，也不要在没额度时反复重试。

| 顺序 | 平台 | 成本 | 判断 |
|---|---|---|---|
| 1 | 可灵 `klingai.com/app` | 50 灵感值/条 | 左下角数字 ≥ 50 就用，一天只够一条 |
| 2 | 即梦 `jimeng.jianying.com` | Seedance 1.0 Fast 10 积分/条 | 720P 是会员墙 → 选 480P/Fast |
| 3 | TapNow `app.tapnow.plus` | Seedance 2.0 Mini 30 Tapies/条（实测 640×640 / 24fps / 5.04s，无水印） | **2026-12-25 起可用**（邮箱号 L 已登录；11:35 出完 focus 后余 **88 Tapies**）；**绿幕状态素材实测 QC 通过**（`backpack:idle` 测试 + `backpack:focus` 成片；见下方「TapNow 操作」） |

所有平台都没额度/不可用：**这条先不做**。`asset-queue.py mark <id> --status blocked --note "可灵 40/66、即梦 0 积分"`；
若 `next --skip-blocked --json` 还能找到别的可做条目就继续，否则本轮收工，别反复重试。

### TapNow 操作（2026-12-25 实测，无人值守可用；已用它出掉 `outfit:backpack:focus`，队列清空）

- **账号**：远端无头 Chrome 里已登录邮箱号 L（`app.tapnow.plus`）。**不要登出/改密码/自己注册**；若页面显示登录页，本轮判 TapNow 不可用并记日志，别反复登录。
- **额度**：88 Tapies（2026-12-25 11:35，出完 focus 后；先读 `/root/logs/checkin/latest.json`）。Seedance 2.0 Mini：1:1 / 480p / 5s / ×1 = **30 Tapies**；连同 agent 规划消耗一条约 **32–38 Tapies**，开跑前先确认 ≥ 1 条。
- **入口（固定项目，别新建）**：
  `https://app.tapnow.plus/p/08ee865e-a207-4c31-ade6-9da045d0ca4e?chat_mode=agent&t=c`
  `webpilot_navigate` 常报 `cdp Page.navigate failed: timeout`，**不是失败**：别重试、别关标签；等 1–3 分钟后 `webpilot_snapshot`。仍是黑屏/「加载较慢，请稍候...」就继续等。加载好后若弹「让你的 Agent 直接调用 TapNow 创作」，点「关闭」。
- **首帧去水印**（装扮首帧两角带即梦水印；以 backpack 为例）：
  `python3 scripts/clean-first-frame.py images/outfits/backpack-01.png /tmp/backpack-01-clean.png`
  原图两角带即梦水印、轮廓还有虚线边，TapNow 可能照抄；脚本只把两角绿色背景填平，不改角色、不写回 `images/` 原图。
- **记基线**（选片用，避免 DOM 顺序不固定选错）：
  `python3 scripts/tapnow-fetch.py --record /tmp/tapnow-before.json`
  （SSH→远端容器 CDP 读 `<video>` 列表，**不是 `webpilot_eval`**，无需批准。）
- **上传 + 发提示词**：
  1. snapshot 取底部「附件」按钮 index → `webpilot_upload({path:["/tmp/backpack-01-clean.png"], index})`（返回 `mode: "chooser"` 即可）。
  2. 重新 snapshot（上传后元素编号会变），取「描述创意…」的 index；`webpilot_type`（`replace: true`）写提示词，`webpilot_press Enter` 提交。
  3. 提示词直接用模板生成（动作/绿幕/身份/镜头约束都固化在里面）：
     ```bash
     python3 scripts/watchdog-prompt.py --outfit backpack --state focus --platform tapnow
     ```
     核对生成结果以 `用上面这张图做首帧，生成一条 5 秒、1:1 的动画：` 开头、以
     `请用 Seedance 2.0 Mini（480p、1:1、5 秒），只做这一条，预算 30 Tapies 左右。` 结尾。
     Super Agent 会把它重写成 Outcome/Subject/Timeline/Camera/Background/Sound，并建新节点；核对 Tips 里是 **Seedance 2.0 Mini / 1:1 / 480p / 5s / ×1 / 30**。
- **确认生成（关键，别漏）**：
  - 等约 1 分钟，snapshot 出现计划（正文有 `Seedance 2.0 Mini`、`生成，花费 30 Tapies`）或底部「任务 · 1 / 等待输入」。
  - 先点画布计划上的 **「生成，花费 30 Tapies」**；等 5 秒 snapshot 看有没有出现 **「生成中」**。
  - **若仍是「等待输入」/没出现「生成中」**（2026-12-25 第二次实测就是如此）：点底部的 Super Agent 等待输入提示（或「打开 Super Agent」），会弹出「这条视频用 Seedance 2.0 Mini · 480p？」→ 点 **「生成 30」**。看到「生成中」才算真的提交成功。
  - 出片约 3–6 分钟；每 30–60 秒 snapshot 一次，节点文字由「生成中」变「新」（余额约 -30 → -32）。
- **取片**（**别点节点工具栏的「下载」按钮**：2026-12-25 实测无头 Chrome 里点了不落盘）：
  ```bash
  python3 scripts/tapnow-fetch.py --new-vs /tmp/tapnow-before.json --out /tmp/pet-backpack-focus-20261225.mp4
  ```
  它按「生成前没有的那条 `<video>`」选片，去掉 `variant_name=small` 后下载全尺寸；期望 640×640 / 24fps / 5.04s / H.264、约 1.2MB、无水印。若提示新增 ≠ 1 条，先 `--list` 看节点标题，别盲下。
- **反馈（可选）**：Super Agent 若问「这条能用，还是再生成一版？」，取完片后点「1 这条可以用」→「提交」约再扣 2 Tapies；不点也不影响下一轮。
- **转码（无 watermark、无 `--mask`；源片 24fps 必须写 `--fps 24`）**：
  ```bash
  systemd-run --scope --slice=pet-transcode.slice -p MemoryMax=3G -- \
    python3 scripts/video-to-webm.py --video /tmp/pet-backpack-focus-20261225.mp4 \
    --action outfit-backpack-focus --fps 24 --crf 34 --erode 1 --fill-inner-green \
    --out assets/outfit-backpack-focus.webm
  ```
  2026-12-25 绿幕测试（`idle`，未接线，仅验证）：自动并集 396px（缩放 1.059）/ 5.04s / 52% 透明 / 平均绝对差 0.900 / QC **ok**；绿幕比即梦暗（约 (0,211,13) vs (0,242,14)），现有抠像阈值仍能抠干净（不透明纯绿 0）；首尾差 6.31，能用。
  正式采用（`backpack:focus`，2026-12-25 11:34）：5.04s，QC ok 397px（395–399）/ 52% 透明 / 平均绝对差 0.542 / 首尾差 3.62；真机 focus+backpack 播放确认。
- **人眼重点**：TapNow 的首帧一致性可以（帽子/短裤/书包/比例都在），但脸部容易“加戏”：`idle` 测试在眨眼后出现额外细橙色眉线（原图没有）；`focus` 的提示词本来就要求「眉头微微皱起」，眉线正好符合，所以 adopted。其它状态若出现肉眼可见的眉线/脸型/帽子接缝漂移就判 `needs-reshoot` 等下轮即梦，不要为用额度硬收；没有闸门可量这个。
- 其余照 §4–§8 走：`asset-qc.py --kind outfit --json` → 白底 15 帧拼图人眼 → 接线 → `npm run gate` → 真机 → mark done → commit（只加本条文件）→ 写日志。

**不要**替用户勾「去 AI 水印」这类合规声明；水印用 `--mask` 挖掉。

## 2. 出片

- 提示词**唯一来源**：`python3 scripts/watchdog-prompt.py --outfit <装扮> --state <状态> [--platform jimeng|tapnow]`
  （装扮状态素材的绿幕/身份/镜头/动作措辞全部固化；脚印见 `docs/state-video-runbook.md` §五）。
  状态循环（非装扮）仍用 `state-video-runbook.md` §五 的 `ref-768.jpg` 模板。
  四条铁律（镜头静止、角色大小位置不变、全身含脚在画面内、背景纯绿无其它物体）一句都不能删——这是不漂移的唯一保证。
- 动作：见 `docs/state-video-progress.md` 的完成判据。
- 装扮：**先出「戴着它的绿幕首帧」**（图片模型，约 1 积分），拿这张当视频首帧；
  装扮描述以 `scripts/watchdog-prompt.py` 的 `OUTFITS` 为准（与 `docs/outfit-video-queue.md` 表一致）。
  产物 `images/outfits/<装扮>-ref.jpg`（已 gitignore）。
  首帧图在 `images/outfits/<装扮>-01.png`；已出过（或已有可复用版本）就别重画，一张 4 积分。
  TapNow 用前跑 `scripts/clean-first-frame.py` 清掉两角即梦水印。

下载到的源片放 `/tmp/pet-<id>-<date>.mp4`，别入库。

**2026-12-13 实测踩坑（celebrate 重出）**：即梦 Seedance 1.0 Fast 第一版虽然提示词写了「背景纯绿」，
成片后段仍从绿**渗出紫灰渐变**（角点从 `(8,245,1)` 漂到 `(119,100,215)`）——渐变窗口只有前 1 秒能抠，
整条报废、白烧 10 积分。有效的写法是在提示词里**把「不许变」写死**：

> 背景从第一帧到最后一帧都是同一种均匀平涂的纯绿色，不允许任何颜色变化、明暗变化、渐变、光效、阴影或其它物体。

**2026-12-14 补一类同宗失败（sleep 首版）**：提示词只写「背景纯绿不变」时，模型把
「打瞌睡」理解成关灯，从 t=1 开始整幅画面变暗、褪色（角点从 `(19,223,21)` 漂到 `(166,118,100)`），
角色也跟着发灰，整条不可抠。有效补丁是把「亮度/饱和度」也写死：

> 整个画面的亮度和色彩饱和度从第一帧到最后一帧完全一致，不要变暗、不要熄灯、不要打光、不要暗角、不要任何滤镜。

另外「快睡着了」这种收尾词会诱导模型进夜景，改成「然后又慢慢抬起一点」更稳。

出片后**先抽 0/1/2/3/4.5s 五帧看角点颜色**再决定要不要下载：

```bash
for t in 0 1 2 3 4.5; do ffmpeg -v error -y -ss $t -i src.mp4 -frames:v 1 -vf scale=1:1 -f rawvideo -pix_fmt rgb24 - | xxd -p; done
```

（或者直接看 `asset-qc.py` 之前的这一步，别等到转码才发现背景变色。）

**2026-12-14 补第三类（alert 首版）**：绿幕和亮度都稳住了，但源片**开头 0.4s 有一段推进变焦**
（角色高度 305 → 382px，之后才稳定）。装扮状态视频是 `loop` 播放的，这一段会让宠物每 5 秒
「缩一下再涨回来」闪一次。判据是转码后逐帧量角色高度，头尾不齐就切：

```bash
python3 scripts/video-to-webm.py … --start 26   # 275 帧 = 4.58s，首尾差 35.7 → 11.3
python3 scripts/cut-state-loop.py --src assets/outfit-<装扮>-<状态>.webm --scan  # 只用来比首尾差
```

参考线：已验收装扮循环的首尾差是 1.2–8.9（idle 8.9、sleep 5.2），超过 15 基本就是「有跳变」。
切完时长掉到 3.5s 以下会过不了 QC 时长判据，这时宁可重出也不要硬切。

**2026-12-14 18:00 正向写法（海螺 focus）**：把「镜头完全静止，**不许推近也不许拉远（不要变焦）**」
写进提示词后，源片角色高度全程 93–95px 不漂，连切都不用切。能在提示词里防住的就别留给后处理。

**2026-12-17 慢队列止损（2026-12-19 起可连续做多条；2026-12-25 起改 pending）**：即梦提交后每 10 分钟看一次进度，同一条**最多等 30 分钟**；
到点没完成就 `asset-queue.py mark <id> --status pending --note "workspace=… 提交=HH:MM 已等 30m"`，把 workspace URL
和已等时长写进今天的日志，**不要 5 分钟一轮熬 4 小时**（12-17 06:00 轮 0.35%/分钟、熬了 3.5h 后
平台失败退款，95 步白烧）。下一轮 `next` 会先返回 pending 复查该 workspace（历史/成品/退款）：
有成品直接下载继续，不要重复提交；未出片保留 pending 并用 `next --skip-pending --json` 继续别的。
超过 24h 仍无成品/退款再 `mark blocked`；即梦已连续两次失败且 LibTV ≥32 时，本轮直接改用 LibTV
（Seedance 2.0 Mini 32 积分，24fps 转码）。其它平台额度够（如 TapNow）也可换平台出同一条；
都没有就收工。

## 3. 转码

```bash
python3 scripts/video-to-webm.py --video /tmp/xxx.mp4 --action <name> \
    --fps 60 --crf 34 --erode 1 --fit-height 396 \
    --mask "0,0,340,200" --out assets/<name>.webm
```

- 可灵**双水印**（左上「AI生成」+ 右下品牌），少遮一个会让并集 bbox 膨胀、角色被缩到 0.4；
- 横向大位移动作必须 `--fit-height 396`，否则按并集定标会整条压扁；
- 产物命名：状态 `state-<状态>.webm`、动作 `anim-<动作>.webm`、装扮 `outfit-<装扮>-<状态>.webm`
  （只认 `[a-z0-9-]`，构建门禁 768KB）。
- **2026-12-17 实测**：转码 301 帧 960² 源片峰值 ~2GB，会被 DSH 服务的 3GB cgroup（`memory.max`）OOM 杀掉
  （exit 137，`free` 看着还有空也照样 Killed）。别改脚本逻辑，把同一条命令套进独立 slice 跑：
  `systemd-run --scope --slice=pet-transcode.slice -p MemoryMax=3G -- python3 scripts/video-to-webm.py …`
  （chrome.slice 也是这么隔离的；转码完成会打印 "Running as unit: run-*.scope" 然后正常输出结果）。
- **2026-12-18 补**：抬爪贴近脸时，手臂和脸颊之间可能夹出一块被前景包住的纯绿——`key_green`
  只从画面边界 flood fill 背景，内部绿缝不连通就会留下一条亮绿线。转码加 `--fill-inner-green`：
  只在前景（alpha>200）里识别纯绿残块，膨胀 2px 后 inpaint 再重新抠像，不改阈值、不碰外轮廓。
  `glasses:alert` 第一版就是这样修干净的（逐帧纯绿像素 0）。
- **2026-12-19 补**：`--fill-inner-green` 现在区分大小：细缝（<500px，源片分辨率）仍 inpaint；
  大块被轮廓包住的纯绿（如耳机头梁与头顶之间的绿幕洞）直接挖 alpha 透明并去边缘绿溢，
  不能 inpaint 成假色。host 转头盔那条就靠它一次转干净（逐帧纯绿 0）。

## 4. 机读 QC（不许跳）

```bash
python3 scripts/asset-qc.py assets/<name>.webm --kind state|action|outfit-action|outfit|scene --json
```

判据是拿已验收素材标定的：角色高 340–412（状态素材另外要求离基准 396 不超过 10%）、
透明 30–80%、帧间差（**整段相邻帧 RGB 平均绝对差**，`state-video-runbook.md` 第 128 行的算法）≥ 0.3、
动作宽高比中位 ≤1.0、画布 384×416、时长按类型。失败就重出，别改阈值。

> **2026-12-14 修正**：帧间差这一条以前写的是「变化像素占比 ≥2%/帧」，那是另一套口径
> （单通道差 >16 的像素比例）。那个 2% 从没跟已验收素材对过——实测九条已验收素材是
> 0.04%–11.7%，七条会被误杀（连 `state-sleep.webm` 0.041% 都过不了），而同一批素材按
> 平均绝对差算是 0.34–2.78，全过。现在 `asset-qc.py` 卡的是后者，变化像素占比只作参考值打印。
> 静止对照（同一帧复制 301 次）平均绝对差 = 0.000，仍然会被拦下，所以判据没被放松。

> **同轮发现的两处旧素材不一致**：`anim-dumpling.webm` 0.081、`anim-newyear.webm` 0.288
> 几乎不动，按新口径也过不了（`anim-newyear.webm` 2026-12-26 重出、`anim-dumpling.webm`
> 2026-12-27 重出，均过新判据）；`anim-roll.webm` 卡在角色高度/宽高比
> ——那是躺倒姿态，属判据不适用而非素材坏。

## 5. 人眼（脚本判不了的）

白底拼图看一眼：无水印残留、无黑边、无深色描边、**没有穿模/拉伸**、首末帧都回到正面站立
（动作素材）。可以用 `ffmpeg -c:v libvpx-vp9 -i x.webm -pix_fmt rgba -vf "select='not(mod(n,10))'" x-%02d.png` 抽帧。

## 6. 登记接线

| 类型 | 改哪里 |
|---|---|
| 状态 | `client-src/characters.js` 的 `PET_STATE_VIDEOS`：`{ url: '__DSH_PET_ASSET_STATE_X__', seconds, rate }` |
| 动作 | `PET_ACTION_VIDEOS` 加一条 `{ url: '__DSH_PET_ASSET_ANIM_X__', seconds }`，`seconds` 用 `asset-qc.py` 报的时长 |
| 装扮 | 在 `PET_OUTFIT_STATE_VIDEOS` 里加 `{ <装扮>: { <状态>: { url: <占位符>, seconds } } }`（接线已实现，回落共用版；命中时自动藏掉 SVG 装扮层）。素材命名 `outfit-<装扮>-<状态>.webm` |
| 装扮动作 | 在 `PET_OUTFIT_ACTION_VIDEOS` 里加 `{ <装扮>: { <动作>: { url: <占位符>, seconds } } }`；只有命中才优先播装扮版，否则回落 `PET_ACTION_VIDEOS`。素材命名 `outfit-<装扮>-<动作>.webm`（2026-12-27 新增） |

素材名 → 占位符：`state-focus.webm` → `__DSH_PET_ASSET_STATE_FOCUS__`（构建时统一换成 `/pet/assets/...`）。

## 7. 验收闸门（缺一不可）

```bash
npm run gate      # 推荐：一个 scope 里跑完 build + test + verify（pet-gate.slice，MemoryMax=2G）
```

`npm run build` / `npm test` / `npm run verify` 单独跑时也已各自进 `pet-gate.slice`
（`scripts/isolated.sh`），别手工把 Playwright 或构建塞回 dsh 服务的 cgroup——它只有 3G
MemoryMax，2026-12-19 00:00 值守就在 verify 期间被顶到 anon 2417MB。当前 `tests 68/68`、
`verify 166/166`（以实际全绿为准）。跑 gate 时浏览器会在几十秒内被 chrome-guard 迁进
chrome.slice，这是预期，不影响验证。
客户端 bundle 是**按请求从磁盘读**的，刷新页面即可生效，**不用重启 DSH**；
只有 host 半（`lib/*.mjs`、路由）改动才要重启。

然后刷新 http://127.0.0.1:3080 ，肉眼确认新素材真的播出来了（状态切到对应态、动作点右键菜单）。

## 8. 收尾

```bash
python3 scripts/asset-queue.py mark <id> --status done --note "即梦 Seedance 1.0 Fast，60fps，396px"
```

- 不合格就 `--status needs-reshoot` + 写清问题（像 celebrate 那条一样）；
- 改完只把本条相关文件加入暂存并 `git commit -m "feat(pet): <素材> 到位"`（**永不 push**）；
  **不要 `git add -A`**：工作区可能有别的会话未提交的改动；
- 在 `/root/logs/pet-watchdog/YYYYMMDD.md` 追加一行：做了什么、用的哪个站、配额剩多少、QC 数字；
  **出片后同步更新 `/root/logs/checkin/latest.json` 里对应平台的 `balance` 与 `asOf`**；
- **每做完一条都走完 §8，再回到 §0 看下一条；有可用额度就继续，不要做完一条就停。**
- 本轮真正结束时，给用户 3–5 行汇报：本轮做了哪几条、各用的哪个站、共花多少积分/余额剩多少、剩多少条、下一轮预计做什么；**写清本轮实际耗时、用了几版/生成了几条，方便用户发现又拖长**。

## 什么时候停

- `asset-queue.py next` 返回 `"done": true` ⇒ 队列全清。这时汇报「全部完成」，并提醒用户
  **暂停/删掉「噜噜素材值守」定时任务**（2026-12-25 已暂停）。
- 没有可用额度/平台、某条失败且无替代平台亦无其它可做条目（`next --skip-blocked --json` 返回
  `"exhausted": true`）、整轮满 5 小时或距下一轮不足 30 分钟 ⇒ 结束本轮，按上面汇报。
- `next --skip-blocked --json` 返回 `"exhausted": true` 不等于队列全清；下一轮普通 `next --json` 仍会先重试 blocked / pending 的队首。
- `next --skip-pending --json` 可跳过等待中的 pending 继续做别的；pending 超过 24h 仍无成品/退款再标 `blocked`。
