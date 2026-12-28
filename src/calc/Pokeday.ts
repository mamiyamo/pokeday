// 上流（nitoyon/pokesleep-tool）への依存は src/calc/upstream.ts 経由でのみ行う。
// 上流のリネーム・移動（StrengthParameter の分割、PokemonBoxItem の移動、
// IngredientType の PokemonIv への移動など）はアダプタで吸収する。
import {
    AlwaysTap,
    calculateBerryBurstStrength,
    getBerryBurstTeam,
    getEventBonus,
    getIngredientDrawIngredients,
    IngredientName,
    IngredientNames,
    IngredientType,
    Nature,
    PokemonBoxItem,
    PokemonIv,
    PokemonStrength,
    type PokemonType,
    createStrengthParameter,
    type BerryBurstTeam,
    type EnergyResult,
    noFavoriteFieldIndex,
    normalizeStrengthParameter,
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
    'event'|'fieldIndex'|'favoriteType'|'expertEffect'|'fieldBonus'|'isGoodCampTicketSet'|
    'isEnergyAlwaysFull'|'sleepScore'|'tapFrequencyAwake'|'tapFrequencyAsleep'>;

export type PokedayIngredientDailyDetail = {
    base: number;
    skill: number;
    total: number;
    /**
     * skill のうち、全食材（全20種）から均等にランダムで得られる分
     * （食材ゲットS系・ビルドアップの配分分）の内訳。計算には使わず、
     * 表示側でその分を食材ごとに並べず「❓×総数」にまとめるための
     * 区分。固定セットからの抽選（食材セレクトS系）は含まない。
     * プラスの追加分（skillValue2）のような固定分も含まない。
     */
    skillRandom?: number;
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
    // M 系2つは既定で ON（ユーザーの指定。2026-12-11）。
    // この既定は初期状態にだけ効き、画面で変更した値は
    // そのまま使われる（永続化はしない従来の扱い）。
    ingredientFinderM: true,
    ingredientFinderS: false,
    helpingSpeedM: true,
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
 *
 * `options.maxDaysPerPokemon` を渡すと、1匹の割り当て日数に
 * 上限を付けて解く（自動編成の「1匹の稼働上限」オプション用。
 * 上限内で集め切れないときは null）。省略時は従来どおり
 * 上限なしで、結果は完全に一致する。
 */
export function calculateMinimumWorkDaysDetail(
    requirements: number[],
    ratesByPokemon: number[][],
    options?: { maxDaysPerPokemon?: number },
): MinimumWorkDaysResult | null {
    const cap = options?.maxDaysPerPokemon;
    if (cap !== undefined && Number.isFinite(cap)) {
        return calculateMinimumWorkDaysDetailCapped(
            requirements,
            ratesByPokemon,
            cap,
        );
    }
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

/**
 * 1匹の割り当て日数に上限を付けたLP（自動編成のオプション用）。
 *
 * 頂点列挙に上限行を足すと組合せが大きく増えるため、
 * 「上限に張り付く部分集合を固定して、残りを上限なしLPで
 * 解く」方式で解く。最適解で上限に張り付いている集合を
 * 固定した部分問題の解が上限を超える場合は、その解と
 * 最適解の凸結合で上限に張り付くメンバーを増やした別の
 * 最適解が作れるため、部分集合を全て試せば最適解に届く。
 * 上限なし解が既に上限以下ならそのまま返す高速パス付き
 * （大半の評価はこちらで済む）。
 */
function calculateMinimumWorkDaysDetailCapped(
    requirements: number[],
    ratesByPokemon: number[][],
    cap: number,
): MinimumWorkDaysResult | null {
    const pokemonCount = ratesByPokemon.length;
    const ingredientCount = requirements.length;
    if (pokemonCount === 0 || ingredientCount === 0 || cap < 0) {
        return null;
    }
    const uncapped = calculateMinimumWorkDaysDetail(requirements, ratesByPokemon);
    if (uncapped === null) {
        // 上限なしでも集め切れないなら上限つきでも無理。
        return null;
    }
    if (uncapped.workDaysByPokemon.every((days) => days <= cap + LP_EPSILON)) {
        const workDaysByPokemon = uncapped.workDaysByPokemon.map((days) =>
            Math.min(cap, Math.max(0, days)),
        );
        return {
            totalDays: workDaysByPokemon.reduce((sum, days) => sum + days, 0),
            workDaysByPokemon,
        };
    }
    let best: MinimumWorkDaysResult | null = null;
    const subsetCount = 1 << pokemonCount;
    for (let mask = 1; mask < subsetCount; mask++) {
        const pinned: number[] = [];
        const free: number[] = [];
        for (let i = 0; i < pokemonCount; i++) {
            if ((mask & (1 << i)) !== 0) {
                pinned.push(i);
            } else {
                free.push(i);
            }
        }
        const remaining = requirements.map((requirement, j) => {
            let supplied = 0;
            for (const i of pinned) {
                supplied += cap * (ratesByPokemon[i][j] ?? 0);
            }
            return requirement - supplied;
        });
        let freeDays: number[];
        if (remaining.every((value) => value <= LP_EPSILON)) {
            freeDays = free.map(() => 0);
        } else if (free.length === 0) {
            continue;
        } else {
            const sub = calculateMinimumWorkDaysDetail(
                remaining.map((value) => Math.max(0, value)),
                free.map((i) => ratesByPokemon[i]),
            );
            if (
                sub === null ||
                sub.workDaysByPokemon.some((days) => days > cap + LP_EPSILON)
            ) {
                continue;
            }
            freeDays = sub.workDaysByPokemon;
        }
        const workDaysByPokemon = new Array<number>(pokemonCount).fill(0);
        for (const i of pinned) {
            workDaysByPokemon[i] = cap;
        }
        free.forEach((pokemonIndex, index) => {
            workDaysByPokemon[pokemonIndex] = Math.min(
                cap,
                Math.max(0, freeDays[index] ?? 0),
            );
        });
        const totalDays = workDaysByPokemon.reduce(
            (sum, days) => sum + days,
            0,
        );
        if (best === null || totalDays < best.totalDays - LP_EPSILON) {
            best = { totalDays, workDaysByPokemon };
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
 * 上流 Energy の1日の内訳（起きている時間・寝ている時間）。
 * 上流では睡眠スコアから睡眠時間（分）= スコア × 510 / 100 が決まり、
 * 起床から就寝まで（1440 − 睡眠時間）が起きている時間になる。
 * Pokeday では睡眠スコアは100固定なので、起きている時間 15.5時間・
 * 寝ている時間 8.5時間になる。
 */
export type AwakeAsleepWindow = {
    awakeHours: number;
    asleepHours: number;
};

export function getAwakeAsleepWindow(
    parameter: Pick<StrengthParameter, 'sleepScore'>,
): AwakeAsleepWindow {
    const sleepMinutes = (parameter.sleepScore * 510) / 100;
    return {
        awakeHours: (1440 - sleepMinutes) / 60,
        asleepHours: sleepMinutes / 60,
    };
}

/**
 * 起きている時間帯だけの1日供給量（詳細マップ）。
 * 上流の HelpCount は period（時間）を渡すと、その時間ぶんだけを
 * 起床からの経過として計算する。period = 起きている時間にすると
 * 就寝前の窓だけが計算され、タップ頻度（起きている間）もそのまま
 * 効く。寝ている時間帯の供給量は「24時間の供給量 − これ」で得る
 * （睡眠中の計算は起きている間のシミュレーション状態を引き継ぐため、
 * 差し引きが最も整合する）。
 */
export function getDailyIngredientAwakeDetailMap(
    boxItem: PokemonBoxItem,
    parameter: StrengthParameter,
    helpBonusCount: number = 0,
): Partial<Record<IngredientName, PokedayIngredientDailyDetail>> {
    const { awakeHours } = getAwakeAsleepWindow(parameter);
    return getDailyIngredientDetailMapWithStrengthParameter(
        boxItem,
        parameter,
        helpBonusCount,
        awakeHours,
    );
}

export type TeamWorkHoursResult = {
    /**
     * チーム合計の稼働日数（メンバー全員の時間の合計 ÷ 24時間）。
     * 24時間では集め切れない食材があるときは null。
     */
    totalDays: number | null;
    /**
     * メンバーごとの必要時間（時間。入力と同じ並び）。
     * 既定（上限あり）では 0〜24。上限なしモードでは24を
     * 超えることがある。
     */
    hoursByPokemon: number[];
    /** チーム全体の不足（食材順。集め切れる食材は 0）。 */
    shortfallByIngredient: number[];
    /**
     * メンバーごとの不足（食材順）。チームに不足がある食材について、
     * チームの不足を「LP の割り当て − 24時間で集めた量」のギャップに
     * 比例して配分したもの（合計はチームの不足と一致する）。
     * チームとして集め切れる食材については 0（他のメンバーの
     * 多めの収穫でまかなえている分は不足として数えない）。
     */
    memberShortfallByIngredient: number[][];
};

const HOURS_EPSILON = 1e-6;

/**
 * 自分のチームの「必要時間」を計算する新しいモデル。
 *
 * 考え方（ユーザーの指定）:
 * - ポケモンは起きている時間と寝ている時間で集める速さが違う
 *   （タップ頻度が違うため）。まず起きている時間を入れて計算し、
 *   足りなければ寝ている時間も入れる。
 * - 1匹の時間は24時間（1日）が上限。24時間でも割り当てを
 *   集め切れない分は「不足」になる。
 *
 * 手順:
 * 1. 割り当て: 従来の LP（calculateMinimumWorkDaysDetail）を
 *    1日供給量（起きている時間帯＋寝ている時間帯）に対して解き、
 *    メンバーごとの担当量（食材ごと）を決める。
 * 2. 時間への変換: メンバーごとに、担当量を「起きている時間帯の
 *    レート（個/時）→ 寝ている時間帯のレート」の順で集めるのに
 *    かかる時間を求める（食材は並行して集まるので、最も遅い
 *    食材に合わせる）。24時間で打ち切る。
 * 3. 再配分: 上限に達したメンバーの不足を、まだ24時間に
 *    達していないメンバーが肩代わりできる場合は肩代わりする
 *    （LP の割り当てが偏っていても、チームとして集め切れるなら
 *    集め切れる扱いにする）。決定的（不足が最大の食材→
 *    追加時間が最小のメンバーの順に処理）。
 * 4. 合計稼働日数 = 全員の時間の合計 ÷ 24。不足が残る場合は
 *    totalDays = null（効率も出さない）。
 *
 * 供給量は「時間帯ごとの合計」（個）で受け取る。レートは
 * 合計 ÷ 時間帯の長さ（時間）で求める線形近似で、上流の
 * タップシミュレーションの結果（時間帯ごとの合計）とは
 * 24時間・起きている時間帯の境界では一致する。
 *
 * 上限なしモード（options.uncapped）:
 * 見出し計算のフォールバック専用。1匹の時間に上限を付けず、
 * 「起きている時間帯→寝ている時間帯」の1日のパターンを
 * 日をまたいでそのまま繰り返す（24時間を超えた分は翌日
 * として、再び起きている時間帯から埋まる）。足りない分が
 * 全部起きている時間帯の効率で計算されるのでも、両時間帯の
 * 平均レートで計算されるのでもなく、あくまで「起きている
 * 時間帯から先に埋める」方式の繰り返し。元気維持枠の
 * 上限なしLP（1日供給量の合算レートで解く）とは方式が
 * 異なるため、そちらのシナリオ日数とは一致しない場合が
 * ある。自動選択の評価は従来どおり上限ありで使う（この
 * オプションは渡さない）。
 */
export function calculateTeamWorkHours(
    requirements: number[],
    awakeSupplyByPokemon: number[][],
    asleepSupplyByPokemon: number[][],
    awakeHours: number,
    asleepHours: number,
    options?: { uncapped?: boolean },
): TeamWorkHoursResult | null {
    const uncapped = options?.uncapped === true;
    const pokemonCount = awakeSupplyByPokemon.length;
    const ingredientCount = requirements.length;
    if (pokemonCount === 0 || ingredientCount === 0) {
        return null;
    }
    const dayHours = awakeHours + asleepHours;
    // 1日ぶんの供給量（LP の割り当て用）。
    const dailyRates = awakeSupplyByPokemon.map((awakeRow, index) =>
        awakeRow.map(
            (value, j) => value + (asleepSupplyByPokemon[index]?.[j] ?? 0),
        ),
    );
    const awakeRatePerHour = awakeSupplyByPokemon.map((row) =>
        row.map((value) => (awakeHours > 0 ? value / awakeHours : 0)),
    );
    const asleepRatePerHour = asleepSupplyByPokemon.map((row) =>
        row.map((value) => (asleepHours > 0 ? value / asleepHours : 0)),
    );
    // 時間 t まで働いたときに集まる量（起きている時間帯→寝ている時間帯）。
    // 上限なしモードでは、1日のパターンを繰り返す：満了した
    // 日数ぶんは1日供給量そのままで、残りの時間はその日の
    // 起きている時間帯から先に埋まる。
    const deliveredAt = (
        pokemonIndex: number,
        ingredientIndex: number,
        hours: number,
    ): number => {
        const rateAwake = awakeRatePerHour[pokemonIndex][ingredientIndex];
        const rateAsleep = asleepRatePerHour[pokemonIndex][ingredientIndex];
        if (!uncapped) {
            return (
                rateAwake * Math.min(hours, awakeHours) +
                rateAsleep * Math.max(0, hours - awakeHours)
            );
        }
        if (dayHours <= 0) {
            return 0;
        }
        const fullDays = Math.floor(hours / dayHours);
        const rest = hours - fullDays * dayHours;
        return (
            fullDays * (dailyRates[pokemonIndex][ingredientIndex] ?? 0) +
            rateAwake * Math.min(rest, awakeHours) +
            rateAsleep * Math.max(0, rest - awakeHours)
        );
    };
    // 1日の中で量 amount を集めるのにかかる時間（起きている
    // 時間帯から使う）。amount は1日供給量以下を想定する。
    const timeToGatherWithinDay = (
        pokemonIndex: number,
        ingredientIndex: number,
        amount: number,
    ): number => {
        const rateAwake = awakeRatePerHour[pokemonIndex][ingredientIndex];
        const rateAsleep = asleepRatePerHour[pokemonIndex][ingredientIndex];
        const awakeCapacity = rateAwake * awakeHours;
        if (amount <= awakeCapacity) {
            return rateAwake > 0 ? amount / rateAwake : Number.POSITIVE_INFINITY;
        }
        if (rateAsleep > 0) {
            return awakeHours + (amount - awakeCapacity) / rateAsleep;
        }
        return Number.POSITIVE_INFINITY;
    };
    // 量 amount を集めるのにかかる時間（起きている時間帯から使う）。
    // 上限なしモードでは、満了する日数ぶんは日数 × 24時間で
    // 数え、端数はその日の中で起きている時間帯から集める。
    const timeToGather = (
        pokemonIndex: number,
        ingredientIndex: number,
        amount: number,
    ): number => {
        if (amount <= 0) {
            return 0;
        }
        if (!uncapped) {
            return timeToGatherWithinDay(pokemonIndex, ingredientIndex, amount);
        }
        const daily = dailyRates[pokemonIndex][ingredientIndex] ?? 0;
        if (daily <= 0 || dayHours <= 0) {
            return Number.POSITIVE_INFINITY;
        }
        let fullDays = Math.floor(amount / daily);
        let rest = amount - fullDays * daily;
        // 浮動小数の誤差で端数が日数側へずれた場合の補正。
        if (rest >= daily) {
            fullDays += 1;
            rest -= daily;
        }
        if (rest <= 0) {
            return fullDays * dayHours;
        }
        const withinDay = timeToGatherWithinDay(
            pokemonIndex,
            ingredientIndex,
            rest,
        );
        if (!Number.isFinite(withinDay)) {
            return Number.POSITIVE_INFINITY;
        }
        return fullDays * dayHours + withinDay;
    };
    // 現在の時間から追加で extra 個を集めるのにかかる追加時間。
    const extraTimeToGather = (
        pokemonIndex: number,
        ingredientIndex: number,
        extra: number,
        currentHours: number,
    ): number => {
        if (extra <= 0) {
            return 0;
        }
        if (uncapped) {
            // deliveredAt と timeToGather は単調な逆関数の関係に
            // あるため、目標量までの時間との差で求める。
            const target = timeToGather(
                pokemonIndex,
                ingredientIndex,
                deliveredAt(pokemonIndex, ingredientIndex, currentHours) + extra,
            );
            return Number.isFinite(target)
                ? target - currentHours
                : Number.POSITIVE_INFINITY;
        }
        const rateAwake = awakeRatePerHour[pokemonIndex][ingredientIndex];
        const rateAsleep = asleepRatePerHour[pokemonIndex][ingredientIndex];
        let remaining = extra;
        let elapsed = 0;
        if (currentHours < awakeHours) {
            const canGather = rateAwake * (awakeHours - currentHours);
            if (remaining <= canGather) {
                return rateAwake > 0 ? remaining / rateAwake : Number.POSITIVE_INFINITY;
            }
            remaining -= canGather;
            elapsed = awakeHours - currentHours;
        }
        if (rateAsleep <= 0) {
            return Number.POSITIVE_INFINITY;
        }
        return elapsed + remaining / rateAsleep;
    };

    const zeroMatrix = (): number[][] =>
        Array.from({ length: pokemonCount }, () =>
            new Array<number>(ingredientCount).fill(0),
        );

    const lp = calculateMinimumWorkDaysDetail(requirements, dailyRates);
    if (lp === null) {
        // 必要食材のどれかをチームの誰も持って来られない。
        // 全員が24時間働いても届かない分がチームの不足になる。
        const shortfallByIngredient = requirements.map((requirement, j) => {
            let capacity = 0;
            for (let i = 0; i < pokemonCount; i++) {
                capacity += dailyRates[i][j];
            }
            return Math.max(0, requirement - capacity);
        });
        const hoursByPokemon = dailyRates.map((row) =>
            requirements.some(
                (requirement, j) => requirement > 0 && row[j] > 0,
            )
                ? dayHours
                : 0,
        );
        return {
            totalDays: null,
            hoursByPokemon,
            shortfallByIngredient,
            memberShortfallByIngredient: zeroMatrix(),
        };
    }

    // 1匹の時間の上限（上限なしモードでは付けない）。
    const capHours = uncapped ? Number.POSITIVE_INFINITY : dayHours;
    // LP の割り当て量（メンバー×食材）。
    const assigned = lp.workDaysByPokemon.map((days, index) =>
        dailyRates[index].map((rate) => rate * days),
    );
    // 割り当てを時間に変換する（上限ありでは24時間で打ち切り）。
    const hoursByPokemon = assigned.map((row, index) => {
        let hours = 0;
        row.forEach((amount, j) => {
            hours = Math.max(hours, timeToGather(index, j, amount));
        });
        return Math.min(capHours, hours);
    });
    const deliveredRows = (): number[][] =>
        hoursByPokemon.map((hours, index) =>
            requirements.map((_, j) => deliveredAt(index, j, hours)),
        );
    let delivered = deliveredRows();
    const teamShortfall = (): number[] =>
        requirements.map((requirement, j) => {
            let total = 0;
            for (let i = 0; i < pokemonCount; i++) {
                total += delivered[i][j];
            }
            return Math.max(0, requirement - total);
        });

    // 再配分：不足している食材を、まだ時間に余裕のあるメンバーが
    // 肩代わりする。1回ごとに、不足が大きい食材から順に、
    // 肩代わりできるメンバーがいる食材を1つ処理する。
    // （不足最大の食材が誰にも肩代わりできない場合でも、
    // 別の食材の不足は解消できることがあるため、そこで止めない。）
    for (let round = 0; round < 64; round++) {
        const shortfall = teamShortfall();
        const targets = shortfall
            .map((amount, j) => ({ amount, j }))
            .filter(({ amount }) => amount > HOURS_EPSILON)
            .sort((a, b) => b.amount - a.amount || a.j - b.j);
        if (targets.length === 0) {
            break;
        }
        let extended = false;
        for (const { amount: targetAmount, j: target } of targets) {
            let bestMember = -1;
            let bestDelta = Number.POSITIVE_INFINITY;
            for (let i = 0; i < pokemonCount; i++) {
                if (hoursByPokemon[i] >= capHours - HOURS_EPSILON) {
                    continue;
                }
                const delta = extraTimeToGather(
                    i,
                    target,
                    targetAmount,
                    hoursByPokemon[i],
                );
                if (delta < bestDelta) {
                    bestDelta = delta;
                    bestMember = i;
                }
            }
            if (bestMember === -1 || !Number.isFinite(bestDelta)) {
                continue;
            }
            hoursByPokemon[bestMember] = Math.min(
                capHours,
                hoursByPokemon[bestMember] + bestDelta,
            );
            extended = true;
            break;
        }
        if (!extended) {
            break;
        }
        delivered = deliveredRows();
    }

    const shortfallByIngredient = teamShortfall();
    const feasible = shortfallByIngredient.every(
        (amount) => amount <= HOURS_EPSILON,
    );
    // メンバーごとの不足は、チームの不足を「割り当て − 実績」の
    // 過不足（ギャップ）に比例して配分する。LP の割り当てが24時間を
    // 大きく超えるメンバー（例：1匹で何日分も割り当てられる場合）
    // でも、表示される不足はチームの不足の範囲に収まる。
    const memberShortfallByIngredient = assigned.map((row, index) =>
        row.map((amount, j) => {
            if (shortfallByIngredient[j] <= HOURS_EPSILON) {
                return 0;
            }
            let gapTotal = 0;
            for (let i = 0; i < pokemonCount; i++) {
                gapTotal += Math.max(0, assigned[i][j] - delivered[i][j]);
            }
            if (gapTotal <= HOURS_EPSILON) {
                return 0;
            }
            const gap = Math.max(0, amount - delivered[index][j]);
            return (shortfallByIngredient[j] * gap) / gapTotal;
        }),
    );
    const totalHours = hoursByPokemon.reduce((sum, hours) => sum + hours, 0);
    return {
        totalDays: feasible ? totalHours / dayHours : null,
        hoursByPokemon,
        shortfallByIngredient,
        memberShortfallByIngredient,
    };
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

/**
 * pokeday 内部の「おてつだいボーナス人数」（自分を含む合計、上限5）を、
 * 上流 StrengthParameter.helpBonusCount（自分以外の所持者数、上限4）へ
 * 変換する。上流の単体計算は所持者本人の分を内部で +1 するため、
 * 合計人数をそのまま渡すと所持者本人が二重に数えられる。
 * 本家仕様では5人全員分まで重複し（25%短縮）、上限は
 * おてぼ＋おてつだいスピードS・Mの合計短縮率35%（上流計算側で適用）。
 */
export function toUpstreamHelpBonusCount(
    boxItem: PokemonBoxItem,
    totalHelpBonusCount: number,
): 0|1|2|3|4 {
    const self = boxItem.iv.hasHelpingBonusInActiveSubSkills ? 1 : 0;
    return Math.max(0, Math.min(4, Math.floor(totalHelpBonusCount) - self)) as 0|1|2|3|4;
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
    /** 上流の定義どおり「自分以外の」おてつだいボーナス所持者数（0〜4）。 */
    helpBonusCount: number;
    baseParameter?: Partial<Pick<StrengthParameter,
        'event'|'fieldIndex'|'favoriteType'|'expertEffect'|'fieldBonus'|'isGoodCampTicketSet'|
        'isEnergyAlwaysFull'|'sleepScore'|'tapFrequencyAwake'|'tapFrequencyAsleep'>>;
}): StrengthParameter {
    const helpBonus = Math.max(0, Math.min(4, Math.floor(helpBonusCount))) as 0|1|2|3|4;
    // normalizeStrengthParameter: イベントで好きなきのみが固定される
    // 場合に favoriteType を固定値へ寄せる（上流の UI 層が計算前に
    // 行っている正規化。計算エンジン側は favoriteType が正規化済み
    // である前提で動くため、ここで通さないとイベント設定が
    // きのみエナジーに届かない）。引数を書き換える関数だが、
    // ここでは生成直後の新規オブジェクトにだけ適用する。
    return normalizeStrengthParameter(createStrengthParameter({
        period: 24,
        isEnergyAlwaysFull: baseParameter?.isEnergyAlwaysFull ?? true,
        tapFrequencyAwake: baseParameter?.tapFrequencyAwake ?? AlwaysTap,
        tapFrequencyAsleep: baseParameter?.tapFrequencyAsleep ?? AlwaysTap,
        sleepScore: baseParameter?.sleepScore ?? 100,
        event: baseParameter?.event ?? 'none',
        fieldIndex: baseParameter?.fieldIndex ?? noFavoriteFieldIndex,
        favoriteType: baseParameter?.favoriteType ?? ['normal', 'fire', 'water'],
        expertEffect: baseParameter?.expertEffect ?? 'berry',
        // フィールドボーナスは上流 PokemonStrength では きのみ・スキル
        // エナジーへの乗算にのみ効く（個数・回数には効かない）。
        // 未指定時は上流の既定 0 のまま（呼び出し側が渡す）。
        fieldBonus: baseParameter?.fieldBonus ?? 0,
        isGoodCampTicketSet: baseParameter?.isGoodCampTicketSet ?? false,
        helpBonusCount: helpBonus,
    }));
}

/**
 * アプリ（ステップ1設定）から helpParameter を作るときの入力。
 * ステップ1でユーザーが決める項目をすべて必須にし、追加・変更時に
 * 渡し漏れが型エラーになるようにするための型。計算層の
 * {@link createPokedayHelpParameterWith} は部分指定（既定あり）を
 * 許すが、アプリ側の構築は必ずこちらを通すこと。
 */
export type PokedayHelpParameterSettings = {
    /** イベント名（上流 events の name、なしは "none"）。 */
    event: StrengthParameter['event'];
    /** フィールド（島）の index。 */
    fieldIndex: StrengthParameter['fieldIndex'];
    /** 好きなきのみのタイプ（ワカクサ本島・EX で意味を持つ）。 */
    favoriteType: StrengthParameter['favoriteType'];
    /** EX フィールドの効果。 */
    expertEffect: StrengthParameter['expertEffect'];
    /** フィールドボーナス（%）。 */
    fieldBonus: StrengthParameter['fieldBonus'];
    /** 起きている間のタップ頻度。 */
    tapFrequencyAwake: StrengthParameter['tapFrequencyAwake'];
    /** 寝ている間のタップ頻度。 */
    tapFrequencyAsleep: StrengthParameter['tapFrequencyAsleep'];
    /** グッドキャンプチケットを使うか。 */
    isGoodCampTicketSet: StrengthParameter['isGoodCampTicketSet'];
    /** 元気は常時満タンか。 */
    isEnergyAlwaysFull: StrengthParameter['isEnergyAlwaysFull'];
};

/**
 * ステップ1設定（全項目必須）から helpParameter を構築する、
 * アプリ側の単一の経路。sleepScore は pokeday の前提として
 * 内部で常に 100 に固定する（settings.ts のコメント参照）。
 */
export function createPokedayHelpParameterFromSettings(
    settings: PokedayHelpParameterSettings,
    helpBonusCount: number,
): StrengthParameter {
    return createPokedayHelpParameterWith({
        helpBonusCount,
        baseParameter: { ...settings, sleepScore: 100 },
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

/** 上流 PokemonStrength.calculate() の結果型。 */
type StrengthCalculateResult = ReturnType<
    InstanceType<typeof PokemonStrength>["calculate"]
>;

/**
 * 上流の計算結果から食材の詳細マップ（base / skill / total）を
 * 作る共通処理。getDailyIngredientDetailMap と
 * getDailyIngredientDetailMapWithStrengthParameter で共有する
 * （配分の規則はこの関数が唯一の定義）。
 */
function buildIngredientDetailMap(
    boxItem: PokemonBoxItem,
    result: StrengthCalculateResult,
): Partial<Record<IngredientName, PokedayIngredientDailyDetail>> {
    const ret: Partial<Record<IngredientName, PokedayIngredientDailyDetail>> = {};
    const addCount = (
        ingredientName: IngredientName,
        count: number,
        type: 'base'|'skill',
        fromAllRandom = false,
    ) => {
        if (count <= 0) {
            return;
        }
        const current = ret[ingredientName] ?? {base: 0, skill: 0, total: 0};
        const next = {
            ...current,
            total: current.total + count,
        };
        next[type] = current[type] + count;
        if (type === 'skill' && fromAllRandom) {
            next.skillRandom = (current.skillRandom ?? 0) + count;
        }
        ret[ingredientName] = next;
    };

    for (const ingredient of result.ingredients) {
        addCount(ingredient.name, ingredient.count, 'base');
    }

    const skillName = boxItem.iv.pokemon.skill === "Versatile" ?
        boxItem.iv.versatileSkill : boxItem.iv.pokemon.skill;
    const ingredientPool = getSkillIngredientPool(boxItem, skillName);
    // セレクト系（通常・きょううん・かいりきバサミ）は固定セット内を均等に引く
    // （上流のチームシミュレーション IngredientDraw と同じ。2026-12-05 きょううんも均等に修正）。
    const shouldUseEqualWeight = skillName.startsWith("Ingredient Magnet S") ||
        skillName.startsWith("Ingredient Draw S") ||
        skillName === "Cooking Assist S (Bulk Up)";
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

    // 全食材（全20種）から均等にランダムで引くスキルかどうか。
    // getSkillIngredientPool が全種を返すスキルと一致する。表示側で
    // その分を「❓×総数」にまとめるための区分に使う（計算は不変）。
    // 固定セットからの抽選（食材セレクトS系）は対象外。
    const isAllRandomSkill = skillName.startsWith("Ingredient Magnet S") ||
        skillName === "Cooking Assist S (Bulk Up)";

    const addDistributedSkillIngredients = (totalCount: number) => {
        if (totalCount <= 0) {
            return;
        }
        for (const ingredientName of ingredientPool) {
            const weight = weightMap[ingredientName] ?? 0;
            addCount(
                ingredientName,
                totalCount * weight / weightSum,
                'skill',
                isAllRandomSkill,
            );
        }
    };

    if (skillName === "Ingredient Magnet S (Plus)") {
        // 本体は食材ゲットSと同じく、総量を全種へ均等に配分する。
        // 追加分は `skillValue2` で、1枠目の食材に計上する（条件は「いる前提」）。
        // 追加分は固定分なので skillRandom には入れない。
        addDistributedSkillIngredients(result.skillValue);
        addCount(boxItem.iv.pokemon.ing1.name, result.skillValue2, 'skill');
    }
    else if (skillName.startsWith("Ingredient Magnet S") ||
        skillName.startsWith("Ingredient Draw S") ||
        skillName === "Cooking Assist S (Bulk Up)") {
        addDistributedSkillIngredients(result.skillValue);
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
        helpBonusCount: toUpstreamHelpBonusCount(boxItem, helpBonusCount),
        baseParameter: options?.parameter,
    }));
    const result = strength.calculate();
    return buildIngredientDetailMap(boxItem, result);
}

export function getDailyIngredientDetailMapWithStrengthParameter(
    boxItem: PokemonBoxItem,
    parameter: StrengthParameter,
    helpBonusCount: number = 0,
    periodHours: number = 24,
): Partial<Record<IngredientName, PokedayIngredientDailyDetail>> {
    const helpBonus = toUpstreamHelpBonusCount(boxItem, helpBonusCount);
    const strength = new PokemonStrength(boxItem.iv, {
        ...parameter,
        period: periodHours,
        helpBonusCount: helpBonus,
    });
    const result = strength.calculate();
    return buildIngredientDetailMap(boxItem, result);
}

/**
 * チーム文脈スキル（おてつだいサポートS・おてつだいブースト）の
 * ボーナス計算に使う、メンバー1匹の1日あたりの基礎値。
 * getDailyIngredientDetailMapWithStrengthParameter と同じ
 * パラメータ基準（24時間・おてつだいボーナス人数つき）で計算する。
 */
export type PokedayMemberSkillStats = {
    /**
     * 1日の通常おてつだい回数（つまみ食いを除く）。
     * 上流のチームシミュレーションで追加おてつだいが引く
     * extraBagUsage は「通常おてつだい1回」の結果分布なので、
     * 1回あたりの食材期待値の分母にはこちらを使う
     * （つまみ食いはきのみ専用で食材を出さない）。
     */
    helpCount: number;
    /** 1日のスキル発動回数（期待値）。 */
    skillCount: number;
    /** 1日のきのみエナジー（上流の berryTotalStrength そのまま）。 */
    berryStrength: number;
    /**
     * 1日のスキルエナジー（参考エナジー用に調整済み）。
     * 上流の skillStrength + skillStrength2 から、料理エナジー側や
     * 食材・チーム文脈ボーナス側で数える分を除いたもの。
     * 除外の定義は {@link referenceSkillEnergy} を参照。
     */
    skillEnergy: number;
};

/**
 * 参考エナジー（きのみ＋スキル）に数えるスキルエナジー。
 * 上流の skillStrength / skillStrength2 には「食材のエナジー換算値」が
 * 含まれるため、そのまま使うと料理の最終エナジーと二重計上になる。
 * 次の定義で統一する（本人分の按分・スキルコピーの発動1回あたり
 * 単価の両方に適用する）：
 *
 * - 食材・鍋側に価値があるスキルはスキル分を 0 にする：
 *   食材ゲットS系統（通常・プラス・プレゼント）、食材セレクトS系統
 *   （通常・きょううん・かいりきバサミ）、ビルドアップ、
 *   料理パワーアップS（通常・マイナス）、料理アドバンスS
 *   （マジカルフレイム）。これらが生み出す価値は食材そのもの・
 *   鍋の拡張であり、食材供給量・料理エナジー側で数える。
 *   なおマジカルフレイムのエナジーチャージM分は、上流の単体計算で
 *   skillStrength2 = 0 とされているため、上流に従い 0 になる。
 * - おてつだいサポートS・おてつだいブーストは 0 にする：付与
 *   おてつだいの価値はチーム文脈ボーナス（食材＋きのみエナジー）
 *   で別に数えるため（上流の skillStrength は付与分の概算換算で、
 *   そのまま本人分に入れると二重計上になる）。
 * - げんきエールS（ヒールパルス）は skillStrength2 だけを除く：
 *   skillStrength2 は付与おてつだいの換算値で食材分も混ざるため。
 *   pokeday ではヒールパルスの付与おてつだいはモデル化しない
 *   方針で統一する（skillStrength は上流でも 0）。
 * - 残りは上流の値どおり：エナジーチャージ系（Charge Strength
 *   S/M・ランダム・たくわえる・あくむ）、きのみバースト系統、
 *   きのみゾーン（サイコブレイク）、ゆめのかけらゲットS
 *   （はどう）の skillStrength2、エナジーサポートS
 *   （げっこうよく）の skillStrength2 など。げんき回復系
 *   （Charge Energy S 等）や ゆめのかけらゲットS 本体は
 *   上流で元々 0 なので自動的に 0 になる。
 * - ランダム系（ゆびをふる・ゆめのかけらゲットS（ランダム））は
 *   ユーザーの判断で 0 とする（上流でも元々 0 だが、判断を明示
 *   するためここで弾く）。オールマイティー（へんげんじざい）で
 *   この2つをセットした場合も同じく 0（セット先に透過しない）。
 */
export function referenceSkillEnergy(
    skillName: string,
    skillStrength: number,
    skillStrength2: number,
): number {
    if (skillName.startsWith("Ingredient Magnet S") ||
        skillName.startsWith("Ingredient Draw S") ||
        skillName === "Cooking Assist S (Bulk Up)" ||
        skillName.startsWith("Cooking Power-Up S") ||
        skillName.startsWith("Cooking Advance S") ||
        skillName === "Extra Helpful S" ||
        skillName === "Helper Boost" ||
        skillName === "Skillful Help S" ||
        skillName === "Metronome" ||
        skillName === "Dream Shard Magnet S (Random)") {
        return 0;
    }
    if (skillName === "Energizing Cheer S (Heal Pulse)") {
        return skillStrength;
    }
    return skillStrength + skillStrength2;
}

/** メインスキル名の解決（へんげんじざいはセット先スキルを見る。供給量計算と同じ）。 */
function resolveStrengthSkillName(boxItem: PokemonBoxItem): string {
    return boxItem.iv.pokemon.skill === "Versatile" ?
        boxItem.iv.versatileSkill : boxItem.iv.pokemon.skill;
}

/**
 * メンバー1匹の {@link PokedayMemberSkillStats} を返す。
 * 追加おてつだいのボーナスはこの値と24時間供給量（base）だけから
 * 一方向に計算し、計算した稼働時間は入力に使わない（反復しない）。
 */
export function getMemberSkillStats(
    boxItem: PokemonBoxItem,
    parameter: StrengthParameter,
    helpBonusCount: number = 0,
): PokedayMemberSkillStats {
    const helpBonus = toUpstreamHelpBonusCount(boxItem, helpBonusCount);
    const strength = new PokemonStrength(boxItem.iv, {
        ...parameter,
        period: 24,
        helpBonusCount: helpBonus,
    });
    const result = strength.calculate();
    return {
        helpCount: result.total.normal,
        skillCount: result.skillCount,
        berryStrength: result.berryTotalStrength,
        skillEnergy: referenceSkillEnergy(
            resolveStrengthSkillName(boxItem),
            result.skillStrength,
            result.skillStrength2,
        ),
    };
}

/**
 * きのみバースト系スキル（仲間のきのみを集めるスキル）かどうか。
 * 上流 calculateBerryBurstStrength で評価されるスキル群：
 * きのみバースト本体・ばけのかわ・りゅうせいぐん（ラティオス）と、
 * げんきオールS（つきのひかり）のきのみ分（ラティアス／クレセリア系）。
 * これらのスキルエナジーは全額がバースト由来（発動1回分の
 * バースト値 × 発動回数。ばけのかわの大成功分もバースト値に
 * 比例する）ため、1回分の内訳が分かれば評価の差し替えが
 * 全額に比例して効く。
 */
export const berryBurstFamilySkillNames: ReadonlySet<string> = new Set([
    "Berry Burst",
    "Berry Burst (Disguise)",
    "Berry Burst (Draco Meteor)",
    "Energy for Everyone S (Lunar Blessing)",
]);

/** 解決したメインスキル名がきのみバースト系かどうか。 */
export function isBerryBurstFamilySkill(skillName: string): boolean {
    return berryBurstFamilySkillNames.has(skillName);
}

/**
 * きのみバースト系の発動1回分の内訳（上流の自動編成チームでの
 * 評価）。自分の分は変えず、仲間分の単価だけを差し替えるための
 * 材料：自分の分の合計・仲間1匹あたりの個数・全体の合計。
 * バースト系でないポケモンと、1回分が 0 のときは null。
 *
 * スキルレベルは上流 PokemonStrength.getSkillLevel（イベント・
 * EX のレベル補正込み）を使い、上流 calculate 内の評価と
 * 完全に同じ条件で内訳を取る。
 */
export type BerryBurstBreakdown = {
    /** 自分の分のエナジー（発動1回分）。 */
    selfTotal: number;
    /** 仲間1匹あたりに集めるきのみの個数（4匹とも同じ）。 */
    othersCount: number;
    /** 発動1回分の合計（自分の分＋仲間4匹分）。 */
    total: number;
    /** 自分のきのみの個数（発動1回分。表示用）。 */
    selfBerryCount: number;
    /** 集めるきのみの合計個数（発動1回分。自分分＋仲間4匹分。表示用）。 */
    totalBerryCount: number;
};

export function getBerryBurstBreakdown(
    boxItem: PokemonBoxItem,
    parameter: StrengthParameter,
): BerryBurstBreakdown | null {
    if (!isBerryBurstFamilySkill(resolveStrengthSkillName(boxItem))) {
        return null;
    }
    const strength = new PokemonStrength(boxItem.iv, {
        ...parameter,
        period: 24,
    });
    const iv = strength.pokemonIv;
    const bonus = getEventBonus(
        parameter.event,
        parameter.customEventBonus,
    ).berryBurst;
    const result = calculateBerryBurstStrength(
        iv,
        getBerryBurstTeam(iv, parameter),
        parameter,
        bonus,
        strength.getSkillLevel(),
    );
    if (result.total <= 0) {
        return null;
    }
    return {
        selfTotal: result.members[0]?.total ?? 0,
        othersCount: result.members[1]?.count ?? 0,
        total: result.total,
        selfBerryCount: result.members[0]?.count ?? 0,
        totalBerryCount: result.members.reduce(
            (sum, member) => sum + member.count,
            0,
        ),
    };
}

/**
 * そのポケモンのきのみ1個あたりのエナジー（24時間・渡された
 * パラメータ。好きなきのみ2倍・フィールドボーナス込みの実単価）。
 * {@link getSneakySnackingEnergy} と同じ逆算（混在モデルの
 * berryStrength を、きのみになった回数ぶんの個数で割る）。
 * 元気の前提やおてつだい回数が変わっても単価は変わらない
 * （分子・分母が同じ比率で伸びる）ため、文脈ごとに取り直す
 * 必要はない。きのみを集めないポケモンは 0。
 */
export function getBerryUnitPrice(
    boxItem: PokemonBoxItem,
    parameter: StrengthParameter,
): number {
    const result = new PokemonStrength(boxItem.iv, {
        ...parameter,
        period: 24,
    }).calculate();
    const denominator =
        result.berryCountPerNormalHelp * result.berryNormalHelpCount +
        result.berryCountPerSneakySnacking * result.total.sneakySnacking;
    return denominator > 0 ? result.berryTotalStrength / denominator : 0;
}

/** きのみの表示情報（合計表のきのみ欄用）。 */
export type BerryDisplayInfo = {
    /** きのみのタイプ（そのポケモンのタイプと同じ）。 */
    type: PokemonType;
    /**
     * おてつだい1回あたりのきのみ個数（上流 calculate() の
     * berryCountPerNormalHelp）。きのみとくい・オールとくいは
     * 基本2個、それ以外は基本1個で、きのみの数Sで +1 される。
     */
    countPerHelp: number;
    /**
     * 好物倍率（上流 PokemonStrength.berryStrengthBonus）：
     * 好物でなければ 1、好物なら 2、EXフィールドの好物効果
     * （expertEffect = "berry"）が効く好物なら 2.4。
     */
    strengthBonus: number;
    /** そのフィールド設定で好物かどうか（上流 isFavoriteBerry）。 */
    isFavorite: boolean;
};

/**
 * きのみの表示情報を返す。好物判定・倍率は渡されたパラメータ
 * （フィールド設定＝島・好きなきのみ・EX効果と、イベントの
 * 好きなきのみ固定を含む）に従う。個数は元気の前提に依らない
 * ため、文脈ごとに取り直す必要はない。
 */
export function getBerryDisplayInfo(
    boxItem: PokemonBoxItem,
    parameter: StrengthParameter,
): BerryDisplayInfo {
    const strength = new PokemonStrength(boxItem.iv, {
        ...parameter,
        period: 24,
    });
    const result = strength.calculate();
    return {
        type: boxItem.iv.pokemon.type,
        countPerHelp: result.berryCountPerNormalHelp,
        strengthBonus: strength.berryStrengthBonus,
        isFavorite: strength.isFavoriteBerry,
    };
}

/**
 * 本隊の実編成から berryBurstTeam を構築したパラメータを返す
 * （上流 Team 実装の BerryBurst と同じ組み立て）：
 * - members は所持者以外のメンバー（タイプ・レベル）。4匹に
 *   満たない分はレベル0で埋める（上流 getBerryStrength は
 *   レベル0を 0 として扱うため、実在しない枠は寄与しない）。
 * - species は所持者と同じタイプの異なる idForm の数
 *   （所持者を含む。上流 calculateSpecies と同じ数え方で、
 *   おてつだいブーストの species と揃える）。
 * バースト系以外のスキルでは上流は berryBurstTeam を読まない
 * ため、全メンバーに一律に適用しても他の数字は変わらない。
 */
export function buildBerryBurstTeamParameter(
    base: StrengthParameter,
    team: PokemonBoxItem[],
    holderIndex: number,
): StrengthParameter {
    const holder = team[holderIndex]!;
    const members: BerryBurstTeam["members"] = team
        .filter((_, index) => index !== holderIndex)
        .map((member) => ({
            type: member.iv.pokemon.type,
            level: member.iv.level,
        }));
    while (members.length < 4) {
        members.push({ type: holder.iv.pokemon.type, level: 0 });
    }
    const species = Math.min(
        5,
        new Set(
            team
                .filter(
                    (member) =>
                        member.iv.pokemon.type === holder.iv.pokemon.type,
                )
                .map((member) => member.iv.idForm),
        ).size,
    );
    const berryBurstTeam: BerryBurstTeam & { auto: boolean } = {
        auto: false,
        species,
        members,
    };
    return { ...base, berryBurstTeam };
}

/**
 * 上流 Energy のイベント列から、起きている時間帯（起床〜就寝）の
 * 元気の範囲を読む。
 *
 * 上流の元気モデル（upstream/src/util/Energy.ts）:
 * - 元気は「経過時間」で減る（10分ごとに1。おてつだい回数では
 *   減らない）。イベント間は単調に下がるだけなので、区間の
 *   最低値は次のイベントの energyBefore に一致する。
 * - 回復はイベントでのみ起こる：料理（時刻 2・6・12 時間目、
 *   現在の元気に応じて +1〜9）、げんきオールS の想定
 *   （パラメータ e4eEnergy × e4eCount。上流
 *   createStrengthParameter の既定は 18 × 3回）、睡眠
 *   （起床イベントで睡眠スコアぶんを回復）。
 * - ポケモン自身の回復スキル（げんきチャージS・つきのひかりの
 *   自分分など）は Energy のシミュレーションには入らない
 *   （発動回数は元気曲線から導かれる側で、曲線には戻らない）。
 * - 先頭イベント（起床）の energyBefore は、上流の実装で
 *   「前日の就寝中の最低値」が入るため、起きている時間帯の
 *   最低値には含めない。就寝中も元気は下がり続けるが、
 *   睡眠スコア100では起床時に 100（性格の元気回復係数が
 *   1未満の場合はその分だけ低い値）まで戻るため、維持の
 *   対象は起きている時間帯とする。
 */
export function getAwakeVigorRange(energy: EnergyResult): {
    morningVigor: number;
    minAwakeVigor: number;
} {
    const sleepTime = energy.sleepTime;
    let morningVigor = 100;
    let minAwakeVigor = Number.POSITIVE_INFINITY;
    energy.events.forEach((event, index) => {
        if (index === 0) {
            morningVigor = event.energyAfter;
        }
        if (event.minutes > sleepTime) {
            return;
        }
        minAwakeVigor = Math.min(minAwakeVigor, event.energyAfter);
        if (index > 0) {
            minAwakeVigor = Math.min(minAwakeVigor, event.energyBefore);
        }
    });
    if (!Number.isFinite(minAwakeVigor)) {
        minAwakeVigor = morningVigor;
    }
    return { morningVigor, minAwakeVigor };
}

/**
 * メンバー1匹の「シナリオ計算」一式：24時間供給量マップ・
 * 基礎値（{@link PokedayMemberSkillStats}）・元気の範囲を、
 * 1回の上流計算からまとめて返す。元気維持の参考枠組み
 * （calculateVigorMaintenanceResult）が、元気の前提だけが違う
 * 2つのシナリオでチーム全員分を計算するために使う。
 * 元気の範囲は {@link getAwakeVigorRange} を参照
 * （元気は常時満タンのパラメータでは朝・最低とも 100 になる）。
 */
export type PokedayMemberScenarioData = {
    detailMap: Partial<Record<IngredientName, PokedayIngredientDailyDetail>>;
    stats: PokedayMemberSkillStats;
    /** 起床直後の元気（上流 Energy の定常状態の朝の値）。 */
    morningVigor: number;
    /** 起きている時間帯の元気の最低値。 */
    minAwakeVigor: number;
};

export function getMemberScenarioData(
    boxItem: PokemonBoxItem,
    parameter: StrengthParameter,
    helpBonusCount: number = 0,
): PokedayMemberScenarioData {
    const helpBonus = toUpstreamHelpBonusCount(boxItem, helpBonusCount);
    const strength = new PokemonStrength(boxItem.iv, {
        ...parameter,
        period: 24,
        helpBonusCount: helpBonus,
    });
    const result = strength.calculate();
    const { morningVigor, minAwakeVigor } = getAwakeVigorRange(result.energy);
    return {
        detailMap: buildIngredientDetailMap(boxItem, result),
        stats: {
            helpCount: result.total.normal,
            skillCount: result.skillCount,
            berryStrength: result.berryTotalStrength,
            skillEnergy: referenceSkillEnergy(
                resolveStrengthSkillName(boxItem),
                result.skillStrength,
                result.skillStrength2,
            ),
        },
        morningVigor,
        minAwakeVigor,
    };
}

/**
 * 起きている時間帯ぶんの（きのみ＋スキル）エナジー（参考エナジー用）。
 * getDailyIngredientAwakeDetailMap と同じ period の仕組み
 * （period = 起きている時間）で計算する。寝ている時間帯ぶんは
 * 「24時間のエナジー − これ」で得る（供給量の差し引きと同じ考え方）。
 * スキル分は {@link referenceSkillEnergy} で調整済みの値を使う。
 */
export function getMemberAwakeEnergy(
    boxItem: PokemonBoxItem,
    parameter: StrengthParameter,
    helpBonusCount: number = 0,
): number {
    const split = getMemberAwakeEnergySplit(boxItem, parameter, helpBonusCount);
    return split.berry + split.skill;
}

/**
 * 起きている時間帯ぶんのエナジーを、きのみ分とスキル分に分けて返す。
 * {@link getMemberAwakeEnergy} と同じ period の仕組みで、合計は
 * getMemberAwakeEnergy と一致する。合計表（ポケモン×項目）で
 * きのみ／スキルを別列に出すために使う。
 */
export function getMemberAwakeEnergySplit(
    boxItem: PokemonBoxItem,
    parameter: StrengthParameter,
    helpBonusCount: number = 0,
): { berry: number; skill: number } {
    const helpBonus = toUpstreamHelpBonusCount(boxItem, helpBonusCount);
    const { awakeHours } = getAwakeAsleepWindow(parameter);
    const strength = new PokemonStrength(boxItem.iv, {
        ...parameter,
        period: awakeHours,
        helpBonusCount: helpBonus,
    });
    const result = strength.calculate();
    return {
        berry: result.berryTotalStrength,
        skill: referenceSkillEnergy(
            resolveStrengthSkillName(boxItem),
            result.skillStrength,
            result.skillStrength2,
        ),
    };
}

/**
 * 起きている時間帯ぶんのスキル発動回数（期待値）。
 * getMemberAwakeEnergy と同じ period の仕組み（period = 起きている
 * 時間）で計算する。寝ている時間帯ぶんは「24時間の発動回数 −
 * これ」で得る（供給量の差し引きと同じ考え方）。
 * 鍋要員の発動レート（起きている時間帯／寝ている時間帯）の
 * 算出に使う。
 */
export function getMemberAwakeSkillCount(
    boxItem: PokemonBoxItem,
    parameter: StrengthParameter,
    helpBonusCount: number = 0,
): number {
    const helpBonus = toUpstreamHelpBonusCount(boxItem, helpBonusCount);
    const { awakeHours } = getAwakeAsleepWindow(parameter);
    const strength = new PokemonStrength(boxItem.iv, {
        ...parameter,
        period: awakeHours,
        helpBonusCount: helpBonus,
    });
    return strength.calculate().skillCount;
}

/**
 * 起きている時間帯ぶんの計算一式：供給量マップ・スキル発動回数・
 * エナジー内訳（きのみ／スキル）を、1回の上流計算からまとめて
 * 返す。{@link getDailyIngredientAwakeDetailMap}・
 * {@link getMemberAwakeSkillCount}・{@link getMemberAwakeEnergySplit}
 * と同じ period の仕組みで、それぞれの値と一致する。
 * おてつだいボーナスの「在籍時間の重なり」モデル（box.ts）が
 * 人数ごとのデータを何度も必要とするため、計算をまとめてある。
 */
export type PokedayMemberAwakeData = {
    detailMap: Partial<Record<IngredientName, PokedayIngredientDailyDetail>>;
    /** 起きている時間帯ぶんのスキル発動回数（期待値）。 */
    skillCount: number;
    /** 起きている時間帯ぶんのエナジー内訳（参考エナジー用に調整済み）。 */
    energySplit: { berry: number; skill: number };
};

export function getMemberAwakeData(
    boxItem: PokemonBoxItem,
    parameter: StrengthParameter,
    helpBonusCount: number = 0,
): PokedayMemberAwakeData {
    const helpBonus = toUpstreamHelpBonusCount(boxItem, helpBonusCount);
    const { awakeHours } = getAwakeAsleepWindow(parameter);
    const strength = new PokemonStrength(boxItem.iv, {
        ...parameter,
        period: awakeHours,
        helpBonusCount: helpBonus,
    });
    const result = strength.calculate();
    return {
        detailMap: buildIngredientDetailMap(boxItem, result),
        skillCount: result.skillCount,
        energySplit: {
            berry: result.berryTotalStrength,
            skill: referenceSkillEnergy(
                resolveStrengthSkillName(boxItem),
                result.skillStrength,
                result.skillStrength2,
            ),
        },
    };
}

/**
 * いつのまに育成状態のメンバー1匹が、稼働 hours 時間で得る
 * エナジー（すきま隊専用のモデル）。
 *
 * 前提：ポケモンの所持枠が埋まっていて、おてつだいは全部
 * きのみになる（食材は拾わない）。通常の強さ計算のきのみ
 * エナジーは「通常おてつだいのうち berryRate の割合だけが
 * きのみになる」混在モデルのため、そのままでは食材抽選の
 * ぶんだけ薄まる。ここでは混在モデルの内訳から、きのみ
 * 1個あたりのエナジー（ボーナス込み単価）と1回あたりの
 * きのみ個数を取り出し、稼働時間内のおてつだい回数の
 * 全部に掛け直す：
 *
 *   きのみエナジー ＝ 稼働時間内のおてつだい回数
 *     × 1回あたりのきのみ個数（berryCountPerNormalHelp。
 *       きのみの数Sの +1 を含む通常どおりの個数）
 *     × きのみ1個のエナジー（好きなきのみ2倍などの補正を
 *       含む単価。混在モデルの berryStrength を、きのみに
 *       なった回数ぶんの個数で割って求める）
 *
 * - おてつだい回数は元気満タン前提の最速間隔で数える
 *   （isEnergyAlwaysFull を強制する）。時間帯ごとの回数は
 *   他の要員枠と同じ区分線形（起きている時間帯の回数 ÷
 *   時間をレートとし、寝ている時間帯は24時間との差し引き）。
 * - スキルエナジーは、参考エナジーの定義で実エナジーとして
 *   数える分（{@link referenceSkillEnergy}。きのみバースト系
 *   など）を、起きている／寝ている時間帯ごとに稼働時間で
 *   按分して上乗せする。食材換算系スキルは従来どおり 0。
 * - おてつだいボーナス人数は、呼び出し側（すきま隊）が隊内の
 *   所持者数を数えて渡す（省略時は 0）。
 */
export function getSneakySnackingEnergy(
    boxItem: PokemonBoxItem,
    parameter: StrengthParameter,
    hours: number,
    helpBonusCount: number = 0,
): { berryEnergy: number; skillEnergy: number } {
    if (hours <= 0) {
        return { berryEnergy: 0, skillEnergy: 0 };
    }
    const helpBonus = toUpstreamHelpBonusCount(boxItem, helpBonusCount);
    const fullParameter: StrengthParameter = {
        ...parameter,
        isEnergyAlwaysFull: true,
        helpBonusCount: helpBonus,
    };
    const { awakeHours, asleepHours } = getAwakeAsleepWindow(fullParameter);
    const dayHours = awakeHours + asleepHours;
    const run = (period: number) =>
        new PokemonStrength(boxItem.iv, { ...fullParameter, period }).calculate();
    const result24 = run(dayHours);
    const resultAwake = run(awakeHours);
    // きのみ1個のエナジー（ボーナス込み単価）。混在モデルで
    // きのみになった回数ぶんの個数で berryStrength を割る。
    const berryDenominator =
        result24.berryCountPerNormalHelp * result24.berryNormalHelpCount +
        result24.berryCountPerSneakySnacking * result24.total.sneakySnacking;
    const berryUnitStrength =
        berryDenominator > 0 ? result24.berryStrength / berryDenominator : 0;
    // 稼働時間内のおてつだい回数（時間帯ごとの区分線形）。
    const awakeHelps = resultAwake.total.all;
    const asleepHelps = Math.max(0, result24.total.all - awakeHelps);
    const helps =
        (awakeHours > 0
            ? (awakeHelps * Math.min(hours, awakeHours)) / awakeHours
            : 0) +
        (asleepHours > 0
            ? (asleepHelps * Math.max(0, hours - awakeHours)) / asleepHours
            : 0);
    const berryEnergy =
        helps * result24.berryCountPerNormalHelp * berryUnitStrength;
    // スキルエナジー（参考エナジーの定義で実エナジーになる分）を
    // 時間帯ごとに按分する。
    const skillEnergy24 = referenceSkillEnergy(
        resolveStrengthSkillName(boxItem),
        result24.skillStrength,
        result24.skillStrength2,
    );
    const skillEnergyAwake = referenceSkillEnergy(
        resolveStrengthSkillName(boxItem),
        resultAwake.skillStrength,
        resultAwake.skillStrength2,
    );
    const skillEnergyAsleep = Math.max(0, skillEnergy24 - skillEnergyAwake);
    const skillEnergy =
        (awakeHours > 0
            ? (skillEnergyAwake * Math.min(hours, awakeHours)) / awakeHours
            : 0) +
        (asleepHours > 0
            ? (skillEnergyAsleep * Math.max(0, hours - awakeHours)) /
                asleepHours
            : 0);
    return { berryEnergy, skillEnergy };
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
    // ビルドアップの食材分は食材ゲットSと同一仕様（Wiki・上流の扱い）のため、全種が対象。
    if (skillName.startsWith("Ingredient Magnet S") ||
        skillName === "Cooking Assist S (Bulk Up)") {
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

