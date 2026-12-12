// 重い自動編成：1料理分の全隊編成を、95%維持シナリオの
// 合算効率（合計表の combinedEfficiency）で探索する。
//
// 位置づけ：表示料理全部の「自動編成」（軽い方）は従来どおりで、
// こちらは合計表セクションから1料理ずつ回す探索。結果は
// 見比べるためのもので、保存済み編成へは書き込まない
// （ユーザーが手で直す前提）。探索は開始時点の編成と
// ボックスのスナップショットに対して行い、実行中に編成が
// 変わっても壊れない。
//
// 元気前提は95維持で固定する。95を切ると翌朝100から
// スタートできず1日限りの編成になってしまうため、毎日
// 繰り返せる編成だけを比べる（61維持・回復隊なしは
// 探索対象にしない）。
//
// 手法：候補の事前スクリーニングで各隊の候補プールを絞り、
// 現在の編成と軽い自動編成の結果を初期解として、全隊横断の
// 1匹入れ替え・人数変更・チャンス目標回数の変更に対する
// 山登りを行う。評価回数の予算で止めるため決定的で
// （同じ入力で同じ結果）、分割実行して進捗を返し、
// 中止もできる。
import {
	applySurplusWorkCredit,
	calculateBoxRecipeResult,
	calculateChanceCrewResult,
	calculateCombinedTables,
	calculateFillerCrewResult,
	calculateNightCrewResult,
	calculatePotVigorPair,
	clampChanceTargetActivations,
	isChanceCrewCandidate,
	isPotCrewCandidate,
	isVigorCrewCandidate,
	prepareAutoCrewCandidates,
	type AutoCrewCandidates,
	type BoxDetailMaps,
	type CombinedScenarioTable,
} from "./box";
import {
	getDailyIngredientDetailMap,
	getRecipeFinalEnergy,
	type PokedayMemberScenarioData,
} from "./Pokeday";
import type { PokemonBoxItem, StrengthParameter } from "./upstream";
import type { PokedayRecipe } from "../data/pokedayRecipes";

/** 探索の変数：全隊の編成＋チャンス目標回数。 */
export type HeavyComposition = {
	/** 本隊（最大5匹）。 */
	main: PokemonBoxItem[];
	/** 鍋隊（最大2匹）。 */
	pot: PokemonBoxItem[];
	/** チャンス隊（最大2匹）。 */
	chance: PokemonBoxItem[];
	/** チャンス隊の目標発動回数（1〜30）。 */
	chanceTarget: number;
	/** 回復隊（最大2匹）。 */
	vigor: PokemonBoxItem[];
	/** すきま隊（最大2匹、モードは自動）。 */
	filler: PokemonBoxItem[];
};

export type HeavyRole = "main" | "pot" | "chance" | "vigor" | "filler";

const ROLE_CAPS: Record<HeavyRole, number> = {
	main: 5,
	pot: 2,
	chance: 2,
	vigor: 2,
	filler: 2,
};

/** 評価の入力（開始時点のスナップショット）。 */
export type HeavyAutoContext = {
	/** 候補になるボックス項目（チェック済み）。 */
	items: PokemonBoxItem[];
	/** レシピ本来の食材（鍋判定用。ON/OFF を見ない）。 */
	recipe: PokedayRecipe;
	/** 本隊の計算に使うレシピ（食材 ON/OFF・スナップショット反映済み）。 */
	teamRecipe: PokedayRecipe;
	/** レシピ側の計算条件。 */
	parameter: StrengthParameter;
	/** おてつだい条件。 */
	helpParameter: StrengthParameter;
	mealCount: 1 | 3;
	/** 鍋の基本容量。 */
	potCapacity: number;
	isGoodCampTicketSet: boolean;
	/**
	 * 夜間編成（ユーザー固定。探索の変数にはしないが、枠の消費・
	 * 生産・マイナス稼働を評価に含める）。
	 */
	nightCrew?: readonly PokemonBoxItem[];
	/** 大成功率（%）。省略時は10。 */
	greatSuccessRatePercent?: number;
	/** 1日供給量マップ（省略時はここで計算する）。 */
	detailMaps?: BoxDetailMaps;
	/** 起きている時間帯ぶんの供給量マップ。 */
	awakeDetailMaps?: BoxDetailMaps;
	/** 元気維持のシナリオ計算キャッシュ（評価をまたいで共有する）。 */
	vigorDataCache?: Map<string, PokedayMemberScenarioData>;
	/** 軽い自動編成の候補事前計算（スクリーニングに使う）。 */
	crewCandidates?: AutoCrewCandidates;
};

/** 編成1つの評価結果（95維持の合計表＋制約の充足状況）。 */
export type HeavyEvaluation = {
	composition: HeavyComposition;
	/** 95維持の合計表。 */
	table: CombinedScenarioTable;
	/** 合算効率（目的関数）。集め切れないとき null。 */
	efficiency: number | null;
	/** 硬い制約（鍋・回復・食材）をすべて満たすか。 */
	feasible: boolean;
	/** 鍋拡張の不足量（0なら満たす。到達不能な編成では正の値）。 */
	potShortfall: number;
	/** 95維持の回復不足ポイント（0なら満たす）。 */
	vigorShortfall: number;
	/** 食材を集め切れるか（本隊LPが解けるか）。 */
	ingredientsFeasible: boolean;
};

/** 隊内の重複を取り除き、人数上限に収める。 */
export function normalizeHeavyComposition(
	composition: HeavyComposition,
): HeavyComposition {
	const dedupe = (items: PokemonBoxItem[], cap: number) => {
		const seen = new Set<string>();
		const result: PokemonBoxItem[] = [];
		for (const item of items) {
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
		main: dedupe(composition.main, ROLE_CAPS.main),
		pot: dedupe(composition.pot, ROLE_CAPS.pot),
		chance: dedupe(composition.chance, ROLE_CAPS.chance),
		chanceTarget: clampChanceTargetActivations(composition.chanceTarget),
		vigor: dedupe(composition.vigor, ROLE_CAPS.vigor),
		filler: dedupe(composition.filler, ROLE_CAPS.filler),
	};
}

/** 編成の同一性キー（隊内の並び順は無視する）。 */
export function heavyCompositionKey(composition: HeavyComposition): string {
	const part = (items: PokemonBoxItem[]) =>
		items
			.map((item) => item.serialize())
			.sort()
			.join(",");
	return [
		part(composition.main),
		part(composition.pot),
		`${part(composition.chance)}@${composition.chanceTarget}`,
		part(composition.vigor),
		part(composition.filler),
	].join("|");
}

/**
 * 評価の優劣比較（a が良ければ正）。硬い制約を優先し、
 * 満たす候補同士では合算効率で比べる。制約を満たす候補が
 * 無い場合は不足量が小さい方を優先する（鍋が到達不能な
 * 場合は到達可能な最大に寄せる、という従来の扱いに合わせる）。
 */
export function compareHeavyEvaluations(
	a: HeavyEvaluation,
	b: HeavyEvaluation,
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
	const effA = a.efficiency ?? Number.NEGATIVE_INFINITY;
	const effB = b.efficiency ?? Number.NEGATIVE_INFINITY;
	if (Math.abs(effA - effB) > 1e-9) {
		return effA - effB;
	}
	if (Math.abs(a.table.totalEnergy - b.table.totalEnergy) > 1e-9) {
		return a.table.totalEnergy - b.table.totalEnergy;
	}
	// 決定的なタイブレーク。
	return heavyCompositionKey(b.composition).localeCompare(
		heavyCompositionKey(a.composition),
	);
}

/**
 * 評価器：既存の合計表計算（95維持のみ）をそのまま使う。
 * 表示側（rowsByGroup）と同じ順序で、鍋⇔回復の相互
 * クレジット、チャンス隊、マイナス稼働、すきま隊の余り
 * 時間、合計表（maintain95 のみ）を計算する。ポケモン
 * ごとの事前計算（供給量マップ・元気シナリオキャッシュ）は
 * context 経由で評価をまたいで共有する。
 */
export function createHeavyEvaluator(context: HeavyAutoContext): {
	evaluate: (composition: HeavyComposition) => HeavyEvaluation;
	/** 実際に計算した評価回数（キャッシュヒットは数えない）。 */
	readonly evaluations: number;
} {
	const finalEnergy = getRecipeFinalEnergy(context.recipe, context.parameter);
	const greatSuccessExpectedEnergy =
		finalEnergy *
		context.mealCount *
		(1 + (context.greatSuccessRatePercent ?? 10) / 100);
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
	const vigorDataCache =
		context.vigorDataCache ?? new Map<string, PokedayMemberScenarioData>();
	const cache = new Map<string, HeavyEvaluation>();
	let evaluations = 0;
	// 夜間隊は固定枠なので、結果は評価をまたいで1回だけ計算する。
	const nightResult = calculateNightCrewResult({
		crew: context.nightCrew ?? [],
		helpParameter: context.helpParameter,
	});

	const evaluate = (raw: HeavyComposition): HeavyEvaluation => {
		const composition = normalizeHeavyComposition(raw);
		const key = heavyCompositionKey(composition);
		const cached = cache.get(key);
		if (cached !== undefined) {
			return cached;
		}
		evaluations += 1;
		const mainResult = calculateBoxRecipeResult({
			items: context.items,
			recipe: context.teamRecipe,
			parameter: context.parameter,
			helpParameter: context.helpParameter,
			mealCount: context.mealCount,
			detailMaps,
			awakeDetailMaps: context.awakeDetailMaps,
			team: composition.main,
		});
		const vigorArgs = {
			team: composition.main,
			recipe: context.teamRecipe,
			mealCount: context.mealCount,
			finalEnergy,
			helpParameter: context.helpParameter,
			crew: composition.vigor,
			dataCache: vigorDataCache,
			maintain95Only: true,
		};
		const { potResult, vigorResult: vigorBase } = calculatePotVigorPair({
			pot: {
				recipe: context.recipe,
				mealCount: context.mealCount,
				baseCapacity: context.potCapacity,
				isGoodCampTicketSet: context.isGoodCampTicketSet,
				crew: composition.pot,
				helpParameter: context.helpParameter,
				mainTeamCredit: mainResult.potExpansionCredit,
			},
			vigor: vigorArgs,
		});
		const chanceResult = calculateChanceCrewResult({
			finalEnergy,
			crew: composition.chance,
			targetActivations: composition.chanceTarget,
			helpParameter: context.helpParameter,
			mainTeamChance: mainResult.mainTeamChanceSources,
			potTeamChance: potResult.mysticalFireChanceSources,
		});
		const vigorResult = applySurplusWorkCredit({
			vigor: vigorArgs,
			vigorResult: vigorBase,
			otherCrewSurplusMembers: [
				...potResult.members,
				...chanceResult.members,
				...nightResult.members,
			],
		});
		const mainDays = vigorResult.maintain95.main.totalDays;
		const usedDays =
			mainDays === null
				? null
				: mainDays +
					potResult.members.reduce((sum, m) => sum + m.hours, 0) / 24 +
					chanceResult.totalCrewHours / 24 +
					vigorResult.maintain95.crew.reduce(
						(sum, m) => sum + m.hours,
						0,
					) /
						24 +
					nightResult.totalDays;
		const fillerResult = calculateFillerCrewResult({
			remainingDays:
				usedDays === null ? null : Math.max(0, 5 - usedDays),
			crew: composition.filler.map((item, slotIndex) => ({
				item,
				slotIndex,
				modeSelection: "auto" as const,
			})),
			helpParameter: context.helpParameter,
			dishParameter: context.parameter,
		});
		const tables = calculateCombinedTables({
			team: composition.main,
			finalEnergy,
			mealCount: context.mealCount,
			recipeIngredients: context.teamRecipe.ingredients,
			greatSuccessExpectedEnergy,
			helpParameter: context.helpParameter,
			dishParameter: context.parameter,
			vigor: vigorResult,
			pot: potResult,
			chance: chanceResult,
			night: nightResult,
			fillers: {
				maintain95: fillerResult,
				maintain61: fillerResult,
				noRecovery: fillerResult,
			},
			scenarios: ["maintain95"],
		});
		const table = tables[0]!;
		const potShortfall = potResult.feasible
			? 0
			: Math.max(0, potResult.remainingShortfall);
		const vigorShortfall = vigorResult.maintain95.crewFeasible
			? 0
			: Math.max(0, vigorResult.maintain95.crewRemainingPoints);
		const ingredientsFeasible =
			mainDays !== null && table.combinedEfficiency !== null;
		const evaluation: HeavyEvaluation = {
			composition,
			table,
			efficiency: table.combinedEfficiency,
			feasible:
				ingredientsFeasible && potShortfall <= 1e-9 && vigorShortfall <= 1e-9,
			potShortfall,
			vigorShortfall,
			ingredientsFeasible,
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

/** スキル（メンバ依存）の所持者か（供給量マップに現れない生産を持つ）。 */
function isMemberDependentSkillHolder(item: PokemonBoxItem): boolean {
	const skillName =
		item.iv.pokemon.skill === "Versatile"
			? item.iv.versatileSkill
			: item.iv.pokemon.skill;
	return (
		skillName === "Extra Helpful S" ||
		skillName === "Helper Boost" ||
		skillName === "Energizing Cheer S (Nuzzle)" ||
		skillName.startsWith("Skill Copy")
	);
}

export type HeavyCandidatePools = Record<HeavyRole, PokemonBoxItem[]>;

/**
 * 候補の事前スクリーニング：各隊の候補プールを絞る。
 * 初期解のメンバーは必ず含める。並びは決定的
 * （スコア降順、同点はシリアライズ文字列順）。
 */
export function screenHeavyCandidates(args: {
	context: HeavyAutoContext;
	initials: HeavyComposition[];
	/** 本隊プールの上限（既定14）。 */
	mainPoolSize?: number;
	/** 各隊プールの上限（既定8）。 */
	crewPoolSize?: number;
}): HeavyCandidatePools {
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
	// 同じシリアライズ文字列の重複は機能的に同一なので1匹に絞る。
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
	const initialOf = (role: HeavyRole) =>
		args.initials.flatMap((composition) => composition[role]);

	// 本隊：レシピ食材の供給スコア＋食材ごとの上位＋
	// スキル（メンバ依存）持ち・おてつだいボーナス持ちを拾う。
	const requirements = context.teamRecipe.ingredients.map((ingredient) => ({
		name: ingredient.name,
		count: ingredient.count * context.mealCount,
	}));
	const mainScored = uniqueItems.map((item) => {
		const detailMap = detailMaps.get(item.id);
		let score = 0;
		for (const requirement of requirements) {
			const supply = detailMap?.[requirement.name]?.total ?? 0;
			score += Math.min(2, supply / Math.max(1, requirement.count));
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
	const mainPool = byScore(mainScored, mainPoolSize, initialOf("main"));
	// 食材ごとの上位が漏れていたら足す（その食材しか出せない
	// ポケモンを落とさないため）。
	const mainIncluded = new Set(mainPool.map((item) => item.serialize()));
	for (const requirement of requirements) {
		const top = uniqueItems
			.map((item) => ({
				item,
				supply: detailMaps.get(item.id)?.[requirement.name]?.total ?? 0,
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

	// 各隊：発動レート×1回分の量（回復隊は人数倍の目安も含む）と
	// すきま隊の自動モードエナジーで絞る。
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
		initialOf("pot").filter(isPotCrewCandidate),
	);
	const chancePool = byScore(
		crewCandidates.chance.map((entry) => ({
			item: entry.item,
			score:
				entry.amount * rateScore(entry.rates) +
				(fillerEnergy.get(entry.item.serialize()) ?? 0) / 20000,
		})),
		crewPoolSize,
		initialOf("chance").filter(isChanceCrewCandidate),
	);
	const vigorPool = byScore(
		crewCandidates.vigor.map((entry) => ({
			item: entry.item,
			score:
				entry.info.amount * rateScore(entry.rates) +
				(fillerEnergy.get(entry.item.serialize()) ?? 0) / 20000,
		})),
		crewPoolSize,
		initialOf("vigor").filter(isVigorCrewCandidate),
	);
	const fillerPool = byScore(
		crewCandidates.filler.map((entry) => ({
			item: entry.item,
			score: entry.autoEnergyPerDay,
		})),
		crewPoolSize,
		initialOf("filler"),
	);
	return {
		main: mainPool,
		pot: potPool,
		chance: chancePool,
		vigor: vigorPool,
		filler: fillerPool,
	};
}

export type HeavySearchProgress = {
	/** これまでの実評価回数。 */
	evaluations: number;
	/** 評価回数の予算。 */
	budget: number;
	/** 現時点の最良の合算効率（出せないとき null）。 */
	bestEfficiency: number | null;
};

export type HeavySearchResult = {
	/** 探索結果（最良の編成とその評価）。 */
	best: HeavyEvaluation;
	/** 初期解のうち最良だったもの。 */
	initialBest: HeavyEvaluation;
	/** 実評価回数。 */
	evaluations: number;
	/** 評価回数の予算。 */
	budget: number;
	/** 中止されたか（true なら途中までの最良を返す）。 */
	cancelled: boolean;
	/** スクリーニング後の候補プールの大きさ。 */
	poolSizes: Record<HeavyRole, number>;
};

/**
 * 既定の評価予算。実測（代表フィクスチャ・デスクトップ）では
 * 評価1回が約7msで、480回で約3.4秒。iPhone ではその数倍
 * かかる想定だが、バックグラウンド分割実行で現在の編成を
 * 眺めながら待てる形にする。
 */
export const HEAVY_AUTO_DEFAULT_BUDGET = 480;

/**
 * 山登り探索。初期解（現在の編成・軽い自動編成）から始め、
 * 全隊横断の近傍（1匹入れ替え・追加・削除・チャンス目標
 * 回数の変更）を評価して、改善があれば移る。近傍の評価順は
 * 決定的で、予算は評価回数で数えるため、同じ入力では
 * 同じ結果になる。分割実行：一定回数の評価ごとに
 * yieldControl で制御を返し、進捗を通知する。
 */
export async function searchHeavyAuto(args: {
	context: HeavyAutoContext;
	initials: HeavyComposition[];
	budget?: number;
	onProgress?: (progress: HeavySearchProgress) => void;
	shouldCancel?: () => boolean;
	/** 分割実行の譲り先（省略時は setTimeout 0）。 */
	yieldControl?: () => Promise<void>;
}): Promise<HeavySearchResult> {
	const budget = args.budget ?? HEAVY_AUTO_DEFAULT_BUDGET;
	const yieldControl =
		args.yieldControl ??
		(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
	const evaluator = createHeavyEvaluator(args.context);
	const initials = args.initials.map(normalizeHeavyComposition);
	const pools = screenHeavyCandidates({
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

	let cancelled = false;
	let sinceYield = 0;
	const maybeYield = async (best: HeavyEvaluation): Promise<boolean> => {
		sinceYield += 1;
		if (sinceYield < 20) {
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

	// 初期解を評価し、良い方を起点にする。もう一方も
	// 山登りの起点として後で使う（局所解の回避）。
	const initialEvaluations = initials.map((composition) =>
		evaluator.evaluate(composition),
	);
	const sortedInitials = initialEvaluations
		.slice()
		.sort((a, b) => compareHeavyEvaluations(b, a));
	const initialBest = sortedInitials[0]!;
	let best = initialBest;

	const neighborsOf = function* (
		composition: HeavyComposition,
	): Generator<HeavyComposition> {
		// 評価順：チャンス目標回数と各隊を先に、本隊の
		// 入れ替え（近傍が最も多い）を後に回す。予算で
		// 近傍の途中で止まっても、安い変更の改善を取りこぼし
		// にくくするため。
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
		for (const role of ["pot", "chance", "vigor", "filler", "main"] as HeavyRole[]) {
			const members = composition[role];
			const memberKeys = new Set(members.map((item) => item.serialize()));
			// 削除（人数を減らす）。
			for (let index = 0; index < members.length; index++) {
				yield {
					...composition,
					[role]: members.filter((_, i) => i !== index),
				};
			}
			// 追加（人数を増やす）。
			if (members.length < ROLE_CAPS[role]) {
				for (const candidate of pools[role]) {
					if (!memberKeys.has(candidate.serialize())) {
						yield { ...composition, [role]: [...members, candidate] };
					}
				}
			}
			// 入れ替え。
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
	};

	const hillClimb = async (start: HeavyEvaluation): Promise<void> => {
		let current = start;
		for (;;) {
			let improved: HeavyEvaluation | null = null;
			for (const neighbor of neighborsOf(current.composition)) {
				if (evaluator.evaluations >= budget) {
					return;
				}
				const evaluation = evaluator.evaluate(neighbor);
				if (compareHeavyEvaluations(evaluation, best) > 0) {
					best = evaluation;
				}
				if (
					compareHeavyEvaluations(evaluation, current) > 0 &&
					(improved === null ||
						compareHeavyEvaluations(evaluation, improved) > 0)
				) {
					improved = evaluation;
				}
				if (await maybeYield(best)) {
					return;
				}
			}
			if (improved === null) {
				return;
			}
			current = improved;
		}
	};

	for (const start of sortedInitials) {
		if (cancelled || evaluator.evaluations >= budget) {
			break;
		}
		await hillClimb(start);
	}
	// 予算が余っていれば、最良解からもう一度登る
	// （別の初期解からの到達で近傍が変わる場合の取りこぼし防止）。
	if (!cancelled && evaluator.evaluations < budget) {
		await hillClimb(best);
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
