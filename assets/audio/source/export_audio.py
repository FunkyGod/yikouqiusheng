# -*- coding: utf-8 -*-
"""
export_audio.py — 把 WAV 母带导出为运行时格式（OGG Vorbis / MP3）

  bgm/*.wav  -> export/bgm/*.ogg (q6) + export/bgm/*.mp3 (256k，兜底)
  sfx/*.wav  -> export/sfx/*.ogg (q5) + export/sfx/*.mp3 (192k，兜底)
说明：主用 OGG Vorbis（样本精确、无编码延迟，四层 stem 同步首选）；MP3 为不支持 OGG 的平台
（如 iOS Safari）兜底。MP3 的 LAME 编码延迟在部分解码器上可能使多条 stem 出现约 20–50ms 偏移，
此类平台若发现分层错位，请改用 bgm_ingame_full.mp3 整曲播放。
"""
import os
import sys
import glob

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from synth_core import export_ogg, export_mp3, find_ffmpeg

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..'))
BGM_DIR = os.path.join(ROOT, 'bgm')
SFX_DIR = os.path.join(ROOT, 'sfx')
OUT_BGM = os.path.join(ROOT, 'export', 'bgm')
OUT_SFX = os.path.join(ROOT, 'export', 'sfx')



def main():
    ff = find_ffmpeg()
    if not ff:
        print('ERROR: ffmpeg not found')
        sys.exit(1)
    print('ffmpeg:', ff)
    os.makedirs(OUT_BGM, exist_ok=True)
    os.makedirs(OUT_SFX, exist_ok=True)

    n_ogg = n_mp3 = 0
    for wav in sorted(glob.glob(os.path.join(BGM_DIR, '*.wav'))):
        name = os.path.splitext(os.path.basename(wav))[0]
        ogg = os.path.join(OUT_BGM, name + '.ogg')
        export_ogg(wav, ogg, quality=6)
        n_ogg += 1
        mp3 = os.path.join(OUT_BGM, name + '.mp3')
        export_mp3(wav, mp3, bitrate='256k')
        n_mp3 += 1
        print(f'  bgm {name}.ogg + mp3')
    for wav in sorted(glob.glob(os.path.join(SFX_DIR, '*.wav'))):
        name = os.path.splitext(os.path.basename(wav))[0]
        if name.startswith('_'):
            continue
        ogg = os.path.join(OUT_SFX, name + '.ogg')
        export_ogg(wav, ogg, quality=5)
        export_mp3(wav, os.path.join(OUT_SFX, name + '.mp3'), bitrate='192k')
        n_ogg += 1
        n_mp3 += 1
    print(f'导出完成：OGG {n_ogg} 个，MP3 {n_mp3} 个')
    return n_ogg, n_mp3


if __name__ == '__main__':
    main()
