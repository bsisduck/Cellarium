use super::*;

pub fn run_details(r: &Value) -> String {
    let source = r["model_repo"].as_str().unwrap_or("local");
    let variant = if source.ends_with("-bf16") {
        "BF16"
    } else if source.ends_with("-4bit") {
        "4-bit"
    } else {
        "Local model"
    };
    format!(
        "{} · {variant} · Seed {} · {} tokens",
        r["dataset"].as_str().unwrap_or_default().to_uppercase(),
        r["seed"],
        r["tokens"]
    )
}

fn model_label(s: &State) -> &'static str {
    if s.busy && s.phase == "download" {
        "Downloading"
    } else if s.busy && s.model != "ready" {
        "Preparing"
    } else {
        match s.model.as_str() {
            "ready" => "Ready",
            "error" => "Needs attention",
            _ if s.cached == Some(true) => "On disk",
            _ if s.downloaded > 0 => "Paused",
            _ if s.cached.is_none() && s.error.is_empty() => "Checking",
            _ => "Not loaded",
        }
    }
}

pub fn scroll(content: El) -> El {
    content.grow(1.).min_h(0.).scroll(ScrollSpec {
        stick_bottom: false,
    })
}

impl Theme {
    fn header(self, s: &State) -> El {
        let mut bar = row().w_full().h(60.).px(20.).center_y().gap(4.).child(
            row()
                .w(282.)
                .gap(10.)
                .center_y()
                .child(self.glyph(Mark::Cell, 28., self.action))
                .child(self.label("Cellarium", 18., 680.)),
        );
        for (page, key, title) in [
            (Page::Workspace, "workspace", "Workspace"),
            (Page::Projects, "history", "Projects"),
            (Page::Models, "models", "Models"),
            (Page::Guide, "guide", "Guide"),
        ] {
            bar = bar.child(
                self.tab(key, title, s.page == page, move |s, _| s.page = page)
                    .h(36.),
            );
        }
        let dark = self.dark;
        let switch = if dark {
            "Use light mode"
        } else {
            "Use dark mode"
        };
        bar.child(el().grow(1.))
            .child(
                self.control("study", "Open Study in browser", false, open_study)
                    .help("Open the local study notebook in your browser. Nothing is transferred.")
                    .child(
                        row()
                            .gap(5.)
                            .center_y()
                            .child(self.label("Study", 13., 600.))
                            .child(self.glyph(Mark::External, 16., self.muted)),
                    ),
            )
            .child(el().w(1.).h(22.).fill(self.line))
            .child(
                self.control("theme", switch, false, move |s, tx| {
                    s.theme_override = Some(!dark);
                    tx.instant();
                })
                .w(40.)
                .px(0.)
                .help(switch)
                .child(self.glyph(
                    if dark { Mark::Light } else { Mark::Dark },
                    19.,
                    self.ink,
                )),
            )
    }

    fn footer(self, s: &State) -> El {
        let is_demo = s.result["mode"] == "demo" && s.page == Page::Workspace;
        let status = if !s.error.is_empty() {
            "Needs attention"
        } else if s.busy {
            &s.status
        } else if is_demo && s.notebook.dirty() {
            "Unsaved project · Stored in memory"
        } else if is_demo {
            "Offline example · Local only"
        } else if s.page == Page::Projects && s.notebook.dirty() {
            "Unsaved project · Stored in memory"
        } else if s.status.starts_with("Checking the model") {
            "Local workspace"
        } else {
            &s.status
        };
        row()
            .w_full()
            .h(32.)
            .px(20.)
            .gap(14.)
            .center_y()
            .fill(self.sidebar)
            .child(
                self.control("model-settings", "Open model settings", false, |s, _| {
                    s.page = Page::Models
                })
                .h(26.)
                .px(0.)
                .child(
                    row()
                        .w(270.)
                        .gap(8.)
                        .center_y()
                        .child(el().size(7., 7.).radius(4.).fill(if s.model == "ready" {
                            self.action
                        } else {
                            self.muted
                        }))
                        .child(
                            self.label(
                                format!(
                                    "CellGemma E4B · {} · {}",
                                    if s.bf16 { "BF16" } else { "4-bit" },
                                    model_label(s)
                                ),
                                11.5,
                                500.,
                            )
                            .color(self.muted),
                        ),
                ),
            )
            .child(
                self.label(status, 11.5, 400.)
                    .key("status")
                    .role("status")
                    .grow(1.)
                    .min_w(0.)
                    .color(self.muted)
                    .truncate(),
            )
            .child(
                self.label("Research preview · No clinical use", 11.5, 500.)
                    .color(self.muted),
            )
    }

    fn experiment(self, s: &State, compact: bool) -> El {
        let mut options = col().w_full().gap(4.);
        for (key, sample, title, detail, mark) in [
            (
                "sample-1",
                Experiment::Tahoe,
                "Drug response",
                "Tahoe",
                Mark::Drug,
            ),
            (
                "sample-2",
                Experiment::K562,
                "Gene knockdown",
                "K562",
                Mark::Gene,
            ),
            (
                "sample-0",
                Experiment::Demo,
                "Offline example",
                "Fictional",
                Mark::Offline,
            ),
        ] {
            let selected = s.sample == sample;
            let color = if selected { self.action } else { self.muted };
            options = options.child(
                self.control(key, &format!("{title}, {detail}"), s.busy, move |s, _| {
                    s.select_sample(sample)
                })
                .description(if selected { "Selected" } else { "" })
                .w_full()
                .px(10.)
                .h(if compact { 38. } else { 42. })
                .fill(if selected {
                    self.selected
                } else {
                    Color::TRANSPARENT
                })
                .child(
                    row()
                        .w_full()
                        .center_y()
                        .gap(9.)
                        .child(self.glyph(mark, 18., color))
                        .child(
                            self.label(title, 13., if selected { 640. } else { 500. })
                                .grow(1.)
                                .color(if selected { self.action } else { self.ink }),
                        )
                        .child(self.label(detail, 12., 500.).color(color)),
                ),
            );
        }
        options
    }

    fn demo_options(self, s: &State, height: f32) -> El {
        let kd = s.result["kind"] == "knockdown";
        let compact = height < 780.;
        col().w_full().gap(if compact {9.} else {12.})
            .child(self.label("Example type",14.,620.))
            .child(row().w_full().gap(4.)
                .child(self.tab("example-drug","Drug",!kd,|s,_|s.show_demo(false,false)).grow(1.))
                .child(self.tab("example-kd","Knockdown",kd,|s,_|s.show_demo(true,false)).grow(1.)))
            .child(self.note(if compact {"Compare A and B with the same control."} else {"Examples A and B share the same starting values. Open Compare to inspect them together."}))
            .child(self.rule())
            .child(row().w_full().center_y()
                .child(self.label("Project notes",14.,620.).grow(1.))
                .child(self.tab("edit-project","Open project",false,|s,_|s.page=Page::Projects).h(32.).px(6.)))
            .child(self.input("quick-notes","Project notes",&s.notebook.notes,|s|&mut s.notebook.notes,if compact {(height-598.).clamp(68.,170.)}else{(height-656.).clamp(82.,180.)})
                .placeholder("Record a question or observation…",self.muted))
            .child(self.note(if s.notebook.dirty() {"Unsaved changes. Save in Projects."} else {"Saved only when you choose Save project."}))
    }

    fn experiment_options(self, s: &State, compact: bool) -> El {
        let mut fields = col().w_full().gap(if compact { 8. } else { 12. }).child(
            row()
                .w_full()
                .center_y()
                .child(self.label("Starting cell", 14., 620.).grow(1.))
                .child(
                    self.label(
                        if s.imported.is_some() {
                            "Imported"
                        } else {
                            "Google sample"
                        },
                        12.,
                        500.,
                    )
                    .color(self.muted),
                ),
        );
        if let Some((genes, _)) = &s.imported {
            fields = fields
                .child(
                    self.label(
                        format!("{} · {} genes", s.imported_name, genes.len()),
                        12.,
                        500.,
                    )
                    .w_full()
                    .truncate()
                    .help_when_truncated(&s.imported_name),
                )
                .child(
                    self.button(
                        "clear-import",
                        "Use sample instead",
                        false,
                        s.busy,
                        |s, _| s.clear_control(),
                    )
                    .w_full(),
                );
        } else {
            fields = fields.child(
                row()
                    .w_full()
                    .center_y()
                    .gap(8.)
                    .child(self.label("Cell index (0–99)", 13., 400.).grow(1.))
                    .child(
                        self.input(
                            "cell-index",
                            "Control index from 0 to 99",
                            &s.cell,
                            |s| &mut s.cell,
                            38.,
                        )
                        .w(76.),
                    ),
            );
        }
        fields = fields
            .child(
                self.button(
                    "import",
                    "Import expression CSV…",
                    false,
                    s.busy,
                    import_csv,
                )
                .h(if compact { 36. } else { 40. })
                .w_full()
                .help(
                    "Use gene,expression and normalized log1p values for 10–30,000 unique genes.",
                ),
            )
            .child(if s.sample == Experiment::K562 {
                self.field(
                    "knockdown",
                    "Gene to knock down",
                    &s.gene,
                    |s| &mut s.gene,
                    40.,
                )
            } else {
                self.field(
                    "treatment",
                    "Treatment",
                    &s.treatment,
                    |s| &mut s.treatment,
                    112.,
                )
            })
            .child(
                self.tab(
                    "advanced",
                    if s.advanced {
                        "Hide generation settings"
                    } else {
                        "Generation settings…"
                    },
                    s.advanced,
                    |s, _| s.advanced = !s.advanced,
                )
                .h(if compact { 34. } else { 40. })
                .w_full(),
            );
        if s.advanced {
            fields
                .child(self.field(
                    "tokens",
                    "Output tokens (32–8,192)",
                    &s.tokens,
                    |s| &mut s.tokens,
                    40.,
                ))
                .child(self.field(
                    "temperature",
                    "Temperature (0–2)",
                    &s.temperature,
                    |s| &mut s.temperature,
                    40.,
                ))
                .child(self.field("seed", "Random seed", &s.seed, |s| &mut s.seed, 40.))
                .child(self.note(
                    "512 tokens gives a short preview. Increase the limit for a fuller output.",
                ))
        } else if compact {
            fields
        } else {
            fields.child(
                self.label(
                    format!("{} tokens · Seed {}", s.tokens.text, s.seed.text),
                    12.,
                    400.,
                )
                .color(self.muted)
                .w_full()
                .truncate(),
            )
        }
    }

    fn sidebar(self, s: &State, height: f32) -> El {
        let demo = s.sample == Experiment::Demo;
        let compact = height < 780.;
        let fields = col()
            .w_full()
            .px(20.)
            .py(if compact { 12. } else { 20. })
            .gap(if compact { 9. } else { 14. })
            .child(self.label("Experiment", 15., 650.))
            .child(self.experiment(s, compact))
            .child(self.rule())
            .child(if demo {
                self.demo_options(s, height)
            } else {
                self.experiment_options(s, compact)
            });
        let run = if demo {
            if first_line(&s.result["perturbation"]).ends_with(" B") {
                "Show example A"
            } else {
                "Show example B"
            }
        } else if s.busy && s.model == "ready" {
            "Running prediction…"
        } else if s.busy {
            "Preparing model…"
        } else if s.model == "ready" {
            "Run prediction"
        } else if s.cached == Some(true) {
            "Load model"
        } else {
            "Set up model"
        };
        col()
            .key("sidebar")
            .w(304.)
            .h_full()
            .fill(self.sidebar)
            .child(scroll(fields))
            .child(self.rule())
            .child(
                col()
                    .w_full()
                    .px(20.)
                    .py(14.)
                    .gap(8.)
                    .child(
                        self.button("run", run, true, s.busy, |s, _| {
                            if s.sample == Experiment::Demo || s.model == "ready" {
                                s.predict();
                            } else if s.cached == Some(true) {
                                s.command(json!({"action":"load"}));
                            } else {
                                s.page = Page::Models;
                            }
                        })
                        .w_full()
                        .h(42.),
                    )
                    .child(self.note(if demo {
                        "Switch examples without running a model."
                    } else {
                        "Inputs stay on this Mac."
                    })),
            )
    }

    fn model_panel(self, s: &State) -> El {
        if s.engine_mismatch {
            return self.warning(ENGINE_MISMATCH);
        }
        let ready = s.model == "ready";

        let mut panel =
            col()
                .w_full()
                .gap(14.)
                .child(self.label("CellGemma E4B", 20., 650.))
                .child(self.note(
                    "Choose a local format. Switching releases the current model from memory.",
                ))
                .child(self.rule());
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
                "Original precision with higher memory use",
            ),
        ] {
            let selected = bf16 == s.bf16;
            panel = panel
                .child(
                    row()
                        .w_full()
                        .center_y()
                        .gap(14.)
                        .py(3.)
                        .child(
                            el().size(16., 16.)
                                .radius(8.)
                                .center()
                                .border(1.6, if selected { self.action } else { self.border })
                                .child(el().size(8., 8.).radius(4.).fill(if selected {
                                    self.action
                                } else {
                                    Color::TRANSPARENT
                                })),
                        )
                        .child(
                            col()
                                .grow(1.)
                                .min_w(0.)
                                .gap(4.)
                                .child(self.label(title, 14., 620.))
                                .child(self.note(detail)),
                        )
                        .child(self.num(size))
                        .child(
                            self.button(
                                if bf16 { "bf16" } else { "4bit" },
                                if selected { "Selected" } else { "Select" },
                                false,
                                selected || s.busy,
                                move |s, _| s.select_model(bf16),
                            )
                            .w(90.),
                        ),
                )
                .child(self.rule());
        }
        let mut disk = row().w_full().center_y().gap(10.).child(
            self.label(
                match s.free_bytes {
                    Some(n) => format!(
                        "{:.2} GB cached  ·  {:.1} GB free",
                        s.downloaded as f64 / 1e9,
                        n as f64 / 1e9
                    ),
                    None => format!("{:.2} GB cached", s.downloaded as f64 / 1e9),
                },
                12.,
                500.,
            )
            .color(self.muted)
            .grow(1.),
        );
        if !s.busy && !ready && (s.cached == Some(true) || !s.enough_space() || s.downloaded > 0) {
            disk = disk.child(
                self.tab("recheck", "Recheck disk", false, |s, _| {
                    s.command(json!({"action":"prepare"}))
                })
                .h(32.)
                .px(8.)
                .help("Refresh free space and the local cache without loading weights."),
            );
        }
        if !s.busy && (s.cached == Some(true) || s.downloaded > 0) {
            disk = disk.child(
                self.tab("show-files", "Show files", false, reveal_cache)
                    .h(32.)
                    .px(8.)
                    .help("Release memory before managing the local Hugging Face cache in Finder."),
            );
        }
        panel = panel.child(disk);
        if s.busy {
            if s.phase == "download" {
                let progress = (s.downloaded as f32 / s.download_total.max(1) as f32).clamp(0., 1.);
                panel = panel
                    .child(
                        rune::canvas_with(move |[w, h], _| {
                            rune::Shape::new()
                                .rounded_rect([0., 0., w, h], h / 2., self.line)
                                .rounded_rect([0., 0., w * progress, h], h / 2., self.action)
                        })
                        .w_full()
                        .h(6.),
                    )
                    .child(self.num(format!(
                        "{:.2} / {:.2} GB · {:.0}%",
                        s.downloaded as f64 / 1e9,
                        s.download_total as f64 / 1e9,
                        progress * 100.
                    )));
            } else {
                panel = panel.child(self.note(&s.status).role("status"));
            }
        } else if ready {
            panel = panel
                .child(
                    self.button("unload", "Release memory", false, false, |s, _| {
                        s.command(json!({"action":"unload"}))
                    }),
                )
                .child(self.note(
                    "This keeps the files on disk. Select Show files to manage them in Finder.",
                ));
        } else {
            let title = if s.cached == Some(true) {
                "Load model"
            } else if s.downloaded > 0 || s.status.starts_with("Paused") {
                "Resume download"
            } else if s.bf16 {
                "Download BF16 · 15.60 GB"
            } else {
                "Download 4-bit · 4.49 GB"
            };
            if !s.enough_space() {
                panel =
                    panel.child(self.warning(
                        "Insufficient disk space. Free space or select the smaller format.",
                    ));
            }
            panel=panel.child(self.button("load",title,true,!s.enough_space(),|s,_|s.command(json!({"action":"load"}))).w_full())
                .child(self.note(if s.cached==Some(true) {"The model is on this Mac. Load it into memory to run predictions offline."}
                    else {"Downloads from Hugging Face and loads into memory. Pause keeps completed files for later."}));
        }
        panel
    }

    fn empty(self, s: &State) -> El {
        let mut body = col().w_full().gap(20.);
        if s.model == "ready" {
            body=body.child(self.label(if s.busy {"Running prediction"}else {"Experiment review"},22.,650.))
                .child(self.note(if s.busy {&s.status} else {"Review the starting cell and experiment settings, then choose Run prediction."}))
                .child(self.rule())
                .child(self.label(if s.sample==Experiment::K562 {"Gene knockdown · K562 CRISPRi"} else {"Drug response · Tahoe"},16.,620.))
                .child(self.note("Use a matched control with normalized log1p expression. A CSV must contain gene,expression and 10–30,000 unique symbols."))
                .child(self.warning("Predictions require independent validation. Keep patient records out of this preview."));
        } else {
            body=body.child(row().w_full().center_y().gap(18.)
                .child(col().grow(1.).min_w(0.).gap(6.)
                    .child(self.label("Explore Cellarium",22.,650.))
                    .child(self.note("Try the chart, table and comparisons with fictional data. No model or account needed.")))
                .child(self.button("explore","Explore sample results",false,s.busy,|s,_|s.select_sample(Experiment::Demo))))
                .child(self.rule())
                .child(self.model_panel(s));
        }
        scroll(body)
    }

    fn projects(self, s: &State, width: f32, height: f32) -> El {
        let mut runs = col()
            .w_full()
            .gap(14.)
            .child(
                row()
                    .w_full()
                    .gap(10.)
                    .center_y()
                    .child(
                        self.label(format!("Model results · {}/8", s.history.len()), 16., 620.)
                            .grow(1.),
                    )
                    .child(self.button(
                        "result-open",
                        "Open result JSON…",
                        false,
                        s.busy,
                        project::add_result,
                    )),
            )
            .child(self.rule());
        if s.history.is_empty() {
            runs=runs.child(self.label("No model results yet",15.,600.))
                .child(self.note("Open a saved v2 result or complete a prediction. Fictional examples stay separate from the model history."))
                .child(self.tab("back","Return to workspace",false,|s,_|s.page=Page::Workspace));
        }
        for (i, r) in s.history.iter().enumerate() {
            let summary = first_line(&r["perturbation"]);
            runs = runs
                .child(
                    row()
                        .w_full()
                        .gap(10.)
                        .center_y()
                        .child(
                            col()
                                .grow(1.)
                                .min_w(0.)
                                .gap(5.)
                                .child(
                                    self.label(summary, 14., 600.)
                                        .w_full()
                                        .truncate()
                                        .help_when_truncated(summary),
                                )
                                .child(self.note(run_details(r)))
                                .child(
                                    self.label(
                                        if r["truncated"] == true {
                                            "Partial output"
                                        } else {
                                            "Complete"
                                        },
                                        12.,
                                        500.,
                                    )
                                    .color(
                                        if r["truncated"] == true {
                                            self.warning
                                        } else {
                                            self.action
                                        },
                                    ),
                                ),
                        )
                        .child(self.button(
                            &format!("open-{i}"),
                            "View",
                            false,
                            s.busy,
                            move |s, _| {
                                if let Some(run) = s.history.get(i).cloned() {
                                    project::review(s, run, false);
                                }
                            },
                        ))
                        .child(
                            self.button(
                                &format!("forget-{i}"),
                                "Remove",
                                false,
                                s.busy,
                                move |s, _| project::remove(s, i),
                            )
                            .help("Remove from this project only. Saved files stay unchanged."),
                        ),
                )
                .child(self.rule());
        }
        let notebook=col().w((width*0.44).clamp(382.,580.)).gap(16.)
            .child(self.field("project-title","Project name",&s.notebook.title,|s|&mut s.notebook.title,40.))
            .child(self.input("notes","Project notes",&s.notebook.notes,|s|&mut s.notebook.notes,(height-448.).max(200.))
                .placeholder("Record the question, context and limitations…",self.muted))
            .child(self.note("Save to a private folder. Project JSON includes notes and up to eight full model results in plain text. Observed CSVs and source paths stay out of the file."))
            .child(self.note("Keep identifiable patient information out of this preview."));
        scroll(
            col()
                .w_full()
                .padding(32.)
                .gap(22.)
                .child(
                    row()
                        .w_full()
                        .center_y()
                        .gap(10.)
                        .child(self.label("Project notebook", 22., 650.))
                        .child(
                            self.label(
                                if s.notebook.dirty() {
                                    "Unsaved changes"
                                } else {
                                    "Local only"
                                },
                                12.,
                                500.,
                            )
                            .color(self.muted)
                            .grow(1.),
                        )
                        .child(self.button("project-new", "New", false, s.busy, project::create))
                        .child(self.button(
                            "project-open",
                            "Open project…",
                            false,
                            s.busy,
                            project::open,
                        ))
                        .child(self.button(
                            "project-save",
                            "Save project…",
                            true,
                            s.busy,
                            project::save,
                        )),
                )
                .child(self.rule())
                .child(
                    row()
                        .w_full()
                        .gap(36.)
                        .child(notebook)
                        .child(runs.min_w(0.).grow(1.).w(0.)),
                ),
        )
    }

    fn guide(self) -> El {
        let mut body = col().w(720.).gap(14.);
        for (title, details) in [
            (
                "A first look at Cellarium",
                "Start with Offline example. Select a gene in Chart, then open Workflow to trace the two references. Compare places the fictional examples side by side.",
            ),
            (
                "Prepare a local model",
                "Choose 4-bit or BF16 in Models. A download starts only after you choose Download. When files are cached, select Load model. Release memory keeps them on disk. Show files opens Finder for manual storage management.",
            ),
            (
                "Match the experiment",
                "Drug response uses Tahoe. Gene knockdown uses K562 CRISPRi. Control CSVs need gene,expression columns and 10–30,000 unique symbols in the selected decoder. Supply finite normalized log1p values from 0 to 100.",
            ),
            (
                "Read two different changes",
                "Total change subtracts the starting control. Residual subtracts the mean baseline, which includes the decoder’s average shift. The rank records generated order within a direction. A gene without a rank can still differ from the control.",
            ),
            (
                "Check a comparison",
                "Run pairs require complete results with identical experiment type, decoder, control, baseline, units and symbols. For observed expression, verify the same treatment, assay, control and normalization. Correlation is descriptive and cannot establish accuracy.",
            ),
            (
                "Keep a record",
                "Projects hold notes and up to eight model runs. Opening a result shows its saved output and leaves the next run’s inputs separate. Open Study for a separate local browser notebook. Transfer files only by explicit export and import.",
            ),
            (
                "Keyboard shortcuts",
                "⌘1–4 open Workspace, Projects, Models and Guide. Use ⌘F to find a gene and ⌘S to save the project. Tab and Shift-Tab move between controls.",
            ),
            (
                "Research preview",
                "Cellarium has no independent accuracy validation. Do not use it for diagnosis or treatment. Keep identifiable patient records outside this app.",
            ),
        ] {
            body = body
                .child(self.label(title, 18., 620.))
                .child(self.note(details).font(TextStyle::new(14., 400.).lh(22.)))
                .child(el().h(8.));
        }
        body.child(self.button(
            "model-source",
            "Read Google’s model card",
            false,
            false,
            |s, tx| {
                if tx
                    .open_url("https://huggingface.co/google/cellgemma-e4b")
                    .is_err()
                {
                    s.error = "Could not open the model card.".into();
                }
            },
        ))
    }
}

pub(super) fn view(s: &State, cx: &mut Cx<State>) -> El {
    let t = Theme::new(s.theme_override.unwrap_or(cx.system_dark()));
    let (width, height) = cx.window_size();
    let mut body = col()
        .w_full()
        .h_full()
        .fill(t.canvas)
        .on_key_preview(|s: &mut State, event, tx| {
            if tx.key_repeat() || event.mods.alt || event.mods.shift || !event.mods.cmd {
                return false;
            }
            if event.is_command('f') && s.page == Page::Workspace && !s.result.is_null() {
                tx.focus("filter", true);
                return true;
            }
            if event.is_command('s') && !s.busy {
                project::save(s, tx);
                return true;
            }
            for (key, page) in [
                ('1', Page::Workspace),
                ('2', Page::Projects),
                ('3', Page::Models),
                ('4', Page::Guide),
            ] {
                if event.is_command(key) {
                    s.page = page;
                    return true;
                }
            }
            false
        })
        .child(t.header(s))
        .child(t.rule());
    if !s.error.is_empty() {
        body = body.child(
            row()
                .w_full()
                .px(20.)
                .py(6.)
                .gap(16.)
                .center_y()
                .fill(t.alert)
                .child(
                    t.note(&s.error)
                        .key("error")
                        .role("alert")
                        .color(t.negative)
                        .grow(1.)
                        .min_w(0.)
                        .w(0.),
                )
                .child(
                    t.button("dismiss", "Dismiss", false, false, |s, _| s.error.clear())
                        .h(34.),
                ),
        );
    }
    if s.busy {
        let run = s.model == "ready";
        body = body.child(
            row()
                .w_full()
                .px(20.)
                .py(6.)
                .gap(16.)
                .center_y()
                .fill(t.sidebar)
                .child(
                    t.label(&s.status, 13., 500.)
                        .role("status")
                        .truncate()
                        .grow(1.)
                        .min_w(0.),
                )
                .child(
                    t.button(
                        "cancel",
                        if run { "Cancel run" } else { "Pause" },
                        false,
                        false,
                        |s, _| s.pause(),
                    )
                    .h(36.),
                ),
        );
    }
    let content = match s.page {
        Page::Workspace => row()
            .grow(1.)
            .min_h(0.)
            .w_full()
            .child(t.sidebar(s, height))
            .child(el().w(1.).h_full().fill(t.line))
            .child(
                col()
                    .key("results")
                    .grow(1.)
                    .h_full()
                    .min_w(0.)
                    .px(24.)
                    .py(20.)
                    .child(if s.result.is_null() {
                        t.empty(s)
                    } else {
                        t.results(s, width - 353., height)
                    }),
            ),
        Page::Guide => scroll(col().w_full().padding(32.).child(t.guide())),
        Page::Models => scroll(
            col()
                .w_full()
                .padding(32.)
                .gap(20.)
                .child(t.model_panel(s).w(720.))
                .child(t.rule().w(720.))
                .child(row().w(720.).center_y().gap(12.)
                    .child(col().min_w(0.).grow(1.).gap(5.)
                        .child(t.label("Study notebook",15.,620.))
                        .child(t.note("Open the separate browser notebook for medical reference models. Expression runs use CellGemma.")))
                    .child(t.button("study-from-models","Open Study ↗",false,false,open_study)))
                .child(t.tab("back", "Return to workspace", false, |s, _| {
                    s.page = Page::Workspace
                })),
        ),
        Page::Projects => t.projects(s, width, height),
    };
    body.child(content).child(t.rule()).child(t.footer(s))
}
