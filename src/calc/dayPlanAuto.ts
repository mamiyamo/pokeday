// 3食1日自動編成（480回試行／2400回試行）：カテゴリ内の
// 全レシピから食ごとのレシピ3つと、本隊3チーム（食ごと）＋
// 連隊（鍋・チャンス・回復）＋すきま隊（1日共通）を、
// 95維持の合算効率で探索する。
//
// 手法は単一レシピ版（heavyAuto.ts）と同じ：候補の事前
// スクリーニング、複数初期解からの山登り（480回）、
// 焼きなまし＋仕上げ（2400回、最初の山登りは480回と
// 同じ手順で結果が480回を下回らない）。乱数は固定シードで
// 決定的。評価は calculateDayPlanResult をそのまま使い、
// 結果表示の合計表と数字を一致させる。結果は保存済み編成へ
// 書き込まない。食材備蓄オプションは3食版では対象外
// （集める／持ち越しスイッチ通り）。
import {
	calculateDayPlanResult,
	calculateNightChanceSources,
	calculateNightCrewResult,
	clampChanceTargetActivations,
	fillerScreeningEnergyPerDay,
	isChanceCrewCandidate,
	isPotCrewCandidate,
	isVigorCrewCandidate,
	prepareAutoCrewCandidates,
	type AutoCrewCandidates,
	type BoxDetailMaps,
	type CombinedScenarioTable,
	type CrewMemberDataCache,
	type DayPlanResult,
	type NightRecipientYieldCache,
} from "./box";
import {
	getAwakeAsleepWindow,
	getDailyIngredientDetailMap,
	getRecipeFinalEnergy,
	type PokedayMemberScenarioData,
} from "./Pokeday";
import {
	HEAVY_AUTO_ANNEALING_BUDGET,
	HEAVY_AUTO_DEFAULT_BUDGET,
	HEAVY_AUTO_EFFICIENCY_FLOOR_DAYS,
	calculateWorkCapExcessHours,
} from "./heavyAuto";
import type { PokemonBoxItem, StrengthParameter } from "./upstream";
import type { PokedayRecipe } from "../data/pokedayRecipes";

/**
 * 3食1日自動編成のオプション。稼働上限の既定は1日で、
 * 単一レシピ版（上限なし既定）とは別に保存する。3食版は
 * すきま隊が分母を5人日に固定するため、上限なしだと
 * 1匹を何日も働かせる分布の不可能な編成が最適になりやすい
 * （2026-12-27監査）。上限なしも選択できる。
 */
export type DayPlanAutoOptions = {
	/** 1匹の稼働上限（日）。null は上限なし。 */
	workDaysCap: number | null;
};

/** 3食版オプションの既定値（稼働上限1日）。 */
export const DEFAULT_DAY_PLAN_AUTO_OPTIONS: DayPlanAutoOptions = {
	workDaysCap: 1,
};

/**
 * 3食版オプションの保存キー。単一レシピ版の
 * PokedayHeavyAutoOptions とは別キーで、既存の保存値は
 * 単一版の設定としてそのまま残す（3食版はこのキーが無い
 * 間は既定の1日で始まる）。
 */
export const DAY_PLAN_AUTO_OPTIONS_STORAGE_KEY =
	"PokedayDayPlanAutoOptions";

/**
 * オプションを正規化する。未指定・壊れた値は既定（1日）に
 * 寄せ、明示された null（上限なし）はそのまま尊重する。
 */
export function normalizeDayPlanAutoOptions(
	options: Partial<DayPlanAutoOptions> | undefined,
): DayPlanAutoOptions {
	const cap = options?.workDaysCap;
	if (cap === null) {
		return { workDaysCap: null };
	}
	return {
		workDaysCap: cap === 1 || cap === 1.5 || cap === 2 ? cap : 1,
	};
}

/** 保存済み3食版オプションを読み込む。無い・壊れている場合は既定。 */
export function loadDayPlanAutoOptions(): DayPlanAutoOptions {
	try {
		if (typeof globalThis.localStorage === "undefined") {
			return { ...DEFAULT_DAY_PLAN_AUTO_OPTIONS };
		}
		const raw = globalThis.localStorage.getItem(
			DAY_PLAN_AUTO_OPTIONS_STORAGE_KEY,
		);
		if (raw === null) {
			return { ...DEFAULT_DAY_PLAN_AUTO_OPTIONS };
		}
		const parsed: unknown = JSON.parse(raw);
		if (typeof parsed !== "object" || parsed === null) {
			return { ...DEFAULT_DAY_PLAN_AUTO_OPTIONS };
		}
		return normalizeDayPlanAutoOptions(
			parsed as Partial<DayPlanAutoOptions>,
		);
	} catch {
		return { ...DEFAULT_DAY_PLAN_AUTO_OPTIONS };
	}
}

/** 3食版オプションを保存する（保存できない環境では諦める）。 */
export function saveDayPlanAutoOptions(options: DayPlanAutoOptions): void {
	try {
		if (typeof globalThis.localStorage === "undefined") {
			return;
		}
		globalThis.localStorage.setItem(
			DAY_PLAN_AUTO_OPTIONS_STORAGE_KEY,
			JSON.stringify(normalizeDayPlanAutoOptions(options)),
		);
	} catch {
		// 保存できない環境では諦める。
	}
}

/** 探索の変数：食ごとのレシピと本隊、1日共通の各隊。 */
export type DayPlanComposition = {
	/** 食ごとのレシピ（朝・昼・夕。カテゴリ内、重複可）。 */
	recipes: [PokedayRecipe, PokedayRecipe, PokedayRecipe];
	/** 食ごとの本隊（各最大5匹）。 */
	mains: [PokemonBoxItem[], PokemonBoxItem[], PokemonBoxItem[]];
	pot: PokemonBoxItem[];
	chance: PokemonBoxItem[];
	chanceTarget: number;
	vigor: PokemonBoxItem[];
	filler: PokemonBoxItem[];
};

/** 評価の入力（開始時点のスナップショット）。 */
export type DayPlanAutoContext = {
	/** 候補になるボックス項目（チェック済み）。 */
	items: PokemonBoxItem[];
	/** カテゴリ内の全レシピ（食ごとの選択肢）。 */
	categoryRecipes: PokedayRecipe[];
	/** レシピごとの集める／持ち越しスイッチ反映済みレシピを返す。 */
	teamRecipeOf: (recipe: PokedayRecipe) => PokedayRecipe;
	parameter: StrengthParameter;
	helpParameter: StrengthParameter;
	potCapacity: number;
	isGoodCampTicketSet: boolean;
	/** 夜間編成（固定。評価に含める）。 */
	nightCrew?: readonly PokemonBoxItem[];
	/**
	 * 稼働上限（日）。省略時は既定の1日、null は上限なし。
	 * 備蓄は3食版では使わない。
	 */
	options?: DayPlanAutoOptions;
	detailMaps?: BoxDetailMaps;
	awakeDetailMaps?: BoxDetailMaps;
	vigorDataCache?: Map<string, PokedayMemberScenarioData>;
	crewCandidates?: AutoCrewCandidates;
};

/** 編成1つの評価結果。 */
export type DayPlanEvaluation = {
	composition: DayPlanComposition;
	result: DayPlanResult;
	/** 95維持の合計表（5人日下限を適用済み）。 */
	table: CombinedScenarioTable;
	/** 合算効率（分母5人日下限つき）。集め切れないとき null。 */
	efficiency: number | null;
	feasible: boolean;
	potShortfall: number;
	vigorShortfall: number;
	workCapExcessHours: number;
	ingredientsFeasible: boolean;
};

const ROLE_CAPS = { main: 5, pot: 2, chance: 2, vigor: 1, filler: 2 };

/** 隊内の重複と対象外スキル持ちを取り除き、人数上限に収める。 */
export function normalizeDayPlanComposition(
	composition: DayPlanComposition,
): DayPlanComposition {
	const dedupe = (
		items: PokemonBoxItem[],
		cap: number,
		isCandidate: (item: PokemonBoxItem) => boolean = () => true,
	) => {
		const seen = new Set<string>();
		const result: PokemonBoxItem[] = [];
		for (const item of items) {
			if (!isCandidate(item)) {
				continue;
			}
			const key = item.serialize();
			if (seen.has(key)) {
				continue;
			}
			seen.add(key);
			result.push(item);
			if (result.length >= cap) {
				break;
			}
		}
		return result;
	};
	return {
		recipes: composition.recipes,
		mains: [
			dedupe(composition.mains[0], ROLE_CAPS.main),
			dedupe(composition.mains[1], ROLE_CAPS.main),
			dedupe(composition.mains[2], ROLE_CAPS.main),
		],
		pot: dedupe(composition.pot, ROLE_CAPS.pot, isPotCrewCandidate),
		chance: dedupe(
			composition.chance,
			ROLE_CAPS.chance,
			isChanceCrewCandidate,
		),
		chanceTarget: clampChanceTargetActivations(composition.chanceTarget),
		vigor: dedupe(composition.vigor, ROLE_CAPS.vigor, isVigorCrewCandidate),
		filler: dedupe(composition.filler, ROLE_CAPS.filler),
	};
}

/** 編成の同一性キー（隊内の並び順は無視、食の順序は区別する）。 */
export function dayPlanCompositionKey(
	composition: DayPlanComposition,
): string {
	const part = (items: PokemonBoxItem[]) =>
		items
			.map((item) => item.serialize())
			.sort()
			.join(",");
	return [
		composition.recipes.map((recipe) => recipe.name).join(">"),
		...composition.mains.map(part),
		part(composition.pot),
		`${part(composition.chance)}@${composition.chanceTarget}`,
		part(composition.vigor),
		part(composition.filler),
	].join("|");
}

/** 評価の優劣比較（a が良ければ正）。単一レシピ版と同じ辞書式。 */
export function compareDayPlanEvaluations(
	a: DayPlanEvaluation,
	b: DayPlanEvaluation,
): number {
	if (a.ingredientsFeasible !== b.ingredientsFeasible) {
		return a.ingredientsFeasible ? 1 : -1;
	}
	if (Math.abs(a.potShortfall - b.potShortfall) > 1e-9) {
		return b.potShortfall - a.potShortfall;
	}
	if (Math.abs(a.vigorShortfall - b.vigorShortfall) > 1e-9) {
		return b.vigorShortfall - a.vigorShortfall;
	}
	if (Math.abs(a.workCapExcessHours - b.workCapExcessHours) > 1e-9) {
		return b.workCapExcessHours - a.workCapExcessHours;
	}
	const effA = a.efficiency ?? Number.NEGATIVE_INFINITY;
	const effB = b.efficiency ?? Number.NEGATIVE_INFINITY;
	if (Math.abs(effA - effB) > 1e-9) {
		return effA - effB;
	}
	if (Math.abs(a.table.totalEnergy - b.table.totalEnergy) > 1e-9) {
		return a.table.totalEnergy - b.table.totalEnergy;
	}
	return dayPlanCompositionKey(b.composition).localeCompare(
		dayPlanCompositionKey(a.composition),
	);
}

/**
 * 評価器：calculateDayPlanResult をそのまま使い、合算効率の
 * 分母に5人日下限を適用する（単一レシピ版と同じ）。稼働上限
 * の超過は合計表の行から同一個体の全隊合計で数える。
 */
export function createDayPlanEvaluator(context: DayPlanAutoContext): {
	evaluate: (composition: DayPlanComposition) => DayPlanEvaluation;
	readonly evaluations: number;
} {
	const memberDataCache: CrewMemberDataCache = new Map();
	const vigorDataCache =
		context.vigorDataCache ?? new Map<string, PokedayMemberScenarioData>();
	const nightRecipientYieldCache: NightRecipientYieldCache = new Map();
	const nightResult = calculateNightCrewResult({
		crew: context.nightCrew ?? [],
		helpParameter: context.helpParameter,
	});
	const nightChanceSources = calculateNightChanceSources({
		crew: context.nightCrew ?? [],
		helpParameter: context.helpParameter,
	});
	const detailMaps: BoxDetailMaps =
		context.detailMaps ??
		new Map(
			context.items.map((item) => [
				item.id,
				getDailyIngredientDetailMap(item, {
					parameter: context.helpParameter,
				}),
			]),
		);
	// 省略時は既定の1日（明示された null のときだけ上限なし）。
	const workDaysCap = normalizeDayPlanAutoOptions(
		context.options,
	).workDaysCap;
	const window = getAwakeAsleepWindow(context.helpParameter);
	const cache = new Map<string, DayPlanEvaluation>();
	let evaluations = 0;
	const evaluate = (
		rawComposition: DayPlanComposition,
	): DayPlanEvaluation => {
		const composition = normalizeDayPlanComposition(rawComposition);
		const key = dayPlanCompositionKey(composition);
		const cached = cache.get(key);
		if (cached !== undefined) {
			return cached;
		}
		evaluations += 1;
		const result = calculateDayPlanResult({
			composition: {
				recipes: composition.recipes,
				teamRecipes: composition.recipes.map((recipe) =>
					context.teamRecipeOf(recipe),
				),
				mains: composition.mains,
				pot: composition.pot,
				chance: composition.chance,
				chanceTarget: composition.chanceTarget,
				vigor: composition.vigor,
				filler: composition.filler,
			},
			parameter: context.parameter,
			helpParameter: context.helpParameter,
			potCapacity: context.potCapacity,
			isGoodCampTicketSet: context.isGoodCampTicketSet,
			nightCrew: context.nightCrew,
			nightResult,
			nightChanceSources,
			workDaysCap: workDaysCap ?? undefined,
			detailMaps,
			awakeDetailMaps: context.awakeDetailMaps,
			vigorDataCache,
			memberDataCache,
			nightRecipientYieldCache,
		});
		const rawTable = result.table;
		const floored =
			rawTable.totalDays !== null &&
			rawTable.totalDays < HEAVY_AUTO_EFFICIENCY_FLOOR_DAYS;
		const table: CombinedScenarioTable = floored
			? {
					...rawTable,
					combinedEfficiency:
						rawTable.totalEnergy / HEAVY_AUTO_EFFICIENCY_FLOOR_DAYS,
					combinedEfficiencyFlooredToFiveDays: true,
				}
			: rawTable;
		const potShortfall = result.potResult.feasible
			? 0
			: Math.max(0, result.potResult.remainingShortfall);
		const vigorShortfall = result.vigor.crewFeasible
			? 0
			: result.vigor.crewRemainingPoints;
		const workCapExcessHours =
			workDaysCap === null
				? 0
				: calculateWorkCapExcessHours(
						table.rows,
						window,
						workDaysCap,
					);
		const evaluation: DayPlanEvaluation = {
			composition,
			result,
			table,
			efficiency: result.ingredientsFeasible
				? table.combinedEfficiency
				: null,
			feasible:
				result.ingredientsFeasible &&
				potShortfall <= 1e-9 &&
				vigorShortfall <= 1e-9 &&
				workCapExcessHours <= 1e-9,
			potShortfall,
			vigorShortfall,
			workCapExcessHours,
			ingredientsFeasible: result.ingredientsFeasible,
		};
		cache.set(key, evaluation);
		return evaluation;
	};
	return {
		evaluate,
		get evaluations() {
			return evaluations;
		},
	};
}

function isMemberDependentSkillHolder(item: PokemonBoxItem): boolean {
	const skillName =
		item.iv.pokemon.skill === "Versatile"
			? item.iv.versatileSkill
			: item.iv.pokemon.skill;
	return (
		skillName === "Extra Helpful S" ||
		skillName === "Helper Boost" ||
		skillName === "Skillful Help S" ||
		skillName === "Energizing Cheer S (Nuzzle)" ||
		skillName.startsWith("Skill Copy")
	);
}

export type DayPlanCandidatePools = {
	main: PokemonBoxItem[];
	pot: PokemonBoxItem[];
	chance: PokemonBoxItem[];
	vigor: PokemonBoxItem[];
	filler: PokemonBoxItem[];
};

/**
 * 候補の事前スクリーニング。本隊プールはカテゴリ内全レシピの
 * 食材に対する供給スコアの和集合（食材ごとの上位供給者も
 * 漏らさない）＋スキル（メンバ依存）持ち・おてつだい
 * ボーナス持ち。各隊は単一レシピ版と同じ流儀。初期解の
 * メンバーは必ず含める。並びは決定的。
 */
export function screenDayPlanCandidates(args: {
	context: DayPlanAutoContext;
	initials: DayPlanComposition[];
	mainPoolSize?: number;
	crewPoolSize?: number;
}): DayPlanCandidatePools {
	const { context } = args;
	const mainPoolSize = args.mainPoolSize ?? 14;
	const crewPoolSize = args.crewPoolSize ?? 8;
	const crewCandidates =
		context.crewCandidates ??
		prepareAutoCrewCandidates({
			items: context.items,
			helpParameter: context.helpParameter,
			dishParameter: context.parameter,
		});
	const detailMaps: BoxDetailMaps =
		context.detailMaps ??
		new Map(
			context.items.map((item) => [
				item.id,
				getDailyIngredientDetailMap(item, {
					parameter: context.helpParameter,
				}),
			]),
		);
	const fillerEnergy = new Map<string, number>(
		crewCandidates.filler.map((entry) => [
			entry.item.serialize(),
			entry.autoEnergyPerDay,
		]),
	);
	const uniqueItems: PokemonBoxItem[] = [];
	const seenSerialize = new Set<string>();
	for (const item of context.items) {
		const key = item.serialize();
		if (!seenSerialize.has(key)) {
			seenSerialize.add(key);
			uniqueItems.push(item);
		}
	}
	const byScore = (
		scored: { item: PokemonBoxItem; score: number }[],
		limit: number,
		initialMembers: PokemonBoxItem[],
	): PokemonBoxItem[] => {
		const sorted = scored
			.slice()
			.sort(
				(a, b) =>
					b.score - a.score ||
					a.item.serialize().localeCompare(b.item.serialize()),
			);
		const result: PokemonBoxItem[] = [];
		const included = new Set<string>();
		for (const entry of sorted) {
			if (result.length >= limit) {
				break;
			}
			result.push(entry.item);
			included.add(entry.item.serialize());
		}
		for (const item of initialMembers) {
			if (!included.has(item.serialize())) {
				result.push(item);
				included.add(item.serialize());
			}
		}
		return result;
	};
	// カテゴリ内レシピの食材ごとの最大必要量（供給スコアの分母）。
	const maxRequirement = new Map<string, number>();
	for (const recipe of context.categoryRecipes) {
		for (const ingredient of context.teamRecipeOf(recipe).ingredients) {
			maxRequirement.set(
				ingredient.name,
				Math.max(
					maxRequirement.get(ingredient.name) ?? 0,
					ingredient.count,
				),
			);
		}
	}
	const mainScored = uniqueItems.map((item) => {
		const detailMap = detailMaps.get(item.id);
		let score = 0;
		for (const [name, count] of maxRequirement) {
			const supply =
				detailMap?.[name as keyof typeof detailMap]?.total ?? 0;
			score += Math.min(2, supply / Math.max(1, count));
		}
		score += (fillerEnergy.get(item.serialize()) ?? 0) / 20000;
		if (item.iv.hasHelpingBonusInActiveSubSkills) {
			score += 0.5;
		}
		if (isMemberDependentSkillHolder(item)) {
			score += 0.5;
		}
		return { item, score };
	});
	const mainPool = byScore(
		mainScored,
		mainPoolSize,
		args.initials.flatMap((composition) => composition.mains.flat()),
	);
	const mainIncluded = new Set(mainPool.map((item) => item.serialize()));
	for (const name of maxRequirement.keys()) {
		const top = uniqueItems
			.map((item) => ({
				item,
				supply:
					detailMaps.get(item.id)?.[
						name as keyof ReturnType<
							typeof getDailyIngredientDetailMap
						>
					]?.total ?? 0,
			}))
			.filter((entry) => entry.supply > 0)
			.sort(
				(a, b) =>
					b.supply - a.supply ||
					a.item.serialize().localeCompare(b.item.serialize()),
			)
			.slice(0, 4);
		for (const entry of top) {
			if (!mainIncluded.has(entry.item.serialize())) {
				mainPool.push(entry.item);
				mainIncluded.add(entry.item.serialize());
			}
		}
	}
	const rateScore = (rates: { awakeRate: number; asleepRate: number }[]) => {
		const rate = rates[1] ?? rates[0];
		return rate === undefined
			? 0
			: rate.awakeRate * 15.5 + rate.asleepRate * 8.5;
	};
	const potPool = byScore(
		crewCandidates.pot.map((entry) => ({
			item: entry.item,
			score:
				entry.amount * rateScore(entry.rates) +
				(fillerEnergy.get(entry.item.serialize()) ?? 0) / 20000,
		})),
		crewPoolSize,
		args.initials
			.flatMap((composition) => composition.pot)
			.filter(isPotCrewCandidate),
	);
	const chancePool = byScore(
		crewCandidates.chance.map((entry) => ({
			item: entry.item,
			score:
				entry.amount * rateScore(entry.rates) +
				(fillerEnergy.get(entry.item.serialize()) ?? 0) / 20000,
		})),
		crewPoolSize,
		args.initials
			.flatMap((composition) => composition.chance)
			.filter(isChanceCrewCandidate),
	);
	const vigorPool = byScore(
		crewCandidates.vigor.map((entry) => ({
			item: entry.item,
			score:
				entry.info.amount * rateScore(entry.rates) +
				(fillerEnergy.get(entry.item.serialize()) ?? 0) / 20000,
		})),
		crewPoolSize,
		args.initials
			.flatMap((composition) => composition.vigor)
			.filter(isVigorCrewCandidate),
	);
	const screeningFinalEnergy =
		args.initials[0] === undefined
			? 0
			: Math.max(
					...args.initials[0].recipes.map((recipe) =>
						getRecipeFinalEnergy(recipe, context.parameter),
					),
				);
	const fillerPool = byScore(
		crewCandidates.filler.map((entry) => ({
			item: entry.item,
			score: fillerScreeningEnergyPerDay(entry, screeningFinalEnergy),
		})),
		crewPoolSize,
		args.initials.flatMap((composition) => composition.filler),
	);
	return {
		main: mainPool,
		pot: potPool,
		chance: chancePool,
		vigor: vigorPool,
		filler: fillerPool,
	};
}

export type DayPlanSearchProgress = {
	evaluations: number;
	budget: number;
	bestEfficiency: number | null;
};

export type DayPlanSearchResult = {
	best: DayPlanEvaluation;
	initialBest: DayPlanEvaluation;
	evaluations: number;
	budget: number;
	cancelled: boolean;
	poolSizes: Record<keyof DayPlanCandidatePools, number>;
};

export const DAY_PLAN_VARIANTS: Record<
	"hill" | "anneal",
	{ label: string; budget: number; annealing: boolean }
> = {
	hill: {
		label: "3食自動編成（480回試行）",
		budget: HEAVY_AUTO_DEFAULT_BUDGET,
		annealing: false,
	},
	anneal: {
		label: "3食自動編成（2400回試行）",
		budget: HEAVY_AUTO_ANNEALING_BUDGET,
		annealing: true,
	},
};

type CrewRole = "pot" | "chance" | "vigor" | "filler";

/**
 * 山登り＋焼きなまし探索（単一レシピ版と同じ枠組み）。
 * 近傍：チャンス目標回数、食ごとのレシピ入替、各隊の
 * 1匹入替・追加・削除、食ごとの本隊1匹入替・追加・削除。
 * 評価順は安い変更を先に（チャンス目標→レシピ→各隊→本隊）。
 */
export async function searchDayPlanAuto(args: {
	context: DayPlanAutoContext;
	initials: DayPlanComposition[];
	budget?: number;
	annealing?: boolean;
	onProgress?: (progress: DayPlanSearchProgress) => void;
	shouldCancel?: () => boolean;
	yieldControl?: () => Promise<void>;
}): Promise<DayPlanSearchResult> {
	const budget = args.budget ?? HEAVY_AUTO_DEFAULT_BUDGET;
	const yieldControl =
		args.yieldControl ??
		(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
	const evaluator = createDayPlanEvaluator(args.context);
	const initials = args.initials.map(normalizeDayPlanComposition);
	const pools = screenDayPlanCandidates({
		context: args.context,
		initials,
	});
	const poolSizes = {
		main: pools.main.length,
		pot: pools.pot.length,
		chance: pools.chance.length,
		vigor: pools.vigor.length,
		filler: pools.filler.length,
	};
	// レシピ候補は最終エナジー上位12品＋初期解のレシピに絞る
	// （カテゴリ全品を近傍にすると1周で予算を使い切るため。
	// 食材の相性で上位以外が最適になる可能性は残るが、
	// 初期解に上位3品×3食など複数出発点を用意する）。
	const recipeCandidates = ((): PokedayRecipe[] => {
		const sorted = args.context.categoryRecipes
			.slice()
			.sort(
				(a, b) =>
					b.baseEnergy - a.baseEnergy ||
					a.name.localeCompare(b.name),
			);
		const chosen = sorted.slice(0, 12);
		const chosenNames = new Set(chosen.map((recipe) => recipe.name));
		for (const initial of initials) {
			for (const recipe of initial.recipes) {
				if (!chosenNames.has(recipe.name)) {
					chosen.push(recipe);
					chosenNames.add(recipe.name);
				}
			}
		}
		return chosen;
	})();
	const categoryRecipes = recipeCandidates;

	let cancelled = false;
	let sinceYield = 0;
	const maybeYield = async (best: DayPlanEvaluation): Promise<boolean> => {
		sinceYield += 1;
		if (sinceYield < 10) {
			return false;
		}
		sinceYield = 0;
		args.onProgress?.({
			evaluations: evaluator.evaluations,
			budget,
			bestEfficiency: best.efficiency,
		});
		await yieldControl();
		if (args.shouldCancel?.()) {
			cancelled = true;
			return true;
		}
		return false;
	};

	const initialEvaluations = initials.map((composition) =>
		evaluator.evaluate(composition),
	);
	const sortedInitials = initialEvaluations
		.slice()
		.sort((a, b) => compareDayPlanEvaluations(b, a));
	const initialBest = sortedInitials[0]!;
	let best = initialBest;

	const neighborsOf = function* (
		composition: DayPlanComposition,
	): Generator<DayPlanComposition> {
		if (composition.chance.length > 0) {
			const targets = new Set<number>([
				composition.chanceTarget - 2,
				composition.chanceTarget - 1,
				composition.chanceTarget + 1,
				composition.chanceTarget + 2,
				1,
				3,
				5,
				8,
				12,
				20,
				30,
			]);
			for (const target of [...targets].sort((a, b) => a - b)) {
				const clamped = clampChanceTargetActivations(target);
				if (clamped !== composition.chanceTarget) {
					yield { ...composition, chanceTarget: clamped };
				}
			}
		}
		// 食ごとのレシピ入替。
		for (let mealIndex = 0; mealIndex < 3; mealIndex++) {
			for (const recipe of categoryRecipes) {
				if (recipe.name === composition.recipes[mealIndex]!.name) {
					continue;
				}
				const recipes = [...composition.recipes] as [
					PokedayRecipe,
					PokedayRecipe,
					PokedayRecipe,
				];
				recipes[mealIndex] = recipe;
				yield { ...composition, recipes };
			}
		}
		// 1日共通の各隊。
		for (const role of ["pot", "chance", "vigor", "filler"] as CrewRole[]) {
			const members = composition[role];
			const memberKeys = new Set(
				members.map((item) => item.serialize()),
			);
			for (let index = 0; index < members.length; index++) {
				yield {
					...composition,
					[role]: members.filter((_, i) => i !== index),
				};
			}
			if (members.length < ROLE_CAPS[role]) {
				for (const candidate of pools[role]) {
					if (!memberKeys.has(candidate.serialize())) {
						yield {
							...composition,
							[role]: [...members, candidate],
						};
					}
				}
			}
			for (let index = 0; index < members.length; index++) {
				for (const candidate of pools[role]) {
					if (memberKeys.has(candidate.serialize())) {
						continue;
					}
					const next = members.slice();
					next[index] = candidate;
					yield { ...composition, [role]: next };
				}
			}
		}
		// 食ごとの本隊。
		for (let mealIndex = 0; mealIndex < 3; mealIndex++) {
			const members = composition.mains[mealIndex]!;
			const memberKeys = new Set(
				members.map((item) => item.serialize()),
			);
			const withMain = (
				next: PokemonBoxItem[],
			): DayPlanComposition => {
				const mains = composition.mains.map((team, index) =>
					index === mealIndex ? next : team,
				) as DayPlanComposition["mains"];
				return { ...composition, mains };
			};
			for (let index = 0; index < members.length; index++) {
				yield withMain(members.filter((_, i) => i !== index));
			}
			if (members.length < ROLE_CAPS.main) {
				for (const candidate of pools.main) {
					if (!memberKeys.has(candidate.serialize())) {
						yield withMain([...members, candidate]);
					}
				}
			}
			for (let index = 0; index < members.length; index++) {
				for (const candidate of pools.main) {
					if (memberKeys.has(candidate.serialize())) {
						continue;
					}
					const next = members.slice();
					next[index] = candidate;
					yield withMain(next);
				}
			}
		}
	};

	// 山登り：近傍が単一レシピ版より多い（レシピ入替＋本隊
	// 3チーム）ため、全近傍を見てから移る方式だと480回では
	// 1周で予算を使い切る。120回評価ごとに、その時点で
	// 見つけた最良の改善へ移って近傍を作り直す。
	const hillClimb = async (
		start: DayPlanEvaluation,
		cap: number,
	): Promise<void> => {
		let current = start;
		for (;;) {
			let improved: DayPlanEvaluation | null = null;
			let sinceMove = 0;
			let moved = false;
			for (const neighbor of neighborsOf(current.composition)) {
				if (evaluator.evaluations >= cap) {
					return;
				}
				const evaluation = evaluator.evaluate(neighbor);
				sinceMove += 1;
				if (compareDayPlanEvaluations(evaluation, best) > 0) {
					best = evaluation;
				}
				if (
					compareDayPlanEvaluations(evaluation, current) > 0 &&
					(improved === null ||
						compareDayPlanEvaluations(evaluation, improved) > 0)
				) {
					improved = evaluation;
				}
				if (await maybeYield(best)) {
					return;
				}
				if (sinceMove >= 120 && improved !== null) {
					current = improved;
					moved = true;
					break;
				}
			}
			if (!moved) {
				if (improved === null) {
					return;
				}
				current = improved;
			}
		}
	};

	const annealScore = (evaluation: DayPlanEvaluation): number => {
		const base =
			evaluation.efficiency ?? evaluation.table.totalEnergy / 20;
		return (
			base -
			300 * evaluation.potShortfall -
			50 * evaluation.vigorShortfall -
			2000 * evaluation.workCapExcessHours
		);
	};

	let rngState = 0x9e3779b9;
	const rng = (): number => {
		rngState = (rngState + 0x6d2b79f5) | 0;
		let t = rngState;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
	const pickIndex = (length: number): number =>
		Math.min(length - 1, Math.floor(rng() * length));

	const randomNeighbor = (
		composition: DayPlanComposition,
	): DayPlanComposition => {
		// 食ごとのレシピ入替。
		if (rng() < 0.18) {
			const mealIndex = pickIndex(3);
			const recipe =
				categoryRecipes[pickIndex(categoryRecipes.length)]!;
			const recipes = [...composition.recipes] as [
				PokedayRecipe,
				PokedayRecipe,
				PokedayRecipe,
			];
			recipes[mealIndex] = recipe;
			return { ...composition, recipes };
		}
		if (composition.chance.length > 0 && rng() < 0.1) {
			const delta = pickIndex(11) - 5;
			const target = clampChanceTargetActivations(
				composition.chanceTarget + (delta === 0 ? 1 : delta),
			);
			return { ...composition, chanceTarget: target };
		}
		const roleRoll = rng();
		if (roleRoll < 0.5) {
			// 食ごとの本隊。
			const mealIndex = pickIndex(3);
			const members = composition.mains[mealIndex]!;
			const memberKeys = new Set(
				members.map((item) => item.serialize()),
			);
			const candidates = pools.main.filter(
				(item) => !memberKeys.has(item.serialize()),
			);
			const withMain = (
				next: PokemonBoxItem[],
			): DayPlanComposition => {
				const mains = composition.mains.map((team, index) =>
					index === mealIndex ? next : team,
				) as DayPlanComposition["mains"];
				return { ...composition, mains };
			};
			const moveRoll = rng();
			if (moveRoll < 0.2 && members.length > 1) {
				const index = pickIndex(members.length);
				return withMain(members.filter((_, i) => i !== index));
			}
			if (
				moveRoll < 0.4 &&
				members.length < ROLE_CAPS.main &&
				candidates.length > 0
			) {
				return withMain([
					...members,
					candidates[pickIndex(candidates.length)]!,
				]);
			}
			if (members.length === 0 || candidates.length === 0) {
				return composition;
			}
			const next = members.slice();
			next[pickIndex(members.length)] =
				candidates[pickIndex(candidates.length)]!;
			return withMain(next);
		}
		const role: CrewRole =
			roleRoll < 0.62
				? "pot"
				: roleRoll < 0.74
					? "chance"
					: roleRoll < 0.87
						? "vigor"
						: "filler";
		const members = composition[role];
		const memberKeys = new Set(members.map((item) => item.serialize()));
		const candidates = pools[role].filter(
			(item) => !memberKeys.has(item.serialize()),
		);
		const moveRoll = rng();
		if (moveRoll < 0.2 && members.length > 0) {
			const index = pickIndex(members.length);
			return {
				...composition,
				[role]: members.filter((_, i) => i !== index),
			};
		}
		if (
			moveRoll < 0.4 &&
			members.length < ROLE_CAPS[role] &&
			candidates.length > 0
		) {
			return {
				...composition,
				[role]: [...members, candidates[pickIndex(candidates.length)]!],
			};
		}
		if (members.length === 0 || candidates.length === 0) {
			return composition;
		}
		const next = members.slice();
		next[pickIndex(members.length)] =
			candidates[pickIndex(candidates.length)]!;
		return { ...composition, [role]: next };
	};

	const anneal = async (steps: number, cycle: number): Promise<void> => {
		let current = best;
		let currentScore = annealScore(current);
		const baseEfficiency = Math.max(10000, best.efficiency ?? 50000);
		const startTemperature =
			baseEfficiency * 0.012 * Math.pow(0.5, cycle);
		const endTemperature = baseEfficiency * 0.0001;
		for (let step = 0; step < steps; step++) {
			if (evaluator.evaluations >= budget) {
				return;
			}
			let neighbor = randomNeighbor(current.composition);
			if (rng() < 0.15) {
				neighbor = randomNeighbor(neighbor);
			}
			const evaluation = evaluator.evaluate(neighbor);
			if (compareDayPlanEvaluations(evaluation, best) > 0) {
				best = evaluation;
			}
			const score = annealScore(evaluation);
			const delta = score - currentScore;
			const temperature =
				startTemperature *
				Math.pow(
					endTemperature / startTemperature,
					steps <= 1 ? 1 : step / (steps - 1),
				);
			if (delta >= 0 || rng() < Math.exp(delta / temperature)) {
				current = evaluation;
				currentScore = score;
			}
			if (await maybeYield(best)) {
				return;
			}
		}
	};

	const annealCycles = async (): Promise<void> => {
		for (let cycle = 0; cycle < 6; cycle++) {
			if (cancelled || evaluator.evaluations >= budget) {
				return;
			}
			const before = evaluator.evaluations;
			const remaining = budget - before;
			const reserve = Math.min(
				HEAVY_AUTO_DEFAULT_BUDGET,
				Math.ceil(remaining * 0.25),
			);
			const steps = remaining - reserve;
			if (steps <= 0) {
				break;
			}
			await anneal(steps, cycle);
			if (cancelled) {
				return;
			}
			await hillClimb(best, budget);
			if (evaluator.evaluations - before < 10) {
				break;
			}
		}
		if (!cancelled && evaluator.evaluations < budget) {
			await hillClimb(best, budget);
		}
	};

	const hillCap =
		args.annealing === true
			? Math.min(budget, HEAVY_AUTO_DEFAULT_BUDGET)
			: budget;
	for (const start of sortedInitials) {
		if (cancelled || evaluator.evaluations >= hillCap) {
			break;
		}
		await hillClimb(start, hillCap);
	}
	if (!cancelled && evaluator.evaluations < hillCap) {
		await hillClimb(best, hillCap);
	}
	if (args.annealing === true && !cancelled) {
		await annealCycles();
	}
	args.onProgress?.({
		evaluations: evaluator.evaluations,
		budget,
		bestEfficiency: best.efficiency,
	});
	return {
		best,
		initialBest,
		evaluations: evaluator.evaluations,
		budget,
		cancelled,
		poolSizes,
	};
}
