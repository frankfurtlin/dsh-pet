# DESIGN

## 架构与模块边界

- **挂载**：`package.json` 同时导出 host 入口 `lib/index.js` 与客户端 bundle `client.js`，通过 `dsh.bundle.patch`（`cordis.patch.yml`）插入 web 组合。`cordis.patch.yml` 的 `id` 必须与包名、客户端模块名一致。
- **host（`lib/`）**：Cordis 插件。`lib/index.js` 是唯一的 DSH 胶水层：必需 `webServer`，可选 `tools`（`pet_say`）与 `sessionProjections`（上下文占用），订阅 `session/event`，注册一个 `/pet` 前缀路由。`assets.mjs`、`live.mjs`、`diary.mjs`、`skins.mjs` 不依赖 DSH，均为纯 Node 内置模块，可独立单测。
- **客户端（`client-src/` → `client.js`）**：15 个源文件按固定顺序拼进同一个同步 CJS factory（见 `scripts/build.mjs` 的 `SOURCES`）。`main.js` 只做接线：注入样式、注册 `shell.overlay` 与 `settings.section` 槽位、管理就地设置浮层与活动流生命周期。宠物本体用原生 DOM（`overlay.js`），React 只用于槽位外壳和设置面板（`settings.js`）。
- **样式**：`styles/pet.css` 构建时内联进 `main.js` 的占位符；运行时注入 `<style id="dsh-pet-style">`，并反复挪到 `<head>` 末尾，避免被后加载的宿主插件样式覆盖。
- **素材**：构建把源码中的 `__DSH_PET_ASSET_*__` 占位符替换为 `/pet/assets/<文件名>`，host 按白名单直供；`client.js` 不内联素材。`assets/` 是只读输入。
- **非运行时**：`scripts/*.py`、`scripts/verify-ui.mjs` 与 `docs/*` 下的素材队列/值守手册是开发与素材生产工具，不参与插件运行时。

## host 路由与接口

`lib/index.js` 先执行 `framed(ctx, req)`，失败统一返回 403，然后按路径分发：

| 路由 | 方法 | 作用与约束 |
|---|---|---|
| `/pet/status` | GET/HEAD | 自检：版本、`client.js` 字节数、角色数量、素材列表、`sayTool`；只读。 |
| `/pet/activity` | GET | 内存活动快照；`after=<noticeId>` 增量取通知；900ms 轮询。 |
| `/pet/diary` | GET | 按天读日记；`date=YYYY-MM-DD` 可选，`lang=zh|en`。 |
| `/pet/skins` | GET/POST/DELETE | 列出 / 上传 / 删除用户图集；POST body 上限 4MB，图集本体 ≤3MB；默认最多 24 张 / 48 MiB、按认证 peer（否则对端地址）每 60 秒 10 次，超额 413、限流 429 + `Retry-After`。 |
| `/pet/skins/skin-<8hex>.(webp|png)` | GET | 读取单张图集。 |
| `/pet/assets/<name>` | GET/HEAD | 内置素材；白名单、≤768KB、ETag/304、`Cache-Control: no-cache`。 |

活动状态机（`live.mjs`）优先级：`approval 100 > error 90 > tool 60 > thinking 50 > done 40 > idle 0`；同优先级取最近活跃会话。快照最多 12 个会话；内存中的会话 30 分钟过期、最多 48 个；通知 90 秒过期、最多 6 条。`pet_say` 在 `tools` 服务存在时注册，文本截到 110 字符后进内存通知，不落盘。

## 客户端数据流

- **状态来源**：`ctx.uiSession.sessionStatus`（运行中 / 待审批 / 未读完成）提供会话事实；`/pet/activity` 提供更精确的工具、审批/错误、完成、上下文占用、上一轮耗时与通知；本地计时器负责专注、睡眠与闲置提醒。`state.js` 的宠物优先级为 `alert 100 > thinking 60 > celebrate 55 > focus 45 > sleep 30 > idle 0`，同优先级取先出现的候选。host 状态经 `petHostStateToPet()` 映射（approval/error→alert，tool/thinking→thinking，done→celebrate）。
- **渲染与回退**：`.dsh-pet-sprite` 负责 2D 图集；`.dsh-pet-state` 常驻状态视频；`.dsh-pet-video` 播一次性动作；`.dsh-pet-clip` 是胶片条回退。优先透明视频，解码失败或关闭动效时回退胶片条/程序化演出；Safari/WebKit 丢 alpha 时不播视频，root 上以 `data-video-alpha="unsafe"` 标记。`data-state`、`data-render`、`data-live`、`data-feed`、`data-outfit-action-video` 等属性是验收与排查接口，改动时保留语义。
- **动作**：`actions.js` 登记 14 个动作（菜单可见 12 个，`pat`/`feed` 为隐藏的互动动作）。`characters.js` 登记 `PET_ACTION_VIDEOS`（14 条）、`PET_OUTFIT_ACTION_VIDEOS`（装扮→动作）、`PET_STATE_VIDEOS`（6 个状态）与 `PET_OUTFIT_STATE_VIDEOS`。`feel.js` 在视频外负责按压/拖拽倾斜/甩抛的独立 `scale`/`rotate`，不改视频内容。
- **动画与适配**：SVG 道具/装扮装载静态本地 markup；导入图集由 host 校验后注册为新的位图角色；用户自备静图/动图走 `generated-images.js` / `generated-anims.js`（由导入脚本生成）。
- **文案**：`i18n.js` 自带中英字典；只读取 `ctx.locale.getSnapshot().active`，不注册 DSH locale 命名空间。

## 必须保持的不变量

- **鉴权**：`framed()` 必须 fail-closed；DSH ≤0.3 用 `requestRejection`，0.4+ 用 `isTrustedRequest` + `connection:authentication.authenticate`，通过 `ctx.get(..., false)` 懒读；缺 connection、缺 auth 或抛错一律拒绝。插件本身不做用户/会话级授权。
- **路径与体积**：素材名只允许白名单正则；`resolveAsset` 解析后仍在 `assets/` 内；图集 id 只允许 `skin-[0-9a-f]{8}`；皮肤只收 PNG/WebP 且严格校验 8 列 × 9–11 行、单格 192×208、≤3MB，并受默认数量/总大小配额约束；上传 API 按 peer/地址限流；日记日期只允许 `YYYY-MM-DD`。不满足即拒绝，不写半截数据。
- **原子落盘**：日记与皮肤 index 均先写唯一 `.tmp` 再 `rename`；图集 index 的读改写用 `index.json.lock` 跨进程互斥（过期锁回收，超时 503）；`readDiary`、`readIndex` 对损坏/缺失/手改数据回落为空并继续工作。读操作永不抛出。
- **构建产物一致**：`client.js` 必须能由 `scripts/build.mjs` 重新生成且逐字节一致；构建会校验 JS 语法、`--dsw-*` token（能找到 ui-theme 时）、占位符唯一性、素材存在与 768KB 预算。源码不得包含 `</script`。
- **隐私边界**：host 只把 `session/event` 折叠为状态/计数，不保存对话正文或工具参数/输出；通知与活动快照只在内存。设置/养成只在浏览器 `localStorage`。
- **降级与清理**：host 不可用时客户端必须静默降级；换角色时旧本体/视频/图集节点必须整体替换；`destroy()` 和 host dispose 必须释放监听器、定时器、订阅与 DOM。

## 数据归属

| 数据 | 写入方与位置 | 读取方 | 生命周期/约束 |
|---|---|---|---|
| 设置、养成 | 浏览器 `store.js` → `localStorage`（`dsh-pet:settings:v1`、`dsh-pet:growth:v1`） | 同一浏览器 | 按浏览器隔离；写入 250ms 防抖；可导出/导入；隐私模式失败时退回内存态。 |
| 活动、通知 | host `live.mjs` 内存；`pet_say` 文本 | `/pet/activity` → 浏览器轮询 | 不落盘；TTL 与数量上限保护；host 重启清空。 |
| 每日日记 | host `diary.mjs` → `$DSH_PET_DIARY_DIR/<YYYY-MM-DD>.json`（默认 `$DSH_HOME/pet-diary`） | `/pet/diary` | 3 秒节流、原子写；本地时区日期；只含计数、工具名、sessionId、时间。 |
| 自定义图集 | host `skins.mjs` → `$DSH_PET_SKINS_DIR/index.json` + `skin-<hex>.(webp|png)` | `/pet/skins` → 浏览器角色表 | 校验后写入；id 随机；index 读改写用 `index.json.lock` 跨进程串行 + 唯一 `.tmp` 原子替换；默认配额/限流可由 `DSH_PET_MAX_SKINS`、`DSH_PET_MAX_TOTAL_BYTES`、`DSH_PET_UPLOAD_MAX`、`DSH_PET_UPLOAD_WINDOW_MS` 调整；文件是宿主全局的。 |
| 内置素材 | 仓库 `assets/`（或 `DSH_PET_ASSETS_DIR`），构建只写 URL | `/pet/assets` | 只读、白名单、ETag 回源；单文件上限 768KB。 |
| 验证产物 | `scripts/verify-ui.mjs` → `docs/verification/pet/` | 人工/评审 | gitignore；JSON 报告与视口截图；token 在报告中脱敏。 |

## 关键取舍

- **手写拼接而非 bundler**：产物必须满足 `window.__ModuleLoader__.load({id, factory})` 的同步 CJS 形状；固定顺序拼接近乎零构建成本，`check` 可逐字节校验。代价是构建校验自己维护。
- **素材直供而非内联 base64**：bundle 从 MB 级降到只含代码，浏览器按需取并缓存；代价是 host 路由与 DSH 重启依赖，且新增素材要登记占位符。
- **设置/养成放 localStorage 而非 host 文件**：共享 host 下按浏览器隔离个人偏好、避免 host 写文件；代价是换浏览器丢数据，所以提供导出/导入。
- **轮询而非 SSE/WebSocket**：每 900ms 一次同机回环、几百字节，省掉连接生命周期与重连状态；代价是延迟与固定请求。
- **宠物本体用原生 DOM，React 只做外壳**：拖拽与 60fps 动画避免 React 协调；设置面板复用宿主控件风格。
- **统一透明状态视频而非图集动作**：六状态都用 WebM，画风一致；代价是 VP9-alpha 兼容性与 Safari 回退，16 向注视在图集缺失注视帧时退化为正面。

## 相关文档

- 产品与边界：docs/PRODUCT.md
- 威胁模型与安全策略：docs/security/threat-model.md、SECURITY.md
- 验证：docs/verify.md
- 素材与值守：docs/state-video-runbook.md、docs/pet-watchdog.md、docs/outfit-video-queue.md、docs/outfit-action-queue.md
