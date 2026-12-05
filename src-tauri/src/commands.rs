//! 前端可调用的命令（薄层，业务在 service）。

use std::sync::Arc;

use tauri::{AppHandle, State};

use crate::error::AppResult;
use crate::service::Service;
use crate::settings::Settings;
use crate::state::Snapshot;

type Svc<'a> = State<'a, Arc<Service>>;

#[tauri::command]
pub fn get_snapshot(svc: Svc<'_>) -> Snapshot {
    svc.snapshot()
}

#[tauri::command]
pub fn refresh_now(svc: Svc<'_>) {
    svc.wake.notify_one();
}

#[tauri::command]
pub async fn switch_account(svc: Svc<'_>, id: String) -> AppResult<()> {
    svc.switch_to(&id).await
}

#[tauri::command]
pub async fn apply_pending(svc: Svc<'_>) -> AppResult<()> {
    svc.apply_pending().await
}

#[tauri::command]
pub fn dismiss_pending(svc: Svc<'_>) {
    svc.dismiss_pending();
}

#[tauri::command]
pub async fn import_current(svc: Svc<'_>) -> AppResult<String> {
    svc.import_current().await
}

/// 返回授权链接，前端展示供用户复制/打开
#[tauri::command]
pub fn start_login(svc: Svc<'_>) -> String {
    svc.login_start()
}

#[tauri::command]
pub async fn complete_login(svc: Svc<'_>, code: String) -> AppResult<String> {
    svc.login_complete(&code).await
}

#[tauri::command]
pub fn cancel_login(svc: Svc<'_>) {
    svc.login_cancel();
}

#[tauri::command]
pub async fn remove_account(svc: Svc<'_>, id: String) -> AppResult<()> {
    svc.remove(&id).await
}

#[tauri::command]
pub fn rename_account(svc: Svc<'_>, id: String, label: String) -> AppResult<()> {
    svc.rename(&id, &label)
}

#[tauri::command]
pub fn set_subscription_expiry(svc: Svc<'_>, id: String, at: Option<i64>) -> AppResult<()> {
    svc.set_subscription_expiry(&id, at)
}

#[tauri::command]
pub fn update_settings(svc: Svc<'_>, settings: Settings) -> AppResult<()> {
    svc.update_settings(settings)
}

#[tauri::command]
pub fn open_main(app: AppHandle) {
    crate::tray::show_window(&app, crate::tray::MAIN);
}

/// 保存桌面端当前登录态为对应账号的快照，返回账号名
#[tauri::command]
pub async fn desktop_capture(svc: Svc<'_>) -> AppResult<String> {
    svc.desktop_capture().await
}

#[tauri::command]
pub async fn desktop_switch(svc: Svc<'_>, id: String) -> AppResult<()> {
    svc.desktop_switch(&id).await
}

#[tauri::command]
pub async fn desktop_remove(svc: Svc<'_>, id: String) -> AppResult<()> {
    svc.desktop_remove(&id).await
}

#[tauri::command]
pub async fn desktop_launch(svc: Svc<'_>) -> AppResult<()> {
    svc.desktop_launch().await
}

/// 取消倒计时中的桌面端切换
#[tauri::command]
pub fn desktop_pending_cancel(svc: Svc<'_>) {
    svc.desktop_pending_cancel();
}

/// 立即执行倒计时中的桌面端切换
#[tauri::command]
pub fn desktop_pending_now(svc: Svc<'_>) {
    svc.desktop_pending_now();
}
