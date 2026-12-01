# 噜噜状态视频：进度清单

每天的值守任务从这里挑第一条 `status != done` 的做。做完把状态改成 `done` 并写上日期。

| 优先级 | 状态 | 素材 | 来源 | status | 备注 |
|---|---|---|---|---|---|
| 1 | `focus` | `assets/state-focus.webm` | — | **todo** | 目前 `focus` 直接复用 idle（只改播放速度 0.85×），没有「专心盯屏幕」的专属动作。这是唯一还缺素材的状态。 |
| 2 | `celebrate` | `assets/state-celebrate.webm` | 即梦 Seedance 1.0 Fast | **needs-reshoot** | 蹦跳幅度太大，并集 bbox 把整条缩了一档：角色高 351，比其余几条（393–395）小约 12%。重出时把动作收敛成「蹦一次」。 |
| 3 | `alert` | `assets/state-alert.webm` | 可灵 Kling 4.0 | done (2026-12-01) | 24fps。若哪天想统一帧率，可用 60fps 源重出。 |
| 4 | `idle` | `assets/state-idle.webm` | 即梦 Seedance 1.0 Fast | done (2026-12-01) | 395px 高，60fps。`sleep` 曾复用这条，已拆走。 |
| 5 | `thinking` | `assets/state-thinking.webm` | 即梦 Seedance 1.0 Fast | done (2026-12-01) | 395px，60fps。 |
| 6 | `sleep` | `assets/state-sleep.webm` | 即梦 Seedance 1.0 Fast | done (2026-12-01) | 362px（含低头伏身，属预期），60fps。 |

## 完成判据

一条素材算 `done`，必须同时满足：

1. 白底人眼看：**无水印残留、帽檐下无深色描边**；
2. 数值：透明比例 40–75%、帧间差 > 0.3、角色高度 390–400（`celebrate`/`sleep` 这类含大位移或伏身的可放宽到 340+，但要在备注里说明原因）；
3. `npm test` 44/44、`npm run verify` 全绿；
4. 已 commit。

全部 6 行都 `done` 之后，这个定时任务就没事可做了——当天报告「全部完成」，并提醒用户可以把 `噜噜状态素材日常值守` 这个定时任务删掉。
