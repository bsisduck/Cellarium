# What the Cellarium preview supports

The [CellGemma overview](https://deepmind.google/models/gemma/cellgemma/) presents a research model and its authors’ results. Cellarium is an independent Mac and browser workspace. It uses its own artwork, dark and light themes, an optional explanation of the workflow, numeric tables and a notebook. This page separates what the software implements from what has been tested.

## From the upstream model to this interface

| Capability | Cellarium 0.2.0 | Evidence still needed |
| --- | --- | --- |
| Gene vocabulary | The engine orders active genes and passes the resulting text to the tokenizer shipped with the chosen conversion. The dedicated vocabulary belongs to the upstream model. | Compare the pinned tokenizer and runtime against a trusted reference. The synthetic examples never load a tokenizer. |
| Biological context | The two exposed pairings are drug response with Tahoe and gene knockdown with K562. The drug form accepts supplied context. The gene form uses the packaged description for a recognized symbol. | Verify model assets and outputs on the supported settings. There is no automatic chemical lookup, cytokine interface or complete set of upstream tasks. |
| Signed residual output | The engine separates generated rank from decoded magnitude. Both clients display control, mean baseline, prediction, residual and total change. | Compare decoded outputs with an independent implementation. The software tests check arithmetic and file contracts. |
| Comparisons | The heatmap and scatter plot match complete profiles by gene. They use the same selected measure, axes and gap direction. Observed data require a separate confirmation step. | Matching values and metadata cannot establish that the biological samples were correctly paired. |
| Scientific performance | An [offline audit](validation.md) checks frozen files and reports aggregate descriptive measures. | The study described by Google covers 32 benchmark evaluations. Cellarium has not reproduced those results or established equivalence for either MLX conversion. |

Read the [source model card](https://huggingface.co/google/cellgemma-e4b) and [technical report](https://storage.googleapis.com/deepmind-media/gemma/cellgemma-report.pdf) for upstream methods and limitations. The research restriction applies even if software tests pass.

## Choosing the right tool

| Goal | Available workflow | Requirements |
| --- | --- | --- |
| Learn the difference between control and baseline | Explore the two fictional examples, switch measures, compare and save a selected gene to Study | Any current browser or the Mac app. No weights. |
| Organize a paper discussion | One Study project per topic, notes with sources, questions and snapshots | Manual project exports or optional unencrypted browser storage. |
| Review past results | Import a v2 JSON result for the full profile, a Mac project for its notes and history, or a compact summary into Study | Use permitted de-identified material. Retain the original file for provenance. |
| Work with CellGemma | Mac model manager or authenticated companion on loopback | Supported Apple silicon system. A user-initiated download is required for a first run. Live inference remains unverified for this preview. |
| Explain a passage or draft recall questions | [MedGemma 2 E4B](https://huggingface.co/google/medgemma-2-E4B-it) or [26B A4B](https://huggingface.co/google/medgemma-2-26B-A4B-it) through a compatible chat endpoint | Text only. The [community LiteRT-LM conversion](https://huggingface.co/litert-community/medgemma-2-e4b-it-litert-lm) requires a compatible external adapter. |
| Find related notes | [EmbeddingGemma for Biomedicine](https://huggingface.co/google/embeddinggemma-biomed) ranks explicitly selected note text for a query | A separate loopback embeddings endpoint. No automatic indexing of all projects. |

Study presets are connection settings. They do not install model weights, obtain access on a user’s behalf or attest to the served model. See [Study setup](study.md#optional-local-study-tools) for compatible interfaces, model terms and request review. The integrations have been exercised with simulated replies. Images, audio, clinical records and direct cloud providers are outside this preview.

## How to evaluate the preview

1. **Students** can use a fictional example to explain why the same prediction has two changes. Save one gene, write down the reference for each difference and compare the note with the table.
2. **Researchers** can check provenance and compatibility, then verify the gap direction using the worked example in the [README](../README.md#read-the-results). Keep original files and identify any partial results.
3. **Independent reviewers** can use the [blank record](independent-review.md) and [validation plan](validation.md). Reviewers should determine what conclusions the evidence supports for the specified setting.

The application has no established clinical indication. Do not enter identifiable patient data or use output for patient care.
