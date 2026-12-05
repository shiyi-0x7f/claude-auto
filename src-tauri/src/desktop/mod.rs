//! Claude 桌面端（Electron）登录态：数据目录定位、当前账号识别、快照存储与进程控制。
//!
//! 桌面端的登录态由三部分组成，都在其用户数据目录下：
//! - `Network/Cookies`：claude.ai 会话 Cookie（SQLite，值经 `Local State` 中的密钥加密）
//! - `config.json` 的 `oauth:tokenCacheV2` / `oauth:tokenCache`：加密的 OAuth 令牌缓存
//! - `config.json` 的 `lastKnownAccountUuid`：明文账号 uuid，用于识别当前账号
//!
//! 加密密钥（`Local State` → `os_crypt.encrypted_key`）属于数据目录本身、不随账号变化，
//! 所以同一数据目录下的快照可以互相替换；密钥变了（重置应用数据）快照即失效。
//! 这些都是桌面端的内部实现，随版本升级可能失效。

pub mod process;
pub mod sessions;
pub mod store;

use std::path::{Path, PathBuf};

use sha2::{Digest, Sha256};

use crate::error::AppResult;
use crate::fsutil::read_json_object;

pub const COOKIES: &str = "Cookies";
pub const COOKIES_JOURNAL: &str = "Cookies-journal";
/// `config.json` 中随账号切换的键
pub const SESSION_KEYS: [&str; 3] = [
    "oauth:tokenCacheV2",
    "oauth:tokenCache",
    "lastKnownAccountUuid",
];
const ACCOUNT_KEY: &str = "lastKnownAccountUuid";

#[derive(Debug, Clone, PartialEq)]
pub struct DesktopPaths {
    pub data_dir: PathBuf,
}

impl DesktopPaths {
    pub fn config(&self) -> PathBuf {
        self.data_dir.join("config.json")
    }

    pub fn network(&self) -> PathBuf {
        self.data_dir.join("Network")
    }

    fn local_state(&self) -> PathBuf {
        self.data_dir.join("Local State")
    }

    /// 定位桌面端数据目录（仅 Windows）。按新旧版本依次查找：
    /// 1. `%LOCALAPPDATA%\Claude-Data\claude_*`（新版 MSIX，取 config.json 最新的一个）
    /// 2. `%LOCALAPPDATA%\Packages\Claude_*\LocalCache\Roaming\Claude`（旧版 MSIX 虚拟化目录）
    /// 3. `%APPDATA%\Claude`（非 MSIX 安装）
    ///
    /// 2、3 要求存在非空 Cookies，排除新版迁移后留下的旧目录。
    pub fn detect(local_app_data: &Path, app_data: &Path) -> Option<Self> {
        let newest = |dirs: Vec<PathBuf>, need_cookies: bool| {
            dirs.into_iter()
                .filter(|d| {
                    d.join("config.json").is_file()
                        && (!need_cookies || file_len(&d.join("Network").join(COOKIES)) > 0)
                })
                .max_by_key(|d| modified(&d.join("config.json")))
        };
        let new_style = subdirs(&local_app_data.join("Claude-Data"), "claude_");
        let msix = subdirs(&local_app_data.join("Packages"), "Claude_")
            .into_iter()
            .map(|p| p.join("LocalCache").join("Roaming").join("Claude"))
            .collect();
        newest(new_style, false)
            .or_else(|| newest(msix, true))
            .or_else(|| newest(vec![app_data.join("Claude")], true))
            .map(|data_dir| Self { data_dir })
    }

    /// 从环境变量定位；非 Windows 平台桌面端不受支持，返回 None。
    pub fn from_env() -> Option<Self> {
        if !cfg!(windows) {
            return None;
        }
        let local = std::env::var_os("LOCALAPPDATA")?;
        let roaming = std::env::var_os("APPDATA")?;
        Self::detect(Path::new(&local), Path::new(&roaming))
    }

    /// 桌面端当前登录账号的 uuid（未登录或无法读取时为 None）。
    pub fn current_account_uuid(&self) -> AppResult<Option<String>> {
        let cfg = read_json_object(&self.config())?;
        Ok(cfg
            .get(ACCOUNT_KEY)
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .map(String::from))
    }

    /// 加密密钥指纹：快照只能还原到密钥相同的数据目录。
    pub fn key_fingerprint(&self) -> AppResult<Option<String>> {
        let ls = read_json_object(&self.local_state())?;
        Ok(ls
            .get("os_crypt")
            .and_then(|o| o.get("encrypted_key"))
            .and_then(|k| k.as_str())
            .map(|k| hex12(&Sha256::digest(k.as_bytes()))))
    }
}

fn hex12(bytes: &[u8]) -> String {
    bytes.iter().take(6).map(|b| format!("{b:02x}")).collect()
}

fn subdirs(parent: &Path, prefix: &str) -> Vec<PathBuf> {
    let Ok(rd) = std::fs::read_dir(parent) else {
        return Vec::new();
    };
    rd.flatten()
        .filter(|e| e.file_name().to_string_lossy().starts_with(prefix))
        .map(|e| e.path())
        .filter(|p| p.is_dir())
        .collect()
}

fn file_len(p: &Path) -> u64 {
    std::fs::metadata(p).map(|m| m.len()).unwrap_or(0)
}

fn modified(p: &Path) -> Option<std::time::SystemTime> {
    std::fs::metadata(p).and_then(|m| m.modified()).ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn make(dir: &Path, cookies: &[u8]) {
        fs::create_dir_all(dir.join("Network")).unwrap();
        fs::write(dir.join("config.json"), r#"{"lastKnownAccountUuid":"u1"}"#).unwrap();
        fs::write(dir.join("Network").join(COOKIES), cookies).unwrap();
    }

    #[test]
    fn prefers_new_style_data_dir() {
        let t = tempfile::tempdir().unwrap();
        let (local, roaming) = (t.path().join("local"), t.path().join("roaming"));
        let new_dir = local.join("Claude-Data").join("claude_abc");
        make(&new_dir, b"");
        make(&roaming.join("Claude"), b"x");
        let p = DesktopPaths::detect(&local, &roaming).unwrap();
        assert_eq!(p.data_dir, new_dir);
        assert_eq!(p.current_account_uuid().unwrap().as_deref(), Some("u1"));
    }

    #[test]
    fn skips_legacy_dirs_without_cookies() {
        let t = tempfile::tempdir().unwrap();
        let (local, roaming) = (t.path().join("local"), t.path().join("roaming"));
        let msix = local
            .join("Packages")
            .join("Claude_abc")
            .join("LocalCache")
            .join("Roaming")
            .join("Claude");
        make(&msix, b"");
        assert!(DesktopPaths::detect(&local, &roaming).is_none());
        make(&roaming.join("Claude"), b"x");
        assert_eq!(
            DesktopPaths::detect(&local, &roaming).unwrap().data_dir,
            roaming.join("Claude")
        );
    }

    #[test]
    fn fingerprint_tracks_encrypted_key() {
        let t = tempfile::tempdir().unwrap();
        let p = DesktopPaths {
            data_dir: t.path().to_path_buf(),
        };
        assert_eq!(p.key_fingerprint().unwrap(), None);
        fs::write(
            t.path().join("Local State"),
            r#"{"os_crypt":{"encrypted_key":"k1"}}"#,
        )
        .unwrap();
        let a = p.key_fingerprint().unwrap().unwrap();
        fs::write(
            t.path().join("Local State"),
            r#"{"os_crypt":{"encrypted_key":"k2"}}"#,
        )
        .unwrap();
        assert_ne!(Some(a.clone()), p.key_fingerprint().unwrap());
        assert_eq!(a.len(), 12);
    }
}
