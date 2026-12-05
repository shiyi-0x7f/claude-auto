//! 桌面端 Code 会话列表随账号切换携带。
//!
//! 桌面端把 Code 会话的元数据按账号、组织分目录存放：
//! `claude-code-sessions/<账号 uuid>/<组织 uuid>/local_<id>.json`，
//! 删除的会话留下 `deleted_<id>` 墓碑。对话正文在 CLI 的 `~/.claude/projects`，
//! 各账号共用，所以只要把元数据带到目标账号目录，切换后就能看到并继续原来的会话。
//!
//! 合并规则：汇总所有账号目录下的会话，同一会话取 `lastActivityAt` 最新的一份；
//! 目标目录没有或更旧才写入；任何目录里有墓碑的会话不再带入，目标目录已有的文件从不删除。

use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};

use serde_json::Value;

use super::DesktopPaths;
use crate::error::AppResult;
use crate::fsutil::write_atomic;

const SESSIONS_DIR: &str = "claude-code-sessions";
const PREFIX: &str = "local_";
const SUFFIX: &str = ".json";
const TOMBSTONE: &str = "deleted_";

impl DesktopPaths {
    fn sessions_root(&self) -> PathBuf {
        self.data_dir.join(SESSIONS_DIR)
    }
}

struct Session {
    path: PathBuf,
    last_activity: i64,
}

/// 把其他账号目录下的会话元数据带到账号 `to_uuid` 的各组织目录，返回写入的文件数。
/// 须在桌面端退出后调用。目标账号还没有组织目录（从未在桌面端打开过 Code）时什么也不做。
pub fn carry(paths: &DesktopPaths, to_uuid: &str) -> AppResult<usize> {
    let root = paths.sessions_root();
    let targets = subdirs(&root.join(to_uuid));
    if targets.is_empty() {
        return Ok(0);
    }

    let mut newest: HashMap<String, Session> = HashMap::new();
    let mut deleted: HashSet<String> = HashSet::new();
    for account in subdirs(&root) {
        for org in subdirs(&account) {
            scan(&org, &mut newest, &mut deleted);
        }
    }

    let mut written = 0;
    for target in &targets {
        for (id, src) in &newest {
            if deleted.contains(id) || src.path.parent() == Some(target.as_path()) {
                continue;
            }
            let dst = target.join(format!("{PREFIX}{id}{SUFFIX}"));
            if read_session(&dst).is_some_and(|d| d.last_activity >= src.last_activity) {
                continue;
            }
            write_atomic(&dst, &fs::read(&src.path)?)?;
            written += 1;
        }
    }
    Ok(written)
}

fn scan(org: &Path, newest: &mut HashMap<String, Session>, deleted: &mut HashSet<String>) {
    let Ok(rd) = fs::read_dir(org) else {
        return;
    };
    for e in rd.flatten() {
        let name = e.file_name().to_string_lossy().into_owned();
        if let Some(id) = name.strip_prefix(TOMBSTONE) {
            deleted.insert(id.to_string());
            continue;
        }
        let Some(id) = name
            .strip_prefix(PREFIX)
            .and_then(|s| s.strip_suffix(SUFFIX))
        else {
            continue;
        };
        let Some(s) = read_session(&e.path()) else {
            tracing::warn!(file = %name, "跳过无法解析的桌面端会话");
            continue;
        };
        if newest
            .get(id)
            .is_none_or(|cur| s.last_activity > cur.last_activity)
        {
            newest.insert(id.to_string(), s);
        }
    }
}

fn read_session(path: &Path) -> Option<Session> {
    let v: Value = serde_json::from_slice(&fs::read(path).ok()?).ok()?;
    let obj = v.as_object()?;
    let last_activity = ["lastActivityAt", "createdAt"]
        .iter()
        .find_map(|k| obj.get(*k).and_then(Value::as_i64))
        .unwrap_or(0);
    Some(Session {
        path: path.to_path_buf(),
        last_activity,
    })
}

fn subdirs(parent: &Path) -> Vec<PathBuf> {
    let Ok(rd) = fs::read_dir(parent) else {
        return Vec::new();
    };
    rd.flatten()
        .map(|e| e.path())
        .filter(|p| p.is_dir())
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn put(root: &Path, account: &str, org: &str, id: &str, last: i64, title: &str) {
        let dir = root.join(SESSIONS_DIR).join(account).join(org);
        fs::create_dir_all(&dir).unwrap();
        fs::write(
            dir.join(format!("{PREFIX}{id}{SUFFIX}")),
            json!({"sessionId": format!("{PREFIX}{id}"), "lastActivityAt": last, "title": title})
                .to_string(),
        )
        .unwrap();
    }

    fn title(root: &Path, account: &str, org: &str, id: &str) -> Option<String> {
        let p = root
            .join(SESSIONS_DIR)
            .join(account)
            .join(org)
            .join(format!("{PREFIX}{id}{SUFFIX}"));
        let v: Value = serde_json::from_slice(&fs::read(p).ok()?).ok()?;
        v["title"].as_str().map(String::from)
    }

    #[test]
    fn carries_newest_copy_and_respects_tombstones() {
        let t = tempfile::tempdir().unwrap();
        let root = t.path();
        let paths = DesktopPaths {
            data_dir: root.to_path_buf(),
        };
        put(root, "uA", "oA", "s1", 10, "a-old");
        put(root, "uA", "oA", "s2", 5, "a-only");
        put(root, "uA", "oA", "gone", 5, "deleted");
        put(root, "uC", "oC", "s1", 20, "c-new");
        put(root, "uB", "oB", "s3", 1, "b-own");
        put(root, "uB", "oB", "s4", 99, "b-newer");
        put(root, "uA", "oA", "s4", 50, "a-stale");
        fs::write(root.join(SESSIONS_DIR).join("uC/oC/deleted_gone"), b"1").unwrap();
        fs::write(root.join(SESSIONS_DIR).join("uA/oA/s1.json.tmp"), b"x").unwrap();

        assert_eq!(carry(&paths, "uB").unwrap(), 2);
        assert_eq!(title(root, "uB", "oB", "s1").as_deref(), Some("c-new"));
        assert_eq!(title(root, "uB", "oB", "s2").as_deref(), Some("a-only"));
        assert_eq!(title(root, "uB", "oB", "s3").as_deref(), Some("b-own"));
        assert_eq!(title(root, "uB", "oB", "s4").as_deref(), Some("b-newer"));
        assert_eq!(title(root, "uB", "oB", "gone"), None);
        // 再跑一次没有新内容
        assert_eq!(carry(&paths, "uB").unwrap(), 0);
    }

    #[test]
    fn skips_target_without_org_dir() {
        let t = tempfile::tempdir().unwrap();
        let paths = DesktopPaths {
            data_dir: t.path().to_path_buf(),
        };
        put(t.path(), "uA", "oA", "s1", 1, "a");
        assert_eq!(carry(&paths, "uB").unwrap(), 0);
        assert!(!t.path().join(SESSIONS_DIR).join("uB").exists());
    }
}
