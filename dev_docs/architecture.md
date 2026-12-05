# 架构说明

## 总览

```
前端（React）                         Rust（Tauri）
 widget 挂件 ─┐                        commands.rs  ── 薄命令层
 settings 设置 ┴─ invoke / "snapshot" ─▶ service.rs   ── 编排：同步 → 轮询 → 评估 → 切换
                                             ├─ service/cli_sync.rs  CLI 身份校验与令牌回收
                                             ├─ service/desktop.rs   桌面端登录态切换编排
                                             ├─ desktop/        桌面端：数据目录 / 快照存储 / 进程控制
                    事件推送                 ├─ policy.rs     纯函数：耗尽判定 / 目标挑选
                                             ├─ anthropic.rs  HTTP：额度 / 刷新 / 换码 / profile
                                             ├─ login.rs      PKCE 授权链接 + 换码
                                             ├─ cli_files.rs  读写 CLI 的 .credentials.json / .claude.json
                                             ├─ vault.rs      账号库 accounts.json
                                             ├─ settings.rs   设置 settings.json
                                             ├─ proxy.rs      代理解析（CLI settings.json / 自定义 / 直连）
                                             ├─ privacy.rs    系统级文本打码
                                             ├─ state.rs      运行时状态 + 快照 DTO
                                             └─ tray.rs       托盘与窗口显隐
```

前端只通过 `get_snapshot` 拉首帧，之后都订阅后端推送的 `snapshot` 事件；所有改动走命令，命令完成后后端推送新快照。

## 令牌所有权（核心约束）

Claude 的 refresh token 是**轮换式**的：用一次就发新的，旧的作废。两个进程各自刷新同一账号会互相把对方踢下线，所以：

- **激活账号**（当前写在 CLI `.credentials.json` 里的）的令牌归 **CLI** 所有：本工具只读不刷新；每次轮询/切换前把 CLI 刷新后的令牌同步回账号库（`service::sync_from_cli`）。
- **非激活账号**的令牌归**本工具**所有：剩余有效期 < 10 分钟时由本工具刷新并落库（`service::ensure_fresh`）。
- 切换时先同步收回旧账号令牌，再写入新账号的 `claudeAiOauth` 和 `oauthAccount`。写入用「临时文件 + rename」的原子写，并保留文件中其他键（如 `mcpOAuth`）。CLI 会检测凭据文件 mtime 变化并重新加载，正在运行的会话也会切过去。

账号识别（`service/cli_sync.rs`）：**以令牌为准，不信任 `.claude.json`**。两个文件可能被切换后仍在运行的旧 CLI 进程写成不同账号（令牌属于 A、`oauthAccount` 却是 B），曾导致 A 的令牌覆盖 B 的条目。

1. CLI 令牌每变化一次，就用它请求 profile，按 `account.uuid` 匹配库中账号（结果按 refresh token 缓存，账号库增删时清空）。不凭「库里哪个条目持有同一令牌」判定：库中残留的错写条目会让令牌匹配认错；
2. profile 失败 → 本轮不写库、不改激活账号。`oauthAccount` 仅在 uuid 一致时同步；
3. 护栏：轮询时，与 CLI 当前 refresh token 相同的令牌一律视为 CLI 所有，不由本工具刷新——即使激活账号判错，也不会轮换掉 CLI 正在用的令牌。

「导入当前账号」同样用 profile 生成 `oauthAccount`。若库中非激活账号与他人持有相同 refresh token（历史错写所致），轮询不查询、不刷新它，直接标记需重新登录。

## 切换策略（policy.rs）

- 触发：激活账号的 5h 或周窗口已用 ≥ 各自阈值；两者都满时报告周限额（恢复更慢）。
- 选目标：排除任一窗口达阈值、额度未知、查询报错或需重新登录的账号，再按 (5h 已用, 周已用) 升序取最小。
- 已过 `resets_at` 的窗口视为已用 0，被切走的账号到点自动恢复为候选。
- 半自动：生成建议 + 系统通知（同一建议只通知一次），用户在挂件 / 托盘 / 设置页确认；全自动：直接切换并通知。

## 锁约定（service.rs）

- `op`（tokio Mutex）串行化所有改动类操作：轮询、切换、导入、登录入库。网络请求期间持有它。
- `inner`（std Mutex）只做短暂的内存读写，不跨 await，前端读快照不会被网络阻塞。
- `net`：HTTP 客户端与生效代理，代理设置变更时先构建新客户端，成功后才落盘并替换。

## 外部接口

均为 Claude Code CLI 内部使用的非公开接口，**逆向自 CLI 2.1.304，2026-10-20 实测可用**。CLI 升级后若失效，先在新版 CLI 二进制里搜索以下常量核对。

| 用途     | 方法 / 地址                                       | 说明                                                                                                                                                      |
| -------- | ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 额度     | `GET https://api.anthropic.com/api/oauth/usage`   | 头：`Authorization: Bearer <access>`、`anthropic-beta: oauth-2025-04-20`；取 `five_hour` / `seven_day` 的 `utilization`（0~100）与 `resets_at`（RFC3339） |
| 账号信息 | `GET https://api.anthropic.com/api/oauth/profile` | 同上；`account.{uuid,email,…}`、`organization.{uuid,organization_type,rate_limit_tier,…}`                                                                 |
| 令牌     | `POST https://platform.claude.com/v1/oauth/token` | JSON；刷新：`grant_type=refresh_token`；换码：`grant_type=authorization_code` + `code_verifier` + `state` + `redirect_uri`                                |
| 授权页   | `https://claude.com/cai/oauth/authorize`          | PKCE S256；`code=true`；`redirect_uri=https://platform.claude.com/oauth/code/callback`（回调页显示 `code#state` 供手动粘贴）                              |

- `client_id`：`9d1c250a-e61b-44d9-88ed-5944d1962f5e`
- 作用域：`org:create_api_key user:profile user:inference user:sessions:claude_code user:mcp_servers user:file_upload user:plugins`
- 直连在部分网络环境会被拒（403 `Request not allowed`），需走代理。

## 本地文件格式

- CLI `.credentials.json` → `claudeAiOauth`：`accessToken` / `refreshToken` / `expiresAt`（毫秒）/ `scopes` / `subscriptionType` / `rateLimitTier`。账号库保存其**原样副本**，避免 CLI 新增字段被丢弃。
- CLI `.claude.json` → `oauthAccount`：`accountUuid` / `emailAddress` / `organizationUuid` / …。界面登录时由 profile 映射生成（`anthropic::build_account`）。
- 配置目录：设置了 `CLAUDE_CONFIG_DIR` 时两个文件都在该目录下；否则凭据在 `~/.claude/`，`.claude.json` 在用户主目录。

## 到期管理（expiry.rs / alerts.rs）

- **登录有效期**：access token 约 8 小时，自动刷新；refresh token 有效期由令牌响应的 `refresh_token_expires_in` 给出（实测约 4 周），记为 `claudeAiOauth.refreshTokenExpiresAt`（与 CLI 字段名一致）。过期后只能重新登录。每次刷新服务端都会下发新的有效期，正常使用中应持续顺延（尚未观察到实际顺延，待验证）。
- **订阅续费日**：CLI 与 profile 均无续费周期接口（只有 `subscription_created_at`；苹果内购由 App Store 管理）。采用「`Account.subscription_expires_override` 手动值优先，否则按订阅开始日加整月推算」。推算总是从开始日加 n 个月，避免月末日期漂移。
- **提醒**：轮询后 `alerts::check` 收集「登录剩 < 7 天 / 已过期」与「订阅剩 < 3 天」，按（账号, 到期时间）去重后发系统通知；挂件气泡与队伍栏 `!` 同步提示。

## 隐私模式

- 挂件：只显示账号名前两个字（`shortLabel`）。
- 设置页：`Masked` 组件渲染马赛克色块，DOM 中不含真实文字；点击后临时显示 6 秒。
- 托盘提示 / 系统通知：`privacy::mask`，保留前两个字加 `***`。
- 日志不受隐私模式影响（仅本地），但从不记录令牌与代理凭据（`proxy::redact`）。

## 桌面端登录态（desktop/ · service/desktop.rs）

Claude 桌面端（Electron）不读 CLI 凭据，有自己的登录态。数据目录按顺序查找：`%LOCALAPPDATA%\Claude-Data\claude_*`（新版 MSIX）→ `%LOCALAPPDATA%\Packages\Claude_*\LocalCache\Roaming\Claude`（旧版 MSIX）→ `%APPDATA%\Claude`，后两者要求 Cookies 非空。登录态由三部分组成：

| 内容                          | 位置                                                        |
| ----------------------------- | ----------------------------------------------------------- |
| claude.ai 会话 Cookie（加密） | `Network/Cookies`（及 `Cookies-journal`）                   |
| OAuth 令牌缓存（加密）        | `config.json` 的 `oauth:tokenCacheV2` / `oauth:tokenCache`  |
| 当前账号（明文）              | `config.json` 的 `lastKnownAccountUuid`，按 uuid 对应账号库 |

加密密钥在 `Local State` 的 `os_crypt.encrypted_key`，属于数据目录、不随账号变化，所以同目录下的快照可互换；快照记录密钥指纹，桌面端重置数据后快照标记为失效。

- **快照**：`<应用数据>/desktop/<账号 id>/`（`Cookies` + `meta.json`）。保存时要求桌面端当前账号已在账号库中。
- **切换**：退出桌面端 → 把当前账号的最新登录态存回快照（令牌会轮换）→ 还原目标快照 → 启动桌面端。只能手动触发，不参与自动切换，因为退出桌面端会中断其中的 Claude Code 会话。
- **会话携带**（`desktop/sessions.rs`）：桌面端把 Code 会话元数据按 `claude-code-sessions/<账号 uuid>/<组织 uuid>/local_<id>.json` 分账号存放（对话正文在 CLI 的 `~/.claude/projects`，各账号共用），换账号后列表会变空。还原快照后汇总所有账号目录的会话，同一会话取 `lastActivityAt` 最新的一份写入目标账号的各组织目录；有 `deleted_<id>` 墓碑的不带入，目标已有文件不删除。目标账号尚无组织目录时跳过；失败只记日志、不影响切换。
- **进程控制**（`desktop/process.rs`）：经 PowerShell（`-EncodedCommand`）按路径只匹配桌面端自身的 `Claude.exe`，不碰同名的 CLI 进程；先 `CloseMainWindow` 等 5 秒，仍在运行则强制结束；启动走 `shell:AppsFolder\<AUMID>`。
- **与 CLI 联动**（`service/desktop_follow.rs`，设置项 `desktopFollow`，默认开）：自动 / 半自动（确认后）切换 CLI 后，若目标账号有可用快照且桌面端不是该账号，桌面端随之切换。桌面端未运行 → 直接换快照；运行中 → 排定 30 秒倒计时（系统通知 + 弹出主窗口 + 醒目横幅，可取消 / 立即执行），主循环到点执行。手动切换不走联动：账号卡片的凭据区 CLI / 桌面端各有「切换」，两端都可切时底部有「两端都切换」（确认后前端串联两个命令）。
- 轮询时顺带刷新桌面端状态（是否运行、当前账号）。这些都依赖桌面端内部实现，随版本升级可能失效。

## 已知限制

- 账号库令牌明文存储（与 CLI 自身做法一致），依赖用户目录权限保护。
- macOS 凭据在钥匙串中，未适配。
- `service.rs` 约 480 行，CLI 同步与桌面端已拆为子模块；后续可再按「切换」「登录与账号管理」拆分。
- 桌面端管理仅支持 Windows；强制结束桌面端时，最近约 30 秒内未落盘的 Cookie 变更可能丢失。
