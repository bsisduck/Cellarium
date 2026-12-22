# ![Cellarium · CellGemma for Apple silicon](docs/images/cellarium.svg)

**Cellarium** lets you explore how cells might respond to a drug or a gene knockdown. Try the browser demo with fictional data, or run [CellGemma E4B](https://huggingface.co/google/cellgemma-e4b) locally on your Mac with MLX.

[Browser demo](#try-the-browser-preview) · [Mac app](#build-the-mac-app) · [Models](#choose-a-model) · [Results](#read-the-results)

[![Browser demo with a synthetic sample, a chart of eight fictional genes and a CSV export button](docs/images/browser.webp)](docs/images/browser.webp)

**Research preview.** The screenshots show fictional results. We have not evaluated the 4-bit model on a held-out biological benchmark. Do not use predictions for clinical decisions.

## Try the browser preview

Install [Bun](https://bun.sh/). The demo runs without Python, a model download or an account.

```sh
git clone https://github.com/bsisduck/Cellarium.git
cd Cellarium/cellgemma/web
bun install --frozen-lockfile
bun run dev
```

Open [the workbench](http://127.0.0.1:3000), choose **Example data** and select **Run example**. Change **Perturbation** to see a different example. **Export CSV** saves all eight synthetic rows.

## Build the Mac app

Use an Apple silicon Mac with macOS 27 or later for the pinned MLX build. Install Xcode Command Line Tools, Rust with Cargo, [uv](https://docs.astral.sh/uv/) and Python 3.12. Run this from the repository root.

```sh
./cellgemma/macos/script/build_and_run.sh
```

This builds and launches a locally signed `cellgemma/artifacts/macos/Cellarium.app`. No Apple-notarized installer is included. Select **Explore sample results** to try the chart and table offline.

### Choose a model

[![Mac setup showing the experiment sidebar and the 4-bit and BF16 model sizes before download](docs/images/mac-models.webp)](docs/images/mac-models.webp)

Open **Models**, select a format and choose **Download**. Pause keeps completed files. A complete copy loads offline from `~/Library/Application Support/Cellarium/huggingface`.

| Format | Download | When to use it |
| --- | ---: | --- |
| [4-bit MLX](https://huggingface.co/bsisduck/cellgemma-e4b-mlx-4bit) | 4.49 GB | Smaller download and lower memory use |
| [BF16 MLX](https://huggingface.co/bsisduck/cellgemma-e4b-mlx-bf16) | 15.60 GB | Original precision with higher memory requirements |

New Mac sessions start with 4-bit. Switching models releases the previous model from memory.

## Read the results

Switch between **Chart** and **All genes** in the Mac app to inspect the same result. Select either screenshot to enlarge it.

| [Chart](docs/images/mac-chart.webp) | [All genes](docs/images/mac-table.webp) |
| --- | --- |
| [![Mac chart with increases in blue to the right of zero and decreases in rust to the left](docs/images/mac-chart.webp)](docs/images/mac-chart.webp) | [![Mac table showing fictional control, predicted expression and signed change for eight genes](docs/images/mac-table.webp)](docs/images/mac-table.webp) |

In the fictional example, **GENE_A** rises from 3.000 to 5.100. The table shows the difference as **+2.100**, matching the first bar in the chart. These sample values use arbitrary units.

For model runs, change is predicted expression minus control in normalized log1p units. Residual rank describes a separate ordering relative to the mean shift. Check the truncation flag before interpreting a partial output.

- **Inputs.** Choose Tahoe for drug response or K562 for gene knockdown. Imported CSV files require a `gene,expression` header and 10–30,000 unique gene symbols with finite normalized log1p values between 0 and 100.
- **Exports.** Save the gene table as CSV or the full model result as JSON. Keep identifiable patient data out of this preview.
- **Session.** The Mac app keeps the latest eight model results in memory until you quit. Opening an entry displays its results without restoring all run inputs.

## Connect the browser to MLX

The Mac app communicates with its bundled engine through a private pipe. The browser uses a separate local HTTP engine. To use the browser for model runs, stop the demo server with Ctrl+C and run these commands from the repository root on a supported Mac.

```sh
uv venv --python 3.12
uv pip install -r cellgemma/requirements.txt pytest httpx
cd cellgemma/web
bun install --frozen-lockfile
bun run local
```

Open [the workbench](http://127.0.0.1:3000) and enter the temporary terminal key in **Connect engine**. Keep the key private. The engine listens on `127.0.0.1:8767`. The browser stores the key in session storage. Disconnect to remove it.

The first model download is opt-in. For BF16, start the companion with `CELLARIUM_VARIANT=bf16 bun run local` from the web directory after stopping the previous companion.

## Contribute

See [AGENTS.md](AGENTS.md) for the architecture and test commands, [the screenshot guide](docs/images/README.md) for updating the visual examples and [ROADMAP.md](ROADMAP.md) for release gaps.

After Python changes, run `./cellgemma/macos/script/build_engine.sh` before rebuilding the Mac app. Keep weights, datasets, machine reports and signing credentials outside Git.

## License

Original application code is [MIT](LICENSE). Two Google-derived engine modules remain under [Apache 2.0](LICENSE-APACHE). See [NOTICE](NOTICE) for attribution and scope. Models and dependencies retain their own licenses.
