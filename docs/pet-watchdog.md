# 噜噜素材值守：每 6 小时一轮

> **2026-12-15 起定时任务每轮开新会话**（目标从本会话改成 `new`）：这个长会话累积到上万条 item 后，
> 服务商直接回 `400 invalid_request_error: too many items in prompt`（06:00、12:00 两轮就是因此秒挂），
> 每轮新会话从零开始，不会再撞。手动补跑时在**本会话**里跑也可以，只是别再把它挂回定时任务的 target。

定时任务「噜噜素材值守（每 6 小时）」照这份跑。目标是把噜噜的**状态视频**（6 条）和
**装扮视频**（九件装扮 × 六状态 = 54 条）补齐，每条都走完
生成 → 转码 → 机读 QC → 人眼 → 登记 → 构建 → 真机验收 → 回写队列。

一轮**只做一条**。免费额度就那么多（可灵 66/天≈1 条，即梦 10–20 积分/天），
贪多只会把额度耗在返工上。

## 0. 先看还剩什么

```bash
cd /root/workspace/plugins/dsh-pet
python3 scripts/asset-queue.py next          # 下一条 + 剩余条数
python3 scripts/asset-queue.py next --json   # 值守脚本用这个
```

队列的两份文档就是真相源，别另建 JSON：

- `docs/state-video-progress.md`（状态视频）
- `docs/outfit-video-queue.md`（装扮视频）

`next` 输出里带 `source` 与 `line`，直接按行号去读那一条的提示词与要求。

## 1. 选平台（按 `docs/platforms.md` 的可用性表，先确认额度）

> 余额和可用性以 `docs/platforms.md`（2026-12-17 更新）为准，这张表只是选平台顺序。
> **开工前同时读最新一份 `/root/logs/checkin/` 日志**：它每天 09:00 巡一轮余额，比平台表新时先把余额同步进 platforms.md；不要拿过期数字选平台。
> **不要自己注册账号**，也不要在没额度时反复重试。

| 顺序 | 平台 | 成本 | 判断 |
|---|---|---|---|
| 1 | 可灵 `klingai.com/app` | 50 灵感值/条 | 左下角数字 ≥ 50 就用，一天只够一条 |
| 2 | 即梦 `jimeng.jianying.com` | Seedance 1.0 Fast 10 积分/条 | 720P 是会员墙 → 选 480P/Fast |
| 3 | TapNow `app.tapnow.plus` | Seedance 2.0 Mini 30 Tapies | 零水印，**适合动作**；不适合状态循环（首帧不逐像素一致） |

两边都没额度：**当天不出片**。`asset-queue.py mark <id> --status blocked --note "可灵 40/66、即梦 0 积分"`，
记一行收工，别反复重试。

**不要**替用户勾「去 AI 水印」这类合规声明；水印用 `--mask` 挖掉。

## 2. 出片

- 状态循环：首帧固定 `images/state-src/ref-768.jpg`，提示词在
  `docs/state-video-runbook.md`「五、各状态的提示词」。四条铁律（镜头静止、角色大小位置不变、
  全身含脚在画面内、背景纯绿无其它物体）一句都不能删——这是不漂移的唯一保证。
- 动作：见 `docs/state-video-progress.md` 的完成判据。
- 装扮：**先出「戴着它的绿幕首帧」**（图片模型，约 1 积分），拿这张当视频首帧；
  装扮描述在 `docs/outfit-video-queue.md` 的表里。产物 `images/outfits/<装扮>-ref.jpg`（已 gitignore）。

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

**2026-12-17 慢队列止损**：即梦提交后每 10 分钟看一次进度，同一条**最多等 30 分钟**；
到点没完成就 `asset-queue.py mark <id> --status blocked --note "慢队列…workspace=…"`，把 workspace URL
和已等时长写进今天的日志后收工，**不要 5 分钟一轮熬 4 小时**（12-17 06:00 轮 0.35%/分钟、熬了 3.5h 后
平台失败退款，95 步白烧）。下一轮开局先查即梦历史/该 workspace 有没有上轮成品或退款记录：
有成品直接下载继续，不要重复提交。即梦已连续两次失败且 LibTV ≥32 时，本轮直接改用 LibTV
（Seedance 2.0 Mini 32 积分，24fps 转码）。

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

## 4. 机读 QC（不许跳）

```bash
python3 scripts/asset-qc.py assets/<name>.webm --kind state|action|outfit --json
```

判据是拿已验收素材标定的：角色高 340–412（状态素材另外要求离基准 396 不超过 10%）、
透明 30–80%、帧间差（**整段相邻帧 RGB 平均绝对差**，`state-video-runbook.md` 第 128 行的算法）≥ 0.3、
动作宽高比中位 ≤1.0、画布 384×416、时长按类型。失败就重出，别改阈值。

> **2026-12-14 修正**：帧间差这一条以前写的是「变化像素占比 ≥2%/帧」，那是另一套口径
> （单通道差 >16 的像素比例）。那个 2% 从没跟已验收素材对过——实测九条已验收素材是
> 0.04%–11.7%，七条会被误杀（连 `state-sleep.webm` 0.041% 都过不了），而同一批素材按
> 平均绝对差算是 0.34–2.78，全过。现在 `asset-qc.py` 卡的是后者，变化像素占比只作参考值打印。
> 静止对照（同一帧复制 301 次）平均绝对差 = 0.000，仍然会被拦下，所以判据没被放松。

> **同轮发现的两处旧素材不一致**（不在本轮范围，别顺手改）：`anim-dumpling.webm` 0.081、
> `anim-newyear.webm` 0.288 几乎不动，按新口径也过不了；`anim-roll.webm` 卡在角色高度/宽高比
> ——那是躺倒姿态，属判据不适用而非素材坏。要动它们单独开一轮。

## 5. 人眼（脚本判不了的）

白底拼图看一眼：无水印残留、无黑边、无深色描边、**没有穿模/拉伸**、首末帧都回到正面站立
（动作素材）。可以用 `ffmpeg -c:v libvpx-vp9 -i x.webm -pix_fmt rgba -vf "select='not(mod(n,10))'" x-%02d.png` 抽帧。

## 6. 登记接线

| 类型 | 改哪里 |
|---|---|
| 状态 | `client-src/characters.js` 的 `PET_STATE_VIDEOS`：`{ url: '__DSH_PET_ASSET_STATE_X__', seconds, rate }` |
| 动作 | `PET_ACTION_VIDEOS` 加一条 `{ url: '__DSH_PET_ASSET_ANIM_X__', seconds }`，`seconds` 用 `asset-qc.py` 报的时长 |
| 装扮 | 在 `PET_OUTFIT_STATE_VIDEOS` 里加 `{ <装扮>: { <状态>: { url: <占位符>, seconds } } }`（接线已实现，回落共用版；命中时自动藏掉 SVG 装扮层）。素材命名 `outfit-<装扮>-<状态>.webm` |

素材名 → 占位符：`state-focus.webm` → `__DSH_PET_ASSET_STATE_FOCUS__`（构建时统一换成 `/pet/assets/...`）。

## 7. 验收闸门（缺一不可）

```bash
npm test          # 52/52（当前；别把数字写死，以实际全绿为准）
npm run verify    # 156/156（当前；PLAYWRIGHT_PATH=/root/workspace/plugins/dsh-kb/node_modules/playwright）
```

`npm run build` 之后再跑。客户端 bundle 是**按请求从磁盘读**的，刷新页面即可生效，**不用重启 DSH**；
只有 host 半（`lib/*.mjs`、路由）改动才要重启。

然后刷新 http://127.0.0.1:3080 ，肉眼确认新素材真的播出来了（状态切到对应态、动作点右键菜单）。

## 8. 收尾

```bash
python3 scripts/asset-queue.py mark <id> --status done --note "即梦 Seedance 1.0 Fast，60fps，396px"
```

- 不合格就 `--status needs-reshoot` + 写清问题（像 celebrate 那条一样）；
- 改完 `git add -A && git commit -m "feat(pet): <素材> 到位"`（**永不 push**）；
- 在 `/root/logs/pet-watchdog/YYYYMMDD.md` 追加一行：做了什么、用的哪个站、配额剩多少、QC 数字；
- 给用户 3–5 行汇报：本轮出的是哪条、剩余多少、下一轮预计做什么。

## 什么时候停

`asset-queue.py next` 返回 `"done": true` ⇒ 队列全清。这时汇报「全部完成」，并提醒用户
删掉「噜噜素材值守（每 6 小时）」这个定时任务。
