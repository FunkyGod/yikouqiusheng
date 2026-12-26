# -*- coding: utf-8 -*-
"""
build_manifest.py — 实测全部 WAV 并生成 assets/audio/audio-manifest.json

用法：python build_manifest.py
输出：assets/audio/audio-manifest.json（程序直接读取的事件/文件/混音清单）
"""
import os
import sys
import json
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import audio_catalog as cat
from synth_core import (read_wav, lin_to_db, momentary_max, integrated_lufs,
                        true_peak_est, SR)
import gen_sfx

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..'))          # assets/audio
MANIFEST = os.path.join(ROOT, 'audio-manifest.json')


def measure_wav(path):
    y, sr, bits = read_wav(path)
    if y.ndim == 1:
        ch = 1
        y2 = y
    else:
        ch = y.shape[1]
        y2 = y
    res = {
        'samples': int(len(y2)),
        'duration_s': round(len(y2) / sr, 4),
        'sample_rate': sr,
        'bit_depth': bits,
        'channels': ch,
        'peak_dbfs': round(lin_to_db(float(abs(y2).max())), 2),
        'true_peak_dbfs': round(lin_to_db(true_peak_est(y2)), 2),
        'momentary_max_lufs': round(momentary_max(y2), 2),
        'integrated_lufs': round(integrated_lufs(y2), 2),
        'dc_offset': round(float(y2.mean()), 6),
    }
    return res


def build():
    manifest = {
        'meta': {
            'project': '一口求生 / One Bite Survival',
            'manifest_version': '1.0',
            'audio_design_doc': 'docs/audio-design.md',
            'game_design_version': 'v0.3 (2026-12-26)',
            'base_dir': 'assets/audio',
            'path_rule': 'manifest 内所有 wav/ogg/mp3 路径均相对于 assets/audio/',
            'generated_at': time.strftime('%Y-%m-%d %H:%M:%S'),
            'toolchain': 'Python 3.13 + numpy 2.1 程序化合成（assets/audio/source/*.py）→ WAV 48k/16bit → ffmpeg libvorbis / libmp3lame 导出',
            'notes': [
                '对局 BGM 推荐使用 4 条等长 60.0s 的 stem 同步播放并按阶段调音量；bgm_ingame_full 为四层之和，供试听/降级使用',
                '所有时间单位为秒；pitch 变调用 playbackRate = 2^(semitones/12) 或引擎等效移调实现',
                '事件映射见 events；每个 SFX 的触发时机、优先级、并发上限见 sfx',
            ],
        },
        'formats': {
            'sample_rate': cat.MIX['sample_rate'],
            'bit_depth_master': cat.MIX['bit_depth_master'],
            'masters': cat.MIX['masters'],
            'runtime_exports': cat.MIX['runtime_exports'],
            'loudness': cat.MIX['loudness'],
            'channels': cat.MIX['channels'],
        },
        'naming': cat.NAMING,
        'mix': cat.MIX,
        'bgm': [],
        'ingame_layers': {
            'bpm': 160, 'beats_per_bar': 4, 'bar_s': 1.5, 'bars': 40, 'length_s': 60.0,
            'key': 'C 大调', 'time_signature': '4/4',
            'stems': [
                {'layer': 'base', 'id': 'bgm_ingame_l0_base', 'file': 'export/bgm/bgm_ingame_l0_base.ogg', 'wav': 'bgm/bgm_ingame_l0_base.wav'},
                {'layer': 'drums', 'id': 'bgm_ingame_l1_drums', 'file': 'export/bgm/bgm_ingame_l1_drums.ogg', 'wav': 'bgm/bgm_ingame_l1_drums.wav'},
                {'layer': 'bass', 'id': 'bgm_ingame_l2_bass', 'file': 'export/bgm/bgm_ingame_l2_bass.ogg', 'wav': 'bgm/bgm_ingame_l2_bass.wav'},
                {'layer': 'tension', 'id': 'bgm_ingame_l3_tension', 'file': 'export/bgm/bgm_ingame_l3_tension.ogg', 'wav': 'bgm/bgm_ingame_l3_tension.wav'},
            ],
            'full': {'id': 'bgm_ingame_full', 'file': 'export/bgm/bgm_ingame_full.ogg', 'wav': 'bgm/bgm_ingame_full.wav'},
            'phases': cat.PHASE_LAYERS,
            'sync_rule': '四条 stem 必须在同一时刻、同一时钟起点启动（样本级同步）；只调各层增益，不改变播放位置',
        },
        'timeline': cat.TIMELINE,
        'events': cat.EVENTS,
        'sfx': [],
    }

    # BGM 实测
    for b in cat.BGM:
        item = dict(b)
        wav_path = os.path.join(ROOT, b['files']['wav'])
        if not os.path.isfile(wav_path):
            raise FileNotFoundError(wav_path)
        m = measure_wav(wav_path)
        item['duration_s'] = m['duration_s']
        item['samples'] = m['samples']
        item['sample_rate'] = m['sample_rate']
        item['bit_depth'] = m['bit_depth']
        item['channels'] = m['channels']
        item['measured'] = {k: m[k] for k in ('peak_dbfs', 'true_peak_dbfs', 'momentary_max_lufs', 'integrated_lufs')}
        # 校验导出文件存在
        for fmt in ('ogg', 'mp3'):
            if fmt in b['files']:
                p = os.path.join(ROOT, b['files'][fmt])
                if not os.path.isfile(p):
                    raise FileNotFoundError(p)
        manifest['bgm'].append(item)

    # SFX 实测
    for s in cat.SFX:
        item = dict(s)
        wav_path = os.path.join(ROOT, s['files']['wav'])
        if not os.path.isfile(wav_path):
            raise FileNotFoundError(wav_path)
        m = measure_wav(wav_path)
        item['duration_s'] = m['duration_s']
        item['samples'] = m['samples']
        item['sample_rate'] = m['sample_rate']
        item['bit_depth'] = m['bit_depth']
        item['channels'] = m['channels']
        item['measured'] = {k: m[k] for k in ('peak_dbfs', 'true_peak_dbfs', 'momentary_max_lufs', 'integrated_lufs')}
        if s['id'] in gen_sfx.REGISTRY:
            item['peak_target_db'] = gen_sfx.REGISTRY[s['id']][1]
        ogg_path = os.path.join(ROOT, s['files']['ogg'])
        if not os.path.isfile(ogg_path):
            raise FileNotFoundError(ogg_path)
        manifest['sfx'].append(item)

    manifest['counts'] = {
        'bgm_tracks': len(manifest['bgm']),
        'bgm_ingame_stems': 4,
        'sfx_files': len(manifest['sfx']),
        'events': len(manifest['events']),
        'bgm_total_duration_s': round(sum(b['duration_s'] for b in manifest['bgm']), 2),
        'sfx_total_duration_s': round(sum(s['duration_s'] for s in manifest['sfx']), 2),
    }

    # 事件完整性校验：EVENTS 中引用的所有 id 必须存在
    sfx_ids = {s['id'] for s in manifest['sfx']}
    bgm_ids = {b['id'] for b in manifest['bgm']}
    missing = []

    def check_id(x):
        if isinstance(x, str) and (x.startswith('bgm_') or x in sfx_ids):
            if x not in sfx_ids and x not in bgm_ids:
                missing.append(x)
        elif isinstance(x, dict):
            for v in x.values():
                check_id(v)
        elif isinstance(x, list):
            for v in x:
                check_id(v)

    check_id(cat.EVENTS)
    if missing:
        raise RuntimeError('EVENTS 引用了不存在的音频 id: ' + ', '.join(sorted(set(missing))))

    with open(MANIFEST, 'w', encoding='utf-8') as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
    print('manifest written:', MANIFEST)
    print('counts:', manifest['counts'])
    return manifest


if __name__ == '__main__':
    build()
