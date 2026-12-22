"""Packaging gates with fake certificates. Never touches Keychain or Apple."""
import sys
from unittest.mock import Mock

import pytest

from cellgemma.macos.script import package


@pytest.mark.parametrize("argv", [
    ["--release"], ["--release", "--identity", "auto"],
    ["--release", "--notary-profile", "unused"],
    ["--notary-profile", "unused", "--identity", "auto", "--archives"],
])
def test_release_requires_all_three_explicit_choices(monkeypatch, argv):
    monkeypatch.setattr(sys, "argv", ["package.py", *argv])
    run = Mock(side_effect=AssertionError("contacted a system service"))
    monkeypatch.setattr(package, "run", run)
    with pytest.raises(SystemExit) as exc:
        package.main()
    assert exc.value.code == 2
    run.assert_not_called()


def test_ambiguous_signing_identity_stops_before_signing(monkeypatch):
    example = '  1) ' + '1' * 40 + ' "Developer ID Application: Example"\n'
    response = Mock(stdout="")
    monkeypatch.setattr(package, "run", Mock(return_value=response))
    with pytest.raises(ValueError):
        package.identity_for("auto")
    response.stdout = example * 2
    with pytest.raises(ValueError):
        package.identity_for("auto")
    response.stdout = example
    assert package.identity_for("auto") == "1" * 40


def test_signed_app_needs_developer_id_timestamp_and_runtime(monkeypatch, tmp_path):
    details = "Authority=Developer ID Application: Example\nTimestamp=example\nflags=0x10000(runtime)\n"
    response = Mock(stderr=details)
    monkeypatch.setattr(package, "run", Mock(return_value=response))
    package.verify(tmp_path, True, True)
    for field in ("Authority=", "Timestamp=", "runtime)"):
        response.stderr = details.replace(field, "")
        with pytest.raises(ValueError):
            package.verify(tmp_path, True, True)


def test_refuse_local_paths_private_artifacts_and_external_links(tmp_path):
    bundle = tmp_path / "bundle"
    bundle.mkdir()
    target = bundle / "app"
    target.write_bytes(b"only public strings")
    (bundle / "link").symlink_to("app")
    package.check_private_files(bundle)
    target.write_bytes(b"binary\0" + str(package.ROOT).encode() + b"/source")
    with pytest.raises(ValueError, match="Local build path"):
        package.check_private_files(bundle)
    target.write_bytes(b"only public strings")
    (bundle / "private.key").touch()
    with pytest.raises(ValueError, match="private file"):
        package.check_private_files(bundle)
    (bundle / "private.key").unlink()
    (bundle / "bad").symlink_to("..")
    with pytest.raises(ValueError, match="symlink"):
        package.check_private_files(bundle)


def test_metadata_cleanup_is_macos_native_and_checks_symlinks_first(monkeypatch, tmp_path):
    run = Mock()
    monkeypatch.setattr(package, "run", run)
    (tmp_path / "outside").symlink_to("..")
    with pytest.raises(ValueError, match="symlink"):
        package.prepare_for_signing(tmp_path)
    run.assert_not_called()
    (tmp_path / "outside").unlink()
    package.prepare_for_signing(tmp_path)
    run.assert_called_once_with("/usr/bin/xattr", "-crs", tmp_path)


def test_failed_notarization_never_staples_or_marks_a_release(monkeypatch, tmp_path):
    run = Mock(return_value=Mock(stdout='{"status":"Invalid"}'))
    monkeypatch.setattr(package, "run", run)
    with pytest.raises(RuntimeError, match="not accepted"):
        package.notarize(tmp_path / "sample.dmg", "sample.dmg", "unused", tmp_path / "report.json")
    assert run.call_count == 1
    assert not (tmp_path / "release.json").exists()


def test_invalid_mounted_image_is_detached_and_rejected(monkeypatch, tmp_path):
    run = Mock()
    monkeypatch.setattr(package, "run", run)
    with pytest.raises(OSError):
        package.inspect_image(tmp_path / "empty.dmg", "-", False)
    commands = [c.args for c in run.call_args_list]
    assert commands[1][1] == "attach" and "-readonly" in commands[1]
    assert commands[-1][1] == "detach"
