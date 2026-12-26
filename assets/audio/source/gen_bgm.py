# -*- coding: utf-8 -*-
"""
gen_bgm.py — 《一口求生》BGM 合成脚本

产出（写入 ../bgm/*.wav，48kHz / 16-bit / 立体声）：
  局内 60 秒自适应分层曲（160 BPM，C 大调，40 小节 = 60.0s）：
    bgm_ingame_l0_base.wav     层 0：木琴主旋律 + 拨弦伴奏 + 轻木鱼/三角铁（P0 热身）
    bgm_ingame_l1_drums.wav    层 1：底鼓 / 军鼓 / 踩镲 / 沙锤（P1 加速叠加）
    bgm_ingame_l2_bass.wav     层 2：拨弦低音走动（P2 高压叠加）
    bgm_ingame_l3_tension.wav  层 3：16 分木琴固定音型 + 铜管切分 + 铃鼓（P3 高潮叠加）
    bgm_ingame_full.wav        四层满配混音（= l0+l1+l2+l3，用于试听 / 简单播放）
  菜单循环：
    bgm_menu_loop.wav          120 BPM，C 大调，16 小节 = 32.0s，无缝循环
  结算：
    bgm_result_win.wav         “撑到收桌”胜利短乐句（约 5.2s）
    bgm_result_fail.wav        “被赶下桌”失败短乐句（约 4.6s，卡通不恐怖）

用法：python gen_bgm.py [ingame|menu|result|all]
"""
import os
import sys
import math
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from synth_core import (SR, TWO_PI, n_samples, note_hz, midi_to_hz, db_to_lin,
                        lin_to_db, noise_band, lp, hp, bp, peak_eq, fade, spectral_shape,
                        add_at, pan_mono, make_ir, convolve_fft,
                        peak_normalize, write_wav, momentary_max, integrated_lufs,
                        true_peak_est)
from instruments import (marimba, glock, pluck, bass_pluck, brass, pad, kick,
                         snare, hat, shaker, woodblock, tambourine, triangle,
                         cymbal, swept_noise)

HERE = os.path.dirname(os.path.abspath(__file__))
BGM_DIR = os.path.normpath(os.path.join(HERE, '..', 'bgm'))

# ---------------------------------------------------------------------------
# 局内曲：160 BPM，4/4，40 小节 = 60.0 秒
# ---------------------------------------------------------------------------
BPM = 160.0
BEAT = 60.0 / BPM          # 0.375s
BAR = 4.0 * BEAT           # 1.5s
N_BARS = 40
TOTAL_S = N_BARS * BAR     # 60.0s
N_TOTAL = n_samples(TOTAL_S)

# 和弦库（MIDI 音高）
CH = {
    'C':  {'strum': [60, 64, 67, 72], 'bass': 36, 'triad': [60, 64, 67], 'hi': [72, 76, 79]},
    'Am': {'strum': [57, 60, 64, 69], 'bass': 45, 'triad': [57, 60, 64], 'hi': [69, 72, 76]},
    'F':  {'strum': [57, 60, 65, 69], 'bass': 41, 'triad': [57, 60, 65], 'hi': [65, 69, 72]},
    'G':  {'strum': [55, 59, 62, 67], 'bass': 43, 'triad': [59, 62, 67], 'hi': [67, 71, 74]},
    'G7': {'strum': [55, 59, 62, 65], 'bass': 43, 'triad': [59, 62, 65], 'hi': [67, 71, 74]},
    'Dm': {'strum': [57, 62, 65, 69], 'bass': 38, 'triad': [57, 62, 65], 'hi': [65, 69, 74]},
    'E7': {'strum': [52, 56, 59, 62], 'bass': 40, 'triad': [56, 59, 62], 'hi': [64, 68, 71]},
}

# 40 小节和弦进行（第 40 小节为收束小节）
CHORDS = (
    ['C', 'C', 'F', 'G', 'C', 'Am', 'Dm', 'G7'] +          # 1-8   A
    ['C', 'C', 'F', 'G', 'C', 'Am', 'Dm', 'G7'] +          # 9-16  A'
    ['F', 'C', 'Dm', 'G7', 'F', 'C', 'Dm', 'G7'] +         # 17-24 B
    ['C', 'C', 'F', 'G', 'C', 'Am', 'Dm', 'G7'] +          # 25-32 A''
    ['F', 'C', 'Dm', 'G7', 'C', 'Am', 'G7'] +              # 33-39 C（高潮）
    ['C']                                                  # 40    收束
)
assert len(CHORDS) == 40


def parse_bar(s):
    """'E5/0.5 G5/0.5 r/1' -> [(pos_beat, dur_beat, note)]，校验合计 4 拍。"""
    out = []
    pos = 0.0
    for tok in s.split():
        name, dur = tok.split('/')
        dur = float(dur)
        if name not in ('r', '-'):
            out.append((pos, dur, name))
        pos += dur
    assert abs(pos - 4.0) < 1e-6, (s, pos)
    return out


# ---------------------------------------------------------------------------
# 主旋律（木琴）：A / A' / B / A'' / C  + 第 40 小节收束
# ---------------------------------------------------------------------------
A_THEME = [
    "E5/0.5 G5/0.5 C6/0.75 B5/0.25 A5/0.5 G5/0.5 E5/1",
    "G5/0.5 A5/0.5 G5/0.5 E5/0.5 D5/0.5 E5/0.5 C5/1",
    "F5/0.5 A5/0.5 C6/0.75 A5/0.25 G5/0.5 F5/0.5 A5/1",
    "G5/0.5 B5/0.5 D6/0.5 B5/0.5 A5/0.5 G5/0.5 F5/0.5 D5/0.5",
    "E5/0.5 G5/0.5 C6/0.75 B5/0.25 A5/0.5 G5/0.5 E5/1",
    "A5/0.5 C6/0.5 E6/0.75 D6/0.25 C6/0.5 A5/0.5 E5/1",
    "F5/0.5 A5/0.5 D6/0.5 C6/0.5 A5/0.5 F5/0.5 G5/0.5 A5/0.5",
    "G5/0.5 B5/0.5 D6/0.5 F6/0.5 E6/0.5 D6/0.5 B5/0.5 G5/0.5",
]
A2_THEME = [
    "E5/0.5 G5/0.5 C6/0.75 B5/0.25 A5/0.5 G5/0.5 E5/1",
    "G5/0.5 A5/0.5 G5/0.5 E5/0.5 D5/0.5 E5/0.5 C5/1",
    "F5/0.5 A5/0.5 C6/0.75 A5/0.25 G5/0.5 F5/0.5 A5/1",
    "G5/0.5 B5/0.5 D6/0.5 B5/0.5 A5/0.5 G5/0.5 F5/0.5 D5/0.5",
    "E5/0.5 G5/0.5 C6/0.75 B5/0.25 A5/0.5 G5/0.5 E5/1",
    "A5/0.5 C6/0.5 E6/0.75 D6/0.25 C6/0.5 A5/0.5 E5/1",
    "F5/0.5 A5/0.5 D6/0.5 C6/0.5 A5/0.5 F5/0.5 G5/0.5 A5/0.5",
    "G5/0.5 B5/0.5 D6/0.5 F6/0.5 E6/0.5 D6/0.5 B5/0.5 D6/0.5",
]
B_THEME = [
    "A5/0.5 C6/0.5 A5/0.5 F5/0.5 G5/0.5 A5/0.5 C6/0.5 A5/0.5",
    "G5/0.5 E5/0.5 G5/0.5 C6/0.5 E6/1 D6/0.5 C6/0.5",
    "D6/0.5 A5/0.5 F5/0.5 A5/0.5 D6/0.5 C6/0.5 A5/0.5 F5/0.5",
    "G5/0.5 B5/0.5 D6/0.5 B5/0.5 G5/0.5 A5/0.5 B5/0.5 D6/0.5",
    "A5/0.5 C6/0.5 A5/0.5 F5/0.5 G5/0.5 A5/0.5 C6/0.5 A5/0.5",
    "G5/0.5 E5/0.5 G5/0.5 C6/0.5 E6/1 D6/0.5 C6/0.5",
    "F5/0.5 A5/0.5 D6/0.5 A5/0.5 F5/0.5 G5/0.5 A5/0.5 C6/0.5",
    "B5/0.5 D6/0.5 G6/1 F6/0.5 D6/0.5 B5/0.5 G5/0.5",
]
C_THEME = [
    "F5/0.5 A5/0.5 C6/0.5 F6/0.5 E6/0.5 C6/0.5 A5/0.5 C6/0.5",
    "E6/0.5 C6/0.5 G5/0.5 C6/0.5 E6/1 D6/0.5 C6/0.5",
    "D6/0.5 A5/0.5 F5/0.5 A5/0.5 D6/0.5 F6/0.5 E6/0.5 D6/0.5",
    "G6/0.5 D6/0.5 B5/0.5 D6/0.5 F6/0.5 E6/0.5 D6/0.5 B5/0.5",
    "C6/0.5 E6/0.5 G6/0.5 E6/0.5 C6/0.5 D6/0.5 E6/0.5 G6/0.5",
    "A6/0.5 E6/0.5 C6/0.5 E6/0.5 A5/0.5 C6/0.5 E6/0.5 A6/0.5",
    "G6/0.5 D6/0.5 B5/0.5 D6/0.5 F6/0.5 D6/0.5 B5/0.5 D6/0.5",
]

MELODY = {}   # bar(1..39) -> [(beat, dur, note)]
for i, s in enumerate(A_THEME):
    MELODY[1 + i] = parse_bar(s)
for i, s in enumerate(A2_THEME):
    MELODY[9 + i] = parse_bar(s)
for i, s in enumerate(B_THEME):
    MELODY[17 + i] = parse_bar(s)
for i, s in enumerate(A_THEME):
    MELODY[25 + i] = parse_bar(s)
for i, s in enumerate(C_THEME):
    MELODY[33 + i] = parse_bar(s)

# 第 40 小节收束（单独写）
ENDING_RUN = [(0.0, 0.25, 'C6'), (0.25, 0.25, 'D6'), (0.5, 0.25, 'E6'), (0.75, 0.25, 'G6'), (1.0, 1.0, 'C7')]
ENDING_CHORD = ['C6', 'E6', 'G6', 'C7']


# ---------------------------------------------------------------------------
# 通用：把单声道素材按声像叠加到立体声缓冲（带循环回绕选项）
# ---------------------------------------------------------------------------

def place(buf, x, t, gain=1.0, pan=0.0, wrap=False):
    if x.ndim == 1:
        x = pan_mono(x, pan)
    if not wrap:
        add_at(buf, x, t, gain)
        return
    n = buf.shape[0]
    s = int(round(t * SR)) % n
    m = len(x)
    first = min(m, n - s)
    buf[s:s + first] += gain * x[:first]
    rest = x[first:]
    while len(rest) > 0:
        k = min(len(rest), n)
        buf[:k] += gain * rest[:k]
        rest = rest[k:]


# ---------------------------------------------------------------------------
# 局内曲各层渲染
# ---------------------------------------------------------------------------

def render_melody(stem, gain=1.0, pan=0.14, glock_gain=0.0, glock_pan=0.34, glock_from_bar=9):
    for bi in range(1, 40):
        t0 = (bi - 1) * BAR
        for beat, dur, name in MELODY[bi]:
            t = t0 + beat * BEAT
            f = note_hz(name)
            ring = max(0.28, dur * BEAT * 1.7)
            m = marimba(f, min(ring, 0.9), vel=0.92, tau=0.185 * (440.0 / f) ** 0.35)
            place(stem, m, t, gain * 0.95, pan)
            if glock_gain > 0 and bi >= glock_from_bar:
                g = glock(f, min(0.8, max(0.3, dur * BEAT * 2.2)), vel=0.8, tau=0.21 * (1760.0 / f) ** 0.4)
                place(stem, g, t, gain * glock_gain, glock_pan)
    # 第 40 小节：16 分上行跑动 + 高音 C7 + C 大调和弦
    t0 = 39 * BAR
    for beat, dur, name in ENDING_RUN:
        f = note_hz(name)
        m = marimba(f, 0.5, vel=0.98, tau=0.16)
        place(stem, m, t0 + beat * BEAT, gain * 1.0, pan)
        place(stem, glock(f, 0.45, vel=0.85, tau=0.18), t0 + beat * BEAT, gain * 0.35, glock_pan)
    for i, name in enumerate(ENDING_CHORD):
        f = note_hz(name)
        m = marimba(f, 0.95, vel=0.9, tau=0.26)
        place(stem, m, t0 + 2.0 * BEAT + i * 0.004, gain * (0.56 - 0.04 * i), pan - 0.12 + 0.08 * i)
        place(stem, glock(f, 0.9, vel=0.9, tau=0.24), t0 + 2.0 * BEAT + i * 0.012, gain * 0.24, glock_pan)
    # 收束高音闪光
    for i, name in enumerate(('G7', 'C8', 'E8')):
        place(stem, glock(note_hz(name), 0.6, vel=0.9, tau=0.18), t0 + (2.0 + 0.08 * i) * BEAT, gain * 0.16, 0.4 - 0.1 * i)
    # 三角铁点缀
    place(stem, triangle(0.9, 4800, 0.4), t0 + 2.0 * BEAT, gain * 0.12, 0.2)


def strum(buf, chord, t, direction, vel, gain, pan=-0.22, put=None):
    strings = CH[chord]['strum']
    order = strings if direction == 'D' else list(reversed(strings[1:]))
    for i, midi in enumerate(order):
        delay = i * (0.010 if direction == 'D' else 0.006)
        f = midi_to_hz(midi)
        note = pluck(f, 0.55 if direction == 'D' else 0.32,
                     vel=vel * (0.94 + 0.06 * ((i * 5) % 3) / 2.0),
                     bright=0.92, tau=0.24 if direction == 'D' else 0.15)
        g = gain * (0.78 if direction == 'D' else 0.55)
        if put is None:
            place(buf, note, t + delay, g, pan + 0.05 * i - 0.04)
        else:
            put(note, t + delay, g, pan + 0.05 * i - 0.04)


def render_comp(stem, gain=1.0, pan=-0.22, from_bar=1, to_bar=39):
    simple = [(0.0, 'D', 0.92), (1.0, 'U', 0.58), (2.0, 'D', 0.86), (3.0, 'U', 0.58)]
    busy = [(0.0, 'D', 0.95), (0.75, 'U', 0.55), (1.5, 'D', 0.8), (2.0, 'U', 0.62), (2.5, 'D', 0.85), (3.25, 'U', 0.55)]
    for bi in range(from_bar, to_bar + 1):
        t0 = (bi - 1) * BAR
        ch = CHORDS[bi - 1]
        pat = simple if bi <= 8 else busy
        for beat, d, v in pat:
            strum(stem, ch, t0 + beat * BEAT, d, v, gain, pan)
    # 第 40 小节：收束和弦（强拨一次 + 高频补拨）
    t0 = 39 * BAR
    strum(stem, 'C', t0 + 2.0 * BEAT, 'D', 0.9, gain * 0.85, pan)
    for i, midi in enumerate([72, 76, 79, 84]):
        note = pluck(midi_to_hz(midi), 0.9, vel=0.8, bright=1.0, tau=0.3)
        place(stem, note, t0 + 2.0 * BEAT + 0.02 + i * 0.014, gain * 0.32, pan + 0.12)


def render_woodblock(stem, gain=1.0):
    for bi in range(1, 40):
        t0 = (bi - 1) * BAR
        place(stem, woodblock(1080, 0.8), t0 + 1.5 * BEAT, gain * 0.55, -0.1)
        place(stem, woodblock(880, 0.7), t0 + 3.5 * BEAT, gain * 0.5, 0.12)
    # 段落起点三角铁
    for bi in (1, 9, 17, 25, 33):
        place(stem, triangle(0.85, 4200, 0.5), (bi - 1) * BAR, gain * 0.35, 0.3)


def render_drums(stem, gain=1.0):
    fills = (8, 16, 24, 32)
    for bi in range(1, 40):
        t0 = (bi - 1) * BAR
        is_fill = bi in fills
        # 底鼓
        kicks = [(0.0, 1.0), (1.5, 0.78), (2.5, 0.72)]
        if bi >= 33:
            kicks.append((3.5, 0.62))
        for beat, v in kicks:
            place(stem, kick(v), t0 + beat * BEAT, gain * 0.85, 0.0)
        # 军鼓（2、4 拍）
        for beat, v in ((1.0, 0.82), (3.0, 0.9)):
            if is_fill and beat == 3.0:
                continue
            place(stem, snare(v, tone=185, tau=0.07, seed=bi * 10 + int(beat * 10)), t0 + beat * BEAT, gain * 0.52, 0.06)
        # 段落末小节加花
        if is_fill:
            for i, (beat, v) in enumerate([(3.0, 0.42), (3.25, 0.58), (3.5, 0.76), (3.75, 1.0)]):
                place(stem, snare(v, tone=192, tau=0.045, seed=bi * 10 + 31 + i), t0 + beat * BEAT, gain * 0.52, 0.06)
        # 踩镲 8 分
        hv = [0.9, 0.5, 0.75, 0.5, 0.9, 0.5, 0.75, 0.55]
        for i in range(8):
            op = is_fill and i == 7
            place(stem, hat(hv[i], open_=op, seed=bi * 20 + i), t0 + i * 0.5 * BEAT, gain * 0.40, -0.3)
        # 沙锤 16 分
        sv = [0.32, 0.7, 0.42, 0.78]
        for i in range(16):
            place(stem, shaker(sv[i % 4], seed=bi * 40 + i), t0 + i * 0.25 * BEAT, gain * 0.30, 0.34)
        # 段落起点轻镲
        if bi in (17, 25, 33):
            place(stem, cymbal(0.9, dur=0.9, tau=0.22, seed=700 + bi), t0, gain * 0.14, 0.15)
    # 第 40 小节收束
    t0 = 39 * BAR
    for beat, v in ((0.0, 0.95), (1.0, 0.8), (2.0, 0.9)):
        place(stem, kick(v), t0 + beat * BEAT, gain * 0.78, 0.0)
    for i, (beat, v) in enumerate([(0.5, 0.35), (0.75, 0.45), (1.5, 0.42), (1.625, 0.52), (1.75, 0.62), (1.875, 0.78)]):
        place(stem, snare(v, tone=190, tau=0.045, seed=800 + i), t0 + beat * BEAT, gain * 0.42, 0.06)
    place(stem, snare(0.9, tone=185, tau=0.09, seed=820), t0 + 2.0 * BEAT, gain * 0.42, 0.06)
    place(stem, cymbal(0.9, dur=0.95, tau=0.35, seed=821), t0 + 2.0 * BEAT, gain * 0.2, 0.12)
    for i in range(8):
        place(stem, hat(0.7, seed=830 + i), t0 + i * 0.5 * BEAT, gain * 0.24, -0.3)


def render_bass(stem, gain=1.0):
    for bi in range(1, 40):
        t0 = (bi - 1) * BAR
        root = CH[CHORDS[bi - 1]]['bass']
        nxt = CH[CHORDS[bi]]['bass'] if bi < 40 else CH['C']['bass']
        fifth = root + 7 if root + 7 <= 57 else root - 5
        octv = root + 12
        appr = nxt - 1
        if appr < 30:
            appr += 12
        if appr == root:
            appr = fifth
        notes = [root, fifth, root, octv, fifth, root, fifth, appr]
        vels = [1.0, 0.72, 0.86, 0.74, 0.82, 0.72, 0.8, 0.74]
        for i, m in enumerate(notes):
            t = t0 + i * 0.5 * BEAT
            b = bass_pluck(midi_to_hz(m), 0.28, vel=vels[i], tau=0.20)
            place(stem, b, t, gain * 0.95, 0.0)
    # 第 40 小节收束：C2 长音
    t0 = 39 * BAR
    place(stem, bass_pluck(note_hz('C2'), 0.6, 1.0, tau=0.3), t0, gain * 0.95, 0.0)
    place(stem, bass_pluck(note_hz('G2'), 0.4, 0.85, tau=0.25), t0 + 1.0 * BEAT, gain * 0.9, 0.0)
    place(stem, bass_pluck(note_hz('C2'), 1.2, 1.0, tau=0.55), t0 + 2.0 * BEAT, gain * 1.0, 0.0)
    place(stem, bass_pluck(note_hz('C3'), 1.0, 0.8, tau=0.4), t0 + 2.0 * BEAT, gain * 0.5, 0.0)


def render_tension(stem, gain=1.0):
    for bi in range(1, 40):
        t0 = (bi - 1) * BAR
        ch = CH[CHORDS[bi - 1]]
        hi = ch['hi']
        triad = ch['triad']
        # 16 分木琴固定音型（左右交替，制造紧迫的“滴答”推进感）
        pat = [hi[0], hi[1], hi[2], hi[1]]
        for i in range(16):
            m = pat[i % 4]
            f = midi_to_hz(m)
            v = 0.62 if i % 4 == 0 else (0.46 if i % 2 == 0 else 0.34)
            note = marimba(f, 0.14, vel=1.0, tau=0.042, bright=0.8)
            place(stem, note, t0 + i * 0.25 * BEAT, gain * 0.17 * v, -0.4 if i % 2 == 0 else 0.4)
        # 铜管切分重音
        stab_beats = [1.5, 3.5] if bi < 33 else [0.5, 1.5, 2.5, 3.5]
        for beat in stab_beats:
            for m in triad:
                b = brass(midi_to_hz(m), 0.14, vel=1.0, attack=0.012, release=0.05, bright=0.9)
                place(stem, b, t0 + beat * BEAT, gain * 0.105, 0.2)
        # 铃鼓反拍
        for beat in (0.5, 1.5, 2.5, 3.5):
            place(stem, tambourine(0.85, seed=bi * 7 + int(beat * 2)), t0 + beat * BEAT, gain * 0.15, 0.32)
    # 段落起点的钟琴闪光
    for bi in (9, 17, 25, 33):
        t0 = (bi - 1) * BAR
        hi = CH[CHORDS[bi - 1]]['hi']
        for i, m in enumerate([hi[0] + 12, hi[1] + 12, hi[2] + 12, hi[0] + 24]):
            place(stem, glock(midi_to_hz(m), 0.5, vel=0.85, tau=0.18), t0 + i * 0.06, gain * 0.22, 0.35)
    # 第 40 小节收束：铜管长和弦 + 钟琴跑动 + 铃鼓滚奏 + 三角铁
    t0 = 39 * BAR
    for i, name in enumerate(('C7', 'D7', 'E7', 'G7', 'C8')):
        place(stem, glock(note_hz(name), 0.5, vel=0.9, tau=0.18), t0 + i * 0.25 * BEAT, gain * 0.28, 0.3 - 0.1 * i)
    for i, m in enumerate([60, 64, 67, 72, 76]):
        b = brass(midi_to_hz(m), 0.95, vel=0.9, attack=0.02, release=0.25, vib=0.08, bright=1.0)
        place(stem, b, t0 + 2.0 * BEAT, gain * 0.075, -0.2 + 0.1 * i)
    for i in range(8):
        place(stem, tambourine(0.4 + 0.07 * i, seed=900 + i, tau=0.05), t0 + (1.5 + i * 0.0625) * BEAT, gain * 0.16, 0.32)
    place(stem, tambourine(1.0, seed=920, tau=0.12), t0 + 2.0 * BEAT, gain * 0.2, 0.32)
    place(stem, triangle(0.9, 4600, 0.5), t0 + 2.0 * BEAT, gain * 0.2, 0.15)


def _presence(x, fc, gain_db, width_oct=1.0):
    """对数频率上的高斯形提亮（零相位）。"""
    g = db_to_lin(gain_db) - 1.0
    def fn(f):
        lf = np.log2(np.maximum(f, 1.0) / fc)
        return 1.0 + g * np.exp(-0.5 * (lf / width_oct) ** 2)
    return spectral_shape(x, fn)


def _reverb_stereo(x, wet=0.12, decay=4.5, dur=1.1, seed=101):
    irL = make_ir(dur, decay, 6000.0, predelay=0.012, seed=seed)
    irR = make_ir(dur, decay, 6000.0, predelay=0.015, seed=seed + 1)
    n = len(x)
    out = np.zeros_like(x)
    for c, ir in ((0, irL), (1, irR)):
        w = convolve_fft(x[:, c], ir, circular=False)[:n]
        out[:, c] = x[:, c] + wet * w
    return out


def render_ingame(out_dir=BGM_DIR):
    print('渲染局内 BGM（160 BPM，40 小节，60.0s）...')
    stems = {
        'l0_base': np.zeros((N_TOTAL, 2)),
        'l1_drums': np.zeros((N_TOTAL, 2)),
        'l2_bass': np.zeros((N_TOTAL, 2)),
        'l3_tension': np.zeros((N_TOTAL, 2)),
    }
    render_melody(stems['l0_base'], gain=1.0, glock_gain=0.46, glock_from_bar=9)
    render_comp(stems['l0_base'], gain=0.50)
    render_woodblock(stems['l0_base'], gain=0.95)
    render_drums(stems['l1_drums'], gain=3.0)
    render_bass(stems['l2_bass'], gain=1.12)
    render_tension(stems['l3_tension'], gain=2.2)
    # 音色提亮：让手机小喇叭也能听清旋律与打击乐
    stems['l0_base'] = _presence(stems['l0_base'], 2600.0, 3.0, 1.0)
    stems['l1_drums'] = _presence(stems['l1_drums'], 5500.0, 2.5, 1.2)
    stems['l3_tension'] = _presence(stems['l3_tension'], 3800.0, 2.0, 1.0)

    # 分轨混响
    wets = {'l0_base': 0.13, 'l1_drums': 0.045, 'l2_bass': 0.025, 'l3_tension': 0.09}
    for k in stems:
        stems[k] = _reverb_stereo(stems[k], wet=wets[k], decay=4.2, dur=1.0, seed=101)
        # 结尾收尾淡出（最后 90ms），保证 60.0s 处归零
        stems[k] = fade(stems[k], 0.002, 0.09)

    # 总线增益：满配混音目标 积分响度 -17.0 LUFS，峰值 ≤ -1.5 dBFS
    full = sum(stems.values())
    lufs = integrated_lufs(full)
    pk = lin_to_db(true_peak_est(full))
    gain = db_to_lin(-17.0 - lufs)
    if pk + lin_to_db(gain) > -1.5:
        gain = db_to_lin(-1.5 - pk)
    print(f'  原始满配：积分 {lufs:.2f} LUFS，峰值 {pk:.2f} dBFS -> 增益 {lin_to_db(gain):+.2f} dB')
    for k in stems:
        stems[k] *= gain
    full = sum(stems.values())

    # 检查：峰值上限保护（软限幅，仅对极少数尖峰）
    def soft_guard(y, ceil_db=-1.0):
        c = db_to_lin(ceil_db)
        a = np.abs(y)
        over = a > c * 0.85
        if not np.any(over):
            return y
        z = y.copy()
        thr = c * 0.85
        z[over] = np.sign(y[over]) * (thr + (c - thr) * np.tanh((a[over] - thr) / (c - thr)))
        return z

    for k in stems:
        stems[k] = soft_guard(stems[k], -1.2)
    full = sum(stems.values())

    os.makedirs(out_dir, exist_ok=True)
    for k, y in stems.items():
        path = os.path.join(out_dir, f'bgm_ingame_{k}.wav')
        write_wav(path, y, bits=16)
        print(f'  {os.path.basename(path):28s} {len(y)/SR:.3f}s  peak {lin_to_db(true_peak_est(y)):6.2f} dBFS  int {integrated_lufs(y):6.2f} LUFS  mom {momentary_max(y):6.2f}')
    path = os.path.join(out_dir, 'bgm_ingame_full.wav')
    write_wav(path, full, bits=16)
    print(f'  {os.path.basename(path):28s} {len(full)/SR:.3f}s  peak {lin_to_db(true_peak_est(full)):6.2f} dBFS  int {integrated_lufs(full):6.2f} LUFS  mom {momentary_max(full):6.2f}')
    return stems, full


# ---------------------------------------------------------------------------
# 菜单循环曲：120 BPM，C 大调，16 小节 = 32.0s，无缝循环
# ---------------------------------------------------------------------------
M_BPM = 120.0
M_BEAT = 60.0 / M_BPM      # 0.5s
M_BAR = 4.0 * M_BEAT       # 2.0s
M_BARS = 16
M_TOTAL = M_BARS * M_BAR   # 32.0s
M_N = n_samples(M_TOTAL)

M_CHORDS = ['C', 'Am', 'F', 'G', 'C', 'Am', 'Dm', 'G7',
            'F', 'C', 'Dm', 'G7', 'C', 'Am', 'F', 'G7']
M_MELODY = [
    "E5/0.5 G5/0.5 C6/1 A5/0.5 G5/0.5 E5/1",
    "A5/0.5 C6/0.5 E6/1 D6/0.5 C6/0.5 A5/1",
    "F5/0.5 A5/0.5 C6/1 A5/0.5 G5/0.5 F5/1",
    "G5/0.5 B5/0.5 D6/1 B5/0.5 A5/0.5 G5/1",
    "E5/0.5 G5/0.5 C6/1 E6/0.5 D6/0.5 C6/1",
    "A5/0.5 C6/0.5 E6/0.5 D6/0.5 C6/0.5 A5/0.5 E5/1",
    "F5/0.5 A5/0.5 D6/0.5 C6/0.5 A5/0.5 F5/0.5 G5/0.5 A5/0.5",
    "G5/0.5 B5/0.5 D6/0.5 F6/0.5 E6/0.5 D6/0.5 B5/0.5 G5/0.5",
    "A5/1 C6/0.5 A5/0.5 F5/1 G5/0.5 A5/0.5",
    "G5/1 E5/0.5 G5/0.5 C6/1 E6/0.5 D6/0.5",
    "F5/0.5 A5/0.5 D6/1 C6/0.5 A5/0.5 F5/1",
    "G5/0.5 B5/0.5 D6/0.5 F6/0.5 E6/1 D6/0.5 B5/0.5",
    "E5/0.5 G5/0.5 C6/1 E6/0.5 G6/0.5 E6/0.5 C6/0.5",
    "A5/0.5 C6/0.5 E6/1 C6/0.5 A5/0.5 E5/1",
    "F5/0.5 A5/0.5 C6/0.5 A5/0.5 G5/0.5 B5/0.5 D6/0.5 F6/0.5",
    "E6/0.5 D6/0.5 C6/1.5 G5/0.5 E5/1",
]


def render_menu(out_dir=BGM_DIR):
    print('渲染菜单循环 BGM（120 BPM，16 小节，32.0s，无缝循环）...')
    buf = np.zeros((M_N, 2))

    def put(x, t, gain=1.0, pan=0.0):
        place(buf, x, t, gain, pan, wrap=True)

    for bi in range(1, M_BARS + 1):
        t0 = (bi - 1) * M_BAR
        ch = M_CHORDS[bi - 1]
        # 主旋律
        for beat, dur, name in parse_bar(M_MELODY[bi - 1]):
            f = note_hz(name)
            ring = max(0.35, dur * M_BEAT * 1.8)
            put(marimba(f, min(ring, 1.0), vel=0.88, tau=0.22 * (440.0 / f) ** 0.35), t0 + beat * M_BEAT, 0.95, 0.12)
            if bi >= 5:
                put(glock(f, min(0.9, max(0.35, dur * M_BEAT * 2.4)), vel=0.7, tau=0.25 * (1760.0 / f) ** 0.4),
                    t0 + beat * M_BEAT, 0.26, 0.32)
        # 拨弦伴奏：每拍一下（D U D U），第 15 小节后半换 G7（全部走回绕写入）
        put_strum = lambda note, tt, g, p: put(note, tt, g, p)
        if bi == 15:
            for beat, d, v in [(0.0, 'D', 0.82), (1.0, 'U', 0.5), (1.5, 'D', 0.62)]:
                strum(buf, 'F', t0 + beat * M_BEAT, d, v, 0.55, -0.22, put=put_strum)
            for beat, d, v in [(2.0, 'D', 0.82), (3.0, 'U', 0.52), (3.5, 'D', 0.6)]:
                strum(buf, 'G7', t0 + beat * M_BEAT, d, v, 0.55, -0.22, put=put_strum)
        else:
            for beat, d, v in [(0.0, 'D', 0.84), (1.0, 'U', 0.52), (2.0, 'D', 0.8), (3.0, 'U', 0.52)]:
                strum(buf, ch, t0 + beat * M_BEAT, d, v, 0.55, -0.22, put=put_strum)
        # 低音：根音 + 五度
        root = CH[ch]['bass']
        fifth = root + 7 if root + 7 <= 57 else root - 5
        put(bass_pluck(midi_to_hz(root), 0.75, 0.95, tau=0.32), t0, 0.72, 0.0)
        put(bass_pluck(midi_to_hz(fifth), 0.6, 0.8, tau=0.26), t0 + 2.0 * M_BEAT, 0.68, 0.0)
        if bi == 15:
            put(bass_pluck(midi_to_hz(CH['G7']['bass']), 0.6, 0.85, tau=0.26), t0 + 2.0 * M_BEAT, 0.72, 0.0)
        # 轻打击：木鱼反拍 + 沙锤 8 分 + 软底鼓
        put(woodblock(1080, 0.7), t0 + 1.5 * M_BEAT, 0.24, -0.12)
        put(woodblock(880, 0.62), t0 + 3.5 * M_BEAT, 0.22, 0.14)
        for i in range(8):
            put(shaker(0.85 if i % 2 == 0 else 0.5, seed=1000 + bi * 10 + i), t0 + i * 0.5 * M_BEAT, 0.085, 0.3)
        put(kick(0.8, f_start=110, f_end=48, tau=0.1), t0, 0.34, 0.0)
        put(kick(0.65, f_start=110, f_end=48, tau=0.1), t0 + 2.0 * M_BEAT, 0.30, 0.0)
        # 段落起点三角铁
        if bi in (1, 9):
            put(triangle(0.85, 4200, 0.6), t0, 0.16, 0.28)

    # 立体声循环混响
    irL = make_ir(1.2, 3.8, 5500.0, predelay=0.012, seed=201)
    irR = make_ir(1.2, 3.8, 5500.0, predelay=0.015, seed=202)
    wet = 0.16
    out = np.zeros_like(buf)
    for c, ir in ((0, irL), (1, irR)):
        w = convolve_fft(buf[:, c], ir, circular=True)
        out[:, c] = buf[:, c] + wet * w

    # 响度：目标 -19 LUFS，峰值 ≤ -3 dBFS
    lufs = integrated_lufs(out)
    pk = lin_to_db(true_peak_est(out))
    g = db_to_lin(-19.0 - lufs)
    if pk + lin_to_db(g) > -3.0:
        g = db_to_lin(-3.0 - pk)
    out *= g
    print(f'  原始 {lufs:.2f} LUFS / {pk:.2f} dBFS -> 增益 {lin_to_db(g):+.2f} dB')
    os.makedirs(out_dir, exist_ok=True)
    path = os.path.join(out_dir, 'bgm_menu_loop.wav')
    write_wav(path, out, bits=16)
    print(f'  {os.path.basename(path):28s} {len(out)/SR:.3f}s  peak {lin_to_db(true_peak_est(out)):6.2f} dBFS  int {integrated_lufs(out):6.2f} LUFS')
    return out


# ---------------------------------------------------------------------------
# 结算短乐句
# ---------------------------------------------------------------------------

def _hit_chord(buf, midis, t, dur, gain=1.0, pan=0.0, brass_gain=0.7, marimba_gain=0.6,
               glock_gain=0.0, vib=0.0, bright=1.0):
    for i, m in enumerate(midis):
        f = midi_to_hz(m)
        if brass_gain > 0:
            b = brass(f, dur, vel=1.0, attack=0.018, release=min(0.25, dur * 0.5), vib=vib, bright=bright)
            place(buf, b, t, gain * brass_gain, pan - 0.18 + 0.09 * i)
        if marimba_gain > 0:
            place(buf, marimba(f * 2.0, min(dur + 0.3, 1.0), vel=1.0, tau=0.22), t, gain * marimba_gain, pan + 0.12 - 0.05 * i)
        if glock_gain > 0:
            place(buf, glock(f * 4.0, min(dur + 0.4, 1.0), vel=0.95, tau=0.25), t, gain * glock_gain, pan + 0.3)


def render_result_win(out_dir=BGM_DIR):
    print('渲染胜利短乐句 bgm_result_win（约 5.2s）...')
    dur = 5.2
    buf = np.zeros((n_samples(dur), 2))
    # 0.00-0.40 上行跑动
    for i, name in enumerate(('C5', 'E5', 'G5', 'C6', 'E6', 'G6')):
        t = 0.0 + i * 0.062
        f = note_hz(name)
        place(buf, marimba(f, 0.6, vel=0.95, tau=0.16), t, 0.85, 0.15 - 0.05 * i)
        place(buf, glock(f, 0.5, vel=0.8, tau=0.16), t, 0.3, 0.32)
    # 0.42 “ta”
    t1 = 0.42
    _hit_chord(buf, [60, 64, 67, 72], t1, 0.20, gain=0.75, pan=0.0, brass_gain=0.8, marimba_gain=0.7, glock_gain=0.0, bright=1.05)
    place(buf, bass_pluck(note_hz('C2'), 0.4, 1.0, tau=0.2), t1, 0.85, 0.0)
    place(buf, kick(1.0), t1, 0.7, 0.0)
    place(buf, snare(0.8, tone=190, tau=0.05, seed=1101), t1, 0.35, 0.05)
    # 0.68 “da”（长）
    t2 = 0.68
    _hit_chord(buf, [60, 64, 67, 72, 76, 79], t2, 0.65, gain=0.85, pan=0.0, brass_gain=0.8, marimba_gain=0.75, glock_gain=0.42, vib=0.08, bright=1.1)
    place(buf, bass_pluck(note_hz('C2'), 0.7, 1.0, tau=0.3), t2, 0.9, 0.0)
    place(buf, kick(1.0), t2, 0.75, 0.0)
    place(buf, snare(1.0, tone=185, tau=0.07, seed=1102), t2, 0.45, 0.05)
    place(buf, cymbal(1.0, dur=1.6, tau=0.4, seed=1103), t2, 0.36, 0.1)
    place(buf, pad([note_hz('C5'), note_hz('E5'), note_hz('G5'), note_hz('C6')], 1.5, 1.0, attack=0.02, release=0.6), t2, 0.34, 0.0)
    # 1.45-2.75 木琴小乐句（F → G → C 的属准备）
    melody = [(1.45, 0.16, 'G5'), (1.61, 0.16, 'A5'), (1.77, 0.16, 'C6'), (1.93, 0.36, 'A5'),
              (2.35, 0.16, 'G5'), (2.51, 0.16, 'B5'), (2.67, 0.16, 'D6'), (2.83, 0.34, 'G6')]
    for t, d, name in melody:
        f = note_hz(name)
        place(buf, marimba(f, 0.6, vel=0.95, tau=0.17), t, 0.85, 0.15)
        place(buf, glock(f, 0.5, vel=0.8, tau=0.16), t, 0.28, 0.32)
    # 伴奏：F（1.45）、G（2.35）
    for t, ch in ((1.45, 'F'), (2.35, 'G')):
        for beat, d, v in ((0.0, 'D', 0.75), (0.45, 'U', 0.5), (0.8, 'D', 0.7)):
            strum(buf, ch, t + beat, d, v, 0.5, -0.22)
        place(buf, bass_pluck(midi_to_hz(CH[ch]['bass']), 0.6, 0.9, tau=0.25), t, 0.8, 0.0)
        place(buf, kick(0.85), t, 0.55, 0.0)
    # 3.15 终句 "ta-da"
    t3 = 3.15
    place(buf, marimba(note_hz('E6'), 0.4, vel=0.95, tau=0.14), t3 - 0.16, 0.8, 0.15)
    place(buf, marimba(note_hz('G6'), 0.5, vel=0.98, tau=0.16), t3 - 0.08, 0.85, 0.15)
    _hit_chord(buf, [60, 64, 67, 72, 76, 79, 84], t3, 1.25, gain=0.9, pan=0.0, brass_gain=0.85, marimba_gain=0.7, glock_gain=0.45, vib=0.1, bright=1.1)
    place(buf, bass_pluck(note_hz('C2'), 1.4, 1.0, tau=0.6), t3, 0.95, 0.0)
    place(buf, bass_pluck(note_hz('C3'), 1.0, 0.8, tau=0.4), t3, 0.45, 0.0)
    place(buf, kick(1.0), t3, 0.8, 0.0)
    place(buf, snare(1.0, tone=185, tau=0.07, seed=1104), t3, 0.45, 0.05)
    place(buf, cymbal(1.0, dur=1.9, tau=0.45, seed=1105), t3, 0.4, 0.1)
    place(buf, pad([note_hz('C4'), note_hz('G4'), note_hz('C5'), note_hz('E5'), note_hz('G5')], 1.7, 1.0, attack=0.03, release=0.7), t3, 0.42, 0.0)
    for i, name in enumerate(('C7', 'E7', 'G7', 'C8', 'E8', 'G8')):
        place(buf, glock(note_hz(name), 0.8, vel=0.9, tau=0.22), t3 + 0.02 + i * 0.055, 0.34, 0.35 - 0.06 * i)
    # 4.5s 后小闪光
    for i, name in enumerate(('G7', 'C8', 'E8')):
        place(buf, glock(note_hz(name), 0.6, vel=0.8, tau=0.2), 4.55 + i * 0.07, 0.18, 0.3)

    out = _reverb_stereo(buf, wet=0.16, decay=3.5, dur=1.2, seed=301)
    out = fade(out, 0.002, 0.25)
    lufs = integrated_lufs(out)
    pk = lin_to_db(true_peak_est(out))
    g = db_to_lin(-16.0 - lufs)
    if pk + lin_to_db(g) > -1.5:
        g = db_to_lin(-1.5 - pk)
    out *= g
    print(f'  原始 {lufs:.2f} LUFS / {pk:.2f} dBFS -> 增益 {lin_to_db(g):+.2f} dB')
    os.makedirs(out_dir, exist_ok=True)
    path = os.path.join(out_dir, 'bgm_result_win.wav')
    write_wav(path, out, bits=16)
    print(f'  {os.path.basename(path):28s} {len(out)/SR:.3f}s  peak {lin_to_db(true_peak_est(out)):6.2f} dBFS  int {integrated_lufs(out):6.2f} LUFS')
    return out


def render_result_fail(out_dir=BGM_DIR):
    print('渲染失败短乐句 bgm_result_fail（约 4.6s，卡通小伤感）...')
    dur = 4.6
    buf = np.zeros((n_samples(dur), 2))
    # 和弦进行：Am(0) F(1.1) Dm(2.2) E7(3.05) Am(3.75 收尾)
    chords = [(0.0, 'Am'), (1.1, 'F'), (2.2, 'Dm'), (3.05, 'E7'), (3.75, 'Am')]
    for t, ch in chords:
        strings = CH[ch]['strum']
        for i, midi in enumerate(strings):
            place(buf, pluck(midi_to_hz(midi), 1.3, vel=0.75, bright=0.8, tau=0.55), t + i * 0.018, 0.5, -0.22 + 0.06 * i)
        place(buf, bass_pluck(midi_to_hz(CH[ch]['bass']), 1.0, 0.85, tau=0.5), t, 0.7, 0.0)
        place(buf, pad([midi_to_hz(m) for m in CH[ch]['triad']], 1.2, 1.0, attack=0.08, release=0.5), t, 0.22, 0.0)
    melody = [(0.0, 0.3, 'A4'), (0.3, 0.3, 'C5'), (0.6, 0.45, 'E5'),
              (1.1, 0.3, 'D5'), (1.4, 0.3, 'C5'), (1.7, 0.42, 'A4'),
              (2.2, 0.3, 'F4'), (2.5, 0.3, 'A4'), (2.8, 0.3, 'D5'),
              (3.05, 0.3, 'B4'), (3.35, 0.34, 'G#4'), (3.75, 0.85, 'A4')]
    for t, d, name in melody:
        f = note_hz(name)
        place(buf, marimba(f, d + 0.35, vel=0.85, tau=0.24), t, 0.82, 0.14)
        place(buf, glock(f * 2, 0.5, vel=0.7, tau=0.2), t, 0.18, 0.3)
    # 收尾 Am 和弦钟琴 + 软底鼓
    for i, name in enumerate(('A4', 'C5', 'E5', 'A5')):
        place(buf, glock(note_hz(name), 0.9, vel=0.8, tau=0.3), 3.75 + i * 0.05, 0.26, 0.25)
    place(buf, kick(0.7, f_start=100, f_end=45, tau=0.14), 0.0, 0.4, 0.0)
    place(buf, kick(0.6, f_start=100, f_end=45, tau=0.14), 1.1, 0.32, 0.0)
    place(buf, kick(0.6, f_start=100, f_end=45, tau=0.14), 2.2, 0.32, 0.0)
    place(buf, kick(0.8, f_start=100, f_end=45, tau=0.16), 3.75, 0.42, 0.0)
    # 轻微沙锤
    for i in range(8):
        place(buf, shaker(0.6, seed=1200 + i), i * 0.5, 0.05, 0.3)

    out = _reverb_stereo(buf, wet=0.2, decay=3.2, dur=1.3, seed=401)
    out = fade(out, 0.002, 0.3)
    lufs = integrated_lufs(out)
    pk = lin_to_db(true_peak_est(out))
    g = db_to_lin(-18.0 - lufs)
    if pk + lin_to_db(g) > -2.0:
        g = db_to_lin(-2.0 - pk)
    out *= g
    print(f'  原始 {lufs:.2f} LUFS / {pk:.2f} dBFS -> 增益 {lin_to_db(g):+.2f} dB')
    os.makedirs(out_dir, exist_ok=True)
    path = os.path.join(out_dir, 'bgm_result_fail.wav')
    write_wav(path, out, bits=16)
    print(f'  {os.path.basename(path):28s} {len(out)/SR:.3f}s  peak {lin_to_db(true_peak_est(out)):6.2f} dBFS  int {integrated_lufs(out):6.2f} LUFS')
    return out


def render_all(out_dir=BGM_DIR):
    os.makedirs(out_dir, exist_ok=True)
    render_ingame(out_dir)
    render_menu(out_dir)
    render_result_win(out_dir)
    render_result_fail(out_dir)


if __name__ == '__main__':
    what = sys.argv[1] if len(sys.argv) > 1 else 'all'
    if what == 'ingame':
        render_ingame()
    elif what == 'menu':
        render_menu()
    elif what == 'result':
        render_result_win()
        render_result_fail()
    else:
        render_all()
