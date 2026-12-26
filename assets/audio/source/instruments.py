# -*- coding: utf-8 -*-
"""
instruments.py — 《一口求生》卡通风格虚拟乐器与音效素材（基于 synth_core）

音色设计目标：卡通、轻快、木质/拨弦/钟琴为主，无恐怖感。
所有函数返回单声道 float64 数组（除非注明立体声），峰值约 0.3~1.0，由上层统一归一化。
"""
import math
import numpy as np
from synth_core import (SR, TWO_PI, n_samples, note_hz, midi_to_hz, db_to_lin,
                        sine, additive, saw_bl, square_bl, tri_bl, white,
                        noise_band, lp, hp, bp, peak_eq, spectral_shape,
                        env_exp, env_ar, env_adsr, fade, phase_from_freq,
                        svf, pan_mono)


# ---------------------------------------------------------------------------
# 拨弦 / 木琴 / 钟琴
# ---------------------------------------------------------------------------

def marimba(freq, dur=0.55, vel=1.0, tau=None, bright=1.0):
    """木琴/马林巴：基频 + 4 倍/9 倍非谐泛音，敲击感明显。"""
    n = n_samples(dur)
    t = np.arange(n) / SR
    if tau is None:
        tau = 0.17 * (440.0 / max(freq, 80.0)) ** 0.35
    y = np.zeros(n)
    # (ratio, amp, tau_factor)
    partials = [(1.0, 1.0, 1.0), (3.93, 0.24 * bright, 0.22), (9.2, 0.06 * bright, 0.09)]
    for ratio, amp, tf in partials:
        f = freq * ratio
        if f > 0.45 * SR:
            continue
        y += amp * np.sin(TWO_PI * f * t + 0.4 * ratio) * np.exp(-t / (tau * tf))
    # 木槌敲击瞬态
    click_n = min(n, n_samples(0.008))
    click = noise_band(click_n, 1800, 6500, seed=int(freq) % 9973) * np.exp(-np.arange(click_n) / SR / 0.0018)
    y[:click_n] += 0.14 * bright * click
    # 极短起音
    a = min(n, n_samples(0.0015))
    y[:a] *= np.linspace(0, 1, a)
    return fade(y * vel, 0.0, 0.02)


def glock(freq, dur=0.9, vel=1.0, tau=None, bright=1.0):
    """钟琴/风铃：金属非谐泛音，清亮长尾。"""
    n = n_samples(dur)
    t = np.arange(n) / SR
    if tau is None:
        tau = 0.30 * (1760.0 / max(freq, 200.0)) ** 0.45
    y = np.zeros(n)
    partials = [(1.0, 1.0, 1.0), (2.76, 0.42 * bright, 0.55), (5.40, 0.20 * bright, 0.30), (8.93, 0.07 * bright, 0.16)]
    for ratio, amp, tf in partials:
        f = freq * ratio
        if f > 0.45 * SR:
            continue
        y += amp * np.sin(TWO_PI * f * t + 0.7 * ratio) * np.exp(-t / (tau * tf))
    click_n = min(n, n_samples(0.005))
    y[:click_n] += 0.10 * noise_band(click_n, 4000, 11000, seed=int(freq) % 7919) * np.linspace(1, 0, click_n)
    a = min(n, n_samples(0.001))
    y[:a] *= np.linspace(0, 1, a)
    return fade(y * vel, 0.0, 0.03)


def pluck(freq, dur=0.55, vel=1.0, bright=1.0, tau=0.30, body=True):
    """拨弦（尤克里里/尼龙吉他/拨弦拨奏）：加性谐波 + 逐谐波衰减。"""
    n = n_samples(dur)
    t = np.arange(n) / SR
    y = np.zeros(n)
    hmax = int(max(1, min(14, 6500.0 / max(freq, 40.0))))
    for h in range(1, hmax + 1):
        fh = freq * h * (1.0 + 0.00035 * h * h)
        if fh > 0.45 * SR:
            break
        amp = (1.0 / h ** 1.15) * math.exp(-h * freq / (3800.0 * bright))
        th = tau / (1.0 + 0.30 * (h - 1))
        y += amp * np.sin(TWO_PI * fh * t + 0.25 * h) * np.exp(-t / th)
    # 拨片瞬态
    pick_n = min(n, n_samples(0.010))
    pick = noise_band(pick_n, 1500, 5500, seed=int(freq * 3) % 8191) * np.linspace(1, 0, pick_n) ** 2
    y[:pick_n] += 0.12 * bright * pick
    if body:
        # 琴箱共鸣：给 220~350Hz 一点厚度
        y = peak_eq(y, 260.0, 2.0, q=1.2)
    a = min(n, n_samples(0.002))
    y[:a] *= np.linspace(0, 1, a)
    return fade(y * vel, 0.0, 0.02)


def bass_pluck(freq, dur=0.45, vel=1.0, tau=0.26):
    """低音拨弦（低音提琴/大号拨奏感）：基频为主 + 少量谐波 + 低通。"""
    n = n_samples(dur)
    t = np.arange(n) / SR
    y = np.zeros(n)
    partials = [(1.0, 1.0, 1.0), (2.0, 0.42, 0.55), (3.0, 0.18, 0.35), (4.0, 0.07, 0.25)]
    for ratio, amp, tf in partials:
        f = freq * ratio
        y += amp * np.sin(TWO_PI * f * t) * np.exp(-t / (tau * tf))
    # 手指触弦的 "thump"
    th_n = min(n, n_samples(0.03))
    th = noise_band(th_n, 60, 380, seed=int(freq) % 1009) * np.exp(-np.arange(th_n) / SR / 0.008)
    y[:th_n] += 0.22 * th
    a = min(n, n_samples(0.004))
    y[:a] *= np.linspace(0, 1, a)
    y = lp(y, 1100, 1)
    return fade(y * vel, 0.0, 0.025)


def brass(freq, dur, vel=1.0, attack=0.022, release=0.07, vib=0.0, vib_rate=5.5,
          bright=1.0, bend=0.0):
    """卡通小号/铜管：锯齿+方波混合，共振峰 + 低通包络。
    bend: 尾部下滑半音数（正=上滑，负=下滑）。"""
    n = n_samples(dur)
    t = np.arange(n) / SR
    u = t / max(dur, 1e-6)
    f_arr = np.full(n, float(freq))
    if bend != 0.0:
        f_arr *= 2.0 ** (bend * np.clip((u - 0.6) / 0.4, 0, 1) ** 1.5 / 12.0)
    if vib > 0:
        f_arr *= 2.0 ** (vib * np.sin(TWO_PI * vib_rate * t) / 12.0 * np.clip((t - 0.08) / 0.12, 0, 1))
    ph = phase_from_freq(f_arr)
    # 带限锯齿（逐样本频率，手动实现以避免重复算相位）
    f_ref = float(np.max(f_arr))
    hmax = int(max(1, min(28, 5200.0 / max(f_ref, 40.0))))
    y = np.zeros(n)
    for h in range(1, hmax + 1):
        y += np.sin(h * ph + 0.15 * h) / h
    y *= 2.0 / math.pi
    # 方波增加厚度
    for h in range(1, hmax + 1, 2):
        y += 0.35 * (4.0 / math.pi) * np.sin(h * ph) / h
    # 铜管共振峰（亮度）
    y = peak_eq(y, 1100.0, 5.0 * bright, q=1.1)
    y = peak_eq(y, 2400.0, 3.0 * bright, q=1.6)
    y = lp(y, 3200.0 * bright, 1)
    env = env_ar(n, attack, release)
    # 起音气声
    ch_n = min(n, n_samples(0.03))
    ch = noise_band(ch_n, 800, 3500, seed=int(freq) % 5003) * np.exp(-np.arange(ch_n) / SR / 0.012)
    y[:ch_n] += 0.10 * ch
    return y * env * vel


def pad(freqs, dur, vel=1.0, attack=0.06, release=0.25, detune_cents=5.0):
    """柔和合成垫音（正弦叠加，轻微失谐），用于奖励/结算的暖底。"""
    n = n_samples(dur)
    t = np.arange(n) / SR
    y = np.zeros(n)
    for i, f in enumerate(freqs):
        for dc in (-detune_cents, detune_cents):
            ff = f * 2.0 ** (dc / 1200.0)
            y += 0.5 * np.sin(TWO_PI * ff * t + 0.3 * i)
            y += 0.14 * np.sin(TWO_PI * 2 * ff * t + 0.7 * i)
    y /= max(1, len(freqs))
    env = env_ar(n, attack, release)
    return y * env * vel


# ---------------------------------------------------------------------------
# 打击乐
# ---------------------------------------------------------------------------

def kick(vel=1.0, f_start=135.0, f_end=46.0, tau=0.11):
    n = n_samples(0.32)
    t = np.arange(n) / SR
    f = f_end + (f_start - f_end) * np.exp(-t / 0.028)
    y = np.sin(TWO_PI * np.cumsum(f) / SR) * np.exp(-t / tau)
    click_n = n_samples(0.006)
    y[:click_n] += 0.25 * noise_band(click_n, 900, 3500, seed=7) * np.linspace(1, 0, click_n)
    a = n_samples(0.001)
    y[:a] *= np.linspace(0, 1, a)
    return fade(y * vel, 0.0, 0.03)


def snare(vel=1.0, tone=185.0, tau=0.075, seed=3):
    n = n_samples(0.22)
    t = np.arange(n) / SR
    body = np.sin(TWO_PI * tone * t) * np.exp(-t / 0.045) * 0.5
    nz = noise_band(n, 1300, 5200, seed=seed) * np.exp(-t / tau)
    # 轻微 clap 双拍
    clap = np.zeros(n)
    off = n_samples(0.011)
    clap[off:] = noise_band(n - off, 900, 3200, seed=seed + 11) * np.exp(-np.arange(n - off) / SR / 0.045) * 0.45
    y = body + 0.75 * nz + clap
    a = n_samples(0.001)
    y[:a] *= np.linspace(0, 1, a)
    return fade(y * vel, 0.0, 0.02)


def hat(vel=1.0, open_=False, seed=5):
    dur = 0.20 if open_ else 0.09
    n = n_samples(dur)
    t = np.arange(n) / SR
    tau = 0.075 if open_ else 0.020
    y = noise_band(n, 6500, 13000, seed=seed) * np.exp(-t / tau)
    # 金属感
    y += 0.12 * np.sin(TWO_PI * 8300 * t) * np.exp(-t / (tau * 0.8))
    a = n_samples(0.0008)
    y[:a] *= np.linspace(0, 1, a)
    return fade(y * vel, 0.0, 0.01)


def shaker(vel=1.0, seed=9):
    n = n_samples(0.09)
    t = np.arange(n) / SR
    env = np.exp(-t / 0.022) * (1 - np.exp(-t / 0.006))
    y = noise_band(n, 4500, 11000, seed=seed) * env
    return fade(y * vel, 0.0, 0.01)


def woodblock(freq=1050.0, vel=1.0, tau=0.022):
    n = n_samples(0.12)
    t = np.arange(n) / SR
    y = np.sin(TWO_PI * freq * t) * np.exp(-t / tau)
    y += 0.45 * np.sin(TWO_PI * freq * 1.93 * t) * np.exp(-t / (tau * 0.55))
    y += 0.15 * np.sin(TWO_PI * freq * 0.52 * t) * np.exp(-t / (tau * 0.8))
    click_n = n_samples(0.003)
    y[:click_n] += 0.2 * noise_band(click_n, 2000, 7000, seed=13) * np.linspace(1, 0, click_n)
    a = n_samples(0.0006)
    y[:a] *= np.linspace(0, 1, a)
    return fade(y * vel, 0.0, 0.01)


def tambourine(vel=1.0, seed=17, tau=0.07):
    n = n_samples(0.25)
    t = np.arange(n) / SR
    nz = noise_band(n, 6000, 12500, seed=seed)
    am = 0.65 + 0.35 * np.sin(TWO_PI * 42 * t) * np.sin(TWO_PI * 17 * t)
    y = nz * am * np.exp(-t / tau)
    for f, a in ((5350.0, 0.12), (7100.0, 0.08), (9200.0, 0.05)):
        y += a * np.sin(TWO_PI * f * t) * np.exp(-t / (tau * 0.7))
    a_n = n_samples(0.002)
    y[:a_n] *= np.linspace(0, 1, a_n)
    return fade(y * vel, 0.0, 0.02)


def triangle(vel=1.0, freq=4200.0, tau=0.55):
    n = n_samples(1.8)
    t = np.arange(n) / SR
    y = np.zeros(n)
    for ratio, amp, tf in ((1.0, 1.0, 1.0), (1.52, 0.5, 0.7), (2.31, 0.3, 0.45), (3.17, 0.12, 0.3)):
        y += amp * np.sin(TWO_PI * freq * ratio * t + ratio) * np.exp(-t / (tau * tf))
    y[:n_samples(0.002)] *= np.linspace(0, 1, n_samples(0.002))
    return fade(y * vel, 0.0, 0.05)


def cymbal(vel=1.0, dur=1.4, tau=0.35, seed=23):
    n = n_samples(dur)
    t = np.arange(n) / SR
    y = noise_band(n, 3500, 13000, seed=seed) * np.exp(-t / tau)
    y += 0.25 * noise_band(n, 1500, 6000, seed=seed + 3) * np.exp(-t / (tau * 0.5))
    a = n_samples(0.003)
    y[:a] *= np.linspace(0, 1, a)
    return fade(y * vel, 0.0, 0.05)


# ---------------------------------------------------------------------------
# 卡通音效素材
# ---------------------------------------------------------------------------

def swept_noise(dur, f_start, f_end, bw=1000.0, env_power=1.4, peak_pos=0.5, seed=0,
                f_mid=None, curve=1.0):
    """扫频带通噪声（外差法）：中心频率 f_start→(f_mid)→f_end，带宽 bw。
    env_power 越大包络越尖；peak_pos 为包络峰值位置(0..1)。"""
    n = n_samples(dur)
    t = np.arange(n) / SR
    u = t / dur
    if f_mid is None:
        prof = u ** curve
        f = f_start * (f_end / f_start) ** prof
    else:
        # 分段：0→0.5 到 f_mid，0.5→1 到 f_end
        half = 0.5
        f = np.where(u < half,
                     f_start * (f_mid / f_start) ** (u / half),
                     f_mid * (f_end / f_mid) ** ((u - half) / half))
    ph = TWO_PI * np.cumsum(f) / SR
    base = noise_band(n, 30, bw * 0.5, seed=seed, order=1)
    y = base * np.sin(ph) * 2.2
    # 包络：不对称钟形
    if peak_pos > 0:
        left = np.clip(u / peak_pos, 0, 1) ** env_power
        right = np.clip((1 - u) / (1 - peak_pos), 0, 1) ** env_power
        env = np.where(u < peak_pos, left, right)
    else:
        env = np.sin(np.pi * u) ** env_power
    return y * env


def bird_chirp(f_points, dur, harm=0.22, vib_rate=0.0, vib_semi=0.0, attack=0.004, tau=0.06, seed=0):
    """小鸟啾鸣：f_points = [(u, hz), ...] 指数插值频率轨迹。"""
    n = n_samples(dur)
    t = np.arange(n) / SR
    u = t / dur
    us = [p[0] for p in f_points]
    fs = [p[1] for p in f_points]
    f = np.exp(np.interp(u, us, np.log(fs)))
    if vib_rate > 0:
        f = f * 2.0 ** (vib_semi * np.sin(TWO_PI * vib_rate * t) / 12.0)
    ph = phase_from_freq(f)
    y = np.sin(ph) + harm * np.sin(2 * ph + 0.3) + 0.4 * harm * np.sin(3 * ph)
    # 起音与衰减
    env = np.minimum(1.0, t / attack) * np.exp(-np.maximum(t - attack, 0) / tau)
    env *= np.clip((dur - t) / 0.012, 0, 1)
    return y * env


def thump(f_start=120.0, f_end=42.0, tau=0.14, sweep_tau=0.03, dur=0.5):
    n = n_samples(dur)
    t = np.arange(n) / SR
    f = f_end + (f_start - f_end) * np.exp(-t / sweep_tau)
    y = np.sin(TWO_PI * np.cumsum(f) / SR) * np.exp(-t / tau)
    y[:n_samples(0.0015)] *= np.linspace(0, 1, n_samples(0.0015))
    return fade(y, 0.0, 0.03)
