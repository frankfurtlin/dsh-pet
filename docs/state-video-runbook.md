# 噜噜状态视频：日常值守 runbook

给「每天补一条状态视频」的定时任务用。前提事实（2026-12-01 定稿）：

- 状态表在 `client-src/characters.js` 的 `PET_STATE_VIDEOS`，六个状态：`idle` / `sleep` / `focus` / `thinking` / `alert` / `celebrate`。
- 素材在 `assets/state-<状态>.webm`：384×416、透明 VP9、角色高度约 396px、脚底基线下沿。
- 首帧统一用 `images/state-src/ref-768.jpg`（绿幕、768²、角色占 62% 高、脚在 0.88 处）。
- 生成时的铁律写进 prompt：**镜头完全静止、角色大小位置不变、全身含脚在画面内、背景纯绿、无其它物体**。这四个约束是不漂移的关键，别删。

## 一、选平台（按顺序）

| 顺序 | 平台 | 单条成本 | 判断方法 |
|---|---|---|---|
| 1 | **可灵** `https://klingai.com/app` | 50 灵感值/条，免费档每天 66 → **一天一条** | 左下角数字 ≥ 50 就直接用 |
| 2 | **即梦** `https://jimeng.jianying.com/ai-tool/generate/?type=video` | 10 积分/条 | 用 **Seedance 1.0 Fast** + 首帧模式；720P 是会员墙，**必须切 480P 或选 Fast 档** |

两边都没额度 / 登录失效：**当天不出片**，在进度文件里记一行原因就收工，不要反复重试。

### VidMuse（vidmuse.cn）—— 2026-12-02 实测

Sand.ai 官方的 MAGI-2 入口。**网页端的项目卡片是死链**（单击/双击/标题/徽标都不跳转，
`/thread/new` 报「找不到该项目」），别在画布上耗时间；走它官方的 **CLI**。

```bash
# 1. 装（一次性）
curl -fsSL https://vidmuse.sandcdn.com/cli/install.sh | bash

# 2. 指向国内站 + 登录（会自动开授权页，用已登录的浏览器打开即可）
export VIDMUSE_BASE_URL=https://vidmuse.cn
vidmuse login        # 打印一个 vidmuse.cn/api/v1/cli/auth/start?... 的 URL

# 3. 查额度
vidmuse credits get  # availableCredits

# 4. 建线程（带首帧）
vidmuse thread create -o json --aspect-ratio 1:1 --resolution 1080p \
  --text "用 MAGI-2 把这张图做成 5 秒视频：…" \
  --file /path/to/firstframe.jpg

# 5. 派活 / 查进度
vidmuse message send --thread <id> --text "…"
vidmuse thread status <id>
vidmuse message list --thread <id>
```

**坑（2026-12-02 当天）**：

- CLI 默认打 `https://vidmuse.ai`（国际站，Google/Discord/邮箱登录）；国内站账号必须
  `export VIDMUSE_BASE_URL=https://vidmuse.cn`，否则一直 AUTH_EXPIRED。
- `vidmuse login` 要 `xdg-open`，本机没有，会打印 URL 让你自己开——用 webpilot 打开，
  已在 vidmuse.cn 登录的浏览器会直接授权并跳回 `127.0.0.1:<port>/callback`，CLI 输出
  `Login successful.`
- 大图上传会超时（1.9MB PNG 的 thread create 卡死在 header 阶段）：**先把首帧缩到
  768×768 / <100KB** 再传。
- 当天 `message send` 持续返回 **HTTP 503 `Runner startup has not been accepted`**、
  `model list` 返回 **HTTP 500 `gateway downstream service unavailable`**——agent 运行器
  没起来，任务发不进去。这不是我们这边的问题，隔一段时间重试即可。

**2026-12-03 00:40 复诊（结论：它后端整体不可用，不是账号/参数问题）**

| 探测 | 结果 | 说明 |
|---|---|---|
| `vidmuse credits get` | 200 · 100 积分 | 认证、会话都正常 |
| `thread create`（带首帧） | 成功，`status: pending` | 建线程、传图都正常 |
| `GET /threads/<id>` | 200，460ms | 线程可读 |
| **`POST /threads/<id>/messages`** | **503，155ms** | `Runner startup has not been accepted` |
| `thread create --type pa` | 503 | `PA_START_UNAVAILABLE` / `PA Runner start is not accepted`，`retryable: true` |
| `thread create --canvas`（Atelier-runner）后投消息 | 503 | 同一个错 |
| `vidmuse model list` | 500 | `gateway downstream service unavailable` |
| `vidmuse tool run` | 只支持 `analyze_music` | 没有「直接调视频生成」的旁路 |

三种 runner（adventurer / PA / Atelier）同时拒绝启动、模型列表也 500 ⇒ `aion-runtime`
后端没起来。503 在 155ms 内返回，不是超时。错误自带 `retryable: true`，等它恢复即可。
国际站 `vidmuse.ai` 同一时刻 403（Cloudflare 挡我们这边出口 IP），不能拿来做对照。

### TapNow（app.tapnow.plus；2026-12-17 域名迁移）—— 2026-12-01 实测

一个画布式的创作 agent，接多家模型（Seedance 2.5 / 2.0 / 2.0 Mini、Kling 4.0、Tap Image 2.6）。

- **登录**：手机号/邮箱/SSO；注册送 200 Tapies。
- **Seedance 2.5 现在用不了**：宣传页写「限时 Seedance 2.5 0 积分无限用」，但实际提交
  **两次都被系统拒绝**（不给原因、不扣费）。不是我们这边的问题。
- **Seedance 2.0 Mini 可用**：480p、5s、扣 **30 Tapies**。出来的片**没有任何水印**（四角纯绿）。
- 它的首帧其实是「参考图模式」，开场姿态和首帧接近但不是逐像素相同。**2026-12-25 复核修正**：
  做**绿幕状态素材**实测可用（`outfit:backpack:idle` 测试：QC ok 396px / 52% 透明 / 帧间差 0.90 /
  5.04s，逐帧不透明纯绿 0；首尾差 6.31）；**动作素材**也适合。注意脸会“加戏”：测试片眨眼后
  额头多出细橙色眉线，出片后人眼把关，漂移明显就 `needs-reshoot`。
- 用法：进画布 → 附件上传首帧 → 描述「用这张图做首帧，生成 5 秒视频，用 Seedance 2.0 Mini…」
  → agent 排好节点后**确认生成**（画布「生成，花费 30 Tapies」没变成「生成中」时，点底部
  Super Agent 等待输入提示 → 弹「生成 30」再点）→ 约 3–6 分钟出片。
- **取片（2026-12-25）**：节点工具栏的 ⤓ 下载在无头 Chrome 里不一定落盘；用
  `python3 scripts/tapnow-fetch.py --new-vs /tmp/tapnow-before.json --out /tmp/xxx.mp4`
  （生成前先 `--record /tmp/tapnow-before.json`）。脚本 SSH→远端容器 CDP 读 `<video currentSrc>`，
  去掉 `?variant_name=small` 下载全尺寸（**不是 `webpilot_eval`**）。
- **规格（2026-12-25）**：1:1 实测出 **640×640 / 24fps / 5.04s**、无水印（不再固定 16:9）；
  转码 `--fps 24 --erode 1 --fill-inner-green`，不需要 `--mask`。画布冷启动慢（1–3 分钟）勿重试；
  绿幕首帧自带即梦水印/虚线边时，先 `python3 scripts/clean-first-frame.py <in> <out>` 清角再上传。
  完整无人值守步骤见 `docs/pet-watchdog.md` §1「TapNow 操作」。

## 二、生成（以可灵为例，浏览器已共享登录态）

1. `webpilot_navigate` 到 `https://klingai.com/app`，确认左下角灵感值。
2. 上传首帧：`webpilot_upload({ path: ['/root/workspace/plugins/dsh-pet/images/state-src/ref-768.jpg'], index: <首帧框的 snapshot 序号> })`。
   可灵没有可见的 `input[type=file]`，工具会走「点按钮 → 等 dom 里冒出 input」的兜底，返回 `mode: 'late-input'` 就是成功了。
3. 提示词：填进「描述画面…」那个可编辑区（用 `webpilot_type`，index 取 snapshot 里 `y≈241` 的那个 div）。
4. 参数：Kling 4.0 / 关键帧 / **720p** / **5s** / **自适应**（自适应会跟着首帧走成 1:1）。
5. 点绿色「生成」（坐标大约 `x≈1146, y≈838`，页面底部输入框右侧）。扣 50 灵感值、进队列。
6. 等 2–4 分钟，创作台出现带播放键的卡片 → 点开 → 右上「下载」。
   - 会弹「AI 生成水印设置」合规弹窗：**点 × 关掉，不要勾选「去除水印」**（那是账号级法律同意，必须由用户本人决定）。
   - 再点一次「下载」才会真的落盘到 `/root/Downloads/`，文件名形如 `kling_2026MMDD_作品_<提示词前几个字>_<id>_0.mp4`。
7. 即梦的流程见 README「常驻状态视频」一节；要点是 **drop 上传**（它的「+」是纯拖拽区，不弹选择框）、**Seedance 1.0 Fast**、左上有「AI生成」胶囊。

## 三、后处理

```bash
# 可灵：右下角有「可灵 AI 4.0」logo，左上没有；边缘混色重，要 erode
python3 scripts/video-to-webm.py --video /tmp/<name>.mp4 --action state-<状态> \
    --fps 24 --crf 34 --erode 1 --mask "700,840,240,100" --out assets/state-<状态>.webm

# 即梦：左上角「AI生成」胶囊（坐标按源视频像素，960² 时是 0,0,340,200）
python3 scripts/video-to-webm.py --video /tmp/<name>.mp4 --action state-<状态> \
    --fps 60 --crf 34 --mask "0,0,340,200" --out assets/state-<状态>.webm
```

`--mask x,y,w,h` 把水印区域的 alpha 清零；`--erode N` 腐蚀 alpha 收掉轮廓混色描边。

**绿幕中途变色 / 漂移时（2026-12-26 redpacket 实测）**：别直接按「源片不纯绿」判废。`video-to-webm.py --key-mode adaptive` 逐帧从画面边缘 8px 取中位背景色，再按颜色距离从边界 flood fill 抠像（默认 `--key-mode green` 不变，普通绿幕照旧）。redpacket 源片 1.6s 后绿幕渐变成黄褐，用 `--key-mode adaptive --erode 1 --fill-inner-green` 后 QC ok 397px / 54.7% / 1.789 / 2.20s，成片无底色残留。**验收看成品是否透明干净，不再把「源片全程纯绿」当硬判据**（纯绿仍是提示词首选）。

**验收这条素材是否合格**（三条都要过）：

```bash
python3 - <<'PY'
import subprocess, numpy as np
raw = subprocess.run(['ffmpeg','-v','error','-c:v','libvpx-vp9','-i','assets/state-X.webm',
                      '-pix_fmt','rgba','-f','rawvideo','-'], capture_output=True).stdout
n = len(raw)//(384*416*4)
a = np.frombuffer(raw[:n*384*416*4], dtype=np.uint8).reshape(n,416,384,4)
print('透明 %.1f%%' % ((a[...,3]<16).mean()*100))              # 40–75% 之间
print('帧间差 %.2f' % np.abs(np.diff(a[...,:3].astype(np.float32),axis=0)).mean())  # >0.3 说明真在动
PY
```

还要人眼过一遍：把帧铺在白底上看（`ffmpeg ... -pix_fmt rgba -frames:v 1 out.png`，
用 PIL 贴到白底），确认 **① 没有水印残留 ② 帽檐下没有深色描边 ③ 角色高度在 390–400**。

## 四、接线与门禁

1. 改 `client-src/characters.js` 里对应状态的 `url` / `rate`。占位符到文件的映射是自动的：
   `__DSH_PET_ASSET_STATE_FOCUS__` → `assets/state_focus.webm` 或 `assets/state-focus.webm`
   （构建时把占位符小写、下划线换连字符两种写法都找一遍）。所以只要 `assets/state-<状态>.webm`
   已经在磁盘上、且单文件 ≤768KB，写占位符就能过；文件不在会直接构不过并报「素材缺失」。
2. `npm run gate`（独立 slice 里跑 build + test + verify；浏览器验收必须全绿）。
3. `git commit`（只提交素材与状态表；`images/` 已在 .gitignore 里）。
4. 更新 `docs/state-video-progress.md` 的对应行。

## 五、各状态的提示词（中文，直接粘）

> **2026-12-25 起装扮状态提示词统一由脚本生成**：
> `python3 scripts/watchdog-prompt.py --outfit <装扮> --state <状态> [--platform jimeng|tapnow]`
> （包含身份不变/绿幕/镜头约束 + 下表验证过的动作段；改措辞请改脚本并同步本表）。下面是动作段原文：

前缀固定，动作按状态换：

```
首帧中这只橙色卡通水豚保持完全不变：同一只角色、同样的配色与比例，戴橙色小帽子、穿橙色短裤，站在纯绿色背景前。镜头完全静止不动，角色大小和位置保持不变，全身（含脚）始终在画面内，背景保持纯绿色，不出现其它物体。动作：<见下>
```

| 状态 | 动作段 |
|---|---|
| `idle` | 安静地站着缓慢呼吸，身体轻微起伏，偶尔眨眼。 |
| `sleep` | 困了打瞌睡，眼睛闭起来，头一点一点往下垂，身体轻轻晃动，然后又慢慢抬起一点。 |
| `focus` | 专心盯着正前方，眉头微微皱起，身体一动不动，只有眼睛偶尔快速扫视。 |
| `thinking` | 低头思考，眼神左右游移，一只前爪轻轻托着下巴。 |
| `alert` | 突然抬头，眼睛睁大，抬起一只前爪朝前招呼，像在着急提醒别人。 |
| `celebrate` | 非常开心地原地蹦跳一次，双手拍手，笑得很开。蹦跳只做一次，幅度不要过大，最后回到正面站好。 |

## 五之二、动作素材（一次性动画，跟状态循环不同）

动作素材是 `assets/anim-*.webm`：点一下播一次，1–2.6 秒，播完切回状态视频。它**不循环**，所以没有接缝问题，但有两个额外的坑：

**要点 1：必须回到起始姿态。** 提示词里要明确要求「做完动作回到正面站好」，否则播完切回状态视频会看到角色跳一下。合格的片子首帧和末帧都该是站立正面。

**要点 2：不能变形。** 早期那批 `anim-roll` 整个人被拉成横向一条（宽高比 1.72、高度恒为 223）——那是生成时就崩了，等于一张畸变图在平移。判据：宽高比中位 ≤1.0、最大 ≤1.2。

生成用同一张首帧 `images/state-src/ref-768.jpg`，提示词前缀不变，动作段换成：

| 动作 | 动作段 |
|---|---|
| `spin` 转圈 | 原地慢慢转一整圈，身体和衣服一起转，最后回到正面站好，不要扭曲身体。 |
| `roll` 打滚 | 侧身躺下，就地滚一圈（身体保持完整、不要拉长），然后自己站起来回到正面。 |
| `pat` 摸摸 | `噜噜开心地眯起眼睛、笑起来，头轻轻向一侧歪，再慢慢直回来，身体跟着轻轻左右摇晃，两只小爪子举到胸前，像被摸头一样很享受；动作结束后回到正面站好。` |
| `feed` 喂食 | `噜噜低头看见面前一根带绿叶的小胡萝卜，眼睛亮起来，开心地用两只小爪子捧起胡萝卜，张大嘴咬一口，眯起眼睛嚼嚼嚼，露出满足的笑容，最后开心地回到正面站好。` |

`pat` / `feed` 是 2026-12-25 补的互动动作（用户反馈原来的「摸摸/喂食」只有爱心+下压，太丑）：由右键顶部菜单入口
（`doPet` / `doFeed`）触发，**不在动作菜单里重复出现**——`PET_ACTIONS` 里标 `hidden: true`，
`petActionsByCategory` 和设置页过滤 hidden；`playAction` 仍能按 id 用视频层。
两条都用 TapNow Seedance 2.0 Mini 出 5s（`ref-768.jpg` 首帧），整段首尾都是站立正面；为了收进动作窗口，
源片 24fps 用 `--fps 48` 按 2× 播放（121 帧 = 2.52s，不截首尾），QC 过：
`pat` 397px / 54% 透明 / 平均绝对差 2.02 / 2.52s；`feed` 388px / 57% 透明 / 平均绝对差 2.833 / 2.52s。源片：
`/tmp/pet-pat-20261225.mp4`、`/tmp/pet-feed-20261225.mp4`（源片不入库）。
`feed` **不要加 `--fill-inner-green`**：胡萝卜的绿叶会被当成「内部绿洞」抠掉，胸口/肚子出现透明洞；
不加时绿叶保留，只有两腿之间的绿背景被正常抠掉。`pat` 没有绿色道具，照常用 `--fill-inner-green`。

出片后切成动作窗口（**先看清动作发生在第几帧**，用 `--start` / `--frames` 只保留「起手 → 完成」那一段）：

```bash
python3 scripts/video-to-webm.py --video /tmp/<name>.mp4 --action <动作> \
    --fps 24 --crf 34 --erode 1 --mask "700,840,240,100" \
    --start 30 --frames 40 --out assets/anim-<动作>.webm
```

（TapNow 无水印，不用 `--mask`；要整段加速时把 `--fps` 写成 48，帧数不变、时长减半。）

接线：`client-src/characters.js` 的 `PET_ACTION_VIDEOS` 里改 `url`（占位符 `__DSH_PET_ASSET_ANIM_<动作>__`）和 `seconds`（新时长，取整到 0.01）；动作的 `seconds`（`PET_ACTIONS`）与视频 `seconds` 要一致。

**自查（动作）**：

```bash
python3 - <<'SCAN'
import subprocess, numpy as np
raw = subprocess.run(['ffmpeg','-v','error','-c:v','libvpx-vp9','-i','assets/anim-spin.webm',
                      '-pix_fmt','rgba','-f','rawvideo','-'], capture_output=True).stdout
n = len(raw)//(384*416*4)
a = np.frombuffer(raw[:n*384*416*4], dtype=np.uint8).reshape(n,416,384,4)
r = []
for i in range(n):
    ys, xs = np.where(a[i, ..., 3] > 16)
    if len(ys) > 50: r.append((xs.max()-xs.min())/max(1, ys.max()-ys.min()))
print('帧数', n, '宽高比中位 %.2f 最大 %.2f' % (float(np.median(r)), max(r)))
SCAN
```

期望：帧数 20–55、宽高比中位 ≤1.0、最大 ≤1.2。

**2026-12-26 起：场景型动作片 `--kind scene`**（用户确认接受角色小一档）：`fireworks` 这种把整幅场景/特效烘进视频的动作片，用 `python3 scripts/asset-qc.py assets/anim-X.webm --kind scene`。它只量**最大连通主体**（角色）的 height/aspect/主体帧间差，不受不相连的烟花影响；高度 200–412px、透明 20%–95%。普通动作片仍用 `--kind action`（约 396px、340–412）。参考：fireworks（384×416 全场景）主体 230px（216–258）/ 宽高比 0.736–0.901 / 主体帧间差 4.950 → scene ok。默认生成仍推荐纯角色 + App DOM 特效；要走 `scene` 必须用户明确同意。

## 六、踩过的坑

- **可灵的免费档不是「66 灵感值=6 条」**：那是 10 灵感值的 V1.0 档位；Kling 4.0 的 5s/720P 一条要 50，所以一天只能出 1 条。
- **即梦 720P 是会员墙**，必须切 480P 或直接用 Seedance 1.0 Fast（10 积分/5s）。
- **Krea / Google Flow 走不通**：Krea 的视频模型全在付费档（最便宜的 MiniMax H3 Max Turbo 83 credits 也提示 Upgrade）；Google Flow 按**账号国家**拦（出口 IP 是新加坡、在官方支持列表内，但账号被判为中国），且 Flow 本身要 AI Plus/Pro/Ultra。
- 生成平台的边缘混色：可灵 > 即梦 > 智谱。可灵这条必须 `--erode 1`。
- 别用 `python3 scripts/video-to-webm.py --fps` 把 60fps 源写成 30，时长会翻倍；`--fps` 要与源一致。
## 七、打滚/翻滚这类「横向大位移」动作的额外坑（2026-12-01 实测）

`spin` 还在等重出，`roll` 试过一版但**没达标、已退回原素材**。结论先写在这里，省下次重复踩：

### 坑 1：可灵的片子有**两个**水印，不是一个

我一开始只遮了右下角「可灵 AI 4.0」，结果左上角还有一个「AI生成」角标（即梦那条有、可灵这条也有）。
只遮一个的后果不是「留个水印」这么简单——**角标会被算进角色包围盒**，并集从 ~400×740 涨到 928×827，
整条素材被缩到 0.41，人在插件里看到的是「嘟噜滚一下就缩一半」。

所以可灵的 mask 必须写两个：

```bash
--mask "0,0,230,80;700,840,240,100"     # 左上 AI生成 角标 + 右下 可灵 logo
```

（坐标按 **源视频像素**：可灵导出是 940×940。）

### 坑 2：并集定标对打滚这类动作不友好

打滚时角色是「躺着、很宽、很低」，并集高度接近画面高度、并集宽度也接近画面宽度，
按并集定标会把整条压小。`--fit-height N` 是为此加的（按最高的一帧定标、超宽就裁边），
但实测仍不理想：最后几帧角色站起来时头顶会被裁到，还出现过帽子与头分离的生成瑕疵。

**下次的正确做法**（还没验证过，照这个试）：

1. 生成时提示词强调「动作幅度小一点、身体不要拉长、滚完原地站好」，让并集别那么大；
2. 先用默认并集定标出一版看缩放系数（`缩放 x.xxx` 那行），低于 0.6 就说明并集被撑太大；
3. 用 `--start/--frames` 只截「起手 → 站回来」那一段，**把末尾站姿可疑的几帧甩掉**；
4. 实在不行就接受 `--fit-height 396` 的裁边版本，但必须人眼看末帧头和帽子是连着的。

### 判据修正

之前写的「宽高比 ≤1.0」对打滚不成立——**躺着的时候宽高比本来就会到 1.5–1.7**，那不是畸形。
真正的判据是：

- **首帧和末帧**的宽高比都要在 0.6–0.85 之间（站姿）；
- 中间帧允许 1.0–2.0（躺倒/翻滚）；
- 全程没有「宽度恒定、高度恒定」的平移感（那是畸变图在滑动，看相邻帧差就能发现）；
- 末帧的帽子和头必须连着。

