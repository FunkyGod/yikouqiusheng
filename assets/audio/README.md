# assets/audio — 《一口求生》音频资源

> 完整设计、规格与接入说明见 **[docs/audio-design.md](../../docs/audio-design.md)**。  
> 程序清单：**[audio-manifest.json](audio-manifest.json)**（唯一契约，事件名 → 文件 / 时机 / 混音规则）。  
> 试听台：用浏览器打开 **[preview.html](preview.html)**（需与本目录的 `export/` 保持相对位置）。  
> 实测报告：**[audio-report.md](audio-report.md)**（15/15 项自检通过）。

## 目录结构

```
assets/audio/
├─ audio-manifest.json        程序用清单（BGM / SFX / 事件 / 时间轴 / 混音规则）
├─ audio-report.md            自检报告（文件存在性、时长、响度、OGG 可读性、预警区分度等）
├─ preview.html               本地试听台（4 层 BGM 同步模拟 + 55 个 SFX 点击试听 + 连击升调模拟）
├─ bgm/                       BGM 母带：WAV 48kHz / 16-bit / 立体声（8 个）
├─ sfx/                       SFX 母带：WAV 48kHz / 16-bit / 单声道（55 个）
├─ export/
│  ├─ bgm/                    运行时 OGG Vorbis q6（8 个）+ MP3 256k 兜底（8 个）
│  └─ sfx/                    运行时 OGG Vorbis q5（55 个）+ MP3 192k 兜底（55 个）
└─ source/                    可复现的合成脚本（Python 3.13 + numpy）
   ├─ synth_core.py           DSP 核心：振荡器/包络/滤波/混响/BS.1770 响度测量/WAV/转码
   ├─ instruments.py          卡通虚拟乐器：木琴、钟琴、拨弦、低音、铜管、鼓组、扫频噪声、鸟鸣
   ├─ gen_sfx.py              55 个 SFX 生成器 + 峰值目标表 REGISTRY
   ├─ gen_bgm.py              局内 60s 分层曲 + 菜单循环 + 胜利/失败短乐句
   ├─ audio_catalog.py        元数据唯一来源（BGM/SFX/事件/混音/命名/时间轴）
   ├─ export_audio.py         WAV → OGG / MP3（ffmpeg libvorbis / libmp3lame）
   ├─ build_manifest.py       实测全部 WAV 并生成 audio-manifest.json
   ├─ build_preview.py        生成 preview.html
   ├─ inject_doc_tables.py    把清单表格同步进 docs/audio-design.md
   ├─ verify_audio.py         自检并生成 audio-report.md
   └─ build_all.py            一键重建：SFX → BGM → 导出 → 清单 → 试听页 → 自检
```

## 快速试听

1. 浏览器打开 `preview.html`，点 **「播放 60 秒模拟」**：能听到 0–10s 只有木琴+拨弦，10s 加鼓，25s 加低音，45s 加紧迫层，58.5s 收束，60s 结束；2.2s / 8.0s / 30.0s 会自动演示慢刀预警时 BGM 降 4dB。
2. 在 SFX 区点 **慢刀起手（p0 1.40s）** 与 **快刀起手**：一个低沉“嗡——”渐升，一个短促高频“叮”，闭眼也能区分。
3. 拖动“连击升调模拟”滑块，再点面包屑 / 饼干屑 / 米粒，可试听连击升调（每 2 连击 +1 半音，上限 +6）。

## 重新生成

```powershell
cd assets/audio/source
python build_all.py        # 全量重建（约 55 秒，含文档表格同步与自检）
```

依赖：Python 3.13、numpy 2.1；转码用本机 ffmpeg（自动查找 `C:\Program Files\Jellyfin\Server\ffmpeg.exe` 或 `imageio_ffmpeg` 自带版本）。  
仅重做单个 SFX：`python gen_sfx.py eat_crumb`（之后重新跑 `export_audio.py`、`build_manifest.py`、`verify_audio.py`、`build_preview.py`，或直接 `build_all.py`）。
