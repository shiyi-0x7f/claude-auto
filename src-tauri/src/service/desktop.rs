//! 桌面端登录态切换编排：退出桌面端 → 收回当前账号快照 → 还原目标快照 → 重新启动。
//!
//! 桌面端切换只由用户手动触发，不参与自动切换：退出桌面端会中断其中正在运行的
//! Claude Code 会话。

use super::Service;
use crate::desktop::{process, sessions, DesktopPaths};
use crate::error::{AppError, AppResult};
use crate::fsutil::now_ms;
use crate::state::SwitchRecord;

pub(super) async fn blocking<T: Send + 'static>(f: fn() -> AppResult<T>) -> AppResult<T> {
    tokio::task::spawn_blocking(f)
        .await
        .map_err(|e| AppError::Invalid(format!("后台任务异常: {e}")))?
}

/// 把其他账号的 Code 会话带到刚还原的账号下。失败只记日志，不影响切换本身。
fn carry_sessions(paths: &DesktopPaths) {
    let result = paths.current_account_uuid().and_then(|uuid| match uuid {
        Some(uuid) => sessions::carry(paths, &uuid),
        None => Ok(0),
    });
    match result {
        Ok(0) => {}
        Ok(n) => tracing::info!(count = n, "已把桌面端会话带到目标账号"),
        Err(e) => tracing::warn!("携带桌面端会话失败: {e}"),
    }
}

pub(super) fn detect() -> AppResult<DesktopPaths> {
    DesktopPaths::from_env()
        .ok_or_else(|| AppError::NotFound("Claude 桌面端数据目录（目前仅支持 Windows）".into()))
}

impl Service {
    /// 刷新桌面端状态（数据目录、是否运行、当前账号）。失败只记日志。
    pub(super) async fn refresh_desktop(&self) {
        let paths = DesktopPaths::from_env();
        let (mut running, mut uuid, mut key) = (false, None, None);
        if let Some(p) = &paths {
            running = blocking(process::is_running).await.unwrap_or_else(|e| {
                tracing::warn!("检测桌面端进程失败: {e}");
                false
            });
            uuid = p.current_account_uuid().unwrap_or_else(|e| {
                tracing::warn!("读取桌面端当前账号失败: {e}");
                None
            });
            key = p.key_fingerprint().ok().flatten();
        }
        let mut g = self.lock();
        g.desktop.paths = paths;
        g.desktop.running = running;
        g.desktop.account_uuid = uuid;
        g.desktop.key = key;
    }

    /// 桌面端当前登录账号在库中的 id。
    pub(super) fn desktop_account_id(&self, paths: &DesktopPaths) -> AppResult<Option<String>> {
        let Some(uuid) = paths.current_account_uuid()? else {
            return Ok(None);
        };
        Ok(self.lock().vault.find_by_uuid(&uuid).map(|a| a.id.clone()))
    }

    /// 把桌面端当前登录态保存为对应账号的快照，返回账号名。需要临时退出桌面端。
    pub async fn desktop_capture(&self) -> AppResult<String> {
        let _op = self.op.lock().await;
        let paths = detect()?;
        if paths.current_account_uuid()?.is_none() {
            return Err(AppError::Invalid("桌面端当前未登录".into()));
        }
        if self.desktop_account_id(&paths)?.is_none() {
            return Err(AppError::Invalid(
                "桌面端当前登录的账号不在账号库中，请先在「CLI 凭据」中添加该账号".into(),
            ));
        }
        let was_running = blocking(process::quit).await?;
        // 退出后桌面端可能刚落盘新状态，重新识别一次
        let result = self.desktop_account_id(&paths).and_then(|id| {
            let id = id.ok_or_else(|| AppError::Invalid("桌面端退出后账号发生变化".into()))?;
            let mut g = self.lock();
            g.desktop.store.save(&id, &paths, now_ms())?;
            Ok(g.label_of(&id))
        });
        if was_running {
            if let Err(e) = blocking(process::launch).await {
                tracing::warn!("重新启动桌面端失败: {e}");
            }
        }
        if let Ok(label) = &result {
            tracing::info!(account = %label, "已保存桌面端登录快照");
        }
        self.refresh_desktop().await;
        self.emit();
        result
    }

    pub async fn desktop_switch(&self, to: &str) -> AppResult<()> {
        let _op = self.op.lock().await;
        self.switch_desktop_locked(to, "桌面端 · 手动切换").await
    }

    /// 退出桌面端 → 换快照 → 重启。调用方须持有 `op` 锁。
    pub(super) async fn switch_desktop_locked(&self, to: &str, trigger: &str) -> AppResult<()> {
        let paths = detect()?;
        let to_label = {
            let g = self.lock();
            if !g.desktop.store.usable(to, &paths) {
                return Err(AppError::Invalid(
                    "该账号没有可用的桌面端登录快照，请先在桌面端登录该账号并保存".into(),
                ));
            }
            g.label_of(to)
        };
        if self.desktop_account_id(&paths)?.as_deref() == Some(to) {
            return Err(AppError::Invalid("桌面端已是该账号".into()));
        }

        blocking(process::quit).await?;
        let result = self.swap_desktop_session(&paths, to);
        let launched = blocking(process::launch).await;
        let from_label = match result {
            Ok(from) => from,
            Err(e) => {
                self.refresh_desktop().await;
                self.emit();
                return Err(e);
            }
        };
        if let Err(e) = launched {
            tracing::warn!("切换后启动桌面端失败: {e}");
        }

        {
            let mut g = self.lock();
            g.push_history(SwitchRecord {
                at: now_ms(),
                from_label,
                to_label: to_label.clone(),
                trigger: trigger.into(),
            });
        }
        tracing::info!(to = %to_label, "已切换桌面端账号");
        self.refresh_desktop().await;
        self.emit();
        Ok(())
    }

    /// 桌面端已退出时：先收回当前账号的最新登录态（令牌会轮换），再还原目标快照。
    /// 返回原账号名（未纳管时为 None）。
    pub(super) fn swap_desktop_session(
        &self,
        paths: &DesktopPaths,
        to: &str,
    ) -> AppResult<Option<String>> {
        let from = self.desktop_account_id(paths)?;
        let mut g = self.lock();
        if let Some(from) = from.as_deref().filter(|f| *f != to) {
            g.desktop.store.save(from, paths, now_ms())?;
        }
        g.desktop.store.restore(to, paths)?;
        carry_sessions(paths);
        Ok(from.map(|id| g.label_of(&id)))
    }

    pub async fn desktop_remove(&self, id: &str) -> AppResult<()> {
        let _op = self.op.lock().await;
        self.lock().desktop.store.remove(id)?;
        self.emit();
        Ok(())
    }

    pub async fn desktop_launch(&self) -> AppResult<()> {
        detect()?;
        blocking(process::launch).await?;
        self.refresh_desktop().await;
        self.emit();
        Ok(())
    }
}
