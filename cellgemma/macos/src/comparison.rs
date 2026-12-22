//! Comparisons use one full, ordered set of gene pairs. The chart and the
//! summary must never depend on the subset visible in the search box.
use super::*;
use std::collections::HashMap;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Source {
    Run,
    AwaitingConfirmation,
    Observed,
}

pub struct Comparison {
    pub source: Source,
    pub label: String,
    /// Values are aligned by validated gene symbol with the selected result.
    pub changes: Vec<f64>,
    pub residuals: Vec<f64>,
    pub out_of_range: bool,
}

const MISSING: &str = "Both files must contain exactly the same gene symbols.";
const PARTIAL: &str = "Compare complete runs only. This result reached its token limit.";

impl Comparison {
    pub fn runs(a: &Value, b: &Value) -> Result<Self, String> {
        let left = data::validate_result(a)?;
        let right = data::validate_result(b)?;
        if a["truncated"] == true || b["truncated"] == true {
            return Err(PARTIAL.into());
        }
        if ["mode", "dataset", "kind", "units", "schema_version"]
            .iter()
            .any(|key| a[*key] != b[*key])
        {
            return Err("Choose a run with the same source, experiment, decoder and units.".into());
        }
        if a["control_fingerprint"] != b["control_fingerprint"] {
            return Err("Control IDs differ. Choose a run with the same starting cell.".into());
        }
        if left.len() != right.len() {
            return Err(MISSING.into());
        }
        let lookup: HashMap<_, _> = right.iter().map(|r| (r.gene.as_str(), r)).collect();
        let mut changes = Vec::with_capacity(left.len());
        let mut residuals = Vec::with_capacity(left.len());
        for row in &left {
            let other = lookup.get(row.gene.as_str()).ok_or(MISSING)?;
            if row.control != other.control || row.baseline != other.baseline {
                return Err("Control values or mean baselines differ by gene.".into());
            }
            changes.push(other.change);
            residuals.push(other.residual);
        }
        let summary = first_line(&b["perturbation"]);
        let label = if b["mode"] == "demo" {
            summary.to_owned()
        } else {
            format!("{summary} · {}", ui::run_details(b))
        };
        Ok(Self {
            source: Source::Run,
            label,
            changes,
            residuals,
            out_of_range: right.iter().any(|r| !(0. ..=100.).contains(&r.expression)),
        })
    }

    pub fn observations(result: &Value, csv: &str) -> Result<Self, String> {
        let rows = data::validate_result(result)?;
        if result["mode"] != "model" {
            return Err("Use a complete model result for measured observations.".into());
        }
        if result["truncated"] == true {
            return Err(PARTIAL.into());
        }
        let (names, expression) = data::parse_csv(csv)?;
        if names.len() != rows.len() {
            return Err(MISSING.into());
        }
        let lookup: HashMap<_, _> = names.into_iter().zip(expression).collect();
        let mut changes = Vec::with_capacity(rows.len());
        let mut residuals = Vec::with_capacity(rows.len());
        for row in rows {
            let observed = lookup.get(&row.gene).ok_or(MISSING)?;
            changes.push(observed - row.control);
            residuals.push(observed - row.baseline);
        }
        Ok(Self {
            source: Source::AwaitingConfirmation,
            label: "Observed expression".into(),
            changes,
            residuals,
            out_of_range: false,
        })
    }

    pub fn confirm(&mut self) {
        if self.source == Source::AwaitingConfirmation {
            self.source = Source::Observed;
        }
    }

    pub fn values(&self, metric: Metric) -> &[f64] {
        match metric {
            Metric::Total => &self.changes,
            Metric::Residual => &self.residuals,
        }
    }

    pub fn correlation(&self, rows: &[GeneRow], metric: Metric) -> Option<f64> {
        if self.source != Source::Observed || rows.len() != self.changes.len() {
            return None;
        }
        let x: Vec<_> = rows.iter().map(|r| metric.at(r)).collect();
        pearson(&x, self.values(metric))
    }
}

fn pearson(x: &[f64], y: &[f64]) -> Option<f64> {
    if x.len() != y.len() || x.len() < 10 {
        return None;
    }
    let mean = |v: &[f64]| v.iter().sum::<f64>() / v.len() as f64;
    let (mx, my) = (mean(x), mean(y));
    let (mut xx, mut yy, mut xy) = (0., 0., 0.);
    let (mut raw_xx, mut raw_yy) = (0., 0.);
    for (a, b) in x.iter().zip(y) {
        let (dx, dy) = (a - mx, b - my);
        xx += dx * dx;
        yy += dy * dy;
        xy += dx * dy;
        raw_xx += a * a;
        raw_yy += b * b;
    }
    // Use the same absolute floor and scale as the browser and engine.
    let near_constant = |centered: f64, raw: f64| centered.sqrt() <= 1e-12 * raw.sqrt().max(1.);
    if near_constant(xx, raw_xx) || near_constant(yy, raw_yy) {
        return None;
    }
    let r = xy / (xx.sqrt() * yy.sqrt());
    r.is_finite().then(|| r.clamp(-1., 1.))
}

impl State {
    pub fn open_tab(&mut self, tab: Tab) {
        self.tab = tab;
        self.table_page = 0;
        self.error.clear();
        if tab == Tab::Compare && self.result["mode"] == "demo" && self.comparison.is_none() {
            let second = !self.result["perturbation"]
                .as_str()
                .unwrap_or("")
                .ends_with(" B");
            self.attach_comparison(Comparison::runs(
                &self.result,
                &data::demo(self.result["kind"] == "knockdown", second),
            ));
        }
    }

    pub fn attach_comparison(&mut self, compared: Result<Comparison, String>) {
        self.comparison = None;
        self.selected_gene = None;
        self.table_page = 0;
        self.filter = TextEdit::new("");
        self.error.clear();
        match compared {
            Ok(c) => self.comparison = Some(c),
            Err(e) => self.error = e,
        }
    }
}

pub fn import(s: &mut State, tx: &mut Tx, observed: bool) {
    if s.busy || s.result["mode"] != "model" || s.result["truncated"] == true {
        return;
    }
    let (title, ext) = if observed {
        ("Open observed normalized expression", "csv")
    } else {
        ("Compare a saved result", "json")
    };
    tx.open_file(
        FileDialogOptions {
            add_to_recent: false,
            title: title.into(),
            ..Default::default()
        }
        .filter(ext, &[ext]),
        move |s: &mut State, answer, _| match answer {
            Ok(Some(path)) if !s.busy && s.tab == Tab::Compare => {
                let compared = if observed {
                    project::read_csv(&path)
                        .and_then(|csv| Comparison::observations(&s.result, &csv))
                } else {
                    project::read_result(&path).and_then(|v| Comparison::runs(&s.result, &v))
                };
                s.attach_comparison(compared);
            }
            Err(_) => s.error = "Could not open the comparison file dialog.".into(),
            _ => {}
        },
    );
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn run_alignment_compares_symbols_instead_of_row_positions() {
        let a = data::demo(false, false);
        let mut b = data::demo(false, true);
        b["rows"].as_array_mut().unwrap().reverse();
        let c = Comparison::runs(&a, &b).unwrap();
        assert_eq!(c.changes[0], 4.4 - 3.);
        assert_eq!(c.changes[7], 2.2 - 3.);
        assert_eq!(
            c.correlation(&data::validate_result(&a).unwrap(), Metric::Total),
            None
        );
        assert!(Comparison::runs(&a, &data::demo(true, true)).is_err());
        assert!(Comparison::runs(&a, &data::model_fixture()).is_err());
    }
    #[test]
    fn rounding_noise_cannot_create_effects_or_a_correlation() {
        let mut run = data::model_fixture();
        let mut csv = String::from("gene,expression\n");
        for (i, row) in run["rows"].as_array_mut().unwrap().iter_mut().enumerate() {
            for name in ["control", "baseline", "expression"] {
                row[name] = json!(10.);
            }
            row["change"] = json!(i as f64 * 1e-7);
            row["residual"] = json!(i as f64 * 1e-7);
            csv.push_str(&format!("{},{}\n", row["gene"].as_str().unwrap(), 10 + i));
        }
        let mut state = State::default();
        state.set_result(run.clone());
        assert_eq!(state.rows.len(), 10);
        let reference = Comparison::runs(&state.result, &run).unwrap();
        let mut measured = Comparison::observations(&run, &csv).unwrap();
        measured.confirm();
        for metric in [Metric::Total, Metric::Residual] {
            assert!(state.rows.iter().all(|r| metric.at(r) == 0.));
            assert_eq!(reference.values(metric), &[0.; 10]);
            assert_eq!(measured.correlation(&state.rows, metric), None);
        }
        let json_rows = state.result["rows"].as_array().unwrap();
        assert!(
            json_rows
                .iter()
                .all(|r| r["change"] == 0. && r["residual"] == 0.)
        );
        assert_eq!(state.history, vec![state.result]);
        let bytes = data::export_csv(&run).unwrap();
        for row in csv::Reader::from_reader(bytes.as_slice()).records() {
            let row = row.unwrap();
            assert_eq!((&row[4], &row[5]), ("0", "0"));
        }
    }

    #[test]
    fn reject_shared_ids_with_changed_controls_baselines_or_genes() {
        let a = data::model_fixture();
        for (k, v) in [
            ("truncated", json!(true)),
            (
                "control_fingerprint",
                json!(format!("sha256:{}", "b".repeat(64))),
            ),
        ] {
            let mut b = a.clone();
            b[k] = v;
            assert!(Comparison::runs(&a, &b).is_err());
        }
        for (key, value) in [
            ("gene", json!("OTHER")),
            ("control", json!(3.01)),
            ("baseline", json!(3.1)),
        ] {
            let mut b = a.clone();
            b["rows"][0][key] = value;
            if key == "control" {
                b["rows"][0]["change"] = json!(2.09);
            }
            if key == "baseline" {
                b["rows"][0]["residual"] = json!(2.0);
            }
            assert!(data::validate_result(&b).is_ok());
            assert!(Comparison::runs(&a, &b).is_err());
        }
    }
    #[test]
    fn observations_need_complete_valid_results_a_full_match_and_confirmation() {
        let mut a = data::model_fixture();
        let rows = data::validate_result(&a).unwrap();
        let csv = format!(
            "gene,expression\n{}",
            rows.iter()
                .rev()
                .map(|r| format!("{},{}", r.gene, r.expression))
                .collect::<Vec<_>>()
                .join("\n")
        );
        assert!(Comparison::observations(&data::demo(false, false), &csv).is_err());
        assert!(Comparison::observations(&a, &csv.replace("GENE_A", "OTHER")).is_err());
        assert!(Comparison::observations(&a, &format!("{csv}\nEXTRA,1")).is_err());
        let mut c = Comparison::observations(&a, &csv).unwrap();
        assert_eq!(c.source, Source::AwaitingConfirmation);
        assert_eq!(c.correlation(&rows, Metric::Total), None);
        c.confirm();
        assert_eq!(c.source, Source::Observed);
        for metric in [Metric::Total, Metric::Residual] {
            assert!((c.correlation(&rows, metric).unwrap() - 1.).abs() < 1e-12);
        }
        a["truncated"] = json!(true);
        assert!(Comparison::observations(&a, &csv).is_err());
    }
    #[test]
    fn pearson_guards_missing_constant_and_small_samples() {
        let x: Vec<_> = (0..10).map(|v| v as f64).collect();
        let y: Vec<_> = x.iter().rev().copied().collect();
        assert!((pearson(&x, &y).unwrap() + 1.).abs() < 1e-12);
        assert_eq!(pearson(&x, &[0.1; 10]), None);
        assert_eq!(pearson(&x, &[f64::NAN; 10]), None);
        assert_eq!(pearson(&x, &x[..9]), None);
        assert_eq!(pearson(&x[..9], &x[..9]), None);
    }

    #[test]
    fn pearson_checks_each_centered_norm_relative_to_its_own_raw_norm() {
        let signal = [1., -1., 0., 0., 0., 0., 0., 0., 0., 0.];
        for (offset, magnitude, suppress) in [
            (0., 5e-13, true),
            (0., 1e-12, false),
            (10., 2e-11, true),
            (10., 3e-11, false),
        ] {
            let comparison = signal.map(|v| offset + magnitude * v);
            assert_eq!(pearson(&signal, &comparison).is_none(), suppress);
            assert_eq!(pearson(&comparison, &signal).is_none(), suppress);
        }
    }

    #[test]
    fn a_json_round_trip_preserves_python_float32_controls() {
        let mut a = data::model_fixture();
        for (i, r) in a["rows"].as_array_mut().unwrap().iter_mut().enumerate() {
            let control = f64::from((i as f32 + 0.1234) * 0.31415924);
            let expression = r["expression"].as_f64().unwrap();
            r["control"] = json!(control);
            r["change"] = json!(expression - control);
        }
        let b: Value = serde_json::from_slice(&serde_json::to_vec_pretty(&a).unwrap()).unwrap();
        assert_eq!(a, b);
        assert!(Comparison::runs(&a, &b).is_ok());
    }
}
