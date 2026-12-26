# -*- coding: utf-8 -*-
"""
verify_audio.py — 音频交付自检并生成 assets/audio/audio-report.md

检查项：
  1. manifest 中所有文件存在（WAV / OGG / MP3）
  2. 局内 4 条 stem 与 full 均为 60.000s（2,880,000 样本），且 full ≈ 四层之和
  3. 菜单循环 32.000s 且首尾样本连续（无缝循环）
  4. 全部 WAV 无削波（峰值 ≤ -0.5 dBFS）、无 NaN、直流偏移可忽略
  5. OGG（±0.05s）与 MP3 兜底（±0.15s）均可被 ffprobe 读取，采样率/声道正确
  6. 快慢刀预警音可区分性：时长比 ≥ 5×、频谱质心比 ≥ 5×；慢刀音高随时间上升
  7. 事件表引用的音频 id 全部存在；每个 SFX 至少被一个事件引用
"""
import os
import sys
import json
import shutil
import subprocess
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from synth_core import (read_wav, lin_to_db, momentary_max, integrated_lufs,
                        true_peak_est, SR, find_ffmpeg)

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..'))
MANIFEST_PATH = os.path.join(ROOT, 'audio-manifest.json')
REPORT_PATH = os.path.join(ROOT, 'audio-report.md')


def find_ffprobe():
    ff = find_ffmpeg()
    if ff:
        cand = os.path.join(os.path.dirname(ff), 'ffprobe.exe')
        if os.path.isfile(cand):
            return cand
        cand2 = os.path.join(os.path.dirname(ff), 'ffprobe')
        if os.path.isfile(cand2):
            return cand2
    return shutil.which('ffprobe')


def probe(path):
    fp = find_ffprobe()
    if not fp:
        return None
    cmd = [fp, '-v', 'error', '-show_entries', 'format=duration:stream=codec_name,sample_rate,channels',
           '-of', 'json', path]
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        return {'error': r.stderr.strip()}
    return json.loads(r.stdout)


def spectral_centroid(y):
    if y.ndim == 2:
        y = y.mean(axis=1)
    n = len(y)
    X = np.abs(np.fft.rfft(y * np.hanning(n))) ** 2
    f = np.fft.rfftfreq(n, 1.0 / SR)
    return float((X * f).sum() / (X.sum() + 1e-15))


def fundamental_in(y, lo=70.0, hi=220.0):
    if y.ndim == 2:
        y = y.mean(axis=1)
    n = len(y)
    X = np.abs(np.fft.rfft(y * np.hanning(n)))
    f = np.fft.rfftfreq(n, 1.0 / SR)
    m = (f >= lo) & (f <= hi)
    return float(f[m][np.argmax(X[m])])


def main():
    with open(MANIFEST_PATH, 'r', encoding='utf-8') as f:
        M = json.load(f)
    checks = []

    def chk(name, ok, detail=''):
        checks.append({'name': name, 'ok': bool(ok), 'detail': str(detail)})
        print(('PASS' if ok else 'FAIL'), '-', name, '|', detail)

    # ---- 1. 文件存在 ----
    missing = []
    for b in M['bgm']:
        for fmt, rel in b['files'].items():
            if not os.path.isfile(os.path.join(ROOT, rel)):
                missing.append(rel)
    for s in M['sfx']:
        for fmt, rel in s['files'].items():
            if not os.path.isfile(os.path.join(ROOT, rel)):
                missing.append(rel)
    chk('manifest 引用的 WAV/OGG/MP3 全部存在', len(missing) == 0, f'{len(missing)} missing: {missing[:5]}')

    # ---- 2. 局内 BGM 长度与分层求和 ----
    bgm_by_id = {b['id']: b for b in M['bgm']}
    N = 2880000
    stem_ids = ['bgm_ingame_l0_base', 'bgm_ingame_l1_drums', 'bgm_ingame_l2_bass', 'bgm_ingame_l3_tension']
    stem_arrays = []
    lens_ok = True
    for sid in stem_ids + ['bgm_ingame_full']:
        y, sr, bits = read_wav(os.path.join(ROOT, bgm_by_id[sid]['files']['wav']))
        if sid != 'bgm_ingame_full':
            stem_arrays.append(y)
        if len(y) != N or sr != SR:
            lens_ok = False
        if sid == 'bgm_ingame_full':
            full = y
    chk('局内 4 条 stem + full 均为 60.000s / 48kHz（2,880,000 样本）', lens_ok, f'len={len(full)}')
    summed = sum(stem_arrays)
    diff = float(np.max(np.abs(summed - full)))
    corr = float(np.corrcoef(summed.mean(axis=1), full.mean(axis=1))[0, 1])
    chk('full = 四层 stem 之和（16bit 舍入误差内）', diff < 0.002 and corr > 0.9999, f'max_diff={diff:.5f}, corr={corr:.6f}')

    # ---- 3. 菜单循环 ----
    menu, sr, bits = read_wav(os.path.join(ROOT, bgm_by_id['bgm_menu_loop']['files']['wav']))
    seam = float(np.abs(menu[0] - menu[-1]).max())
    typ = float(np.abs(np.diff(menu, axis=0)).mean())
    chk('菜单循环 32.000s 且首尾连续（无缝）', len(menu) == 1536000 and seam < 0.02,
        f'len={len(menu)}, seam_jump={seam:.5f}, mean_step={typ:.5f}')

    # ---- 4. 全部 WAV 电平检查 ----
    peak_bad, nan_bad, dc_bad = [], [], []
    for b in M['bgm']:
        y, sr, bits = read_wav(os.path.join(ROOT, b['files']['wav']))
        if not np.isfinite(y).all():
            nan_bad.append(b['id'])
        if float(np.abs(y).max()) > 0.95:
            peak_bad.append((b['id'], round(lin_to_db(float(np.abs(y).max())), 2)))
        if abs(float(y.mean())) > 0.01:
            dc_bad.append((b['id'], round(float(y.mean()), 4)))
    for s in M['sfx']:
        y, sr, bits = read_wav(os.path.join(ROOT, s['files']['wav']))
        if not np.isfinite(y).all():
            nan_bad.append(s['id'])
        if float(np.abs(y).max()) > 0.95:
            peak_bad.append((s['id'], round(lin_to_db(float(np.abs(y).max())), 2)))
        if abs(float(y.mean())) > 0.01:
            dc_bad.append((s['id'], round(float(y.mean()), 4)))
    chk('全部 WAV 无削波（峰值 ≤ -0.5 dBFS）', len(peak_bad) == 0, str(peak_bad))
    chk('全部 WAV 无 NaN/Inf', len(nan_bad) == 0, str(nan_bad))
    chk('全部 WAV 直流偏移可忽略（< 0.01）', len(dc_bad) == 0, str(dc_bad))

    # ---- 5. OGG 可读性与时长 ----
    probe_bad = []
    n_probed = 0
    for b in M['bgm']:
        rel = b['files']['ogg']
        info = probe(os.path.join(ROOT, rel))
        n_probed += 1
        if not info or 'error' in info or not info.get('format'):
            probe_bad.append((rel, 'unreadable'))
            continue
        dur = float(info['format']['duration'])
        st = info['streams'][0]
        if abs(dur - b['duration_s']) > 0.05 or int(st['sample_rate']) != 48000 or int(st['channels']) != 2:
            probe_bad.append((rel, f'dur={dur:.3f} sr={st["sample_rate"]} ch={st["channels"]}'))
    for s in M['sfx']:
        rel = s['files']['ogg']
        info = probe(os.path.join(ROOT, rel))
        n_probed += 1
        if not info or 'error' in info or not info.get('format'):
            probe_bad.append((rel, 'unreadable'))
            continue
        dur = float(info['format']['duration'])
        st = info['streams'][0]
        if abs(dur - s['duration_s']) > 0.06 or int(st['sample_rate']) != 48000 or int(st['channels']) != 1:
            probe_bad.append((rel, f'dur={dur:.3f} vs {s["duration_s"]} sr={st["sample_rate"]} ch={st["channels"]}'))
    chk(f'全部 {n_probed} 个 OGG 可读、时长与 WAV 一致、48kHz/声道正确', len(probe_bad) == 0, str(probe_bad[:5]))

    # ---- 5b. MP3 兜底可读性 ----
    mp3_bad = []
    n_mp3 = 0
    for b in M['bgm']:
        rel = b['files'].get('mp3')
        if not rel:
            mp3_bad.append((b['id'], 'missing mp3')); continue
        info = probe(os.path.join(ROOT, rel)); n_mp3 += 1
        if not info or 'error' in info or not info.get('format'):
            mp3_bad.append((rel, 'unreadable')); continue
        dur = float(info['format']['duration']); st = info['streams'][0]
        if abs(dur - b['duration_s']) > 0.15 or int(st['sample_rate']) != 48000 or int(st['channels']) != 2:
            mp3_bad.append((rel, f'dur={dur:.3f} vs {b["duration_s"]} sr={st["sample_rate"]} ch={st["channels"]}'))
    for s in M['sfx']:
        rel = s['files'].get('mp3')
        if not rel:
            mp3_bad.append((s['id'], 'missing mp3')); continue
        info = probe(os.path.join(ROOT, rel)); n_mp3 += 1
        if not info or 'error' in info or not info.get('format'):
            mp3_bad.append((rel, 'unreadable')); continue
        dur = float(info['format']['duration']); st = info['streams'][0]
        if abs(dur - s['duration_s']) > 0.15 or int(st['sample_rate']) != 48000 or int(st['channels']) != 1:
            mp3_bad.append((rel, f'dur={dur:.3f} vs {s["duration_s"]} sr={st["sample_rate"]} ch={st["channels"]}'))
    chk(f'全部 {n_mp3} 个 MP3 兜底可读、时长误差 ≤ 0.15s、48kHz/声道正确', len(mp3_bad) == 0, str(mp3_bad[:5]))

    # ---- 6. 快慢刀预警可区分性 ----
    sfx_by_id = {s['id']: s for s in M['sfx']}
    slow, _, _ = read_wav(os.path.join(ROOT, sfx_by_id['slow_windup_p0']['files']['wav']))
    fast, _, _ = read_wav(os.path.join(ROOT, sfx_by_id['fast_windup']['files']['wav']))
    c_slow, c_fast = spectral_centroid(slow), spectral_centroid(fast)
    d_ratio = len(slow) / len(fast)
    c_ratio = c_fast / max(c_slow, 1.0)
    f_start = fundamental_in(slow[:int(0.18 * SR)])
    f_end = fundamental_in(slow[-int(0.25 * SR):])
    chk('快慢刀预警：频谱质心比 ≥ 5×', c_ratio >= 5.0, f'slow_centroid={c_slow:.0f}Hz, fast_centroid={c_fast:.0f}Hz, ratio={c_ratio:.1f}x')
    chk('快慢刀预警：时长比 ≥ 5×', d_ratio >= 5.0, f'slow={len(slow)/SR:.2f}s, fast={len(fast)/SR:.2f}s, ratio={d_ratio:.1f}x')
    chk('慢刀预警音高随内圈收缩上升', f_end > f_start * 1.15, f'start_f0={f_start:.1f}Hz → end_f0={f_end:.1f}Hz')

    # ---- 7. 事件覆盖 ----
    def collect_ids(x):
        ids = set()
        if isinstance(x, dict):
            for k, v in x.items():
                if k in ('bgm', 'alt_single', 'file') and isinstance(v, str):
                    ids.add(v)
                elif k in ('stems', 'files_by_phase', 'file_by_tier', 'file_by_remaining') and isinstance(v, dict):
                    ids.update(v.values())
                else:
                    ids |= collect_ids(v)
        elif isinstance(x, list):
            for v in x:
                ids |= collect_ids(v)
        return ids

    ev_ids = collect_ids(M['events'])
    all_ids = set(sfx_by_id) | set(bgm_by_id)
    unknown = sorted(ev_ids - all_ids)
    referenced = ev_ids & all_ids
    unreferenced = sorted(set(sfx_by_id) - referenced)
    chk('事件表引用的音频 id 全部存在', len(unknown) == 0, str(unknown))
    chk('全部 SFX 至少被一个事件引用', len(unreferenced) == 0, str(unreferenced))
    mapped = set(M['events'].keys())
    chk('SFX 事件名与 sfx[].event 一一对应', all(s['event'] in mapped for s in M['sfx']), '')

    # ---- 写报告 ----
    lines = []
    lines.append('# 《一口求生》音频自检报告\n')
    lines.append(f'- 生成时间：{M["meta"]["generated_at"]}')
    lines.append(f'- BGM：{M["counts"]["bgm_tracks"]} 首（含 4 条局内 stem + 满配），SFX：{M["counts"]["sfx_files"]} 个，事件：{M["counts"]["events"]} 条；格式：WAV 母带 + OGG（主）+ MP3（兜底）')
    lines.append(f'- 检查结果：**{sum(1 for c in checks if c["ok"])}/{len(checks)} 通过**\n')
    lines.append('## 检查项\n')
    lines.append('| 结果 | 检查项 | 实测 |')
    lines.append('|---|---|---|')
    for c in checks:
        lines.append(f'| {"✅ 通过" if c["ok"] else "❌ 失败"} | {c["name"]} | {c["detail"].replace("|", "/")} |')
    lines.append('\n## BGM 实测\n')
    lines.append('| 文件 | 时长(s) | BPM | 调性 | 声道 | 峰值(dBFS) | 积分响度(LUFS) | 最大瞬时(LUFS) | 循环 |')
    lines.append('|---|---:|---:|---|---:|---:|---:|---:|---|')
    for b in M['bgm']:
        mm = b['measured']
        lines.append(f'| {b["id"]} | {b["duration_s"]:.3f} | {b.get("bpm","-")} | {b.get("key","-")} | {b["channels"]} | '
                     f'{mm["peak_dbfs"]:.2f} | {mm["integrated_lufs"]:.2f} | {mm["momentary_max_lufs"]:.2f} | {"是" if b["loop"] else "否"} |')
    lines.append('\n## SFX 实测\n')
    lines.append('| id | 事件名 | 名称 | 时长(s) | 峰值(dBFS) | 最大瞬时(LUFS) | 优先级 | 触发 |')
    lines.append('|---|---|---|---:|---:|---:|---|---|')
    for s in M['sfx']:
        mm = s['measured']
        lines.append(f'| {s["id"]} | {s["event"]} | {s["name"]} | {s["duration_s"]:.3f} | {mm["peak_dbfs"]:.2f} | '
                     f'{mm["momentary_max_lufs"]:.2f} | {s["priority"]} | {s["trigger"].replace("|", "/")} |')
    lines.append('')
    with open(REPORT_PATH, 'w', encoding='utf-8') as f:
        f.write('\n'.join(lines))
    print('report written:', REPORT_PATH)
    failed = [c for c in checks if not c['ok']]
    return len(failed) == 0


if __name__ == '__main__':
    ok = main()
    sys.exit(0 if ok else 1)
