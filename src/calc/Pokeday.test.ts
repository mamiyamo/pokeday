import { describe, expect, test } from 'vitest';
import { PokemonBoxItem, PokemonIv, createStrengthParameter } from './upstream';
import {
    calculateMinimumWorkDays,
    calculateMinimumWorkDaysDetail,
    createPokedayHelpParameter,
    createPokedayHelpParameterWith,
    getDailyIngredientDetailMap,
    getIngredientBaselineDetailMap,
    getIngredientBaselineDetailMaps,
    getRecipeFinalEnergy,
    ingredientBaselineSources,
} from './Pokeday';
import { pokedayRecipeGroups } from '../data/pokedayRecipes';

describe('Pokeday', () => {
    test('minimum work days are optimized across multiple pokemon', () => {
        const totalDays = calculateMinimumWorkDays(
            [40, 30],
            [
                [30, 0],
                [10, 20],
            ],
        );

        expect(totalDays).toBeCloseTo(2.3333333333);
    });

    test('Hyper Cutter distributes skill ingredients across four fixed ingredients', () => {
        const boxItem = new PokemonBoxItem(new PokemonIv({
            pokemonName: 'Mawile',
            level: 30,
            ingredient: 'AAB',
        }));
        const detailMap = getDailyIngredientDetailMap(boxItem);

        expect(detailMap.potato?.skill ?? 0).toBeGreaterThan(0);
        expect(detailMap.oil?.skill ?? 0).toBeGreaterThan(0);
        expect(detailMap.tomato?.skill ?? 0).toBeGreaterThan(0);
        expect(detailMap.corn?.skill ?? 0).toBeGreaterThan(0);
        expect(detailMap.milk?.skill ?? 0).toBe(0);
    });

    test('Sandslash Ingredient Draw S uses all three fixed ingredients', () => {
        const boxItem = new PokemonBoxItem(new PokemonIv({
            pokemonName: 'Sandslash',
            level: 10,
            ingredient: 'AAA',
        }));
        const detailMap = getDailyIngredientDetailMap(boxItem);

        expect(detailMap.potato?.skill ?? 0).toBeGreaterThan(0);
        expect(detailMap.corn?.skill ?? 0).toBeGreaterThan(0);
        expect(detailMap.pumpkin?.skill ?? 0).toBeGreaterThan(0);
        expect(detailMap.apple?.skill ?? 0).toBe(0);
    });

    test('ingredient baseline sources are fixed but counts depend on parameter', () => {
        expect(ingredientBaselineSources.oil?.pokemonName).toBe('Toxicroak');

        const base = getIngredientBaselineDetailMap(createPokedayHelpParameter());
        const camp = getIngredientBaselineDetailMap(
            createPokedayHelpParameterWith({
                helpBonusCount: 0,
                baseParameter: { isGoodCampTicketSet: true },
            }),
        );

        expect((camp.milk?.total ?? 0)).toBeGreaterThan(base.milk?.total ?? 0);
        expect((camp.oil?.total ?? 0)).toBeGreaterThan(base.oil?.total ?? 0);
    });

    test('ingredient baseline pokemon config changes daily counts', () => {
        const base = getIngredientBaselineDetailMap(createPokedayHelpParameter(), {
            level: 60,
            ingredientFinderM: false,
            ingredientFinderS: false,
            helpingSpeedM: false,
            helpingSpeedS: false,
        });
        const boosted = getIngredientBaselineDetailMap(createPokedayHelpParameter(), {
            level: 60,
            ingredientFinderM: true,
            ingredientFinderS: true,
            helpingSpeedM: true,
            helpingSpeedS: true,
        });

        expect((boosted.milk?.total ?? 0)).toBeGreaterThan(base.milk?.total ?? 0);
        expect((boosted.oil?.total ?? 0)).toBeGreaterThan(base.oil?.total ?? 0);
    });

    test('baseline energyPerDay for 4 recipes (subskill unlock levels)', () => {        // 基準ポケモンのサブスキル解放レベルを上流に合わせた
        // [10, 25, 50, 70, 80] へ修正した際の回帰ゲート。
        // Lv60 の基準では解放済み枠は 10/25/50 の3枠だけで、
        // 旧仕様 [10, 25, 50, 75, 100] と数値は変わらない。
        // 条件：レシピLv30・ボーナス25%・フィールド0・イベントなし・食数3・
        // 基準は既定（Lv60・サブスキルなし）。
        const parameter = createStrengthParameter({
            recipeLevel: 30,
            recipeBonus: 25,
            fieldBonus: 0,
            isEnergyAlwaysFull: true,
            sleepScore: 100,
        });
        const helpParameter = createPokedayHelpParameter();
        const mealCount = 3 as const;
        const ingredientNames = new Set<string>();
        for (const group of pokedayRecipeGroups) {
            for (const recipe of group.recipes) {
                for (const ingredient of recipe.ingredients) {
                    ingredientNames.add(ingredient.name);
                }
            }
        }
        const baselineDetailMaps = getIngredientBaselineDetailMaps(
            helpParameter,
            [...ingredientNames] as Parameters<
                typeof getIngredientBaselineDetailMaps
            >[1],
        );
        const expected: Record<string, number> = {
            'しんりょくアボカドグラタン': 27178.451303476017,
            'めざめるパワーシチュー': 25069.11730702532,
            'ごろごろねっとうサラダ': 26310.78710656114,
            'みつあつめチョコワッフル': 27910.736981981892,
        };
        for (const group of pokedayRecipeGroups) {
            for (const recipe of group.recipes) {
                const expectedValue = expected[recipe.title];
                if (expectedValue === undefined) {
                    continue;
                }
                const finalEnergy = getRecipeFinalEnergy(recipe, parameter);
                const requirements = recipe.ingredients.map(
                    (ingredient) => ingredient.count * mealCount,
                );
                const baselineRows = recipe.ingredients.map((ingredient) =>
                    recipe.ingredients.map(
                        (target) =>
                            baselineDetailMaps[ingredient.name]?.[target.name]
                                ?.total ?? 0,
                    ),
                );
                const totalDays =
                    calculateMinimumWorkDaysDetail(requirements, baselineRows)
                        ?.totalDays ?? null;
                expect(totalDays).not.toBeNull();
                const energyPerDay =
                    (finalEnergy * mealCount) / (totalDays as number);
                expect(energyPerDay).toBeCloseTo(expectedValue, 6);
            }
        }
    });

    test('new recipes: 3 added recipes compute baseline efficiency', () => {
        // 追加した3品（2026-08-10 / 2026-11-16 実装の新レシピ）。
        // 各カテゴリの Lv1 エナジー上位6品をそろえるための追加。
        // 条件は上の回帰テストと同じ：レシピLv30・ボーナス25%・
        // フィールド0・イベントなし・食数3・基準は既定（Lv60・サブスキルなし）。
        const allRecipes = pokedayRecipeGroups.flatMap(
            (group) => group.recipes,
        );
        expect(allRecipes).toHaveLength(20);

        const expectedRecipes: Record<
            string,
            { baseEnergy: number; ingredients: [string, number][] }
        > = {
            'とびはねるカレーうどん': {
                baseEnergy: 25539,
                ingredients: [
                    ['ginger', 39],
                    ['mushroom', 31],
                    ['herb', 22],
                    ['sausage', 20],
                ],
            },
            'くさむすびサラダラップ': {
                baseEnergy: 26350,
                ingredients: [
                    ['ginger', 36],
                    ['tomato', 33],
                    ['nuts', 30],
                    ['avocado', 22],
                ],
            },
            'おいしいシッポロールケーキ': {
                baseEnergy: 19846,
                ingredients: [
                    ['egg', 33],
                    ['nuts', 26],
                    ['soy', 22],
                    ['tail', 10],
                ],
            },
        };
        for (const [title, expected] of Object.entries(expectedRecipes)) {
            const recipe = allRecipes.find((r) => r.title === title);
            expect(recipe).toBeDefined();
            expect(recipe?.baseEnergy).toBe(expected.baseEnergy);
            expect(
                recipe?.ingredients.map((i) => [i.name, i.count]),
            ).toEqual(expected.ingredients);
        }

        const parameter = createStrengthParameter({
            recipeLevel: 30,
            recipeBonus: 25,
            fieldBonus: 0,
            isEnergyAlwaysFull: true,
            sleepScore: 100,
        });
        const helpParameter = createPokedayHelpParameter();
        const mealCount = 3 as const;
        const ingredientNames = new Set<string>();
        for (const recipe of allRecipes) {
            for (const ingredient of recipe.ingredients) {
                ingredientNames.add(ingredient.name);
            }
        }
        const baselineDetailMaps = getIngredientBaselineDetailMaps(
            helpParameter,
            [...ingredientNames] as Parameters<
                typeof getIngredientBaselineDetailMaps
            >[1],
        );
        // 新食材の基準供給量が 0 でないこと（nuts: エルフーン AAA、
        // tail: メタモン AAC）。0 だと基準の LP が解けなくなる。
        expect(
            baselineDetailMaps['nuts']?.['nuts']?.total ?? 0,
        ).toBeGreaterThan(0);
        expect(
            baselineDetailMaps['tail']?.['tail']?.total ?? 0,
        ).toBeGreaterThan(0);

        // 新3品の基準稼働効率を固定し、全20品が有限の正の値になること
        // （既存17品の計算が壊れていないことの確認も兼ねる）。
        const expectedEnergyPerDay: Record<string, number> = {
            'とびはねるカレーうどん': 30466.466767668662,
            'くさむすびサラダラップ': 29346.476683346213,
            'おいしいシッポロールケーキ': 18068.11512887924,
        };
        for (const recipe of allRecipes) {
            const finalEnergy = getRecipeFinalEnergy(recipe, parameter);
            const requirements = recipe.ingredients.map(
                (ingredient) => ingredient.count * mealCount,
            );
            const baselineRows = recipe.ingredients.map((ingredient) =>
                recipe.ingredients.map(
                    (target) =>
                        baselineDetailMaps[ingredient.name]?.[target.name]
                            ?.total ?? 0,
                ),
            );
            const totalDays =
                calculateMinimumWorkDaysDetail(requirements, baselineRows)
                    ?.totalDays ?? null;
            expect(totalDays).not.toBeNull();
            const energyPerDay =
                (finalEnergy * mealCount) / (totalDays as number);
            expect(Number.isFinite(energyPerDay)).toBe(true);
            expect(energyPerDay).toBeGreaterThan(0);
            const expectedValue = expectedEnergyPerDay[recipe.title];
            if (expectedValue !== undefined) {
                expect(energyPerDay).toBeCloseTo(expectedValue, 6);
            }
        }
    });

    test('help settings change daily supply (tap frequency / ticket / sleep)', () => {
        const boxItem = new PokemonBoxItem(new PokemonIv({
            pokemonName: 'Venusaur',
            level: 60,
            ingredient: 'AAA',
        }));
        const honey = (map: ReturnType<typeof getDailyIngredientDetailMap>) =>
            map.honey?.total ?? 0;

        // 既定（常時タップ）では一番多くもらえる。
        const always = honey(getDailyIngredientDetailMap(boxItem));
        // タップ頻度を落とすと回収しきれず減る。
        const hourly = honey(getDailyIngredientDetailMap(boxItem, {
            parameter: createPokedayHelpParameterWith({
                helpBonusCount: 0,
                baseParameter: { tapFrequencyAwake: 60, tapFrequencyAsleep: 60 },
            }),
        }));
        expect(hourly).toBeGreaterThan(0);
        expect(hourly).toBeLessThan(always);

        // タップ頻度を落とした状態では、キャンチケ（持ち越し上限×1.2）が効く。
        const hourlyTicket = honey(getDailyIngredientDetailMap(boxItem, {
            parameter: createPokedayHelpParameterWith({
                helpBonusCount: 0,
                baseParameter: {
                    tapFrequencyAwake: 60,
                    tapFrequencyAsleep: 60,
                    isGoodCampTicketSet: true,
                },
            }),
        }));
        expect(hourlyTicket).toBeGreaterThan(hourly);

        // 元気が常時満タンでないときは、睡眠スコアが効く。
        const sleep100 = honey(getDailyIngredientDetailMap(boxItem, {
            parameter: createPokedayHelpParameterWith({
                helpBonusCount: 0,
                baseParameter: { isEnergyAlwaysFull: false, sleepScore: 100 },
            }),
        }));
        const sleep50 = honey(getDailyIngredientDetailMap(boxItem, {
            parameter: createPokedayHelpParameterWith({
                helpBonusCount: 0,
                baseParameter: { isEnergyAlwaysFull: false, sleepScore: 50 },
            }),
        }));
        expect(sleep100).toBeGreaterThan(0);
        expect(sleep50).toBeGreaterThan(0);
        expect(sleep50).toBeLessThan(sleep100);
    });
});
