"""Empaqueta la extensión que se distribuye con Pages sin añadir archivos locales."""
from pathlib import Path
from zipfile import ZipFile, ZipInfo

pages = Path(__file__).resolve().parents[1] / "pages"
with ZipFile(pages / "citalibre-extension.zip", "w") as archive:
    for name in (
        "manifest.json",
        "catalogo.js",
        "sesion.js",
        "paso.js",
        "asistente.js",
        "paso.html",
        "panel.js",
    ):
        entry = ZipInfo(name)
        entry.external_attr = 0o100644 << 16
        archive.writestr(entry, (pages / "extension" / name).read_bytes())
