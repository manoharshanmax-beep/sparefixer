"""Run after updating the media archives to refresh the static host index."""
import json
import tarfile
from pathlib import Path

root = Path(__file__).resolve().parents[1]
index = {}
for archive in sorted((root / "media").glob("*.tar")):
    with tarfile.open(archive) as src:
        for entry in src:
            if entry.isfile():
                index[entry.name] = [archive.name, entry.offset_data, entry.size]
(root / "media/index.json").write_text(json.dumps(index, separators=(",", ":")) + "\n")
