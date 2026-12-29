#!/usr/bin/env python3
"""Zip a directory with a fixed top-level folder name (sorted, deflated)."""
import os
import sys
import zipfile

src, dst, arcroot = sys.argv[1], sys.argv[2], sys.argv[3]
os.makedirs(os.path.dirname(os.path.abspath(dst)), exist_ok=True)
files = []
for base, dirs, names in os.walk(src):
    dirs.sort()
    for name in sorted(names):
        full = os.path.join(base, name)
        rel = os.path.relpath(full, src).replace(os.sep, '/')
        files.append((full, f"{arcroot}/{rel}"))
with zipfile.ZipFile(dst, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for full, arc in files:
        z.write(full, arc)
print(f"zip: {len(files)} files -> {dst} ({os.path.getsize(dst)} B)")
