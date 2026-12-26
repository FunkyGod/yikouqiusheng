# -*- coding: utf-8 -*-
"""
inject_doc_tables.py — 用 audio-manifest.json 刷新 docs/audio-design.md 中的
3.3 全量 SFX 清单 与 7.3 事件映射表（保持文档与清单同步）。

用法：python inject_doc_tables.py
"""
import os
import sys
import json

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..'))
MANIFEST = os.path.join(ROOT, 'audio-manifest.json')
DOC = os.path.normpath(os.path.join(ROOT, '..', '..', 'docs', 'audio-design.md'))


def build_sfx_tables(M):
    groups = [('attack_warning', '3.3.1 攻击预警（核心）'), ('attack_action', '3.3.2 挥击 / 落空 / 合击'),
              ('hit', '3.3.3 被击中 / 掉心'), ('movement', '3.3.4 小鸟身法'),
              ('eat', '3.3.5 进食 / 得分 / 特殊食物'), ('reward', '3.3.6 躲避 / 奖励 / 护盾 / 加速'),
              ('timer', '3.3.7 倒计时 / 收刀 / 结算提示'), ('result', '3.3.8 结算'), ('ui', '3.3.9 UI')]
    out = []
    for cat, title in groups:
        items = [s for s in M['sfx'] if s['category'] == cat]
        out.append(f'\n#### {title}\n')
        out.append('| 文件 id | 事件名 | 名称 | 触发时机 | 时长(s) | 音色描述 | 优先级 | 峰值 / 最大瞬时 |')
        out.append('|---|---|---|---|---:|---|---|---|')
        for s in items:
            m = s['measured']
            notes = s['notes'].replace('|', '/')
            trig = s['trigger'].replace('|', '/')
            extra = ''
            if s.get('pitch', 'none') != 'none':
                extra = ' 变调：' + s['pitch']
            out.append(f"| `{s['id']}` | `{s['event']}` | {s['name']} | {trig} | {s['duration_s']:.2f} | {notes}{extra} | {s['priority']} | {m['peak_dbfs']:.1f} / {m['momentary_max_lufs']:.1f} |")
    return '\n'.join(out)


def build_events_table(M):
    E = M['events']

    def files(ev):
        parts = []
        if 'file' in ev: parts.append('`' + ev['file'] + '`')
        if 'bgm' in ev: parts.append('`' + ev['bgm'] + '`')
        if 'alt_single' in ev: parts.append('备用 `' + ev['alt_single'] + '`')
        if 'stems' in ev: parts.append('stem: ' + ' / '.join('`' + v + '`' for v in ev['stems'].values()))
        if 'files_by_phase' in ev: parts.append('按阶段: ' + ' / '.join(f'{k}=`{v}`' for k, v in ev['files_by_phase'].items()))
        if 'file_by_tier' in ev: parts.append('按档位: ' + ' / '.join(f'{k}=`{v}`' for k, v in ev['file_by_tier'].items()))
        if 'file_by_remaining' in ev: parts.append('按剩余秒: ' + ' / '.join(f'{k}=`{v}`' for k, v in ev['file_by_remaining'].items()))
        return ' '.join(parts) if parts else '—'

    def when(ev):
        return ev.get('at') or ev.get('when') or ev.get('desc', '')

    ev = ['| 事件名 | 音频文件 / 行为 | 触发时机 | 叠加 / 后续 / 备注 |', '|---|---|---|---|']
    for k, v in E.items():
        extra = []
        if 'delay_ms' in v: extra.append(f"延迟 {v['delay_ms']}ms")
        if 'duck_bgm_db' in v: extra.append(f"duck {v['duck_bgm_db']}dB")
        if 'follow_up' in v: extra.append('后续: ' + ', '.join(f"{x['event']}+{x.get('delay_ms', 0)}ms" for x in v['follow_up']))
        if 'pitch_by_combo' in v: extra.append('连击升调（每2连+1半音，上限+6）')
        if 'ramp_ms' in v: extra.append(f"斜坡 {v['ramp_ms']}ms")
        if v.get('loop'): extra.append('循环')
        if 'fade_out_ms' in v: extra.append(f"淡出 {v['fade_out_ms']}ms")
        if 'repeat_ms' in v: extra.append(f"每 {v['repeat_ms']}ms")
        if v.get('type') == 'bgm': extra.append('BGM')
        ev.append(f"| `{k}` | {files(v)} | {when(v).replace('|', '/')} | {'；'.join(extra) if extra else '—'} |")
    return '\n'.join(ev)


def replace_section(doc, start_marker, end_marker, new_body):
    a = doc.index(start_marker)
    b = doc.index(end_marker, a)
    return doc[:a] + new_body + doc[b:]


def main():
    M = json.load(open(MANIFEST, encoding='utf-8'))
    doc = open(DOC, encoding='utf-8').read()

    sfx_section = ('### 3.3 全量 SFX 清单（%d 个文件）\n\n'
                   '> 表中“峰值 / 最大瞬时”为 WAV 母带实测（dBFS / LUFS，BS.1770 K 加权 400ms 最大瞬时响度）；'
                   '“优先级”对应混音级别（见第 5 章）。\n' % len(M['sfx'])) + build_sfx_tables(M) + '\n\n'
    doc = replace_section(doc, '### 3.3 全量 SFX 清单', '### 3.4 变调与叠加规则', sfx_section)

    ev_section = ('### 7.3 事件 → 音频文件映射表（全量 %d 条事件）\n\n' % len(M['events'])) + build_events_table(M) + '\n\n'
    doc = replace_section(doc, '### 7.3 事件 → 音频文件映射表', '### 7.4 局内 BGM 分层播放', ev_section)

    with open(DOC, 'w', encoding='utf-8') as f:
        f.write(doc)
    print('doc tables refreshed:', DOC)


if __name__ == '__main__':
    main()
