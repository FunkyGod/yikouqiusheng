# 《一口求生》音频自检报告

- 生成时间：2026-12-26 20:55:10
- BGM：8 首（含 4 条局内 stem + 满配），SFX：55 个，事件：55 条；格式：WAV 母带 + OGG（主）+ MP3（兜底）
- 检查结果：**15/15 通过**

## 检查项

| 结果 | 检查项 | 实测 |
|---|---|---|
| ✅ 通过 | manifest 引用的 WAV/OGG/MP3 全部存在 | 0 missing: [] |
| ✅ 通过 | 局内 4 条 stem + full 均为 60.000s / 48kHz（2,880,000 样本） | len=2880000 |
| ✅ 通过 | full = 四层 stem 之和（16bit 舍入误差内） | max_diff=0.00006, corr=1.000000 |
| ✅ 通过 | 菜单循环 32.000s 且首尾连续（无缝） | len=1536000, seam_jump=0.00195, mean_step=0.00709 |
| ✅ 通过 | 全部 WAV 无削波（峰值 ≤ -0.5 dBFS） | [] |
| ✅ 通过 | 全部 WAV 无 NaN/Inf | [] |
| ✅ 通过 | 全部 WAV 直流偏移可忽略（< 0.01） | [] |
| ✅ 通过 | 全部 63 个 OGG 可读、时长与 WAV 一致、48kHz/声道正确 | [] |
| ✅ 通过 | 全部 63 个 MP3 兜底可读、时长误差 ≤ 0.15s、48kHz/声道正确 | [] |
| ✅ 通过 | 快慢刀预警：频谱质心比 ≥ 5× | slow_centroid=186Hz, fast_centroid=2011Hz, ratio=10.8x |
| ✅ 通过 | 快慢刀预警：时长比 ≥ 5× | slow=1.40s, fast=0.16s, ratio=8.8x |
| ✅ 通过 | 慢刀预警音高随内圈收缩上升 | start_f0=100.0Hz → end_f0=140.0Hz |
| ✅ 通过 | 事件表引用的音频 id 全部存在 | [] |
| ✅ 通过 | 全部 SFX 至少被一个事件引用 | [] |
| ✅ 通过 | SFX 事件名与 sfx[].event 一一对应 |  |

## BGM 实测

| 文件 | 时长(s) | BPM | 调性 | 声道 | 峰值(dBFS) | 积分响度(LUFS) | 最大瞬时(LUFS) | 循环 |
|---|---:|---:|---|---:|---:|---:|---:|---|
| bgm_ingame_full | 60.000 | 160 | C 大调 | 2 | -1.98 | -17.00 | -13.41 | 否 |
| bgm_ingame_l0_base | 60.000 | 160 | C 大调 | 2 | -8.18 | -19.91 | -15.25 | 否 |
| bgm_ingame_l1_drums | 60.000 | 160 | C 大调 | 2 | -4.36 | -23.39 | -20.08 | 否 |
| bgm_ingame_l2_bass | 60.000 | 160 | C 大调 | 2 | -15.02 | -25.82 | -22.44 | 否 |
| bgm_ingame_l3_tension | 60.000 | 160 | C 大调 | 2 | -12.19 | -26.89 | -19.43 | 否 |
| bgm_menu_loop | 32.000 | 120 | C 大调 | 2 | -5.19 | -19.00 | -15.60 | 是 |
| bgm_result_win | 5.200 | 150 | C 大调 | 2 | -3.61 | -16.00 | -12.70 | 否 |
| bgm_result_fail | 4.600 | 96 | A 小调 | 2 | -2.95 | -18.00 | -14.57 | 否 |

## SFX 实测

| id | 事件名 | 名称 | 时长(s) | 峰值(dBFS) | 最大瞬时(LUFS) | 优先级 | 触发 |
|---|---|---|---:|---:|---:|---|---|
| slow_windup_p0 | attack.slow.windup | 慢刀起手（P0 1.40s） | 1.400 | -3.00 | -14.62 | critical | 慢刀起手帧（前摇开始），P0 阶段（0–10s）使用；同时触发 BGM duck -4dB |
| slow_windup_p1 | attack.slow.windup | 慢刀起手（P1 1.30s） | 1.300 | -3.00 | -14.35 | critical | 慢刀起手帧，P1 阶段（10–25s）使用；BGM duck -4dB |
| slow_windup_p2 | attack.slow.windup | 慢刀起手（P2 1.20s） | 1.200 | -3.00 | -13.61 | critical | 慢刀起手帧，P2 阶段（25–45s）使用；BGM duck -4dB |
| slow_windup_p3 | attack.slow.windup | 慢刀起手（P3 1.10s） | 1.100 | -3.00 | -13.86 | critical | 慢刀起手帧，P3 阶段（45–58.5s）使用；BGM duck -4dB |
| fast_windup | attack.fast.windup | 快刀起手“叮！” | 0.160 | -1.00 | -16.32 | critical | 快刀起手帧（前摇开始），任何阶段使用；双刀合击时在合击开始 +0.40s 播放；BGM duck -2dB |
| dual_windup | attack.dual.windup | 双刀合击起手 | 0.950 | -2.00 | -16.34 | critical | 双刀合击起手帧（慢刀 0.0s 与快刀 0.40s 同起）；替代本次的 slow_windup，快刀起手仍单独播 fast_windup；BGM duck -4dB |
| slow_swing | attack.slow.swing | 慢刀挥击（风声） | 0.260 | -6.00 | -23.97 | critical | 慢刀落刀前约 0.12s（= 起手 + 前摇 − 0.12s）；紧接着落刀帧播 impact.miss 或 hit.slow |
| fast_swing | attack.fast.swing | 快刀挥击（金属寒光） | 0.120 | -6.00 | -26.86 | important | 快刀落刀前约 0.06s；紧接着落刀帧播 impact.miss 或 hit.fast |
| slow_impact_miss | attack.slow.impact.miss | 慢刀落空“咚” | 0.680 | -1.00 | -18.13 | critical | 慢刀落刀帧判定未命中（落空）时播放；命中时改播 hit.slow（二者互斥） |
| fast_impact_miss | attack.fast.impact.miss | 快刀落空“笃” | 0.340 | -1.50 | -21.03 | critical | 快刀落刀帧判定未命中（落空）时播放；命中时改播 hit.fast（二者互斥） |
| dual_clash | attack.dual.clash | 双刀合击落刀重音 | 0.600 | -1.00 | -17.47 | critical | 双刀合击的第二刀落刀帧（较晚的那一刀）；两刀各自的 impact.miss / hit 照常播放，本音作为合击重音叠加 |
| hit_fast | hit.fast | 快刀命中 | 0.520 | -1.00 | -16.87 | critical | 快刀落刀帧判定命中时播放（替代 fast_impact_miss） |
| hit_slow | hit.slow | 慢刀命中 | 0.620 | -1.00 | -15.57 | critical | 慢刀落刀帧判定命中时播放（替代 slow_impact_miss） |
| heart_lost | heart.lost | 掉心碎裂 | 0.420 | -4.00 | -16.59 | important | 命中音之后 +100ms 播放（每次扣心都播）；与 hit.* 叠加 |
| heart_last_warn | heart.last_warn | 最后一颗心警告 | 0.750 | -5.00 | -19.54 | important | 心数从 2 降到 1（进入最后一颗心）时，在命中音之后 +350ms 播放（与 heart_lost 稍错开）；之后每局仅一次 |
| bird_run_loop | bird.run | 小鸟奔跑脚步（循环） | 0.500 | -13.00 | -30.17 | secondary | 小鸟处于奔跑状态（拖动移动）时循环播放；停止移动 / 冲刺 / 扑跃 / 被击中 / 暂停时淡出停止 |
| bird_dash | bird.dash | 冲刺“嗖” | 0.340 | -3.00 | -19.90 | important | 冲刺触发帧（推外圈达到阈值） |
| bird_jump | bird.jump | 扑跃起跳“扑” | 0.260 | -3.50 | -20.74 | important | 轻点触发扑跃的起跳帧 |
| bird_land | bird.land | 扑跃落地“哒” | 0.180 | -8.00 | -27.70 | secondary | 扑跃落地帧（含落地前被击中取消时可选播放） |
| bird_jump_over_fast | bird.jump_over_fast | 扑跃越过快刀 | 0.420 | -3.50 | -14.24 | important | 扑跃空中免疫快刀判定成功帧（叉子从鸟身下穿过）；与“越过！”UI 同步 |
| cooldown_deny | cooldown.deny | 身法冷却中尝试 | 0.120 | -12.00 | -32.43 | secondary | 冲刺或扑跃处于冷却时再次尝试触发（外圈/轻点被拒） |
| eat_crumb | eat.crumb | 面包屑“咔嚓” | 0.170 | -3.50 | -21.69 | important | 吃到面包屑的啄食帧；普通食物音按连击升调（每 2 连击 +1 半音，上限 +6） |
| eat_biscuit | eat.biscuit | 饼干屑“咔嚓” | 0.200 | -3.50 | -23.24 | important | 吃到饼干屑的啄食帧；按连击升调（同上） |
| eat_rice | eat.rice | 米粒软“啵” | 0.170 | -4.00 | -21.00 | important | 吃到米粒的啄食帧；按连击升调（同上） |
| eat_cheese | eat.cheese | 芝士粒“咚” | 0.320 | -3.50 | -18.04 | important | 吃到芝士粒的啄食帧（P1 完整版食物）；不随连击变调 |
| eat_jam | eat.jam | 草莓酱滴“啵” | 0.340 | -3.50 | -18.57 | important | 吃到草莓酱滴的啄食帧（P1 完整版食物）；不随连击变调 |
| eat_golden | eat.golden | 金蛋糕“叮铃” | 0.850 | -2.50 | -11.27 | important | 吃到金黄蛋糕屑的啄食帧；不随连击变调 |
| new_flavor_ding | eat.new_flavor | 新口味短“叮” | 0.450 | -5.00 | -16.37 | important | 吃到本局第一次出现的口味时，在食物音之后 +60ms 叠加 |
| combo_up_1 | combo.up | 连击 5 三连音 | 0.420 | -4.00 | -14.38 | important | 连击数达到 5 时（tier=1）；与“×1.5”横幅同步 |
| combo_up_2 | combo.up | 连击 10 三连音 | 0.420 | -4.00 | -14.89 | important | 连击数达到 10 时（tier=2）；与“×2.0”横幅同步 |
| combo_up_3 | combo.up | 连击 15 三连音 | 0.420 | -4.00 | -13.90 | important | 连击数达到 15 时（tier=3）；与“×2.5”横幅同步 |
| all_flavors | flavors.all | 吃齐全部口味琶音 | 1.050 | -2.50 | -10.90 | important | 本局吃齐全部口味（MVP 4/4 或完整版 6/6）时立即播放；与“吃遍全部！+奖励”横幅同步 |
| golden_spawn | golden.spawn | 金蛋糕落地“叮” | 0.650 | -4.00 | -14.26 | important | 金黄蛋糕屑落地帧（食物可吃瞬间）；从出现起 4.5 秒倒计时环 |
| golden_expire | golden.expire | 金蛋糕过期下行“叮…” | 0.700 | -8.00 | -17.78 | secondary | 金蛋糕 4.5 秒未吃、缩小消失帧 |
| dodge_clean | dodge.clean | 干净躲避轻“嗖” | 0.220 | -9.00 | -25.33 | secondary | 落刀判定后：小鸟不在危险区且本刀未命中（干净躲避）时，在落刀音后 +50ms 播放 |
| dodge_reward | dodge.reward | 闪避奖励 | 0.420 | -4.50 | -16.00 | important | 干净躲避计数每满 3 次时，在 dodge_clean 之后 +80ms 播放；与“闪避奖励 +X”同步 |
| shield_block | shield.block | 护盾抵挡“啵” | 0.400 | -3.50 | -19.78 | important | 护盾抵挡一次命中时（替代 hit.*，不扣心）；与粉色泡泡破裂同步 |
| speed_boost | speed.boost | 加速生效“呼” | 0.400 | -5.00 | -19.97 | secondary | 吃到芝士粒后 2.5 秒加速窗口开始（或吃到瞬间 +150ms） |
| countdown_tick | countdown.tick | 最后 10 秒“滴” | 0.130 | -4.00 | -21.24 | important | 剩余时间 10→4 秒，每秒整点（50.0–56.0s）播放一次 |
| countdown_final_3 | countdown.final | 最后 3 秒“滴”（3） | 0.180 | -4.00 | -21.83 | important | 剩余 3.0 秒（57.0s）播放；对应 remaining=3 |
| countdown_final_2 | countdown.final | 最后 3 秒“滴”（2） | 0.180 | -4.00 | -21.05 | important | 剩余 2.0 秒（58.0s）播放；对应 remaining=2 |
| countdown_final_1 | countdown.final | 最后 3 秒“滴”（1） | 0.180 | -4.00 | -19.96 | important | 剩余 1.0 秒（59.0s）播放；对应 remaining=1 |
| knife_down | timer.knife_down | 58.5 秒收刀“哐” | 0.750 | -2.00 | -18.68 | critical | 局内时间 58.5 秒（停止起手 / 人类收刀动画开始） |
| time_up | match.time_up | 60 秒到点“叮！” | 1.100 | -2.00 | -14.63 | critical | 局内时间 60.0 秒（撑到收桌，还有心）；BGM 同一帧自然结束 |
| fail_sting | match.fail | 心数归零失败长号 | 1.550 | -2.50 | -10.77 | critical | 第 3 颗心被打掉（心数归零）帧 +120ms 播放（命中音之后）；同时 BGM 150ms 淡出；约 +350ms 结算面板滑入并起播 bgm_result_fail |
| result_score_tick | result.score_tick | 结算滚动计数“嘀” | 0.055 | -12.00 | -33.59 | secondary | 结算主分数 0.4 秒滚动上涨期间，每 40–50ms 触发一次（循环/重触发，最多 1 个实例） |
| result_score_finish | result.score_finish | 结算分数落定“叮” | 0.600 | -4.50 | -16.30 | important | 结算分数滚动停止帧（落定） |
| stinger_new_record | result.new_record | 新纪录号角 | 2.000 | -2.00 | -9.52 | important | 结算判定破纪录、金色印章砸下帧（约分数落定后） |
| ui_click | ui.click | UI 点击 | 0.080 | -10.00 | -29.90 | ui | 所有普通按钮点击（再来一局、返回主页、设置项等） |
| ui_back | ui.back | UI 返回 | 0.160 | -10.00 | -26.54 | ui | 返回 / 关闭弹窗 / 次级按钮 |
| ui_pause | ui.pause | 暂停 | 0.340 | -9.00 | -20.95 | ui | 点击暂停按钮（同时 BGM 降低 6dB 或暂停） |
| ui_resume | ui.resume | 恢复 | 0.340 | -9.00 | -21.51 | ui | 点击继续 / 关闭暂停面板 |
| ui_start | ui.start | 开始游戏 | 0.600 | -4.50 | -14.79 | important | 主页点击“开始”/ 再来一局确认后、局内 0.0 秒之前（约提前 0.25s 也可） |
| ui_toggle | ui.toggle | 开关切换 | 0.090 | -10.00 | -32.45 | ui | 设置里音效/震动等开关切换 |
| ui_tip | ui.tip | 教学提示音 | 0.360 | -10.00 | -22.48 | ui | 教学文案气泡首次出现（6 条提示，每局仅首次各响一次；可与文字同步） |
