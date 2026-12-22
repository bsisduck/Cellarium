# Installing and verifying the Mac preview

Cellarium targets **Apple silicon running macOS 27 or later** with the current MLX build. A packaged copy contains the native app, a private engine, an offline notebook and license texts. No Python installation is needed to open a packaged copy. Model weights are separate.

## Install from a trusted disk image

1. Check the source, version and checksum. Only use builds you trust. A preview label means the release checks are incomplete.
2. Open the DMG. Drag **Cellarium** onto the **Applications** shortcut and eject the volume.
3. Launch **Cellarium** from Applications. If macOS blocks it, keep security protections enabled and use the offline browser preview or your own source build.
4. Select **Explore sample results**. Choose **Compare** for the paired example or **Workflow** for the two reference levels. Choose **Study** to open the included notebook in your browser. The app does not automatically transfer a project or result.
5. Save notes with **⌘S**. To bring a Mac project into Study, select **Import project** in the browser. The imported notebook contains a summary. Keep the original Mac file to preserve full results.

## Optional model setup

**Models** shows download sizes, completed bytes and available disk space. Choose 4-bit or BF16, then **Download**. This contacts Hugging Face and loads the files when complete. Allow additional working space. The size on disk does not predict whether the system has enough available memory.

**Pause** preserves completed files. Resume when the connection is stable. A later launch checks local storage and leaves model loading to you. Choose **Load model** when ready. **Release memory** keeps the files. **Show files** opens the local cache for manual management. Its normal location is `~/Library/Application Support/Cellarium/huggingface`. Use **Recheck disk** after changing the available space.

If loading fails, keep your project saved, check disk and memory, then retry. Record the version and the short error message for troubleshooting. Exclude patient details, experiment data, file paths and keys from bug reports.

## Building locally

See [build prerequisites](../README.md#build-the-mac-app). Run these commands from the repository root. Builds may obtain software dependencies. They do not download model weights.

| Command | Result |
| --- | --- |
| `./cellgemma/macos/script/build_and_run.sh --build` | Development app with an ad hoc signature. Does not launch. |
| `./cellgemma/macos/script/build_and_run.sh` | Development app followed by a normal launch. |
| `./cellgemma/macos/script/build_and_run.sh --signed-preview` | Timestamped Developer ID app, ZIP, DMG and checksum file for private review. Requires exactly one suitable signing identity and access to Apple’s timestamp service. No notarization upload. |

The packaging script checks for local build paths, private files and escaping symlinks. It signs nested code, validates the signature and checks the bundled engine with an isolated, empty cache. The archive path mounts the image read-only, verifies its app signature, version, Applications shortcut, instructions and notebook bytes, then detaches it. A failed verification leaves the previous successful package in place.

## Release boundary

Builds are written to `cellgemma/artifacts/macos/`. Check `release.json` for the version, architecture, signature and notarization status. The engine check is recorded in `offline-check.json`. The checks below apply to a private Developer ID preview built with its matching checksum file.

```sh
cd cellgemma/artifacts/macos
shasum -a 256 -c Cellarium-0.2.0-arm64-preview.sha256
codesign --verify --deep --strict Cellarium.app
codesign --verify --strict Cellarium-0.2.0-arm64-preview.dmg
```

A Developer ID signature identifies the certificate holder to anyone who receives the package. Store signed previews privately. A signature and timestamp alone do not establish [Apple notarization](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution).

The separate release path in `script/package.py` requires `--release`, a Developer ID and an existing Keychain notary profile. It sends the app and disk image to Apple. Use it only after the owner has approved the submission and reviewed the public identity. Require accepted submissions, stapled tickets, successful Gatekeeper assessments and installation on a second clean Mac before posting an installer. Recompute checksums after stapling. Never publish private signing files, submission logs or reports.
