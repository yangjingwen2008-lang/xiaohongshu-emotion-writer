import importlib.util
import hashlib
import json
from pathlib import Path

import pytest

spec = importlib.util.spec_from_file_location('prepare_release', Path(__file__).resolve().parents[2] / 'scripts/prepare_release.py')
release = importlib.util.module_from_spec(spec)
spec.loader.exec_module(release)


def test_release_excludes_personal_data_and_preserves_source(tmp_path):
    root = tmp_path / 'source'
    root.mkdir()
    for name in ['README.md', 'backend/app/main.py', 'backend/tests/.test_data/private.json',
                 'frontend/node_modules/package/index.ts', 'data/private.json', '.env', '.git/config']:
        path = root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text('example', encoding='utf-8')
    destination = tmp_path / 'public-v0.1.0'
    archive, count = release.prepare(root, destination)
    assert archive == tmp_path / 'public-v0.1.0.zip'
    assert count == 2
    assert (destination / 'backend/app/main.py').exists()
    assert not (destination / 'data').exists()
    assert not (destination / '.env').exists()
    assert not (destination / '.git').exists()
    assert archive.exists()
    assert (root / '.env').read_text() == 'example'
    with pytest.raises(FileExistsError):
        release.prepare(root, destination)


def test_release_stops_before_copying_a_suspected_secret(tmp_path):
    root = tmp_path / 'source'
    root.mkdir()
    (root / 'README.md').write_text('sk-' + 'a' * 32)
    destination = tmp_path / 'public'
    with pytest.raises(ValueError, match='README'):
        release.prepare(root, destination)
    assert not destination.exists()


def test_release_includes_local_fonts_and_their_license(tmp_path):
    root = tmp_path / 'source'
    fonts = root / 'frontend/public/fonts'
    fonts.mkdir(parents=True)
    font_bytes = b'wOF2\x00\x81\xff\x00'
    (fonts / 'RainSans-SC.woff2').write_bytes(font_bytes)
    (fonts / 'NotoSans-LICENSE.md').write_text('SIL Open Font License', encoding='utf-8')
    destination = tmp_path / 'font-release'
    _, count = release.prepare(root, destination)
    assert count == 2
    assert (destination / 'frontend/public/fonts/RainSans-SC.woff2').read_bytes() == font_bytes
    assert (destination / 'frontend/public/fonts/NotoSans-LICENSE.md').exists()


def test_release_preserves_binary_favicon(tmp_path):
    root = tmp_path / 'source'
    icon = root / 'frontend/public/favicon.ico'
    icon.parent.mkdir(parents=True)
    icon.write_bytes(b'\x00\x00\x01\x00\x01\x00\x10\x10\xff')
    destination = tmp_path / 'icon-release'
    release.prepare(root, destination)
    assert (destination / 'frontend/public/favicon.ico').read_bytes() == icon.read_bytes()


def test_release_includes_desktop_build_sources_and_only_the_word_test_fixture(tmp_path):
    root = tmp_path / 'source'
    sources = ['desktop/Desktop.cs', 'desktop/desktop.manifest', 'desktop/installer.nsi',
               'desktop/remove-0.2.0.nsh', 'desktop/RainService.spec', 'desktop/build.ps1',
               'desktop/service.py', '.impeccable/design.json']
    for name in sources + ['desktop/app.exe', 'desktop/local.key', 'desktop/.env.local',
                           '.impeccable/private.json', 'backend/tests/fixtures/personal.doc']:
        path = root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(b'example')
    fixture = Path('backend/tests/fixtures/training-word97.doc')
    (root / fixture).write_bytes(b'\xd0\xcf\x11\xe0')
    destination = tmp_path / 'public'
    release.prepare(root, destination)
    manifest = json.loads((destination / 'RELEASE_MANIFEST.json').read_text(encoding='utf-8'))
    assert {f['path'] for f in manifest['files']} == {*sources, fixture.as_posix()}
    assert (destination / fixture).read_bytes() == (root / fixture).read_bytes()


def test_release_copies_the_exact_bytes_that_were_scanned(tmp_path, monkeypatch):
    root = tmp_path / 'source'
    root.mkdir()
    source = root / 'README.md'
    source.write_bytes(b'checked source')
    destination = tmp_path / 'public'
    original_mkdir = Path.mkdir

    def mutate_after_scan(path, *args, **kwargs):
        if path == destination:
            source.write_bytes(b'changed after scan')
        return original_mkdir(path, *args, **kwargs)

    monkeypatch.setattr(Path, 'mkdir', mutate_after_scan)
    release.prepare(root, destination)
    assert (destination / 'README.md').read_bytes() == b'checked source'
    manifest = json.loads((destination / 'RELEASE_MANIFEST.json').read_text())
    assert manifest['files'][0]['sha256'] == hashlib.sha256(b'checked source').hexdigest()
