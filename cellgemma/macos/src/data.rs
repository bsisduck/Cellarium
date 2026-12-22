use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::HashSet;

const MODEL_UNITS: &str = "difference in normalized log1p expression (prediction − control)";
const DEMO_CONTROL: &str = "demo:synthetic-v2";

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct GeneRow {
    pub gene: String,
    pub control: f64,
    pub baseline: f64,
    pub expression: f64,
    pub residual: f64,
    pub change: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub residual_direction: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub residual_rank: Option<u32>,
}

pub fn demo(knockdown: bool, second: bool) -> Value {
    let changes = match (knockdown, second) {
        (false, false) => [2.1, 1.6, 1.2, 0.7, -0.55, -0.9, -1.3, -1.8],
        (false, true) => [1.4, 1.9, -0.6, 0.3, -1.1, 0.5, -1.7, -0.8],
        (true, false) => [1.4, -1.7, 0.6, -0.4, 1.1, -0.8, 1.9, -1.2],
        (true, true) => [1.1, -1.3, 1.6, -0.6, 0.15, 0.4, 1.3, -1.8],
    };
    let kind = if knockdown { "knockdown" } else { "drug" };
    let example = if knockdown { "knockdown" } else { "compound" };
    let letter = if second { 'B' } else { 'A' };
    let rows: Vec<Value> = changes
        .iter()
        .enumerate()
        .map(|(i, v)| {
            let expression = 3. + v;
            json!({
                "gene": format!("GENE_{}", (b'A' + i as u8) as char), "control":3., "baseline":3.2,
                "expression":expression, "change":expression - 3., "residual":expression - 3.2
            })
        })
        .collect();
    json!({"schema_version":2, "mode":"demo", "dataset":"synthetic", "kind":kind,
        "control_fingerprint":DEMO_CONTROL, "rows":rows, "truncated":false,
        "perturbation":format!("Example {example} {letter}"),
        "notice":"Fictional values for exploring the interface. No model was run.",
        "provenance":"Hand-authored interface example", "raw":"", "units":"arbitrary units"})
}

// Tolerate a rounded export only at the input boundary. All consumers use
// differences recomputed from the authoritative expression and references.
fn matches_difference(value: f64, expected: f64) -> bool {
    (value - expected).abs() <= 1e-6 * expected.abs().max(1.)
}

fn valid_control_id(value: &Value) -> bool {
    value
        .as_str()
        .and_then(|v| v.strip_prefix("sha256:"))
        .is_some_and(|id| {
            id.len() == 64
                && id
                    .bytes()
                    .all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase())
        })
}

fn validate_generation(value: &Value) -> Result<(), String> {
    if !value["model_repo"]
        .as_str()
        .is_some_and(|s| !s.trim().is_empty() && s.len() <= 512)
        || value
            .get("model_revision")
            .is_some_and(|r| !r.is_string() && !r.is_null())
    {
        return Err("Missing or invalid model source or revision.".into());
    }
    for (name, min, max, integer, required) in [
        ("seed", 0., 2_147_483_647., true, true),
        ("tokens", 0., 8192., true, true),
        ("max_tokens", 32., 8192., true, false),
        ("temperature", 0., 2., false, false),
        ("seconds", 0., 9_007_199_254_740_991., false, false),
    ] {
        if !required && value.get(name).is_none() {
            continue;
        }
        if !value[name]
            .as_f64()
            .is_some_and(|v| (min..=max).contains(&v) && (!integer || v.fract() == 0.))
        {
            return Err(format!("Missing or invalid generation field {name}."));
        }
    }
    Ok(())
}

pub fn validate_result(value: &Value) -> Result<Vec<GeneRow>, String> {
    if value["schema_version"] != 2 || !value["truncated"].is_boolean() {
        return Err("Open a Cellarium v2 result with a completion flag.".into());
    }
    let demo = value["mode"] == "demo";
    let coherent = if demo {
        value["dataset"] == "synthetic"
            && value["units"] == "arbitrary units"
            && value["control_fingerprint"] == DEMO_CONTROL
            && matches!(value["kind"].as_str(), Some("drug" | "knockdown"))
    } else {
        value["mode"] == "model"
            && value["units"] == MODEL_UNITS
            && valid_control_id(&value["control_fingerprint"])
            && matches!(
                (value["dataset"].as_str(), value["kind"].as_str()),
                (Some("tahoe"), Some("drug")) | (Some("k562"), Some("knockdown"))
            )
    };
    if !coherent {
        return Err("Check the source, decoder, experiment, units and control ID.".into());
    }
    for key in ["perturbation", "provenance"] {
        if !value[key]
            .as_str()
            .is_some_and(|s| !s.trim().is_empty() && s.len() <= 100_000)
        {
            return Err(format!("Missing or invalid result {key}."));
        }
    }
    for key in ["notice", "raw"] {
        if value.get(key).is_some_and(|v| !v.is_string()) {
            return Err(format!("Invalid result {key}."));
        }
    }
    if !demo {
        validate_generation(value)?;
    }
    let source = value["rows"].as_array().ok_or("Missing gene rows.")?;
    if !(if demo { 8..=8 } else { 10..=30_000 }).contains(&source.len()) {
        return Err("Unexpected gene count for this source.".into());
    }
    let mut seen = HashSet::with_capacity(source.len());
    let mut rows = Vec::with_capacity(source.len());
    for (i, entry) in source.iter().enumerate() {
        let mut row: GeneRow =
            GeneRow::deserialize(entry).map_err(|_| format!("Incomplete gene row {}.", i + 1))?;
        let valid_rank = matches!(
            (row.residual_direction.as_deref(), row.residual_rank),
            (None, None) | (Some("up" | "down"), Some(1..=8192))
        );
        if !valid_gene(&row.gene)
            || row.gene.bytes().any(|c| c.is_ascii_lowercase())
            || !seen.insert(entry["gene"].as_str().unwrap_or_default())
            || !valid_rank
        {
            return Err(format!(
                "Invalid or duplicate gene or rank at row {}.",
                i + 1
            ));
        }
        // Predictions may lie outside the normalized input range. Display
        // their original values with a warning instead of clipping the plot.
        if !(0. ..=100.).contains(&row.control)
            || row.baseline < 0.
            || [row.baseline, row.expression, row.change, row.residual]
                .iter()
                .any(|v| !(*v as f32).is_finite())
            || !matches_difference(row.residual, row.expression - row.baseline)
            || !matches_difference(row.change, row.expression - row.control)
        {
            return Err(format!(
                "Check control, baseline, residual and total change at row {}.",
                i + 1
            ));
        }
        row.change = row.expression - row.control;
        row.residual = row.expression - row.baseline;
        rows.push(row);
    }
    Ok(rows)
}

// Only this allowlist and the typed gene rows can reach the project history
// and full JSON exports. A file can contain unrelated private annotations.
pub fn normalize_result(value: &mut Value) -> Result<Vec<GeneRow>, String> {
    let rows = validate_result(value)?;
    let model = value["mode"] == "model";
    let fields = value.as_object_mut().ok_or("Missing result object.")?;
    fields.retain(|name, _| {
        matches!(
            name.as_str(),
            "schema_version"
                | "mode"
                | "kind"
                | "dataset"
                | "units"
                | "control_fingerprint"
                | "provenance"
                | "perturbation"
                | "notice"
                | "raw"
                | "truncated"
        ) || (model
            && matches!(
                name.as_str(),
                "model_repo"
                    | "model_revision"
                    | "seconds"
                    | "tokens"
                    | "max_tokens"
                    | "temperature"
                    | "seed"
            ))
    });
    fields.entry("notice").or_insert_with(|| {
        if model {
            json!("Unverified research prediction.")
        } else {
            json!("Fictional interface example.")
        }
    });
    fields.entry("raw").or_insert_with(|| json!(""));
    fields.insert(
        "rows".into(),
        serde_json::to_value(&rows).map_err(|_| "Cannot encode gene rows.")?,
    );
    Ok(rows)
}

pub fn valid_gene(gene: &str) -> bool {
    let mut chars = gene.bytes();
    gene.len() <= 40
        && gene.is_ascii()
        && chars.next().is_some_and(|c| c.is_ascii_alphanumeric())
        && chars.all(|c| c.is_ascii_alphanumeric() || b"._-".contains(&c))
}

pub fn parse_csv(content: &str) -> Result<(Vec<String>, Vec<f64>), String> {
    if content.len() > 2_000_000 {
        return Err("CSV exceeds 2 MB.".into());
    }
    // These two columns cannot contain commas, escaped quotes or line
    // breaks. Reject broken quoting that a permissive CSV reader can repair.
    let mut lines = content
        .trim_start_matches('\u{feff}')
        .lines()
        .enumerate()
        .filter(|(_, row)| !row.trim().is_empty());
    let fields = |line: &str, index| -> Result<[String; 2], String> {
        let invalid = || format!("Expected two CSV fields on row {}.", index + 1);
        let mut parts = line.split(',');
        let mut next = || {
            let item = parts.next().ok_or_else(invalid)?.trim();
            let item = item
                .strip_prefix('"')
                .and_then(|v| v.strip_suffix('"'))
                .unwrap_or(item)
                .trim();
            if item.contains('"') {
                return Err(invalid());
            }
            Ok(item.to_owned())
        };
        let pair = [next()?, next()?];
        if parts.next().is_some() {
            return Err(invalid());
        }
        Ok(pair)
    };
    let header = "Expected CSV header gene,expression.";
    let (index, line) = lines.next().ok_or(header)?;
    if fields(line, index)?.map(|s| s.to_ascii_lowercase()) != ["gene", "expression"] {
        return Err(header.into());
    }
    let mut genes = vec![];
    let mut values = vec![];
    let mut seen = HashSet::new();
    for (index, line) in lines {
        let [gene, raw] = fields(line, index)?;
        let gene = gene.to_ascii_uppercase();
        if !valid_gene(&gene) || !seen.insert(gene.clone()) {
            return Err(format!("Invalid or duplicate gene on row {}.", index + 1));
        }
        let value: f64 = raw
            .parse()
            .map_err(|_| format!("Invalid number on row {}.", index + 1))?;
        if !value.is_finite() || !(0. ..=100.).contains(&value) {
            return Err(format!(
                "Expected normalized log1p expression between 0 and 100 on row {}.",
                index + 1
            ));
        }
        genes.push(gene);
        values.push(value);
        if genes.len() > 30000 {
            return Err("Maximum 30,000 genes.".into());
        }
    }
    if genes.len() < 10 {
        return Err("Include at least 10 genes with normalized log1p values.".into());
    }
    Ok((genes, values))
}

pub fn export_csv(result: &Value) -> Result<Vec<u8>, String> {
    let rows = validate_result(result)?;
    let mut writer = csv::Writer::from_writer(Vec::new());
    writer
        .write_record([
            "gene",
            "control",
            "baseline",
            "predicted_expression",
            "residual",
            "change",
            "residual_direction",
            "residual_rank",
            "mode",
            "dataset",
            "kind",
            "units",
            "truncated",
            "control_fingerprint",
            "schema_version",
        ])
        .map_err(|e| e.to_string())?;
    for row in rows {
        writer
            .write_record([
                row.gene,
                row.control.to_string(),
                row.baseline.to_string(),
                row.expression.to_string(),
                row.residual.to_string(),
                row.change.to_string(),
                row.residual_direction.unwrap_or_default(),
                row.residual_rank.map(|v| v.to_string()).unwrap_or_default(),
                result["mode"].as_str().unwrap_or("").into(),
                result["dataset"].as_str().unwrap_or("").into(),
                result["kind"].as_str().unwrap_or("").into(),
                result["units"].as_str().unwrap_or("").into(),
                result["truncated"].to_string(),
                result["control_fingerprint"].as_str().unwrap_or("").into(),
                result["schema_version"].to_string(),
            ])
            .map_err(|e| e.to_string())?;
    }
    writer.into_inner().map_err(|e| e.to_string())
}

#[cfg(test)]
pub fn model_fixture() -> Value {
    let mut value = demo(false, false);
    value["mode"] = json!("model");
    value["dataset"] = json!("tahoe");
    value["units"] = json!(MODEL_UNITS);
    value["control_fingerprint"] = json!(format!("sha256:{}", "a".repeat(64)));
    value["model_repo"] = json!("fixture");
    value["seed"] = json!(42);
    value["tokens"] = json!(100);
    for gene in ["GENE_I", "GENE_J"] {
        value["rows"].as_array_mut().unwrap().push(json!({
            "gene":gene, "control":3., "baseline":3.2, "expression":3.2, "residual":0., "change":3.2 - 3.
        }));
    }
    value
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn demo_exports_are_labeled() {
        let csv = String::from_utf8(export_csv(&demo(false, false)).unwrap()).unwrap();
        assert!(csv.contains("demo,synthetic,drug,arbitrary units"));
    }
    #[test]
    fn malformed_data_is_rejected() {
        assert!(parse_csv("gene,expression\nACTB,NaN").is_err());
        let csv = format!(
            "gene,expression\n{}",
            (0..10)
                .map(|i| format!("G{i},1.2"))
                .collect::<Vec<_>>()
                .join("\n")
        );
        assert_eq!(parse_csv(&csv).unwrap().0.len(), 10);
        assert!(parse_csv(&csv.replace("G9", "G0")).is_err());
    }

    #[test]
    fn imports_require_a_header_safe_symbols_and_decimal_values() {
        let ten = (0..10)
            .map(|i| format!(r#""g{i}", "1.2e-2""#))
            .collect::<Vec<_>>()
            .join("\r\n");
        let csv = format!("\u{feff}\"gene\",expression\r\n{ten}\r\n");
        let (names, values) = parse_csv(&csv).unwrap();
        assert_eq!(names[0], "G0");
        assert_eq!(parse_csv(&csv.to_uppercase()).unwrap().0, names);
        assert_eq!(values, vec![0.012; 10]);
        for bad in [
            "-G1", ".G1", "_G1", "=G1", "g0", "ß", "", "a@b", "a,b", "a\"b",
        ] {
            assert!(parse_csv(&csv.replace("g1", bad)).is_err(), "{bad}");
        }
        for bad in [
            "NaN", "inf", "1e500", "-1", "100.01", "0x10", "1_2", "", "1\"2",
        ] {
            assert!(parse_csv(&csv.replace("1.2e-2", bad)).is_err(), "{bad}");
        }
        assert!(parse_csv(&csv.replace("\"gene\"", "symbol")).is_err());
        assert!(parse_csv(&csv.replace("expression", "expression,other")).is_err());
        assert!(parse_csv(&csv.replace("\"g1\"", "\"g1")).is_err());
        assert!(parse_csv(&csv.replace("g1", &"a".repeat(41))).is_err());
        assert!(parse_csv(&csv.replace("g1", &"a".repeat(40))).is_ok());
    }

    #[test]
    fn four_examples_share_controls_and_export_distinct_quantities() {
        for kd in [false, true] {
            for second in [false, true] {
                let v = demo(kd, second);
                let csv = export_csv(&v).unwrap();
                let mut reader = csv::Reader::from_reader(csv.as_slice());
                assert_eq!(
                    reader
                        .headers()
                        .unwrap()
                        .iter()
                        .collect::<Vec<_>>()
                        .join(","),
                    "gene,control,baseline,predicted_expression,residual,change,residual_direction,residual_rank,mode,dataset,kind,units,truncated,control_fingerprint,schema_version"
                );
                let rows = validate_result(&v).unwrap();
                assert_eq!(rows.len(), 8);
                for (record, gene) in reader.records().zip(rows) {
                    let record = record.unwrap();
                    assert_eq!(record[4].parse::<f64>().unwrap(), gene.residual);
                    assert_eq!(record[5].parse::<f64>().unwrap(), gene.change);
                    assert!(gene.residual_rank.is_none());
                }
            }
        }
    }

    #[test]
    fn python_model_metadata_and_optional_generated_ranks_survive_normalization() {
        for revision in [json!(null), json!("fixture-revision")] {
            let mut value = model_fixture();
            value["model_revision"] = revision;
            value["seconds"] = json!(1.25);
            value["max_tokens"] = json!(512);
            value["temperature"] = json!(0.25);
            value["raw"] = json!("synthetic output");
            value["notice"] = json!("Fixture only");
            value["rows"][0]["residual_direction"] = json!("up");
            value["rows"][0]["residual_rank"] = json!(1);
            let before = value.clone();
            normalize_result(&mut value).unwrap();
            assert_eq!(value, before);
        }
        let mut demo = demo(false, false);
        demo["seed"] = json!(42);
        demo["model_repo"] = json!("fixture");
        demo.as_object_mut().unwrap().remove("notice");
        demo.as_object_mut().unwrap().remove("raw");
        normalize_result(&mut demo).unwrap();
        assert!(demo.get("seed").is_none() && demo.get("model_repo").is_none());
        assert_eq!(demo["notice"], "Fictional interface example.");
        assert_eq!(demo["raw"], "");
    }

    #[test]
    fn malformed_generation_metadata_cannot_enter_history_or_csv() {
        for (key, value) in [
            ("model_repo", json!("  ")),
            ("model_repo", json!("a".repeat(513))),
            ("model_revision", json!({})),
            ("notice", json!(null)),
            ("raw", json!(["text"])),
            ("seconds", json!(-0.1)),
            ("seconds", json!(9_007_199_254_740_992_u64)),
            ("temperature", json!(2.01)),
            ("temperature", json!("1")),
            ("seed", json!(2_147_483_648_u64)),
            ("seed", json!(-1)),
            ("tokens", json!(0.5)),
            ("tokens", json!(8193)),
            ("max_tokens", json!(31)),
            ("max_tokens", json!(500.5)),
            ("max_tokens", json!(8193)),
        ] {
            let mut run = model_fixture();
            run[key] = value;
            assert!(normalize_result(&mut run).is_err(), "{key}");
            assert!(export_csv(&run).is_err(), "{key}");
        }
    }

    #[test]
    fn inconsistent_source_and_broken_arithmetic_are_rejected_before_export() {
        let valid = model_fixture();
        assert!(validate_result(&valid).is_ok());
        for (k, v) in [
            ("mode", json!("demo")),
            ("schema_version", json!(1)),
            ("truncated", json!(null)),
            ("dataset", json!("k562")),
            ("kind", json!("knockdown")),
            ("units", json!("counts")),
            ("control_fingerprint", json!("sha256:invalid")),
            ("model_repo", json!(null)),
        ] {
            let mut r = valid.clone();
            r[k] = v;
            assert!(validate_result(&r).is_err(), "{k}");
            assert!(export_csv(&r).is_err(), "{k}");
        }
        for (k, v) in [
            ("gene", json!("GENE_B")),
            ("gene", json!("=FORMULA")),
            ("gene", json!("lowercase")),
            ("control", json!(-1)),
            ("baseline", json!(-1)),
            ("residual", json!(2.1)),
            ("change", json!(1.9)),
            ("residual_rank", json!(1)),
            ("expression", json!(null)),
        ] {
            let mut r = valid.clone();
            r["rows"][0][k] = v;
            assert!(validate_result(&r).is_err(), "{k}");
            assert!(export_csv(&r).is_err(), "{k}");
        }
        let mut r = valid;
        r["rows"][0]["expression"] = json!(-1.5);
        r["rows"][0]["residual"] = json!(-4.7);
        r["rows"][0]["change"] = json!(-4.5);
        assert_eq!(validate_result(&r).unwrap()[0].expression, -1.5);
    }
}
