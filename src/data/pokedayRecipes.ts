// 食材シミュで使うレシピ定義。
// 各レシピに必要なのは baseEnergy（Lv1 のエナジー）と食材4種までの必要数。
// 上流 nitoyon/pokesleep-tool にはレシピ一覧がないため、ここで管理する。
// 全レシピ対応するには、ここに行を追加するだけ（残り59品分のデータ収集が別途必要）。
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
    /** public/dishes/ にある料理画像のファイル名。ない料理は画像なしで表示する。 */
    image?: string;
    ingredients: PokedayIngredient[];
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
                baseEnergy: 10945,
                ingredients: [
                    { name: 'ginger', count: 20 },
                    { name: 'herb', count: 20 },
                    { name: 'oil', count: 15 },
                    { name: 'soy', count: 8 },
                ],
            },
            {
                // 2026-11-16 実装の新レシピ。Lv1 7,950 は jara-blog の
                // 初期エナジーと、ポケらく Lv70 値 28,461 ÷ 3.58 の両方で一致。
                // ナッツ15・カボチャ12・コーン12で合計39個。
                category: 'curry',
                title: 'タネばくだんナンカレー',
                name: 'タネばくだんナンカレー',
                baseEnergy: 7950,
                ingredients: [
                    { name: 'nuts', count: 15 },
                    { name: 'pumpkin', count: 12 },
                    { name: 'corn', count: 12 },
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
                ingredients: [
                    { name: 'egg', count: 25 },
                    { name: 'oil', count: 17 },
                    { name: 'potato', count: 15 },
                    { name: 'sausage', count: 12 },
                ],
            },
            {
                category: 'salad',
                title: 'ワカクササラダ',
                name: 'ワカクササラダ',
                image: 'greengrasssalad.webp',
                baseEnergy: 11393,
                ingredients: [
                    { name: 'oil', count: 22 },
                    { name: 'corn', count: 17 },
                    { name: 'tomato', count: 14 },
                    { name: 'potato', count: 9 },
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
                ingredients: [
                    { name: 'cacao', count: 25 },
                    { name: 'egg', count: 25 },
                    { name: 'honey', count: 17 },
                    { name: 'milk', count: 10 },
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
