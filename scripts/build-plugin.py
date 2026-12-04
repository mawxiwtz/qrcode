"""Stage the local ChatGPT plugin and its upload archive."""

import json
from pathlib import Path
import shutil
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "chatgpt" / "plugin"
BUILD = ROOT / "build"
FILES = (
    "plugin.json",
    "assets/icon.svg",
    "skills/generate-qr/SKILL.md",
    "skills/generate-qr/scripts/qrcode.py",
    "skills/generate-qr/scripts/qr_core.py",
    "skills/generate-qr/scripts/qr_matrix.py",
    "skills/generate-qr/scripts/qr_render.py",
    "skills/generate-qr/scripts/qr_tables.py",
)


def main():
    manifest = json.loads((SOURCE / "plugin.json").read_text(encoding="utf-8"))
    BUILD.mkdir(exist_ok=True)
    with TemporaryDirectory(prefix=".plugin-", dir=BUILD) as temporary:
        staging = Path(temporary)
        package = staging / "plugin"
        archive = staging / "plugin.zip"
        for name in FILES:
            target = package / name
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(SOURCE / name, target)

        with ZipFile(archive, "w", compression=ZIP_DEFLATED) as bundle:
            for name in FILES:
                bundle.write(package / name, name)

        output = BUILD / "plugin"
        if output.exists():
            shutil.rmtree(output)
        package.rename(output)
        archive.replace(BUILD / "plugin.zip")

    print(f"Built build/plugin/ and build/plugin.zip ({manifest['name']} {manifest['version']})")


if __name__ == "__main__":
    main()
