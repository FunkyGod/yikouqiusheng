# -*- coding: utf-8 -*-
"""
build_all.py — 一键重建全部音频交付物

步骤：gen_sfx（全部 SFX WAV）→ gen_bgm（全部 BGM WAV）→ export_audio（OGG/MP3）
      → build_manifest（实测 + audio-manifest.json）→ build_preview（preview.html）
      → inject_doc_tables（同步 docs/audio-design.md 表格）→ verify_audio（自检 + audio-report.md）

用法：python build_all.py
"""
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)


def main():
    t0 = time.time()
    import gen_sfx
    import gen_bgm
    import export_audio
    import build_manifest
    import build_preview
    import inject_doc_tables
    import verify_audio

    print('=== 1/7 生成 SFX ===')
    gen_sfx.generate_all()
    print('=== 2/7 生成 BGM ===')
    gen_bgm.render_all()
    print('=== 3/7 导出 OGG / MP3 ===')
    export_audio.main()
    print('=== 4/7 生成 manifest ===')
    build_manifest.build()
    print('=== 5/7 生成试听页 ===')
    build_preview.main()
    print('=== 6/7 同步文档表格 ===')
    inject_doc_tables.main()
    print('=== 7/7 自检 ===')
    ok = verify_audio.main()
    print(f'完成，用时 {time.time() - t0:.1f}s，自检 {"通过" if ok else "存在失败项"}')
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main())
