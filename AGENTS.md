# Working on Cellarium

Run commands from the repository root unless shown otherwise. Read README.md for setup and ROADMAP.md for known gaps. Check git status before editing. Keep unrelated work intact and changes narrowly scoped.

## Where to work

- Shared behavior lives in cellgemma/engine/runtime.py. Keep MLX operations serialized. The native path dispatches through stdio.py on the main thread. The HTTP companion uses server.py and a single worker.
- Keep Prediction validation shared between transports. When changing a message, check macos/src/bridge.rs, macos/src/main.rs, web/src/lib/types.ts and web/src/lib/useEngine.ts under cellgemma. Exercise both clients.
- Native controls live in cellgemma/macos/src/ui.rs. Preserve keyboard access and reachable Run and Cancel controls at 980 × 680. Browser components live in cellgemma/web/src/components.
- Keep synthetic output clearly labeled in the UI and both exports. Preserve the last real result separately. Show units, partial output and provenance. Never present timings as evidence of biological accuracy.
- Preserve the MIT and Apache boundaries in NOTICE. Keep model_files.py consistent with the pinned revision in runtime.py.

## Checks

Install dependencies as described in README.md. Run the checks for each affected surface. Shared changes require all three suites.

```sh
.venv/bin/python -m pytest -q cellgemma/tests
(cd cellgemma/web && bun run check && bun test && bun run build)
cargo test --locked --release --manifest-path cellgemma/macos/Cargo.toml
git diff --check
```

Use small synthetic fixtures. Cover empty and partial caches, interrupted downloads, cancellation, invalid input and engine errors when relevant. For UI changes check the offline preview and export labels. Report skipped tests and their prerequisites. Never treat an ignored model test as a pass.

## Data and releases

Keep the HTTP engine on loopback. Preserve Host, Origin, body-size and bearer checks. Never log pairing keys in reports. Keep private datasets, exports, weights, credentials, signing files and build products outside Git. Review staged paths and run `gitleaks git --staged --redact` before committing. Do not paste raw logs into issues.

Commit locally in focused steps. Only push, publish packages, submit to Apple or start large downloads and GPU benchmarks when explicitly requested. Rebuild the bundled engine after Python changes. Verify signatures and notarization before describing an installer as ready.
