# Threat Model

## 资产

- **用户与宿主**：DSH 登录态/同源能力、DSH 页面 DOM 与其它插件共享的页面上下文、DSH 进程可用性、插件代码与内置素材完整性。
- **本机文件**：`pet-skins/` 中的自定义图集与 index、`pet-diary/` 的每日统计、`assets/` 与 `DSH_HOME` 下的其他文件（插件不应越界访问）。
- **宠物数据**：会话状态与活动快照（sessionId、工具名、耗时、上下文占用）、日记聚合数据、设置与养成、自定义图集。当前代码不保存对话正文、工具入参/输出或凭据。
- **用户注意力/展示面**：气泡、标题闪烁与设置页可被 Agent（`pet_say`）或本机数据驱动，属于展示注入面。

## 入口与不可信输入

- `/pet/*` HTTP 请求：路径、查询参数（`after`、`date`、`lang`、`id`）、请求头（`x-pet-label`、`if-none-match`）、POST body（图集）。来源是不可信的浏览器请求，即使已登录也要按边界校验。
- `session/event`：事件类型、session 标识、工具名、`turn/end` 的 reason、`session/disposed`；内容由 DSH/Agent 运行产生，不能假定为 HTML 安全或长度受控。
- `pet_say` 参数：`text` 与 `action` 来自模型/Agent；文本只展示，action 经客户端白名单动作表解析，未知 id 不触发动作。
- 本机数据文件：`pet-skins/index.json`、皮肤文件、日记 JSON 可被手改或损坏；`images/` 与素材源文件来自本机/外部生成流程。
- 浏览器本地数据：`localStorage` 中的设置/成长、用户粘贴的导入 JSON；可能被用户或其它同源脚本篡改。
- 环境变量：`DSH_HOME`、`DSH_PET_SKINS_DIR`、`DSH_PET_DIARY_DIR`、`DSH_PET_ASSETS_DIR` 由运维/本机用户设置，视为受信任配置。

## 信任边界

1. **DSH 页面的已认证会话 ↔ 插件 host 路由**：浏览器请求不可信，边界由 DSH 的 `connection` 服务（同源/登录校验）把守；插件不自行签发凭据。
2. **插件 host 进程 ↔ 本机文件系统**：进程可以读写配置目录；依赖路径白名单、文件名正则、体积上限与目录校验，不依赖请求方诚实。本机 OS 权限是最终边界。
3. **插件 host ↔ Agent/模型**：`session/event` 与 `pet_say` 文本不可信；进入浏览器后必须作为纯文本或经白名单映射处理，不能成为 HTML/脚本。
4. **开发与素材工具 ↔ 运行时**：`scripts/*.py`、`scripts/verify-ui.mjs`、`scripts/restart-verify.sh` 在开发机手动运行，可能访问外部平台、浏览器、systemd 或重启 DSH；它们不在插件的运行时信任边界内。

## 认证 / 授权假设

- 认证由 DSH 负责：≤0.3 走 `connection.requestRejection(req)`；0.4+ 走 `connection.isTrustedRequest(req)` + `connection:authentication.authenticate(req)`。插件通过 `ctx.get(..., false)` 懒读，服务缺失或抛错一律 403（fail-closed）。
- 插件**不做用户/会话级授权**：只要请求通过 DSH 认证，就能读取全机的 `/pet/activity`、`/pet/diary`、`/pet/skins`，并可上传/删除任意皮肤。多用户隔离依赖 DSH 部署模型（每人独立 host/数据目录）而非本插件。
- `pet_say` 的调用权由 DSH 的 `tools` 服务决定；插件不额外做权限校验。`pet_say` 文本不落盘。
- 本地文件由运行 DSH 的 OS 用户读写；若多个 OS 用户共享同一账号/目录，则不提供隔离。

## 特权操作与高风险组件

- **文件写**：`POST /pet/skins` 写图集与 `index.json`，`DELETE /pet/skins` 删除图集并重写索引；日记按天写文件。均做名称/格式/体积校验并使用唯一 `.tmp` + rename 原子写；图集索引的读改写额外用 `index.json.lock` 独占锁跨进程串行化（10 秒过期回收、2 秒等锁超时返回 503），避免并发上传丢条目。上传默认受数量/总大小配额（24 张 / 48 MiB）与按认证 peer（拿不到身份时按对端地址）每 60 秒 10 次的滑窗限流约束，超额返回 413、限流返回 429 + `Retry-After`；这些上限可用 `DSH_PET_MAX_SKINS`、`DSH_PET_MAX_TOTAL_BYTES`、`DSH_PET_UPLOAD_MAX`、`DSH_PET_UPLOAD_WINDOW_MS` 调整。删除仍无皮肤归属校验（已接受：单机共享 host 没有用户身份，删除是开放给已认证用户的管理操作）。
- **文件读**：`/pet/assets` 只读白名单素材；`/pet/skins` 及单文件路由只按校验过的 id/扩展名读取；`/pet/diary` 只读合法日期文件；`/pet/status` 读 `package.json`、`client.js` 字节数与 `client-src/characters.js` 文本。未发现运行时的任意路径读取。
- **命令执行/网络**：`lib/` 运行时不调用子进程、不发起网络请求；客户端只请求同源 `/pet/*`。素材生成/值守脚本、`verify-ui.mjs` 与 `restart-verify.sh` 属开发工具，可执行外部命令或访问外部服务。
- **DOM 注入面**：气泡与设置文字使用 `textContent`/React 文本节点；`innerHTML`/`dangerouslySetInnerHTML` 仅用于代码生成的角色/道具/装扮/预览标记（来源为本地源文件或经 host 校验的图集 URL），不拼接 `pet_say` 文本、工具名、label 或日记内容。`overlay.js` 的 `petEl({html})` 只能接本地静态 markup。
- **媒体/上传**：只接受 PNG/WebP 图集与 webp/png/webm 内置素材，不允许 SVG/HTML；图集只校验容器头和尺寸，不做完整解码/恶意负载扫描。浏览器解码器漏洞不属于本插件防护范围。
- **隐私面**：host 活动接口向已认证浏览器暴露最近会话 id、工具名、状态、上下文占用与上一轮统计；日记向已认证浏览器暴露聚合计数、工具名、sessionId 与时间；文件以明文存放，权限由 OS 决定，不提供加密或自动清理。

## 代码之外无法确认的假设

- DSH 的 `connection`/authentication 实现确实执行登录与同源校验，并会拒绝跨站/未认证请求；若 DSH 版本改变 API 名或语义，插件按 fail-closed 失效（403），但无法在本仓库内验证其实现。
- 部署环境是否把 DSH 暴露给多个互不信任的用户、是否使用统一宿主账号；`DSH_HOME` 与宠物目录的权限、备份与磁盘配额由部署方负责。
- 浏览器/操作系统与 Playwright 的图片、视频解码器安全性；CSP/反向代理的请求策略。
- 外部素材生成平台（即梦、可灵、TapNow 等）的账号、额度、登录态与内容许可。这些属于 `scripts/` 的手动流程，不在运行时边界内。

## 已知限制

- 单机共享 DSH host 时，没有按用户/会话的授权：活动与日记会跨用户可见，皮肤目录全局可写可删。即使 README 说明偏好按浏览器隔离，host 数据仍不是多租户隔离。**已接受**：个人自托管单机部署，多用户隔离依赖部署方为每人提供独立 host/数据目录。
- 图集上传的配额与限流是插件内的软约束，不是 OS 硬配额：限流计数只在当前 host 进程内存（多进程各自计数，重启清零），手工往图集目录塞文件或绕过 `/pet/skins` 的写入不计入 index 配额，删除无归属限制。**已接受**：默认值把单进程误操作/单客户端刷盘限制在 48 MiB 与 10 次/分钟量级，部署方可用 OS 磁盘配额与独立目录进一步约束。
- 日记按天无限累积，不自动归档/删除；有运行 host 的 OS 用户权限即可读取，无加密。日记中会出现 sessionId 与工具名，可能属于元数据敏感信息。**待产品决策**：是否设置保留上限并自动删除旧日记（会删历史数据，需先定策略）。
- 只校验图集容器尺寸，不验证像素内容；损坏图片会由浏览器处理，可能导致该角色渲染失败或控制台报错，但不作为安全边界。
- 依赖 DSH 的认证边界而不自带 CSRF 令牌/来源检查；若 DSH 的 `framed()` 语义改变或绕过，插件自身不会发现。`framed()` 的布尔判定已有单元测试（`test/auth-gate.test.mjs`），但真实 HTTP 403 与 DSH 服务集成仍需人工核对（见 docs/verify.md）。
- 本仓库不防御已取得本机 shell/DSH 进程权限的攻击者，也不防御符号链接替换等本机文件系统攻击（本机同名权限已可任意读写的场景）。**已接受**：威胁模型以 DSH 认证后的同机用户为边界，OS 权限与文件系统完整性由部署方负责。

## 更新触发条件

- 新增/修改 `/pet/*` 路由、鉴权逻辑、DSH 服务依赖或返回字段。
- 新增文件路径、上传格式、体积/数量限制、日记/图集字段或缓存位置。
- 新增 `pet_say` 等 Agent→UI 通道，或任何把外部/模型/用户文本写入 DOM 的路径。
- 引入子进程、网络请求、运行时依赖，或修改 `scripts/` 的权限/外部服务使用方式。
- 部署从个人自托管变为多人/公网共享，或 DSH 升级改变认证/事件接口时。
