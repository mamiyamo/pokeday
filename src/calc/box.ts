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

/** 手動チームの保存キー（レシピ名 → 5枠分のシリアライズ文字列）。 */
export const POKEDAY_MANUAL_TEAMS_STORAGE_KEY = "PokedayManualTeams";

/** 手動チーム：レシピ名 → 枠順のシリアライズ文字列（null は空き枠）。 */
export type ManualTeams = Record<string, (string | null)[]>;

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

function readStorage(key: string): string | null {
	try {
		if (typeof globalThis.localStorage === "undefined") {
			return null;
		}
		return globalThis.localStorage.getItem(key);
	} catch {
		return null;
	}
}

/** 保存済みのボックスを読み込む。壊れていたら空として扱う。 */
export function loadBoxEntries(): BoxEntry[] {
	const raw = readStorage(POKEDAY_BOX_STORAGE_KEY);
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

/** 保存済みの手動チームを読み込む。壊れていたら空として扱う。 */
export function loadManualTeams(): ManualTeams {
	const raw = readStorage(POKEDAY_MANUAL_TEAMS_STORAGE_KEY);
	if (raw === null || raw.trim() === "") {
		return {};
	}
	try {
		const parsed: unknown = JSON.parse(raw);
		if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
			return {};
		}
		const teams: ManualTeams = {};
		for (const [recipeName, slots] of Object.entries(parsed)) {
			if (!Array.isArray(slots)) {
				continue;
			}
			const normalized = slots
				.slice(0, RECIPE_TEAM_SIZE)
				.map((slot) => (typeof slot === "string" ? slot : null));
			// 全枠空きのレシピは「手動なし」と同じなので保持しない。
			if (normalized.some((slot) => slot !== null)) {
				teams[recipeName] = normalized;
			}
		}
		return teams;
	} catch {
		return {};
	}
}

/** 手動チームを localStorage に保存する。失敗しても例外を投げない。 */
export function saveManualTeams(teams: ManualTeams): void {
	try {
		if (typeof globalThis.localStorage === "undefined") {
			return;
		}
		globalThis.localStorage.setItem(
			POKEDAY_MANUAL_TEAMS_STORAGE_KEY,
			JSON.stringify(teams),
		);
	} catch {
		// 保存できない環境では諦める。
	}
}

export type ResolvedManualTeam = {
	/** 現在のボックスに残っているメンバーのみ（保存された枠順）。 */
	team: PokemonBoxItem[];
	/** 手動チームとして扱うかどうか（メンバーが1匹以上残っているとき true）。 */
	isManual: boolean;
};

/**
 * 保存された手動チームを現在のチェック済みボックスに照らして解決する。
 * 規則：
 * - 枠は保存された順序のまま。ボックスにない・空き枠は飛ばす。
 * - メンバーが1匹も残らなければ isManual=false（呼び出し側は自動選択に
 *   戻す）。全枠「なし」にした手動チームも同じ扱いで、保存上は
 *   そのレシピのキーを残さない。
 * - 同じシリアライズ文字列が重複していても1匹として扱う。
 * 照合には serialize() を使う。item.id はセッション内の連番で、
 * リロードで変わるため保存データの識別子には使えない。
 */
export function resolveManualTeam(
	storedSlots: readonly (string | null)[] | undefined,
	checkedItems: PokemonBoxItem[],
): ResolvedManualTeam {
	if (storedSlots === undefined || storedSlots.length === 0) {
		return { team: [], isManual: false };
	}
	const bySerialized = new Map<string, PokemonBoxItem>();
	for (const item of checkedItems) {
		if (!bySerialized.has(item.serialize())) {
			bySerialized.set(item.serialize(), item);
		}
	}
	const team: PokemonBoxItem[] = [];
	const used = new Set<string>();
	for (const slot of storedSlots) {
		if (typeof slot !== "string") {
			continue;
		}
		if (used.has(slot)) {
			continue;
		}
		const item = bySerialized.get(slot);
		if (item === undefined) {
			continue;
		}
		used.add(slot);
		team.push(item);
	}
	return { team, isManual: team.length > 0 };
}

/**
 * 手動チームからボックスにいないポケモンを落とす（枠順は保ち、空いた枠は null）。
 * チェックのON/OFFだけでは落とさない。候補から外れただけのポケモンは
 * resolveManualTeam がその場で除外し、再チェックすれば復活する。
 * 全枠空きになったレシピのキーは消す。何も変わらなければ同じオブジェクトを返す。
 */
export function pruneManualTeams(
	teams: ManualTeams,
	entries: BoxEntry[],
): ManualTeams {
	const inBox = new Set(entries.map((entry) => entry.item.serialize()));
	let changed = false;
	const pruned: ManualTeams = {};
	for (const [recipeName, slots] of Object.entries(teams)) {
		const kept = slots.map((slot) =>
			slot !== null && inBox.has(slot) ? slot : null,
		);
		if (kept.some((slot) => slot !== null)) {
			pruned[recipeName] = kept;
			if (
				kept.length !== slots.length ||
				kept.some((slot, index) => slot !== slots[index])
			) {
				changed = true;
			}
		} else {
			changed = true;
		}
	}
	return changed ? pruned : teams;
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
	/**
	 * 明示的なチーム。渡したとき（空配列も含む）は自動選択を使わず、
	 * このチームをそのまま使う。省略時は selectRecipeTeam で自動選択する。
	 * detailMaps を渡す場合、チームのメンバー分を含んでいること。
	 */
	team?: PokemonBoxItem[];
}): BoxRecipeResult {
	const { items, recipe, parameter, helpParameter, mealCount } = args;
	const explicitTeam = args.team;
	const teamItems = explicitTeam ?? items;
	if (explicitTeam === undefined && teamItems.length === 0) {
		return { team: [], totalDays: null, energyPerDay: null, workDaysByPokemon: [] };
	}
	const detailMaps: BoxDetailMaps =
		args.detailMaps ??
		new Map(
			teamItems.map((item) => [
				item.id,
				getDailyIngredientDetailMap(item, { parameter: helpParameter }),
			]),
		);
	const team =
		explicitTeam ?? selectRecipeTeam(items, recipe, detailMaps);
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

/**
 * ボックスの並べ替え（上流の BoxSortConfig と同じ考え方：
 * 並べ替えキー＋昇順/降順を保存する。ただし上流の sortPokemonItems は
 * 強さ計算＋i18n に依存するため、Pokeday では名前・レベル等の
 * 軽いキーだけで自前実装する。強さ順は計算コストが高いため対象外）。
 */
export type BoxSortKey = "name" | "level" | "skillLevel" | "ingredient" | "pokedex";

export type BoxSortConfig = {
	sort: BoxSortKey;
	descending: boolean;
};

export const BOX_SORT_STORAGE_KEY = "PokedayBoxSort";

export const DEFAULT_BOX_SORT: BoxSortConfig = {
	sort: "level",
	descending: true,
};

export const BOX_SORT_LABELS: Record<BoxSortKey, string> = {
	name: "名前",
	level: "レベル",
	skillLevel: "スキルLv",
	ingredient: "食材タイプ",
	pokedex: "図鑑番号",
};

export function loadBoxSort(): BoxSortConfig {
	const raw = readStorage(BOX_SORT_STORAGE_KEY);
	if (raw === null || raw.trim() === "") {
		return { ...DEFAULT_BOX_SORT };
	}
	try {
		const parsed = JSON.parse(raw) as Partial<BoxSortConfig>;
		const sort = parsed.sort;
		if (
			sort !== "name" &&
			sort !== "level" &&
			sort !== "skillLevel" &&
			sort !== "ingredient" &&
			sort !== "pokedex"
		) {
			return { ...DEFAULT_BOX_SORT };
		}
		return { sort, descending: parsed.descending !== false };
	} catch {
		return { ...DEFAULT_BOX_SORT };
	}
}

export function saveBoxSort(config: BoxSortConfig): void {
	try {
		if (typeof globalThis.localStorage === "undefined") {
			return;
		}
		globalThis.localStorage.setItem(
			BOX_SORT_STORAGE_KEY,
			JSON.stringify(config),
		);
	} catch {
		// 保存できない環境では諦める。
	}
}

/**
 * ボックス項目を並べ替える。元の配列は変更しない。
 * 同値のときは図鑑番号→フォーム→追加順で安定させる。
 * 名前は日本語名（上流の pokemons.json）で比べる。
 */
export function sortBoxEntries(
	entries: BoxEntry[],
	config: BoxSortConfig,
	nameLabel: (pokemonName: string) => string,
): BoxEntry[] {
	const sorted = entries.map((entry, index) => ({ entry, index }));
	const compare = (a: (typeof sorted)[number], b: (typeof sorted)[number]): number => {
		const aIv = a.entry.item.iv;
		const bIv = b.entry.item.iv;
		let diff = 0;
		switch (config.sort) {
			case "name":
				diff = nameLabel(aIv.pokemonName).localeCompare(
					nameLabel(bIv.pokemonName),
					"ja",
				);
				break;
			case "level":
				diff = aIv.level - bIv.level;
				break;
			case "skillLevel":
				diff = aIv.skillLevel - bIv.skillLevel;
				break;
			case "ingredient":
				diff = aIv.ingredient.localeCompare(bIv.ingredient);
				break;
			case "pokedex":
				diff = aIv.pokemon.id - bIv.pokemon.id;
				break;
		}
		if (diff === 0) {
			diff = aIv.pokemon.id - bIv.pokemon.id;
		}
		if (diff === 0) {
			diff = aIv.idForm - bIv.idForm;
		}
		if (diff === 0) {
			diff = a.index - b.index;
		}
		return config.descending ? -diff : diff;
	};
	sorted.sort(compare);
	return sorted.map(({ entry }) => entry);
}
