"""Compact the GeoNames cities5000.zip export for local search (no runtime service)."""
import gzip
import io
import sys
import zipfile
from pathlib import Path

with zipfile.ZipFile(sys.argv[1]) as source:
    rows = [line.rstrip().split("\t") for line in io.TextIOWrapper(source.open("cities5000.txt"), encoding="utf-8")]
rows.sort(key=lambda r: -int(r[14] or 0))
data = []
for r in rows:
    if abs(float(r[4])) > 85:
        continue
    alternate = r[2] if r[1] != r[2] else ""
    data.append("\t".join([r[1], alternate, r[8], r[5], r[4]]))
target = Path(__file__).resolve().parents[1] / "apps/web/src/features/maps/cities.bin"
target.write_bytes(gzip.compress("\n".join(data).encode(), mtime=0))
print(len(data), "places")
