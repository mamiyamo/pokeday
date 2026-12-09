#!/usr/bin/env python3
"""ポケモンの顔アイコンをポケモンスリープ攻略・検証Wiki*から取得し、
public/pokemon/ に WebP で同梱し直すスクリプト。

出所: https://wikiwiki.jp/poke_sleep/ の「ポケモンの一覧」ページに
添付されているゲーム内顔アイコン（150x150 PNG）。
料理画像（public/dishes/）と同じ手順で取得する。

処理:
  1. 上流データ（upstream/src/data/pokemon.json）の全エントリについて、
     Wiki の添付ファイル名を決める（通常種は図鑑番号 NNN.png、
     フォルムは FORM_ATTACHMENTS の対応表、バケッチャ/パンプジン の
     サイズ違いは通常種と同一アイコンを使う）。
  2. CDN（cdn.wikiwiki.jp の ::ref）から PNG をダウンロードする
     （tools/.icon-cache/ にキャッシュし、再実行時は使い回す）。
  3. 100x100 に縮小して WebP (quality=90) で public/pokemon/ に保存する。
  4. idForm → ファイル名の対応表を src/data/pokemonIcons.ts に生成する。
  5. Wiki の「ポケモンの一覧」ページの行と突き合わせ、対応漏れを検出する。

使い方: リポジトリルートで `python3 tools/fetch-pokemon-icons.py`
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
POKEMON_JSON = ROOT / "upstream" / "src" / "data" / "pokemon.json"
JA_JSON = ROOT / "upstream" / "src" / "i18n" / "ja" / "pokemons.json"
OUT_DIR = ROOT / "public" / "pokemon"
CACHE_DIR = ROOT / "tools" / ".icon-cache"
MAP_TS = ROOT / "src" / "data" / "pokemonIcons.ts"

WIKI_LIST_URL = "https://wikiwiki.jp/poke_sleep/%E3%83%9D%E3%82%B1%E3%83%A2%E3%83%B3%E3%81%AE%E4%B8%80%E8%A6%A7"
REF_BASE = (
    "https://cdn.wikiwiki.jp/to/w/poke_sleep/"
    + urllib.parse.quote("ポケモンの一覧")
    + "/::ref/"
)
UA = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/131.0.0.0 Safari/537.36"
)

# 上流 PokemonIv の form 番号（upstream/src/util/PokemonIv.ts の formMap と同じ）
FORM_NUMBER = {
    None: 0,
    "Halloween": 1,
    "Holiday": 2,
    "Alola": 3,
    "Paldea": 4,
    "Amped": 5,
    "Low Key": 6,
    "Small": 7,
    "Medium": 8,
    "Large": 9,
    "Jumbo": 10,
    "Captain": 11,
    "Halloween2": 12,
    "Hisui": 13,
}

# フォルム違いの Wiki 添付ファイル名（英語名 → 添付ファイル名）。
# 各フォルムの個別ページで 100x100 表示されている顔アイコンから確認した。
# ローカル名は "<図鑑番号>-<フォルム>.webp" に統一する。
FORM_ATTACHMENTS = {
    "Pikachu (Halloween)": "025-halloween.png",
    "Pikachu (Halloween2)": "025-halloween2024.png",
    "Pikachu (Holiday)": "025-holiday.png",
    "Pikachu (Captain)": "025-captain.png",
    "Eevee (Halloween)": "133-halloween2025.png",
    "Eevee (Halloween2)": "133-halloween2026.png",
    "Eevee (Holiday)": "133-holiday.png",
    "Spheal (Holiday)": "363-holiday.png",
    "Vulpix (Alola)": "037-alolan.png",
    "Ninetales (Alola)": "038-alolan.png",
    "Growlithe (Hisui)": "058-hisuian.png",
    "Arcanine (Hisui)": "059-hisuian.png",
    "Wooper (Paldea)": "194-paldean.png",
    "Toxtricity (Amped)": "849-amped.png",
    "Toxtricity (Low Key)": "849-lowkey.png",
}

# ローカルファイル名のフォルム部分（英語名 → スラッグ）
FORM_SLUG = {
    "Pikachu (Halloween)": "halloween",
    "Pikachu (Halloween2)": "halloween2",
    "Pikachu (Holiday)": "holiday",
    "Pikachu (Captain)": "captain",
    "Eevee (Halloween)": "halloween",
    "Eevee (Halloween2)": "halloween2",
    "Eevee (Holiday)": "holiday",
    "Spheal (Holiday)": "holiday",
    "Vulpix (Alola)": "alola",
    "Ninetales (Alola)": "alola",
    "Growlithe (Hisui)": "hisui",
    "Arcanine (Hisui)": "hisui",
    "Wooper (Paldea)": "paldea",
    "Toxtricity (Amped)": "amped",
    "Toxtricity (Low Key)": "lowkey",
}

# Wiki に顔アイコンが存在しないエントリ（上流データ内のダミー行）。
# idForm は POKEMON_ICON_FALLBACK_IDFORMS として生成され、
# 表示側は上流 SVG にフォールバックする。
FALLBACK_NAMES = {"Pikachu (Low Key)"}

# バケッチャ/パンプジンのサイズ違いは Wiki・ゲーム内とも同一の顔アイコン。
SIZE_FORM_DEX = {710, 711}


def fetch(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as res:
        return res.read()


def normalize_ja(name: str | None) -> str | None:
    if name is None:
        return None
    s = re.sub(r"\s+", "", name).replace("（", "(").replace("）", ")")
    s = s.replace("のすがた", "").replace("なすがた", "")
    return s


def wiki_rows() -> list[tuple[int, str]]:
    """Wiki「ポケモンの一覧」の (図鑑番号, ページタイトル) 一覧を返す。"""
    html = fetch(WIKI_LIST_URL).decode("utf-8", errors="replace")
    rows = []
    for row in re.findall(r"<tr[^>]*>(.*?)</tr>", html, re.S):
        m = re.search(r">(\d{4})</td>", row)
        if not m:
            continue
        a = re.search(r'<a href="/poke_sleep/[^"]+" title="([^"]+)"', row)
        rows.append((int(m.group(1)), a.group(1) if a else ""))
    return rows


def main() -> int:
    pokemons = json.loads(POKEMON_JSON.read_text(encoding="utf-8"))
    ja = json.loads(JA_JSON.read_text(encoding="utf-8"))["pokemons"]

    entries = []  # (idForm, dex, en_name, wiki_file or None, local_file or None)
    for p in pokemons:
        id_form = p["id"] + (FORM_NUMBER[p.get("form")] << 12)
        name = p["name"]
        if name in FALLBACK_NAMES:
            entries.append((id_form, p["id"], name, None, None))
        elif name in FORM_ATTACHMENTS:
            local = f"{p['id']:03d}-{FORM_SLUG[name]}.webp"
            entries.append((id_form, p["id"], name, FORM_ATTACHMENTS[name], local))
        else:
            # 通常種とサイズ違い（同一アイコン）は図鑑番号のファイルを使う。
            local = f"{p['id']:03d}.webp"
            entries.append((id_form, p["id"], name, f"{p['id']:03d}.png", local))

    # Wiki の一覧と突き合わせ（対応漏れの検出）
    rows = wiki_rows()
    row_keys = [(dex, normalize_ja(title)) for dex, title in rows]
    used: set[int] = set()
    mismatches = []
    for id_form, dex, name, wiki_file, _local in entries:
        if wiki_file is None:
            continue
        ja_name = ja.get(name)
        if dex in SIZE_FORM_DEX:
            key = (dex, normalize_ja(ja_name.split(" (")[0]) if ja_name else None)
            # サイズ違いは種名のみで照合する
            cands = [i for i, k in enumerate(row_keys) if k[0] == dex and i not in used]
        else:
            key = (dex, normalize_ja(ja_name))
            cands = [
                i
                for i, k in enumerate(row_keys)
                if k == key and i not in used
            ]
        if cands:
            used.add(cands[0])
        else:
            mismatches.append((id_form, dex, name, ja_name))
    if mismatches:
        print("Wiki 一覧と対応しないエントリ:", file=sys.stderr)
        for m in mismatches:
            print("  ", m, file=sys.stderr)
        return 1
    print(f"Wiki 一覧との照合 OK（{len(rows)} 行 / 対象 {len(entries)} 件）")

    # ダウンロードと変換
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    unique_files = {}
    for _id_form, _dex, _name, wiki_file, local in entries:
        if wiki_file is not None:
            unique_files[wiki_file] = local

    total = 0
    sizes = []
    for wiki_file, local in sorted(unique_files.items()):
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
        out = OUT_DIR / local
        img.save(out, "WEBP", quality=90, method=6)
        sz = out.stat().st_size
        sizes.append((local, sz, src_size))
        total += sz
    sizes.sort(key=lambda x: -x[1])
    print(f"変換完了: {len(sizes)} ファイル, 合計 {total} バイト "
          f"(平均 {total // len(sizes)}, 最大 {sizes[0][1]}: {sizes[0][0]})")
    odd = [s for s in sizes if s[2] != (150, 150)]
    if odd:
        print("元画像が 150x150 でないもの:", odd)

    # 対応表 TS の生成
    lines = [
        "// ポケモンの顔アイコン対応表（idForm → public/pokemon/ のファイル名）。",
        "// tools/fetch-pokemon-icons.py が生成する。手で編集しないこと。",
        "// 出所: ポケモンスリープ攻略・検証Wiki*「ポケモンの一覧」の顔アイコン。",
        "",
        "export const POKEMON_ICON_FILES: Readonly<Record<number, string>> = {",
    ]
    for id_form, _dex, name, _wiki, local in sorted(entries):
        if local is not None:
            lines.append(f"\t{id_form}: \"{local}\", // {name}")
    lines += [
        "};",
        "",
        "/**",
        " * Wiki に顔アイコンがないため、上流 SVG にフォールバックする idForm。",
        " * 24601 = Pikachu (Low Key): 上流データ内のダミー行",
        " * （実在のポケモンではなく、Wiki の一覧にも載っていない）。",
        " */",
        "export const POKEMON_ICON_FALLBACK_IDFORMS: readonly number[] = [",
    ]
    for id_form, _dex, name, wiki_file, _local in sorted(entries):
        if wiki_file is None:
            lines.append(f"\t{id_form}, // {name}")
    lines += ["];", ""]
    MAP_TS.write_text("\n".join(lines), encoding="utf-8")
    print(f"対応表を生成: {MAP_TS.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
