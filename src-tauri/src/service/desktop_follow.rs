//! 桌面端随 CLI 切换：自动/半自动切换 CLI 后，把桌面端也切到同一账号。
//!
//! - 桌面端未运行：直接换快照，不会中断任何会话，无需提示；
//! - 桌面端运行中：切换要退出并重启桌面端、中断其中的 Claude Code 会话，所以先倒计时
//!   `FOLLOW_DELAY_MS`，同时发系统通知、弹出主窗口并显示横幅（可取消 / 立即执行），
//!   到点后由主循环 `run_due_desktop` 执行。
//!
//! 手动切换不走这里（卡片上有单独的「一起切换」按钮，点击前已确认）。

use super::desktop::{blocking, detect};
use super::Service;
use crate::desktop::process;
use crate::fsutil::now_ms;
use crate::state::{DesktopPending, SwitchRecord};

pub const FOLLOW_DELAY_MS: i64 = 30_000;
const FOLLOW_TRIGGER: &str = "桌面端 · 随 CLI 切换";

impl Service {
    /// CLI 已切到 `to` 后调用（调用方持有 `op` 锁）。失败只记日志与通知，不影响 CLI 切换结果。
    pub(super) async fn follow_desktop(&self, to: &str) {
        if !self.lock().desktop_will_follow(to) {
            return;
        }
        let Ok(paths) = detect() else { return };
        // 运行状态以实时检测为准；检测失败按「运行中」处理，宁可多一次倒计时也不在运行时改文件
        let running = blocking(process::is_running).await.unwrap_or_else(|e| {
            tracing::warn!("检测桌面端进程失败，按运行中处理: {e}");
            true
        });

        if !running {
            match self.swap_desktop_session(&paths, to) {
                Ok(from_label) => {
                    let mut g = self.lock();
                    let to_label = g.label_of(to);
                    g.push_history(SwitchRecord {
                        at: now_ms(),
                        from_label,
                        to_label: to_label.clone(),
                        trigger: format!("{FOLLOW_TRIGGER}（桌面端未运行）"),
                    });
                    drop(g);
                    tracing::info!(to = %to_label, "桌面端未运行，已直接换为目标账号快照");
                }
                Err(e) => {
                    tracing::warn!("桌面端随 CLI 切换失败: {e}");
                    self.notify("桌面端未能随 CLI 切换", &e.to_string());
                }
            }
            self.refresh_desktop().await;
            return;
        }

        let shown = {
            let mut g = self.lock();
            g.desktop_pending = Some(DesktopPending {
                to_id: to.to_string(),
                due_at: now_ms() + FOLLOW_DELAY_MS,
            });
            g.display(&g.label_of(to))
        };
        tracing::info!(to = %shown, "已排定桌面端切换，倒计时中");
        self.notify(
            &format!("⚠ {} 秒后切换 Claude 桌面端", FOLLOW_DELAY_MS / 1000),
            &format!(
                "将切换到 {shown}：桌面端会退出并重启，正在运行的 Claude Code 会话会中断。打开 Claude Auto 可取消。"
            ),
        );
        crate::tray::show_window(&self.app, crate::tray::MAIN);
        self.wake.notify_one();
    }

    /// 主循环调用：到点的桌面端切换在此执行。
    pub async fn run_due_desktop(&self) {
        let due = {
            let mut g = self.lock();
            match &g.desktop_pending {
                Some(p) if p.due_at <= now_ms() => g.desktop_pending.take(),
                _ => None,
            }
        };
        let Some(p) = due else { return };
        let _op = self.op.lock().await;
        // 倒计时期间用户可能已手动切过桌面端
        let already = detect()
            .ok()
            .and_then(|paths| self.desktop_account_id(&paths).ok().flatten())
            .as_deref()
            == Some(p.to_id.as_str());
        if !already {
            if let Err(e) = self.switch_desktop_locked(&p.to_id, FOLLOW_TRIGGER).await {
                tracing::warn!("桌面端随 CLI 切换失败: {e}");
                self.notify("桌面端切换失败", &e.to_string());
            }
        }
        self.emit();
    }

    pub fn desktop_pending_cancel(&self) {
        if self.lock().desktop_pending.take().is_some() {
            tracing::info!("已取消桌面端切换");
        }
        self.emit();
    }

    pub fn desktop_pending_now(&self) {
        if let Some(p) = self.lock().desktop_pending.as_mut() {
            p.due_at = now_ms();
        }
        self.wake.notify_one();
    }

    /// 距下一个到点的桌面端切换还有多久（主循环据此缩短等待）。
    pub fn desktop_due_in(&self) -> Option<std::time::Duration> {
        let due = self.lock().desktop_pending.as_ref()?.due_at;
        Some(std::time::Duration::from_millis(
            (due - now_ms()).max(0) as u64
        ))
    }
}
