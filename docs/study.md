# Study notebook

Use **Study** to keep reading notes, questions and result snapshots together. A fresh notebook opens on an editable example with fictional numbers. No model or account is required. Leave patient details, confidential material and credentials out of the notebook. Use it for learning and research only.

## Start a project

1. Choose **New project**, give it a name and enter a note title. Press Return to move into the note.
2. Add a question or observation. Use **Sources** for a citation, page, DOI or other reference.
3. Choose **New note** for another entry. Search within the project by title, text, source or attached gene name.
4. Choose **Export project** to keep a JSON copy. **Import project** creates a separate project, preserving the existing one. The pencil next to the project selector opens rename and delete controls.

## Bring one gene into a note

Select a gene in the workspace and send it to **Study**. Choose the destination project, inspect the preview and select **Save note**. Canceling leaves all notes unchanged.

The new note includes the selected gene even when it falls outside the five largest changes. It shows control, mean baseline, prediction, residual and total change, with a label for synthetic or unverified output and a warning for partial results. The snapshot keeps only this row and the displayed context. Treatment details, original free text and other genes stay out of the notebook. With browser saving enabled, confirming also updates your saved library.

## Keep a copy

New edits start in memory. Export each project you want to keep before leaving the page or closing the tab. When the browser offers a download, check that the JSON file actually arrived. Choose **I saved a copy** only after you confirm the file. Choose **Keep editing** if you canceled, the download was blocked or you need to try again. A new edit makes the earlier backup out of date.

**This tab only → Save all projects here** enables automatic saving of all projects and future imports in this browser profile. The copy is unencrypted. Other users of the same profile may see it. Browser limits, private browsing and changes to a standalone file’s location can affect storage. Make separate backups. If another tab changes the saved copy, export your edits before reloading.

**Saved in browser → Remove browser copy** turns off automatic saving and removes the saved library. The open notes remain available until you close the tab. Copies you exported to disk remain separate.

### Import and export formats

| File | Action | What the notebook keeps |
| --- | --- | --- |
| Study project v1 JSON | Import project | One project with up to 60 notes, sources and snapshots. |
| Cellarium Mac project v1 JSON | Import project | Project text, split into notes when necessary, and one snapshot per saved run. |
| Cellarium result v2 JSON | Attach result | A compact reading aid for the current note. Choose **Replace** if it already has a snapshot. |

The notebook checks each run’s format, dataset, units, gene identifiers and arithmetic. Mac project and individual result file imports retain up to five genes ranked by absolute total change. **Residual** is prediction minus mean baseline. **Total change** is prediction minus control. Synthetic examples, unverified model output and partial results are labeled separately. Imported files are untrusted and a valid format does not establish scientific accuracy.

Keep the original Mac project or result file for complete values and provenance. Study exports exclude raw generations, full input data, control fingerprints and model connection settings. They include all text you typed or explicitly saved into notes. A Study export reopens in Study. It cannot restore a full Mac experiment.

## Optional local study tools

The notebook supports **text only** through a separately installed OpenAI-compatible server on the same machine. Cellarium does not bundle, download or start these study models. Review the [HAI-DEF terms](https://developers.google.com/health-ai-developer-foundations/terms) and request access from the relevant model card.

| Task | Preset | Server interface |
| --- | --- | --- |
| Explain a passage or make a recall quiz | [MedGemma 2 E4B](https://huggingface.co/google/medgemma-2-E4B-it) or [MedGemma 2 26B A4B](https://huggingface.co/google/medgemma-2-26B-A4B-it) | `/v1/chat/completions` with system and user messages |
| Explain or quiz through a LiteRT-LM server | [Community MedGemma 2 E4B conversion](https://huggingface.co/litert-community/medgemma-2-e4b-it-litert-lm) | A compatible external chat adapter is required. Study cannot load a `.litertlm` file. |
| Find related notes | [EmbeddingGemma for Biomedicine](https://huggingface.co/google/embeddinggemma-biomed) | `/v1/embeddings` with batched text and indexed float vectors |

A compatible local model may use a different ID. Enter the ID and port from your server. [LM Studio](https://lmstudio.ai/docs/developer/openai-compat) and [Ollama](https://docs.ollama.com/api/openai-compatibility) document compatible interfaces. Check model and format support separately. The presets do not verify what an endpoint actually serves.

1. Open a local web preview or the standalone notebook. Public web pages cannot send study requests.
2. Select text in a note and choose **Study tools**. With no selection, the note body enters the editable preview. For **Find related notes**, enter a search phrase and explicitly choose up to eight notes.
3. Confirm the served model ID and local port. Ensure the server is trusted, allows the local browser origin and has no external forwarding. If the browser blocks requests from a standalone file, use the local web preview. Avoid broad cross-origin permissions.
4. Choose **Review request**. Inspect the destination, exact text and **Full JSON request**. If required, enter a temporary local bearer key. Confirm and send once. The browser sends the reviewed JSON to `http://127.0.0.1` on the selected port and rejects redirects. The server may log requests. Canceling stops the browser from waiting and may leave server work running.
5. Check every generated claim against original sources. Drafts are temporary unless you save one as a new note. Similarity scores rank selected passages for one query. They provide no clinical or scientific validation.

The biomedical embedding preset applies the model card’s query and document prefixes. Use the other embedding model setting when your adapter already applies these prefixes. Search sends only the query, selected titles and reviewed passages. It leaves out separate source fields and result attachments. No vector index is saved.

## Check the standalone notebook

From `cellgemma/web`, run the following with a Playwright Chromium installation available.

```sh
bun run check
bun test src/study
bun run build
bun scripts/check-study.ts
```

Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to an existing compatible Chromium executable if needed. The browser check intercepts HTTP requests and uses synthetic notes and mock replies. It checks project recovery, accessibility, payload review, errors and cancellation. It does not evaluate model quality or verify a live server.
