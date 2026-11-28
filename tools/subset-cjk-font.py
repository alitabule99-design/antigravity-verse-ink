"""Subset ZCOOL QingKe HuangYou (OFL) into the CJK comic font Verse Ink embeds.

Usage:
    python tools/subset-cjk-font.py <ZCOOLQingKeHuangYou-Regular.ttf> [skin/i18n/zh-CN.json]

Keeps: every CJK character the UI dictionary can produce, the 3755 GB2312
level-1 hanzi (so model-written Chinese headings stay in one typeface), CJK
punctuation and Verse Ink's own sound-effect words. Writes
skin/fonts/VerseInkCJK.woff plus VerseInkCJK.json (the unicode-range the
runtime registers, so characters outside the subset fall back cleanly).
"""

import json
import pathlib
import sys

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = pathlib.Path(__file__).resolve().parent.parent


def gb2312_level1():
    out = set()
    for hi in range(0xB0, 0xD8):
        for lo in range(0xA1, 0xFF):
            try:
                out.add(bytes([hi, lo]).decode("gb2312"))
            except UnicodeDecodeError:
                pass
    return out


def to_ranges(codepoints):
    ranges, start, prev = [], None, None
    for cp in sorted(codepoints):
        if start is None:
            start = prev = cp
        elif cp == prev + 1:
            prev = cp
        else:
            ranges.append((start, prev))
            start = prev = cp
    if start is not None:
        ranges.append((start, prev))
    return ", ".join(f"U+{a:X}" if a == b else f"U+{a:X}-{b:X}" for a, b in ranges)


def main():
    src = pathlib.Path(sys.argv[1])
    dict_path = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / "skin" / "i18n" / "zh-CN.json"
    data = json.loads(dict_path.read_text(encoding="utf-8"))

    chars = set()
    for value in data["exact"].values():
        chars.update(value)
    for pattern in data["patterns"]:
        chars.update(pattern["replacement"])
    chars |= gb2312_level1()
    chars.update("嗖砰咻轰嘭哇啪叮咚")
    chars.update("，。、；：？！“”‘’（）《》【】…—～·「」『』〈〉")

    font = TTFont(src)
    cmap = font.getBestCmap()
    keep = sorted(ord(c) for c in chars if ord(c) >= 0x2E80 and ord(c) in cmap)

    options = subset.Options()
    options.flavor = "woff"
    options.hinting = False
    options.desubroutinize = True
    options.layout_features = ["*"]
    options.name_IDs = ["*"]
    options.name_legacy = True
    options.notdef_outline = True

    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=keep)
    subsetter.subset(font)

    out_dir = ROOT / "skin" / "fonts"
    out_font = out_dir / "VerseInkCJK.woff"
    font.flavor = "woff"
    font.save(out_font)
    (out_dir / "VerseInkCJK.json").write_text(
        json.dumps({"source": "ZCOOL QingKe HuangYou (OFL 1.1), subset", "glyphs": len(keep), "unicodeRange": to_ranges(keep)}, ensure_ascii=False),
        encoding="utf-8",
    )
    print(f"kept {len(keep)} chars -> {out_font} ({out_font.stat().st_size / 1024:.0f} KB)")


if __name__ == "__main__":
    main()
