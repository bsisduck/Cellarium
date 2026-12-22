"""Stage and sign a self-contained macOS app; notarize only with a saved profile."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import plistlib
import shutil
import subprocess

ROOT = Path(__file__).resolve().parents[3]
MAC = ROOT / "cellgemma/macos"
ARTIFACTS = ROOT / "cellgemma/artifacts"


def run(*args, **kwargs):
    return subprocess.run([str(a) for a in args], check=True, **kwargs)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--identity", default="-", help="Developer ID identity; '-' signs locally")
    parser.add_argument("--notary-profile", help="Existing notarytool Keychain profile")
    parser.add_argument("--release", action="store_true", help="Require notarization for a public release")
    parser.add_argument("--archives", action="store_true", help="Create ZIP and DMG")
    args = parser.parse_args()
    if args.release and (args.identity == "-" or not args.notary_profile):
        parser.error("Public release requires --identity and --notary-profile.")
    binary = MAC / "target/release/cellarium"
    engine = ARTIFACTS / "engine/CellariumEngine"
    if not binary.is_file() or not (engine / "CellariumEngine").is_file():
        parser.error("Build the Rust app and frozen engine first (see build_and_run.sh).")
    output = ARTIFACTS / "macos"
    output.mkdir(parents=True, exist_ok=True)
    app = output / "Cellarium.app"
    if app.exists():
        shutil.rmtree(app)  # Only the deterministic generated bundle.
    contents = app / "Contents"
    (contents / "MacOS").mkdir(parents=True)
    resources = contents / "Resources"
    resources.mkdir()
    shutil.copy2(binary, contents / "MacOS/Cellarium")
    shutil.copytree(engine, resources / "engine", symlinks=True)
    run(ARTIFACTS / "packaging-venv/bin/python", MAC / "script/licenses.py", ROOT, resources / "ThirdPartyLicenses")
    icons = output / "Cellarium.iconset"
    run("swift", MAC / "script/make_icon.swift", icons)
    run("iconutil", "-c", "icns", icons, "-o", resources / "Cellarium.icns")
    info = {"CFBundleExecutable": "Cellarium", "CFBundleIdentifier": "com.cellariumlab.Cellarium",
            "CFBundleName": "Cellarium", "CFBundleDisplayName": "Cellarium",
            "CFBundlePackageType": "APPL", "CFBundleShortVersionString": "0.1.0",
            "CFBundleVersion": "1", "CFBundleIconFile": "Cellarium.icns",
            "LSMinimumSystemVersion": "27.0", "NSHighResolutionCapable": True,
            "NSPrincipalClass": "NSApplication", "LSApplicationCategoryType": "public.app-category.medical",
            "NSHumanReadableCopyright": "Cellarium contributors. Research use only."}
    (contents / "Info.plist").write_bytes(plistlib.dumps(info))
    run("plutil", "-lint", contents / "Info.plist")
    # Sign real files inside out, never symlinks; no blanket --deep signing.
    macho = {b"\xcf\xfa\xed\xfe", b"\xfe\xed\xfa\xcf", b"\xca\xfe\xba\xbe", b"\xbe\xba\xfe\xca"}
    sign = ["codesign", "--force", "--sign", args.identity]
    if args.identity != "-":
        sign += ["--options", "runtime", "--timestamp"]
    files = sorted(app.rglob("*"), key=lambda p: len(p.parts), reverse=True)
    for path in files:
        if path.is_file() and not path.is_symlink():
            with path.open("rb") as handle:
                is_code = handle.read(4) in macho
            if is_code:
                run(*sign, path, stdout=subprocess.DEVNULL)
    for path in files:
        if path.is_dir() and not path.is_symlink() and path.suffix == ".framework":
            run(*sign, path)
    run(*sign, app)
    run("codesign", "--verify", "--deep", "--strict", "--verbose=2", app)
    notarized = False
    if args.notary_profile:
        submission = output / "Cellarium-notary.zip"
        if submission.exists():
            submission.unlink()
        run("ditto", "-c", "-k", "--sequesterRsrc", "--keepParent", app, submission)
        result = run("xcrun", "notarytool", "submit", submission, "--keychain-profile", args.notary_profile,
                     "--wait", "--output-format", "json", capture_output=True, text=True)
        status = json.loads(result.stdout)
        (output / "notarization.json").write_text(json.dumps(status, indent=2))
        if status.get("status") != "Accepted":
            raise RuntimeError(f"Notarization not accepted: {status.get('status')}; see notarization.json")
        run("xcrun", "stapler", "staple", app)
        run("xcrun", "stapler", "validate", app)
        run("spctl", "--assess", "--type", "execute", "--verbose=2", app)
        notarized = True
    manifest = {"version": "0.1.0", "architecture": "arm64", "minimum_macos": "27.0",
                "signed": args.identity != "-", "notarized": notarized, "files": []}
    if args.archives or args.release:
        label = "Cellarium-0.1.0-arm64" + ("" if notarized else "-preview")
        archive = output / f"{label}.zip"
        if archive.exists():
            archive.unlink()
        run("ditto", "-c", "-k", "--sequesterRsrc", "--keepParent", app, archive)
        staging = output / "dmg-staging"
        if staging.exists():
            shutil.rmtree(staging)
        staging.mkdir()
        shutil.copytree(app, staging / app.name, symlinks=True)
        (staging / "Applications").symlink_to("/Applications")
        dmg = output / f"{label}.dmg"
        if dmg.exists():
            dmg.unlink()
        run("hdiutil", "create", "-volname", "Cellarium", "-srcfolder", staging, "-ov", "-format", "UDZO", dmg)
        if args.identity != "-":
            run("codesign", "--force", "--sign", args.identity, "--timestamp", dmg)
        for path in (archive, dmg):
            manifest["files"].append({"name": path.name, "bytes": path.stat().st_size,
                                      "sha256": hashlib.file_digest(path.open("rb"), "sha256").hexdigest()})
    (output / "release.json").write_text(json.dumps(manifest, indent=2) + "\n")
    print(app)
    print("Notarized release" if notarized else "Local preview — not notarized")


if __name__ == "__main__":
    main()
