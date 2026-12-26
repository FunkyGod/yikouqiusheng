# -*- coding: utf-8 -*-
"""
synth_core.py — 《一口求生》音频合成核心库（仅依赖 numpy + 标准库）

提供：
  - 基础振荡器（正弦 / 带限锯齿 / 方波 / 三角 / 加性合成）
  - 包络（指数衰减、AR、ADSR、淡入淡出）
  - 滤波器（FFT 零相位 EQ、RBJ 双二阶、时变状态变量滤波器 SVF）
  - 卷积混响（线性 / 循环无缝）
  - 响度测量（ITU-R BS.1770-4 K 加权：最大瞬时响度 + 积分响度）
  - 归一化、声像、混音、WAV 写入、ffmpeg 转码（OGG / MP3）
"""
import os
import sys
import math
import wave
import shutil
import subprocess
import numpy as np

SR = 48000
TWO_PI = 2.0 * math.pi

# ---------------------------------------------------------------------------
# 基础工具
# ---------------------------------------------------------------------------

def db_to_lin(db):
    return 10.0 ** (db / 20.0)


def lin_to_db(x):
    return 20.0 * math.log10(max(float(x), 1e-12))


def n_samples(dur):
    return int(round(dur * SR))


def t_axis(dur):
    return np.arange(n_samples(dur), dtype=np.float64) / SR


_NOTE_BASE = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}


def note_to_midi(name):
    """'C4' -> 60, 'F#5' -> 78, 'Bb3' -> 58"""
    name = name.strip()
    base = _NOTE_BASE[name[0].upper()]
    rest = name[1:]
    acc = 0
    while rest and rest[0] in '#b':
        acc += 1 if rest[0] == '#' else -1
        rest = rest[1:]
    octave = int(rest)
    return 12 * (octave + 1) + base + acc


def midi_to_hz(m):
    return 440.0 * 2.0 ** ((np.asarray(m, dtype=np.float64) - 69.0) / 12.0)


def note_hz(name):
    return float(midi_to_hz(note_to_midi(name)))


def semitone_ratio(semi):
    return 2.0 ** (semi / 12.0)


# ---------------------------------------------------------------------------
# 包络
# ---------------------------------------------------------------------------

def env_exp(n, tau, attack=0.002):
    """指数衰减包络：attack 线性起音，随后 exp(-t/tau)。"""
    t = np.arange(n) / SR
    e = np.exp(-t / max(tau, 1e-5))
    if attack > 0:
        a = int(attack * SR)
        if a > 1:
            e[:min(a, n)] *= np.linspace(0.0, 1.0, min(a, n)) ** 0.7
    return e


def env_ar(n, attack=0.005, release=0.02, hold=1.0):
    """余弦起音 / 余弦收尾包络，中间保持 hold。"""
    e = np.full(n, hold, dtype=np.float64)
    a = min(int(attack * SR), n // 2)
    r = min(int(release * SR), n - a)
    if a > 0:
        e[:a] *= 0.5 - 0.5 * np.cos(np.linspace(0, math.pi, a))
    if r > 0:
        e[n - r:] *= 0.5 + 0.5 * np.cos(np.linspace(0, math.pi, r))
    return e


def env_adsr(n, a, d, s, r):
    """ADSR：a/d/r 秒，s 为持续电平 0..1。"""
    na = max(1, int(a * SR))
    nd = max(1, int(d * SR))
    nr = max(1, int(r * SR))
    ns = max(0, n - na - nd - nr)
    e = np.concatenate([
        np.linspace(0, 1, na, endpoint=False),
        np.linspace(1, s, nd, endpoint=False),
        np.full(ns, s),
        np.linspace(s, 0, nr),
    ])
    if len(e) < n:
        e = np.pad(e, (0, n - len(e)))
    return e[:n]


def fade(x, fin=0.002, fout=0.01):
    """对首尾做余弦淡入淡出（原地返回副本）。"""
    y = np.array(x, dtype=np.float64, copy=True)
    n = y.shape[0]
    a = min(int(fin * SR), n // 2)
    b = min(int(fout * SR), n // 2)
    if a > 1:
        w = 0.5 - 0.5 * np.cos(np.linspace(0, math.pi, a))
        if y.ndim == 1:
            y[:a] *= w
        else:
            y[:a] *= w[:, None]
    if b > 1:
        w = 0.5 + 0.5 * np.cos(np.linspace(0, math.pi, b))
        if y.ndim == 1:
            y[n - b:] *= w
        else:
            y[n - b:] *= w[:, None]
    return y


# ---------------------------------------------------------------------------
# 振荡器
# ---------------------------------------------------------------------------

def phase_from_freq(freq, dur=None, phase0=0.0):
    """频率（标量或逐样本数组，Hz）-> 相位（弧度）。"""
    if np.isscalar(freq):
        n = n_samples(dur)
        t = np.arange(n) / SR
        return TWO_PI * freq * t + phase0
    f = np.asarray(freq, dtype=np.float64)
    return TWO_PI * np.cumsum(f) / SR + phase0


def sine(freq, dur=None, phase0=0.0):
    return np.sin(phase_from_freq(freq, dur, phase0))


def additive(freq, dur, harmonics, phase0=0.0):
    """harmonics: [(ratio, amp), ...] 加性合成；freq 可为逐样本数组。"""
    ph = phase_from_freq(freq, dur, phase0)
    y = np.zeros(len(ph), dtype=np.float64)
    for ratio, amp in harmonics:
        y += amp * np.sin(ratio * ph)
    return y


def saw_bl(freq, dur, max_hz=9000.0, nh=40):
    """带限锯齿波（加性）：谐波数受 max_hz 限制，避免混叠。"""
    if np.isscalar(freq):
        n = n_samples(dur)
        f_ref = float(freq)
        ph = TWO_PI * f_ref * np.arange(n) / SR
    else:
        f = np.asarray(freq, dtype=np.float64)
        ph = TWO_PI * np.cumsum(f) / SR
        f_ref = float(np.max(f))
    hmax = int(max(1, min(nh, max_hz / max(f_ref, 1.0))))
    y = np.zeros(len(ph), dtype=np.float64)
    for h in range(1, hmax + 1):
        y += np.sin(h * ph) / h
    return y * (2.0 / math.pi)


def square_bl(freq, dur, max_hz=7000.0, nh=30):
    if np.isscalar(freq):
        n = n_samples(dur)
        ph = TWO_PI * float(freq) * np.arange(n) / SR
        f_ref = float(freq)
    else:
        f = np.asarray(freq, dtype=np.float64)
        ph = TWO_PI * np.cumsum(f) / SR
        f_ref = float(np.max(f))
    hmax = int(max(1, min(nh, max_hz / max(f_ref, 1.0))))
    y = np.zeros(len(ph), dtype=np.float64)
    for h in range(1, hmax + 1, 2):
        y += np.sin(h * ph) / h
    return y * (4.0 / math.pi)


def tri_bl(freq, dur, max_hz=7000.0, nh=20):
    if np.isscalar(freq):
        n = n_samples(dur)
        ph = TWO_PI * float(freq) * np.arange(n) / SR
        f_ref = float(freq)
    else:
        f = np.asarray(freq, dtype=np.float64)
        ph = TWO_PI * np.cumsum(f) / SR
        f_ref = float(np.max(f))
    hmax = int(max(1, min(nh, max_hz / max(f_ref, 1.0))))
    y = np.zeros(len(ph), dtype=np.float64)
    sign = 1.0
    for h in range(1, hmax + 1, 2):
        y += sign * np.sin(h * ph) / (h * h)
        sign = -sign
    return y * (8.0 / (math.pi ** 2))


# ---------------------------------------------------------------------------
# 噪声
# ---------------------------------------------------------------------------

def white(n, seed=0):
    rng = np.random.default_rng(seed)
    return rng.standard_normal(n)


def noise_band(n, lo, hi, seed=0, order=2):
    """零相位 FFT 带通噪声（lo/hi 为 -3dB 近似拐点）。"""
    x = white(n, seed)
    return spectral_shape(x, lambda f: 1.0 / np.sqrt((1.0 + (lo / np.maximum(f, 1e-3)) ** (2 * order)) *
                                                     (1.0 + (f / hi) ** (2 * order))))


# ---------------------------------------------------------------------------
# 滤波 / EQ
# ---------------------------------------------------------------------------

def spectral_shape(x, gain_func):
    """零相位频域整形。gain_func(freqs)->线性增益。支持 (n,) 或 (n,ch)。"""
    if x.ndim == 2:
        return np.stack([spectral_shape(x[:, c], gain_func) for c in range(x.shape[1])], axis=1)
    n = len(x)
    nfft = 1 << (n + 2048).bit_length()
    X = np.fft.rfft(x, nfft)
    f = np.fft.rfftfreq(nfft, 1.0 / SR)
    X *= gain_func(f)
    return np.fft.irfft(X, nfft)[:n]


def lp(x, fc, order=2):
    return spectral_shape(x, lambda f: 1.0 / np.sqrt(1.0 + (f / fc) ** (2 * order)))


def hp(x, fc, order=2):
    return spectral_shape(x, lambda f: 1.0 / np.sqrt(1.0 + (fc / np.maximum(f, 1e-6)) ** (2 * order)))


def bp(x, f_lo, f_hi, order=2):
    return spectral_shape(x, lambda f: 1.0 / np.sqrt((1.0 + (f_lo / np.maximum(f, 1e-3)) ** (2 * order)) *
                                                     (1.0 + (f / f_hi) ** (2 * order))))


def peak_eq(x, fc, gain_db, q=1.0):
    """单峰 EQ（零相位高斯形近似，便于快速塑形）。"""
    g = db_to_lin(gain_db) - 1.0
    bw = fc / max(q, 0.1)
    return spectral_shape(x, lambda f: 1.0 + g * np.exp(-0.5 * ((f - fc) / bw) ** 2))


def biquad_coeffs(kind, f0, Q=0.707, gain_db=0.0):
    """RBJ Audio EQ Cookbook 系数，返回 (b, a)。"""
    A = 10.0 ** (gain_db / 40.0)
    w0 = TWO_PI * f0 / SR
    cw, sw = math.cos(w0), math.sin(w0)
    alpha = sw / (2.0 * Q)
    if kind == 'lp':
        b = [(1 - cw) / 2, 1 - cw, (1 - cw) / 2]
        a = [1 + alpha, -2 * cw, 1 - alpha]
    elif kind == 'hp':
        b = [(1 + cw) / 2, -(1 + cw), (1 + cw) / 2]
        a = [1 + alpha, -2 * cw, 1 - alpha]
    elif kind == 'bp':
        b = [alpha, 0.0, -alpha]
        a = [1 + alpha, -2 * cw, 1 - alpha]
    elif kind == 'peak':
        b = [1 + alpha * A, -2 * cw, 1 - alpha * A]
        a = [1 + alpha / A, -2 * cw, 1 - alpha / A]
    elif kind == 'highshelf':
        s = 2 * math.sqrt(A) * alpha
        b = [A * ((A + 1) + (A - 1) * cw + s), -2 * A * ((A - 1) + (A + 1) * cw), A * ((A + 1) + (A - 1) * cw - s)]
        a = [(A + 1) - (A - 1) * cw + s, 2 * ((A - 1) - (A + 1) * cw), (A + 1) - (A - 1) * cw - s]
    elif kind == 'lowshelf':
        s = 2 * math.sqrt(A) * alpha
        b = [A * ((A + 1) - (A - 1) * cw + s), 2 * A * ((A - 1) - (A + 1) * cw), A * ((A + 1) - (A - 1) * cw - s)]
        a = [(A + 1) + (A - 1) * cw + s, -2 * ((A - 1) + (A + 1) * cw), (A + 1) + (A - 1) * cw - s]
    else:
        raise ValueError(kind)
    return np.array(b, dtype=np.float64), np.array(a, dtype=np.float64)


def biquad(x, kind, f0, Q=0.707, gain_db=0.0):
    """通过 FFT 精确施加 RBJ 双二阶（单通道）。"""
    b, a = biquad_coeffs(kind, f0, Q, gain_db)
    n = len(x)
    nfft = 1 << (n + 4096).bit_length()
    X = np.fft.rfft(x, nfft)
    z1 = np.exp(-1j * TWO_PI * np.fft.rfftfreq(nfft))
    z2 = z1 * z1
    H = (b[0] + b[1] * z1 + b[2] * z2) / (a[0] + a[1] * z1 + a[2] * z2)
    return np.fft.irfft(X * H, nfft)[:n]


def svf(x, fc, q=1.0, mode='bp'):
    """时变状态变量滤波器（Zavalishin 拓扑）。fc 可为标量或逐样本数组。
    适用于短音效的扫频；纯 Python 循环，长音频慎用。"""
    n = len(x)
    fc_arr = np.full(n, float(fc)) if np.isscalar(fc) else np.asarray(fc, dtype=np.float64)
    g = np.tan(np.pi * np.clip(fc_arr, 20.0, SR * 0.45) / SR)
    k = 1.0 / max(q, 1e-3)
    a1 = 1.0 / (1.0 + g * (g + k))
    a2 = g * a1
    a3 = g * a2
    out = np.empty(n, dtype=np.float64)
    ic1 = 0.0
    ic2 = 0.0
    xl = x.tolist()
    a1l, a2l, a3l = a1.tolist(), a2.tolist(), a3.tolist()
    for i in range(n):
        xi = xl[i]
        v3 = xi - ic2
        v1 = a1l[i] * ic1 + a2l[i] * v3
        v2 = ic2 + a2l[i] * ic1 + a3l[i] * v3
        ic1 = 2.0 * v1 - ic1
        ic2 = 2.0 * v2 - ic2
        if mode == 'lp':
            out[i] = v2
        elif mode == 'bp':
            out[i] = v1 * k
        else:  # hp
            out[i] = xi - k * v1 - v2
    return out


# ---------------------------------------------------------------------------
# 混响
# ---------------------------------------------------------------------------

def make_ir(dur=1.2, decay=3.5, lp_hz=5500.0, predelay=0.012, seed=1):
    """合成混响脉冲响应：指数衰减带限噪声。"""
    n = n_samples(dur)
    t = np.arange(n) / SR
    rng = np.random.default_rng(seed)
    ir = rng.standard_normal(n) * np.exp(-t * decay)
    # 逐渐变暗：随时间加深低通（用分块近似）
    ir = lp(ir, lp_hz, order=1)
    pre = int(predelay * SR)
    ir = np.concatenate([np.zeros(pre), ir])
    ir = fade(ir, 0.001, 0.05)
    e = math.sqrt(float(np.sum(ir ** 2))) + 1e-12
    return ir / e


def convolve_fft(x, ir, circular=False):
    """FFT 卷积；circular=True 时按 len(x) 循环卷积（用于无缝循环）。"""
    n = len(x)
    if circular:
        nfft = n
        X = np.fft.rfft(x, nfft)
        I = np.fft.rfft(ir, nfft)
        return np.fft.irfft(X * I, nfft)[:n]
    nfft = 1 << (n + len(ir) - 1).bit_length()
    y = np.fft.irfft(np.fft.rfft(x, nfft) * np.fft.rfft(ir, nfft), nfft)
    return y[:n + len(ir) - 1]


def add_reverb(x, ir, wet=0.18, dry=1.0, tail=True, circular=False):
    """返回 dry*x + wet*conv；tail=True 时保留混响尾巴（延长输出）。"""
    if circular:
        w = convolve_fft(x, ir, circular=True)
        return dry * x + wet * w
    w = convolve_fft(x, ir, circular=False)
    if tail:
        n = len(w)
        out = np.zeros(n, dtype=np.float64)
        out[:len(x)] += dry * x
        out += wet * w
        return out
    return dry * x + wet * w[:len(x)]


# ---------------------------------------------------------------------------
# 声像 / 混音
# ---------------------------------------------------------------------------

def pan_mono(x, p=0.0):
    """等功率声像 p ∈ [-1, 1] -> (n, 2)"""
    ang = (p + 1.0) * 0.25 * math.pi
    return np.stack([x * math.cos(ang), x * math.sin(ang)], axis=1)


def add_at(buf, x, start_s, gain=1.0):
    """把 x 叠加到 buf 的 start_s 位置（越界自动裁剪/丢弃）。buf 可为 (n,) 或 (n,2)。"""
    s = int(round(start_s * SR))
    if s < 0:
        x = x[-s:]
        s = 0
    n = buf.shape[0]
    if s >= n:
        return
    m = min(len(x), n - s)
    if m <= 0:
        return
    if buf.ndim == 2 and x.ndim == 1:
        buf[s:s + m] += (gain * x[:m])[:, None]
    else:
        buf[s:s + m] += gain * x[:m]


def mix_stems(stems, gains=None):
    """等长缓冲列表相加。"""
    n = max(len(s) for s in stems)
    out = np.zeros(n, dtype=np.float64)
    for i, s in enumerate(stems):
        g = 1.0 if gains is None else gains[i]
        out[:len(s)] += g * s
    return out


# ---------------------------------------------------------------------------
# 响度测量（ITU-R BS.1770-4）
# ---------------------------------------------------------------------------

_KS1_B = [1.53512485958697, -2.69169618940638, 1.19839281085285]
_KS1_A = [1.0, -1.69065929318241, 0.73248077421585]
_KS2_B = [1.0, -2.0, 1.0]
_KS2_A = [1.0, -1.99004745483398, 0.99007225036621]


def _apply_fft_iir(x, b, a):
    n = len(x)
    nfft = 1 << (n + 4096).bit_length()
    X = np.fft.rfft(x, nfft)
    z1 = np.exp(-1j * TWO_PI * np.fft.rfftfreq(nfft))
    z2 = z1 * z1
    H = (b[0] + b[1] * z1 + b[2] * z2) / (a[0] + a[1] * z1 + a[2] * z2)
    return np.fft.irfft(X * H, nfft)[:n]


def k_weight(x):
    """K 加权（48k 系数）。x: (n,) 或 (n,2)。"""
    if x.ndim == 1:
        y = _apply_fft_iir(x, _KS1_B, _KS1_A)
        return _apply_fft_iir(y, _KS2_B, _KS2_A)
    return np.stack([k_weight(x[:, c]) for c in range(x.shape[1])], axis=1)


def _block_loudness(x, block=0.4, hop=0.05):
    if x.ndim == 1:
        x = x[:, None]
    y = k_weight(x)
    n = y.shape[0]
    blk = n_samples(block)
    h = max(1, n_samples(hop))
    pad = blk
    yp = np.vstack([np.zeros((pad, y.shape[1])), y, np.zeros((pad + blk, y.shape[1]))])
    cs = np.vstack([np.zeros((1, y.shape[1])), np.cumsum(yp ** 2, axis=0)])
    starts = np.arange(0, yp.shape[0] - blk + 1, h)
    ms = (cs[starts + blk] - cs[starts]) / blk
    power = ms.sum(axis=1)
    return -0.691 + 10.0 * np.log10(np.maximum(power, 1e-14))


def momentary_max(x):
    """400ms 最大瞬时响度（LUFS）。短音效也适用（首尾补零）。"""
    return float(np.max(_block_loudness(x)))


def integrated_lufs(x):
    """带 -70 LUFS 绝对门限与 -10 LU 相对门限的积分响度（LUFS）。"""
    l = _block_loudness(x)
    e = 10.0 ** ((l + 0.691) / 10.0)
    mask = l > -70.0
    if not mask.any():
        return -120.0
    rel = -0.691 + 10.0 * math.log10(float(np.mean(e[mask]))) - 10.0
    mask2 = mask & (l > rel)
    if not mask2.any():
        return -120.0
    return float(-0.691 + 10.0 * math.log10(float(np.mean(e[mask2]))))


def true_peak_est(x):
    """近似真峰值：4x 线性插值上采样后的绝对值最大。"""
    if x.ndim == 2:
        return max(true_peak_est(x[:, c]) for c in range(x.shape[1]))
    n = len(x)
    if n < 4:
        return float(np.max(np.abs(x))) if n else 0.0
    t = np.arange(n)
    t4 = np.arange(0, n - 1 + 1e-9, 0.25)
    y = np.interp(t4, t, x)
    return float(max(np.max(np.abs(x)), np.max(np.abs(y))))


# ---------------------------------------------------------------------------
# 归一化
# ---------------------------------------------------------------------------

def peak_normalize(x, peak_db=-3.0):
    pk = float(np.max(np.abs(x))) + 1e-12
    return x * (db_to_lin(peak_db) / pk)


def normalize_to_momentary(x, target_lufs, ceiling_db=-1.0):
    """先按 400ms 最大瞬时响度归一到目标，再用峰值上限兜底。"""
    cur = momentary_max(x)
    g = db_to_lin(target_lufs - cur)
    y = x * g
    pk = float(np.max(np.abs(y))) + 1e-12
    if lin_to_db(pk) > ceiling_db:
        y = y * (db_to_lin(ceiling_db) / pk)
    return y


# ---------------------------------------------------------------------------
# WAV / 转码
# ---------------------------------------------------------------------------

def write_wav(path, x, bits=16):
    """写 PCM WAV。x: (n,) 单声道 或 (n,2) 立体声；自动削波保护。"""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    x = np.asarray(x, dtype=np.float64)
    if x.ndim == 1:
        ch = 1
        data = x[:, None]
    else:
        ch = x.shape[1]
        data = x
    data = np.clip(data, -1.0, 1.0)
    if bits == 16:
        ints = np.round(data * 32767.0).astype('<i2')
        raw = ints.tobytes()
        sampwidth = 2
    elif bits == 24:
        v = np.round(data * 8388607.0).astype('<i4')
        b = v.view(np.uint8).reshape(-1, 4)[:, :3]
        raw = b.tobytes()
        sampwidth = 3
    else:
        raise ValueError('bits must be 16 or 24')
    with wave.open(path, 'wb') as w:
        w.setnchannels(ch)
        w.setsampwidth(sampwidth)
        w.setframerate(SR)
        w.writeframes(raw)


def read_wav(path):
    """读 PCM WAV -> (float array (n,) 或 (n,2), sr, bits)。"""
    with wave.open(path, 'rb') as w:
        ch = w.getnchannels()
        sw = w.getsampwidth()
        sr = w.getframerate()
        n = w.getnframes()
        raw = w.readframes(n)
    if sw == 2:
        a = np.frombuffer(raw, dtype='<i2').astype(np.float64) / 32767.0
    elif sw == 3:
        b = np.frombuffer(raw, dtype=np.uint8).reshape(-1, 3)
        v = (b[:, 0].astype(np.int32) | (b[:, 1].astype(np.int32) << 8) | (b[:, 2].astype(np.int8).astype(np.int32) << 16))
        a = v.astype(np.float64) / 8388607.0
    else:
        raise ValueError('unsupported sample width')
    if ch > 1:
        a = a.reshape(-1, ch)
    return a, sr, sw * 8


def find_ffmpeg():
    """查找可用的 ffmpeg：环境变量 -> 常见路径 -> imageio_ffmpeg 自带。"""
    env = os.environ.get('FFMPEG_BINARY') or os.environ.get('FFMPEG_PATH')
    if env and os.path.isfile(env):
        return env
    cands = [
        r'C:\Program Files\Jellyfin\Server\ffmpeg.exe',
        r'C:\ffmpeg\bin\ffmpeg.exe',
        shutil.which('ffmpeg'),
    ]
    for c in cands:
        if c and os.path.isfile(c):
            return c
    try:
        import imageio_ffmpeg
        p = imageio_ffmpeg.get_ffmpeg_exe()
        if p and os.path.isfile(p):
            return p
    except Exception:
        pass
    return None


def export_ogg(wav_path, ogg_path, quality=6):
    ff = find_ffmpeg()
    if not ff:
        raise RuntimeError('ffmpeg not found')
    os.makedirs(os.path.dirname(ogg_path), exist_ok=True)
    cmd = [ff, '-y', '-hide_banner', '-loglevel', 'error', '-i', wav_path,
           '-c:a', 'libvorbis', '-q:a', str(quality), '-ar', str(SR), ogg_path]
    subprocess.run(cmd, check=True)
    return ogg_path


def export_mp3(wav_path, mp3_path, bitrate='256k'):
    ff = find_ffmpeg()
    if not ff:
        raise RuntimeError('ffmpeg not found')
    os.makedirs(os.path.dirname(mp3_path), exist_ok=True)
    cmd = [ff, '-y', '-hide_banner', '-loglevel', 'error', '-i', wav_path,
           '-c:a', 'libmp3lame', '-b:a', bitrate, '-ar', str(SR), mp3_path]
    subprocess.run(cmd, check=True)
    return mp3_path
