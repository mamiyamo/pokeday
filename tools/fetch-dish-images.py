#!/usr/bin/env python3
"""料理画像（全81品）をポケモンスリープ攻略・検証Wiki*から取得し、
public/dishes/ に同梱するスクリプト。

出所: https://wikiwiki.jp/poke_sleep/ の「料理/レシピの一覧」ページの
添付画像（256x256 PNG）。ポケモンの顔アイコン（tools/fetch-pokemon-icons.py）
やレシピデータ（tools/fetch-recipes.py）と同じ出所で、一覧の解析は
fetch-recipes.py の parse_rows を再利用する。

同梱ルール（既存20品の実績に合わせる）:
  - 置き場所は public/dishes/、参照は src/data/pokedayRecipes.ts の
    image フィールド（表示は dishImageUrl 経由）。
  - ローカル名は Wiki 添付ファイル名の stem（URL デコードし、
    空白は "-" に置換。例: "hiddenpower perk-upstew_0.png" →
    "hiddenpower-perk-upstew_0"）。
  - 形式: 既存20品は「元 PNG が大きいものは WebP 変換、小さいものは
    PNG のまま」という混在状態（変換済み15品は元 34,937 バイト以上、
    PNG のままの5品は元 33,364 バイト以下。境界は実績からの推定）。
    ここでは元 PNG が 34,000 バイト以上なら WebP (quality=90) に
    変換し、未満なら PNG をそのまま保存する。サイズは 256x256 に統一。
  - 既存20品については、上記ルールで計算したローカル名が
    pokedayRecipes.ts の image と一致すること、PNG のままの品は
    バイト列まで一致することを検証する（1件でも失敗したら終了コード 1）。

使い方: リポジトリルートで `python3 tools/fetch-dish-images.py > dish-images.json`
依存: Python 3 + Pillow（変換に使用）。
出力: pokeday のレシピ名 → ローカルファイル名 の JSON（全81品）。
pokedayRecipes.ts への image の反映はこの出力を見て行うこと。
"""

import importlib.util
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
OUT_DIR = ROOT / "public" / "dishes"
CACHE_DIR = ROOT / "tools" / ".dish-cache"
RECIPES_TS = ROOT / "src" / "data" / "pokedayRecipes.ts"

ATTACH_BASE = (
    "https://cdn.wikiwiki.jp/to/w/poke_sleep/"
    + urllib.parse.quote("料理/レシピの一覧")
    + "/::attach/"
)

# WebP 変換するかどうかの境界（バイト）。既存20品の実績からの推定:
# 変換済みの最小は 34,937（おちゃかいコーンスコーン）、
# PNG のままの最大は 33,364（れんごくコーンキーマカレー）。
WEBP_THRESHOLD = 34_000

# Wiki の料理名 → pokeday のレシピ名（pokeday 側は保存キー互換のため
# 旧名を維持している2品。fetch-recipes.py の照合でも同じ差異が出る）。
NAME_ALIASES = {
    "りんごさんヨーグルトサラダ": "りんごさんヨーグルト",
    "はなふぶきミモザサラダ": "はなふぶきミモザ",
}


def load_fetch_recipes():
    spec = importlib.util.spec_from_file_location(
        "fetch_recipes", Path(__file__).parent / "fetch-recipes.py"
    )
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def wiki_recipes(fr) -> list[dict]:
    """fetch-recipes.py と同じ手順で一覧を解析し、(カテゴリ, 名前, 添付名) を返す。"""
    html = fr.fetch(fr.LIST_URL)
    anchors = []
    for anchor, _category in fr.SECTIONS:
        pos = html.find(f'name="{anchor}"')
        if pos < 0:
            raise ValueError(f"カテゴリ見出しが見つからない: {anchor}")
        anchors.append(pos)
    anchors.append(len(html))
    result = []
    for i, (_anchor, category) in enumerate(fr.SECTIONS):
        for recipe in fr.parse_rows(html[anchors[i]:anchors[i + 1]]):
            result.append(
                {
                    "category": category,
                    "wikiName": recipe["name"],
                    "imageFile": recipe["imageFile"],
                }
            )
    return result


def ts_recipe_images() -> dict[str, str | None]:
    """pokedayRecipes.ts から レシピ名 → image（無ければ None）を読む。"""
    text = RECIPES_TS.read_text(encoding="utf-8")
    mapping: dict[str, str | None] = {}
    for name, image in re.findall(
        r"name: '([^']+)',\n(?:\s*image: '([^']+)',)?", text
    ):
        mapping[name] = image if image else None
    return mapping


def local_stem(wiki_file: str) -> str:
    decoded = urllib.parse.unquote(wiki_file)
    stem = decoded.rsplit(".", 1)[0]
    return stem.replace(" ", "-")


def fetch(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as res:
        return res.read()


UA = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/131.0.0.0 Safari/537.36"
)


def main() -> int:
    fr = load_fetch_recipes()
    recipes = wiki_recipes(fr)
    if len(recipes) != 81:
        print(f"Wiki のレシピが 81 品でない: {len(recipes)}", file=sys.stderr)
        return 1
    ts_images = ts_recipe_images()
    if len(ts_images) != 81:
        print(
            f"pokedayRecipes.ts のレシピが 81 品でない: {len(ts_images)}",
            file=sys.stderr,
        )
        return 1

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    CACHE_DIR.mkdir(parents=True, exist_ok=True)

    errors = []
    mapping: dict[str, str] = {}
    fetched = []
    total_new_bytes = 0
    for recipe in recipes:
        wiki_file = recipe["imageFile"]
        ts_name = NAME_ALIASES.get(recipe["wikiName"], recipe["wikiName"])
        if wiki_file is None:
            errors.append(f"{recipe['wikiName']}: Wiki に添付画像がない")
            continue
        if ts_name not in ts_images:
            errors.append(
                f"{recipe['wikiName']}: pokeday 側に対応するレシピがない"
            )
            continue
        stem = local_stem(wiki_file)
        decoded_file = urllib.parse.unquote(wiki_file)
        cache = CACHE_DIR / Path(decoded_file).name
        if cache.exists():
            data = cache.read_bytes()
        else:
            data = fetch(ATTACH_BASE + urllib.parse.quote(decoded_file))
            cache.write_bytes(data)
            time.sleep(0.05)
        if len(data) >= WEBP_THRESHOLD:
            img = Image.open(io.BytesIO(data)).convert("RGBA")
            if img.size != (256, 256):
                img = img.resize((256, 256), Image.LANCZOS)
            buf = io.BytesIO()
            img.save(buf, "WEBP", quality=90, method=6)
            payload = buf.getvalue()
            local_name = f"{stem}.webp"
        else:
            payload = data
            local_name = f"{stem}.png"
        mapping[ts_name] = local_name

        existing = ts_images[ts_name]
        out_path = OUT_DIR / local_name
        if existing is not None:
            # 既存20品: ルールから計算した名前が image と一致すること。
            if existing != local_name:
                errors.append(
                    f"{ts_name}: 既存 image {existing} != ルール計算 {local_name}"
                )
            elif local_name.endswith(".png") and out_path.exists():
                # PNG のままの品はバイト列まで一致すること。
                if out_path.read_bytes() != payload:
                    errors.append(f"{ts_name}: 既存 PNG が Wiki 原本と異なる")
            continue
        out_path.write_bytes(payload)
        fetched.append(
            (ts_name, local_name, len(data), len(payload))
        )
        total_new_bytes += len(payload)

    if errors:
        print("検証エラー:", file=sys.stderr)
        for error in errors:
            print("  ", error, file=sys.stderr)
        return 1
    print(
        f"検証 OK: 既存20品の名前・形式ルールが一致。"
        f"新規 {len(fetched)} 品を取得し public/dishes/ に保存"
        f"（合計 {total_new_bytes} バイト）",
        file=sys.stderr,
    )
    for ts_name, local_name, orig, saved in fetched:
        print(
            f"  {ts_name}: {local_name}（元 {orig} → 保存 {saved} バイト）",
            file=sys.stderr,
        )
    json.dump(mapping, sys.stdout, ensure_ascii=False, indent=1, sort_keys=True)
    print()
    return 0


if __name__ == "__main__":
    sys.exit(main())
