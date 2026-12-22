"""Build a local preview. Only --release uploads a signed build for notarization."""
import argparse
import hashlib
import json
import mmap
import os
from pathlib import Path
import plistlib
import re
import shutil
import subprocess
import tempfile
import tomllib

ROOT = Path(__file__).resolve().parents[3]
MAC = ROOT / "cellgemma/macos"
ARTIFACTS = ROOT / "cellgemma/artifacts"
PYTHON = ARTIFACTS / "packaging-venv/bin/python"
VERSION = tomllib.loads((MAC / "Cargo.toml").read_text())["package"]["version"]
MINIMUM_MACOS = "27.0"
MAGIC = {b"\xcf\xfa\xed\xfe", b"\xfe\xed\xfa\xcf", b"\xca\xfe\xba\xbe", b"\xbe\xba\xfe\xca"}


def run(*args, **kwargs):
    return subprocess.run([str(a) for a in args], check=True, **kwargs)


def identity_for(value):
    if value != "auto":
        return value
    identities = run("security", "find-identity", "-v", "-p", "codesigning", capture_output=True, text=True)
    matches = re.findall(r'([A-Fa-f0-9]{40}) "Developer ID Application:', identities.stdout)
    if len(matches) != 1:
        raise ValueError("Automatic signing requires exactly one valid Developer ID Application identity.")
    return matches[0]


def check_private_files(bundle):
    """Refuse obvious local paths, private files and escaping symlinks before signing."""
    prefixes = [str(path).encode() + b"/" for path in (ROOT, Path.home())]
    for path in bundle.rglob("*"):
        if path.is_symlink():
            if (Path(os.readlink(path)).is_absolute() or not path.resolve().is_relative_to(bundle.resolve())
                    or not path.exists()):
                raise ValueError("Bundle has an external or broken symlink.")
        elif path.is_file():
            if (path.name.startswith(".env") or path.name in {".DS_Store", "id_rsa", "id_ed25519", "auth.json"}
                    or path.suffix.lower() in {".key", ".p12", ".p8", ".safetensors", ".h5ad", ".mobileprovision"}):
                raise ValueError("Bundle contains a private file type.")
            if path.stat().st_size:
                with path.open("rb") as stream, mmap.mmap(stream.fileno(), 0, access=mmap.ACCESS_READ) as data:
                    if any(data.find(prefix) >= 0 for prefix in prefixes):
                        raise ValueError(f"Local build path in {path.name}. Use the remapping flags in toolchain.sh.")


def verify(path, developer_id=False, application=False):
    run("codesign", "--verify", "--strict", *(["--deep"] if application else []), path)
    if developer_id:
        details = run("codesign", "-dv", "--verbose=4", path, capture_output=True, text=True).stderr
        if "Authority=Developer ID Application:" not in details or "Timestamp=" not in details:
            raise ValueError("Missing timestamped Developer ID Application signature.")
        if application and "runtime)" not in details:
            raise ValueError("Hardened runtime is missing.")


def inspect_image(dmg, identity, release):
    """Verify what a user would actually copy out of the disk image."""
    run("hdiutil", "verify", "-quiet", dmg)
    with tempfile.TemporaryDirectory(prefix="cellarium-check-") as directory:
        mount = Path(directory) / "volume"
        mount.mkdir()
        run("hdiutil", "attach", "-readonly", "-nobrowse", "-noautoopen",
            "-mountpoint", mount, dmg, stdout=subprocess.DEVNULL)
        try:
            app = mount / "Cellarium.app"
            if os.readlink(mount / "Applications") != "/Applications" or not (mount / "Start here.txt").is_file():
                raise ValueError("Incomplete installation instructions or Applications shortcut.")
            if plistlib.loads((app / "Contents/Info.plist").read_bytes())["CFBundleShortVersionString"] != VERSION:
                raise ValueError("Unexpected app version in disk image.")
            study = app / "Contents/Resources/study.html"
            if study.read_bytes() != (ROOT / "cellgemma/web/dist/study.html").read_bytes():
                raise ValueError("Bundled notebook differs from the checked web build.")
            check_private_files(app)
            verify(app, identity != "-", application=True)
            if release:
                run("xcrun", "stapler", "validate", app)
        finally:
            run("hdiutil", "detach", "-quiet", mount)


def prepare_for_signing(app):
    # Reject foreign symlinks before clearing any metadata. A Python xattr
    # executable can shadow the macOS binary and lack its recursive option.
    check_private_files(app)
    run("/usr/bin/xattr", "-crs", app)


def sign_app(app, identity):
    # Sign real files inside out, never symlinks, never blanket --deep signing.
    sign = ["codesign", "--force", "--sign", identity]
    if identity != "-":
        sign += ["--options", "runtime", "--timestamp"]
    files = sorted(app.rglob("*"), key=lambda p: len(p.parts), reverse=True)
    for path in files:
        if path.is_file() and not path.is_symlink():
            with path.open("rb") as handle:
                if handle.read(4) in MAGIC:
                    run(*sign, path, stdout=subprocess.DEVNULL)
    for path in files:
        if path.is_dir() and not path.is_symlink() and path.suffix == ".framework":
            run(*sign, path)
    run(*sign, app)
    verify(app, identity != "-", application=True)


def notarize(target, submission, profile, report):
    result = run("xcrun", "notarytool", "submit", submission, "--keychain-profile", profile,
                 "--wait", "--output-format", "json", capture_output=True, text=True)
    status = json.loads(result.stdout)
    report.write_text(json.dumps(status, indent=2))
    if status.get("status") != "Accepted":
        raise RuntimeError(f"Notarization was not accepted. Inspect {report.name} privately.")
    run("xcrun", "stapler", "staple", target)
    run("xcrun", "stapler", "validate", target)
    if target.suffix == ".dmg":
        run("spctl", "--assess", "--type", "open", "--context", "context:primary-signature", target)
    else:
        run("spctl", "--assess", "--type", "execute", target)


def build_app(work, binary, engine, study, identity):
    app = work / "Cellarium.app"
    contents = app / "Contents"
    (contents / "MacOS").mkdir(parents=True)
    resources = contents / "Resources"
    resources.mkdir()
    shutil.copy(binary, contents / "MacOS/Cellarium")
    # Remove linker debug records as well as Rust paths before signing. Some
    # toolchains leave absolute sysroot paths when an optional strip step fails.
    run("/usr/bin/strip", "-S", "-x", contents / "MacOS/Cellarium")
    shutil.copytree(engine, resources / "engine", symlinks=True, copy_function=shutil.copy)
    shutil.copyfile(study, resources / "study.html")
    run(PYTHON, MAC / "script/licenses.py", ROOT, resources / "ThirdPartyLicenses")
    icons = work / "Cellarium.iconset"
    run("swift", MAC / "script/make_icon.swift", icons)
    run("iconutil", "-c", "icns", icons, "-o", resources / "Cellarium.icns")
    info = {"CFBundleExecutable": "Cellarium", "CFBundleIdentifier": "com.cellariumlab.Cellarium",
            "CFBundleName": "Cellarium", "CFBundleDisplayName": "Cellarium",
            "CFBundlePackageType": "APPL", "CFBundleShortVersionString": VERSION,
            "CFBundleVersion": "2", "CFBundleIconFile": "Cellarium.icns",
            "LSMinimumSystemVersion": MINIMUM_MACOS, "NSHighResolutionCapable": True,
            "NSPrincipalClass": "NSApplication", "LSApplicationCategoryType": "public.app-category.education",
            "NSHumanReadableCopyright": "Cellarium contributors. Research and education only."}
    (contents / "Info.plist").write_bytes(plistlib.dumps(info))
    run("plutil", "-lint", contents / "Info.plist")
    prepare_for_signing(app)
    sign_app(app, identity)
    run(PYTHON, MAC / "script/verify_engine.py", resources / "engine/CellariumEngine",
        "--report", work / "offline-check.json")
    return app


def archives(work, app, identity, profile, output):
    label = f"Cellarium-{VERSION}-arm64" + ("" if profile else "-preview")
    archive, dmg = work / f"{label}.zip", work / f"{label}.dmg"
    run("ditto", "-c", "-k", "--sequesterRsrc", "--keepParent", app, archive)
    staging = work / "dmg-staging"
    staging.mkdir()
    shutil.copytree(app, staging / app.name, symlinks=True)
    (staging / "Applications").symlink_to("/Applications")
    setup = (MAC / "script/install.txt").read_text()
    if not profile:
        setup = "Private preview. This disk image has no Apple notarization ticket.\n\n" + setup
    (staging / "Start here.txt").write_text(setup)
    run("hdiutil", "create", "-volname", "Cellarium", "-srcfolder", staging, "-format", "UDZO", dmg)
    if identity != "-":
        run("codesign", "--force", "--sign", identity, "--timestamp", dmg)
        verify(dmg, developer_id=True)
    if profile:
        notarize(dmg, dmg, profile, output / "notarization-dmg.json")
        verify(dmg, developer_id=True)
    inspect_image(dmg, identity, bool(profile))
    return [archive, dmg]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--identity", default="-", help="Developer ID name, auto for a unique identity, or '-' for ad hoc")
    parser.add_argument("--notary-profile", help="Existing notarytool Keychain profile, only with --release")
    parser.add_argument("--release", action="store_true", help="Submit the signed app and disk image to Apple")
    parser.add_argument("--archives", action="store_true", help="Create ZIP and DMG")
    args = parser.parse_args()
    if args.release and (args.identity == "-" or not args.notary_profile):
        parser.error("Public release requires --identity and --notary-profile.")
    if args.notary_profile and not args.release:
        parser.error("A Keychain profile only applies to an explicit --release.")
    web = ROOT / "cellgemma/web"
    if json.loads((web / "package.json").read_text())["version"] != VERSION:
        parser.error("The Mac and browser versions must match.")
    binary = Path(os.environ.get("CARGO_TARGET_DIR", MAC / "target")) / "release/cellarium"
    engine = ARTIFACTS / "engine/CellariumEngine"
    study = web / "dist/study.html"
    if not all(p.is_file() for p in (binary, engine / "CellariumEngine", PYTHON, study)):
        parser.error("Build the Rust app, frozen engine and offline notebook first (see build_and_run.sh).")
    identity = identity_for(args.identity)
    output = ARTIFACTS / "macos"
    output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output, prefix=".package-") as directory:
        work = Path(directory)
        app = build_app(work, binary, engine, study, identity)
        if args.release:
            submission = work / "Cellarium-notary.zip"
            run("ditto", "-c", "-k", "--sequesterRsrc", "--keepParent", app, submission)
            notarize(app, submission, args.notary_profile, output / "notarization-app.json")
            verify(app, developer_id=True, application=True)
        files = archives(work, app, identity, args.notary_profile, output) if args.archives or args.release else []
        manifest = {"version": VERSION, "architecture": "arm64", "minimum_macos": MINIMUM_MACOS,
                    "signed": identity != "-", "notarized": args.release, "files": [],
                    "offline_engine_checked": True, "mounted_image_checked": bool(files)}
        checksums = []
        for path in files:
            with path.open("rb") as src:
                digest = hashlib.file_digest(src, "sha256").hexdigest()
            manifest["files"].append({"name": path.name, "bytes": path.stat().st_size, "sha256": digest})
            checksums.append(f"{digest}  {path.name}\n")
        if checksums:
            checksum_file = work / (files[0].stem + ".sha256")
            checksum_file.write_text("".join(checksums))
            files.append(checksum_file)
        (work / "release.json").write_text(json.dumps(manifest, indent=2) + "\n")
        # A failed compile, sign, smoke test or notarization leaves the last build intact.
        previous = output / app.name
        if previous.is_symlink():
            raise ValueError("Refusing to replace a symlinked application.")
        if previous.exists():
            previous.rename(work / "previous.app")
        app.rename(previous)
        for path in [*files, work / "offline-check.json", work / "release.json"]:
            path.replace(output / path.name)
    print(f"Cellarium {VERSION} in cellgemma/artifacts/macos")
    print("Signed and notarized release" if args.release else "Private preview without notarization")


if __name__ == "__main__":
    main()
