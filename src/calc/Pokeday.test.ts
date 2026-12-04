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

    test('baseline energyPerDay for 4 recipes (subskill unlock levels)', () => {
        // 基準ポケモンのサブスキル解放レベルを上流に合わせた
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
});
