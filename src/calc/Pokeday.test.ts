import { describe, expect, test } from 'vitest';
import { PokemonBoxItem, PokemonIv, PokemonStrength, createStrengthParameter } from './upstream';
import {
    calculateMinimumWorkDays,
    calculateMinimumWorkDaysDetail,
    calculateTeamWorkHours,
    createPokedayHelpParameter,
    createPokedayHelpParameterFromSettings,
    createPokedayHelpParameterWith,
    defaultIngredientBaselinePokemonConfig,
    filterEnabledIngredients,
    getAwakeAsleepWindow,
    getDailyIngredientDetailMap,
    getDailyIngredientDetailMapWithStrengthParameter,
    getIngredientBaselineDetailMap,
    getIngredientBaselineDetailMaps,
    getMemberSkillStats,
    getRecipeFinalEnergy,
    getSneakySnackingEnergy,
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

    test('work days cap limits each pokemon assignment', () => {
        const requirements = [19, 19];
        const rates = [
            [10, 0],
            [9, 9],
            [0, 10],
        ];
        const uncapped = calculateMinimumWorkDaysDetail(requirements, rates);
        expect(uncapped?.workDaysByPokemon[1]).toBeCloseTo(19 / 9);
        const capped = calculateMinimumWorkDaysDetail(requirements, rates, {
            maxDaysPerPokemon: 1.5,
        });
        expect(capped?.workDaysByPokemon[0]).toBeCloseTo(0.55);
        expect(capped?.workDaysByPokemon[1]).toBeCloseTo(1.5);
        expect(capped?.workDaysByPokemon[2]).toBeCloseTo(0.55);
        expect(capped?.totalDays).toBeCloseTo(2.6);
        // 上限が効かない場合は上限なしと完全に一致する。
        const notBinding = calculateMinimumWorkDaysDetail(requirements, rates, {
            maxDaysPerPokemon: 3,
        });
        expect(notBinding).toEqual(uncapped);
    });

    test('work days cap returns null when ingredients cannot be gathered', () => {
        const rates = [[1], [50]];
        expect(calculateMinimumWorkDaysDetail([100], rates)).not.toBeNull();
        expect(
            calculateMinimumWorkDaysDetail([100], rates, {
                maxDaysPerPokemon: 1.5,
            }),
        ).toBeNull();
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

    test('Plus distributes its main skill value and adds the bonus to the first ingredient', () => {
        const boxItem = new PokemonBoxItem(new PokemonIv({
            pokemonName: 'Plusle',
            level: 30,
            ingredient: 'AAA',
        }));
        const detailMap = getDailyIngredientDetailMap(boxItem);

        // 本体分は食材ゲットSと同じく全種へ配分される（2026-12-05 修正）。
        expect(detailMap.cacao?.skill ?? 0).toBeGreaterThan(0);
        expect(detailMap.potato?.skill ?? 0).toBeGreaterThan(0);
        // 追加分（skillValue2）は1枠目（プラスルはコーヒー）に上乗せされるため、
        // コーヒーのスキル分は他種の均等分より大きい。
        expect(detailMap.coffee?.skill ?? 0).toBeGreaterThan(detailMap.cacao?.skill ?? 0);
    });

    test('Super Luck distributes skill ingredients equally across the fixed set', () => {
        const boxItem = new PokemonBoxItem(new PokemonIv({
            pokemonName: 'Honchkrow',
            level: 30,
            ingredient: 'AAA',
        }));
        const detailMap = getDailyIngredientDetailMap(boxItem);

        // 固定セット（キノコ・マメミート・大豆・コーヒー）へ均等配分する
        // （上流のチームシミュレーションと同じ。総量は上流が 0.86 倍済み）。
        expect(detailMap.mushroom?.skill ?? 0).toBeGreaterThan(0);
        expect(detailMap.sausage?.skill ?? 0).toBeGreaterThan(0);
        expect(detailMap.soy?.skill ?? 0).toBeGreaterThan(0);
        expect(detailMap.coffee?.skill ?? 0).toBeGreaterThan(0);
        expect(detailMap.mushroom?.skill ?? 0).toBeCloseTo(detailMap.coffee?.skill ?? 0, 10);
        expect(detailMap.sausage?.skill ?? 0).toBeCloseTo(detailMap.soy?.skill ?? 0, 10);
        expect(detailMap.potato?.skill ?? 0).toBe(0);
    });

    test('Build Up distributes skill ingredients like Ingredient Magnet S (all ingredients, equal)', () => {
        const boxItem = new PokemonBoxItem(new PokemonIv({
            pokemonName: 'Heracross',
            level: 30,
            ingredient: 'AAA',
        }));
        const detailMap = getDailyIngredientDetailMap(boxItem);

        // ヘラクロス自身の食材（ミツ・キノコ・ミート）以外にも付く。
        expect(detailMap.cacao?.skill ?? 0).toBeGreaterThan(0);
        expect(detailMap.oil?.skill ?? 0).toBeGreaterThan(0);
        // 全種均等なので、自身の食材と他種でスキル分は同じ。
        expect(detailMap.honey?.skill ?? 0).toBeCloseTo(detailMap.cacao?.skill ?? 0, 10);
    });

    test('Plus skillRandom separates the fixed bonus from the all-random part', () => {
        const boxItem = new PokemonBoxItem(new PokemonIv({
            pokemonName: 'Plusle',
            level: 30,
            ingredient: 'AAA',
        }));
        const detailMap = getDailyIngredientDetailMap(boxItem);
        const entries = Object.values(detailMap);

        // 本体分（全種均等）は全て skillRandom に入る。
        expect(detailMap.cacao?.skillRandom ?? 0).toBeGreaterThan(0);
        expect(detailMap.cacao?.skillRandom ?? 0)
            .toBeCloseTo(detailMap.cacao?.skill ?? 0, 10);
        // コーヒーのランダム分は他種と同量で、固定分（skillValue2）は
        // skillRandom に含まれないため、skill の方が大きい。
        expect(detailMap.coffee?.skillRandom ?? 0)
            .toBeCloseTo(detailMap.cacao?.skillRandom ?? 0, 10);
        expect(detailMap.coffee?.skill ?? 0)
            .toBeGreaterThan(detailMap.coffee?.skillRandom ?? 0);
        // ランダム分の合計はスキル総量からコーヒーの固定分を除いたもの。
        const sumSkill = entries.reduce((sum, d) => sum + (d?.skill ?? 0), 0);
        const sumRandom = entries.reduce((sum, d) => sum + (d?.skillRandom ?? 0), 0);
        const coffeeFixed = (detailMap.coffee?.skill ?? 0) -
            (detailMap.coffee?.skillRandom ?? 0);
        expect(sumRandom).toBeCloseTo(sumSkill - coffeeFixed, 8);
        // 数値不変の担保：区分を付けても total = base + skill のまま。
        for (const detail of entries) {
            expect(detail?.total ?? 0)
                .toBeCloseTo((detail?.base ?? 0) + (detail?.skill ?? 0), 10);
            expect(detail?.skillRandom ?? 0)
                .toBeLessThanOrEqual((detail?.skill ?? 0) + 1e-9);
        }
    });

    test('Build Up skill ingredients are all marked as all-random', () => {
        const boxItem = new PokemonBoxItem(new PokemonIv({
            pokemonName: 'Heracross',
            level: 30,
            ingredient: 'AAA',
        }));
        const detailMap = getDailyIngredientDetailMap(boxItem);

        let sumSkill = 0;
        let sumRandom = 0;
        for (const detail of Object.values(detailMap)) {
            sumSkill += detail?.skill ?? 0;
            sumRandom += detail?.skillRandom ?? 0;
            // ビルドアップのスキル分は全種均等のみなので全量が対象。
            expect(detail?.skillRandom ?? 0)
                .toBeCloseTo(detail?.skill ?? 0, 10);
        }
        expect(sumSkill).toBeGreaterThan(0);
        expect(sumRandom).toBeCloseTo(sumSkill, 8);
    });

    test('Fixed-set draws are not marked as all-random', () => {
        // かいりきバサミ・きょううん・食材セレクトSは固定セットからの
        // 抽選なので、表示でも食材ごとに並べる（skillRandom は付かない）。
        for (const pokemonName of ['Mawile', 'Honchkrow', 'Sandslash']) {
            const boxItem = new PokemonBoxItem(new PokemonIv({
                pokemonName,
                level: 30,
                ingredient: 'AAA',
            }));
            const detailMap = getDailyIngredientDetailMap(boxItem);
            let sumSkill = 0;
            for (const detail of Object.values(detailMap)) {
                sumSkill += detail?.skill ?? 0;
                expect(detail?.skillRandom ?? 0).toBe(0);
            }
            expect(sumSkill).toBeGreaterThan(0);
        }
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

    test('field selection applies favorite berry bonus (fixed field)', () => {
        // シアンの砂浜（index 1）の好きなきのみは みず・フェアリー・
        // ひこう（フィールド固定）。みずタイプのカメックスは
        // きのみエナジーが2倍になり、対象外のフシギバナは変わらない。
        const blastoise = new PokemonBoxItem(new PokemonIv({
            pokemonName: 'Blastoise',
            level: 60,
            ingredient: 'AAA',
        }));
        const venusaur = new PokemonBoxItem(new PokemonIv({
            pokemonName: 'Venusaur',
            level: 60,
            ingredient: 'AAA',
        }));
        const baseParameter = createPokedayHelpParameter();
        const fieldParameter = createPokedayHelpParameterWith({
            helpBonusCount: 0,
            baseParameter: { fieldIndex: 1 },
        });
        expect(fieldParameter.fieldIndex).toBe(1);
        // 既定（指定なし）は従来どおり好きなきのみなし。
        expect(baseParameter.fieldIndex).toBe(-1);

        const blastoiseBase = getMemberSkillStats(blastoise, baseParameter).berryStrength;
        const blastoiseField = getMemberSkillStats(blastoise, fieldParameter).berryStrength;
        expect(blastoiseBase).toBeGreaterThan(0);
        expect(blastoiseField / blastoiseBase).toBeCloseTo(2, 5);

        const venusaurBase = getMemberSkillStats(venusaur, baseParameter).berryStrength;
        const venusaurField = getMemberSkillStats(venusaur, fieldParameter).berryStrength;
        expect(venusaurField).toBeCloseTo(venusaurBase, 5);
    });

    test('expert field applies expert berry bonus and main berry favorites', () => {
        // シアンの砂浜 EX（index 8）＋ EX効果「きのみ」では、
        // 好きなきのみのエナジーが上流の仕様どおり 2.4 倍になる。
        // サブきのみのポケモンで測る（メインきのみには速度
        // ボーナスも上乗せされるため）。
        const blastoise = new PokemonBoxItem(new PokemonIv({
            pokemonName: 'Blastoise',
            level: 60,
            ingredient: 'AAA',
        }));
        const baseParameter = createPokedayHelpParameter();
        const base = getMemberSkillStats(blastoise, baseParameter).berryStrength;
        expect(base).toBeGreaterThan(0);

        const subParameter = createPokedayHelpParameterWith({
            helpBonusCount: 0,
            baseParameter: {
                fieldIndex: 8,
                favoriteType: ['fairy', 'water', 'flying'],
                expertEffect: 'berry',
            },
        });
        const sub = getMemberSkillStats(blastoise, subParameter).berryStrength;
        // シアン EX の所持数上限+5（上流の仕様）でつまみ食いの
        // 内訳がわずかに変わるため、2.4 倍から 0.25% ほどずれる。
        expect(sub / base).toBeCloseTo(2.4, 1);

        // メインきのみのポケモンは、シアン EX のおてつだい速度
        // ボーナス（頻度 ×0.8）も受けるため、2.4 / 0.8 = 3 倍に
        // なる（上流の仕様どおり）。
        const mainParameter = createPokedayHelpParameterWith({
            helpBonusCount: 0,
            baseParameter: {
                fieldIndex: 8,
                favoriteType: ['water', 'fairy', 'flying'],
                expertEffect: 'berry',
            },
        });
        const main = getMemberSkillStats(blastoise, mainParameter).berryStrength;
        expect(main / base).toBeCloseTo(3.0, 1);

        // ワカクサ本島 EX（index 7）でも、メインきのみには速度
        // ボーナスが上乗せされ、2.4 倍を超える。
        const ggexParameter = createPokedayHelpParameterWith({
            helpBonusCount: 0,
            baseParameter: {
                fieldIndex: 7,
                favoriteType: ['water', 'fire', 'grass'],
                expertEffect: 'berry',
            },
        });
        const ggex = getMemberSkillStats(blastoise, ggexParameter).berryStrength;
        expect(ggex / base).toBeGreaterThan(2.4);
    });

    test('expert field ingredient effect adds ingredients for favorite types', () => {
        // EX効果「食材」では、好きなきのみのタイプのポケモンは
        // おてつだいごとに食材が上乗せされ、1日の食材総量が増える。
        const venusaur = new PokemonBoxItem(new PokemonIv({
            pokemonName: 'Venusaur',
            level: 60,
            ingredient: 'AAA',
        }));
        const totalOf = (parameter: ReturnType<typeof createPokedayHelpParameter>) => {
            const map = getDailyIngredientDetailMapWithStrengthParameter(
                venusaur,
                parameter,
            );
            return Object.values(map).reduce((sum, d) => sum + (d?.total ?? 0), 0);
        };
        const base = totalOf(createPokedayHelpParameter());
        const expert = totalOf(createPokedayHelpParameterWith({
            helpBonusCount: 0,
            baseParameter: {
                fieldIndex: 7,
                favoriteType: ['grass', 'fire', 'water'],
                expertEffect: 'ing',
            },
        }));
        expect(expert).toBeGreaterThan(base);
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
        // このテストの前提は「基準はサブスキルなし」。既定値が
        // 2026-12-11 に M 系2つ ON へ変わったため、サブスキル
        // なしの設定を明示して渡す（期待値は従来どおり）。
        const baselineDetailMaps = getIngredientBaselineDetailMaps(
            helpParameter,
            [...ingredientNames] as Parameters<
                typeof getIngredientBaselineDetailMaps
            >[1],
            {
                level: 60,
                ingredientFinderM: false,
                ingredientFinderS: false,
                helpingSpeedM: false,
                helpingSpeedS: false,
            },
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

    test('基準ポケモンの既定設定は食材確率アップMとおてつだいスピードMが ON', () => {
        // ユーザーの指定（2026-12-11）：M 系2つを既定でチェック
        // した状態にする。S 系の既定は従来どおり OFF。
        expect(defaultIngredientBaselinePokemonConfig.level).toBe(60);
        expect(defaultIngredientBaselinePokemonConfig.ingredientFinderM).toBe(true);
        expect(defaultIngredientBaselinePokemonConfig.helpingSpeedM).toBe(true);
        expect(defaultIngredientBaselinePokemonConfig.ingredientFinderS).toBe(false);
        expect(defaultIngredientBaselinePokemonConfig.helpingSpeedS).toBe(false);
        // 既定（M 系 ON）の基準供給量は、サブスキルなしより
        // 大きくなる（既定が計算に効いていることの確認）。
        const helpParameter = createPokedayHelpParameter();
        const ingredientNames = ['honey', 'corn', 'oil', 'cacao'] as Parameters<
            typeof getIngredientBaselineDetailMaps
        >[1];
        const withDefault = getIngredientBaselineDetailMaps(
            helpParameter,
            ingredientNames,
        );
        const withoutSkills = getIngredientBaselineDetailMaps(
            helpParameter,
            ingredientNames,
            {
                level: 60,
                ingredientFinderM: false,
                ingredientFinderS: false,
                helpingSpeedM: false,
                helpingSpeedS: false,
            },
        );
        expect(
            withDefault['honey']?.['honey']?.total ?? 0,
        ).toBeGreaterThan(withoutSkills['honey']?.['honey']?.total ?? 0);
    });

    test('new recipes: 3 added recipes compute baseline efficiency', () => {
        // 追加した3品（2026-08-10 / 2026-11-16 実装の新レシピ）。
        // 各カテゴリの Lv1 エナジー上位6品をそろえるための追加。
        // 条件は上の回帰テストと同じ：レシピLv30・ボーナス25%・
        // フィールド0・イベントなし・食数3・基準は既定（Lv60・サブスキルなし）。
        const allRecipes = pokedayRecipeGroups.flatMap(
            (group) => group.recipes,
        );
        expect(allRecipes).toHaveLength(81);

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
            // 2026-11-16 のカレー2品。ワカクサカレーパンの Lv1 は
            // ポケらく Lv70 値 39,183 ÷ 3.58 = 10,945（jara-blog の
            // [13690] は隣のれんごく行と同値で転記ミスの疑い）。
            'ワカクサカレーパン': {
                baseEnergy: 10945,
                ingredients: [
                    ['ginger', 20],
                    ['herb', 20],
                    ['oil', 15],
                    ['soy', 8],
                ],
            },
            'タネばくだんナンカレー': {
                baseEnergy: 7950,
                ingredients: [
                    ['nuts', 15],
                    ['pumpkin', 12],
                    ['corn', 12],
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
        // 期待値はサブスキルなしの基準で固定したもの。既定値が
        // 2026-12-11 に M 系2つ ON へ変わったため、サブスキル
        // なしの設定を明示して渡す。
        const baselineDetailMaps = getIngredientBaselineDetailMaps(
            helpParameter,
            [...ingredientNames] as Parameters<
                typeof getIngredientBaselineDetailMaps
            >[1],
            {
                level: 60,
                ingredientFinderM: false,
                ingredientFinderS: false,
                helpingSpeedM: false,
                helpingSpeedS: false,
            },
        );
        // 新食材の基準供給量が 0 でないこと（nuts: エルフーン AAA、
        // tail: メタモン AAC）。0 だと基準の LP が解けなくなる。
        expect(
            baselineDetailMaps['nuts']?.['nuts']?.total ?? 0,
        ).toBeGreaterThan(0);
        expect(
            baselineDetailMaps['tail']?.['tail']?.total ?? 0,
        ).toBeGreaterThan(0);

        // 新3品の基準稼働効率を固定し、全81品が有限の正の値になること
        // （既存17品の計算が壊れていないことの確認も兼ねる）。
        const expectedEnergyPerDay: Record<string, number> = {
            'とびはねるカレーうどん': 30466.466767668662,
            'くさむすびサラダラップ': 29346.476683346213,
            'おいしいシッポロールケーキ': 18068.11512887924,
            'ワカクサカレーパン': 25658.887161839353,
            'タネばくだんナンカレー': 21185.28715123418,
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

    test('event extraIng adds the event ingredient to daily supply (ごちそうウィーク nuts)', () => {
        // ごちそうウィーク vol.1（上流 event.json の "bountiful banquet week vol1"）は
        // 食材タイプのポケモンに extraIng として ひとくちナッツ を追加する。
        // バンギラスはスキルで食材を出さないので、イベントなしではナッツは 0。
        const boxItem = new PokemonBoxItem(new PokemonIv({
            pokemonName: 'Tyranitar',
            level: 60,
            ingredient: 'AAA',
        }));
        const withoutEvent = getDailyIngredientDetailMap(boxItem);
        expect(withoutEvent.nuts?.total ?? 0).toBe(0);

        const withEvent = getDailyIngredientDetailMap(boxItem, {
            parameter: createPokedayHelpParameterWith({
                helpBonusCount: 0,
                baseParameter: { event: 'bountiful banquet week vol1' },
            }),
        });
        expect(withEvent.nuts?.total ?? 0).toBeGreaterThan(0);
        // 本来の食材（ジンジャー）も引き続き出る。
        expect(withEvent.ginger?.total ?? 0).toBeGreaterThan(0);
    });

    test('ingredient ON/OFF filter drops OFF ingredients from LP requirements', () => {
        const recipe = pokedayRecipeGroups
            .flatMap((group) => group.recipes)
            .find((r) => r.title === 'みつあつめチョコワッフル');
        expect(recipe).toBeDefined();
        if (recipe === undefined) {
            return;
        }
        // 未指定は全部 ON と同じ。
        expect(filterEnabledIngredients(recipe)).toHaveLength(4);
        expect(filterEnabledIngredients(recipe, {})).toHaveLength(4);
        // ハチミツを OFF（持ち越し）にすると必要食材から外れる。
        const enabled = filterEnabledIngredients(recipe, { honey: false });
        expect(enabled.map((i) => i.name)).toEqual(['corn', 'oil', 'cacao']);

        // 基準ポケモンで LP を回すと、OFF の分だけ稼働日数が減り、
        // 効率（エナジー÷稼働日数）は上がる。効率式は変えていない。
        const helpParameter = createPokedayHelpParameter();
        const ingredientNames = new Set<string>();
        for (const ingredient of recipe.ingredients) {
            ingredientNames.add(ingredient.name);
        }
        const baselineDetailMaps = getIngredientBaselineDetailMaps(
            helpParameter,
            [...ingredientNames] as Parameters<
                typeof getIngredientBaselineDetailMaps
            >[1],
        );
        const totalDaysFor = (ingredients: typeof recipe.ingredients) => {
            const requirements = ingredients.map((i) => i.count * 3);
            const rows = ingredients.map((ingredient) =>
                ingredients.map(
                    (target) =>
                        baselineDetailMaps[ingredient.name]?.[target.name]
                            ?.total ?? 0,
                ),
            );
            return calculateMinimumWorkDaysDetail(requirements, rows)
                ?.totalDays ?? null;
        };
        const allOn = totalDaysFor(recipe.ingredients);
        const honeyOff = totalDaysFor(enabled);
        expect(allOn).not.toBeNull();
        expect(honeyOff).not.toBeNull();
        expect(honeyOff as number).toBeLessThan(allOn as number);
    });
});

describe('時間モデル（起きている時間→寝ている時間）', () => {
    test('getAwakeAsleepWindow は睡眠スコア100で 15.5時間 / 8.5時間', () => {
        // 上流 Energy：睡眠時間（分）= スコア × 510 / 100 = 510分 = 8.5時間。
        expect(getAwakeAsleepWindow({ sleepScore: 100 })).toEqual({
            awakeHours: 15.5,
            asleepHours: 8.5,
        });
        expect(getAwakeAsleepWindow({ sleepScore: 0 })).toEqual({
            awakeHours: 24,
            asleepHours: 0,
        });
    });

    test('起きている時間で足りる分は、起きている時間だけで数える', () => {
        // 起きている時間帯：155個（10個/時）、寝ている時間帯：42.5個（5個/時）。
        const result = calculateTeamWorkHours(
            [100],
            [[155]],
            [[42.5]],
            15.5,
            8.5,
        );
        expect(result).not.toBeNull();
        // 100個 ÷ 10個/時 = 10時間（就寝前に集め終わる）。
        expect(result?.hoursByPokemon[0]).toBeCloseTo(10, 9);
        expect(result?.totalDays).toBeCloseTo(10 / 24, 9);
        expect(result?.shortfallByIngredient).toEqual([0]);
    });

    test('足りなければ寝ている時間も使う（寝ている間の速さが効く）', () => {
        // 180個：起きている時間帯で155個、残り25個は寝ている時間帯。
        const slow = calculateTeamWorkHours(
            [180],
            [[155]],
            [[42.5]], // 5個/時 → 25個に5時間
            15.5,
            8.5,
        );
        expect(slow?.hoursByPokemon[0]).toBeCloseTo(20.5, 9);
        expect(slow?.totalDays).toBeCloseTo(20.5 / 24, 9);
        // 寝ている時間帯が速ければ（10個/時）、その分だけ短くなる。
        const fast = calculateTeamWorkHours(
            [180],
            [[155]],
            [[85]],
            15.5,
            8.5,
        );
        expect(fast?.hoursByPokemon[0]).toBeCloseTo(18, 9);
        expect(fast?.totalDays).toBeCloseTo(18 / 24, 9);
    });

    test('24時間を超える分は上限＋不足になる', () => {
        // 200個：24時間フルでも 155 + 42.5 = 197.5個しか集まらない。
        const result = calculateTeamWorkHours(
            [200],
            [[155]],
            [[42.5]],
            15.5,
            8.5,
        );
        expect(result?.hoursByPokemon[0]).toBe(24);
        expect(result?.totalDays).toBeNull();
        expect(result?.shortfallByIngredient[0]).toBeCloseTo(2.5, 9);
        expect(result?.memberShortfallByIngredient[0]?.[0]).toBeCloseTo(2.5, 9);
    });

    test('上限なしモード：24時間超は翌日として起きている時間帯から繰り返す', () => {
        // 200個：1日で197.5個、残り2.5個は翌日の起きている時間帯
        // （10個/時）で集める → 24 + 0.25 = 24.25時間。
        // 寝ている時間帯のレート（5個/時）で続けた場合（24.5時間）
        // でも、平均レートで計算した場合（約24.30時間）でもなく、
        // 「起きている時間帯から先に埋める」繰り返しになる。
        const result = calculateTeamWorkHours(
            [200],
            [[155]],
            [[42.5]],
            15.5,
            8.5,
            { uncapped: true },
        );
        expect(result?.hoursByPokemon[0]).toBeCloseTo(24.25, 9);
        expect(result?.totalDays).toBeCloseTo(24.25 / 24, 9);
        expect(result?.shortfallByIngredient).toEqual([0]);
        expect(result?.memberShortfallByIngredient).toEqual([[0]]);
    });

    test('上限なしモード：ちょうど2日分は48時間、端数は3日目の日中から', () => {
        // 395個 = 197.5個 × 2日 → ちょうど48時間。
        const twoDays = calculateTeamWorkHours(
            [395],
            [[155]],
            [[42.5]],
            15.5,
            8.5,
            { uncapped: true },
        );
        expect(twoDays?.hoursByPokemon[0]).toBeCloseTo(48, 9);
        expect(twoDays?.totalDays).toBeCloseTo(2, 9);
        // 400個：2日で395個、残り5個は3日目の起きている時間帯
        // （10個/時）で0.5時間 → 48.5時間。
        const more = calculateTeamWorkHours(
            [400],
            [[155]],
            [[42.5]],
            15.5,
            8.5,
            { uncapped: true },
        );
        expect(more?.hoursByPokemon[0]).toBeCloseTo(48.5, 9);
        expect(more?.totalDays).toBeCloseTo(48.5 / 24, 9);
    });

    test('上限なしモードでも、誰も持って来られない食材は解けない', () => {
        const result = calculateTeamWorkHours(
            [10, 50],
            [[155, 0]],
            [[85, 0]],
            15.5,
            8.5,
            { uncapped: true },
        );
        expect(result?.totalDays).toBeNull();
        expect(result?.shortfallByIngredient).toEqual([0, 50]);
    });

    test('上限なしモードでも、24時間で足りる分は上限ありと一致する', () => {
        const capped = calculateTeamWorkHours([100], [[155]], [[42.5]], 15.5, 8.5);
        const uncapped = calculateTeamWorkHours(
            [100],
            [[155]],
            [[42.5]],
            15.5,
            8.5,
            { uncapped: true },
        );
        expect(uncapped?.hoursByPokemon).toEqual(capped?.hoursByPokemon);
        expect(uncapped?.totalDays).toBeCloseTo(capped?.totalDays ?? -1, 9);
    });

    test('LP の割り当てが偏っても、余裕のあるメンバーが肩代わりする', () => {
        // A（300個/日・寝ている時間帯は0）だけでは 350個に 24時間で
        // 届かないが、B（100個/日）が肩代わりすれば集め切れる。
        const result = calculateTeamWorkHours(
            [350],
            [[300], [100]],
            [[0], [0]],
            15.5,
            8.5,
        );
        expect(result?.shortfallByIngredient).toEqual([0]);
        expect(result?.hoursByPokemon[0]).toBe(24);
        // B は不足分50個を起きている時間帯のレート（100/15.5 個/時）で集める。
        expect(result?.hoursByPokemon[1]).toBeCloseTo(7.75, 9);
        expect(result?.totalDays).toBeCloseTo((24 + 7.75) / 24, 9);
    });

    test('誰も持って来られない食材は、必要数そのままが不足になる', () => {
        const result = calculateTeamWorkHours(
            [10, 50],
            [[155, 0]],
            [[85, 0]],
            15.5,
            8.5,
        );
        expect(result?.totalDays).toBeNull();
        expect(result?.shortfallByIngredient).toEqual([0, 50]);
        // 持って来られる食材があるメンバーは24時間フルで働く扱い。
        expect(result?.hoursByPokemon).toEqual([24]);
    });

    test('割り当て0のメンバーは0時間（編成不要）になる', () => {
        // B は A より遅いだけなので LP は A だけに割り当てる。
        const result = calculateTeamWorkHours(
            [100],
            [[155], [10]],
            [[42.5], [0]],
            15.5,
            8.5,
        );
        expect(result?.hoursByPokemon[0]).toBeCloseTo(10, 9);
        expect(result?.hoursByPokemon[1]).toBe(0);
        expect(result?.totalDays).toBeCloseTo(10 / 24, 9);
    });
});

describe('いつのまに育成のエナジー（getSneakySnackingEnergy）', () => {
    const parameter = createPokedayHelpParameterWith({
        helpBonusCount: 0,
        baseParameter: { event: 'none' },
    });
    const makeItem = (pokemonName: string) =>
        new PokemonBoxItem(
            new PokemonIv({ pokemonName, level: 60, skillLevel: 1, ingredient: 'AAA' }),
        );

    test('24時間ではおてつだい全部がきのみになり、食材抽選で薄まらない', () => {
        const item = makeItem('Venusaur');
        const result = new PokemonStrength(item.iv, {
            ...parameter,
            period: 24,
        }).calculate();
        // 既定（タップ常時）ではバッグが埋まらないため、上流の
        // 混在モデルにいつのまに育成ぶんは無い。
        expect(result.total.sneakySnacking).toBe(0);
        expect(result.berryRate).toBeLessThan(1);
        const { berryEnergy, skillEnergy } = getSneakySnackingEnergy(
            item,
            parameter,
            24,
        );
        // 全部きのみ = 混在モデルのきのみエナジー ÷ berryRate。
        expect(berryEnergy).toBeCloseTo(result.berryStrength / result.berryRate, 2);
        // 食材抽選で薄まった混在モデルのきのみ分より大きい。
        expect(berryEnergy).toBeGreaterThan(result.berryStrength);
        // 食材ゲットSは食材換算系なのでスキル分は0（参考エナジーの定義）。
        const stats = getMemberSkillStats(item, parameter, 0);
        expect(stats.skillEnergy).toBe(0);
        expect(skillEnergy).toBe(0);
    });

    test('直接エナジーを稼ぐスキルはスキルエナジーが上乗せされる', () => {
        // ピカチュウ：エナジーチャージS（実エナジーとして数える）。
        const item = makeItem('Pikachu');
        const stats = getMemberSkillStats(item, parameter, 0);
        expect(stats.skillEnergy).toBeGreaterThan(0);
        const { berryEnergy, skillEnergy } = getSneakySnackingEnergy(
            item,
            parameter,
            24,
        );
        expect(skillEnergy).toBeCloseTo(stats.skillEnergy, 2);
        const result = new PokemonStrength(item.iv, {
            ...parameter,
            period: 24,
        }).calculate();
        expect(berryEnergy).toBeCloseTo(result.berryStrength / result.berryRate, 2);
    });

    test('途中の時間では時間帯ごとの回数・スキルを按分する', () => {
        const item = makeItem('Venusaur');
        const { awakeHours } = getAwakeAsleepWindow(parameter);
        const result24 = new PokemonStrength(item.iv, {
            ...parameter,
            period: 24,
        }).calculate();
        const resultAwake = new PokemonStrength(item.iv, {
            ...parameter,
            period: awakeHours,
        }).calculate();
        // きのみ1個の単価（混在モデルの内訳から）。
        const unit =
            result24.berryStrength /
            (result24.berryCountPerNormalHelp * result24.berryNormalHelpCount);
        const hours = 12;
        const { berryEnergy } = getSneakySnackingEnergy(item, parameter, hours);
        // 12時間は起きている時間帯の中：回数は起きている時間帯の
        // 回数 × 12 / 15.5、個数は1回あたりの個数（+補正込み）。
        expect(berryEnergy).toBeCloseTo(
            ((resultAwake.total.all * hours) / awakeHours) *
                result24.berryCountPerNormalHelp *
                unit,
            2,
        );
        // 0時間では何も得られない。
        expect(getSneakySnackingEnergy(item, parameter, 0)).toEqual({
            berryEnergy: 0,
            skillEnergy: 0,
        });
    });

    test('元気満タン前提：パラメータの元気設定がOFFでも最速間隔で数える', () => {
        const item = makeItem('Venusaur');
        const parameterOff = createPokedayHelpParameterWith({
            helpBonusCount: 0,
            baseParameter: { event: 'none', isEnergyAlwaysFull: false },
        });
        const on = getSneakySnackingEnergy(item, parameter, 24);
        const off = getSneakySnackingEnergy(item, parameterOff, 24);
        expect(off.berryEnergy).toBeCloseTo(on.berryEnergy, 6);
        expect(off.skillEnergy).toBeCloseTo(on.skillEnergy, 6);
    });
});

describe('パラメータ構築の総点検（設定の渡し漏れ防止）', () => {
    // アプリ側の単一経路に渡すステップ1設定（全項目非既定値）。
    const settings = {
        event: 'raikou entei suicune research 2nd week',
        fieldIndex: 4,
        favoriteType: ['grass', 'psychic', 'fighting'] as const,
        expertEffect: 'skill' as const,
        fieldBonus: 86,
        tapFrequencyAwake: 60,
        tapFrequencyAsleep: 120,
        isGoodCampTicketSet: true,
        isEnergyAlwaysFull: false,
    };

    test('ステップ1設定が全項目パラメータに届く', () => {
        const param = createPokedayHelpParameterFromSettings(
            {
                ...settings,
                favoriteType: [...settings.favoriteType],
            },
            2,
        );
        expect(param.event).toBe(settings.event);
        expect(param.fieldIndex).toBe(settings.fieldIndex);
        expect(param.expertEffect).toBe(settings.expertEffect);
        expect(param.fieldBonus).toBe(settings.fieldBonus);
        expect(param.tapFrequencyAwake).toBe(settings.tapFrequencyAwake);
        expect(param.tapFrequencyAsleep).toBe(settings.tapFrequencyAsleep);
        expect(param.isGoodCampTicketSet).toBe(settings.isGoodCampTicketSet);
        expect(param.isEnergyAlwaysFull).toBe(settings.isEnergyAlwaysFull);
        expect(param.helpBonusCount).toBe(2);
        // pokeday の前提として固定する項目。
        expect(param.period).toBe(24);
        expect(param.sleepScore).toBe(100);
        // ラピス（固定島）では好きなきのみは島側の値になるため、
        // favoriteType は渡した値のまま保持される（計算側で島の
        // 値が優先される。上流 getCurrentFavoriteBerries の仕様）。
        expect(param.favoriteType).toEqual([...settings.favoriteType]);
    });

    test('イベントの好きなきのみ固定が favoriteType に反映される', () => {
        // ワカクサ本島（fieldIndex 0）＋三犬リサーチ2週目は、
        // 好きなきのみが [electric, fire, water] に固定される
        // （上流 UI が normalizeStrengthParameter で行う正規化）。
        const param = createPokedayHelpParameterFromSettings(
            {
                ...settings,
                fieldIndex: 0,
                favoriteType: ['normal', 'fire', 'water'],
            },
            0,
        );
        expect(param.favoriteType).toEqual(['electric', 'fire', 'water']);
        // 上流に正規化済みの値を直接渡した計算と一致する。
        const item = new PokemonBoxItem(new PokemonIv({
            pokemonName: 'Raichu',
            level: 60,
            skillLevel: 7,
            ingredient: 'AAA',
        }));
        const upstream = new PokemonStrength(item.iv, {
            ...createStrengthParameter({}),
            ...param,
        }).calculate();
        const stats = getMemberSkillStats(item, param, 0);
        expect(stats.berryStrength).toBeCloseTo(upstream.berryTotalStrength, 6);
        expect(stats.skillEnergy).toBeGreaterThan(0);
        expect(upstream.skillStrength).toBeGreaterThan(0);
    });

    test('StrengthParameter の全項目が「明示」か「意図的に既定」のどちらかに分類されている', () => {
        const param = createPokedayHelpParameterFromSettings(
            {
                ...settings,
                favoriteType: [...settings.favoriteType],
            },
            0,
        );
        // pokeday が明示する項目（ステップ1設定＋ pokeday の前提）。
        const explicitKeys = [
            'period',
            'sleepScore',
            'helpBonusCount',
            'event',
            'fieldIndex',
            'favoriteType',
            'expertEffect',
            'fieldBonus',
            'tapFrequencyAwake',
            'tapFrequencyAsleep',
            'isGoodCampTicketSet',
            'isEnergyAlwaysFull',
        ];
        // 意図的に上流の既定を継承する項目。理由：
        // - e4eEnergy/e4eCount: 元気回復の想定（18×3/日）を上流
        //   どおり継承する（ガイド明記）。元気シナリオ側では
        //   別途 0 に上書きする。
        // - recoveryBonusCount: 回復は元気維持枠で自前に数えるため
        //   曲線側は 0 が前提。
        // - level/evolved/maxSkillLevel: 個体の実値で計算する前提。
        // - pityProc: 上流既定 true を継承（アダプタのコメント参照）。
        // - totalFlags/addHelpingBonusEffect: totalStrength 用で、
        //   pokeday は内訳を個別に読むため不使用。
        // - recipeBonus/recipeLevel/recipeUsage: 食材の strength
        //   換算用で、pokeday は個数しか使わないため不使用。
        // - helperBoostLevel/helperBoostSpecies/teamMember:
        //   おてつだいブーストの上流換算用。pokeday は本人分を 0
        //   にし、チーム文脈で自前に数えるため不使用。
        // - berryBurstTeam: きのみバーストの編成前提は上流の
        //   既定チーム（auto）を継承する（判断保留・既知）。
        // - berryZone: サイコブレイクのゾーン率は設定 UI がなく
        //   上流既定 0 を継承する（判断保留・既知）。
        // - customEventBonus: カスタムイベントの入力 UI がない
        //   ため既定（空）を継承する。
        // - latiTwins/ncp/ncpLevel/ncpSpin: 該当する前提の入力が
        //   なく上流既定を継承する（判断保留・既知）。
        const inheritedKeys = [
            'e4eEnergy',
            'e4eCount',
            'recoveryBonusCount',
            'level',
            'evolved',
            'maxSkillLevel',
            'pityProc',
            'totalFlags',
            'addHelpingBonusEffect',
            'recipeBonus',
            'recipeLevel',
            'recipeUsage',
            'helperBoostLevel',
            'helperBoostSpecies',
            'teamMember',
            'berryBurstTeam',
            'berryZone',
            'customEventBonus',
            'latiTwins',
            'ncp',
            'ncpLevel',
            'ncpSpin',
        ];
        // 上流に項目が増えたら、分類リストに無いキーが出て落ちる。
        expect(Object.keys(param).sort()).toEqual(
            [...explicitKeys, ...inheritedKeys].sort(),
        );
        // 継承項目は実際に上流の既定値と一致していること。
        const upstreamDefaults = createStrengthParameter({});
        for (const key of inheritedKeys) {
            const actual = (param as unknown as Record<string, unknown>)[key];
            const expected = (upstreamDefaults as unknown as Record<string, unknown>)[key];
            if (expected instanceof PokemonIv) {
                expect((actual as PokemonIv).serialize()).toEqual(expected.serialize());
            } else {
                expect(actual).toEqual(expected);
            }
        }
    });
});
