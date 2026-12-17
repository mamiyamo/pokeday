// 自動編成（480回試行／2400回試行）：1料理分の全隊編成を、
// 95%維持シナリオの合算効率（合計表の combinedEfficiency）で
// 探索する。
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
// 山登りを行う（480回試行）。2400回試行は、まず480回試行と
// 同じ山登りを行い、その最良解を出発点に焼きなまし法
// （温度を下げながら悪化する手も確率的に受け入れる）で
// 局所最適を抜けて、最後に山登りで仕上げる長時間版。
// 焼きなましの乱数は固定シードで、評価回数の予算で止める
// ため決定的（同じ入力で同じ結果）。分割実行して進捗を
// 返し、中止もできる。
import {
	calculateBoxRecipeResult,
	calculateCombinedTables,
	calculateFillerCrewResult,
	fillerHelpingBonusExpectedCount,
	calculateNightChanceSources,
	calculateNightCrewResult,
	calculateSupportCrews,
	clampChanceTargetActivations,
	isChanceCrewCandidate,
	isPotCrewCandidate,
	isVigorCrewCandidate,
	prepareAutoCrewCandidates,
	splitWindowUsage,
	type AutoCrewCandidates,
	type BoxDetailMaps,
	type CombinedScenarioTable,
	type CombinedTableRow,
	type CrewMemberDataCache,
	type NightRecipientYieldCache,
} from "./box";
import {
	getAwakeAsleepWindow,
	getDailyIngredientDetailMap,
	getRecipeFinalEnergy,
	type AwakeAsleepWindow,
	type PokedayMemberScenarioData,
} from "./Pokeday";
import type {
	IngredientName,
	PokemonBoxItem,
	StrengthParameter,
} from "./upstream";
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
	/** 回復隊（最大1匹）。 */
	vigor: PokemonBoxItem[];
	/** すきま隊（最大2匹、モードは自動）。 */
	filler: PokemonBoxItem[];
	/**
	 * 備蓄する食材（集めなくてよい種類）。オプションの
	 * 備蓄種類数が0のときは空。探索中は種類数ぶんを
	 * 常に保持し、入れ替えの手で組み合わせを動かす。
	 */
	stockpiledIngredients?: IngredientName[];
};

export type HeavyRole = "main" | "pot" | "chance" | "vigor" | "filler";

const ROLE_CAPS: Record<HeavyRole, number> = {
	main: 5,
	pot: 2,
	chance: 2,
	vigor: 1,
	filler: 2,
};

/**
 * 自動編成のオプション（480回試行・2400回試行共通）。
 * 実行開始時点の値でスナップショットし、探索中は固定する。
 */
export type HeavyAutoOptions = {
	/**
	 * 1匹の稼働上限（日）。null は上限なし（従来）。
	 * 本隊1匹の割り当て日数の上限として効くのに加え、
	 * 同一個体の全隊合計（鍋・チャンス・回復・すきま・
	 * 夜間隊を含む）でも、起き時間は awakeHours × 上限、
	 * 寝時間は asleepHours × 上限を超えられない制約に
	 * なる。各隊の稼働は起き時間を先に使う分解のため、
	 * 隊を分けて日中レートを何度も使う編成は不足扱いに
	 * なる（超過分を夜間レートで計算し直すことはしない）。
	 */
	workDaysCap: number | null;
	/**
	 * 備蓄する食材の種類数。null は「スイッチ通り（従来）」で、
	 * 料理画面の集める／持ち越しスイッチのまま計算する。
	 * 数値のときは、料理に必要な全食材の中から合計その
	 * 種類数ぶんを「集めなくてよい」ものとして計算し、
	 * どの種類を備蓄するかは探索が全食材から選び直す
	 * （手動スイッチの持ち越しは数えない。0種類は全食材を
	 * 集める前提）。レシピの食材種類数を超えた分は切り捨てる。
	 */
	stockpileCount: number | null;
};

/** オプションの既定値（従来の挙動と完全に同じ）。 */
export const DEFAULT_HEAVY_AUTO_OPTIONS: HeavyAutoOptions = {
	workDaysCap: null,
	stockpileCount: null,
};

/** オプションの保存キー（全体設定。プロファイルとは独立）。 */
export const HEAVY_AUTO_OPTIONS_STORAGE_KEY = "PokedayHeavyAutoOptions";

/** 選択できる稼働上限（日）。null は上限なし。 */
export const HEAVY_AUTO_WORK_DAYS_CAPS: readonly (number | null)[] = [
	null,
	1,
	1.5,
	2,
];

/**
 * 合算効率の分母の下限（人日）。合計がこれ未満の編成は
 * 分母をこの値に切り上げて評価する。すきま隊を空にして
 * 合計を縮めても効率は上がらず、すきまに生産のある
 * ポケモンを入れれば分子が増える分だけ得になるため、
 * 探索が自然にすきまを埋める（「5日未満ですきま隊なし」
 * が最適解になるのを防ぐ）。
 */
export const HEAVY_AUTO_EFFICIENCY_FLOOR_DAYS = 5;

/** オプションを正規化する（壊れた値は既定に寄せる）。 */
export function normalizeHeavyAutoOptions(
	options: Partial<HeavyAutoOptions> | undefined,
): HeavyAutoOptions {
	const cap = options?.workDaysCap;
	const count = options?.stockpileCount;
	return {
		workDaysCap:
			cap === 1 || cap === 1.5 || cap === 2 ? cap : null,
		stockpileCount:
			typeof count === "number" && Number.isFinite(count)
				? Math.max(0, Math.floor(count))
				: null,
	};
}

/** 保存済みオプションを読み込む。無い・壊れている場合は既定。 */
export function loadHeavyAutoOptions(): HeavyAutoOptions {
	try {
		if (typeof globalThis.localStorage === "undefined") {
			return { ...DEFAULT_HEAVY_AUTO_OPTIONS };
		}
		const raw = globalThis.localStorage.getItem(
			HEAVY_AUTO_OPTIONS_STORAGE_KEY,
		);
		if (raw === null) {
			return { ...DEFAULT_HEAVY_AUTO_OPTIONS };
		}
		const parsed: unknown = JSON.parse(raw);
		if (typeof parsed !== "object" || parsed === null) {
			return { ...DEFAULT_HEAVY_AUTO_OPTIONS };
		}
		return normalizeHeavyAutoOptions(
			parsed as Partial<HeavyAutoOptions>,
		);
	} catch {
		return { ...DEFAULT_HEAVY_AUTO_OPTIONS };
	}
}

/** オプションを保存する（保存できない環境では諦める）。 */
export function saveHeavyAutoOptions(options: HeavyAutoOptions): void {
	try {
		if (typeof globalThis.localStorage === "undefined") {
			return;
		}
		globalThis.localStorage.setItem(
			HEAVY_AUTO_OPTIONS_STORAGE_KEY,
			JSON.stringify(normalizeHeavyAutoOptions(options)),
		);
	} catch {
		// 保存できない環境では諦める。
	}
}

/**
 * 備蓄の初期組み合わせ：必要個数の多い食材から種類数ぶん
 * （同点はレシピの並び順）。表示はレシピの並び順にそろえる。
 * 探索の入れ替えで、より良い組み合わせがあれば移る。
 */
export function initialStockpiledIngredients(
	recipe: PokedayRecipe,
	stockpileCount: number,
): IngredientName[] {
	const count = Math.min(
		Math.max(0, Math.floor(stockpileCount)),
		recipe.ingredients.length,
	);
	if (count === 0) {
		return [];
	}
	const heaviest = recipe.ingredients
		.map((ingredient, index) => ({ ingredient, index }))
		.sort(
			(a, b) =>
				b.ingredient.count - a.ingredient.count || a.index - b.index,
		)
		.slice(0, count)
		.map((entry) => entry.ingredient.name);
	const chosen = new Set(heaviest);
	return recipe.ingredients
		.map((ingredient) => ingredient.name)
		.filter((name) => chosen.has(name));
}

/** 評価の入力（開始時点のスナップショット）。 */
export type HeavyAutoContext = {
	/** 候補になるボックス項目（チェック済み）。 */
	items: PokemonBoxItem[];
	/** レシピ本来の食材（鍋判定用。ON/OFF を見ない）。 */
	recipe: PokedayRecipe;
	/**
	 * 本隊の計算に使うレシピ（開始時点の集める／持ち越し
	 * スイッチ反映済み）。軽い自動編成スナップショットの
	 * 食材の顔ぶれではなく現在のスイッチを使うことで、
	 * 結果どおりに手動編成したときの表示と数字を合わせる。
	 */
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
	/** 自動編成のオプション（開始時点のスナップショット）。 */
	options?: HeavyAutoOptions;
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
	/**
	 * 合算効率（目的関数）。集め切れないとき null。
	 * 合計5人日未満の編成では分母を5人日に切り上げた値
	 * （table.combinedEfficiency と同じ）。
	 */
	efficiency: number | null;
	/** 硬い制約（鍋・回復・食材・稼働上限）をすべて満たすか。 */
	feasible: boolean;
	/** 鍋拡張の不足量（0なら満たす。到達不能な編成では正の値）。 */
	potShortfall: number;
	/** 95維持の回復不足ポイント（0なら満たす）。 */
	vigorShortfall: number;
	/**
	 * 稼働上限の超過時間（時間）。同一個体の全隊合計で、
	 * 起き時間・寝時間それぞれの予算（時間帯の長さ × 上限）を
	 * 超えた分を全個体で合計したもの。0なら満たす。
	 * 上限なしのときは常に0。
	 */
	workCapExcessHours: number;
	/** 食材を集め切れるか（本隊LPが解けるか）。 */
	ingredientsFeasible: boolean;
};

/**
 * 隊内の重複を取り除き、人数上限に収める。鍋・チャンス・
 * 回復隊は対象外スキル持ちも落とす。各隊の結果計算は
 * 対象外メンバーを黙って除外するため、初期解（保存済み枠）に
 * 対象外が残っていると、結果の編成表示には出るのに合計表には
 * 行が無く、手動ピッカーでも選べない編成になってしまう。
 * 正規化の時点で落として、編成表示・合計表・手動編成を
 * 一致させる（数字自体は対象外メンバーが元々数えられて
 * いないため変わらない）。
 */
export function normalizeHeavyComposition(
	composition: HeavyComposition,
): HeavyComposition {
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
		main: dedupe(composition.main, ROLE_CAPS.main),
		pot: dedupe(composition.pot, ROLE_CAPS.pot, isPotCrewCandidate),
		chance: dedupe(
			composition.chance,
			ROLE_CAPS.chance,
			isChanceCrewCandidate,
		),
		chanceTarget: clampChanceTargetActivations(composition.chanceTarget),
		vigor: dedupe(composition.vigor, ROLE_CAPS.vigor, isVigorCrewCandidate),
		filler: dedupe(composition.filler, ROLE_CAPS.filler),
		stockpiledIngredients: [
			...new Set(composition.stockpiledIngredients ?? []),
		],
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
		// 備蓄が空のときは何も足さない（従来のキーと完全一致）。
		...((composition.stockpiledIngredients ?? []).length > 0
			? [[...(composition.stockpiledIngredients ?? [])].sort().join(",")]
			: []),
	].join("|");
}

/**
 * 稼働上限に対する超過時間（時間）を合計表の行から求める。
 * 同一個体（item.id で判定。顔ぶれの無料分と同じ）の行を
 * 全隊で集計し、起き時間・寝時間それぞれについて
 * 「時間帯の長さ × 上限」を超えた分を合計する。
 * 各行の起き・寝分解は生産レートの分解と同じ
 * splitWindowUsage（起き時間を先に使う）で、本隊は
 * 日数 × 24時間、各隊は稼働時間を分解する。夜間隊は
 * 寝時間だけを消費する（行の日数 × 24時間がそのまま
 * 寝時間）。日数が出ていない行（本隊が集め切れない場合）
 * は数えない（その候補は食材不足で既に最下位になる）。
 */
export function calculateWorkCapExcessHours(
	rows: readonly Pick<CombinedTableRow, "item" | "role" | "days">[],
	window: AwakeAsleepWindow,
	workDaysCap: number,
): number {
	const usageByItemId = new Map<
		number,
		{ awakeUsed: number; asleepUsed: number }
	>();
	for (const row of rows) {
		if (row.days === null || row.days <= 0) {
			continue;
		}
		const hours = row.days * 24;
		const usage =
			row.role === "night"
				? { awakeUsed: 0, asleepUsed: hours }
				: splitWindowUsage(hours, window.awakeHours, window.asleepHours);
		const total = usageByItemId.get(row.item.id) ?? {
			awakeUsed: 0,
			asleepUsed: 0,
		};
		total.awakeUsed += usage.awakeUsed;
		total.asleepUsed += usage.asleepUsed;
		usageByItemId.set(row.item.id, total);
	}
	let excess = 0;
	for (const total of usageByItemId.values()) {
		excess +=
			Math.max(0, total.awakeUsed - window.awakeHours * workDaysCap) +
			Math.max(0, total.asleepUsed - window.asleepHours * workDaysCap);
	}
	return excess;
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
	// 連隊・すきま隊の要員生産データ（おてぼ人数ごと）の
	// キャッシュ。評価をまたいで使い回し、連隊の反復でも
	// 同じ人数の再計算を避ける（おてつだい条件は評価器で固定）。
	const memberDataCache: CrewMemberDataCache = new Map();
	const cache = new Map<string, HeavyEvaluation>();
	let evaluations = 0;
	// 夜間隊は固定枠なので、結果は評価をまたいで1回だけ計算する。
	const nightResult = calculateNightCrewResult({
		crew: context.nightCrew ?? [],
		helpParameter: context.helpParameter,
	});
	const nightChanceSources = calculateNightChanceSources({
		crew: context.nightCrew ?? [],
		helpParameter: context.helpParameter,
	});
	const nightRecipientYieldCache: NightRecipientYieldCache = new Map();
	// オプション（開始時点のスナップショット）。備蓄が数値指定の
	// ときは料理に必要な全食材が候補で、種類数は全食材の
	// 種類数で頭打ちする。null（スイッチ通り）では備蓄なし。
	const options = normalizeHeavyAutoOptions(context.options);
	const stockpileCandidates = context.recipe.ingredients.map(
		(ingredient) => ingredient.name,
	);
	const stockpileCount =
		options.stockpileCount === null
			? 0
			: Math.min(
				options.stockpileCount,
				stockpileCandidates.length,
			);

	const evaluate = (raw: HeavyComposition): HeavyEvaluation => {
		const normalized = normalizeHeavyComposition(raw);
		// 備蓄は全食材の中から、種類数ぶんまで。
		// 並びはレシピの順にそろえる（表示とキーの安定のため）。
		const stockpiledSet = new Set(
			normalized.stockpiledIngredients ?? [],
		);
		const stockpiledIngredients = stockpileCandidates
			.filter((name) => stockpiledSet.has(name))
			.slice(0, stockpileCount);
		const composition: HeavyComposition = {
			...normalized,
			stockpiledIngredients,
		};
		// 備蓄食材は集めなくてよいものとして本隊の必要量から
		// 外す。料理エナジー（finalEnergy）と鍋隊の必要量は
		// レシピ本来のまま。備蓄食材を他隊が集めた分は、
		// 持ち越しスイッチと同じくレシピ外あまりとして
		// 鍋の隙間エナジーになる（合計表の recipeIngredients
		// からも外すため）。
		const stockpiled = new Set(stockpiledIngredients);
		// 数値指定のときは手動スイッチを見ず、全食材から備蓄分を
		// 引いたものが集める対象（0種類なら全食材）。
		const effectiveRecipe: PokedayRecipe =
			options.stockpileCount === null
				? context.teamRecipe
				: {
					...context.recipe,
					ingredients: context.recipe.ingredients.filter(
						(ingredient) => !stockpiled.has(ingredient.name),
					),
				};
		const key = heavyCompositionKey(composition);
		const cached = cache.get(key);
		if (cached !== undefined) {
			return cached;
		}
		evaluations += 1;
		const mainResult = calculateBoxRecipeResult({
			items: context.items,
			recipe: effectiveRecipe,
			parameter: context.parameter,
			helpParameter: context.helpParameter,
			mealCount: context.mealCount,
			detailMaps,
			awakeDetailMaps: context.awakeDetailMaps,
			team: composition.main,
		});
		// 鍋・チャンス・回復は「連隊」としてまとめて計算する
		// （表示側と同じ calculateSupportCrews。評価＝表示）。
		// 必要回復量の顔ぶれは全隊分を渡す（本隊・回復隊は
		// 元気維持の計算の中で、すきま隊は割り当て込みで数える）。
		const supportResult = calculateSupportCrews({
			pot: {
				recipe: context.recipe,
				mealCount: context.mealCount,
				baseCapacity: context.potCapacity,
				isGoodCampTicketSet: context.isGoodCampTicketSet,
				crew: composition.pot,
				helpParameter: context.helpParameter,
				mainTeamCredit: mainResult.potExpansionCredit,
			},
			chance: {
				finalEnergy,
				crew: composition.chance,
				targetActivations: composition.chanceTarget,
				helpParameter: context.helpParameter,
				mainTeamChance: mainResult.mainTeamChanceSources,
				nightTeamChance: nightChanceSources,
			},
			vigor: {
				team: composition.main,
				recipe: effectiveRecipe,
				mealCount: context.mealCount,
				finalEnergy,
				helpParameter: context.helpParameter,
				crew: composition.vigor,
				dataCache: vigorDataCache,
				maintain95Only: true,
				// 1匹の稼働上限（オプション）。結果タブの表もこの
				// 評価の表をそのまま出すため、評価と表示は一致する。
				mainWorkDaysCap: options.workDaysCap ?? undefined,
			},
			extraSurplusMembers: nightResult.members,
			extraFaceWorkDays: nightResult.members.map((member) => ({
				item: member.item,
				days: member.hours / 24,
			})),
			fillerFace: {
				crew: composition.filler.map((item, slotIndex) => ({
					item,
					slotIndex,
					modeSelection: "auto" as const,
				})),
				extraUsedDays: nightResult.totalDays,
				dishParameter: context.parameter,
			},
			mainWorkHours: composition.main.map((item, index) => ({
				item,
				hours: mainResult.hoursByPokemon[index] ?? 0,
			})),
			memberDataCache,
		});
		const { potResult, chanceResult, vigorResult } = supportResult;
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
			// 期待所持者数：残りの枠が本隊＋連隊のメンバーで
			// 埋まっている前提（表示側と同じ母集団）。
			helpingBonusExpectedCount: fillerHelpingBonusExpectedCount({
				fillerItems: composition.filler,
				pool: [
					...composition.main.map((item, index) => ({
						item,
						hours:
							(vigorResult.maintain95.main.workDaysByPokemon[
								index
							] ?? 0) * 24,
					})),
					...supportResult.supportMembers,
				],
			}),
			memberDataCache,
		});
		const tables = calculateCombinedTables({
			team: composition.main,
			finalEnergy,
			mealCount: context.mealCount,
			recipeIngredients: effectiveRecipe.ingredients,
			greatSuccessExpectedEnergy,
			helpParameter: context.helpParameter,
			dishParameter: context.parameter,
			vigor: vigorResult,
			pot: potResult,
			chance: chanceResult,
			night: nightResult,
			nightRecipientYieldCache,
			fillers: {
				maintain95: fillerResult,
				maintain61: fillerResult,
				noRecovery: fillerResult,
			},
			scenarios: ["maintain95"],
		});
		const rawTable = tables[0]!;
		// 合算効率の分母は5人日を下回らないようにする
		// （HEAVY_AUTO_EFFICIENCY_FLOOR_DAYS の説明参照）。
		// 結果タブはこの表をそのまま出すため、評価と表示の
		// 効率は一致する。制約判定や不足量には影響しない。
		const flooredToFiveDays =
			rawTable.totalDays !== null &&
			rawTable.totalDays > 0 &&
			rawTable.totalDays < HEAVY_AUTO_EFFICIENCY_FLOOR_DAYS;
		const table: CombinedScenarioTable = flooredToFiveDays
			? {
				...rawTable,
				combinedEfficiency:
					rawTable.totalEnergy / HEAVY_AUTO_EFFICIENCY_FLOOR_DAYS,
				combinedEfficiencyFlooredToFiveDays: true,
			}
			: rawTable;
		const potShortfall = potResult.feasible
			? 0
			: Math.max(0, potResult.remainingShortfall);
		const vigorShortfall = vigorResult.maintain95.crewFeasible
			? 0
			: Math.max(0, vigorResult.maintain95.crewRemainingPoints);
		const ingredientsFeasible =
			mainDays !== null && table.combinedEfficiency !== null;
		// 稼働上限は同一個体の全隊合計にも効く。合計表の行は
		// 評価と結果タブで共通なので、行から集計すれば
		// 評価と表示の条件が一致する。上限なしでは常に0で、
		// 従来の評価と完全に一致する。
		const workCapExcessHours =
			options.workDaysCap === null
				? 0
				: calculateWorkCapExcessHours(
					table.rows,
					getAwakeAsleepWindow(context.helpParameter),
					options.workDaysCap,
				);
		const evaluation: HeavyEvaluation = {
			composition,
			table,
			efficiency: table.combinedEfficiency,
			feasible:
				ingredientsFeasible &&
				potShortfall <= 1e-9 &&
				vigorShortfall <= 1e-9 &&
				workCapExcessHours <= 1e-9,
			potShortfall,
			vigorShortfall,
			workCapExcessHours,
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
		skillName === "Skillful Help S" ||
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
	// 備蓄が数値指定のときは全食材が集める対象になり得るため、
	// 候補の絞り込みも全食材基準にする。
	const screeningRecipe =
		normalizeHeavyAutoOptions(context.options).stockpileCount === null
			? context.teamRecipe
			: context.recipe;
	const requirements = screeningRecipe.ingredients.map((ingredient) => ({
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
	/** 探索に使ったオプション（備蓄種類数は実効値）。 */
	options: HeavyAutoOptions;
};

/**
 * 既定の評価予算（480回試行）。実測（代表フィクスチャ・
 * デスクトップ）では評価1回が約7msで、480回で約3.4秒。
 * iPhone ではその数倍かかる想定だが、バックグラウンド
 * 分割実行で現在の編成を眺めながら待てる形にする。
 */
export const HEAVY_AUTO_DEFAULT_BUDGET = 480;

/** 焼きなまし版（2400回試行）の評価予算。 */
export const HEAVY_AUTO_ANNEALING_BUDGET = 2400;

/** 合計表セクションの自動編成の種類（山登りのみ／焼きなまし追加）。 */
export type HeavyAutoVariant = "hill" | "anneal";

/** 種類ごとの表示名・評価予算・焼きなましの有無（UIと共通）。 */
export const HEAVY_AUTO_VARIANTS: Record<
	HeavyAutoVariant,
	{ label: string; budget: number; annealing: boolean }
> = {
	hill: {
		label: "自動編成（480回試行）",
		budget: HEAVY_AUTO_DEFAULT_BUDGET,
		annealing: false,
	},
	anneal: {
		label: "自動編成（2400回試行）",
		budget: HEAVY_AUTO_ANNEALING_BUDGET,
		annealing: true,
	},
};

/**
 * 山登り探索。初期解（現在の編成・軽い自動編成）から始め、
 * 全隊横断の近傍（1匹入れ替え・追加・削除・チャンス目標
 * 回数の変更）を評価して、改善があれば移る。近傍の評価順は
 * 決定的で、予算は評価回数で数えるため、同じ入力では
 * 同じ結果になる。分割実行：一定回数の評価ごとに
 * yieldControl で制御を返し、進捗を通知する。
 *
 * annealing が true のとき（2400回試行）は、まず予算480回で
 * 上記と同じ山登りを行い（480回試行の結果を下回らない）、
 * 残りの予算で焼きなまし＋山登りの仕上げを繰り返す。
 * 焼きなましの乱数は固定シードのため決定的。
 */
export async function searchHeavyAuto(args: {
	context: HeavyAutoContext;
	initials: HeavyComposition[];
	budget?: number;
	/** 焼きなまし法を加えるか（2400回試行）。省略時は山登りのみ。 */
	annealing?: boolean;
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
	// 備蓄の組み合わせも探索の変数。種類数はオプションで
	// 固定し、初期解は必要個数の多い食材から始めて、
	// 入れ替えの手で組み合わせを動かす。
	const searchOptions = normalizeHeavyAutoOptions(args.context.options);
	const stockpileCandidates = args.context.recipe.ingredients.map(
		(ingredient) => ingredient.name,
	);
	const stockpileCount =
		searchOptions.stockpileCount === null
			? 0
			: Math.min(
				searchOptions.stockpileCount,
				stockpileCandidates.length,
			);
	const initialStockpile = initialStockpiledIngredients(
		args.context.recipe,
		stockpileCount,
	);
	const initials = args.initials.map((initial) => {
		const normalized = normalizeHeavyComposition(initial);
		const valid = stockpileCandidates.filter((name) =>
			(normalized.stockpiledIngredients ?? []).includes(name),
		);
		return {
			...normalized,
			stockpiledIngredients:
				valid.length === stockpileCount ? valid : initialStockpile,
		};
	});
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
		// 備蓄する食材の入れ替え（種類数は固定）。
		if (stockpileCount > 0) {
			const stockpiled = composition.stockpiledIngredients ?? [];
			const stockpiledSet = new Set(stockpiled);
			for (const out of stockpiled) {
				for (const into of stockpileCandidates) {
					if (stockpiledSet.has(into)) {
						continue;
					}
					yield {
						...composition,
						stockpiledIngredients: stockpileCandidates.filter(
							(name) =>
								name === into ||
								(name !== out && stockpiledSet.has(name)),
						),
					};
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

	const hillClimb = async (
		start: HeavyEvaluation,
		cap: number,
	): Promise<void> => {
		let current = start;
		for (;;) {
			let improved: HeavyEvaluation | null = null;
			for (const neighbor of neighborsOf(current.composition)) {
				if (evaluator.evaluations >= cap) {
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

	/**
	 * 焼きなましのスコア（大きいほど良い）。合算効率を主とし、
	 * 硬い制約の不足にペナルティを課す。食材を集め切れない
	 * 編成は合算効率が出ないため、総エナジーを割り引いた値で
	 * 代用して、崖にならず緩やかに不利になるようにする
	 * （最良解の判定自体は compareHeavyEvaluations の
	 * 辞書式比較で行うため、制約を満たす解があれば
	 * 満たさない解が結果になることはない）。
	 */
	const annealScore = (evaluation: HeavyEvaluation): number => {
		const base =
			evaluation.efficiency ?? evaluation.table.totalEnergy / 20;
		return (
			base -
			300 * evaluation.potShortfall -
			50 * evaluation.vigorShortfall -
			// 稼働上限の超過は1時間あたり2000。初期温度
			// （合算効率の約1.2%）と同程度の悪化として、
			// 序盤は越えられても終盤は避ける大きさにする。
			2000 * evaluation.workCapExcessHours
		);
	};

	// 固定シードの擬似乱数（mulberry32）。同じ入力では
	// 手の選び方も受け入れ判定も同じ列になる。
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

	/** ランダムな近傍を1つ作る（山登りと同じ近傍の種類）。 */
	const randomNeighbor = (
		composition: HeavyComposition,
	): HeavyComposition => {
		// 備蓄する食材の入れ替え（種類数は固定）。備蓄なしの
		// ときは乱数を消費しない（従来の手の列と一致させる）。
		if (
			stockpileCount > 0 &&
			stockpileCount < stockpileCandidates.length &&
			rng() < 0.08
		) {
			const stockpiled = composition.stockpiledIngredients ?? [];
			const stockpiledSet = new Set(stockpiled);
			const outside = stockpileCandidates.filter(
				(name) => !stockpiledSet.has(name),
			);
			if (stockpiled.length > 0 && outside.length > 0) {
				const out = stockpiled[pickIndex(stockpiled.length)]!;
				const into = outside[pickIndex(outside.length)]!;
				return {
					...composition,
					stockpiledIngredients: stockpileCandidates.filter(
						(name) =>
							name === into || (name !== out && stockpiledSet.has(name)),
					),
				};
			}
		}
		// チャンス目標回数の変更（チャンス隊がいるときだけ）。
		if (composition.chance.length > 0 && rng() < 0.12) {
			const delta = pickIndex(11) - 5;
			const target = clampChanceTargetActivations(
				composition.chanceTarget + (delta === 0 ? 1 : delta),
			);
			return { ...composition, chanceTarget: target };
		}
		// 隊の選択：本隊は近傍が多く効きも大きいので重めに。
		const roleRoll = rng();
		const role: HeavyRole =
			roleRoll < 0.4
				? "main"
				: roleRoll < 0.52
					? "pot"
					: roleRoll < 0.64
						? "chance"
						: roleRoll < 0.8
							? "vigor"
							: "filler";
		const members = composition[role];
		const memberKeys = new Set(members.map((item) => item.serialize()));
		const candidates = pools[role].filter(
			(item) => !memberKeys.has(item.serialize()),
		);
		const moveRoll = rng();
		// 削除（本隊は最低1匹残す）。
		const minMembers = role === "main" ? 1 : 0;
		if (moveRoll < 0.2 && members.length > minMembers) {
			const index = pickIndex(members.length);
			return {
				...composition,
				[role]: members.filter((_, i) => i !== index),
			};
		}
		// 追加（上限未満で候補があるとき）。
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
		// 入れ替え（候補が無い・空の隊では何もしない）。
		if (members.length === 0 || candidates.length === 0) {
			return composition;
		}
		const next = members.slice();
		next[pickIndex(members.length)] =
			candidates[pickIndex(candidates.length)]!;
		return { ...composition, [role]: next };
	};

	/**
	 * 焼きなまし1回分：最良解から始め、温度を幾何級数的に
	 * 下げながら steps 手を試す。悪化する手は
	 * exp(Δスコア / 温度) の確率で受け入れる。初期温度は
	 * 合算効率の約1.2%（合算効率10万なら約1200）で、
	 * 数百〜数千の悪化を序盤は受け入れやすく、終盤は
	 * ほぼ山登りになる。サイクルごとに初期温度を半分にする。
	 * steps は手の回数で数える（キャッシュヒットの手も
	 * 数えるため、実評価回数が予算を超えることはない）。
	 */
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
			// たまに2手同時に動かして、1手では越えられない
			// 谷を越える。
			if (rng() < 0.15) {
				neighbor = randomNeighbor(neighbor);
			}
			const evaluation = evaluator.evaluate(neighbor);
			if (compareHeavyEvaluations(evaluation, best) > 0) {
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

	/**
	 * 焼きなまし＋山登り仕上げの繰り返し。残り予算のうち
	 * 仕上げ用に最大480回を残して焼きなましに使い、仕上げで
	 * 予算が余れば初期温度を下げて次のサイクルへ進む。
	 */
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
			// キャッシュヒットばかりで評価が進まない場合は
			// これ以上回しても同じなので止める。
			if (evaluator.evaluations - before < 10) {
				break;
			}
		}
		if (!cancelled && evaluator.evaluations < budget) {
			await hillClimb(best, budget);
		}
	};

	// 焼きなまし版でも、最初の山登りは480回試行とまったく
	// 同じ手順・同じ上限で行う（結果が480回試行を下回らない
	// ことを保証するため）。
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
	// 予算が余っていれば、最良解からもう一度登る
	// （別の初期解からの到達で近傍が変わる場合の取りこぼし防止）。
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
		options: {
			...searchOptions,
			stockpileCount:
				searchOptions.stockpileCount === null ? null : stockpileCount,
		},
	};
}
