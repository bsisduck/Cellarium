# Working on Cellarium

Run commands from the repository root unless shown otherwise. Read [README.md](README.md) for setup, [ROADMAP.md](ROADMAP.md) for known gaps and [NOTICE](NOTICE) for licensing. Check Git status before editing. Preserve unrelated work. Use a focused branch, separate worktrees for parallel changes and small local commits.

## Where behavior belongs

- **Engine** · `cellgemma/engine/runtime.py` serializes MLX operations. Native dispatch in `stdio.py` stays on the main thread. The HTTP companion in `server.py` uses one worker. The shared `Prediction` contract rejects incompatible experiments before dispatch. Opening the app, checking disk or switching format must never load a model or download weights.
- **Results** · `cellgemma/engine/results.py` owns the versioned export. Check both transports, `macos/src/{bridge,data,comparison,project}.rs`, `web/src/lib/{engine,results,comparison,types}.ts`, the Study import and `cellgemma/evaluate.py` together. Keep the revision and file sizes in `model_files.py` and `runtime.py` consistent.
- **Mac** · Start with [DESIGN.md](cellgemma/macos/DESIGN.md). Check the experiment form, project editor, models page and plots at 980 × 680 and a wider window. Preserve keyboard access, visible focus, save protection and reachable Run and Cancel controls.
- **Browser** · The workspace lives under `cellgemma/web/src/components`. The [Study notebook](docs/study.md) is in `src/study`. The [website](docs/website.md) uses static pages and two standalone HTML files. Test direct URLs, offline links, navigation with an open dialog, both themes, narrow layouts and keyboard input. Keep the shipped notebook usable without a server.
- **Study services** · Only explicitly reviewed requests from a local page may contact a loopback service. Preserve destination, input preview, redirect rejection, cancellation, size limits and the no-storage rule for credentials. Never submit the entire library or a complete result for a one-gene note.

## Scientific boundaries

Keep synthetic examples, model predictions and measurements distinguishable in the interface and exports. Preserve units, provenance, truncation and the control fingerprint. Recompute residual as prediction minus mean baseline, and total change as prediction minus control after validating each row. Comparisons use current minus reference. Reject incompatible controls, panels, scales and incomplete runs. Suppress undefined correlations. Preserve warnings for decoder values outside the input scale.

Use only small invented fixtures. The [validation protocol](docs/validation.md) requires independent evidence for accuracy claims. A software test, timing, screenshot or single correlation does not establish biological or clinical validity.

## Offline checks

Install dependencies as described in the README. Use the root Python 3.12 environment with pytest and httpx. Run all three suites after shared changes. Unit tests replace model execution and network downloads. The native live test must stay out of default verification.

```sh
HF_HUB_OFFLINE=1 .venv/bin/python -m pytest -q cellgemma/tests
(cd cellgemma/web && bun run check && bun test && bun run build)
CELLARIUM_ENGINE=/nonexistent HF_HUB_OFFLINE=1 cargo test --locked --release \
  --manifest-path cellgemma/macos/Cargo.toml -- --skip native_buttons_complete_a_real_prediction
git diff --check
```

With a compatible Chromium installed for Playwright, run the browser checks against the current build. An existing executable may be specified with `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`. Requests are intercepted with synthetic responses.

```sh
cd cellgemma/web
bun scripts/check-site.ts
bun scripts/check-workspace.ts
bun scripts/check-study.ts
```

Cover cache misses, partial downloads, low space, cancellation, bad data, stale selections, arithmetic, storage conflicts and malformed imports. Follow the [screenshot guide](docs/images/README.md) for visual reviews. Report skipped checks and their prerequisites.

## Privacy and release

- Keep the engine on loopback. Preserve Host, Origin, body-size and bearer checks. Exclude patient material, private notes, raw output, local paths and session keys from reports.
- Keep exports, credentials, signing files, local reports, weights and generated packages outside Git. Review staged paths, `git diff --cached --check` and `gitleaks git --staged --redact --no-banner .` before committing. Inspect images separately. Preserve the MIT and upstream Apache licenses.
- Rebuild the frozen engine after Python changes. Finish browser and Mac checks before signing. Avoid changing the notebook during packaging. See [Mac verification](docs/macos.md).
- Commit locally. Pushes, PRs, tags, publication, Apple submissions, weight downloads and live model execution require specific user authorization. A signed preview discloses the signing identity to recipients. Verify notarization, checksums and a clean install before describing a package as ready for distribution.
