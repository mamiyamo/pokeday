// 食材シミュで使うレシピ定義。
// 各レシピに必要なのは baseEnergy（Lv1 のエナジー）と食材4種までの必要数、
// および recipeBonus（レシピボーナス。baseEnergy に含まれるため計算では
// 再適用しない。型のコメント参照）。
// 上流 nitoyon/pokesleep-tool にはレシピ一覧がないため、ここで管理する。
// 全81品（カレー・シチュー26／サラダ27／デザート・ドリンク28）を収録。
// データ出典: ポケモンスリープ攻略・検証Wiki「料理/レシピの一覧」。
// 取得・検証は tools/fetch-recipes.py（同Wikiから取得し、食材合計と
// Lv1 エナジーの計算一致を全品検証してから取り込む）。
// 元ファイル: mamiyamo/jibunyou-pokesuri-tool src/util/Pokeday.ts

import type { IngredientName } from '../../upstream/src/data/pokemons';

export type PokedayRecipeCategory = 'curry' | 'salad' | 'dessert';

export type PokedayIngredient = {
    name: IngredientName;
    count: number;
};

export type PokedayRecipe = {
    category: PokedayRecipeCategory;
    title: string;
    name: string;
    baseEnergy: number;
    /**
     * レシピボーナス（%）。料理ごとの「食材の数ボーナス」で、ゲーム内では
     * レシピ基本エナジー = 食材の総エナジー × (1 + レシピボーナス/100)
     * として Lv1 エナジー（baseEnergy）に既に含まれている。
     * そのため最終エナジーの計算で baseEnergy に再度掛けてはいけない
     * （二重計算になる）。ここでは表示と整合性チェック用に持つ。
     *
     * 値は食材総数で決まる（出典: ポケモンスリープ攻略・検証Wiki「料理」。
     * 上流 RecipeBonusSelect の名目値（19/25/35/…%）と違い、実際の区分値は
     * 端数を持つ。全81品について
     * Σ(食材エナジー×必要数) × (1 + bonus/100) ≒ baseEnergy を実測で確認）。
     * 区分: 7〜13個→18.72%、14〜16個→18.77%、17〜26個→20.51%、
     * 30〜39個→25%、40〜56個→35%、57〜77個→48%、78〜102個→61%、
     * 103〜115個→78%、121個→82%。
     * 例外として8品は1ランク上のボーナスが付く
     * （pokedayRecipeBonusExceptions 参照）。
     * 食材エナジーは上流 PokemonRp.ingredientStrength の値。
     */
    recipeBonus: number;
    /** public/dishes/ にある料理画像のファイル名。ない料理は画像なしで表示する。 */
    image?: string;
    ingredients: PokedayIngredient[];
};

/**
 * 食材総数からレシピボーナス（%）を返す（実際の区分値。名目値ではない）。
 * 例外8品（pokedayRecipeBonusExceptions）はこの区分より1ランク上になる。
 * 実際に採用する値は、各レシピの baseEnergy と
 * Σ(食材エナジー×必要数) × (1 + bonus/100) が一致するかで裏付けること
 * （pokedayRecipes.test.ts の整合性テストが全品を検証している）。
 */
export function recipeBonusForIngredientCount(totalCount: number): number {
    if (totalCount >= 121) return 82;
    if (totalCount >= 103) return 78;
    if (totalCount >= 78) return 61;
    if (totalCount >= 57) return 48;
    if (totalCount >= 40) return 35;
    if (totalCount >= 30) return 25;
    if (totalCount >= 17) return 20.51;
    if (totalCount >= 14) return 18.77;
    return 18.72;
}

/**
 * レシピボーナスの例外（食材総数の区分より1ランク上になる8品）。
 * 出典: ポケモンスリープ攻略・検証Wiki「料理」の例外一覧。
 * tools/fetch-recipes.py にも同じ一覧があり、取得時に照合される。
 */
export const pokedayRecipeBonusExceptions: Readonly<Record<string, number>> = {
    'ピヨピヨパンチ辛口カレー': 35,
    'ニンジャカレー': 48,
    'みだれづきコーンサラダ': 25,
    'うるおいとうふサラダ': 25,
    'めいそうスイートサラダ': 48,
    'はなびらのまいチョコタルト': 25,
    'ちからもちソイドーナッツ': 35,
    'だいばくはつポップコーン': 35,
};

export const pokedayRecipeGroups: {
    category: PokedayRecipeCategory;
    title: string;
    recipes: PokedayRecipe[];
}[] = [
    {
        category: 'curry',
        title: 'カレー・シチュー',
        recipes: [
            {
                category: 'curry',
                title: 'とびはねるカレーうどん',
                name: 'とびはねるカレーうどん',
                image: 'bouncecurryudon.webp',
                baseEnergy: 25539,
                recipeBonus: 78,
                ingredients: [
                    { name: 'ginger', count: 39 },
                    { name: 'mushroom', count: 31 },
                    { name: 'herb', count: 22 },
                    { name: 'sausage', count: 20 },
                ],
            },
            {
                category: 'curry',
                title: 'しんりょくアボカドグラタン',
                name: 'しんりょくアボカドグラタン',
                image: 'overgrowavocadogratin.webp',
                baseEnergy: 24802,
                recipeBonus: 78,
                ingredients: [
                    { name: 'avocado', count: 22 },
                    { name: 'potato', count: 20 },
                    { name: 'milk', count: 41 },
                    { name: 'oil', count: 32 },
                ],
            },
            {
                category: 'curry',
                title: 'いあいぎりすき焼きカレー',
                name: 'いあいぎりすき焼きカレー',
                image: 'cutsukiyakicurry.webp',
                baseEnergy: 20655,
                recipeBonus: 61,
                ingredients: [
                    { name: 'leek', count: 27 },
                    { name: 'sausage', count: 26 },
                    { name: 'honey', count: 26 },
                    { name: 'egg', count: 22 },
                ],
            },
            {
                category: 'curry',
                title: 'めざめるパワーシチュー',
                name: 'めざめるパワーシチュー',
                image: 'hiddenpower-perk-upstew_0.png',
                baseEnergy: 19061,
                recipeBonus: 61,
                ingredients: [
                    { name: 'soy', count: 28 },
                    { name: 'tomato', count: 25 },
                    { name: 'mushroom', count: 23 },
                    { name: 'coffee', count: 16 },
                ],
            },
            {
                category: 'curry',
                title: 'なりきりバケッチャシチュー',
                name: 'なりきりバケッチャシチュー',
                image: 'roleplaypumpkaboostew.png',
                baseEnergy: 15621,
                recipeBonus: 48,
                ingredients: [
                    { name: 'pumpkin', count: 10 },
                    { name: 'sausage', count: 16 },
                    { name: 'potato', count: 18 },
                    { name: 'mushroom', count: 25 },
                ],
            },
            {
                category: 'curry',
                title: 'れんごくコーンキーマカレー',
                name: 'れんごくコーンキーマカレー',
                image: 'infernocornkeemacurry.png',
                baseEnergy: 13690,
                recipeBonus: 48,
                ingredients: [
                    { name: 'herb', count: 27 },
                    { name: 'sausage', count: 24 },
                    { name: 'corn', count: 14 },
                    { name: 'ginger', count: 12 },
                ],
            },
            {
                // 2026-11-16 実装の新レシピ。Lv1 エナジーは
                // ポケらく Lv70 値 39,183 ÷ (1 + 258/100) = 10,945 で裏付け済み。
                // jara-blog は [13690] とするが、隣のれんごく行と同値で
                // 転記ミスの疑いが強く、Lv70 値とも合わないため採用しない。
                category: 'curry',
                title: 'ワカクサカレーパン',
                name: 'ワカクサカレーパン',
                image: 'greengrasscurrybun.webp',
                baseEnergy: 10945,
                recipeBonus: 48,
                ingredients: [
                    { name: 'ginger', count: 20 },
                    { name: 'herb', count: 20 },
                    { name: 'oil', count: 15 },
                    { name: 'soy', count: 8 },
                ],
            },
            // 例外: 食材の数ボーナスが通常より1ランク上（Wiki「料理」の例外一覧）。
            {
                category: 'curry',
                title: 'ニンジャカレー',
                name: 'ニンジャカレー',
                image: 'ninjacurry.png',
                baseEnergy: 9445,
                recipeBonus: 48,
                ingredients: [
                    { name: 'soy', count: 24 },
                    { name: 'sausage', count: 9 },
                    { name: 'leek', count: 12 },
                    { name: 'mushroom', count: 5 },
                ],
            },
            {
                category: 'curry',
                title: 'ぜったいねむりバターカレー',
                name: 'ぜったいねむりバターカレー',
                image: 'dreameaterbuttercurry.png',
                baseEnergy: 9010,
                recipeBonus: 35,
                ingredients: [
                    { name: 'potato', count: 18 },
                    { name: 'tomato', count: 15 },
                    { name: 'cacao', count: 12 },
                    { name: 'milk', count: 10 },
                ],
            },
            {
                // 2026-11-16 実装の新レシピ。Lv1 7,950 は jara-blog の
                // 初期エナジーと、ポケらく Lv70 値 28,461 ÷ 3.58 の両方で一致。
                // ナッツ15・カボチャ12・コーン12で合計39個。
                category: 'curry',
                title: 'タネばくだんナンカレー',
                name: 'タネばくだんナンカレー',
                image: 'seedbombnaanandcurry.webp',
                baseEnergy: 7950,
                recipeBonus: 25,
                ingredients: [
                    { name: 'nuts', count: 15 },
                    { name: 'pumpkin', count: 12 },
                    { name: 'corn', count: 12 },
                ],
            },
            {
                category: 'curry',
                title: 'あぶりテールカレー',
                name: 'あぶりテールカレー',
                image: 'grilledtailcurry.png',
                baseEnergy: 7483,
                recipeBonus: 25,
                ingredients: [
                    { name: 'tail', count: 8 },
                    { name: 'herb', count: 25 },
                ],
            },
            {
                category: 'curry',
                title: 'からくちネギもりカレー',
                name: 'からくちネギもりカレー',
                image: 'spicyleekcurry.png',
                baseEnergy: 5900,
                recipeBonus: 25,
                ingredients: [
                    { name: 'leek', count: 14 },
                    { name: 'ginger', count: 10 },
                    { name: 'herb', count: 8 },
                ],
            },
            // 例外: 食材の数ボーナスが通常より1ランク上（Wiki「料理」の例外一覧）。
            {
                category: 'curry',
                title: 'ピヨピヨパンチ辛口カレー',
                name: 'ピヨピヨパンチ辛口カレー',
                image: 'dizzypunchspicycurry_1.png',
                baseEnergy: 5702,
                recipeBonus: 35,
                ingredients: [
                    { name: 'coffee', count: 11 },
                    { name: 'herb', count: 11 },
                    { name: 'honey', count: 11 },
                ],
            },
            {
                category: 'curry',
                title: 'じゅうなんコーンシチュー',
                name: 'じゅうなんコーンシチュー',
                image: 'limbercornstew.webp',
                baseEnergy: 4670,
                recipeBonus: 25,
                ingredients: [
                    { name: 'corn', count: 14 },
                    { name: 'milk', count: 8 },
                    { name: 'potato', count: 8 },
                ],
            },
            {
                category: 'curry',
                title: 'おやこあいカレー',
                name: 'おやこあいカレー',
                image: 'eggbombcurry.png',
                baseEnergy: 4523,
                recipeBonus: 25,
                ingredients: [
                    { name: 'honey', count: 12 },
                    { name: 'apple', count: 11 },
                    { name: 'egg', count: 8 },
                    { name: 'potato', count: 4 },
                ],
            },
            {
                category: 'curry',
                title: 'キノコのほうしカレー',
                name: 'キノコのほうしカレー',
                image: 'sporemushroomcurry.png',
                baseEnergy: 4162,
                recipeBonus: 20.51,
                ingredients: [
                    { name: 'mushroom', count: 14 },
                    { name: 'potato', count: 9 },
                ],
            },
            {
                category: 'curry',
                title: 'ビルドアップマメカレー',
                name: 'ビルドアップマメカレー',
                image: 'bulkupbeancurry.png',
                baseEnergy: 3372,
                recipeBonus: 20.51,
                ingredients: [
                    { name: 'soy', count: 12 },
                    { name: 'sausage', count: 6 },
                    { name: 'herb', count: 4 },
                    { name: 'egg', count: 4 },
                ],
            },
            {
                category: 'curry',
                title: 'ほっこりホワイトシチュー',
                name: 'ほっこりホワイトシチュー',
                image: 'softpotatochowder.png',
                baseEnergy: 3181,
                recipeBonus: 20.51,
                ingredients: [
                    { name: 'milk', count: 10 },
                    { name: 'potato', count: 8 },
                    { name: 'mushroom', count: 4 },
                ],
            },
            {
                category: 'curry',
                title: 'とけるオムカレー',
                name: 'とけるオムカレー',
                image: 'meltyomelettecurry.png',
                baseEnergy: 2150,
                recipeBonus: 18.77,
                ingredients: [
                    { name: 'egg', count: 10 },
                    { name: 'tomato', count: 6 },
                ],
            },
            {
                category: 'curry',
                title: 'サンパワートマトカレー',
                name: 'サンパワートマトカレー',
                image: 'solarpowertomatocurry.png',
                baseEnergy: 2078,
                recipeBonus: 18.77,
                ingredients: [
                    { name: 'tomato', count: 10 },
                    { name: 'herb', count: 5 },
                ],
            },
            {
                category: 'curry',
                title: 'ひでりカツレツカレー',
                name: 'ひでりカツレツカレー',
                image: 'droughtkatsucurry.png',
                baseEnergy: 1942,
                recipeBonus: 18.77,
                ingredients: [
                    { name: 'sausage', count: 10 },
                    { name: 'oil', count: 5 },
                ],
            },
            {
                category: 'curry',
                title: '満腹チーズバーグカレー',
                name: '満腹チーズバーグカレー',
                image: 'heartycheeseburgercurry.png',
                baseEnergy: 1910,
                recipeBonus: 18.77,
                ingredients: [
                    { name: 'milk', count: 8 },
                    { name: 'sausage', count: 8 },
                ],
            },
            {
                category: 'curry',
                title: 'マメバーグカレー',
                name: 'マメバーグカレー',
                image: 'beanburgercurry.png',
                baseEnergy: 856,
                recipeBonus: 18.72,
                ingredients: [
                    { name: 'sausage', count: 7 },
                ],
            },
            {
                category: 'curry',
                title: 'ベイビィハニーカレー',
                name: 'ベイビィハニーカレー',
                image: 'mildhoneycurry.png',
                baseEnergy: 839,
                recipeBonus: 18.72,
                ingredients: [
                    { name: 'honey', count: 7 },
                ],
            },
            {
                category: 'curry',
                title: 'たんじゅんホワイトシチュー',
                name: 'たんじゅんホワイトシチュー',
                image: 'simplechowder.png',
                baseEnergy: 814,
                recipeBonus: 18.72,
                ingredients: [
                    { name: 'milk', count: 7 },
                ],
            },
            {
                category: 'curry',
                title: 'とくせんリンゴカレー',
                name: 'とくせんリンゴカレー',
                image: 'fancyapplecurry.png',
                baseEnergy: 748,
                recipeBonus: 18.72,
                ingredients: [
                    { name: 'apple', count: 7 },
                ],
            },
        ],
    },
    {
        category: 'salad',
        title: 'サラダ',
        recipes: [
            {
                category: 'salad',
                title: 'くさむすびサラダラップ',
                name: 'くさむすびサラダラップ',
                image: 'grassknotsaladwrap.webp',
                baseEnergy: 26350,
                recipeBonus: 82,
                ingredients: [
                    { name: 'ginger', count: 36 },
                    { name: 'tomato', count: 33 },
                    { name: 'nuts', count: 30 },
                    { name: 'avocado', count: 22 },
                ],
            },
            {
                category: 'salad',
                title: 'ごろごろねっとうサラダ',
                name: 'ごろごろねっとうサラダ',
                image: 'scaldchunkysalad.webp',
                baseEnergy: 25356,
                recipeBonus: 61,
                ingredients: [
                    { name: 'pumpkin', count: 20 },
                    { name: 'potato', count: 30 },
                    { name: 'corn', count: 18 },
                    { name: 'mushroom', count: 27 },
                ],
            },
            {
                category: 'salad',
                title: 'じならしワカモレチップス',
                name: 'じならしワカモレチップス',
                image: 'bulldozeguacamoleandchips.webp',
                baseEnergy: 25162,
                recipeBonus: 78,
                ingredients: [
                    { name: 'avocado', count: 28 },
                    { name: 'corn', count: 25 },
                    { name: 'herb', count: 30 },
                    { name: 'soy', count: 22 },
                ],
            },
            {
                category: 'salad',
                title: 'まけんきコーヒーサラダ',
                name: 'まけんきコーヒーサラダ',
                image: 'defiantcoffee-dressedsalad_0.webp',
                baseEnergy: 20218,
                recipeBonus: 61,
                ingredients: [
                    { name: 'coffee', count: 28 },
                    { name: 'sausage', count: 28 },
                    { name: 'oil', count: 22 },
                    { name: 'potato', count: 22 },
                ],
            },
            {
                category: 'salad',
                title: 'りんごさんヨーグルト',
                name: 'りんごさんヨーグルト',
                image: 'appleacidyogurt-dressedsalad.webp',
                baseEnergy: 19293,
                recipeBonus: 78,
                ingredients: [
                    { name: 'egg', count: 35 },
                    { name: 'apple', count: 28 },
                    { name: 'tomato', count: 23 },
                    { name: 'milk', count: 18 },
                ],
            },
            {
                category: 'salad',
                title: 'はなふぶきミモザ',
                name: 'はなふぶきミモザ',
                image: 'petalblizzardlayeredsalad.webp',
                baseEnergy: 11881,
                recipeBonus: 48,
                ingredients: [
                    { name: 'egg', count: 25 },
                    { name: 'oil', count: 17 },
                    { name: 'potato', count: 15 },
                    { name: 'sausage', count: 12 },
                ],
            },
            {
                category: 'salad',
                title: 'ニンジャサラダ',
                name: 'ニンジャサラダ',
                image: 'ninjasalad.webp',
                baseEnergy: 11659,
                recipeBonus: 48,
                ingredients: [
                    { name: 'leek', count: 15 },
                    { name: 'soy', count: 19 },
                    { name: 'mushroom', count: 12 },
                    { name: 'ginger', count: 11 },
                ],
            },
            {
                category: 'salad',
                title: 'ワカクササラダ',
                name: 'ワカクササラダ',
                image: 'greengrasssalad.webp',
                baseEnergy: 11393,
                recipeBonus: 48,
                ingredients: [
                    { name: 'oil', count: 22 },
                    { name: 'corn', count: 17 },
                    { name: 'tomato', count: 14 },
                    { name: 'potato', count: 9 },
                ],
            },
            {
                category: 'salad',
                title: 'クロスチョップドサラダ',
                name: 'クロスチョップドサラダ',
                image: 'crosschopsalad_0.webp',
                baseEnergy: 8755,
                recipeBonus: 35,
                ingredients: [
                    { name: 'egg', count: 20 },
                    { name: 'sausage', count: 15 },
                    { name: 'corn', count: 11 },
                    { name: 'tomato', count: 10 },
                ],
            },
            {
                category: 'salad',
                title: 'ヤドンテールのペッパーサラダ',
                name: 'ヤドンテールのペッパーサラダ',
                image: 'slowpoketailpeppersalad.png',
                baseEnergy: 8169,
                recipeBonus: 25,
                ingredients: [
                    { name: 'tail', count: 10 },
                    { name: 'herb', count: 10 },
                    { name: 'oil', count: 15 },
                ],
            },
            // 例外: 食材の数ボーナスが通常より1ランク上（Wiki「料理」の例外一覧）。
            {
                category: 'salad',
                title: 'めいそうスイートサラダ',
                name: 'めいそうスイートサラダ',
                image: 'calmmindfruitsalad.webp',
                baseEnergy: 7675,
                recipeBonus: 48,
                ingredients: [
                    { name: 'apple', count: 21 },
                    { name: 'honey', count: 16 },
                    { name: 'corn', count: 12 },
                ],
            },
            {
                category: 'salad',
                title: 'くだけるアボカドサラダ',
                name: 'くだけるアボカドサラダ',
                image: 'lusciousavocadosalad.webp',
                baseEnergy: 7125,
                recipeBonus: 35,
                ingredients: [
                    { name: 'avocado', count: 14 },
                    { name: 'soy', count: 18 },
                    { name: 'oil', count: 10 },
                ],
            },
            {
                category: 'salad',
                title: 'キノコのほうしサラダ',
                name: 'キノコのほうしサラダ',
                image: 'sporemushroomsalad.png',
                baseEnergy: 5859,
                recipeBonus: 25,
                ingredients: [
                    { name: 'mushroom', count: 17 },
                    { name: 'tomato', count: 8 },
                    { name: 'oil', count: 8 },
                ],
            },
            {
                category: 'salad',
                title: 'オーバーヒートサラダ',
                name: 'オーバーヒートサラダ',
                image: 'overheatgingersalad.png',
                baseEnergy: 5225,
                recipeBonus: 25,
                ingredients: [
                    { name: 'herb', count: 17 },
                    { name: 'ginger', count: 10 },
                    { name: 'tomato', count: 8 },
                ],
            },
            {
                category: 'salad',
                title: 'くいしんぼうポテトサラダ',
                name: 'くいしんぼうポテトサラダ',
                image: 'gluttonypotatosalad.png',
                baseEnergy: 5040,
                recipeBonus: 25,
                ingredients: [
                    { name: 'potato', count: 14 },
                    { name: 'egg', count: 9 },
                    { name: 'sausage', count: 7 },
                    { name: 'apple', count: 6 },
                ],
            },
            {
                category: 'salad',
                title: 'ムラっけチョコミートサラダ',
                name: 'ムラっけチョコミートサラダ',
                image: 'contrarychocolatemeatsalad.png',
                baseEnergy: 3665,
                recipeBonus: 20.51,
                ingredients: [
                    { name: 'cacao', count: 14 },
                    { name: 'sausage', count: 9 },
                ],
            },
            // 例外: 食材の数ボーナスが通常より1ランク上（Wiki「料理」の例外一覧）。
            {
                category: 'salad',
                title: 'うるおいとうふサラダ',
                name: 'うるおいとうふサラダ',
                image: 'waterveiltofusalad.png',
                baseEnergy: 3113,
                recipeBonus: 25,
                ingredients: [
                    { name: 'soy', count: 15 },
                    { name: 'tomato', count: 9 },
                ],
            },
            {
                category: 'salad',
                title: 'ばかぢからワイルドサラダ',
                name: 'ばかぢからワイルドサラダ',
                image: 'superpowerextremesalad.png',
                baseEnergy: 3046,
                recipeBonus: 20.51,
                ingredients: [
                    { name: 'sausage', count: 9 },
                    { name: 'ginger', count: 6 },
                    { name: 'egg', count: 5 },
                    { name: 'potato', count: 3 },
                ],
            },
            {
                category: 'salad',
                title: 'モーモーカプレーゼ',
                name: 'モーモーカプレーゼ',
                image: 'moomoocapresesalad.png',
                baseEnergy: 2942,
                recipeBonus: 20.51,
                ingredients: [
                    { name: 'milk', count: 12 },
                    { name: 'tomato', count: 6 },
                    { name: 'oil', count: 5 },
                ],
            },
            {
                category: 'salad',
                title: 'めんえきねぎサラダ',
                name: 'めんえきねぎサラダ',
                image: 'immunityleeksalad.webp',
                baseEnergy: 2845,
                recipeBonus: 18.77,
                ingredients: [
                    { name: 'leek', count: 10 },
                    { name: 'ginger', count: 5 },
                ],
            },
            // 例外: 食材の数ボーナスが通常より1ランク上（Wiki「料理」の例外一覧）。
            {
                category: 'salad',
                title: 'みだれづきコーンサラダ',
                name: 'みだれづきコーンサラダ',
                image: 'furyattackcornsalad.webp',
                baseEnergy: 2785,
                recipeBonus: 25,
                ingredients: [
                    { name: 'corn', count: 9 },
                    { name: 'oil', count: 8 },
                ],
            },
            {
                category: 'salad',
                title: 'メロメロりんごのチーズサラダ',
                name: 'メロメロりんごのチーズサラダ',
                image: 'dazzlingapplecheesesalad.png',
                baseEnergy: 2655,
                recipeBonus: 20.51,
                ingredients: [
                    { name: 'apple', count: 15 },
                    { name: 'milk', count: 5 },
                    { name: 'oil', count: 3 },
                ],
            },
            {
                category: 'salad',
                title: 'ねっぷうとうふサラダ',
                name: 'ねっぷうとうふサラダ',
                image: 'heatwavetofusalad.png',
                baseEnergy: 2114,
                recipeBonus: 18.77,
                ingredients: [
                    { name: 'soy', count: 10 },
                    { name: 'herb', count: 6 },
                ],
            },
            {
                category: 'salad',
                title: 'ゆきかきシーザーサラダ',
                name: 'ゆきかきシーザーサラダ',
                image: 'snowcloakcaesarsalad.png',
                baseEnergy: 1898,
                recipeBonus: 18.77,
                ingredients: [
                    { name: 'milk', count: 10 },
                    { name: 'sausage', count: 6 },
                ],
            },
            {
                category: 'salad',
                title: 'あんみんトマトサラダ',
                name: 'あんみんトマトサラダ',
                image: 'snoozytomatosalad.png',
                baseEnergy: 1045,
                recipeBonus: 18.72,
                ingredients: [
                    { name: 'tomato', count: 8 },
                ],
            },
            {
                category: 'salad',
                title: 'マメハムサラダ',
                name: 'マメハムサラダ',
                image: 'beanhamsalad.png',
                baseEnergy: 978,
                recipeBonus: 18.72,
                ingredients: [
                    { name: 'sausage', count: 8 },
                ],
            },
            {
                category: 'salad',
                title: 'とくせんリンゴサラダ',
                name: 'とくせんリンゴサラダ',
                image: 'fancyapplesalad.png',
                baseEnergy: 855,
                recipeBonus: 18.72,
                ingredients: [
                    { name: 'apple', count: 8 },
                ],
            },
        ],
    },
    {
        category: 'dessert',
        title: 'デザート・ドリンク',
        recipes: [
            {
                category: 'dessert',
                title: 'みつあつめチョコワッフル',
                name: 'みつあつめチョコワッフル',
                image: 'honeygatherchocolatewaffles.webp',
                baseEnergy: 25484,
                recipeBonus: 78,
                ingredients: [
                    { name: 'honey', count: 38 },
                    { name: 'corn', count: 28 },
                    { name: 'oil', count: 28 },
                    { name: 'cacao', count: 21 },
                ],
            },
            {
                category: 'dessert',
                title: 'ドキドキこわいかおパンケーキ',
                name: 'ドキドキこわいかおパンケーキ',
                image: 'scaryfacepancakes.webp',
                baseEnergy: 24354,
                recipeBonus: 78,
                ingredients: [
                    { name: 'pumpkin', count: 18 },
                    { name: 'egg', count: 24 },
                    { name: 'honey', count: 32 },
                    { name: 'tomato', count: 29 },
                ],
            },
            {
                category: 'dessert',
                title: 'ドオーのエクレア',
                name: 'ドオーのエクレア',
                image: 'clodsireeclair.webp',
                baseEnergy: 20885,
                recipeBonus: 61,
                ingredients: [
                    { name: 'cacao', count: 30 },
                    { name: 'milk', count: 26 },
                    { name: 'coffee', count: 24 },
                    { name: 'honey', count: 22 },
                ],
            },
            {
                category: 'dessert',
                title: 'おいしいシッポロールケーキ',
                name: 'おいしいシッポロールケーキ',
                image: 'slowpoketailrollcake.webp',
                baseEnergy: 19846,
                recipeBonus: 61,
                ingredients: [
                    { name: 'egg', count: 33 },
                    { name: 'nuts', count: 26 },
                    { name: 'soy', count: 22 },
                    { name: 'tail', count: 10 },
                ],
            },
            {
                category: 'dessert',
                title: 'スパークスパイスコーラ',
                name: 'スパークスパイスコーラ',
                image: 'zingzapspicedcola_0.png',
                baseEnergy: 17494,
                recipeBonus: 61,
                ingredients: [
                    { name: 'apple', count: 35 },
                    { name: 'ginger', count: 20 },
                    { name: 'leek', count: 20 },
                    { name: 'coffee', count: 12 },
                ],
            },
            {
                category: 'dessert',
                title: 'おちゃかいコーンスコーン',
                name: 'おちゃかいコーンスコーン',
                image: 'teatimecornscones.webp',
                baseEnergy: 10925,
                recipeBonus: 48,
                ingredients: [
                    { name: 'apple', count: 20 },
                    { name: 'ginger', count: 20 },
                    { name: 'corn', count: 18 },
                    { name: 'milk', count: 9 },
                ],
            },
            {
                category: 'dessert',
                title: 'フラワーギフトマカロン',
                name: 'フラワーギフトマカロン',
                image: 'flowergiftmacarons.png',
                baseEnergy: 13834,
                recipeBonus: 48,
                ingredients: [
                    { name: 'cacao', count: 25 },
                    { name: 'egg', count: 25 },
                    { name: 'honey', count: 17 },
                    { name: 'milk', count: 10 },
                ],
            },
            {
                category: 'dessert',
                title: 'グラスミキサースムージー',
                name: 'グラスミキサースムージー',
                image: 'leaftornadosmoothie.webp',
                baseEnergy: 8165,
                recipeBonus: 35,
                ingredients: [
                    { name: 'avocado', count: 18 },
                    { name: 'tomato', count: 16 },
                    { name: 'milk', count: 14 },
                ],
            },
            {
                category: 'dessert',
                title: 'プリンのプリンアラモード',
                name: 'プリンのプリンアラモード',
                image: 'jigglypuff\'sfruityflan.png',
                baseEnergy: 7594,
                recipeBonus: 35,
                ingredients: [
                    { name: 'honey', count: 20 },
                    { name: 'egg', count: 15 },
                    { name: 'milk', count: 10 },
                    { name: 'apple', count: 10 },
                ],
            },
            {
                category: 'dessert',
                title: 'かたやぶりコーンティラミス',
                name: 'かたやぶりコーンティラミス',
                image: 'moldbreakercorntiramisu.webp',
                baseEnergy: 7125,
                recipeBonus: 35,
                ingredients: [
                    { name: 'coffee', count: 14 },
                    { name: 'corn', count: 14 },
                    { name: 'milk', count: 12 },
                ],
            },
            {
                category: 'dessert',
                title: 'はやおきコーヒーゼリー',
                name: 'はやおきコーヒーゼリー',
                image: 'earlybirdcoffeejelly_0.png',
                baseEnergy: 6793,
                recipeBonus: 35,
                ingredients: [
                    { name: 'coffee', count: 16 },
                    { name: 'milk', count: 14 },
                    { name: 'honey', count: 12 },
                ],
            },
            // 例外: 食材の数ボーナスが通常より1ランク上（Wiki「料理」の例外一覧）。
            {
                category: 'dessert',
                title: 'だいばくはつポップコーン',
                name: 'だいばくはつポップコーン',
                image: 'explosionpopcorn.png',
                baseEnergy: 6048,
                recipeBonus: 35,
                ingredients: [
                    { name: 'corn', count: 15 },
                    { name: 'oil', count: 14 },
                    { name: 'milk', count: 7 },
                ],
            },
            // 例外: 食材の数ボーナスが通常より1ランク上（Wiki「料理」の例外一覧）。
            {
                category: 'dessert',
                title: 'ちからもちソイドーナッツ',
                name: 'ちからもちソイドーナッツ',
                image: 'hugepowersoydonuts.png',
                baseEnergy: 5547,
                recipeBonus: 35,
                ingredients: [
                    { name: 'oil', count: 12 },
                    { name: 'soy', count: 16 },
                    { name: 'cacao', count: 7 },
                ],
            },
            {
                category: 'dessert',
                title: 'ネロリのデトックスティー',
                name: 'ネロリのデトックスティー',
                image: 'neroli\'srestorativetea.png',
                baseEnergy: 5065,
                recipeBonus: 25,
                ingredients: [
                    { name: 'ginger', count: 11 },
                    { name: 'apple', count: 15 },
                    { name: 'mushroom', count: 9 },
                ],
            },
            {
                category: 'dessert',
                title: 'ふくつのジンジャークッキー',
                name: 'ふくつのジンジャークッキー',
                image: 'steadfastgingercookies.png',
                baseEnergy: 4921,
                recipeBonus: 25,
                ingredients: [
                    { name: 'honey', count: 14 },
                    { name: 'ginger', count: 12 },
                    { name: 'cacao', count: 5 },
                    { name: 'egg', count: 4 },
                ],
            },
            {
                category: 'dessert',
                title: 'あくまのキッスフルーツオレ',
                name: 'あくまのキッスフルーツオレ',
                image: 'lovelykisssmoothie.png',
                baseEnergy: 4734,
                recipeBonus: 25,
                ingredients: [
                    { name: 'apple', count: 11 },
                    { name: 'milk', count: 9 },
                    { name: 'honey', count: 7 },
                    { name: 'cacao', count: 8 },
                ],
            },
            {
                category: 'dessert',
                title: 'あまいかおりチョコケーキ',
                name: 'あまいかおりチョコケーキ',
                image: 'sweetscentchocolatecake.png',
                baseEnergy: 3378,
                recipeBonus: 20.51,
                ingredients: [
                    { name: 'honey', count: 9 },
                    { name: 'cacao', count: 8 },
                    { name: 'milk', count: 7 },
                ],
            },
            // 例外: 食材の数ボーナスが通常より1ランク上（Wiki「料理」の例外一覧）。
            {
                category: 'dessert',
                title: 'はなびらのまいチョコタルト',
                name: 'はなびらのまいチョコタルト',
                image: 'petaldancechocolatetart.png',
                baseEnergy: 3314,
                recipeBonus: 25,
                ingredients: [
                    { name: 'cacao', count: 11 },
                    { name: 'apple', count: 11 },
                ],
            },
            {
                category: 'dessert',
                title: 'はりきりプロテインスムージー',
                name: 'はりきりプロテインスムージー',
                image: 'hustleproteinsmoothie.png',
                baseEnergy: 3263,
                recipeBonus: 20.51,
                ingredients: [
                    { name: 'soy', count: 15 },
                    { name: 'cacao', count: 8 },
                ],
            },
            {
                category: 'dessert',
                title: 'おおきいマラサダ',
                name: 'おおきいマラサダ',
                image: 'bigmalasada.png',
                baseEnergy: 3015,
                recipeBonus: 20.51,
                ingredients: [
                    { name: 'oil', count: 10 },
                    { name: 'milk', count: 7 },
                    { name: 'honey', count: 6 },
                ],
            },
            {
                category: 'dessert',
                title: 'かるわざソイケーキ',
                name: 'かるわざソイケーキ',
                image: 'cloudninesoycake.png',
                baseEnergy: 1924,
                recipeBonus: 18.77,
                ingredients: [
                    { name: 'egg', count: 8 },
                    { name: 'soy', count: 7 },
                ],
            },
            {
                category: 'dessert',
                title: 'マイペースやさいジュース',
                name: 'マイペースやさいジュース',
                image: 'stalwartvegetablejuice.png',
                baseEnergy: 1924,
                recipeBonus: 18.77,
                ingredients: [
                    { name: 'tomato', count: 9 },
                    { name: 'apple', count: 7 },
                ],
            },
            {
                category: 'dessert',
                title: 'ひのこのジンジャーティー',
                name: 'ひのこのジンジャーティー',
                image: 'embergingertea.png',
                baseEnergy: 1913,
                recipeBonus: 18.77,
                ingredients: [
                    { name: 'ginger', count: 9 },
                    { name: 'apple', count: 7 },
                ],
            },
            {
                category: 'dessert',
                title: 'じゅくせいスイートポテト',
                name: 'じゅくせいスイートポテト',
                image: 'fluffysweetpotatoes.png',
                baseEnergy: 1907,
                recipeBonus: 18.77,
                ingredients: [
                    { name: 'potato', count: 9 },
                    { name: 'milk', count: 5 },
                ],
            },
            {
                category: 'dessert',
                title: 'ねがいごとアップルパイ',
                name: 'ねがいごとアップルパイ',
                image: 'luckychantapplepie.png',
                baseEnergy: 1748,
                recipeBonus: 18.77,
                ingredients: [
                    { name: 'apple', count: 12 },
                    { name: 'milk', count: 4 },
                ],
            },
            {
                category: 'dessert',
                title: 'クラフトサイコソーダ',
                name: 'クラフトサイコソーダ',
                image: 'craftsodapop.png',
                baseEnergy: 1079,
                recipeBonus: 18.72,
                ingredients: [
                    { name: 'honey', count: 9 },
                ],
            },
            {
                category: 'dessert',
                title: 'とくせんリンゴジュース',
                name: 'とくせんリンゴジュース',
                image: 'fancyapplejuice.png',
                baseEnergy: 855,
                recipeBonus: 18.72,
                ingredients: [
                    { name: 'apple', count: 8 },
                ],
            },
            {
                category: 'dessert',
                title: 'モーモーホットミルク',
                name: 'モーモーホットミルク',
                image: 'warmmoomoomilk.png',
                baseEnergy: 814,
                recipeBonus: 18.72,
                ingredients: [
                    { name: 'milk', count: 7 },
                ],
            },
        ],
    },
];

export type RecipesByIngredientEntry = {
    ingredient: IngredientName;
    /** その食材を使うレシピ（Lv1 エナジーの降順）。count は1食分の必要数。 */
    recipes: { title: string; baseEnergy: number; count: number }[];
};

/**
 * 食材→レシピの逆引き。レシピ定義だけから作る。
 * 食材は、使うレシピの Lv1 エナジー最大値の降順に並べる。
 */
export function getRecipesByIngredient(): RecipesByIngredientEntry[] {
    const byIngredient = new Map<
        IngredientName,
        { title: string; baseEnergy: number; count: number }[]
    >();
    for (const group of pokedayRecipeGroups) {
        for (const recipe of group.recipes) {
            for (const ingredient of recipe.ingredients) {
                const list = byIngredient.get(ingredient.name) ?? [];
                list.push({
                    title: recipe.title,
                    baseEnergy: recipe.baseEnergy,
                    count: ingredient.count,
                });
                byIngredient.set(ingredient.name, list);
            }
        }
    }
    const entries: RecipesByIngredientEntry[] = [];
    for (const [ingredient, recipes] of byIngredient) {
        recipes.sort((a, b) => b.baseEnergy - a.baseEnergy);
        entries.push({ ingredient, recipes });
    }
    entries.sort(
        (a, b) =>
            (b.recipes[0]?.baseEnergy ?? 0) - (a.recipes[0]?.baseEnergy ?? 0),
    );
    return entries;
}
