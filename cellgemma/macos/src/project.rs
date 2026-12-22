use super::*;
use rune::{MessageButton, MessageDialog};
use serde::{Deserialize, Serialize};
use std::fs::{File, OpenOptions};
use std::io::{Read, Write};
use std::path::Path;

pub const MAX_RUNS: usize = 8;
const MAX_PROJECT_BYTES: usize = 96_000_000;
pub const MAX_RUN_BYTES: usize = 16_000_000;
pub const MAX_CSV_BYTES: usize = 2_000_000;

#[derive(Serialize, Deserialize)]
struct Document<R> {
    format: String,
    version: u8,
    title: String,
    notes: String,
    runs: R,
}

type ProjectFile = Document<Vec<Value>>;

impl<R> Document<R> {
    fn check_text(&self) -> Result<(), String> {
        if self.title.trim().is_empty()
            || self.title.chars().count() > 120
            || self.title.contains(['\n', '\r'])
        {
            return Err("Give the project a one-line name of 1–120 characters.".into());
        }
        if self.notes.chars().count() > 100_000 {
            return Err("Keep project notes within 100,000 characters.".into());
        }
        Ok(())
    }
}

impl ProjectFile {
    fn parse(bytes: &[u8]) -> Result<Self, String> {
        let mut doc: Self =
            serde_json::from_slice(bytes).map_err(|_| "Open a Cellarium project JSON file.")?;
        if doc.format != "cellarium-project" || doc.version != 1 || doc.runs.len() > MAX_RUNS {
            return Err("Use a Cellarium v1 project containing up to eight runs.".into());
        }
        doc.check_text()?;
        for entry in &mut doc.runs {
            if entry["mode"] != "model" {
                return Err(
                    "Project runs must be model results. Open a fictional example in Workspace."
                        .into(),
                );
            }
            data::normalize_result(entry)?;
        }
        Ok(doc)
    }
}

pub struct Notebook {
    pub title: TextEdit,
    pub notes: TextEdit,
    saved_title: String,
    saved_notes: String,
    pub runs_changed: bool,
}

impl Default for Notebook {
    fn default() -> Self {
        Self::new("Untitled project".into(), String::new())
    }
}

impl Notebook {
    fn new(title: String, notes: String) -> Self {
        Self {
            title: TextEdit::new(&title),
            notes: TextEdit::new(&notes),
            saved_title: title,
            saved_notes: notes,
            runs_changed: false,
        }
    }
    pub fn dirty(&self) -> bool {
        self.runs_changed
            || self.title.text != self.saved_title
            || self.notes.text != self.saved_notes
    }
    fn encode(&self, runs: &[Value]) -> Result<Vec<u8>, String> {
        let doc = Document {
            format: "cellarium-project".into(),
            version: 1,
            title: self.title.text.clone(),
            notes: self.notes.text.clone(),
            runs,
        };
        doc.check_text()?;
        let bytes = serde_json::to_vec(&doc).map_err(|_| "Cannot encode this project.")?;
        if bytes.len() > MAX_PROJECT_BYTES {
            return Err(
                "The project exceeds 96 MB. Export individual runs or start a smaller project."
                    .into(),
            );
        }
        Ok(bytes)
    }
    pub fn may_discard(&self) -> bool {
        !self.dirty()
            || MessageDialog::warning("Discard unsaved project changes?")
                .detail("Choose Keep Editing to save your notes and model results in Projects.")
                .button(MessageButton::cancel("Keep Editing"))
                .button(MessageButton::destructive("Discard Changes"))
                .show()
                == Some(1)
    }
    pub fn append(&mut self, text: &str) {
        let prefix = if self.notes.text.is_empty() {
            ""
        } else {
            "\n\n"
        };
        self.notes.set_caret(self.notes.text.len());
        self.notes.insert(&format!("{prefix}{text}"));
    }
}

pub fn read_limited(path: &Path, limit: usize) -> Result<Vec<u8>, String> {
    let file = File::open(path).map_err(|_| "This file could not be opened.")?;
    let meta = file
        .metadata()
        .map_err(|_| "Cannot read file information.")?;
    if !meta.is_file() || meta.len() > limit as u64 {
        return Err(format!("Choose a file up to {} MB.", limit / 1_000_000));
    }
    let mut bytes = Vec::with_capacity(meta.len() as usize);
    file.take((limit + 1) as u64)
        .read_to_end(&mut bytes)
        .map_err(|_| "Cannot read this file.")?;
    if bytes.len() > limit {
        return Err("The file is too large.".into());
    }
    Ok(bytes)
}
pub fn read_csv(path: &Path) -> Result<String, String> {
    String::from_utf8(read_limited(path, MAX_CSV_BYTES)?)
        .map_err(|_| "Save the CSV as UTF-8 text.".into())
}
pub fn read_result(path: &Path) -> Result<Value, String> {
    let bytes = read_limited(path, MAX_RUN_BYTES)?;
    let mut v: Value =
        serde_json::from_slice(&bytes).map_err(|_| "Choose a v2 result JSON file.")?;
    data::normalize_result(&mut v)?;
    Ok(v)
}

// The user chooses each destination. A same-directory temporary file keeps
// the previous copy intact if a write fails, with owner-only permissions.
pub fn write_private(path: &Path, bytes: &[u8]) -> Result<(), String> {
    use std::time::{SystemTime, UNIX_EPOCH};
    let parent = path.parent().ok_or("Choose a local folder.")?;
    let nonce = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let temp = parent.join(format!(".cellarium-{}-{nonce}.tmp", std::process::id()));
    let mut options = OpenOptions::new();
    options.create_new(true).write(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut output = options
        .open(&temp)
        .map_err(|_| "Choose a writable local folder.")?;
    let result = output
        .write_all(bytes)
        .and_then(|_| output.sync_all())
        .and_then(|_| std::fs::rename(&temp, path));
    if result.is_err() {
        let _ = std::fs::remove_file(temp);
        return Err("Could not save this file. Check free space and folder permissions.".into());
    }
    Ok(())
}

pub fn save(s: &mut State, tx: &mut Tx) {
    if s.busy {
        return;
    }
    let bytes = match s.notebook.encode(&s.history) {
        Ok(v) => v,
        Err(e) => {
            s.error = e;
            return;
        }
    };
    let title = s.notebook.title.text.clone();
    let notes = s.notebook.notes.text.clone();
    tx.save_file(
        FileDialogOptions {
            add_to_recent: false,
            title: "Save unencrypted project with notes and results".into(),
            file_name: Some("cellarium-project.json".into()),
            ..Default::default()
        }
        .filter("Cellarium project", &["json"]),
        move |s: &mut State, answer, _| match answer {
            Ok(Some(path)) => match write_private(&path, &bytes) {
                Ok(()) => {
                    s.notebook.saved_title = title.clone();
                    s.notebook.saved_notes = notes.clone();
                    s.notebook.runs_changed = false;
                    s.error.clear();
                    s.status = "Project saved locally.".into();
                }
                Err(e) => s.error = e,
            },
            Ok(None) => {}
            Err(_) => s.error = "Could not open the save dialog.".into(),
        },
    );
}

fn replace(s: &mut State, doc: Option<ProjectFile>) {
    s.clear_control();
    s.sample = Experiment::Tahoe;
    s.treatment = TextEdit::new(DRUG);
    s.gene = TextEdit::new("");
    s.history.clear();
    if let Some(doc) = doc {
        s.notebook = Notebook::new(doc.title, doc.notes);
        s.history = doc.runs;
        s.status = "Project opened for review.".into();
    } else {
        s.notebook = Notebook::default();
        s.status = "New project in memory.".into();
    }
}

pub fn create(s: &mut State, _: &mut Tx) {
    if !s.busy && s.notebook.may_discard() {
        replace(s, None);
    }
}

pub fn open(s: &mut State, tx: &mut Tx) {
    if s.busy {
        return;
    }
    tx.open_file(
        FileDialogOptions {
            add_to_recent: false,
            title: "Open a Cellarium project".into(),
            ..Default::default()
        }
        .filter("Cellarium project", &["json"]),
        |s: &mut State, answer, _| match answer {
            Ok(Some(path)) if !s.busy => {
                match read_limited(&path, MAX_PROJECT_BYTES)
                    .and_then(|bytes| ProjectFile::parse(&bytes))
                {
                    Ok(doc) if s.notebook.may_discard() => replace(s, Some(doc)),
                    Ok(_) => {}
                    Err(e) => s.error = e,
                }
            }
            Err(_) => s.error = "Could not open the project dialog.".into(),
            _ => {}
        },
    );
}

pub fn may_add_run(s: &State) -> bool {
    s.history.len() < MAX_RUNS
        || MessageDialog::warning("Replace the oldest project result?")
            .detail("Projects hold eight runs. Save a copy first to keep the current set.")
            .button(MessageButton::cancel("Cancel"))
            .button(MessageButton::destructive("Replace oldest"))
            .show()
            == Some(1)
}

pub fn review(s: &mut State, result: Value, importing: bool) {
    if s.busy {
        return;
    }
    let sample = match result["dataset"].as_str() {
        Some("tahoe") => Experiment::Tahoe,
        Some("k562") => Experiment::K562,
        _ => Experiment::Demo,
    };
    if importing && sample != Experiment::Demo && !may_add_run(s) {
        return;
    }
    if sample != s.sample {
        s.select_sample(sample);
    }
    if importing {
        s.set_result(result);
    } else {
        s.display_result(result);
    }
    s.page = Page::Workspace;
}

pub fn remove(s: &mut State, index: usize) {
    if s.busy || index >= s.history.len() {
        return;
    }
    if MessageDialog::warning("Remove this result from the project?")
        .detail("Any saved files remain unchanged. Your notes will be kept.")
        .button(MessageButton::cancel("Keep"))
        .button(MessageButton::destructive("Remove"))
        .show()
        != Some(1)
    {
        return;
    }
    let removed = s.history.remove(index);
    s.notebook.runs_changed = true;
    if s.result == removed {
        s.result = Value::Null;
        s.rows.clear();
        s.selected_gene = None;
        s.table_page = 0;
        s.tab = Tab::Chart;
        s.comparison = None;
        s.filter = TextEdit::new("");
    } else if s.result["mode"] == "model"
        && s.comparison
            .as_ref()
            .is_some_and(|c| c.source == Source::Run)
    {
        s.comparison = None;
    }
    s.status = "Result removed from this project.".into();
}

pub fn add_result(s: &mut State, tx: &mut Tx) {
    if s.busy {
        return;
    }
    tx.open_file(
        FileDialogOptions {
            add_to_recent: false,
            title: "Open a saved result".into(),
            ..Default::default()
        }
        .filter("Result JSON", &["json"]),
        |s: &mut State, answer, _| match answer {
            Ok(Some(path)) if !s.busy => match read_result(&path) {
                Ok(result) => review(s, result, true),
                Err(e) => s.error = e,
            },
            Err(_) => s.error = "Could not open the result dialog.".into(),
            _ => {}
        },
    );
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn project_round_trip_keeps_notes_and_valid_runs_without_input_paths() {
        let mut s = State::default();
        s.notebook.title = TextEdit::new("Course project");
        s.notebook.append("Part one");
        s.notebook.append("Part two");
        s.imported_name = "do-not-save-fixture-path.csv".into();
        s.set_result(data::model_fixture());
        assert!(s.notebook.dirty());
        let bytes = s.notebook.encode(&s.history).unwrap();
        assert!(!String::from_utf8_lossy(&bytes).contains("do-not-save"));
        let doc = ProjectFile::parse(&bytes).unwrap();
        replace(&mut s, Some(doc));
        assert_eq!(s.notebook.title.text, "Course project");
        assert_eq!(s.notebook.notes.text, "Part one\n\nPart two");
        assert_eq!(s.history.len(), 1);
        assert!(s.imported_name.is_empty());
        assert!(s.result.is_null());
        assert!(!s.notebook.dirty());
    }
    #[test]
    fn standalone_and_project_imports_only_reexport_recognized_fields() {
        let expected = data::model_fixture();
        let mut input = expected.clone();
        input["unrelated"] = json!({"fixture":"omit-me"});
        input["rows"][0]["annotation"] = json!("omit-me");
        input["rows"][0]["change"] = json!(2.1000001);
        input["rows"][0]["residual"] = json!(1.8999999);
        let path = std::env::temp_dir().join(format!(
            "cellarium-result-fixture-{}.json",
            std::process::id()
        ));
        assert!(!path.exists());
        write_private(&path, &serde_json::to_vec(&input).unwrap()).unwrap();
        let result = read_result(&path).unwrap();
        std::fs::remove_file(path).unwrap();
        assert_eq!(result, expected);

        let mut state = State::default();
        state.set_result(input.clone());
        assert_eq!(state.result, expected);
        assert_eq!(state.history, vec![expected.clone()]);

        let project = json!({
            "format":"cellarium-project", "version":1, "title":"Test", "notes":"Keep me",
            "unused":"omit-me", "runs":[input]
        });
        let doc = ProjectFile::parse(&serde_json::to_vec(&project).unwrap()).unwrap();
        replace(&mut state, Some(doc));
        assert_eq!(state.history, vec![expected]);
        let bytes = state.notebook.encode(&state.history).unwrap();
        let text = std::str::from_utf8(&bytes).unwrap();
        assert!(!text.contains("omit-me"));
        assert!(text.contains("Keep me"));
    }

    #[test]
    fn invalid_or_mixed_projects_are_rejected_as_a_whole() {
        let note = Notebook::default();
        for runs in [
            vec![data::model_fixture(); 9],
            vec![data::model_fixture(), data::demo(false, false)],
        ] {
            let bytes = note.encode(&runs).unwrap();
            assert!(ProjectFile::parse(&bytes).is_err());
        }
        let mut object: Value = serde_json::from_slice(&note.encode(&[]).unwrap()).unwrap();
        object["version"] = json!(2);
        assert!(ProjectFile::parse(object.to_string().as_bytes()).is_err());
        object["version"] = json!(1);
        object["title"] = json!(" ");
        assert!(ProjectFile::parse(object.to_string().as_bytes()).is_err());
    }
    #[cfg(unix)]
    #[test]
    fn project_writes_are_owner_only_and_imports_size_limited() {
        use std::os::unix::fs::PermissionsExt;
        let path =
            std::env::temp_dir().join(format!("cellarium-fixture-{}.json", std::process::id()));
        assert!(!path.exists());
        write_private(&path, b"example").unwrap();
        assert_eq!(
            std::fs::metadata(&path).unwrap().permissions().mode() & 0o777,
            0o600
        );
        assert!(read_limited(&path, 6).is_err());
        assert_eq!(read_limited(&path, 7).unwrap(), b"example");
        std::fs::remove_file(path).unwrap();
    }
}
