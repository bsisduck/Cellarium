use super::*;
use rune::{Align, LineCap, Shape, canvas};

fn number(v: f64, signed: bool) -> String {
    if v != 0. && !(0.0005..10000.).contains(&v.abs()) {
        if signed {
            format!("{v:+.1e}")
        } else {
            format!("{v:.1e}")
        }
    } else if signed && v != 0. {
        format!("{v:+.3}")
    } else {
        format!("{v:.3}")
    }
}

fn pair_names(observed: bool) -> (&'static str, &'static str) {
    if observed {
        ("Predicted", "Observed")
    } else {
        ("Current", "Other")
    }
}

// Use the same signed values for the heatmap and its accessibility label.
fn pair_cells(row: &GeneRow, metric: Metric, other: f64, observed: bool) -> ([f64; 3], String) {
    let current = metric.at(row);
    let values = [current, other, current - other];
    let [a, b, difference] = values.map(|v| number(v, true));
    let (x, y) = pair_names(observed);
    let label = format!(
        "{} {}, {x} {a}, {y} {b}, {x} minus {y} {difference}",
        row.gene,
        metric.name()
    );
    (values, label)
}

fn units(s: &State) -> &'static str {
    if s.result["mode"] == "demo" {
        "arbitrary units"
    } else {
        "normalized log1p"
    }
}

fn ordered(s: &State, comparison: Option<&Comparison>) -> Vec<usize> {
    let needle = s.filter.text.trim().to_ascii_uppercase();
    let mut ids: Vec<_> = s
        .rows
        .iter()
        .enumerate()
        .filter_map(|(i, r)| r.gene.contains(&needle).then_some(i))
        .collect();
    let magnitude = |i: usize| {
        let v = s.metric.at(&s.rows[i]);
        comparison.map_or(v.abs(), |other| (v - other.values(s.metric)[i]).abs())
    };
    ids.sort_unstable_by(|&a, &b| {
        magnitude(b)
            .total_cmp(&magnitude(a))
            .then(s.rows[a].gene.cmp(&s.rows[b].gene))
    });
    ids
}

fn selected(s: &State, ids: &[usize]) -> Option<usize> {
    s.selected_gene
        .filter(|id| ids.contains(id))
        .or_else(|| ids.first().copied())
}

fn add_note(s: &mut State, id: usize) {
    let Some(g) = s.rows.get(id) else {
        return;
    };
    let label = if s.result["mode"] == "demo" {
        "Fictional example".into()
    } else {
        ui::run_details(&s.result)
    };
    let flag = if s.result["truncated"] == true {
        " · Partial"
    } else {
        ""
    };
    s.notebook.append(&format!(
        "{label}{flag} · {} · {}\n{} · Control {:.3} · Mean baseline {:.3} · Predicted {:.3} · Residual {:+.3} · Total change {:+.3}",
        first_line(&s.result["perturbation"]),units(s),g.gene,g.control,g.baseline,g.expression,g.residual,g.change
    ));
    s.page = Page::Projects;
}

fn limits(s: &State, other: Option<&Comparison>) -> f64 {
    let max = s
        .rows
        .iter()
        .map(|r| s.metric.at(r).abs())
        .chain(
            other
                .into_iter()
                .flat_map(|c| c.values(s.metric))
                .map(|v| v.abs()),
        )
        .fold(0., f64::max);
    if max < f64::MIN_POSITIVE {
        return 1.;
    }
    let unit = 10f64.powf(max.log10().floor());
    let ratio = max / unit;
    [1., 1.5, 2., 2.5, 3., 4., 5., 6., 8., 10.]
        .into_iter()
        .find(|x| *x >= ratio)
        .unwrap_or(10.)
        * unit
}

fn tick(v: f64) -> String {
    if v == 0. {
        return "0".into();
    }
    if !(0.01..1000.).contains(&v.abs()) {
        return format!("{v:.1e}");
    }
    format!("{v:.3}")
        .trim_end_matches('0')
        .trim_end_matches('.')
        .to_owned()
}

fn rank(r: &GeneRow) -> String {
    match (r.residual_direction.as_deref(), r.residual_rank) {
        (Some(direction), Some(n)) => format!("{direction} {n}"),
        _ => "—".into(),
    }
}

impl Theme {
    pub fn results(self, s: &State, width: f32, height: f32) -> El {
        let demo = s.result["mode"] == "demo";
        let title = if demo {
            first_line(&s.result["perturbation"])
        } else if s.result["dataset"] == "tahoe" {
            "Drug response"
        } else {
            "Gene knockdown"
        };
        let details = if demo {
            format!(
                "Fictional data · {} genes · {} · No model was run",
                s.rows.len(),
                units(s)
            )
        } else {
            format!(
                "{} · {} genes · {}",
                ui::run_details(&s.result),
                s.rows.len(),
                units(s)
            )
        };
        let header = row()
            .w_full()
            .center_y()
            .gap(8.)
            .child(
                col()
                    .grow(1.)
                    .min_w(0.)
                    .gap(5.)
                    .child(
                        self.label(title, 22., 650.)
                            .w_full()
                            .truncate()
                            .help_when_truncated(title),
                    )
                    .child(
                        self.note(details)
                            .color(if demo { self.warning } else { self.muted }),
                    ),
            )
            .child(
                self.button("export-csv", "Export CSV…", false, false, |s, tx| {
                    export(s, tx, false)
                })
                .h(36.),
            )
            .child(
                self.button("export-json", "JSON…", false, false, |s, tx| {
                    export(s, tx, true)
                })
                .h(36.),
            );
        let mut tabs = row().w_full().gap(3.).center_y();
        for (page, key, title) in [
            (Tab::Chart, "chart-tab", "Chart"),
            (Tab::Table, "table-tab", "All genes"),
            (Tab::Compare, "compare-tab", "Compare"),
            (Tab::Workflow, "workflow-tab", "Workflow"),
        ] {
            tabs = tabs.child(
                self.tab(key, title, s.tab == page, move |s, _| s.open_tab(page))
                    .h(36.),
            );
        }
        let search = self
            .input(
                "filter",
                "Find a gene",
                &s.filter,
                |s| {
                    s.table_page = 0;
                    s.selected_gene = None;
                    &mut s.filter
                },
                36.,
            )
            .placeholder("Find a gene…", self.muted)
            .pl(34.)
            .w((width * 0.28).clamp(170., 250.));
        tabs = tabs.child(el().grow(1.)).child(
            el().child(search)
                .child(self.glyph(Mark::Search, 16., self.muted).absolute(10., 10.)),
        );
        let mut area = col()
            .grow(1.)
            .min_h(0.)
            .w_full()
            .gap(14.)
            .child(header)
            .child(self.rule())
            .child(tabs);
        if s.result["truncated"] == true {
            area = area.child(
                self.warning("Partial output · Token limit reached. Comparisons are disabled."),
            );
        }
        let mut content = col().w_full().gap(12.);
        if s.rows.iter().any(|r| !(0. ..=100.).contains(&r.expression)) {
            content=content.child(self.warning("Some predictions fall outside the normalized input range of 0–100. Values are shown unchanged."));
        }
        if !demo {
            let input = first_line(&s.result["perturbation"]);
            content = content.child(
                self.label(format!("Saved result · {input}"), 12., 500.)
                    .w_full()
                    .truncate()
                    .help_when_truncated(input)
                    .color(self.muted),
            );
        }
        let short = height < 750.;
        content = content.child(match s.tab {
            Tab::Compare => self.comparison(s, width, short),
            Tab::Chart | Tab::Table | Tab::Workflow => {
                let ids = ordered(s, None);
                match selected(s, &ids) {
                    None => self.note("No matching genes. Try a different symbol."),
                    Some(id) => match s.tab {
                        Tab::Chart => self.chart(s, width, &ids, id, short),
                        Tab::Table => self.table(s, width, &ids, id),
                        _ => self.workflow(s, width, id),
                    },
                }
            }
        });
        if !demo {
            let elapsed = s.result["seconds"]
                .as_f64()
                .filter(|v| *v >= 0.)
                .map(|v| format!(" · {v:.1}s"))
                .unwrap_or_default();
            content = content
                .child(self.rule())
                .child(self.note(format!(
                    "Control from {}{elapsed} · {}",
                    first_line(&s.result["provenance"]),
                    first_line(&s.result["model_repo"])
                )))
                .child(self.note(s.result["perturbation"].as_str().unwrap_or_default()))
                .child(
                    self.note("Research prediction. Independent scientific validation is pending."),
                );
        }
        area.child(ui::scroll(content.key(format!("body-{:?}", s.tab))))
    }

    fn metric(self, s: &State, legend: impl Into<String>) -> El {
        row()
            .w_full()
            .center_y()
            .gap(4.)
            .child(
                self.tab(
                    "total",
                    "Total change",
                    s.metric == Metric::Total,
                    |s, _| s.set_metric(Metric::Total),
                )
                .h(34.),
            )
            .child(
                self.tab(
                    "residual",
                    "Residual",
                    s.metric == Metric::Residual,
                    |s, _| s.set_metric(Metric::Residual),
                )
                .h(34.),
            )
            .child(el().grow(1.))
            .child(self.label(legend, 12., 500.).color(self.muted))
    }

    fn reading(self, s: &State, id: usize) -> El {
        let gene = &s.rows[id];
        let mut cells = row()
            .w_full()
            .center_y()
            .gap(8.)
            .px(12.)
            .py(10.)
            .fill(self.sidebar)
            .radius(8.);
        cells = cells.child(
            col()
                .grow(1.)
                .min_w(0.)
                .w(84.)
                .gap(5.)
                .child(self.label("Selected gene", 11.5, 500.).color(self.muted))
                .child(
                    self.label(&gene.gene, 14., 650.)
                        .w_full()
                        .truncate()
                        .help_when_truncated(&gene.gene),
                ),
        );
        for (label, v, signed) in [
            ("Control", gene.control, false),
            ("Mean baseline", gene.baseline, false),
            ("Predicted", gene.expression, false),
            ("Residual", gene.residual, true),
            ("Total change", gene.change, true),
        ] {
            cells = cells.child(
                col()
                    .grow(1.)
                    .min_w(0.)
                    .w(78.)
                    .gap(5.)
                    .child(self.label(label, 11.5, 500.).color(self.muted))
                    .child(
                        self.num(number(v, signed))
                            .font(TextStyle::new(14., 610.))
                            .color(if signed { self.direction(v) } else { self.ink }),
                    ),
            );
        }
        cells.child(
            self.control(
                "note-gene",
                "Add selected gene to project notes",
                false,
                move |s, _| add_note(s, id),
            )
            .w(36.)
            .h(36.)
            .px(0.)
            .fill(self.field_bg)
            .border(1., self.border)
            .help("Add this gene and both changes to project notes")
            .child(self.glyph(Mark::Plus, 17., self.action)),
        )
    }

    fn chart(self, s: &State, width: f32, ids: &[usize], id: usize, short: bool) -> El {
        let keys = if short { 8 } else { 12 };
        let extent = limits(s, None);
        let row_height = if short { 29. } else { 35. };
        let name_w = (width * 0.15).clamp(94., 160.);
        let track = width - name_w - 86.;
        let mut bars = col().w_full().gap(0.);
        for &i in ids.iter().take(keys) {
            let gene = &s.rows[i];
            let value = s.metric.at(gene);
            let ink = self.direction(value);
            let half = track / 2.;
            let bar_width = (value.abs() / extent) as f32 * half;
            let x = if value >= 0. { half } else { half - bar_width };
            let mut plot = el().w(track).h(row_height);
            for k in 0..=4 {
                let px = (track * k as f32 / 4.).round().min(track - 1.);
                plot = plot.child(el().absolute(px, 0.).w(1.).h(row_height).fill(if k == 2 {
                    self.border
                } else {
                    self.line
                }));
            }
            plot = plot.child(
                el().absolute(x, (row_height - 13.) / 2.)
                    .w(bar_width)
                    .h(13.)
                    .radius(2.5)
                    .fill(if i == id {
                        ink
                    } else {
                        ink.mix(self.canvas, if self.dark { 0.25 } else { 0.12 })
                    }),
            );
            bars = bars.child(
                self.control(
                    &format!("bar-{}", gene.gene),
                    &format!("{} {} {value:+.3}", gene.gene, s.metric.name()),
                    false,
                    move |s, _| s.selected_gene = Some(i),
                )
                .h(row_height)
                .w_full()
                .px(0.)
                .radius(4.)
                .fill(if i == id {
                    self.sidebar
                } else {
                    Color::TRANSPARENT
                })
                .child(
                    row()
                        .w_full()
                        .center_y()
                        .child(
                            self.label(&gene.gene, 12.5, if i == id { 650. } else { 500. })
                                .w(name_w)
                                .px(8.)
                                .truncate()
                                .help_when_truncated(&gene.gene),
                        )
                        .child(plot)
                        .child(
                            self.num(number(value, true))
                                .w(86.)
                                .pr(8.)
                                .align(Align::End)
                                .color(ink),
                        ),
                ),
            );
        }
        let mut axis = el().h(20.).w(track);
        for k in 0..=4 {
            let v = extent * (k as f64 / 2. - 1.);
            axis = axis.child(
                self.num(tick(v))
                    .w(74.)
                    .align(Align::Center)
                    .color(self.muted)
                    .absolute(track * k as f32 / 4. - 37., 3.),
            );
        }
        let count = ids.len().min(keys);
        col().w_full().gap(if short {6.} else {12.})
            .child(self.metric(s,s.metric.formula()))
            .child(self.reading(s,id))
            .child(bars)
            .child(row().w_full().child(el().w(name_w)).child(axis))
            .child(self.note(format!("Top {count} of {} matches by absolute {} · {}. Select a row to inspect both references.",ids.len(),s.metric.name().to_ascii_lowercase(),units(s))))
    }

    fn table(self, s: &State, width: f32, ids: &[usize], id: usize) -> El {
        let pages = ids.len().div_ceil(12).max(1);
        let page = s.table_page.min(pages - 1);
        let col_w = ((width - 118.) / 6.).min(118.);
        let mut headings = row()
            .w_full()
            .h(34.)
            .center_y()
            .px(8.)
            .fill(self.sidebar)
            .child(self.label("Gene", 12., 600.).grow(1.));
        for title in [
            "Control",
            "Baseline",
            "Predicted",
            "Residual",
            "Total Δ",
            "Rank",
        ] {
            headings = headings.child(self.label(title, 12., 600.).w(col_w).align(Align::End));
        }
        let mut table = col().w_full().child(headings);
        for (n, &i) in ids.iter().skip(12 * page).take(12).enumerate() {
            let r = &s.rows[i];
            let mut cells = row().w_full().center_y().child(
                self.label(&r.gene, 12., 600.)
                    .grow(1.)
                    .w(0.)
                    .min_w(0.)
                    .truncate()
                    .help_when_truncated(&r.gene),
            );
            for (v, signed) in [
                (r.control, false),
                (r.baseline, false),
                (r.expression, false),
                (r.residual, true),
                (r.change, true),
            ] {
                cells = cells.child(
                    self.num(number(v, signed))
                        .w(col_w)
                        .align(Align::End)
                        .color(if signed { self.direction(v) } else { self.ink }),
                );
            }
            cells = cells.child(
                self.num(rank(r))
                    .w(col_w)
                    .align(Align::End)
                    .color(self.muted),
            );
            table=table.child(self.control(&format!("row-{i}"),&format!("{} control {:.3}, baseline {:.3}, predicted {:.3}, residual {:+.3}, total {:+.3}, rank {}",r.gene,r.control,r.baseline,r.expression,r.residual,r.change,rank(r)),false,move |s,_|s.selected_gene=Some(i))
                .w_full().h(34.).px(8.).radius(3.)
                .fill(if i==id {self.selected} else if n%2==1 {self.sidebar}else{Color::TRANSPARENT}).child(cells));
        }
        col().w_full().gap(10.)
            .child(self.metric(s,format!("Sort by absolute {} · {} genes",s.metric.name().to_ascii_lowercase(),ids.len())))
            .child(self.reading(s,id))
            .child(table)
            .child(row().w_full().gap(8.).center_y()
                .child(self.num(format!("Page {} of {pages}",page+1)).grow(1.).color(self.muted))
                .child(self.button("previous-page","Previous",false,page==0,move |s,_|s.table_page=page.saturating_sub(1)).h(34.))
                .child(self.button("next-page","Next",false,page+1==pages,move |s,_|s.table_page=page+1).h(34.)))
            .child(self.note("Residual = predicted − mean baseline. Total Δ = predicted − control. Rank is generated order within each direction. A dash means no rank was supplied."))
    }

    fn workflow(self, s: &State, width: f32, id: usize) -> El {
        let gene = &s.rows[id];
        let kd = s.result["kind"] == "knockdown";
        let demo = s.result["mode"] == "demo";
        let start = if demo {
            "Fictional control"
        } else if kd {
            "K562 control"
        } else {
            "Tahoe control"
        };
        let engine = if demo { "Example" } else { "CellGemma" };
        let panel_width = width - 2.;
        let mut diagram = el()
            .w_full()
            .h(176.)
            .border(1., self.line)
            .radius(10.)
            .fill(self.sidebar)
            .child(canvas(workflow_shape(self, panel_width)).size(panel_width, 174.))
            .child(
                self.label(engine, 12., 650.)
                    .w(116.)
                    .align(Align::Center)
                    .absolute(panel_width * 0.5 - 58., 141.),
            );
        for (x, y, heading, detail) in [
            (18., 29., start, "Starting expression"),
            (
                18.,
                106.,
                if kd { "Knockdown" } else { "Drug response" },
                if kd {
                    "Gene context"
                } else {
                    "Treatment context"
                },
            ),
            (
                panel_width - 162.,
                29.,
                "Mean baseline",
                "Control + mean shift",
            ),
            (panel_width - 162., 106., "Residual", "Deviation from mean"),
        ] {
            diagram = diagram.child(
                col()
                    .gap(5.)
                    .absolute(x, y)
                    .w(148.)
                    .child(self.label(heading, 13., 640.))
                    .child(self.label(detail, 12., 400.).color(self.muted)),
            );
        }
        let expression = number(gene.expression, false);
        let equations = col()
            .w_full()
            .gap(10.)
            .child(self.equation(
                "Baseline shift",
                &number(gene.baseline, false),
                number(gene.control, false),
                gene.baseline - gene.control,
                "Mean baseline − control",
            ))
            .child(self.equation(
                "Residual",
                &expression,
                number(gene.baseline, false),
                gene.residual,
                "Predicted − mean baseline",
            ))
            .child(self.equation(
                "Total change",
                &expression,
                number(gene.control, false),
                gene.change,
                "Predicted − control",
            ));
        col().w_full().gap(14.)
            .child(diagram).child(self.reading(s,id)).child(equations)
            .child(self.note(if demo {"A fictional walkthrough using arbitrary units. Select another gene in Chart or search by symbol to change the calculation."}
                else {"The decoder adds the mean shift to the control, flooring the baseline at zero. Ranked tokens inform reconstruction. A gene without a rank can still have a total change."}))
    }

    fn equation(self, title: &str, pred: &str, reference: String, delta: f64, detail: &str) -> El {
        row()
            .w_full()
            .center_y()
            .gap(12.)
            .child(self.label(title, 13., 600.).w(104.))
            .child(self.label(detail, 12., 450.).color(self.muted).grow(1.))
            .child(self.num(format!("{pred} − {reference} =")))
            .child(
                self.num(number(delta, true))
                    .w(74.)
                    .align(Align::End)
                    .color(self.direction(delta)),
            )
    }
}

fn workflow_shape(t: Theme, w: f32) -> Shape {
    let cx = w * 0.5;
    let cy = 84.;
    let mut shape = Shape::new();
    for (x, y, end, ink) in [
        (169., 48., cx - 43., t.action),
        (169., 125., cx - 43., t.positive),
        (w - 175., 48., cx + 43., t.action),
        (w - 175., 125., cx + 43., t.positive),
    ] {
        let side = if x < cx { 1. } else { -1. };
        let dest = if y < cy { cy - 18. } else { cy + 18. };
        let path = rune::Path::new().move_to([x, y]).cubic_to(
            [x + side * 42., y],
            [end - side * 32., dest],
            [end, dest],
        );
        shape = shape
            .stroke_path(&path, 1.5, LineCap::Round, ink)
            .rounded_rect([x - 3.5, y - 3.5, 7., 7.], 3.5, ink);
    }
    let ring = |r: f32, phase: f32| {
        (0..=88)
            .map(|k| {
                let a = k as f32 * std::f32::consts::TAU / 88.;
                let radius =
                    r * (1. + 0.036 * (a * 5. + phase).sin() + 0.029 * (a * 3. - phase).cos());
                [cx + radius * a.cos(), cy + radius * a.sin()]
            })
            .collect::<Vec<_>>()
    };
    shape = shape
        .fill(ring(47., 0.), t.selected)
        .stroke(ring(47., 0.), 1.8, t.action)
        .stroke(ring(40., 0.4), 1.2, t.action.alpha(0.55));
    for (dx, dy, r, color) in [
        (7., -6., 16., t.action),
        (-14., 13., 8., t.positive),
        (-23., -10., 3., t.action),
        (14., 20., 4., t.action),
        (-11., -22., 3., t.positive),
        (26., 8., 2.5, t.positive),
    ] {
        shape = shape.rounded_rect([cx + dx - r, cy + dy - r, r * 2., r * 2.], r, color);
    }
    shape.rounded_rect([cx + 5., cy - 13., 9., 9.], 4.5, t.selected)
}

impl Theme {
    fn comparison(self, s: &State, width: f32, short: bool) -> El {
        if s.result["truncated"] == true {
            return self.note("Use a complete result for each side of a comparison.");
        }
        let Some(other) = &s.comparison else {
            let mut list=col().w_full().gap(15.)
                .child(self.label("Choose a comparison",17.,640.))
                .child(self.note("A second complete run needs the same experiment, units, decoder, control, baseline and set of genes. Open a v2 JSON result or choose from this project."))
                .child(row().w_full().gap(8.)
                    .child(self.button("compare-run","Open result JSON…",false,s.busy,|s,tx|comparison::import(s,tx,false)))
                    .child(self.button("compare-csv","Open observed CSV…",false,s.busy,|s,tx|comparison::import(s,tx,true))))
                .child(self.note("Measured expression uses a gene,expression CSV in normalized log1p units. The same 10–30,000 symbols are required. The file stays in memory and is excluded from project saves."));
            for (i, run) in s.history.iter().enumerate() {
                if run == &s.result {
                    continue;
                }
                let compatible = run["truncated"] == false
                    && run["dataset"] == s.result["dataset"]
                    && run["control_fingerprint"] == s.result["control_fingerprint"];
                list = list.child(self.rule()).child(
                    row()
                        .w_full()
                        .gap(12.)
                        .center_y()
                        .child(
                            col()
                                .grow(1.)
                                .min_w(0.)
                                .gap(5.)
                                .child(
                                    self.label(first_line(&run["perturbation"]), 13., 600.)
                                        .w_full()
                                        .truncate(),
                                )
                                .child(self.note(ui::run_details(run))),
                        )
                        .child(self.button(
                            &format!("compare-{i}"),
                            if compatible {
                                "Compare"
                            } else {
                                "Incompatible"
                            },
                            false,
                            s.busy || !compatible,
                            move |s, _| {
                                s.attach_comparison(Comparison::runs(&s.result, &s.history[i]));
                            },
                        )),
                );
            }
            return list;
        };
        let observed = other.source == Source::Observed;
        let demo = s.result["mode"] == "demo";
        if other.source == Source::AwaitingConfirmation {
            return col().w_full().gap(16.)
                .child(self.label("Confirm the measurement context",17.,620.))
                .child(self.note(format!("All {} symbols match. The CSV cannot verify treatment, assay, control or normalization.",s.rows.len())))
                .child(self.note(s.result["perturbation"].as_str().unwrap_or_default()))
                .child(self.note(format!("{} · {}",ui::run_details(&s.result),first_line(&s.result["provenance"]))))
                .child(self.warning("Only proceed if these measurements use the same treatment, assay, starting control and normalized log1p units."))
                .child(row().w_full().gap(10.)
                    .child(self.button("confirm-context","I confirm the context matches",true,false,|s,_|if let Some(other)=&mut s.comparison {other.confirm();}))
                    .child(self.button("clear-comparison","Discard CSV",false,false,|s,_|s.comparison=None)));
        }
        let ids = ordered(s, Some(other));
        let (current_name, other_name) = pair_names(observed);
        let extent = limits(s, Some(other));
        let title = format!(
            "{}  ×  {}",
            first_line(&s.result["perturbation"]),
            other.label
        );
        let mut header = row().w_full().center_y().gap(12.).child(
            self.label(&title, 14., 620.)
                .grow(1.)
                .min_w(0.)
                .truncate()
                .help_when_truncated(&title),
        );
        if !demo {
            header = header.child(
                self.button("clear-comparison", "Change source", false, false, |s, _| {
                    s.comparison = None
                })
                .h(32.),
            );
        }
        let mut panel = col()
            .w_full()
            .gap(if short { 8. } else { 12. })
            .child(header)
            .child(self.metric(s, format!("{} · n = {}", s.metric.formula(), s.rows.len())));
        if other.out_of_range {
            panel = panel.child(self.warning(
                "The comparison contains predictions outside the normalized input range of 0–100.",
            ));
        }
        let Some(id) = selected(s, &ids) else {
            return panel.child(self.note("No matching genes. Try a different symbol."));
        };
        let graph = if short {
            200.
        } else {
            (width * 0.305).clamp(210., 258.)
        };
        let left = width - graph - 82.;
        let mut map = col().w(left).gap(3.);
        let cell_w = (left - 115.) / 3.;
        let mut heads = row()
            .w_full()
            .h(24.)
            .gap(3.)
            .center_y()
            .child(self.label("Gene", 12., 600.).grow(1.).pl(6.));
        for h in [current_name, other_name, "Gap"] {
            heads = heads.child(self.label(h, 12., 600.).w(cell_w).align(Align::Center));
        }
        map = map.child(heads);
        let paired = other.values(s.metric);
        let color_extent = s
            .rows
            .iter()
            .zip(paired)
            .map(|(r, b)| (s.metric.at(r) - b).abs())
            .fold(extent, f64::max);
        for &i in ids.iter().take(8) {
            let r = &s.rows[i];
            let (values, label) = pair_cells(r, s.metric, paired[i], observed);
            let mut strip = row().w_full().center_y().gap(3.).child(
                self.label(&r.gene, 12., if i == id { 650. } else { 500. })
                    .color(if i == id { self.action } else { self.ink })
                    .grow(1.)
                    .min_w(0.)
                    .w(0.)
                    .pl(6.)
                    .truncate()
                    .help_when_truncated(&r.gene),
            );
            for v in values {
                let intensity = (v.abs() / color_extent) as f32;
                let bg = self.sidebar.mix(
                    self.direction(v),
                    intensity * if self.dark { 0.26 } else { 0.36 },
                );
                strip = strip.child(
                    el().w(cell_w)
                        .h(if short { 25. } else { 30. })
                        .fill(bg)
                        .center()
                        .radius(3.)
                        .child(self.num(number(v, true))),
                );
            }
            map = map.child(
                self.control(&format!("pair-{i}"), &label, false, move |s, _| {
                    s.selected_gene = Some(i)
                })
                .w_full()
                .px(0.)
                .h(if short { 25. } else { 30. })
                .radius(4.)
                .fill(if i == id {
                    self.selected
                } else {
                    Color::TRANSPARENT
                })
                .child(strip),
            );
        }
        let x = s.metric.at(&s.rows[id]);
        let y = paired[id];
        let plot = col()
            .w(graph + 60.)
            .gap(6.)
            .child(
                self.label(format!("↑ {other_name}   ·   {current_name} →"), 12., 500.)
                    .w_full()
                    .align(Align::Center)
                    .color(self.muted),
            )
            .child(self.scatter(s, other, id, graph, extent))
            .child(
                self.label(
                    format!(
                        "{}  ({}, {})",
                        s.rows[id].gene,
                        number(x, true),
                        number(y, true)
                    ),
                    12.,
                    500.,
                )
                .w_full()
                .align(Align::Center)
                .truncate(),
            );
        panel=panel.child(row().w_full().gap(22.).child(map).child(plot))
            .child(self.note(format!("Gap = {current_name} − {other_name}. Top eight matches by absolute gap, one shared color scale. The plot shows all {} genes. The diagonal marks equal values.",s.rows.len())));
        if observed {
            let r = other
                .correlation(&s.rows, s.metric)
                .map(|r| format!("{r:.3}"))
                .unwrap_or_else(|| "undefined for a constant or near-constant series".into());
            panel=panel.child(self.label(format!("Pearson r = {r} · n = {}",s.rows.len()),13.,620.).wrap())
                .child(self.note("Descriptive correlation across all genes. Shared references can affect the association. This is insufficient to establish scientific accuracy."));
        } else if demo {
            panel = panel.child(self.note(
                "Both results are fictional. No measured expression or accuracy estimate is shown.",
            ));
        }
        panel
    }

    fn scatter(self, s: &State, other: &Comparison, id: usize, size: f32, max: f64) -> El {
        let paired = other.values(s.metric);
        let (x_label, y_label) = pair_names(other.source == Source::Observed);
        let scale = |v: f64| ((v / max) as f32 + 1.) * size / 2.;
        let mut shape = Shape::new().rect([0., 0., size, size], self.sidebar);
        for k in 0..=4 {
            let p = size * k as f32 / 4.;
            let color = if k == 2 { self.border } else { self.line };
            shape = shape
                .line([p, 0.], [p, size], 1., LineCap::Butt, color)
                .line([0., p], [size, p], 1., LineCap::Butt, color);
        }
        shape = shape.line(
            [0., size],
            [size, 0.],
            1.,
            LineCap::Butt,
            self.muted.alpha(0.7),
        );
        let mut coordinates = std::collections::BTreeMap::new();
        // One point per display pixel. The underlying pairs remain untouched.
        for (r, value) in s.rows.iter().zip(paired) {
            let x = scale(s.metric.at(r));
            let y = size - scale(*value);
            *coordinates
                .entry((x.round() as i32, y.round() as i32))
                .or_insert(0_u32) += 1;
        }
        let dense = s.rows.len() > 300;
        let rad = if dense { 1.5 } else { 3.8 };
        for ((x, y), count) in coordinates {
            let opacity = if dense {
                (0.38 + 0.12 * (count as f32).log2()).min(1.)
            } else {
                1.
            };
            shape = shape.rounded_rect(
                [x as f32 - rad, y as f32 - rad, 2. * rad, 2. * rad],
                rad,
                self.positive.alpha(opacity),
            );
        }
        let x = scale(s.metric.at(&s.rows[id]));
        let y = size - scale(paired[id]);
        shape = shape
            .rounded_rect([x - 6., y - 6., 12., 12.], 6., self.action)
            .rounded_rect([x - 3., y - 3., 6., 6.], 3., self.on_action);
        let mut graph = el().w(size + 60.).h(size + 23.).child(
            canvas(shape)
                .size(size, size)
                .absolute(36., 0.)
                .role("image")
                .label(format!(
                    "{} pairs. {x_label} on the horizontal axis, {y_label} on the vertical axis.",
                    s.rows.len()
                )),
        );
        for (v, p) in [(-max, 0.), (0., 0.5), (max, 1.)] {
            graph = graph
                .child(
                    self.num(tick(v))
                        .w(46.)
                        .align(Align::Center)
                        .color(self.muted)
                        .absolute(13. + p * size, size + 6.),
                )
                .child(
                    self.num(tick(v))
                        .w(34.)
                        .align(Align::End)
                        .pr(3.)
                        .color(self.muted)
                        .absolute(0., (1. - p) * size - 7.),
                );
        }
        graph
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn heatmap_and_accessibility_use_current_minus_reference_for_both_metrics() {
        let a = data::demo(false, false);
        let b = data::demo(false, true);
        let rows = data::validate_result(&a).unwrap();
        let other = Comparison::runs(&a, &b).unwrap();
        for metric in [Metric::Total, Metric::Residual] {
            let (cells, label) = pair_cells(&rows[0], metric, other.values(metric)[0], false);
            assert!((cells[2] - 0.7).abs() < 1e-12);
            assert!(label.ends_with("Current minus Other +0.700"));
            let observed = metric.at(&rows[0]) + 0.5;
            let (cells, label) = pair_cells(&rows[0], metric, observed, true);
            assert!((cells[2] + 0.5).abs() < 1e-12);
            assert!(label.ends_with("Predicted minus Observed -0.500"));
        }
    }

    #[test]
    fn ranking_is_numeric_and_recomputed_for_each_metric() {
        let mut s = State::default();
        s.select_sample(Experiment::Demo);
        let names = |s: &State| {
            ordered(s, None)
                .into_iter()
                .map(|i| s.rows[i].gene.clone())
                .collect::<Vec<_>>()
        };
        assert_eq!(&names(&s)[..3], &["GENE_A", "GENE_H", "GENE_B"]);
        s.set_metric(Metric::Residual);
        assert_eq!(&names(&s)[..2], &["GENE_H", "GENE_A"]);
        s.filter = TextEdit::new("Gene_h");
        assert_eq!(&names(&s), &["GENE_H"]);
    }
    #[test]
    fn demo_notes_are_identifiable_and_new_results_clear_comparisons() {
        let mut s = State::default();
        s.select_sample(Experiment::Demo);
        s.open_tab(Tab::Compare);
        assert!(s.comparison.is_some());
        add_note(&mut s, 0);
        assert!(s.notebook.notes.text.contains("Fictional example"));
        assert!(s.notebook.notes.text.contains("Residual +1.900"));
        assert!(s.notebook.notes.text.contains("Total change +2.100"));
        s.select_sample(Experiment::Tahoe);
        assert!(s.comparison.is_none());
        assert_eq!(s.tab, Tab::Chart);
    }
}
