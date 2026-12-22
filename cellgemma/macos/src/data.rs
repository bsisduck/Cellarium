use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::HashSet;

#[derive(Clone, Deserialize, Serialize)]
pub struct GeneRow {
    pub gene: String,
    pub control: f64,
    pub baseline: f64,
    pub expression: f64,
    pub change: f64,
    pub residual_direction: Option<String>,
    pub residual_rank: Option<u32>,
}

pub fn demo() -> Value {
    let changes = [2.1, 1.6, 1.2, 0.7, -0.55, -0.9, -1.3, -1.8];
    let rows: Vec<Value> = changes.iter().enumerate().map(|(i, v)| json!({
        "gene": format!("GENE_{}", (b'A' + i as u8) as char), "control":3., "baseline":3.2,
        "expression":3. + v, "change":v, "residual_rank":i+1, "residual_direction":if *v > 0. {"up"} else {"down"}
    })).collect();
    json!({"mode":"demo", "dataset":"synthetic", "rows":rows, "truncated":false,
        "notice":"Fictional values for exploring the interface. No model was run.",
        "provenance":"Hand-authored interface example", "raw":"", "units":"arbitrary units"})
}

pub fn parse_csv(content: &str) -> Result<(Vec<String>, Vec<f64>), String> {
    if content.len() > 2_000_000 {
        return Err("CSV exceeds 2 MB.".into());
    }
    let mut reader = csv::Reader::from_reader(content.as_bytes());
    let headers = reader.headers().map_err(|e| e.to_string())?;
    if headers.iter().collect::<Vec<_>>() != ["gene", "expression"] {
        return Err("Expected CSV header: gene,expression".into());
    }
    let mut genes = vec![];
    let mut values = vec![];
    let mut seen = HashSet::new();
    for (index, record) in reader.records().enumerate() {
        let record = record.map_err(|e| e.to_string())?;
        let gene = record.get(0).unwrap_or("").trim().to_uppercase();
        let value: f64 = record
            .get(1)
            .unwrap_or("")
            .parse()
            .map_err(|_| format!("Invalid number on row {}", index + 2))?;
        if gene.is_empty()
            || gene.len() > 40
            || !gene
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || "._-".contains(c))
            || !seen.insert(gene.clone())
            || !value.is_finite()
            || !(0. ..=100.).contains(&value)
        {
            return Err(format!(
                "Invalid or duplicate gene/value on row {}",
                index + 2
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
    let mut writer = csv::Writer::from_writer(Vec::new());
    writer
        .write_record([
            "gene",
            "control",
            "baseline",
            "predicted_expression",
            "change",
            "residual_direction",
            "residual_rank",
            "mode",
            "dataset",
            "units",
            "truncated",
        ])
        .map_err(|e| e.to_string())?;
    for row in result["rows"].as_array().ok_or("No results")? {
        let number = |name| {
            row[name]
                .as_f64()
                .map(|v| v.to_string())
                .unwrap_or_default()
        };
        writer
            .write_record([
                row["gene"].as_str().unwrap_or("").to_string(),
                number("control"),
                number("baseline"),
                number("expression"),
                number("change"),
                row["residual_direction"].as_str().unwrap_or("").into(),
                number("residual_rank"),
                result["mode"].as_str().unwrap_or("").into(),
                result["dataset"].as_str().unwrap_or("").into(),
                result["units"].as_str().unwrap_or("").into(),
                result["truncated"].to_string(),
            ])
            .map_err(|e| e.to_string())?;
    }
    writer.into_inner().map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn demo_exports_are_labeled() {
        let csv = String::from_utf8(export_csv(&demo()).unwrap()).unwrap();
        assert!(csv.contains("demo,synthetic,arbitrary units"));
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
}
