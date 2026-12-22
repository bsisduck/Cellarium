# Release checklist

Cellarium is a local research preview. The following items remain open.

## Before distributing a Mac installer

- Verify an entirely cold download and an interrupted transfer for each revision on a clean Mac. Compare byte counts, retry after a network failure and relaunch offline. Check low disk space and insufficient unified memory separately.
- Test keyboard navigation and VoiceOver across the model picker, table, import errors and export dialogs. Include the minimum window size and long localized file names.
- Sign a distribution build using Developer ID, notarize it, staple the ticket and test Gatekeeper on another Mac. Publish a checksum alongside any installer. A local ad hoc signature only covers development.
- Add continuous checks for the browser and macOS builds. Keep Metal integration jobs opt-in and separate from synthetic tests.

## For researchers

- Add side-by-side comparison and import of saved runs, including schema version and compatibility checks. Session history currently retains eight results in memory and closes with the app.
- Compare both formats on independent held-out data before making accuracy claims. Investigate intermittent Metal timeouts during repeated generation. A successful smoke test only demonstrates that the software runs.
- Align CSV parsing across clients. Check quoted values, leading punctuation in identifiers, whitespace and malformed rows with the same fixture set.
- Add model removal, storage estimates and a visible disk-space check before download. Only the native app currently switches formats interactively.

## Before any clinical use

The project has no validated clinical indication. Keep identifiable patient records outside this preview. Define intended use with clinical specialists, establish data governance and an independent validation protocol, and review safety, human factors and applicable regulatory requirements before considering clinical deployment.
