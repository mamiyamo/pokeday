// ボックス（自分のポケモン）まわりのデータ層。
//
// 取り込み形式は元のツールと同じ：localStorage キー `PstPokeBox` に保存される
// シリアライズ文字列（`iv[.attributes][@ニックネーム]`）の JSON 配列。
// 復元には上流の deserializeBoxItem を使う（src/calc/upstream.ts 経由）。
// 保存先は旧ツールと衝突しないよう別キー `PokedayBox` を使う。
import {
	deserializeBoxItem,
	IngredientTypes,
	Nature,
	PokemonBoxItem,
	PokemonIv,
	SUBSKILL_UNLOCK_LEVELS,
	SubSkill,
	SubSkillList,
	type IngredientName,
} from "./upstream";
import {
	calculateMinimumWorkDaysDetail,
	getDailyIngredientDetailMap,
	getDailyIngredientDetailMapWithStrengthParameter,
	getRecipeFinalEnergy,
	type PokedayIngredientDailyDetail,
} from "./Pokeday";
import type { PokedayRecipe } from "../data/pokedayRecipes";
import type { StrengthParameter } from "./upstream";

/** 自分のボックスの保存キー（旧ツールの PstPokeBox とは別）。 */
export const POKEDAY_BOX_STORAGE_KEY = "PokedayBox";

/** 手動チームの保存キー（レシピ名 → 5枠分のシリアライズ文字列）。 */
export const POKEDAY_MANUAL_TEAMS_STORAGE_KEY = "PokedayManualTeams";

/** 食材の集める／持ち越しの保存キー（レシピ名 → 食材名 → ON/OFF）。 */
export const POKEDAY_INGREDIENT_ENABLED_STORAGE_KEY =
	"PokedayIngredientEnabled";

/**
 * レシピごとの食材 ON/OFF。OFF（false）の食材だけを記録するのが
 * 本来だが、UI のトグル操作をそのまま残すため ON も含めて保存する。
 * 未記録の食材は ON として扱う。
 */
export type RecipeIngredientEnabled = Record<
	string,
	Partial<Record<IngredientName, boolean>>
>;

/** 保存済みの食材 ON/OFF を読み込む。壊れていたら空として扱う。 */
export function loadIngredientEnabled(): RecipeIngredientEnabled {
	const raw = readStorage(POKEDAY_INGREDIENT_ENABLED_STORAGE_KEY);
	if (raw === null || raw.trim() === "") {
		return {};
	}
	try {
		const parsed: unknown = JSON.parse(raw);
		if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
			return {};
		}
		const enabled: RecipeIngredientEnabled = {};
		for (const [recipeName, values] of Object.entries(parsed)) {
			if (typeof values !== "object" || values === null || Array.isArray(values)) {
				continue;
			}
			const map: Partial<Record<IngredientName, boolean>> = {};
			for (const [ingredientName, value] of Object.entries(values)) {
				if (typeof value === "boolean") {
					map[ingredientName as IngredientName] = value;
				}
			}
			if (Object.keys(map).length > 0) {
				enabled[recipeName] = map;
			}
		}
		return enabled;
	} catch {
		return {};
	}
}

/** 食材 ON/OFF を localStorage に保存する。失敗しても例外を投げない。 */
export function saveIngredientEnabled(enabled: RecipeIngredientEnabled): void {
	try {
		if (typeof globalThis.localStorage === "undefined") {
			return;
		}
		globalThis.localStorage.setItem(
			POKEDAY_INGREDIENT_ENABLED_STORAGE_KEY,
			JSON.stringify(enabled),
		);
	} catch {
		// 保存できない環境では諦める。
	}
}

/**
 * 1つの食材の ON/OFF を変えた新しいマップを返す。
 * レシピの全食材が ON に戻ったら、そのレシピのキーを消す。
 */
export function setIngredientEnabled(
	enabled: RecipeIngredientEnabled,
	recipeName: string,
	ingredientName: IngredientName,
	value: boolean,
): RecipeIngredientEnabled {
	const next = { ...enabled };
	const recipeMap = { ...(next[recipeName] ?? {}) };
	recipeMap[ingredientName] = value;
	if (Object.values(recipeMap).every((v) => v !== false)) {
		delete next[recipeName];
	} else {
		next[recipeName] = recipeMap;
	}
	return next;
}

/** 手動チーム：レシピ名 → 枠順のシリアライズ文字列（null は空き枠）。 */
export type ManualTeams = Record<string, (string | null)[]>;

/** ボックス取り込みの上限（元のツールの PokemonBox.maxEntryCount と同じ）。 */
export const MAX_BOX_ENTRIES = 300;

/** レシピごとのチーム上限（元のダイアログの5枠と同じ）。 */
export const RECIPE_TEAM_SIZE = 5;

/** サブスキルの解放レベル（上流が正。src/calc/upstream.ts が唯一の定義元）。 */
export const SUBSKILL_SLOT_LEVELS = SUBSKILL_UNLOCK_LEVELS;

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

/** お気に入り★かどうか。上流の PokemonBoxItem の属性 `f<mask>` を見る。 */
export function isFavoriteEntry(entry: BoxEntry): boolean {
	return entry.item.favorites !== 0;
}

/**
 * お気に入り★を付け外しした新しい項目を返す。
 * 上流と同じく属性 `f1`（1bit のお気に入り）で保存するため、
 * PokedayBox のシリアライズ文字列にそのまま残り、保存を往復する。
 * セッション内 ID・候補フラグは引き継ぐ。
 */
export function toggleFavoriteEntry(entry: BoxEntry): BoxEntry {
	const nextItem = entry.item.withFavorites(
		entry.item.favorites === 0 ? 1 : 0,
	);
	return { item: nextItem, enabled: entry.enabled };
}

/** 手入力フォームから作った IV をボックス項目にする。 */
export function createBoxEntry(iv: PokemonIv, nickname = ""): BoxEntry {
	return { item: new PokemonBoxItem(iv, nickname), enabled: true };
}

/**
 * ボックス項目の編集フォームの値（手入力フォームと編集フォームで共通）。
 * フォームにない項目（色違い・リボン・幻の食材・多才スキルなど）は
 * ここには含めず、updateBoxEntry が元の項目から引き継ぐ。
 */
export type BoxEntryFormValues = {
	pokemonName: string;
	level: number;
	skillLevel: number;
	ingredient: string;
	nature: string;
	/** 性格無効化ミントを使ったかどうか（既定 OFF。中立性格では使えない）。 */
	neutralizingMint: boolean;
	subSkills: Record<number, string>;
	nickname: string;
};

type SubSkillSlotProps = Partial<{
	lv10: SubSkill | null;
	lv25: SubSkill | null;
	lv50: SubSkill | null;
	lv70: SubSkill | null;
	lv80: SubSkill | null;
}>;

/** フォームの値から PokemonIv を作る（手入力フォームと同じ組み立て）。 */
export function buildBoxEntryIv(values: BoxEntryFormValues): PokemonIv {
	const props: SubSkillSlotProps = {};
	for (const slotLevel of SUBSKILL_SLOT_LEVELS) {
		const name = values.subSkills[slotLevel] ?? "";
		props[`lv${slotLevel}`] =
			name === "" ? null : new SubSkill(name as never);
	}
	return new PokemonIv({
		pokemonName: values.pokemonName,
		level: Math.max(1, Math.min(60, values.level || 1)),
		skillLevel: Math.max(1, Math.min(8, values.skillLevel || 1)),
		ingredient: values.ingredient as (typeof IngredientTypes)[number],
		// ミントは上流の Nature の 1bit フラグで、シリアライズ文字列に
		// そのまま残る（中立性格では上流が自動で OFF にする）。
		nature: new Nature(values.nature as never, values.neutralizingMint),
		subSkills: new SubSkillList(props),
	});
}

/** 既存のボックス項目を編集フォームの初期値にする。 */
export function boxEntryToFormValues(entry: BoxEntry): BoxEntryFormValues {
	const subSkills: Record<number, string> = {};
	const props = entry.item.iv.subSkills.toProps();
	for (const slotLevel of SUBSKILL_SLOT_LEVELS) {
		const skill = props[`lv${slotLevel}`];
		subSkills[slotLevel] = skill === null ? "" : skill.name;
	}
	return {
		pokemonName: entry.item.iv.pokemonName,
		level: entry.item.iv.level,
		skillLevel: entry.item.iv.skillLevel,
		ingredient: entry.item.iv.ingredient,
		nature: entry.item.iv.nature.name,
		neutralizingMint: entry.item.iv.nature.mint,
		subSkills,
		nickname: entry.item.nickname,
	};
}

/**
 * ボックス項目を編集した値で置き換える。候補フラグ・お気に入り属性・
 * セッション内 ID は引き継ぐ。ポケモンが変わっていないときは、
 * フォームにない項目（色違い・リボン・幻の食材・多才スキル・
 * 基準出現率の上書き）も元のまま残す。ポケモンが変わるときは
 * 手入力で追加したときと同じく既定値になる。
 *
 * 注意：レベル・スキルレベル・食材タイプ・性格・サブスキルは
 * シリアライズ文字列にエンコードされるため、編集すると
 * item.serialize() は変わる。手動チームはシリアライズ文字列で
 * 参照しているので、編集時は migrateManualTeams で参照も
 * 新しい文字列に書き換えること。
 */
export function updateBoxEntry(
	entry: BoxEntry,
	values: BoxEntryFormValues,
): BoxEntry {
	const iv = buildBoxEntryIv(values);
	const samePokemon = values.pokemonName === entry.item.iv.pokemonName;
	const preserved = entry.item.iv.toProps();
	const nextIv = samePokemon
		? new PokemonIv({
				pokemonName: iv.pokemonName,
				level: iv.level,
				skillLevel: iv.skillLevel,
				ingredient: iv.ingredient,
				nature: iv.nature,
				subSkills: iv.subSkills,
				ribbon: preserved.ribbon,
				shiny: preserved.shiny,
				mythIng1: preserved.mythIng1,
				mythIng2: preserved.mythIng2,
				mythIng3: preserved.mythIng3,
				versatileSkill: preserved.versatileSkill,
				baseIngRate: preserved.baseIngRate,
				baseSkillRate: preserved.baseSkillRate,
			})
		: iv;
	const item = new PokemonBoxItem(
		nextIv,
		values.nickname.trim(),
		entry.item.attributes,
		entry.item.id,
	);
	return { item, enabled: entry.enabled };
}

/**
 * ボックス項目の編集に合わせて手動チームの参照を書き換える。
 * 編集は同じ位置の項目を置き換えるだけ（件数・順序は変わらない）ので、
 * 位置ごとに古いシリアライズ文字列→新しい文字列の対応を作り、
 * 手動チームの枠に古い文字列があれば新しいものに置き換える。
 * 件数が変わっていたら（追加・削除・取り込み）何もしない。
 * その場合は pruneManualTeams が別途、消えた項目を落とす。
 * 何も変わらなければ同じオブジェクトを返す。
 * なお同じシリアライズ文字列の項目が重複しているときは、
 * その文字列を参照する枠はすべて新しい文字列に書き換わる
 * （resolveManualTeam が重複を1匹として扱うのと同じ扱い）。
 */
export function migrateManualTeams(
	teams: ManualTeams,
	oldEntries: BoxEntry[],
	newEntries: BoxEntry[],
): ManualTeams {
	if (oldEntries.length !== newEntries.length) {
		return teams;
	}
	const mapping = new Map<string, string>();
	for (let index = 0; index < oldEntries.length; index++) {
		const oldSerialized = oldEntries[index]!.item.serialize();
		const newSerialized = newEntries[index]!.item.serialize();
		if (oldSerialized !== newSerialized) {
			mapping.set(oldSerialized, newSerialized);
		}
	}
	if (mapping.size === 0) {
		return teams;
	}
	let changed = false;
	const migrated: ManualTeams = {};
	for (const [recipeName, slots] of Object.entries(teams)) {
		migrated[recipeName] = slots.map((slot) => {
			if (slot !== null && mapping.has(slot)) {
				changed = true;
				return mapping.get(slot) as string;
			}
			return slot;
		});
	}
	return changed ? migrated : teams;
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
	/**
	 * このチームに適用したおてつだいボーナスの人数（0-4）。
	 * チームメンバーのうち、現在のレベルで解放済みのサブスキルに
	 * 「おてつだいボーナス」を持つ匹数を数えたもの（上流の Team 実装
	 * MemberProfile.buildMemberProfiles と同じ数え方）。
	 */
	helpBonusCount: number;
};

/**
 * チームのおてつだいボーナス人数を数える（上限4）。
 * 上流の Team 機能と同じく、メンバー全員（自分を含む）の
 * 解放済みサブスキルに「おてつだいボーナス」がある匹数を数え、
 * その人数をチーム全員の計算に使う。
 */
export function countTeamHelpingBonus(team: PokemonBoxItem[]): number {
	const count = team.filter(
		(item) => item.iv.hasHelpingBonusInActiveSubSkills,
	).length;
	return Math.min(count, 4);
}

/**
 * 食材スロット順の食材名（Lv30で2枠目、Lv60で3枠目が解放される順）。
 * 食材タイプ「AAC」なら [A食材, A食材, C食材] を返す。
 * 上流の PokemonIv.ingredient1/2/3 がスロット解決（幻のポケモンの
 * mythIng 含む）を担う。3枠目を持たないポケモンは2枠まで。
 * 'unknown' 系（未設定の幻の食材）は表示対象外として落とす。
 */
export function getIngredientSlotNames(iv: PokemonIv): IngredientName[] {
	const names: IngredientName[] = [iv.ingredient1.name, iv.ingredient2.name];
	if (iv.pokemon.ing3 !== undefined || iv.isMythical) {
		try {
			names.push(iv.ingredient3.name);
		} catch {
			// 3枠目を持たないポケモンは2枠のまま。
		}
	}
	return names.filter((name) => !name.startsWith("unknown"));
}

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
		return {
			team: [],
			totalDays: null,
			energyPerDay: null,
			workDaysByPokemon: [],
			helpBonusCount: 0,
		};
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
		return {
			team: [],
			totalDays: null,
			energyPerDay: null,
			workDaysByPokemon: [],
			helpBonusCount: 0,
		};
	}
	// おてつだいボーナスは編成ごとに数える（ステップ1の全体設定ではない）。
	// チームの自動選択はボーナスなしの供給量で行い、チームが決まってから
	// メンバー全員に人数分のボーナスを適用して供給量を取り直す。
	const helpBonusCount = countTeamHelpingBonus(team);
	let effectiveDetailMaps = detailMaps;
	if (helpBonusCount > 0) {
		effectiveDetailMaps = new Map(detailMaps);
		for (const item of team) {
			effectiveDetailMaps.set(
				item.id,
				getDailyIngredientDetailMapWithStrengthParameter(
					item,
					helpParameter,
					helpBonusCount,
				),
			);
		}
	}
	const requirements = recipe.ingredients.map(
		(ingredient) => ingredient.count * mealCount,
	);
	const ratesByPokemon = team.map((item) =>
		recipe.ingredients.map(
			(ingredient) =>
				effectiveDetailMaps.get(item.id)?.[ingredient.name]?.total ?? 0,
		),
	);
	const result = calculateMinimumWorkDaysDetail(requirements, ratesByPokemon);
	if (result === null || result.totalDays <= 0) {
		return {
			team,
			totalDays: null,
			energyPerDay: null,
			workDaysByPokemon: [],
			helpBonusCount,
		};
	}
	const finalEnergy = getRecipeFinalEnergy(recipe, parameter);
	return {
		team,
		totalDays: result.totalDays,
		energyPerDay: (finalEnergy * mealCount) / result.totalDays,
		workDaysByPokemon: result.workDaysByPokemon,
		helpBonusCount,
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
