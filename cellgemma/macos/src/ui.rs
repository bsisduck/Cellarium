use super::*;

fn rule() -> El {
    el().w_full().h(1.).fill(color("#dce0e6"))
}
fn number(value: impl Into<String>) -> El {
    label(value, 12., 500.).font_features([(*b"tnum", 1)])
}
fn quiet_button(
    key: &str,
    title: &str,
    selected: bool,
    action: impl Fn(&mut State, &mut Tx) + 'static,
) -> El {
    el().key(key)
        .role("button")
        .label(title)
        .focusable(true)
        .h(40.)
        .px(12.)
        .center()
        .radius(6.)
        .fill(if selected {
            color("#e5eaf5")
        } else {
            Color::TRANSPARENT
        })
        .hover(color("#e5eaf0"))
        .press(color("#d8dfeb"))
        .focus_ring(2., 1., teal())
        .child(
            label(title, 13., if selected { 600. } else { 400. }).color(if selected {
                teal()
            } else {
                muted()
            }),
        )
        .on_press_tx(action)
}
fn model_label(s: &State) -> &'static str {
    if s.busy && s.phase == "download" {
        "Downloading model"
    } else {
        match s.model.as_str() {
            "ready" => "Ready on this Mac",
            "loading" => "Preparing model…",
            "error" => "Model needs attention",
            _ if s.cached.is_none() => "Checking local model…",
            _ if s.cached == Some(true) => "Model paused",
            _ => "Set up local model",
        }
    }
}
fn sidebar(s: &State) -> El {
    let mut fields = col()
        .w_full()
        .gap(12.)
        .padding(20.)
        .child(label("Experiment", 15., 650.));
    for (index, title, detail) in [
        (1, "Drug response", "Tahoe"),
        (2, "Gene knockdown", "K562 · CRISPRi"),
    ] {
        let selected = s.sample == index;
        fields = fields.child(
            row()
                .key(format!("sample-{index}"))
                .role("button")
                .label(format!("{title}, {detail}"))
                .focusable(!s.busy)
                .disabled(s.busy)
                .w_full()
                .h(52.)
                .px(12.)
                .center_y()
                .gap(8.)
                .radius(8.)
                .fill(if selected {
                    color("#e4eaf8")
                } else {
                    Color::TRANSPARENT
                })
                .hover(color("#e8ebf0"))
                .press(color("#d9e2f5"))
                .focus_ring(2., 1., teal())
                .child(
                    col()
                        .gap(4.)
                        .grow(1.)
                        .child(label(title, 13., 600.).color(if selected { teal() } else { ink() }))
                        .child(label(detail, 12., 400.).color(muted())),
                )
                .child(el().size(8., 8.).radius(4.).fill(if selected {
                    teal()
                } else {
                    Color::TRANSPARENT
                }))
                .on_press_tx(move |s: &mut State, _| {
                    if !s.busy {
                        s.select_sample(index);
                    }
                }),
        );
    }
    fields = fields.child(rule());
    if s.sample == 0 {
        fields = fields.child(label("Sample results", 14., 600.))
            .child(note("Fictional genes and values. Use this preview to explore the chart, table and exports."))
            .child(quiet_button("leave-demo", "Set up a real experiment", false, |s, _| s.select_sample(1)));
    } else {
        fields = fields.child(
            row()
                .w_full()
                .center_y()
                .child(label("Starting cell", 13., 600.).grow(1.))
                .child(
                    label(
                        if s.imported.is_some() {
                            "Your data"
                        } else {
                            "Google sample"
                        },
                        11.,
                        400.,
                    )
                    .color(muted()),
                ),
        );
        if s.imported.is_some() {
            fields = fields
                .child(note(format!(
                    "{}\n{} genes",
                    s.imported_name,
                    s.imported.as_ref().map_or(0, |v| v.0.len())
                )))
                .child(button(
                    "clear-import",
                    "Use sample instead",
                    false,
                    s.busy,
                    |s, _| {
                        s.imported = None;
                        s.imported_name.clear();
                    },
                ));
        } else {
            fields = fields.child(field(
                "cell-index",
                "Control cell (0–99)",
                &s.cell,
                |s| &mut s.cell,
                40.,
            ));
        }
        fields = fields.child(
            button(
                "import",
                "Import expression CSV…",
                false,
                s.busy,
                import_csv,
            )
            .w_full(),
        );
        if s.sample == 2 {
            fields = fields.child(field(
                "knockdown",
                "Gene to knock down",
                &s.gene,
                |s| &mut s.gene,
                40.,
            ));
        } else {
            fields = fields.child(field(
                "treatment",
                "Treatment",
                &s.treatment,
                |s| &mut s.treatment,
                116.,
            ));
        }
        fields = fields.child(
            quiet_button(
                "advanced",
                if s.advanced {
                    "Hide generation settings"
                } else {
                    "Generation settings…"
                },
                s.advanced,
                |s, _| s.advanced = !s.advanced,
            )
            .w_full(),
        );
        if s.advanced {
            fields = fields
                .child(field(
                    "tokens",
                    "Output tokens (32–8,192)",
                    &s.tokens,
                    |s| &mut s.tokens,
                    40.,
                ))
                .child(field(
                    "temperature",
                    "Temperature (0–2)",
                    &s.temperature,
                    |s| &mut s.temperature,
                    40.,
                ))
                .child(field("seed", "Random seed", &s.seed, |s| &mut s.seed, 40.))
                .child(note(
                    "512 tokens gives a short preview. Increase the limit for a fuller output.",
                ));
        } else {
            fields = fields.child(note(format!(
                "{} output tokens · seed {}",
                s.tokens.text, s.seed.text
            )));
        }
    }
    let run_title = if s.sample == 0 {
        "Refresh sample results"
    } else if s.busy && s.model == "ready" {
        "Running prediction…"
    } else if s.busy {
        "Preparing model…"
    } else {
        "Run prediction"
    };
    let footer = col()
        .w_full()
        .gap(10.)
        .padding(20.)
        .child(rule())
        .child(
            button(
                "run",
                run_title,
                true,
                s.sample != 0 && (s.busy || s.model != "ready"),
                |s, _| s.predict(),
            )
            .w_full()
            .h(42.),
        )
        .child(note(if s.sample == 0 {
            "No model is used in this preview."
        } else {
            "Your inputs stay on this Mac."
        }));
    col()
        .key("sidebar")
        .w(304.)
        .h_full()
        .fill(surface())
        .child(fields.grow(1.).min_h(0.).scroll(ScrollSpec {
            stick_bottom: false,
        }))
        .child(footer)
}
fn download_panel(s: &State) -> El {
    let ready = s.model == "ready";
    let loading = s.busy;
    let download = s.phase == "download" && loading;
    let mut panel = col()
        .w_full()
        .gap(12.)
        .child(label("CellGemma E4B", 19., 650.))
        .child(note(
            "Choose a model for this session. Switching releases the current model from memory.",
        ))
        .child(rule());
    for (bf16, title, size, detail) in [
        (
            false,
            "4-bit MLX",
            "4.49 GB",
            "Smaller download and lower memory use",
        ),
        (
            true,
            "BF16 MLX",
            "15.60 GB",
            "Original precision, higher memory use",
        ),
    ] {
        let selected = bf16 == s.bf16;
        panel = panel
            .child(
                row()
                    .w_full()
                    .center_y()
                    .gap(12.)
                    .child(
                        col()
                            .grow(1.)
                            .min_w(0.)
                            .gap(4.)
                            .child(label(title, 14., 600.))
                            .child(note(detail)),
                    )
                    .child(number(size))
                    .child(button(
                        if bf16 { "bf16" } else { "4bit" },
                        if selected { "Selected" } else { "Select" },
                        false,
                        selected || loading,
                        move |s, _| s.select_model(bf16),
                    )),
            )
            .child(rule());
    }
    panel = panel.child(label(model_label(s), 14., 600.));
    if loading {
        if download {
            let progress = (s.downloaded as f32 / s.download_total.max(1) as f32).clamp(0., 1.);
            panel = panel
                .child(
                    el().w(420.).h(5.).radius(2.5).fill(color("#e5e9f0")).child(
                        el().w(420. * progress)
                            .max_w(420.)
                            .h(5.)
                            .radius(2.5)
                            .fill(teal()),
                    ),
                )
                .child(
                    number(format!(
                        "{:.2} / {:.2} GB   ·   {:.0}%",
                        s.downloaded as f64 / 1e9,
                        s.download_total as f64 / 1e9,
                        progress * 100.
                    ))
                    .color(muted()),
                );
        } else {
            panel = panel.child(note(&s.status).role("status"));
        }
        panel = panel.child(button("cancel", "Pause", false, false, |s, _| s.pause()));
    } else if ready {
        panel = panel.child(button(
            "unload",
            "Release model memory",
            false,
            false,
            |s, _| s.command(json!({"action":"unload"})),
        ));
    } else {
        panel = panel.child(
            button(
                "load",
                if s.cached == Some(true) {
                    "Resume model"
                } else if s.downloaded > 0 || !s.error.is_empty() || s.status.starts_with("Paused")
                {
                    "Resume download"
                } else {
                    if s.bf16 {
                        "Download BF16 · 15.60 GB"
                    } else {
                        "Download 4-bit · 4.49 GB"
                    }
                },
                true,
                false,
                |s, _| s.command(json!({"action":"load"})),
            )
            .w_full(),
        );
        panel = panel.child(note(
            "Downloads from Hugging Face. Completed files stay on this Mac for offline use.",
        ));
    }
    panel
}
fn empty_results(s: &State) -> El {
    let mut body = col().w_full().gap(16.);
    if s.model == "ready" && s.busy {
        return col().w_full().grow(1.).center().padding(28.).child(body
            .child(label("Predicting gene response", 22., 600.))
            .child(note(&s.status).role("status").font(TextStyle::new(14., 400.).lh(22.)))
            .child(note("Your experiment is running on this Mac. The chart and full gene table will appear here."))
            .child(button("cancel", "Cancel run", false, false, |s, _| s.pause())));
    } else if s.model != "ready" {
        body = body.child(download_panel(s));
    } else {
        body = body.child(label("Ready to run", 22., 600.).wrap())
            .child(note("Review the control and experiment settings, then choose Run prediction.").font(TextStyle::new(14., 400.).lh(22.)))
            .child(rule())
            .child(label(if s.sample == 2 { "K562 · Gene knockdown" } else { "Tahoe · Drug response" }, 15., 600.))
            .child(note(if s.sample == 2 { "K562 CRISPRi dataset. The prediction uses the matching gene-expression decoder." }
                else { "Tahoe drug-response dataset. You can replace the sample with your own normalized expression CSV." }));
    }
    body = body.child(quiet_button(
        "sample-0",
        "Explore sample results",
        false,
        |s, _| s.select_sample(0),
    ));
    col()
        .w_full()
        .grow(1.)
        .min_h(0.)
        .scroll(ScrollSpec {
            stick_bottom: false,
        })
        .child(body)
}
fn chart(s: &State, width: f32) -> El {
    let needle = s.filter.text.trim().to_uppercase();
    let visible: Vec<_> = s
        .rows
        .iter()
        .filter(|r| r.gene.to_uppercase().contains(&needle))
        .take(12)
        .collect();
    let track = (width - 164.).max(200.);
    let half = track / 2.;
    let extent = visible.iter().fold(0.1_f64, |m, r| m.max(r.change.abs()));
    let mut chart = col().w_full().gap(6.).py(12.);
    chart = chart
        .child(
            row()
                .w_full()
                .center_y()
                .child(label("Largest changes", 13., 600.).grow(1.))
                .child(label("Decrease", 12., 500.).color(color("#a24e37")))
                .child(label("   /   ", 12., 400.).color(muted()))
                .child(label("Increase", 12., 500.).color(teal())),
        )
        .child(el().h(8.));
    for gene in &visible {
        let bar = (gene.change.abs() / extent) as f32 * (half - 12.);
        let x = if gene.change >= 0. { half } else { half - bar };
        chart =
            chart.child(
                row()
                    .w_full()
                    .h(29.)
                    .center_y()
                    .gap(12.)
                    .child(label(&gene.gene, 12., 500.).w(80.).truncate())
                    .child(
                        el().w(track)
                            .h(29.)
                            .child(el().w(1.).h(29.).fill(color("#e7eaf0")).absolute(0., 0.))
                            .child(el().w(1.).h(29.).fill(color("#bdc6d3")).absolute(half, 0.))
                            .child(
                                el().w(1.)
                                    .h(29.)
                                    .fill(color("#e7eaf0"))
                                    .absolute(track - 1., 0.),
                            )
                            .child(
                                el().key(format!("bar-{}", gene.gene))
                                    .label(format!("{} change {:+.3}", gene.gene, gene.change))
                                    .w(bar)
                                    .h(14.)
                                    .radius(2.)
                                    .fill(if gene.change >= 0. {
                                        color("#5279d3")
                                    } else {
                                        color("#bd7259")
                                    })
                                    .absolute(x, 7.5),
                            ),
                    )
                    .child(number(format!("{:+.3}", gene.change)).w(60.).color(
                        if gene.change >= 0. {
                            teal()
                        } else {
                            color("#a24e37")
                        },
                    )),
            );
    }
    if visible.is_empty() {
        return chart.child(note("No matching genes. Try a different symbol."));
    }
    chart
        .child(
            row()
                .w_full()
                .child(el().w(92.))
                .child(number(format!("−{extent:.2}")).w(half))
                .child(number("0").grow(1.))
                .child(number(format!("+{extent:.2}")).w(72.)),
        )
        .child(el().h(12.))
        .child(note(if s.result["mode"] == "demo" {
            "Illustrative changes in arbitrary units. All genes and values are fictional."
        } else {
            "Prediction minus control, in normalized log1p expression. Sorted by absolute change."
        }))
}
fn table(s: &State) -> El {
    let needle = s.filter.text.trim().to_uppercase();
    let visible: Vec<_> = s
        .rows
        .iter()
        .filter(|r| r.gene.to_uppercase().contains(&needle))
        .collect();
    let pages = visible.len().div_ceil(12).max(1);
    let page = s.table_page.min(pages - 1);
    let mut table = col().w_full().gap(0.).child(
        row()
            .w_full()
            .h(36.)
            .px(10.)
            .center_y()
            .fill(surface())
            .child(label("Gene", 12., 600.).grow(1.))
            .child(label("Control", 12., 600.).w(90.))
            .child(label("Predicted", 12., 600.).w(90.))
            .child(label("Change", 12., 600.).w(90.))
            .child(label("Residual rank", 12., 600.).w(120.)),
    );
    for (i, gene) in visible.iter().skip(page * 12).take(12).enumerate() {
        let rank = if s.result["mode"] == "demo" {
            "Synthetic".into()
        } else {
            gene.residual_rank
                .map(|v| format!("{} #{v}", gene.residual_direction.as_deref().unwrap_or("")))
                .unwrap_or("Mean baseline".into())
        };
        table =
            table.child(
                row()
                    .w_full()
                    .h(35.)
                    .px(10.)
                    .center_y()
                    .fill(if i % 2 == 0 {
                        Color::WHITE
                    } else {
                        color("#f8f9fb")
                    })
                    .child(label(&gene.gene, 12., 500.).grow(1.).truncate())
                    .child(number(format!("{:.3}", gene.control)).w(90.))
                    .child(number(format!("{:.3}", gene.expression)).w(90.))
                    .child(number(format!("{:+.3}", gene.change)).w(90.).color(
                        if gene.change >= 0. {
                            teal()
                        } else {
                            color("#a24e37")
                        },
                    ))
                    .child(label(rank, 11., 400.).w(120.).color(muted())),
            );
    }
    if visible.is_empty() {
        table = table.child(note("No matching genes. Try a different symbol.").py(20.));
    }
    table.child(
        row()
            .w_full()
            .center_y()
            .gap(8.)
            .py(10.)
            .child(
                note(format!(
                    "{} genes · page {} of {}",
                    visible.len(),
                    page + 1,
                    pages
                ))
                .grow(1.),
            )
            .child(button(
                "previous-page",
                "Previous",
                false,
                page == 0,
                move |s, _| s.table_page = page - 1,
            ))
            .child(button(
                "next-page",
                "Next",
                false,
                page + 1 == pages,
                move |s, _| s.table_page = page + 1,
            )),
    )
}
fn results(s: &State, width: f32) -> El {
    let demo = s.result["mode"] == "demo";
    let has_result = !s.result.is_null();
    let mut header = row().w_full().center_y().gap(12.).child(
        col()
            .gap(5.)
            .grow(1.)
            .min_w(0.)
            .child(label(
                if demo {
                    "Sample results"
                } else if has_result {
                    "Gene response"
                } else if s.model == "ready" {
                    "Experiment review"
                } else {
                    "Local models"
                },
                20.,
                600.,
            ))
            .child(note(if demo {
                "Fictional data · no model was run".into()
            } else if has_result {
                format!(
                    "{} · {} genes · {:.1}s",
                    run_details(&s.result),
                    s.rows.len(),
                    s.result["seconds"].as_f64().unwrap_or(0.)
                )
            } else {
                if s.model == "ready" {
                    "Review inputs before starting a new run.".into()
                } else {
                    "Choose a model or explore sample results offline.".into()
                }
            })),
    );
    if has_result {
        header = header
            .child(button(
                "export-csv",
                "Export CSV…",
                false,
                false,
                |s, tx| export(s, tx, false),
            ))
            .child(quiet_button("export-json", "JSON…", false, |s, tx| {
                export(s, tx, true)
            }));
    }
    let mut body = col()
        .key("results")
        .grow(1.)
        .min_w(0.)
        .h_full()
        .padding(26.)
        .gap(20.)
        .child(header)
        .child(rule());
    if !s.error.is_empty() {
        body = body.child(
            note(&s.error)
                .key("error")
                .role("alert")
                .padding(12.)
                .radius(6.)
                .fill(color("#fbede8"))
                .color(color("#963f2e")),
        );
    }
    if !has_result {
        return body.child(empty_results(s));
    }
    if s.busy && s.model == "ready" {
        body = body.child(
            row()
                .w_full()
                .center_y()
                .gap(12.)
                .child(
                    note("Running a new prediction. The last result stays visible below.").grow(1.),
                )
                .child(button("cancel", "Cancel run", false, false, |s, _| {
                    s.pause()
                })),
        );
    }
    let search = text_input(&s.filter, TextStyle::new(13., 400.))
        .key("filter")
        .label("Find a gene")
        .placeholder("Find a gene…", muted())
        .single_line()
        .h(40.)
        .w(220.)
        .padding(10.)
        .radius(6.)
        .border(1., color("#cbd1da"))
        .focus_ring(2., 1., teal())
        .color(ink())
        .on_edit(|s: &mut State| &mut s.filter);
    body = body.child(
        row()
            .w_full()
            .center_y()
            .gap(4.)
            .child(quiet_button("chart-tab", "Chart", !s.table, |s, _| {
                s.table = false
            }))
            .child(quiet_button("table-tab", "All genes", s.table, |s, _| {
                s.table = true
            }))
            .child(el().grow(1.))
            .child(search),
    );
    let mut content = col().w_full().gap(16.);
    if s.result["truncated"] == true {
        content = content.child(note("Preview output: token limit reached. Increase output tokens in Generation settings for a fuller prediction.").padding(10.).radius(6.).fill(color("#fff4dd")).color(color("#78551d")));
    }
    content = content.child(if s.table {
        table(s)
    } else {
        chart(s, width - 52.)
    });
    if !demo {
        content = content
            .child(rule())
            .child(note(s.result["perturbation"].as_str().unwrap_or("")))
            .child(note(s.result["provenance"].as_str().unwrap_or("")))
            .child(note(s.result["notice"].as_str().unwrap_or("")));
    }
    body.child(content.grow(1.).min_h(0.).scroll(ScrollSpec {
        stick_bottom: false,
    }))
}
fn guide() -> El {
    let mut body = col().w_full().gap(16.).padding(36.);
    for (title, description) in [
        (
            "Working with CellGemma",
            "Explore drug response and gene knockdown predictions locally on your Mac. Use the supplied controls to get started, or import normalized expression data from a matching assay.",
        ),
        (
            "Download once, open and work",
            "Select 4-bit (4.49 GB) or BF16 (15.60 GB) in Models. A cached model opens offline. Each session starts with 4-bit. The model stays in Library/Application Support/Cellarium. Releasing memory does not delete it.",
        ),
        (
            "Choose the matching experiment",
            "Drug response uses the Tahoe decoder; gene knockdown uses the K562 CRISPRi decoder. The sample controls come from Google. Imported CSV files need gene,expression columns with normalized log1p values; genes must exist in the selected decoder.",
        ),
        (
            "Read changes and ranks separately",
            "The chart shows reconstructed prediction minus control. Residual rank describes the model's generated ordering, not the size of the reconstructed change. An unlisted gene is not evidence of no response.",
        ),
        (
            "Use enough output tokens",
            "The default 512 tokens is a short preview. Open Generation settings for a longer output, temperature and random seed. Export CSV for the full gene table, or JSON for the complete experiment and provenance.",
        ),
        (
            "Research use only",
            "Quantized biological accuracy has not been benchmarked. Predictions require experimental validation and must not be used for diagnosis or treatment. The app does not upload experiment data.",
        ),
    ] {
        body = body
            .child(label(title, 18., 600.))
            .child(note(description).font(TextStyle::new(14., 400.).lh(22.)))
            .child(el().h(8.));
    }
    body.child(button(
        "model-source",
        "Read Google’s model card",
        false,
        false,
        |s, tx| {
            if let Err(e) = tx.open_url("https://huggingface.co/google/cellgemma-e4b") {
                s.error = e.to_string();
            }
        },
    ))
}
pub(super) fn view(s: &State, cx: &mut Cx<State>) -> El {
    let width = cx.window_size().0;
    let header = row()
        .w_full()
        .h(58.)
        .px(20.)
        .gap(18.)
        .center_y()
        .fill(color("#fafbfc"))
        .child(label("Cellarium", 16., 650.).w(266.))
        .child(quiet_button(
            "workspace",
            "Workspace",
            s.page == 0,
            |s, _| s.page = 0,
        ))
        .child(quiet_button("models", "Models", s.page == 2, |s, _| {
            s.page = 2
        }))
        .child(quiet_button("history", "Session", s.page == 3, |s, _| {
            s.page = 3
        }))
        .child(quiet_button("guide", "Guide", s.page == 1, |s, _| {
            s.page = 1
        }))
        .child(el().grow(1.))
        .child(el().size(7., 7.).radius(3.5).fill(if s.model == "ready" {
            color("#278264")
        } else {
            color("#8b93a1")
        }))
        .child(quiet_button(
            "model-settings",
            model_label(s),
            s.page == 2,
            |s, _| s.page = if s.page == 2 { 0 } else { 2 },
        ));
    let content = if s.page == 1 {
        guide().grow(1.).min_h(0.).scroll(ScrollSpec {
            stick_bottom: false,
        })
    } else if s.page == 2 {
        let mut panel = col()
            .w(660.)
            .gap(18.)
            .child(download_panel(s))
            .child(quiet_button(
                "back",
                "Return to workspace",
                false,
                |s, _| s.page = 0,
            ));
        if !s.error.is_empty() {
            panel = panel.child(note(&s.error).role("alert").color(color("#963f2e")));
        }
        col()
            .w_full()
            .grow(1.)
            .min_h(0.)
            .padding(32.)
            .scroll(ScrollSpec {
                stick_bottom: false,
            })
            .child(panel)
    } else if s.page == 3 {
        session(s)
    } else {
        row()
            .w_full()
            .grow(1.)
            .min_h(0.)
            .child(sidebar(s))
            .child(el().w(1.).h_full().fill(color("#dce0e6")))
            .child(results(s, width - 305.))
    };
    let status = if s.busy {
        s.status.as_str()
    } else if !s.error.is_empty() {
        "Needs attention"
    } else if s.sample == 0 {
        "Sample results · fictional data"
    } else if s.model == "ready" {
        if s.bf16 {
            "CellGemma E4B · BF16 MLX · local inference"
        } else {
            "CellGemma E4B · 4-bit MLX · local inference"
        }
    } else {
        "CellGemma E4B · local inference"
    };
    col()
        .w_full()
        .h_full()
        .fill(Color::WHITE)
        .child(header)
        .child(rule())
        .child(content)
        .child(rule())
        .child(
            row()
                .w_full()
                .h(28.)
                .px(20.)
                .center_y()
                .gap(20.)
                .fill(color("#fafbfc"))
                .child(
                    label(status, 11., 400.)
                        .key("status")
                        .role("status")
                        .color(muted())
                        .grow(1.)
                        .truncate(),
                )
                .child(label("Research use only", 11., 400.).color(muted())),
        )
}

fn run_details(r: &Value) -> String {
    let source = r["model_repo"].as_str().unwrap_or("local");
    let variant = if source.ends_with("-bf16") {
        "BF16"
    } else if source.ends_with("-4bit") {
        "4-bit"
    } else {
        "Local model"
    };
    format!(
        "{}  ·  {}  ·  Seed {}  ·  {} tokens",
        r["dataset"].as_str().unwrap_or("").to_uppercase(),
        variant,
        r["seed"],
        r["tokens"]
    )
}

fn session(s: &State) -> El {
    let mut panel=col().w_full().grow(1.).min_h(0.).padding(32.).gap(16.)
        .child(label("Session results",20.,650.))
        .child(note("The last eight runs stay in memory until you quit. Opening another dataset resets the imported control. Export JSON to keep a copy."))
        .child(rule());
    if s.history.is_empty() {
        panel = panel
            .child(label("No completed runs", 15., 600.))
            .child(note("Fictional previews are excluded from this list."))
            .child(quiet_button(
                "back",
                "Return to workspace",
                false,
                |s, _| s.page = 0,
            ));
    }
    for (i, r) in s.history.iter().enumerate() {
        let summary = r["perturbation"]
            .as_str()
            .unwrap_or("")
            .lines()
            .next()
            .unwrap_or("");
        panel = panel
            .child(
                row()
                    .w_full()
                    .center_y()
                    .gap(16.)
                    .child(
                        col()
                            .grow(1.)
                            .min_w(0.)
                            .gap(5.)
                            .child(label(run_details(r), 14., 600.))
                            .child(label(summary, 13., 400.).color(muted()).truncate()),
                    )
                    .child(number(if r["truncated"] == true {
                        "Partial"
                    } else {
                        "Complete"
                    }))
                    .child(button(
                        &format!("open-{i}"),
                        "View result",
                        false,
                        s.busy,
                        move |s, _| {
                            let r = s.history[i].clone();
                            let sample = if r["dataset"] == "k562" { 2 } else { 1 };
                            if sample != s.sample {
                                s.select_sample(sample);
                            }
                            s.display_result(r);
                            s.page = 0;
                        },
                    )),
            )
            .child(rule());
    }
    panel.scroll(ScrollSpec {
        stick_bottom: false,
    })
}
