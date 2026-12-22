# Native research workspace

Keep the Run action visible while researchers inspect results and change settings on an Apple Silicon Mac.

The interface uses Rune's system sans, 12/13/15/20-point text, normal and semibold weights. The palette is white (#ffffff), sidebar gray (#f4f5f7), graphite (#202630), secondary gray (#606875), action blue (#315cc9), and structural gray (#dce0e6). Positive changes use blue; negative changes use rust (#b65e44), always accompanied by signed numbers and a zero axis. Color communicates selection, action and data direction.

```
compact toolbar                         local model status
experiment sidebar | result title, provenance, export
workflow selector  | chart / table, gene search
control + treatment| signed gene response visualization
advanced disclosure| independently scrolling result content
                   |
Run prediction     | research status
```

The sidebar is 304 points wide. The Run action stays in its own bottom region, while long settings and results scroll independently. Controls have 40-point targets, clear keyboard focus and restrained press/hover feedback. No entrance animation. Dense information uses fixed columns; supporting explanations sit beside the decision they explain.

First launch checks the cache without a network request. A complete pinned snapshot loads automatically. The first download requires one explicit action, states its 4.49 GB size, reports actual completed bytes and retains cached files on interruption. Explicit memory release or pause must not trigger an automatic reload in the same session. A synthetic preview is available without a download and always says it is fictional.

Review against the brief: familiar Mac workspace structure is intentional for repeated research tasks. Brand expression is limited to careful typography and chart treatment. The experiment, local model state and synthetic/model provenance must never be conflated. Verify default and minimum window sizes, first-run, progress, failure, keyboard focus, cache startup and a real prediction before packaging.

## Models and session review

Use the main work area for the two model rows. Keep download size, selection, progress and pause visible together. The status bar shows the active engine. Result metadata belongs to the individual run and must survive later model changes. Keep the plot centered on zero with signed numeric labels. Use system type with tabular figures for comparisons.

Session holds up to eight real results in memory. Show dataset, model, seed, token count and partial status before opening a run. Reopening a result is a review action. It does not rerun inference or import the original CSV.
