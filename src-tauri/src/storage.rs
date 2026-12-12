use md5::{Digest, Md5};
use rusqlite::{params, Connection, OptionalExtension};
use serde::de::DeserializeOwned;
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::{SystemTime, UNIX_EPOCH};

use crate::config::data_dir;
use crate::win_fs::{fill_os_random, get_or_create_db_master_key};

const BLOB_MAGIC: &[u8; 4] = b"KHV2";
const GACHA_INDEX_NS: &str = "gacha";
const GACHA_INDEX_KEY: &str = "__index__";

static DB_LOCK: OnceLock<Mutex<()>> = OnceLock::new();

fn lock_db() -> std::sync::MutexGuard<'static, ()> {
    DB_LOCK
        .get_or_init(|| Mutex::new(()))
        .lock()
        .unwrap_or_else(|e| e.into_inner())
}

pub fn db_path() -> PathBuf {
    data_dir().join("kurohub.db")
}

fn now_unix() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

/// 使用本机自动生成的 256-bit 随机主密钥派生不透明键名（第三方查看 SQLite 无法读取任何键名或 UID）
fn hash_kv_key(master_key: &[u8; 32], namespace: &str, key: &str) -> String {
    let mut h = Md5::new();
    h.update(master_key);
    h.update(b"::KEY::");
    h.update(namespace.as_bytes());
    h.update(b"::");
    h.update(key.as_bytes());
    format!("{:x}", h.finalize())
}

fn xor_keystream(master_key: &[u8; 32], data: &mut [u8], nonce: &[u8; 16]) {
    let mut counter: u32 = 0;
    for chunk in data.chunks_mut(16) {
        let mut h = Md5::new();
        h.update(master_key);
        h.update(nonce);
        h.update(counter.to_le_bytes());
        let ks = h.finalize();
        for (b, k) in chunk.iter_mut().zip(ks.iter()) {
            *b ^= *k;
        }
        counter = counter.wrapping_add(1);
    }
}

fn compute_mac(master_key: &[u8; 32], nonce: &[u8; 16], ciphertext: &[u8]) -> [u8; 16] {
    let mut h = Md5::new();
    h.update(master_key);
    h.update(b"::MAC::");
    h.update(nonce);
    h.update(ciphertext);
    let digest = h.finalize();
    let mut out = [0u8; 16];
    out.copy_from_slice(&digest[..16]);
    out
}

/// 使用自动生成的随机主密钥 + 随机 16 字节 Nonce 将数据加密为完整校验 BLOB（db 内零明文）
pub fn encrypt_blob_with_key(master_key: &[u8; 32], plain: &[u8]) -> Vec<u8> {
    let mut nonce = [0u8; 16];
    fill_os_random(&mut nonce);
    let mut cipher = plain.to_vec();
    xor_keystream(master_key, &mut cipher, &nonce);
    let mac = compute_mac(master_key, &nonce, &cipher);

    let mut out = Vec::with_capacity(4 + 16 + cipher.len() + 16);
    out.extend_from_slice(BLOB_MAGIC);
    out.extend_from_slice(&nonce);
    out.extend_from_slice(&cipher);
    out.extend_from_slice(&mac);
    out
}

pub fn decrypt_blob_with_key(master_key: &[u8; 32], raw: &[u8]) -> Result<Vec<u8>, String> {
    if raw.len() < 4 + 16 + 16 {
        return Err("密文数据长度异常".to_string());
    }
    if &raw[0..4] != BLOB_MAGIC {
        return Err("密文数据格式不匹配".to_string());
    }
    let mut nonce = [0u8; 16];
    nonce.copy_from_slice(&raw[4..20]);
    let mac_offset = raw.len() - 16;
    let cipher = &raw[20..mac_offset];
    let stored_mac = &raw[mac_offset..];
    let expected_mac = compute_mac(master_key, &nonce, cipher);
    if stored_mac != expected_mac {
        return Err("密文数据完整性校验失败（密钥不匹配或文件受损）".to_string());
    }
    let mut plain = cipher.to_vec();
    xor_keystream(master_key, &mut plain, &nonce);
    Ok(plain)
}

fn open_connection_at(path: &Path) -> Result<Connection, String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建用户数据目录失败: {e}"))?;
    }
    let conn = Connection::open(path).map_err(|e| format!("打开加密数据库失败: {e}"))?;
    conn.execute_batch(
        "PRAGMA journal_mode = WAL;
         PRAGMA synchronous = NORMAL;
         PRAGMA busy_timeout = 5000;
         CREATE TABLE IF NOT EXISTS kv_store (
             k TEXT PRIMARY KEY,
             v BLOB NOT NULL,
             updated_at INTEGER NOT NULL
         );",
    )
    .map_err(|e| format!("初始化数据库结构失败: {e}"))?;
    Ok(conn)
}

pub fn db_get_json<T: DeserializeOwned>(namespace: &str, key: &str) -> Option<T> {
    let _g = lock_db();
    let path = db_path();
    if !path.is_file() {
        return None;
    }
    let master_key = get_or_create_db_master_key();
    let conn = open_connection_at(&path).ok()?;
    let hashed = hash_kv_key(&master_key, namespace, key);
    let blob: Option<Vec<u8>> = conn
        .query_row(
            "SELECT v FROM kv_store WHERE k = ?1",
            params![hashed],
            |row| row.get(0),
        )
        .optional()
        .ok()?;
    let raw = blob?;
    let plain = decrypt_blob_with_key(&master_key, &raw).ok()?;
    serde_json::from_slice::<T>(&plain).ok()
}

pub fn db_set_json<T: Serialize>(namespace: &str, key: &str, val: &T) -> Result<(), String> {
    let master_key = get_or_create_db_master_key();
    let plain = serde_json::to_vec(val).map_err(|e| format!("序列化数据失败: {e}"))?;
    let blob = encrypt_blob_with_key(&master_key, &plain);
    let hashed = hash_kv_key(&master_key, namespace, key);
    let ts = now_unix();

    let _g = lock_db();
    let conn = open_connection_at(&db_path())?;
    conn.execute(
        "INSERT INTO kv_store (k, v, updated_at) VALUES (?1, ?2, ?3)
         ON CONFLICT(k) DO UPDATE SET v = excluded.v, updated_at = excluded.updated_at",
        params![hashed, blob, ts],
    )
    .map_err(|e| format!("写入加密数据库失败: {e}"))?;
    Ok(())
}

pub fn db_delete(namespace: &str, key: &str) -> Result<(), String> {
    let _g = lock_db();
    let path = db_path();
    if !path.is_file() {
        return Ok(());
    }
    let master_key = get_or_create_db_master_key();
    let conn = open_connection_at(&path)?;
    let hashed = hash_kv_key(&master_key, namespace, key);
    conn.execute("DELETE FROM kv_store WHERE k = ?1", params![hashed])
        .map_err(|e| format!("删除数据库记录失败: {e}"))?;
    Ok(())
}

pub fn db_list_gacha_keys() -> Vec<String> {
    db_get_json::<Vec<String>>(GACHA_INDEX_NS, GACHA_INDEX_KEY).unwrap_or_default()
}

pub fn db_save_gacha_key(account_key: &str) -> Result<(), String> {
    let mut keys = db_list_gacha_keys();
    if !keys.iter().any(|k| k == account_key) {
        keys.push(account_key.to_string());
        db_set_json(GACHA_INDEX_NS, GACHA_INDEX_KEY, &keys)?;
    }
    Ok(())
}

pub fn db_remove_gacha_key(account_key: &str) -> Result<(), String> {
    let mut keys = db_list_gacha_keys();
    let before = keys.len();
    keys.retain(|k| k != account_key);
    if keys.len() != before {
        db_set_json(GACHA_INDEX_NS, GACHA_INDEX_KEY, &keys)?;
    }
    Ok(())
}

/// 初始化用户目录（C:\Users\<用户名>\KuroHub）、本机随机加密主密钥与加密 SQLite 表结构
pub fn init_db() {
    let _ = get_or_create_db_master_key();
    let _g = lock_db();
    let _ = open_connection_at(&db_path());
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_encrypted_sqlite_random_key_and_no_plaintext() {
        let tmp = std::env::temp_dir().join(format!(
            "kurohub_enc_test_{}.db",
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));

        let mut key_a = [0u8; 32];
        let mut key_b = [0u8; 32];
        fill_os_random(&mut key_a);
        fill_os_random(&mut key_b);
        assert_ne!(key_a, key_b);

        let payload = serde_json::json!({
            "uid": "100000001",
            "role_name": "漂泊者测试",
            "path": "D:\\Games\\Wuthering Waves",
            "secret": "mock_private_token_sample"
        });
        let plain_bytes = serde_json::to_vec(&payload).unwrap();
        let blob = encrypt_blob_with_key(&key_a, &plain_bytes);
        let hashed = hash_kv_key(&key_a, "gacha_acc", "cn_100000001");

        let conn = open_connection_at(&tmp).unwrap();
        conn.execute(
            "INSERT INTO kv_store (k, v, updated_at) VALUES (?1, ?2, ?3)",
            params![hashed, blob, 1797000000i64],
        )
        .unwrap();
        conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);").unwrap();
        drop(conn);

        // 1. 磁盘原始字节零明文，任何第三方扫描工具都扫不出任何关键信息
        let raw_disk = fs::read(&tmp).unwrap();
        for needle in [
            b"100000001".as_slice(),
            "漂泊者测试".as_bytes(),
            b"Wuthering Waves".as_slice(),
            b"mock_private_token_sample".as_slice(),
            b"gacha_acc".as_slice(),
        ] {
            assert!(
                !raw_disk.windows(needle.len()).any(|w| w == needle),
                "发现明文泄露: {:?}",
                String::from_utf8_lossy(needle)
            );
        }

        // 2. 正确的随机密钥可完整还原，错误密钥必定校验失败
        let conn2 = open_connection_at(&tmp).unwrap();
        let fetched: Vec<u8> = conn2
            .query_row(
                "SELECT v FROM kv_store WHERE k = ?1",
                params![hashed],
                |row| row.get(0),
            )
            .unwrap();
        assert!(decrypt_blob_with_key(&key_b, &fetched).is_err());
        let dec = decrypt_blob_with_key(&key_a, &fetched).unwrap();
        let parsed: serde_json::Value = serde_json::from_slice(&dec).unwrap();
        assert_eq!(parsed, payload);

        drop(conn2);
        let _ = fs::remove_file(&tmp);
        let _ = fs::remove_file(tmp.with_extension("db-wal"));
        let _ = fs::remove_file(tmp.with_extension("db-shm"));
    }
}
