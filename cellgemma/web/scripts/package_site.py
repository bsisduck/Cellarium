"""Write a reproducible local website preview without filesystem metadata."""
import hashlib
import json
from pathlib import Path
import re
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit
from xml.etree import ElementTree
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

WEB = Path(__file__).resolve().parents[1]
ROOT = WEB.parents[1]
BASE = {
    "404.html", "404/index.html", "_headers", "favicon.svg", "robots.txt", "sitemap.xml",
    "preview.html", "study.html", "third-party-licenses.txt",
    "images/mac-chart.webp", "images/mac-compare.webp", "images/study.webp",
}


def public_files(dist):
    """Use only the generated page list and assets linked from the reviewed build."""
    if dist.is_symlink() or any(p.is_symlink() for p in dist.rglob("*")):
        raise ValueError("The preview directory must contain no symlinks.")
    if "Disallow: /" not in (dist / "robots.txt").read_text():
        raise ValueError("Build a local preview with PUBLIC_SITE_URL unset.")
    expected = BASE.copy()
    for entry in ElementTree.parse(dist / "sitemap.xml").iterfind(".//{*}loc"):
        url = urlsplit(entry.text or "")
        if url.netloc != "127.0.0.1:3000" or not re.fullmatch(r"/(?:[a-z0-9-]+/)*", url.path):
            raise ValueError("Unexpected preview URL.")
        expected.add(url.path[1:] + "index.html")
    if not {"index.html", "about/index.html", "study/index.html", "download/index.html"} <= expected:
        raise ValueError("Missing essential pages.")
    assets = re.findall(r'(?:src|href)="/(assets/main-[a-zA-Z0-9_-]+\.(?:css|js))"', (dist / "index.html").read_text())
    if {Path(a).suffix for a in assets} != {".js", ".css"}:
        raise ValueError("The preview requires a script and stylesheet.")
    expected.update(assets)
    actual = {p.relative_to(dist).as_posix() for p in dist.rglob("*") if p.is_file()}
    if expected != actual:
        raise ValueError("Unexpected or missing preview files. Review and rebuild before packaging.")
    data = {name: (dist / name).read_bytes() for name in sorted(expected)}
    for name in ("LICENSE", "LICENSE-APACHE", "NOTICE"):
        data["licenses/" + name] = (ROOT / name).read_bytes()
    for content in data.values():
        if any(prefix in content for prefix in (str(ROOT).encode() + b"/", str(Path.home()).encode() + b"/")):
            raise ValueError("A local path was found in the website preview.")
    return data


def write_archive(data, target):
    with ZipFile(target, "w") as archive:
        for name, content in sorted(data.items()):
            # Write from bytes so timestamps, owners and extended attributes stay private.
            info = ZipInfo(name)
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(info, content, compress_type=ZIP_DEFLATED, compresslevel=9)
    with ZipFile(target) as archive:
        if archive.testzip() or set(archive.namelist()) != data.keys() or any(
                archive.read(name) != content for name, content in data.items()):
            raise ValueError("Archive verification failed.")


def main():
    version = json.loads((WEB / "package.json").read_text())["version"]
    if not re.fullmatch(r"\d+\.\d+\.\d+", version):
        raise ValueError("Expected a numeric preview version.")
    output = WEB.parent / "artifacts/website"
    output.mkdir(parents=True, exist_ok=True)
    data = public_files(WEB / "dist")
    with TemporaryDirectory(dir=output) as temp:
        archive = Path(temp) / f"Cellarium-Web-{version}-preview.zip"
        write_archive(data, archive)
        checksum = archive.with_suffix(".sha256")
        checksum.write_text(hashlib.sha256(archive.read_bytes()).hexdigest() + "  " + archive.name + "\n")
        for name in ("preview.html", "study.html"):
            (Path(temp) / name).write_bytes(data[name])
        for file in Path(temp).iterdir():
            file.replace(output / file.name)
    print(f"Verified {len(data)} files in {archive.name}. Open cellgemma/artifacts/website/preview.html.")


if __name__ == "__main__":
    main()
