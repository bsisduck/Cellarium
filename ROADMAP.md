# Cellarium release checklist

Version 0.2.0 is a **research and education preview**. Use fictional or approved, de-identified material only. Review [scientific limitations](docs/validation.md) before interpreting results.

## Available for review

- Experiment selection ties drug response to Tahoe and gene knockdown to K562. Browser, native and engine checks cover incompatible combinations.
- Light and dark themes, optional workflow views, signed expression levels and separate change calculations are available on Mac and in the browser.
- A matched comparison includes a heatmap and scatter plot. Run and observation imports have compatibility and arithmetic checks.
- Mac projects, offline Study notes, sources and snapshots work without a model. Study offers optional reviewed text requests through a separately installed local service.
- The [website](docs/website.md), [Mac build](docs/macos.md) and [offline evaluation tool](docs/validation.md) can be reviewed locally. Signed previews require separate approval before distribution.

## Before releasing an installer

- [ ] Verify a clean install and upgrade on a second Apple silicon Mac. Include a second user account, minimum OS, a folder containing spaces, offline launch and installation from a quarantined download.
- [ ] With approval, test real first downloads, pause, recovery after network failure and relaunch from a complete cache for both variants. Check low disk space, insufficient memory and repeated Metal operations. Verify the pinned file inventory independently of the size check.
- [ ] Exercise the complete native workflow with VoiceOver and keyboard input, including save dialogs, long file names, import errors, cancel and unsaved project recovery. Test the browser with Safari and a second engine in addition to Chromium.
- [ ] Review upstream notices, signing identity and privacy of packaged files. Obtain explicit permission for Apple submission. Require accepted notarization, stapled tickets, Gatekeeper checks and final hashes before offering a public download.
- [ ] Run the offline suites from a clean checkout and keep any model-enabled integration tests explicitly opt-in. Confirm hosted check results on the approved release revision.

## Before expanding model support

- [ ] Verify each MedGemma and embedding preset against a compatible, licensed server. Tests currently use simulated requests. Confirm the served model ID, token limits, authorization, privacy settings and behavior on cancellation.
- [ ] Evaluate demand for imaging, audio, institution-managed services and more CellGemma settings separately. Each requires a suitable interface, consent, safety review and its own validation. Keep them out of advertised capabilities until implemented and tested.

## Before making accuracy claims

- [ ] Complete the [independent review](docs/validation.md) for each format and setting. Freeze the protocol and predictions before unblinding, report missing cases and uncertainty, and obtain an independent reproducibility assessment.
- [ ] Restrict statements to the evaluated population, versions, endpoints and limitations. The upstream benchmark does not establish equivalence for this application.

There is no validated clinical use. Clinical deployment would require a separately defined intended use, appropriate model terms, independent clinical evidence, governance, safety review, human-factors work and assessment of applicable regulatory obligations.
