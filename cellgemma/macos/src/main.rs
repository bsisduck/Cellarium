#![forbid(unsafe_code)]
mod bridge;
mod data;
mod ui;
use bridge::Bridge;
use data::GeneRow;
use rune::tok::TextStyle;
use rune::{
    App, AppSpec, Color, Cx, El, FileDialogOptions, ScrollSpec, TextEdit, Tx, Waker, col, el, row,
    text, text_input,
};
use serde_json::{Value, json};
use ui::view;

const DRUG: &str = "Drug name: Panobinostat\nDrug SMILES: Cc1[nH]c2ccccc2c1CCNCc1ccc(/C=C/C(=O)NO)cc1\nConcentration: 0.5 uM";
fn color(hex: &str) -> Color {
    rune::color::hex(hex).unwrap_or(Color::BLACK)
}
fn ink() -> Color {
    color("#202630")
}
fn muted() -> Color {
    color("#606875")
}
fn teal() -> Color {
    color("#315cc9")
}
fn surface() -> Color {
    color("#f4f5f7")
}
fn label(value: impl Into<String>, size: f32, weight: f32) -> El {
    text(value.into())
        .font(TextStyle::new(size, weight))
        .color(ink())
}
fn note(value: impl Into<String>) -> El {
    label(value, 12., 400.).color(muted()).w_full().wrap()
}

struct State {
    bridge: Option<Bridge>,
    wake: Option<Waker>,
    model: String,
    cached: Option<bool>,
    phase: String,
    downloaded: u64,
    download_total: u64,
    advanced: bool,
    table: bool,
    table_page: usize,
    history: Vec<Value>,
    bf16: bool,
    busy: bool,
    status: String,
    error: String,
    sample: usize,
    page: usize,
    treatment: TextEdit,
    gene: TextEdit,
    tokens: TextEdit,
    cell: TextEdit,
    temperature: TextEdit,
    seed: TextEdit,
    filter: TextEdit,
    imported: Option<(Vec<String>, Vec<f64>)>,
    imported_name: String,
    result: Value,
    rows: Vec<GeneRow>,
    last_job: String,
}
impl Default for State {
    fn default() -> Self {
        let result = Value::Null;
        let rows = Vec::new();
        Self {
            bridge: None,
            wake: None,
            model: "not_loaded".into(),
            cached: None,
            phase: String::new(),
            downloaded: 0,
            download_total: 4_489_644_980,
            advanced: false,
            table: false,
            table_page: 0,
            history: vec![],
            bf16: false,
            busy: false,
            status: "Checking the model on this Mac…".into(),
            error: String::new(),
            sample: 1,
            page: 0,
            treatment: TextEdit::new(DRUG),
            gene: TextEdit::new("MYC"),
            tokens: TextEdit::new("512"),
            cell: TextEdit::new("0"),
            temperature: TextEdit::new("0.7"),
            seed: TextEdit::new("42"),
            filter: TextEdit::new(""),
            imported: None,
            imported_name: String::new(),
            result,
            rows,
            last_job: String::new(),
        }
    }
}
impl State {
    fn select_sample(&mut self, index: usize) {
        self.sample = index;
        self.imported = None;
        self.imported_name.clear();
        self.filter = TextEdit::new("");
        self.table_page = 0;
        self.error.clear();
        if index == 0 {
            self.set_result(data::demo());
        } else if let Some(result) = self
            .history
            .iter()
            .find(|r| r["dataset"] == if index == 2 { "k562" } else { "tahoe" })
            .cloned()
        {
            self.display_result(result);
        } else {
            self.result = Value::Null;
            self.rows.clear();
        }
    }
    fn pause(&mut self) {
        if self.phase == "download" || self.model == "loading" || self.cached.is_none() {
            // Stop the private child immediately; the Hub's completed cache files survive.
            self.bridge = None;
            self.busy = false;
            self.model = "not_loaded".into();
            self.cached = Some(self.cached.unwrap_or(false));
            self.status = "Paused. Downloaded files are kept on this Mac.".into();
        } else {
            self.command(json!({"action":"cancel"}));
        }
    }

    fn select_model(&mut self, bf16: bool) {
        if self.busy || self.bf16 == bf16 {
            return;
        }
        self.bridge = None;
        self.bf16 = bf16;
        self.model = "not_loaded".into();
        self.cached = None;
        self.downloaded = 0;
        self.download_total = if bf16 { 15_601_361_305 } else { 4_489_644_980 };
        self.phase.clear();
        self.command(json!({"action":"prepare"}));
    }
    fn set_result(&mut self, value: Value) {
        self.display_result(value);
        if self.result["mode"] == "model" && self.error.is_empty() {
            self.history.insert(0, self.result.clone());
            self.history.truncate(8);
        }
    }
    fn display_result(&mut self, value: Value) {
        match serde_json::from_value::<Vec<GeneRow>>(value["rows"].clone()) {
            Ok(rows) => {
                self.rows = rows;
                self.result = value;
                self.table_page = 0;
                self.filter = TextEdit::new("");
            }
            Err(e) => self.error = format!("Invalid engine result: {e}"),
        }
    }
    fn command(&mut self, value: Value) {
        if value["action"] == "load" && self.model == "error" {
            self.bridge = None;
        }
        self.error.clear();
        if self.bridge.is_none() {
            let Some(wake) = self.wake.clone() else {
                self.error = "Engine is unavailable in this test scene.".into();
                return;
            };
            match Bridge::spawn(wake, self.bf16) {
                Ok(bridge) => self.bridge = Some(bridge),
                Err(e) => {
                    self.error = e;
                    return;
                }
            }
        }
        if let Some(bridge) = self.bridge.as_mut() {
            match bridge.send(&value) {
                Ok(()) => {
                    if value["action"] != "cancel" {
                        self.busy = true;
                        self.status = "Starting local operation…".into();
                    }
                }
                Err(e) => {
                    self.error = e;
                    self.busy = false;
                    self.bridge = None;
                    self.model = "not_loaded".into();
                }
            }
        }
    }
    fn predict(&mut self) {
        self.error.clear();
        if self.sample == 0 {
            self.set_result(data::demo());
            self.status = "Example refreshed. Fictional data; no model was run.".into();
            return;
        }
        if self.model != "ready" {
            self.error =
                "The model is still being prepared. Run your prediction when it is ready.".into();
            return;
        }
        let parse = || -> Result<Value, String> {
            let tokens: u32 = self
                .tokens
                .text
                .trim()
                .parse()
                .map_err(|_| "Output tokens must be a whole number")?;
            let cell: u32 = self
                .cell
                .text
                .trim()
                .parse()
                .map_err(|_| "Control index must be a whole number")?;
            let temperature: f32 = self
                .temperature
                .text
                .trim()
                .parse()
                .map_err(|_| "Invalid temperature")?;
            let seed: u32 = self.seed.text.trim().parse().map_err(|_| "Invalid seed")?;
            if !(32..=8192).contains(&tokens)
                || cell > 99
                || !(0. ..=2.).contains(&temperature)
                || seed > 2147483647
            {
                return Err("Use 32–8192 tokens, cell 0–99, temperature 0–2 and a non-negative 32-bit seed.".into());
            }
            let mut payload = json!({"dataset":if self.sample == 2 {"k562"} else {"tahoe"}, "cell_index":cell,
                "perturbation":self.treatment.text, "max_tokens":tokens, "temperature":temperature, "seed":seed});
            if self.sample == 2 {
                payload["knockdown_gene"] = json!(self.gene.text.trim().to_uppercase());
            }
            if let Some((genes, expression)) = &self.imported {
                payload["genes"] = json!(genes);
                payload["expression"] = json!(expression);
            }
            Ok(payload)
        };
        match parse() {
            Ok(payload) => self.command(json!({"action":"predict", "payload":payload})),
            Err(e) => self.error = e,
        }
    }
}
fn button(
    key: &str,
    title: &str,
    primary: bool,
    disabled: bool,
    action: impl Fn(&mut State, &mut Tx) + 'static,
) -> El {
    let node = el()
        .key(key)
        .role("button")
        .label(title)
        .focusable(!disabled)
        .disabled(disabled)
        .h(40.)
        .px(14.)
        .center()
        .radius(6.)
        .fill(if primary { teal() } else { Color::WHITE })
        .border(1., if primary { teal() } else { color("#d2d7df") })
        .hover(if primary {
            color("#264eaf")
        } else {
            color("#eceff4")
        })
        .press(if primary {
            color("#23469d")
        } else {
            color("#dfe5ed")
        })
        .focus_ring(2., 2., teal())
        .opacity(if disabled { 0.45 } else { 1. })
        .child(label(title, 13., 600.).color(if primary { Color::WHITE } else { ink() }));
    if disabled {
        node
    } else {
        node.on_press_tx(action)
    }
}
fn field(
    key: &str,
    title: &str,
    value: &TextEdit,
    edit: fn(&mut State) -> &mut TextEdit,
    height: f32,
) -> El {
    let input = text_input(value, TextStyle::new(13., 400.))
        .key(key)
        .label(title)
        .w_full()
        .h(height)
        .padding(10.)
        .radius(6.)
        .fill(Color::WHITE)
        .border(1., color("#cbd1da"))
        .focus_ring(2., 1., teal())
        .color(ink())
        .on_edit(edit);
    col()
        .gap(6.)
        .w_full()
        .child(label(title, 12., 600.))
        .child(if height < 60. {
            input.single_line()
        } else {
            input.wrap_anywhere().clip_rounded(6.)
        })
}
fn import_csv(_: &mut State, tx: &mut Tx) {
    tx.open_file(FileDialogOptions { title: "Import normalized gene expression".into(), ..Default::default() }.filter("CSV", &["csv"]), |s: &mut State, answer, _| {
        match answer {
            Ok(Some(path)) => {
                let result = std::fs::metadata(&path).map_err(|e|e.to_string()).and_then(|m| if m.len() > 2_000_000 {Err("CSV exceeds 2 MB".into())} else {std::fs::read_to_string(&path).map_err(|e|e.to_string())}).and_then(|content| data::parse_csv(&content));
                match result { Ok(data) => { s.imported = Some(data); s.imported_name = path.file_name().unwrap_or_default().to_string_lossy().into(); if s.sample == 0 {s.sample = 1;} s.error.clear(); s.status="CSV imported locally. Confirm that the selected decoder matches your assay.".into(); }, Err(e) => s.error=e }
            }, Ok(None) => {}, Err(e) => s.error=e.to_string(),
        }
    });
}
fn export(s: &mut State, tx: &mut Tx, full: bool) {
    let data = if full {
        serde_json::to_vec_pretty(&s.result).map_err(|e| e.to_string())
    } else {
        data::export_csv(&s.result)
    };
    let Ok(data) = data else {
        s.error = "Cannot encode result".into();
        return;
    };
    let extension = if full { "json" } else { "csv" };
    tx.save_file(
        FileDialogOptions {
            title: "Export experiment".into(),
            file_name: Some(format!(
                "cellarium-{}.{extension}",
                s.result["mode"].as_str().unwrap_or("result")
            )),
            ..Default::default()
        }
        .filter(extension, &[extension]),
        move |s: &mut State, answer, _| match answer {
            Ok(Some(path)) => match std::fs::write(&path, &data) {
                Ok(()) => s.status = format!("Exported {}", path.display()),
                Err(e) => s.error = e.to_string(),
            },
            Ok(None) => {}
            Err(e) => s.error = e.to_string(),
        },
    );
}
fn poll(s: &mut State, _: f64, tx: &mut Tx) -> bool {
    let events: Vec<Value> = s
        .bridge
        .as_ref()
        .map(|b| b.events.try_iter().collect())
        .unwrap_or_default();
    if events.is_empty() {
        return false;
    }
    for value in events {
        match value["type"].as_str() {
            Some("state") => {
                s.model = value["model"].as_str().unwrap_or("not_loaded").into();
                s.cached = value["cached"].as_bool();
                s.download_total = value["download_bytes"].as_u64().unwrap_or(s.download_total);
                if !value["job"].is_null() {
                    let job = &value["job"];
                    s.busy = matches!(job["status"].as_str(), Some("running" | "queued"));
                    s.status = job["message"].as_str().unwrap_or("").into();
                    s.phase = job["phase"].as_str().unwrap_or("").into();
                    s.downloaded = job["downloaded_bytes"].as_u64().unwrap_or(0);
                    if let Some(n) = job["tokens"].as_u64().filter(|n| *n > 0) {
                        s.status.push_str(&format!(" · {n} tokens"));
                    }
                    if job["status"] == "error" {
                        s.error = s.status.clone();
                    }
                    if job["status"] == "done"
                        && !job["result"].is_null()
                        && job["id"].as_str() != Some(s.last_job.as_str())
                    {
                        s.last_job = job["id"].as_str().unwrap_or("").into();
                        s.set_result(job["result"].clone());
                    }
                }
            }
            Some("closed") => {
                s.bridge = None;
                s.model = "not_loaded".into();
                s.busy = false;
                s.error = value["message"].as_str().unwrap_or("").into();
            }
            Some("error") => {
                s.error = value["message"].as_str().unwrap_or("").into();
                s.busy = false;
            }
            _ => {}
        }
    }
    tx.instant();
    true
}
fn setup(s: &mut State, wake: Waker) {
    s.wake = Some(wake);
    // Named fixture scenes are deterministic and never launch a real engine.
    if !std::env::args().any(|arg| arg == "--scene") {
        s.command(json!({"action":"prepare"}));
    }
}
fn main() {
    rune::prewarm_gpu();
    let spec = AppSpec {
        min_size: Some((980., 680.)),
        setup: Some(setup),
        poll: Some(poll),
        scenes: &[
            ("demo", |s| {
                s.select_sample(0);
                s.cached = Some(false);
                s.busy = false;
            }),
            ("tahoe", |s| {
                s.sample = 1;
                s.model = "ready".into();
                s.cached = Some(true);
                s.busy = false;
            }),
            ("first-run", |s| {
                s.cached = Some(false);
                s.busy = false;
            }),
            ("download", |s| {
                s.cached = Some(false);
                s.busy = true;
                s.model = "loading".into();
                s.phase = "download".into();
                s.downloaded = 1_800_000_000;
            }),
            ("error", |s| {
                s.cached = Some(false);
                s.busy = false;
                s.model = "error".into();
                s.error = "The download was interrupted. Check your connection, then resume; completed files are kept.".into();
            }),
            ("models", |s| {
                s.page = 2;
                s.cached = Some(false);
            }),
            ("guide", |s| s.page = 1),
        ],
        ..AppSpec::new("Cellarium", (1220., 820.), State::default, view)
    };
    App::new(spec)
        .chrome(rune::Chrome {
            full_size_content: false,
            traffic_lights: None,
            drag_regions: false,
        })
        .on_close(|s, _| {
            s.bridge = None;
        })
        .run();
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn run_and_cancellation_remain_reachable_in_the_smallest_window() {
        let mut rt = rune::Runtime::new(
            State::default(),
            view,
            (980., 680.),
            rune::Env::new(false, 1.),
        );
        rt.state.model = "ready".into();
        rt.state.cached = Some(true);
        rt.state.advanced = true;
        rt.frame(0.);
        let (x, y) = rt.find("run").unwrap();
        assert!(x > 0. && x < 304. && y > 0. && y < 652.);
        rt.update(|s, tx| {
            s.busy = true;
            s.status = "Reading gene context…".into();
            tx.instant();
        });
        rt.frame(0.1);
        let (x, y) = rt.find("cancel").unwrap();
        assert!(x > 304. && x < 980. && y > 58. && y < 652.);
    }

    #[test]
    fn history_is_bounded_and_never_crosses_datasets() {
        let mut s = State::default();
        for n in 0..10 {
            let mut r = data::demo();
            r["mode"] = json!("model");
            r["dataset"] = json!("tahoe");
            r["seed"] = json!(n);
            s.set_result(r);
        }
        assert_eq!(s.history.len(), 8);
        s.select_sample(2);
        assert!(s.result.is_null());
        s.select_sample(1);
        assert_eq!(s.result["seed"], 9);
        assert_eq!(s.history[7]["seed"], 2);
    }
    #[test]
    fn sample_preview_keeps_the_last_real_result_separate() {
        let mut state = State::default();
        let mut real = data::demo();
        real["mode"] = json!("model");
        real["dataset"] = json!("tahoe");
        state.set_result(real.clone());
        state.select_sample(0);
        assert_eq!(state.result["mode"], "demo");
        state.select_sample(1);
        assert_eq!(state.result, real);
    }
    #[test]
    #[ignore = "Requires CELLARIUM_ENGINE and CELLGEMMA_MODEL_PATH with Metal access"]
    fn native_buttons_complete_a_real_prediction() {
        assert!(std::env::var_os("CELLARIUM_ENGINE").is_some());
        let spec = AppSpec {
            setup: Some(setup),
            poll: Some(poll),
            ..AppSpec::new("Cellarium test", (1220., 820.), State::default, view)
        };
        let mut rt = App::new(spec).headless_runtime((1220., 820.), rune::Env::new(false, 1.));
        rt.state.sample = 1;
        rt.state.tokens = TextEdit::new("64");
        rt.frame(0.);
        // setup prepares a cached model without any Load button interaction.
        let start = std::time::Instant::now();
        let wait = |rt: &mut rune::Runtime<State>, prediction: bool| {
            loop {
                assert!(
                    start.elapsed().as_secs() < 180,
                    "Timed out: {}",
                    rt.state.status
                );
                rt.update(|_, tx| tx.request_poll());
                rt.frame(start.elapsed().as_secs_f64());
                assert!(rt.state.error.is_empty(), "{}", rt.state.error);
                if !rt.state.busy
                    && if prediction {
                        rt.state.result["mode"] == "model"
                    } else {
                        rt.state.model == "ready"
                    }
                {
                    break;
                }
                std::thread::sleep(std::time::Duration::from_millis(100));
            }
        };
        wait(&mut rt, false);
        let (x, y) = rt.find("run").unwrap();
        rt.pointer_down(x, y);
        rt.pointer_up(x, y);
        wait(&mut rt, true);
        assert_eq!(rt.state.rows.len(), 19720);
        assert!(rt.state.rows.iter().any(|r| r.residual_rank.is_some()));
        assert!(
            String::from_utf8(data::export_csv(&rt.state.result).unwrap())
                .unwrap()
                .contains("model,tahoe")
        );
        rt.state.bridge = None;
    }
    #[test]
    fn demo_is_usable_without_starting_an_engine() {
        let mut rt = rune::Runtime::new(
            State::default(),
            view,
            (1220., 860.),
            rune::Env::new(false, 1.),
        );
        rt.state.select_sample(0);
        rt.frame(0.);
        let (x, y) = rt.find("run").unwrap();
        rt.pointer_down(x, y);
        rt.pointer_up(x, y);
        rt.frame(0.1);
        assert!(rt.state.status.contains("no model was run"));
        assert!(rt.state.bridge.is_none());
        let (x, y) = rt.find("guide").unwrap();
        rt.pointer_down(x, y);
        rt.pointer_up(x, y);
        rt.frame(0.2);
        assert_eq!(rt.state.page, 1);
    }
}
