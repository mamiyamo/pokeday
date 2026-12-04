// ボックス（自分のポケモン）まわりのデータ層。
//
// 取り込み形式は元のツールと同じ：localStorage キー `PstPokeBox` に保存される
// シリアライズ文字列（`iv[.attributes][@ニックネーム]`）の JSON 配列。
// 復元には上流の deserializeBoxItem を使う（src/calc/upstream.ts 経由）。
// 保存先は旧ツールと衝突しないよう別キー `PokedayBox` を使う。
import {
	deserializeBoxItem,
	PokemonBoxItem,
	PokemonIv,
} from "./upstream";
import {
	calculateMinimumWorkDaysDetail,
	getDailyIngredientDetailMap,
	getRecipeFinalEnergy,
	type PokedayIngredientDailyDetail,
} from "./Pokeday";
import type { PokedayRecipe } from "../data/pokedayRecipes";
import type { StrengthParameter } from "./upstream";

/** 自分のボックスの保存キー（旧ツールの PstPokeBox とは別）。 */
export const POKEDAY_BOX_STORAGE_KEY = "PokedayBox";

/** ボックス取り込みの上限（元のツールの PokemonBox.maxEntryCount と同じ）。 */
export const MAX_BOX_ENTRIES = 300;

/** レシピごとのチーム上限（元のダイアログの5枠と同じ）。 */
export const RECIPE_TEAM_SIZE = 5;

/** サブスキルの解放レベル（上流が正。src/calc/upstream.ts が唯一の定義元）。 */
export { SUBSKILL_UNLOCK_LEVELS as SUBSKILL_SLOT_LEVELS } from "./upstream";

export type BoxEntry = {
	item: PokemonBoxItem;
	/** 計算の「候補」に入れるかどうか。 */
	enabled: boolean;
};

export type BoxImportResult = {
	entries: BoxEntry[];
	/** 復元できずスキップした件数。 */
	skipped: number;
	/** 全体が読み取れなかったときの理由（entries が空のときのみ）。 */
	error?: string;
};

function deserializeEntry(text: string): BoxEntry | null {
	const item = deserializeBoxItem(text);
	if (item === null) {
		return null;
	}
	return { item, enabled: true };
}

function parseSerializedList(texts: unknown[]): BoxImportResult {
	const entries: BoxEntry[] = [];
	let skipped = 0;
	for (const text of texts) {
		if (typeof text !== "string") {
			skipped++;
			continue;
		}
		const entry = deserializeEntry(text.trim());
		if (entry === null) {
			skipped++;
			continue;
		}
		entries.push(entry);
		if (entries.length >= MAX_BOX_ENTRIES) {
			skipped += texts.length - entries.length - skipped;
			break;
		}
	}
	if (entries.length === 0) {
		return { entries, skipped, error: "有効なボックスデータが見つかりませんでした" };
	}
	return { entries, skipped };
}

/**
 * 貼り付けられたボックスデータを読み取る。
 * 受け付けるのは (1) PstPokeBox と同じ JSON 配列（文字列の配列）、
 * (2) シリアライズ文字列を改行区切りで並べたテキスト。
 * 壊れた項目は1件ずつ数えてスキップし、アプリを落とさない。
 */
export function parseBoxImportText(text: string): BoxImportResult {
	const trimmed = text.trim();
	if (trimmed === "") {
		return { entries: [], skipped: 0, error: "貼り付けたテキストが空です" };
	}
	try {
		const parsed: unknown = JSON.parse(trimmed);
		if (!Array.isArray(parsed)) {
			return {
				entries: [],
				skipped: 0,
				error: "JSONの配列ではありません。PstPokeBox の内容（[...]）をそのまま貼り付けてください",
			};
		}
		return parseSerializedList(parsed);
	} catch {
		// JSONでなければ改行区切りとして扱う。
		return parseSerializedList(trimmed.split(/\r?\n/));
	}
}

/** ボックスを保存形式（{s: シリアライズ文字列, enabled} の配列）に変換する。 */
export function serializeBoxEntries(entries: BoxEntry[]): string {
	return JSON.stringify(
		entries.map((entry) => ({
			s: entry.item.serialize(),
			enabled: entry.enabled,
		})),
	);
}

type StoredBoxEntry = {
	s?: unknown;
	enabled?: unknown;
};

function readStorage(): string | null {
	try {
		if (typeof globalThis.localStorage === "undefined") {
			return null;
		}
		return globalThis.localStorage.getItem(POKEDAY_BOX_STORAGE_KEY);
	} catch {
		return null;
	}
}

/** 保存済みのボックスを読み込む。壊れていたら空として扱う。 */
export function loadBoxEntries(): BoxEntry[] {
	const raw = readStorage();
	if (raw === null || raw.trim() === "") {
		return [];
	}
	try {
		const parsed: unknown = JSON.parse(raw);
		if (!Array.isArray(parsed)) {
			return [];
		}
		const entries: BoxEntry[] = [];
		for (const stored of parsed as StoredBoxEntry[]) {
			if (typeof stored !== "object" || stored === null) {
				continue;
			}
			if (typeof stored.s !== "string") {
				continue;
			}
			const item = deserializeBoxItem(stored.s);
			if (item === null) {
				continue;
			}
			entries.push({ item, enabled: stored.enabled !== false });
		}
		return entries;
	} catch {
		return [];
	}
}

/** ボックスを localStorage に保存する。失敗しても例外を投げない。 */
export function saveBoxEntries(entries: BoxEntry[]): void {
	try {
		if (typeof globalThis.localStorage === "undefined") {
			return;
		}
		globalThis.localStorage.setItem(
			POKEDAY_BOX_STORAGE_KEY,
			serializeBoxEntries(entries),
		);
	} catch {
		// 保存できない環境（プライベートモード等）では諦める。
	}
}

/** 手入力フォームから作った IV をボックス項目にする。 */
export function createBoxEntry(iv: PokemonIv, nickname = ""): BoxEntry {
	return { item: new PokemonBoxItem(iv, nickname), enabled: true };
}

export type BoxRecipeResult = {
	/** LPで選ばれたチーム（最大5匹）。 */
	team: PokemonBoxItem[];
	/** チーム合計の稼働日数。チームが空・計算不能のとき null。 */
	totalDays: number | null;
	/** 稼働効率（エナジー ÷ 稼働日数）。totalDays が null のとき null。 */
	energyPerDay: number | null;
	/** チームごとの稼働日数（team と同じ並び）。 */
	workDaysByPokemon: number[];
};

/**
 * レシピに使うチームを、チェック済みのボックスから自動で選ぶ。
 * そのレシピの必要食材に対する1日供給量の合計が多い順に最大5匹まで。
 * 元のダイアログはレシピごとに5枠を手動で選んでいたが、
 * ここでは供給量順の上位5匹を自動選択する（手動選択は将来の拡張）。
 */
export function selectRecipeTeam(
	items: PokemonBoxItem[],
	recipe: PokedayRecipe,
	detailMaps: Map<number, Partial<Record<string, PokedayIngredientDailyDetail>>>,
): PokemonBoxItem[] {
	const scored = items.map((item) => {
		const detailMap = detailMaps.get(item.id);
		let score = 0;
		for (const ingredient of recipe.ingredients) {
			score += detailMap?.[ingredient.name]?.total ?? 0;
		}
		return { item, score };
	});
	scored.sort((a, b) => b.score - a.score);
	return scored
		.filter((entry) => entry.score > 0)
		.slice(0, RECIPE_TEAM_SIZE)
		.map((entry) => entry.item);
}

export type BoxDetailMaps = Map<
	number,
	Partial<Record<string, PokedayIngredientDailyDetail>>
>;

export function calculateBoxRecipeResult(args: {
	items: PokemonBoxItem[];
	recipe: PokedayRecipe;
	parameter: StrengthParameter;
	helpParameter: StrengthParameter;
	mealCount: 1 | 3;
	/** 呼び出し側で用意した1日供給量マップ（省略時はここで計算する）。 */
	detailMaps?: BoxDetailMaps;
}): BoxRecipeResult {
	const { items, recipe, parameter, helpParameter, mealCount } = args;
	if (items.length === 0) {
		return { team: [], totalDays: null, energyPerDay: null, workDaysByPokemon: [] };
	}
	const detailMaps: BoxDetailMaps =
		args.detailMaps ??
		new Map(
			items.map((item) => [
				item.id,
				getDailyIngredientDetailMap(item, { parameter: helpParameter }),
			]),
		);
	const team = selectRecipeTeam(items, recipe, detailMaps);
	if (team.length === 0) {
		return { team: [], totalDays: null, energyPerDay: null, workDaysByPokemon: [] };
	}
	const requirements = recipe.ingredients.map(
		(ingredient) => ingredient.count * mealCount,
	);
	const ratesByPokemon = team.map((item) =>
		recipe.ingredients.map(
			(ingredient) => detailMaps.get(item.id)?.[ingredient.name]?.total ?? 0,
		),
	);
	const result = calculateMinimumWorkDaysDetail(requirements, ratesByPokemon);
	if (result === null || result.totalDays <= 0) {
		return { team, totalDays: null, energyPerDay: null, workDaysByPokemon: [] };
	}
	const finalEnergy = getRecipeFinalEnergy(recipe, parameter);
	return {
		team,
		totalDays: result.totalDays,
		energyPerDay: (finalEnergy * mealCount) / result.totalDays,
		workDaysByPokemon: result.workDaysByPokemon,
	};
}
