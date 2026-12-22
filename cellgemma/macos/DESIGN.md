# Native research workspace

Cellarium is a local research preview for students and researchers. Its fictional examples and software checks do not establish biological accuracy or clinical readiness.

## Layout and controls

The Mac app follows the system appearance on launch. Use the sun or moon at the right of the toolbar for a session override. Light and dark themes share one palette for background, text, focus, selection, warnings, inputs and plot colors. Blue and rust denote direction. Numbers always carry the sign. Keyboard focus has an outline, and signed values remain available in the table and exports.

Workspace has a 304-point experiment sidebar, independently scrolling settings and results, a fixed primary action and a global progress row. Run and Cancel remain reachable at 980 × 680. Use ⌘1 through ⌘4 to switch between Workspace, Projects, Models and Guide. Use ⌘F to find a gene and ⌘S to save a project.

Selecting a different experiment clears imported controls and resets the control index. Drug response sends only Tahoe treatment text. Gene knockdown sends only a K562 gene symbol. A model result keeps its original metadata when the form or selected model changes. Opening a result is for review. It does not repopulate the form or start prediction.

## Reading expression

The starting control is the reference before treatment. The mean baseline adds the decoder’s average shift with a floor at zero. Reconstructed expression is the prediction. Residual subtracts the mean baseline from predicted expression. Total change subtracts the starting control. A generated rank describes token order within a direction, independently of these arithmetic differences. Imports check signed values with a rounding tolerance, then recompute both differences from the original expression and reference values at 64-bit precision for display and export.

Chart orders matches by the absolute value of the selected metric on a symmetric axis. Search preserves the scale of the whole result. Select a row to inspect the two references and both changes, then use the plus button to copy that observation into project notes. All genes includes generated rank where available. Workflow is an optional diagram and a worked calculation for the selected gene.

Compare aligns complete v2 runs by symbol. Their mode, kind, dataset, units, control ID, gene set, control and baseline must match. Predictions can fall outside the input range and are displayed with a warning. The heatmap uses one diverging scale for both runs and their signed gap. The gap subtracts the other run from the current run, or observed values from predicted values. Search filters the table. The scatter plot retains every pair, with coincident points combined at display resolution.

Observed CSVs use the same normalized log1p input rules as control CSVs. A complete model run and exactly matching symbols are required. The user must confirm the same assay, treatment, control and normalization. Only then can Compare display a descriptive Pearson correlation over the full gene set. It suppresses the statistic for fewer than ten pairs and for constant or near-constant series. For either vector, the centered L2 norm must exceed 10⁻¹² times the larger of 1 and its raw L2 norm. Shared references can influence correlation. No p-values or claims about scientific validity are inferred from this view.

## Local data and models

Opening the app and changing model variants check the cache without loading weights. Download and Load model are explicit actions. Pause retains completed files. Release memory keeps model files on disk. Show files opens the app’s Hugging Face cache in Finder. A complete pinned snapshot can be loaded offline.

Projects store a title, plain-text notes and up to eight full model results. Files are unencrypted and saved only on request. On macOS, exports and projects use owner-only permissions and are written through a same-directory temporary file. Source file paths and observed CSVs stay outside the project. Imported files retain only recognized project, result and gene fields. Original control values, treatment descriptions and raw model output remain in saved results. Keep sensitive and patient data out of this preview.

Study opens a bundled local HTML notebook in the default browser. The native app passes no project, prompts, patient data or credentials. Transfer a project or v2 result intentionally through export and import.

## Offline verification

Run the software tests from this directory. The explicit test filter excludes real inference.

```sh
CELLARIUM_ENGINE=/nonexistent cargo test --locked --release -- --skip native_buttons_complete_a_real_prediction
```

Named scenes disable engine startup, including through scripted actions. Inspect demo, table, compare, workflow, project, models, first-run, download and error at default and minimum sizes. For example, after a release build, run the following command.

```sh
CELLARIUM_ENGINE=/nonexistent target/release/cellarium --scene compare --snap /tmp/cellarium-compare.png --size 1220x820 --scale 1 --theme dark --settle
```

Retain fictional labels and units in any public images. Check VoiceOver, native save and open dialogs, first download and recovery, and real model behavior separately on a supported test machine with appropriate approval.
