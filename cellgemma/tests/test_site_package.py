"""Fictional static files only. No site is deployed by these tests."""
from zipfile import ZipFile

import pytest

from cellgemma.web.scripts.package_site import BASE, public_files, write_archive


def build(path):
    pages = ["/", "/study/", "/about/", "/download/"]
    files = BASE | {p[1:] + "index.html" for p in pages} | {"assets/main-x.js", "assets/main-y.css"}
    for name in files:
        (path / name).parent.mkdir(parents=True, exist_ok=True)
        (path / name).write_bytes(b"synthetic fixture")
    (path / "robots.txt").write_text("User-agent: *\nDisallow: /\n")
    (path / "sitemap.xml").write_text("<urlset>" + "".join(
        f"<url><loc>http://127.0.0.1:3000{page}</loc></url>" for page in pages) + "</urlset>")
    (path / "index.html").write_text('<link href="/assets/main-y.css"><script src="/assets/main-x.js"></script>')


def test_preview_preserves_bytes_without_project_metadata(tmp_path):
    dist = tmp_path / "dist"
    build(dist)
    data = public_files(dist)
    first, second = tmp_path / "first.zip", tmp_path / "second.zip"
    write_archive(data, first)
    write_archive(dict(reversed(list(data.items()))), second)
    assert first.read_bytes() == second.read_bytes()
    with ZipFile(first) as archive:
        assert archive.read("preview.html") == b"synthetic fixture"
        assert archive.read("licenses/NOTICE")
        assert all(not member.extra and not member.comment for member in archive.infolist())


@pytest.mark.parametrize("reason", ["extra", "link", "missing", "path", "host", "public"])
def test_uncertain_preview_is_not_packaged(tmp_path, reason):
    build(tmp_path)
    if reason == "extra":
        (tmp_path / "notes.json").touch()
    elif reason == "link":
        (tmp_path / "alias").symlink_to(tmp_path / "study.html")
    elif reason == "missing":
        (tmp_path / "study.html").unlink()
    elif reason == "path":
        (tmp_path / "study.html").write_text(str(tmp_path.home() / "notes"))
    elif reason == "host":
        site = tmp_path / "sitemap.xml"
        site.write_text(site.read_text().replace("127.0.0.1:3000", "outside.invalid"))
    elif reason == "public":
        (tmp_path / "robots.txt").write_text("User-agent: *\nAllow: /\n")
    with pytest.raises(ValueError):
        public_files(tmp_path)
