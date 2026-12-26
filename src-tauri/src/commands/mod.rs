pub mod accounts;
pub mod avatars;
pub mod calendar;
pub mod gacha;
pub mod kurobbs;
pub mod pgr;
pub mod sync;
pub mod updater;

use serde::{Deserialize, Serialize};
use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter};

pub struct RuntimeState {
    pub busy: AtomicBool,
    pub cancel: Arc<AtomicBool>,
    pub logs: Mutex<Vec<LogEntry>>,
}

impl RuntimeState {
    pub fn new() -> Self {
        Self {
            busy: AtomicBool::new(false),
            cancel: Arc::new(AtomicBool::new(false)),
            logs: Mutex::new(Vec::new()),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LogEntry {
    pub time: String,
    pub level: String, // "info" | "ok" | "warn" | "error"
    pub message: String,
}

pub fn push_log(rt: &RuntimeState, app: Option<&AppHandle>, level: &str, msg: impl Into<String>) {
    let entry = LogEntry {
        time: chrono::Local::now().format("%H:%M:%S").to_string(),
        level: level.to_string(),
        message: msg.into(),
    };
    if let Ok(mut guard) = rt.logs.lock() {
        guard.push(entry.clone());
        if guard.len() > 300 {
            let excess = guard.len() - 300;
            guard.drain(0..excess);
        }
    }
    if let Some(a) = app {
        let _ = a.emit("app-log", &entry);
    }
}
