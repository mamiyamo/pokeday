// ボックス（自分のポケモン）まわりのデータ層。
//
// 取り込み形式は元のツールと同じ：localStorage キー `PstPokeBox` に保存される
// シリアライズ文字列（`iv[.attributes][@ニックネーム]`）の JSON 配列。
// 復元には上流の deserializeBoxItem を使う（src/calc/upstream.ts 経由）。
// 保存先は旧ツールと衝突しないよう別キー `PokedayBox` を使う。
import {
	deserializeBoxItem,
	getMaxSkillLevel,
	getSkillSubValue,
	getSkillValue,
	IngredientTypes,
	Nature,
	PokemonBoxItem,
	PokemonIv,
	SUBSKILL_UNLOCK_LEVELS,
	SubSkill,
	SubSkillList,
	type IngredientName,
	type MainSkillName,
} from "./upstream";
import {
	calculateMinimumWorkDaysDetail,
	calculateTeamWorkHours,
	getAwakeAsleepWindow,
	getDailyIngredientAwakeDetailMap,
	getDailyIngredientDetailMap,
	getDailyIngredientDetailMapWithStrengthParameter,
	getMemberAwakeEnergy,
	getMemberAwakeSkillCount,
	getMemberScenarioData,
	getMemberSkillStats,
	getRecipeFinalEnergy,
	type PokedayIngredientDailyDetail,
	type PokedayMemberScenarioData,
	type PokedayMemberSkillStats,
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

/** 自動編成のスナップショットの保存キー（レシピ名 → スナップショット）。 */
export const POKEDAY_AUTO_TEAMS_STORAGE_KEY = "PokedayAutoTeams";

/**
 * 自動編成のスナップショット（レシピごと）。
 * 「自動編成」ボタンを押した時点の状態を固定するためのもので、
 * ボタンを押す以外のタイミング（食材のON/OFF切替・ボックスの
 * 追加／編集／削除・おてつだい条件の変更）ではチームも、
 * そのチームで計算する食材の顔ぶれも変わらない。
 */
export type AutoTeamSnapshot = {
	/** チームメンバーのシリアライズ文字列（選択順）。 */
	members: string[];
	/** 編成した時点で「集める」が ON だった食材名（レシピの食材順）。 */
	ingredients: IngredientName[];
};

/** 自動編成のスナップショット：レシピ名 → スナップショット。 */
export type AutoTeams = Record<string, AutoTeamSnapshot>;

/** 保存済みの自動編成スナップショットを読み込む。壊れていたら空として扱う。 */
export function loadAutoTeams(): AutoTeams {
	const raw = readStorage(POKEDAY_AUTO_TEAMS_STORAGE_KEY);
	if (raw === null || raw.trim() === "") {
		return {};
	}
	try {
		const parsed: unknown = JSON.parse(raw);
		if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
			return {};
		}
		const teams: AutoTeams = {};
		for (const [recipeName, snapshot] of Object.entries(parsed)) {
			if (
				typeof snapshot !== "object" ||
				snapshot === null ||
				Array.isArray(snapshot)
			) {
				continue;
			}
			const { members, ingredients } = snapshot as {
				members?: unknown;
				ingredients?: unknown;
			};
			if (!Array.isArray(members) || !Array.isArray(ingredients)) {
				continue;
			}
			teams[recipeName] = {
				members: members.filter(
					(member): member is string => typeof member === "string",
				),
				ingredients: ingredients.filter(
					(name): name is IngredientName => typeof name === "string",
				),
			};
		}
		return teams;
	} catch {
		return {};
	}
}

/** 自動編成スナップショットを localStorage に保存する。失敗しても例外を投げない。 */
export function saveAutoTeams(teams: AutoTeams): void {
	try {
		if (typeof globalThis.localStorage === "undefined") {
			return;
		}
		globalThis.localStorage.setItem(
			POKEDAY_AUTO_TEAMS_STORAGE_KEY,
			JSON.stringify(teams),
		);
	} catch {
		// 保存できない環境では諦める。
	}
}

/**
 * スナップショットを現在のチェック済みボックスに照らして解決する。
 * 手動チームと同じ規則：保存された順序のまま、ボックスにない
 * （削除された・候補から外れた）メンバーはその場で落とす。
 * 同じシリアライズ文字列が重複していても1匹として扱う。
 * 照合には serialize() を使う（item.id は保存データの識別子に使えない）。
 */
export function resolveAutoTeam(
	snapshot: AutoTeamSnapshot | undefined,
	checkedItems: PokemonBoxItem[],
): PokemonBoxItem[] {
	if (snapshot === undefined || snapshot.members.length === 0) {
		return [];
	}
	const bySerialized = new Map<string, PokemonBoxItem>();
	for (const item of checkedItems) {
		if (!bySerialized.has(item.serialize())) {
			bySerialized.set(item.serialize(), item);
		}
	}
	const team: PokemonBoxItem[] = [];
	const used = new Set<string>();
	for (const member of snapshot.members) {
		if (used.has(member)) {
			continue;
		}
		const item = bySerialized.get(member);
		if (item === undefined) {
			continue;
		}
		used.add(member);
		team.push(item);
	}
	return team;
}

/**
 * スナップショットからボックスにいないポケモンを落とす。
 * 手動チームの pruneManualTeams と違い、メンバーが全員いなくなっても
 * スナップショット自体（＝ボタンを押した事実と食材の顔ぶれ）は残す。
 * チェックOFFだけでは落とさない（resolveAutoTeam がその場で除外し、
 * 再チェックすれば復活する）。何も変わらなければ同じオブジェクトを返す。
 */
export function pruneAutoTeams(
	teams: AutoTeams,
	entries: BoxEntry[],
): AutoTeams {
	const inBox = new Set(entries.map((entry) => entry.item.serialize()));
	let changed = false;
	const pruned: AutoTeams = {};
	for (const [recipeName, snapshot] of Object.entries(teams)) {
		const members = snapshot.members.filter((member) => inBox.has(member));
		if (members.length !== snapshot.members.length) {
			changed = true;
			pruned[recipeName] = { ...snapshot, members };
		} else {
			pruned[recipeName] = snapshot;
		}
	}
	return changed ? pruned : teams;
}

/** 編集前後の項目の位置から、古い→新しいシリアライズ文字列の対応を作る。 */
function buildSerializeMapping(
	oldEntries: BoxEntry[],
	newEntries: BoxEntry[],
): Map<string, string> | null {
	if (oldEntries.length !== newEntries.length) {
		return null;
	}
	const mapping = new Map<string, string>();
	for (let index = 0; index < oldEntries.length; index++) {
		const oldSerialized = oldEntries[index]!.item.serialize();
		const newSerialized = newEntries[index]!.item.serialize();
		if (oldSerialized !== newSerialized) {
			mapping.set(oldSerialized, newSerialized);
		}
	}
	return mapping.size === 0 ? null : mapping;
}

/**
 * ボックス項目の編集に合わせてスナップショットの参照を書き換える。
 * migrateManualTeams と同じ考え方：編集したポケモンは「同じポケモン」
 * としてチームに残り続ける（レベル等の変更は供給量にだけ効く）。
 * 件数が変わっていたら何もしない（その場合は pruneAutoTeams が
 * 消えた項目を落とす）。何も変わらなければ同じオブジェクトを返す。
 */
export function migrateAutoTeams(
	teams: AutoTeams,
	oldEntries: BoxEntry[],
	newEntries: BoxEntry[],
): AutoTeams {
	const mapping = buildSerializeMapping(oldEntries, newEntries);
	if (mapping === null) {
		return teams;
	}
	let changed = false;
	const migrated: AutoTeams = {};
	for (const [recipeName, snapshot] of Object.entries(teams)) {
		migrated[recipeName] = {
			...snapshot,
			members: snapshot.members.map((member) => {
				const next = mapping.get(member);
				if (next !== undefined) {
					changed = true;
					return next;
				}
				return member;
			}),
		};
	}
	return changed ? migrated : teams;
}

/** 鍋要員の保存キー（レシピ名 → 最大2枠分のシリアライズ文字列）。 */
export const POKEDAY_POT_TEAMS_STORAGE_KEY = "PokedayPotTeams";

/** 鍋要員の枠数（最大2匹まで同時にセットできる）。 */
export const POT_TEAM_SIZE = 2;

/** 鍋要員：レシピ名 → 枠順のシリアライズ文字列（null は空き枠）。 */
export type PotTeams = Record<string, (string | null)[]>;

/** 保存済みの鍋要員を読み込む。壊れていたら空として扱う。 */
export function loadPotTeams(): PotTeams {
	const raw = readStorage(POKEDAY_POT_TEAMS_STORAGE_KEY);
	if (raw === null || raw.trim() === "") {
		return {};
	}
	try {
		const parsed: unknown = JSON.parse(raw);
		if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
			return {};
		}
		const teams: PotTeams = {};
		for (const [recipeName, slots] of Object.entries(parsed)) {
			if (!Array.isArray(slots)) {
				continue;
			}
			const normalized = slots
				.slice(0, POT_TEAM_SIZE)
				.map((slot) => (typeof slot === "string" ? slot : null));
			// 全枠空きのレシピは「鍋要員なし」と同じなので保持しない。
			if (normalized.some((slot) => slot !== null)) {
				teams[recipeName] = normalized;
			}
		}
		return teams;
	} catch {
		return {};
	}
}

/** 鍋要員を localStorage に保存する。失敗しても例外を投げない。 */
export function savePotTeams(teams: PotTeams): void {
	try {
		if (typeof globalThis.localStorage === "undefined") {
			return;
		}
		globalThis.localStorage.setItem(
			POKEDAY_POT_TEAMS_STORAGE_KEY,
			JSON.stringify(teams),
		);
	} catch {
		// 保存できない環境では諦める。
	}
}

/**
 * 保存された鍋要員を現在のチェック済みボックスに照らして解決する。
 * 手動チームと同じ規則：枠の順序のまま、ボックスにない・空き枠は
 * 飛ばし、同じシリアライズ文字列の重複は1匹として扱う。
 */
export function resolvePotTeam(
	storedSlots: readonly (string | null)[] | undefined,
	checkedItems: PokemonBoxItem[],
): PokemonBoxItem[] {
	if (storedSlots === undefined || storedSlots.length === 0) {
		return [];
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
		if (team.length >= POT_TEAM_SIZE) {
			break;
		}
	}
	return team;
}

/**
 * 鍋要員からボックスにいないポケモンを落とす（手動チームの
 * pruneManualTeams と同じ規則。チェックOFFだけでは落とさない）。
 * 全枠空きになったレシピのキーは消す。何も変わらなければ
 * 同じオブジェクトを返す。
 */
export function prunePotTeams(teams: PotTeams, entries: BoxEntry[]): PotTeams {
	const inBox = new Set(entries.map((entry) => entry.item.serialize()));
	let changed = false;
	const pruned: PotTeams = {};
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

/**
 * ボックス項目の編集に合わせて鍋要員の参照を書き換える
 * （手動チームの migrateManualTeams と同じ考え方）。
 * 件数が変わっていたら何もしない。何も変わらなければ
 * 同じオブジェクトを返す。
 */
export function migratePotTeams(
	teams: PotTeams,
	oldEntries: BoxEntry[],
	newEntries: BoxEntry[],
): PotTeams {
	const mapping = buildSerializeMapping(oldEntries, newEntries);
	if (mapping === null) {
		return teams;
	}
	let changed = false;
	const migrated: PotTeams = {};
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

/** 料理チャンス要員の保存キー（レシピ名 → 枠と目標発動回数）。 */
export const POKEDAY_CHANCE_TEAMS_STORAGE_KEY = "PokedayChanceTeams";

/** 料理チャンス要員の枠数（最大2匹まで同時にセットできる）。 */
export const CHANCE_TEAM_SIZE = 2;

/** 料理チャンス要員の目標発動回数（1日あたり）の既定値と範囲。 */
export const DEFAULT_CHANCE_TARGET_ACTIVATIONS = 3;
export const MIN_CHANCE_TARGET_ACTIVATIONS = 1;
export const MAX_CHANCE_TARGET_ACTIVATIONS = 30;

/** 目標発動回数を保存・入力の範囲（1〜30の整数）に丸める。 */
export function clampChanceTargetActivations(value: unknown): number {
	if (typeof value !== "number" || !Number.isFinite(value)) {
		return DEFAULT_CHANCE_TARGET_ACTIVATIONS;
	}
	return Math.max(
		MIN_CHANCE_TARGET_ACTIVATIONS,
		Math.min(MAX_CHANCE_TARGET_ACTIVATIONS, Math.floor(value)),
	);
}

/** 料理チャンス要員1レシピ分の設定（枠＋目標発動回数）。 */
export type ChanceTeamSetting = {
	/** 枠順のシリアライズ文字列（null は空き枠）。 */
	slots: (string | null)[];
	/** 1日の目標発動回数（合計）。 */
	targetActivations: number;
};

/** 料理チャンス要員：レシピ名 → 設定。 */
export type ChanceTeams = Record<string, ChanceTeamSetting>;

/** 保存済みの料理チャンス要員を読み込む。壊れていたら空として扱う。 */
export function loadChanceTeams(): ChanceTeams {
	const raw = readStorage(POKEDAY_CHANCE_TEAMS_STORAGE_KEY);
	if (raw === null || raw.trim() === "") {
		return {};
	}
	try {
		const parsed: unknown = JSON.parse(raw);
		if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
			return {};
		}
		const teams: ChanceTeams = {};
		for (const [recipeName, setting] of Object.entries(parsed)) {
			if (typeof setting !== "object" || setting === null || Array.isArray(setting)) {
				continue;
			}
			const record = setting as {
				slots?: unknown;
				targetActivations?: unknown;
			};
			const slots = Array.isArray(record.slots)
				? record.slots
						.slice(0, CHANCE_TEAM_SIZE)
						.map((slot) => (typeof slot === "string" ? slot : null))
				: [];
			while (slots.length < CHANCE_TEAM_SIZE) {
				slots.push(null);
			}
			const targetActivations = clampChanceTargetActivations(
				record.targetActivations,
			);
			// 全枠空きで目標も既定値なら「未設定」と同じなので保持しない。
			if (
				slots.some((slot) => slot !== null) ||
				targetActivations !== DEFAULT_CHANCE_TARGET_ACTIVATIONS
			) {
				teams[recipeName] = { slots, targetActivations };
			}
		}
		return teams;
	} catch {
		return {};
	}
}

/** 料理チャンス要員を localStorage に保存する。失敗しても例外を投げない。 */
export function saveChanceTeams(teams: ChanceTeams): void {
	try {
		if (typeof globalThis.localStorage === "undefined") {
			return;
		}
		globalThis.localStorage.setItem(
			POKEDAY_CHANCE_TEAMS_STORAGE_KEY,
			JSON.stringify(teams),
		);
	} catch {
		// 保存できない環境では諦める。
	}
}

/**
 * 保存された料理チャンス要員を現在のチェック済みボックスに照らして
 * 解決する（鍋要員の resolvePotTeam と同じ規則：枠の順序のまま、
 * ボックスにない・空き枠は飛ばし、重複は1匹として扱う）。
 */
export function resolveChanceTeam(
	setting: ChanceTeamSetting | undefined,
	checkedItems: PokemonBoxItem[],
): { members: PokemonBoxItem[]; targetActivations: number } {
	const targetActivations = clampChanceTargetActivations(
		setting?.targetActivations,
	);
	if (setting === undefined || setting.slots.length === 0) {
		return { members: [], targetActivations };
	}
	const bySerialized = new Map<string, PokemonBoxItem>();
	for (const item of checkedItems) {
		if (!bySerialized.has(item.serialize())) {
			bySerialized.set(item.serialize(), item);
		}
	}
	const members: PokemonBoxItem[] = [];
	const used = new Set<string>();
	for (const slot of setting.slots) {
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
		members.push(item);
		if (members.length >= CHANCE_TEAM_SIZE) {
			break;
		}
	}
	return { members, targetActivations };
}

/**
 * 料理チャンス要員からボックスにいないポケモンを落とす
 * （prunePotTeams と同じ規則。チェックOFFだけでは落とさない）。
 * 全枠空きで目標も既定値になったレシピのキーは消す。
 * 何も変わらなければ同じオブジェクトを返す。
 */
export function pruneChanceTeams(
	teams: ChanceTeams,
	entries: BoxEntry[],
): ChanceTeams {
	const inBox = new Set(entries.map((entry) => entry.item.serialize()));
	let changed = false;
	const pruned: ChanceTeams = {};
	for (const [recipeName, setting] of Object.entries(teams)) {
		const kept = setting.slots.map((slot) =>
			slot !== null && inBox.has(slot) ? slot : null,
		);
		if (
			kept.some((slot) => slot !== null) ||
			setting.targetActivations !== DEFAULT_CHANCE_TARGET_ACTIVATIONS
		) {
			pruned[recipeName] = {
				slots: kept,
				targetActivations: setting.targetActivations,
			};
			if (
				kept.length !== setting.slots.length ||
				kept.some((slot, index) => slot !== setting.slots[index])
			) {
				changed = true;
			}
		} else {
			changed = true;
		}
	}
	return changed ? pruned : teams;
}

/**
 * ボックス項目の編集に合わせて料理チャンス要員の参照を書き換える
 * （migratePotTeams と同じ考え方）。件数が変わっていたら何もしない。
 * 何も変わらなければ同じオブジェクトを返す。
 */
export function migrateChanceTeams(
	teams: ChanceTeams,
	oldEntries: BoxEntry[],
	newEntries: BoxEntry[],
): ChanceTeams {
	const mapping = buildSerializeMapping(oldEntries, newEntries);
	if (mapping === null) {
		return teams;
	}
	let changed = false;
	const migrated: ChanceTeams = {};
	for (const [recipeName, setting] of Object.entries(teams)) {
		migrated[recipeName] = {
			slots: setting.slots.map((slot) => {
				if (slot !== null && mapping.has(slot)) {
					changed = true;
					return mapping.get(slot) as string;
				}
				return slot;
			}),
			targetActivations: setting.targetActivations,
		};
	}
	return changed ? migrated : teams;
}

/** 回復要員の保存キー（レシピ名 → 最大2枠分のシリアライズ文字列）。 */
export const POKEDAY_VIGOR_TEAMS_STORAGE_KEY = "PokedayVigorTeams";

/** 回復要員の枠数（最大2匹まで同時にセットできる）。 */
export const VIGOR_TEAM_SIZE = 2;

/** 回復要員：レシピ名 → 枠順のシリアライズ文字列（null は空き枠）。 */
export type VigorTeams = Record<string, (string | null)[]>;

/** 保存済みの回復要員を読み込む。壊れていたら空として扱う。 */
export function loadVigorTeams(): VigorTeams {
	const raw = readStorage(POKEDAY_VIGOR_TEAMS_STORAGE_KEY);
	if (raw === null || raw.trim() === "") {
		return {};
	}
	try {
		const parsed: unknown = JSON.parse(raw);
		if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
			return {};
		}
		const teams: VigorTeams = {};
		for (const [recipeName, slots] of Object.entries(parsed)) {
			if (!Array.isArray(slots)) {
				continue;
			}
			const normalized = slots
				.slice(0, VIGOR_TEAM_SIZE)
				.map((slot) => (typeof slot === "string" ? slot : null));
			// 全枠空きのレシピは「回復要員なし」と同じなので保持しない。
			if (normalized.some((slot) => slot !== null)) {
				teams[recipeName] = normalized;
			}
		}
		return teams;
	} catch {
		return {};
	}
}

/** 回復要員を localStorage に保存する。失敗しても例外を投げない。 */
export function saveVigorTeams(teams: VigorTeams): void {
	try {
		if (typeof globalThis.localStorage === "undefined") {
			return;
		}
		globalThis.localStorage.setItem(
			POKEDAY_VIGOR_TEAMS_STORAGE_KEY,
			JSON.stringify(teams),
		);
	} catch {
		// 保存できない環境では諦める。
	}
}

/**
 * 保存された回復要員を現在のチェック済みボックスに照らして解決する。
 * 鍋要員と同じ規則：枠の順序のまま、ボックスにない・空き枠は
 * 飛ばし、同じシリアライズ文字列の重複は1匹として扱う。
 */
export function resolveVigorTeam(
	storedSlots: readonly (string | null)[] | undefined,
	checkedItems: PokemonBoxItem[],
): PokemonBoxItem[] {
	if (storedSlots === undefined || storedSlots.length === 0) {
		return [];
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
		if (team.length >= VIGOR_TEAM_SIZE) {
			break;
		}
	}
	return team;
}

/**
 * 回復要員からボックスにいないポケモンを落とす（prunePotTeams と
 * 同じ規則。チェックOFFだけでは落とさない）。全枠空きになった
 * レシピのキーは消す。何も変わらなければ同じオブジェクトを返す。
 */
export function pruneVigorTeams(
	teams: VigorTeams,
	entries: BoxEntry[],
): VigorTeams {
	const inBox = new Set(entries.map((entry) => entry.item.serialize()));
	let changed = false;
	const pruned: VigorTeams = {};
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

/**
 * ボックス項目の編集に合わせて回復要員の参照を書き換える
 * （migratePotTeams と同じ考え方）。件数が変わっていたら何もしない。
 * 何も変わらなければ同じオブジェクトを返す。
 */
export function migrateVigorTeams(
	teams: VigorTeams,
	oldEntries: BoxEntry[],
	newEntries: BoxEntry[],
): VigorTeams {
	const mapping = buildSerializeMapping(oldEntries, newEntries);
	if (mapping === null) {
		return teams;
	}
	let changed = false;
	const migrated: VigorTeams = {};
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
 * フォームにない項目（色違い・リボン・幻の食材など）は
 * ここには含めず、updateBoxEntry が元の項目から引き継ぐ。
 * オールマイティーのセット先スキルはフォームで選ぶ（ミュウのときだけ
 * 意味を持つ。上流 PokemonIv の versatileSkill と同じで、
 * シリアライズ文字列にもそのまま残る）。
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
	/**
	 * オールマイティー（へんげんじざい）のセット先スキル（上流の
	 * MainSkillName）。ミュウ以外では無視される。省略時は上流の
	 * 既定（ゆびをふる）になる。
	 */
	versatileSkill?: string;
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
		// オールマイティーのセット先（ミュウ以外では上流が無視し、
		// 未指定・候補外なら上流の既定＝ゆびをふるになる）。
		versatileSkill: values.versatileSkill as MainSkillName | undefined,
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
		versatileSkill: entry.item.iv.versatileSkill,
	};
}

/**
 * ボックス項目を編集した値で置き換える。候補フラグ・お気に入り属性・
 * セッション内 ID は引き継ぐ。ポケモンが変わっていないときは、
 * フォームにない項目（色違い・リボン・幻の食材・
 * 基準出現率の上書き）も元のまま残す。オールマイティーの
 * セット先スキルはフォームの値をそのまま使う（ミュウの編集で
 * 変えられる）。ポケモンが変わるときは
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
				versatileSkill: iv.versatileSkill,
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
	/** 選ばれたチーム（最大5匹）。 */
	team: PokemonBoxItem[];
	/**
	 * チーム合計の稼働日数（メンバー全員の必要時間の合計 ÷ 24時間）。
	 * チームが空・24時間では集め切れないとき null。
	 */
	totalDays: number | null;
	/** 稼働効率（エナジー ÷ 稼働日数）。totalDays が null のとき null。 */
	energyPerDay: number | null;
	/** チームごとの稼働日数（team と同じ並び）。必要時間 ÷ 24時間。 */
	workDaysByPokemon: number[];
	/**
	 * メンバーごとの必要時間（時間、0〜24。team と同じ並び）。
	 * 起きている時間から先に使うモデル（calculateTeamWorkHours）。
	 * 0 のメンバーは「編成不要」。
	 */
	hoursByPokemon: number[];
	/**
	 * チーム全体の不足（個数が 0 より大きい食材だけ、レシピの食材順）。
	 * 24時間働いても集め切れない分。空なら集め切れる。
	 */
	shortfall: { name: IngredientName; count: number }[];
	/**
	 * メンバーごとの不足（team と同じ並び。個数が 0 より大きい
	 * 食材だけ）。そのメンバーの割り当てを24時間で集め切れなかった分。
	 */
	memberShortfall: { name: IngredientName; count: number }[][];
	/**
	 * このチームに適用したおてつだいボーナスの人数（0-4）。
	 * チームメンバーのうち、現在のレベルで解放済みのサブスキルに
	 * 「おてつだいボーナス」を持つ匹数を数えたもの（上流の Team 実装
	 * MemberProfile.buildMemberProfiles と同じ数え方）。
	 */
	helpBonusCount: number;
	/**
	 * チーム文脈スキル（おてつだいサポートS・おてつだいブースト・
	 * スキルコピー・ほっぺすりすり）で必要数から差し引いた食材
	 * （実際に差し引いた量。個数が 0 より大きい食材だけ、
	 * レシピの食材順）。
	 */
	teamSkillBonus: { name: IngredientName; count: number }[];
	/**
	 * メンバーごとの参考エナジー（きのみ＋スキル。稼働時間で按分。
	 * team と同じ並び）。食材のエナジーは料理の最終エナジーに
	 * 含まれているため数えない。効率式には入らない参考値。
	 */
	energyByPokemon: number[];
	/**
	 * チーム文脈スキルのボーナスエナジー（付与おてつだいのきのみ分＋
	 * スキルコピーでコピーしたスキルのエナジー分＋ほっぺすりすりの
	 * 追加発動分）。食材ボーナスと同じく「1日分」の枠組み
	 * （毎日の発動回数ベース）で数える。
	 */
	teamSkillBonusEnergy: number;
	/**
	 * 参考エナジーの合計（メンバー分＋ボーナス分）。
	 * チームが無いとき null。効率式には入らない参考値。
	 */
	totalEnergy: number | null;
	/**
	 * 1日あたりの参考エナジー（totalEnergy ÷ totalDays）。
	 * totalDays が null（集め切れない・稼働なし）のとき null。
	 */
	referenceEnergyPerDay: number | null;
	/**
	 * 本隊の鍋拡張クレジット：チームメンバーのうち鍋拡張スキル
	 * 持ちが、割り当てられた稼働時間中に発動する鍋拡張の合計量
	 * （期待値）。鍋要員の必要量から差し引くための参考値で、
	 * 本隊の稼働・供給・効率には一切影響しない。
	 */
	potExpansionCredit: number;
};

/** チームが無い・計算できないときの BoxRecipeResult。 */
function emptyBoxRecipeResult(
	team: PokemonBoxItem[],
	helpBonusCount: number,
): BoxRecipeResult {
	return {
		team,
		totalDays: null,
		energyPerDay: null,
		workDaysByPokemon: [],
		hoursByPokemon: [],
		shortfall: [],
		memberShortfall: [],
		helpBonusCount,
		teamSkillBonus: [],
		energyByPokemon: [],
		teamSkillBonusEnergy: 0,
		totalEnergy: null,
		referenceEnergyPerDay: null,
		potExpansionCredit: 0,
	};
}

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

/** メインスキル名の解決（へんげんじざいはセット先スキルを見る。既存の供給量計算と同じ）。 */
function resolveMainSkillName(item: PokemonBoxItem): string {
	return item.iv.pokemon.skill === "Versatile"
		? item.iv.versatileSkill
		: item.iv.pokemon.skill;
}

/**
 * スキルコピー系かどうか（上流のスキル名は "Skill Copy" /
 * "Skill Copy (Mimic)" / "Skill Copy (Transform)" の3種で、
 * 上流 Team の SkillFactory はいずれも SkillCopySkill に
 * 割り当てる）。所持者はバリヤード系統（Mimic）とメタモン
 * （Transform）で、無印の "Skill Copy" の所持者は現行データ
 * にはいない。ゆびをふる（Metronome）やへんげんじざい
 * （Versatile）などのランダム系は名前が別なので対象に
 * ならない（ユーザーの判断で0のまま。「Skill Copy (Random)」
 * という名前は上流に存在しない）。
 */
function isSkillCopySkill(skillName: string): boolean {
	return skillName.startsWith("Skill Copy");
}

/**
 * スキルコピーでコピーできないスキル（上流 Team の
 * Skill/SkillCopy.ts の nonCopyableSkills と同じ）。
 * 所持者はそれぞれダークライ・ラティアス・ラティオス・
 * ミュウツー。
 */
const nonCopyableSkillNames: ReadonlySet<string> = new Set([
	"Charge Strength M (Bad Dreams)",
	"Energizing Cheer S (Heal Pulse)",
	"Berry Burst (Draco Meteor)",
	"Berry Zone (Psystrike)",
]);

/**
 * チーム文脈スキル（おてつだいサポートS / おてつだいブースト /
 * スキルコピー / ほっぺすりすり）の1日あたりボーナスを計算する。返り値は
 * ingredientNames と同じ並びの食材ボーナス量（個）と、
 * ボーナスエナジー（参考エナジー用）の組。
 *
 * モデル（決定的・反復なし。この関数自体は1回ぶんの計算）:
 * - 入力は各メンバーの24時間供給量（detailMaps）と
 *   おてつだい回数・スキル発動回数（getMemberSkillStats）、
 *   それに任意の稼働率（activityWeights、メンバーと同じ並びの
 *   0〜1。省略時は全員1＝フル稼働）。
 * - 稼働率は呼び出し側（calculateBoxRecipeResult）が反復で
 *   与えるもので、前回の解の稼働時間 ÷ 24時間。発生源の
 *   発動回数は稼働率で按分し（フル稼働なら24時間ぶん、
 *   稼働0なら0）、受け手側は稼働率で重み付けする（稼働0の
 *   メンバーは受け手の平均・合計・対象プールから外れる）。
 *   「1回あたり」の単価（おてつだい1回あたりの食材・きのみ、
 *   スキル発動1回あたりの食材・エナジー、発動率）は時間に
 *   よらない比率なので稼働率では変えない。
 * - 「通常おてつだい1回あたりの素の食材期待値」は
 *   base ÷ 通常おてつだい回数。上流のチームシミュレーションでも
 *   追加おてつだいは通常おてつだい1回の結果分布（extraBagUsage）を
 *   引くだけで、スキルは発動しない（PendingExtraHelp.ts）。
 *   そのため付与されたおてつだいからは素の食材・きのみだけが出る
 *   前提で、スキル由来の食材は数えない。
 * - おてつだいサポートS：対象はチーム全員（自分を含む）から
 *   一様ランダムなので、期待値は「発動回数 × 1回あたりの付与数
 *   （上流 getSkillValue）× 全員の1回あたり期待値の平均」。
 *   稼働率が与えられたときは、平均は稼働率で重み付けした平均
 *   （重み合計で割る）になり、稼働0のメンバーは分母からも
 *   外れる。
 * - おてつだいブースト：全員に付与されるので合計を使う。
 *   稼働率が与えられたときは、各メンバーの寄与を稼働率で
 *   重み付けした合計（稼働0のメンバーは寄与しない）。
 *   付与数は所持者と同じタイプの「異なる idForm の数」で増える
 *   （上流 Team の calculateSpecies と同じ数え方。単体計算の
 *   既定値 helperBoostSpecies は使わない）。
 * - スキルコピー：コピー先は自分以外のチームメンバーから
 *   一様ランダム（コピー不可スキル所持者を除く、上流
 *   SkillCopy.ts と同じ）。期待値は「自分の発動回数 ×
 *   コピー先全員の『発動1回あたりのスキル食材ベクトル』の
 *   平均」。稼働率が与えられたときは、平均はコピー先の
 *   稼働率で重み付けした平均になる。発動するのは自分なので、
 *   発動1回あたりの単価は
 *   コピー先のスキルを「自分のスキルレベル」で評価し直した
 *   値を使う（レベル参照はコピー側。コピー先自身のレベルで
 *   評価した detailMaps の skill 成分は使わない）。食材スキル
 *   でないメンバーは0ベクトルとして平均の分母に入る
 *   （コピー先がスキルコピー自身の場合も、上流では
 *   エナジーチャージSになるため0）。稼働率が与えられた
 *   ときは、0ベクトルのメンバーもその稼働率ぶんだけ分母に
 *   入る。
 *   簡略化：おてつだいサポートS／ブーストをコピーしても0
 *   （その2つの価値はこのボーナス計算でしか出ず、detailMaps の
 *   skill 成分は0。再帰はしない）。
 * - ほっぺすりすり（げんきエールS）：回復したメンバーが確率で
 *   「メインスキル発動可能ボーナス」（追加のスキル発動1回）を
 *   得る。対象はチーム全員（自分を含む）から選ばれる（上流
 *   Team の EnergizingCheer.ts と同じ。元気の少ないメンバーに
 *   寄る偏りは静的な期待値では表せないため、サポートSと同じく
 *   全員の一様平均で近似する）。ボーナス発生確率は上流 Team の
 *   EnergizingCheerNuzzleSkill.ts と同じく
 *   p = 1 − (1 − 対象のスキル発動率) ^ (所持者のスキルレベル + 1)。
 *   指数は「発動する側」＝トゲデマルのレベル、発動率は対象の
 *   1回あたり発動率（対象の発動回数 ÷ 通常おてつだい回数）。
 *   追加発動は対象自身のスキルが対象自身のレベルで出るので、
 *   単価は対象の発動1回あたり（detailMaps の skill 成分 ÷
 *   対象の発動回数、エナジーは調整済みスキルエナジー ÷
 *   対象の発動回数）を使う。期待値は「自分の発動回数 ×
 *   全員の (p × 単価) の平均」。稼働率が与えられたときは、
 *   平均は対象の稼働率で重み付けした平均になる。げんき回復
 *   そのものは数えない（ユーザーの判断）。対象がサポートS／
 *   ブースト／コピーの場合は単価が0なので自然に0になる
 *   （再帰しない）。
 *
 * ボーナスエナジーも同じ枠組み（発動回数ベース。発生源の
 * 発動回数は食材側と同じく稼働率で按分し、受け手の単価は
 * 稼働率で重み付けする）で数える：
 * - 付与おてつだいのきのみ分：「通常おてつだい1回あたりの
 *   きのみエナジー」= 1日のきのみエナジー ÷ 通常おてつだい回数
 *   を、サポートSは全員の平均、ブーストは全員の合計で使う
 *   （食材側と同じ分母・同じ重み）。
 * - スキルコピーのエナジー分：コピー先の「発動1回あたりの
 *   スキルエナジー」（調整済みスキルエナジー ÷ 発動回数）の
 *   平均 × 自分の発動回数。単価は食材側と同じく自分の
 *   スキルレベルで評価し直した値を使う。エナジーチャージ系・
 *   きのみバースト等をコピーした分がここに入る。食材スキルを
 *   コピーしてもエナジーは 0（調整済みスキルエナジーが 0 の
 *   ため。食材分は食材ボーナス側で数える）。サポートS／
 *   ブーストをコピーしても 0（再帰しない。食材側と同じ）。
 * - ほっぺすりすりのエナジー分：食材側と同じ (p × 単価) の
 *   枠組みで、単価に調整済みスキルエナジーの発動1回あたりを
 *   使う。
 */
export function calculateTeamSkillBonus(args: {
	team: PokemonBoxItem[];
	/** チームの実効24時間供給量マップ（おてつだいボーナス適用後）。base と skill を使う。 */
	detailMaps: BoxDetailMaps;
	helpParameter: StrengthParameter;
	helpBonusCount: number;
	/** レシピの「集める」食材（返り値の並びはこれに合わせる）。 */
	ingredientNames: IngredientName[];
	/**
	 * メンバー全員の基礎値（team と同じ並び）。呼び出し側で
	 * 既に計算している場合は渡す（再計算を避ける）。
	 */
	memberStats?: PokedayMemberSkillStats[];
	/**
	 * メンバー全員の稼働率（team と同じ並び、0〜1）。発生源の
	 * 発動回数を按分し、受け手側を重み付けする。省略時は全員1
	 * （＝従来の一方向計算と同じ）。
	 */
	activityWeights?: number[];
}): { ingredientBonus: number[]; energyBonus: number } {
	const { team, detailMaps, helpParameter, helpBonusCount, ingredientNames } =
		args;
	const bonus = new Array<number>(ingredientNames.length).fill(0);
	let energyBonus = 0;
	// 稼働率（範囲外は 0〜1 に丸める。省略・不正な値は 1）。
	const weightOf = (index: number): number => {
		const weight = args.activityWeights?.[index] ?? 1;
		return Number.isFinite(weight) ? Math.min(1, Math.max(0, weight)) : 1;
	};
	// 受け手全体の重み合計（重み付き平均の分母）。
	const totalWeight = team.reduce((sum, _item, index) => sum + weightOf(index), 0);
	const holders = team.filter((item) => {
		const skillName = resolveMainSkillName(item);
		return skillName === "Extra Helpful S" || skillName === "Helper Boost";
	});
	const copiers = team.filter((item) =>
		isSkillCopySkill(resolveMainSkillName(item)),
	);
	const nuzzlers = team.filter(
		(item) => resolveMainSkillName(item) === "Energizing Cheer S (Nuzzle)",
	);
	if (
		team.length === 0 ||
		(holders.length === 0 && copiers.length === 0 && nuzzlers.length === 0)
	) {
		return { ingredientBonus: bonus, energyBonus };
	}
	const statsList =
		args.memberStats ??
		team.map((item) =>
			getMemberSkillStats(item, helpParameter, helpBonusCount),
		);
	// スキルコピー用：コピー先のスキルを、指定したスキルレベルで
	// 評価したときの「発動1回あたり」の単価（食材ベクトルと
	// 調整済みスキルエナジー）。コピー先自身のレベルと同じなら
	// 既存の detailMaps / statsList をそのまま使い、違うときだけ
	// レベルを差し替えた個体で計算し直す（結果はキャッシュする）。
	type PerActivationYield = { ingredients: number[]; energy: number };
	const variantYieldCache = new Map<string, PerActivationYield>();
	const perActivationYieldAtLevel = (
		targetIndex: number,
		level: number,
	): PerActivationYield => {
		const target = team[targetIndex]!;
		const ownStats = statsList[targetIndex];
		if (level === target.iv.skillLevel) {
			const activations = ownStats?.skillCount ?? 0;
			const detailMap = detailMaps.get(target.id);
			return {
				ingredients: ingredientNames.map((name) =>
					activations > 0
						? (detailMap?.[name]?.skill ?? 0) / activations
						: 0,
				),
				energy:
					activations > 0
						? (ownStats?.skillEnergy ?? 0) / activations
						: 0,
			};
		}
		const cacheKey = `${targetIndex}:${level}`;
		const cached = variantYieldCache.get(cacheKey);
		if (cached !== undefined) {
			return cached;
		}
		const variantItem = new PokemonBoxItem(
			target.iv.clone({ skillLevel: level }),
		);
		const variantMap = getDailyIngredientDetailMapWithStrengthParameter(
			variantItem,
			helpParameter,
			helpBonusCount,
		);
		const variantStats = getMemberSkillStats(
			variantItem,
			helpParameter,
			helpBonusCount,
		);
		const activations = variantStats.skillCount;
		const ret: PerActivationYield = {
			ingredients: ingredientNames.map((name) =>
				activations > 0
					? (variantMap[name]?.skill ?? 0) / activations
					: 0,
			),
			energy: activations > 0 ? variantStats.skillEnergy / activations : 0,
		};
		variantYieldCache.set(cacheKey, ret);
		return ret;
	};
	if (holders.length > 0) {
		// メンバーごとの「通常おてつだい1回あたり」の素の食材期待値。
		const perHelpYields = team.map((item, index) => {
			const helpCount = statsList[index]?.helpCount ?? 0;
			const detailMap = detailMaps.get(item.id);
			return ingredientNames.map((name) => {
				const base = detailMap?.[name]?.base ?? 0;
				return helpCount > 0 ? base / helpCount : 0;
			});
		});
		// 受け手の寄与は稼働率で重み付けする：サポートSは
		// 重み付き平均、ブーストは重み付き合計。稼働0のメンバーは
		// どちらの分母・合計からも外れる。
		const weightedSumYields = ingredientNames.map((_, j) =>
			perHelpYields.reduce(
				(sum, row, index) => sum + weightOf(index) * (row[j] ?? 0),
				0,
			),
		);
		const weightedMeanYields =
			totalWeight > 0
				? weightedSumYields.map((value) => value / totalWeight)
				: weightedSumYields.map(() => 0);
		// メンバーごとの「通常おてつだい1回あたり」のきのみエナジー。
		const perHelpBerry = statsList.map((stats) =>
			stats.helpCount > 0 ? stats.berryStrength / stats.helpCount : 0,
		);
		const weightedSumBerry = perHelpBerry.reduce(
			(sum, value, index) => sum + weightOf(index) * value,
			0,
		);
		const weightedMeanBerry =
			totalWeight > 0 ? weightedSumBerry / totalWeight : 0;
		for (const holder of holders) {
			const holderIndex = team.indexOf(holder);
			const stats = statsList[holderIndex];
			if (stats === undefined || stats.skillCount <= 0) {
				continue;
			}
			if (resolveMainSkillName(holder) === "Extra Helpful S") {
				// スキルレベルは解決したスキルの最大レベルで丸める
				// （上流 PokemonStrength の扱いと同じ。ミュウの
				// スキルレベルは最大8だが、おてつだいサポートSの
				// 最大は7で、そのまま getSkillValue に渡すと
				// 上流が例外を投げる。鍋・チャンス・元気と同じ方針）。
				const grantsPerActivation = getSkillValue(
					"Extra Helpful S",
					Math.min(
						holder.iv.skillLevel,
						getMaxSkillLevel("Extra Helpful S"),
					),
				);
				// 発動回数は所持者の稼働率で按分する。
				const totalGrants =
					stats.skillCount * weightOf(holderIndex) * grantsPerActivation;
				ingredientNames.forEach((_, j) => {
					bonus[j] =
						(bonus[j] ?? 0) + totalGrants * (weightedMeanYields[j] ?? 0);
				});
				energyBonus += totalGrants * weightedMeanBerry;
			} else {
				// おてつだいブースト：所持者と同じタイプの異なる
				// idForm の数（上流 calculateSpecies と同じ）。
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
				const grantsPerActivation = getSkillValue(
					"Helper Boost",
					Math.min(
						holder.iv.skillLevel,
						getMaxSkillLevel("Helper Boost"),
					),
					species,
				);
				// 発動回数は所持者の稼働率で按分する。
				const totalGrants =
					stats.skillCount * weightOf(holderIndex) * grantsPerActivation;
				ingredientNames.forEach((_, j) => {
					bonus[j] =
						(bonus[j] ?? 0) + totalGrants * (weightedSumYields[j] ?? 0);
				});
				energyBonus += totalGrants * weightedSumBerry;
			}
		}
	}
	for (const copier of copiers) {
		const copierIndex = team.indexOf(copier);
		const copierStats = statsList[copierIndex];
		if (copierStats === undefined || copierStats.skillCount <= 0) {
			continue;
		}
		// コピー先候補：自分以外で、コピー不可スキルの所持者を除く。
		const targetIndexes = team
			.map((member, memberIndex) => ({ member, memberIndex }))
			.filter(
				({ member, memberIndex }) =>
					memberIndex !== copierIndex &&
					!nonCopyableSkillNames.has(resolveMainSkillName(member)),
			)
			.map(({ memberIndex }) => memberIndex);
		if (targetIndexes.length === 0) {
			continue;
		}
		// コピー先の「発動1回あたりのスキル食材ベクトル」の
		// 稼働率で重み付けした合計と、重みの合計（重み付き平均の
		// 分母）。単価はコピーする側（自分）のスキルレベルで評価する
		// （発動するのは自分だから）。発動回数が0のメンバーは
		// 0ベクトルとして分母に入る。スキルコピー自身・
		// サポートS／ブーストは単価が 0 なので、分子には入らず
		// その稼働率ぶんだけ分母に入る（コピー先がスキルコピー
		// 自身の場合は、上流ではエナジーチャージSとして発動する
		// ため食材は0）。
		const weightedSumVectors = new Array<number>(
			ingredientNames.length,
		).fill(0);
		let weightedSumPerActivationEnergy = 0;
		let targetWeightSum = 0;
		for (const targetIndex of targetIndexes) {
			const targetWeight = weightOf(targetIndex);
			targetWeightSum += targetWeight;
			if (isSkillCopySkill(resolveMainSkillName(team[targetIndex]!))) {
				continue;
			}
			const yields = perActivationYieldAtLevel(
				targetIndex,
				copier.iv.skillLevel,
			);
			ingredientNames.forEach((_, j) => {
				weightedSumVectors[j] =
					(weightedSumVectors[j] ?? 0) +
					targetWeight * (yields.ingredients[j] ?? 0);
			});
			weightedSumPerActivationEnergy += targetWeight * yields.energy;
		}
		if (targetWeightSum <= 0) {
			continue;
		}
		// 自分の発動回数は自分の稼働率で按分する。
		const copierActivations = copierStats.skillCount * weightOf(copierIndex);
		ingredientNames.forEach((_, j) => {
			bonus[j] =
				(bonus[j] ?? 0) +
				(copierActivations * (weightedSumVectors[j] ?? 0)) /
					targetWeightSum;
		});
		energyBonus +=
			(copierActivations * weightedSumPerActivationEnergy) /
			targetWeightSum;
	}
	for (const nuzzler of nuzzlers) {
		const nuzzlerIndex = team.indexOf(nuzzler);
		const nuzzlerStats = statsList[nuzzlerIndex];
		if (nuzzlerStats === undefined || nuzzlerStats.skillCount <= 0) {
			continue;
		}
		// 対象はチーム全員（自分を含む）。追加発動の確率は
		// p = 1 − (1 − 対象の発動率) ^ (所持者のスキルレベル + 1)
		// （上流 Team の EnergizingCheerNuzzleSkill と同じ。
		// 指数は発動する側＝トゲデマルのレベル、発動率は対象の
		// 「発動回数 ÷ 通常おてつだい回数」）。
		// 追加発動の単価は対象自身の発動1回あたり（対象のレベルで
		// 評価した detailMaps の skill 成分と調整済みスキル
		// エナジー）。対象がサポートS／ブースト／コピーの場合は
		// 単価が0なので自然に0になる（再帰しない）。
		const exponent = nuzzler.iv.skillLevel + 1;
		const weightedSumVectors = new Array<number>(
			ingredientNames.length,
		).fill(0);
		let weightedSumEnergy = 0;
		for (let targetIndex = 0; targetIndex < team.length; targetIndex++) {
			const targetStats = statsList[targetIndex];
			if (targetStats === undefined) {
				continue;
			}
			const rate =
				targetStats.helpCount > 0
					? Math.min(1, Math.max(0, targetStats.skillCount / targetStats.helpCount))
					: 0;
			const probability = 1 - (1 - rate) ** exponent;
			if (probability <= 0 || targetStats.skillCount <= 0) {
				continue;
			}
			// 対象の寄与は対象の稼働率で重み付けする。
			const targetWeight = weightOf(targetIndex);
			const detailMap = detailMaps.get(team[targetIndex]!.id);
			ingredientNames.forEach((name, j) => {
				weightedSumVectors[j] =
					(weightedSumVectors[j] ?? 0) +
					(targetWeight * probability * (detailMap?.[name]?.skill ?? 0)) /
						targetStats.skillCount;
			});
			weightedSumEnergy +=
				(targetWeight * probability * targetStats.skillEnergy) /
				targetStats.skillCount;
		}
		if (totalWeight <= 0) {
			continue;
		}
		// 自分の発動回数は自分の稼働率で按分する。
		const nuzzlerActivations =
			nuzzlerStats.skillCount * weightOf(nuzzlerIndex);
		ingredientNames.forEach((_, j) => {
			bonus[j] =
				(bonus[j] ?? 0) +
				(nuzzlerActivations * (weightedSumVectors[j] ?? 0)) / totalWeight;
		});
		energyBonus += (nuzzlerActivations * weightedSumEnergy) / totalWeight;
	}
	return { ingredientBonus: bonus, energyBonus };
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
 *
 * 選定方針（食材の「種類」を優先し、そのうえで効率を狙う）：
 * 1. カバレッジ優先の貪欲選択：まだ誰も持って来ていない食材を
 *    最も多くまかなえるポケモンを順に加える（同点なら供給量が多い順、
 *    それも同じなら元の並び順）。レシピの必要食材をすべて
 *    持って来られる顔ぶれをまず作るのが目的。
 * 2. 残りの枠は、そのレシピの食材の1日供給量の合計が多い順に埋める。
 * 3. 入れ替え改善：カバレッジ（持って来られる食材の数）を落とさず、
 *    評価が良くなる入れ替えだけを採用する。評価は、起きている
 *    時間帯の供給量マップ（awakeDetailMaps）が渡された場合は
 *    時間モデル（calculateTeamWorkHours：不足の合計→合計稼働日数、
 *    必要数は実際の食数で比べる）、渡されなければ従来の LP の
 *    総稼働日数（必要数は1食分。LPの総稼働日数は食数に比例する
 *    ので、チーム同士の優劣は食数によらず同じ）。
 * 全食材をまかなえる顔ぶれがボックス内に存在しない場合は、
 * まかなえる食材の数を最大化するところまでで止める（残りの食材は
 * LP が計算不能になり、呼び出し側は「—」表示のままになる）。
 * 候補が5匹以下なら全員がチームになる（従来どおり）。
 * 最終的な並びは従来どおり供給量の多い順（表示用）。
 * すべて決定的（乱数なし・同点は元の並び順）で、候補100匹規模でも
 * 入れ替え回数に上限（25回）を設けて高速に収束させる。
 */
export function selectRecipeTeam(
	items: PokemonBoxItem[],
	recipe: PokedayRecipe,
	detailMaps: Map<number, Partial<Record<string, PokedayIngredientDailyDetail>>>,
	options?: {
		/**
		 * 起きている時間帯ぶんの供給量マップ。渡すとフェーズ3の
		 * 入れ替え評価が新しい時間モデル（calculateTeamWorkHours）
		 * になり、渡さなければ従来の LP 稼働日数で評価する。
		 */
		awakeDetailMaps?: BoxDetailMaps;
		/** 評価に使う食数（時間モデルの24時間上限は食数で変わるため）。 */
		mealCount?: 1 | 3;
		/** 起きている時間（時間）。 */
		awakeHours?: number;
		/** 寝ている時間（時間）。 */
		asleepHours?: number;
	},
): PokemonBoxItem[] {
	const ingredientCount = recipe.ingredients.length;
	if (ingredientCount === 0 || items.length === 0) {
		return [];
	}
	type Candidate = {
		item: PokemonBoxItem;
		/** 元の配列での位置（同点時の安定した並びに使う）。 */
		index: number;
		/** レシピの食材順の1日供給量。 */
		rates: number[];
		/** レシピの食材順の起きている時間帯ぶんの供給量（任意）。 */
		awakeRates?: number[];
		/** レシピの食材順の寝ている時間帯ぶんの供給量（任意）。 */
		asleepRates?: number[];
		/** 供給量の合計（表示順とタイブレーク用）。 */
		score: number;
	};
	const candidates: Candidate[] = [];
	items.forEach((item, index) => {
		const detailMap = detailMaps.get(item.id);
		const rates = recipe.ingredients.map(
			(ingredient) => detailMap?.[ingredient.name]?.total ?? 0,
		);
		const score = rates.reduce((sum, rate) => sum + rate, 0);
		if (score > 0) {
			const awakeMap =
				options?.awakeDetailMaps?.get(item.id);
			const awakeRates =
				awakeMap === undefined
					? undefined
					: recipe.ingredients.map(
							(ingredient) =>
								awakeMap[ingredient.name]?.total ?? 0,
						);
			candidates.push({
				item,
				index,
				rates,
				awakeRates,
				asleepRates:
					awakeRates === undefined
						? undefined
						: rates.map((total, j) =>
								Math.max(0, total - (awakeRates[j] ?? 0)),
							),
				score,
			});
		}
	});
	if (candidates.length === 0) {
		return [];
	}
	// 供給量の多い順（同点は元の並び順）で安定させる。
	const byScore = [...candidates].sort(
		(a, b) => b.score - a.score || a.index - b.index,
	);
	if (candidates.length <= RECIPE_TEAM_SIZE) {
		return byScore.map((candidate) => candidate.item);
	}

	const requirements = recipe.ingredients.map((ingredient) => ingredient.count);
	const coveredCount = (team: Candidate[]): number => {
		let count = 0;
		for (let j = 0; j < ingredientCount; j++) {
			if (team.some((candidate) => (candidate.rates[j] ?? 0) > 0)) {
				count++;
			}
		}
		return count;
	};
	const lpDays = (team: Candidate[]): number | null =>
		calculateMinimumWorkDaysDetail(
			requirements,
			team.map((candidate) => candidate.rates),
		)?.totalDays ?? null;

	// 時間モデルでのチーム評価（不足の合計→小さく、合計稼働日数→小さく）。
	// awakeDetailMaps が渡されたときだけ使う。評価の必要数は実際の
	// 食数で数える（24時間の上限があるため、食数で優劣が変わる）。
	const useHoursEvaluation =
		options?.awakeDetailMaps !== undefined &&
		options?.awakeHours !== undefined &&
		options?.asleepHours !== undefined;
	const hoursRequirements = recipe.ingredients.map(
		(ingredient) => ingredient.count * (options?.mealCount ?? 1),
	);
	type TeamEvaluation = { shortfall: number; days: number };
	const evaluateTeam = (team: Candidate[]): TeamEvaluation => {
		const result = calculateTeamWorkHours(
			hoursRequirements,
			team.map((candidate) => candidate.awakeRates ?? candidate.rates),
			team.map((candidate) => candidate.asleepRates ?? candidate.rates.map(() => 0)),
			options?.awakeHours ?? 0,
			options?.asleepHours ?? 0,
		);
		if (result === null) {
			return { shortfall: Number.POSITIVE_INFINITY, days: Number.POSITIVE_INFINITY };
		}
		return {
			shortfall: result.shortfallByIngredient.reduce(
				(sum, amount) => sum + amount,
				0,
			),
			days: result.totalDays ?? Number.POSITIVE_INFINITY,
		};
	};
	const isBetterEvaluation = (a: TeamEvaluation, b: TeamEvaluation): boolean =>
		a.shortfall < b.shortfall - 1e-9 ||
		(Math.abs(a.shortfall - b.shortfall) <= 1e-9 && a.days < b.days - 1e-9);

	// フェーズ1：カバレッジ優先の貪欲選択。
	const team: Candidate[] = [];
	const inTeam = new Set<Candidate>();
	const covered = new Array<boolean>(ingredientCount).fill(false);
	while (team.length < RECIPE_TEAM_SIZE) {
		let best: Candidate | null = null;
		let bestNewlyCovered = 0;
		for (const candidate of byScore) {
			if (inTeam.has(candidate)) {
				continue;
			}
			let newlyCovered = 0;
			for (let j = 0; j < ingredientCount; j++) {
				if (!covered[j] && (candidate.rates[j] ?? 0) > 0) {
					newlyCovered++;
				}
			}
			if (newlyCovered > bestNewlyCovered) {
				best = candidate;
				bestNewlyCovered = newlyCovered;
			}
		}
		if (best === null) {
			break;
		}
		team.push(best);
		inTeam.add(best);
		for (let j = 0; j < ingredientCount; j++) {
			if ((best.rates[j] ?? 0) > 0) {
				covered[j] = true;
			}
		}
	}
	// フェーズ2：残りの枠を供給量の多い順に埋める。
	for (const candidate of byScore) {
		if (team.length >= RECIPE_TEAM_SIZE) {
			break;
		}
		if (!inTeam.has(candidate)) {
			team.push(candidate);
			inTeam.add(candidate);
		}
	}
	// フェーズ3：入れ替え改善。カバレッジを落とさず、評価が良くなる
	// 入れ替えだけを採用する。評価は、起きている時間帯の供給量が
	// ある場合は時間モデル（不足→合計稼働日数）、無ければ従来の
	// LP の総稼働日数。
	const MAX_TEAM_SWAPS = 25;
	let currentCovered = coveredCount(team);
	let currentDays = useHoursEvaluation ? null : lpDays(team);
	let currentEvaluation: TeamEvaluation | null = useHoursEvaluation
		? evaluateTeam(team)
		: null;
	let acceptedSwaps = 0;
	swapLoop: while (acceptedSwaps < MAX_TEAM_SWAPS) {
		for (let slot = 0; slot < team.length; slot++) {
			for (const candidate of byScore) {
				if (inTeam.has(candidate)) {
					continue;
				}
				const trial = [...team];
				trial[slot] = candidate;
				if (coveredCount(trial) < currentCovered) {
					continue;
				}
				if (useHoursEvaluation) {
					const evaluation = evaluateTeam(trial);
					if (
						currentEvaluation === null ||
						!isBetterEvaluation(evaluation, currentEvaluation)
					) {
						continue;
					}
					inTeam.delete(team[slot]!);
					team[slot] = candidate;
					inTeam.add(candidate);
					currentEvaluation = evaluation;
					currentCovered = coveredCount(team);
					acceptedSwaps++;
					continue swapLoop;
				}
				const days = lpDays(trial);
				if (days === null) {
					continue;
				}
				if (currentDays === null || days < currentDays - 1e-9) {
					inTeam.delete(team[slot]!);
					team[slot] = candidate;
					inTeam.add(candidate);
					currentDays = days;
					currentCovered = coveredCount(team);
					acceptedSwaps++;
					continue swapLoop;
				}
			}
		}
		break;
	}
	// 表示順は従来どおり供給量の多い順にそろえる。
	return [...team]
		.sort((a, b) => b.score - a.score || a.index - b.index)
		.map((candidate) => candidate.item);
}

export type BoxDetailMaps = Map<
	number,
	Partial<Record<string, PokedayIngredientDailyDetail>>
>;

/** チーム文脈ボーナスの反復計算の上限回数。 */
const TEAM_BONUS_MAX_ITERATIONS = 5;
/**
 * チーム文脈ボーナスの反復の収束判定：反復間で合計稼働時間
 * （＝合計稼働日数 × 24）と適用ボーナス量の両方の相対変化が
 * この値未満になったら打ち切る。
 */
const TEAM_BONUS_CONVERGENCE_THRESHOLD = 0.001;

export function calculateBoxRecipeResult(args: {
	items: PokemonBoxItem[];
	recipe: PokedayRecipe;
	parameter: StrengthParameter;
	helpParameter: StrengthParameter;
	mealCount: 1 | 3;
	/** 呼び出し側で用意した1日供給量マップ（省略時はここで計算する）。 */
	detailMaps?: BoxDetailMaps;
	/**
	 * 起きている時間帯ぶんの供給量マップ（省略時はチーム分をここで
	 * 計算する）。時間モデル（calculateTeamWorkHours）に使う。
	 */
	awakeDetailMaps?: BoxDetailMaps;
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
		return emptyBoxRecipeResult([], 0);
	}
	const detailMaps: BoxDetailMaps =
		args.detailMaps ??
		new Map(
			teamItems.map((item) => [
				item.id,
				getDailyIngredientDetailMap(item, { parameter: helpParameter }),
			]),
		);
	// 起きている時間・寝ている時間の内訳（上流 Energy の1日モデル。
	// 睡眠スコア100固定では 15.5時間 / 8.5時間）。
	const { awakeHours, asleepHours } = getAwakeAsleepWindow(helpParameter);
	const team =
		explicitTeam ??
		selectRecipeTeam(items, recipe, detailMaps, {
			awakeDetailMaps: args.awakeDetailMaps,
			mealCount,
			awakeHours,
			asleepHours,
		});
	if (team.length === 0) {
		return emptyBoxRecipeResult([], 0);
	}
	// おてつだいボーナスは編成ごとに数える（ステップ1の全体設定ではない）。
	// チームの自動選択はボーナスなしの供給量で行い、チームが決まってから
	// メンバー全員に人数分のボーナスを適用して供給量を取り直す。
	const helpBonusCount = countTeamHelpingBonus(team);
	let effectiveDetailMaps = detailMaps;
	let effectiveAwakeMaps: BoxDetailMaps =
		args.awakeDetailMaps ??
		new Map(
			team.map((item) => [
				item.id,
				getDailyIngredientAwakeDetailMap(item, helpParameter, 0),
			]),
		);
	if (helpBonusCount > 0) {
		effectiveDetailMaps = new Map(detailMaps);
		effectiveAwakeMaps = new Map(effectiveAwakeMaps);
		for (const item of team) {
			effectiveDetailMaps.set(
				item.id,
				getDailyIngredientDetailMapWithStrengthParameter(
					item,
					helpParameter,
					helpBonusCount,
				),
			);
			effectiveAwakeMaps.set(
				item.id,
				getDailyIngredientAwakeDetailMap(
					item,
					helpParameter,
					helpBonusCount,
				),
			);
		}
	}
	if (recipe.ingredients.length === 0) {
		// 集める食材が無い（全部「持ち越し」）ときは稼働なし。
		return emptyBoxRecipeResult(team, helpBonusCount);
	}
	const requirements = recipe.ingredients.map(
		(ingredient) => ingredient.count * mealCount,
	);
	// メンバー全員の基礎値（おてつだい回数・発動回数・きのみ／
	// スキルエナジー）。チーム文脈ボーナスと参考エナジーの両方で
	// 使うため、ここで1回だけ計算する。
	const memberStats = team.map((item) =>
		getMemberSkillStats(item, helpParameter, helpBonusCount),
	);
	// 時間モデル：起きている時間帯の供給量と、寝ている時間帯の
	// 供給量（24時間 − 起きている時間帯）に分けて渡す。
	const awakeRates = team.map((item) =>
		recipe.ingredients.map(
			(ingredient) =>
				effectiveAwakeMaps.get(item.id)?.[ingredient.name]?.total ?? 0,
		),
	);
	const asleepRates = team.map((item, index) =>
		recipe.ingredients.map(
			(ingredient, j) =>
				Math.max(
					0,
					(effectiveDetailMaps.get(item.id)?.[ingredient.name]?.total ??
						0) - (awakeRates[index]?.[j] ?? 0),
				),
		),
	);
	const dayHours = awakeHours + asleepHours;
	// チーム文脈スキル（おてつだいサポートS・おてつだいブースト・
	// スキルコピー・ほっぺすりすり）のボーナスと稼働時間の反復計算。
	//
	// モデル（最大5回反復＋緩和、決定的）:
	// - 1回目は全員フル稼働（稼働率1）でボーナスを計算し、
	//   必要数から差し引いて稼働時間を解く（従来の一方向計算と
	//   同じ出発点）。
	// - 2回目以降は、前回の解の稼働時間から稼働率
	//   （稼働時間 ÷ 24時間）を求めてボーナスを組み直し、
	//   差し引いて解き直す。発生源の発動回数は本人の稼働率で
	//   按分され、受け手は稼働率で重み付けされる（稼働0の
	//   メンバーは受け手から外れる）ため、少ししか働かない
	//   メンバーのボーナスが24時間ぶん計上される歪みが解消
	//   方向に向かう。
	// - 緩和：2回目以降に適用するボーナスは「今回の稼働率で
	//   計算したボーナス」と「前回のボーナス」の平均にする。
	//   スキル由来の食材が通常供給を大きく上回る編成では、
	//   ボーナス→稼働→ボーナスの負のフィードバックが振動
	//   しうるため、連続する2回の平均で振れを抑える（発生源が
	//   稼働0に固定される場合は、平均を繰り返すうちに 0 へ
	//   到達する）。
	// - 早期終了：反復間で合計稼働時間（合計稼働日数 × 24）と
	//   適用ボーナス量の両方の相対変化が 0.1% 未満になったら
	//   打ち切る（ボーナスが稼働時間にほとんど影響しない編成
	//   でも、ボーナス自体が落ち着くまで反復するため）。
	// - ボーナスが全く無いチーム（対象スキルなし、または
	//   ボーナス量がすべて0）では反復せず1回だけ解く。
	// 最終的なボーナス（表示・参考エナジー用）と稼働時間は、
	// 最後に解いた組でそろえる。
	const ingredientNames = recipe.ingredients.map(
		(ingredient) => ingredient.name,
	);
	const solveHours = (bonusVector: number[]) =>
		calculateTeamWorkHours(
			requirements.map((requirement, j) =>
				Math.max(0, requirement - (bonusVector[j] ?? 0)),
			),
			awakeRates,
			asleepRates,
			awakeHours,
			asleepHours,
		);
	let teamSkillBonusResult = calculateTeamSkillBonus({
		team,
		detailMaps: effectiveDetailMaps,
		helpParameter,
		helpBonusCount,
		ingredientNames,
		memberStats,
	});
	let hoursResult = solveHours(teamSkillBonusResult.ingredientBonus);
	if (hoursResult === null) {
		return emptyBoxRecipeResult(team, helpBonusCount);
	}
	const hasTeamSkillBonus =
		teamSkillBonusResult.ingredientBonus.some((amount) => amount > 0) ||
		teamSkillBonusResult.energyBonus > 0;
	if (hasTeamSkillBonus) {
		// 前回の反復で計算したボーナス（緩和の平均の片側）と、
		// 前回適用したボーナス（収束判定用）。
		let previousRawBonus = teamSkillBonusResult;
		let previousAppliedBonus = teamSkillBonusResult;
		let previousTotalHours = hoursResult.hoursByPokemon.reduce(
			(sum, hours) => sum + hours,
			0,
		);
		const bonusTotal = (bonus: { ingredientBonus: number[] }) =>
			bonus.ingredientBonus.reduce((sum, amount) => sum + amount, 0);
		let previousBonusTotal = bonusTotal(previousAppliedBonus);
		for (
			let iteration = 1;
			iteration < TEAM_BONUS_MAX_ITERATIONS;
			iteration++
		) {
			const activityWeights = hoursResult.hoursByPokemon.map((hours) =>
				Math.min(1, Math.max(0, hours / dayHours)),
			);
			const rawBonus = calculateTeamSkillBonus({
				team,
				detailMaps: effectiveDetailMaps,
				helpParameter,
				helpBonusCount,
				ingredientNames,
				memberStats,
				activityWeights,
			});
			// 緩和：今回と前回のボーナスの平均を今回の適用値にする。
			const relaxedBonus = {
				ingredientBonus: rawBonus.ingredientBonus.map(
					(amount, j) =>
						(amount + (previousRawBonus.ingredientBonus[j] ?? 0)) / 2,
				),
				energyBonus:
					(rawBonus.energyBonus + previousRawBonus.energyBonus) / 2,
			};
			const solved = solveHours(relaxedBonus.ingredientBonus);
			if (solved === null) {
				break;
			}
			teamSkillBonusResult = relaxedBonus;
			hoursResult = solved;
			previousRawBonus = rawBonus;
			previousAppliedBonus = relaxedBonus;
			const totalHours = solved.hoursByPokemon.reduce(
				(sum, hours) => sum + hours,
				0,
			);
			const hoursChange =
				previousTotalHours > 0
					? Math.abs(totalHours - previousTotalHours) /
						previousTotalHours
					: Math.abs(totalHours - previousTotalHours);
			previousTotalHours = totalHours;
			const appliedTotal = bonusTotal(previousAppliedBonus);
			const bonusChange =
				previousBonusTotal > 0
					? Math.abs(appliedTotal - previousBonusTotal) /
						previousBonusTotal
					: Math.abs(appliedTotal - previousBonusTotal);
			previousBonusTotal = appliedTotal;
			if (
				hoursChange < TEAM_BONUS_CONVERGENCE_THRESHOLD &&
				bonusChange < TEAM_BONUS_CONVERGENCE_THRESHOLD
			) {
				break;
			}
		}
	}
	const teamSkillBonusVector = teamSkillBonusResult.ingredientBonus;
	const teamSkillBonusEnergy = teamSkillBonusResult.energyBonus;
	// 記録・表示用は「実際に差し引いた量」（必要数で頭打ち）。
	const appliedTeamSkillBonus = teamSkillBonusVector.map((amount, j) =>
		Math.min(amount, requirements[j] ?? 0),
	);
	const totalDays =
		hoursResult.totalDays !== null && hoursResult.totalDays > 0
			? hoursResult.totalDays
			: null;
	// 本隊の鍋拡張クレジット：鍋拡張スキル持ちのメンバーが、
	// 割り当てられた稼働時間（起きている時間帯→寝ている時間帯の
	// 順に使う。時間変換と同じ並び）中に発動する鍋拡張の合計量。
	// 発動回数は時間帯ごとのレート（24時間・起きている時間帯の
	// skillCount から算出）× 使った時間の期待値。鍋要員の必要量
	// から差し引くためだけの参考値で、本隊の計算は変えない。
	const potExpansionCredit = team.reduce((sum, item, index) => {
		const amount = getPotExpansionAmount(item);
		if (amount === null) {
			return sum;
		}
		const stats = memberStats[index];
		if (stats === undefined) {
			return sum;
		}
		const awakeCount = getMemberAwakeSkillCount(
			item,
			helpParameter,
			helpBonusCount,
		);
		const asleepCount = Math.max(0, stats.skillCount - awakeCount);
		const hours = hoursResult.hoursByPokemon[index] ?? 0;
		const awakeUsed = Math.min(hours, awakeHours);
		const asleepUsed = Math.max(0, hours - awakeHours);
		const activations =
			(awakeHours > 0 ? (awakeCount / awakeHours) * awakeUsed : 0) +
			(asleepHours > 0 ? (asleepCount / asleepHours) * asleepUsed : 0);
		return sum + amount * activations;
	}, 0);
	// 参考エナジー（きのみ＋スキル）：メンバーごとに、24時間の
	// エナジーと起きている時間帯ぶんのエナジーを、実際に使った
	// 時間（起きている時間帯→寝ている時間帯の順。時間モデルの
	// 時間変換と同じ並び）で按分する。寝ている時間帯ぶんは
	// 「24時間 − 起きている時間帯」の差し引き。食材のエナジーは
	// 料理の最終エナジーに含まれているため数えない。
	const energyByPokemon = team.map((item, index) => {
		const stats = memberStats[index];
		if (stats === undefined) {
			return 0;
		}
		const fullEnergy = stats.berryStrength + stats.skillEnergy;
		const awakeEnergy = getMemberAwakeEnergy(
			item,
			helpParameter,
			helpBonusCount,
		);
		const asleepEnergy = Math.max(0, fullEnergy - awakeEnergy);
		const hours = hoursResult.hoursByPokemon[index] ?? 0;
		const awakeUsed = Math.min(hours, awakeHours);
		const asleepUsed = Math.max(0, hours - awakeHours);
		return (
			(awakeHours > 0 ? (awakeEnergy * awakeUsed) / awakeHours : 0) +
			(asleepHours > 0 ? (asleepEnergy * asleepUsed) / asleepHours : 0)
		);
	});
	const totalEnergy =
		energyByPokemon.reduce((sum, value) => sum + value, 0) +
		teamSkillBonusEnergy;
	const finalEnergy = getRecipeFinalEnergy(recipe, parameter);
	const toShortfallList = (amounts: number[]) =>
		recipe.ingredients
			.map((ingredient, j) => ({
				name: ingredient.name,
				count: amounts[j] ?? 0,
			}))
			.filter((entry) => entry.count > 1e-6);
	return {
		team,
		totalDays,
		energyPerDay:
			totalDays === null ? null : (finalEnergy * mealCount) / totalDays,
		workDaysByPokemon: hoursResult.hoursByPokemon.map(
			(hours) => hours / dayHours,
		),
		hoursByPokemon: hoursResult.hoursByPokemon,
		shortfall: toShortfallList(hoursResult.shortfallByIngredient),
		memberShortfall: hoursResult.memberShortfallByIngredient.map(
			toShortfallList,
		),
		helpBonusCount,
		teamSkillBonus: toShortfallList(appliedTeamSkillBonus),
		energyByPokemon,
		teamSkillBonusEnergy,
		totalEnergy,
		referenceEnergyPerDay:
			totalDays === null ? null : totalEnergy / totalDays,
		potExpansionCredit,
	};
}

/** 鍋拡張スキル（1回の発動で鍋の容量を増やすスキル）。 */
const potExpansionSkillNames: ReadonlySet<string> = new Set([
	"Cooking Power-Up S",
	"Cooking Power-Up S (Minus)",
	"Cooking Advance S (Mystical Fire)",
]);

/**
 * そのポケモンが鍋要員として1回の発動で増やす鍋容量。
 * 鍋拡張スキルを持たないポケモンは null。
 * スキルレベルは、解決したスキルの最大レベルで丸める
 * （オールマイティーでセットした場合に上流 PokemonStrength が
 * Math.min(skillLevel, maxSkillLevel) とするのと同じ扱い。
 * ミュウのスキルレベルは最大8だが鍋拡張スキルの最大は7）。
 * 1回あたりの量は上流 getSkillValue の表どおり。
 */
export function getPotExpansionAmount(item: PokemonBoxItem): number | null {
	const skillName = resolveMainSkillName(item);
	if (!potExpansionSkillNames.has(skillName)) {
		return null;
	}
	const mainSkillName = skillName as MainSkillName;
	const level = Math.min(
		item.iv.skillLevel,
		getMaxSkillLevel(mainSkillName),
	);
	const amount = getSkillValue(mainSkillName, level);
	return amount > 0 ? amount : null;
}

/** 鍋要員の候補になるポケモンかどうか。 */
export function isPotCrewCandidate(item: PokemonBoxItem): boolean {
	return getPotExpansionAmount(item) !== null;
}

export type PotCrewMemberResult = {
	item: PokemonBoxItem;
	/** 1回の発動で増やす鍋容量（上流 getSkillValue）。 */
	amountPerActivation: number;
	/** 必要時間（時間）。クルー全員が同じ T になる。 */
	hours: number;
	/** このメンバーの参考エナジー（きのみ＋スキル、T で按分）。 */
	referenceEnergy: number;
};

export type PotCrewResult = {
	/** 1食分の食材合計（レシピの必要数の合計）。 */
	perMealTotal: number;
	/** 実効鍋容量（チケット使用時は基本容量×1.5 の切り捨て）。 */
	effectiveCapacity: number;
	/** 1食あたりの鍋不足分（max(0, 1食分 − 実効容量)）。 */
	shortfallPerMeal: number;
	/** 1日に必要な拡張量（1食あたりの不足 × 食数）。 */
	dayRequirement: number;
	/**
	 * 本隊の鍋拡張クレジットのうち、必要量に充当した量
	 * （min(クレジット, dayRequirement)）。
	 */
	mainTeamCredit: number;
	/** 鍋要員がまかなう必要量（dayRequirement − mainTeamCredit）。 */
	crewRequirement: number;
	/**
	 * 要員が1日に必要な発動回数（整数）。1食あたりの要員の
	 * まかなう分を、要員のうち最小の1回あたり拡張量で割って
	 * 切り上げ、食数を掛けたもの。拡張が不要なとき・本隊の
	 * クレジットでまかなえるとき・要員がいないときは 0。
	 */
	requiredActivations: number;
	/** 拡張が必要かどうか（dayRequirement > 0）。 */
	required: boolean;
	/**
	 * 24時間以内に必要発動回数へ到達できるかどうか。
	 * クルーがいない・レートが0のときも false。
	 */
	feasible: boolean;
	/**
	 * クルー全員の必要時間 T（時間、0.01精度で切り上げ）。
	 * 拡張が不要なとき 0、到達不能なとき null。
	 */
	hours: number | null;
	/** T 時点でのクルー合計の推定発動回数（到達不能なときは24時間時点）。 */
	totalActivations: number;
	/**
	 * 24時間働いても足りない拡張量（整数化した目標 =
	 * 必要発動回数 × 最小の拡張量 に対して）。到達可能な
	 * とき 0。クルーがいないときは crewRequirement そのもの。
	 */
	remainingShortfall: number;
	/** メンバーごとの結果（クルーの並び順）。 */
	members: PotCrewMemberResult[];
	/** クルー合計の参考エナジー（きのみ＋スキル、T で按分）。 */
	totalReferenceEnergy: number;
};

/**
 * 鍋要員の計算（参考値専用）。
 *
 * モデル:
 * - 1食分の食材合計が実効鍋容量を超える分が「1食あたりの不足」。
 *   1日に必要な拡張量は 不足 × 食数。拡張は料理をするたびに
 *   リセットされるが、ここでは1日分をまとめて数える簡略化とする
 *   （食ごとの再計算はしない）。
 * - 実効容量は、良いキャンプチケット使用時に基本容量 × 1.5
 *   （切り捨て）にする（ゲーム内の仕様。従来 pokeday に鍋容量の
 *   概念が無かったため、この機能で新しく導入する規則）。
 * - クルーは最大2匹。全員が0時間目から同時に働き、合計の発動回数が
 *   1日の必要発動回数に到達した時点で全員が抜けるため、全員の
 *   必要時間は同じ T になる。
 * - 必要発動回数は整数で数える（スキル発動に小数はないため）。
 *   本隊のクレジットを差し引いた後に要員がまかなう分を食ごとに
 *   割り、要員のうち最小の1回あたり拡張量で割って切り上げる
 *   （例：1食の不足34・1回の拡張31なら2回/食。3食で6回/日）。
 *   最小の拡張量で切り上げるのは、どの要員が発動しても不足分を
 *   確実にまかなえる側に倒すため。要員側の発動回数そのものは
 *   期待値（上流の skillCount）のままで、必要回数への到達判定に
 *   だけ整数化が効く。本隊のクレジットは期待値なので小数のまま
 *   差し引く。
 * - 発動レートは時間帯ごとに線形（起きている時間帯ぶんは
 *   period = 起きている時間の計算、寝ている時間帯ぶんは24時間
 *   との差し引き）で、食材の時間モデルと同じ区分線形の考え方。
 * - T は 0.01 時間精度で、必要量に到達する最小の値に切り上げる。
 *   24時間でも到達しない場合は到達不能とし、24時間時点の不足を残す。
 * - 参考エナジーは、メンバーごとに（きのみ＋調整済みスキル）
 *   エナジーを T で按分したもの（メインの参考エナジーと同じ按分）。
 *   鍋拡張スキルのスキルエナジーは調整済み定義で 0 のため、
 *   実質きのみ分が中心になる。
 * - 本隊の鍋拡張クレジット（calculateBoxRecipeResult の
 *   potExpansionCredit）を渡すと、必要量から先に差し引く。
 *   本隊だけでまかなえる場合はクルーの必要時間は 0 になる。
 *   クレジットは本隊の稼働の副産物であり、本隊の計算自体は
 *   一切変えない。
 *
 * 参考値の枠組み（ユーザーの決定）:
 * - 効率式・合計稼働日数・メイン編成の食材供給・チーム文脈
 *   ボーナスには一切入れない。おてつだいボーナス人数にも数えない
 *   （クルー自身の基礎値も、おてつだいボーナス人数 0 で計算する
 *   独立した枠組み）。
 * - クルーの食材はどこにも数えない。
 */
export function calculatePotCrewResult(args: {
	recipe: PokedayRecipe;
	mealCount: 1 | 3;
	/** 鍋の基本容量（ステップ1の設定。既定81）。 */
	baseCapacity: number;
	/** 良いキャンプチケットを使うか（実効容量は基本容量×1.5）。 */
	isGoodCampTicketSet: boolean;
	/** 鍋要員（最大2匹。対象外のポケモンはここで落とす）。 */
	crew: PokemonBoxItem[];
	helpParameter: StrengthParameter;
	/**
	 * 本隊の鍋拡張クレジット（本隊メンバーが稼働中に発動する
	 * 鍋拡張の合計量）。必要量から先に差し引く。省略時は 0。
	 */
	mainTeamCredit?: number;
}): PotCrewResult {
	const { recipe, mealCount, baseCapacity, isGoodCampTicketSet, crew } =
		args;
	const helpParameter = args.helpParameter;
	const perMealTotal = recipe.ingredients.reduce(
		(sum, ingredient) => sum + ingredient.count,
		0,
	);
	const effectiveCapacity = isGoodCampTicketSet
		? Math.floor(baseCapacity * 1.5)
		: baseCapacity;
	const shortfallPerMeal = Math.max(0, perMealTotal - effectiveCapacity);
	const dayRequirement = shortfallPerMeal * mealCount;
	// 本隊のクレジットは必要量の範囲でだけ充当する。
	const mainTeamCredit = Math.min(
		Math.max(0, args.mainTeamCredit ?? 0),
		dayRequirement,
	);
	const crewRequirement = dayRequirement - mainTeamCredit;
	// 対象スキルのポケモンだけをクルーとして扱う。
	const eligible = crew
		.map((item) => ({ item, amount: getPotExpansionAmount(item) }))
		.filter(
			(entry): entry is { item: PokemonBoxItem; amount: number } =>
				entry.amount !== null,
		)
		.slice(0, POT_TEAM_SIZE);
	const emptyMembers: PotCrewMemberResult[] = eligible.map((entry) => ({
		item: entry.item,
		amountPerActivation: entry.amount,
		hours: 0,
		referenceEnergy: 0,
	}));
	if (dayRequirement <= 0) {
		return {
			perMealTotal,
			effectiveCapacity,
			shortfallPerMeal,
			dayRequirement,
			mainTeamCredit,
			crewRequirement,
			requiredActivations: 0,
			required: false,
			feasible: true,
			hours: 0,
			totalActivations: 0,
			remainingShortfall: 0,
			members: emptyMembers,
			totalReferenceEnergy: 0,
		};
	}
	if (crewRequirement <= 0) {
		// 本隊の鍋拡張だけで必要量をまかなえる。
		return {
			perMealTotal,
			effectiveCapacity,
			shortfallPerMeal,
			dayRequirement,
			mainTeamCredit,
			crewRequirement,
			requiredActivations: 0,
			required: true,
			feasible: true,
			hours: 0,
			totalActivations: 0,
			remainingShortfall: 0,
			members: emptyMembers,
			totalReferenceEnergy: 0,
		};
	}
	if (eligible.length === 0) {
		return {
			perMealTotal,
			effectiveCapacity,
			shortfallPerMeal,
			dayRequirement,
			mainTeamCredit,
			crewRequirement,
			requiredActivations: 0,
			required: true,
			feasible: false,
			hours: null,
			totalActivations: 0,
			remainingShortfall: crewRequirement,
			members: [],
			totalReferenceEnergy: 0,
		};
	}
	const { awakeHours, asleepHours } = getAwakeAsleepWindow(helpParameter);
	const dayHours = awakeHours + asleepHours;
	// メンバーごとの発動レート（回/時）とエナジー基礎値。
	// おてつだいボーナス人数は 0（クルーは独立した参考枠組みで、
	// メイン編成の人数には数えない・数えられない）。
	const memberData = eligible.map((entry) => {
		const stats = getMemberSkillStats(entry.item, helpParameter, 0);
		const awakeCount = getMemberAwakeSkillCount(entry.item, helpParameter, 0);
		const asleepCount = Math.max(0, stats.skillCount - awakeCount);
		const fullEnergy = stats.berryStrength + stats.skillEnergy;
		const awakeEnergy = getMemberAwakeEnergy(entry.item, helpParameter, 0);
		return {
			...entry,
			awakeRate: awakeHours > 0 ? awakeCount / awakeHours : 0,
			asleepRate: asleepHours > 0 ? asleepCount / asleepHours : 0,
			fullEnergy,
			awakeEnergy,
			asleepEnergy: Math.max(0, fullEnergy - awakeEnergy),
		};
	});
	const activationsAt = (
		data: (typeof memberData)[number],
		hours: number,
	): number =>
		data.awakeRate * Math.min(hours, awakeHours) +
		data.asleepRate * Math.max(0, hours - awakeHours);
	const expansionAt = (hours: number): number =>
		memberData.reduce(
			(sum, data) => sum + data.amount * activationsAt(data, hours),
			0,
		);
	const expansionAtDayEnd = expansionAt(dayHours);
	// 必要発動回数（整数）。要員がまかなう分を食ごとに割り、
	// 要員のうち最小の拡張量で割って切り上げる（本隊クレジットは
	// 期待値として小数のまま差し引き済み）。合計の発動回数が
	// この回数に届けば、どの要員の発動でも1回あたり最小の
	// 拡張量以上が得られるため、拡張量も必要量以上になる。
	const minAmount = Math.min(...memberData.map((data) => data.amount));
	const requiredActivationsPerMeal = Math.ceil(
		crewRequirement / mealCount / minAmount - 1e-9,
	);
	const requiredActivations = requiredActivationsPerMeal * mealCount;
	const targetExpansion = requiredActivations * minAmount;
	const combinedActivationsAt = (hours: number): number =>
		memberData.reduce((sum, data) => sum + activationsAt(data, hours), 0);
	const activationsAtAwakeEnd = combinedActivationsAt(awakeHours);
	const activationsAtDayEnd = combinedActivationsAt(dayHours);
	let hours: number | null;
	let feasible = true;
	if (requiredActivations <= activationsAtAwakeEnd) {
		const slope =
			awakeHours > 0 ? activationsAtAwakeEnd / awakeHours : 0;
		const exact = slope > 0 ? requiredActivations / slope : 0;
		hours = Math.ceil((exact - 1e-9) * 100) / 100;
	} else if (requiredActivations <= activationsAtDayEnd) {
		const slope =
			asleepHours > 0
				? (activationsAtDayEnd - activationsAtAwakeEnd) / asleepHours
				: 0;
		const exact =
			slope > 0
				? awakeHours +
					(requiredActivations - activationsAtAwakeEnd) / slope
				: dayHours;
		hours = Math.ceil((exact - 1e-9) * 100) / 100;
	} else {
		feasible = false;
		hours = null;
	}
	const workHours = feasible && hours !== null ? hours : dayHours;
	const totalActivations = memberData.reduce(
		(sum, data) => sum + activationsAt(data, workHours),
		0,
	);
	const members: PotCrewMemberResult[] = memberData.map((data) => {
		const awakeUsed = Math.min(workHours, awakeHours);
		const asleepUsed = Math.max(0, workHours - awakeHours);
		const referenceEnergy =
			(awakeHours > 0 ? (data.awakeEnergy * awakeUsed) / awakeHours : 0) +
			(asleepHours > 0
				? (data.asleepEnergy * asleepUsed) / asleepHours
				: 0);
		return {
			item: data.item,
			amountPerActivation: data.amount,
			hours: workHours,
			referenceEnergy,
		};
	});
	return {
		perMealTotal,
		effectiveCapacity,
		shortfallPerMeal,
		dayRequirement,
		mainTeamCredit,
		crewRequirement,
		requiredActivations,
		required: true,
		feasible,
		hours,
		totalActivations,
		remainingShortfall: feasible
			? 0
			: Math.max(0, targetExpansion - expansionAtDayEnd),
		members,
		totalReferenceEnergy: members.reduce(
			(sum, member) => sum + member.referenceEnergy,
			0,
		),
	};
}

/** 料理チャンス系スキル（1回の発動で大成功確率を上げるスキル）。 */
const tastyChanceSkillNames: ReadonlySet<string> = new Set([
	"Tasty Chance S",
	"Cooking Assist S (Bulk Up)",
	"Cooking Advance S (Mystical Fire)",
]);

/**
 * そのポケモンが料理チャンス要員として1回の発動で上げる
 * 大成功確率（%ポイント）。対象スキルを持たないポケモンは null。
 * - 料理チャンスS：上流 getSkillValue（スキルLv1〜6で 4/5/6/7/8/10）
 * - ビルドアップ・マジカルフレイム：大成功分の上流
 *   getSkillSubValue（スキルLv1〜7で 1/2/2/3/3/4/5）
 * スキルレベルは解決したスキルの最大レベルで丸める（鍋拡張と同じ）。
 */
export function getTastyChanceAmount(item: PokemonBoxItem): number | null {
	const skillName = resolveMainSkillName(item);
	if (!tastyChanceSkillNames.has(skillName)) {
		return null;
	}
	const mainSkillName = skillName as MainSkillName;
	const level = Math.min(
		item.iv.skillLevel,
		getMaxSkillLevel(mainSkillName),
	);
	const amount =
		mainSkillName === "Tasty Chance S"
			? getSkillValue(mainSkillName, level)
			: getSkillSubValue(mainSkillName, level);
	return amount > 0 ? amount : null;
}

/** 料理チャンス要員の候補になるポケモンかどうか。 */
export function isChanceCrewCandidate(item: PokemonBoxItem): boolean {
	return getTastyChanceAmount(item) !== null;
}

export type ChanceCrewMemberResult = {
	item: PokemonBoxItem;
	/** 1回の発動で上げる大成功確率（%ポイント）。 */
	chancePerActivation: number;
	/** 必要時間（時間）。クルー全員が同じ T になる。 */
	hours: number;
	/** このメンバーの参考エナジー（きのみ＋スキル、T で按分）。 */
	referenceEnergy: number;
};

export type ChanceCrewResult = {
	/** 1日の目標発動回数（合計、1〜30に丸めた値）。 */
	targetActivations: number;
	/** 目標に24時間以内に到達できるかどうか。 */
	targetReached: boolean;
	/**
	 * クルー全員の必要時間 T（時間、0.01精度で切り上げ）。
	 * 目標に届かないときは 24。クルーがいないときは 0。
	 */
	hours: number;
	/** T 時点でのクルー合計の推定発動回数（期待値）。 */
	totalActivations: number;
	/**
	 * 持ち越しの開始ボーナス（%ポイント）。昨日の夕食後の発動が
	 * 今日の開始時点に残っている分（定常状態の前提）。
	 */
	carryoverBonus: number;
	/** クルーがいる場合の大成功エナジーの期待値（1日・3食分）。 */
	expectedGainWithCrew: number;
	/** クルーがいない場合の大成功エナジーの期待値（= 3 × 10% × 最終エナジー）。 */
	expectedGainWithout: number;
	/** 大成功によるエナジー増加期待値（with − without）。 */
	incrementalGain: number;
	/** クルー全員の合計稼働時間（T × 人数）。 */
	totalCrewHours: number;
	/**
	 * 稼働効率：増加期待値 ÷（合計稼働時間 ÷ 24）。
	 * 稼働時間が 0 のとき null。
	 */
	gainPerWorkDay: number | null;
	/** メンバーごとの結果（クルーの並び順）。 */
	members: ChanceCrewMemberResult[];
	/** クルー合計の参考エナジー（きのみ＋スキル、T で按分）。 */
	totalReferenceEnergy: number;
};

/** 料理の時刻（1日の開始からの時間）。朝食6時・昼食12時・夕食18時、1日の開始は4時。 */
const CHANCE_MEAL_HOURS: readonly number[] = [2, 8, 14];
/** 素の大成功確率（平日、%）。 */
const GREAT_SUCCESS_BASE_RATE = 10;
/** 大成功確率アップの上限（%ポイント。素と合わせて最大80%）。 */
const GREAT_SUCCESS_BONUS_CAP = 70;
/** 大成功の倍率（平日）。 */
const GREAT_SUCCESS_MULTIPLIER = 2;

/**
 * 料理チャンス要員の計算（参考値専用）。
 *
 * モデル（平日に統一。日曜の3倍・30%は扱わない）:
 * - 大成功は最終エナジーが2倍になる。素の確率は10%。
 *   チャンスのボーナスは最大 +70% まで重なり（合計最大80%）、
 *   大成功するとリセットされる（検証Wikiの仕様）。
 * - クルーは最大2匹。全員が0時間目から同時に働き、合計の
 *   推定発動回数が目標回数に到達した時点で全員が抜ける
 *   （全員同じ時間 T。鍋要員と同じ枠組み・同じ発動レート）。
 *   24時間でも目標に届かない場合は T = 24 とし、実際に
 *   見込める発動回数で計算して到達不能の印を付ける。
 * - ボーナスの蓄積 B(t) = Σ（1回の確率上昇 × t 時点までの
 *   推定発動回数）。発動は稼働時間 [0, T] の間だけ起こる。
 *   食事は 2・8・14 時間目（朝・昼・晩）。夕食（14時間目）より
 *   後に発動した分は翌朝の開始ボーナスとして持ち越す
 *   （毎日同じ運用の定常状態として、今日の開始ボーナス
 *   B0 = B(T) − B(14) とする。T ≤ 14 のとき B0 = 0）。
 * - 期待値は3食ぶんの経路をすべて数える決定論的な計算：
 *   状態は「現在の蓄積ボーナス」で、大成功したら 0 に戻り、
 *   失敗したら次の食事までに増えた分がさらに積み上がる。
 *   蓄積は +70% で頭打ちにする（ゲーム内で上限を超えた分は
 *   切り捨てられる）。各食事の成功確率は min(10 + 蓄積, 80)%、
 *   成功時の増加は 最終エナジー ×（2 − 1）。
 * - 増加期待値は「クルーがいる場合 − いない場合」の差分。
 *   いない場合の期待値（3 × 10% × 最終エナジー）は素の10%で
 *   発生する大成功ぶんで、差分を取ることでチャンス要員に
 *   よる純粋な増加だけが残る（素の大成功によるリセットも
 *   クルー側の経路計算に含まれている）。
 * - 稼働効率 = 増加期待値 ÷（クルー全員の合計稼働時間 ÷ 24）。
 *   メインの稼働効率（エナジー ÷ 稼働日数）と同じ物差し。
 * - 参考エナジーは鍋要員と同じ按分。要員のおてつだい条件は
 *   独立した参考枠組みとしておてつだいボーナス0で計算する。
 * - ビルドアップの食材分・マジカルフレイムの鍋拡張分は
 *   この枠組みでは数えない（チャンス分だけを見る）。
 *   本隊メンバーのチャンス発動も差し引かない（鍋拡張の
 *   クレジットとは違い、対象外）。
 *
 * 参考値の枠組み（ユーザーの決定）:
 * - 効率式・合計稼働日数・メイン編成の食材供給・チーム文脈
 *   ボーナス・鍋要員の計算には一切入れない。
 */
export function calculateChanceCrewResult(args: {
	/** レシピの最終エナジー（1食分）。 */
	finalEnergy: number;
	/** 料理チャンス要員（最大2匹。対象外のポケモンはここで落とす）。 */
	crew: PokemonBoxItem[];
	/** 1日の目標発動回数（合計）。 */
	targetActivations: number;
	helpParameter: StrengthParameter;
}): ChanceCrewResult {
	const { finalEnergy, crew, helpParameter } = args;
	const target = clampChanceTargetActivations(args.targetActivations);
	const expectedGainWithout =
		CHANCE_MEAL_HOURS.length *
		(GREAT_SUCCESS_BASE_RATE / 100) *
		finalEnergy;
	// 対象スキルのポケモンだけをクルーとして扱う。
	const eligible = crew
		.map((item) => ({ item, amount: getTastyChanceAmount(item) }))
		.filter(
			(entry): entry is { item: PokemonBoxItem; amount: number } =>
				entry.amount !== null,
		)
		.slice(0, CHANCE_TEAM_SIZE);
	if (eligible.length === 0) {
		return {
			targetActivations: target,
			targetReached: false,
			hours: 0,
			totalActivations: 0,
			carryoverBonus: 0,
			expectedGainWithCrew: expectedGainWithout,
			expectedGainWithout,
			incrementalGain: 0,
			totalCrewHours: 0,
			gainPerWorkDay: null,
			members: [],
			totalReferenceEnergy: 0,
		};
	}
	const { awakeHours, asleepHours } = getAwakeAsleepWindow(helpParameter);
	const dayHours = awakeHours + asleepHours;
	// メンバーごとの発動レート（回/時）とエナジー基礎値。
	// おてつだいボーナス人数は 0（鍋要員と同じ独立した参考枠組み）。
	const memberData = eligible.map((entry) => {
		const stats = getMemberSkillStats(entry.item, helpParameter, 0);
		const awakeCount = getMemberAwakeSkillCount(entry.item, helpParameter, 0);
		const asleepCount = Math.max(0, stats.skillCount - awakeCount);
		const fullEnergy = stats.berryStrength + stats.skillEnergy;
		const awakeEnergy = getMemberAwakeEnergy(entry.item, helpParameter, 0);
		return {
			...entry,
			awakeRate: awakeHours > 0 ? awakeCount / awakeHours : 0,
			asleepRate: asleepHours > 0 ? asleepCount / asleepHours : 0,
			fullEnergy,
			awakeEnergy,
			asleepEnergy: Math.max(0, fullEnergy - awakeEnergy),
		};
	});
	const activationsAt = (
		data: (typeof memberData)[number],
		hours: number,
	): number =>
		data.awakeRate * Math.min(hours, awakeHours) +
		data.asleepRate * Math.max(0, hours - awakeHours);
	const combinedActivationsAt = (hours: number): number =>
		memberData.reduce((sum, data) => sum + activationsAt(data, hours), 0);
	// 目標回数に到達する時間 T（鍋要員と同じ区分線形の解き方）。
	const activationsAtAwakeEnd = combinedActivationsAt(awakeHours);
	const activationsAtDayEnd = combinedActivationsAt(dayHours);
	let hours: number;
	let targetReached = true;
	if (target <= activationsAtAwakeEnd) {
		const slope =
			awakeHours > 0 ? activationsAtAwakeEnd / awakeHours : 0;
		const exact = slope > 0 ? target / slope : 0;
		hours = Math.ceil((exact - 1e-9) * 100) / 100;
	} else if (target <= activationsAtDayEnd) {
		const slope =
			asleepHours > 0
				? (activationsAtDayEnd - activationsAtAwakeEnd) / asleepHours
				: 0;
		const exact =
			slope > 0
				? awakeHours + (target - activationsAtAwakeEnd) / slope
				: dayHours;
		hours = Math.ceil((exact - 1e-9) * 100) / 100;
	} else {
		targetReached = false;
		hours = dayHours;
	}
	const totalActivations = combinedActivationsAt(hours);
	// 蓄積 B(t)：発動は [0, T] の間だけなので、t は T で止める。
	const accrualAt = (t: number): number => {
		const stopped = Math.min(t, hours);
		return memberData.reduce(
			(sum, data) => sum + data.amount * activationsAt(data, stopped),
			0,
		);
	};
	const dinnerHour = CHANCE_MEAL_HOURS[CHANCE_MEAL_HOURS.length - 1]!;
	const carryoverBonus =
		hours > dinnerHour ? accrualAt(hours) - accrualAt(dinnerHour) : 0;
	// 3食の経路をすべて数える。状態は現在の蓄積ボーナス（%）。
	let states = new Map<number, number>([
		[
			Math.min(
				carryoverBonus + accrualAt(CHANCE_MEAL_HOURS[0]!),
				GREAT_SUCCESS_BONUS_CAP,
			),
			1,
		],
	]);
	let expectedGainWithCrew = 0;
	for (let mealIndex = 0; mealIndex < CHANCE_MEAL_HOURS.length; mealIndex++) {
		const intervalAccrual =
			mealIndex + 1 < CHANCE_MEAL_HOURS.length
				? accrualAt(CHANCE_MEAL_HOURS[mealIndex + 1]!) -
					accrualAt(CHANCE_MEAL_HOURS[mealIndex]!)
				: 0;
		const next = new Map<number, number>();
		const addState = (bonus: number, probability: number) => {
			if (probability <= 0) {
				return;
			}
			next.set(bonus, (next.get(bonus) ?? 0) + probability);
		};
		for (const [bonus, probability] of states) {
			const successRate =
				Math.min(
					GREAT_SUCCESS_BASE_RATE + bonus,
					GREAT_SUCCESS_BASE_RATE + GREAT_SUCCESS_BONUS_CAP,
				) / 100;
			expectedGainWithCrew +=
				probability *
				successRate *
				finalEnergy *
				(GREAT_SUCCESS_MULTIPLIER - 1);
			// 大成功：蓄積はリセットされ、次の食事までに増えた分だけが残る。
			addState(
				Math.min(intervalAccrual, GREAT_SUCCESS_BONUS_CAP),
				probability * successRate,
			);
			// 失敗：蓄積はそのまま残り、次の食事までの分が積み上がる。
			addState(
				Math.min(bonus + intervalAccrual, GREAT_SUCCESS_BONUS_CAP),
				probability * (1 - successRate),
			);
		}
		states = next;
	}
	const members: ChanceCrewMemberResult[] = memberData.map((data) => {
		const awakeUsed = Math.min(hours, awakeHours);
		const asleepUsed = Math.max(0, hours - awakeHours);
		const referenceEnergy =
			(awakeHours > 0 ? (data.awakeEnergy * awakeUsed) / awakeHours : 0) +
			(asleepHours > 0
				? (data.asleepEnergy * asleepUsed) / asleepHours
				: 0);
		return {
			item: data.item,
			chancePerActivation: data.amount,
			hours,
			referenceEnergy,
		};
	});
	const totalCrewHours = hours * members.length;
	const incrementalGain = expectedGainWithCrew - expectedGainWithout;
	return {
		targetActivations: target,
		targetReached,
		hours,
		totalActivations,
		carryoverBonus,
		expectedGainWithCrew,
		expectedGainWithout,
		incrementalGain,
		totalCrewHours,
		gainPerWorkDay:
			totalCrewHours > 0 ? incrementalGain / (totalCrewHours / 24) : null,
		members,
		totalReferenceEnergy: members.reduce(
			(sum, member) => sum + member.referenceEnergy,
			0,
		),
	};
}

/**
 * 元気回復スキルの対象範囲。
 * - single：仲間1匹を回復する（げんきエールS・ヒールパルス・
 *   ほっぺすりすり・マイナスの条件分）。
 * - all：チーム全員を回復する（げんきオールS・ベリージュース・
 *   みかづきのいのり）。
 * - moonlight：つきのひかり。自分を回復し、50%の確率で仲間1匹も
 *   回復する（期待値では仲間分は 0.5 倍）。
 */
type VigorRecoveryScope = "single" | "all" | "moonlight";

type VigorRecoveryInfo = {
	/** 1回の発動で回復する元気（対象1匹あたり）。 */
	amount: number;
	scope: VigorRecoveryScope;
};

/**
 * そのポケモンの「他者を回復できる元気回復スキル」の情報。
 * 対象スキルを持たないポケモンは null。
 * 回復量は上流の表どおり：
 * - げんきエールS・ヒールパルス・ほっぺすりすり・げんきオールS・
 *   ベリージュース・みかづきのいのり・つきのひかりは
 *   getSkillValue（ヒールパルスの getSkillSubValue は付与
 *   おてつだい回数で、元気分ではないので使わない。
 *   ベリージュースの skillValue2 はベリージュースの期待個数で、
 *   元気分は本体の getSkillValue（げんきオールSと同表））。
 * - マイナスの条件つき元気分は getSkillSubValue
 *   （鍋拡張分が getSkillValue）。
 * スキルレベルは解決したスキルの最大レベルで丸める（鍋拡張と同じ）。
 */
function getVigorRecoveryInfo(item: PokemonBoxItem): VigorRecoveryInfo | null {
	const skillName = resolveMainSkillName(item);
	const level = Math.min(
		item.iv.skillLevel,
		getMaxSkillLevel(skillName as MainSkillName),
	);
	const value = (scope: VigorRecoveryScope): VigorRecoveryInfo | null => {
		const amount = getSkillValue(skillName as MainSkillName, level);
		return amount > 0 ? { amount, scope } : null;
	};
	switch (skillName) {
		case "Energizing Cheer S":
		case "Energizing Cheer S (Heal Pulse)":
		case "Energizing Cheer S (Nuzzle)":
			return value("single");
		case "Energy for Everyone S":
		case "Energy for Everyone S (Berry Juice)":
		case "Energy for Everyone S (Lunar Blessing)":
			return value("all");
		case "Charge Energy S (Moonlight)":
			return value("moonlight");
		case "Cooking Power-Up S (Minus)": {
			const amount = getSkillSubValue(skillName, level);
			return amount > 0 ? { amount, scope: "single" } : null;
		}
		default:
			return null;
	}
}

/** そのポケモンが1回の発動で回復する元気（対象1匹あたり）。対象外は null。 */
export function getVigorRecoveryAmount(item: PokemonBoxItem): number | null {
	return getVigorRecoveryInfo(item)?.amount ?? null;
}

/** 回復要員の候補になるポケモンかどうか（他者を回復できるスキル持ち）。 */
export function isVigorCrewCandidate(item: PokemonBoxItem): boolean {
	return getVigorRecoveryInfo(item) !== null;
}

/**
 * 1回の発動で得られる回復ポイント（元気ポイントの合計）。
 * - single：回復量そのまま。
 * - all：回復量 × チーム人数（全員に行き渡る）。
 * - moonlight：本隊メンバーとしては「自分1 + 仲間0.5（期待値）」
 *   = 回復量 × 1.5。自分の分は上流 Energy の曲線に入っていない
 *   （自身の回復スキルはシミュレーション対象外）ため、プール側で
 *   数える。回復要員としては自分の分は本隊の助けにならないので
 *   仲間分だけ = 回復量 × 0.5。
 */
function vigorPointsPerActivation(
	info: VigorRecoveryInfo,
	teamSize: number,
	role: "member" | "crew",
): number {
	switch (info.scope) {
		case "single":
			return info.amount;
		case "all":
			return info.amount * teamSize;
		case "moonlight":
			return info.amount * (role === "member" ? 1.5 : 0.5);
	}
}

/**
 * げんきチャージS（自分だけを回復するスキル）の1回あたり回復量。
 * 対象外は null。本隊メンバーの場合、その回復は本人の必要回復量
 * から差し引く（上流 Energy の曲線には自身の回復スキルが入って
 * いないため。チームのプールには入れない＝他人は回復できない）。
 */
function getSelfRecoveryAmount(item: PokemonBoxItem): number | null {
	if (resolveMainSkillName(item) !== "Charge Energy S") {
		return null;
	}
	const level = Math.min(
		item.iv.skillLevel,
		getMaxSkillLevel("Charge Energy S"),
	);
	const amount = getSkillValue("Charge Energy S", level);
	return amount > 0 ? amount : null;
}

/** 元気維持の枠組み：本隊メンバー1匹分の内訳。 */
export type VigorMemberDetail = {
	item: PokemonBoxItem;
	/** 起床直後の元気（シナリオA＝自然な元気曲線）。 */
	morningVigor: number;
	/** 起きている時間帯の元気の最低値（シナリオA）。 */
	minAwakeVigor: number;
	/** 1日の元気低下量（朝 − 最低値）。 */
	decline: number;
	/** このメンバーに必要な回復量（自己回復で相殺した後）。 */
	required: number;
	/** 自分自身への回復量（げんきチャージS。自分の必要量から引いた分）。 */
	selfRecovery: number;
	/** チームへの回復量（維持ありシナリオの発動回数 × ポイント）。 */
	recoveryOutput: number;
};

/** 元気維持の枠組み：回復要員1匹分の結果。 */
export type VigorCrewMemberResult = {
	item: PokemonBoxItem;
	/** 1回の発動で得られる回復ポイント（対象範囲込み）。 */
	pointsPerActivation: number;
	/** 必要時間（時間）。要員全員が同じ T になる。 */
	hours: number;
	/** このメンバーの参考エナジー（きのみ＋スキル、T で按分）。 */
	referenceEnergy: number;
};

/** 元気維持の枠組みの計算結果（すべて参考値）。 */
export type VigorMaintenanceResult = {
	/** 本隊が設定されているかどうか。 */
	hasTeam: boolean;
	/** 本隊の人数。 */
	teamSize: number;
	/** シナリオA（維持なし）の上限なしLP稼働日数。LPが解けないとき null。 */
	daysWithout: number | null;
	/** シナリオB（維持あり）の上限なしLP稼働日数。LPが解けないとき null。 */
	daysWith: number | null;
	/** 維持で浮く日数（daysWithout − daysWith）。 */
	daysSaved: number | null;
	/** 維持ありの稼働効率（最終エナジー × 食数 ÷ daysWith）。換算の物差し。 */
	efficiencyWith: number | null;
	/** 必要回復量 R（元気ポイント/日）。 */
	requiredRecovery: number;
	/** 本隊メンバーの回復量 M（元気ポイント/日）。 */
	memberRecoveryOutput: number;
	/** 回復要員がまかなう残り（max(0, R − M)）。 */
	remainder: number;
	/** メンバーごとの内訳（team と同じ並び）。 */
	members: VigorMemberDetail[];
	/** 回復要員が24時間以内に残りをまかなえるかどうか。 */
	crewFeasible: boolean;
	/** 回復要員全員の必要時間 T（時間、0.01精度で切り上げ）。到達不能なとき null。 */
	crewHours: number | null;
	/** 回復要員の稼働日数（人数 × T ÷ 24）。到達不能なとき null。 */
	crewDays: number | null;
	/** 24時間働いても足りない回復ポイント。到達可能なとき 0。 */
	crewRemainingPoints: number;
	/** 回復要員ごとの結果（要員の並び順）。 */
	crew: VigorCrewMemberResult[];
	/** 回復要員合計の参考エナジー。 */
	crewTotalReferenceEnergy: number;
	/** 差し引き（維持で浮く日数 − 回復要員の日数）。 */
	netDays: number | null;
	/** エナジー貢献（差し引き × 維持ありの稼働効率）。マイナスもありうる。 */
	energyContribution: number | null;
};

/**
 * 元気維持の参考枠組み。
 *
 * 前提：アプリの既定のおてつだい条件は「元気は常時満タン」ON で、
 * 見出しの数字はすでに「元気を 100%（最速の帯域 81%以上）に
 * 維持できた場合」のもの。この枠組みは、その前提が「いくら
 * かけて（回復要員の時間）・いくら得するか（自然な元気曲線との
 * 稼働日数の差）」を切り出して見せるための参考値で、見出しの
 * 数字・効率・供給・ボーナス・鍋／チャンスの枠組みには一切
 * 入らない。自動編成の選択にも使わない。
 *
 * モデル：
 * - 2つのシナリオを、レシピの現在の本隊について、上限なしの
 *   LP 稼働日数（24時間供給量マップへの LP 割り当て。時間への
 *   変換も24時間の上限もない。基準側と同じ物差し）で比べる。
 *   A＝維持なし（元気は常時満タン OFF・睡眠スコア100・他は
 *   現在の設定どおり）、B＝維持あり（満タン ON・他は同じ）。
 *   チーム文脈スキルのボーナス差し引きもシナリオごとに
 *   計算する。浮く日数 = A − B。鍋要員・チャンス要員は
 *   どちらのシナリオにも入れない。
 * - 必要回復量 R：シナリオAの元気曲線（上流 Energy）で、
 *   メンバーごとに「起きている時間帯の最低元気」を読み、
 *   required = max(0, 81 − 最低元気) の合計。元気は経過時間で
 *   下がる（10分で1）ため、朝100から81まで落ちる分は無料で、
 *   それより下がる分だけを回復で埋める必要がある、という
 *   計算（タイミングが理想的で、上限での溢れがない前提の
 *   期待値）。自身の回復スキルは上流の曲線に入っていない
 *   ため、げんきチャージS持ちは自分の発動ぶん（維持あり
 *   シナリオの発動回数 × 回復量）を自分の必要量から引く。
 *   シナリオAの曲線は「回復サポートなし」が前提のため、
 *   上流 createStrengthParameter の既定の想定（げんき
 *   オールS 18 × 3回/日）は e4eEnergy/e4eCount を 0 に
 *   して外す（引き継ぐと本隊・要員の回復と二重計上に
 *   なる）。見出しの計算は既定の想定のまま変えない。
 * - 本隊の回復量 M：維持ありシナリオの24時間発動回数 ×
 *   1回あたりの回復ポイント（{@link vigorPointsPerActivation}。
 *   全体回復は人数倍、つきのひかりは ×1.5）。残り =
 *   max(0, R − M) を回復要員がまかなう。
 * - 回復要員：最大2匹、全員0時間目から同時に働き、合計の
 *   回復ポイントが残りに到達した時点で全員が抜ける（全員
 *   同じ時間 T。発動レートは鍋要員と同じ区分線形で、
 *   おてつだいボーナス0・現在の設定の独立した参考枠組み）。
 *   24時間で届かない場合は到達不能として不足ポイントを残す。
 * - 差し引き = 浮く日数 − 回復要員の日数。エナジー貢献 =
 *   差し引き × 維持ありの稼働効率（最終エナジー × 食数 ÷
 *   Bの日数）。維持にコストが勝つ場合はマイナスになる。
 */
export function calculateVigorMaintenanceResult(args: {
	/** レシピの現在の本隊。 */
	team: PokemonBoxItem[];
	recipe: PokedayRecipe;
	mealCount: 1 | 3;
	/** レシピの最終エナジー（1食分）。 */
	finalEnergy: number;
	/** 現在のおてつだい条件（シナリオの土台と回復要員の基礎値に使う）。 */
	helpParameter: StrengthParameter;
	/** 回復要員（最大2匹。対象外のポケモンはここで落とす）。 */
	crew: PokemonBoxItem[];
	/**
	 * メンバーのシナリオ計算のキャッシュ（シナリオ・おてボ人数・
	 * 項目のシリアライズ文字列がキー）。呼び出し側（UI）が
	 * おてつだい条件の単位で使い回す。省略時は毎回計算する。
	 */
	dataCache?: Map<string, PokedayMemberScenarioData>;
}): VigorMaintenanceResult {
	const { team, recipe, mealCount, finalEnergy, helpParameter } = args;
	const emptyResult: VigorMaintenanceResult = {
		hasTeam: false,
		teamSize: 0,
		daysWithout: null,
		daysWith: null,
		daysSaved: null,
		efficiencyWith: null,
		requiredRecovery: 0,
		memberRecoveryOutput: 0,
		remainder: 0,
		members: [],
		crewFeasible: false,
		crewHours: null,
		crewDays: null,
		crewRemainingPoints: 0,
		crew: [],
		crewTotalReferenceEnergy: 0,
		netDays: null,
		energyContribution: null,
	};
	if (team.length === 0) {
		return emptyResult;
	}
	const teamSize = team.length;
	const helpBonusCount = countTeamHelpingBonus(team);
	const scenarioParameterA: StrengthParameter = {
		...helpParameter,
		isEnergyAlwaysFull: false,
		sleepScore: 100,
		// シナリオAの前提は「回復サポートが一切ない」こと。
		// 上流 createStrengthParameter の既定の想定（げんき
		// オールS 18 × 3回/日）を引き継ぐと、枠組み側で別途
		// 数える本隊・要員の回復と二重計上になり、低下も
		// 必要回復量も小さく出てしまうため、ここだけ 0 にする。
		// 見出しの計算など他の呼び出しは既定のまま変えない。
		e4eEnergy: 0,
		e4eCount: 0,
	};
	const scenarioParameterB: StrengthParameter = {
		...helpParameter,
		isEnergyAlwaysFull: true,
		sleepScore: 100,
	};
	const getData = (
		item: PokemonBoxItem,
		scenario: "A" | "B",
		parameter: StrengthParameter,
	): PokedayMemberScenarioData => {
		const cacheKey = `${scenario}:${helpBonusCount}:${item.id}:${item.serialize()}`;
		const cached = args.dataCache?.get(cacheKey);
		if (cached !== undefined) {
			return cached;
		}
		const data = getMemberScenarioData(item, parameter, helpBonusCount);
		args.dataCache?.set(cacheKey, data);
		return data;
	};
	const dataA = team.map((item) => getData(item, "A", scenarioParameterA));
	const dataB = team.map((item) => getData(item, "B", scenarioParameterB));
	const ingredientNames = recipe.ingredients.map(
		(ingredient) => ingredient.name,
	);
	const requirements = recipe.ingredients.map(
		(ingredient) => ingredient.count * mealCount,
	);
	// シナリオごとの上限なし LP 稼働日数。チーム文脈スキルの
	// ボーナスもシナリオごとに計算して必要数から差し引く
	// （見出しの時間モデルと同じ割り当ての土台）。
	const scenarioDays = (
		parameter: StrengthParameter,
		dataList: PokedayMemberScenarioData[],
	): number | null => {
		if (recipe.ingredients.length === 0) {
			return null;
		}
		const detailMaps: BoxDetailMaps = new Map(
			team.map((item, index) => [item.id, dataList[index]!.detailMap]),
		);
		const bonus = calculateTeamSkillBonus({
			team,
			detailMaps,
			helpParameter: parameter,
			helpBonusCount,
			ingredientNames,
			memberStats: dataList.map((data) => data.stats),
		});
		const adjusted = requirements.map((requirement, j) =>
			Math.max(0, requirement - (bonus.ingredientBonus[j] ?? 0)),
		);
		const rates = dataList.map((data) =>
			ingredientNames.map((name) => data.detailMap[name]?.total ?? 0),
		);
		return (
			calculateMinimumWorkDaysDetail(adjusted, rates)?.totalDays ?? null
		);
	};
	const daysWithout = scenarioDays(scenarioParameterA, dataA);
	const daysWith = scenarioDays(scenarioParameterB, dataB);
	// 必要回復量 R と本隊の回復量 M。
	let requiredRecovery = 0;
	let memberRecoveryOutput = 0;
	const members: VigorMemberDetail[] = team.map((item, index) => {
		const a = dataA[index]!;
		const b = dataB[index]!;
		const decline = a.morningVigor - a.minAwakeVigor;
		const selfAmount = getSelfRecoveryAmount(item);
		const selfRecovery =
			selfAmount === null ? 0 : selfAmount * b.stats.skillCount;
		const required = Math.max(
			0,
			Math.max(0, 81 - a.minAwakeVigor) - selfRecovery,
		);
		const info = getVigorRecoveryInfo(item);
		const recoveryOutput =
			info === null
				? 0
				: vigorPointsPerActivation(info, teamSize, "member") *
					b.stats.skillCount;
		requiredRecovery += required;
		memberRecoveryOutput += recoveryOutput;
		return {
			item,
			morningVigor: a.morningVigor,
			minAwakeVigor: a.minAwakeVigor,
			decline,
			required,
			selfRecovery,
			recoveryOutput,
		};
	});
	const remainder = Math.max(0, requiredRecovery - memberRecoveryOutput);
	// 回復要員（鍋要員と同じ区分線形の解き方）。
	const eligible = args.crew
		.map((item) => ({ item, info: getVigorRecoveryInfo(item) }))
		.filter(
			(
				entry,
			): entry is { item: PokemonBoxItem; info: VigorRecoveryInfo } =>
				entry.info !== null,
		)
		.slice(0, VIGOR_TEAM_SIZE);
	const { awakeHours, asleepHours } = getAwakeAsleepWindow(helpParameter);
	const dayHours = awakeHours + asleepHours;
	let crewFeasible = false;
	let crewHours: number | null = null;
	let crewDays: number | null = null;
	let crewRemainingPoints = 0;
	let crewResults: VigorCrewMemberResult[] = [];
	let crewTotalReferenceEnergy = 0;
	if (remainder <= 0) {
		// 本隊の回復だけで必要量をまかなえる。
		crewFeasible = true;
		crewHours = 0;
		crewDays = 0;
		crewResults = eligible.map(({ item, info }) => ({
			item,
			pointsPerActivation: vigorPointsPerActivation(info, teamSize, "crew"),
			hours: 0,
			referenceEnergy: 0,
		}));
	} else if (eligible.length === 0) {
		crewRemainingPoints = remainder;
	} else {
		const memberData = eligible.map(({ item, info }) => {
			const stats = getMemberSkillStats(item, helpParameter, 0);
			const awakeCount = getMemberAwakeSkillCount(item, helpParameter, 0);
			const asleepCount = Math.max(0, stats.skillCount - awakeCount);
			const fullEnergy = stats.berryStrength + stats.skillEnergy;
			const awakeEnergy = getMemberAwakeEnergy(item, helpParameter, 0);
			return {
				item,
				pointsPerActivation: vigorPointsPerActivation(
					info,
					teamSize,
					"crew",
				),
				awakeRate: awakeHours > 0 ? awakeCount / awakeHours : 0,
				asleepRate: asleepHours > 0 ? asleepCount / asleepHours : 0,
				fullEnergy,
				awakeEnergy,
				asleepEnergy: Math.max(0, fullEnergy - awakeEnergy),
			};
		});
		const pointsAt = (hours: number): number =>
			memberData.reduce(
				(sum, data) =>
					sum +
					data.pointsPerActivation *
						(data.awakeRate * Math.min(hours, awakeHours) +
							data.asleepRate * Math.max(0, hours - awakeHours)),
				0,
			);
		const pointsAtAwakeEnd = pointsAt(awakeHours);
		const pointsAtDayEnd = pointsAt(dayHours);
		let workHours: number;
		if (remainder <= pointsAtAwakeEnd) {
			const slope = awakeHours > 0 ? pointsAtAwakeEnd / awakeHours : 0;
			const exact = slope > 0 ? remainder / slope : 0;
			crewHours = Math.ceil((exact - 1e-9) * 100) / 100;
			crewFeasible = true;
			workHours = crewHours;
		} else if (remainder <= pointsAtDayEnd) {
			const slope =
				asleepHours > 0
					? (pointsAtDayEnd - pointsAtAwakeEnd) / asleepHours
					: 0;
			const exact =
				slope > 0
					? awakeHours + (remainder - pointsAtAwakeEnd) / slope
					: dayHours;
			crewHours = Math.ceil((exact - 1e-9) * 100) / 100;
			crewFeasible = true;
			workHours = crewHours;
		} else {
			crewFeasible = false;
			crewHours = null;
			crewRemainingPoints = Math.max(0, remainder - pointsAtDayEnd);
			workHours = dayHours;
		}
		crewResults = memberData.map((data) => {
			const awakeUsed = Math.min(workHours, awakeHours);
			const asleepUsed = Math.max(0, workHours - awakeHours);
			const referenceEnergy =
				(awakeHours > 0
					? (data.awakeEnergy * awakeUsed) / awakeHours
					: 0) +
				(asleepHours > 0
					? (data.asleepEnergy * asleepUsed) / asleepHours
					: 0);
			return {
				item: data.item,
				pointsPerActivation: data.pointsPerActivation,
				hours: workHours,
				referenceEnergy,
			};
		});
		crewTotalReferenceEnergy = crewResults.reduce(
			(sum, member) => sum + member.referenceEnergy,
			0,
		);
		crewDays =
			crewFeasible && crewHours !== null
				? (eligible.length * crewHours) / 24
				: null;
	}
	const daysSaved =
		daysWithout !== null && daysWith !== null
			? daysWithout - daysWith
			: null;
	const efficiencyWith =
		daysWith !== null && daysWith > 0
			? (finalEnergy * mealCount) / daysWith
			: null;
	const netDays =
		daysSaved !== null && crewDays !== null ? daysSaved - crewDays : null;
	const energyContribution =
		netDays !== null && efficiencyWith !== null
			? netDays * efficiencyWith
			: null;
	return {
		hasTeam: true,
		teamSize,
		daysWithout,
		daysWith,
		daysSaved,
		efficiencyWith,
		requiredRecovery,
		memberRecoveryOutput,
		remainder,
		members,
		crewFeasible,
		crewHours,
		crewDays,
		crewRemainingPoints,
		crew: crewResults,
		crewTotalReferenceEnergy,
		netDays,
		energyContribution,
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
