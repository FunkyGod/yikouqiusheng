# 《一口求生》音效策划与制作规范

> 文档版本：**v1.0** ｜ 日期：2026-12-26 ｜ 对应策划案：`docs/game-design.md` v0.3  
> 岗位：音乐音效策划（BGM / SFX 设计、制作、接入长期负责）  
> 配套交付：`assets/audio/audio-manifest.json`（程序清单）· `assets/audio/preview.html`（试听台）· `assets/audio/audio-report.md`（实测报告）· `assets/audio/source/`（可复现合成脚本）

---

## 0. 一页速览

| 项目 | 交付结果 |
|---|---|
| 局内 BGM | **《偷吃进行曲》**：160 BPM · C 大调 · 4/4 · 40 小节 = **60.0 秒**；**同曲 4 层 stem**（base / drums / bass / tension）+ 满配 full |
| 菜单 / 结算 BGM | 菜单循环《开饭前的小调》32.0s（无缝循环）；胜利短乐句 5.2s；失败短乐句 4.6s |
| BGM 总数 | **8 首**（4 stem + full + menu + win + fail），WAV 母带 + OGG（主）+ MP3（兜底） |
| SFX 总数 | **55 个文件 / 55 个事件**，覆盖预警、落刀、合击、三种身法、6 种食物、连击、躲避、护盾、加速、倒计时、收刀、结算、UI |
| 事件映射 | **55 条事件**（点分命名空间，如 `attack.slow.windup`、`eat.crumb`、`result.new_record`），全部写入 `audio-manifest.json` |
| 核心预警区分 | 慢刀“嗡——”：1.10–1.40s 低频（频谱质心 ≈186Hz，音高 98→147Hz 上升）；快刀“叮！”：0.16s 高频（频谱质心 ≈2011Hz，C7 2093Hz 金属泛音）；**质心比 10.8×、时长比 8.8×** |
| 技术规格 | WAV 母带 48kHz / 16-bit（BGM 立体声、SFX 单声道）；运行时 OGG Vorbis（BGM q6、SFX q5）为主、MP3 兜底（BGM 256k / SFX 192k）；满配 BGM **-17.0 LUFS**，峰值 ≤ **-1.98 dBFS** |
| 混音规则 | 12 个 SFX 发声槽（3 个预留给 critical 预警/命中/计时）；慢刀/双刀预警 BGM **duck -4dB**，快刀 -2dB；预警音永不被抢占 |
| 自检结果 | **15 / 15 通过**（文件完整性、60.000s 等长、full=四层之和、菜单无缝循环、无削波、63 个 OGG + 63 个 MP3 可读、预警可区分等） |
| 试听入口 | 浏览器打开 `assets/audio/preview.html` → 点「播放 60 秒模拟」与 SFX 卡片 |

**交付目录速查**

```
assets/audio/
├─ audio-manifest.json   程序清单（BGM / SFX / 事件 / 时间轴 / 混音 / 命名）
├─ audio-report.md       自检报告（实测表）
├─ preview.html          本地试听台
├─ README.md             目录说明与重建命令
├─ bgm/                  8 个 WAV 母带（48k/16bit/立体声）
├─ sfx/                  55 个 WAV 母带（48k/16bit/单声道）
├─ export/bgm/           8 个 OGG（q6）+ 8 个 MP3（256k 兜底）
├─ export/sfx/           55 个 OGG（q5）+ 55 个 MP3（192k 兜底）
└─ source/               合成脚本（Python 3.13 + numpy，一键 build_all.py 重建）
```

---

## 1. 整体声音定位与基调

### 1.1 一句话定位

**“深夜餐桌上的一场卡通偷吃大作战”：用木琴、拨弦和厨房打击乐奏出轻快俏皮的 60 秒，刀叉落下时紧张但不吓人，被打中时是滑稽的“噗/咚 + 啾”，而不是疼痛。**

### 1.2 听感关键词与边界

| 维度 | 要的感觉 | 不要的感觉 |
|---|---|---|
| 整体气质 | 卡通、合家欢、俏皮、有弹性 | 写实暴力、血腥、暗黑 |
| 节奏 | 轻快、推进力强、每 1.5 秒左右一个事件，与 60 秒硬截止匹配 | 拖沓、抒情、留白过长 |
| 紧张感 | 木琴固定音型加快 + 铜管切分 + 铃鼓 + 低频“嗡”上升，像“要被抓包了” | 恐怖片低频轰鸣、尖锐噪声、突然巨响 |
| 失败 | 卡通长号“哇哇哇——哇” + 小伤感木琴，委屈但可爱 | 悲情、羞辱、压抑 |
| 拟音 | 木质、清脆、Q 弹、带一点夸张的“噗/啵/嗖/叮铃” | 真实枪械/金属刮擦/血腥拟音 |

### 1.3 音色世界观：“餐桌上的厨房打击乐”

所有音色都从“餐桌 + 偷吃”出发，保证统一辨识度：

| 音乐角色 | 音色 | 对应画面联想 |
|---|---|---|
| 主旋律 | 木琴 / 马林巴（基频 + 3.93× / 9.2× 非谐泛音 + 木槌敲击瞬态） | 筷子敲碗沿、桌面轻敲 |
| 和声伴奏 | 尼龙拨弦 / 尤克里里式扫弦（加性谐波 + 逐谐波衰减 + 拨片瞬态） | 偷吃时轻手轻脚的小吉他 |
| 低音 | 拨弦低音（基频为主 + 2/3/4 次谐波 + 低通） | 低音提琴拨奏 / 大号 |
| 鼓组 | 软底鼓、木质感军鼓、8 分踩镲、16 分沙锤、木鱼 | 锅碗瓢盆式的卡通打击乐，不重型 |
| 紧张层 | 16 分短木琴固定音型、卡通铜管切分、铃鼓 | 时钟滴答 / “要出事啦” |
| 高光 / 奖励 | 钟琴、三角铁、铃鼓、镲、暖垫音 | 星星、闪光、金色 |

### 1.4 与 60 秒节奏的对应

| 时间段 | 阶段 | 压力 | BGM 层 | 关键音效 |
|---|---|---|---|---|
| 0.0–10.0s | P0 热身 / 教学 | 低（3 刀：慢、快、慢） | 仅 base：木琴 + 拨弦 + 轻木鱼 | 慢刀 p0 1.40s / 快刀叮 / 落刀 / 首次进食 / 三种身法 |
| 10.0–25.0s | P1 加速 | 中（约 10 刀） | + drums：底鼓/军鼓/踩镲/沙锤 | 连击三连音、新口味叮、扑跃越刀 |
| 25.0–45.0s | P2 高压 | 中高（约 15 刀，30s 起合击） | + bass：拨弦低音 | 双刀合击起手/落刀重音、护盾“啵”、加速“呼” |
| 45.0–58.5s | P3 高潮 | 高（约 12 刀，最快前摇） | + tension：16 分音型 + 铜管切分 + 铃鼓（满配） | 最后 10 秒“滴”声（50s 起）、金蛋糕“叮铃” |
| 58.5–60.0s | 收刀 / 收束 | 收束 | 第 40 小节收束（四层齐奏 C 大调和弦，已写入各 stem） | 58.5s 收刀“哐” |
| 60.0s | 结算 | — | 停；结算面板滑入后播 `bgm_result_win` | 60.0s“叮！”、分数滚动“嘀”、落定“叮”、破纪录号角 |

### 1.5 四条声音设计原则

1. **预警一耳朵分清**：快刀与慢刀在频段（2kHz 金属叮 vs 100–300Hz 低频嗡）、时长（0.1s vs 1.1–1.4s）、走向（平直短促 vs 持续上升）三个维度同时区分；慢刀预警时 BGM 自动降 4dB。
2. **反馈即时、不拖拍**：所有动作音都在触发帧 ±0ms 起音（落刀风声提前 60–120ms）；最长的常用音（金蛋糕 0.85s）也不会盖住下一次起手。
3. **奖励向上、惩罚向下**：连击/新口味/全口味/越过快刀用上行琶音与钟琴；被击中/掉心/失败用下行音与长号；风格统一，玩家不看 UI 也能凭音高走向判断好坏。
4. **失败可爱、不恐怖**：被击中只有“噗/咚 + 啾 + 羽毛”，没有惨叫；失败结算用小调木琴与卡通长号，音量与亮度都低于胜利。

---

## 2. BGM 设计

### 2.1 局内主循环曲《偷吃进行曲》

#### 2.1.1 基本信息

| 项目 | 设定 |
|---|---|
| 曲名 | 偷吃进行曲（Table Heist） |
| 时长 | **60.000 秒**（2,880,000 样本 @48kHz），不循环，一局播一次 |
| BPM | **160 BPM**（1 拍 = 0.375s，1 小节 = 1.5s，4/4） |
| 小节数 | **40 小节**（39 小节正曲 + 第 40 小节收束） |
| 调性 | **C 大调**（A 段 C-C-F-G-C-Am-Dm-G7，全曲无离调，卡通明亮） |
| 结构 | A（1–8）· A′（9–16）· B（17–24）· A″（25–32）· C 高潮（33–39）· 收束（40） |
| 情绪 | 轻快、俏皮、带点偷偷摸摸的紧张；木质木琴 + 拨弦 + 卡通打击乐 |
| 使用场景 | 经典 60 秒对局 0.0–60.0s（正式玩法唯一 BGM） |
| 实测 | 满配：积分 **-17.00 LUFS**，峰值 **-1.98 dBFS**，最大瞬时 -13.41 LUFS |

**为什么是 160 BPM**：60.0s ÷ 0.375s = 160 拍 = **正好 40 小节**；58.5s（收刀）= **正好第 39 小节结束**。这样“58.5 秒收刀、60.0 秒到点”天然落在小节线上，第 40 小节（1.5s）就是为收束写好的结尾，不需要在游戏里做淡出或硬切。

#### 2.1.2 曲式与和弦进行

| 段落 | 小节 | 时间 | 和弦（每小节一个） | 旋律与编配特征 | 情绪 |
|---|---|---|---|---|---|
| A | 1–8 | 0.0–12.0s | C C F G / C Am Dm G7 | 主题：木琴八分/十六分跳进（E5-G5-C6-B5-A5-G5-E5…），拨弦 4 下/小节，木鱼反拍 | 轻松、建立记忆点 |
| A′ | 9–16 | 12.0–24.0s | C C F G / C Am Dm G7 | 主题重复；第 9 小节起叠加高八度钟琴；拨弦改为 6 下/小节更活跃；第 8、16 小节末军鼓加花 | 开始加速 |
| B | 17–24 | 24.0–36.0s | F C Dm G7 / F C Dm G7 | 对比段：旋律改为下行/应答式（A5-C6-A5-F5…），和声从 F 起，带来新鲜感 | 推进、蓄力 |
| A″ | 25–32 | 36.0–48.0s | C C F G / C Am Dm G7 | 主题回归（满配：加低音），第 32 小节末加花接高潮 | 熟悉中升级 |
| C | 33–39 | 48.0–58.5s | F C Dm G7 / C Am G7 | 高潮段：旋律整体抬高八度（F6/E6/G6/A6），铜管每拍切分，底鼓加 3.5 拍 | 最紧张、最热闹 |
| 收束 | 40 | 58.5–60.0s | C | 16 分上行跑动 C6-D6-E6-G6 → C7 → 第 2 拍（59.25s）C 大调大和弦 + 钟琴琶音 + 镲 + 三角铁，尾音衰减至 60.0s 归零 | 收束、松一口气 |

#### 2.1.3 分层方案：**同一曲分层**（不是分段切换）

四条 stem 都是**完整 60.0 秒、样本对齐、等长**的立体声文件；游戏在同一时刻启动它们，全程只改变各层音量。这样：

- 不存在“换曲”造成的节拍错位或停顿；任何时刻切换层都落在同一小节、同一拍上；
- 所有层共享同一份旋律、和声与收束小节，**任意组合都成立**（例如只有 base 时是一首完整的木琴小品；全开时是满配进行曲）；
- 阶段边界（10s、25s、45s）只做 60ms 的音量斜坡；即使正好切在小节中间，因为各层一直是连续演奏的，听感也自然（也可延后到最近一拍，最多 0.375s）。

| 层 | 文件（WAV / OGG） | 内容 | 进入阶段 | 实测（积分 LUFS / 峰值 dBFS） |
|---|---|---|---|---|
| L0 base | `bgm_ingame_l0_base` | 木琴主旋律 + 拨弦扫弦 + 木鱼反拍 + 段落三角铁 + 第 9 小节起高八度钟琴 | **P0 起全程 1.0** | -19.91 / -8.18 |
| L1 drums | `bgm_ingame_l1_drums` | 底鼓（0 / 1.5 / 2.5 拍，P3 加 3.5 拍）+ 军鼓（2 / 4 拍）+ 8 分踩镲 + 16 分沙锤 + 段末 16 分加花 + 段落轻镲 | **P1（10s 起）** 0→1 | -23.39 / -4.36 |
| L2 bass | `bgm_ingame_l2_bass` | 8 分拨弦低音：根音-五度-根音-高八度-五度-根音-五度-半音趋近下一小节根音（C2–A3） | **P2（25s 起）** 0→1 | -25.82 / -15.02 |
| L3 tension | `bgm_ingame_l3_tension` | 16 分左右交替木琴固定音型（和弦音）+ 1.5/3.5 拍铜管切分（C 段每拍）+ 反拍铃鼓 + 段落起点钟琴闪光 | **P3（45s 起）** 0→1 | -26.89 / -12.19 |
| 满配 | `bgm_ingame_full` | = L0+L1+L2+L3（逐样本相加，校验 `max_diff=0.00006`） | 试听 / 简单播放 / 视频录制 | **-17.00 / -1.98** |

**阶段 → 层增益表（写入 manifest 的 `ingame_layers.phases`）**

| 阶段 | 时间 | 标签 | base | drums | bass | tension |
|---|---|---|---|---|---|---|
| P0 | 0.0–10.0s | 热身 / 教学 | 1.0 | 0 | 0 | 0 |
| P1 | 10.0–25.0s | 加速 | 1.0 | 1.0 | 0 | 0 |
| P2 | 25.0–45.0s | 高压 | 1.0 | 1.0 | 1.0 | 0 |
| P3 | 45.0–58.5s | 高潮 | 1.0 | 1.0 | 1.0 | 1.0 |
| OUTRO | 58.5–60.0s | 收刀 / 收束 | 1.0 | 1.0 | 1.0 | 1.0 |

**分层带来的响度递进**（同一 20–24s 窗口内分别叠层实测）：仅 base **-19.66 LUFS** → +drums **-18.25** → +bass **-17.45** → 四层 **-17.08**。满配整曲按时间段实测：P0 **-18.71** → P1 **-17.14** → P2 **-17.02** → P3 **-16.33** → 收束 **-15.80 LUFS**——玩家会感到“音乐一点点顶上来”，但不需要任何跳变。

> **退化方案**：若某平台同步播放 4 条音轨不可靠，可直接播放 `bgm_ingame_full`（满配整曲，60.0s，同样在 58.5–60.0s 收束）。代价是失去 P0/P1/P2 的“由简入繁”层次；请在工程里优先保证 4 stem 同步（Web Audio `AudioBufferSourceNode.start(sameTime)`、Unity `PlayScheduled(dspTime)`、Godot 同帧 `play()` 均可做到样本级对齐）。

#### 2.1.4 收束与提前失败

- **60.0 秒到点（还有心）**：四条 stem 在 60.0s 自然播完（第 40 小节已在各层内写好），同一帧播 `time_up`（清脆“叮！”）；约 0.25s 后起播 `bgm_result_win`。**不循环**。
- **58.5 秒收刀**：BGM 不做任何切换（第 40 小节自动开始），只叠加 `knife_down`（收刀“哐”），并让 BGM 短暂 duck -2dB。
- **心数归零提前失败**：立即对 BGM 总线做 150ms 淡出并停止四条 stem；命中音之后约 120ms 播 `fail_sting`（卡通长号 1.55s）；结算面板滑入（约 +0.35s）起播 `bgm_result_fail`（4.6s 小伤感木琴），与长号错开、不打架。
- **暂停**：暂停 BGM（保留播放位置）或整体降 -6dB；恢复时播 `ui.resume` 并把 BGM 拉回。

#### 2.1.5 慢刀 / 快刀预警时的 BGM 闪避（duck）

| 触发 | BGM 降幅 | 攻击时间 | 释放时间 | 说明 |
|---|---:|---:|---:|---|
| `attack.slow.windup`（含 4 个阶段版本） | **-4 dB** | 20 ms | 250 ms | 保证低频“嗡——”完全透出 |
| `attack.dual.windup` | **-4 dB** | 20 ms | 250 ms | 合击起手 |
| `attack.fast.windup` | **-2 dB** | 20 ms | 250 ms | “叮”在高频本身穿透力强，轻降即可 |
| `hit.fast` / `hit.slow` | -2 dB | 20 ms | 250 ms | 命中冲击更突出 |
| `eat.golden` / `flavors.all` | -2 dB | 20 ms | 250 ms | 奖励高光 |
| `result.new_record` | -3 dB | 20 ms | 250 ms | 号角叠在胜利 BGM 上 |
| 多个同时触发 | 取绝对值最大者，**不叠加** | — | — | 例如慢刀 + 命中同时只降 4dB |

实现：`bgmGain = 10^(duckDb/20)`，起音 20ms、释放 250ms；duck 只作用于 BGM 总线，不影响 SFX 与 UI。

### 2.2 菜单循环曲《开饭前的小调》

| 项目 | 设定 |
|---|---|
| 文件 | `bgm_menu_loop`（WAV / OGG / MP3） |
| 时长 / 循环 | **32.000 秒**，**无缝循环**（首尾样本连续，循环卷积混响；`loop_points: 0–32.0s`） |
| BPM / 调性 | 120 BPM · C 大调 · 4/4 · 16 小节 |
| 结构 | 与局内曲同主题动机的“慢速放松版”：A（1–8：C Am F G / C Am Dm G7）+ B（9–16：F C Dm G7 / C Am F→G7 C） |
| 编配 | 木琴主旋律 + 拨弦 4 下/小节 + 拨弦低音（根音 + 五度）+ 轻木鱼反拍 + 8 分沙锤 + 软底鼓 + 段落三角铁；第 5 小节起叠高八度钟琴 |
| 情绪 | 悠闲、轻快、带期待感——“开饭前偷偷靠近餐桌” |
| 使用场景 | 主页 / 菜单 / 设置 / 暂停界面循环；进入对局时 400ms 淡出 |
| 实测 | -19.00 LUFS，峰值 -5.19 dBFS，最大瞬时 -15.60 LUFS |

### 2.3 结算短乐句

| 文件 | 曲名 | 时长 | BPM / 调性 | 结构与音色 | 情绪 / 使用场景 | 实测 |
|---|---|---:|---|---|---|---|
| `bgm_result_win` | 撑到收桌 | 5.20s | 150 BPM · C 大调 | 木琴+钟琴上行跑动 C5-E5-G5-C6-E6-G6 → 0.42s 铜管+木琴“ta” → 0.68s 长“da” + 镲 + 暖垫 → 1.45–2.83s 木琴小乐句（F→G）→ 3.15s 终句 C 大调大和弦 + 钟琴 C7-E7-G7-C8-E8-G8 琶音 + 镲，尾音衰减 | 明亮、得意、卡通“哒哒——噔！”；时间到且还有心，`time_up` 之后约 0.25s 起播 | -16.00 LUFS / -3.61 dBFS |
| `bgm_result_fail` | 被赶下桌 | 4.60s | 96 BPM · A 小调 | Am–F–Dm–E7–Am 缓慢进行；木琴主旋律 A4-C5-E5 / D5-C5-A4 / F4-A4-D5 / B4-G#4-A4，拨弦 + 暖垫 + 软底鼓 + 轻沙锤；结尾 Am 钟琴 | 小失落、委屈但可爱（不恐怖、不悲情）；结算面板滑入时起播，叠在 `fail_sting` 长号之后 | -18.00 LUFS / -2.95 dBFS |
| `stinger_new_record`（SFX） | 新纪录号角 | 2.00s | C 大调 | 卡通小号角 C5-E5-G5-C6（和声 + 颤音）+ 小鼓滚奏 + 镲 + 钟琴闪光 + 暖垫 | 破纪录金色印章砸下时叠加在胜利 BGM 上；BGM duck -3dB | -9.52 LUFS 瞬时 / -2.00 dBFS |

### 2.4 BGM 清单总表

| # | 文件 id | 用途 | 时长 | BPM | 调性 | 循环 | 情绪 | 使用场景 |
|---:|---|---|---:|---:|---|---|---|---|
| 1 | `bgm_ingame_l0_base` | 局内 stem 0 | 60.0s | 160 | C 大调 | 否 | 轻松俏皮 | P0 起全程 |
| 2 | `bgm_ingame_l1_drums` | 局内 stem 1 | 60.0s | 160 | C 大调 | 否 | 弹跳推进 | P1 起 |
| 3 | `bgm_ingame_l2_bass` | 局内 stem 2 | 60.0s | 160 | C 大调 | 否 | 厚实有弹性 | P2 起 |
| 4 | `bgm_ingame_l3_tension` | 局内 stem 3 | 60.0s | 160 | C 大调 | 否 | 紧迫加速 | P3 起 |
| 5 | `bgm_ingame_full` | 满配整曲 | 60.0s | 160 | C 大调 | 否 | 完整起承转合 | 试听 / 降级播放 |
| 6 | `bgm_menu_loop` | 菜单循环 | 32.0s | 120 | C 大调 | **是** | 悠闲期待 | 主页 / 菜单 / 暂停 |
| 7 | `bgm_result_win` | 胜利结算 | 5.2s | 150 | C 大调 | 否 | 明亮得意 | 撑到收桌 |
| 8 | `bgm_result_fail` | 失败结算 | 4.6s | 96 | A 小调 | 否 | 小失落可爱 | 被赶下桌 |

> 说明：MVP 清单里写“音乐 1 首循环，可分层；60 秒收束”——本交付用**同一首曲子的 4 条等长分层 stem** 实现（本质是一首），另加菜单与结算短乐句满足完整游戏流程；若只需要最简版本，接入 `bgm_ingame_full` + `bgm_menu_loop` 两首即可开跑。

---

## 3. SFX 音效设计

### 3.1 设计总则

- **时长分层**：预警/落刀 0.12–1.40s、身法 0.12–0.42s、进食 0.17–0.85s、连击/奖励 0.42–1.05s、计时 0.13–1.55s、UI 0.08–0.60s。除慢刀预警与长号外，全部 ≤1.1s，不会盖住下一拍。
- **频段分工**：低频（40–160Hz）留给慢刀、慢刀落空、被击中、收刀、失败长号；中频（300–2000Hz）留给木琴类奖励与食物；高频（2–8kHz）留给快刀“叮”、进食“咔嚓”、冲刺“嗖”、快刀落空金属余音。这样密集触发时仍能靠频段分开。
- **卡通拟音语法**：上行滑音 = 起跳/加速/获得；下行滑音 = 失误/过期/失败；短促噪声脉冲 = 咔嚓/噗/哒；非谐金属泛音 = 刀叉/钟琴/星星。
- **全部无血腥**：命中音 = 气声“噗”或重“咚” + 小鸟“啾” + 羽毛扑腾，不出现惨叫或疼痛拟音。

### 3.2 核心：快慢刀预警的听感区分（实测）

| 维度 | 慢刀 `slow_windup_p0..p3` | 快刀 `fast_windup` | 区分度 |
|---|---|---|---|
| 触发 | 左手菜刀起手帧（红圈出现、内圈开始收缩） | 右手餐叉起手帧（橙线出现、闪两下） | — |
| 时长 | **1.40 / 1.30 / 1.20 / 1.10s**（与 P0–P3 前摇逐一对应） | 主体约 0.08s，文件 0.16s | **8.8×**（p0 vs 快刀） |
| 音高 | 基频 **98→147Hz**（G2→D3）持续上升，实测 100→140Hz | C7 **2093Hz** 金属泛音（+ 2.76/4.07/5.40 倍非谐 + C6 低八度垫底） | 约 15 倍频程距离 |
| 频谱质心 | **≈186 Hz** | **≈2011 Hz** | **10.8×** |
| 包络 | 持续渐强、带 6→13Hz 颤音与风压噪声；音高随内圈收缩上升 | 极短指数衰减（τ≈60ms）+ 2.5ms 敲击瞬态 | 长“嗡——” vs 短“叮！” |
| 响度 | 峰值 -3.0 dBFS，最大瞬时 **-14.6 ~ -13.6 LUFS** | 峰值 -1.0 dBFS，最大瞬时 **-16.3 LUFS**（高频穿透） | 均高于满配 BGM 2–4 LU |
| BGM duck | **-4 dB** | **-2 dB** | 慢刀留出更多低频空间 |
| 并发/抢占 | 预留槽，永不被抢占 | 预留槽，永不被抢占 | — |

> 结论：即使关掉画面、只用手机外放，慢刀是**低沉、持续、往上爬的“嗡——”**，快刀是**又短又亮的“叮！”**；同时保留了设计案要求的“音高随内圈收缩上升”。

### 3.3 全量 SFX 清单（55 个文件）

> 表中“峰值 / 最大瞬时”为 WAV 母带实测（dBFS / LUFS，BS.1770 K 加权 400ms 最大瞬时响度）；“优先级”对应混音级别（见第 5 章）。

#### 3.3.1 攻击预警（核心）

| 文件 id | 事件名 | 名称 | 触发时机 | 时长(s) | 音色描述 | 优先级 | 峰值 / 最大瞬时 |
|---|---|---|---|---:|---|---|---|
| `slow_windup_p0` | `attack.slow.windup` | 慢刀起手（P0 1.40s） | 慢刀起手帧（前摇开始），P0 阶段（0–10s）使用；同时触发 BGM duck -4dB | 1.40 | 低沉持续“嗡——”：98→147Hz 锯齿谐波（低通 260→1500Hz 逐渐打开）+ 次谐波 + 6→13Hz 颤音 + 随内圈收缩增强的风压噪声；起音 30ms、收尾 30ms，音高全程上升对应红圈内圈收缩 | critical | -3.0 / -14.6 |
| `slow_windup_p1` | `attack.slow.windup` | 慢刀起手（P1 1.30s） | 慢刀起手帧，P1 阶段（10–25s）使用；BGM duck -4dB | 1.30 | 同 P0 音色，时长 1.30s（音高上升与内圈收缩同步压缩） | critical | -3.0 / -14.3 |
| `slow_windup_p2` | `attack.slow.windup` | 慢刀起手（P2 1.20s） | 慢刀起手帧，P2 阶段（25–45s）使用；BGM duck -4dB | 1.20 | 同 P0 音色，时长 1.20s | critical | -3.0 / -13.6 |
| `slow_windup_p3` | `attack.slow.windup` | 慢刀起手（P3 1.10s） | 慢刀起手帧，P3 阶段（45–58.5s）使用；BGM duck -4dB | 1.10 | 同 P0 音色，时长 1.10s | critical | -3.0 / -13.9 |
| `fast_windup` | `attack.fast.windup` | 快刀起手“叮！” | 快刀起手帧（前摇开始），任何阶段使用；双刀合击时在合击开始 +0.40s 播放；BGM duck -2dB | 0.16 | 短促高频金属“叮！”：C7 2093Hz 非谐金属泛音（2.76/4.07/5.40 倍）+ 低八度 C6 垫底 + 2.5ms 敲击瞬态 + 0.07s 高频“嘶”；主体约 0.08s，总长 0.16s；与慢刀“嗡”在音高（2kHz vs 100–300Hz）与时长（0.1s vs 1.1–1.4s）上双重区分 | critical | -1.0 / -16.3 |
| `dual_windup` | `attack.dual.windup` | 双刀合击起手 | 双刀合击起手帧（慢刀 0.0s 与快刀 0.40s 同起）；替代本次的 slow_windup，快刀起手仍单独播 fast_windup；BGM duck -4dB | 0.95 | 90→160Hz 上升低频嗡鸣（含 7→16Hz 颤音与风压噪声）+ 开头一次高频金属“叮”作为合击信号（第二声“叮”由程序在 +0.40s 单独播 fast_windup 完成）+ 渐强小鼓滚奏；总长 0.95s | critical | -2.0 / -16.3 |

#### 3.3.2 挥击 / 落空 / 合击

| 文件 id | 事件名 | 名称 | 触发时机 | 时长(s) | 音色描述 | 优先级 | 峰值 / 最大瞬时 |
|---|---|---|---|---:|---|---|---|
| `slow_swing` | `attack.slow.swing` | 慢刀挥击（风声） | 慢刀落刀前约 0.12s（= 起手 + 前摇 − 0.12s）；紧接着落刀帧播 impact.miss 或 hit.slow | 0.26 | 菜刀劈下的沉重风声：带通噪声 300→880→180Hz 扫频 + 低频气压 + 尾部 75→55Hz 闷震；0.26s，峰值 -6dBFS（让位给落刀重音） | critical | -6.0 / -24.0 |
| `fast_swing` | `attack.fast.swing` | 快刀挥击（金属寒光） | 快刀落刀前约 0.06s；紧接着落刀帧播 impact.miss 或 hit.fast | 0.12 | 餐叉刺出的尖锐“唰”：高频扫频噪声 1600→5200→3000Hz + 3.3/4.7kHz 短金属余音；0.12s，峰值 -6dBFS | important | -6.0 / -26.9 |
| `slow_impact_miss` | `attack.slow.impact.miss` | 慢刀落空“咚” | 慢刀落刀帧判定未命中（落空）时播放；命中时改播 hit.slow（二者互斥） | 0.68 | 沉重“咚”：115→42Hz 低频冲击（τ=0.18s）+ 木桌敲击（186/342Hz）+ 桌面共振余韵 + 灰尘木屑细响；0.68s | critical | -1.0 / -18.1 |
| `fast_impact_miss` | `attack.fast.impact.miss` | 快刀落空“笃” | 快刀落刀帧判定未命中（落空）时播放；命中时改播 hit.fast（二者互斥） | 0.34 | 短促“笃”：330→450Hz 木面敲击 + 1.76kHz 餐叉非谐金属余音（轻微拍频）+ 桌面小尘；0.34s | critical | -1.5 / -21.0 |
| `dual_clash` | `attack.dual.clash` | 双刀合击落刀重音 | 双刀合击的第二刀落刀帧（较晚的那一刀）；两刀各自的 impact.miss / hit 照常播放，本音作为合击重音叠加 | 0.60 | 重“咚”+ 金属“锵”（780/1310/2110/3330Hz）+ 高频钟琴 C7 重音；0.60s | critical | -1.0 / -17.5 |

#### 3.3.3 被击中 / 掉心

| 文件 id | 事件名 | 名称 | 触发时机 | 时长(s) | 音色描述 | 优先级 | 峰值 / 最大瞬时 |
|---|---|---|---|---:|---|---|---|
| `hit_fast` | `hit.fast` | 快刀命中 | 快刀落刀帧判定命中时播放（替代 fast_impact_miss） | 0.52 | “噗”气声 + 140→50Hz 低音撞击 + 小鸟“啾！”（2300→820Hz 下滑）+ 羽毛扑腾（1.3–5.2kHz 调幅噪声）；0.52s；卡通无血腥 | critical | -1.0 / -16.9 |
| `hit_slow` | `hit.slow` | 慢刀命中 | 慢刀落刀帧判定命中时播放（替代 slow_impact_miss） | 0.62 | 更重的“咚”（110→36Hz）+ 拍击声 + 小鸟“啾”（2000→650Hz）+ 羽毛炸开 + 两颗小星星“叮铃”；0.62s；卡通无血腥 | critical | -1.0 / -15.6 |
| `heart_lost` | `heart.lost` | 掉心碎裂 | 命中音之后 +100ms 播放（每次扣心都播）；与 hit.* 叠加 | 0.42 | 玻璃碎裂小叮（2900/3700/5200/2350Hz 错落短音）+ 下行小三度 G5→E5 钟琴；0.42s | important | -4.0 / -16.6 |
| `heart_last_warn` | `heart.last_warn` | 最后一颗心警告 | 心数从 2 降到 1（进入最后一颗心）时，在命中音之后 +350ms 播放（与 heart_lost 稍错开）；之后每局仅一次 | 0.75 | 两声低沉心跳（88→42Hz，0s 与 0.26s）+ 极轻小二度 E5+F5 紧张颤音；0.75s；不惊吓，只提醒 | important | -5.0 / -19.5 |

#### 3.3.4 小鸟身法

| 文件 id | 事件名 | 名称 | 触发时机 | 时长(s) | 音色描述 | 优先级 | 峰值 / 最大瞬时 |
|---|---|---|---|---:|---|---|---|
| `bird_run_loop` | `bird.run` | 小鸟奔跑脚步（循环） | 小鸟处于奔跑状态（拖动移动）时循环播放；停止移动 / 冲刺 / 扑跃 / 被击中 / 暂停时淡出停止 | 0.50 | 0.5 秒无缝循环：6 步小碎步（约 12 步/秒）带通噪声 1.7–4.3kHz + 轻脚步低频 + 极轻羽毛底噪；峰值 -13dBFS，游戏内音量建议 0.25–0.35 | secondary | -13.0 / -30.2 |
| `bird_dash` | `bird.dash` | 冲刺“嗖” | 冲刺触发帧（推外圈达到阈值） | 0.34 | 短促“嗖”：扫频噪声 480→4400→2800Hz + 卡通 zip 音 540→1900Hz + 起跑翅膀“扑”；0.34s | important | -3.0 / -19.9 |
| `bird_jump` | `bird.jump` | 扑跃起跳“扑” | 轻点触发扑跃的起跳帧 | 0.26 | 翅膀“扑”两下（380–2300Hz 噪声脉冲，0s 与 0.065s）+ 轻快上滑 boing 380→780Hz；0.26s | important | -3.5 / -20.7 |
| `bird_land` | `bird.land` | 扑跃落地“哒” | 扑跃落地帧（含落地前被击中取消时可选播放） | 0.18 | 轻“哒”：185→105Hz 短触地 + 小烟尘噪声 0.7–3.2kHz；0.18s | secondary | -8.0 / -27.7 |
| `bird_jump_over_fast` | `bird.jump_over_fast` | 扑跃越过快刀 | 扑跃空中免疫快刀判定成功帧（叉子从鸟身下穿过）；与“越过！”UI 同步 | 0.42 | 翅膀“扑” + 清脆两连“叮”C7→E7 + 高音 G7 尾音；0.42s | important | -3.5 / -14.2 |
| `cooldown_deny` | `cooldown.deny` | 身法冷却中尝试 | 冲刺或扑跃处于冷却时再次尝试触发（外圈/轻点被拒） | 0.12 | 很轻的闷“嗒”：250Hz 短脉冲 + 低通噪声 0.7–2.2kHz；0.12s，峰值 -12dBFS | secondary | -12.0 / -32.4 |

#### 3.3.5 进食 / 得分 / 特殊食物

| 文件 id | 事件名 | 名称 | 触发时机 | 时长(s) | 音色描述 | 优先级 | 峰值 / 最大瞬时 |
|---|---|---|---|---:|---|---|---|
| `eat_crumb` | `eat.crumb` | 面包屑“咔嚓” | 吃到面包屑的啄食帧；普通食物音按连击升调（每 2 连击 +1 半音，上限 +6） | 0.17 | 清脆“咔嚓”：3 个高频噪声脉冲（2.3–7.8kHz）+ 1kHz 啄食短音；0.17s；基准音高 C6 1046Hz 变调：combo: +1 semitone per 2 combo, cap +6 | important | -3.5 / -21.7 |
| `eat_biscuit` | `eat.biscuit` | 饼干屑“咔嚓” | 吃到饼干屑的啄食帧；按连击升调（同上） | 0.20 | 更厚实的“咔嚓”：4 个噪声脉冲（1.4–5.6kHz）+ 392Hz 实体感；0.20s 变调：combo: +1 semitone per 2 combo, cap +6 | important | -3.5 / -23.2 |
| `eat_rice` | `eat.rice` | 米粒软“啵” | 吃到米粒的啄食帧；按连击升调（同上） | 0.17 | 软糯轻“啵”：880→1280→1100Hz 短滑音 + 3–7kHz 轻啄声；0.17s 变调：combo: +1 semitone per 2 combo, cap +6 | important | -4.0 / -21.0 |
| `eat_cheese` | `eat.cheese` | 芝士粒“咚” | 吃到芝士粒的啄食帧（P1 完整版食物）；不随连击变调 | 0.32 | Q 弹“咚”：260→120Hz 低弹 + 320→640→520Hz boing + 轻 pop；0.32s | important | -3.5 / -18.0 |
| `eat_jam` | `eat.jam` | 草莓酱滴“啵” | 吃到草莓酱滴的啄食帧（P1 完整版食物）；不随连击变调 | 0.34 | “啵”泡泡破：300→1050→520Hz 滑音 + G6 钟琴共振 + 第二小泡 + 果冻气泡细响；0.34s | important | -3.5 / -18.6 |
| `eat_golden` | `eat.golden` | 金蛋糕“叮铃” | 吃到金黄蛋糕屑的啄食帧；不随连击变调 | 0.85 | “叮铃”上行钟琴琶音 C7-E7-G7-C8 + 暖垫底 C 大调 + 高频星屑闪光 + 高音点缀；0.85s | important | -2.5 / -11.3 |
| `new_flavor_ding` | `eat.new_flavor` | 新口味短“叮” | 吃到本局第一次出现的口味时，在食物音之后 +60ms 叠加 | 0.45 | E7+G7 双音 + C8 上行 + 轻扫频闪光；0.45s | important | -5.0 / -16.4 |
| `combo_up_1` | `combo.up` | 连击 5 三连音 | 连击数达到 5 时（tier=1）；与“×1.5”横幅同步 | 0.42 | 上行三连音 C6-E6-G6（木琴+钟琴）+ 轻扫频；0.42s | important | -4.0 / -14.4 |
| `combo_up_2` | `combo.up` | 连击 10 三连音 | 连击数达到 10 时（tier=2）；与“×2.0”横幅同步 | 0.42 | 上行三连音 E6-G6-C7（木琴+钟琴）+ 轻扫频；0.42s | important | -4.0 / -14.9 |
| `combo_up_3` | `combo.up` | 连击 15 三连音 | 连击数达到 15 时（tier=3）；与“×2.5”横幅同步 | 0.42 | 上行三连音 G6-C7-E7（木琴+钟琴）+ 轻扫频；0.42s | important | -4.0 / -13.9 |
| `all_flavors` | `flavors.all` | 吃齐全部口味琶音 | 本局吃齐全部口味（MVP 4/4 或完整版 6/6）时立即播放；与“吃遍全部！+奖励”横幅同步 | 1.05 | C 大调七音上行琶音 C6-E6-G6-C7-E7-G7-C8（钟琴+木琴）+ 暖垫 + 星屑 + 轻镲；1.05s | important | -2.5 / -10.9 |
| `golden_spawn` | `golden.spawn` | 金蛋糕落地“叮” | 金黄蛋糕屑落地帧（食物可吃瞬间）；从出现起 4.5 秒倒计时环 | 0.65 | G7+C8 清亮钟琴“叮”+ 暖垫 + 星屑闪光；0.65s | important | -4.0 / -14.3 |
| `golden_expire` | `golden.expire` | 金蛋糕过期下行“叮…” | 金蛋糕 4.5 秒未吃、缩小消失帧 | 0.70 | G6→E6→C6 三连下行钟琴，逐音减弱；0.70s，峰值 -8dBFS | secondary | -8.0 / -17.8 |

#### 3.3.6 躲避 / 奖励 / 护盾 / 加速

| 文件 id | 事件名 | 名称 | 触发时机 | 时长(s) | 音色描述 | 优先级 | 峰值 / 最大瞬时 |
|---|---|---|---|---:|---|---|---|
| `dodge_clean` | `dodge.clean` | 干净躲避轻“嗖” | 落刀判定后：小鸟不在危险区且本刀未命中（干净躲避）时，在落刀音后 +50ms 播放 | 0.22 | 轻“嗖”风声：带通噪声 1500→3600→1300Hz 钟形包络；0.22s，峰值 -9dBFS | secondary | -9.0 / -25.3 |
| `dodge_reward` | `dodge.reward` | 闪避奖励 | 干净躲避计数每满 3 次时，在 dodge_clean 之后 +80ms 播放；与“闪避奖励 +X”同步 | 0.42 | 两连上行小叮 G6→C7 + 木琴 + 轻闪；0.42s | important | -4.5 / -16.0 |
| `shield_block` | `shield.block` | 护盾抵挡“啵” | 护盾抵挡一次命中时（替代 hit.*，不扣心）；与粉色泡泡破裂同步 | 0.40 | 泡泡“啵”：420→1150→480Hz 滑音 + E7/B7 钟琴余音 + 高频气泡细响 + 轻 pop；0.40s | important | -3.5 / -19.8 |
| `speed_boost` | `speed.boost` | 加速生效“呼” | 吃到芝士粒后 2.5 秒加速窗口开始（或吃到瞬间 +150ms） | 0.40 | 短促“呼”：扫频噪声 380→3200→2600Hz + 上滑 600→1300Hz；0.40s | secondary | -5.0 / -20.0 |

#### 3.3.7 倒计时 / 收刀 / 结算提示

| 文件 id | 事件名 | 名称 | 触发时机 | 时长(s) | 音色描述 | 优先级 | 峰值 / 最大瞬时 |
|---|---|---|---|---:|---|---|---|
| `countdown_tick` | `countdown.tick` | 最后 10 秒“滴” | 剩余时间 10→4 秒，每秒整点（50.0–56.0s）播放一次 | 0.13 | 短“滴”：A5 880Hz + 2/3 次谐波，指数衰减 35ms；0.13s，清晰不刺耳 | important | -4.0 / -21.2 |
| `countdown_final_3` | `countdown.final` | 最后 3 秒“滴”（3） | 剩余 3.0 秒（57.0s）播放；对应 remaining=3 | 0.18 | 升调“滴”：C6 1046Hz，更亮更短促；0.18s | important | -4.0 / -21.8 |
| `countdown_final_2` | `countdown.final` | 最后 3 秒“滴”（2） | 剩余 2.0 秒（58.0s）播放；对应 remaining=2 | 0.18 | 升调“滴”：E6 1318Hz；0.18s | important | -4.0 / -21.1 |
| `countdown_final_1` | `countdown.final` | 最后 3 秒“滴”（1） | 剩余 1.0 秒（59.0s）播放；对应 remaining=1 | 0.18 | 升调“滴”：G6 1568Hz；0.18s | important | -4.0 / -20.0 |
| `knife_down` | `timer.knife_down` | 58.5 秒收刀“哐” | 局内时间 58.5 秒（停止起手 / 人类收刀动画开始） | 0.75 | 金属工具放下“哐”：520Hz 基频非谐金属泛音 + 700–3800Hz 敲击 + 105→48Hz 桌面轻震 + 36Hz 工具轻颤 + 轻气声“叹气”；0.75s | critical | -2.0 / -18.7 |
| `time_up` | `match.time_up` | 60 秒到点“叮！” | 局内时间 60.0 秒（撑到收桌，还有心）；BGM 同一帧自然结束 | 1.10 | 清脆“叮！”：C6-E6-G6-C7-G7 钟琴和弦齐鸣 + C 大调暖垫 + 星屑 + 高音三角铁；1.10s | critical | -2.0 / -14.6 |
| `fail_sting` | `match.fail` | 心数归零失败长号 | 第 3 颗心被打掉（心数归零）帧 +120ms 播放（命中音之后）；同时 BGM 150ms 淡出；约 +350ms 结算面板滑入并起播 bgm_result_fail | 1.55 | 卡通长号下行“哇-哇-哇——哇”：G3→E3→C3→C3 下滑，带颤音与低通；叠小鸟低落“啾…”与结尾闷鼓；1.55s；不恐怖、不悲情 | critical | -2.5 / -10.8 |

#### 3.3.8 结算

| 文件 id | 事件名 | 名称 | 触发时机 | 时长(s) | 音色描述 | 优先级 | 峰值 / 最大瞬时 |
|---|---|---|---|---:|---|---|---|
| `result_score_tick` | `result.score_tick` | 结算滚动计数“嘀” | 结算主分数 0.4 秒滚动上涨期间，每 40–50ms 触发一次（循环/重触发，最多 1 个实例） | 0.06 | 极短计数“嘀”：1650Hz + 2470Hz，10ms 衰减；0.055s，峰值 -12dBFS | secondary | -12.0 / -33.6 |
| `result_score_finish` | `result.score_finish` | 结算分数落定“叮” | 结算分数滚动停止帧（落定） | 0.60 | 清脆双音“叮”：C6+G6 + 高音 C7；0.60s | important | -4.5 / -16.3 |
| `stinger_new_record` | `result.new_record` | 新纪录号角 | 结算判定破纪录、金色印章砸下帧（约分数落定后） | 2.00 | 小号角上行号角 C5-E5-G5-C6（带和声与颤音）+ 小鼓滚奏 + 镲 + 钟琴闪光 + 暖垫；2.00s | important | -2.0 / -9.5 |

#### 3.3.9 UI

| 文件 id | 事件名 | 名称 | 触发时机 | 时长(s) | 音色描述 | 优先级 | 峰值 / 最大瞬时 |
|---|---|---|---|---:|---|---|---|
| `ui_click` | `ui.click` | UI 点击 | 所有普通按钮点击（再来一局、返回主页、设置项等） | 0.08 | 柔和清脆的小气泡“嗒”：980→700Hz 短滑音 + 2–6kHz 微噪声；0.08s | ui | -10.0 / -29.9 |
| `ui_back` | `ui.back` | UI 返回 | 返回 / 关闭弹窗 / 次级按钮 | 0.16 | 下行两连轻音 760→560Hz；0.16s | ui | -10.0 / -26.5 |
| `ui_pause` | `ui.pause` | 暂停 | 点击暂停按钮（同时 BGM 降低 6dB 或暂停） | 0.34 | 下行软木琴两音 E6→C6；0.34s | ui | -9.0 / -20.9 |
| `ui_resume` | `ui.resume` | 恢复 | 点击继续 / 关闭暂停面板 | 0.34 | 上行软木琴两音 C6→E6；0.34s | ui | -9.0 / -21.5 |
| `ui_start` | `ui.start` | 开始游戏 | 主页点击“开始”/ 再来一局确认后、局内 0.0 秒之前（约提前 0.25s 也可） | 0.60 | 小风声 + 上行两连钟琴 C6→G6 + 高音 C7 + 暖垫；0.60s | important | -4.5 / -14.8 |
| `ui_toggle` | `ui.toggle` | 开关切换 | 设置里音效/震动等开关切换 | 0.09 | 干脆的“嗒”：1150Hz + 1750Hz 短脉冲；0.09s | ui | -10.0 / -32.5 |
| `ui_tip` | `ui.tip` | 教学提示音 | 教学文案气泡首次出现（6 条提示，每局仅首次各响一次；可与文字同步） | 0.36 | 柔和木琴双音 C6+E6；0.36s，峰值 -10dBFS | ui | -10.0 / -22.5 |

### 3.4 变调与叠加规则（程序必读）

| 规则 | 说明 |
|---|---|
| **普通食物连击升调** | 仅 `eat_crumb` / `eat_biscuit` / `eat_rice` 参与。使用**吃之前**的连击数 `combo`：`semi = min(6, floor(combo / 2))`，`playbackRate = 2^(semi/12)`（或引擎等效移调，关闭“保持音高”）。即连击 0–1 原调、2–3 +1 半音、…、12 及以上 +6 半音封顶。芝士/果酱/金蛋糕不随连击变调（本身已有独特音高设计）。 |
| **新口味叠加** | 某口味本局**第一次**被吃到：在食物音之后 **+60ms** 叠加 `new_flavor_ding`（E7+G7+C8 短叮）。 |
| **连击升级** | 连击达到 **5 / 10 / 15** 时播 `combo_up_1 / 2 / 3`（C6-E6-G6 / E6-G6-C7 / G6-C7-E7），与“×1.5 / ×2.0 / ×2.5”横幅同步；每次升级只播一次。 |
| **吃齐全部口味** | 本局 `seen` 集齐全部口味（MVP 4/4，完整版 6/6）时播 `all_flavors`（七音上行琶音），与“吃遍全部！+奖励”同步。 |
| **掉心** | 命中时播 `hit.fast` 或 `hit.slow`（替代对应落空音）；**+100ms** 播 `heart_lost`；若这次命中后只剩 1 心，**+350ms** 播 `heart_last_warn`（两声心跳，一局一次）。 |
| **护盾抵挡** | 只播 `shield_block`（替代 `hit.*`），不播 `heart_lost`、不扣心；食物保留、连击保留。 |
| **扑跃越过快刀** | 空中免疫快刀判定成功时播 `bird_jump_over_fast`（翅膀“扑”+ C7→E7 两连“叮”），与“越过！”UI 同步。 |
| **双刀合击** | 见 7.5 时间线：`dual_windup`（0.0s）→ `fast_windup`（+0.40s）→ `fast_swing`（+0.89s）→ 快刀落刀（+0.95s，落空/命中）→ `slow_swing`（+1.18s）→ 慢刀落刀（+1.30s，落空/命中）→ `dual_clash`（+1.30s，第二刀落刀时叠加）。 |
| **落空 vs 命中互斥** | 每一刀落刀帧只播 `*.impact.miss`（未命中）**或** `hit.*`（命中）之一，二者不叠加。 |
| **干净躲避** | 落刀判定未命中且小鸟不在危险区：落刀音之后 **+50ms** 播 `dodge_clean`；每满 3 次干净躲避，再 **+80ms** 播 `dodge_reward`（与“闪避奖励 +X”同步）。 |
| **金蛋糕** | 落地（可吃瞬间）播 `golden_spawn`；4.5s 未吃缩小消失播 `golden_expire`；吃到播 `eat_golden`（并 duck -2dB）。 |
| **芝士 / 草莓酱（P1 完整版）** | 吃到芝士粒播 `eat_cheese`，2.5s 加速生效播 `speed_boost`；吃到草莓酱滴播 `eat_jam`，获得护盾（无额外音效，护盾抵挡时播 `shield_block`）。 |

### 3.5 语音说明

设计案第 8.2 节写明“不依赖语音；人类最多 2–3 句短气泡（‘又来！’‘别碰我晚饭！’‘嘿！’），可关闭”。**本版不制作真人/合成语音**：

- 人类的情绪全部由拟音承担：起手风声、落刀、收刀时的气声“叹气”（已含在 `knife_down` 里）；
- 小鸟的情绪由“啾”声承担：命中时下滑“啾”、失败长号里的低落“啾…”；
- 若 P1 决定加语音气泡，建议 3 条短句（0.4–0.7s）+ 独立 `voice` 总线，默认随音效开关，事件名预留 `human.taunt`，不改变现有事件契约。

---

## 4. 音频技术规格

### 4.1 格式与参数

| 项目 | BGM | SFX |
|---|---|---|
| 母带格式 | WAV PCM，**48 kHz / 16-bit / 立体声**（`assets/audio/bgm/`） | WAV PCM，**48 kHz / 16-bit / 单声道**（`assets/audio/sfx/`） |
| 运行时格式（主） | **OGG Vorbis q6**（48kHz 立体声，`export/bgm/*.ogg`） | **OGG Vorbis q5**（48kHz 单声道，`export/sfx/*.ogg`） |
| 兜底格式 | **MP3 256kbps**（`export/bgm/*.mp3`，全部 8 首） | **MP3 192kbps**（`export/sfx/*.mp3`，全部 55 个） |
| 声道 | 2（立体声；木琴略偏右、拨弦略偏左、鼓组居中、沙锤/铃鼓偏右） | 1（单声道；由引擎按声源位置/固定声像定位） |
| 时长精度 | 局内 stem 与 full 均为 **2,880,000 样本 = 60.000s**；菜单 32.000s；胜 5.200s；负 4.600s | 见 3.3 表（0.055–2.000s） |
| 循环 | 仅 `bgm_menu_loop`（0–32.0s 无缝循环）；局内曲不循环 | 仅 `bird_run_loop`（0.5s 无缝循环） |
| 峰值上限 | ≤ -1.5 dBFS（满配实测 -1.98） | ≤ -1.0 dBFS（critical 最高 -1.0，其余更低） |

### 4.2 响度与峰值目标

**BGM（ITU-R BS.1770-4 积分响度 + 真峰值）**

| 曲目 | 目标积分响度 | 实测积分 | 实测峰值 | 实测最大瞬时 |
|---|---:|---:|---:|---:|
| `bgm_ingame_full` | -17.0 LUFS | -17.00 | -1.98 dBFS | -13.41 LUFS |
| `bgm_ingame_l0_base` | 作为满配的一部分 | -19.91 | -8.18 | -15.25 |
| `bgm_ingame_l1_drums` | 作为满配的一部分 | -23.39 | -4.36 | -20.08 |
| `bgm_ingame_l2_bass` | 作为满配的一部分 | -25.82 | -15.02 | -22.44 |
| `bgm_ingame_l3_tension` | 作为满配的一部分 | -26.89 | -12.19 | -19.43 |
| `bgm_menu_loop` | -19.0 LUFS | -19.00 | -5.19 | -15.60 |
| `bgm_result_win` | -16.0 LUFS | -16.00 | -3.61 | -12.70 |
| `bgm_result_fail` | -18.0 LUFS | -18.00 | -2.95 | -14.57 |

**SFX（峰值归一 + 400ms 最大瞬时响度校核）**

| 级别 | 事件举例 | 峰值目标范围 | 最大瞬时参考 | 设计意图 |
|---|---|---|---|---|
| critical | 慢/快/合击预警、落刀、命中、收刀、60s 到点、失败长号 | -3.0 ~ -1.0 dBFS | 预警 -16.3 ~ -13.6 LUFS；落刀/命中 -21 ~ -15.6 LUFS | 永远听清，高于满配 BGM 2–4 LU |
| important | 进食、连击、新口味、金蛋糕、身法、躲避奖励、护盾、加速、倒计时、新纪录 | -6.0 ~ -2.5 dBFS | -24 ~ -9.5 LUFS（短音看峰值，长音看瞬时） | 清晰但不压过预警 |
| secondary | 奔跑循环、干净躲避、冷却拒绝、金蛋糕过期、分数滚动 | -13.0 ~ -8.0 dBFS | -33.6 ~ -25.3 LUFS | 氛围与细节，可被抢占 |
| ui | 点击、返回、暂停、恢复、开关、教学提示 | -12.0 ~ -9.0 dBFS（开始按钮 -4.5） | -33.6 ~ -21 LUFS | 轻巧不抢戏 |

### 4.3 声像与空间约定

- BGM：木琴主旋律 +0.14（略右）、钟琴 +0.34、拨弦 -0.22（略左）、底鼓 0、军鼓 +0.06、踩镲 -0.30、沙锤 +0.34、铃鼓 +0.32、低音 0、L3 木琴固定音型 ±0.40 左右交替；混响为短房间混响（衰减 4.2，约 1.0s 尾音，湿声 2.5%–13%）。
- SFX 全部单声道、居中；由引擎统一播放，不做内置声像（便于手机单喇叭/耳机一致）。

### 4.4 命名规范

**目录约定**

```
assets/audio/{bgm,sfx}/                  WAV 母带
assets/audio/export/{bgm,sfx}/           运行时 OGG（+单曲 MP3）
assets/audio/source/                     合成脚本与元数据
```

**事件名规范（点分命名空间）**：`<域>.<对象>.<动作>[.<子类型>]`

- 全小写英文 + 点号；域：`bgm / attack / hit / heart / bird / cooldown / eat / combo / flavors / dodge / shield / speed / golden / countdown / timer / match / result / ui`
- 例：`attack.slow.windup`、`attack.fast.impact.miss`、`attack.dual.clash`、`hit.slow`、`bird.jump_over_fast`、`eat.crumb`、`eat.new_flavor`、`combo.up`、`flavors.all`、`golden.expire`、`dodge.reward`、`countdown.final`、`timer.knife_down`、`match.time_up`、`match.fail`、`result.new_record`、`ui.click`

**文件名规范**

- 全部小写英文 + 下划线，不含空格/中文/大写；
- BGM：`bgm_<场景>_<用途>.wav`（`bgm_ingame_full`、`bgm_ingame_l0_base`、`bgm_menu_loop`、`bgm_result_win`、`bgm_result_fail`）；
- SFX：`<对象>_<动作>[_<变体/阶段>].wav`（`slow_windup_p0..p3`、`fast_windup`、`slow_impact_miss`、`hit_slow`、`eat_crumb`、`combo_up_1..3`、`countdown_final_3..1`、`ui_click`）；
- 阶段/档位后缀：`_p0.._p3`（阶段）、`_1.._3`（档位/剩余秒）、`_loop`（循环）。

### 4.5 文件级技术备注

- WAV 母带为 16-bit PCM，写入前峰值归一并加 0.25ms 起音斜坡，避免硬起音台阶与爆音；
- OGG 由 ffmpeg `libvorbis` 编码：BGM `-q:a 6`、SFX `-q:a 5`；ffprobe 实测 63 个 OGG 时长与 WAV 一致（误差 0），采样率 48000、声道数正确；
- MP3 由 `libmp3lame` 编码（BGM 256kbps、SFX 192kbps），作为**不支持 OGG Vorbis 的平台兜底**（典型：iOS Safari）。MP3 存在约 1105 样本编码延迟：单曲播放无感，但四条 stem 在部分解码器上可能出现 20–50ms 相对偏移；此类平台若发现分层错位，请改播 `bgm_ingame_full.mp3`（或使用 AAC/OGG 原生播放）。Web 端可用 `audio.canPlayType('audio/ogg; codecs="vorbis"')` 检测后选择 OGG 或 MP3。
- `bgm_menu_loop` 的 32.0s 循环点：`loop_start=0.0s, loop_end=32.0s`；`bird_run_loop`：0.0–0.5s。

---

## 5. 混音与优先级规则

### 5.1 总线结构

```
        ┌─ bgm bus ─────────────── 4 条 stem（各自增益）+ duck 包络（-4 / -2 / -3 dB）
master ─┼─ sfx_warning bus ─────── 预警 / 命中 / 计时（预留 3 个发声槽，不可抢占）
        ├─ sfx bus ─────────────── 进食 / 身法 / 奖励 / 循环 / 结算
        └─ ui bus ──────────────── 按钮 / 暂停 / 提示（仅菜单、暂停、结算界面）
```

- 所有总线默认 0 dB；BGM 四层等增益相加即满配混音（-17 LUFS）；设置里的“音乐”“音效”开关分别控制 `bgm` 与 `sfx + ui`（预警属于 `sfx_warning`，默认跟随音效开关，见 9.1 待拍板）。
- 游戏内如需整体再降，只调总线增益，不改文件。

### 5.2 并发上限

| 项目 | 上限 | 说明 |
|---|---:|---|
| SFX 总发声槽 | **12** | 其中 **3 个预留给 critical**（预警/命中/计时），普通音效最多占 9 个 |
| BGM 同步音轨 | 4（+1 个结果 BGM） | 对局中只有 4 条 stem；结算时停 stem 再播结果曲 |
| 每事件并发 | 见 3.3 表 `max_inst` | 多数为 1；`eat.*` 2；`fast_windup` 2；`ui_click` / `ui_toggle` 2 |

### 5.3 优先级与抢占矩阵

| 优先级 | 级别值 | 事件 | 抢占规则 |
|---|---:|---|---|
| **critical** | 0 | `attack.slow.windup`、`attack.fast.windup`、`attack.dual.windup`、`slow_swing`、`fast_swing`、`slow_impact_miss`、`fast_impact_miss`、`dual_clash`、`hit.fast`、`hit.slow`、`timer.knife_down`、`match.time_up`、`match.fail` | **永不被抢占**；只占用预留槽；同事件重触发时替换旧实例（如 fast_windup 在合击时最多 2 个） |
| **important** | 1 | `eat.*`、`new_flavor_ding`、`combo_up_*`、`all_flavors`、`golden_spawn`、`bird_dash`、`bird_jump`、`bird_jump_over_fast`、`dodge_reward`、`shield_block`、`heart_lost`、`heart_last_warn`、`countdown_*`、`result_score_finish`、`stinger_new_record`、`speed_boost`、`ui_start` | 可抢占 secondary / ui；不可抢占 critical；同级按“最早发声且已播 >40ms”替换 |
| **secondary** | 2 | `bird_run_loop`、`bird_land`、`cooldown_deny`、`dodge_clean`、`golden_expire`、`result_score_tick` | 可被 critical / important 抢占；彼此之间先到先得 |
| **ui** | 3 | `ui_click`、`ui_back`、`ui_pause`、`ui_resume`、`ui_toggle`、`ui_tip` | 只在非对局界面播放；可被任意级别抢占（对局中不应触发 UI 音） |

**抢占细节**

- 被抢占的实例做 8–12ms 快速淡出再停止，避免“咔”声；
- `bird_run_loop` 是最低优先的常驻循环：任何 critical/important 需要槽位时最先让位；但它只在奔跑时响，建议固定占用 1 个普通槽、不参与抢占（若 12 槽已满且新事件为 important，则淡出它）；
- 同事件超过 `max_inst`：替换该事件最早的实例（例如连续快速吃两个食物，`eat_*` 允许 2 个并发；`combo_up` 只保留最新一个）；
- `cooldown_deny` 自带 120ms 冷却，避免连续点击刷屏；`result_score_tick` 每 40–50ms 触发一次但只保留 1 个实例。

### 5.4 同事件并发上限（关键项）

| 事件 | max_inst | 备注 |
|---|---:|---|
| `attack.slow.windup` / `attack.dual.windup` | 1 | 同一时刻只应有一个慢刀前摇（合击时替代） |
| `attack.fast.windup` | 2 | 合击时 +0.40s 的第二声“叮”与第一声不冲突 |
| `attack.*.impact.miss` / `hit.*` / `dual_clash` | 1 | 单刀每次落刀只有一个结果音 |
| `eat.crumb` / `eat.biscuit` / `eat.rice` / `eat.cheese` / `eat.jam` | 2 | 允许极短间隔连续进食 |
| `eat.golden` / `all_flavors` / `stinger_new_record` | 1 | 高光音不叠加 |
| `combo.up` | 1 | 只保留最新档位 |
| `countdown.*` | 1 | 每秒一次 |
| `bird.run` | 1 | 循环，状态切换时淡出 60ms |
| `ui.click` / `ui.toggle` | 2 | 允许快速连点 |

### 5.5 BGM 与 SFX 的音量关系

- 满配 BGM 积分 **-17.0 LUFS**；预警音最大瞬时 **-13.6 ~ -16.3 LUFS**，叠加 **-4dB duck** 后，在听感上比 BGM 高 **约 6–8 LU**，保证一耳朵听清；
- 落刀/命中 **-21 ~ -15.6 LUFS**（低频冲击 + 瞬态），在 BGM 之上但不刺耳；
- 普通进食 **-23 ~ -21 LUFS** 瞬时，靠高频瞬态（“咔嚓”）穿透 BGM，不盖住旋律；金蛋糕/全口味/新纪录等奖励音峰值更高（-2.5 ~ -2.0 dBFS）并触发 duck，成为瞬间焦点；
- 奔跑循环峰值 -13 dBFS、建议游戏内音量 0.25–0.35（约 -22 ~ -19 dB 衰减），只是“有只小鸟在跑”的底噪；
- UI 音峰值 -10 dBFS 左右，仅在界面出现，不与对局音效抢注意力。

### 5.6 快慢刀预警清晰度的五重保障

1. **频段分离**：慢刀能量集中在 100–300Hz（质心 186Hz），快刀集中在 2–4kHz（质心 2011Hz）；BGM 的旋律在 640–1300Hz、打击乐高频很轻，不遮预警。
2. **BGM duck**：慢刀/合击 -4dB（20ms 起音、250ms 释放），快刀 -2dB；duck 只作用 BGM，不压 SFX。
3. **预留发声槽 + 不可抢占**：3 个 critical 专用槽，预警、落刀、命中、计时永远不会因“槽满”被吃掉。
4. **峰值与响度**：慢刀 -3.0 dBFS / 快刀 -1.0 dBFS，均高于满配 BGM 的 -2.0 dBFS 峰值附近；慢刀最大瞬时高出满配 BGM 约 3 LU，快刀靠 2–4kHz 高频穿透。
5. **时长匹配前摇**：慢刀四个版本严格等于 P0–P3 前摇（1.40/1.30/1.20/1.10s），音高上升终点正好落在落刀帧，玩家可以“听音高到顶 = 要落了”。

### 5.7 边界行为

| 场景 | 处理 |
|---|---|
| 暂停 | 播 `ui_pause`；BGM 暂停并保留位置（或降 -6dB）；停止 `bird_run_loop` 与所有 SFX；不推进任何计时音 |
| 恢复 | 播 `ui_resume`；BGM 200ms 淡入恢复；不重播已错过的倒计时/预警（按游戏宽限逻辑） |
| 切后台 / 来电 | 立即暂停 BGM 与循环音，清空 SFX 实例；回前台后 200ms 淡入 BGM |
| 静音开关（音乐关） | `bgm` 总线静音；其余照常 |
| 静音开关（音效关） | `sfx` + `ui` 总线静音；`sfx_warning` 默认随之静音（见 9.1） |
| 结算后快速“再来一局” | 先停 `bgm_result_*` / `stinger_new_record`，清空所有实例；`ui_start` 可提前 0.25s 播放，随后 `bgm.ingame.start` 从 0 开始 |
| 低端机 / 加载失败 | 若 OGG 解码失败，回退播放同目录 WAV（若包体允许）或静默跳过并继续（音频不影响判定） |

---

## 6. 制作工具链与交付目录

### 6.1 本机工具链盘点（制作时实测）

| 工具 | 状态 | 用途 |
|---|---|---|
| Python 3.13.1 | ✅ `C:\Python313\python.exe` | 合成、混音、测量、导出脚本 |
| numpy 2.1.2 | ✅ 已安装 | 全部 DSP 运算（振荡器、滤波、卷积混响、BS.1770 响度） |
| ffmpeg 7.0.2（Jellyfin） | ✅ `C:\Program Files\Jellyfin\Server\ffmpeg.exe` | WAV → OGG Vorbis / MP3；ffprobe 校验 |
| imageio-ffmpeg 0.8.2 | ✅ 自带 ffmpeg 9.0.2（备用，支持 libvorbis/libmp3lame） | 自动兜底查找 |
| Pillow 11 / OpenCV 5.1 | ✅ | 制作期绘制频谱图做自检（非运行时依赖） |
| sox / 专业 DAW / Audacity | ❌ 未安装 | 不需要；全流程可脚本化复现 |

> 结论：本机没有独立 DAW 与 sox，但有 **Python + numpy + ffmpeg**，足以完成全部程序化合成、响度测量与格式导出；所有音频都可一键重建，不依赖手工工程文件。

### 6.2 合成管线

```
synth_core.py（DSP 核心）
   ↓
instruments.py（卡通虚拟乐器：木琴/钟琴/拨弦/低音/铜管/鼓组/扫频噪声/鸟鸣）
   ↓                                   ↓
gen_sfx.py（55 个 SFX → sfx/*.wav）   gen_bgm.py（8 个 BGM → bgm/*.wav）
   ↓                                   ↓
export_audio.py（OGG q6/q5 + 单曲 MP3 → export/）
   ↓
build_manifest.py（实测每个 WAV → audio-manifest.json）
   ↓
build_preview.py（→ preview.html 试听台）
   ↓
verify_audio.py（14 项自检 → audio-report.md）
```

一键重建：`cd assets/audio/source && python build_all.py`（约 55–60 秒，全量重建并自检）。

### 6.3 交付目录与文件清单

**BGM（`assets/audio/bgm/*.wav`；`assets/audio/export/bgm/*.ogg` + `*.mp3`）**

| 文件（不含扩展名） | 用途 | 时长 | 格式 |
|---|---|---:|---|
| `bgm_ingame_l0_base` | 局内 L0：木琴主旋律 + 拨弦 + 木鱼（P0 起） | 60.0s | OGG + MP3 |
| `bgm_ingame_l1_drums` | 局内 L1：鼓组（P1 起） | 60.0s | OGG + MP3 |
| `bgm_ingame_l2_bass` | 局内 L2：拨弦低音（P2 起） | 60.0s | OGG + MP3 |
| `bgm_ingame_l3_tension` | 局内 L3：紧迫层（P3 起） | 60.0s | OGG + MP3 |
| `bgm_ingame_full` | 四层满配整曲（试听 / 降级） | 60.0s | OGG + MP3 |
| `bgm_menu_loop` | 菜单循环 | 32.0s | OGG + MP3 |
| `bgm_result_win` | 胜利结算短乐句 | 5.2s | OGG + MP3 |
| `bgm_result_fail` | 失败结算短乐句 | 4.6s | OGG + MP3 |

**SFX（`assets/audio/sfx/*.wav` → `assets/audio/export/sfx/*.ogg` + `*.mp3`，共 55 个）**

完整列表见 3.3 各表（文件 id 即文件名）；按分组数量：攻击预警 6、挥击/落空/合击 5、命中/掉心 4、小鸟身法 6、进食/得分/特殊食物 13、躲避/奖励/护盾/加速 4、倒计时/收束/结算提示 7、结算 3、UI 7，合计 **55**。

**文档 / 清单 / 工具**

| 路径 | 说明 |
|---|---|
| `docs/audio-design.md` | 本文档 |
| `assets/audio/audio-manifest.json` | 程序清单（BGM 8、SFX 55、事件 55、时间轴、混音规则、命名规范、实测数据） |
| `assets/audio/audio-report.md` | 自检报告（15/15 通过 + BGM/SFX 实测表） |
| `assets/audio/preview.html` | 本地试听台（四层同步模拟、duck 演示、55 个 SFX 点击试听、连击升调模拟） |
| `assets/audio/README.md` | 目录说明与重建命令 |
| `assets/audio/source/*.py` | 合成、导出、清单、试听页、自检脚本（9 个文件） |

**磁盘占用**：`bgm/` 63 MB（WAV 母带）、`sfx/` 2.8 MB、`export/` 19 MB（OGG 63 个 + MP3 63 个）。

### 6.4 修改与重建指南

| 想改什么 | 改哪里 | 重建 |
|---|---|---|
| 单个音效音色/时长/峰值 | `gen_sfx.py` 对应 `make_xxx` 或 `REGISTRY` 的 peak_db | `python build_all.py`（或 `gen_sfx.py <id>` 后依次跑导出/清单/试听/自检） |
| 某个 SFX 的触发说明/优先级/并发 | `audio_catalog.py` 的 `SFX` / `EVENTS` | `build_manifest.py` + `verify_audio.py` + `build_preview.py` |
| BGM 旋律/和弦/配器 | `gen_bgm.py` 的 `A_THEME` 等字符串、`CHORDS`、各 `render_*` | `build_all.py` |
| 分层音量/阶段映射 | `gen_bgm.py::render_ingame` 的层增益 + `audio_catalog.py::PHASE_LAYERS` | `build_all.py` |
| 混音/duck/并发规则 | `audio_catalog.py::MIX`、`EVENTS` | `build_manifest.py` |
| 新增音效 | `gen_sfx.py`（生成器 + REGISTRY）+ `audio_catalog.py`（SFX + EVENTS） | `build_all.py` |

### 6.5 已知限制与升级路径

- 本版全部音色为**程序化合成**（无真人录音、无采样库）：优点是风格统一、体量小、可无限微调、无版权问题；局限是拟音的真实质感（真实鸟鸣、刀叉碰撞、咀嚼声）不如采样。
- **升级路径**：事件名、文件 id、时长/峰值规范不变，可把任意 `sfx/<id>.wav` 或 `bgm/*.wav` 替换为录音/采样素材（保持 48k/16bit 与目标响度），重新跑 `export_audio.py → build_manifest.py → verify_audio.py` 即可；游戏代码零改动。
- 暂未制作：人类语音气泡、菜单/结算的独立变奏曲（如“每日 60 秒”专属）、练习模式 BGM（P2 功能）。

---

## 7. 音频接入方案（给程序）

> 当前仓库尚无游戏代码，本章给出可直接照做的接入契约；工程建立后由本岗位负责实际接入与真机调音。**唯一数据源是 `assets/audio/audio-manifest.json`**，不要在代码里硬编码文件名或音量。

### 7.1 接入总原则

1. **事件驱动**：游戏逻辑只发事件名（如 `eat.crumb`、`attack.slow.windup`、`match.time_up`），由 `AudioManager` 查 manifest 找文件、时机、优先级、duck、变调规则。
2. **路径相对 `assets/audio/`**：manifest 里 `sfx/xxx.wav`、`export/sfx/xxx.ogg`、`export/sfx/xxx.mp3` 都相对于 `assets/audio/`；运行时优先加载 `export/**/*.ogg`，平台不支持 Ogg 时改加载同 id 的 `export/**/*.mp3`（iOS Safari 用 `audio.canPlayType('audio/ogg; codecs="vorbis")` 检测；若 MP3 下四层 stem 出现错位，改用 `bgm_ingame_full.mp3`）。
3. **文件即契约**：改音色只替换同名文件并重跑 manifest，不改事件名；新增事件只往 manifest 加条目。
4. **对局 BGM 用 stem**：4 条 stem 同帧启动、样本对齐；只调音量，不重启、不 seek。
5. **所有时间参数从 manifest 读**：阶段时间、duck 值、并发上限、变调规则都以 JSON 为准。

### 7.2 游戏状态 ↔ 音频状态机

| 游戏状态 | 进入动作 | 持续行为 | 退出动作 |
|---|---|---|---|
| **启动 / 主页** | `bgm.menu.play`（300ms 淡入，循环） | 菜单按钮播 `ui.click` / `ui.toggle` / `ui.tip` | 点开始：`ui.start`（可提前 0.25s）+ 菜单 BGM 400ms 淡出 |
| **对局准备 / 开始（t=0）** | `bgm.ingame.start`：4 stem 同帧启动，base=1 其余=0 | 按阶段调层（见 7.3）；所有对局事件按 7.4–7.7 触发；duck 由预警/命中事件驱动 | 60.0s 到点：stem 自然播完；或心归零：`bgm.ingame.stop`（150ms 淡出） |
| **对局中 · 暂停** | `ui.pause`；BGM 暂停（或 -6dB）；停 `bird.run` 与全部 SFX | 计时冻结 | 恢复：`ui.resume`；BGM 200ms 淡入恢复 |
| **结算（时间到 / 心归零）** | 时间到：`match.time_up`；心归零：`match.fail`（+120ms） | `bgm.result.win`（+250ms）或 `bgm.result.fail`（+350ms）；分数滚动循环 `result.score_tick`；落定 `result.score_finish`；破纪录 `result.new_record` | 点“再来一局”：停结算曲与 stinger → `ui.start` → 回到对局开始；点“返回主页”：`ui.back` → 菜单 BGM 淡入 |
| **切后台 / 来电** | 同暂停（不播 UI 音） | — | 回前台：200ms 淡入恢复 BGM；不补播错过的音效 |

### 7.3 事件 → 音频文件映射表（全量 55 条事件）

| 事件名 | 音频文件 / 行为 | 触发时机 | 叠加 / 后续 / 备注 |
|---|---|---|---|
| `bgm.menu.play` | `bgm_menu_loop` | 进入主页/菜单时播放；切换到对局时 400ms 淡出 | 循环；淡出 400ms；BGM |
| `bgm.ingame.start` | 备用 `bgm_ingame_full` stem: `bgm_ingame_l0_base` / `bgm_ingame_l1_drums` / `bgm_ingame_l2_bass` / `bgm_ingame_l3_tension` | match_start (t = 0.0s) | BGM |
| `bgm.ingame.phase` | — | 对局进入新阶段时把对应层音量斜坡到目标值（见 PHASE_LAYERS）；只调音量，不重启、不跳转播放位置 | 斜坡 60ms；BGM |
| `bgm.ingame.duck` | — | 预警/命中触发时对 BGM 总线做闪避：慢刀/双刀 -4dB，快刀 -2dB，命中 -2dB，金蛋糕/全口味/新纪录 -2~-3dB；同时触发多个时取绝对值最大者（不叠加）；松开后 250ms 恢复 | BGM |
| `bgm.ingame.stop` | — | 提前失败（心归零）时立即 150ms 淡出并停止四条 stem，随后播 fail_sting；60.0s 到点则无需调用（自然播完） | 淡出 150ms；BGM |
| `bgm.result.win` | `bgm_result_win` | 撑到收桌：time_up 叮声之后约 0.25s 起播；结算面板滑入时 | 延迟 250ms；BGM |
| `bgm.result.fail` | `bgm_result_fail` | 被赶下桌：fail_sting 起播后约 0.35s（结算面板滑入）起播 | 延迟 350ms；BGM |
| `attack.slow.windup` | 按阶段: P0=`slow_windup_p0` / P1=`slow_windup_p1` / P2=`slow_windup_p2` / P3=`slow_windup_p3` | windup_start | duck -4.0dB |
| `attack.slow.swing` | `slow_swing` | impact_time - 0.12s | duck 0.0dB |
| `attack.slow.impact.miss` | `slow_impact_miss` | impact_time (未命中) | duck 0.0dB |
| `attack.fast.windup` | `fast_windup` | windup_start | duck -2.0dB |
| `attack.fast.swing` | `fast_swing` | impact_time - 0.06s | duck 0.0dB |
| `attack.fast.impact.miss` | `fast_impact_miss` | impact_time (未命中) | duck 0.0dB |
| `attack.dual.windup` | `dual_windup` | combo_start | duck -4.0dB；后续: attack.fast.windup+400ms |
| `attack.dual.clash` | `dual_clash` | later_impact_time (= combo_start + 1.30s，合击慢刀落刀帧) | duck 0.0dB |
| `hit.fast` | `hit_fast` | impact_time (命中) | duck -2.0dB；后续: heart.lost+100ms |
| `hit.slow` | `hit_slow` | impact_time (命中) | duck -2.0dB；后续: heart.lost+100ms |
| `heart.lost` | `heart_lost` | hit + 100ms | — |
| `heart.last_warn` | `heart_last_warn` | hit + 350ms (hearts becomes 1, once per run) | — |
| `bird.run` | `bird_run_loop` | 奔跑状态开始时 loop 播放（建议音量 0.3），停止移动/冲刺/扑跃/被击中/暂停时淡出停止 | 循环；淡出 60ms |
| `bird.dash` | `bird_dash` | dash_trigger | — |
| `bird.jump` | `bird_jump` | jump_takeoff | — |
| `bird.land` | `bird_land` | land_frame | — |
| `bird.jump_over_fast` | `bird_jump_over_fast` | fast_attack_immuned_by_air | — |
| `cooldown.deny` | `cooldown_deny` | dash/jump pressed while cooldown | — |
| `eat.crumb` | `eat_crumb` | eat_frame | 连击升调（每2连+1半音，上限+6） |
| `eat.biscuit` | `eat_biscuit` | eat_frame | 连击升调（每2连+1半音，上限+6） |
| `eat.rice` | `eat_rice` | eat_frame | 连击升调（每2连+1半音，上限+6） |
| `eat.cheese` | `eat_cheese` | eat_frame | — |
| `eat.jam` | `eat_jam` | eat_frame | — |
| `eat.golden` | `eat_golden` | eat_frame | duck -2.0dB |
| `eat.new_flavor` | `new_flavor_ding` | eat + 60ms | — |
| `combo.up` | 按档位: 1=`combo_up_1` / 2=`combo_up_2` / 3=`combo_up_3` | combo hits 5 / 10 / 15 | — |
| `flavors.all` | `all_flavors` | all flavors eaten (4/4 MVP, 6/6 full) | duck -2.0dB |
| `golden.spawn` | `golden_spawn` | golden_food_landed | — |
| `golden.expire` | `golden_expire` | golden_food_expired (4.5s) | — |
| `dodge.clean` | `dodge_clean` | impact + 50ms (未命中且小鸟安全) | — |
| `dodge.reward` | `dodge_reward` | dodge.clean + 80ms | — |
| `shield.block` | `shield_block` | hit_blocked_by_shield | — |
| `speed.boost` | `speed_boost` | speed_buff_start | — |
| `countdown.tick` | `countdown_tick` | remaining in {10,9,8,7,6,5,4} (整秒) | — |
| `countdown.final` | 按剩余秒: 3=`countdown_final_3` / 2=`countdown_final_2` / 1=`countdown_final_1` | remaining in {3,2,1} | — |
| `timer.knife_down` | `knife_down` | t = 58.5s | duck -2.0dB |
| `match.time_up` | `time_up` | t = 60.0s (hearts >= 1) | — |
| `match.fail` | `fail_sting` | hit + 120ms (hearts == 0) | 延迟 120ms |
| `result.score_tick` | `result_score_tick` | score_roll (分数滚动期间) | 每 45ms |
| `result.score_finish` | `result_score_finish` | score_roll_end | — |
| `result.new_record` | `stinger_new_record` | new_record_stamp | duck -3.0dB |
| `ui.click` | `ui_click` | button_click | — |
| `ui.back` | `ui_back` | back / close_pressed | — |
| `ui.pause` | `ui_pause` | pause_pressed | — |
| `ui.resume` | `ui_resume` | resume_pressed | — |
| `ui.start` | `ui_start` | start_pressed / retry_confirmed | — |
| `ui.toggle` | `ui_toggle` | toggle_changed | — |
| `ui.tip` | `ui_tip` | tutorial_tip_shown (每条首次) | — |

### 7.4 局内 BGM 分层播放（参考实现）

**Web / Web Audio 示例（可直接移植到 Cocos / 小游戏）**

```js
// 1) 加载：每个 BGM 只解码一次
const ctx = new AudioContext();
const bgmBus = ctx.createGain(); bgmBus.connect(ctx.destination);
const layerGain = {};
const stems = {};                       // layer -> AudioBufferSourceNode
const LAYER_OF = { base: 'bgm_ingame_l0_base', drums: 'bgm_ingame_l1_drums',
                   bass: 'bgm_ingame_l2_bass', tension: 'bgm_ingame_l3_tension' };

async function startIngameBgm(manifest, buffers) {
  const ev = manifest.events['bgm.ingame.start'];
  const t0 = ctx.currentTime + 0.08;    // 同一启动时刻
  for (const [layer, id] of Object.entries(ev.stems)) {
    const src = ctx.createBufferSource();
    src.buffer = buffers.get(id);
    const g = ctx.createGain();
    g.gain.value = manifest.ingame_layers.phases.P0.layers[layer];
    src.connect(g).connect(bgmBus);
    src.start(t0);                      // 四条同帧启动 = 样本级同步
    stems[layer] = src; layerGain[layer] = g;
  }
}
function setPhase(manifest, phase, rampMs = 60) {
  const target = manifest.ingame_layers.phases[phase].layers;
  const t = ctx.currentTime;
  for (const layer of Object.keys(layerGain)) {
    layerGain[layer].gain.cancelScheduledValues(t);
    layerGain[layer].gain.setValueAtTime(layerGain[layer].gain.value, t);
    layerGain[layer].gain.linearRampToValueAtTime(target[layer], t + rampMs / 1000);
  }
}
// 2) duck：attack / release 都按 manifest.mix.bgm_duck
let duckTimer = null;
function duckBgm(db, attackMs = 20, releaseMs = 250) {
  const now = ctx.currentTime, lin = Math.pow(10, db / 20);
  bgmBus.gain.cancelScheduledValues(now);
  bgmBus.gain.setTargetAtTime(lin, now, attackMs / 1000 / 3);
  clearTimeout(duckTimer);
  duckTimer = setTimeout(() => {
    const t = ctx.currentTime;
    bgmBus.gain.setTargetAtTime(1.0, t, releaseMs / 1000 / 3);
  }, 60);   // 同一时刻多个 duck 取绝对值最大，重新计时
}
```

**其他引擎映射**

| 引擎 | 同步启动 | 层增益 | duck |
|---|---|---|---|
| Unity | `AudioSource.PlayScheduled(AudioSettings.dspTime + 0.1)` 四条同刻；OGG 导入为 Vorbis，`loadInBackground=false` | 每条 `AudioSource.volume`（或 mixer 子组） | BGM 组 `AudioMixer.SetFloat` 或 `bgmBus` 的 `AudioSource.volume` 斜坡 |
| Godot 4 | 4 个 `AudioStreamPlayer` 同帧 `play()`（或 `play(offset)` 对齐）；`AudioServer` 总线 | 每条总线 `set_bus_volume_db` | BGM 总线 `set_bus_volume_db` 斜坡 |
| Cocos Creator | 4 个 `AudioSource` 同帧 `play()`；或用 `AudioSource.currentTime` 对齐 | `volume` | BGM 节点 `volume` 斜坡 |
| 通用底线 | 若无法同步 4 条：改播 `bgm_ingame_full`（失去分层，仍 60.0s 收束） | — | 同上 |

**停止规则**：`bgm.ingame.start` 后不 loop；60.0s 时 `onended` 自动结束；提前失败调用 `bgm.ingame.stop`（150ms 线性淡出后 `stop()` 四条）。

### 7.5 预警与落刀的时间对齐（核心）

**单刀时间线**（`T` = 起手帧，前摇 `W` 随阶段；落刀帧 = `T + W`）

| 阶段 | 快刀前摇 `W_fast` | 快刀落刀 | `fast_swing` 触发 | 慢刀前摇 `W_slow` | 慢刀落刀 | `slow_swing` 触发 | 慢刀起手文件 |
|---|---:|---:|---:|---:|---:|---:|---|
| P0（0–10s） | 0.75s | T+0.75 | T+0.69 | 1.40s | T+1.40 | T+1.28 | `slow_windup_p0` |
| P1（10–25s） | 0.68s | T+0.68 | T+0.62 | 1.30s | T+1.30 | T+1.18 | `slow_windup_p1` |
| P2（25–45s） | 0.62s | T+0.62 | T+0.56 | 1.20s | T+1.20 | T+1.08 | `slow_windup_p2` |
| P3（45–58.5s） | 0.55s | T+0.55 | T+0.49 | 1.10s | T+1.10 | T+0.98 | `slow_windup_p3` |

**每次攻击的音频调用顺序**

```
起手帧 T：
   慢刀 → 播 slow_windup_p{阶段}（时长 = W_slow），duck BGM -4dB
   快刀 → 播 fast_windup，duck BGM -2dB
落刀前：
   慢刀 → T + W_slow - 0.12s 播 slow_swing
   快刀 → T + W_fast - 0.06s 播 fast_swing
落刀帧 T+W（只判一次）：
   命中 → hit.fast / hit.slow（duck -2dB）；+100ms heart_lost；若剩 1 心 +350ms heart_last_warn；若 0 心 +120ms match.fail + bgm.ingame.stop
   落空 → slow_impact_miss / fast_impact_miss
   干净躲避 → 落刀音 +50ms 播 dodge_clean；每 3 次再 +80ms 播 dodge_reward
```

> 注意：若某刀被提前取消（例如合击安全侧检查跳过、或 58.5s 后不再起手），起手时已经播出的预警音无法撤回，属于可接受情况；不要为此补播落刀音。落刀判定与音效必须在同一帧读取同一份判定结果（`hit / miss / dodge`），避免音画不同步。

**双刀合击时间线**（合击开始 `T0`；慢刀前摇固定 1.30s、快刀前摇 0.55s、快刀起手 +0.40s；两刀落刀差 0.35s）

| 时刻 | 事件 | 音频 |
|---|---|---|
| T0 + 0.00s | 慢刀起手（红圈） | `attack.dual.windup`（`dual_windup`，0.95s，替代本次 `slow_windup`），duck -4dB |
| T0 + 0.40s | 快刀起手（橙线） | `attack.fast.windup`（`fast_windup`），duck -2dB |
| T0 + 0.89s | 快刀挥击 | `attack.fast.swing` |
| T0 + 0.95s | 快刀落刀 | `fast_impact_miss` 或 `hit.fast`（+ 后续掉心） |
| T0 + 1.18s | 慢刀挥击 | `attack.slow.swing` |
| T0 + 1.30s | 慢刀落刀 | `slow_impact_miss` 或 `hit.slow`（+ 后续掉心）；同时 `attack.dual.clash`（`dual_clash`）重音 |
| 任一刀命中后 0 心 | 提前失败 | `match.fail`（+120ms）→ `bgm.ingame.stop` → `bgm.result.fail` |

### 7.6 进食 / 连击 / 食物事件接入

**食物 → 音效映射**

| 食物（`foodType`） | 吃到时 | 备注 |
|---|---|---|
| 面包屑 `crumb` | `eat.crumb` | 连击升调 |
| 饼干屑 `biscuit` | `eat.biscuit` | 连击升调 |
| 米粒 `rice` | `eat.rice` | 连击升调 |
| 芝士粒 `cheese` | `eat.cheese` + 加速窗口开始 `speed.boost` | P1 完整版；不升调 |
| 草莓酱滴 `jam` | `eat.jam` | P1 完整版；获得护盾（无获得音；抵挡时 `shield.block`） |
| 金黄蛋糕屑 `golden` | `eat.golden`（duck -2dB） | 落地 `golden.spawn`；4.5s 过期 `golden.expire` |

**吃到一份食物的完整音频顺序**

```
啄食帧：
  1) 播对应 eat.<type>；若为普通三类，按吃前 combo 计算升调：
         semi = min(6, floor(combo / 2));  rate = 2^(semi/12)
  2) 若该口味为本局首次（seen 之前不包含）→ +60ms 播 eat.new_flavor
  3) 若吃到后 combo 达到 5 / 10 / 15 → 播 combo.up（tier 1/2/3）
  4) 若吃到后 seen 集齐全部口味（MVP 4/4 或完整版 6/6）→ 播 flavors.all（duck -2dB）
  5) 若为金蛋糕 → 额外 duck -2dB（与 3/4 同时触发取最大）
```

**其他相关事件**

| 游戏事件 | 音频 |
|---|---|
| 被击中，当前食物消失，0.8s 后刷新 | 命中音已播；食物消失不另配“消失”音（避免和命中音打架）；下一份食物落地只按类型处理（普通落地无声，金蛋糕落地 `golden.spawn`） |
| 金蛋糕 4.5s 未吃消失 | `golden.expire` |
| 吃齐全部口味奖励 +200（或 MVP +100） | 与 `flavors.all` 同步 |
| 新口味首次弹出食物名 | 食物音 + `eat.new_flavor`（`ui.tip` 只在教学文案时用，不用于食物名） |
| 被击中后连击清零、躲避计数清零 | 无需额外音；连击条归零的视觉由 UI 处理 |
| 冲刺 / 扑跃冷却中尝试 | `cooldown.deny`（120ms 内不重复） |
| 冲刺触发 / 扑跃起跳 / 落地 / 越过快刀 | `bird.dash` / `bird.jump` / `bird.land` / `bird.jump_over_fast` |
| 奔跑状态开始 / 结束 | `bird.run` 循环开始（40ms 淡入，建议音量 0.3）/ 停止（60ms 淡出）；冲刺、扑跃、被击中、暂停时也停止 |
| 护盾抵挡 | `shield.block`（替代 `hit.*`；不播 `heart.lost`、不播 `fail_sting`） |

### 7.7 倒计时与收束时间轴

| 局内时间 | 剩余秒 | 事件 | 音频 |
|---:|---:|---|---|
| 0.0s | 60 | `bgm.ingame.start` | 四条 stem 同帧启动（P0：base=1，其余 0） |
| 10.0s | 50 | `bgm.ingame.phase` → P1 | drums 0→1（60ms 斜坡） |
| 25.0s | 35 | `bgm.ingame.phase` → P2 | bass 0→1 |
| 45.0s | 15 | `bgm.ingame.phase` → P3 | tension 0→1（四层满配） |
| 50.0 / 51.0 / … / 56.0s | 10 → 4 | `countdown.tick` | `countdown_tick`（A5，每秒整点一次） |
| 57.0s | 3 | `countdown.final` | `countdown_final_3`（C6） |
| 57.5s | 2.5 | 停止刷新食物 | 无音效 |
| 58.0s | 2 | `countdown.final` | `countdown_final_2`（E6） |
| 58.5s | 1.5 | `timer.knife_down` | `knife_down`（收刀“哐”，duck -2dB）；BGM 进入已写好的第 40 小节 |
| 59.0s | 1 | `countdown.final` | `countdown_final_1`（G6） |
| 60.0s | 0 | `match.time_up` | `time_up`（“叮！”，1.10s）；四条 stem 自然播完停止 |
| 60.25s | — | `bgm.result.win` | `bgm_result_win`（5.2s） |

> 若局内因暂停导致时钟暂停，倒计时音效随之暂停；恢复后按剩余时间继续，不补播暂停期间的“滴”。提前失败（心归零）时不播 60.0s 的 `time_up` 与 `bgm_result_win`。

### 7.8 结算界面接入

| 时刻 | 条件 | 音频 |
|---|---|---|
| 结算触发 | 时间到（还有心） | 先 `time_up`，+250ms `bgm_result_win` |
| 结算触发 | 心归零（提前失败） | `bgm.ingame.stop`；命中音 +120ms `fail_sting`；+350ms `bgm_result_fail` |
| 主分数 0.4s 滚动期间 | — | `result.score_tick` 每 40–50ms 一次（只保留 1 个实例；可用 playbackRate 1.0 固定音高） |
| 分数滚动结束 | — | `result.score_finish` |
| 破纪录印章砸下 | `isNewRecord == true` | `result.new_record`（`stinger_new_record`，duck -3dB）；与胜利 BGM 叠加 |
| 点击“再来一局” | — | 停 `bgm_result_*` 与 `stinger_new_record`；`ui.start`；随后 `bgm.ingame.start` |
| 点击“返回主页” | — | `ui.back`；停结算曲；`bgm.menu.play`（300ms 淡入） |
| 点击其他按钮 / 设置开关 | — | `ui.click` / `ui.toggle`；暂停 `ui.pause`、恢复 `ui.resume` |

### 7.9 JSON 清单（`assets/audio/audio-manifest.json`）字段说明

```jsonc
{
  "meta":      { "project", "manifest_version", "audio_design_doc", "base_dir", "path_rule", "toolchain", ... },
  "formats":   { "sample_rate": 48000, "bit_depth_master": 16, "masters", "runtime_exports", "loudness", "channels" },
  "naming":    { "event_pattern", "file_pattern", "rules", ... },
  "mix":       { "loudness", "buses", "voice_limits", "voice_stealing", "bgm_duck", "bgm_sfx_relation",
                 "bgm_phase_switch", "pause_behavior", "sfx_volume_setting", "mute_bgm_setting" },
  "bgm":       [ { "id", "event", "title", "role", "bpm", "key", "bars", "loop", "duration_s",
                   "files": { "wav", "ogg", "mp3"? }, "measured": { "peak_dbfs", "integrated_lufs", ... } } ],
  "ingame_layers": {
                   "bpm": 160, "bar_s": 1.5, "bars": 40, "length_s": 60.0,
                   "stems": [ { "layer": "base", "id": "bgm_ingame_l0_base", "file": "export/bgm/....ogg" }, ... ],
                   "full":  { "id": "bgm_ingame_full", "file": "..." },
                   "phases": { "P0": { "start_s": 0, "end_s": 10, "layers": { "base": 1, "drums": 0, ... } }, ... } },
  "timeline":  [ { "t": 0.0, "event": "bgm.ingame.start", "detail": "..." }, ... ],   // 60 秒时间轴提示
  "events":    { "<事件名>": { "type": "sfx|bgm", "file"?, "files_by_phase"?, "file_by_tier"?,
                              "file_by_remaining"?, "at"?, "when"?, "duck_bgm_db"?, "delay_ms"?, "follow_up"?, ... } },
  "sfx":       [ { "id", "event", "name", "category", "priority", "trigger", "notes", "max_inst",
                   "duck_db", "pitch", "delay_ms", "bus", "loop", "duration_s",
                   "files": { "wav", "ogg" }, "measured": { "peak_dbfs", "momentary_max_lufs", ... } } ],
  "counts":    { "bgm_tracks": 8, "bgm_ingame_stems": 4, "sfx_files": 55, "events": 55, ... }
}
```

**程序读取示例（JS）**

```js
const M = await (await fetch('assets/audio/audio-manifest.json')).json();
const ev = M.events['attack.slow.windup'];           // 事件定义
const fileId = ev.files_by_phase[currentPhase];      // 例：'slow_windup_p3'
const def = M.sfx.find(s => s.id === fileId);        // SFX 定义
const url = 'assets/audio/' + def.files.ogg;         // 运行时 OGG
const duckDb = ev.duck_bgm_db;                       // -4.0
const maxInst = def.max_inst;                        // 1
```

### 7.10 接入验收清单（工程建立后逐项勾）

- [ ] 对局 0.0s：四条 stem 同帧启动，P0 只听到木琴+拨弦+木鱼；10s 鼓进入、25s 低音进入、45s 紧迫层进入，无重启/跳位/错拍。
- [ ] 慢刀起手音时长与当前阶段前摇一致（1.40/1.30/1.20/1.10s），音高到顶的瞬间正好落刀；快刀“叮”在起手帧即时发声。
- [ ] 慢刀预警期间 BGM 听感明显让位（-4dB），落刀后约 0.25s 恢复；快刀 -2dB。
- [ ] 落空/命中互斥正确；命中后 +100ms 掉心音、剩 1 心 +350ms 警告、0 心 +120ms 长号且 BGM 150ms 淡出。
- [ ] 连击 5/10/15 三连音与横幅同步；普通食物随连击升调，上限 +6 半音；新口味 +60ms 短叮。
- [ ] 金蛋糕落地“叮”、4.5s 过期下行叮、吃到“叮铃”；吃齐全部口味上行琶音。
- [ ] 三种身法音与冷却拒绝音正确；奔跑循环只在奔跑时响，停止/冲刺/扑跃/被击中/暂停立即淡出。
- [ ] 最后 10 秒：50–56s 每秒“滴”，57/58/59s 升调三声；58.5s 收刀“哐”；60.0s“叮！”与 BGM 收束同帧。
- [ ] 结算：胜利/失败曲不打架；分数滚动“嘀”不堆积；破纪录号角触发一次；再来一局 <1s 内声音干净重置。
- [ ] 暂停/切后台/回前台：无残留循环音、无补播错过的音效、恢复后 BGM 淡入；静音开关分别生效。
- [ ] 真机外放（手机单喇叭）与耳机各跑 3 局：快慢刀闭眼可辨；无爆音/破音；BGM 不盖预警。

---

## 8. 试听与验收建议

### 8.1 推荐试听顺序（约 5 分钟）

1. 打开 `assets/audio/preview.html`，戴耳机或手机外放。
2. 点 **「播放 60 秒模拟」**：重点听 0–10s（只有木琴+拨弦）→ 10s 鼓进入 → 25s 低音进入 → 45s 紧迫层进入 → 58.5s 收束；模拟在 2.2s / 8.0s / 30.0s 自动演示慢刀 duck -4dB。
3. 单独点 **慢刀起手（p0 1.40s）** 与 **快刀起手**：确认“低沉长嗡——渐升” vs “短促高叮”一耳朵分开；再依次点 p1/p2/p3 感受时长压缩。
4. 点 **慢刀落空 / 快刀落空 / 快刀命中 / 慢刀命中 / 收刀 / 60 秒到点 / 失败长号**：确认“咚 / 笃 / 噗+啾 / 更重咚+啾 / 哐 / 叮！/ 哇哇哇——哇”的情绪层次。
5. 在 SFX 区把“连击升调模拟”从 0 拖到 12，点 **面包屑 / 饼干屑 / 米粒**：确认音高逐级上升后封顶。
6. 试听 **菜单循环**（让它循环 1 分钟听首尾是否无缝）、**胜利短乐句**、**失败短乐句**、**新纪录号角**。
7. 点 **金蛋糕“叮铃”**、**吃齐全部口味琶音**、**扑跃越过快刀**、**最后 10 秒三声升调**：确认奖励音最亮、最开心。

### 8.2 关键听感验收点

| 验收点 | 通过标准 |
|---|---|
| 快慢刀闭眼区分 | 随机盲听 10 次，正确率 10/10；慢刀感觉“大、慢、重、低”，快刀“细、快、亮、短” |
| 慢刀音高走向 | 能听出“嗡——”在落刀前升高到顶；时长与当前阶段前摇一致 |
| BGM 阶段递进 | 能不看画面说出“鼓进来了 / 低音进来了 / 更紧张了”三个变化点 |
| 收束对齐 | 60.0s 的“叮！”与 BGM 收束落在同一瞬间，无拖尾、无静音空档 |
| 失败不恐怖 | 长号 + 小调木琴听起来是“委屈可爱”，不是“悲惨/惊吓” |
| 密集触发不糊 | 模拟 1.5s 一刀 + 1.7s 一食 + 连击/躲避奖励同时出现时，预警仍清晰、无爆音 |

### 8.3 本次自检结果（`assets/audio/audio-report.md`）

**15 / 15 通过**，关键证据：

- 局内 4 stem + full：均 60.000s / 48kHz / 2,880,000 样本；`full = 四层之和`（最大误差 0.00006，相关度 1.000000）；
- 菜单循环 32.000s，首尾跳变 0.00195 < 平均采样步进 0.00709（无缝）；
- 全部 63 个 WAV 无削波（峰值 ≤ -0.5 dBFS）、无 NaN、直流 < 0.01；
- 63 个 OGG 全部可被 ffprobe 读取，时长与 WAV 一致，48kHz / 声道数正确；63 个 MP3 兜底同样可读、时长误差 ≤0.15s；
- 预警区分：慢刀质心 186Hz vs 快刀 2011Hz（10.8×）；时长 1.40s vs 0.16s（8.8×）；慢刀基频 100→140Hz 上升；
- 事件表 55 条引用的 id 全部存在；55 个 SFX 全部被事件引用；SFX 事件名与 `events` 键一一对应。

---

## 9. 待拍板问题与下一步计划

### 9.1 需要策划 / 用户拍板的问题

| # | 问题 | 推荐默认（不改就按此执行） | 备选 / 影响 |
|---:|---|---|---|
| 1 | 人类语音气泡（“又来！”“别碰我晚饭！”“嘿！”）是否要做？ | **MVP 不做语音**：人类情绪由拟音承担（收刀气声“叹气”已含在 `knife_down`）；P1 可加 2–3 条可关闭的卡通人声，预留 `human.taunt` 事件 | 做语音需配音或 TTS + 单独 `voice` 总线；会增加包体与录制成本 |
| 2 | 正式对局用 **4 条 stem 同步**还是直接播满配整曲？ | **4 条 stem 同步**（分层递进是本作 60 秒情绪曲线的重要部分）；整曲 `bgm_ingame_full` 作为降级/试听 | 若目标平台多轨同步不可靠，可退化整曲；代价是失去 P0–P2 的层次 |
| 3 | 慢刀预警是否按阶段给 4 个时长版本？ | **是**（p0 1.40 / p1 1.30 / p2 1.20 / p3 1.10s，与内圈收缩严格同步） | 若想减少资源：只用 p0 + p3 两版，P1/P2 取 p0 并在落刀前截断（不推荐，会丢掉“音高到顶=落刀”） |
| 4 | “最后一颗心时音效变紧”除了心跳警告还要不要持续效果？ | **先只用一次性 `heart_last_warn`（+350ms）+ BGM 继续** | 可加：1 心期间 BGM 轻微高通/降 1dB 或循环心跳（更紧张但可能吵） |
| 5 | 失败结算是否保留“长号 + 小伤感木琴”两段式？ | **保留**：`fail_sting`（+120ms，1.55s 长号）+ `bgm_result_fail`（+350ms，4.6s 木琴） | 若嫌重复可只留其一：合并成一段 4.6s（去掉长号或去掉木琴） |
| 6 | “音效开关”关闭时，快慢刀预警是否也静音？ | **跟随音效开关一起静音**（设计案“不依赖音频也能玩”：红圈内圈/橙线闪两下是视觉计时） | 若面向无障碍优先：预警音不随开关静音，或设置里加“预警音”独立项 |
| 7 | 是否需要在 P1 把合成音升级为真实采样（真实木琴/拨弦、真人拟音“咔嚓/啾/刀叉”）？ | **先用当前程序化版本跑通 MVP**，P1 按听感短板逐项替换（事件与文件契约不变） | 采样升级可显著提升拟音真实度，但需要素材/录音/版权确认与重新调响度 |
| 8 | 运行时音频格式以 OGG 还是 MP3 为主？（`docs/art-pipeline.md` 显示画面为 Three.js/Web 方向） | **Web/Android 用 OGG 为主，MP3 兜底；iOS Safari 走 MP3**（若用 MP3 播 4 条 stem，接入时需实测是否错位，错位则播 `bgm_ingame_full.mp3`） | 若要全平台统一，可把主格式改为 MP3/AAC（需重新评估 stem 同步与文件体积），或增加 AAC/M4A 导出 |

### 9.2 下一步计划

1. **等待游戏工程建立**（灰盒/正式工程均可）：按第 7 章实现 `AudioManager`（加载 manifest → 事件分发 → 总线/duck → BGM 四层同步 → 12+3 发声槽与抢占 → 暂停/切后台/静音），并把 7.10 验收清单逐项跑通。
2. **真机混音验收**：手机外放 + 耳机各跑 3 局，重点检查快慢刀盲听区分、BGM 是否盖预警、密集触发是否糊、切后台恢复；根据实测微调 `audio_catalog.py::MIX` 与各 `peak_db`（改完 `build_all.py` 一键重出）。
3. **跑 20 局覆盖率检查**：用日志确认 55 个事件在对局中该响的都响、不该响的不响（尤其是：落空/命中互斥、干净躲避 +50ms、掉心 +100ms、1 心 +350ms、0 心 +120ms、50–59s 倒计时、58.5s 收刀、60.0s 到点）。
4. **P1 内容预留**：合击（`dual_windup` / `dual_clash`）、护盾（`shield_block`）、加速（`speed_boost`）、芝士/果酱（`eat_cheese` / `eat_jam`）音频已就绪，随 P1 功能直接接事件；若做“每日 60 秒”，可另做 1 首变奏或直接复用。
5. **按拍板结果处理 9.1**：语音气泡（如需要）、采样升级（如需要）、1 心持续效果（如需要）；每次改动后重跑 `build_all.py` 并更新 `audio-report.md`。
6. **交付同步**：接入完成后，在 `docs/audio-design.md` 第 7 章补充“已接入位置/文件/负责人”，并附真机试听结论。

---

## 附录 A：60 秒时间轴音效速查（一局完整对局）

| 局内时间 | 事件 | 音效（事件名 → 文件） |
|---:|---|---|
| 0.0s | 开局 | `bgm.ingame.start`（4 stem，P0） |
| 0.3s | 第 1 份食物落下 | 普通落地无声；若金蛋糕 `golden.spawn` |
| 2.2s | 第 1 刀慢刀起手 | `attack.slow.windup` → `slow_windup_p0`，duck -4dB |
| 3.48s | 慢刀挥击 | `attack.slow.swing` → `slow_swing` |
| 3.60s | 慢刀落刀 | 落空 `slow_impact_miss` / 命中 `hit.slow`；+100ms `heart_lost`；+50ms `dodge_clean` |
| 5.2s | 第 1 刀快刀起手 | `attack.fast.windup` → `fast_windup`，duck -2dB |
| 5.89s | 快刀挥击 | `attack.fast.swing` → `fast_swing` |
| 5.95s | 快刀落刀 | 落空 `fast_impact_miss` / 命中 `hit.fast`；越过 `bird.jump_over_fast` |
| 8.0s | 第 2 刀慢刀起手 | `attack.slow.windup` → `slow_windup_p0`，duck -4dB |
| 9.28s / 9.40s | 慢刀挥击 / 落刀 | `slow_swing` / `slow_impact_miss` 或 `hit.slow` |
| 10.0s | 进入 P1 | `bgm.ingame.phase` P1：drums 0→1 |
| 10.5s 起 | 随机单刀（P1 前摇） | 快 0.68s / 慢 1.30s，见 7.5 |
| 25.0s | 进入 P2 | `bgm.ingame.phase` P2：bass 0→1 |
| 30.0s 起 | 双刀合击（P1 功能） | `attack.dual.windup`（+0.40s `fast_windup`、+0.95s 快刀落刀、+1.30s 慢刀落刀 + `dual_clash`） |
| 45.0s | 进入 P3 | `bgm.ingame.phase` P3：tension 0→1（满配） |
| 50.0–56.0s | 剩余 10→4 秒 | `countdown.tick` → `countdown_tick`（每秒整点） |
| 57.0 / 58.0 / 59.0s | 剩余 3 / 2 / 1 秒 | `countdown.final` → `countdown_final_3 / _2 / _1` |
| 57.5s | 停止刷新食物 | 无音效 |
| 58.5s | 收刀 | `timer.knife_down` → `knife_down`（duck -2dB）；BGM 第 40 小节收束 |
| 60.0s | 时间到（还有心） | `match.time_up` → `time_up`；stem 播完停止 |
| 60.25s | 结算面板 | `bgm.result.win` → `bgm_result_win`；滚动 `result.score_tick`；落定 `result.score_finish`；破纪录 `result.new_record` |
| 任意时刻 3 心归零 | 提前失败 | 命中音 +120ms `match.fail`（`fail_sting`）+ `bgm.ingame.stop`；+350ms `bgm.result.fail` |

## 附录 B：设计案条款 → 音频交付对照

| 设计案要求（v0.3） | 交付对应 |
|---|---|
| 快刀起手：短促高频“叮！”（约 0.08s） | `fast_windup`（主体约 0.08s，文件 0.16s，C7 2093Hz 金属泛音） |
| 慢刀起手：低沉持续“嗡——”，音高随内圈收缩上升（约 0.8s） | `slow_windup_p0..p3`（1.40/1.30/1.20/1.10s，98→147Hz 上升 + 风压） |
| 快刀落空：短促“笃” + 金属余音 | `fast_impact_miss` |
| 慢刀落空：沉重“咚” + 桌面回响 | `slow_impact_miss` |
| 快刀命中：“噗” + 低音撞击 | `hit_fast`（+ 小鸟“啾”+ 羽毛） |
| 慢刀命中：更重的“咚” + 小鸟“啾” | `hit_slow` |
| 干净躲避：轻“嗖”；每 3 次闪避奖励 | `dodge_clean`、`dodge_reward` |
| 扑跃越过快刀：清脆“叮”+ 翅膀“扑” | `bird_jump_over_fast` |
| 吃普通食物：“咔嚓”，每 2 连击升半音，上限 +6 | `eat_crumb` / `eat_biscuit` / `eat_rice` + 升调规则 |
| 吃新口味：独特音色 + 短“叮” | 食物音 + `new_flavor_ding`（+60ms） |
| 稀有/传说：芝士“咚”、果酱“啵”、金蛋糕“叮铃” | `eat_cheese`、`eat_jam`、`eat_golden` |
| 连击到 5/10/15：上行三连音 | `combo_up_1/2/3` |
| 吃齐全部口味：上行琶音 | `all_flavors` |
| 护盾抵挡：“啵” + 泡泡破裂 | `shield_block` |
| 加速生效：短促“呼” | `speed_boost` |
| 金蛋糕落地“叮”；过期下行“叮…” | `golden_spawn`、`golden_expire` |
| 冲刺“嗖”；扑跃“扑/哒”；冷却中“嗒” | `bird_dash`、`bird_jump` + `bird_land`、`cooldown_deny` |
| 最后 10 秒：每秒“滴”，最后 3 秒升调 | `countdown_tick`（50–56s）、`countdown_final_3/2/1`（57/58/59s） |
| 58.5s 收刀“哐”+ 短促音乐收束 | `knife_down` + BGM 第 40 小节收束 |
| 60.0s 到点：清脆“叮！”+ 音乐终止 | `time_up` + stem 自然结束 |
| 心归零：低沉“唉” + 小鸟“啾…” | `fail_sting`（长号 + 低落“啾”）+ `bgm_result_fail` |
| 新纪录：小号角 0.8s | `stinger_new_record`（2.0s 号角 + 滚奏 + 镲 + 钟琴） |
| 音乐：轻快拨弦/木琴循环，P0 轻松，P1 加鼓点，P2 加低音，P3 维持；慢刀 duck -4dB；60s 收束 | `bgm_ingame_l0..l3` 四层 + `bgm_ingame_full`；duck 规则见 2.1.5 / 5.5 |
| 不依赖语音；人类 2–3 句短气泡可关闭 | 本版不做语音（见 3.5 / 9.1 #1）；收刀“叹气”为气声 |
| 不依赖音频也能玩 | 所有预警均有视觉计时（红圈内圈 / 橙线闪两下）；预警音跟随音效开关（9.1 #6） |

## 附录 C：交付检查记录（2026-12-26）

- `python build_all.py` 全量重建通过（约 55 秒）：SFX 55 个 → BGM 8 个 → OGG 63 + MP3 63 → manifest → preview → 文档同步 → 自检 **15/15**。
- 试听页经 Chrome 无头渲染验证：55 张 SFX 卡片、3 张菜单/结算卡片、4 条分层卡片正常生成；脚本语法检查通过。
- 完整实测表见 `assets/audio/audio-report.md`。
