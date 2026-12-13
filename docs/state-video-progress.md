# 噜噜素材：进度清单

值守任务（每 6 小时）从这里按优先级挑第一条 `status != done` 的做，操作手册见
[`pet-watchdog.md`](pet-watchdog.md)；机读接口是 `python3 scripts/asset-queue.py next`。做完把状态改成 `done (2026-MM-DD)` 并写备注。

两类素材要求不同：

- **动作素材**（`assets/anim-*.webm`）：点一下播一次的一次性动画，1–2 秒，播完回到状态视频。动作可以夸张，但**不能变形**（宽高比必须 ≤1.0，不能躺平成横向）。
- **状态素材**（`assets/state-*.webm`）：循环播放，5 秒左右，角色必须零漂移。

## 动作素材

| 优先级 | 动作 | 素材 | 来源 | status | 问题 |
|---|---|---|---|---|---|
| 1 | `roll` 打滚 | `assets/anim-roll.webm` | TapNow / Seedance 2.0 Mini | **done (2026-12-01)** | 旧素材是横向畸变图；新版是真打滚（坐下→侧倒→滚一圈→站起）。864×496 源、剪成 88 帧 @40fps = 2.2s、`--fit-height 396` 定标（否则躺倒的宽姿态把整条压到 245）。无水印。
| 2 | `spin` 转圈 | `assets/anim-spin.webm` | TapNow / Seedance 2.0 Mini | **done (2026-12-01)** | 旧素材转身时橙色短裤浮在体外、不跟身体转；新版是正面→侧面→背面→正面，全程直立、逐帧宽高比 0.64–0.70、短裤和帽子跟着身体走。864×496 源、剪 112 帧 @72fps = 1.56s，无水印。 |
| — | 其余 10 条 | `anim-cheer/dizzy/fu/hop/lion/newyear/redpacket/shy/dumpling/fireworks` | MiniMax | done | 扫描过：宽高比 0.64–0.79、高度 319–415，没有横向摊平或拉长，暂不动。 |

## 状态素材

| 优先级 | 状态 | 素材 | 来源 | status | 备注 |
|---|---|---|---|---|---|
| 3 | `focus` | `assets/state-focus.webm` | 已有素材 | **done (2026-12-13)** | 2026-12-02 就生成好了但一直没接线（`PET_STATE_VIDEOS.focus` 还指着 idle）；2026-12-13 接上，`asset-qc.py` 复检通过：397px、63% 透明、5.02s。 |
| 4 | `celebrate` | `assets/state-celebrate.webm` | 即梦 Seedance 1.0 Fast | **done (2026-12-13)** | 2026-12-13 重出。第一版背景从纯绿渗出紫灰渐变（不可抠像）→ 提示词加「背景从第一帧到最后一帧都是同一纯绿、不许任何明暗/渐变/光效」后重跑即稳。960² 源、301 帧 @60fps=5.02s、双角「AI生成」用 `--mask` 挖掉；QC 375px（离基准 5.3%）、58% 透明、帧间差 26%，原先 351px 缩一档的问题解决。 |
| 5 | `alert` | `assets/state-alert.webm` | 可灵 Kling 4.0 | done (2026-12-01) | 24fps、405px。 |
| 6 | `idle` | `assets/state-idle.webm` | 即梦 Seedance 1.0 Fast | done (2026-12-01) | 395px、60fps。 |
| 7 | `thinking` | `assets/state-thinking.webm` | 即梦 Seedance 1.0 Fast | done (2026-12-01) | 395px、60fps。 |
| 8 | `sleep` | `assets/state-sleep.webm` | 即梦 Seedance 1.0 Fast | done (2026-12-01) | 362px（含低头伏身，属预期）、60fps。 |

## 完成判据

**动作素材**合格要同时满足：

1. 白底人眼看：无水印残留、无深色描边，**身体没有拉伸/错位/穿模**；
2. 宽高比中位 **≤1.0**、最大 ≤1.2（超过就是躺平或拉伸）；
3. 首帧和末帧都回到**正面站立的姿态**（这样播完切回状态视频不跳）；
4. 时长 1.0–2.2 秒；
5. `npm test` 44/44、`npm run verify` 全绿；
6. 已 commit，且 `client-src/characters.js` 里 `PET_ACTIONS` 的 `seconds` 改成新时长。

**状态素材**合格要同时满足：

1. 白底人眼看：无水印残留、帽檐下无深色描边；
2. 透明比例 40–75%、帧间差 > 0.3、角色高度 390–400（含大位移或伏身的可放宽到 340+，但要在备注里说明）；
3. `npm test` 44/44、`npm run verify` 全绿；
4. 已 commit。

全部行都 `done` 之后，这个定时任务就没事可做了——当天报告「全部完成」，并提醒用户删掉 `噜噜素材日常值守` 这个定时任务。
