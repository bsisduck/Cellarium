# Cellarium · Cell Studio

Cellarium is a local research workspace for exploring [CellGemma E4B](https://huggingface.co/google/cellgemma-e4b) predictions. The native macOS app and the browser workbench share a Python MLX engine. Both include a fictional preview that runs without weights.

**Source preview.** No Apple-notarized installer is included. Predictions are exploratory. Accuracy of the quantized model has not been established against a held-out biological benchmark. Do not use results for clinical decisions.

## Try the browser preview

Install [Bun](https://bun.sh/) and run these commands from the repository root.

```sh
cd cellgemma/web
bun install --frozen-lockfile
bun run dev
```

Open [the local workbench](http://127.0.0.1:3000). Explore the synthetic example, filter the table and export CSV or JSON. Stop the server with Ctrl+C before starting the local engine.

## Connect the browser to MLX

Use Apple Silicon with macOS 27 or later for the pinned MLX build, Python 3.12 and [uv](https://docs.astral.sh/uv/). Start from the repository root.

```sh
uv venv --python 3.12
uv pip install -r cellgemma/requirements.txt pytest httpx
cd cellgemma/web
bun install --frozen-lockfile
bun run local
```

Open the workbench and enter the temporary terminal key in **Connect engine**. Keep the key private. The engine listens on 127.0.0.1:8767. The browser stores the key in session storage. Disconnect to remove it.

The first model download is opt-in and transfers about 4.49 GB from [Hugging Face](https://huggingface.co/bsisduck/cellgemma-e4b-mlx-4bit). A complete cache loads automatically. The application sends prediction inputs to the local engine. Use synthetic data for testing and keep exports outside the checkout.

## Build the Mac app

Install Xcode Command Line Tools, Rust with Cargo, uv and Python 3.12. Run from the repository root.

```sh
./cellgemma/macos/script/build_and_run.sh
```

This builds and launches a locally signed `cellgemma/artifacts/macos/Cellarium.app`. It uses a private pipe to a bundled engine. After Python changes, run `./cellgemma/macos/script/build_engine.sh` before rebuilding the app. The native model cache lives under `~/Library/Application Support/Cellarium/huggingface`.

### Choose a model

Open **Models** in the Mac app. Select the format, then choose Download. A complete local copy opens automatically. Pause keeps completed files. Switching ends the previous engine process and releases its memory. New sessions start with 4-bit.

| Format | Download | Intended use |
| --- | ---: | --- |
| [4-bit MLX](https://huggingface.co/bsisduck/cellgemma-e4b-mlx-4bit) | 4.49 GB | Smaller local workspace |
| [BF16 MLX](https://huggingface.co/bsisduck/cellgemma-e4b-mlx-bf16) | 15.60 GB | Original precision with higher memory requirements |

For BF16 in the browser, start the companion with `CELLARIUM_VARIANT=bf16 bun run local` from the web directory. Stop the previous companion first.

**Session** in the Mac app keeps the latest eight model results in memory. Opening an entry displays its original results. It does not restore all run inputs. Export JSON before quitting. Keep identifiable patient data out of this preview.

## Read the results

The current UI supports Tahoe and K562. Imported CSV files require a `gene,expression` header and 10–30,000 unique gene symbols with finite normalized log1p values between 0 and 100. The chart shows predicted expression minus control in normalized log1p units. Residual rank is a separate quantity. Check the truncation flag before interpreting a partial output.

## Contribute

See [AGENTS.md](AGENTS.md) for the architecture and test commands and [ROADMAP.md](ROADMAP.md) for release gaps. No weights, original datasets, machine reports or signing credentials ship in this repository.

## License

Original application code is [MIT](LICENSE). Two Google-derived engine modules remain under [Apache 2.0](LICENSE-APACHE). See [NOTICE](NOTICE) for attribution and scope. Models and dependencies retain their own licenses.
