# -*- coding: utf-8 -*-
"""
gen_sfx.py — 《一口求生》全部音效（SFX）合成脚本

用法：
    python gen_sfx.py            # 生成全部 SFX 到 ../sfx/*.wav
    python gen_sfx.py eat_crumb  # 只生成指定 id

每个音效的最终峰值由 REGISTRY 中的 peak_db 统一归一化（48kHz / 16-bit 单声道 WAV）。
"""
import os
import sys
import math
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from synth_core import (SR, TWO_PI, n_samples, note_hz, midi_to_hz, db_to_lin,
                        sine, noise_band, white, lp, hp, bp, peak_eq, fade,
                        env_exp, env_ar, add_at, peak_normalize, write_wav,
                        momentary_max, lin_to_db, true_peak_est)
from instruments import (marimba, glock, pluck, bass_pluck, brass, pad, kick,
                         snare, hat, shaker, woodblock, tambourine, triangle,
                         cymbal, swept_noise, bird_chirp, thump)

HERE = os.path.dirname(os.path.abspath(__file__))
SFX_DIR = os.path.normpath(os.path.join(HERE, '..', 'sfx'))


def _t(dur):
    return np.arange(n_samples(dur)) / SR


def _buf(dur):
    return np.zeros(n_samples(dur), dtype=np.float64)


def _finish(y, fin=0.002, fout=0.012):
    return fade(y, fin, fout)


# ===========================================================================
# 一、攻击预警（核心：快慢必须一耳朵分开）
# ===========================================================================

def make_slow_windup(dur):
    """慢刀起手：低沉持续“嗡——”，音高随内圈收缩上升，尾音带风压。"""
    n = n_samples(dur)
    t = np.arange(n) / SR
    u = t / dur
    f0 = 98.0 * (147.0 / 98.0) ** (u ** 1.2)          # G2 → D3
    fc = 260.0 * (1500.0 / 260.0) ** (u ** 1.3)       # 低通逐渐打开
    base_ph = TWO_PI * np.cumsum(f0) / SR

    def voice(freq_arr, n_h):
        ph = TWO_PI * np.cumsum(freq_arr) / SR
        acc = np.zeros(n)
        for h in range(1, n_h + 1):
            fh = freq_arr * h
            g = 1.0 / np.sqrt(1.0 + (fh / fc) ** 4)
            acc += (1.0 / h) * g * np.sin(h * ph + 0.3 * h)
        return acc * (2.0 / math.pi)

    y = voice(f0, 16) + 0.55 * voice(f0 * 1.006, 10)
    sub = 0.42 * np.sin(0.5 * base_ph)
    # 逐渐加快的颤音（紧张感）
    trem_rate = 6.0 + 7.0 * u
    trem = 0.82 + 0.18 * np.sin(TWO_PI * np.cumsum(trem_rate) / SR)
    # 风压：随内圈收缩增强的带通噪声
    wind = noise_band(n, 220, 1000, seed=11) * (0.04 + 0.40 * u ** 2.2) * trem
    hiss = noise_band(n, 1800, 4800, seed=12) * (0.015 + 0.10 * u ** 3)
    y = (y + sub) * trem * 0.5 + wind * 0.95 + hiss * 0.5
    env = np.minimum(1.0, t / 0.030) * np.minimum(1.0, (dur - t) / 0.030)
    env *= (0.55 + 0.45 * u ** 0.6)
    return y * env


def make_slow_windup_p0():
    return make_slow_windup(1.40)


def make_slow_windup_p1():
    return make_slow_windup(1.30)


def make_slow_windup_p2():
    return make_slow_windup(1.20)


def make_slow_windup_p3():
    return make_slow_windup(1.10)


def make_fast_windup():
    """快刀起手：短促高频金属“叮！”（约 0.08s 主体 + 短尾）。"""
    dur = 0.16
    n = n_samples(dur)
    t = np.arange(n) / SR
    f0 = 2093.0  # C7
    y = np.zeros(n)
    partials = [(1.0, 1.0, 0.060), (2.0, 0.34, 0.046), (2.76, 0.32, 0.034),
                (4.07, 0.14, 0.022), (5.40, 0.07, 0.014)]
    for ratio, amp, tau in partials:
        f = f0 * ratio
        if f > 0.45 * SR:
            continue
        y += amp * np.sin(TWO_PI * f * t + 0.3 * ratio) * np.exp(-t / tau)
    # 低八度垫一点厚度，小喇叭也能听清
    y += 0.5 * np.sin(TWO_PI * 1046.5 * t) * np.exp(-t / 0.070)
    # 叉尖闪光的高频“嘶”
    sh = swept_noise(0.07, 2400, 5600, bw=2600, env_power=1.2, peak_pos=0.2, seed=41)
    add_at(y, sh, 0.0, 0.20)
    # 敲击瞬态
    cn = n_samples(0.003)
    y[:cn] += 0.35 * noise_band(cn, 3500, 9000, seed=42) * np.linspace(1, 0, cn)
    y[:n_samples(0.0006)] *= np.linspace(0, 1, n_samples(0.0006))
    return _finish(y, 0.0, 0.02)


def make_slow_swing():
    """慢刀挥击：菜刀劈下的沉重风声（落刀前 ~0.1s 播放）。"""
    dur = 0.26
    y = _buf(dur)
    add_at(y, swept_noise(0.26, 300, 180, bw=420, env_power=1.6, peak_pos=0.62, seed=31, f_mid=880), 0, 1.0)
    add_at(y, swept_noise(0.26, 110, 85, bw=220, env_power=1.5, peak_pos=0.6, seed=32), 0, 0.55)
    add_at(y, thump(75, 55, tau=0.06, dur=0.2), 0.09, 0.35)
    return _finish(y, 0.004, 0.02)


def make_fast_swing():
    """快刀挥击：餐叉刺出的尖锐“唰”+ 金属寒光。"""
    dur = 0.12
    y = _buf(dur)
    add_at(y, swept_noise(0.12, 1600, 3000, bw=1500, env_power=1.8, peak_pos=0.35, seed=33, f_mid=5200), 0, 1.0)
    n = n_samples(0.1)
    t = np.arange(n) / SR
    ring = (np.sin(TWO_PI * 3300 * t) * 0.3 + np.sin(TWO_PI * 4700 * t) * 0.15) * np.exp(-t / 0.025)
    add_at(y, ring, 0.015, 0.35)
    return _finish(y, 0.002, 0.015)


def make_dual_windup():
    """双刀合击起手：低频上升嗡鸣 + 高频金属闪 + 渐强鼓点（0.95s）。"""
    dur = 0.95
    n = n_samples(dur)
    t = np.arange(n) / SR
    u = t / dur
    f0 = 90.0 * (160.0 / 90.0) ** (u ** 1.15)
    ph = TWO_PI * np.cumsum(f0) / SR
    fc = 300.0 * (1700.0 / 300.0) ** (u ** 1.2)
    y = np.zeros(n)
    for h in range(1, 15):
        g = 1.0 / np.sqrt(1.0 + (h * f0 / fc) ** 4)
        y += (1.0 / h) * g * np.sin(h * ph + 0.2 * h)
    y *= (2.0 / math.pi) * 0.55
    y += 0.3 * np.sin(0.5 * ph)
    trem = 0.8 + 0.2 * np.sin(TWO_PI * np.cumsum(7 + 9 * u) / SR)
    wind = noise_band(n, 250, 1300, seed=51) * (0.08 + 0.42 * u ** 2.0) * trem
    y = y * trem * 0.55 + wind * 0.8
    # 开头一次高频金属“叮”作为合击信号；第二声“叮”由程序在 +0.40s 单独播 fast_windup 完成
    add_at(y, make_fast_windup()[:n_samples(0.14)], 0.0, 0.55)
    # 渐强小鼓滚奏
    roll = _buf(dur)
    k = 0
    tt = 0.05
    while tt < dur - 0.04:
        add_at(roll, snare(0.5, tone=170, tau=0.03, seed=60 + k), tt, 0.15 + 0.5 * (tt / dur) ** 1.5)
        tt += 0.055
        k += 1
    y += roll * 0.9
    env = np.minimum(1.0, t / 0.02) * np.minimum(1.0, (dur - t) / 0.03)
    return y * env


def make_dual_clash():
    """双刀合击落刀重音：重“咚”+ 金属“锵”+ 高频钟琴重音。"""
    dur = 0.6
    y = _buf(dur)
    add_at(y, make_slow_impact_miss(), 0.0, 0.9)
    add_at(y, make_fast_impact_miss(), 0.02, 0.8)
    # 金属锵
    n = n_samples(0.5)
    t = np.arange(n) / SR
    clash = np.zeros(n)
    for f, a, tau in ((780, 0.5, 0.16), (1310, 0.35, 0.12), (2110, 0.25, 0.09), (3330, 0.12, 0.06)):
        clash += a * np.sin(TWO_PI * f * t + f) * np.exp(-t / tau)
    clash += 0.5 * noise_band(n, 2500, 8000, seed=55) * np.exp(-t / 0.03)
    add_at(y, clash, 0.0, 0.5)
    add_at(y, glock(note_hz('C7'), 0.5, 1.0), 0.0, 0.45)
    return _finish(y, 0.0, 0.03)


# ===========================================================================
# 二、落空 / 命中
# ===========================================================================

def make_slow_impact_miss():
    """慢刀落空：沉重“咚”+ 木桌回响 + 轻微灰尘/震颤（不命中）。"""
    dur = 0.68
    n = n_samples(dur)
    t = np.arange(n) / SR
    y = np.zeros(n)
    # 低频冲击
    add_at(y, thump(115, 42, tau=0.18, sweep_tau=0.03, dur=0.6), 0.0, 1.0)
    # 木桌敲击
    knock = noise_band(n, 180, 1100, seed=61) * np.exp(-t / 0.022) * 0.85
    knock += 0.45 * np.sin(TWO_PI * 186 * t) * np.exp(-t / 0.065)
    knock += 0.22 * np.sin(TWO_PI * 342 * t) * np.exp(-t / 0.035)
    y += knock
    # 桌面共振余韵
    res = (0.22 * np.sin(TWO_PI * 116 * t) + 0.10 * np.sin(TWO_PI * 238 * t + 0.5)) * np.exp(-t / 0.22)
    y += res
    # 灰尘 / 木屑细碎声
    rat = noise_band(n, 1600, 4200, seed=62) * np.exp(-np.maximum(t - 0.05, 0) / 0.09) * (t > 0.045)
    y += 0.07 * rat
    y[:n_samples(0.0008)] *= np.linspace(0, 1, n_samples(0.0008))
    return _finish(y, 0.0, 0.04)


def make_fast_impact_miss():
    """快刀落空：短促“笃”+ 金属叉余音 + 小木尘。"""
    dur = 0.34
    n = n_samples(dur)
    t = np.arange(n) / SR
    y = np.zeros(n)
    # 木面“笃”
    f = 330.0 + 120.0 * np.exp(-t / 0.012)
    y += np.sin(TWO_PI * np.cumsum(f) / SR) * np.exp(-t / 0.026)
    y += 0.8 * noise_band(n, 500, 2400, seed=71) * np.exp(-t / 0.009)
    # 餐叉金属余音
    ring = np.zeros(n)
    for ratio, amp, tau in ((1.0, 0.32, 0.085), (1.47, 0.26, 0.07), (2.09, 0.16, 0.05), (2.9, 0.09, 0.03)):
        ring += amp * np.sin(TWO_PI * 1760 * ratio * t + ratio * 1.3) * np.exp(-t / tau)
    ring *= 0.8 + 0.2 * np.sin(TWO_PI * 23 * t)   # 轻微拍频
    y += ring * 0.75
    # 桌面小尘
    add_at(y, noise_band(n_samples(0.08), 1800, 5000, seed=72) * np.exp(-np.arange(n_samples(0.08)) / SR / 0.02), 0.03, 0.12)
    y[:n_samples(0.0006)] *= np.linspace(0, 1, n_samples(0.0006))
    return _finish(y, 0.0, 0.03)


def _feathers(dur, seed=0, tau=0.16, am=32.0):
    n = n_samples(dur)
    t = np.arange(n) / SR
    nz = noise_band(n, 1300, 5200, seed=seed)
    mod = 0.55 + 0.45 * np.sin(TWO_PI * am * t + 0.7 * np.sin(TWO_PI * 7 * t))
    env = (1 - np.exp(-t / 0.02)) * np.exp(-t / tau)
    return nz * mod * env


def make_hit_fast():
    """快刀命中：“噗”+ 低音撞击 + 小鸟“啾！”+ 羽毛扑腾。"""
    dur = 0.52
    y = _buf(dur)
    # 噗
    n = n_samples(0.3)
    t = np.arange(n) / SR
    puff = noise_band(n, 240, 1400, seed=81) * np.exp(-t / 0.058)
    puff += 0.7 * np.sin(TWO_PI * 150 * t) * np.exp(-t / 0.075)
    add_at(y, puff, 0.0, 1.0)
    add_at(y, thump(140, 50, tau=0.13, dur=0.4), 0.0, 0.9)
    # 小鸟“啾！”
    chirp = bird_chirp([(0, 2300), (0.12, 2700), (0.35, 1700), (1.0, 820)], 0.16, harm=0.28, tau=0.10)
    add_at(y, chirp, 0.012, 0.55)
    # 羽毛
    add_at(y, _feathers(0.4, seed=82, tau=0.13, am=36), 0.05, 0.5)
    return _finish(y, 0.0, 0.03)


def make_hit_slow():
    """慢刀命中：更重的“咚”+ 小鸟“啾”+ 羽毛炸开。"""
    dur = 0.62
    y = _buf(dur)
    add_at(y, thump(110, 36, tau=0.17, sweep_tau=0.035, dur=0.6), 0.0, 1.0)
    n = n_samples(0.3)
    t = np.arange(n) / SR
    smack = noise_band(n, 160, 1500, seed=91) * np.exp(-t / 0.032)
    smack += 0.5 * np.sin(TWO_PI * 175 * t) * np.exp(-t / 0.07)
    add_at(y, smack, 0.0, 1.0)
    chirp = bird_chirp([(0, 2000), (0.15, 2450), (0.4, 1450), (1.0, 650)], 0.2, harm=0.3, tau=0.13)
    add_at(y, chirp, 0.02, 0.55)
    add_at(y, _feathers(0.48, seed=92, tau=0.18, am=28), 0.04, 0.65)
    # 小星星“叮铃”轻响（卡通星星）
    add_at(y, glock(note_hz('E7'), 0.4, 1.0, tau=0.12), 0.12, 0.16)
    add_at(y, glock(note_hz('G7'), 0.4, 1.0, tau=0.12), 0.17, 0.12)
    return _finish(y, 0.0, 0.035)


def make_heart_lost():
    """掉心：玻璃碎裂小叮 + 下行三度提示（在命中音后约 0.1s 叠入）。"""
    dur = 0.42
    y = _buf(dur)
    for i, (f, tt, a) in enumerate(((2900, 0.0, 0.5), (3700, 0.018, 0.42), (5200, 0.04, 0.3), (2350, 0.065, 0.25))):
        n = n_samples(0.25)
        t = np.arange(n) / SR
        p = np.sin(TWO_PI * f * t) * np.exp(-t / 0.055) * a
        p += 0.4 * noise_band(n, f * 0.7, f * 1.5, seed=100 + i) * np.exp(-t / 0.012) * a
        add_at(y, p, tt, 1.0)
    # 下行小三度
    for name, tt in (('G5', 0.06), ('E5', 0.15)):
        add_at(y, glock(note_hz(name), 0.3, 1.0, tau=0.10), tt, 0.45)
    return _finish(y, 0.0, 0.03)


def make_heart_last_warn():
    """最后一颗心警告：两声低沉心跳 + 微弱小二度紧张音（进入 1 心时触发）。"""
    dur = 0.75
    y = _buf(dur)
    for tt, g in ((0.0, 1.0), (0.26, 0.75)):
        add_at(y, thump(88, 42, tau=0.085, sweep_tau=0.02, dur=0.3), tt, g)
        n = n_samples(0.15)
        t = np.arange(n) / SR
        add_at(y, noise_band(n, 60, 300, seed=110) * np.exp(-t / 0.03), tt, 0.3 * g)
    # 小二度颤音
    n = n_samples(0.5)
    t = np.arange(n) / SR
    tense = (np.sin(TWO_PI * 659.3 * t) + 0.6 * np.sin(TWO_PI * 698.5 * t)) * (1 - np.exp(-t / 0.06)) * np.exp(-t / 0.18)
    add_at(y, tense, 0.05, 0.10)
    return _finish(y, 0.0, 0.04)


# ===========================================================================
# 三、小鸟身法
# ===========================================================================

def _make_loop(x, L_samples, xfade_s=0.025):
    """把长度 L+xf 的素材首尾等功率交叉淡化，得到可无缝循环的 L 样本。"""
    xf = min(n_samples(xfade_s), L_samples // 4)
    L = L_samples
    y = np.array(x[:L], copy=True)
    if len(x) < L + xf:
        x = np.pad(x, (0, L + xf - len(x)))
    w = np.linspace(0, 1, xf)
    y[:xf] = x[:xf] * np.sin(w * math.pi / 2) + x[L:L + xf] * np.cos(w * math.pi / 2)
    return y


def make_bird_run_loop():
    """小鸟奔跑：0.5 秒无缝循环的小碎步“哒哒哒”+ 极轻羽毛摩擦。"""
    L = n_samples(0.5)
    xf = n_samples(0.03)
    buf = np.zeros(L + xf + n_samples(0.1))
    # 每 0.0833s 一步（约 12 步/秒）
    step_gap = 0.0833
    k = 0
    tt = 0.0
    while tt < 0.5 + 0.02:
        n = n_samples(0.05)
        t = np.arange(n) / SR
        s = noise_band(n, 1700, 4300, seed=200 + k) * np.exp(-t / 0.010) * (1 - np.exp(-t / 0.0015))
        s += 0.5 * np.sin(TWO_PI * (190 - 30 * (k % 2)) * t) * np.exp(-t / 0.012)
        g = 1.0 if k % 2 == 0 else 0.62
        add_at(buf, s, tt, g)
        tt += step_gap
        k += 1
    # 羽毛/空气底噪（周期性生成：用循环卷积平滑边界）
    bed = noise_band(L + xf, 500, 1800, seed=299) * 0.035
    buf[:L + xf] += bed
    y = _make_loop(buf, L, 0.03)
    return y


def make_bird_dash():
    """冲刺：短促“嗖”——上扫风声 + 卡通 zip 音。"""
    dur = 0.34
    y = _buf(dur)
    add_at(y, swept_noise(0.30, 480, 2800, bw=1100, env_power=1.5, peak_pos=0.38, seed=211, f_mid=4400), 0.0, 1.0)
    # zip 音
    n = n_samples(0.16)
    t = np.arange(n) / SR
    f = 540.0 * (1900.0 / 540.0) ** (t / 0.16)
    ph = TWO_PI * np.cumsum(f) / SR
    zip_ = (np.sin(ph) + 0.3 * np.sin(2 * ph)) * np.minimum(1, t / 0.008) * np.exp(-t / 0.075) * np.clip((0.16 - t) / 0.02, 0, 1)
    add_at(y, zip_, 0.01, 0.35)
    # 起跑翅膀“扑”
    n2 = n_samples(0.07)
    t2 = np.arange(n2) / SR
    add_at(y, noise_band(n2, 350, 2200, seed=212) * np.exp(-t2 / 0.022) * (1 - np.exp(-t2 / 0.004)), 0.0, 0.45)
    return _finish(y, 0.002, 0.03)


def make_bird_jump():
    """扑跃起跳：翅膀“扑”两下 + 轻快上滑 boing。"""
    dur = 0.26
    y = _buf(dur)
    for tt, g in ((0.0, 1.0), (0.065, 0.7)):
        n = n_samples(0.09)
        t = np.arange(n) / SR
        flap = noise_band(n, 380, 2300, seed=221) * (1 - np.exp(-t / 0.007)) * np.exp(-t / 0.028)
        add_at(y, flap, tt, g * 0.9)
    n = n_samples(0.15)
    t = np.arange(n) / SR
    f = 380.0 * (780.0 / 380.0) ** (t / 0.15)
    boing = np.sin(TWO_PI * np.cumsum(f) / SR) * np.minimum(1, t / 0.008) * np.exp(-t / 0.06)
    add_at(y, boing, 0.012, 0.4)
    return _finish(y, 0.0, 0.02)


def make_bird_land():
    """扑跃落地：轻“哒”+ 小烟尘。"""
    dur = 0.18
    n = n_samples(dur)
    t = np.arange(n) / SR
    y = thump(185, 105, tau=0.028, sweep_tau=0.012, dur=dur) * 0.9
    y += 0.5 * noise_band(n, 700, 3200, seed=231) * (1 - np.exp(-t / 0.004)) * np.exp(-t / 0.022)
    y += 0.15 * noise_band(n, 250, 900, seed=232) * np.exp(-t / 0.035)
    return _finish(y, 0.0, 0.02)


def make_bird_jump_over_fast():
    """扑跃越过快刀：翅膀“扑”+ 清脆两连“叮”（越过！奖励）。"""
    dur = 0.42
    y = _buf(dur)
    n = n_samples(0.09)
    t = np.arange(n) / SR
    add_at(y, noise_band(n, 400, 2400, seed=241) * (1 - np.exp(-t / 0.007)) * np.exp(-t / 0.028), 0.0, 0.75)
    add_at(y, glock(note_hz('C7'), 0.38, 1.0, tau=0.13), 0.02, 0.85)
    add_at(y, glock(note_hz('E7'), 0.38, 1.0, tau=0.13), 0.085, 0.85)
    add_at(y, glock(note_hz('G7'), 0.30, 1.0, tau=0.10), 0.15, 0.35)
    return _finish(y, 0.0, 0.03)


# ===========================================================================
# 四、进食 / 得分
# ===========================================================================

def _crunch(dur, bursts, band_lo, band_hi, seed, body_f=None):
    """通用“咔嚓”咀嚼：若干短噪声脉冲 + 可选低频实体。"""
    y = _buf(dur)
    for i, (tt, g, ln) in enumerate(bursts):
        n = n_samples(ln)
        t = np.arange(n) / SR
        b = noise_band(n, band_lo, band_hi, seed=seed + i * 7) * (1 - np.exp(-t / 0.0012)) * np.exp(-t / (ln * 0.35))
        add_at(y, b, tt, g)
    if body_f:
        n = n_samples(0.05)
        t = np.arange(n) / SR
        add_at(y, np.sin(TWO_PI * body_f * t) * np.exp(-t / 0.018), 0.004, 0.45)
    return y


def make_eat_crumb():
    """面包屑（普通）：清脆“咔嚓”。游戏内按连击升调（+0~+6 半音）。"""
    y = _crunch(0.17, [(0.0, 1.0, 0.018), (0.026, 0.8, 0.014), (0.050, 0.95, 0.024)],
                2300, 7800, seed=301, body_f=1046)
    return _finish(y, 0.0005, 0.015)


def make_eat_biscuit():
    """饼干屑（普通）：更厚实的“咔嚓”，带巧克力脆粒。"""
    y = _crunch(0.20, [(0.0, 1.0, 0.022), (0.030, 0.85, 0.018), (0.058, 0.75, 0.020), (0.086, 0.9, 0.026)],
                1400, 5600, seed=311, body_f=392)
    return _finish(y, 0.0005, 0.015)


def make_eat_rice():
    """米粒（少见）：软糯轻“啵/哒”，小口啄食感。"""
    dur = 0.17
    y = _buf(dur)
    n = n_samples(0.11)
    t = np.arange(n) / SR
    f = 880.0 * (1280.0 / 880.0) ** np.clip(t / 0.05, 0, 1) * (1100.0 / 1280.0) ** np.clip((t - 0.05) / 0.06, 0, 1)
    blip = (np.sin(TWO_PI * np.cumsum(f) / SR) + 0.25 * np.sin(TWO_PI * np.cumsum(2 * f) / SR))
    blip *= np.minimum(1, t / 0.004) * np.exp(-t / 0.035)
    add_at(y, blip, 0.0, 0.85)
    n2 = n_samples(0.03)
    t2 = np.arange(n2) / SR
    add_at(y, noise_band(n2, 3000, 7000, seed=321) * np.exp(-t2 / 0.006), 0.0, 0.45)
    return _finish(y, 0.0, 0.02)


def make_eat_cheese():
    """芝士粒（稀有）：Q 弹“咚”+ 上滑 boing。"""
    dur = 0.32
    y = _buf(dur)
    add_at(y, thump(260, 120, tau=0.08, sweep_tau=0.025, dur=0.25), 0.0, 1.0)
    n = n_samples(0.2)
    t = np.arange(n) / SR
    f = 320.0 * (640.0 / 320.0) ** np.clip(t / 0.09, 0, 1) * (520.0 / 640.0) ** np.clip((t - 0.09) / 0.11, 0, 1)
    boing = np.sin(TWO_PI * np.cumsum(f) / SR) * (1 - np.exp(-t / 0.006)) * np.exp(-t / 0.075)
    add_at(y, boing, 0.03, 0.5)
    add_at(y, noise_band(n_samples(0.05), 1500, 5000, seed=331) * np.exp(-np.arange(n_samples(0.05)) / SR / 0.012), 0.0, 0.3)
    return _finish(y, 0.0, 0.025)


def make_eat_jam():
    """草莓酱滴（史诗）：“啵”泡泡破 + 果冻 Q 弹尾音。"""
    dur = 0.34
    y = _buf(dur)
    # 主泡泡
    n = n_samples(0.12)
    t = np.arange(n) / SR
    f = 300.0 * (1050.0 / 300.0) ** np.clip(t / 0.028, 0, 1) * (520.0 / 1050.0) ** np.clip((t - 0.028) / 0.09, 0, 1)
    pop = np.sin(TWO_PI * np.cumsum(f) / SR) * (1 - np.exp(-t / 0.002)) * np.exp(-t / 0.05)
    add_at(y, pop, 0.0, 0.9)
    # 共振余音
    add_at(y, glock(note_hz('G6'), 0.3, 1.0, tau=0.09), 0.01, 0.28)
    # 第二个小泡
    add_at(y, pop[:n_samples(0.07)], 0.10, 0.45)
    # 果冻气泡细响
    n3 = n_samples(0.2)
    t3 = np.arange(n3) / SR
    fizz = noise_band(n3, 2500, 6500, seed=341) * (0.5 + 0.5 * np.sin(TWO_PI * 28 * t3)) * np.exp(-t3 / 0.06)
    add_at(y, fizz, 0.02, 0.16)
    return _finish(y, 0.0, 0.025)


def make_eat_golden():
    """金黄蛋糕屑（传说）：“叮铃”上行钟琴琶音 + 暖垫底 + 星屑闪光。"""
    dur = 0.85
    y = _buf(dur)
    for i, (name, tt, g) in enumerate((('C7', 0.0, 1.0), ('E7', 0.055, 0.95), ('G7', 0.11, 0.95),
                                       ('C8', 0.165, 1.0), ('G7', 0.24, 0.4))):
        add_at(y, glock(note_hz(name), 0.7, 1.0, tau=0.24), tt, g * 0.75)
    add_at(y, pad([note_hz('C6'), note_hz('E6'), note_hz('G6'), note_hz('C7')], 0.75, 1.0, attack=0.03, release=0.35), 0.0, 0.5)
    # 星屑闪光
    n = n_samples(0.6)
    t = np.arange(n) / SR
    sh = noise_band(n, 5500, 11000, seed=351) * (0.6 + 0.4 * np.sin(TWO_PI * 19 * t)) * (1 - np.exp(-t / 0.02)) * np.exp(-t / 0.22)
    add_at(y, sh, 0.03, 0.28)
    for name, tt in (('G8', 0.30), ('E8', 0.37), ('C8', 0.44)):
        add_at(y, glock(note_hz(name), 0.4, 1.0, tau=0.12), tt, 0.22)
    return _finish(y, 0.0, 0.04)


def make_new_flavor_ding():
    """吃到新口味：独特音色之外的短“叮”（在食物音后 ~0.06s 叠入）。"""
    dur = 0.45
    y = _buf(dur)
    add_at(y, glock(note_hz('E7'), 0.42, 1.0, tau=0.16), 0.0, 0.8)
    add_at(y, glock(note_hz('G7'), 0.42, 1.0, tau=0.16), 0.005, 0.55)
    add_at(y, glock(note_hz('C8'), 0.36, 1.0, tau=0.13), 0.06, 0.6)
    add_at(y, swept_noise(0.14, 2000, 5200, bw=2200, env_power=1.3, peak_pos=0.6, seed=361), 0.0, 0.18)
    return _finish(y, 0.0, 0.03)


def make_combo_up(tier):
    """连击到 5 / 10 / 15：上行三连音（音高逐级抬高）。"""
    seqs = {1: ('C6', 'E6', 'G6'), 2: ('E6', 'G6', 'C7'), 3: ('G6', 'C7', 'E7')}
    dur = 0.42
    y = _buf(dur)
    for i, name in enumerate(seqs[tier]):
        tt = i * 0.065
        add_at(y, marimba(note_hz(name), 0.4, 1.0, tau=0.16), tt, 0.9)
        add_at(y, glock(note_hz(name), 0.35, 1.0, tau=0.13), tt, 0.35)
    add_at(y, swept_noise(0.16, 1500, 4200, bw=1800, env_power=1.4, peak_pos=0.65, seed=370 + tier), 0.0, 0.14)
    return _finish(y, 0.0, 0.03)


def make_combo_up_1():
    return make_combo_up(1)


def make_combo_up_2():
    return make_combo_up(2)


def make_combo_up_3():
    return make_combo_up(3)


def make_all_flavors():
    """吃齐全部口味：上行大调琶音 + 暖垫 + 金色闪光。"""
    dur = 1.05
    y = _buf(dur)
    names = ['C6', 'E6', 'G6', 'C7', 'E7', 'G7', 'C8']
    for i, name in enumerate(names):
        tt = i * 0.058
        add_at(y, glock(note_hz(name), 0.85, 1.0, tau=0.24), tt, 0.55 + 0.04 * i)
        add_at(y, marimba(note_hz(name), 0.5, 1.0, tau=0.15), tt, 0.3)
    add_at(y, pad([note_hz('C5'), note_hz('E5'), note_hz('G5'), note_hz('C6'), note_hz('E6')], 1.0, 1.0, attack=0.04, release=0.45), 0.0, 0.55)
    n = n_samples(0.8)
    t = np.arange(n) / SR
    add_at(y, noise_band(n, 5500, 11000, seed=381) * (0.6 + 0.4 * np.sin(TWO_PI * 17 * t)) * (1 - np.exp(-t / 0.03)) * np.exp(-t / 0.28), 0.05, 0.22)
    add_at(y, cymbal(1.0, dur=0.9, tau=0.25, seed=382), 0.28, 0.16)
    return _finish(y, 0.0, 0.05)


def make_dodge_clean():
    """干净躲避：轻“嗖”风声（落空后立刻，低音量）。"""
    dur = 0.24
    y = swept_noise(0.22, 1500, 1300, bw=1300, env_power=1.7, peak_pos=0.45, seed=391, f_mid=3600)
    return _finish(y, 0.004, 0.03)


def make_dodge_reward():
    """每 3 次干净躲避奖励：两连上行小叮 + 轻闪。"""
    dur = 0.42
    y = _buf(dur)
    add_at(y, glock(note_hz('G6'), 0.4, 1.0, tau=0.15), 0.0, 0.75)
    add_at(y, glock(note_hz('C7'), 0.4, 1.0, tau=0.16), 0.075, 0.8)
    add_at(y, marimba(note_hz('G6'), 0.3, 1.0, tau=0.1), 0.0, 0.35)
    add_at(y, swept_noise(0.15, 2200, 5200, bw=2000, env_power=1.4, peak_pos=0.55, seed=392), 0.0, 0.14)
    return _finish(y, 0.0, 0.03)


def make_shield_block():
    """护盾抵挡：粉色泡泡“啵”破掉 + 轻亮余音。"""
    dur = 0.4
    y = _buf(dur)
    n = n_samples(0.14)
    t = np.arange(n) / SR
    f = 420.0 * (1150.0 / 420.0) ** np.clip(t / 0.022, 0, 1) * (480.0 / 1150.0) ** np.clip((t - 0.022) / 0.11, 0, 1)
    pop = np.sin(TWO_PI * np.cumsum(f) / SR) * (1 - np.exp(-t / 0.002)) * np.exp(-t / 0.05)
    add_at(y, pop, 0.0, 1.0)
    add_at(y, glock(note_hz('E7'), 0.35, 1.0, tau=0.11), 0.01, 0.32)
    add_at(y, glock(note_hz('B7'), 0.3, 1.0, tau=0.09), 0.035, 0.2)
    n2 = n_samples(0.25)
    t2 = np.arange(n2) / SR
    fizz = noise_band(n2, 3200, 8500, seed=401) * (0.5 + 0.5 * np.sin(TWO_PI * 31 * t2)) * np.exp(-t2 / 0.07)
    add_at(y, fizz, 0.015, 0.25)
    add_at(y, thump(170, 90, tau=0.04, dur=0.15), 0.0, 0.35)
    return _finish(y, 0.0, 0.025)


def make_speed_boost():
    """加速生效（芝士粒）：短促“呼”+ 轻快上滑。"""
    dur = 0.4
    y = _buf(dur)
    add_at(y, swept_noise(0.36, 380, 2600, bw=950, env_power=1.5, peak_pos=0.42, seed=411, f_mid=3200), 0.0, 1.0)
    n = n_samples(0.2)
    t = np.arange(n) / SR
    f = 600.0 * (1300.0 / 600.0) ** (t / 0.2)
    ch = np.sin(TWO_PI * np.cumsum(f) / SR) * np.minimum(1, t / 0.01) * np.exp(-t / 0.08)
    add_at(y, ch, 0.02, 0.32)
    return _finish(y, 0.003, 0.03)


def make_golden_spawn():
    """金蛋糕落地：清亮“叮”+ 星屑闪光（食物落地时触发）。"""
    dur = 0.65
    y = _buf(dur)
    add_at(y, glock(note_hz('G7'), 0.6, 1.0, tau=0.26), 0.0, 0.8)
    add_at(y, glock(note_hz('C8'), 0.55, 1.0, tau=0.22), 0.02, 0.55)
    add_at(y, pad([note_hz('C6'), note_hz('G6')], 0.55, 1.0, attack=0.02, release=0.3), 0.0, 0.35)
    n = n_samples(0.5)
    t = np.arange(n) / SR
    add_at(y, noise_band(n, 6000, 11500, seed=421) * (0.6 + 0.4 * np.sin(TWO_PI * 21 * t)) * (1 - np.exp(-t / 0.015)) * np.exp(-t / 0.2), 0.02, 0.25)
    return _finish(y, 0.0, 0.04)


def make_golden_expire():
    """金蛋糕过期：下行“叮…叮…叮”渐弱。"""
    dur = 0.7
    y = _buf(dur)
    for i, (name, tt, g) in enumerate((('G6', 0.0, 0.9), ('E6', 0.12, 0.72), ('C6', 0.24, 0.55))):
        add_at(y, glock(note_hz(name), 0.45, 1.0, tau=0.17), tt, g)
    return _finish(y, 0.0, 0.05)


def make_cooldown_deny():
    """身法冷却中尝试：很轻的闷“嗒”。"""
    dur = 0.12
    n = n_samples(dur)
    t = np.arange(n) / SR
    y = np.sin(TWO_PI * 250 * t) * np.exp(-t / 0.02) * 0.8
    y += 0.5 * noise_band(n, 700, 2200, seed=431) * np.exp(-t / 0.008)
    y = lp(y, 1800, 1)
    return _finish(y, 0.0, 0.015)


# ===========================================================================
# 五、倒计时 / 收束 / 结算
# ===========================================================================

def make_countdown_tick():
    """最后 10 秒每秒“滴”（10→4 秒，A5）。"""
    dur = 0.13
    n = n_samples(dur)
    t = np.arange(n) / SR
    f = 880.0
    y = np.sin(TWO_PI * f * t) + 0.35 * np.sin(TWO_PI * 2 * f * t) + 0.12 * np.sin(TWO_PI * 3 * f * t)
    y *= np.minimum(1, t / 0.002) * np.exp(-t / 0.035)
    cn = n_samples(0.003)
    y[:cn] += 0.2 * noise_band(cn, 3000, 7000, seed=441) * np.linspace(1, 0, cn)
    return _finish(y, 0.0, 0.02)


def _make_final_tick(freq, dur=0.18):
    n = n_samples(dur)
    t = np.arange(n) / SR
    y = np.sin(TWO_PI * freq * t) + 0.45 * np.sin(TWO_PI * 2 * freq * t) + 0.18 * np.sin(TWO_PI * 3 * freq * t)
    y += 0.25 * np.sin(TWO_PI * (freq * 1.5) * t) * np.exp(-t / 0.02)
    y *= np.minimum(1, t / 0.0015) * np.exp(-t / 0.045)
    cn = n_samples(0.004)
    y[:cn] += 0.25 * noise_band(cn, 3500, 8000, seed=445) * np.linspace(1, 0, cn)
    return _finish(y, 0.0, 0.025)


def make_countdown_final_3():
    """最后 3 秒升调“滴”——3.0 秒（C6）。"""
    return _make_final_tick(1046.5)


def make_countdown_final_2():
    """最后 3 秒升调“滴”——2.0 秒（E6）。"""
    return _make_final_tick(1318.5)


def make_countdown_final_1():
    """最后 3 秒升调“滴”——1.0 秒（G6）。"""
    return _make_final_tick(1568.0)


def make_knife_down():
    """58.5 秒收刀：“哐”——金属工具放下 + 桌面轻震 + 叹气感的气声。"""
    dur = 0.75
    y = _buf(dur)
    n = n_samples(0.7)
    t = np.arange(n) / SR
    clank = np.zeros(n)
    for ratio, amp, tau in ((1.0, 0.55, 0.20), (1.62, 0.4, 0.14), (2.75, 0.28, 0.09), (4.1, 0.14, 0.055), (5.9, 0.07, 0.035)):
        clank += amp * np.sin(TWO_PI * 520 * ratio * t + ratio) * np.exp(-t / tau)
    clank += 0.55 * noise_band(n, 700, 3800, seed=451) * np.exp(-t / 0.014)
    add_at(y, clank, 0.0, 0.7)
    add_at(y, thump(105, 48, tau=0.11, dur=0.45), 0.0, 0.8)
    # 工具轻颤
    rattle = noise_band(n_samples(0.25), 1800, 4500, seed=452) * np.exp(-np.arange(n_samples(0.25)) / SR / 0.06) * (0.5 + 0.5 * np.sin(TWO_PI * 36 * np.arange(n_samples(0.25)) / SR))
    add_at(y, rattle, 0.06, 0.10)
    # 人类松口气（纯气声，不配语音）
    n2 = n_samples(0.4)
    t2 = np.arange(n2) / SR
    sigh = noise_band(n2, 500, 2200, seed=453) * (1 - np.exp(-t2 / 0.05)) * np.exp(-t2 / 0.16)
    add_at(y, sigh, 0.16, 0.12)
    return _finish(y, 0.0, 0.04)


def make_time_up():
    """60 秒到点（撑到收桌）：清脆“叮！”+ C 大调钟琴和弦 + 闪光。"""
    dur = 1.1
    y = _buf(dur)
    for name, tt, g in (('C6', 0.0, 0.85), ('E6', 0.008, 0.8), ('G6', 0.016, 0.8), ('C7', 0.024, 1.0), ('G7', 0.034, 0.4)):
        add_at(y, glock(note_hz(name), 1.0, 1.0, tau=0.34), tt, g)
    add_at(y, pad([note_hz('C5'), note_hz('E5'), note_hz('G5'), note_hz('C6')], 1.0, 1.0, attack=0.02, release=0.5), 0.0, 0.45)
    n = n_samples(0.85)
    t = np.arange(n) / SR
    add_at(y, noise_band(n, 5500, 11500, seed=461) * (0.6 + 0.4 * np.sin(TWO_PI * 18 * t)) * (1 - np.exp(-t / 0.02)) * np.exp(-t / 0.3), 0.02, 0.2)
    add_at(y, triangle(1.0, 5200, 0.5), 0.0, 0.12)
    return _finish(y, 0.0, 0.06)


def make_fail_sting():
    """心数归零失败：卡通“哇哇哇——哇”下行长号 + 小鸟低落“啾…”。"""
    dur = 1.55
    y = _buf(dur)
    # 长号式下行
    seq = [('G3', 0.0, 0.20, 0.0), ('E3', 0.21, 0.20, 0.0), ('C3', 0.42, 0.24, 0.0), ('C3', 0.68, 0.78, -2.5)]
    for name, tt, ln, bend in seq:
        b = brass(note_hz(name), ln, vel=1.0, attack=0.028, release=0.07, vib=0.18 if ln > 0.3 else 0.0, bright=0.75, bend=bend)
        add_at(y, b, tt, 0.8)
        # 低八度垫底
        b2 = brass(note_hz(name) * 0.5, ln, vel=1.0, attack=0.03, release=0.07, vib=0.0, bright=0.55)
        add_at(y, b2, tt, 0.35)
    # 小鸟低落“啾…”
    chirp = bird_chirp([(0, 1350), (0.25, 1500), (0.6, 1050), (1.0, 720)], 0.34, harm=0.2, vib_rate=14, vib_semi=0.25, tau=0.22)
    add_at(y, chirp, 0.78, 0.42)
    # 结尾小低落鼓点
    add_at(y, thump(95, 55, tau=0.12, dur=0.4), 0.70, 0.45)
    y = lp(y, 4200, 1)
    return _finish(y, 0.0, 0.08)


def make_result_score_tick():
    """结算分数滚动：极短计数“嘀”。"""
    dur = 0.055
    n = n_samples(dur)
    t = np.arange(n) / SR
    y = (np.sin(TWO_PI * 1650 * t) + 0.4 * np.sin(TWO_PI * 2470 * t)) * np.minimum(1, t / 0.001) * np.exp(-t / 0.010)
    return _finish(y, 0.0, 0.01)


def make_result_score_finish():
    """结算分数落定：清脆双音“叮”。"""
    dur = 0.6
    y = _buf(dur)
    add_at(y, glock(note_hz('C6'), 0.55, 1.0, tau=0.22), 0.0, 0.8)
    add_at(y, glock(note_hz('G6'), 0.55, 1.0, tau=0.22), 0.012, 0.7)
    add_at(y, glock(note_hz('C7'), 0.5, 1.0, tau=0.18), 0.07, 0.45)
    return _finish(y, 0.0, 0.04)


def make_stinger_new_record():
    """新纪录：小号角上行号角 + 小鼓滚奏 + 镲 + 钟琴闪光（约 1.9 秒）。"""
    dur = 2.0
    y = _buf(dur)
    # 号角主旋律：C5 E5 G5 C6(长)
    fan = [('C5', 0.0, 0.13), ('E5', 0.13, 0.13), ('G5', 0.26, 0.13), ('C6', 0.39, 0.62)]
    for name, tt, ln in fan:
        add_at(y, brass(note_hz(name), ln + 0.02, vel=1.0, attack=0.016, release=0.05, vib=0.12 if ln > 0.3 else 0.0, bright=1.15), tt, 0.75)
        add_at(y, brass(note_hz(name) * 0.5, ln + 0.02, vel=1.0, attack=0.02, release=0.05, bright=0.8), tt, 0.35)
        # 和声三度
        if ln > 0.3:
            add_at(y, brass(note_hz(name) * 1.25, ln, vel=1.0, attack=0.03, release=0.06, vib=0.1, bright=1.0), tt + 0.01, 0.32)
            add_at(y, brass(note_hz(name) * 1.5, ln, vel=1.0, attack=0.03, release=0.06, vib=0.1, bright=1.0), tt + 0.02, 0.3)
    # 小鼓滚奏
    k = 0
    tt = 0.05
    while tt < 0.42:
        add_at(y, snare(1.0, tone=190, tau=0.028, seed=480 + k), tt, 0.16 + 0.3 * (tt / 0.42) ** 1.4)
        tt += 0.045
        k += 1
    add_at(y, snare(1.0, tone=185, tau=0.07, seed=499), 0.42, 0.5)
    # 镲
    add_at(y, cymbal(1.0, dur=1.4, tau=0.38, seed=471), 0.39, 0.38)
    # 钟琴闪光
    for i, name in enumerate(('C7', 'E7', 'G7', 'C8', 'E8')):
        add_at(y, glock(note_hz(name), 0.6, 1.0, tau=0.2), 0.42 + i * 0.05, 0.3)
    add_at(y, pad([note_hz('C4'), note_hz('G4'), note_hz('C5'), note_hz('E5'), note_hz('G5')], 1.2, 1.0, attack=0.03, release=0.6), 0.39, 0.4)
    return _finish(y, 0.0, 0.08)


# ===========================================================================
# 六、UI
# ===========================================================================

def make_ui_click():
    """UI 点击：柔和清脆的小气泡“嗒”。"""
    dur = 0.08
    n = n_samples(dur)
    t = np.arange(n) / SR
    f = 980.0 * (700.0 / 980.0) ** np.clip(t / 0.03, 0, 1)
    y = np.sin(TWO_PI * np.cumsum(f) / SR) * np.minimum(1, t / 0.0015) * np.exp(-t / 0.018)
    y += 0.3 * noise_band(n, 2000, 6000, seed=501) * np.exp(-t / 0.004)
    return _finish(y, 0.0, 0.012)


def make_ui_back():
    """UI 返回：下行两连轻音。"""
    dur = 0.16
    y = _buf(dur)
    for i, (f, tt) in enumerate(((760.0, 0.0), (560.0, 0.045))):
        n = n_samples(0.08)
        t = np.arange(n) / SR
        b = np.sin(TWO_PI * f * t) * np.minimum(1, t / 0.002) * np.exp(-t / 0.022)
        add_at(y, b, tt, 0.8 - 0.15 * i)
    return _finish(y, 0.0, 0.02)


def make_ui_pause():
    """暂停：下行软木琴两音（E6→C6）。"""
    dur = 0.34
    y = _buf(dur)
    add_at(y, marimba(note_hz('E6'), 0.3, 1.0, tau=0.13), 0.0, 0.8)
    add_at(y, marimba(note_hz('C6'), 0.3, 1.0, tau=0.14), 0.06, 0.75)
    return _finish(y, 0.0, 0.03)


def make_ui_resume():
    """恢复：上行软木琴两音（C6→E6）。"""
    dur = 0.34
    y = _buf(dur)
    add_at(y, marimba(note_hz('C6'), 0.3, 1.0, tau=0.13), 0.0, 0.8)
    add_at(y, marimba(note_hz('E6'), 0.3, 1.0, tau=0.14), 0.06, 0.8)
    return _finish(y, 0.0, 0.03)


def make_ui_start():
    """开始游戏：小风声 + 上行两连钟琴（C6→G6）+ 闪光。"""
    dur = 0.6
    y = _buf(dur)
    add_at(y, swept_noise(0.3, 500, 2600, bw=1100, env_power=1.5, peak_pos=0.55, seed=511, f_mid=3000), 0.0, 0.35)
    add_at(y, glock(note_hz('C6'), 0.5, 1.0, tau=0.2), 0.10, 0.75)
    add_at(y, glock(note_hz('G6'), 0.5, 1.0, tau=0.22), 0.175, 0.8)
    add_at(y, glock(note_hz('C7'), 0.45, 1.0, tau=0.18), 0.25, 0.45)
    add_at(y, pad([note_hz('C5'), note_hz('G5'), note_hz('C6')], 0.5, 1.0, attack=0.03, release=0.3), 0.10, 0.3)
    return _finish(y, 0.0, 0.04)


def make_ui_toggle():
    """设置开关：干脆的“嗒”。"""
    dur = 0.09
    n = n_samples(dur)
    t = np.arange(n) / SR
    y = np.sin(TWO_PI * 1150 * t) * np.exp(-t / 0.012) + 0.4 * np.sin(TWO_PI * 1750 * t) * np.exp(-t / 0.008)
    y += 0.2 * noise_band(n, 2000, 5000, seed=521) * np.exp(-t / 0.003)
    y[:n_samples(0.0005)] *= np.linspace(0, 1, n_samples(0.0005))
    return _finish(y, 0.0, 0.01)


def make_ui_tip():
    """教学提示出现：柔和木琴双音（C6+E6），很轻。"""
    dur = 0.36
    y = _buf(dur)
    add_at(y, marimba(note_hz('C6'), 0.34, 1.0, tau=0.15), 0.0, 0.75)
    add_at(y, marimba(note_hz('E6'), 0.34, 1.0, tau=0.15), 0.03, 0.6)
    return _finish(y, 0.0, 0.03)


# ===========================================================================
# 注册表：id -> (生成函数, 目标峰值 dBFS, 备注)
# ===========================================================================

REGISTRY = {
    # --- 攻击预警 / 落刀（critical） ---
    'slow_windup_p0':        (make_slow_windup_p0, -3.0, '慢刀起手·P0（1.40s）'),
    'slow_windup_p1':        (make_slow_windup_p1, -3.0, '慢刀起手·P1（1.30s）'),
    'slow_windup_p2':        (make_slow_windup_p2, -3.0, '慢刀起手·P2（1.20s）'),
    'slow_windup_p3':        (make_slow_windup_p3, -3.0, '慢刀起手·P3（1.10s）'),
    'fast_windup':           (make_fast_windup, -1.0, '快刀起手“叮”'),
    'dual_windup':           (make_dual_windup, -2.0, '双刀合击起手'),
    'slow_swing':            (make_slow_swing, -6.0, '慢刀挥击风声'),
    'fast_swing':            (make_fast_swing, -6.0, '快刀挥击金属声'),
    'slow_impact_miss':      (make_slow_impact_miss, -1.0, '慢刀落空“咚”'),
    'fast_impact_miss':      (make_fast_impact_miss, -1.5, '快刀落空“笃”'),
    'dual_clash':            (make_dual_clash, -1.0, '双刀合击落刀重音'),
    # --- 命中 / 心 ---
    'hit_fast':              (make_hit_fast, -1.0, '快刀命中'),
    'hit_slow':              (make_hit_slow, -1.0, '慢刀命中'),
    'heart_lost':            (make_heart_lost, -4.0, '掉心碎裂'),
    'heart_last_warn':       (make_heart_last_warn, -5.0, '最后一颗心警告'),
    # --- 小鸟身法 ---
    'bird_run_loop':         (make_bird_run_loop, -13.0, '奔跑脚步循环（0.5s）'),
    'bird_dash':             (make_bird_dash, -3.0, '冲刺“嗖”'),
    'bird_jump':             (make_bird_jump, -3.5, '扑跃起跳“扑”'),
    'bird_land':             (make_bird_land, -8.0, '扑跃落地“哒”'),
    'bird_jump_over_fast':   (make_bird_jump_over_fast, -3.5, '扑跃越过快刀'),
    'cooldown_deny':         (make_cooldown_deny, -12.0, '冷却中尝试'),
    # --- 进食 / 得分 ---
    'eat_crumb':             (make_eat_crumb, -3.5, '面包屑“咔嚓”'),
    'eat_biscuit':           (make_eat_biscuit, -3.5, '饼干屑“咔嚓”'),
    'eat_rice':              (make_eat_rice, -4.0, '米粒软“啵”'),
    'eat_cheese':            (make_eat_cheese, -3.5, '芝士粒“咚”'),
    'eat_jam':               (make_eat_jam, -3.5, '草莓酱滴“啵”'),
    'eat_golden':            (make_eat_golden, -2.5, '金蛋糕“叮铃”'),
    'new_flavor_ding':       (make_new_flavor_ding, -5.0, '新口味短“叮”'),
    'combo_up_1':            (make_combo_up_1, -4.0, '连击 5 三连音'),
    'combo_up_2':            (make_combo_up_2, -4.0, '连击 10 三连音'),
    'combo_up_3':            (make_combo_up_3, -4.0, '连击 15 三连音'),
    'all_flavors':           (make_all_flavors, -2.5, '吃齐全部口味琶音'),
    'dodge_clean':           (make_dodge_clean, -9.0, '干净躲避轻“嗖”'),
    'dodge_reward':          (make_dodge_reward, -4.5, '闪避奖励'),
    'shield_block':          (make_shield_block, -3.5, '护盾抵挡“啵”'),
    'speed_boost':           (make_speed_boost, -5.0, '加速生效“呼”'),
    'golden_spawn':          (make_golden_spawn, -4.0, '金蛋糕落地“叮”'),
    'golden_expire':         (make_golden_expire, -8.0, '金蛋糕过期下行叮'),
    # --- 倒计时 / 收束 / 结算 ---
    'countdown_tick':        (make_countdown_tick, -4.0, '最后 10 秒每秒“滴”'),
    'countdown_final_3':     (make_countdown_final_3, -4.0, '最后 3 秒升调·3'),
    'countdown_final_2':     (make_countdown_final_2, -4.0, '最后 3 秒升调·2'),
    'countdown_final_1':     (make_countdown_final_1, -4.0, '最后 3 秒升调·1'),
    'knife_down':            (make_knife_down, -2.0, '58.5 秒收刀“哐”'),
    'time_up':               (make_time_up, -2.0, '60 秒到点“叮！”'),
    'fail_sting':            (make_fail_sting, -2.5, '心归零失败长号'),
    'result_score_tick':     (make_result_score_tick, -12.0, '结算滚动计数'),
    'result_score_finish':   (make_result_score_finish, -4.5, '结算落定“叮”'),
    'stinger_new_record':    (make_stinger_new_record, -2.0, '新纪录号角'),
    # --- UI ---
    'ui_click':              (make_ui_click, -10.0, 'UI 点击'),
    'ui_back':               (make_ui_back, -10.0, 'UI 返回'),
    'ui_pause':              (make_ui_pause, -9.0, '暂停'),
    'ui_resume':             (make_ui_resume, -9.0, '恢复'),
    'ui_start':              (make_ui_start, -4.5, '开始游戏'),
    'ui_toggle':             (make_ui_toggle, -10.0, '开关切换'),
    'ui_tip':                (make_ui_tip, -10.0, '教学提示音'),
}


def generate_one(sfx_id, out_dir=SFX_DIR):
    func, peak_db, note = REGISTRY[sfx_id]
    y = np.asarray(func(), dtype=np.float64)
    # 统一加 0.25ms 起音斜坡（约 12 样本），消除硬起音台阶，不损伤瞬态
    y = fade(y, 0.00025, 0.0)
    y = peak_normalize(y, peak_db)
    path = os.path.join(out_dir, sfx_id + '.wav')
    write_wav(path, y, bits=16)
    return path, len(y) / SR, lin_to_db(true_peak_est(y)), momentary_max(y)


def generate_all(only=None, out_dir=SFX_DIR):
    os.makedirs(out_dir, exist_ok=True)
    results = []
    ids = [only] if only else list(REGISTRY.keys())
    for sfx_id in ids:
        if sfx_id not in REGISTRY:
            print('unknown sfx:', sfx_id)
            continue
        path, dur, pk, mom = generate_one(sfx_id, out_dir)
        results.append((sfx_id, dur, pk, mom))
        print(f'{sfx_id:24s} {dur:6.3f}s  peak {pk:6.2f} dBFS  momentary {mom:6.2f} LUFS')
    return results


if __name__ == '__main__':
    only = sys.argv[1] if len(sys.argv) > 1 else None
    generate_all(only)
