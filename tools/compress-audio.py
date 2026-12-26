#!/usr/bin/env python3
"""Build compact runtime audio for size-limited platforms (<=10MiB minitool etc).
Source: dist/audio (full quality OGG/MP3) -> dist/audio-compact (same tree, lower bitrate).
Usage: python tools/compress-audio.py
"""
import os, subprocess, shutil, sys
from concurrent.futures import ThreadPoolExecutor
import imageio_ffmpeg

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'dist', 'audio')
DST = os.path.join(ROOT, 'dist', 'audio-compact')
FF = imageio_ffmpeg.get_ffmpeg_exe()

if os.path.exists(DST):
    shutil.rmtree(DST)
os.makedirs(DST, exist_ok=True)

for name in ('audio-manifest.json', 'index.json'):
    if os.path.exists(os.path.join(SRC, name)):
        shutil.copy2(os.path.join(SRC, name), os.path.join(DST, name))

jobs = []
for sub, mp3_br, ogg_br, ch in (('sfx', '48k', '48k', '1'), ('bgm', '56k', '48k', '2')):
    sdir = os.path.join(SRC, sub)
    ddir = os.path.join(DST, sub)
    os.makedirs(ddir, exist_ok=True)
    if not os.path.isdir(sdir):
        continue
    for f in sorted(os.listdir(sdir)):
        ext = os.path.splitext(f)[1].lower()
        if ext not in ('.mp3', '.ogg'):
            continue
        jobs.append((os.path.join(sdir, f), os.path.join(ddir, f), ext, mp3_br, ogg_br, ch))


def run(job):
    src, dst, ext, mp3_br, ogg_br, ch = job
    if ext == '.mp3':
        codec = ['-c:a', 'libmp3lame', '-b:a', mp3_br, '-ac', ch]
    else:
        codec = ['-c:a', 'libvorbis', '-b:a', ogg_br, '-ac', ch]
    cmd = [FF, '-y', '-loglevel', 'error', '-i', src] + codec + [dst]
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        return f'FAIL {src}: {r.stderr[-300:]}'
    return None


with ThreadPoolExecutor(max_workers=8) as ex:
    errs = [e for e in ex.map(run, jobs) if e]
if errs:
    print('\n'.join(errs))
    sys.exit(1)


def du(path):
    total = 0
    for base, _, files in os.walk(path):
        for f in files:
            total += os.path.getsize(os.path.join(base, f))
    return total


print(f'[compress-audio] {len(jobs)} files -> {DST} ({du(DST)/1048576:.2f} MiB)')
