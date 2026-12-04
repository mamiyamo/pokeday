// 上流（nitoyon/pokesleep-tool）への依存は src/calc/upstream.ts 経由でのみ行う。
// 上流のリネーム・移動（StrengthParameter の分割、PokemonBoxItem の移動、
// IngredientType の PokemonIv への移動など）はアダプタで吸収する。
import {
    AlwaysTap,
    getEventBonus,
    getIngredientDrawIngredients,
    IngredientName,
    IngredientNames,
    IngredientType,
    Nature,
    PokemonBoxItem,
    PokemonIv,
    PokemonStrength,
    createStrengthParameter,
    noFavoriteFieldIndex,
    recipeLevelBonus,
    StrengthParameter,
    SUBSKILL_UNLOCK_LEVELS,
    SubSkill,
    SubSkillList,
    SubSkillListProps,
} from './upstream';
import {
    pokedayRecipeGroups,
    type PokedayIngredient,
    type PokedayRecipe,
    type PokedayRecipeCategory,
} from '../data/pokedayRecipes';

/**
 * 1日供給量の計算に渡せる上流パラメータのうち、Pokeday 側で
 * ユーザー設定として公開するもの。おてつだい条件（タップ頻度・
 * キャンチケ・元気・睡眠スコア）はここを通して helpParameter に流れる。
 */
export type PokedayHelpParameterOverrides = Pick<StrengthParameter,
    'event'|'fieldIndex'|'expertEffect'|'isGoodCampTicketSet'|
    'isEnergyAlwaysFull'|'sleepScore'|'tapFrequencyAwake'|'tapFrequencyAsleep'>;

export type PokedayIngredientDailyDetail = {
    base: number;
    skill: number;
    total: number;
};

const LP_EPSILON = 1e-9;

export type MinimumWorkDaysResult = {
    totalDays: number;
    workDaysByPokemon: number[];
};

export type IngredientBaselineSource = {
    ingredientName: IngredientName;
    pokemonName: string;
    ingredientType: IngredientType;
};

export type IngredientBaselineDetailMaps =
    Partial<Record<IngredientName, Partial<Record<IngredientName, PokedayIngredientDailyDetail>>>>;

export type IngredientBaselinePokemonConfig = {
    level: 30|60;
    ingredientFinderM: boolean;
    ingredientFinderS: boolean;
    helpingSpeedM: boolean;
    helpingSpeedS: boolean;
};

export const defaultIngredientBaselinePokemonConfig: IngredientBaselinePokemonConfig = {
    level: 60,
    ingredientFinderM: false,
    ingredientFinderS: false,
    helpingSpeedM: false,
    helpingSpeedS: false,
};

const hyperCutterIngredientPool: IngredientName[] = [
    'potato',
    'oil',
    'tomato',
    'corn',
];

export const ingredientBaselineSources: Partial<Record<IngredientName, IngredientBaselineSource>> = {
    leek: { ingredientName: 'leek', pokemonName: "Farfetch'd", ingredientType: 'AAA' },
    mushroom: { ingredientName: 'mushroom', pokemonName: 'Spiritomb', ingredientType: 'AAA' },
    egg: { ingredientName: 'egg', pokemonName: 'Blissey', ingredientType: 'AAA' },
    potato: { ingredientName: 'potato', pokemonName: 'Cetitan', ingredientType: 'AAA' },
    apple: { ingredientName: 'apple', pokemonName: 'Skeledirge', ingredientType: 'AAA' },
    herb: { ingredientName: 'herb', pokemonName: 'Dragonite', ingredientType: 'AAA' },
    sausage: { ingredientName: 'sausage', pokemonName: 'Aggron', ingredientType: 'AAA' },
    milk: { ingredientName: 'milk', pokemonName: 'Blastoise', ingredientType: 'AAA' },
    honey: { ingredientName: 'honey', pokemonName: 'Venusaur', ingredientType: 'AAA' },
    oil: { ingredientName: 'oil', pokemonName: 'Toxicroak', ingredientType: 'AAA' },
    ginger: { ingredientName: 'ginger', pokemonName: 'Tyranitar', ingredientType: 'AAA' },
    tomato: { ingredientName: 'tomato', pokemonName: 'Luxray', ingredientType: 'AAA' },
    cacao: { ingredientName: 'cacao', pokemonName: 'Absol', ingredientType: 'AAA' },
    tail: { ingredientName: 'tail', pokemonName: 'Ditto', ingredientType: 'AAC' },
    soy: { ingredientName: 'soy', pokemonName: 'Tyranitar', ingredientType: 'ABB' },
    corn: { ingredientName: 'corn', pokemonName: 'Bewear', ingredientType: 'AAA' },
    coffee: { ingredientName: 'coffee', pokemonName: 'Vikavolt', ingredientType: 'AAA' },
    pumpkin: { ingredientName: 'pumpkin', pokemonName: 'Gourgeist (Small)', ingredientType: 'AAA' },
    avocado: { ingredientName: 'avocado', pokemonName: 'Flygon', ingredientType: 'AAA' },
    // ひとくちナッツ：エルフーン（最終進化、モンメン系）。ing1 がナッツ。
    nuts: { ingredientName: 'nuts', pokemonName: 'Whimsicott', ingredientType: 'AAA' },
};

function buildIngredientBaselineSubSkills(
    config: IngredientBaselinePokemonConfig,
): SubSkillList {
    const selectedSkills: SubSkill[] = [];
    if (config.ingredientFinderM) {
        selectedSkills.push(new SubSkill('Ingredient Finder M'));
    }
    if (config.ingredientFinderS) {
        selectedSkills.push(new SubSkill('Ingredient Finder S'));
    }
    if (config.helpingSpeedM) {
        selectedSkills.push(new SubSkill('Helping Speed M'));
    }
    if (config.helpingSpeedS) {
        selectedSkills.push(new SubSkill('Helping Speed S'));
    }
    // 解放済みのサブスキル枠だけに割り当てる（上流の解放レベルが正）。
    // Lv30 → [10, 25]、Lv60 → [10, 25, 50]。4個目の選択スキルは
    // Lv60 では未解放のため、どちらの仕様でも計算には入らない。
    const activeLevels = SUBSKILL_UNLOCK_LEVELS.filter(
        (level) => level <= config.level,
    );
    const props: Partial<SubSkillListProps> = {};
    activeLevels.forEach((level, index) => {
        const subSkill = selectedSkills[index];
        if (subSkill !== undefined) {
            props[`lv${level}` as keyof SubSkillListProps] = subSkill;
        }
    });
    return new SubSkillList(props);
}

function roundHalfUp(value: number): number {
    return Math.floor(value + 0.5);
}

function solveLinearSystem(matrix: number[][], rhs: number[]): number[] | null {
    const size = rhs.length;
    const augmented = matrix.map((row, index) => [...row, rhs[index]]);
    for (let col = 0; col < size; col++) {
        let pivot = col;
        for (let row = col + 1; row < size; row++) {
            if (Math.abs(augmented[row][col]) > Math.abs(augmented[pivot][col])) {
                pivot = row;
            }
        }
        if (Math.abs(augmented[pivot][col]) < LP_EPSILON) {
            return null;
        }
        if (pivot !== col) {
            [augmented[col], augmented[pivot]] = [augmented[pivot], augmented[col]];
        }
        const pivotValue = augmented[col][col];
        for (let i = col; i <= size; i++) {
            augmented[col][i] /= pivotValue;
        }
        for (let row = 0; row < size; row++) {
            if (row === col) {
                continue;
            }
            const factor = augmented[row][col];
            if (Math.abs(factor) < LP_EPSILON) {
                continue;
            }
            for (let i = col; i <= size; i++) {
                augmented[row][i] -= factor * augmented[col][i];
            }
        }
    }
    return augmented.map(row => row[size]);
}

function enumerateCombinations(
    total: number,
    choose: number,
    start = 0,
    current: number[] = [],
    result: number[][] = [],
): number[][] {
    if (current.length === choose) {
        result.push([...current]);
        return result;
    }
    if (start >= total) {
        return result;
    }
    for (let index = start; index < total; index++) {
        current.push(index);
        enumerateCombinations(total, choose, index + 1, current, result);
        current.pop();
    }
    return result;
}

/**
 * Calculate the minimum summed working days needed to satisfy all ingredient requirements.
 *
 * Each pokemon works in parallel, and the objective is the sum of active days across the team.
 * `ratesByPokemon[i][j]` is the daily amount pokemon `i` can contribute to ingredient `j`.
 */
export function calculateMinimumWorkDaysDetail(
    requirements: number[],
    ratesByPokemon: number[][],
): MinimumWorkDaysResult | null {
    const pokemonCount = ratesByPokemon.length;
    const ingredientCount = requirements.length;
    if (pokemonCount === 0 || ingredientCount === 0) {
        return null;
    }

    const combinations = enumerateCombinations(ingredientCount + pokemonCount, pokemonCount);
    let best: MinimumWorkDaysResult | null = null;

    for (const combination of combinations) {
        const matrix: number[][] = [];
        const rhs: number[] = [];
        for (const constraintIndex of combination) {
            if (constraintIndex < ingredientCount) {
                const ingredientIndex = constraintIndex;
                matrix.push(ratesByPokemon.map(pokemon => pokemon[ingredientIndex] ?? 0));
                rhs.push(requirements[ingredientIndex] ?? 0);
            }
            else {
                const pokemonIndex = constraintIndex - ingredientCount;
                const row = new Array(pokemonCount).fill(0);
                row[pokemonIndex] = 1;
                matrix.push(row);
                rhs.push(0);
            }
        }

        const solution = solveLinearSystem(matrix, rhs);
        if (solution === null) {
            continue;
        }
        if (solution.some(value => !Number.isFinite(value) || value < -LP_EPSILON)) {
            continue;
        }

        let feasible = true;
        for (let ingredientIndex = 0; ingredientIndex < ingredientCount; ingredientIndex++) {
            let total = 0;
            for (let pokemonIndex = 0; pokemonIndex < pokemonCount; pokemonIndex++) {
                total += (ratesByPokemon[pokemonIndex][ingredientIndex] ?? 0) * solution[pokemonIndex];
            }
            if (total + LP_EPSILON < requirements[ingredientIndex]) {
                feasible = false;
                break;
            }
        }
        if (!feasible) {
            continue;
        }

        const totalDays = solution.reduce((sum, value) => sum + value, 0);
        if (best === null || totalDays < best.totalDays) {
            best = {
                totalDays,
                workDaysByPokemon: solution,
            };
        }
    }

    return best;
}

export function calculateMinimumWorkDays(
    requirements: number[],
    ratesByPokemon: number[][],
): number | null {
    return calculateMinimumWorkDaysDetail(requirements, ratesByPokemon)?.totalDays ?? null;
}

/**
 * レシピの食材のうち「集める」が ON のものだけを返す。
 * OFF の食材は持ち越し（最初から持っている前提）として扱い、
 * LP の必要数には含めない。未指定はすべて ON と同じ。
 * 効率式そのものは変えない。
 */
export function filterEnabledIngredients(
    recipe: PokedayRecipe,
    enabledByIngredient?: Partial<Record<IngredientName, boolean>>,
): PokedayIngredient[] {
    return recipe.ingredients.filter(
        (ingredient) => enabledByIngredient?.[ingredient.name] !== false,
    );
}

export function getRecipeDisplayEnergy(recipe: PokedayRecipe, parameter: StrengthParameter): number {
    const bonus = recipeLevelBonus[parameter.recipeLevel] ?? 0;
    return recipe.baseEnergy + roundHalfUp(recipe.baseEnergy * bonus / 100);
}

export function getRecipeFinalEnergy(recipe: PokedayRecipe, parameter: StrengthParameter): number {
    const eventBonus = getEventBonus(parameter.event, parameter.customEventBonus).dish;
    return roundHalfUp(getRecipeDisplayEnergy(recipe, parameter) * (1 + parameter.fieldBonus / 100) * eventBonus);
}

export function createPokedayHelpParameter(): StrengthParameter {
    return createPokedayHelpParameterWith({
        helpBonusCount: 0,
    });
}

export function createPokedayHelpParameterWith({
    helpBonusCount,
    baseParameter,
}: {
    helpBonusCount: number;
    baseParameter?: Partial<Pick<StrengthParameter,
        'event'|'fieldIndex'|'expertEffect'|'isGoodCampTicketSet'|
        'isEnergyAlwaysFull'|'sleepScore'|'tapFrequencyAwake'|'tapFrequencyAsleep'>>;
}): StrengthParameter {
    const helpBonus = Math.max(0, Math.min(4, Math.floor(helpBonusCount))) as 0|1|2|3|4;
    return createStrengthParameter({
        period: 24,
        isEnergyAlwaysFull: baseParameter?.isEnergyAlwaysFull ?? true,
        tapFrequencyAwake: baseParameter?.tapFrequencyAwake ?? AlwaysTap,
        tapFrequencyAsleep: baseParameter?.tapFrequencyAsleep ?? AlwaysTap,
        sleepScore: baseParameter?.sleepScore ?? 100,
        event: baseParameter?.event ?? 'none',
        fieldIndex: baseParameter?.fieldIndex ?? noFavoriteFieldIndex,
        expertEffect: baseParameter?.expertEffect ?? 'berry',
        isGoodCampTicketSet: baseParameter?.isGoodCampTicketSet ?? false,
        helpBonusCount: helpBonus,
    });
}

export function getDailyIngredientCount(
    boxItem: PokemonBoxItem,
    ingredient: IngredientName,
    options?: {
        parameter?: PokedayHelpParameterOverrides;
    }
): number {
    const countMap = getDailyIngredientCountMap(boxItem, options);
    return countMap[ingredient] ?? 0;
}

export function getDailyIngredientCountMap(
    boxItem: PokemonBoxItem,
    options?: {
        parameter?: PokedayHelpParameterOverrides;
    }
): Partial<Record<IngredientName, number>> {
    const detailMap = getDailyIngredientDetailMap(boxItem, options);
    const ret: Partial<Record<IngredientName, number>> = {};
    for (const key of Object.keys(detailMap) as IngredientName[]) {
        ret[key] = detailMap[key]?.total ?? 0;
    }
    return ret;
}

export function getDailyIngredientDetailMap(
    boxItem: PokemonBoxItem,
    options?: {
        helpBonusCount?: number;
        parameter?: PokedayHelpParameterOverrides;
    }
): Partial<Record<IngredientName, PokedayIngredientDailyDetail>> {
    const helpBonusCount = options?.helpBonusCount ?? 0;
    const strength = new PokemonStrength(boxItem.iv, createPokedayHelpParameterWith({
        helpBonusCount,
        baseParameter: options?.parameter,
    }));
    const result = strength.calculate();
    const ret: Partial<Record<IngredientName, PokedayIngredientDailyDetail>> = {};
    const addCount = (ingredientName: IngredientName, count: number, type: 'base'|'skill') => {
        if (count <= 0) {
            return;
        }
        const current = ret[ingredientName] ?? {base: 0, skill: 0, total: 0};
        const next = {
            ...current,
            total: current.total + count,
        };
        next[type] = current[type] + count;
        ret[ingredientName] = next;
    };

    // Base ingredients from regular helps.
    for (const ingredient of result.ingredients) {
        addCount(ingredient.name, ingredient.count, 'base');
    }

    // Skill-based ingredients are distributed over unlocked ingredients as expected values.
    const skillName = boxItem.iv.pokemon.skill === "Versatile" ?
        boxItem.iv.versatileSkill : boxItem.iv.pokemon.skill;
    const ingredientPool = getSkillIngredientPool(boxItem, skillName);
    const shouldUseEqualWeight = skillName.startsWith("Ingredient Magnet S") ||
        skillName === "Ingredient Draw S" ||
        skillName === "Ingredient Draw S (Hyper Cutter)";
    if (ingredientPool.length === 0) {
        return ret;
    }

    const weightMap: Partial<Record<IngredientName, number>> = {};
    let weightSum = 0;
    for (const ingredientName of ingredientPool) {
        const weight = shouldUseEqualWeight ? 1 :
            (result.ingredients.find(x => x.name === ingredientName)?.count ?? 0);
        weightMap[ingredientName] = weight;
        weightSum += weight;
    }
    if (weightSum <= 0) {
        for (const ingredientName of ingredientPool) {
            weightMap[ingredientName] = 1;
        }
        weightSum = ingredientPool.length;
    }

    const addDistributedSkillIngredients = (totalCount: number) => {
        if (totalCount <= 0) {
            return;
        }
        for (const ingredientName of ingredientPool) {
            const weight = weightMap[ingredientName] ?? 0;
            addCount(ingredientName, totalCount * weight / weightSum, 'skill');
        }
    };

    if (skillName === "Ingredient Magnet S (Plus)") {
        // `Plus` has a dedicated fixed-ingredient effect in `skillValue2`.
        // `skillValue` is not tied to a single ingredient icon in UI, so we
        // don't distribute it here to avoid over-counting recipe-specific rows.
        addCount(boxItem.iv.pokemon.ing1.name, result.skillValue2, 'skill');
    }
    else if (skillName.startsWith("Ingredient Magnet S") ||
        skillName.startsWith("Ingredient Draw S") ||
        skillName === "Cooking Assist S (Bulk Up)") {
        addDistributedSkillIngredients(result.skillValue);
    }

    return ret;
}

export function getDailyIngredientDetailMapWithStrengthParameter(
    boxItem: PokemonBoxItem,
    parameter: StrengthParameter,
    helpBonusCount: number = 0,
    periodHours: number = 24,
): Partial<Record<IngredientName, PokedayIngredientDailyDetail>> {
    const helpBonus = Math.max(0, Math.min(4, Math.floor(helpBonusCount))) as 0|1|2|3|4;
    const strength = new PokemonStrength(boxItem.iv, {
        ...parameter,
        period: periodHours,
        helpBonusCount: helpBonus,
    });
    const result = strength.calculate();
    const ret: Partial<Record<IngredientName, PokedayIngredientDailyDetail>> = {};
    const addCount = (ingredientName: IngredientName, count: number, type: 'base'|'skill') => {
        if (count <= 0) {
            return;
        }
        const current = ret[ingredientName] ?? {base: 0, skill: 0, total: 0};
        const next = {
            ...current,
            total: current.total + count,
        };
        next[type] = current[type] + count;
        ret[ingredientName] = next;
    };

    for (const ingredient of result.ingredients) {
        addCount(ingredient.name, ingredient.count, 'base');
    }

    const skillName = boxItem.iv.pokemon.skill === "Versatile" ?
        boxItem.iv.versatileSkill : boxItem.iv.pokemon.skill;
    const ingredientPool = getSkillIngredientPool(boxItem, skillName);
    const shouldUseEqualWeight = skillName.startsWith("Ingredient Magnet S") ||
        skillName === "Ingredient Draw S" ||
        skillName === "Ingredient Draw S (Hyper Cutter)";
    if (ingredientPool.length === 0) {
        return ret;
    }

    const weightMap: Partial<Record<IngredientName, number>> = {};
    let weightSum = 0;
    for (const ingredientName of ingredientPool) {
        const weight = shouldUseEqualWeight ? 1 :
            (result.ingredients.find(x => x.name === ingredientName)?.count ?? 0);
        weightMap[ingredientName] = weight;
        weightSum += weight;
    }
    if (weightSum <= 0) {
        for (const ingredientName of ingredientPool) {
            weightMap[ingredientName] = 1;
        }
        weightSum = ingredientPool.length;
    }

    const addDistributedSkillIngredients = (totalCount: number) => {
        if (totalCount <= 0) {
            return;
        }
        for (const ingredientName of ingredientPool) {
            const weight = weightMap[ingredientName] ?? 0;
            addCount(ingredientName, totalCount * weight / weightSum, 'skill');
        }
    };

    if (skillName === "Ingredient Magnet S (Plus)") {
        addCount(boxItem.iv.pokemon.ing1.name, result.skillValue2, 'skill');
    }
    else if (skillName.startsWith("Ingredient Magnet S") ||
        skillName.startsWith("Ingredient Draw S") ||
        skillName === "Cooking Assist S (Bulk Up)") {
        addDistributedSkillIngredients(result.skillValue);
    }

    return ret;
}

export function getIngredientBaselineDetailMap(
    parameter: StrengthParameter,
    baselinePokemonConfig: IngredientBaselinePokemonConfig = defaultIngredientBaselinePokemonConfig,
): Partial<Record<IngredientName, PokedayIngredientDailyDetail>> {
    const ret: Partial<Record<IngredientName, PokedayIngredientDailyDetail>> = {};
    const baselineSubSkills = buildIngredientBaselineSubSkills(baselinePokemonConfig);
    for (const ingredientName of IngredientNames) {
        const source = ingredientBaselineSources[ingredientName];
        if (source === undefined) {
            continue;
        }
        const iv = new PokemonIv({
            pokemonName: source.pokemonName,
            level: baselinePokemonConfig.level,
            skillLevel: 1,
            ingredient: source.ingredientType,
            nature: new Nature('Hardy'),
            subSkills: baselineSubSkills,
        });
        const detailMap = getDailyIngredientDetailMap(
            new PokemonBoxItem(iv),
            { parameter },
        );
        const value = detailMap[ingredientName];
        if (value !== undefined) {
            ret[ingredientName] = value;
        }
    }
    return ret;
}

export function getIngredientBaselineDetailMaps(
    parameter: StrengthParameter,
    ingredientNames: IngredientName[],
    baselinePokemonConfig: IngredientBaselinePokemonConfig = defaultIngredientBaselinePokemonConfig,
): IngredientBaselineDetailMaps {
    const ret: IngredientBaselineDetailMaps = {};
    const baselineSubSkills = buildIngredientBaselineSubSkills(baselinePokemonConfig);
    for (const ingredientName of ingredientNames) {
        const source = ingredientBaselineSources[ingredientName];
        if (source === undefined) {
            continue;
        }
        const iv = new PokemonIv({
            pokemonName: source.pokemonName,
            level: baselinePokemonConfig.level,
            skillLevel: 1,
            ingredient: source.ingredientType,
            nature: new Nature('Hardy'),
            subSkills: baselineSubSkills,
        });
        const detailMap = getDailyIngredientDetailMap(
            new PokemonBoxItem(iv),
            { parameter },
        );
        ret[ingredientName] = detailMap;
    }
    return ret;
}

export function getSkillIngredientPool(boxItem: PokemonBoxItem, skillName: string): IngredientName[] {
    if (skillName.startsWith("Ingredient Magnet S")) {
        return IngredientNames;
    }

    if (skillName === "Ingredient Draw S (Hyper Cutter)") {
        return hyperCutterIngredientPool;
    }

    // 食材セレクトSはポケモンごとの固定食材セットを使う（解放状況には依存しない）
    if (skillName === "Ingredient Draw S" ||
        skillName === "Ingredient Draw S (Super Luck)"
    ) {
        return getIngredientDrawIngredients(boxItem.iv.pokemon);
    }

    // 食材ゲット系やその他は既存ロジック（解放済み食材ベース）
    return boxItem.iv.getIngredients(true)
        .filter(x => !x.startsWith('unknown'));
}

