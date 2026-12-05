//! CLI → 账号库同步：确定 CLI 当前令牌属于哪个账号，并把 CLI 刷新后的令牌收回库里。
//!
//! 身份判定**不信任 `.claude.json` 的 `oauthAccount`**：它和 `.credentials.json` 是两个文件，
//! 切换后仍在运行的旧 CLI 进程可能把旧账号信息写回其中一个，导致「令牌属于 A、uuid 却是 B」。
//! 按 uuid 同步会把 A 的令牌写进 B 的条目，B 的真实令牌随之丢失。因此：
//! 1. refresh token 与库中唯一一个账号相同 → 就是它；
//! 2. 否则（CLI 刚刷新过令牌，或库已损坏）→ 用该令牌请求 profile，按返回的 accountUuid 认定；
//! 3. profile 请求失败 → 本轮不写库、不改激活账号，下轮重试。

use serde_json::Value;

use super::Service;
use crate::anthropic;
use crate::cli_files::{account, oauth};
use crate::error::{AppError, AppResult};

impl Service {
    /// 读取 CLI 当前凭据，确定激活账号，并把 CLI 刷新后的令牌同步回库。
    pub(super) async fn sync_from_cli(&self) -> AppResult<()> {
        let cli_account = self.paths.read_account()?;
        let Some(cli_oauth) = self.paths.read_oauth()? else {
            let mut g = self.lock();
            g.cli_logged_in = false;
            g.active_id = None;
            return Ok(());
        };
        self.lock().cli_logged_in = true;

        let id = match self.identify_cli(&cli_oauth).await {
            Ok(id) => id,
            Err(e) => {
                tracing::warn!("无法校验 CLI 当前账号，本轮跳过同步: {e}");
                return Ok(());
            }
        };

        let mut g = self.lock();
        g.active_id = id.clone();
        let Some(id) = id else { return Ok(()) };
        let acc = g.vault.get_mut(&id)?;
        let mut changed = false;
        if acc.oauth != cli_oauth {
            acc.oauth = cli_oauth;
            changed = true;
        }
        // oauthAccount 只在 uuid 一致时才同步，避免被写成别的账号的信息
        let mine = acc.oauth_account.as_ref().and_then(account::uuid);
        if let Some(cli_account) = cli_account {
            if mine.is_some()
                && account::uuid(&cli_account) == mine
                && acc.oauth_account.as_ref() != Some(&cli_account)
            {
                acc.oauth_account = Some(cli_account);
                changed = true;
            }
        }
        if changed {
            g.vault.save()?;
            tracing::info!("已同步 CLI 刷新后的凭据到账号库");
        }
        Ok(())
    }

    /// CLI 令牌对应的库中账号 id；None 表示 CLI 登录的是未纳管账号。
    async fn identify_cli(&self, cli_oauth: &Value) -> AppResult<Option<String>> {
        let rt = oauth::refresh_token(cli_oauth);
        {
            let g = self.lock();
            if let Some(rt) = rt {
                if let Some(acc) = g.vault.find_by_refresh_token(rt) {
                    return Ok(Some(acc.id.clone()));
                }
                if let Some((cached, id)) = &g.cli_identity {
                    if cached == rt {
                        return Ok(id.clone());
                    }
                }
            }
        }

        let token = oauth::access_token(cli_oauth)
            .ok_or_else(|| AppError::Auth("CLI 凭据缺少 accessToken".into()))?;
        let profile = self.client().fetch_profile(token).await?;
        let built = anthropic::build_account(&profile);
        let uuid = account::uuid(&built)
            .ok_or_else(|| AppError::Invalid("profile 缺少 account.uuid".into()))?;

        let mut g = self.lock();
        let id = g.vault.find_by_uuid(uuid).map(|a| a.id.clone());
        tracing::info!(managed = id.is_some(), "已通过 profile 校验 CLI 当前账号");
        if let Some(rt) = rt {
            g.cli_identity = Some((rt.to_string(), id.clone()));
        }
        Ok(id)
    }
}
