use rune::Waker;
use serde_json::{Value, json};
use std::io::{BufRead, BufReader, Write};
use std::path::PathBuf;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::mpsc::{self, Receiver};

pub struct Bridge {
    child: Child,
    stdin: ChildStdin,
    pub events: Receiver<Value>,
}

impl Bridge {
    pub fn spawn(wake: Waker, bf16: bool) -> Result<Self, String> {
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        let path = std::env::var_os("CELLARIUM_ENGINE")
            .map(PathBuf::from)
            .unwrap_or_else(|| {
                exe.parent()
                    .unwrap_or(std::path::Path::new("."))
                    .join("../Resources/engine/CellariumEngine")
            });
        if !path.is_file() {
            return Err(
                "The bundled MLX engine is missing. Reinstall the full Cellarium application."
                    .into(),
            );
        }
        let mut command = Command::new(&path);
        command
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::inherit())
            .env("CELLARIUM_VARIANT", if bf16 { "bf16" } else { "4bit" })
            .env("HF_HUB_DISABLE_TELEMETRY", "1")
            .env("TOKENIZERS_PARALLELISM", "false");
        if let Some(home) = std::env::var_os("HOME") {
            command.env(
                "HF_HOME",
                PathBuf::from(home).join("Library/Application Support/Cellarium/huggingface"),
            );
        }
        let mut child = command
            .spawn()
            .map_err(|e| format!("Could not start MLX engine: {e}"))?;
        let stdin = child.stdin.take().ok_or("No engine input pipe")?;
        let stdout = child.stdout.take().ok_or("No engine output pipe")?;
        let (send, events) = mpsc::channel();
        std::thread::spawn(move || {
            let mut reader = BufReader::new(stdout);
            let mut buffer = String::new();
            loop {
                buffer.clear();
                match reader.read_line(&mut buffer) {
                    Ok(0) | Err(_) => break,
                    Ok(_) => {
                        if let Ok(value) = serde_json::from_str::<Value>(&buffer) {
                            if send.send(value).is_err() {
                                return;
                            }
                            wake();
                        }
                    }
                }
            }
            let _ = send.send(json!({"type":"closed", "message":"The local engine stopped. Select Load model to restart it."}));
            wake();
        });
        Ok(Self {
            child,
            stdin,
            events,
        })
    }
    pub fn send(&mut self, value: &Value) -> Result<(), String> {
        let data = serde_json::to_string(value).map_err(|e| e.to_string())?;
        writeln!(self.stdin, "{data}")
            .and_then(|_| self.stdin.flush())
            .map_err(|e| format!("Engine connection lost: {e}"))
    }
}
impl Drop for Bridge {
    fn drop(&mut self) {
        let _ = writeln!(self.stdin, "{{\"action\":\"quit\"}}");
        let _ = self.stdin.flush();
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}
