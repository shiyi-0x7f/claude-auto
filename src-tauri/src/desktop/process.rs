//! 桌面端进程控制（仅 Windows，经 PowerShell 完成，不引入额外依赖）。
//!
//! 只按可执行文件路径匹配桌面端自身的 `Claude.exe`（MSIX 的 WindowsApps 目录或旧版
//! AnthropicClaude 目录），不会误伤同名的 Claude Code CLI 进程（`claude.exe`）。
//! 这些函数都是阻塞的，调用方应放到 `spawn_blocking` 里。

use crate::error::{AppError, AppResult};

const FILTER: &str = r"Get-Process -Name claude -ErrorAction SilentlyContinue | Where-Object { $_.Path -match '\\WindowsApps\\Claude_[^\\]+\\app\\Claude\.exe$' -or $_.Path -match '\\AnthropicClaude\\(app-[^\\]+\\)?claude\.exe$' }";

/// 先请求关闭主窗口，给桌面端落盘的机会；等待后仍在运行则强制结束。
const QUIT: &str = r"
$p = @(FILTER)
if ($p.Count -eq 0) { 'none'; exit }
$p | ForEach-Object { [void]$_.CloseMainWindow() }
$deadline = (Get-Date).AddSeconds(5)
while ((Get-Date) -lt $deadline -and @(FILTER).Count -gt 0) { Start-Sleep -Milliseconds 300 }
$left = @(FILTER)
if ($left.Count -gt 0) { $left | Stop-Process -Force; Start-Sleep -Milliseconds 1000 }
if (@(FILTER).Count -gt 0) { throw '桌面端进程仍在运行' }
'quit'
";

const LAUNCH: &str = r#"
$id = (Get-StartApps | Where-Object { $_.AppID -match '^Claude_[a-z0-9]+!Claude$' } | Select-Object -First 1).AppID
if ($id) { Start-Process explorer.exe "shell:AppsFolder\$id"; exit }
$exe = Join-Path $env:LOCALAPPDATA 'AnthropicClaude\claude.exe'
if (Test-Path $exe) { Start-Process $exe; exit }
throw '未找到已安装的 Claude 桌面端'
"#;

pub fn is_running() -> AppResult<bool> {
    let out = run_ps(&format!("@({FILTER}).Count"))?;
    Ok(out.trim().parse::<u32>().unwrap_or(0) > 0)
}

/// 退出桌面端，返回调用前它是否在运行。
pub fn quit() -> AppResult<bool> {
    let out = run_ps(&QUIT.replace("FILTER", FILTER))?;
    Ok(out.trim() == "quit")
}

pub fn launch() -> AppResult<()> {
    run_ps(LAUNCH).map(|_| ())
}

#[cfg(windows)]
fn run_ps(script: &str) -> AppResult<String> {
    use base64::Engine;
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let full = format!(
        "$ErrorActionPreference='Stop'; [Console]::OutputEncoding=[Text.Encoding]::UTF8; {script}"
    );
    // -EncodedCommand（UTF-16LE + base64）避开命令行引号转义问题
    let utf16: Vec<u8> = full.encode_utf16().flat_map(u16::to_le_bytes).collect();
    let encoded = base64::engine::general_purpose::STANDARD.encode(utf16);
    let out = std::process::Command::new("powershell.exe")
        .args(["-NoProfile", "-NonInteractive", "-EncodedCommand", &encoded])
        .creation_flags(CREATE_NO_WINDOW)
        .output()?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr);
        return Err(AppError::Invalid(format!(
            "桌面端进程操作失败: {}",
            err.trim()
        )));
    }
    Ok(String::from_utf8_lossy(&out.stdout).into_owned())
}

#[cfg(not(windows))]
fn run_ps(_script: &str) -> AppResult<String> {
    Err(AppError::Invalid("桌面端管理目前仅支持 Windows".into()))
}
