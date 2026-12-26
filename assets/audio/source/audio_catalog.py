# -*- coding: utf-8 -*-
"""
audio_catalog.py — 《一口求生》音频元数据（唯一数据源）

build_manifest.py 读取本文件 + 实测音频数据，生成 ../audio-manifest.json。
字段说明：
  id          文件名（不含扩展名）
  event       程序使用的事件名（点分命名空间）
  category    分组
  priority    优先级：critical(0) > important(1) > secondary(2) > ui(3)
  trigger     触发时机（给程序 / 策划看）
  notes       音色描述与制作备注
  max_inst  同名事件最大同时发声数
  duck_db    触发时 BGM 闪避（dB，负值），0 表示不闪避
  pitch      变调规则（'none' 或说明字符串）
  delay_ms   建议相对触发事件的延迟（毫秒）
  bus        混音总线：sfx_warning / sfx / ui
"""

PRIORITY_LEVELS = {'critical': 0, 'important': 1, 'secondary': 2, 'ui': 3}

# ---------------------------------------------------------------------------
# BGM
# ---------------------------------------------------------------------------
BGM = [
    {
        'id': 'bgm_ingame_full', 'event': 'bgm.ingame.full', 'category': 'bgm',
        'title': '偷吃进行曲（60 秒满配混音）', 'role': 'ingame_full',
        'bpm': 160, 'key': 'C 大调', 'bars': 40, 'time_sig': '4/4', 'loop': False,
        'scene': '局内 60 秒整曲（四层满配），用于简单播放、试听、视频录制；正式游戏建议用 4 条分层 stem 同步播放',
        'mood': '轻快、俏皮、带点偷偷摸摸的紧张感；木质木琴 + 拨弦 + 卡通打击乐，不恐怖',
        'notes': '160 BPM，每小节 1.5 秒，40 小节正好 60.0 秒；第 40 小节（58.5–60.0 秒）为收束小节；'
                 '满配 = l0+l1+l2+l3 四条 stem 逐样本相加，积分响度 -17 LUFS，峰值 ≤ -2 dBFS',
        'files': {'wav': 'bgm/bgm_ingame_full.wav', 'ogg': 'export/bgm/bgm_ingame_full.ogg', 'mp3': 'export/bgm/bgm_ingame_full.mp3'},
        'lufs_target': -17.0, 'peak_target': -1.5, 'channels': 2, 'loop_points': None,
    },
    {
        'id': 'bgm_ingame_l0_base', 'event': 'bgm.ingame.layer.base', 'category': 'bgm', 'role': 'ingame_stem',
        'title': '局内层 0 · 木琴主旋律 + 拨弦伴奏 + 轻木鱼', 'layer': 'base',
        'bpm': 160, 'key': 'C 大调', 'bars': 40, 'loop': False, 'scene': 'P0 热身（0–10s）起播，全程保持 1.0 音量',
        'mood': '轻松、俏皮、有旋律记忆点',
        'notes': '木琴/马林巴主旋律（A-A′-B-A″-C 结构，C 大调）+ 尤克里里式拨弦扫弦 + 轻木鱼反拍 + 段落三角铁；'
                 '第 9 小节起叠加高八度钟琴；第 40 小节为收束和弦',
        'files': {'wav': 'bgm/bgm_ingame_l0_base.wav', 'ogg': 'export/bgm/bgm_ingame_l0_base.ogg', 'mp3': 'export/bgm/bgm_ingame_l0_base.mp3'},
        'lufs_target': -19.8, 'channels': 2, 'loop_points': None,
    },
    {
        'id': 'bgm_ingame_l1_drums', 'event': 'bgm.ingame.layer.drums', 'category': 'bgm', 'role': 'ingame_stem',
        'title': '局内层 1 · 底鼓 + 军鼓 + 踩镲 + 沙锤', 'layer': 'drums',
        'bpm': 160, 'key': 'C 大调', 'bars': 40, 'loop': False, 'scene': 'P1 加速（10s 起）叠加，音量 0→1（约 60ms 斜坡）',
        'mood': '弹跳、有推进力，不重型',
        'notes': '底鼓 0 / 1.5 / 2.5 拍，军鼓 2 / 4 拍，8 分踩镲 + 16 分沙锤；第 8/16/24/32 小节末有 16 分军鼓加花；P3 段（33 小节起）底鼓加 3.5 拍',
        'files': {'wav': 'bgm/bgm_ingame_l1_drums.wav', 'ogg': 'export/bgm/bgm_ingame_l1_drums.ogg', 'mp3': 'export/bgm/bgm_ingame_l1_drums.mp3'},
        'lufs_target': -23.4, 'channels': 2, 'loop_points': None,
    },
    {
        'id': 'bgm_ingame_l2_bass', 'event': 'bgm.ingame.layer.bass', 'category': 'bgm', 'role': 'ingame_stem',
        'title': '局内层 2 · 拨弦低音走动', 'layer': 'bass',
        'bpm': 160, 'key': 'C 大调', 'bars': 40, 'loop': False, 'scene': 'P2 高压（25s 起）叠加，音量 0→1',
        'mood': '厚实、有弹性、给中段压住重心',
        'notes': '8 分音符拨弦低音：根音-五度-根音-高八度-五度-根音-五度-半音趋近下一小节根音；音域 C2–A3',
        'files': {'wav': 'bgm/bgm_ingame_l2_bass.wav', 'ogg': 'export/bgm/bgm_ingame_l2_bass.ogg', 'mp3': 'export/bgm/bgm_ingame_l2_bass.mp3'},
        'lufs_target': -25.8, 'channels': 2, 'loop_points': None,
    },
    {
        'id': 'bgm_ingame_l3_tension', 'event': 'bgm.ingame.layer.tension', 'category': 'bgm', 'role': 'ingame_stem',
        'title': '局内层 3 · 16 分木琴固定音型 + 铜管切分 + 铃鼓', 'layer': 'tension',
        'bpm': 160, 'key': 'C 大调', 'bars': 40, 'loop': False, 'scene': 'P3 高潮（45s 起）叠加，音量 0→1；58.5s 收束小节全层齐奏',
        'mood': '紧迫、加速、卡通式“要出事啦”',
        'notes': '16 分左右交替木琴固定音型（和弦音）+ 1.5/3.5 拍铜管切分（C 段每拍切分）+ 反拍铃鼓 + 段落起点钟琴闪光',
        'files': {'wav': 'bgm/bgm_ingame_l3_tension.wav', 'ogg': 'export/bgm/bgm_ingame_l3_tension.ogg', 'mp3': 'export/bgm/bgm_ingame_l3_tension.mp3'},
        'lufs_target': -26.9, 'channels': 2, 'loop_points': None,
    },
    {
        'id': 'bgm_menu_loop', 'event': 'bgm.menu.play', 'category': 'bgm',
        'title': '开饭前的小调（菜单循环曲）', 'role': 'menu_loop',
        'bpm': 120, 'key': 'C 大调', 'bars': 16, 'time_sig': '4/4', 'loop': True,
        'scene': '主页 / 菜单 / 暂停界面循环；与局内曲同主题（A 段旋律动机）但更慢更松',
        'mood': '悠闲、轻快、带一点期待感',
        'notes': '120 BPM，每小节 2.0 秒，16 小节 = 32.0 秒无缝循环（首尾样本连续，循环卷积混响，可直接 loop）',
        'files': {'wav': 'bgm/bgm_menu_loop.wav', 'ogg': 'export/bgm/bgm_menu_loop.ogg', 'mp3': 'export/bgm/bgm_menu_loop.mp3'},
        'lufs_target': -19.0, 'channels': 2, 'loop_points': {'start_s': 0.0, 'end_s': 32.0},
    },
    {
        'id': 'bgm_result_win', 'event': 'bgm.result.win', 'category': 'bgm',
        'title': '撑到收桌（胜利结算短乐句）', 'role': 'result_win',
        'bpm': 150, 'key': 'C 大调', 'bars': None, 'loop': False,
        'scene': '60 秒到点且还有心 → 结算面板滑入后约 0.25 秒起播（time_up 叮声之后）',
        'mood': '明亮、得意、卡通“哒哒——噔！”',
        'notes': '木琴上行跑动 + 两拍铜管 ta-da + 木琴小乐句（F→G）+ 终句 C 大调大和弦 + 钟琴琶音 + 镲；约 5.2 秒，尾音自然衰减',
        'files': {'wav': 'bgm/bgm_result_win.wav', 'ogg': 'export/bgm/bgm_result_win.ogg', 'mp3': 'export/bgm/bgm_result_win.mp3'},
        'lufs_target': -16.0, 'channels': 2, 'loop_points': None,
    },
    {
        'id': 'bgm_result_fail', 'event': 'bgm.result.fail', 'category': 'bgm',
        'title': '被赶下桌（失败结算短乐句）', 'role': 'result_fail',
        'bpm': 96, 'key': 'A 小调', 'bars': None, 'loop': False,
        'scene': '心数归零 → 立即播 fail_sting（1.55s 长号）→ 结算面板滑入后约 0.35 秒起播本曲',
        'mood': '小失落、委屈、但仍卡通可爱（不恐怖、不悲情）',
        'notes': 'A 小调 Am–F–Dm–E7–Am 缓慢进行，木琴主旋律 A-C-E / D-C-A / F-A-D / B-G#-A，拨弦 + 软垫音 + 轻沙锤；约 4.6 秒',
        'files': {'wav': 'bgm/bgm_result_fail.wav', 'ogg': 'export/bgm/bgm_result_fail.ogg', 'mp3': 'export/bgm/bgm_result_fail.mp3'},
        'lufs_target': -18.0, 'channels': 2, 'loop_points': None,
    },
]

# 局内分层：各阶段应打开的层（gain 1.0）与关闭的层（0.0）
PHASE_LAYERS = {
    'P0': {'start_s': 0.0, 'end_s': 10.0, 'label': '热身/教学', 'layers': {'base': 1.0, 'drums': 0.0, 'bass': 0.0, 'tension': 0.0}},
    'P1': {'start_s': 10.0, 'end_s': 25.0, 'label': '加速', 'layers': {'base': 1.0, 'drums': 1.0, 'bass': 0.0, 'tension': 0.0}},
    'P2': {'start_s': 25.0, 'end_s': 45.0, 'label': '高压', 'layers': {'base': 1.0, 'drums': 1.0, 'bass': 1.0, 'tension': 0.0}},
    'P3': {'start_s': 45.0, 'end_s': 58.5, 'label': '高潮', 'layers': {'base': 1.0, 'drums': 1.0, 'bass': 1.0, 'tension': 1.0}},
    'OUTRO': {'start_s': 58.5, 'end_s': 60.0, 'label': '收刀/收束', 'layers': {'base': 1.0, 'drums': 1.0, 'bass': 1.0, 'tension': 1.0}},
}

# 60 秒局内时间轴提示（供程序对照）
TIMELINE = [
    {'t': 0.0, 'event': 'bgm.ingame.start', 'detail': '四条 stem 同帧启动（同步到样本）；P0：仅 base 层 1.0，其余 0'},
    {'t': 0.3, 'event': 'food.spawn', 'detail': '第 1 份食物开始落下（0.35s 落下）；金蛋糕落地时播 golden_spawn'},
    {'t': 10.0, 'event': 'bgm.ingame.phase', 'phase': 'P1', 'detail': 'drums 层 0→1（约 60ms 斜坡）'},
    {'t': 25.0, 'event': 'bgm.ingame.phase', 'phase': 'P2', 'detail': 'bass 层 0→1'},
    {'t': 30.0, 'event': 'attack.dual.windup', 'detail': '双刀合击解锁（P1 功能）：合击起手播 dual_windup，+0.40s 播 fast_windup；两刀落点差 0.35s'},
    {'t': 45.0, 'event': 'bgm.ingame.phase', 'phase': 'P3', 'detail': 'tension 层 0→1（四层满配）'},
    {'t': 50.0, 'event': 'countdown.tick', 'detail': '50.0–56.0s：每秒 1 次 countdown_tick（对应剩余 10→4 秒）'},
    {'t': 57.0, 'event': 'countdown.final', 'detail': '57.0s→final_3（C6）、58.0s→final_2（E6）、59.0s→final_1（G6）'},
    {'t': 57.5, 'event': 'food.stop_spawn', 'detail': '停止刷新食物（最后一份 57.85s 落地）'},
    {'t': 58.5, 'event': 'timer.knife_down', 'detail': '播 knife_down（收刀“哐”）；BGM 进入第 40 小节收束（已写入 stem，无需切换）；停止起手'},
    {'t': 60.0, 'event': 'match.time_up', 'detail': '播 time_up（清脆“叮！”）；BGM 四条 stem 自然播完即停（不循环）'},
    {'t': 60.25, 'event': 'bgm.result.win', 'detail': '结算面板滑入后起播 bgm_result_win；分数滚动时循环播 result_score_tick，落定播 result_score_finish；破纪录时叠加 stinger_new_record'},
]

# ---------------------------------------------------------------------------
# SFX
# ---------------------------------------------------------------------------
# 说明：duration 由 build_manifest 实测填入；peak_db 同样实测。
def _s(id, event, name, category, priority, trigger, notes, max_inst=1, duck_db=0.0,
       pitch='none', delay_ms=0, bus='sfx', loop=False, **extra):
    d = dict(id=id, event=event, name=name, category=category, priority=priority,
             trigger=trigger, notes=notes, max_inst=max_inst, duck_db=duck_db,
             pitch=pitch, delay_ms=delay_ms, bus=bus, loop=loop,
             files={'wav': f'sfx/{id}.wav', 'ogg': f'export/sfx/{id}.ogg', 'mp3': f'export/sfx/{id}.mp3'})
    d.update(extra)
    return d


SFX = [
    # ---------------- 攻击预警（核心：快慢一耳朵分开） ----------------
    _s('slow_windup_p0', 'attack.slow.windup', '慢刀起手（P0 1.40s）', 'attack_warning', 'critical',
       '慢刀起手帧（前摇开始），P0 阶段（0–10s）使用；同时触发 BGM duck -4dB',
       '低沉持续“嗡——”：98→147Hz 锯齿谐波（低通 260→1500Hz 逐渐打开）+ 次谐波 + 6→13Hz 颤音 + 随内圈收缩增强的风压噪声；'
       '起音 30ms、收尾 30ms，音高全程上升对应红圈内圈收缩', max_inst=1, duck_db=-4.0, bus='sfx_warning', bus_priority='P0', phase='P0', windup_s=1.40),
    _s('slow_windup_p1', 'attack.slow.windup', '慢刀起手（P1 1.30s）', 'attack_warning', 'critical',
       '慢刀起手帧，P1 阶段（10–25s）使用；BGM duck -4dB',
       '同 P0 音色，时长 1.30s（音高上升与内圈收缩同步压缩）', max_inst=1, duck_db=-4.0, bus='sfx_warning', phase='P1', windup_s=1.30),
    _s('slow_windup_p2', 'attack.slow.windup', '慢刀起手（P2 1.20s）', 'attack_warning', 'critical',
       '慢刀起手帧，P2 阶段（25–45s）使用；BGM duck -4dB',
       '同 P0 音色，时长 1.20s', max_inst=1, duck_db=-4.0, bus='sfx_warning', phase='P2', windup_s=1.20),
    _s('slow_windup_p3', 'attack.slow.windup', '慢刀起手（P3 1.10s）', 'attack_warning', 'critical',
       '慢刀起手帧，P3 阶段（45–58.5s）使用；BGM duck -4dB',
       '同 P0 音色，时长 1.10s', max_inst=1, duck_db=-4.0, bus='sfx_warning', phase='P3', windup_s=1.10),
    _s('fast_windup', 'attack.fast.windup', '快刀起手“叮！”', 'attack_warning', 'critical',
       '快刀起手帧（前摇开始），任何阶段使用；双刀合击时在合击开始 +0.40s 播放；BGM duck -2dB',
       '短促高频金属“叮！”：C7 2093Hz 非谐金属泛音（2.76/4.07/5.40 倍）+ 低八度 C6 垫底 + 2.5ms 敲击瞬态 + 0.07s 高频“嘶”；'
       '主体约 0.08s，总长 0.16s；与慢刀“嗡”在音高（2kHz vs 100–300Hz）与时长（0.1s vs 1.1–1.4s）上双重区分',
       max_inst=2, duck_db=-2.0, bus='sfx_warning'),
    _s('dual_windup', 'attack.dual.windup', '双刀合击起手', 'attack_warning', 'critical',
       '双刀合击起手帧（慢刀 0.0s 与快刀 0.40s 同起）；替代本次的 slow_windup，快刀起手仍单独播 fast_windup；BGM duck -4dB',
       '90→160Hz 上升低频嗡鸣（含 7→16Hz 颤音与风压噪声）+ 开头一次高频金属“叮”作为合击信号（第二声“叮”由程序在 +0.40s 单独播 fast_windup 完成）+ 渐强小鼓滚奏；总长 0.95s',
       max_inst=1, duck_db=-4.0, bus='sfx_warning'),
    _s('slow_swing', 'attack.slow.swing', '慢刀挥击（风声）', 'attack_action', 'critical',
       '慢刀落刀前约 0.12s（= 起手 + 前摇 − 0.12s）；紧接着落刀帧播 impact.miss 或 hit.slow',
       '菜刀劈下的沉重风声：带通噪声 300→880→180Hz 扫频 + 低频气压 + 尾部 75→55Hz 闷震；0.26s，峰值 -6dBFS（让位给落刀重音）',
       max_inst=1, delay_ms=-120),
    _s('fast_swing', 'attack.fast.swing', '快刀挥击（金属寒光）', 'attack_action', 'important',
       '快刀落刀前约 0.06s；紧接着落刀帧播 impact.miss 或 hit.fast',
       '餐叉刺出的尖锐“唰”：高频扫频噪声 1600→5200→3000Hz + 3.3/4.7kHz 短金属余音；0.12s，峰值 -6dBFS',
       max_inst=1, delay_ms=-60),
    _s('slow_impact_miss', 'attack.slow.impact.miss', '慢刀落空“咚”', 'attack_action', 'critical',
       '慢刀落刀帧判定未命中（落空）时播放；命中时改播 hit.slow（二者互斥）',
       '沉重“咚”：115→42Hz 低频冲击（τ=0.18s）+ 木桌敲击（186/342Hz）+ 桌面共振余韵 + 灰尘木屑细响；0.68s',
       max_inst=1),
    _s('fast_impact_miss', 'attack.fast.impact.miss', '快刀落空“笃”', 'attack_action', 'critical',
       '快刀落刀帧判定未命中（落空）时播放；命中时改播 hit.fast（二者互斥）',
       '短促“笃”：330→450Hz 木面敲击 + 1.76kHz 餐叉非谐金属余音（轻微拍频）+ 桌面小尘；0.34s',
       max_inst=1),
    _s('dual_clash', 'attack.dual.clash', '双刀合击落刀重音', 'attack_action', 'critical',
       '双刀合击的第二刀落刀帧（较晚的那一刀）；两刀各自的 impact.miss / hit 照常播放，本音作为合击重音叠加',
       '重“咚”+ 金属“锵”（780/1310/2110/3330Hz）+ 高频钟琴 C7 重音；0.60s',
       max_inst=1),
    # ---------------- 命中 / 心 ----------------
    _s('hit_fast', 'hit.fast', '快刀命中', 'hit', 'critical',
       '快刀落刀帧判定命中时播放（替代 fast_impact_miss）',
       '“噗”气声 + 140→50Hz 低音撞击 + 小鸟“啾！”（2300→820Hz 下滑）+ 羽毛扑腾（1.3–5.2kHz 调幅噪声）；0.52s；卡通无血腥',
       max_inst=1, duck_db=-2.0),
    _s('hit_slow', 'hit.slow', '慢刀命中', 'hit', 'critical',
       '慢刀落刀帧判定命中时播放（替代 slow_impact_miss）',
       '更重的“咚”（110→36Hz）+ 拍击声 + 小鸟“啾”（2000→650Hz）+ 羽毛炸开 + 两颗小星星“叮铃”；0.62s；卡通无血腥',
       max_inst=1, duck_db=-2.0),
    _s('heart_lost', 'heart.lost', '掉心碎裂', 'hit', 'important',
       '命中音之后 +100ms 播放（每次扣心都播）；与 hit.* 叠加',
       '玻璃碎裂小叮（2900/3700/5200/2350Hz 错落短音）+ 下行小三度 G5→E5 钟琴；0.42s',
       max_inst=1, delay_ms=100),
    _s('heart_last_warn', 'heart.last_warn', '最后一颗心警告', 'hit', 'important',
       '心数从 2 降到 1（进入最后一颗心）时，在命中音之后 +350ms 播放（与 heart_lost 稍错开）；之后每局仅一次',
       '两声低沉心跳（88→42Hz，0s 与 0.26s）+ 极轻小二度 E5+F5 紧张颤音；0.75s；不惊吓，只提醒',
       max_inst=1, delay_ms=350),
    # ---------------- 小鸟身法 ----------------
    _s('bird_run_loop', 'bird.run', '小鸟奔跑脚步（循环）', 'movement', 'secondary',
       '小鸟处于奔跑状态（拖动移动）时循环播放；停止移动 / 冲刺 / 扑跃 / 被击中 / 暂停时淡出停止',
       '0.5 秒无缝循环：6 步小碎步（约 12 步/秒）带通噪声 1.7–4.3kHz + 轻脚步低频 + 极轻羽毛底噪；峰值 -13dBFS，游戏内音量建议 0.25–0.35',
       max_inst=1, loop=True, loop_len_s=0.5, bus='sfx'),
    _s('bird_dash', 'bird.dash', '冲刺“嗖”', 'movement', 'important',
       '冲刺触发帧（推外圈达到阈值）',
       '短促“嗖”：扫频噪声 480→4400→2800Hz + 卡通 zip 音 540→1900Hz + 起跑翅膀“扑”；0.34s',
       max_inst=1),
    _s('bird_jump', 'bird.jump', '扑跃起跳“扑”', 'movement', 'important',
       '轻点触发扑跃的起跳帧',
       '翅膀“扑”两下（380–2300Hz 噪声脉冲，0s 与 0.065s）+ 轻快上滑 boing 380→780Hz；0.26s',
       max_inst=1),
    _s('bird_land', 'bird.land', '扑跃落地“哒”', 'movement', 'secondary',
       '扑跃落地帧（含落地前被击中取消时可选播放）',
       '轻“哒”：185→105Hz 短触地 + 小烟尘噪声 0.7–3.2kHz；0.18s',
       max_inst=1),
    _s('bird_jump_over_fast', 'bird.jump_over_fast', '扑跃越过快刀', 'movement', 'important',
       '扑跃空中免疫快刀判定成功帧（叉子从鸟身下穿过）；与“越过！”UI 同步',
       '翅膀“扑” + 清脆两连“叮”C7→E7 + 高音 G7 尾音；0.42s',
       max_inst=1),
    _s('cooldown_deny', 'cooldown.deny', '身法冷却中尝试', 'movement', 'secondary',
       '冲刺或扑跃处于冷却时再次尝试触发（外圈/轻点被拒）',
       '很轻的闷“嗒”：250Hz 短脉冲 + 低通噪声 0.7–2.2kHz；0.12s，峰值 -12dBFS',
       max_inst=1, cooldown_ms=120),
    # ---------------- 进食 / 得分 ----------------
    _s('eat_crumb', 'eat.crumb', '面包屑“咔嚓”', 'eat', 'important',
       '吃到面包屑的啄食帧；普通食物音按连击升调（每 2 连击 +1 半音，上限 +6）',
       '清脆“咔嚓”：3 个高频噪声脉冲（2.3–7.8kHz）+ 1kHz 啄食短音；0.17s；基准音高 C6 1046Hz',
       max_inst=2, pitch='combo: +1 semitone per 2 combo, cap +6'),
    _s('eat_biscuit', 'eat.biscuit', '饼干屑“咔嚓”', 'eat', 'important',
       '吃到饼干屑的啄食帧；按连击升调（同上）',
       '更厚实的“咔嚓”：4 个噪声脉冲（1.4–5.6kHz）+ 392Hz 实体感；0.20s',
       max_inst=2, pitch='combo: +1 semitone per 2 combo, cap +6'),
    _s('eat_rice', 'eat.rice', '米粒软“啵”', 'eat', 'important',
       '吃到米粒的啄食帧；按连击升调（同上）',
       '软糯轻“啵”：880→1280→1100Hz 短滑音 + 3–7kHz 轻啄声；0.17s',
       max_inst=2, pitch='combo: +1 semitone per 2 combo, cap +6'),
    _s('eat_cheese', 'eat.cheese', '芝士粒“咚”', 'eat', 'important',
       '吃到芝士粒的啄食帧（P1 完整版食物）；不随连击变调',
       'Q 弹“咚”：260→120Hz 低弹 + 320→640→520Hz boing + 轻 pop；0.32s',
       max_inst=2),
    _s('eat_jam', 'eat.jam', '草莓酱滴“啵”', 'eat', 'important',
       '吃到草莓酱滴的啄食帧（P1 完整版食物）；不随连击变调',
       '“啵”泡泡破：300→1050→520Hz 滑音 + G6 钟琴共振 + 第二小泡 + 果冻气泡细响；0.34s',
       max_inst=2),
    _s('eat_golden', 'eat.golden', '金蛋糕“叮铃”', 'eat', 'important',
       '吃到金黄蛋糕屑的啄食帧；不随连击变调',
       '“叮铃”上行钟琴琶音 C7-E7-G7-C8 + 暖垫底 C 大调 + 高频星屑闪光 + 高音点缀；0.85s',
       max_inst=1, duck_db=-2.0),
    _s('new_flavor_ding', 'eat.new_flavor', '新口味短“叮”', 'eat', 'important',
       '吃到本局第一次出现的口味时，在食物音之后 +60ms 叠加',
       'E7+G7 双音 + C8 上行 + 轻扫频闪光；0.45s',
       max_inst=1, delay_ms=60),
    _s('combo_up_1', 'combo.up', '连击 5 三连音', 'eat', 'important',
       '连击数达到 5 时（tier=1）；与“×1.5”横幅同步',
       '上行三连音 C6-E6-G6（木琴+钟琴）+ 轻扫频；0.42s', max_inst=1, tier=1, combo=5),
    _s('combo_up_2', 'combo.up', '连击 10 三连音', 'eat', 'important',
       '连击数达到 10 时（tier=2）；与“×2.0”横幅同步',
       '上行三连音 E6-G6-C7（木琴+钟琴）+ 轻扫频；0.42s', max_inst=1, tier=2, combo=10),
    _s('combo_up_3', 'combo.up', '连击 15 三连音', 'eat', 'important',
       '连击数达到 15 时（tier=3）；与“×2.5”横幅同步',
       '上行三连音 G6-C7-E7（木琴+钟琴）+ 轻扫频；0.42s', max_inst=1, tier=3, combo=15),
    _s('all_flavors', 'flavors.all', '吃齐全部口味琶音', 'eat', 'important',
       '本局吃齐全部口味（MVP 4/4 或完整版 6/6）时立即播放；与“吃遍全部！+奖励”横幅同步',
       'C 大调七音上行琶音 C6-E6-G6-C7-E7-G7-C8（钟琴+木琴）+ 暖垫 + 星屑 + 轻镲；1.05s',
       max_inst=1, duck_db=-2.0),
    _s('golden_spawn', 'golden.spawn', '金蛋糕落地“叮”', 'eat', 'important',
       '金黄蛋糕屑落地帧（食物可吃瞬间）；从出现起 4.5 秒倒计时环',
       'G7+C8 清亮钟琴“叮”+ 暖垫 + 星屑闪光；0.65s',
       max_inst=1),
    _s('golden_expire', 'golden.expire', '金蛋糕过期下行“叮…”', 'eat', 'secondary',
       '金蛋糕 4.5 秒未吃、缩小消失帧',
       'G6→E6→C6 三连下行钟琴，逐音减弱；0.70s，峰值 -8dBFS',
       max_inst=1),
    # ---------------- 躲避 / 奖励 ----------------
    _s('dodge_clean', 'dodge.clean', '干净躲避轻“嗖”', 'reward', 'secondary',
       '落刀判定后：小鸟不在危险区且本刀未命中（干净躲避）时，在落刀音后 +50ms 播放',
       '轻“嗖”风声：带通噪声 1500→3600→1300Hz 钟形包络；0.22s，峰值 -9dBFS',
       max_inst=1, delay_ms=50),
    _s('dodge_reward', 'dodge.reward', '闪避奖励', 'reward', 'important',
       '干净躲避计数每满 3 次时，在 dodge_clean 之后 +80ms 播放；与“闪避奖励 +X”同步',
       '两连上行小叮 G6→C7 + 木琴 + 轻闪；0.42s',
       max_inst=1, delay_ms=80),
    _s('shield_block', 'shield.block', '护盾抵挡“啵”', 'reward', 'important',
       '护盾抵挡一次命中时（替代 hit.*，不扣心）；与粉色泡泡破裂同步',
       '泡泡“啵”：420→1150→480Hz 滑音 + E7/B7 钟琴余音 + 高频气泡细响 + 轻 pop；0.40s',
       max_inst=1),
    _s('speed_boost', 'speed.boost', '加速生效“呼”', 'reward', 'secondary',
       '吃到芝士粒后 2.5 秒加速窗口开始（或吃到瞬间 +150ms）',
       '短促“呼”：扫频噪声 380→3200→2600Hz + 上滑 600→1300Hz；0.40s',
       max_inst=1),
    # ---------------- 倒计时 / 收束 / 结算 ----------------
    _s('countdown_tick', 'countdown.tick', '最后 10 秒“滴”', 'timer', 'important',
       '剩余时间 10→4 秒，每秒整点（50.0–56.0s）播放一次',
       '短“滴”：A5 880Hz + 2/3 次谐波，指数衰减 35ms；0.13s，清晰不刺耳',
       max_inst=1),
    _s('countdown_final_3', 'countdown.final', '最后 3 秒“滴”（3）', 'timer', 'important',
       '剩余 3.0 秒（57.0s）播放；对应 remaining=3',
       '升调“滴”：C6 1046Hz，更亮更短促；0.18s', max_inst=1, remaining=3),
    _s('countdown_final_2', 'countdown.final', '最后 3 秒“滴”（2）', 'timer', 'important',
       '剩余 2.0 秒（58.0s）播放；对应 remaining=2',
       '升调“滴”：E6 1318Hz；0.18s', max_inst=1, remaining=2),
    _s('countdown_final_1', 'countdown.final', '最后 3 秒“滴”（1）', 'timer', 'important',
       '剩余 1.0 秒（59.0s）播放；对应 remaining=1',
       '升调“滴”：G6 1568Hz；0.18s', max_inst=1, remaining=1),
    _s('knife_down', 'timer.knife_down', '58.5 秒收刀“哐”', 'timer', 'critical',
       '局内时间 58.5 秒（停止起手 / 人类收刀动画开始）',
       '金属工具放下“哐”：520Hz 基频非谐金属泛音 + 700–3800Hz 敲击 + 105→48Hz 桌面轻震 + 36Hz 工具轻颤 + 轻气声“叹气”；0.75s',
       max_inst=1, duck_db=-2.0),
    _s('time_up', 'match.time_up', '60 秒到点“叮！”', 'timer', 'critical',
       '局内时间 60.0 秒（撑到收桌，还有心）；BGM 同一帧自然结束',
       '清脆“叮！”：C6-E6-G6-C7-G7 钟琴和弦齐鸣 + C 大调暖垫 + 星屑 + 高音三角铁；1.10s',
       max_inst=1),
    _s('fail_sting', 'match.fail', '心数归零失败长号', 'timer', 'critical',
       '第 3 颗心被打掉（心数归零）帧 +120ms 播放（命中音之后）；同时 BGM 150ms 淡出；约 +350ms 结算面板滑入并起播 bgm_result_fail',
       '卡通长号下行“哇-哇-哇——哇”：G3→E3→C3→C3 下滑，带颤音与低通；叠小鸟低落“啾…”与结尾闷鼓；1.55s；不恐怖、不悲情',
       max_inst=1, delay_ms=120),
    _s('result_score_tick', 'result.score_tick', '结算滚动计数“嘀”', 'result', 'secondary',
       '结算主分数 0.4 秒滚动上涨期间，每 40–50ms 触发一次（循环/重触发，最多 1 个实例）',
       '极短计数“嘀”：1650Hz + 2470Hz，10ms 衰减；0.055s，峰值 -12dBFS',
       max_inst=1, cooldown_ms=40),
    _s('result_score_finish', 'result.score_finish', '结算分数落定“叮”', 'result', 'important',
       '结算分数滚动停止帧（落定）',
       '清脆双音“叮”：C6+G6 + 高音 C7；0.60s', max_inst=1),
    _s('stinger_new_record', 'result.new_record', '新纪录号角', 'result', 'important',
       '结算判定破纪录、金色印章砸下帧（约分数落定后）',
       '小号角上行号角 C5-E5-G5-C6（带和声与颤音）+ 小鼓滚奏 + 镲 + 钟琴闪光 + 暖垫；2.00s',
       max_inst=1, duck_db=-3.0),
    # ---------------- UI ----------------
    _s('ui_click', 'ui.click', 'UI 点击', 'ui', 'ui',
       '所有普通按钮点击（再来一局、返回主页、设置项等）',
       '柔和清脆的小气泡“嗒”：980→700Hz 短滑音 + 2–6kHz 微噪声；0.08s', max_inst=2, bus='ui'),
    _s('ui_back', 'ui.back', 'UI 返回', 'ui', 'ui',
       '返回 / 关闭弹窗 / 次级按钮',
       '下行两连轻音 760→560Hz；0.16s', max_inst=1, bus='ui'),
    _s('ui_pause', 'ui.pause', '暂停', 'ui', 'ui',
       '点击暂停按钮（同时 BGM 降低 6dB 或暂停）',
       '下行软木琴两音 E6→C6；0.34s', max_inst=1, bus='ui'),
    _s('ui_resume', 'ui.resume', '恢复', 'ui', 'ui',
       '点击继续 / 关闭暂停面板',
       '上行软木琴两音 C6→E6；0.34s', max_inst=1, bus='ui'),
    _s('ui_start', 'ui.start', '开始游戏', 'ui', 'important',
       '主页点击“开始”/ 再来一局确认后、局内 0.0 秒之前（约提前 0.25s 也可）',
       '小风声 + 上行两连钟琴 C6→G6 + 高音 C7 + 暖垫；0.60s', max_inst=1, bus='ui'),
    _s('ui_toggle', 'ui.toggle', '开关切换', 'ui', 'ui',
       '设置里音效/震动等开关切换',
       '干脆的“嗒”：1150Hz + 1750Hz 短脉冲；0.09s', max_inst=2, bus='ui'),
    _s('ui_tip', 'ui.tip', '教学提示音', 'ui', 'ui',
       '教学文案气泡首次出现（6 条提示，每局仅首次各响一次；可与文字同步）',
       '柔和木琴双音 C6+E6；0.36s，峰值 -10dBFS', max_inst=1, bus='ui'),
]

# ---------------------------------------------------------------------------
# 事件映射（给程序直接查表：事件名 → 文件 / 行为）
# ---------------------------------------------------------------------------
EVENTS = {
    # ---- BGM ----
    'bgm.menu.play': {
        'type': 'bgm', 'bgm': 'bgm_menu_loop', 'loop': True, 'fade_in_ms': 300, 'fade_out_ms': 400,
        'desc': '进入主页/菜单时播放；切换到对局时 400ms 淡出',
    },
    'bgm.ingame.start': {
        'type': 'bgm', 'at': 'match_start (t = 0.0s)', 'stems': {'base': 'bgm_ingame_l0_base', 'drums': 'bgm_ingame_l1_drums',
                                 'bass': 'bgm_ingame_l2_bass', 'tension': 'bgm_ingame_l3_tension'},
        'alt_single': 'bgm_ingame_full', 'loop': False, 'length_s': 60.0,
        'phase_layers': {k: v['layers'] for k, v in PHASE_LAYERS.items()},
        'desc': '对局开始（0.0s）：4 条 stem 同帧启动并保持样本级同步；按 phase_layers 设置各层音量；不循环，60.0s 自然结束。'
                '若平台不便同步多条音轨，可退化为直接播 bgm_ingame_full（会失去分层变化）',
    },
    'bgm.ingame.phase': {
        'type': 'bgm', 'param': 'phase ∈ P1|P2|P3|OUTRO', 'ramp_ms': 60,
        'desc': '对局进入新阶段时把对应层音量斜坡到目标值（见 PHASE_LAYERS）；只调音量，不重启、不跳转播放位置',
    },
    'bgm.ingame.duck': {
        'type': 'bgm', 'attack_ms': 20, 'release_ms': 250, 'stacking': 'max',
        'desc': '预警/命中触发时对 BGM 总线做闪避：慢刀/双刀 -4dB，快刀 -2dB，命中 -2dB，金蛋糕/全口味/新纪录 -2~-3dB；'
                '同时触发多个时取绝对值最大者（不叠加）；松开后 250ms 恢复',
    },
    'bgm.ingame.stop': {
        'type': 'bgm', 'fade_out_ms': 150,
        'desc': '提前失败（心归零）时立即 150ms 淡出并停止四条 stem，随后播 fail_sting；60.0s 到点则无需调用（自然播完）',
    },
    'bgm.result.win': {'type': 'bgm', 'bgm': 'bgm_result_win', 'loop': False, 'delay_ms': 250,
                       'desc': '撑到收桌：time_up 叮声之后约 0.25s 起播；结算面板滑入时'},
    'bgm.result.fail': {'type': 'bgm', 'bgm': 'bgm_result_fail', 'loop': False, 'delay_ms': 350,
                        'desc': '被赶下桌：fail_sting 起播后约 0.35s（结算面板滑入）起播'},
    # ---- 攻击 ----
    'attack.slow.windup': {
        'type': 'sfx', 'files_by_phase': {'P0': 'slow_windup_p0', 'P1': 'slow_windup_p1',
                                          'P2': 'slow_windup_p2', 'P3': 'slow_windup_p3'},
        'at': 'windup_start', 'duck_bgm_db': -4.0,
        'desc': '慢刀起手帧播放，按当前阶段选对应时长版本（1.40/1.30/1.20/1.10s）；',
    },
    'attack.slow.swing': {'type': 'sfx', 'file': 'slow_swing', 'at': 'impact_time - 0.12s', 'duck_bgm_db': 0.0},
    'attack.slow.impact.miss': {'type': 'sfx', 'file': 'slow_impact_miss', 'at': 'impact_time (未命中)', 'duck_bgm_db': 0.0},
    'attack.fast.windup': {'type': 'sfx', 'file': 'fast_windup', 'at': 'windup_start', 'duck_bgm_db': -2.0},
    'attack.fast.swing': {'type': 'sfx', 'file': 'fast_swing', 'at': 'impact_time - 0.06s', 'duck_bgm_db': 0.0},
    'attack.fast.impact.miss': {'type': 'sfx', 'file': 'fast_impact_miss', 'at': 'impact_time (未命中)', 'duck_bgm_db': 0.0},
    'attack.dual.windup': {
        'type': 'sfx', 'file': 'dual_windup', 'at': 'combo_start', 'duck_bgm_db': -4.0,
        'follow_up': [{'event': 'attack.fast.windup', 'delay_ms': 400}],
        'desc': '双刀合击起手（慢刀 0.0s + 快刀 0.40s）：播 dual_windup 替代 slow_windup；+0.40s 仍要播 fast_windup；'
                '两刀各自的 swing / impact.miss / hit 按落刀时间正常触发；第二刀落刀时叠加 dual_clash',
    },
    'attack.dual.clash': {'type': 'sfx', 'file': 'dual_clash', 'at': 'later_impact_time (= combo_start + 1.30s，合击慢刀落刀帧)', 'duck_bgm_db': 0.0},
    # ---- 命中 ----
    'hit.fast': {'type': 'sfx', 'file': 'hit_fast', 'at': 'impact_time (命中)', 'duck_bgm_db': -2.0,
                 'follow_up': [{'event': 'heart.lost', 'delay_ms': 100}],
                 'desc': '命中后 +100ms 播 heart.lost；若这次命中后只剩 1 心，再 +350ms 播 heart.last_warn；若归零，+120ms 播 match.fail 并停止 BGM'},
    'hit.slow': {'type': 'sfx', 'file': 'hit_slow', 'at': 'impact_time (命中)', 'duck_bgm_db': -2.0,
                 'follow_up': [{'event': 'heart.lost', 'delay_ms': 100}],
                 'desc': '命中后 +100ms 播 heart.lost；若这次命中后只剩 1 心，再 +350ms 播 heart.last_warn；若归零，+120ms 播 match.fail 并停止 BGM'},
    'heart.lost': {'type': 'sfx', 'file': 'heart_lost', 'at': 'hit + 100ms'},
    'heart.last_warn': {'type': 'sfx', 'file': 'heart_last_warn', 'at': 'hit + 350ms (hearts becomes 1, once per run)'},
    # ---- 身法 ----
    'bird.run': {'type': 'sfx', 'file': 'bird_run_loop', 'loop': True, 'fade_in_ms': 40, 'fade_out_ms': 60,
                 'desc': '奔跑状态开始时 loop 播放（建议音量 0.3），停止移动/冲刺/扑跃/被击中/暂停时淡出停止'},
    'bird.dash': {'type': 'sfx', 'file': 'bird_dash', 'at': 'dash_trigger'},
    'bird.jump': {'type': 'sfx', 'file': 'bird_jump', 'at': 'jump_takeoff'},
    'bird.land': {'type': 'sfx', 'file': 'bird_land', 'at': 'land_frame'},
    'bird.jump_over_fast': {'type': 'sfx', 'file': 'bird_jump_over_fast', 'at': 'fast_attack_immuned_by_air'},
    'cooldown.deny': {'type': 'sfx', 'file': 'cooldown_deny', 'at': 'dash/jump pressed while cooldown', 'cooldown_ms': 120},
    # ---- 进食 / 得分 ----
    'eat.crumb': {'type': 'sfx', 'file': 'eat_crumb', 'at': 'eat_frame', 'pitch_by_combo': {'per': 2, 'semitones': 1, 'cap': 6}},
    'eat.biscuit': {'type': 'sfx', 'file': 'eat_biscuit', 'at': 'eat_frame', 'pitch_by_combo': {'per': 2, 'semitones': 1, 'cap': 6}},
    'eat.rice': {'type': 'sfx', 'file': 'eat_rice', 'at': 'eat_frame', 'pitch_by_combo': {'per': 2, 'semitones': 1, 'cap': 6}},
    'eat.cheese': {'type': 'sfx', 'file': 'eat_cheese', 'at': 'eat_frame'},
    'eat.jam': {'type': 'sfx', 'file': 'eat_jam', 'at': 'eat_frame'},
    'eat.golden': {'type': 'sfx', 'file': 'eat_golden', 'at': 'eat_frame', 'duck_bgm_db': -2.0},
    'eat.new_flavor': {'type': 'sfx', 'file': 'new_flavor_ding', 'at': 'eat + 60ms', 'when': 'first time this flavor eaten this run'},
    'combo.up': {'type': 'sfx', 'file_by_tier': {1: 'combo_up_1', 2: 'combo_up_2', 3: 'combo_up_3'},
                 'when': 'combo hits 5 / 10 / 15'},
    'flavors.all': {'type': 'sfx', 'file': 'all_flavors', 'when': 'all flavors eaten (4/4 MVP, 6/6 full)', 'duck_bgm_db': -2.0},
    'golden.spawn': {'type': 'sfx', 'file': 'golden_spawn', 'at': 'golden_food_landed'},
    'golden.expire': {'type': 'sfx', 'file': 'golden_expire', 'at': 'golden_food_expired (4.5s)'},
    # ---- 躲避 / 奖励 ----
    'dodge.clean': {'type': 'sfx', 'file': 'dodge_clean', 'at': 'impact + 50ms (未命中且小鸟安全)'},
    'dodge.reward': {'type': 'sfx', 'file': 'dodge_reward', 'at': 'dodge.clean + 80ms', 'when': 'dodgeStreak % 3 == 0'},
    'shield.block': {'type': 'sfx', 'file': 'shield_block', 'at': 'hit_blocked_by_shield'},
    'speed.boost': {'type': 'sfx', 'file': 'speed_boost', 'at': 'speed_buff_start'},
    # ---- 计时 / 结算 ----
    'countdown.tick': {'type': 'sfx', 'file': 'countdown_tick', 'when': 'remaining in {10,9,8,7,6,5,4} (整秒)'},
    'countdown.final': {'type': 'sfx', 'file_by_remaining': {3: 'countdown_final_3', 2: 'countdown_final_2', 1: 'countdown_final_1'},
                        'when': 'remaining in {3,2,1}'},
    'timer.knife_down': {'type': 'sfx', 'file': 'knife_down', 'at': 't = 58.5s', 'duck_bgm_db': -2.0},
    'match.time_up': {'type': 'sfx', 'file': 'time_up', 'at': 't = 60.0s (hearts >= 1)'},
    'match.fail': {'type': 'sfx', 'file': 'fail_sting', 'at': 'hit + 120ms (hearts == 0)', 'delay_ms': 120, 'also': 'bgm.ingame.stop (150ms 淡出)'},
    'result.score_tick': {'type': 'sfx', 'file': 'result_score_tick', 'when': 'score_roll (分数滚动期间)', 'repeat_ms': 45, 'max_inst': 1},
    'result.score_finish': {'type': 'sfx', 'file': 'result_score_finish', 'at': 'score_roll_end'},
    'result.new_record': {'type': 'sfx', 'file': 'stinger_new_record', 'at': 'new_record_stamp', 'duck_bgm_db': -3.0},
    # ---- UI ----
    'ui.click': {'type': 'sfx', 'file': 'ui_click', 'at': 'button_click'},
    'ui.back': {'type': 'sfx', 'file': 'ui_back', 'at': 'back / close_pressed'},
    'ui.pause': {'type': 'sfx', 'file': 'ui_pause', 'at': 'pause_pressed'},
    'ui.resume': {'type': 'sfx', 'file': 'ui_resume', 'at': 'resume_pressed'},
    'ui.start': {'type': 'sfx', 'file': 'ui_start', 'at': 'start_pressed / retry_confirmed'},
    'ui.toggle': {'type': 'sfx', 'file': 'ui_toggle', 'at': 'toggle_changed'},
    'ui.tip': {'type': 'sfx', 'file': 'ui_tip', 'at': 'tutorial_tip_shown (每条首次)', 'when': 'tutorial_tip_shown (每条首次)'},
}

# ---------------------------------------------------------------------------
# 混音 / 技术规格
# ---------------------------------------------------------------------------
MIX = {
    'sample_rate': 48000,
    'bit_depth_master': 16,
    'masters': {'bgm': 'WAV PCM 16-bit 48kHz stereo', 'sfx': 'WAV PCM 16-bit 48kHz mono'},
    'runtime_exports': {
        'bgm': '主用 OGG Vorbis q6 (48kHz stereo)；全部曲目另导出 MP3 256kbps 兜底（iOS Safari 等不支持 Ogg 的平台用）',
        'sfx': '主用 OGG Vorbis q5 (48kHz mono)；全部音效另导出 MP3 192kbps 兜底',
    },
    'loudness': {
        'bgm_ingame_full_integrated_lufs': -17.0,
        'bgm_ingame_full_true_peak_dbfs': -1.5,
        'bgm_menu_loop_integrated_lufs': -19.0,
        'bgm_result_win_integrated_lufs': -16.0,
        'bgm_result_fail_integrated_lufs': -18.0,
        'sfx_metric': '峰值归一 + 400ms 最大瞬时响度（LUFS, BS.1770 K 加权）校核',
        'sfx_peak_by_priority': {'critical': '-3.0 ~ -1.0 dBFS', 'important': '-6.0 ~ -2.5 dBFS',
                                 'secondary': '-13.0 ~ -8.0 dBFS', 'ui': '-12.0 ~ -9.0 dBFS'},
        'sfx_momentary_reference': {'critical_warning': '-15 ~ -13 LUFS', 'critical_impact_hit': '-19 ~ -15 LUFS',
                                    'important_eat_reward': '-24 ~ -10 LUFS', 'secondary': '-33 ~ -25 LUFS', 'ui': '-33 ~ -21 LUFS'},
        'ceiling': -1.0,
    },
    'channels': {'bgm': 2, 'sfx': 1, 'ui': 1},
    'buses': {
        'bgm': {'gain_db': 0.0, 'note': '四条 stem 等增益 0dB 相加即满配混音；游戏内可按设置整体再调'},
        'sfx': {'gain_db': 0.0},
        'sfx_warning': {'gain_db': 0.0, 'note': '预警专用总线，永远不被截断；不参与低优先级闪避'},
        'ui': {'gain_db': 0.0},
    },
    'voice_limits': {
        'max_sfx_voices': 12,
        'reserved_warning_voices': 3,
        'note': '12 个 SFX 发声槽中 3 个预留给 critical 预警/命中/计时；普通音效最多占 9 个',
    },
    'voice_stealing': [
        '只有新音效优先级高于或等于被抢占者时才允许抢占；先抢最低优先级中最早发声且已播放超过 40ms 的实例',
        '永不被抢占（播放中）：attack.slow.windup / attack.fast.windup / attack.dual.windup / attack.*.impact.miss / hit.fast / hit.slow / match.time_up / match.fail / timer.knife_down',
        '可被抢占：bird.run（循环，优先级最低）、cooldown.deny、dodge.clean、golden.expire、result.score_tick、ui.*（UI 仅在非对局界面播放）',
        '同事件重触发：超过 max_inst 时抢占该事件最早的实例（如 eat.* 最多 2 个并发；combo.up 立即替换上一个）',
        '被抢占的实例做 8–12ms 快速淡出，避免爆音',
    ],
    'bgm_duck': {
        'slow_windup_db': -4.0, 'dual_windup_db': -4.0, 'fast_windup_db': -2.0,
        'hit_db': -2.0, 'golden_eat_db': -2.0, 'flavors_all_db': -2.0, 'new_record_db': -3.0,
        'attack_ms': 20, 'release_ms': 250, 'stacking': '取绝对值最大，不叠加',
        'note': '慢刀“嗡”必须清晰：预警期间 BGM 降 4dB；快刀“叮”高频穿透力强，降 2dB 即可',
    },
    'bgm_sfx_relation': {
        'bgm_full_lufs': -17.0,
        'sfx_warning_momentary_lufs': '-15 ~ -13',
        'sfx_impact_hit_momentary_lufs': '-19 ~ -15',
        'note': '满配 BGM -17 LUFS 时，预警音瞬时响度约 -15~-13 LUFS（高出 2~4 LU），叠加 -4dB duck 后实际高出 6~8 LU，保证一耳朵听清；'
                '普通进食音约 -22~-20 LUFS（低于 BGM 0~3 LU，靠高频瞬态穿透，不盖住音乐）',
    },
    'bgm_phase_switch': {
        'ramp_ms': 60,
        'note': '切换层时只做音量斜坡，不重启播放；建议在阶段时间点（10/25/45s）直接斜坡，或延后到最近一拍（≤0.375s）',
    },
    'pause_behavior': '暂停时 BGM 暂停（保留播放位置）或降 -6dB，SFX 停止并重置 bird.run 循环；恢复时播 ui.resume',
    'sfx_volume_setting': '设置中“音效开关”同时静音 sfx + ui 总线（预警音属于 sfx_warning，是否随开关静音由产品决定；默认跟随音效开关，但建议保留预警音不可关闭的选项——设计案“不依赖音频也能玩”允许关闭）',
    'mute_bgm_setting': '设置中“音乐开关”静音 bgm 总线',
}

# 命名规范说明（写入 manifest 与文档）
NAMING = {
    'event_pattern': '<域>.<对象>.<动作>[.<子类型>]',
    'domains': ['bgm', 'attack', 'hit', 'heart', 'bird', 'cooldown', 'eat', 'combo', 'flavors', 'dodge',
                'shield', 'speed', 'golden', 'countdown', 'timer', 'match', 'result', 'ui'],
    'file_pattern': 'bgm_<场景>_<用途>.wav | sfx 文件 = <对象>_<动作>[_<变体/阶段>].wav',
    'phase_suffix': ['_p0', '_p1', '_p2', '_p3', '_3', '_2', '_1'],
    'rules': [
        '全部小写英文 + 下划线；不使用空格、中文、大写字母',
        '事件名点分命名空间：域.对象.动作（如 attack.slow.windup、eat.crumb、result.new_record）',
        '同一事件多阶段/多档位文件用后缀区分：slow_windup_p0..p3、combo_up_1..3、countdown_final_3..1',
        '运行期文件：assets/audio/export/{bgm,sfx}/*.ogg（主）+ *.mp3（兜底）；源文件：assets/audio/{bgm,sfx}/*.wav；合成脚本：assets/audio/source/*.py',
    ],
}
