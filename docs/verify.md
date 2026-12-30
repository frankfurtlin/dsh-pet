# Verify

## 一键命令 / 脚本

- 完整改动（尤其 UI/交互）：在仓库根目录运行 `npm run gate`。它把 `npm run build`、`npm test`、`npm run verify` 顺序放进一个 `pet-gate.slice`（`MemoryMax=2G`）里，任一步失败即退出。
- 只改数据/纯逻辑：至少 `npm test`；改客户端源码或样式后必须 `npm run build` 再 `npm run check`；改 host（`lib/`、路由、素材协议）后必须重启 DSH 再跑 `npm run verify`。
- 只改文档：仓库没有文档检查脚本；人工确认链接目标存在、命令与代码一致，并保持 `AGENTS.md` 的必读链接完整。

## 前置环境

- Node 24（与 `.github/workflows/ci.yml` 一致），仓库根目录。无 npm 依赖，不需要 `npm install`。
- `npm run build|test|verify|gate` 经 `scripts/isolated.sh` 调用 `systemd-run --scope --slice=pet-gate.slice`，需要可用的 systemd 与相应权限；`npm run check` 不经过隔离。CI 只跑 `check` + `test`，不跑浏览器验收。
- 浏览器验收需要本机运行中的 DSH（默认 `deepseek-harness.service`，Web 地址 `http://127.0.0.1:3080`）且已加载本插件。`verify-ui.mjs` 默认从 `journalctl -u deepseek-harness.service` 最近一次启动里取 `?token=` 登录链接；取不到时必须用 `--url` 显式传入，否则脚本报错。
- Playwright 不是仓库依赖。`npm run verify` 默认用 `PLAYWRIGHT_PATH`，未设置时取 package.json 里的本机候选路径；不可用时用环境变量指向可用的 `node_modules/playwright`。需要安装好的 Chromium（脚本启动 `playwright.chromium`）。
- host 代码（`lib/`、路由、素材协议）修改后需要重启 DSH 才生效；客户端代码（`client-src/`、`styles/`）需要重新构建并刷新页面。重启服务属于有影响的运维操作，只在你确认可重启时使用 `scripts/restart-verify.sh`（脚本头有用法；会重启 `deepseek-harness.service` 并把日志/摘要写进 `state/`，该目录已被 gitignore）。

## 自动化检查

- `npm run check`：只读。确认 `client.js` 可由源码逐字节重建，并执行 JS 语法、`--dsw-*` token（能找到 ui-theme 时）、CSS/源码占位符唯一性、素材存在与 768KB 预算校验。当前无 lint/类型检查脚本。
- `npm test`：`node --test test/*.test.mjs`，覆盖 host 纯模块（素材白名单/ETag、图集校验、上传配额与总字节限制、多进程索引锁/过期锁、滑窗限流、`/pet/skins` 的 413/429 路由、日记计数与原子读写、活动状态机）、`framed()` 鉴权闸门的布尔判定（`test/auth-gate.test.mjs`，fake ctx 覆盖 0.3/0.4 路径与 fail-closed）、客户端逻辑（状态仲裁、存储迁移、动作/素材表、手感层、音效曲线等）和队列/提示词脚本。测试不能替代真浏览器 UI 验证。
- `npm run verify`：`scripts/verify-ui.mjs` 打开真实 Chromium，默认在 `1440x900`、`390x844` 两个视口执行断言，覆盖：插件挂载与样式注入、桌面/手机显示、摸头气泡与亲密度、右键菜单与 12 个动作、动作/道具回退、设置浮层、暗色主题、拖拽/落位、状态视频/图集切换、素材路由正向与负向（404/穿越 400/非 GET 405）、`/pet/activity` 在线或离线降级、日记与图集导入入口、装扮动作优先等。脚本会跳过已知与本插件无关的宿主控制台噪声；其余控制台错误计为失败。
- 基线处理：记录改动前后的失败项，只把新增失败当回归；不要删除断言、放宽校验或用跳过检查来变绿。自动验收失败时必须先定位是回归还是环境问题。
- 重跑并保留输出：`npm run verify -- --headed` 可用于观察（其他脚本参数见 `scripts/verify-ui.mjs` 头部：`--url`、`--out`、`--widths`；通过 npm 传参或直接用 `bash scripts/isolated.sh node scripts/verify-ui.mjs ...`）。不要为了验证把 `client.js` 手工改回去。

## 浏览器 / 真机步骤（UI 改动）

1. 确认 DSH 页面已加载插件（右下角出现噜噜），刷新后在桌面视口确认默认显示、移动视口（如 390×844）默认隐藏；设置里可切换手机端显示。
2. 单击宠物：出现气泡、亲密度增加；右键：三组动作与 12 个可点播动作、装扮/专注/隐藏/回角落/设置入口正常；点播任一动作后视频/回退层自动收起，不残留 `data-act` 或视频节点。
3. 右键打开「宠物设置」浮层：显示/音效/音量/动效/气泡时长/休眠阈值/专注时长/装扮/图集导入/每日日记；Esc 或点外部可关闭，重开正常；官方「设置 → 宠物」分区同样可用。
4. 拖拽宠物并松手：位置保持，拖到左右边缘可吸附；刷新后仍保持；关闭动效与 `prefers-reduced-motion` 时不播放视频。
5. 在线与离线：host 半在线时 `data-live="on"`，工具级状态可显示/可关闭（关后 `data-feed="off"` 且不显示运行中）；host 未启动或 `/pet/**` 404 时 `data-live="off"` 且页面无红字错误。
6. 若改动 host 路由/素材：先在 DSH 中确认 `/pet/status`、`/pet/activity`、`/pet/diary?lang=zh`、`/pet/skins` 与 `/pet/assets/lulu.webp` 可达，再跑 verify；上传一张 8 列、9–11 行、单格 192×208、≤3MB 的 PNG/WebP 图集验收导入/切换/删除。负向路径（路径穿越 400、非 GET 405、未认证 403）在浏览器控制台/开发工具或测试中核对。
7. 音效需在真实浏览器手势后触发；verify 用 AnalyserNode 测输出峰值，不替代人耳确认。

## 需要保存的证据

- `npm run gate`（或分步命令）的退出码与完整输出。`npm run check` 通过时会打印 `client.js` 一致性、token 数与素材 URL 数。
- `scripts/verify-ui.mjs` 产物：`docs/verification/pet/verify-ui.json`（含总数/通过/失败与逐项结果）与各视口截图 `pet-<宽>x<高>.png`，以及脚本输出的通过/失败行号。启动 URL 在报告中已脱敏，仍不要把带 token 的 URL 贴进日志、issue 或提交。
- host 重启自检日志：`state/restart-<时间>.md` / `.log`（由 `scripts/restart-verify.sh` 生成，gitignore）；host 相关 `[dsh-pet]` 警告来自 DSH 日志。
- 手工/真机证据：视口与浏览器版本、操作步骤、截图或录屏路径、观察到的 `data-*` 属性（`data-live`、`data-render`、`data-video-alpha` 等）。

## 无法自动验证时的替代检查

- 没有 DSH 运行时：只能跑 `npm run check` 与 `npm test`，这不能证明插件已挂载或 UI 可用；必须如实写明浏览器验收未执行，不能用单测替代。
- Safari/macOS/iOS 的透明 VP9 alpha 回退（应出现 `data-video-alpha="unsafe"` 并退回图集）不在 Chromium 验收覆盖内；需在真实 WebKit 设备上人工检查，或至少记录未验证。
- 多用户/共享 host 的行为（同一 host 多个浏览器/用户看到同一日记/皮肤/活动）没有自动化隔离测试；部署层需人工核对数据目录与访问模型。
- `framed()` 的放行/拒绝判定有单元测试（`test/auth-gate.test.mjs`）；真实 HTTP 下未认证/跨源请求的 403 与 DSH `connection` / `connection:authentication` 服务集成没有自动断言，改动认证逻辑或 DSH 升级后仍必须人工验证。
- 视觉与体验的主观项（不同系统字体、CJK 字体缺失导致的截图方框、动画观感、人耳音量、不同浏览器性能）需人工看；无头 Chromium 缺中文字体时截图出现方框属于已知渲染限制，不等于文案错误。
