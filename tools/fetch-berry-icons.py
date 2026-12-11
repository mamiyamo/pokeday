#!/usr/bin/env python3
"""きのみ画像（全18種）をポケモンスリープ攻略・検証Wiki*から取得し、
public/berries/ に WebP で同梱し直すスクリプト。

出所: https://wikiwiki.jp/poke_sleep/ の「きのみ/きのみの一覧」ページに
添付されているゲーム内きのみ画像（150x150 PNG）。
ポケモンの顔アイコン（tools/fetch-pokemon-icons.py）と同じ手順で取得する。

処理:
  1. Wiki の「きのみ」ページの一覧表を解析し、BERRIES 表
     （タイプ → Wiki 添付ファイル名・日本語名）がページの内容
     （きのみ名・タイプ・基礎エナジー）と一致することを検証する。
     基礎エナジーは上流の berryBaseStrength（upstream/src/util/Berry.ts）
     とも突き合わせる。1件でも食い違えば終了コード 1。
  2. CDN（cdn.wikiwiki.jp の ::ref）から PNG をダウンロードする
     （tools/.berry-cache/ にキャッシュし、再実行時は使い回す）。
  3. 100x100 に縮小して WebP (quality=90) で public/berries/ に保存する。
  4. タイプ → ファイル名・日本語名の対応表を
     src/data/berryIcons.ts に生成する。

使い方: リポジトリルートで `python3 tools/fetch-berry-icons.py`
依存: Python 3 + Pillow（変換に使用）。
"""

import io
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
BERRY_TS = ROOT / "upstream" / "src" / "util" / "Berry.ts"
DATA_JA_JSON = ROOT / "upstream" / "src" / "i18n" / "ja" / "data.json"
OUT_DIR = ROOT / "public" / "berries"
CACHE_DIR = ROOT / "tools" / ".berry-cache"
MAP_TS = ROOT / "src" / "data" / "berryIcons.ts"

WIKI_PAGE_URL = "https://wikiwiki.jp/poke_sleep/%E3%81%8D%E3%81%AE%E3%81%BF"
REF_BASE = (
    "https://cdn.wikiwiki.jp/to/w/poke_sleep/"
    + urllib.parse.quote("きのみ/きのみの一覧")
    + "/::ref/"
)
UA = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/131.0.0.0 Safari/537.36"
)

# タイプ（上流 PokemonType の英語キー）→ Wiki 添付ファイル名の stem と
# 日本語名。出典は Wiki「きのみ」ページの一覧表（スクリプトが実行時に
# ページと突き合わせて検証する）。
BERRIES = [
    # (type, wiki stem, 日本語名)
    ("normal", "persimberry", "キーのみ"),
    ("fire", "leppaberry", "ヒメリのみ"),
    ("water", "oranberry", "オレンのみ"),
    ("electric", "grepaberry", "ウブのみ"),
    ("grass", "durinberry", "ドリのみ"),
    ("ice", "rawstberry", "チーゴのみ"),
    ("fighting", "cheriberry", "クラボのみ"),
    ("poison", "chestoberry", "カゴのみ"),
    ("ground", "figyberry", "フィラのみ"),
    ("flying", "pamtreberry", "シーヤのみ"),
    ("psychic", "magoberry", "マゴのみ"),
    ("bug", "lumberry", "ラムのみ"),
    ("rock", "sitrusberry", "オボンのみ"),
    ("ghost", "blukberry", "ブリーのみ"),
    ("dragon", "yacheberry", "ヤチェのみ"),
    ("dark", "wikiberry", "ウイのみ"),
    ("steel", "belueberry", "ベリブのみ"),
    ("fairy", "pechaberry", "モモンのみ"),
]


def fetch(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as res:
        return res.read()


def upstream_base_strength() -> dict[str, int]:
    """上流 Berry.ts の berryBaseStrength（タイプ → 基礎エナジー）を読む。"""
    text = BERRY_TS.read_text(encoding="utf-8")
    m = re.search(r"berryBaseStrength[^=]*=\s*\{(.*?)\};", text, re.S)
    if not m:
        raise ValueError("berryBaseStrength が見つからない")
    return {
        key: int(value)
        for key, value in re.findall(r"(\w+):\s*(\d+)", m.group(1))
    }


def wiki_rows() -> dict[str, tuple[str, str, int]]:
    """Wiki「きのみ」の一覧表から stem → (日本語名, タイプ日本語名, 基礎値)。"""
    html = fetch(WIKI_PAGE_URL).decode("utf-8", errors="replace")
    rows: dict[str, tuple[str, str, int]] = {}
    for row in re.findall(r"<tr[^>]*>(.*?)</tr>", html, re.S):
        m = re.search(r"([A-Za-z]+berry)\.png", row)
        if not m or m.group(1) in rows:
            continue
        text = re.sub(r"<[^>]+>", "|", row)
        parts = [p.strip() for p in text.split("|") if p.strip()]
        # 一覧表の行は [名前, フレーバーテキスト…, タイプ, 基礎値, 主な島]
        # の並び（フレーバー文中の改行でセルが増えるため末尾から読む）。
        if len(parts) < 5:
            continue
        name, type_ja, base = parts[0], parts[-3], parts[-2]
        if not base.isdigit():
            continue
        rows[m.group(1)] = (name, type_ja, int(base))
    return rows


def main() -> int:
    type_ja = json.loads(DATA_JA_JSON.read_text(encoding="utf-8"))["types"]
    base_strength = upstream_base_strength()
    rows = wiki_rows()
    if len(rows) != len(BERRIES):
        print(
            f"Wiki の一覧から {len(BERRIES)} 種を読み取れない: {len(rows)} 種",
            file=sys.stderr,
        )
        return 1

    errors = []
    for type_en, stem, ja_name in BERRIES:
        wiki = rows.get(stem)
        if wiki is None:
            errors.append(f"{stem}: Wiki の一覧にない")
            continue
        w_name, w_type, w_base = wiki
        if w_name != ja_name:
            errors.append(f"{stem}: 名前が不一致 Wiki={w_name} 表={ja_name}")
        if w_type != type_ja.get(type_en):
            errors.append(
                f"{stem}: タイプが不一致 Wiki={w_type} 上流={type_ja.get(type_en)}"
            )
        if w_base != base_strength.get(type_en):
            errors.append(
                f"{stem}: 基礎値が不一致 Wiki={w_base} "
                f"上流={base_strength.get(type_en)}"
            )
    if errors:
        print("検証エラー:", file=sys.stderr)
        for error in errors:
            print("  ", error, file=sys.stderr)
        return 1
    print(f"検証 OK: 全{len(BERRIES)}種の名前・タイプ・基礎値が "
          "Wiki 一覧と上流データに一致")

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    total = 0
    sizes = []
    for _type_en, stem, _ja_name in BERRIES:
        wiki_file = f"{stem}.png"
        cache = CACHE_DIR / wiki_file
        if cache.exists():
            data = cache.read_bytes()
        else:
            data = fetch(REF_BASE + urllib.parse.quote(wiki_file))
            cache.write_bytes(data)
            time.sleep(0.05)
        img = Image.open(io.BytesIO(data))
        src_size = img.size
        img = img.convert("RGBA").resize((100, 100), Image.LANCZOS)
        out = OUT_DIR / f"{stem}.webp"
        img.save(out, "WEBP", quality=90, method=6)
        sz = out.stat().st_size
        sizes.append((out.name, sz, src_size))
        total += sz
    sizes.sort(key=lambda x: -x[1])
    print(f"変換完了: {len(sizes)} ファイル, 合計 {total} バイト "
          f"(平均 {total // len(sizes)}, 最大 {sizes[0][1]}: {sizes[0][0]})")
    odd = [s for s in sizes if s[2] != (150, 150)]
    if odd:
        print("元画像が 150x150 でないもの:", odd)

    lines = [
        "// きのみアイコン対応表（タイプ → public/berries/ のファイル名と日本語名）。",
        "// tools/fetch-berry-icons.py が生成する。手で編集しないこと。",
        "// 出所: ポケモンスリープ攻略・検証Wiki*「きのみ」のゲーム内画像。",
        'import type { PokemonType } from "../calc/upstream";',
        "",
        "export const BERRY_ICON_FILES: Readonly<Record<PokemonType, string>> = {",
    ]
    for type_en, stem, ja_name in BERRIES:
        lines.append(f'\t{type_en}: "{stem}.webp", // {ja_name}')
    lines += [
        "};",
        "",
        "/** きのみの日本語名（タイプ順）。 */",
        "export const BERRY_NAME_JA: Readonly<Record<PokemonType, string>> = {",
    ]
    for type_en, stem, ja_name in BERRIES:
        lines.append(f'\t{type_en}: "{ja_name}",')
    lines += ["};", ""]
    MAP_TS.write_text("\n".join(lines), encoding="utf-8")
    print(f"対応表を生成: {MAP_TS.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
