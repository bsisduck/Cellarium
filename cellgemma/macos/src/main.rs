#![forbid(unsafe_code)]
mod bridge;
mod comparison;
mod data;
mod plots;
mod project;
mod theme;
mod ui;
use bridge::Bridge;
use comparison::{Comparison, Source};
use data::GeneRow;
use rune::tok::TextStyle;
use rune::{
    App, AppSpec, Color, Cx, El, FileDialogOptions, ScrollSpec, TextEdit, Tx, Waker, col, el, row,
    text, text_input,
};
use serde_json::{Value, json};
use theme::{Mark, Theme};
use ui::view;

const ENGINE_MISMATCH: &str = "The engine and app versions differ. Reinstall the complete Cellarium app and restart. Offline examples and saved projects remain available.";
const DRUG: &str = "Drug name: Panobinostat\nDrug SMILES: Cc1[nH]c2ccccc2c1CCNCc1ccc(/C=C/C(=O)NO)cc1\nConcentration: 0.5 uM";

fn first_line(value: &Value) -> &str {
    value
        .as_str()
        .unwrap_or_default()
        .lines()
        .next()
        .unwrap_or_default()
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum Page {
    Workspace,
    Projects,
    Models,
    Guide,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum Tab {
    Chart,
    Table,
    Compare,
    Workflow,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum Metric {
    Total,
    Residual,
}

impl Metric {
    fn at(self, r: &GeneRow) -> f64 {
        match self {
            Self::Total => r.change,
            Self::Residual => r.residual,
        }
    }
    fn name(self) -> &'static str {
        match self {
            Self::Total => "Total change",
            Self::Residual => "Residual",
        }
    }
    fn formula(self) -> &'static str {
        match self {
            Self::Total => "Predicted − control",
            Self::Residual => "Predicted − mean baseline",
        }
    }
}
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum Experiment {
    Demo,
    Tahoe,
    K562,
}

impl Experiment {
    fn dataset(self) -> &'static str {
        match self {
            Self::Demo => "synthetic",
            Self::Tahoe => "tahoe",
            Self::K562 => "k562",
        }
    }
}

struct State {
    bridge: Option<Bridge>,
    engine_mismatch: bool,
    wake: Option<Waker>,
    model: String,
    cached: Option<bool>,
    phase: String,
    downloaded: u64,
    download_total: u64,
    advanced: bool,
    theme_override: Option<bool>,
    tab: Tab,
    metric: Metric,
    selected_gene: Option<usize>,
    comparison: Option<Comparison>,
    free_bytes: Option<u64>,
    table_page: usize,
    history: Vec<Value>,
    notebook: project::Notebook,
    bf16: bool,
    busy: bool,
    status: String,
    error: String,
    sample: Experiment,
    page: Page,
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
            engine_mismatch: false,
            wake: None,
            model: "not_loaded".into(),
            cached: None,
            phase: String::new(),
            downloaded: 0,
            download_total: 4_489_644_980,
            advanced: false,
            theme_override: None,
            tab: Tab::Chart,
            metric: Metric::Total,
            selected_gene: None,
            comparison: None,
            free_bytes: None,
            table_page: 0,
            history: vec![],
            notebook: project::Notebook::default(),
            bf16: false,
            busy: false,
            status: "Checking the model on this Mac…".into(),
            error: String::new(),
            sample: Experiment::Tahoe,
            page: Page::Workspace,
            treatment: TextEdit::new(DRUG),
            gene: TextEdit::new(""),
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
    fn clear_control(&mut self) {
        self.imported = None;
        self.imported_name.clear();
        self.cell = TextEdit::new("0");
        self.comparison = None;
        self.tab = Tab::Chart;
        self.selected_gene = None;
        self.result = Value::Null;
        self.rows.clear();
        self.filter = TextEdit::new("");
        self.table_page = 0;
        self.error.clear();
    }

    fn select_sample(&mut self, sample: Experiment) {
        if self.busy || self.sample == sample {
            return;
        }
        self.clear_control();
        self.sample = sample;
        self.status = "Local workspace".into();
        self.treatment = TextEdit::new(if sample == Experiment::Tahoe {
            DRUG
        } else {
            ""
        });
        self.gene = TextEdit::new(if sample == Experiment::K562 {
            "MYC"
        } else {
            ""
        });
        if sample == Experiment::Demo {
            self.set_result(data::demo(false, false));
        } else if let Some(result) = self
            .history
            .iter()
            .find(|r| r["dataset"] == sample.dataset())
            .cloned()
        {
            self.display_result(result);
        }
    }
    fn show_demo(&mut self, knockdown: bool, second: bool) {
        if self.busy || self.sample != Experiment::Demo {
            return;
        }
        let tab = self.tab;
        self.set_result(data::demo(knockdown, second));
        self.open_tab(tab);
        self.status = "Fictional example. No model was run.".into();
    }

    fn set_metric(&mut self, metric: Metric) {
        self.metric = metric;
        self.table_page = 0;
    }

    fn enough_space(&self) -> bool {
        self.cached == Some(true)
            || self
                .free_bytes
                .is_none_or(|free| free >= self.download_total.saturating_sub(self.downloaded))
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
        if self.busy || self.engine_mismatch || self.bf16 == bf16 {
            return;
        }
        self.bridge = None;
        self.bf16 = bf16;
        self.model = "not_loaded".into();
        self.cached = None;
        self.downloaded = 0;
        self.free_bytes = None;
        self.error.clear();
        self.download_total = if bf16 { 15_601_361_305 } else { 4_489_644_980 };
        self.phase.clear();
        if self.wake.is_none() {
            self.cached = Some(false);
            return;
        }
        self.command(json!({"action":"prepare"}));
    }
    fn set_result(&mut self, value: Value) {
        self.display_result(value);
        if self.result["mode"] == "model" && self.error.is_empty() {
            self.history.insert(0, self.result.clone());
            self.history.truncate(project::MAX_RUNS);
            self.notebook.runs_changed = true;
        }
    }
    fn display_result(&mut self, mut value: Value) {
        if value["dataset"] != self.sample.dataset() {
            self.error = "The result belongs to a different experiment.".into();
            return;
        }
        match data::normalize_result(&mut value) {
            Ok(rows) => {
                self.error.clear();
                self.comparison = None;
                self.selected_gene = None;
                self.tab = Tab::Chart;
                self.rows = rows;
                self.result = value;
                self.table_page = 0;
                self.filter = TextEdit::new("");
            }
            Err(e) => self.error = e,
        }
    }
    fn command(&mut self, value: Value) {
        if self.engine_mismatch {
            self.error = ENGINE_MISMATCH.into();
            return;
        }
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
        if self.busy {
            return;
        }
        self.error.clear();
        if self.sample == Experiment::Demo {
            self.show_demo(
                self.result["kind"] == "knockdown",
                !first_line(&self.result["perturbation"]).ends_with(" B"),
            );
            return;
        }
        if self.model != "ready" {
            self.error =
                "The model is still being prepared. Run your prediction when it is ready.".into();
            return;
        }
        match self.payload() {
            Ok(payload) if project::may_add_run(self) => {
                self.command(json!({"action":"predict", "payload":payload}))
            }
            Ok(_) => {}
            Err(e) => self.error = e,
        }
    }
    fn payload(&self) -> Result<Value, String> {
        let tokens: u32 = self
            .tokens
            .text
            .trim()
            .parse()
            .map_err(|_| "Output tokens must be a whole number.")?;
        let cell: u32 = if self.imported.is_some() {
            0
        } else {
            self.cell
                .text
                .trim()
                .parse()
                .map_err(|_| "Control index must be a whole number.")?
        };
        let temperature: f64 = self
            .temperature
            .text
            .trim()
            .parse()
            .map_err(|_| "Invalid temperature.")?;
        let seed: u32 = self.seed.text.trim().parse().map_err(|_| "Invalid seed.")?;
        if !(32..=8192).contains(&tokens)
            || cell > 99
            || !(0. ..=2.).contains(&temperature)
            || seed > 2147483647
        {
            return Err(
                "Use 32–8192 tokens, cell 0–99, temperature 0–2 and a non-negative 32-bit seed."
                    .into(),
            );
        }
        let mut payload = json!({"dataset":self.sample.dataset(), "cell_index":cell,
            "max_tokens":tokens, "temperature":temperature, "seed":seed});
        // Only serialize the inputs belonging to this decoder. The hidden text
        // controls must never contribute to a different experiment.
        match self.sample {
            Experiment::Demo => return Err("The example runs offline.".into()),
            Experiment::Tahoe => {
                let text = self.treatment.text.trim();
                if text.is_empty() || text.chars().count() > 4000 {
                    return Err("Describe the treatment in 1–4,000 characters.".into());
                }
                if [
                    "<|",
                    "<bos>",
                    "<turn|>",
                    "Source:",
                    "Target:",
                    "Mean Global prediction:",
                ]
                .iter()
                .any(|token| text.contains(token))
                {
                    return Err(
                        "Remove model control tokens or prompt labels from Treatment.".into(),
                    );
                }
                payload["kind"] = json!("drug");
                payload["perturbation"] = json!(text);
            }
            Experiment::K562 => {
                let gene = self.gene.text.trim().to_ascii_uppercase();
                if !data::valid_gene(&gene)
                    || !(1..=30).contains(&gene.len())
                    || !gene
                        .bytes()
                        .all(|c| c.is_ascii_alphanumeric() || b".-".contains(&c))
                {
                    return Err("Enter a single gene symbol of up to 30 letters, digits, periods or hyphens.".into());
                }
                payload["kind"] = json!("knockdown");
                payload["knockdown_gene"] = json!(gene);
            }
        }
        if let Some((genes, expression)) = &self.imported {
            payload["genes"] = json!(genes);
            payload["expression"] = json!(expression);
        }
        Ok(payload)
    }
}
fn reveal_cache(s: &mut State, _: &mut Tx) {
    let Some(home) = std::env::var_os("HOME") else {
        s.error = "The user’s library is unavailable.".into();
        return;
    };
    let folder =
        std::path::PathBuf::from(home).join("Library/Application Support/Cellarium/huggingface");
    open_local(
        s,
        &folder,
        "The cache folder will appear after your first download.",
    );
}

fn open_local(s: &mut State, target: &std::path::Path, missing: &str) {
    if !target.is_absolute() || !target.exists() {
        s.error = missing.into();
        return;
    }
    match std::process::Command::new("/usr/bin/open")
        .arg(target)
        .status()
    {
        Ok(status) if status.success() => s.error.clear(),
        _ => s.error = "macOS could not open this item.".into(),
    }
}

fn study_path(exe: &std::path::Path) -> Option<std::path::PathBuf> {
    // Installed apps resolve only their own bundled page. Source builds
    // use the adjacent web distribution, without embedding a build path.
    let bin = exe.parent()?;
    if bin.ends_with("Contents/MacOS") {
        return Some(bin.parent()?.join("Resources/study.html"));
    }
    let from_source = |base: &std::path::Path| {
        base.ancestors().find_map(|dir| {
            let mac = if dir.ends_with("cellgemma/macos") {
                dir.to_path_buf()
            } else {
                dir.join("cellgemma/macos")
            };
            (mac.join("Cargo.toml").is_file() && mac.join("src/main.rs").is_file())
                .then(|| mac.parent().unwrap().join("web/dist/study.html"))
        })
    };
    from_source(bin).or_else(|| std::env::current_dir().ok().and_then(|d| from_source(&d)))
}

fn open_study(s: &mut State, _: &mut Tx) {
    let missing = "Study is missing. Reinstall the app or run bun run build in cellgemma/web.";
    let Some(page) = std::env::current_exe()
        .ok()
        .and_then(|exe| study_path(&exe))
    else {
        s.error = missing.into();
        return;
    };
    if !page.is_file() {
        s.error = missing.into();
        return;
    }
    open_local(s, &page, missing);
}

fn import_csv(state: &mut State, tx: &mut Tx) {
    let source = state.sample;
    if state.busy || source == Experiment::Demo {
        return;
    }
    tx.open_file(
        FileDialogOptions { add_to_recent:false, title: "Import normalized gene expression".into(), ..Default::default() }.filter("CSV", &["csv"]),
        move |s: &mut State, answer, _| {
            if source != s.sample || s.busy { return; }
            match answer {
                Ok(Some(path)) => match project::read_csv(&path).and_then(|content| data::parse_csv(&content)) {
                    Ok(data) => {
                        s.clear_control();
                        s.imported = Some(data);
                        s.imported_name = path.file_name().unwrap_or_default().to_string_lossy().into();
                        s.status = "CSV imported locally. Confirm that the selected decoder matches your assay.".into();
                    }
                    Err(e) => s.error=e,
                },
                Ok(None) => {},
                Err(_) => s.error="Could not open the import dialog.".into(),
            }
        },
    );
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
            add_to_recent: false,
            title: "Export experiment".into(),
            file_name: Some(format!(
                "cellarium-{}.{extension}",
                s.result["mode"].as_str().unwrap_or("result")
            )),
            ..Default::default()
        }
        .filter(extension, &[extension]),
        move |s: &mut State, answer, _| match answer {
            Ok(Some(path)) => match project::write_private(&path, &data) {
                Ok(()) => {
                    s.status = "Result exported locally.".into();
                    s.error.clear();
                }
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
        apply_event(s, &value);
        if s.engine_mismatch {
            break;
        }
    }
    tx.instant();
    true
}
fn apply_event(s: &mut State, value: &Value) {
    if s.engine_mismatch {
        return;
    }
    match value["type"].as_str() {
        Some("state") if value["version"] != 2 => {
            s.bridge = None;
            s.engine_mismatch = true;
            s.busy = false;
            s.model = "error".into();
            s.cached = None;
            s.status = "Engine unavailable".into();
            s.error = ENGINE_MISMATCH.into();
        }
        Some("state") => {
            s.model = value["model"].as_str().unwrap_or("not_loaded").into();
            s.cached = value["cached"].as_bool();
            s.free_bytes = value["free_bytes"].as_u64();
            s.downloaded = value["cached_bytes"].as_u64().unwrap_or(s.downloaded);
            s.download_total = value["download_bytes"].as_u64().unwrap_or(s.download_total);
            if !value["job"].is_null() {
                let job = &value["job"];
                s.busy = matches!(job["status"].as_str(), Some("running" | "queued"));
                s.status = job["message"].as_str().unwrap_or("").into();
                s.phase = job["phase"].as_str().unwrap_or("").into();
                if s.busy && s.phase == "download" {
                    s.downloaded = job["downloaded_bytes"].as_u64().unwrap_or(s.downloaded);
                }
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
fn setup(s: &mut State, wake: Waker) {
    // Named fixtures cannot start an engine, including through scripted actions.
    if !std::env::args().any(|arg| arg == "--scene" || arg.starts_with("--scene=")) {
        s.wake = Some(wake);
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
            ("compare", |s| {
                s.select_sample(Experiment::Demo);
                s.cached = Some(false);
                s.open_tab(Tab::Compare);
            }),
            ("workflow", |s| {
                s.select_sample(Experiment::Demo);
                s.cached = Some(false);
                s.open_tab(Tab::Workflow);
            }),
            ("table", |s| {
                s.select_sample(Experiment::Demo);
                s.cached = Some(false);
                s.open_tab(Tab::Table);
            }),
            ("project", |s| {
                s.cached = Some(false);
                s.page = Page::Projects;
                s.notebook.title = TextEdit::new("Expression review");
                s.notebook.append("Fictional exercise\n\nCompare GENE_A against both references. The example predicts 5.100 units from a control of 3.000 and a mean baseline of 3.200.\n\nWhat changes when the reference shifts?");
            }),
            ("demo", |s| {
                s.select_sample(Experiment::Demo);
                s.cached = Some(false);
                s.busy = false;
            }),
            ("tahoe", |s| {
                s.sample = Experiment::Tahoe;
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
                s.status = "Downloading CellGemma. Pause keeps completed files.".into();
            }),
            ("error", |s| {
                s.cached = Some(false);
                s.busy = false;
                s.model = "error".into();
                s.downloaded = 1_800_000_000;
                s.error = "The download was interrupted. Check your connection, then resume. Completed files are kept.".into();
            }),
            ("models", |s| {
                s.page = Page::Models;
                s.cached = Some(false);
            }),
            ("guide", |s| s.page = Page::Guide),
        ],
        ..AppSpec::new("Cellarium", (1220., 820.), State::default, view)
    };
    App::new(spec)
        .chrome(rune::Chrome {
            full_size_content: false,
            traffic_lights: None,
            drag_regions: false,
        })
        .on_close_request(|s, _| {
            if s.notebook.may_discard() {
                rune::CloseResponse::Close
            } else {
                rune::CloseResponse::Defer
            }
        })
        .on_quit_request(|s, _| {
            if s.notebook.may_discard() {
                rune::QuitResponse::Quit
            } else {
                rune::QuitResponse::Defer
            }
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
            let mut r = data::model_fixture();
            r["seed"] = json!(n);
            s.set_result(r);
        }
        assert_eq!(s.history.len(), 8);
        s.select_sample(Experiment::K562);
        assert!(s.result.is_null());
        s.select_sample(Experiment::Tahoe);
        assert_eq!(s.result["seed"], 9);
        assert_eq!(s.history[7]["seed"], 2);
    }
    #[test]
    fn sample_preview_keeps_the_last_real_result_separate() {
        let mut state = State::default();
        let real = data::model_fixture();
        state.set_result(real.clone());
        state.select_sample(Experiment::Demo);
        assert_eq!(state.result["mode"], "demo");
        state.select_sample(Experiment::Tahoe);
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
        rt.state.sample = Experiment::Tahoe;
        rt.state.tokens = TextEdit::new("64");
        rt.frame(0.);
        // Even a cache hit requires an explicit Load action.
        let start = std::time::Instant::now();
        let wait = |rt: &mut rune::Runtime<State>, goal: fn(&State) -> bool| {
            loop {
                assert!(
                    start.elapsed().as_secs() < 180,
                    "Timed out: {}",
                    rt.state.status
                );
                rt.update(|_, tx| tx.request_poll());
                rt.frame(start.elapsed().as_secs_f64());
                assert!(rt.state.error.is_empty(), "{}", rt.state.error);
                if !rt.state.busy && goal(&rt.state) {
                    break;
                }
                std::thread::sleep(std::time::Duration::from_millis(100));
            }
        };
        wait(&mut rt, |s| s.cached.is_some());
        assert_eq!(
            rt.state.cached,
            Some(true),
            "This test requires a complete cache."
        );
        let (x, y) = rt.find("load").unwrap();
        rt.pointer_down(x, y);
        rt.pointer_up(x, y);
        wait(&mut rt, |s| s.model == "ready");
        let (x, y) = rt.find("run").unwrap();
        rt.pointer_down(x, y);
        rt.pointer_up(x, y);
        wait(&mut rt, |s| s.result["mode"] == "model");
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
        rt.state.select_sample(Experiment::Demo);
        rt.frame(0.);
        let (x, y) = rt.find("run").unwrap();
        rt.pointer_down(x, y);
        rt.pointer_up(x, y);
        rt.frame(0.1);
        assert!(rt.state.status.contains("No model was run"));
        assert!(rt.state.bridge.is_none());
        let (x, y) = rt.find("guide").unwrap();
        rt.pointer_down(x, y);
        rt.pointer_up(x, y);
        rt.frame(0.2);
        assert_eq!(rt.state.page, Page::Guide);
    }

    #[test]
    fn switching_experiments_clears_the_control_and_never_sends_hidden_inputs() {
        let mut state = State::default();
        let drug = state.payload().unwrap();
        assert_eq!(drug["dataset"], "tahoe");
        assert_eq!(drug["kind"], "drug");
        assert_eq!(drug["perturbation"], DRUG);
        assert!(drug.get("knockdown_gene").is_none());
        state.cell = TextEdit::new("31");
        state.treatment = TextEdit::new("old treatment");
        state.imported = Some((vec!["GENE_A".into()], vec![0.3]));
        state.imported_name = "example.csv".into();
        state.select_sample(Experiment::K562);
        assert!(state.treatment.text.is_empty());
        assert!(state.imported.is_none());
        assert!(state.imported_name.is_empty());
        state.treatment = TextEdit::new(DRUG);
        state.gene = TextEdit::new(" abc1 ");
        let kd = state.payload().unwrap();
        assert_eq!(kd["dataset"], "k562");
        assert_eq!(kd["kind"], "knockdown");
        assert_eq!(kd["cell_index"], 0);
        assert_eq!(kd["knockdown_gene"], "ABC1");
        assert!(kd.get("perturbation").is_none());
        assert!(kd.get("genes").is_none());
        state.select_sample(Experiment::Tahoe);
        assert!(state.gene.text.is_empty());
        state.gene = TextEdit::new("ABC1");
        assert_eq!(state.payload().unwrap(), drug);
        state.select_sample(Experiment::Demo);
        assert!(state.payload().is_err());
        assert!(state.treatment.text.is_empty());
        assert!(state.gene.text.is_empty());
    }
    #[test]
    fn invalid_experiments_cannot_be_submitted() {
        let mut state = State::default();
        for bad in [" ", "Source: value", "<bos>", "Target:", &"x".repeat(4001)] {
            state.treatment = TextEdit::new(bad);
            assert!(state.payload().is_err());
        }
        state.select_sample(Experiment::K562);
        for bad in ["", "-G1", ".G1", "G_1", "G1,G2", "G1 G2", "A\tB", "A=B"] {
            state.gene = TextEdit::new(bad);
            assert!(state.payload().is_err());
        }
        state.gene = TextEdit::new("G1");
        for bad in ["NaN", "inf", "-1", "2.01"] {
            state.temperature = TextEdit::new(bad);
            assert!(state.payload().is_err());
        }
        state.busy = true;
        state.select_sample(Experiment::Tahoe);
        assert_eq!(state.sample, Experiment::K562);
    }

    fn fixture_ui(dark: bool) -> rune::Runtime<State> {
        let mut rt = rune::Runtime::new(
            State::default(),
            view,
            (980., 680.),
            rune::Env::new(dark, 1.),
        );
        rt.state.cached = Some(false);
        rt.frame(0.);
        rt
    }

    fn tap(rt: &mut rune::Runtime<State>, key: &str, t: f64) {
        let (x, y) = rt.find(key).unwrap_or_else(|| panic!("Missing {key}"));
        assert!(
            (0. ..980.).contains(&x) && (0. ..648.).contains(&y),
            "{key} at {x},{y}"
        );
        rt.pointer_down(x, y);
        rt.pointer_up(x, y);
        rt.frame(t);
    }

    #[test]
    fn offline_navigation_preserves_notes_and_never_opens_an_engine() {
        for dark in [true, false] {
            let mut rt = fixture_ui(dark);
            tap(&mut rt, "explore", 0.1);
            assert_eq!(rt.state.sample, Experiment::Demo);
            tap(&mut rt, "theme", 0.2);
            assert_eq!(rt.state.theme_override, Some(!dark));
            tap(&mut rt, "residual", 0.3);
            assert_eq!(rt.state.metric, Metric::Residual);
            tap(&mut rt, "bar-GENE_A", 0.4);
            assert_eq!(rt.state.selected_gene, Some(0));
            tap(&mut rt, "workflow-tab", 0.5);
            assert_eq!(rt.state.tab, Tab::Workflow);
            tap(&mut rt, "note-gene", 0.6);
            assert_eq!(rt.state.page, Page::Projects);
            assert!(rt.state.notebook.notes.text.contains("GENE_A"));
            tap(&mut rt, "workspace", 0.7);
            tap(&mut rt, "compare-tab", 0.8);
            assert_eq!(rt.state.comparison.as_ref().unwrap().source, Source::Run);
            tap(&mut rt, "pair-2", 0.9);
            assert_eq!(rt.state.selected_gene, Some(2));
            tap(&mut rt, "run", 1.);
            assert_eq!(rt.state.result["perturbation"], "Example compound B");
            assert!(rt.state.comparison.as_ref().unwrap().label.ends_with(" A"));
            tap(&mut rt, "example-kd", 1.1);
            assert_eq!(rt.state.result["kind"], "knockdown");
            tap(&mut rt, "table-tab", 1.2);
            assert_eq!(rt.state.tab, Tab::Table);
            tap(&mut rt, "sample-2", 1.3);
            assert!(rt.state.comparison.is_none() && rt.state.result.is_null());
            assert!(rt.state.treatment.text.is_empty());
            assert!(rt.state.notebook.dirty() && rt.state.history.is_empty());
            assert!(rt.state.bridge.is_none() && rt.state.wake.is_none());
        }
    }

    #[test]
    fn model_switches_and_low_space_never_trigger_downloads() {
        let mut rt = fixture_ui(false);
        tap(&mut rt, "models", 0.1);
        tap(&mut rt, "bf16", 0.2);
        assert!(rt.state.bf16);
        assert_eq!(rt.state.download_total, 15_601_361_305);
        rt.update(|s, tx| {
            s.free_bytes = Some(1);
            tx.instant();
        });
        rt.frame(0.3);
        assert!(!rt.state.enough_space());
        tap(&mut rt, "load", 0.4);
        assert!(rt.state.error.is_empty() && !rt.state.busy && rt.state.bridge.is_none());
        tap(&mut rt, "4bit", 0.5);
        assert!(!rt.state.bf16);
        assert_eq!(rt.state.download_total, 4_489_644_980);
        rt.update(|s, tx| {
            s.cached = Some(true);
            s.free_bytes = Some(0);
            tx.instant();
        });
        rt.frame(0.6);
        assert!(rt.state.enough_space());
        assert_eq!(rt.state.model, "not_loaded");
        assert!(rt.state.bridge.is_none());
    }

    #[test]
    fn bundled_study_page_uses_only_the_app_resources_folder() {
        use std::path::Path;
        let exe = Path::new("/Applications/Cellarium.app/Contents/MacOS/cellarium");
        assert_eq!(
            study_path(exe).unwrap(),
            Path::new("/Applications/Cellarium.app/Contents/Resources/study.html")
        );
    }

    #[test]
    fn project_shortcut_is_reachable_from_a_focused_control() {
        let mut rt = fixture_ui(true);
        tap(&mut rt, "explore", 0.1);
        tap(&mut rt, "filter", 0.2);
        rt.key(rune::KeyEvent {
            key: rune::Key::Command('2'),
            mods: rune::Mods {
                cmd: true,
                ..Default::default()
            },
        });
        rt.frame(0.3);
        assert_eq!(rt.state.page, Page::Projects);
    }

    #[test]
    fn scripted_file_dialogs_round_trip_the_note_and_both_labeled_exports() {
        use rune::FileDialogKind::{Open, Save};
        let folder =
            std::env::temp_dir().join(format!("cellarium-offline-files-{}", std::process::id()));
        std::fs::create_dir(&folder).unwrap();
        let mut rt = fixture_ui(false);
        tap(&mut rt, "explore", 0.1);
        for (i, key, filename) in [
            (0, "export-csv", "demo.csv"),
            (1, "export-json", "demo.json"),
        ] {
            tap(&mut rt, key, 0.2 + i as f64 / 10.);
            assert_eq!(rt.file_dialog().unwrap().0, Save);
            rt.resolve_file_dialog(Some(folder.join(filename))).unwrap();
            rt.frame(0.25 + i as f64 / 10.);
            let export = std::fs::read_to_string(folder.join(filename)).unwrap();
            assert!(
                export.contains("demo")
                    && export.contains("synthetic")
                    && export.contains("arbitrary units")
            );
        }
        tap(&mut rt, "note-gene", 0.4);
        assert!(rt.state.notebook.dirty());
        tap(&mut rt, "project-save", 0.5);
        assert_eq!(rt.file_dialog().unwrap().0, Save);
        rt.resolve_file_dialog(Some(folder.join("project.json")))
            .unwrap();
        rt.frame(0.55);
        assert!(!rt.state.notebook.dirty());
        tap(&mut rt, "project-new", 0.6);
        assert!(rt.state.notebook.notes.text.is_empty());
        tap(&mut rt, "project-open", 0.7);
        assert_eq!(rt.file_dialog().unwrap().0, Open);
        rt.resolve_file_dialog(Some(folder.join("project.json")))
            .unwrap();
        rt.frame(0.75);
        assert!(rt.state.notebook.notes.text.contains("GENE_A"));
        assert!(rt.state.history.is_empty());
        tap(&mut rt, "result-open", 0.8);
        rt.resolve_file_dialog(Some(folder.join("demo.json")))
            .unwrap();
        rt.frame(0.85);
        assert_eq!(rt.state.page, Page::Workspace);
        assert_eq!(rt.state.sample, Experiment::Demo);
        assert!(rt.state.history.is_empty() && rt.state.bridge.is_none());
        for name in ["project.json", "demo.csv", "demo.json"] {
            std::fs::remove_file(folder.join(name)).unwrap();
        }
        std::fs::remove_dir(folder).unwrap();
    }

    #[test]
    fn observed_values_stay_out_of_projects_and_wait_for_confirmation() {
        let mut rt = fixture_ui(true);
        let path = std::env::temp_dir().join(format!(
            "cellarium-observed-fixture-{}.csv",
            std::process::id()
        ));
        assert!(!path.exists());
        rt.update(|s, tx| {
            s.set_result(data::model_fixture());
            tx.instant();
        });
        rt.frame(0.1);
        let csv = format!(
            "gene,expression\n{}",
            rt.state
                .rows
                .iter()
                .rev()
                .map(|r| format!("{},{}", r.gene, r.expression))
                .collect::<Vec<_>>()
                .join("\n")
        );
        project::write_private(&path, csv.as_bytes()).unwrap();
        tap(&mut rt, "compare-tab", 0.2);
        tap(&mut rt, "compare-csv", 0.3);
        rt.resolve_file_dialog(Some(path.clone())).unwrap();
        rt.frame(0.4);
        assert_eq!(
            rt.state.comparison.as_ref().unwrap().source,
            Source::AwaitingConfirmation
        );
        assert!(rt.find("pair-0").is_none());
        tap(&mut rt, "confirm-context", 0.5);
        assert_eq!(
            rt.state.comparison.as_ref().unwrap().source,
            Source::Observed
        );
        assert!(
            rt.state
                .comparison
                .as_ref()
                .unwrap()
                .correlation(&rt.state.rows, Metric::Total)
                .is_some()
        );
        tap(&mut rt, "clear-comparison", 0.6);
        assert!(rt.state.comparison.is_none() && rt.state.bridge.is_none());
        assert_eq!(rt.state.history, vec![data::model_fixture()]);
        std::fs::remove_file(path).unwrap();
    }

    #[test]
    fn incompatible_engines_cannot_replace_results_or_claim_readiness() {
        for old in [json!(null), json!(1), json!("2")] {
            let mut s = State::default();
            s.busy = true;
            apply_event(
                &mut s,
                &json!({"type":"state","version":old,"model":"ready","job":{"id":"fixture","status":"done","result":data::model_fixture()}}),
            );
            assert!(s.engine_mismatch && !s.busy && s.history.is_empty());
            assert_eq!(s.error, ENGINE_MISMATCH);
            s.select_sample(Experiment::Demo);
            assert_eq!(s.result["mode"], "demo");
            s.command(json!({"action":"load"}));
            assert_eq!(s.error, ENGINE_MISMATCH);
            assert!(s.bridge.is_none());
            apply_event(&mut s, &json!({"type":"state","version":2,"model":"ready"}));
            assert_ne!(s.model, "ready");
        }
    }

    #[test]
    fn a_cache_check_reports_disk_and_download_state_without_loading() {
        let mut s = State::default();
        apply_event(
            &mut s,
            &json!({"type":"state","version":2,"model":"not_loaded","cached":true,"cached_bytes":120,"download_bytes":120,"free_bytes":50,"job":{"status":"done","message":"Cached"}}),
        );
        assert_eq!(s.model, "not_loaded");
        assert_eq!(s.cached, Some(true));
        assert_eq!(s.downloaded, 120);
        assert_eq!(s.free_bytes, Some(50));
        assert!(s.enough_space());
        apply_event(
            &mut s,
            &json!({"type":"state","version":2,"model":"loading","cached":false,"cached_bytes":10,"download_bytes":120,"free_bytes":150,"job":{"status":"running","phase":"download","downloaded_bytes":45}}),
        );
        assert!(s.busy);
        assert_eq!(s.downloaded, 45);
        s.pause();
        assert_eq!(s.model, "not_loaded");
        assert!(!s.busy && s.bridge.is_none());
        assert_eq!(s.downloaded, 45);
    }

    #[test]
    fn typed_notes_survive_shortcuts_cancelled_saves_and_unconfirmed_new_projects() {
        // A headless App suppresses OS alerts. Dismissing an unsaved-changes
        // prompt must keep all edits, even if a platform has no dialog backend.
        let size = (980., 680.);
        let app = App::new(AppSpec::new("Keyboard fixture", size, State::default, view));
        let mut rt = app.headless_runtime(size, rune::Env::new(true, 1.));
        rt.state.cached = Some(false);
        rt.state.select_sample(Experiment::Demo);
        rt.frame(0.);
        let key = |rt: &mut rune::Runtime<State>, key: rune::Key, time| {
            rt.key(rune::KeyEvent {
                mods: rune::Mods {
                    cmd: matches!(key, rune::Key::Command(_)),
                    ..Default::default()
                },
                key,
            });
            rt.frame(time);
        };
        tap(&mut rt, "quick-notes", 0.1);
        let note = "A fictional observation";
        key(&mut rt, rune::Key::Text(note.into()), 0.2);
        assert_eq!(rt.state.notebook.notes.text, note);
        key(&mut rt, rune::Key::Command('2'), 0.3);
        assert_eq!(rt.state.page, Page::Projects);
        assert_eq!(rt.state.notebook.notes.text, note);
        tap(&mut rt, "notes", 0.4);
        key(&mut rt, rune::Key::Command('s'), 0.5);
        assert_eq!(rt.file_dialog().unwrap().0, rune::FileDialogKind::Save);
        rt.resolve_file_dialog(None).unwrap();
        rt.frame(0.6);
        assert!(rt.state.notebook.dirty());
        tap(&mut rt, "project-new", 0.7);
        assert_eq!(rt.state.notebook.notes.text, note);
        assert!(rt.state.notebook.dirty());
        tap(&mut rt, "notes", 0.8);
        key(&mut rt, rune::Key::Command('1'), 0.9);
        assert_eq!(rt.state.page, Page::Workspace);
        assert_eq!(rt.state.notebook.notes.text, note);
        tap(&mut rt, "quick-notes", 1.);
        key(&mut rt, rune::Key::Command('f'), 1.1);
        key(&mut rt, rune::Key::Text("GENE_A".into()), 1.2);
        assert_eq!(rt.state.filter.text, "GENE_A");
        assert_eq!(rt.state.notebook.notes.text, note);
        assert!(rt.state.bridge.is_none() && rt.state.wake.is_none());
    }
}
