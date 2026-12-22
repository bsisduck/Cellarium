# ![Cellarium · CellGemma for Apple silicon](docs/images/cellarium.svg)

Explore a cell response, compare two results and keep a question beside the evidence. **Cellarium** includes a Mac workspace, a browser demo and a project notebook for students and researchers. Start with eight fictional genes. No model, account or patient data is needed.

[Try the demo](#try-the-browser-preview) · [Install on Mac](#build-the-mac-app) · [Choose a model](#choose-a-model) · [Read a comparison](#read-the-results) · [Study notebook](docs/study.md) · [Capabilities](docs/capabilities.md) · [Validation](docs/validation.md)

[![Cellarium with a fictional eight-gene response and the selected gene’s control, mean baseline, prediction, residual and total change](docs/images/browser.webp)](docs/images/browser.webp)

**Research and education preview · 0.2.0.** The examples illustrate the interface. Independent scientific validation is pending for both MLX conversions. Exclude identifiable health information and never use this preview for clinical decisions.

## Try the browser preview

With [Bun](https://bun.sh/) installed, run these commands from the repository root.

```sh
cd cellgemma/web
bun install --frozen-lockfile
bun run dev
```

Open [Workspace](http://127.0.0.1:3000/). Select **Run example**, choose a gene, then try **Show workflow** and **Compare**. Select **Add to Study** to review one row before saving it in a note. The sun or moon switches between light and dark.

For a standalone copy, run `bun run build` in the same folder and open `dist/preview.html` in a browser. Open `dist/study.html` to go straight to the notebook. Both files include the interface and illustrations. No server is needed for the examples. See the [website guide](docs/website.md) for all entry points.

## Read the results

| [Mac workflow](docs/images/mac-workflow.webp) | [Matched comparison](docs/images/mac-compare.webp) |
| --- | --- |
| [![Workflow showing how control, baseline and prediction relate for a fictional gene](docs/images/mac-workflow.webp)](docs/images/mac-workflow.webp) | [![Heatmap and scatter plot comparing two examples. The signed gap is current minus other](docs/images/mac-compare.webp)](docs/images/mac-compare.webp) |

For **GENE_A** in fictional example A, the control is 3.000 and the prediction is 5.100. The two differences answer different questions.

| Measure | Calculation | Example in arbitrary units |
| --- | --- | ---: |
| Mean baseline | Expected expression after the dataset’s average shift, floored at zero | 3.200 |
| Residual | Prediction − mean baseline | +1.900 |
| Total change | Prediction − control | +2.100 |

The [chart](docs/images/mac-chart.webp) and [gene table](docs/images/mac-table.webp) use the same rows. For model output, levels use normalized log1p expression. A residual rank records generated order within a direction. It does not measure significance. Inspect provenance and truncation before interpreting any values.

**Compare** aligns rows by gene. Run pairs must agree on data type, experiment, decoder, units, control fingerprint, control values, mean baselines and gene set. Select **Total change** or **Residual** to apply the same reference level to both profiles. The browser comparison CSV names the chosen measure.

The horizontal axis shows the current result and the vertical axis shows its reference. The diagonal marks equality. A positive gap means the current value exceeds the reference. For GENE_A, A minus B gives +2.100 − 1.400 = **+0.700**. The residuals give the same gap, +1.900 − 1.200 = **+0.700**.

Observed comparisons require a complete model result, one matched measurement per gene and confirmation of assay, treatment, control and scale. The displayed difference is predicted minus observed. A correlation describes agreement in the selected file. Read the [independent review protocol](docs/validation.md) before drawing conclusions.

### Supported inputs

| Experiment | Decoder | Input |
| --- | --- | --- |
| Drug response | Tahoe | Treatment description |
| Gene knockdown | K562 | One gene symbol |

The app exposes these two pairings from [CellGemma E4B](https://huggingface.co/google/cellgemma-e4b). Switching the experiment clears an incompatible imported control. Controls and observations use UTF-8 CSV with the header `gene,expression`, 10–30,000 unique ASCII gene symbols and finite normalized log1p values between 0 and 100. The file limit is 2 MB. Keep raw counts and additional columns out of this format.

Save a CSV for the table or a version 2 result JSON for reimport. The JSON can contain the treatment description, control values, model output and linkable control fingerprint. Keep it private. Session history is temporary. Save a project before quitting.

## Study notebook

[![Study with a project, editable note, sources and an attached fictional result](docs/images/study.webp)](docs/images/study.webp)

Start a project for a course, paper or review. Record questions and sources, search notes, attach result snapshots or import a Mac project. **Export project** saves a JSON copy. Confirm that the file exists before dismissing the backup reminder. Browser saving is optional. Local project files and saved browser copies are unencrypted.

Optional **Study tools** support text explanations, recall quizzes and related-note search through a separately installed local service. Presets cover MedGemma 2 E4B, 26B A4B, a community LiteRT-LM conversion through a compatible adapter, and EmbeddingGemma for Biomedicine. Review the exact request before sending. The notebook does not install these models or verify what the service runs. See the [notebook and provider guide](docs/study.md) for terms, supported formats and privacy limits.

## Build the Mac app

The pinned MLX dependency requires **Apple silicon and macOS 27 or later**. Install Xcode Command Line Tools, Rust with Cargo, [uv](https://docs.astral.sh/uv/), Python 3.12 and Bun. From the repository root, build a local development copy.

```sh
./cellgemma/macos/script/build_and_run.sh --build
```

Open `cellgemma/artifacts/macos/Cellarium.app` and choose **Explore sample results**. The app includes the engine and offline notebook. Weights are separate. Omit `--build` to launch after building.

If you have a verified installer, open the disk image, drag **Cellarium** to **Applications** and eject it. Keep macOS protections enabled. A private signed preview may still be blocked. No notarized public installer is included in this repository. See [packaging and verification](docs/macos.md).

### Choose a model

[![Models view with two Apple silicon download sizes and a path to the offline example](docs/images/mac-models.webp)](docs/images/mac-models.webp)

In **Models**, check free space, select a format and choose **Download** to fetch it from Hugging Face and load it. Allow extra temporary disk space. **Pause** preserves completed files. When a complete copy is available, choose **Load model** in a later session. **Release memory** keeps the files. **Show files** opens the local cache in Finder.

| CellGemma conversion | Approximate download | Notes |
| --- | ---: | --- |
| [4-bit MLX](https://huggingface.co/bsisduck/cellgemma-e4b-mlx-4bit) | 4.49 GB | Smaller transfer and lower memory demand |
| [BF16 MLX](https://huggingface.co/bsisduck/cellgemma-e4b-mlx-bf16) | 15.60 GB | Higher precision and greater memory demand |

The Mac app communicates with the bundled engine through a private pipe. Use **⌘1–4** for Workspace, Projects, Models and Guide, **⌘F** to find a gene and **⌘S** to save a project.

## Connect the browser to MLX

On a supported Mac, stop the demo server first. From the repository root, create a local environment and start the HTTP companion.

```sh
uv venv --python 3.12
uv pip install -r cellgemma/requirements.txt pytest httpx
cd cellgemma/web
bun install --frozen-lockfile
bun run local
```

Visit [the local workspace](http://127.0.0.1:3000/). Choose **Connect engine** and paste the temporary terminal key. The companion listens on `127.0.0.1:8767`. Pairing uses memory by default. Saving the key for this tab requires an explicit choice. Disconnect to clear it. Stop the companion before switching to `CELLARIUM_VARIANT=bf16 bun run local`.

## Contribute

Read [AGENTS.md](AGENTS.md) for architecture, offline tests and privacy checks. See [the screenshot guide](docs/images/README.md) and [release checklist](ROADMAP.md). Keep weights, private data, signing credentials and generated packages outside Git.

Original application code is [MIT](LICENSE). Two Google-derived engine modules remain under [Apache 2.0](LICENSE-APACHE). [NOTICE](NOTICE) identifies the upstream work. Models, datasets and dependencies retain their own terms.
