from pathlib import Path
import py_compile
import sys
from PyInstaller.utils.hooks import collect_submodules, copy_metadata, collect_data_files

here = Path(SPECPATH)
root = here.parent
generated = root / ".work/desktop/generated"
generated.mkdir(parents=True, exist_ok=True)
# Bundle the built-in catalog like other Python constants in the PYZ.
prompts = (root / "backend/prompts/registry.json").read_text(encoding="utf-8")
manifests = [path.read_text(encoding="utf-8") for path in sorted((root / "backend/plugins/manifests").glob("*.json"))]
(generated / "_rain_catalog.py").write_text(
    f"prompts = {prompts!r}\nmanifest_texts = {manifests!r}\n", encoding="utf-8")
datas = [
    (str(root / "backend/app/windows_ocr.ps1"), "backend/app"),
    (str(here / "run_trend_refresh.bat"), "scripts"),
]
# Alembic discovers revisions on disk. Use its sourceless mode for both
# the catalog database and the per-style databases, with relative tracebacks.
migrations = root / "backend/migrations"
for source in [migrations / "env.py", *sorted((migrations / "versions").glob("*.py"))]:
    relative = source.relative_to(root)
    bytecode = (generated / relative).with_suffix(".pyc")
    py_compile.compile(str(source), str(bytecode), dfile=relative.as_posix(), doraise=True)
    datas.append((str(bytecode), relative.parent.as_posix()))
datas += copy_metadata("keyring") + collect_data_files("pypdfium2_raw")
# Some conda-based venv installations keep these outside the Python DLL directory.
lib = Path(sys.base_prefix) / "Library/bin"
binaries = [(str(lib / dll), ".") for dll in ("libmpdec-4.dll", "sqlite3.dll", "ffi-8.dll",
            "libbz2.dll", "libexpat.dll", "libcrypto-3-x64.dll", "libssl-3-x64.dll") if (lib / dll).is_file()]
hidden = ["uvicorn.loops.asyncio", "uvicorn.protocols.http.h11_impl", "uvicorn.lifespan.on",
          "sqlalchemy.dialects.sqlite", "logging.config"]
hidden += collect_submodules("win32ctypes") + collect_submodules("keyring.backends")
a = Analysis([str(here / "service.py")], pathex=[str(root), str(generated)], datas=datas, binaries=binaries,
             hiddenimports=hidden, excludes=["pytest", "coverage", "tkinter", "IPython"])
pyz = PYZ(a.pure)
exe = EXE(pyz, a.scripts, [], exclude_binaries=True, name="RainService", upx=False,
          console=True, icon=str(root / "frontend/public/favicon.ico"))
coll = COLLECT(exe, a.binaries, a.datas, name="service", upx=False)
