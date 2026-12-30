# AGENTS.md

dsh-pet 是 DeepSeek Harness（DSH）Web UI 的桌面宠物插件：浏览器端渲染位图水豚「噜噜」，随会话状态做出反应，并提供动作、装扮、番茄钟、养成与每日日记；host 半提供 `/pet/*` 路由与 `pet_say` 工具。个人自托管项目，零第三方运行时依赖。以代码为准：README 有部分描述落后于 `lib/` 与动作表。

## 布局

- `lib/index.js` — host 入口：鉴权、`/pet/status|activity|diary|skins|assets`、`pet_say`、`session/event` 折叠。
- `lib/{assets,diary,live,skins,rate-limit}.mjs` — 纯 Node 内置模块：素材白名单、日记、活动状态机、图集校验与索引锁、滑窗限流。
- `client-src/` — 浏览器源码（15 个文件，按 `scripts/build.mjs` 固定顺序拼接）；`main.js` 接线，`overlay.js` 宠物 DOM，`state.js` 状态仲裁，`store.js` 本地存储，`settings.js` 设置面板。
- `styles/pet.css` — 全部样式，只消费官方 `--dsw-*` token 与自有 `--pet-*`。
- `client.js` — 构建产物，**不要手改**；`npm run check` 逐字节校验。
- `assets/` — 内置图集/视频；`images/` — 本地素材工作区（gitignore）。
- `scripts/` — 构建、验证、素材生成与值守脚本（多数手动运行）；`test/` — `node --test` 单测。
- `docs/` — 设计、安全、验证与素材流水线说明；`docs/verification/pet/` — verify 产物（gitignore）。
- `package.json` / `cordis.patch.yml` — bundle 挂载、DSH 客户端注入与包入口声明。

## 命令

```bash
npm run build   # client-src/*.js + styles/pet.css → client.js
npm run check   # 只读：校验 client.js 与源码/素材一致（CI 用）
npm test        # node --test test/*.test.mjs，无需浏览器
npm run verify  # Playwright 真浏览器验收；需要运行中的 DSH 与登录 token
npm run gate    # build + test + verify，整条放进 pet-gate.slice
```

无 npm 依赖，CI 只跑 `check` + `test`（Node 24）。`build`/`test`/`verify`/`gate` 经 `scripts/isolated.sh` 调用 `systemd-run`，需要相应权限；`check` 不经隔离。环境与证据要求见 docs/verify.md。

## 硬规则

- 客户端改动只改 `client-src/`、`styles/pet.css`，然后 `npm run build`；不要手改 `client.js`。改 host 路由/事件逻辑后必须重启 DSH 才生效，客户端改动构建后刷新页面即可。
- 新增图集/视频放 `assets/`，并在 `client-src/characters.js` 对应表登记占位符。素材名仅允许 `[a-z0-9][a-z0-9-]{0,63}.(webp|png|webm)`，单文件 ≤768KB（构建与路由双重拦截）。
- 所有 `/pet/*` 请求必须经过 `lib/index.js` 的 `framed()` 校验；DSH connection/auth 服务缺失或抛错时按拒绝处理（fail-closed）。不要改成只信回环地址或跳过校验。
- host 运行时只写 `pet-skins`（图集）与 `pet-diary`（日记），均先校验再原子写；不要扩散到其它路径。图集 index 的读改写用 `index.json.lock` 跨进程串行，上传受默认数量/总大小配额与按会话/地址的限流约束（可用 `DSH_PET_MAX_SKINS`、`DSH_PET_MAX_TOTAL_BYTES`、`DSH_PET_UPLOAD_MAX`、`DSH_PET_UPLOAD_WINDOW_MS` 调整），不要绕过这些检查。目录可用 `DSH_HOME`、`DSH_PET_SKINS_DIR`、`DSH_PET_DIARY_DIR` 覆盖，素材目录可用 `DSH_PET_ASSETS_DIR` 覆盖；保持这些默认值。
- 个人设置与养成只存浏览器 `localStorage`（`dsh-pet:settings:v1` / `dsh-pet:growth:v1`），不要移到 host 文件；host 未启动或旧版 DSH 缺服务时，客户端必须静默降级，不抛错、不刷控制台。
- 不可信文本（`pet_say`、工具名、日记、皮肤 label）只按文本节点渲染；`innerHTML` 仅用于本地代码生成的 SVG/节点。不要引入把远端或用户文本拼进 HTML 的写法。
- 隐私边界：只记录聚合计数、工具名、sessionId、时间；不要记录对话正文、工具入参/输出或完整事件负载。日记字段与清洗规则见 `lib/diary.mjs`。
- 保持零第三方运行时依赖：host 只用 Node 内置模块，客户端只用 DSH 注入的 React/ReactDOM；不要加 `engines.dsh` 或 DSH peer 版本区间（见 README 设计取舍）。
- 改状态逻辑时同时核对 `lib/live.mjs` 的 host 优先级、`client-src/state.js` 的宠物优先级与映射，并同步测试；加动作时同步 `actions.js`、`characters.js`、`styles/pet.css` 与 `test/`。
- 资源生命周期必须收干净：`overlay.destroy()`、host `ctx.effect` dispose 要释放监听器、定时器、订阅和 DOM；换角色时不能残留旧视频/图集节点。

## 先读

- 术语：GLOSSARY.md
- 产品：docs/PRODUCT.md
- 设计：docs/DESIGN.md
- 安全：SECURITY.md、docs/security/threat-model.md
- 验证：docs/verify.md
- 深入材料：README.zh-CN.md（功能、素材流水线与历史取舍）、docs/pet-watchdog.md、docs/outfit-video-queue.md、docs/outfit-action-queue.md
