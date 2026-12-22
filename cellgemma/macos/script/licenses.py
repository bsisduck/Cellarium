"""Collect dependency attribution and shipped license texts for the Mac bundle."""
import importlib.metadata
import json
from pathlib import Path
import shutil
import subprocess
import sys

root, output = Path(sys.argv[1]), Path(sys.argv[2])
output.mkdir(parents=True, exist_ok=True)
inventory = []
for dist in importlib.metadata.distributions():
    name = dist.metadata.get("Name", "unknown")
    inventory.append({"ecosystem": "Python", "name": name, "version": dist.version,
                      "license": dist.metadata.get("License-Expression") or dist.metadata.get("License", "See upstream")})
    for file in dist.files or []:
        if any(part.lower().startswith(("license", "copying", "notice")) for part in file.parts):
            source = Path(dist.locate_file(file))
            if source.is_file() and not file.is_absolute() and ".." not in file.parts:
                target = output / "python" / name / str(file)
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(source, target)
for name in ("react", "react-dom", "scheduler", "lucide-react"):
    directory = root / "cellgemma/web/node_modules" / name
    metadata = json.loads((directory / "package.json").read_text())
    inventory.append({"ecosystem": "JavaScript", "name": name, "version": metadata["version"],
                      "license": metadata.get("license", "See upstream")})
    target = output / "web" / name
    target.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(directory / "LICENSE", target / "LICENSE")
rustup = shutil.which("rustup")
proxy = Path(rustup).with_name("cargo") if rustup else None
cargo = proxy if proxy and proxy.is_file() else "cargo"
meta = json.loads(subprocess.check_output([cargo, "metadata", "--locked", "--offline",
    "--filter-platform", "aarch64-apple-darwin", "--format-version", "1", "--manifest-path", str(root / "cellgemma/macos/Cargo.toml")]))
for package in meta["packages"]:
    name = f'{package["name"]}-{package["version"]}'
    inventory.append({"ecosystem": "Rust", "name": package["name"], "version": package["version"],
                      "license": package.get("license"), "source": package.get("repository")})
    directory = Path(package["manifest_path"]).parent
    candidates = [directory / package["license_file"]] if package.get("license_file") else []
    for parent in (directory, *list(directory.parents)[:3]):
        candidates.extend(p for p in parent.glob("*") if p.is_file() and p.name.lower().startswith(("license", "copying", "notice")))
        if candidates:
            break
    for source in candidates:
        if source.is_file():
            target = output / "rust" / name / source.name
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(source, target)
for candidate in (Path(sys.base_prefix) / "lib/python3.12/LICENSE.txt", root / "LICENSE"):
    if candidate.is_file():
        shutil.copy2(candidate, output / ("Python-LICENSE.txt" if "python3.12" in str(candidate) else "Project-LICENSE"))
for name in ("LICENSE-APACHE", "NOTICE"):
    shutil.copy2(root / name, output / name)
(output / "dependencies.json").write_text(json.dumps(inventory, indent=2) + "\n")
