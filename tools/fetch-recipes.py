#!/usr/bin/env python3
"""全レシピ（81品）のデータをポケモンスリープ攻略・検証Wiki*から取得し、
検証したうえで JSON で出力するスクリプト。

出所: https://wikiwiki.jp/poke_sleep/ の「料理/レシピの一覧」ページ。
料理画像（public/dishes/）やポケモンの顔アイコンと同じ出所。
src/data/pokedayRecipes.ts のデータはこの出力が正であり、
レシピが追加・変更されたら再実行して差分を確認すること。

検証（1件でも失敗したら終了コード 1）:
  1. カテゴリごとに 26 / 27 / 28 品、合計 81 品あること
     （ごちゃまぜ系は固定レシピではないため対象外）。
  2. 食材の必要数の合計が Wiki の「計」と一致すること。
  3. Lv1 エナジーが Round[ Σ(食材エナジー×必要数) × (1 + ボーナス) ] と
     一致すること。食材エナジーは上流 PokemonRp.ingredientStrength の値。
     ボーナスは「料理」ページの食材の数ボーナス表（下記 TIER_BONUS）が正で、
     例外8品（1ランク上）は EXCEPTION_BONUS に明記する。

使い方: リポジトリルートで `python3 tools/fetch-recipes.py > recipes.json`
依存: Python 3 のみ。
"""

import json
import math
import re
import sys
import urllib.request

LIST_URL = (
    "https://wikiwiki.jp/poke_sleep/"
    "%E6%96%99%E7%90%86/%E3%83%AC%E3%82%B7%E3%83%94%E3%81%AE%E4%B8%80%E8%A6%A7"
)
UA = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/131.0.0.0 Safari/537.36"
)

# カテゴリ見出しのアンカー → pokeday のカテゴリキー
SECTIONS = [
    ("curry_stew", "curry"),
    ("salad", "salad"),
    ("drink_dessert", "dessert"),
]
EXPECTED_COUNTS = {"curry": 26, "salad": 27, "dessert": 28}

# 食材の日本語名 → IngredientName（上流 src/i18n/ja/data.json の ingredients と一致）
INGREDIENT_KEYS = {
    "ふといながねぎ": "leek",
    "あじわいキノコ": "mushroom",
    "とくせんエッグ": "egg",
    "ほっこりポテト": "potato",
    "とくせんリンゴ": "apple",
    "げきからハーブ": "herb",
    "マメミート": "sausage",
    "モーモーミルク": "milk",
    "あまいミツ": "honey",
    "ピュアなオイル": "oil",
    "あったかジンジャー": "ginger",
    "あんみんトマト": "tomato",
    "リラックスカカオ": "cacao",
    "おいしいシッポ": "tail",
    "ワカクサ大豆": "soy",
    "ワカクサコーン": "corn",
    "めざましコーヒー": "coffee",
    "ずっしりカボチャ": "pumpkin",
    "つやつやアボカド": "avocado",
    "ひとくちナッツ": "nuts",
}

# 食材エナジー（上流 PokemonRp.ingredientStrength）
INGREDIENT_STRENGTH = {
    "leek": 185, "mushroom": 167, "egg": 115, "potato": 124, "apple": 90,
    "herb": 130, "sausage": 103, "milk": 98, "honey": 101, "oil": 121,
    "ginger": 109, "tomato": 110, "cacao": 151, "tail": 342, "soy": 100,
    "corn": 140, "coffee": 153, "pumpkin": 250, "avocado": 162, "nuts": 112,
}


def tier_bonus(total: int) -> float:
    """食材の数ボーナス（%）。Wiki「料理」の表が正。

    表: 7~9→18.72, 14~16→18.77, 17~26→20.51, 30~39→25, 40~56→35,
    57~77→48, 78~102→61, 103~115→78, 121→82。
    表に区間のない個数（10~13, 27~29, 116~120）は現行レシピに存在しない。
    ここでは下の区間の値をそのまま使う（該当レシピが出たら再検証すること）。
    """
    if total >= 121:
        return 82
    if total >= 103:
        return 78
    if total >= 78:
        return 61
    if total >= 57:
        return 48
    if total >= 40:
        return 35
    if total >= 30:
        return 25
    if total >= 17:
        return 20.51
    if total >= 14:
        return 18.77
    return 18.72


# ボーナスが1ランク上になる例外（Wiki「料理」の例外一覧が正）。
EXCEPTION_BONUS = {
    "ピヨピヨパンチ辛口カレー": 35,   # 33個（通常 25）
    "ニンジャカレー": 48,             # 50個（通常 35）
    "みだれづきコーンサラダ": 25,     # 17個（通常 20.51）
    "うるおいとうふサラダ": 25,       # 24個（通常 20.51）
    "めいそうスイートサラダ": 48,     # 49個（通常 35）
    "はなびらのまいチョコタルト": 25,  # 22個（通常 20.51）
    "ちからもちソイドーナッツ": 35,   # 35個（通常 25）
    "だいばくはつポップコーン": 35,   # 36個（通常 25）
}


def fetch(url: str) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as res:
        return res.read().decode("utf-8", errors="replace")


def strip_tags(fragment: str) -> str:
    text = re.sub(r"<[^>]+>", "", fragment)
    return (
        text.replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", '"')
        .strip()
    )


def parse_rows(section_html: str) -> list[dict]:
    recipes = []
    for row in re.findall(r"<tr>(.*?)</tr>", section_html, re.S):
        cells = re.findall(r"<td[^>]*>(.*?)</td>", row, re.S)
        if len(cells) != 6:
            continue
        number = strip_tags(cells[0])
        if not number.isdigit():
            continue  # ごちゃまぜ系（番号「-」）は固定レシピではない
        # 料理名: 説明ツールチップ（[tip] アイコンのみの span）を取り除き、
        # 残りのタグを落とす。用語ツールチップ（例: ベイビィハニーカレーの
        # 「ベイビィ」）は料理名の一部なのでテキストを残すこと。
        name_cell = re.sub(
            r'<span class="tooltip"[^>]*>\s*<img[^>]*>\s*</span>',
            "",
            cells[2],
        )
        name = strip_tags(name_cell)
        # 食材: アイコン画像の alt（食材名）と直後の ×N
        ingredients = []
        for alt, count in re.findall(
            r'alt="([^"]+)"[^>]*></span>×(\d+)', cells[3]
        ):
            if alt not in INGREDIENT_KEYS:
                raise ValueError(f"未知の食材名: {alt}（{name}）")
            ingredients.append(
                {"name": INGREDIENT_KEYS[alt], "count": int(count)}
            )
        image_match = re.search(r"::attach/([^\"?]+)", cells[1])
        recipes.append(
            {
                "name": name,
                "imageFile": image_match.group(1) if image_match else None,
                "ingredients": ingredients,
                "totalCount": int(strip_tags(cells[4])),
                "baseEnergy": int(strip_tags(cells[5])),
            }
        )
    return recipes


def main() -> int:
    html = fetch(LIST_URL)
    anchors = []
    for anchor, _category in SECTIONS:
        pos = html.find(f'name="{anchor}"')
        if pos < 0:
            print(f"カテゴリ見出しが見つからない: {anchor}", file=sys.stderr)
            return 1
        anchors.append(pos)
    anchors.append(len(html))

    errors = []
    result = []
    for i, (_anchor, category) in enumerate(SECTIONS):
        section_html = html[anchors[i]:anchors[i + 1]]
        recipes = parse_rows(section_html)
        if len(recipes) != EXPECTED_COUNTS[category]:
            errors.append(
                f"{category}: {len(recipes)} 品（期待 {EXPECTED_COUNTS[category]}）"
            )
        for recipe in recipes:
            total = sum(ing["count"] for ing in recipe["ingredients"])
            if total != recipe["totalCount"]:
                errors.append(
                    f"{recipe['name']}: 食材合計 {total} != Wiki の計 {recipe['totalCount']}"
                )
            bonus = EXCEPTION_BONUS.get(recipe["name"], tier_bonus(total))
            sigma = sum(
                INGREDIENT_STRENGTH[ing["name"]] * ing["count"]
                for ing in recipe["ingredients"]
            )
            expected = math.floor(sigma * (1 + bonus / 100) + 0.5)
            diff = abs(expected - recipe["baseEnergy"])
            if diff > 1:
                errors.append(
                    f"{recipe['name']}: Lv1 エナジー {recipe['baseEnergy']} != "
                    f"計算値 {expected}（Σ={sigma}, bonus={bonus}%）"
                )
            elif diff == 1:
                # 丸め境界（ゲーム側の浮動小数点の丸め方で ±1 ずれる）。
                # pokeday 側の整合性テストの許容（0.1%）内であること。
                print(
                    f"警告: {recipe['name']} は丸め境界で ±1 の差"
                    f"（Wiki {recipe['baseEnergy']} / 計算 {expected}）",
                    file=sys.stderr,
                )
            result.append(
                {
                    "category": category,
                    "name": recipe["name"],
                    "baseEnergy": recipe["baseEnergy"],
                    "recipeBonus": bonus,
                    "imageFile": recipe["imageFile"],
                    "ingredients": recipe["ingredients"],
                }
            )
    if errors:
        print("検証エラー:", file=sys.stderr)
        for error in errors:
            print("  ", error, file=sys.stderr)
        return 1
    print(
        f"検証 OK: 全 {len(result)} 品（食材合計・Lv1 エナジーの計算一致）",
        file=sys.stderr,
    )
    json.dump(result, sys.stdout, ensure_ascii=False, indent=1)
    print()
    return 0


if __name__ == "__main__":
    sys.exit(main())
