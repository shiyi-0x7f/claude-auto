//! 桌面端登录态快照：`<应用数据>/desktop/<账号 id>/` 下存 Cookies 副本与 `meta.json`。
//!
//! 只能在桌面端未运行时保存/还原（运行中 Cookies 被占用且可能未落盘）。

use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use super::{DesktopPaths, COOKIES, COOKIES_JOURNAL, SESSION_KEYS};
use crate::error::{AppError, AppResult};
use crate::fsutil::{read_json_object, write_atomic, write_json_atomic};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SnapshotMeta {
    pub account_uuid: String,
    pub captured_at: i64,
    /// 保存时数据目录的密钥指纹，不一致说明桌面端重置过数据，快照已不可用
    pub key_fingerprint: Option<String>,
    /// `config.json` 中 SESSION_KEYS 的原值（缺失的键不记录）
    pub config: Map<String, Value>,
}

pub struct SnapshotStore {
    root: PathBuf,
    pub metas: HashMap<String, SnapshotMeta>,
}

impl SnapshotStore {
    pub fn load(app_data: &Path) -> Self {
        let root = app_data.join("desktop");
        let mut metas = HashMap::new();
        if let Ok(rd) = fs::read_dir(&root) {
            for e in rd.flatten() {
                let id = e.file_name().to_string_lossy().into_owned();
                match fs::read(e.path().join("meta.json"))
                    .map_err(AppError::from)
                    .and_then(|b| Ok(serde_json::from_slice::<SnapshotMeta>(&b)?))
                {
                    Ok(m) => {
                        metas.insert(id, m);
                    }
                    Err(err) => tracing::warn!(account = %id, "跳过无法读取的桌面端快照: {err}"),
                }
            }
        }
        Self { root, metas }
    }

    fn dir(&self, id: &str) -> PathBuf {
        self.root.join(id)
    }

    /// 把桌面端当前登录态存为账号 `id` 的快照（覆盖旧快照）。
    pub fn save(&mut self, id: &str, paths: &DesktopPaths, now: i64) -> AppResult<()> {
        let account_uuid = paths
            .current_account_uuid()?
            .ok_or_else(|| AppError::Invalid("桌面端当前未登录".into()))?;
        let cookies = paths.network().join(COOKIES);
        if !cookies.is_file() {
            return Err(AppError::NotFound(format!(
                "桌面端 Cookies：{}",
                cookies.display()
            )));
        }
        let cfg = read_json_object(&paths.config())?;
        let config = SESSION_KEYS
            .iter()
            .filter_map(|k| cfg.get(*k).map(|v| (k.to_string(), v.clone())))
            .collect();

        let dir = self.dir(id);
        fs::create_dir_all(&dir)?;
        write_atomic(&dir.join(COOKIES), &fs::read(&cookies)?)?;
        copy_optional(
            &paths.network().join(COOKIES_JOURNAL),
            &dir.join(COOKIES_JOURNAL),
        )?;
        let meta = SnapshotMeta {
            account_uuid,
            captured_at: now,
            key_fingerprint: paths.key_fingerprint()?,
            config,
        };
        write_json_atomic(&dir.join("meta.json"), &serde_json::to_value(&meta)?)?;
        self.metas.insert(id.to_string(), meta);
        Ok(())
    }

    /// 快照能否还原到当前数据目录。
    pub fn usable(&self, id: &str, paths: &DesktopPaths) -> bool {
        self.metas
            .get(id)
            .is_some_and(|m| m.key_fingerprint == paths.key_fingerprint().ok().flatten())
    }

    /// 用账号 `id` 的快照覆盖桌面端登录态。
    pub fn restore(&self, id: &str, paths: &DesktopPaths) -> AppResult<()> {
        let meta = self
            .metas
            .get(id)
            .ok_or_else(|| AppError::NotFound("该账号没有桌面端登录快照".into()))?;
        if !self.usable(id, paths) {
            return Err(AppError::Invalid(
                "桌面端数据已重置，该快照不可用，请重新登录后保存".into(),
            ));
        }
        let dir = self.dir(id);
        let net = paths.network();
        write_atomic(&net.join(COOKIES), &fs::read(dir.join(COOKIES))?)?;
        // 日志文件须与数据库成对：快照没有就删掉现有的，避免把别的账号的回滚日志套上来
        let journal = net.join(COOKIES_JOURNAL);
        if dir.join(COOKIES_JOURNAL).is_file() {
            fs::copy(dir.join(COOKIES_JOURNAL), &journal)?;
        } else if journal.exists() {
            fs::remove_file(&journal)?;
        }

        let mut cfg = read_json_object(&paths.config())?;
        for k in SESSION_KEYS {
            match meta.config.get(k) {
                Some(v) => {
                    cfg.insert(k.to_string(), v.clone());
                }
                None => {
                    cfg.shift_remove(k);
                }
            }
        }
        write_json_atomic(&paths.config(), &Value::Object(cfg))
    }

    pub fn remove(&mut self, id: &str) -> AppResult<()> {
        self.metas.remove(id);
        match fs::remove_dir_all(self.dir(id)) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.into()),
            _ => Ok(()),
        }
    }
}

fn copy_optional(from: &Path, to: &Path) -> AppResult<()> {
    if from.is_file() {
        fs::copy(from, to)?;
    } else if to.exists() {
        fs::remove_file(to)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn desktop(dir: &Path, uuid: &str, cookie: &[u8], token: &str) -> DesktopPaths {
        fs::create_dir_all(dir.join("Network")).unwrap();
        fs::write(dir.join("Network").join(COOKIES), cookie).unwrap();
        fs::write(
            dir.join("config.json"),
            json!({"locale": "zh-CN", "lastKnownAccountUuid": uuid, "oauth:tokenCacheV2": token})
                .to_string(),
        )
        .unwrap();
        fs::write(
            dir.join("Local State"),
            r#"{"os_crypt":{"encrypted_key":"k"}}"#,
        )
        .unwrap();
        DesktopPaths {
            data_dir: dir.to_path_buf(),
        }
    }

    #[test]
    fn save_then_restore_swaps_session_only() {
        let t = tempfile::tempdir().unwrap();
        let d = t.path().join("claude");
        let mut store = SnapshotStore::load(&t.path().join("app"));

        let p = desktop(&d, "uA", b"cookieA", "tA");
        store.save("a", &p, 1).unwrap();
        // 用户在桌面端换成 B 登录，并多了一个 journal
        desktop(&d, "uB", b"cookieB", "tB");
        fs::write(d.join("Network").join(COOKIES_JOURNAL), b"j").unwrap();
        store.save("b", &p, 2).unwrap();

        store.restore("a", &p).unwrap();
        assert_eq!(
            fs::read(d.join("Network").join(COOKIES)).unwrap(),
            b"cookieA"
        );
        assert!(!d.join("Network").join(COOKIES_JOURNAL).exists());
        let cfg = read_json_object(&p.config()).unwrap();
        assert_eq!(cfg["oauth:tokenCacheV2"], json!("tA"));
        assert_eq!(cfg["locale"], json!("zh-CN"));
        assert_eq!(p.current_account_uuid().unwrap().as_deref(), Some("uA"));

        // 重新加载后元数据仍在
        let reloaded = SnapshotStore::load(&t.path().join("app"));
        assert_eq!(reloaded.metas["b"].account_uuid, "uB");
        reloaded.restore("b", &p).unwrap();
        assert_eq!(
            fs::read(d.join("Network").join(COOKIES_JOURNAL)).unwrap(),
            b"j"
        );
    }

    #[test]
    fn rejects_snapshot_after_key_reset() {
        let t = tempfile::tempdir().unwrap();
        let d = t.path().join("claude");
        let mut store = SnapshotStore::load(&t.path().join("app"));
        let p = desktop(&d, "uA", b"c", "t");
        store.save("a", &p, 1).unwrap();
        fs::write(
            d.join("Local State"),
            r#"{"os_crypt":{"encrypted_key":"new"}}"#,
        )
        .unwrap();
        assert!(!store.usable("a", &p));
        assert!(store.restore("a", &p).is_err());
    }

    #[test]
    fn remove_deletes_files() {
        let t = tempfile::tempdir().unwrap();
        let mut store = SnapshotStore::load(&t.path().join("app"));
        let p = desktop(&t.path().join("claude"), "uA", b"c", "t");
        store.save("a", &p, 1).unwrap();
        store.remove("a").unwrap();
        assert!(!t.path().join("app/desktop/a").exists());
        store.remove("a").unwrap();
    }
}
