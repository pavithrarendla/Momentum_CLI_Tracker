# -*- mode: python ; coding: utf-8 -*-
"""PyInstaller spec for Momentum Native Windows Activity Tracker executable."""

a = Analysis(
    ['momentum_tracker/main.py'],
    pathex=['.'],
    binaries=[],
    datas=[],
    hiddenimports=['psutil', 'requests', 'win32gui', 'win32process', 'win32api'],
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[],
    noarchive=False,
)
pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    a.binaries,
    a.datas,
    [],
    name='MomentumTracker',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    upx_exclude=[],
    runtime_tmpdir=None,
    console=False,
    disable_windowed_traceback=False,
)
