# 视频生成平台：可用性表（2026-12-18 更新）

给「噜噜素材值守」选平台用。每次实测后更新这张表，别凭记忆。

| 顺序 | 平台 | 账号状态 | 余额 | 能不能出片 | 备注 |
|---|---|---|---|---|---|
| 1 | **即梦** `jimeng.jianying.com` | 已登录（布达佩斯） | **6 积分**（12-19 00:00 回补 +40 到 40；glasses:focus -10 → 30；00:52 Seedream 耳机首帧 -4 → 26；00:55 耳机 idle -10 → 16；01:17 耳机 thinking -10 → **6**，该条 99% 卡 31 分钟未出片；12-19 06:00 复查仍只显示首帧、无成品、未退款） | ⚠️ 可用但 01:17 普通队列再次慢：耳机 thinking 停在 99% 31 分钟未出片（与 12-18 12:01 同类）；余额 6 不够下一条 10 分 | Seedance 1.0 Fast（10 分/条，960²/60fps）：绿幕最稳；**首帧图用 Seedream 5.5 图片生成，实测 4 积分/张**（1:1、1.5K）；左上「AI生成」+ 右下「即梦AI」两处水印都用 `--mask`；**下载落在 `/root/.dsh/webpilot/downloads/`**（不是 ~/Downloads）；`--fill-inner-green` 2026-12-19 起对「大块内部绿」直接挖透明（耳机头梁与头顶之间 3 万 px 的洞），<500px 的细缝仍 inpaint（眼镜 alert 的抬爪缝不变） |
| 2 | **可灵** `klingai.com` | 已登录 | 0 灵感值 | ❌ 额度 0 | 一条 50 灵感值；免费档已不给（12-13 实测 0） |
| 3 | **TapNow** `app.tapnow.plus` | 已登录（N） | **140 Tapies**（12-17 09:00 签到巡查；旧域名已迁走） | ⚠️ 画布页空屏 | 首页/订阅页正常，`/canvas` 在无头 Chrome 里 10s 后仍全黑；账户菜单可读 Tapies/FREE/Agent；只有订阅页（¥53/月起） |
| 4 | **LibTV**（走 CLI，见下） | 已注册（微信用户073276，非会员） | **21 积分**（12-18 09:00 签到巡查 +20；12-17 12:00 用 32 出 glasses:thinking 后余 1；12-19 06:00 页面仍 21） | ⚠️ 仍不够下一条（12-17 已确认 Seedance 2.0 Mini 4s/480p = 32 分/条；签到日志里「21 够一条」与实际报价不符，以 32 为准） | 网页画布吃 2.5GB 会被 chrome-guard 杀，改走官方 `libtv` CLI（无头，不占浏览器内存）；输出 640×640/24fps、无水印 |
| 5 | **OiiOii** `oiioii.tv` | **未注册** | 会员制（盒饭） | ⏳ 需先注册/订阅 | 模型最全；BASE 会员 $15.2/月起 |
| 5b | **海螺 AI** `hailuoai.com` | 已登录（2026-12-14 用户注册） | 注册送 80，两条 5s 各 35 → 12-17 余 10；**12-18 09:00 巡查变 0** | ⚠️ 不够下一条（35/条） | MiniMax H3 / **全能参考**；768p/5s/1:1 = **35 贝壳**，2K 同规格 60；水印两处：底部品牌条 (`328,684,400,46`) + 右下「AI生成」(`598,608,122,40`)，都 `--mask` 挖掉；下载弹层里**两个「去水印」开关都别开**（品牌水印那项还是 VIP 锁）；源片 24fps，转码 `--fps 24` |
| 5c | **通义万相** `tongyi.aliyun.com/wan` | 已登录（2026-12-14 用户登录） | **12 灵感值**（12-17 09:00 签到 +6；够 480P 一条） | ⏳ 可出一条 480P，但角色风格与噜噜不一致 | 万相3.0；480P/1:1/5s = **10**、720P = 15；每日登录送灵感值；支持首尾帧/全能参考；页面峰值 1.9GB，会被 chrome-guard（1700）杀，需临时放宽到 2000；左下角有 CLI/API 入口 |
| 5d | **智谱清影** `original.chatglm.cn/video` | 已登录（噜噜大王） | **400 积分**（12-17 09:00；100/条 5s） | ❌ 已出片但**角色走形** | 实测：图生视频 720²、31fps、5.13s，**把噜噜的脸改圆、眼睛变大**（正是用户嫌弃的大眼版），且首帧自带「AI生成」+ 清影水印两处。同一角色的连续素材不能用它 |
| 5e | **百度秒哒** `miaoda.cn` | 已登录（QQ/百度，**576.92 秒点**，12-18 09:00 登录赠送 +100；每日登录赠送 **+100 秒点**，每月可领 7 天） | 视频技能：Omni **34.5 秒点/秒**（5s≈172.5）、Turbo **31 秒点/秒**（5s≈155），另每次建项目/代理任务约 5–25 秒点 | ⚠️ Turbo 能出片但眼镜会穿模；Omni 网关 22:25 连续 404（23:10 根路径变 402，待复测） | 从首页选技能（视频生成Omni(可灵) / 视频生成Turbo(可灵)）；「通关任务 领秒点」连续多日 0/6，均是一次性任务；22:25 Omni 网关 404 多次重试失败（扣 18 秒点）；22:41 用 Turbo 出 1440²/24fps/5.04s，但眼镜镜片从 1.4s 起出现绿色穿模，首尾差 34.7，未采用 |
| 6 | **VidMuse** `vidmuse.cn` | 已登录（CLI） | 100 积分 | ❌ 后端 503 | 三种 runner 全拒（12-03 复诊结论），不是账号问题 |
| — | Google Flow / Krea | — | — | ❌ 排除 | 中国区被挡 / 付费墙 |

## 结论（写给值守 agent）

- **千万别在没额度时反复重试**：一次「打开 → 看余额 → 关掉」就算完成探测，记一行 `blocked` 收工。
- 即梦**上一轮已连续两次失败**、且 LibTV 余额 ≥32 时，直接用 LibTV（Seedance 2.0 Mini，32 积分）出同一条，别来回再试即梦；出完按 24fps 转码。
- 按上表顺序试；遇到「未注册」的站**不要自己注册**（要手机号/微信，属于用户本人操作）。LibTV 已注册，12-18 09:00 巡查 21 分（仍不够 32 分的 Seedance 2.0 Mini）。
- 12-19 00:00 轮：即梦回补 40 后，旧 workspace `26572131290380` 里 12-18 那条仍无成品/未退款；用「重新生成」
  重提 `glasses:focus`（扣 10，余 30），约 8 分钟出片并下载，转码/QC/接线全过。
- 12-19 00:44 用户要求「有额度就继续生成」后，值守改为轮内连续做多条：00:52 Seedream 出
  `images/outfits/headphones-01.png`（-4，余 26）；00:55 Seedance 出 `outfit:headphones:idle`
  （-10，余 16），QC/接线/真机全过；随后 01:17 续做 `outfit:headphones:thinking`（复用同一首帧，
  -10，余 6），但停在 99% 31 分钟未出片，已 mark blocked（workspace `26599310696972`），下轮先查是否出片/退款。
  **余 6 不够下一条 10 分**；LibTV 12-18 09:00 余 21（不够 32），本轮到此为止。
- 12-19 06:00 轮（复查，0 出片）：workspace `26599310696972` 仍只有首帧，详情 960×960、24fps、生成时间 01:16、消耗 10，无成品/下载/退款；即梦余 **6**，LibTV 页面 **21**（<32），其它站均不可用（可灵 0、海螺 0；万相 12 但风格不一致；清影 400 但角色走形；秒哒 Turbo 眼镜穿模；TapNow 画布空屏）。本轮 0 积分支出，队列剩 **17 条（blocked 1）**；下轮 09:00 签到后若 LibTV ≥32 则改用 LibTV 出 `headphones:thinking`，否则等 12-20 00:00 即梦回补/退款。
- TapNow 画布空屏是**环境问题**（无头 Chrome 渲染不了它的 WebGPU 画布），不是账号问题；
  要救它得改 `chrome-slice.sh` 的启动参数（`--enable-unsafe-swiftshader` 之类），单独评估。
- 素材质量优先级：**绿幕平涂 > 零水印 > 便宜**。MAGI-2 会把绿幕画成绿+紫块状纹理 → 抠不干净，
  只适合不需要抠像的成片（15 秒宣传片那种），不适合本项目的透明素材。

## LibTV CLI（2026-12-14 打通，推荐主用）

```bash
# 二进制（官方安装脚本，不写 shell profile）
LIBTV_CLI_INSTALL_DIR=/root/toolchain/libtv LIBTV_CLI_PROFILE=/dev/null \
  bash <(curl -fsSL https://liblibai-web-static.liblib.cloud/cli/1.2.0/install-libtv-cli.sh)
export PATH=/root/toolchain/libtv:$PATH

libtv status                    # 登录态；凭据在 /root/.libtv/credentials.json
libtv project create "dsh-pet 噜噜素材"   # 建画布
libtv project use <uuid>
libtv upload "围巾首帧" -t image --resource ../images/outfits/scarf-01.png
libtv node create "scarf-thinking" -t video --left "围巾首帧" \
  --prompt "…" \
  -s "model=Seedance 2.0 Mini" -s modeType=singleImage2video \
  -s duration=4 -s ratio=1:1 -s resolution=480p -s enableSound=off \
  --run                        # 同步等待终态，stdout 给视频 URL
```

封装脚本（本项目）：`python3 scripts/libtv-gen.py --name <名> --first-frame <图> --prompt … --out /tmp/x.mp4`
—— 一条命令完成「绑定画布 → 传首帧 → 建视频节点并 --run → 下载」，额度不足会直接报「LibTV 额度不足（没扣费，别重试）」。

实测要点（2026-12-14）：

- **`Seedance 2.5 Flash` 会报「算力不足」**（45 积分不够），换 `Seedance 2.0 Mini` + 480p + 4s 就能出；
- 输出 **640×640、24fps、无水印**，绿幕干净，角点 `(0,215,13)`～`(19,198,33)` 全程稳定；
- 转码要 `--fps 24`（跟着源片帧率走），否则按 30fps 打标会把 4.04s 算成 3.23s，QC 的时长判据不过；
- 登录：`libtv login web` 打印一个 liblib.tv 的 `callback_url`，**在 webpilot 里打开就自动回调**（浏览器里的 LibTV 身份直接被认），不需要扫码；
- 网页端 `libtv.com/canvas` 在这台机器上会把 Chrome 顶到 2.5GB 被 `chrome-guard` 杀掉（守卫阈值 1700MB／硬墙 2048MB），**别用网页出片**；
- **成本实测：Seedance 2.0 Mini / 480p / 4s / 1:1 = 32 积分**（12-14 出完曾剩 13；12-17 签到巡查已回补到 33，够一条）；
  `Hailuo 2.3 Fast` 的约束是 duration 只能 6/10、ratio 只能 auto、分辨率 768P 起，13 分不够；
  `Seedance 2.5 Flash` 直接「算力不足」。所以按条估算余量再排期。
- `libtv-gen.py` 12-17 修过一次：`node create --run` 的 stdout 是**多行 JSON**（建节点 + 终态），以前整段 `json.loads` 会报 Extra data、把已成功的出片误判成失败；现在取最后一个带 `data.url` 的终态对象。

## 待办（需要用户拍板）

1. TapNow 画布：改浏览器启动参数（风险：影响其他插件的浏览器行为）；
2. 或订阅一家（TapNow ¥53/月、OiiOii $15.2/月）→ 彻底不受额度限制。
