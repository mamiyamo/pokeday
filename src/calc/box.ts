// ボックス（自分のポケモン）まわりのデータ層。
//
// 取り込み形式は元のツールと同じ：localStorage キー `PstPokeBox` に保存される
// シリアライズ文字列（`iv[.attributes][@ニックネーム]`）の JSON 配列。
// 復元には上流の deserializeBoxItem を使う（src/calc/upstream.ts 経由）。
// 保存先は旧ツールと衝突しないよう別キー `PokedayBox` を使う。
import {
	berryJuiceRate,
	deserializeBoxItem,
	getEventBonus,
	getMaxSkillLevel,
	getSkillSubValue,
	getSkillValue,
	ingredientStrength,
	IngredientTypes,
	Nature,
	PokemonBoxItem,
	PokemonIv,
	SUBSKILL_UNLOCK_LEVELS,
	SubSkill,
	SubSkillList,
	type IngredientName,
	type MainSkillName,
	type PokemonType,
} from "./upstream";
import {
	buildBerryBurstTeamParameter,
	calculateMinimumWorkDaysDetail,
	calculateTeamWorkHours,
	getAwakeAsleepWindow,
	getBerryBurstBreakdown,
	getBerryDisplayInfo,
	getBerryUnitPrice,
	getDailyIngredientAwakeDetailMap,
	getDailyIngredientDetailMap,
	getDailyIngredientDetailMapWithStrengthParameter,
	getMemberAwakeData,
	getMemberAwakeEnergy,
	getMemberAwakeEnergySplit,
	getMemberAwakeSkillCount,
	getMemberScenarioData,
	getMemberSkillStats,
	getRecipeFinalEnergy,
	getSneakySnackingEnergy,
	isBerryBurstFamilySkill,
	type BerryDisplayInfo,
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

/**
 * ボックスをエクスポート形式のテキストに変換する。
 * 形式は取り込み（parseBoxImportText）が受け付ける PstPokeBox 形式
 * （シリアライズ文字列の JSON 配列）で、上流 nitoyon ツールの
 * localStorage `PstPokeBox` の内容そのもの。pokeday の取り込みで
 * 往復でき、上流ツール側でも読める。
 * 注意：候補フラグ（enabled）はこの形式に無いため引き継がれない
 * （取り込み後は全員候補になる）。
 */
export function exportBoxEntriesText(entries: BoxEntry[]): string {
	return JSON.stringify(entries.map((entry) => entry.item.serialize()));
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

/** 回復要員の保存キー（レシピ名 → 枠分のシリアライズ文字列）。 */
export const POKEDAY_VIGOR_TEAMS_STORAGE_KEY = "PokedayVigorTeams";

/**
 * 回復要員の枠数（1匹だけセットできる）。
 * 鍋隊2枠＋チャンス隊2枠＋回復隊1枠＝最大5枠を、本隊と
 * 同じ5匹編成（連隊）として扱うための枠数（2026-12-14）。
 */
export const VIGOR_TEAM_SIZE = 1;

/**
 * 保存データとして保持する回復要員の枠数。以前の仕様では
 * 2枠あったため、保存済みの2枠目はデータとしては残し、
 * 計算対象外として表示だけする（書き換えない）。
 */
export const VIGOR_STORED_SLOT_COUNT = 2;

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
			// 旧仕様の2枠目も保持する（計算対象外・表示のみ）。
			const normalized = slots
				.slice(0, VIGOR_STORED_SLOT_COUNT)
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
 * 回復要員は1枠だけなので、1枠目だけが対象になる。旧仕様で
 * 保存された2枠目は、1枠目が空き・未解決でも繰り上がらず、
 * 計算対象外として扱う（保存データ自体は書き換えない。
 * UI では対象外として表示する）。
 */
export function resolveVigorTeam(
	storedSlots: readonly (string | null)[] | undefined,
	checkedItems: PokemonBoxItem[],
): PokemonBoxItem[] {
	const slot = storedSlots?.[0];
	if (typeof slot !== "string") {
		return [];
	}
	const item = checkedItems.find(
		(candidate) => candidate.serialize() === slot,
	);
	return item === undefined ? [] : [item];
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

/** すきま隊の保存キー（レシピ名 → 設定｛枠＋枠ごとのモード｝）。 */
export const POKEDAY_FILLER_TEAMS_STORAGE_KEY = "PokedayFillerTeams";

/** すきま隊の枠数（最大2匹まで同時にセットできる）。 */
export const FILLER_TEAM_SIZE = 2;

/**
 * すきま隊で実際に採用される計算モード。
 * - "sneaky"：いつのまに育成（きのみだけ）。本家同様、食材抽選も
 *   スキル抽選もなく、おてつだいは全部きのみになる。
 * - "draw"：抽選する（全部あり）。きのみ・食材・スキルを通常どおり
 *   抽選し、食材は鍋の隙間食材として数える。
 */
export type FillerCrewMode = "sneaky" | "draw";

/**
 * すきま隊の枠ごとのモード選択。"auto" は、そのポケモンについて
 * 両モードの24時間エナジーを比較し、高い方を採用する。
 */
export type FillerCrewModeSelection = "auto" | FillerCrewMode;

/** すきま隊の既定のモード選択（自動＝エナジーが高い方）。 */
export const DEFAULT_FILLER_MODE_SELECTION: FillerCrewModeSelection = "auto";

/** すきま隊1レシピ分の設定（枠＋枠ごとのモード選択）。 */
export type FillerTeamSetting = {
	/** 枠順のシリアライズ文字列（null は空き枠）。 */
	slots: (string | null)[];
	/** 枠順のモード選択（slots と同じ並び）。 */
	modes: FillerCrewModeSelection[];
};

/** すきま隊：レシピ名 → 設定。 */
export type FillerTeams = Record<string, FillerTeamSetting>;

/** モード選択の配列を枠数ぶんに正規化する（不正値は自動）。 */
function normalizeFillerModeSelections(
	value: unknown,
): FillerCrewModeSelection[] {
	const modes = Array.isArray(value) ? value : [];
	return Array.from({ length: FILLER_TEAM_SIZE }, (_, index) => {
		const mode = modes[index];
		return mode === "sneaky" || mode === "draw" ? mode : "auto";
	});
}

/** すきま隊の設定が「未設定」と同じかどうか（全枠空き＋全枠自動）。 */
function isDefaultFillerSetting(setting: FillerTeamSetting): boolean {
	return (
		setting.slots.every((slot) => slot === null) &&
		normalizeFillerModeSelections(setting.modes).every(
			(mode) => mode === DEFAULT_FILLER_MODE_SELECTION,
		)
	);
}

/**
 * 保存済みのすきま隊を読み込む。壊れていたら空として扱う。
 * 旧形式も読み込める：
 * - 初期形式（レシピ名 → 枠の配列）
 * - 全体モード形式（{ slots, mode }）
 * どちらも枠ごとのモード選択は両枠とも「自動」へ移行する。
 * プロファイルのスタッシュ内データも、切り替え後にこの関数で
 * 読まれるため同じ移行が効く。
 */
export function loadFillerTeams(): FillerTeams {
	const raw = readStorage(POKEDAY_FILLER_TEAMS_STORAGE_KEY);
	if (raw === null || raw.trim() === "") {
		return {};
	}
	try {
		const parsed: unknown = JSON.parse(raw);
		if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
			return {};
		}
		const teams: FillerTeams = {};
		for (const [recipeName, value] of Object.entries(parsed)) {
			let slots: unknown;
			let modes: FillerCrewModeSelection[] =
				normalizeFillerModeSelections(undefined);
			if (Array.isArray(value)) {
				// 旧形式（枠の配列だけ）。
				slots = value;
			} else if (typeof value === "object" && value !== null) {
				const record = value as { slots?: unknown; modes?: unknown };
				slots = record.slots;
				// 旧形式の全体 mode は意図的に読まず、両枠とも
				// 自動へ移行する。新形式の modes だけを採用する。
				modes = normalizeFillerModeSelections(record.modes);
			} else {
				continue;
			}
			if (!Array.isArray(slots)) {
				continue;
			}
			const normalized = Array.from(
				{ length: FILLER_TEAM_SIZE },
				(_, index) =>
					typeof slots[index] === "string" ? slots[index] : null,
			);
			const setting: FillerTeamSetting = { slots: normalized, modes };
			// 全枠空き＋全枠自動のレシピは「すきま隊なし」と
			// 同じなので保持しない（手動モードだけの設定は保持）。
			if (!isDefaultFillerSetting(setting)) {
				teams[recipeName] = setting;
			}
		}
		return teams;
	} catch {
		return {};
	}
}

/** すきま隊を localStorage に保存する。失敗しても例外を投げない。 */
export function saveFillerTeams(teams: FillerTeams): void {
	try {
		if (typeof globalThis.localStorage === "undefined") {
			return;
		}
		globalThis.localStorage.setItem(
			POKEDAY_FILLER_TEAMS_STORAGE_KEY,
			JSON.stringify(teams),
		);
	} catch {
		// 保存できない環境では諦める。
	}
}

/** 解決済みのすきま隊メンバー（枠番号とモード選択を保持する）。 */
export type ResolvedFillerCrewMember = {
	item: PokemonBoxItem;
	/** 保存上の枠番号（0始まり）。 */
	slotIndex: number;
	/** その枠のモード選択。 */
	modeSelection: FillerCrewModeSelection;
};

/**
 * 保存されたすきま隊を現在のチェック済みボックスに照らして解決する。
 * 枠の順序のまま、ボックスにない・空き枠は飛ばし、同じ
 * シリアライズ文字列の重複は1匹として扱う。モード選択は
 * ポケモンがいた枠のものをそのまま付ける（前の枠が欠けても
 * 後ろの枠のモードがずれない）。
 * すきま隊は対象ポケモンの制限を設けない（直接エナジーを稼ぐ
 * 役のため、スキル種別では絞らない）。
 */
export function resolveFillerCrew(
	setting: FillerTeamSetting | undefined,
	checkedItems: PokemonBoxItem[],
): ResolvedFillerCrewMember[] {
	if (setting === undefined || setting.slots.length === 0) {
		return [];
	}
	const modes = normalizeFillerModeSelections(setting.modes);
	const bySerialized = new Map<string, PokemonBoxItem>();
	for (const item of checkedItems) {
		if (!bySerialized.has(item.serialize())) {
			bySerialized.set(item.serialize(), item);
		}
	}
	const crew: ResolvedFillerCrewMember[] = [];
	const used = new Set<string>();
	for (const [slotIndex, slot] of setting.slots.entries()) {
		if (typeof slot !== "string" || used.has(slot)) {
			continue;
		}
		const item = bySerialized.get(slot);
		if (item === undefined) {
			continue;
		}
		used.add(slot);
		crew.push({
			item,
			slotIndex,
			modeSelection: modes[slotIndex] ?? DEFAULT_FILLER_MODE_SELECTION,
		});
		if (crew.length >= FILLER_TEAM_SIZE) {
			break;
		}
	}
	return crew;
}

/** 解決済みすきま隊のポケモンだけを返す（従来の呼び出し用）。 */
export function resolveFillerTeam(
	storedSlots: readonly (string | null)[] | undefined,
	checkedItems: PokemonBoxItem[],
): PokemonBoxItem[] {
	return resolveFillerCrew(
		storedSlots === undefined
			? undefined
			: {
					slots: [...storedSlots],
					modes: normalizeFillerModeSelections(undefined),
				},
		checkedItems,
	).map((member) => member.item);
}

/**
 * すきま隊からボックスにいないポケモンを落とす（prunePotTeams と
 * 同じ規則。チェックOFFだけでは落とさない）。全枠空き＋全枠自動に
 * なったレシピのキーは消す。何も変わらなければ同じオブジェクトを返す。
 */
export function pruneFillerTeams(
	teams: FillerTeams,
	entries: BoxEntry[],
): FillerTeams {
	const inBox = new Set(entries.map((entry) => entry.item.serialize()));
	let changed = false;
	const pruned: FillerTeams = {};
	for (const [recipeName, setting] of Object.entries(teams)) {
		const kept = setting.slots.map((slot) =>
			slot !== null && inBox.has(slot) ? slot : null,
		);
		const nextSetting: FillerTeamSetting = {
			slots: kept,
			modes: normalizeFillerModeSelections(setting.modes),
		};
		// 全枠空きになっても、手動モードがあれば設定として残す。
		if (!isDefaultFillerSetting(nextSetting)) {
			pruned[recipeName] = nextSetting;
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
 * ボックス項目の編集に合わせてすきま隊の参照を書き換える
 * （migratePotTeams と同じ考え方）。件数が変わっていたら何もしない。
 * 何も変わらなければ同じオブジェクトを返す。
 */
export function migrateFillerTeams(
	teams: FillerTeams,
	oldEntries: BoxEntry[],
	newEntries: BoxEntry[],
): FillerTeams {
	const mapping = buildSerializeMapping(oldEntries, newEntries);
	if (mapping === null) {
		return teams;
	}
	let changed = false;
	const migrated: FillerTeams = {};
	for (const [recipeName, setting] of Object.entries(teams)) {
		migrated[recipeName] = {
			modes: normalizeFillerModeSelections(setting.modes),
			slots: setting.slots.map((slot) => {
				if (slot !== null && mapping.has(slot)) {
					changed = true;
					return mapping.get(slot) as string;
				}
				return slot;
			}),
		};
	}
	return changed ? migrated : teams;
}

/** 夜間編成の保存キー（枠順のシリアライズ文字列の配列）。 */
export const POKEDAY_NIGHT_TEAM_STORAGE_KEY = "PokedayNightTeam";

/** 夜間編成の枠数（0〜5匹を固定できる）。 */
export const NIGHT_TEAM_SIZE = 5;

/**
 * 夜間編成：夜間（睡眠8.5時間）に育成したいポケモンの固定枠。
 * レシピごとではなく全体で1つ持ち、プロファイル単位で保存する
 * （ボックス項目を参照するため PROFILE_DATA_KEYS に含める）。
 * 枠順のシリアライズ文字列で、null は空き枠。
 */
export type NightTeam = (string | null)[];

/** 夜間編成の枠配列を枠数ぶんに正規化する（不正値は空き枠）。 */
function normalizeNightTeamSlots(value: unknown): NightTeam {
	const slots = Array.isArray(value) ? value : [];
	return Array.from({ length: NIGHT_TEAM_SIZE }, (_, index) =>
		typeof slots[index] === "string" ? slots[index] : null,
	);
}

/** 保存済みの夜間編成を読み込む。壊れていたら全枠空きとして扱う。 */
export function loadNightTeam(): NightTeam {
	const raw = readStorage(POKEDAY_NIGHT_TEAM_STORAGE_KEY);
	if (raw === null || raw.trim() === "") {
		return normalizeNightTeamSlots(undefined);
	}
	try {
		return normalizeNightTeamSlots(JSON.parse(raw) as unknown);
	} catch {
		return normalizeNightTeamSlots(undefined);
	}
}

/** 夜間編成を localStorage に保存する。失敗しても例外を投げない。 */
export function saveNightTeam(team: NightTeam): void {
	try {
		if (typeof globalThis.localStorage === "undefined") {
			return;
		}
		globalThis.localStorage.setItem(
			POKEDAY_NIGHT_TEAM_STORAGE_KEY,
			JSON.stringify(normalizeNightTeamSlots(team)),
		);
	} catch {
		// 保存できない環境では諦める。
	}
}

/**
 * 保存された夜間編成を現在のチェック済みボックスに照らして解決する。
 * 枠の順序のまま、ボックスにない・空き枠は飛ばし、同じ
 * シリアライズ文字列の重複は1匹として扱う（他の隊と同じ規則）。
 * 対象ポケモンの制限は設けない（育成したいポケモンを自由に
 * 固定する枠のため）。
 */
export function resolveNightTeam(
	team: NightTeam,
	checkedItems: PokemonBoxItem[],
): PokemonBoxItem[] {
	const bySerialized = new Map<string, PokemonBoxItem>();
	for (const item of checkedItems) {
		if (!bySerialized.has(item.serialize())) {
			bySerialized.set(item.serialize(), item);
		}
	}
	const crew: PokemonBoxItem[] = [];
	const used = new Set<string>();
	for (const slot of normalizeNightTeamSlots(team)) {
		if (slot === null || used.has(slot)) {
			continue;
		}
		const item = bySerialized.get(slot);
		if (item === undefined) {
			continue;
		}
		used.add(slot);
		crew.push(item);
		if (crew.length >= NIGHT_TEAM_SIZE) {
			break;
		}
	}
	return crew;
}

/**
 * 夜間編成からボックスにいないポケモンを落とす（pruneFillerTeams と
 * 同じ規則。チェックOFFだけでは落とさない）。
 * 何も変わらなければ同じオブジェクトを返す。
 */
export function pruneNightTeam(
	team: NightTeam,
	entries: BoxEntry[],
): NightTeam {
	const inBox = new Set(entries.map((entry) => entry.item.serialize()));
	const normalized = normalizeNightTeamSlots(team);
	const kept = normalized.map((slot) =>
		slot !== null && inBox.has(slot) ? slot : null,
	);
	return kept.some((slot, index) => slot !== normalized[index])
		? kept
		: team;
}

/**
 * ボックス項目の編集に合わせて夜間編成の参照を書き換える
 * （migrateFillerTeams と同じ考え方）。件数が変わっていたら何もしない。
 * 何も変わらなければ同じオブジェクトを返す。
 */
export function migrateNightTeam(
	team: NightTeam,
	oldEntries: BoxEntry[],
	newEntries: BoxEntry[],
): NightTeam {
	const mapping = buildSerializeMapping(oldEntries, newEntries);
	if (mapping === null) {
		return team;
	}
	let changed = false;
	const migrated = normalizeNightTeamSlots(team).map((slot) => {
		if (slot !== null && mapping.has(slot)) {
			changed = true;
			return mapping.get(slot) as string;
		}
		return slot;
	});
	return changed ? migrated : team;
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
 * ボックス項目を複製する。全項目（種族・レベル・性格・サブスキル・
 * スキルレベル・オールマイティーのセット先・ニックネーム・お気に入り
 * 属性・フォームにない項目まで）を引き継ぎ、セッション内 ID だけが
 * 新しくなる（上流 PokemonBoxItem.clone の仕様）。候補フラグも
 * 引き継ぐ。複製は元の項目とは独立で、編集・削除しても元の項目に
 * 影響しない。
 */
export function duplicateBoxEntry(entry: BoxEntry): BoxEntry {
	return { item: entry.item.clone(), enabled: entry.enabled };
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
		// レベルの範囲は上流 PokemonIv のクランプ [1, 100] に合わせる
		// （本家の現行上限は70だが、上流は100までの仮定値を持つ仕様）。
		level: Math.max(1, Math.min(100, values.level || 1)),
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

/**
 * 料理チャンス発動の発生源の切り出し（1匹分）。本隊メンバーと
 * 鍋隊のマジカルフレイム持ちで共用する形。
 * 料理チャンス要員の計算に渡し、発生源の発動も大成功確率の
 * 積み上げ B(t) に含めるための材料。発動は割り当てられた
 * 稼働時間 [0, hours] の間だけ、時間帯ごとのレートで分布する
 * （本隊の鍋拡張クレジットと同じ前提）。
 */
export type MainTeamChanceSource = {
	/** 対象の本隊メンバー（表示用）。 */
	item: PokemonBoxItem;
	/** 1回の発動で上げる大成功確率（%ポイント）。 */
	amount: number;
	/** 起きている時間帯の発動レート（回/時）。 */
	awakeRate: number;
	/** 寝ている時間帯の発動レート（回/時）。 */
	asleepRate: number;
	/** 割り当てられた稼働時間（時間）。 */
	hours: number;
	/**
	 * 表示用の稼働時間。夜間隊は蓄積モデル上24時間枠の
	 * 寝ている時間帯に発動するが、実際の稼働は8.5時間のため
	 * 分けて持つ。省略時は hours。
	 */
	displayHours?: number;
};

export type BoxRecipeResult = {
	/** 選ばれたチーム（最大5匹）。 */
	team: PokemonBoxItem[];
	/**
	 * チーム合計の稼働日数（メンバー全員の必要時間の合計 ÷ 24時間）。
	 * チームが空のときと、誰も持って来られない食材があって
	 * そもそも集め切れないときに null。それ以外は、24時間で
	 * 集め切れない編成でも上限なしで解き直した値が入る
	 * （exceedsDayLimit 参照）。
	 */
	totalDays: number | null;
	/** 稼働効率（エナジー ÷ 稼働日数）。totalDays が null のとき null。 */
	energyPerDay: number | null;
	/**
	 * 24時間では集め切れず、上限なし（メンバーが24時間を超えて
	 * 働き続ける前提）で解き直した結果かどうか。true のとき
	 * totalDays・energyPerDay・hoursByPokemon は24時間超の
	 * 稼働を前提にした値で、shortfall は「24時間時点での不足」
	 * を表す補助情報になる。
	 */
	exceedsDayLimit: boolean;
	/** チームごとの稼働日数（team と同じ並び）。必要時間 ÷ 24時間。 */
	workDaysByPokemon: number[];
	/**
	 * メンバーごとの必要時間（時間。team と同じ並び）。
	 * 起きている時間から先に使うモデル（calculateTeamWorkHours）。
	 * 0 のメンバーは「編成不要」。exceedsDayLimit のときは
	 * 24時間を超えることがある。
	 */
	hoursByPokemon: number[];
	/**
	 * チーム全体の不足（個数が 0 より大きい食材だけ、レシピの食材順）。
	 * 24時間働いても集め切れない分（24時間時点の不足）。
	 * 空なら24時間で集め切れる。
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
	/**
	 * 本隊の料理チャンス持ちの切り出し（チャンス系スキル持ちの
	 * メンバーだけ、team と同じ並び順）。料理チャンス要員の
	 * 計算に渡して、本隊の発動も確率の積み上げに含めるための
	 * 参考値で、本隊の稼働・供給・効率には一切影響しない。
	 * チャンス持ちがいないときは空配列。
	 */
	mainTeamChanceSources: MainTeamChanceSource[];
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
		exceedsDayLimit: false,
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
		mainTeamChanceSources: [],
	};
}

/**
 * チームのおてつだいボーナス人数を数える（上限5。5人全員分まで重複する本家仕様）。
 * 上流の Team 機能と同じく、メンバー全員（自分を含む）の
 * 解放済みサブスキルに「おてつだいボーナス」がある匹数を数え、
 * その人数をチーム全員の計算に使う。
 */
export function countTeamHelpingBonus(team: PokemonBoxItem[]): number {
	const count = team.filter(
		(item) => item.iv.hasHelpingBonusInActiveSubSkills,
	).length;
	return Math.min(count, 5);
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
 * ボーナスエナジー（参考エナジー用）の組。それに加えて、
 * 食材ボーナスの発生源別内訳（ingredientBonusByPokemon、
 * team と同じ並び × ingredientNames と同じ並び）と、
 * ボーナスエナジーの発生源別内訳（energyBonusByPokemon、
 * team と同じ並び）も返す：
 * 付与おてつだいの食材・きのみは所持者、コピーした
 * スキルの食材・エナジーはコピーしたポケモン、ほっぺ
 * すりすりの追加発動の食材・エナジーはほっぺすりすり
 * 所持者に帰属させた量で、合計はそれぞれ
 * ingredientBonus / energyBonus と一致する（食材側は
 * 合計表の料理按分で「届けた分」の帰属に、エナジー側は
 * 合計表で発動者のスキル欄への帰属に使う）。
 *
 * モデル（決定的・反復なし。この関数自体は1回ぶんの計算）:
 * - 入力は各メンバーの24時間供給量（detailMaps）と
 *   おてつだい回数・スキル発動回数（getMemberSkillStats）、
 *   それに任意の稼働率（activityWeights、メンバーと同じ並びの
 *   0〜1。省略時は全員1＝フル稼働）。
 * - 稼働率は呼び出し側（見出し側 calculateBoxRecipeResult と
 *   合計表側 scenarioMain）が反復で与えるもので、前回の解の
 *   稼働時間 ÷ 24時間（合計表側は割り当て日数そのもの）。
 *   発生源の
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
	/**
	 * メンバーごとのパラメータ（team と同じ並び）。スキル
	 * コピーの単価をコピー先と違うレベルで計算し直すときに、
	 * そのメンバーの文脈のパラメータ（本隊なら実編成の
	 * berryBurstTeam を入れたもの）を使うために渡す。
	 * 省略時は全員 helpParameter と同じ。
	 */
	memberParameters?: StrengthParameter[];
}): {
	ingredientBonus: number[];
	ingredientBonusByPokemon: number[][];
	energyBonus: number;
	energyBonusByPokemon: number[];
} {
	const { team, detailMaps, helpParameter, helpBonusCount, ingredientNames } =
		args;
	const bonus = new Array<number>(ingredientNames.length).fill(0);
	// 発生源別の内訳（team と同じ並び）。各発生源の寄与を
	// 合計（bonus）と並行して同じ順序で積み上げるため、
	// 合計の算術・反復の収束挙動は従来と変わらない。
	const bonusByPokemon: number[][] = team.map(() =>
		new Array<number>(ingredientNames.length).fill(0),
	);
	const addContribution = (
		sourceIndex: number,
		j: number,
		contribution: number,
	) => {
		bonus[j] = (bonus[j] ?? 0) + contribution;
		const row = bonusByPokemon[sourceIndex];
		if (row !== undefined) {
			row[j] = (row[j] ?? 0) + contribution;
		}
	};
	let energyBonus = 0;
	// エナジーの発生源別内訳（team と同じ並び）。食材側と
	// 同じく、各発生源の寄与を合計（energyBonus）と並行して
	// 同じ順序で積み上げるため、合計の算術は従来と変わらない。
	const energyBonusByPokemon: number[] = team.map(() => 0);
	const addEnergyContribution = (
		sourceIndex: number,
		contribution: number,
	) => {
		energyBonus += contribution;
		energyBonusByPokemon[sourceIndex] =
			(energyBonusByPokemon[sourceIndex] ?? 0) + contribution;
	};
	// 稼働率（範囲外は 0〜1 に丸める。省略・不正な値は 1）。
	const weightOf = (index: number): number => {
		const weight = args.activityWeights?.[index] ?? 1;
		return Number.isFinite(weight) ? Math.min(1, Math.max(0, weight)) : 1;
	};
	// 受け手全体の重み合計（重み付き平均の分母）。
	const totalWeight = team.reduce((sum, _item, index) => sum + weightOf(index), 0);
	const holders = team.filter((item) => {
		const skillName = resolveMainSkillName(item);
		return (
			skillName === "Extra Helpful S" ||
			skillName === "Helper Boost" ||
			skillName === "Skillful Help S"
		);
	});
	const copiers = team.filter((item) =>
		isSkillCopySkill(resolveMainSkillName(item)),
	);
	const nuzzlers = team.filter(
		(item) => {
			const name = resolveMainSkillName(item);
			return (
				name === "Energizing Cheer S (Nuzzle)" ||
				name === "Skillful Help S"
			);
		},
	);
	if (
		team.length === 0 ||
		(holders.length === 0 && copiers.length === 0 && nuzzlers.length === 0)
	) {
		return { ingredientBonus: bonus, ingredientBonusByPokemon: bonusByPokemon, energyBonus, energyBonusByPokemon };
	}
	const statsList =
		args.memberStats ??
		team.map((item, index) =>
			getMemberSkillStats(
				item,
				args.memberParameters?.[index] ?? helpParameter,
				helpBonusCount,
			),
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
		// コピー先の文脈のパラメータで計算し直す（本隊なら
		// 実編成の berryBurstTeam。きのみバーストを違うレベルで
		// コピーした場合も、単価は実編成の仲間で評価される）。
		const variantParameter =
			args.memberParameters?.[targetIndex] ?? helpParameter;
		const variantMap = getDailyIngredientDetailMapWithStrengthParameter(
			variantItem,
			variantParameter,
			helpBonusCount,
		);
		const variantStats = getMemberSkillStats(
			variantItem,
			variantParameter,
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
			const holderSkillName = resolveMainSkillName(holder);
			if (
				holderSkillName === "Extra Helpful S" ||
				holderSkillName === "Skillful Help S"
			) {
				// スキルレベルは解決したスキルの最大レベルで丸める
				// （上流 PokemonStrength の扱いと同じ。ミュウの
				// スキルレベルは最大8だが、おてつだいサポートSの
				// 最大は7で、そのまま getSkillValue に渡すと
				// 上流が例外を投げる。鍋・チャンス・元気と同じ方針）。
				const grantsPerActivation = getSkillValue(
					holderSkillName,
					Math.min(
						holder.iv.skillLevel,
						getMaxSkillLevel(holderSkillName),
					),
				);
				// 発動回数は所持者の稼働率で按分する。
				const totalGrants =
					stats.skillCount * weightOf(holderIndex) * grantsPerActivation;
				ingredientNames.forEach((_, j) => {
					addContribution(
						holderIndex,
						j,
						totalGrants * (weightedMeanYields[j] ?? 0),
					);
				});
				addEnergyContribution(holderIndex, totalGrants * weightedMeanBerry);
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
					addContribution(
						holderIndex,
						j,
						totalGrants * (weightedSumYields[j] ?? 0),
					);
				});
				addEnergyContribution(holderIndex, totalGrants * weightedSumBerry);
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
			addContribution(
				copierIndex,
				j,
				(copierActivations * (weightedSumVectors[j] ?? 0)) /
					targetWeightSum,
			);
		});
		addEnergyContribution(
			copierIndex,
			(copierActivations * weightedSumPerActivationEnergy) /
				targetWeightSum,
		);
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
		const exponent =
			resolveMainSkillName(nuzzler) === "Skillful Help S"
				? getSkillSubValue(
						"Skillful Help S",
						Math.min(
							nuzzler.iv.skillLevel,
							getMaxSkillLevel("Skillful Help S"),
						),
					)
				: nuzzler.iv.skillLevel + 1;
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
			addContribution(
				nuzzlerIndex,
				j,
				(nuzzlerActivations * (weightedSumVectors[j] ?? 0)) /
					totalWeight,
			);
		});
		addEnergyContribution(
			nuzzlerIndex,
			(nuzzlerActivations * weightedSumEnergy) / totalWeight,
		);
	}
	return { ingredientBonus: bonus, ingredientBonusByPokemon: bonusByPokemon, energyBonus, energyBonusByPokemon };
}

/** calculateTeamSkillBonus の返り値（スキル（メンバ依存）の量と発生源別内訳）。 */
type TeamSkillBonusResult = ReturnType<typeof calculateTeamSkillBonus>;

/**
 * 反復計算の緩和：今回計算したボーナスと前回計算したボーナスの
 * 平均を今回の適用値にする。発生源別の内訳も同じ平均で緩和し、
 * 合計との整合を保つ。見出し側（calculateBoxRecipeResult）と
 * 合計表側（scenarioMain）の反復で共通に使う。
 */
function relaxTeamSkillBonus(
	rawBonus: TeamSkillBonusResult,
	previousRawBonus: TeamSkillBonusResult,
): TeamSkillBonusResult {
	return {
		ingredientBonus: rawBonus.ingredientBonus.map(
			(amount, j) =>
				(amount + (previousRawBonus.ingredientBonus[j] ?? 0)) / 2,
		),
		ingredientBonusByPokemon: rawBonus.ingredientBonusByPokemon.map(
			(row, index) =>
				row.map(
					(amount, j) =>
						(amount +
							(previousRawBonus.ingredientBonusByPokemon[index]?.[j] ??
								0)) /
						2,
				),
		),
		energyBonus: (rawBonus.energyBonus + previousRawBonus.energyBonus) / 2,
		energyBonusByPokemon: rawBonus.energyBonusByPokemon.map(
			(amount, index) =>
				(amount + (previousRawBonus.energyBonusByPokemon[index] ?? 0)) / 2,
		),
	};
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
 * おてつだいボーナス人数 k（0〜5、自分を含む合計）での供給
 * レートの倍率（人数 0 のレートとの比）を、おてつだい間隔の
 * 比から近似して返す。自動選択のチーム評価専用の近似で、
 * 人数ごとの供給マップを計算し直すより桁違いに軽い
 * （四則演算のみ）。レートは間隔に反比例するため、
 * 倍率 = 間隔(人数0のデータ) ÷ 間隔(k)。
 * 人数 0 のデータは上流単体計算で所持者本人の分が内部で
 * +1 されているため、基準間隔は所持者なら1人分で読む。
 * 人数 k の間隔は合計 k 人分そのもの（本隊の計算で使う
 * 「人数 k のデータ」と同じ向き）。
 */
function helpingBonusRateScales(item: PokemonBoxItem): number[] {
	const selfOffset = item.iv.hasHelpingBonusInActiveSubSkills ? 1 : 0;
	const baseInterval = item.iv.frequencyWithHelpingBonus(selfOffset);
	return [0, 1, 2, 3, 4, 5].map((count) => {
		if (count === 0 || !(baseInterval > 0)) {
			return 1;
		}
		const interval = item.iv.frequencyWithHelpingBonus(count);
		return interval > 0 ? baseInterval / interval : 1;
	});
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
 *    評価のレートには、候補チームのおてつだいボーナス人数を
 *    近似的に織り込む：人数ごとの供給マップを全候補ぶん計算
 *    し直すのは重いため、人数 0 のレートに「おてつだい間隔の
 *    比」（上流 frequencyWithHelpingBonus の人数 0 と人数 k の
 *    比。所持者本人は上流単体計算の +1 を見込む）を掛けて
 *    近似する。フェーズ1・2（カバレッジと素の供給量）では
 *    人数を織り込まない。在籍時間の重なりまで含めた正確な
 *    数字は、チーム確定後の calculateBoxRecipeResult が反復で
 *    出すため、選択の評価とはわずかにずれることがある。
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
		/** おてつだいボーナス所持者か（チーム評価の人数に数える）。 */
		holder: boolean;
		/**
		 * おてつだいボーナス人数 k（0〜5）での供給レートの倍率
		 * （人数 0 のレートとの比）。おてつだい間隔の比から
		 * 近似したもので、候補ごとに事前に1回だけ計算する。
		 */
		bonusScales: number[];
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
				holder: item.iv.hasHelpingBonusInActiveSubSkills,
				bonusScales: helpingBonusRateScales(item),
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
	// チームのおてつだいボーナス人数（上限5）と、その人数で
	// 近似した候補のレート。人数 0 のときは元のレートそのまま
	// （従来の評価と完全に一致する）。
	const teamBonusCount = (team: Candidate[]): number =>
		Math.min(5, team.filter((candidate) => candidate.holder).length);
	const scaleRow = (
		row: number[],
		candidate: Candidate,
		count: number,
	): number[] => {
		const scale = candidate.bonusScales[count] ?? 1;
		return scale === 1 ? row : row.map((rate) => rate * scale);
	};
	const lpDays = (team: Candidate[]): number | null => {
		const count = teamBonusCount(team);
		return (
			calculateMinimumWorkDaysDetail(
				requirements,
				team.map((candidate) => scaleRow(candidate.rates, candidate, count)),
			)?.totalDays ?? null
		);
	};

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
		const count = teamBonusCount(team);
		const result = calculateTeamWorkHours(
			hoursRequirements,
			team.map((candidate) =>
				scaleRow(candidate.awakeRates ?? candidate.rates, candidate, count),
			),
			team.map((candidate) =>
				scaleRow(
					candidate.asleepRates ?? candidate.rates.map(() => 0),
					candidate,
					count,
				),
			),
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

/**
 * メンバー1匹の、ある「有効人数」（その時点で働いている
 * おてつだいボーナス所持者の人数）で計算した基礎データ一式。
 * おてつだいボーナスの「在籍時間の重なり」モデル
 * （calculateBoxRecipeResult）が、人数ごとのデータを稼働区間の
 * 重なりで混合するために使う。
 */
type MemberHelpBonusData = {
	/** 24時間供給量マップ。 */
	detailMap: Partial<Record<IngredientName, PokedayIngredientDailyDetail>>;
	/** 起きている時間帯ぶんの供給量マップ。 */
	awakeMap: Partial<Record<IngredientName, PokedayIngredientDailyDetail>>;
	/** 基礎値（おてつだい回数・発動回数・きのみ／スキルエナジー）。 */
	stats: PokedayMemberSkillStats;
	/** 起きている時間帯ぶんのスキル発動回数（期待値）。 */
	awakeSkillCount: number;
	/** 起きている時間帯ぶんの（きのみ＋スキル）エナジー。 */
	awakeEnergy: number;
};

/** 詳細マップ同士の重み付き混合（各成分を重みで按分して合計する）。 */
function mixIngredientDetailMaps(
	entries: {
		map: Partial<Record<IngredientName, PokedayIngredientDailyDetail>>;
		weight: number;
	}[],
): Partial<Record<IngredientName, PokedayIngredientDailyDetail>> {
	const ret: Partial<Record<IngredientName, PokedayIngredientDailyDetail>> =
		{};
	const names = new Set<string>();
	for (const entry of entries) {
		for (const name of Object.keys(entry.map)) {
			names.add(name);
		}
	}
	for (const name of names) {
		let base = 0;
		let skill = 0;
		let total = 0;
		let skillRandom = 0;
		let hasSkillRandom = false;
		for (const entry of entries) {
			const detail = entry.map[name as IngredientName];
			if (detail === undefined) {
				continue;
			}
			base += detail.base * entry.weight;
			skill += detail.skill * entry.weight;
			total += detail.total * entry.weight;
			if (detail.skillRandom !== undefined) {
				hasSkillRandom = true;
				skillRandom += detail.skillRandom * entry.weight;
			}
		}
		const key = name as IngredientName;
		ret[key] = hasSkillRandom
			? { base, skill, total, skillRandom }
			: { base, skill, total };
	}
	return ret;
}

/** {@link MemberHelpBonusData} 同士の重み付き混合。 */
function mixMemberHelpBonusData(
	entries: { data: MemberHelpBonusData; weight: number }[],
): MemberHelpBonusData {
	const sum = (pick: (data: MemberHelpBonusData) => number): number =>
		entries.reduce((acc, entry) => acc + pick(entry.data) * entry.weight, 0);
	return {
		detailMap: mixIngredientDetailMaps(
			entries.map((entry) => ({
				map: entry.data.detailMap,
				weight: entry.weight,
			})),
		),
		awakeMap: mixIngredientDetailMaps(
			entries.map((entry) => ({
				map: entry.data.awakeMap,
				weight: entry.weight,
			})),
		),
		stats: {
			helpCount: sum((data) => data.stats.helpCount),
			skillCount: sum((data) => data.stats.skillCount),
			berryStrength: sum((data) => data.stats.berryStrength),
			skillEnergy: sum((data) => data.stats.skillEnergy),
		},
		awakeSkillCount: sum((data) => data.awakeSkillCount),
		awakeEnergy: sum((data) => data.awakeEnergy),
	};
}

/**
 * 稼働時間ベクトルから、各メンバーの「有効人数ごとの重み」を
 * 求める（おてつだいボーナスの在籍時間の重なり）。
 *
 * 考え方：全員が時刻 0 から働き始め、メンバー i は h_i 時間で
 * 抜ける。時刻 t で有効なボーナス人数は、その時点でまだ働いて
 * いる所持者の人数 n(t) = #{所持者 i : h_i > t}（上限5）。
 * メンバー j の稼働区間 [0, h_j] を所持者の離脱時刻で区切り、
 * 人数 k の区間が区間全体に占める割合を k の重みとする。
 * メンバー j の実効データは、人数ごとのデータをこの重みで
 * 混合したものになる（レート倍率で書けば
 * (1/h_j) ∫₀^{h_j} dt / (1 − 0.05·n(t)) にあたるものを、
 * 人数ごとの実データの混合として正確に計算する）。
 * 稼働 0 のメンバーは重みを決められないため、従来どおり
 * フル人数のデータに倒す（そのメンバーの供給・発動は
 * どのみち稼働 0 で按分されて消える）。
 */
function helpingBonusWeightsByCount(
	hoursByPokemon: number[],
	holderIndexes: number[],
	fullCount: number,
): Map<number, number>[] {
	return hoursByPokemon.map((hours) => {
		const weights = new Map<number, number>();
		if (hours <= 0) {
			weights.set(fullCount, 1);
			return weights;
		}
		const cuts = new Set<number>([0, hours]);
		for (const index of holderIndexes) {
			const holderHours = hoursByPokemon[index] ?? 0;
			if (holderHours > 0 && holderHours < hours) {
				cuts.add(holderHours);
			}
		}
		const sorted = [...cuts].sort((a, b) => a - b);
		for (let s = 0; s + 1 < sorted.length; s++) {
			const start = sorted[s]!;
			const end = sorted[s + 1]!;
			if (end <= start) {
				continue;
			}
			let active = 0;
			for (const index of holderIndexes) {
				if ((hoursByPokemon[index] ?? 0) > start) {
					active++;
				}
			}
			const count = Math.min(5, active);
			weights.set(count, (weights.get(count) ?? 0) + (end - start) / hours);
		}
		return weights;
	});
}

/**
 * おてつだいボーナス所持者1匹の「おてぼ効果」（合計表の表示用）：
 * その所持者が働いているあいだ、編成全体のレート倍率をその
 * 所持者が平均でどれだけ押し上げたか（1人ぶんの上乗せ倍率の時間重み平均）。
 *
 * 倍率は人数 n のとき 1 ÷ (1 − 0.05n)（n は上限5）。所持者が
 * 在籍する区間では、有効人数 k（その時点で働いている所持者の
 * 数、自分を含む）に対して、その所持者がいない場合との比
 * m(k) = (1 − 0.05・min(5, k−1)) ÷ (1 − 0.05・min(5, k))
 * がその所持者の1人ぶんの上乗せ倍率になる（k=1 なら 1 ÷ 0.95 ≒ 1.0526、
 * k=5 なら 0.8 ÷ 0.75 ≒ 1.0667）。
 * 全員が時刻0から働き始めて各自の稼働時間で抜けるモデル
 * （helpingBonusWeightsByCount と同じ区間分割）で、所持者の
 * 稼働区間 [0, h] を他の所持者の離脱時刻で区切り、区間の長さ
 * で重み付け平均する。所持者でない・稼働時間が0のときは null。
 */
function helpingBonusMarginalEffect(
	hoursByPokemon: number[],
	holderIndexes: number[],
	index: number,
): number | null {
	if (!holderIndexes.includes(index)) {
		return null;
	}
	const hours = hoursByPokemon[index] ?? 0;
	if (hours <= 0) {
		return null;
	}
	const marginal = (active: number): number => {
		const before = Math.min(5, active);
		const after = Math.min(5, Math.max(0, active - 1));
		return (1 - 0.05 * after) / (1 - 0.05 * before);
	};
	const cuts = new Set<number>([0, hours]);
	for (const holderIndex of holderIndexes) {
		const holderHours = hoursByPokemon[holderIndex] ?? 0;
		if (holderHours > 0 && holderHours < hours) {
			cuts.add(holderHours);
		}
	}
	const sorted = [...cuts].sort((a, b) => a - b);
	let weighted = 0;
	for (let s = 0; s + 1 < sorted.length; s++) {
		const start = sorted[s]!;
		const end = sorted[s + 1]!;
		if (end <= start) {
			continue;
		}
		let active = 0;
		for (const holderIndex of holderIndexes) {
			if ((hoursByPokemon[holderIndex] ?? 0) > start) {
				active++;
			}
		}
		weighted += marginal(active) * (end - start);
	}
	return weighted / hours;
}

/**
 * 全員が同じ時間だけ一緒に働く隊（各要員枠）での、おてぼ効果。
 * 区間はずっと一定の有効人数なので、1人ぶんの上乗せ倍率は m(k) そのもの。
 * 所持者でない・稼働時間が0のときは null。
 */
function crewHelpingBonusEffect(
	holderCount: number,
	isHolder: boolean,
	hours: number,
): number | null {
	if (!isHolder || hours <= 0 || holderCount <= 0) {
		return null;
	}
	const before = Math.min(5, holderCount);
	const after = Math.min(5, holderCount - 1);
	return (1 - 0.05 * after) / (1 - 0.05 * before);
}

/**
 * おてつだいボーナスの有効人数ごとの重み（人数 → その人数で
 * 働く時間の割合。合計1）。連隊（鍋隊＋チャンス隊＋回復隊）
 * の在籍時間の重なりや、すきま隊の期待所持者数（小数）を、
 * 人数ごとの生産データの混合として表すために使う。
 */
export type HelpingBonusCountWeights = ReadonlyMap<number, number>;

/** 連隊を構成する隊（鍋隊・チャンス隊・回復隊）。 */
export type SupportCrewRole = "pot" | "chance" | "vigor";

/**
 * 連隊メンバーごとのおてぼ重み（隊ごとに、ポケモン → 重み）。
 * calculateSupportCrews が稼働時間の重なりから作って各隊の
 * 計算に渡す。渡されない隊・メンバーは従来どおり隊内の
 * 所持者数だけで計算する。
 */
export type SupportHelpingBonusWeights = Partial<
	Record<
		SupportCrewRole,
		ReadonlyMap<PokemonBoxItem, HelpingBonusCountWeights>
	>
>;

/**
 * 要員1匹の生産データ（発動レート・参考エナジー基礎値・
 * 食材マップ）。おてぼ有効人数の重みで混合した値を持つ。
 * 鍋・チャンス・回復・すきま（抽選モード）の各隊で共有する。
 */
type CrewMemberProductionData = {
	awakeRate: number;
	asleepRate: number;
	/** 1日のスキル発動回数（期待値）。 */
	skillCount: number;
	/** 起きている時間帯ぶんのスキル発動回数（期待値）。 */
	awakeSkillCount: number;
	fullEnergy: number;
	awakeEnergy: number;
	asleepEnergy: number;
	berryTotal: number;
	skillTotal: number;
	awakeBerry: number;
	awakeSkill: number;
	detailMap: Partial<Record<IngredientName, PokedayIngredientDailyDetail>>;
	awakeDetailMap: Partial<
		Record<IngredientName, PokedayIngredientDailyDetail>
	>;
};

/**
 * 要員生産データのキャッシュ（シリアライズ文字列＋おてぼ人数が
 * キー）。同じおてつだい条件の範囲で使い回す前提で、条件が
 * 変わったら呼び出し側で破棄する（元気シナリオの dataCache と
 * 同じ流儀）。連隊の反復や自動編成の評価をまたぐ再計算を避ける。
 */
export type CrewMemberDataCache = Map<string, CrewMemberProductionData>;

/** おてぼ有効人数 count（0〜5、自分を含む合計）での要員生産データ。 */
function crewMemberProductionDataAtCount(
	item: PokemonBoxItem,
	helpParameter: StrengthParameter,
	count: number,
	cache?: CrewMemberDataCache,
): CrewMemberProductionData {
	const clamped = Math.max(0, Math.min(5, Math.floor(count)));
	const cacheKey = `${clamped}:${item.id}:${item.serialize()}`;
	const cached = cache?.get(cacheKey);
	if (cached !== undefined) {
		return cached;
	}
	const { awakeHours, asleepHours } = getAwakeAsleepWindow(helpParameter);
	const stats = getMemberSkillStats(item, helpParameter, clamped);
	const awakeCount = getMemberAwakeSkillCount(
		item,
		helpParameter,
		clamped,
	);
	const asleepCount = Math.max(0, stats.skillCount - awakeCount);
	const fullEnergy = stats.berryStrength + stats.skillEnergy;
	const awakeSplit = getMemberAwakeEnergySplit(
		item,
		helpParameter,
		clamped,
	);
	const awakeEnergy = awakeSplit.berry + awakeSplit.skill;
	const data: CrewMemberProductionData = {
		awakeRate: awakeHours > 0 ? awakeCount / awakeHours : 0,
		asleepRate: asleepHours > 0 ? asleepCount / asleepHours : 0,
		skillCount: stats.skillCount,
		awakeSkillCount: awakeCount,
		fullEnergy,
		awakeEnergy,
		asleepEnergy: Math.max(0, fullEnergy - awakeEnergy),
		berryTotal: stats.berryStrength,
		skillTotal: stats.skillEnergy,
		awakeBerry: awakeSplit.berry,
		awakeSkill: awakeSplit.skill,
		detailMap: getDailyIngredientDetailMapWithStrengthParameter(
			item,
			helpParameter,
			clamped,
		),
		awakeDetailMap: getDailyIngredientAwakeDetailMap(
			item,
			helpParameter,
			clamped,
		),
	};
	cache?.set(cacheKey, data);
	return data;
}

/**
 * おてぼ有効人数の重みで混合した要員生産データ。重みが1つの
 * 人数に集中している場合はその人数のデータをそのまま返す
 * （従来の隊内人数だけの計算と完全に一致させるため）。
 */
function crewMemberProductionData(
	item: PokemonBoxItem,
	helpParameter: StrengthParameter,
	weights: HelpingBonusCountWeights,
	cache?: CrewMemberDataCache,
): CrewMemberProductionData {
	const entries = [...weights.entries()].filter(
		([, weight]) => weight > 0,
	);
	if (entries.length === 0) {
		return crewMemberProductionDataAtCount(item, helpParameter, 0, cache);
	}
	if (entries.length === 1 && Math.abs(entries[0]![1] - 1) <= 1e-12) {
		return crewMemberProductionDataAtCount(
			item,
			helpParameter,
			entries[0]![0],
			cache,
		);
	}
	const totalWeight = entries.reduce((sum, [, weight]) => sum + weight, 0);
	const parts = entries.map(([count, weight]) => ({
		data: crewMemberProductionDataAtCount(item, helpParameter, count, cache),
		weight: weight / totalWeight,
	}));
	const sum = (
		pick: (data: CrewMemberProductionData) => number,
	): number =>
		parts.reduce((acc, part) => acc + pick(part.data) * part.weight, 0);
	return {
		awakeRate: sum((data) => data.awakeRate),
		asleepRate: sum((data) => data.asleepRate),
		skillCount: sum((data) => data.skillCount),
		awakeSkillCount: sum((data) => data.awakeSkillCount),
		fullEnergy: sum((data) => data.fullEnergy),
		awakeEnergy: sum((data) => data.awakeEnergy),
		asleepEnergy: sum((data) => data.asleepEnergy),
		berryTotal: sum((data) => data.berryTotal),
		skillTotal: sum((data) => data.skillTotal),
		awakeBerry: sum((data) => data.awakeBerry),
		awakeSkill: sum((data) => data.awakeSkill),
		detailMap: mixIngredientDetailMaps(
			parts.map((part) => ({ map: part.data.detailMap, weight: part.weight })),
		),
		awakeDetailMap: mixIngredientDetailMaps(
			parts.map((part) => ({
				map: part.data.awakeDetailMap,
				weight: part.weight,
			})),
		),
	};
}

/** 期待所持者数 k（小数可）から人数ごとの重みを作る（上限5）。 */
function helpingBonusWeightsForExpectedCount(
	expectedCount: number,
): HelpingBonusCountWeights {
	const clamped = Math.max(0, Math.min(5, expectedCount));
	const lower = Math.floor(clamped);
	const fraction = clamped - lower;
	if (fraction <= 1e-12 || lower >= 5) {
		return new Map([[Math.min(5, lower), 1]]);
	}
	return new Map([
		[lower, 1 - fraction],
		[lower + 1, fraction],
	]);
}

/**
 * すきま隊の期待所持者数 k。フィールド5枠＝すきま隊メンバー
 * 本人＋相方（すきま隊のもう1枠、いる場合）＋残り枠は
 * 本隊＋連隊のメンバーを稼働時間で重み付け平均した仮想
 * メンバー、とみなす：
 *   k = すきま隊内の所持者数
 *     ＋ 仮想枠数 ×（本隊＋連隊の稼働時間に占める所持者の割合）
 * 上限5で頭打ち。夜間隊は寝時間の別チームなので母集団に
 * 入れない（呼び出し側で除く）。
 */
export function fillerHelpingBonusExpectedCount(args: {
	/** すきま隊メンバー（最大2匹）。 */
	fillerItems: readonly PokemonBoxItem[];
	/** 本隊＋連隊のメンバーと稼働時間（仮想メンバーの母集団）。 */
	pool: readonly { item: PokemonBoxItem; hours: number }[];
}): number {
	const realHolders = args.fillerItems.filter(
		(item) => item.iv.hasHelpingBonusInActiveSubSkills,
	).length;
	const virtualSlots = Math.max(0, 5 - args.fillerItems.length);
	let totalHours = 0;
	let holderHours = 0;
	for (const entry of args.pool) {
		if (!(entry.hours > 0)) {
			continue;
		}
		totalHours += entry.hours;
		if (entry.item.iv.hasHelpingBonusInActiveSubSkills) {
			holderHours += entry.hours;
		}
	}
	const share = totalHours > 0 ? holderHours / totalHours : 0;
	return Math.min(5, realHolders + virtualSlots * share);
}

/**
 * 稼働時間 hours を「起きている時間帯の使用時間」と「寝ている
 * 時間帯の使用時間」に分ける。24時間までは従来どおり、起きて
 * いる時間帯から先に使う。24時間を超えた分は1日のパターンを
 * 繰り返す（翌日も起きている時間帯から先に埋まる）ため、
 * 満了した日数ぶんは各時間帯の長さそのものになる。
 * 見出しの上限なしフォールバック（24時間超の稼働時間）でも
 * 按分が破綻しないための一般化で、24時間以下では従来の
 * min / max の計算と完全に一致する。
 */
export function splitWindowUsage(
	hours: number,
	awakeHours: number,
	asleepHours: number,
): { awakeUsed: number; asleepUsed: number } {
	const dayHours = awakeHours + asleepHours;
	if (hours <= 0 || dayHours <= 0) {
		return { awakeUsed: 0, asleepUsed: 0 };
	}
	const fullDays = Math.floor(hours / dayHours);
	const rest = hours - fullDays * dayHours;
	return {
		awakeUsed: fullDays * awakeHours + Math.min(rest, awakeHours),
		asleepUsed: fullDays * asleepHours + Math.max(0, rest - awakeHours),
	};
}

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
	// チームの自動選択は、入れ替え評価の段階で人数を近似的に
	// 織り込む（selectRecipeTeam 参照）。チームが決まってから
	// メンバー全員に人数分のボーナスを適用して供給量を取り直す。
	// さらに、ボーナスは「所持者がまだ働いている時間」だけ効く
	// ものとして、稼働時間の解との反復で「在籍時間の重なり」を
	// 反映する（詳細は反復計算のコメントと
	// helpingBonusWeightsByCount を参照）。
	const helpBonusCount = countTeamHelpingBonus(team);
	// きのみバースト系は、チームが確定したこの文脈では上流の
	// 自動編成チーム（仮編成）ではなく、実際の編成の仲間
	// （タイプ・レベル・同タイプ数）で評価する。メンバーごとに
	// 「そのメンバーから見た実編成」の berryBurstTeam を入れた
	// パラメータを用意し、基礎値・起きている時間帯の値・
	// スキルコピーの単価計算に流す。バースト系以外のスキル
	// では上流は berryBurstTeam を読まないため、食材の個数・
	// 発動回数・供給量は変わらない（変わるのはバースト持ちの
	// スキルエナジーだけ）。チームの自動選択（selectRecipeTeam）
	// は従来どおり仮編成の評価のまま。
	const memberParameters = team.map((_, index) =>
		buildBerryBurstTeamParameter(helpParameter, team, index),
	);
	let effectiveDetailMaps = detailMaps;
	let effectiveAwakeMaps: BoxDetailMaps =
		args.awakeDetailMaps ??
		new Map(
			team.map((item) => [
				item.id,
				getDailyIngredientAwakeDetailMap(item, helpParameter, 0),
			]),
		);
	// おてつだいボーナスの重なりモデル用の状態（所持者がいる
	// ときだけ使う）。人数ごとの基礎データは遅延計算して
	// キャッシュし、反復では重み（混合比）だけが変わる。
	const holderIndexes = team.flatMap((item, index) =>
		item.iv.hasHelpingBonusInActiveSubSkills ? [index] : [],
	);
	const countDataCache = new Map<string, MemberHelpBonusData>();
	const countDataOf = (
		memberIndex: number,
		count: number,
	): MemberHelpBonusData => {
		const key = `${memberIndex}:${count}`;
		const cached = countDataCache.get(key);
		if (cached !== undefined) {
			return cached;
		}
		const item = team[memberIndex]!;
		const scenario = getMemberScenarioData(
			item,
			memberParameters[memberIndex]!,
			count,
		);
		const awake = getMemberAwakeData(
			item,
			memberParameters[memberIndex]!,
			count,
		);
		const data: MemberHelpBonusData = {
			detailMap: scenario.detailMap,
			awakeMap: awake.detailMap,
			stats: scenario.stats,
			awakeSkillCount: awake.skillCount,
			awakeEnergy: awake.energySplit.berry + awake.energySplit.skill,
		};
		countDataCache.set(key, data);
		return data;
	};
	// 適用中の基礎データ（メンバーと同じ並び）。初期値は従来
	// どおり「全員に人数分が全時間効く」静的な組で、反復の
	// たびに重なりを反映した混合（緩和つき）に置き換わる。
	// 所持者がいないときは null のまま（従来の計算と完全に同じ）。
	let appliedData: MemberHelpBonusData[] | null = null;
	let previousRawData: MemberHelpBonusData[] | null = null;
	if (helpBonusCount > 0) {
		appliedData = team.map((_, index) =>
			countDataOf(index, helpBonusCount),
		);
		previousRawData = appliedData;
		effectiveDetailMaps = new Map(detailMaps);
		effectiveAwakeMaps = new Map(effectiveAwakeMaps);
		team.forEach((item, index) => {
			const data = appliedData![index]!;
			effectiveDetailMaps.set(item.id, data.detailMap);
			effectiveAwakeMaps.set(item.id, data.awakeMap);
		});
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
	// 使う。おてつだいボーナスの重なりモデルでは、反復のたびに
	// 適用中の基礎データ（appliedData）から取り直す。
	let memberStats: PokedayMemberSkillStats[] =
		appliedData !== null
			? appliedData.map((data) => data.stats)
			: team.map((item, index) =>
					getMemberSkillStats(
						item,
						memberParameters[index]!,
						helpBonusCount,
					),
				);
	// 時間モデル：起きている時間帯の供給量と、寝ている時間帯の
	// 供給量（24時間 − 起きている時間帯）に分けて渡す。
	// 反復で実効マップが変わるたびに取り直すため、関数にしておく。
	let awakeRates: number[][] = [];
	let asleepRates: number[][] = [];
	const updateRates = () => {
		awakeRates = team.map((item) =>
			recipe.ingredients.map(
				(ingredient) =>
					effectiveAwakeMaps.get(item.id)?.[ingredient.name]?.total ??
					0,
			),
		);
		asleepRates = team.map((item, index) =>
			recipe.ingredients.map(
				(ingredient, j) =>
					Math.max(
						0,
						(effectiveDetailMaps.get(item.id)?.[ingredient.name]
							?.total ?? 0) - (awakeRates[index]?.[j] ?? 0),
					),
			),
		);
	};
	updateRates();
	// 適用中の基礎データを実効マップ・基礎値・レートに反映する
	// （おてつだいボーナスの重なりモデルの反復用）。
	const applyData = (data: MemberHelpBonusData[]) => {
		appliedData = data;
		effectiveDetailMaps = new Map(
			team.map((item, index) => [item.id, data[index]!.detailMap]),
		);
		effectiveAwakeMaps = new Map(
			team.map((item, index) => [item.id, data[index]!.awakeMap]),
		);
		memberStats = data.map((entry) => entry.stats);
		updateRates();
	};
	const dayHours = awakeHours + asleepHours;
	// チーム文脈スキル（おてつだいサポートS・おてつだいブースト・
	// スキルコピー・ほっぺすりすり）のボーナスと、おてつだい
	// ボーナスの「在籍時間の重なり」を、稼働時間とまとめて
	// 解く反復計算。
	//
	// モデル（最大5回反復＋緩和、決定的）:
	// - 1回目は全員フル稼働（稼働率1）でボーナスを計算し、
	//   必要数から差し引いて稼働時間を解く（従来の一方向計算と
	//   同じ出発点）。おてつだいボーナスも従来どおり、全員に
	//   人数分が全時間効く前提のデータから始める。
	// - 2回目以降は、前回の解の稼働時間から稼働率
	//   （稼働時間 ÷ 24時間）を求めてボーナスを組み直し、
	//   差し引いて解き直す。発生源の発動回数は本人の稼働率で
	//   按分され、受け手は稼働率で重み付けされる（稼働0の
	//   メンバーは受け手から外れる）ため、少ししか働かない
	//   メンバーのボーナスが24時間ぶん計上される歪みが解消
	//   方向に向かう。
	// - おてつだいボーナスは同じ反復の中で、稼働時間ベクトル
	//   から「在籍時間の重なり」を反映する：所持者は自分が
	//   働いている時間しかボーナスを出せないため、各メンバー
	//   の基礎データを「その時点でまだ働いている所持者の
	//   人数ごとのデータ」の混合に取り直す（重みの求め方は
	//   helpingBonusWeightsByCount を参照）。所持者が早く
	//   抜ける編成では、残りのメンバーのボーナスはその分だけ
	//   小さくなる。全員の時間が揃っている（または所持者が
	//   最後まで働く）編成では混合がフル人数のデータに一致し、
	//   従来の数字と一致する。スキル発動回数（チーム文脈
	//   ボーナスの入力になる基礎値）にも同じ混合を適用する。
	// - 緩和：2回目以降に適用するボーナス・基礎データは
	//   「今回計算した値」と「前回計算した値」の平均にする。
	//   スキル由来の食材が通常供給を大きく上回る編成では、
	//   ボーナス→稼働→ボーナスの負のフィードバックが振動
	//   しうるため、連続する2回の平均で振れを抑える（発生源が
	//   稼働0に固定される場合は、平均を繰り返すうちに 0 へ
	//   到達する）。
	// - 早期終了：反復間で合計稼働時間（合計稼働日数 × 24）・
	//   適用ボーナス量・適用した基礎データの発動回数合計の
	//   相対変化がすべて 0.1% 未満になったら打ち切る
	//   （ボーナスが稼働時間にほとんど影響しない編成でも、
	//   ボーナス自体が落ち着くまで反復するため）。
	// - 反復するのは、チーム文脈ボーナスがあるチームと、
	//   おてつだいボーナス所持者がいるチームだけ。それ以外は
	//   1回だけ解く（従来どおり）。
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
		memberParameters,
	});
	let hoursResult = solveHours(teamSkillBonusResult.ingredientBonus);
	if (hoursResult === null) {
		return emptyBoxRecipeResult(team, helpBonusCount);
	}
	const hasTeamSkillBonus =
		teamSkillBonusResult.ingredientBonus.some((amount) => amount > 0) ||
		teamSkillBonusResult.energyBonus > 0;
	if (hasTeamSkillBonus || appliedData !== null) {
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
		// 適用した基礎データの発動回数合計（おてつだいボーナスの
		// 重なりの収束判定用）。
		const skillCountTotal = (stats: PokedayMemberSkillStats[]) =>
			stats.reduce((sum, entry) => sum + entry.skillCount, 0);
		let previousSkillTotal = skillCountTotal(memberStats);
		for (
			let iteration = 1;
			iteration < TEAM_BONUS_MAX_ITERATIONS;
			iteration++
		) {
			const activityWeights = hoursResult.hoursByPokemon.map((hours) =>
				Math.min(1, Math.max(0, hours / dayHours)),
			);
			// おてつだいボーナスの重なり：前回の稼働時間から
			// 人数ごとの重みを求め、基礎データを取り直す。
			// 緩和として前回の基礎データとの平均を適用する。
			const dataBeforeIteration = appliedData;
			if (appliedData !== null && previousRawData !== null) {
				const weightsList = helpingBonusWeightsByCount(
					hoursResult.hoursByPokemon,
					holderIndexes,
					helpBonusCount,
				);
				const rawData = team.map((_, index) =>
					mixMemberHelpBonusData(
						[...(weightsList[index] ?? new Map<number, number>())].map(
							([count, weight]) => ({
								data: countDataOf(index, count),
								weight,
							}),
						),
					),
				);
				const relaxedData = rawData.map((data, index) =>
					mixMemberHelpBonusData([
						{ data, weight: 0.5 },
						{ data: previousRawData![index]!, weight: 0.5 },
					]),
				);
				previousRawData = rawData;
				applyData(relaxedData);
			}
			const rawBonus = calculateTeamSkillBonus({
				team,
				detailMaps: effectiveDetailMaps,
				helpParameter,
				helpBonusCount,
				ingredientNames,
				memberStats,
				activityWeights,
				memberParameters,
			});
			// 緩和：今回と前回のボーナスの平均を今回の適用値にする。
			const relaxedBonus = relaxTeamSkillBonus(
				rawBonus,
				previousRawBonus,
			);
			const solved = solveHours(relaxedBonus.ingredientBonus);
			if (solved === null) {
				// 解けなかったら、この反復の基礎データは使わず、
				// 前回の解に対応する組に戻して打ち切る。
				if (dataBeforeIteration !== null) {
					applyData(dataBeforeIteration);
					previousRawData = dataBeforeIteration;
				}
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
			const skillTotal = skillCountTotal(memberStats);
			const skillChange =
				previousSkillTotal > 0
					? Math.abs(skillTotal - previousSkillTotal) /
						previousSkillTotal
					: Math.abs(skillTotal - previousSkillTotal);
			previousSkillTotal = skillTotal;
			if (
				hoursChange < TEAM_BONUS_CONVERGENCE_THRESHOLD &&
				bonusChange < TEAM_BONUS_CONVERGENCE_THRESHOLD &&
				skillChange < TEAM_BONUS_CONVERGENCE_THRESHOLD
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
	// 24時間では集め切れない場合のフォールバック（ユーザー決定で
	// 従来の「打ち切って不足だけ出す」扱いを改訂）：
	// 反復まで含めた最終のボーナス・レートの組で、上限なしの
	// 時間モデル（1日のパターンを繰り返す周期版）で解き直し、
	// 稼働日数と効率を常に出す。基準（上限なし）と同じ土俵で
	// 効率比較できるようにするため。
	// - 上限ありで解ける編成は従来と完全に同じ計算のまま
	//   （反復の軌跡にもフォールバックは入らない）。
	// - スキル（メンバ依存）は上限ありの反復で収束した値を
	//   そのまま使う（稼働率は上限ありの時間から求めたもので、
	//   24時間超のメンバーでも 1 にクランプされる従来の定義どおり）。
	// - 誰も持って来られない食材がある場合は上限なしでも
	//   解けないため、そのときだけ従来どおり null（「—」）。
	// - 結果の shortfall は上限ありの解のもの（＝24時間時点の
	//   不足）を補助情報として残し、memberShortfall は上限なし
	//   の解のもの（解ければ全員ぶん空）を使う。
	let exceedsDayLimit = false;
	let effectiveHoursResult = hoursResult;
	if (hoursResult.totalDays === null) {
		const uncappedResult = calculateTeamWorkHours(
			requirements.map((requirement, j) =>
				Math.max(0, requirement - (teamSkillBonusVector[j] ?? 0)),
			),
			awakeRates,
			asleepRates,
			awakeHours,
			asleepHours,
			{ uncapped: true },
		);
		if (
			uncappedResult !== null &&
			uncappedResult.totalDays !== null &&
			uncappedResult.totalDays > 0
		) {
			exceedsDayLimit = true;
			effectiveHoursResult = uncappedResult;
		}
	}
	const totalDays =
		effectiveHoursResult.totalDays !== null &&
		effectiveHoursResult.totalDays > 0
			? effectiveHoursResult.totalDays
			: null;
	// 起きている時間帯ぶんの発動回数・エナジーは、おてつだい
	// ボーナスの重なりモデルでは適用中の基礎データから取る
	// （モデルを使わない場合は従来どおり人数分で直接計算する）。
	const awakeSkillCountOf = (item: PokemonBoxItem, index: number): number => {
		const data = appliedData;
		return data !== null
			? data[index]!.awakeSkillCount
			: getMemberAwakeSkillCount(
					item,
					memberParameters[index]!,
					helpBonusCount,
				);
	};
	const awakeEnergyOf = (item: PokemonBoxItem, index: number): number => {
		const data = appliedData;
		return data !== null
			? data[index]!.awakeEnergy
			: getMemberAwakeEnergy(item, memberParameters[index]!, helpBonusCount);
	};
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
		const awakeCount = awakeSkillCountOf(item, index);
		const asleepCount = Math.max(0, stats.skillCount - awakeCount);
		const hours = effectiveHoursResult.hoursByPokemon[index] ?? 0;
		const { awakeUsed, asleepUsed } = splitWindowUsage(
			hours,
			awakeHours,
			asleepHours,
		);
		const activations =
			(awakeHours > 0 ? (awakeCount / awakeHours) * awakeUsed : 0) +
			(asleepHours > 0 ? (asleepCount / asleepHours) * asleepUsed : 0);
		return sum + amount * activations;
	}, 0);
	// 本隊の料理チャンス持ちの切り出し：鍋クレジットと同じ前提で、
	// チャンス系スキル持ちのメンバーについて、割り当てられた
	// 稼働時間中に見込める発動を時間帯ごとのレートで切り出す。
	// 料理チャンス要員の計算に渡し、本隊の発動も大成功確率の
	// 積み上げに含めるための参考値で、本隊の計算は変えない。
	const mainTeamChanceSources: MainTeamChanceSource[] = team.flatMap(
		(item, index) => {
			const amount = getTastyChanceAmount(item);
			if (amount === null) {
				return [];
			}
			const stats = memberStats[index];
			if (stats === undefined) {
				return [];
			}
			const awakeCount = awakeSkillCountOf(item, index);
			const asleepCount = Math.max(0, stats.skillCount - awakeCount);
			return [
				{
					item,
					amount,
					awakeRate: awakeHours > 0 ? awakeCount / awakeHours : 0,
					asleepRate: asleepHours > 0 ? asleepCount / asleepHours : 0,
					hours: effectiveHoursResult.hoursByPokemon[index] ?? 0,
				},
			];
		},
	);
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
		const awakeEnergy = awakeEnergyOf(item, index);
		const asleepEnergy = Math.max(0, fullEnergy - awakeEnergy);
		const hours = effectiveHoursResult.hoursByPokemon[index] ?? 0;
		const { awakeUsed, asleepUsed } = splitWindowUsage(
			hours,
			awakeHours,
			asleepHours,
		);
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
		exceedsDayLimit,
		workDaysByPokemon: effectiveHoursResult.hoursByPokemon.map(
			(hours) => hours / dayHours,
		),
		hoursByPokemon: effectiveHoursResult.hoursByPokemon,
		// 不足は上限ありの解のもの（24時間時点の不足）。
		// 上限なしで解き直した場合も補助情報として残す。
		shortfall: toShortfallList(hoursResult.shortfallByIngredient),
		memberShortfall:
			effectiveHoursResult.memberShortfallByIngredient.map(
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
		mainTeamChanceSources,
	};
}

/**
 * 稼働時間で按分したエナジーを、きのみ分とスキル分に分けて返す
 * （合計表で列を分けるため）。按分の仕方は各要員枠の参考
 * エナジーと同じ（起きている時間帯→寝ている時間帯の順に使う）。
 * berry + skill は参考エナジー（きのみ＋スキル）と一致する。
 */
function splitProratedEnergy(
	data: {
		berryTotal: number;
		skillTotal: number;
		awakeBerry: number;
		awakeSkill: number;
	},
	hours: number,
	awakeHours: number,
	asleepHours: number,
): { berry: number; skill: number } {
	const prorate = (total: number, awake: number): number =>
		(awakeHours > 0
			? (awake * Math.min(hours, awakeHours)) / awakeHours
			: 0) +
		(asleepHours > 0
			? ((total - awake) * Math.max(0, hours - awakeHours)) /
				asleepHours
			: 0);
	return {
		berry: prorate(data.berryTotal, data.awakeBerry),
		skill: prorate(data.skillTotal, data.awakeSkill),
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

/**
 * 「集めた食材」の内訳1件（合計表の表示専用）。
 * どの計算にも影響しない読み出し専用の値。
 */
export type CollectedIngredient = {
	name: IngredientName;
	/** 獲得数の期待値（小数）。 */
	count: number;
};

/**
 * 1日ぶんの供給マップから、稼働 hours ぶんの食材獲得数を
 * 按分して切り出す（合計表の「集めた食材」表示専用）。
 * 按分は要員枠のエナジー按分と同じ窓モデル（起きている
 * 時間帯から先に使う）。awakeDetailMap がない場合は24時間の
 * レートで一律に按分する（本隊のシナリオ内訳用）。
 * 獲得数が多い順に並べ、0以下は落とす。スキル食材分も
 * 含む（供給マップの total を使う）。
 */
function collectedIngredientsOf(args: {
	detailMap: Partial<Record<string, PokedayIngredientDailyDetail>>;
	awakeDetailMap?: Partial<Record<string, PokedayIngredientDailyDetail>>;
	hours: number;
	awakeHours: number;
	asleepHours: number;
	/**
	 * 供給マップのどの成分を数えるか（既定は total＝通常おてつ
	 * だい＋スキル食材の合計）。スキル食材だけを切り出す表示用
	 * に、skill 成分などを選べる。
	 */
	pick?: (detail: PokedayIngredientDailyDetail) => number;
}): CollectedIngredient[] {
	const { detailMap, awakeDetailMap, hours, awakeHours, asleepHours } =
		args;
	const pick = args.pick ?? ((detail) => detail.total);
	const dayHours = awakeHours + asleepHours;
	if (hours <= 0 || dayHours <= 0) {
		return [];
	}
	const result: CollectedIngredient[] = [];
	for (const [name, detail] of Object.entries(detailMap)) {
		if (detail === undefined) {
			continue;
		}
		const awakeDetail = awakeDetailMap?.[name];
		const awakeTotal =
			awakeDetail === undefined ? undefined : pick(awakeDetail);
		const count =
			awakeDetailMap === undefined ||
			awakeTotal === undefined ||
			!(awakeHours > 0 && asleepHours > 0)
				? (pick(detail) * hours) / dayHours
				: (awakeTotal * Math.min(hours, awakeHours)) / awakeHours +
					((pick(detail) - awakeTotal) *
						Math.max(0, hours - awakeHours)) /
						asleepHours;
		if (count > 0) {
			result.push({ name: name as IngredientName, count });
		}
	}
	return result.sort((a, b) => b.count - a.count);
}

/**
 * スキル生産の表示用内訳（合計表のスキル欄用）を、供給マップと
 * 稼働時間から切り出す：スキル食材の固定分（食材ごと）、全食材
 * ランダム分の個数、きのみバースト系のスキルきのみ個数
 * （発動1回分の合計個数 × 稼働時間ぶんの発動回数）。
 * 要員枠のメンバー結果に持たせるための共通処理。
 */
function skillProductionOf(args: {
	item: PokemonBoxItem;
	detailMap: Partial<Record<string, PokedayIngredientDailyDetail>>;
	awakeDetailMap?: Partial<Record<string, PokedayIngredientDailyDetail>>;
	hours: number;
	awakeHours: number;
	asleepHours: number;
	/** 稼働時間ぶんのスキル発動回数（期待値）。 */
	activations: number;
	/** バースト内訳の評価に使うおてつだい条件。 */
	parameter: StrengthParameter;
}): {
	skillIngredients: CollectedIngredient[];
	skillRandomCount: number;
	skillBerryCount: number;
	/** 稼働時間ぶんのスキル発動回数（期待値。スキル欄の表示用）。 */
	skillActivations: number;
} {
	const base = {
		detailMap: args.detailMap,
		awakeDetailMap: args.awakeDetailMap,
		hours: args.hours,
		awakeHours: args.awakeHours,
		asleepHours: args.asleepHours,
	};
	const skillIngredients = collectedIngredientsOf({
		...base,
		pick: skillFixedPick,
	});
	const skillRandomCount = collectedIngredientsOf({
		...base,
		pick: (detail) => detail.skillRandom ?? 0,
	}).reduce((sum, entry) => sum + entry.count, 0);
	const breakdown =
		args.hours > 0 && args.activations > 0
			? getBerryBurstBreakdown(args.item, args.parameter)
			: null;
	return {
		skillIngredients,
		skillRandomCount,
		skillBerryCount:
			breakdown === null
				? 0
				: breakdown.totalBerryCount * args.activations,
		skillActivations: args.activations,
	};
}

/**
 * スキル食材の固定分（全食材ランダム分を除く）を数えるセレクタ。
 * detail.skill には食材ゲットS系・ビルドアップの「全20種から
 * 均等にランダム」な分（skillRandom）が含まれるため、食材ごと
 * に出せるのはそれを除いた固定分だけ（ランダム分は個数だけを
 * 別に数える）。
 */
const skillFixedPick = (detail: PokedayIngredientDailyDetail): number =>
	Math.max(0, detail.skill - (detail.skillRandom ?? 0));

export type PotCrewMemberResult = {
	item: PokemonBoxItem;
	/** 1回の発動で増やす鍋容量（上流 getSkillValue）。 */
	amountPerActivation: number;
	/** 必要時間（時間）。クルー全員が同じ T になる。 */
	hours: number;
	/** このメンバーの参考エナジー（きのみ＋スキル、T で按分）。 */
	referenceEnergy: number;
	/** 参考エナジーのうち、きのみ分（合計表用）。 */
	berryEnergy: number;
	/** 参考エナジーのうち、スキル分（合計表用）。 */
	skillEnergy: number;
	/** 稼働時間ぶんに集める食材（合計表の表示専用）。 */
	ingredients: CollectedIngredient[];
	/** スキル食材の固定分（稼働時間ぶん。合計表のスキル欄の表示用）。 */
	skillIngredients: CollectedIngredient[];
	/** スキル食材の全食材ランダム分の個数（合計表のスキル欄の表示用）。 */
	skillRandomCount: number;
	/** スキルできのみを集める個数（きのみバースト系のみ。合計表のスキル欄の表示用）。 */
	skillBerryCount: number;
	/** 稼働時間ぶんのスキル発動回数（期待値。スキル欄の表示用）。 */
	skillActivations: number;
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
	/**
	 * すきま隊の鍋拡張クレジットのうち、必要量に充当した量。
	 * 本隊クレジットと同じく期待値のまま差し引く。
	 */
	fillerCredit: number;
	/** 鍋要員がまかなう必要量（dayRequirement − 両クレジット）。 */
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
	/**
	 * クルー全員の合計稼働時間（人時 = T × 人数）。
	 * 到達不能なとき（hours が null のとき）は null、
	 * 拡張が不要なとき・本隊だけでまかなえるときは 0。
	 */
	totalCrewHours: number | null;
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
	/**
	 * 鍋隊のマジカルフレイム持ちのチャンス発生源（チャンス枠へ
	 * 渡す切り出し）。マジカルフレイムは鍋隊でのみ選択でき、
	 * そのチャンス効果は本隊分と同じ仕組みでチャンス枠の
	 * 積み上げに算入する。鍋隊が実際に働く場合（必要量があり
	 * T が立つ場合）だけ入る。到達不能のときは24時間働く前提。
	 */
	mysticalFireChanceSources: MainTeamChanceSource[];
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
	/**
	 * 食ごとの食材合計（3食1日自動編成用）。渡すと必要拡張量は
	 * 各食の max(0, 合計 − 実効容量) の合計になり、必要発動
	 * 回数はクレジットを不足量の比率で各食へ配って食ごとに
	 * 切り上げた合計になる。同じ合計を mealCount 食ぶん渡すと
	 * 従来の計算と一致する。省略時は従来どおり recipe × mealCount。
	 */
	mealTotals?: readonly number[];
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
	/**
	 * すきま隊の鍋拡張クレジット（すきま隊員が実稼働中に
	 * 発動する鍋拡張の合計量）。本隊分と同じく必要量から
	 * 差し引く。省略時は 0。
	 */
	fillerCredit?: number;
	/**
	 * 連隊（鍋＋チャンス＋回復）の在籍時間の重なりから出した
	 * メンバーごとのおてぼ重み。省略時は鍋隊内の所持者数だけ
	 * で計算する（従来）。calculateSupportCrews が渡す。
	 */
	helpingBonusWeights?: ReadonlyMap<
		PokemonBoxItem,
		HelpingBonusCountWeights
	>;
	/** 要員生産データのキャッシュ（同じおてつだい条件で使い回す）。 */
	memberDataCache?: CrewMemberDataCache;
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
	const mealShortfalls =
		args.mealTotals === undefined
			? Array.from({ length: mealCount }, () => shortfallPerMeal)
			: args.mealTotals.map((total) =>
					Math.max(0, total - effectiveCapacity),
				);
	const dayRequirement = mealShortfalls.reduce(
		(sum, value) => sum + value,
		0,
	);
	// 本隊・すきま隊のクレジットは必要量の範囲でだけ充当する
	// （期待値のまま差し引き、整数発動の切り上げは要員分だけ）。
	const mainTeamCredit = Math.min(
		Math.max(0, args.mainTeamCredit ?? 0),
		dayRequirement,
	);
	const fillerCredit = Math.min(
		Math.max(0, args.fillerCredit ?? 0),
		dayRequirement - mainTeamCredit,
	);
	const crewRequirement = dayRequirement - mainTeamCredit - fillerCredit;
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
		berryEnergy: 0,
		skillEnergy: 0,
		ingredients: [],
		skillIngredients: [],
		skillRandomCount: 0,
		skillBerryCount: 0,
		skillActivations: 0,
	}));
	if (dayRequirement <= 0) {
		return {
			perMealTotal,
			effectiveCapacity,
			shortfallPerMeal,
			dayRequirement,
			mainTeamCredit,
			fillerCredit,
			crewRequirement,
			requiredActivations: 0,
			required: false,
			feasible: true,
			hours: 0,
			totalCrewHours: 0,
			totalActivations: 0,
			remainingShortfall: 0,
			members: emptyMembers,
			totalReferenceEnergy: 0,
			mysticalFireChanceSources: [],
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
			fillerCredit,
			crewRequirement,
			requiredActivations: 0,
			required: true,
			feasible: true,
			hours: 0,
			totalCrewHours: 0,
			totalActivations: 0,
			remainingShortfall: 0,
			members: emptyMembers,
			totalReferenceEnergy: 0,
			mysticalFireChanceSources: [],
		};
	}
	if (eligible.length === 0) {
		return {
			perMealTotal,
			effectiveCapacity,
			shortfallPerMeal,
			dayRequirement,
			mainTeamCredit,
			fillerCredit,
			crewRequirement,
			requiredActivations: 0,
			required: true,
			feasible: false,
			hours: null,
			totalCrewHours: null,
			totalActivations: 0,
			remainingShortfall: crewRequirement,
			members: [],
			totalReferenceEnergy: 0,
			mysticalFireChanceSources: [],
		};
	}
	const { awakeHours, asleepHours } = getAwakeAsleepWindow(helpParameter);
	const dayHours = awakeHours + asleepHours;
	// メンバーごとの発動レート（回/時）とエナジー基礎値。
	// おてつだいボーナスは連隊（鍋＋チャンス＋回復）の在籍
	// 時間の重なりで数える（重みが渡された場合）。渡されない
	// 場合は従来どおり鍋隊内の所持者数だけ（本隊の人数は
	// 持ち込まない）。
	const crewHelpBonusCount = countTeamHelpingBonus(
		eligible.map((entry) => entry.item),
	);
	const memberData = eligible.map((entry) => ({
		...entry,
		...crewMemberProductionData(
			entry.item,
			helpParameter,
			args.helpingBonusWeights?.get(entry.item) ??
				new Map([[crewHelpBonusCount, 1]]),
			args.memberDataCache,
		),
	}));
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
	// クレジットは不足量の比率で各食へ配り、要員がまかなう分を
	// 食ごとに切り上げる（同じ不足が mealCount 食ぶんのときは
	// 従来の「食ごとに割って切り上げ × 食数」と一致する）。
	const requiredActivations = mealShortfalls.reduce((sum, shortfall) => {
		const share =
			dayRequirement > 0
				? (shortfall * crewRequirement) / dayRequirement
				: 0;
		return sum + (share > 0 ? Math.ceil(share / minAmount - 1e-9) : 0);
	}, 0);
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
		const split = splitProratedEnergy(
			data,
			workHours,
			awakeHours,
			asleepHours,
		);
		return {
			item: data.item,
			amountPerActivation: data.amount,
			hours: workHours,
			referenceEnergy,
			berryEnergy: split.berry,
			skillEnergy: split.skill,
			ingredients: collectedIngredientsOf({
				detailMap: data.detailMap,
				awakeDetailMap: data.awakeDetailMap,
				hours: workHours,
				awakeHours,
				asleepHours,
			}),
			...skillProductionOf({
				item: data.item,
				detailMap: data.detailMap,
				awakeDetailMap: data.awakeDetailMap,
				hours: workHours,
				awakeHours,
				asleepHours,
				activations: activationsAt(data, workHours),
				parameter: helpParameter,
			}),
		};
	});
	return {
		perMealTotal,
		effectiveCapacity,
		shortfallPerMeal,
		dayRequirement,
		mainTeamCredit,
		fillerCredit,
		crewRequirement,
		requiredActivations,
		required: true,
		feasible,
		hours,
		totalCrewHours: hours === null ? null : hours * memberData.length,
		totalActivations,
		remainingShortfall: feasible
			? 0
			: Math.max(0, targetExpansion - expansionAtDayEnd),
		members,
		totalReferenceEnergy: members.reduce(
			(sum, member) => sum + member.referenceEnergy,
			0,
		),
		// 鍋隊のマジカルフレイム持ちは、チャンス効果の発生源として
		// 切り出す（稼働区間は鍋隊の T。到達不能なら24時間）。
		// 発動レートは鍋隊の文脈（鍋隊内のおてつだいボーナス
		// 人数）で数えたものを使う。
		mysticalFireChanceSources: memberData.flatMap((data) => {
			if (
				resolveMainSkillName(data.item) !==
				"Cooking Advance S (Mystical Fire)"
			) {
				return [];
			}
			const amount = getTastyChanceAmount(data.item);
			return amount === null
				? []
				: [
						{
							item: data.item,
							amount,
							awakeRate: data.awakeRate,
							asleepRate: data.asleepRate,
							hours: workHours,
						},
					];
		}),
	};
}

/** 料理チャンス系スキル（1回の発動で大成功確率を上げるスキル）。 */
const tastyChanceSkillNames: ReadonlySet<string> = new Set([
	"Tasty Chance S",
	"Cooking Assist S (Bulk Up)",
	"Cooking Advance S (Mystical Fire)",
]);

/**
 * そのポケモンが1回の発動で上げる大成功確率（%ポイント）。
 * 対象スキルを持たないポケモンは null。チャンスの発生源
 * （本隊メンバー・鍋隊のマジカルフレイム持ち・チャンス要員）
 * 共通の「1回あたりの量」で、マジカルフレイムも含む。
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

/**
 * そのポケモンが料理チャンス要員として1回の発動で上げる
 * 大成功確率（%ポイント）。マジカルフレイムは鍋隊でのみ
 * 選択できるため、チャンス要員としては対象外（null）。
 * 既にチャンス要員の枠にマジカルフレイムが保存されている
 * 場合は、この関数で落ちて計算から除外される（保存データ
 * 自体は書き換えない。UI では対象外として表示する）。
 * マジカルフレイムのチャンス効果は、鍋隊に置かれた場合に
 * 鍋隊の発生源としてチャンス枠へ反映される。
 */
export function getChanceCrewAmount(item: PokemonBoxItem): number | null {
	if (
		resolveMainSkillName(item) === "Cooking Advance S (Mystical Fire)"
	) {
		return null;
	}
	return getTastyChanceAmount(item);
}

/** 料理チャンス要員の候補になるポケモンかどうか。 */
export function isChanceCrewCandidate(item: PokemonBoxItem): boolean {
	return getChanceCrewAmount(item) !== null;
}

export type ChanceCrewMemberResult = {
	item: PokemonBoxItem;
	/** 1回の発動で上げる大成功確率（%ポイント）。 */
	chancePerActivation: number;
	/** 必要時間（時間）。クルー全員が同じ T になる。 */
	hours: number;
	/** このメンバーの参考エナジー（きのみ＋スキル、T で按分）。 */
	referenceEnergy: number;
	/** 参考エナジーのうち、きのみ分（合計表用）。 */
	berryEnergy: number;
	/** 参考エナジーのうち、スキル分（合計表用）。 */
	skillEnergy: number;
	/** T 時点でのこのメンバーの推定発動回数（期待値）。 */
	activations: number;
	/** 稼働時間ぶんに集める食材（合計表の表示専用）。 */
	ingredients: CollectedIngredient[];
	/** スキル食材の固定分（稼働時間ぶん。合計表のスキル欄の表示用）。 */
	skillIngredients: CollectedIngredient[];
	/** スキル食材の全食材ランダム分の個数（合計表のスキル欄の表示用）。 */
	skillRandomCount: number;
	/** スキルできのみを集める個数（きのみバースト系のみ。合計表のスキル欄の表示用）。 */
	skillBerryCount: number;
	/** 稼働時間ぶんのスキル発動回数（期待値。スキル欄の表示用）。 */
	skillActivations: number;
};

/** 本隊のチャンス持ち1匹分の内訳（本隊のチャンスの表示用）。 */
export type ChanceMainTeamMemberResult = {
	item: PokemonBoxItem;
	/** 1回の発動で上げる大成功確率（%ポイント）。 */
	chancePerActivation: number;
	/** 割り当てられた稼働時間（時間）。 */
	hours: number;
	/** 割り当て時間中の推定発動回数（期待値）。 */
	activations: number;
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
	 * 本隊＋鍋隊＋要員を合わせた蓄積から出す。
	 */
	carryoverBonus: number;
	/**
	 * 本隊＋鍋隊＋要員がいる場合の大成功エナジーの期待値
	 * （1日・3食分）。本隊・鍋隊にチャンス持ちがいない場合は、
	 * 従来の「要員がいる場合」の期待値と一致する。
	 */
	expectedGainWithCrew: number;
	/**
	 * 本隊のチャンスだけがある場合（要員なし）の大成功エナジーの
	 * 期待値（1日・3食分）。本隊にチャンス持ちがいない場合は
	 * expectedGainWithout と一致する。
	 */
	expectedGainWithMainTeam: number;
	/** クルーがいない場合の大成功エナジーの期待値（= 3 × 10% × 最終エナジー）。 */
	expectedGainWithout: number;
	/**
	 * 本隊のチャンスによる増加期待値
	 * （expectedGainWithMainTeam − expectedGainWithout）。
	 * チャンス枠の増加期待値やレシピ系のエナジーには混ぜず、
	 * 本隊の参考エナジー側に加算する独立した値。
	 */
	mainChanceGain: number;
	/** 本隊のチャンス持ちの推定発動回数合計（割り当て時間内・期待値）。 */
	mainTeamActivations: number;
	/**
	 * 本隊だけで1日を通して積み上がる確率の合計（%ポイント、
	 * 上限の切り捨て前）。割り当て時間中の発動回数 × 1回あたり
	 * の確率上昇の合計。
	 */
	mainTeamAccrual: number;
	/**
	 * 本隊だけで食事ごとに積み上がっている確率（%ポイント、
	 * CHANCE_MEAL_HOURS と同じ並び）。定常状態の開始ボーナス
	 * （夕食後の持ち越し）込みの累積で、大成功によるリセットは
	 * 含まない（積み上がりの見込みを示す表示用）。
	 */
	mainTeamAccrualAtMeals: number[];
	/** 本隊のチャンス持ちごとの内訳。 */
	mainTeamMembers: ChanceMainTeamMemberResult[];
	/**
	 * 本隊＋鍋隊のチャンスがある場合の大成功エナジーの期待値
	 * （1日・3食分）。鍋隊にマジカルフレイム持ちがいない場合は
	 * expectedGainWithMainTeam と一致する。
	 */
	expectedGainWithMainAndPot: number;
	/**
	 * 鍋隊のマジカルフレイムによる増加期待値
	 * （expectedGainWithMainAndPot − expectedGainWithMainTeam）。
	 * チャンス要員の稼働効率には混ぜない（本隊分と同じ扱い）。
	 */
	potChanceGain: number;
	/** 鍋隊のマジカルフレイム持ちの推定発動回数合計（鍋隊の稼働時間内・期待値）。 */
	potTeamActivations: number;
	/**
	 * 鍋隊だけで1日を通して積み上がる確率の合計（%ポイント、
	 * 上限の切り捨て前）。鍋隊の稼働時間中の発動回数 × 1回
	 * あたりの確率上昇の合計。
	 */
	potTeamAccrual: number;
	/**
	 * 鍋隊だけで食事ごとに積み上がっている確率（%ポイント、
	 * CHANCE_MEAL_HOURS と同じ並び）。鍋隊だけの定常状態の
	 * 開始ボーナス込みの累積で、大成功によるリセットは含まない
	 * （本隊分の表示と同じ定義）。
	 */
	potTeamAccrualAtMeals: number[];
	/** 鍋隊のマジカルフレイム持ちごとの内訳。 */
	potTeamMembers: ChanceMainTeamMemberResult[];
	/** 本隊＋鍋隊＋夜間隊のチャンスがある場合の期待値。 */
	expectedGainWithMainPotAndNight: number;
	/**
	 * 夜間隊のチャンスによる増加期待値
	 * （expectedGainWithMainPotAndNight − expectedGainWithMainAndPot）。
	 * 夜間発動は夕食後の寝ている時間帯に積み上がり、翌朝の
	 * 開始ボーナスとして効く。
	 */
	nightChanceGain: number;
	/** 夜間隊のチャンス持ちの推定発動回数合計（寝時間内・期待値）。 */
	nightTeamActivations: number;
	/** 夜間隊だけで積み上がる確率の合計（%ポイント）。 */
	nightTeamAccrual: number;
	/** 夜間隊だけで食事ごとに積み上がっている確率（開始ボーナス込み）。 */
	nightTeamAccrualAtMeals: number[];
	/** 夜間隊のチャンス持ちごとの内訳。 */
	nightTeamMembers: ChanceMainTeamMemberResult[];
	/**
	 * 要員の限界貢献としての増加期待値
	 * （expectedGainWithCrew − expectedGainWithMainPotAndNight）。
	 * 本隊・鍋隊にチャンス持ちがいない場合は「要員あり − base」
	 * と一致する（従来の増加期待値そのもの）。
	 */
	incrementalGain: number;
	/** クルー全員の合計稼働時間（T × 人数）。 */
	totalCrewHours: number;
	/**
	 * 稼働効率：要員の限界貢献 ÷（合計稼働時間 ÷ 24）。
	 * 稼働時間が 0 のとき null。
	 */
	gainPerWorkDay: number | null;
	/** メンバーごとの結果（クルーの並び順）。 */
	members: ChanceCrewMemberResult[];
	/** クルー合計の参考エナジー（きのみ＋スキル、T で按分）。 */
	totalReferenceEnergy: number;
	/**
	 * 本隊＋鍋隊＋夜間隊の発生源（帰属順でチャンス隊より前）。
	 * すきま隊のチャンスを夜間隊とチャンス隊の間に差し込む
	 * 合計表側の再計算に使う。
	 */
	baseChanceSources: MainTeamChanceSource[];
	/** チャンス隊自身の発生源（稼働区間 [0, T]）。 */
	crewChanceSources: MainTeamChanceSource[];
	/** 食ごとの最終エナジー（朝・昼・夕）。合計表側の再計算用。 */
	mealFinalEnergies: number[];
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
 * 蓄積関数 B(t) を渡して3食の経路をすべて数え、大成功
 * エナジーの期待値と持ち越し B0 を返す決定論的な計算。
 * 持ち越しは「1日の終わりの蓄積 − 夕食時点の蓄積」
 * （蓄積は各発動源の稼働時間で止まるため、夕食より後に
 * 増えた分だけが残る。夕食までに止まる源だけなら 0）。
 * calculateChanceCrewResult と、自動編成のチャンス隊の
 * 評価（selectRecipeCrews）で共有する。
 */
function enumerateChanceGain(args: {
	accrualAt: (t: number) => number;
	/** 1食分の最終エナジー。配列のときは食ごと（3食1日自動編成用）。 */
	finalEnergy: number | readonly number[];
	dayHours: number;
}): { gain: number; carryover: number } {
	const { accrualAt, dayHours } = args;
	const mealFinalEnergies: readonly number[] =
		typeof args.finalEnergy === "number"
			? CHANCE_MEAL_HOURS.map(() => args.finalEnergy as number)
			: args.finalEnergy;
	const dinnerHour = CHANCE_MEAL_HOURS[CHANCE_MEAL_HOURS.length - 1]!;
	const carryover = Math.max(
		0,
		accrualAt(dayHours) - accrualAt(dinnerHour),
	);
	let states = new Map<number, number>([
		[
			Math.min(
				carryover + accrualAt(CHANCE_MEAL_HOURS[0]!),
				GREAT_SUCCESS_BONUS_CAP,
			),
			1,
		],
	]);
	let gain = 0;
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
			gain +=
				probability *
				successRate *
				(mealFinalEnergies[mealIndex] ?? 0) *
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
	return { gain, carryover };
}

/**
 * チャンス発生源（本隊・鍋隊）の蓄積 B(t)：各源は自分の
 * 稼働時間 [0, hours] の間だけ、時間帯ごとのレートで発動する。
 * calculateChanceCrewResult 内の mainActivationsAt と同じ式。
 */
function chanceSourcesAccrualAt(
	sources: readonly MainTeamChanceSource[],
	t: number,
	awakeHours: number,
	asleepHours: number,
): number {
	return sources.reduce((sum, source) => {
		const stopped = Math.min(t, source.hours);
		return (
			sum +
			source.amount *
				(source.awakeRate * Math.min(stopped, awakeHours) +
					source.asleepRate * Math.max(0, stopped - awakeHours))
		);
	}, 0);
}

/**
 * クルー全員が [0, T] を一緒に働くモデルで、区分線形の
 * 累積量（起きている時間帯→寝ている時間帯）が目標に届く
 * 時間 T を解く（0.01時間精度で切り上げ）。鍋・チャンス・
 * 回復の各要員の解き方と同じ式。24時間でも届かなければ null。
 */
function solveCrewWindowHours(args: {
	target: number;
	atAwakeEnd: number;
	atDayEnd: number;
	awakeHours: number;
	asleepHours: number;
	dayHours: number;
}): number | null {
	const { target, atAwakeEnd, atDayEnd, awakeHours, asleepHours, dayHours } =
		args;
	if (target <= atAwakeEnd) {
		const slope = awakeHours > 0 ? atAwakeEnd / awakeHours : 0;
		const exact = slope > 0 ? target / slope : 0;
		return Math.ceil((exact - 1e-9) * 100) / 100;
	}
	if (target <= atDayEnd) {
		const slope =
			asleepHours > 0 ? (atDayEnd - atAwakeEnd) / asleepHours : 0;
		const exact =
			slope > 0
				? awakeHours + (target - atAwakeEnd) / slope
				: dayHours;
		return Math.ceil((exact - 1e-9) * 100) / 100;
	}
	return null;
}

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
 *   推定発動回数）。クルーの発動は稼働時間 [0, T] の間だけ
 *   起こる。食事は 2・8・14 時間目（朝・昼・晩）。夕食
 *   （14時間目）より後に発動した分は翌朝の開始ボーナスとして
 *   持ち越す（毎日同じ運用の定常状態として、今日の開始
 *   ボーナス B0 = B(1日の終わり) − B(14) とする）。
 * - 本隊メンバーのチャンス発動も B(t) に含める（本隊の鍋拡張
 *   クレジットと同じ考え方）。本隊のチャンス持ちは、割り当て
 *   られた稼働時間 [0, 割り当て時間] の間だけ、そのメンバーの
 *   発動レート（本隊の文脈で数えた時間帯ごとのレート）で
 *   発動する。食事区間ごとの積み上げにも、夕食後の翌朝
 *   持ち越し B0 にも本隊分が入る。
 * - 鍋隊のマジカルフレイム持ちのチャンス発動も、本隊分と
 *   まったく同じ仕組みで B(t) に含める。マジカルフレイムは
 *   鍋隊でのみ選択できるスキルで、鍋隊の稼働区間 [0, T_pot]
 *   の間だけ、鍋隊の文脈のレートで発動する。チャンス要員
 *   としては選択できない（対象は料理チャンスSとビルド
 *   アップのみ。保存済みのマジカルフレイムは計算から除外
 *   される）。
 * - 期待値は3食ぶんの経路をすべて数える決定論的な計算：
 *   状態は「現在の蓄積ボーナス」で、大成功したら 0 に戻り、
 *   失敗したら次の食事までに増えた分がさらに積み上がる。
 *   蓄積は +70% で頭打ちにする（ゲーム内で上限を超えた分は
 *   切り捨てられる）。各食事の成功確率は min(10 + 蓄積, 80)%、
 *   成功時の増加は 最終エナジー ×（2 − 1）。
 * - 期待値は5状態で整理する：
 *   base（素の10%フラット = 3 × 10% × 最終エナジー）、
 *   mainOnly（本隊のチャンスだけがある場合）、
 *   mainAndPot（本隊＋鍋隊）、mainPotAndNight
 *   （本隊＋鍋隊＋夜間隊）、mainPlusCrew（全発生源＋要員）。
 *   夜間隊の発動は夕食後の寝ている時間帯に置くため、
 *   定常状態では翌朝の開始ボーナスとして朝食前に積み上がる。
 *   「本隊のチャンスによる増加期待値」（mainOnly − base）は
 *   mainChanceGain として独立に切り出し、チャンス枠の
 *   増加期待値やレシピ系のエナジーには混ぜない。置き場は
 *   本隊の参考エナジー側（表示側で本隊の参考エナジー合計に
 *   加算し、「うち料理チャンス」として内訳を示す。参考
 *   エナジーは従来どおり見出しの効率には入らない）。
 *   「鍋隊のマジカルフレイムによる増加期待値」
 *   （mainAndPot − mainOnly）は potChanceGain として切り出す。
 *   要員の増加期待値と稼働効率は要員の限界貢献
 *   （mainPlusCrew − mainPotAndNight）で出す（本隊・鍋隊・夜間隊の分まで
 *   要員の効率に混ぜない）。本隊・鍋隊にチャンス持ちが
 *   いない場合は mainAndPot = base となり、従来の
 *   「要員あり − 要員なし」と完全に一致する。素の大成功に
 *   よるリセットも各状態の経路計算に含まれている。
 * - 稼働効率 = 要員の限界貢献 ÷（クルー全員の合計稼働時間
 *   ÷ 24）。メインの稼働効率（エナジー ÷ 稼働日数）と
 *   同じ物差し。
 * - 参考エナジーは鍋要員と同じ按分。要員のおてつだい条件は
 *   独立した参考枠組みとしておてつだいボーナス0で計算する。
 * - ビルドアップの食材分はこの枠組みでは数えない
 *   （チャンス分だけを見る）。マジカルフレイムの鍋拡張分は
 *   鍋枠の領分で、ここでは鍋隊に置かれた場合のチャンス分
 *   だけを発生源として数える。
 *
 * 参考値の枠組み（ユーザーの決定）:
 * - 効率式・合計稼働日数・メイン編成の食材供給・チーム文脈
 *   ボーナス・鍋要員の計算には一切入れない。
 */
export function calculateChanceCrewResult(args: {
	/** レシピの最終エナジー（1食分）。 */
	finalEnergy: number;
	/**
	 * 食ごとの最終エナジー（3食1日自動編成用、朝・昼・夕の順）。
	 * 渡すと大成功の期待値は食ごとのエナジーで場合分けして
	 * 計算する（前の料理で大成功したかどうかで蓄積がリセット
	 * される経路列挙そのものは従来と同じ）。省略時は
	 * finalEnergy × 3食の従来計算と一致する。
	 */
	mealFinalEnergies?: readonly number[];
	/** 料理チャンス要員（最大2匹。対象外のポケモンはここで落とす）。 */
	crew: PokemonBoxItem[];
	/** 1日の目標発動回数（合計）。 */
	targetActivations: number;
	helpParameter: StrengthParameter;
	/**
	 * 本隊のチャンス持ちの切り出し（calculateBoxRecipeResult の
	 * mainTeamChanceSources）。省略時・空のときは本隊のチャンス
	 * なしとして従来どおり計算する。
	 */
	mainTeamChance?: readonly MainTeamChanceSource[];
	/**
	 * 鍋隊のマジカルフレイム持ちの切り出し（calculatePotCrewResult
	 * の mysticalFireChanceSources）。本隊分と同じ仕組みで
	 * 積み上げに算入し、増加期待値は potChanceGain として
	 * 本隊分と分けて切り出す。省略時・空のときは鍋隊分なし。
	 */
	potTeamChance?: readonly MainTeamChanceSource[];
	/**
	 * 夜間隊のチャンス持ちの切り出し
	 * （calculateNightChanceSources）。発動は夕食後の寝ている
	 * 時間帯に置き、翌朝の開始ボーナスとして積み上げる。
	 * チャンス要員の目標・稼働時間の決め方は変えない。
	 */
	nightTeamChance?: readonly MainTeamChanceSource[];
	/**
	 * 連隊（鍋＋チャンス＋回復）の在籍時間の重なりから出した
	 * メンバーごとのおてぼ重み。省略時はチャンス隊内の
	 * 所持者数だけで計算する（従来）。
	 */
	helpingBonusWeights?: ReadonlyMap<
		PokemonBoxItem,
		HelpingBonusCountWeights
	>;
	/** 要員生産データのキャッシュ（同じおてつだい条件で使い回す）。 */
	memberDataCache?: CrewMemberDataCache;
}): ChanceCrewResult {
	const { finalEnergy, crew, helpParameter } = args;
	const target = clampChanceTargetActivations(args.targetActivations);
	const mealFinalEnergies: readonly number[] =
		args.mealFinalEnergies ??
		CHANCE_MEAL_HOURS.map(() => finalEnergy);
	const expectedGainWithout =
		(GREAT_SUCCESS_BASE_RATE / 100) *
		mealFinalEnergies.reduce((sum, value) => sum + value, 0);
	const { awakeHours, asleepHours } = getAwakeAsleepWindow(helpParameter);
	const dayHours = awakeHours + asleepHours;
	// 本隊のチャンス持ち：発動は割り当て時間 [0, hours] の間だけ、
	// 時間帯ごとのレートで分布する（鍋クレジットと同じ前提）。
	const mainSources = (args.mainTeamChance ?? []).filter(
		(source) => source.amount > 0,
	);
	const mainActivationsAt = (
		source: MainTeamChanceSource,
		t: number,
	): number => {
		const stopped = Math.min(t, source.hours);
		return (
			source.awakeRate * Math.min(stopped, awakeHours) +
			source.asleepRate * Math.max(0, stopped - awakeHours)
		);
	};
	const mainAccrualAt = (t: number): number =>
		mainSources.reduce(
			(sum, source) => sum + source.amount * mainActivationsAt(source, t),
			0,
		);
	const mainTeamMembers: ChanceMainTeamMemberResult[] = mainSources.map(
		(source) => ({
			item: source.item,
			chancePerActivation: source.amount,
			hours: source.hours,
			activations: mainActivationsAt(source, dayHours),
		}),
	);
	const mainTeamActivations = mainTeamMembers.reduce(
		(sum, member) => sum + member.activations,
		0,
	);
	/**
	 * 蓄積関数 B(t) を渡して3食の経路をすべて数え、大成功
	 * エナジーの期待値と持ち越し B0 を返す決定論的な計算
	 * （本体は enumerateChanceGain。自動編成のチャンス隊の
	 * 評価でも同じ関数を使う）。
	 */
	const enumerateGain = (
		accrualAt: (t: number) => number,
	): { gain: number; carryover: number } =>
		enumerateChanceGain({
			accrualAt,
			finalEnergy: mealFinalEnergies,
			dayHours,
		});
	// mainOnly：本隊のチャンスだけがある場合。本隊にチャンス持ちが
	// いない場合は base と完全一致させる（数え上げを通さない）。
	const mainOnly =
		mainSources.length === 0
			? { gain: expectedGainWithout, carryover: 0 }
			: enumerateGain(mainAccrualAt);
	const expectedGainWithMainTeam = mainOnly.gain;
	const mainChanceGain = expectedGainWithMainTeam - expectedGainWithout;
	// 本隊だけで積み上がる量（表示用）：1日を通した合計と、
	// 開始ボーナス込みの食事ごとの累積。
	const mainTeamAccrual = mainAccrualAt(dayHours);
	const mainTeamAccrualAtMeals = CHANCE_MEAL_HOURS.map(
		(hour) => mainOnly.carryover + mainAccrualAt(hour),
	);
	// 鍋隊のマジカルフレイム持ち：発動は鍋隊の稼働区間
	// [0, T_pot] の間だけ、鍋隊の文脈のレートで分布する
	// （本隊の発生源とまったく同じ扱い）。
	const potSources = (args.potTeamChance ?? []).filter(
		(source) => source.amount > 0,
	);
	const potAccrualAt = (t: number): number =>
		potSources.reduce(
			(sum, source) => sum + source.amount * mainActivationsAt(source, t),
			0,
		);
	const potTeamMembers: ChanceMainTeamMemberResult[] = potSources.map(
		(source) => ({
			item: source.item,
			chancePerActivation: source.amount,
			hours: source.hours,
			activations: mainActivationsAt(source, dayHours),
		}),
	);
	const potTeamActivations = potTeamMembers.reduce(
		(sum, member) => sum + member.activations,
		0,
	);
	// 鍋隊だけの状態（表示用の持ち越し・食事ごとの累積に使う）。
	const potOnly =
		potSources.length === 0
			? { gain: expectedGainWithout, carryover: 0 }
			: enumerateGain(potAccrualAt);
	// 本隊＋鍋隊の状態。どちらも発生源がない場合は base と
	// 完全一致させる（数え上げを通さない）。
	const mainAndPot =
		mainSources.length === 0 && potSources.length === 0
			? { gain: expectedGainWithout, carryover: 0 }
			: enumerateGain((t) => mainAccrualAt(t) + potAccrualAt(t));
	const expectedGainWithMainAndPot = mainAndPot.gain;
	const potChanceGain = expectedGainWithMainAndPot - expectedGainWithMainTeam;
	// 鍋隊だけで積み上がる量（表示用。本隊分と同じ定義）。
	const potTeamAccrual = potAccrualAt(dayHours);
	const potTeamAccrualAtMeals = CHANCE_MEAL_HOURS.map(
		(hour) => potOnly.carryover + potAccrualAt(hour),
	);
	// 夜間隊のチャンス持ち：発動レートは寝ている時間帯だけに
	// 置かれているため、夕食後の蓄積が持ち越しとして翌朝の
	// 開始ボーナスになる。帰属順は本隊→鍋隊→夜間隊→要員で、
	// 夜間分は本隊・鍋隊の帰属を変えず、要員の目標・稼働も変えない。
	const nightSources = (args.nightTeamChance ?? []).filter(
		(source) => source.amount > 0,
	);
	const nightAccrualAt = (t: number): number =>
		nightSources.reduce(
			(sum, source) => sum + source.amount * mainActivationsAt(source, t),
			0,
		);
	const nightTeamMembers: ChanceMainTeamMemberResult[] = nightSources.map(
		(source) => ({
			item: source.item,
			chancePerActivation: source.amount,
			hours: source.displayHours ?? source.hours,
			activations: mainActivationsAt(source, dayHours),
		}),
	);
	const nightTeamActivations = nightTeamMembers.reduce(
		(sum, member) => sum + member.activations,
		0,
	);
	const nightOnly =
		nightSources.length === 0
			? { gain: expectedGainWithout, carryover: 0 }
			: enumerateGain(nightAccrualAt);
	const mainPotAndNight =
		mainSources.length === 0 &&
		potSources.length === 0 &&
		nightSources.length === 0
			? { gain: expectedGainWithout, carryover: 0 }
			: enumerateGain(
					(t) => mainAccrualAt(t) + potAccrualAt(t) + nightAccrualAt(t),
				);
	const expectedGainWithMainPotAndNight = mainPotAndNight.gain;
	const nightChanceGain =
		expectedGainWithMainPotAndNight - expectedGainWithMainAndPot;
	const nightTeamAccrual = nightAccrualAt(dayHours);
	const nightTeamAccrualAtMeals = CHANCE_MEAL_HOURS.map(
		(hour) => nightOnly.carryover + nightAccrualAt(hour),
	);
	// すきま隊のチャンスを差し込む合計表側の再計算用に、
	// チャンス隊より前の発生源をまとめて保持する。
	const baseChanceSources: MainTeamChanceSource[] = [
		...mainSources,
		...potSources,
		...nightSources,
	];
	// 対象スキルのポケモンだけをクルーとして扱う。
	// マジカルフレイムはチャンス要員としては対象外（鍋隊でのみ
	// 選択可）。保存済みのマジカルフレイムもここで落ちる。
	const eligible = crew
		.map((item) => ({ item, amount: getChanceCrewAmount(item) }))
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
			carryoverBonus: mainPotAndNight.carryover,
			expectedGainWithCrew: expectedGainWithMainPotAndNight,
			expectedGainWithMainTeam,
			expectedGainWithout,
			mainChanceGain,
			mainTeamActivations,
			mainTeamAccrual,
			mainTeamAccrualAtMeals,
			mainTeamMembers,
			expectedGainWithMainAndPot,
			potChanceGain,
			potTeamActivations,
			potTeamAccrual,
			potTeamAccrualAtMeals,
			potTeamMembers,
			expectedGainWithMainPotAndNight,
			nightChanceGain,
			nightTeamActivations,
			nightTeamAccrual,
			nightTeamAccrualAtMeals,
			nightTeamMembers,
			incrementalGain: 0,
			totalCrewHours: 0,
			gainPerWorkDay: null,
			members: [],
			totalReferenceEnergy: 0,
			baseChanceSources,
			crewChanceSources: [],
			mealFinalEnergies: [...mealFinalEnergies],
		};
	}
	// メンバーごとの発動レート（回/時）とエナジー基礎値。
	// おてつだいボーナスは連隊（鍋＋チャンス＋回復）の在籍
	// 時間の重なりで数える（重みが渡された場合）。渡されない
	// 場合は従来どおりチャンス隊内の所持者数だけ。
	const crewHelpBonusCount = countTeamHelpingBonus(
		eligible.map((entry) => entry.item),
	);
	const memberData = eligible.map((entry) => ({
		...entry,
		...crewMemberProductionData(
			entry.item,
			helpParameter,
			args.helpingBonusWeights?.get(entry.item) ??
				new Map([[crewHelpBonusCount, 1]]),
			args.memberDataCache,
		),
	}));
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
	// クルーの蓄積 B_crew(t)：発動は [0, T] の間だけなので、t は T で止める。
	const crewAccrualAt = (t: number): number => {
		const stopped = Math.min(t, hours);
		return memberData.reduce(
			(sum, data) => sum + data.amount * activationsAt(data, stopped),
			0,
		);
	};
	// mainPlusCrew：本隊・鍋隊・夜間隊・要員の蓄積を合わせた B(t) で
	// 数え上げる。
	const mainPlusCrew = enumerateGain(
		(t) =>
			crewAccrualAt(t) +
			mainAccrualAt(t) +
			potAccrualAt(t) +
			nightAccrualAt(t),
	);
	const expectedGainWithCrew = mainPlusCrew.gain;
	const carryoverBonus = mainPlusCrew.carryover;
	const members: ChanceCrewMemberResult[] = memberData.map((data) => {
		const awakeUsed = Math.min(hours, awakeHours);
		const asleepUsed = Math.max(0, hours - awakeHours);
		const referenceEnergy =
			(awakeHours > 0 ? (data.awakeEnergy * awakeUsed) / awakeHours : 0) +
			(asleepHours > 0
				? (data.asleepEnergy * asleepUsed) / asleepHours
				: 0);
		const split = splitProratedEnergy(
			data,
			hours,
			awakeHours,
			asleepHours,
		);
		return {
			item: data.item,
			chancePerActivation: data.amount,
			hours,
			referenceEnergy,
			berryEnergy: split.berry,
			skillEnergy: split.skill,
			activations: activationsAt(data, hours),
			ingredients: collectedIngredientsOf({
				detailMap: data.detailMap,
				awakeDetailMap: data.awakeDetailMap,
				hours,
				awakeHours,
				asleepHours,
			}),
			...skillProductionOf({
				item: data.item,
				detailMap: data.detailMap,
				awakeDetailMap: data.awakeDetailMap,
				hours,
				awakeHours,
				asleepHours,
				activations: activationsAt(data, hours),
				parameter: helpParameter,
			}),
		};
	});
	const totalCrewHours = hours * members.length;
	// 要員の増加期待値は限界貢献（全発生源＋要員 − 本隊・鍋隊・夜間隊）。
	// 本隊・鍋隊にチャンス持ちがいない場合は従来どおり
	// （要員あり − base）になる。本隊分・鍋隊分は要員の
	// 稼働効率の分子に入らない。
	const incrementalGain =
		expectedGainWithCrew - expectedGainWithMainPotAndNight;
	return {
		targetActivations: target,
		targetReached,
		hours,
		totalActivations,
		carryoverBonus,
		expectedGainWithCrew,
		expectedGainWithMainTeam,
		expectedGainWithout,
		mainChanceGain,
		mainTeamActivations,
		mainTeamAccrual,
		mainTeamAccrualAtMeals,
		mainTeamMembers,
		expectedGainWithMainAndPot,
		potChanceGain,
		potTeamActivations,
		potTeamAccrual,
		potTeamAccrualAtMeals,
		potTeamMembers,
		expectedGainWithMainPotAndNight,
		nightChanceGain,
		nightTeamActivations,
		nightTeamAccrual,
		nightTeamAccrualAtMeals,
		nightTeamMembers,
		incrementalGain,
		totalCrewHours,
		gainPerWorkDay:
			totalCrewHours > 0 ? incrementalGain / (totalCrewHours / 24) : null,
		members,
		totalReferenceEnergy: members.reduce(
			(sum, member) => sum + member.referenceEnergy,
			0,
		),
		baseChanceSources,
		crewChanceSources: memberData.map((data) => ({
			item: data.item,
			amount: data.amount,
			awakeRate: data.awakeRate,
			asleepRate: data.asleepRate,
			hours,
		})),
		mealFinalEnergies: [...mealFinalEnergies],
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

export type VigorRecoveryInfo = {
	/** 1回の発動で回復する元気（対象1匹あたり）。 */
	amount: number;
	scope: VigorRecoveryScope;
	/**
	 * きのみジュースの期待回復ポイント（1発動あたり）。
	 * ツボツボの「きのみジュース」だけが持ち、全体回復分とは
	 * 別に単体向けの回復として総量に加える。
	 */
	juicePoints?: number;
};

/** ベリージュース1個が回復する元気（アイテムの仕様）。 */
const BERRY_JUICE_RECOVERY = 20;

/**
 * そのポケモンの「他者を回復できる元気回復スキル」の情報。
 * 対象スキルを持たないポケモンは null。
 * 回復量は上流の表どおり：
 * - げんきエールS・ヒールパルス・ほっぺすりすり・げんきオールS・
 *   ベリージュース・みかづきのいのり・つきのひかりは
 *   getSkillValue（ヒールパルスの getSkillSubValue は付与
 *   おてつだい回数で、元気分ではないので使わない。
 *   ベリージュースの本体の元気分は getSkillValue（げんき
 *   オールSと同表）で、それとは別に、発動ごとに確率
 *   berryJuiceRate（上流の定数・0.185）でベリージュースを
 *   1個得る分を、期待値として juicePoints に持つ
 *   （1個 = 元気20回復・単体向け）。ジュースは本来ストック
 *   して任意のタイミングで1匹に使うアイテムだが、この
 *   枠組みの総量モデルでは期待値で数え、ストックの上限は
 *   モデル化しない）。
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
		case "Energy for Everyone S (Berry Juice)": {
			const info = value("all");
			return info === null
				? null
				: {
						...info,
						juicePoints: berryJuiceRate * BERRY_JUICE_RECOVERY,
					};
		}
		case "Energy for Everyone S":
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

/**
 * そのポケモンが回復要員として1回の発動で回復する元気の情報。
 * マイナス（料理パワーアップS（マイナス））は鍋隊でのみ
 * 選択できるため、回復要員としては対象外（null）。既に回復
 * 要員の枠にマイナスが保存されている場合は、この関数で落ちて
 * 計算から除外される（保存データ自体は書き換えない。UI では
 * 対象外として表示する）。マイナスの回復効果は、鍋隊に置かれた
 * 場合に鍋隊の回復クレジットとして元気維持枠へ反映される
 * （マジカルフレイムが鍋隊でのみ選択可でチャンス分を計上する
 * 方式と同じ）。同じ個体を鍋隊と回復隊の両方に置いて、互いの
 * 稼働を根拠に両枠を無料化する形を塞ぐための制限。
 */
function getVigorCrewRecoveryInfo(
	item: PokemonBoxItem,
): VigorRecoveryInfo | null {
	if (resolveMainSkillName(item) === "Cooking Power-Up S (Minus)") {
		return null;
	}
	return getVigorRecoveryInfo(item);
}

/** 回復要員の候補になるポケモンかどうか（マイナスを除く、他者を回復できるスキル持ち）。 */
export function isVigorCrewCandidate(item: PokemonBoxItem): boolean {
	return getVigorCrewRecoveryInfo(item) !== null;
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
 * - きのみジュースの期待分（juicePoints）がある場合は、上記に
 *   そのまま加える（単体向けだが、総量モデルではポイントの
 *   合計として数える。本隊の回復量 M でも回復要員の1発動
 *   あたりでも同じく加わる）。
 */
function vigorPointsPerActivation(
	info: VigorRecoveryInfo,
	teamSize: number,
	role: "member" | "crew",
): number {
	const juice = info.juicePoints ?? 0;
	switch (info.scope) {
		case "single":
			return info.amount + juice;
		case "all":
			return info.amount * teamSize + juice;
		case "moonlight":
			return info.amount * (role === "member" ? 1.5 : 0.5) + juice;
	}
}

/**
 * げんきチャージS（自分だけを回復するスキル）の1回あたり回復量。
 * 対象外は null。本隊メンバーの場合、その回復は必要回復量の
 * 総量から相殺する（チームのプールには入れない＝他人は
 * 回復できないが、枠全体の維持に必要な量はその分だけ減る）。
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
	/** 起床直後の元気（自然な元気曲線）。 */
	morningVigor: number;
	/** 起きている時間帯の元気の最低値（自然な元気曲線）。 */
	minAwakeVigor: number;
	/** 1日の元気低下量（朝 − 最低値）。 */
	decline: number;
	/**
	 * 自分自身への回復量（げんきチャージS。必要回復量の総量から
	 * 相殺する分）。95維持の割り当て稼働日数で按分した量
	 * （稼働1日以上で全量、0日で0）。
	 */
	selfRecovery: number;
	/** 自己回復の24時間ぶん全量（按分前。3食版の按分の材料）。 */
	selfRecoveryPerDay: number;
	/**
	 * チームへの回復量（維持ありシナリオの発動回数 × ポイント）。
	 * 95維持の割り当て稼働日数で按分した量。
	 */
	recoveryOutput: number;
	/** チームへの回復量の24時間ぶん全量（按分前）。 */
	recoveryOutputPerDay: number;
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
	/** 参考エナジーのうち、きのみ分（合計表用）。 */
	berryEnergy: number;
	/** 参考エナジーのうち、スキル分（合計表用）。 */
	skillEnergy: number;
	/** 稼働時間ぶんに集める食材（合計表の表示専用）。 */
	ingredients: CollectedIngredient[];
	/** スキル食材の固定分（稼働時間ぶん。合計表のスキル欄の表示用）。 */
	skillIngredients: CollectedIngredient[];
	/** スキル食材の全食材ランダム分の個数（合計表のスキル欄の表示用）。 */
	skillRandomCount: number;
	/** スキルできのみを集める個数（きのみバースト系のみ。合計表のスキル欄の表示用）。 */
	skillBerryCount: number;
	/** 稼働時間ぶんのスキル発動回数（期待値。スキル欄の表示用）。 */
	skillActivations: number;
};

/**
 * 元気維持の枠組み：1シナリオぶんの本隊の内訳（合計表用）。
 * 日数とメンバーごとの割り当ては、そのシナリオの元気曲線で
 * 計算した24時間供給量への上限なしLP割り当て。
 */
export type VigorScenarioMain = {
	/** 上限なしLP稼働日数。LPが解けないとき null。 */
	totalDays: number | null;
	/** メンバーごとのLP割り当て日数（team と同じ並び）。 */
	workDaysByPokemon: number[];
	/** メンバーごとのきのみエナジー（24時間生産 × 割り当て日数）。 */
	berryEnergyByPokemon: number[];
	/** メンバーごとのスキルエナジー（24時間生産 × 割り当て日数）。 */
	skillEnergyByPokemon: number[];
	/** スキル（メンバ依存）のエナジー（そのシナリオの発動回数ベース）。 */
	teamSkillBonusEnergy: number;
	/**
	 * スキル（メンバ依存）のエナジーの発生源別内訳（team と
	 * 同じ並び）。付与おてつだいのきのみ分は所持者、コピー
	 * したエナジー系スキルはコピーしたポケモン、ほっぺ
	 * すりすりの追加発動分はほっぺすりすり所持者に帰属
	 * させた量で、合計は teamSkillBonusEnergy と一致する
	 * （合計表で発動者のスキル欄に寄せるために使う）。
	 */
	teamSkillBonusEnergyByPokemon: number[];
	/**
	 * メンバーごとの集めた食材（そのシナリオの24時間供給 ×
	 * 割り当て日数。合計表の表示専用）。LPが解けないときは空。
	 */
	ingredientTotalsByPokemon: CollectedIngredient[][];
	/**
	 * メンバーごとの「届けた食材エナジー」（合計表の料理
	 * エナジー按分の重み）：LP割り当て日数 × そのシナリオの
	 * 1日供給レート（通常おてつだい＋スキル食材）で届けた
	 * 量に、スキル（メンバ依存）の付与分を発生源に帰属させた量を
	 * 加え、食材ごとにフルの必要数（ボーナス差し引き前）で
	 * 頭打ちしてから「個数 × 食材の素のエナジー」を合計した
	 * もの。付与分の帰属は、付与おてつだい＝所持者、コピー
	 * した食材系スキル＝コピーしたポケモン、ほっぺすりすり
	 * の追加発動＝ほっぺすりすり所持者。LPが解けないときは空。
	 */
	deliveredIngredientEnergyByPokemon: number[];
	/**
	 * メンバーごとの「余った食材」（個数。合計表のあまり
	 * 食材用）：割り当て日数ぶんに集めた食材（レシピ外の
	 * 食材を含む全食材）に、帰属した付与分を加えた量から、
	 * 必要数に充当された分（頭打ち後の届けた量）を引いた
	 * 残り。料理按分の重み（充当量 × 食材エナジー）と対に
	 * なる量で、「集めた量 − 充当量」と一致する。
	 * LPが解けないときは空。
	 */
	surplusIngredientsByPokemon: CollectedIngredient[][];
	/**
	 * メンバーごとの「充当した食材」（個数。合計表の料理欄の
	 * 表示用）：届けた量に食材ごとの頭打ち倍率を掛けたもの
	 * （帰属した付与分を含む）で、料理按分の重み
	 * （deliveredIngredientEnergyByPokemon）と対になる量。
	 * LPが解けないときは空。
	 */
	deliveredIngredientsByPokemon: CollectedIngredient[][];
	/**
	 * メンバーごとのスキル食材の固定分（個数。合計表のスキル
	 * 欄の表示用）：割り当て日数ぶんの自分のスキル食材
	 * （detailMap の skill 成分のうち、全食材ランダム分を
	 * 除いた固定分）に、帰属したスキル（メンバ依存）の付与分
	 * （レシピ食材のみ）を加えたもの。LPが解けないときは空。
	 */
	skillIngredientsByPokemon: CollectedIngredient[][];
	/**
	 * メンバーごとのスキル食材の「全食材ランダム分」の個数
	 * （合計表のスキル欄の表示用）：食材ゲットS系・ビルド
	 * アップの配分分（detailMap の skillRandom）× 割り当て
	 * 日数。食材ごとに分けられないため個数だけを持つ。
	 * LPが解けないときは空。
	 */
	skillRandomCountByPokemon: number[];
	/**
	 * メンバーごとのスキルできのみを集める個数（合計表の
	 * スキル欄の表示用）：きのみバースト系だけが対象で、
	 * 発動1回分の合計個数（自分分＋仲間分）× 発動回数 ×
	 * 割り当て日数。それ以外は 0。LPが解けないときは空。
	 */
	skillBerryCountByPokemon: number[];
	/**
	 * メンバーごとのスキル発動回数（期待値。合計表のスキル欄の
	 * 表示用）：24時間の発動回数 × 割り当て日数。
	 * LPが解けないときは空。
	 */
	skillActivationsByPokemon: number[];
	/**
	 * メンバーごとの「おてぼ効果」（合計表の表示用）：
	 * おてつだいボーナス所持者が、そのシナリオの割り当て
	 * 日数のあいだに編成全体の倍率を平均でどれだけ押し
	 * 上げたか（1人ぶんの上乗せ倍率の時間重み平均。helpingBonus
	 * MarginalEffect 参照）。所持者でない・割り当て0の
	 * ときは null。LPが解けないときは空。
	 */
	helpingBonusEffectByPokemon: (number | null)[];
};

/**
 * 他隊（鍋隊・チャンス隊・回復隊）のあまり食材による
 * 「マイナス稼働」クレジットの内訳1件。
 */
export type SurplusWorkCreditEntry = {
	/** そのメンバーに按分された浮いた日数（マイナス稼働ぶん）。 */
	days: number;
	/**
	 * 本隊の必要量の肩代わりに使われたレシピ食材（個数）。
	 * 食材ごとに必要量（スキル（メンバ依存）のボーナス差し引き
	 * 後の正味）で頭打ちし、集めた量の比率で按分したもの。
	 * 頭打ちを超えた分は含まない（そちらはあまり食材として
	 * 鍋の隙間食材の評価に回る）。
	 */
	usedIngredients: CollectedIngredient[];
};

/**
 * 他隊のあまり食材によるマイナス稼働クレジット（シナリオ
 * ごと）。鍋隊・チャンス隊・回復隊が集めたレシピ食材の
 * あまりは、エナジー換算ではなく「本隊が集めなくて済む
 * ぶん」として本隊の必要量から差し引き、浮いた日数を
 * 集めたメンバーへ按分する。按分の重みは食材ごとの
 * 限界日数（その食材の必要量だけを減らしたときに本隊
 * 日数が減る量 ÷ 減らした個数）× あまり個数で、合計が
 * 実際の浮いた日数に一致するよう正規化する。
 */
export type SurplusWorkCredit = {
	/** 本隊日数の減少分（浮いた日数の合計）。 */
	savedDays: number;
	/**
	 * メンバー結果オブジェクト（鍋・チャンス・回復・夜間の各要員の
	 * 結果そのもの）→ クレジット内訳。同じポケモンが複数隊に
	 * いる場合も隊ごとに分けるため、項目ではなく結果
	 * オブジェクトの同一性で引く。
	 */
	byMember: Map<object, SurplusWorkCreditEntry>;
};

/** マイナス稼働クレジットなし（空）の値。 */
const emptySurplusWorkCredit = (): SurplusWorkCredit => ({
	savedDays: 0,
	byMember: new Map(),
});

/**
 * 元気維持の必要回復量（元気ポイント/日）の土台。元気は
 * 日中15.5時間で93ポイント低下する（10分で1）ため、5人日
 * 枠全体の低下総量は93 × 5 = 465ポイント。ただし各
 * ポケモンは朝100から維持ラインまで落ちる分（95維持なら
 * 5ポイント、61維持なら39ポイント）が無料なので、顔ぶれが
 * 多いほど必要回復量は減る。稼働がごく短いメンバーは、
 * 無料分も稼働日数に応じて比例する（93 × 合計稼働日数で
 * 頭打ち）。顔ぶれ5匹全員が十分働く場合は、95維持
 * 465 − 5 × 5 = 440、61維持 465 − 39 × 5 = 270 になる。
 */
export const VIGOR_DAILY_DECLINE_POINTS = 93;
export const VIGOR_TOTAL_DECLINE_POINTS = 465;
export const VIGOR_REQUIRED_RECOVERY_95 = 440;
export const VIGOR_REQUIRED_RECOVERY_61 = 270;

/** 顔ぶれの無料分の材料：ポケモン1匹ぶんの合計稼働日数。 */
export type VigorFaceWorkDay = {
	item: PokemonBoxItem;
	/** そのポケモンの合計稼働日数（隊をまたいで合計する前の値でよい）。 */
	days: number;
};

/**
 * すきま隊の顔ぶれを必要回復量へ入れるための入力。すきま隊の
 * 稼働は余り時間で決まり、余り時間は本隊日数と回復隊の
 * 稼働で決まるため、編成と「本隊・回復隊以外の使用日数」
 * だけを渡し、割り当ては元気維持の計算の中で求める。
 */
export type VigorFillerFaceInput = {
	/** すきま隊の要員（最大2匹。枠ごとのモード選択つき）。 */
	crew: readonly (PokemonBoxItem | FillerCrewMemberInput)[];
	/** 鍋隊・チャンス隊・夜間隊の使用日数の合計（人日）。 */
	usedDaysExcludingMainAndVigor: number;
	/** レシピ側の計算条件（すきま隊の採用モード判定用）。 */
	dishParameter?: StrengthParameter;
	/**
	 * すきま隊の期待所持者数（充当順・モード判定を表示計算と
	 * 揃えるため）。省略時はすきま隊内の所持者数だけ。
	 */
	helpingBonusExpectedCount?: number;
	/** チャンス／メンバ依存の効果をレートに含める文脈（同上）。 */
	effectContext?: FillerEffectContext;
};

/**
 * 顔ぶれの稼働日数から必要回復量を求める。同じポケモンが
 * 複数隊にいる場合は1匹と数え、稼働日数を隊をまたいで
 * 合計してから無料分を頭打ちする（同一個体の判定は
 * セッション内の item.id）。稼働0のメンバーは無料分0で、
 * 顔ぶれの数にも入れない。
 */
export function calculateVigorRequiredRecovery(
	floor: number,
	faceWorkDays: readonly VigorFaceWorkDay[],
): {
	/** 必要回復量（465 − 無料分）。 */
	requiredRecovery: number;
	/** 顔ぶれの無料分の合計（元気ポイント）。 */
	faceFreeAllowance: number;
	/** 実際に働いた顔ぶれの異なり数。 */
	faceCount: number;
} {
	const allowanceCap = Math.max(0, 100 - floor);
	const daysByItemId = new Map<number, number>();
	for (const entry of faceWorkDays) {
		const days = Math.max(0, entry.days);
		if (days <= 0) {
			continue;
		}
		daysByItemId.set(
			entry.item.id,
			(daysByItemId.get(entry.item.id) ?? 0) + days,
		);
	}
	let faceFreeAllowance = 0;
	for (const days of daysByItemId.values()) {
		faceFreeAllowance += Math.min(
			allowanceCap,
			VIGOR_DAILY_DECLINE_POINTS * days,
		);
	}
	return {
		requiredRecovery: Math.max(
			0,
			VIGOR_TOTAL_DECLINE_POINTS - faceFreeAllowance,
		),
		faceFreeAllowance,
		faceCount: daysByItemId.size,
	};
}

/** 元気維持の枠組み：下限（95／61）1つぶんの結果。 */
export type VigorFloorResult = {
	/** 維持する下限（95 または 61）。 */
	floor: number;
	/**
	 * 必要回復量 R（元気ポイント/日）。低下総量465から
	 * 顔ぶれの無料分を引いた量で、クレジット差し引き前の総量。
	 */
	requiredRecovery: number;
	/** 顔ぶれの無料分の合計（465 − requiredRecovery）。 */
	faceFreeAllowance: number;
	/** 実際に働いた顔ぶれの異なり数（全隊・同一個体は1匹）。 */
	faceCount: number;
	/**
	 * 本隊の回復量 M（この下限の本隊割り当て稼働日数で按分した量。
	 * 稼働1日以上で全量、0日で0）。
	 */
	memberRecoveryOutput: number;
	/** 自己回復の相殺（この下限の割り当て稼働日数で按分した量）。 */
	selfRecoveryTotal: number;
	/**
	 * すきま隊の回復出力（このシナリオの余り時間で割り当てた
	 * 実稼働で按分した量。本隊の回復量Mと同じ扱いで必要
	 * 回復量から差し引く）。
	 */
	fillerRecoveryOutput: number;
	/**
	 * 回復要員がまかなう残り（max(0, R − 自己回復の相殺 −
	 * 本隊の回復量 M − 鍋隊クレジット − すきま隊の回復出力)）。
	 */
	remainder: number;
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
	/** その下限を維持できた前提の本隊の内訳。 */
	main: VigorScenarioMain;
	/**
	 * 他隊のあまり食材によるマイナス稼働クレジット。
	 * otherCrewSurplusMembers を渡したときだけ計算され、
	 * main の日数はクレジット適用後の値になる。渡さない
	 * 場合は空（従来どおりの計算）。
	 */
	surplusWorkCredit: SurplusWorkCredit;
	/**
	 * 下限維持の近似曲線で実際に到達した最低元気（メンバーの
	 * 最小値）。下限95は常時満タンの曲線そのものなので 100。
	 * 近似の検証用。
	 */
	achievedMinVigor: number | null;
};

/** 元気維持の枠組みの計算結果（すべて参考値）。 */
export type VigorMaintenanceResult = {
	/** 本隊が設定されているかどうか。 */
	hasTeam: boolean;
	/** 本隊の人数。 */
	teamSize: number;
	/** 本隊メンバーの回復量 M（元気ポイント/日）。 */
	memberRecoveryOutput: number;
	/** メンバーごとの内訳（team と同じ並び）。 */
	members: VigorMemberDetail[];
	/**
	 * 鍋隊からの回復クレジット（鍋隊にいるマイナス等の元気回復の
	 * 副成分。元気ポイント/日）。回復隊の必要量から本隊の回復量と
	 * 同じように差し引く。量の決め方は calculatePotVigorPair
	 * を参照（鍋隊の最終稼働で按分）。
	 */
	potCrewRecoveryCredit: number;
	/** 鍋隊クレジットの出どころ（鍋隊メンバーごとの内訳）。 */
	potCrewRecoveryMembers: VigorPotCreditMember[];
	/** 下限95を維持するシナリオ（翌朝100に戻るための実質の維持ライン）。 */
	maintain95: VigorFloorResult;
	/** 下限61を維持するシナリオ（2番目に速い帯域の下限）。 */
	maintain61: VigorFloorResult;
	/**
	 * 回復隊なしシナリオの本隊の内訳：自然な元気曲線に、
	 * 本隊自身の回復スキルだけを回復イベントとして入れた
	 * 曲線で計算したもの。回復要員は使わない。
	 */
	noCrewMain: VigorScenarioMain;
	/**
	 * 回復隊なしシナリオのマイナス稼働クレジット（鍋隊・
	 * チャンス隊のあまり分のみ。回復隊はいないため）。
	 * otherCrewSurplusMembers を渡したときだけ計算される。
	 */
	noCrewSurplusWorkCredit: SurplusWorkCredit;
};

/**
 * 鍋隊から元気維持へのクレジットの出どころ（鍋隊にいる、
 * 鍋拡張と元気回復の副成分を併せ持つスキル持ち＝現行データでは
 * マイナスのみ）。
 */
export type VigorPotCreditMember = {
	item: PokemonBoxItem;
	/** 1回の発動で得られる回復ポイント（対象範囲込み）。 */
	pointsPerActivation: number;
	/** 鍋隊の稼働時間 T 中の推定発動回数（期待値）。 */
	activations: number;
	/** このメンバーのクレジット量（元気ポイント）。 */
	points: number;
};

/**
 * 元気維持の参考枠組み（3シナリオ方式）。
 *
 * 前提：アプリの既定のおてつだい条件は「元気は常時満タン」ON で、
 * 見出しの数字はすでに「元気を 100%（最速の帯域）に維持できた
 * 場合」のもの。この枠組みは、元気の前提を3つのシナリオに分けて、
 * それぞれ「いくらかけて（回復要員の時間）維持するか」を切り出す
 * ための参考値で、見出しの数字・効率・供給・ボーナス・鍋／
 * チャンスの枠組みには一切入らない。本隊の自動選択にも
 * 使わない（回復要員の自動選択には、95維持の残りの必要
 * 回復量が selectRecipeCrews の物差しとして使われる）。
 *
 * シナリオ（いずれも上限なしLP稼働日数＝24時間供給量マップへの
 * LP割り当てで比べる。チーム文脈スキルのボーナス差し引きも
 * シナリオごとに計算する）：
 * - 95維持：1日の始まりは全員100で計算しているのに、終わりに
 *   100未満だと翌日は期待値通りにならない。睡眠では編成した
 *   5匹は睡眠回復し、編成外も+5回復するため、「起きている間に
 *   95を切らなければ翌朝100に戻る」＝下限95が実質の維持
 *   ラインになる。元気が [95, 100] に収まる間は最速の帯域
 *   （81%以上・頻度レート0.45）の内側なので、供給レートは
 *   常時満タンと同一になり、日数は維持あり（満タン）のLPと
 *   一致する。
 * - 61維持：2番目に速い帯域（61〜80・レート0.52）の下限を
 *   切らないように回復が発動する前提。
 * - 回復隊なし：回復要員を使わず、本隊自身の回復スキルだけを
 *   考慮した自然低下。
 *
 * 必要回復量 R（下限ごと）：5人日枠全体の低下総量465から、
 * 全隊の顔ぶれの無料分を引いた量（{@link
 * calculateVigorRequiredRecovery} 参照）。元気は経過時間で
 * 下がる（10分で1、日中15.5時間で93ポイント）ため、朝100から
 * 下限まで落ちる分は各ポケモン無料で、それより下がる分だけを
 * 回復で埋める必要がある（タイミングが理想的で、上限での
 * 溢れがない前提の期待値）。本隊・回復隊の稼働はこの計算の
 * 中で、鍋隊・チャンス隊・夜間隊の稼働は otherFaceWorkDays
 * で、すきま隊の稼働は fillerFace の割り当てで数える。
 * 回復隊とすきま隊の稼働自体が必要回復量に依存する循環は、
 * 「全員十分働く」前提で1回解き、その稼働で必要量を確定
 * してからもう1回だけ解き直す2回反復で決定的に解く
 * （2回目の稼働で必要量がさらに動いても再計算しない）。
 * げんきチャージS持ちの自己回復（維持ありシナリオの発動
 * 回数 × 回復量）は、必要回復量の総量から相殺する。自己回復も
 * 本隊の回復量 M も、下限ごとの本隊割り当て稼働日数で按分する
 * （稼働1日以上で全量、0日で0。3食1日自動編成の按分と同じ
 * 原則で、稼働しないメンバーを置くだけで回復隊の必要量が
 * 減る形を塞ぐ）。回復隊なしの曲線に入れる本隊の回復も、
 * 95維持の割り当て稼働日数で按分する。自然な
 * 曲線は「回復サポートなし」が前提のため、上流
 * createStrengthParameter の既定の想定（げんきオールS
 * 18 × 3回/日）は e4eEnergy/e4eCount を 0 にして外す
 * （引き継ぐと本隊・要員の回復と二重計上になる）。見出しの
 * 計算は既定の想定のまま変えない。
 *
 * 本隊の回復量 M：維持ありシナリオの24時間発動回数 ×
 * 1回あたりの回復ポイント（{@link vigorPointsPerActivation}。
 * 全体回復は人数倍、つきのひかりは ×1.5）を、割り当て稼働
 * 日数で按分した量。残り =
 * max(0, R − 自己回復の相殺 − M − 鍋隊クレジット) を
 * 回復要員がまかなう。要員は下限ごとに別々に解く（必要時間
 * T が下限で変わるため）。
 *
 * 回復要員：1匹だけ（鍋2枠＋チャンス2枠＋回復1枠の連隊で最大5枠に収めるため）。0時間目から働き、合計の
 * 回復ポイントが残りに到達した時点で全員が抜ける（全員
 * 同じ時間 T。発動レートは鍋要員と同じ区分線形で、
 * おてつだいボーナス0・現在の設定の独立した参考枠組み）。
 * 24時間で届かない場合は到達不能として不足ポイントを残す。
 * 95維持は必要回復量が大きく、到達不能になるケースが大半
 * （その場合は正直に不足を出す）。
 *
 * シナリオごとの日数の出し方（近似を含む）：
 * - 95維持：常時満タンの曲線そのもの（上記のとおり供給
 *   レートが一致するため）。
 * - 61維持：メンバーごとに「下限61を保つのに必要な回復量」を、
 *   自然な曲線へ回復イベント（上流 Energy の e4e 想定の仕組み）
 *   として1日に均等に入れた曲線で供給量を計算し直す近似。
 *   回復イベント1回ぶんの回復量は、そのメンバーの性格の元気
 *   回復係数で割って「実際に届くポイント」が目標量に一致する
 *   ようにし、到達した最低元気が61からずれたら量を補正して
 *   1回だけ計算し直す。最低元気は61付近になるが、イベントの
 *   時刻の粒度（10分）と料理回復のタイミングのため厳密には
 *   一致しない。
 * - 回復隊なし：自然な曲線に、本隊自身の回復スキルが1日に
 *   生む回復を回復イベントとして入れた曲線で計算する近似。
 *   受け取る量は自然な曲線での発動回数ベースで、全体回復は
 *   全員が、単体回復は全員に均等に（期待値）、つきのひかりは
 *   自分＋仲間への期待値ぶん、げんきチャージSは自分だけが
 *   受け取るものとして配る。ツボツボのきのみジュースの
 *   期待分は単体回復と同じく全員に均等に配る。入れる量は
 *   スキルの名目量で、実際に届く量には受け手の性格の元気
 *   回復係数がかかる（上流の e4e 想定と同じ扱い）。
 *
 * 回復の効果（維持できた場合と回復なしの場合の日数の差）は、
 * 合計表には加算しない。他の数字がすべて「元気維持前提」の
 * 効果量なのに、維持できていない状態との差額を足すと前提が
 * 混ざるためで、回復要員の働きは「どのシナリオの日数になるか」
 * の形でのみ表に現れる。
 *
 * 他隊のあまり食材のマイナス稼働クレジット（合計表の会計）：
 * otherCrewSurplusMembers（鍋隊・チャンス隊の要員結果）を
 * 渡すと、その要員と回復要員が集めたレシピ食材のあまりを
 * 本隊の必要量から差し引いてシナリオごとのLPを解き直し、
 * 本隊日数を減らす。浮いた日数は集めたメンバーへ按分して
 * surplusWorkCredit として返す（{@link SurplusWorkCredit}）。
 * 渡さない場合は従来どおりクレジットなしで計算する
 * （鍋隊→回復隊クレジットの途中計算や自動編成の評価は
 * こちらを使う）。すきま隊のあまりは、余り時間が本隊日数で
 * 決まる循環になるため対象にしない（合計表側で従来どおり
 * 鍋の隙間食材として数える）。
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
	/** 回復要員（1匹だけ。対象外のポケモンはここで落とす）。 */
	crew: PokemonBoxItem[];
	/**
	 * 鍋隊からの回復クレジット（鍋隊にいるマイナス等が、鍋隊の
	 * 稼働中に発動する元気回復の副成分の合計量と出どころ）。
	 * 本隊の回復量と同じように、回復隊がまかなう残りから
	 * 差し引く。省略時は 0。量の決め方は calculatePotVigorPair
	 * を参照。
	 */
	potCrewRecoveryCredit?: {
		total: number;
		members: VigorPotCreditMember[];
	};
	/**
	 * 鍋隊・チャンス隊の要員結果（稼働時間ぶんに集めた食材
	 * つき）。渡すと、その要員と回復要員のレシピ食材の
	 * あまりを本隊の必要量から差し引くマイナス稼働
	 * クレジットを適用する（空配列でも適用する。回復要員
	 * 自身のあまり分だけが対象になる）。省略時はクレジット
	 * なしの従来計算。クレジットの帰属は要員結果
	 * オブジェクトの同一性で返すため、合計表に渡すのと
	 * 同じオブジェクトを渡すこと。
	 */
	otherCrewSurplusMembers?: readonly {
		ingredients: CollectedIngredient[];
	}[];
	/**
	 * 鍋隊・チャンス隊・夜間隊の顔ぶれの稼働日数（必要回復量の
	 * 無料分の材料）。本隊・回復隊・すきま隊の分はこの計算の
	 * 中で数えるため、ここには入れない。省略時は他隊なし
	 * として数える（途中計算・単独計算用）。
	 */
	otherFaceWorkDays?: readonly VigorFaceWorkDay[];
	/**
	 * すきま隊の顔ぶれ（必要回復量の無料分の材料）。余り時間の
	 * 割り当ては本隊日数と回復隊の稼働からこの計算の中で
	 * 求める。省略時はすきま隊なしとして数える。
	 */
	fillerFace?: VigorFillerFaceInput;
	/**
	 * メンバーのシナリオ計算のキャッシュ（シナリオ・おてボ人数・
	 * 項目のシリアライズ文字列がキー）。呼び出し側（UI）が
	 * おてつだい条件の単位で使い回す。省略時は毎回計算する。
	 */
	dataCache?: Map<string, PokedayMemberScenarioData>;
	/**
	 * 自動編成（480回試行・2400回試行）の評価用に95維持だけを計算する。true のとき
	 * maintain61・noCrewMain は空のプレースホルダで、61維持・
	 * 回復隊なしの曲線とLPは計算しない（表示には使わないこと）。
	 */
	maintain95Only?: boolean;
	/**
	 * 本隊1匹の割り当て日数の上限（自動編成のオプション用）。
	 * 渡すとシナリオLP（スキル（メンバ依存）の反復と
	 * マイナス稼働クレジットの解き直しを含む）を上限つきで
	 * 解き、上限内で集め切れない場合は本隊日数が出ない
	 * （不足扱い）。省略時は従来どおり上限なし。
	 */
	mainWorkDaysCap?: number;
	/**
	 * 連隊（鍋＋チャンス＋回復）の在籍時間の重なりから出した
	 * 回復要員のおてぼ重み。省略時は回復隊内の所持者数だけ
	 * で計算する（従来）。95維持の稼働で決めた重みを61維持
	 * にも使う（鍋・チャンスの数字がシナリオ共通のため）。
	 */
	helpingBonusWeights?: ReadonlyMap<
		PokemonBoxItem,
		HelpingBonusCountWeights
	>;
	/** 要員生産データのキャッシュ（同じおてつだい条件で使い回す）。 */
	memberDataCache?: CrewMemberDataCache;
	/**
	 * 本隊メンバーの生産スケール（3食1日自動編成の日中枠
	 * 超過分を夜間レートへ振り替えたときの調整用。team と
	 * 同じ並び）。supply は食材ごとの供給レート倍率、berry /
	 * skill / activations はきのみ・スキルエナジー・発動回数
	 * の倍率。省略時はすべて1（従来と完全一致）。
	 */
	mainProductionScales?: {
		supply?: readonly (
			| ReadonlyMap<IngredientName, number>
			| undefined
		)[];
		berry?: readonly number[];
		skill?: readonly number[];
		activations?: readonly number[];
	};
}): VigorMaintenanceResult {
	const { team, recipe, mealCount, helpParameter } = args;
	const emptyMain: VigorScenarioMain = {
		totalDays: null,
		workDaysByPokemon: [],
		berryEnergyByPokemon: [],
		skillEnergyByPokemon: [],
		teamSkillBonusEnergy: 0,
		teamSkillBonusEnergyByPokemon: [],
		ingredientTotalsByPokemon: [],
		deliveredIngredientEnergyByPokemon: [],
		surplusIngredientsByPokemon: [],
		deliveredIngredientsByPokemon: [],
		skillIngredientsByPokemon: [],
		skillRandomCountByPokemon: [],
		skillBerryCountByPokemon: [],
		skillActivationsByPokemon: [],
		helpingBonusEffectByPokemon: [],
	};
	const emptyFloor = (floor: number): VigorFloorResult => ({
		floor,
		requiredRecovery: 0,
		faceFreeAllowance: 0,
		faceCount: 0,
		memberRecoveryOutput: 0,
		selfRecoveryTotal: 0,
		fillerRecoveryOutput: 0,
		remainder: 0,
		crewFeasible: false,
		crewHours: null,
		crewDays: null,
		crewRemainingPoints: 0,
		crew: [],
		crewTotalReferenceEnergy: 0,
		main: emptyMain,
		surplusWorkCredit: emptySurplusWorkCredit(),
		achievedMinVigor: null,
	});
	if (team.length === 0) {
		return {
			hasTeam: false,
			teamSize: 0,
			memberRecoveryOutput: 0,
			members: [],
			potCrewRecoveryCredit: 0,
			potCrewRecoveryMembers: [],
			maintain95: emptyFloor(95),
			maintain61: emptyFloor(61),
			noCrewMain: emptyMain,
			noCrewSurplusWorkCredit: emptySurplusWorkCredit(),
		};
	}
	const teamSize = team.length;
	const helpBonusCount = countTeamHelpingBonus(team);
	const scenarioParameterA: StrengthParameter = {
		...helpParameter,
		isEnergyAlwaysFull: false,
		sleepScore: 100,
		// 自然な曲線の前提は「回復サポートが一切ない」こと。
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
		scenario: string,
		parameter: StrengthParameter,
		cacheKeyExtra: string = "",
	): PokedayMemberScenarioData => {
		const cacheKey = `${scenario}:${helpBonusCount}:${cacheKeyExtra}${item.id}:${item.serialize()}`;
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
	/**
	 * 回復イベントを入れたパラメータを作る。上流 Energy の
	 * e4e 想定の仕組み（起きている時間帯に均等な回復イベント、
	 * 1回ぶん = e4eEnergy × 受け手の性格の元気回復係数）を
	 * 借りる。totalPoints は「そのメンバーに届く回復ポイント」
	 * の目標量。asActualPoints のときは係数で割って届く量を
	 * 目標に一致させ、そうでないときは名目量としてそのまま
	 * 入れる（届く量に係数がかかる）。
	 */
	const injectionParameter = (
		item: PokemonBoxItem,
		totalPoints: number,
		asActualPoints: boolean,
	): StrengthParameter => {
		if (totalPoints <= 0) {
			return { ...scenarioParameterA, e4eEnergy: 0, e4eCount: 0 };
		}
		const factor = item.iv.nature.energyRecoveryFactor;
		const nominalTotal =
			asActualPoints && factor > 0 ? totalPoints / factor : totalPoints;
		// イベントは最大で10分に1回まで（起きている930分で93回）。
		const count = Math.max(1, Math.min(93, Math.round(totalPoints)));
		return {
			...scenarioParameterA,
			e4eEnergy: nominalTotal / count,
			e4eCount: count,
		};
	};
	// 61維持の曲線：メンバーごとに、下限61を保つのに必要な
	// 回復を均等な回復イベントとして自然な曲線に入れる。
	const FLOOR61 = 61;
	const dataF61 = args.maintain95Only
		? dataA
		: team.map((item, index) => {
			const base = dataA[index]!;
			const need = Math.max(0, FLOOR61 - base.minAwakeVigor);
			if (need <= 0) {
				return base;
			}
			const first = getData(
				item,
				"F61",
				injectionParameter(item, need, true),
				"1:",
			);
			const achieved = first.minAwakeVigor;
			if (Math.abs(achieved - FLOOR61) <= 0.25) {
				return first;
			}
			const adjusted = need + (FLOOR61 - achieved);
			if (adjusted <= 0) {
				return first;
			}
			return getData(
				item,
				"F61",
				injectionParameter(item, adjusted, true),
				"2:",
			);
			});
	/**
	 * 回復隊なしの曲線データ。発生源ごとの回復は95維持の
	 * 割り当て稼働日数（activityFactors = min(1, 日数)）で按分し、
	 * 稼働0日のメンバーの回復は数えない（自己回復・本隊回復量の
	 * 按分と同じ原則）。
	 */
	const buildDataN = (
		activityFactors: readonly number[],
	): PokedayMemberScenarioData[] => {
		// 回復隊なしの曲線：本隊自身の回復スキルが生む回復を、
		// 受け手ごとに集めて回復イベントとして自然な曲線に入れる。
		const received: number[] = new Array<number>(teamSize).fill(0);
		team.forEach((source, sourceIndex) => {
			if (args.maintain95Only) {
				return;
			}
			// 日中枠の振り替えスケール（3食1日自動編成）がある場合は
			// 発動回数に効かせる。発生源の回復は95維持の割り当て
			// 稼働日数で按分する（稼働0日のメンバーの回復で曲線を
			// 底上げしない）。
			const countA =
				dataA[sourceIndex]!.stats.skillCount *
				(activityFactors[sourceIndex] ?? 0) *
				(args.mainProductionScales?.activations?.[sourceIndex] ?? 1);
			if (countA <= 0) {
				return;
			}
			const info = getVigorRecoveryInfo(source);
			if (info !== null) {
				if (info.scope === "all") {
					for (let i = 0; i < teamSize; i++) {
						received[i]! += info.amount * countA;
					}
				} else if (info.scope === "single") {
					const each = (info.amount * countA) / teamSize;
					for (let i = 0; i < teamSize; i++) {
						received[i]! += each;
					}
				} else {
					// moonlight：自分は全量、仲間分（期待値0.5倍）は
					// 自分以外のメンバーに均等に。
					received[sourceIndex]! += info.amount * countA;
					if (teamSize > 1) {
						const each =
							(0.5 * info.amount * countA) / (teamSize - 1);
						for (let i = 0; i < teamSize; i++) {
							if (i !== sourceIndex) {
								received[i]! += each;
							}
						}
					}
				}
				if (info.juicePoints !== undefined && info.juicePoints > 0) {
					// きのみジュースは単体向けのアイテム：期待値として
					// 全員に均等に配る（単体回復と同じ扱い）。
					const each = (info.juicePoints * countA) / teamSize;
					for (let i = 0; i < teamSize; i++) {
						received[i]! += each;
					}
				}
			}
			const selfAmount = getSelfRecoveryAmount(source);
			if (selfAmount !== null) {
				received[sourceIndex]! += selfAmount * countA;
			}
		});
		const teamFingerprint = team.map((item) => item.serialize()).join("|");
		const dataN = team.map((item, index) => {
			const points = received[index]!;
			if (points <= 0) {
				return dataA[index]!;
			}
			return getData(
				item,
				"N",
				injectionParameter(item, points, false),
				`${teamFingerprint}:${points}:`,
			);
		});
		return dataN;
	};
	const ingredientNames = recipe.ingredients.map(
		(ingredient) => ingredient.name,
	);
	const requirements = recipe.ingredients.map(
		(ingredient) => ingredient.count * mealCount,
	);
	/**
	 * シナリオ1つぶんの本隊の内訳：スキル（メンバ依存）の
	 * ボーナス（割り当て日数から求めた稼働率との反復で確定）を
	 * 差し引いた必要数への上限なしLP割り当てと、割り当て日数で
	 * 換算したメンバーごとの生産（きのみ・スキル）。
	 * creditMembers が null でない場合は、他隊（鍋・チャンス・
	 * 回復）のレシピ食材のあまりを必要量から差し引いて
	 * 解き直し、浮いた日数の按分（マイナス稼働クレジット）も
	 * あわせて返す。
	 */
	const scenarioMain = (
		parameter: StrengthParameter,
		dataList: PokedayMemberScenarioData[],
		creditMembers:
			| readonly { ingredients: CollectedIngredient[] }[]
			| null,
	): { main: VigorScenarioMain; credit: SurplusWorkCredit } => {
		if (recipe.ingredients.length === 0) {
			// 集める食材が無い（全食材が持ち越し／自動編成の
			// 備蓄）場合は本隊の稼働0日として扱う。料理
			// エナジー自体は合計表側で配分される。
			return {
				main: {
					...emptyMain,
					totalDays: 0,
					workDaysByPokemon: team.map(() => 0),
				},
				credit: emptySurplusWorkCredit(),
			};
		}
		const detailMaps: BoxDetailMaps = new Map(
			team.map((item, index) => [item.id, dataList[index]!.detailMap]),
		);
		const supplyScaleOf = (index: number, name: IngredientName): number =>
			args.mainProductionScales?.supply?.[index]?.get(name) ?? 1;
		const rates = dataList.map((data, index) =>
			ingredientNames.map(
				(name) =>
					(data.detailMap[name]?.total ?? 0) *
					supplyScaleOf(index, name),
			),
		);
		// スキル（メンバ依存）のボーナスとLP割り当て日数を、見出し側
		// （calculateBoxRecipeResult）と同じ反復モデルでそろえる。
		// 1回目は全員フル稼働（稼働率1）でボーナスを計算して
		// 必要数から差し引き、2回目以降は前回の割り当て日数から
		// 稼働率 min(1, 日数) を作ってボーナスを組み直す（緩和は
		// 連続2回の raw の平均、合計日数・適用ボーナス量の変化が
		// すべて0.1%未満で早期終了、最大5回）。これがないと、
		// LPで割り当て0日になった発生源（例：おてつだいサポートS
		// 付きミュウ）のボーナス全量が残り、「働かない発生源を
		// 本隊に入れるだけで合算効率が上がる」状態になる。
		// ボーナスがない編成と、フル稼働ボーナスでもLPが解けない
		// 場合は反復せず従来どおり1回だけ解く（後者は他隊の
		// あまり食材クレジットで解ける場合があるため、その経路は
		// 従来のまま残す）。
		// マイナス稼働クレジットは、この反復で確定したボーナスに
		// 対して後段で適用する（クレジットで本隊日数がさらに
		// 減ってもボーナスは組み直さない）。
		// 日中枠の振り替えスケール（3食1日自動編成）がある場合は、
		// スキル（メンバ依存）の生産にも効かせる。発生源の発動
		// 回数は activations スケール、受け手の1回あたり単価は
		// 供給・きのみ・スキルエナジーのスケールで調整する
		// （detailMap の base / skill と stats をスケール済みの
		// 値に差し替える。コピー・ほっぺすりすりの発動1回あたり
		// 単価は skill ÷ 発動回数の比になるため、両方を同じ
		// 方向にスケールすれば単価はほぼ変わらず、発生源の
		// 発動回数分だけが効く）。スケールが無ければ従来と
		// 完全に同じ入力になる。
		const scales = args.mainProductionScales;
		const bonusDetailMaps: BoxDetailMaps =
			scales === undefined
				? detailMaps
				: new Map(
						team.map((item, index) => [
							item.id,
							Object.fromEntries(
								Object.entries(dataList[index]!.detailMap).map(
									([name, detail]) => {
										const scale = supplyScaleOf(
											index,
											name as IngredientName,
										);
										return [
											name,
											detail === undefined
												? detail
												: {
														base: detail.base * scale,
														skill: detail.skill * scale,
														total: detail.total * scale,
														...(detail.skillRandom ===
														undefined
															? {}
															: {
																	skillRandom:
																		detail.skillRandom *
																		scale,
																}),
													},
										];
									},
								),
							),
						]),
					);
		const bonusMemberStats: PokedayMemberSkillStats[] =
			scales === undefined
				? dataList.map((data) => data.stats)
				: dataList.map((data, index) => ({
						...data.stats,
						skillCount:
							data.stats.skillCount *
							(scales.activations?.[index] ?? 1),
						berryStrength:
							data.stats.berryStrength *
							(scales.berry?.[index] ?? 1),
						skillEnergy:
							data.stats.skillEnergy *
							(scales.skill?.[index] ?? 1),
					}));
		const bonusOf = (activityWeights?: number[]) =>
			calculateTeamSkillBonus({
				team,
				detailMaps: bonusDetailMaps,
				helpParameter: parameter,
				helpBonusCount,
				ingredientNames,
				memberStats: bonusMemberStats,
				activityWeights,
			});
		const adjustedOf = (bonus: TeamSkillBonusResult) =>
			requirements.map((requirement, j) =>
				Math.max(0, requirement - (bonus.ingredientBonus[j] ?? 0)),
			);
		let bonus = bonusOf();
		const lpOptions =
			args.mainWorkDaysCap === undefined
				? undefined
				: { maxDaysPerPokemon: args.mainWorkDaysCap };
		let lp = calculateMinimumWorkDaysDetail(
			adjustedOf(bonus),
			rates,
			lpOptions,
		);
		const hasTeamSkillBonus =
			bonus.ingredientBonus.some((amount) => amount > 0) ||
			bonus.energyBonus > 0;
		if (hasTeamSkillBonus && lp !== null) {
			let previousRawBonus = bonus;
			let previousTotalDays = lp.totalDays;
			const bonusTotal = (value: TeamSkillBonusResult) =>
				value.ingredientBonus.reduce(
					(sum, amount) => sum + amount,
					0,
				);
			let previousBonusTotal = bonusTotal(bonus);
			let previousEnergyBonus = bonus.energyBonus;
			for (
				let iteration = 1;
				iteration < TEAM_BONUS_MAX_ITERATIONS;
				iteration++
			) {
				const activityWeights = lp.workDaysByPokemon.map((days) =>
					Math.min(1, Math.max(0, days)),
				);
				const rawBonus = bonusOf(activityWeights);
				const relaxedBonus = relaxTeamSkillBonus(
					rawBonus,
					previousRawBonus,
				);
				const solved = calculateMinimumWorkDaysDetail(
					adjustedOf(relaxedBonus),
					rates,
					lpOptions,
				);
				if (solved === null) {
					// 解けなかったら前回の解に対応する組のまま打ち切る
					// （見出し側の反復と同じ扱い）。
					break;
				}
				bonus = relaxedBonus;
				lp = solved;
				previousRawBonus = rawBonus;
				const relativeChange = (current: number, previous: number) =>
					previous > 0
						? Math.abs(current - previous) / previous
						: Math.abs(current - previous);
				const daysChange = relativeChange(
					solved.totalDays,
					previousTotalDays,
				);
				previousTotalDays = solved.totalDays;
				const appliedTotal = bonusTotal(relaxedBonus);
				const bonusChange = relativeChange(
					appliedTotal,
					previousBonusTotal,
				);
				previousBonusTotal = appliedTotal;
				// エナジー分だけのボーナス（食材分0）でも、発生源の
				// 稼働率が落ち着くまで反復するよう収束判定に入れる。
				const energyChange = relativeChange(
					relaxedBonus.energyBonus,
					previousEnergyBonus,
				);
				previousEnergyBonus = relaxedBonus.energyBonus;
				if (
					daysChange < TEAM_BONUS_CONVERGENCE_THRESHOLD &&
					bonusChange < TEAM_BONUS_CONVERGENCE_THRESHOLD &&
					energyChange < TEAM_BONUS_CONVERGENCE_THRESHOLD
				) {
					break;
				}
			}
		}
		const adjusted = adjustedOf(bonus);
		// 他隊のあまり食材によるマイナス稼働クレジット：
		// レシピ食材のあまりを必要量（ボーナス差し引き後の
		// 正味）で頭打ちして差し引き、LPを解き直す。浮いた
		// 日数は、食材ごとの限界日数（その食材の必要量だけを
		// 減らしたときの本隊日数の減少 ÷ 減らした個数）を
		// 重みに、集めたメンバーへ按分する（合計が実際の
		// 浮いた日数に一致するよう正規化）。高効率のメンバーが
		// 集めるはずだった食材ほど限界日数は小さく、低効率の
		// メンバーの肩代わりほど大きくなるため、「誰の稼働を
		// 置き換えたか」の重みがそのまま反映される。
		let credit = emptySurplusWorkCredit();
		if (creditMembers !== null && creditMembers.length > 0) {
			const memberSurplus = creditMembers.map((member) =>
				ingredientNames.map(
					(name) =>
						member.ingredients.find((entry) => entry.name === name)
							?.count ?? 0,
				),
			);
			const surplusTotals = ingredientNames.map((_, j) =>
				memberSurplus.reduce((sum, counts) => sum + (counts[j] ?? 0), 0),
			);
			const reduction = adjusted.map((requirement, j) =>
				Math.min(requirement, surplusTotals[j] ?? 0),
			);
			if (reduction.some((value) => value > 1e-9)) {
				const reducedLp = calculateMinimumWorkDaysDetail(
					adjusted.map(
						(requirement, j) => requirement - (reduction[j] ?? 0),
					),
					rates,
					lpOptions,
				);
				if (reducedLp !== null) {
					// クレジットなしでは集め切れなかった場合
					// （lp が null）は、浮いた日数の基準が無いため
					// 按分は 0 にし、解き直した日数だけを使う。
					const savedDays =
						lp === null
							? 0
							: Math.max(0, lp.totalDays - reducedLp.totalDays);
					const marginalDays = reduction.map((value, j) => {
						if (value <= 1e-9 || lp === null) {
							return 0;
						}
						const onlyLp = calculateMinimumWorkDaysDetail(
							adjusted.map((requirement, k) =>
								k === j ? requirement - value : requirement,
							),
							rates,
							lpOptions,
						);
						return onlyLp === null
							? 0
							: Math.max(0, lp.totalDays - onlyLp.totalDays) / value;
					});
					let weights = memberSurplus.map((counts) =>
						counts.reduce(
							(sum, count, j) =>
								sum + count * (marginalDays[j] ?? 0),
							0,
						),
					);
					let weightTotal = weights.reduce(
						(sum, weight) => sum + weight,
						0,
					);
					if (weightTotal <= 0 && savedDays > 0) {
						// 限界日数が全て0になる退化ケースでは、
						// あまり食材のエナジー量で按分する。
						weights = memberSurplus.map((counts) =>
							counts.reduce(
								(sum, count, j) =>
									sum +
									count *
										ingredientStrength[ingredientNames[j]!],
								0,
							),
						);
						weightTotal = weights.reduce(
							(sum, weight) => sum + weight,
							0,
						);
					}
					const byMember = new Map<
						object,
						SurplusWorkCreditEntry
					>();
					creditMembers.forEach((member, index) => {
						const usedIngredients: CollectedIngredient[] = [];
						ingredientNames.forEach((name, j) => {
							const total = surplusTotals[j] ?? 0;
							if (total <= 0) {
								return;
							}
							const used =
								(memberSurplus[index]?.[j] ?? 0) *
								((reduction[j] ?? 0) / total);
							if (used > 1e-9) {
								usedIngredients.push({ name, count: used });
							}
						});
						const days =
							weightTotal > 0
								? (savedDays * (weights[index] ?? 0)) /
									weightTotal
								: 0;
						if (days > 0 || usedIngredients.length > 0) {
							byMember.set(member, {
								days,
								usedIngredients: usedIngredients.sort(
									(a, b) => b.count - a.count,
								),
							});
						}
					});
					credit = { savedDays, byMember };
					lp = reducedLp;
				}
			}
		}
		if (lp === null) {
			return {
				main: {
					...emptyMain,
					teamSkillBonusEnergy: bonus.energyBonus,
					teamSkillBonusEnergyByPokemon: bonus.energyBonusByPokemon,
				},
				credit,
			};
		}
		// 届けた食材エナジー（合計表の料理按分の重み）：割り当て
		// 日数 × 供給レートで届けた量（正味の必要数に対する分）
		// に、スキル（メンバ依存）の付与分を発生源に帰属させた量を
		// 加え、食材ごとにフルの必要数（ボーナス差し引き前）で
		// 頭打ちしてから食材エナジーで重み付けする。付与分は
		// そのスキルで増えた分なので、付与おてつだいは所持者、
		// コピーした食材系スキルはコピーしたポケモン、ほっぺ
		// すりすりの追加発動はほっぺすりすり所持者の届けた分
		// として数える（calculateTeamSkillBonus の発生源別
		// 内訳を使う）。余分に集めた分は料理に入らないため
		// 数えない。
		const deliveredIngredientEnergyByPokemon = team.map(() => 0);
		// 食材ごとの「届けた量（メンバー別）」と頭打ちの倍率を
		// 残しておき、余った食材の算出でも使う。
		const deliveredByIngredient: number[][] = [];
		const scaleByIngredient: number[] = [];
		ingredientNames.forEach((name, j) => {
			const requirement = requirements[j] ?? 0;
			const delivered = rates.map(
				(memberRates, index) =>
					(lp.workDaysByPokemon[index] ?? 0) *
						(memberRates[j] ?? 0) +
					(bonus.ingredientBonusByPokemon[index]?.[j] ?? 0),
			);
			const deliveredTotal = delivered.reduce(
				(sum, value) => sum + value,
				0,
			);
			const scale =
				deliveredTotal > requirement && deliveredTotal > 0
					? requirement / deliveredTotal
					: 1;
			deliveredByIngredient.push(delivered);
			scaleByIngredient.push(scale);
			delivered.forEach((value, index) => {
				deliveredIngredientEnergyByPokemon[index]! +=
					value * scale * ingredientStrength[name];
			});
		});
		// 余った食材（合計表のあまり食材用）：集めた量（割り当て
		// 日数ぶんの全食材＋帰属した付与分）から、必要数に
		// 充当された分（頭打ち後の届けた量）を引いた残り。
		// レシピ外の食材は充当されないため全量が余る。付与分の
		// 余りも按分と同じく発動者に帰属する。
		const surplusIngredientsByPokemon: CollectedIngredient[][] =
			team.map((_, index) => {
				const days = lp.workDaysByPokemon[index] ?? 0;
				const counts = new Map<string, number>();
				for (const [name, detail] of Object.entries(
					dataList[index]!.detailMap,
				)) {
					if (detail === undefined) {
						continue;
					}
					const gathered =
						detail.total *
						days *
						supplyScaleOf(index, name as IngredientName);
					if (gathered > 0) {
						counts.set(name, gathered);
					}
				}
				ingredientNames.forEach((name, j) => {
					const grant =
						bonus.ingredientBonusByPokemon[index]?.[j] ?? 0;
					const delivered = deliveredByIngredient[j]?.[index] ?? 0;
					const applied = delivered * (scaleByIngredient[j] ?? 1);
					const surplus =
						(counts.get(name) ?? 0) + grant - applied;
					if (surplus > 1e-9) {
						counts.set(name, surplus);
					} else {
						counts.delete(name);
					}
				});
				return [...counts.entries()]
					.map(([name, count]) => ({
						name: name as IngredientName,
						count,
					}))
					.sort((a, b) => b.count - a.count);
			});
		// 充当した食材（合計表の料理欄の表示用）：届けた量 ×
		// 頭打ち倍率。按分の重み（食材エナジー）と対になる。
		const deliveredIngredientsByPokemon: CollectedIngredient[][] =
			team.map((_, index) => {
				const list: CollectedIngredient[] = [];
				ingredientNames.forEach((name, j) => {
					const applied =
						(deliveredByIngredient[j]?.[index] ?? 0) *
						(scaleByIngredient[j] ?? 1);
					if (applied > 1e-9) {
						list.push({ name, count: applied });
					}
				});
				return list.sort((a, b) => b.count - a.count);
			});
		// スキル食材の表示用内訳（合計表のスキル欄用）：自分の
		// スキル食材の固定分 × 割り当て日数に、帰属した付与分
		// （レシピ食材のみ）を加える。ランダム分は個数だけ別に
		// 数える。きのみバースト系は発動回数 × 1回分の合計
		// 個数をスキルきのみとして数える。
		const skillIngredientsByPokemon: CollectedIngredient[][] =
			team.map((_, index) => {
				const days = lp.workDaysByPokemon[index] ?? 0;
				const counts = new Map<string, number>();
				for (const [name, detail] of Object.entries(
					dataList[index]!.detailMap,
				)) {
					if (detail === undefined) {
						continue;
					}
					const fixed =
						skillFixedPick(detail) *
						days *
						supplyScaleOf(index, name as IngredientName);
					if (fixed > 0) {
						counts.set(name, fixed);
					}
				}
				ingredientNames.forEach((name, j) => {
					const grant =
						bonus.ingredientBonusByPokemon[index]?.[j] ?? 0;
					if (grant > 0) {
						counts.set(name, (counts.get(name) ?? 0) + grant);
					}
				});
				return [...counts.entries()]
					.map(([name, count]) => ({
						name: name as IngredientName,
						count,
					}))
					.sort((a, b) => b.count - a.count);
			});
		const skillRandomCountByPokemon = team.map((_, index) => {
			const days = lp.workDaysByPokemon[index] ?? 0;
			let sum = 0;
			for (const detail of Object.values(dataList[index]!.detailMap)) {
				sum += (detail?.skillRandom ?? 0) * days;
			}
			return sum * (args.mainProductionScales?.activations?.[index] ?? 1);
		});
		const skillBerryCountByPokemon = team.map((item, index) => {
			const days = lp.workDaysByPokemon[index] ?? 0;
			if (days <= 0) {
				return 0;
			}
			const breakdown = getBerryBurstBreakdown(item, parameter);
			if (breakdown === null) {
				return 0;
			}
			return (
				breakdown.totalBerryCount *
				(dataList[index]!.stats.skillCount ?? 0) *
				days *
				(args.mainProductionScales?.activations?.[index] ?? 1)
			);
		});
		// おてぼ効果（合計表の表示用）：割り当て日数の重なり
		// から、所持者ごとの1人ぶんの上乗せ倍率の時間重み平均を出す。
		const holderIndexes = team.flatMap((item, index) =>
			item.iv.hasHelpingBonusInActiveSubSkills ? [index] : [],
		);
		const helpingBonusEffectByPokemon = team.map((_, index) =>
			helpingBonusMarginalEffect(
				lp.workDaysByPokemon,
				holderIndexes,
				index,
			),
		);
		const { awakeHours, asleepHours } = getAwakeAsleepWindow(helpParameter);
		return {
			credit,
			main: {
				totalDays: lp.totalDays,
				workDaysByPokemon: lp.workDaysByPokemon,
				berryEnergyByPokemon: dataList.map(
					(data, index) =>
						data.stats.berryStrength *
						(lp.workDaysByPokemon[index] ?? 0) *
						(args.mainProductionScales?.berry?.[index] ?? 1),
				),
				skillEnergyByPokemon: dataList.map(
					(data, index) =>
						data.stats.skillEnergy *
						(lp.workDaysByPokemon[index] ?? 0) *
						(args.mainProductionScales?.skill?.[index] ?? 1),
				),
				teamSkillBonusEnergy: bonus.energyBonus,
				teamSkillBonusEnergyByPokemon: bonus.energyBonusByPokemon,
				// 集めた食材（表示専用）：そのシナリオの供給マップ ×
				// 割り当て日数。生産エナジーと同じ換算。
				ingredientTotalsByPokemon: dataList.map((data, index) =>
					collectedIngredientsOf({
						detailMap: data.detailMap,
						hours:
							(lp.workDaysByPokemon[index] ?? 0) *
							(awakeHours + asleepHours),
						awakeHours,
						asleepHours,
					}).map((entry) => ({
						...entry,
						count: entry.count * supplyScaleOf(index, entry.name),
					})),
				),
				deliveredIngredientEnergyByPokemon,
				surplusIngredientsByPokemon,
				deliveredIngredientsByPokemon,
				skillIngredientsByPokemon,
				skillRandomCountByPokemon,
				skillBerryCountByPokemon,
				skillActivationsByPokemon: dataList.map(
					(data, index) =>
						data.stats.skillCount *
						(lp.workDaysByPokemon[index] ?? 0) *
						(args.mainProductionScales?.activations?.[index] ?? 1),
				),
				helpingBonusEffectByPokemon,
			},
		};
	};
	// 本隊の回復量 M と自己回復の相殺。必要回復量そのものは
	// 低下総量465から全隊の顔ぶれの無料分を引いた量で、
	// buildFloor の反復で確定する。鍋隊からの回復クレジット
	// も、回復隊がまかなう残りからは本隊の
	// 回復量と同じように差し引く。
	const potCrewRecoveryCreditTotal = Math.max(
		0,
		args.potCrewRecoveryCredit?.total ?? 0,
	);
	// メンバーごとの24時間ぶん全量（按分前）。実際に数える量は
	// 下限ごとの本隊割り当て稼働日数で按分する（稼働1日以上で
	// 全量、0日で0。3食1日自動編成の按分と同じ原則で、稼働
	// しないメンバーを本隊に置くだけで回復隊の必要量が減る
	// 形を塞ぐ）。
	const rawMembers = team.map((item, index) => {
		const a = dataA[index]!;
		const b = dataB[index]!;
		const decline = a.morningVigor - a.minAwakeVigor;
		// 日中枠の振り替えスケール（3食1日自動編成）がある場合は
		// 発動回数に効かせる（スケール無しでは従来と完全一致）。
		const activationScale =
			args.mainProductionScales?.activations?.[index] ?? 1;
		const selfAmount = getSelfRecoveryAmount(item);
		const selfRecoveryPerDay =
			selfAmount === null
				? 0
				: selfAmount * b.stats.skillCount * activationScale;
		const info = getVigorRecoveryInfo(item);
		const recoveryOutputPerDay =
			info === null
				? 0
				: vigorPointsPerActivation(info, teamSize, "member") *
					b.stats.skillCount *
					activationScale;
		return {
			item,
			morningVigor: a.morningVigor,
			minAwakeVigor: a.minAwakeVigor,
			decline,
			selfRecoveryPerDay,
			recoveryOutputPerDay,
		};
	});
	/** 割り当て稼働日数で按分した本隊回復量・自己回復の合計。 */
	const proratedRecoveryTotals = (
		workDaysByPokemon: readonly number[],
	): { memberRecoveryOutput: number; selfRecoveryTotal: number } => {
		let memberRecoveryOutput = 0;
		let selfRecoveryTotal = 0;
		rawMembers.forEach((member, index) => {
			const factor = Math.min(
				1,
				Math.max(0, workDaysByPokemon[index] ?? 0),
			);
			memberRecoveryOutput += member.recoveryOutputPerDay * factor;
			selfRecoveryTotal += member.selfRecoveryPerDay * factor;
		});
		return { memberRecoveryOutput, selfRecoveryTotal };
	};
	// 回復要員（鍋要員と同じ区分線形の解き方）。残りの量ごとに解く。
	const eligible = args.crew
		.map((item) => ({ item, info: getVigorCrewRecoveryInfo(item) }))
		.filter(
			(
				entry,
			): entry is { item: PokemonBoxItem; info: VigorRecoveryInfo } =>
				entry.info !== null,
		)
		.slice(0, VIGOR_TEAM_SIZE);
	// おてつだいボーナスは連隊（鍋＋チャンス＋回復）の在籍
	// 時間の重なりで数える（重みが渡された場合）。渡されない
	// 場合は従来どおり回復隊内の所持者数だけ（本隊の人数は
	// 持ち込まない）。
	const crewHelpBonusCount = countTeamHelpingBonus(
		eligible.map((entry) => entry.item),
	);
	// 要員の生産データは下限・反復によらず同じなので、ここで
	// 1回だけ作る（従来は solveCrew のたびに作り直していた）。
	const crewMemberData = eligible.map(({ item, info }) => ({
		item,
		pointsPerActivation: vigorPointsPerActivation(info, teamSize, "crew"),
		...crewMemberProductionData(
			item,
			helpParameter,
			args.helpingBonusWeights?.get(item) ??
				new Map([[crewHelpBonusCount, 1]]),
			args.memberDataCache,
		),
	}));
	const { awakeHours, asleepHours } = getAwakeAsleepWindow(helpParameter);
	const dayHours = awakeHours + asleepHours;
	const solveCrew = (
		remainder: number,
	): Pick<
		VigorFloorResult,
		| "crewFeasible"
		| "crewHours"
		| "crewDays"
		| "crewRemainingPoints"
		| "crew"
		| "crewTotalReferenceEnergy"
	> => {
		if (remainder <= 0) {
			// 本隊の回復だけで必要量をまかなえる。
			return {
				crewFeasible: true,
				crewHours: 0,
				crewDays: 0,
				crewRemainingPoints: 0,
				crew: eligible.map(({ item, info }) => ({
					item,
					pointsPerActivation: vigorPointsPerActivation(
						info,
						teamSize,
						"crew",
					),
					hours: 0,
					referenceEnergy: 0,
					berryEnergy: 0,
					skillEnergy: 0,
					ingredients: [],
					skillIngredients: [],
					skillRandomCount: 0,
					skillBerryCount: 0,
					skillActivations: 0,
				})),
				crewTotalReferenceEnergy: 0,
			};
		}
		if (eligible.length === 0) {
			return {
				crewFeasible: false,
				crewHours: null,
				crewDays: null,
				crewRemainingPoints: remainder,
				crew: [],
				crewTotalReferenceEnergy: 0,
			};
		}
		const memberData = crewMemberData;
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
		let crewFeasible = false;
		let crewHours: number | null = null;
		let crewRemainingPoints = 0;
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
		const crewResults: VigorCrewMemberResult[] = memberData.map((data) => {
			const awakeUsed = Math.min(workHours, awakeHours);
			const asleepUsed = Math.max(0, workHours - awakeHours);
			const referenceEnergy =
				(awakeHours > 0
					? (data.awakeEnergy * awakeUsed) / awakeHours
					: 0) +
				(asleepHours > 0
					? (data.asleepEnergy * asleepUsed) / asleepHours
					: 0);
			const split = splitProratedEnergy(
				data,
				workHours,
				awakeHours,
				asleepHours,
			);
			return {
				item: data.item,
				pointsPerActivation: data.pointsPerActivation,
				hours: workHours,
				referenceEnergy,
				berryEnergy: split.berry,
				skillEnergy: split.skill,
				ingredients: collectedIngredientsOf({
					detailMap: data.detailMap,
					awakeDetailMap: data.awakeDetailMap,
					hours: workHours,
					awakeHours,
					asleepHours,
				}),
				...skillProductionOf({
					item: data.item,
					detailMap: data.detailMap,
					awakeDetailMap: data.awakeDetailMap,
					hours: workHours,
					awakeHours,
					asleepHours,
					activations:
						data.awakeRate * Math.min(workHours, awakeHours) +
						data.asleepRate * Math.max(0, workHours - awakeHours),
					parameter: helpParameter,
				}),
			};
		});
		return {
			crewFeasible,
			crewHours,
			crewDays:
				crewFeasible && crewHours !== null
					? (eligible.length * crewHours) / 24
					: null,
			crewRemainingPoints,
			crew: crewResults,
			crewTotalReferenceEnergy: crewResults.reduce(
				(sum, member) => sum + member.referenceEnergy,
				0,
			),
		};
	};
	const buildFloor = (
		floor: number,
		dataList: PokedayMemberScenarioData[],
		bonusParameter: StrengthParameter,
		achievedMinVigor: number | null,
	): VigorFloorResult => {
		// 必要回復量は低下総量465から全隊の顔ぶれの無料分を
		// 引いた量。本隊・回復隊・すきま隊の稼働自体が必要量に
		// 依存する循環があるため、まず本隊・回復隊・すきま隊の
		// 全員が十分働く前提で1回解き、その稼働で必要量を
		// 確定して解き直す。本隊の回復量・自己回復の按分も
		// 本隊の割り当て日数に依存し、回復隊の稼働→あまり食材
		// クレジット→本隊日数と循環するため、同じ反復の中で
		// 最終稼働に合わせる（最大5回、必要量と按分量の変化が
		// どちらも十分小さくなったら打ち切る。回復・自己回復
		// 持ちがいない編成や全員1日以上働く編成では1回で終わる）。
		const otherFaceWorkDays = args.otherFaceWorkDays ?? [];
		const fillerItems = (args.fillerFace?.crew ?? []).map((entry) =>
			entry instanceof PokemonBoxItem ? entry : entry.item,
		);
		let face = calculateVigorRequiredRecovery(floor, [
			...otherFaceWorkDays,
			...team.map((item) => ({ item, days: 1 })),
			...eligible.map(({ item }) => ({ item, days: 1 })),
			...fillerItems.map((item) => ({ item, days: 1 })),
		]);
		// 按分量の初期値は全員十分働く前提（顔ぶれの初期値と同じ）。
		let recoveryTotals = proratedRecoveryTotals(team.map(() => 1));
		// すきま隊の回復出力は余り時間（回復隊の稼働に依存）で
		// 決まる循環のため、0から始めて同じ反復で最終稼働に
		// 合わせる。稼働0なら出力も0に確定する。
		let fillerRecoveryOutput = 0;
		for (let iteration = 0; iteration < 5; iteration++) {
			const requiredRecovery = face.requiredRecovery;
			// 自己回復の相殺・本隊の回復量・鍋隊からのクレジット・
			// すきま隊の回復出力を差し引いた残りを回復隊がまかなう。
			const remainder = Math.max(
				0,
				requiredRecovery -
					recoveryTotals.selfRecoveryTotal -
					recoveryTotals.memberRecoveryOutput -
					potCrewRecoveryCreditTotal -
					fillerRecoveryOutput,
			);
			const crewResult = solveCrew(remainder);
			// マイナス稼働クレジットの対象は鍋隊・チャンス隊
			// （呼び出し側から渡される）と、この下限の回復隊。
			const creditMembers =
				args.otherCrewSurplusMembers === undefined
					? null
					: [...args.otherCrewSurplusMembers, ...crewResult.crew];
			const { main, credit } = scenarioMain(
				bonusParameter,
				dataList,
				creditMembers,
			);
			{
				// 実際の稼働で顔ぶれの無料分と按分量を数え直し、
				// どちらかが動く場合は解き直す。すきま隊の割り当ては
				// 余り時間（5人日 − 本隊 − 他隊 − 回復隊）から出す。
				const crewWorkDays = crewResult.crew.reduce(
					(sum, member) => sum + member.hours / 24,
					0,
				);
				const fillerMembers =
					args.fillerFace === undefined || main.totalDays === null
						? []
						: calculateFillerCrewResult({
								remainingDays: Math.max(
									0,
									5 -
										main.totalDays -
										args.fillerFace
											.usedDaysExcludingMainAndVigor -
										crewWorkDays,
								),
								crew: args.fillerFace.crew,
								helpParameter,
								dishParameter: args.fillerFace.dishParameter,
								helpingBonusExpectedCount:
									args.fillerFace.helpingBonusExpectedCount,
								memberDataCache: args.memberDataCache,
								effectContext: args.fillerFace.effectContext,
							}).members;
				const fillerWorkDays: VigorFaceWorkDay[] = fillerMembers.map(
					(member) => ({
						item: member.item,
						days: member.hours / 24,
					}),
				);
				const derivedFillerRecovery = fillerRecoveryPointsOf(
					fillerMembers,
					teamSize,
				);
				const actualFace = calculateVigorRequiredRecovery(floor, [
					...otherFaceWorkDays,
					...team.map((item, index) => ({
						item,
						days: main.workDaysByPokemon[index] ?? 0,
					})),
					...crewResult.crew.map((member) => ({
						item: member.item,
						days: member.hours / 24,
					})),
					...fillerWorkDays,
				]);
				const derivedTotals = proratedRecoveryTotals(
					main.workDaysByPokemon,
				);
				const faceChanged =
					Math.abs(actualFace.requiredRecovery - requiredRecovery) >
					1e-9;
				const totalsChanged =
					Math.abs(
						derivedTotals.memberRecoveryOutput -
							recoveryTotals.memberRecoveryOutput,
					) > 1e-9 ||
					Math.abs(
						derivedTotals.selfRecoveryTotal -
							recoveryTotals.selfRecoveryTotal,
					) > 1e-9;
				const fillerRecoveryChanged =
					Math.abs(derivedFillerRecovery - fillerRecoveryOutput) >
					Math.max(1e-9, 0.001 * derivedFillerRecovery);
				face = actualFace;
				if (
					(faceChanged || totalsChanged || fillerRecoveryChanged) &&
					iteration < 4
				) {
					recoveryTotals = derivedTotals;
					fillerRecoveryOutput = derivedFillerRecovery;
					continue;
				}
			}
			return {
				floor,
				requiredRecovery,
				faceFreeAllowance: face.faceFreeAllowance,
				faceCount: face.faceCount,
				memberRecoveryOutput: recoveryTotals.memberRecoveryOutput,
				selfRecoveryTotal: recoveryTotals.selfRecoveryTotal,
				fillerRecoveryOutput,
				remainder,
				...crewResult,
				main,
				surplusWorkCredit: credit,
				achievedMinVigor,
			};
		}
		// 到達しない（反復は最大5回で必ず return する）。
		throw new Error("unreachable");
	};
	const achievedMin61 = args.maintain95Only
		? null
		: dataF61.length === 0
			? null
			: Math.min(...dataF61.map((data) => data.minAwakeVigor));
	const maintain95 = buildFloor(95, dataB, scenarioParameterB, 100);
	const maintain61 = args.maintain95Only
		? emptyFloor(FLOOR61)
		: buildFloor(FLOOR61, dataF61, scenarioParameterA, achievedMin61);
	// 回復隊なしの曲線は、発生源の回復を95維持の割り当て稼働
	// 日数で按分してから作る（稼働0日のメンバーの回復で
	// 底上げしない）。
	const noCrew = args.maintain95Only
		? { main: emptyMain, credit: emptySurplusWorkCredit() }
		: scenarioMain(
				scenarioParameterA,
				buildDataN(
					team.map((_, index) =>
						Math.min(
							1,
							Math.max(
								0,
								maintain95.main.workDaysByPokemon[index] ?? 0,
							),
						),
					),
				),
				args.otherCrewSurplusMembers ?? null,
			);
	// 表示用のメンバー内訳は95維持の割り当て稼働日数で按分した量。
	const members: VigorMemberDetail[] = rawMembers.map((member, index) => {
		const factor = Math.min(
			1,
			Math.max(0, maintain95.main.workDaysByPokemon[index] ?? 0),
		);
		return {
			...member,
			selfRecovery: member.selfRecoveryPerDay * factor,
			recoveryOutput: member.recoveryOutputPerDay * factor,
		};
	});
	return {
		hasTeam: true,
		teamSize,
		memberRecoveryOutput: maintain95.memberRecoveryOutput,
		members,
		potCrewRecoveryCredit: potCrewRecoveryCreditTotal,
		potCrewRecoveryMembers:
			potCrewRecoveryCreditTotal > 0
				? (args.potCrewRecoveryCredit?.members ?? [])
				: [],
		maintain95,
		maintain61,
		noCrewMain: noCrew.main,
		noCrewSurplusWorkCredit: noCrew.credit,
	};
}

/**
 * 鍋枠と元気維持枠をセットで計算する。
 *
 * 背景：マイナスのスキル（料理パワーアップS（マイナス））は
 * 鍋拡張（getSkillValue）と条件つき元気回復（getSkillSubValue）
 * の二成分を持つ。本隊にいる場合は両方の枠で数えられている
 * （割り当て稼働で按分済み）が、鍋隊に置くと元気回復分が
 * 元気維持枠に届かない。マイナスは鍋隊でのみ選択可能とし
 * （回復隊では選択不可。getVigorCrewRecoveryInfo 参照）、
 * 鍋隊のマイナスの回復分を元気維持枠へクレジットとして渡す
 * （マジカルフレイムが鍋隊でのみ選択可でチャンス分を計上する
 * 方式と同じ）。相方条件（自分以外のプラス／マイナス持ちが
 * チームにいること）は、元気維持枠の従来の扱いに合わせて
 * 無条件に計上する。
 *
 * 計算は逐次で完結する：回復隊から鍋枠へのクレジット経路が
 * 無いため、まず鍋隊を解き、その最終稼働時間 T のあいだの
 * 発動回数（期待値）で回復クレジットを確定してから、回復隊を
 * 解く。反復も「クレジットなし稼働を根拠にする」近似も不要で、
 * クレジットは実際に働く時間に比例する。鍋隊が本隊クレジット
 * 等でまかなえて働かないときはクレジットも 0 になる。
 * 乱数はなく決定的で、鍋隊に回復成分を持つメンバーがいない
 * 場合はクレジット 0 で、従来の単独計算（鍋隊の顔ぶれを
 * 必要回復量の無料分に入れる点だけ追加）と一致する。
 */
export function calculatePotVigorPair(args: {
	pot: Parameters<typeof calculatePotCrewResult>[0];
	vigor: Parameters<typeof calculateVigorMaintenanceResult>[0];
}): { potResult: PotCrewResult; vigorResult: VigorMaintenanceResult } {
	// マイナス稼働クレジット（otherCrewSurplusMembers）は
	// チャンス隊の結果が確定してから applySurplusWorkCredit で
	// 適用する。ここでは途中計算に混ざらないよう外す。
	const { otherCrewSurplusMembers: _ignored, ...vigorArgs } = args.vigor;
	// 1. 鍋隊を解く（回復隊からのクレジットは無い）。
	const potResult = calculatePotCrewResult(args.pot);
	const helpParameter = args.vigor.helpParameter;
	const { awakeHours, asleepHours } = getAwakeAsleepWindow(helpParameter);
	// 要員1匹の、T 時間働いたときの推定発動回数（期待値）。
	// 区分線形レート（起きている時間帯／寝ている時間帯）で按分する。
	// 発動回数の按分にもおてつだいボーナスを反映する。連隊の
	// 重みが渡されている場合はそのレートで、渡されていない
	// 場合は鍋隊の中の所持者数で数える。
	const potCrewHelpBonusCount = countTeamHelpingBonus(
		potResult.members.map((member) => member.item),
	);
	const activationsAt = (
		item: PokemonBoxItem,
		hours: number,
		weights: HelpingBonusCountWeights,
	): number => {
		if (hours <= 0) {
			return 0;
		}
		const data = crewMemberProductionData(
			item,
			helpParameter,
			weights,
			args.pot.memberDataCache ?? args.vigor.memberDataCache,
		);
		return (
			data.awakeRate * Math.min(hours, awakeHours) +
			data.asleepRate * Math.max(0, hours - awakeHours)
		);
	};
	// 2. 鍋隊メンバーの元気回復の副成分を、鍋隊の最終稼働
	// 時間 T（到達不能なら24時間）で按分してクレジット確定。
	const recoveryMembers: VigorPotCreditMember[] = [];
	const potHours = potResult.members[0]?.hours ?? 0;
	for (const member of potResult.members) {
		const info = getVigorRecoveryInfo(member.item);
		if (info === null) {
			continue;
		}
		const activations = activationsAt(
			member.item,
			potHours,
			args.pot.helpingBonusWeights?.get(member.item) ??
				new Map([[potCrewHelpBonusCount, 1]]),
		);
		if (activations <= 0) {
			continue;
		}
		const pointsPerActivation = vigorPointsPerActivation(
			info,
			args.vigor.team.length,
			"crew",
		);
		recoveryMembers.push({
			item: member.item,
			pointsPerActivation,
			activations,
			points: pointsPerActivation * activations,
		});
	}
	const recoveryTotal = recoveryMembers.reduce(
		(sum, member) => sum + member.points,
		0,
	);
	// 3. 回復隊を解く。必要回復量の顔ぶれには鍋隊の最終稼働を
	// 入れる（最終計算は applySurplusWorkCredit で確定した
	// 稼働に差し替える）。
	const vigorResult = calculateVigorMaintenanceResult({
		...vigorArgs,
		otherFaceWorkDays: [
			...(vigorArgs.otherFaceWorkDays ?? []),
			...potResult.members.map((member) => ({
				item: member.item,
				days: member.hours / 24,
			})),
		],
		...(recoveryTotal > 0
			? {
					potCrewRecoveryCredit: {
						total: recoveryTotal,
						members: recoveryMembers,
					},
				}
			: {}),
	});
	return { potResult, vigorResult };
}

/**
 * 他隊のあまり食材によるマイナス稼働クレジットを、確定済みの
 * 元気維持結果へ適用する。
 *
 * チャンス隊の結果は鍋隊の結果（マジカルフレイムの発生源）が
 * 確定しないと出せないため、クレジットの適用は
 * calculatePotVigorPair の後段で行う。鍋隊からの回復
 * クレジットは pair で確定した量をそのまま引き継ぎ、
 * 元気維持だけをクレジット込みで計算し直す。あわせて、
 * 確定した鍋隊・チャンス隊・夜間隊・すきま隊の顔ぶれを
 * 渡すことで、必要回復量の無料分も最終の稼働で確定する。
 * 対象になる要員も顔ぶれの指定も無い場合は、渡された
 * 結果をそのまま返す。
 */
export function applySurplusWorkCredit(args: {
	/** 元気維持の計算引数（pair に渡したものと同じ）。 */
	vigor: Parameters<typeof calculateVigorMaintenanceResult>[0];
	/** pair で確定した元気維持結果（回復クレジットの引き継ぎ元）。 */
	vigorResult: VigorMaintenanceResult;
	/** 鍋隊・チャンス隊の要員結果（合計表に渡すのと同じオブジェクト）。 */
	otherCrewSurplusMembers: readonly {
		ingredients: CollectedIngredient[];
	}[];
	/**
	 * 確定した鍋隊・チャンス隊・夜間隊の顔ぶれの稼働日数
	 * （必要回復量の無料分の材料）。渡すと、クレジット対象が
	 * 無くても最終の顔ぶれで計算し直す。
	 */
	otherFaceWorkDays?: readonly VigorFaceWorkDay[];
	/** すきま隊の顔ぶれ（必要回復量の無料分の材料）。 */
	fillerFace?: VigorFillerFaceInput;
}): VigorMaintenanceResult {
	if (
		!args.vigorResult.hasTeam ||
		(args.otherCrewSurplusMembers.length === 0 &&
			args.vigor.crew.length === 0 &&
			args.otherFaceWorkDays === undefined &&
			args.fillerFace === undefined)
	) {
		return args.vigorResult;
	}
	return calculateVigorMaintenanceResult({
		...args.vigor,
		potCrewRecoveryCredit: {
			total: args.vigorResult.potCrewRecoveryCredit,
			members: args.vigorResult.potCrewRecoveryMembers,
		},
		otherCrewSurplusMembers: args.otherCrewSurplusMembers,
		// 最終の顔ぶれが明示されなければ、元の引数の顔ぶれを
		// そのまま引き継ぐ（渡し忘れで無料分が消えないように）。
		otherFaceWorkDays:
			args.otherFaceWorkDays ?? args.vigor.otherFaceWorkDays,
		fillerFace: args.fillerFace ?? args.vigor.fillerFace,
	});
}

/** 連隊（鍋＋チャンス＋回復）の計算結果一式。 */
export type SupportCrewsResult = {
	potResult: PotCrewResult;
	chanceResult: ChanceCrewResult;
	/** マイナス稼働クレジット適用後の元気維持結果。 */
	vigorResult: VigorMaintenanceResult;
	/** マイナス稼働クレジット適用前（鍋隊→回復隊クレジット確定直後）の結果。 */
	vigorBaseResult: VigorMaintenanceResult;
	/**
	 * 連隊メンバーと稼働時間（95維持基準。すきま隊の期待
	 * 所持者数の母集団や顔ぶれの材料に使う）。
	 */
	supportMembers: {
		role: SupportCrewRole;
		item: PokemonBoxItem;
		hours: number;
	}[];
	/** 連隊おてぼの反復回数（1なら反復なし＝従来計算）。 */
	iterations: number;
	/**
	 * シナリオごとのすきま隊結果（fillerFace を渡した場合だけ）。
	 * 鍋クレジット・回復出力の循環を解いた最終解の余り時間で
	 * 割り当てたもの。表示・評価はこれを使うと一致する。
	 */
	fillerResults?: Record<CombinedScenario, FillerCrewResult>;
	/** すきま隊の鍋クレジットのうち鍋隊必要量に充当した量。 */
	fillerPotCredit: number;
};

/**
 * 連隊（鍋隊2枠＋チャンス隊2枠＋回復隊1枠＝最大5枠）の
 * おてつだいボーナスを、本隊と同じ「在籍時間の重なり」
 * モデルで計算する入口。
 *
 * 各隊の稼働時間 T は生産レートで決まり、レートは連隊内の
 * 所持者が働いている時間の重なりで決まるため、反復で解く：
 * 1回目は従来どおり隊内の所持者数だけで解き、その稼働時間
 * から連隊の重なり（メンバーごとの有効人数の重み）を出して
 * 解き直す。稼働時間と重みの変化が十分小さくなったら打ち
 * 切る（最大5回）。連隊内に所持者がいない場合や、重みが
 * 隊内人数と一致する場合は1回で終わり、従来の計算と完全に
 * 一致する。本隊・夜間隊との間ではおてぼは効かない
 * （本隊は本隊内、夜間隊は夜間隊内）。
 *
 * 回復隊の重みは95維持の稼働で決め、61維持にも同じ重みを
 * 使う（鍋・チャンスの数字がシナリオ共通のため）。
 * 同一個体が連隊内の複数隊にいる場合は、各隊の区間で
 * それぞれ在席として数える（所持者なら各区間で1人分。
 * 上限5は区間ごとに適用）。
 *
 * すきま隊の顔ぶれ（fillerFace）の期待所持者数は、本隊の
 * 稼働（mainWorkHours）と連隊の稼働からここで確定して
 * 元気維持の最終計算に渡す（充当順・モード判定を表示計算と
 * 揃えるため）。
 */
export function calculateSupportCrews(args: {
	pot: Omit<
		Parameters<typeof calculatePotCrewResult>[0],
		"helpingBonusWeights" | "memberDataCache" | "fillerCredit"
	>;
	chance: Omit<
		Parameters<typeof calculateChanceCrewResult>[0],
		"potTeamChance" | "helpingBonusWeights" | "memberDataCache"
	>;
	vigor: Omit<
		Parameters<typeof calculateVigorMaintenanceResult>[0],
		"helpingBonusWeights" | "memberDataCache" | "fillerFace"
	>;
	/**
	 * 鍋・チャンス以外のマイナス稼働クレジット対象（夜間隊の
	 * 要員結果など）。鍋・チャンス分はここで加える。
	 */
	extraSurplusMembers?: readonly { ingredients: CollectedIngredient[] }[];
	/**
	 * 鍋・チャンス以外の顔ぶれの稼働日数（夜間隊など）。
	 * 鍋・チャンス分はここで加える。
	 */
	extraFaceWorkDays?: readonly VigorFaceWorkDay[];
	/**
	 * すきま隊の顔ぶれ（期待所持者数と鍋・チャンスの使用日数は
	 * ここで確定する。extraUsedDays は夜間隊の使用日数）。
	 */
	fillerFace?: Omit<
		VigorFillerFaceInput,
		| "helpingBonusExpectedCount"
		| "usedDaysExcludingMainAndVigor"
		| "effectContext"
	> & { extraUsedDays?: number };
	/** 本隊メンバーの稼働時間（すきま隊の期待所持者数の母集団）。 */
	mainWorkHours?: readonly { item: PokemonBoxItem; hours: number }[];
	/** 要員生産データのキャッシュ（同じおてつだい条件で使い回す）。 */
	memberDataCache?: CrewMemberDataCache;
}): SupportCrewsResult {
	const memberDataCache = args.memberDataCache ?? new Map();
	// 連隊の対象メンバー（各隊の対象スキル持ち・枠数まで）。
	// 各隊の結果関数の eligible の切り出しと同じ規則。
	const eligibleByRole: Record<SupportCrewRole, PokemonBoxItem[]> = {
		pot: args.pot.crew
			.filter((item) => getPotExpansionAmount(item) !== null)
			.slice(0, POT_TEAM_SIZE),
		chance: args.chance.crew
			.filter((item) => getChanceCrewAmount(item) !== null)
			.slice(0, CHANCE_TEAM_SIZE),
		vigor: args.vigor.crew
			.filter((item) => isVigorCrewCandidate(item))
			.slice(0, VIGOR_TEAM_SIZE),
	};
	const roles: SupportCrewRole[] = ["pot", "chance", "vigor"];
	const hasHolder = roles.some((role) =>
		eligibleByRole[role].some(
			(item) => item.iv.hasHelpingBonusInActiveSubSkills,
		),
	);
	// 隊内人数だけの重み（1回目・従来計算）。
	const ownWeights = (): SupportHelpingBonusWeights => {
		const weights: SupportHelpingBonusWeights = {};
		for (const role of roles) {
			const count = countTeamHelpingBonus(eligibleByRole[role]);
			weights[role] = new Map(
				eligibleByRole[role].map((item) => [
					item,
					new Map([[count, 1]]),
				]),
			);
		}
		return weights;
	};
	type PassResult = Omit<SupportCrewsResult, "iterations">;
	const recipientCache: NightRecipientYieldCache = new Map();
	// すきま隊の効果文脈（レート近似の材料）。鍋・回復の換算率と
	// 上限は現在の連隊解から出す近似で、評価本体は反復で解く。
	const buildEffectContext = (
		potResult: PotCrewResult,
		supportMembers: SupportCrewsResult["supportMembers"],
		vigorBaseResult: VigorMaintenanceResult,
	): FillerEffectContext => {
		const potExpansion = potResult.members.reduce(
			(sum, member) =>
				sum + member.amountPerActivation * member.skillActivations,
			0,
		);
		const potCrewDays =
			potResult.members.reduce((sum, member) => sum + member.hours, 0) /
			24;
		const vigorCrew = vigorBaseResult.maintain95.crew;
		const vigorCrewPoints = vigorCrew.reduce(
			(sum, member) =>
				sum + member.pointsPerActivation * member.skillActivations,
			0,
		);
		const vigorCrewDays =
			vigorCrew.reduce((sum, member) => sum + member.hours, 0) / 24;
		return {
			mealFinalEnergies:
				args.chance.mealFinalEnergies ??
				CHANCE_MEAL_HOURS.map(() => args.chance.finalEnergy),
			baseChanceSources: [
				...(args.chance.mainTeamChance ?? []),
				...potResult.mysticalFireChanceSources,
				...(args.chance.nightTeamChance ?? []),
			],
			recipientEntries: [
				...(args.mainWorkHours ?? []).map((entry) => ({
					...entry,
					helpBonusCount: countTeamHelpingBonus(
						(args.mainWorkHours ?? []).map((main) => main.item),
					),
				})),
				...supportMembers.map((member) => ({
					item: member.item,
					hours: member.hours,
					helpBonusCount: countTeamHelpingBonus(
						supportMembers
							.filter((entry) => entry.role === member.role)
							.map((entry) => entry.item),
					),
				})),
				...(args.extraFaceWorkDays ?? []).map((entry) => ({
					item: entry.item,
					hours: entry.days * 24,
					helpBonusCount: countTeamHelpingBonus(
						(args.extraFaceWorkDays ?? []).map((extra) => extra.item),
					),
				})),
			],
			recipientCache,
			recoveryTeamSize: args.vigor.team.length,
			potCreditCap: Math.max(
				0,
				potResult.dayRequirement - potResult.mainTeamCredit,
			),
			potExpansionPerWorkDay:
				potCrewDays > 0 && potExpansion > 0
					? potExpansion / potCrewDays
					: undefined,
			vigorRecoveryCap:
				vigorBaseResult.maintain95.remainder +
				vigorBaseResult.maintain95.fillerRecoveryOutput +
				vigorCrewPoints,
			vigorPointsPerWorkDay:
				vigorCrewDays > 0 && vigorCrewPoints > 0
					? vigorCrewPoints / vigorCrewDays
					: undefined,
		};
	};
	// full=false の途中パスでは、あまり食材のマイナス稼働
	// クレジット（元気維持の解き直し）を省き、稼働時間の
	// 推定だけを行う（最終パスで必ず full にする）。
	const runPass = (
		weights: SupportHelpingBonusWeights,
		full: boolean,
		fillerPotCreditEstimate: number,
	): PassResult => {
		const vigorArgs = {
			...args.vigor,
			helpingBonusWeights: weights.vigor,
			memberDataCache,
		};
		const { potResult, vigorResult: vigorBaseResult } =
			calculatePotVigorPair({
				pot: {
					...args.pot,
					fillerCredit: fillerPotCreditEstimate,
					helpingBonusWeights: weights.pot,
					memberDataCache,
				},
				vigor: vigorArgs,
			});
		const chanceResult = calculateChanceCrewResult({
			...args.chance,
			potTeamChance: potResult.mysticalFireChanceSources,
			helpingBonusWeights: weights.chance,
			memberDataCache,
		});
		const supportMembers: SupportCrewsResult["supportMembers"] = [
			...potResult.members.map((member) => ({
				role: "pot" as const,
				item: member.item,
				hours: member.hours,
			})),
			...chanceResult.members.map((member) => ({
				role: "chance" as const,
				item: member.item,
				hours: member.hours,
			})),
			...(vigorBaseResult.hasTeam
				? vigorBaseResult.maintain95.crew.map((member) => ({
						role: "vigor" as const,
						item: member.item,
						hours: member.hours,
					}))
				: []),
		];
		const vigorResult = full
			? applySurplusWorkCredit({
			vigor: vigorArgs,
			vigorResult: vigorBaseResult,
			otherCrewSurplusMembers: [
				...potResult.members,
				...chanceResult.members,
				...(args.extraSurplusMembers ?? []),
			],
			otherFaceWorkDays: [
				...potResult.members.map((member) => ({
					item: member.item,
					days: member.hours / 24,
				})),
				...chanceResult.members.map((member) => ({
					item: member.item,
					days: member.hours / 24,
				})),
				...(args.extraFaceWorkDays ?? []),
			],
			fillerFace:
				args.fillerFace === undefined
					? undefined
					: {
							crew: args.fillerFace.crew,
							dishParameter: args.fillerFace.dishParameter,
							usedDaysExcludingMainAndVigor:
								potResult.members.reduce(
									(sum, member) => sum + member.hours,
									0,
								) /
									24 +
								chanceResult.totalCrewHours / 24 +
								(args.fillerFace.extraUsedDays ?? 0),
							helpingBonusExpectedCount:
								fillerHelpingBonusExpectedCount({
									fillerItems: args.fillerFace.crew.map(
										(entry) =>
											entry instanceof PokemonBoxItem
												? entry
												: entry.item,
									),
									pool: [
										...(args.mainWorkHours ?? []),
										...supportMembers,
									],
								}),
							effectContext: buildEffectContext(
								potResult,
								supportMembers,
								vigorBaseResult,
							),
						},
				})
			: vigorBaseResult;
		// シナリオごとのすきま隊（最終パスのみ）。余り時間は
		// 5人日から本隊・鍋・チャンス・回復・夜間の使用日数を
		// 引いた残りで、鍋クレジット・回復出力の循環は外側と
		// 元気維持側の反復で解いた最終解を使う。
		const fillerResults: PassResult["fillerResults"] =
			!full || args.fillerFace === undefined
				? undefined
				: (() => {
						const effectContext = buildEffectContext(
							potResult,
							supportMembers,
							vigorBaseResult,
						);
						const fillerForScenario = (
							main: VigorScenarioMain,
							crew: VigorCrewMemberResult[],
						): FillerCrewResult => {
							const usedDays =
								main.totalDays === null
									? null
									: main.totalDays +
										potResult.members.reduce(
											(sum, member) => sum + member.hours,
											0,
										) /
											24 +
										chanceResult.totalCrewHours / 24 +
										crew.reduce(
											(sum, member) => sum + member.hours,
											0,
										) /
											24 +
										(args.fillerFace?.extraUsedDays ?? 0);
							return calculateFillerCrewResult({
								remainingDays:
									usedDays === null
										? null
										: Math.max(0, 5 - usedDays),
								crew: args.fillerFace!.crew,
								helpParameter: args.pot.helpParameter,
								dishParameter: args.fillerFace!.dishParameter,
								helpingBonusExpectedCount:
									fillerHelpingBonusExpectedCount({
										fillerItems: args.fillerFace!.crew.map(
											(entry) =>
												entry instanceof PokemonBoxItem
													? entry
													: entry.item,
										),
										pool: [
											...args.vigor.team.map((item, index) => ({
												item,
												hours:
													(main.workDaysByPokemon[index] ?? 0) *
													24,
											})),
											...potResult.members,
											...chanceResult.members,
											...crew,
										],
									}),
								memberDataCache,
								effectContext,
							});
						};
						return {
							maintain95: fillerForScenario(
								vigorResult.maintain95.main,
								vigorResult.maintain95.crew,
							),
							maintain61: fillerForScenario(
								vigorResult.maintain61.main,
								vigorResult.maintain61.crew,
							),
							noRecovery: fillerForScenario(vigorResult.noCrewMain, []),
						};
					})();
		return {
			potResult,
			chanceResult,
			vigorResult,
			vigorBaseResult,
			supportMembers,
			fillerResults,
			fillerPotCredit: potResult.fillerCredit,
		};
	};
	// 連隊の稼働時間から、メンバーごとの有効人数の重みを出す
	// （本隊の helpingBonusWeightsByCount と同じ区間分割。
	// 稼働0のメンバーはフル人数に倒すが、生産は稼働0で消える）。
	const weightsFromHours = (
		supportMembers: SupportCrewsResult["supportMembers"],
	): SupportHelpingBonusWeights => {
		const hoursList = supportMembers.map((member) => member.hours);
		const holderIndexes = supportMembers.flatMap((member, index) =>
			member.item.iv.hasHelpingBonusInActiveSubSkills ? [index] : [],
		);
		const fullCount = Math.min(5, holderIndexes.length);
		const weightsList = helpingBonusWeightsByCount(
			hoursList,
			holderIndexes,
			fullCount,
		);
		const weights: SupportHelpingBonusWeights = {};
		supportMembers.forEach((member, index) => {
			let byRole = weights[member.role] as
				| Map<PokemonBoxItem, HelpingBonusCountWeights>
				| undefined;
			if (byRole === undefined) {
				byRole = new Map();
				weights[member.role] = byRole;
			}
			byRole.set(member.item, weightsList[index]!);
		});
		return weights;
	};
	const weightsDifference = (
		a: SupportHelpingBonusWeights,
		b: SupportHelpingBonusWeights,
	): number => {
		let max = 0;
		for (const role of roles) {
			for (const item of eligibleByRole[role]) {
				const weightsA = a[role]?.get(item);
				const weightsB = b[role]?.get(item);
				const counts = new Set([
					...(weightsA?.keys() ?? []),
					...(weightsB?.keys() ?? []),
				]);
				for (const count of counts) {
					max = Math.max(
						max,
						Math.abs(
							(weightsA?.get(count) ?? 0) -
								(weightsB?.get(count) ?? 0),
						),
					);
				}
			}
		}
		return max;
	};
	// 連隊おてぼの反復（鍋クレジット見積もりを固定して解く）。
	const solveSupport = (
		fillerPotCreditEstimate: number,
	): SupportCrewsResult => {
		let appliedWeights = ownWeights();
		let result = runPass(
			appliedWeights,
			!hasHolder,
			fillerPotCreditEstimate,
		);
		let full = !hasHolder;
		let iterations = 1;
		if (hasHolder) {
			const MAX_ITERATIONS = 5;
			while (iterations < MAX_ITERATIONS) {
				const targetWeights = weightsFromHours(result.supportMembers);
				if (weightsDifference(appliedWeights, targetWeights) <= 1e-9) {
					break;
				}
				const previousHours = result.supportMembers.map(
					(member) => member.hours,
				);
				appliedWeights = targetWeights;
				iterations += 1;
				full = iterations >= MAX_ITERATIONS;
				result = runPass(appliedWeights, full, fillerPotCreditEstimate);
				// 稼働時間の変化が十分小さい場合は打ち切る（重みの
				// 変化も次回判定でほぼ止まる）。
				const hoursChange = Math.max(
					0,
					...result.supportMembers.map((member, index) => {
						const previous = previousHours[index] ?? 0;
						return previous > 0
							? Math.abs(member.hours - previous) / previous
							: Math.abs(member.hours - previous);
					}),
				);
				if (hoursChange < 0.001) {
					break;
				}
			}
			if (!full) {
				// 最終パス：確定した重みでマイナス稼働クレジットまで
				// 含めて解き直す（稼働時間は途中パスと一致する）。
				result = runPass(appliedWeights, true, fillerPotCreditEstimate);
			}
		}
		return { ...result, iterations };
	};
	// すきま隊の鍋クレジットの循環：クレジットで鍋隊が短く
	// なると余り時間が増えてすきま隊が長くなり、クレジットも
	// 増える。95維持のすきま割り当てからクレジットを導き直す
	// 反復で解く（最大5回、変化0.1%未満で打ち切り）。鍋持ちが
	// すきま隊にいない編成では反復を回さず従来と完全一致する。
	const fillerHasPotHolder = (args.fillerFace?.crew ?? []).some(
		(entry) => {
			const item = entry instanceof PokemonBoxItem ? entry : entry.item;
			const modeSelection =
				entry instanceof PokemonBoxItem
					? undefined
					: entry.modeSelection;
			return (
				modeSelection !== "sneaky" &&
				getPotExpansionAmount(item) !== null
			);
		},
	);
	if (!fillerHasPotHolder) {
		return solveSupport(0);
	}
	let estimate = 0;
	let result = solveSupport(estimate);
	for (let iteration = 0; iteration < 5; iteration++) {
		const derived =
			result.fillerResults === undefined
				? 0
				: fillerPotCreditOf(result.fillerResults.maintain95.members);
		if (
			Math.abs(derived - estimate) <=
			Math.max(1e-9, 0.001 * derived)
		) {
			break;
		}
		estimate = derived;
		result = solveSupport(estimate);
	}
	// 稼働0のすきま隊員にクレジットが残る形では終わらない：
	// 最終割り当てでクレジットが0なのに見積もりが残っていたら
	// 0で解き直す（余り時間はさらに減るため割り当ては0のまま）。
	const finalDerived =
		result.fillerResults === undefined
			? 0
			: fillerPotCreditOf(result.fillerResults.maintain95.members);
	if (finalDerived <= 1e-12 && estimate > 1e-12) {
		result = solveSupport(0);
	}
	return result;
}

/** すきま隊計算への入力（枠番号と枠ごとのモード選択つき）。 */
export type FillerCrewMemberInput = {
	item: PokemonBoxItem;
	/** 保存上の枠番号（0始まり）。省略時は入力順。 */
	slotIndex?: number;
	/** モード選択。省略時は自動。 */
	modeSelection?: FillerCrewModeSelection;
};

export type FillerCrewMemberResult = {
	item: PokemonBoxItem;
	/** 保存上の枠番号（0始まり）。 */
	slotIndex: number;
	/** その枠のモード選択（自動／手動固定）。 */
	modeSelection: FillerCrewModeSelection;
	/** 実際に採用されたモード（自動なら高い方）。 */
	mode: FillerCrewMode;
	/**
	 * 採用モードの1時間あたりエナジー（24時間ぶん ÷ 24）。
	 * 余り時間の充当優先順位はこの値の降順。
	 */
	energyPerHour: number;
	/** この要員の稼働時間（時間、0〜24）。 */
	hours: number;
	/**
	 * この要員のエナジー（採用モードで中身が変わる）。
	 * - "sneaky"：きのみエナジーのみ（スキル抽選なし）。
	 * - "draw"：きのみ＋スキルエナジー＋隙間食材のエナジー。
	 */
	referenceEnergy: number;
	/** エナジーのうち、きのみ分（合計表用）。 */
	berryEnergy: number;
	/** エナジーのうち、スキル分（合計表用）。 */
	skillEnergy: number;
	/**
	 * うち鍋の隙間食材ぶんのエナジー（採用モード "draw" のみ。
	 * "sneaky" では食材を拾わないので 0）。
	 */
	ingredientEnergy: number;
	/**
	 * 稼働時間ぶんに集める食材（合計表の表示専用）。
	 * 採用モード "draw" のみ中身があり、"sneaky" では食材を
	 * 集めないので空。
	 */
	ingredients: CollectedIngredient[];
	/** スキル食材の固定分（稼働時間ぶん。合計表のスキル欄の表示用）。 */
	skillIngredients: CollectedIngredient[];
	/** スキル食材の全食材ランダム分の個数（合計表のスキル欄の表示用）。 */
	skillRandomCount: number;
	/** スキルできのみを集める個数（きのみバースト系のみ。合計表のスキル欄の表示用）。 */
	skillBerryCount: number;
	/** 稼働時間ぶんのスキル発動回数（期待値。スキル欄の表示用）。 */
	skillActivations: number;
	/**
	 * 料理チャンスの1回あたり確率上昇（%ポイント）。採用
	 * モード "draw" でチャンス系スキルを持つ場合だけ入り、
	 * "sneaky"（スキル抽選なし）と対象外は null。合計表では
	 * 本隊→鍋隊→夜間隊→すきま隊→チャンス隊の帰属順で
	 * チャンス増加を配分する材料になる。
	 */
	chanceAmount: number | null;
	/** チャンス発動レート（起きている時間帯、回/時）。 */
	chanceAwakeRate: number;
	/** チャンス発動レート（寝ている時間帯、回/時）。 */
	chanceAsleepRate: number;
	/**
	 * チャンス増加とスキル（メンバ依存）の効果エナジー
	 * （稼働時間ぶん。referenceEnergy に含まれる）。効果の
	 * 文脈（FillerEffectContext）が渡された場合だけ入り、
	 * 渡されない計算では 0（合計表側では文脈によらず
	 * 実稼働から計上する）。チャンス分はこの要員単独の
	 * 限界増加で、合計表の配分（2人合算を按分）とは
	 * わずかにずれる場合がある。
	 */
	effectEnergy: number;
	/** 採用モードの24時間ぶんの効果エナジー（レートの材料）。 */
	effectEnergyPerDay: number;
	/**
	 * 鍋拡張の1回あたり量。採用モード "draw" で鍋隊候補の
	 * スキルを持つ場合だけ入り、"sneaky" と対象外は null。
	 * 本隊の鍋クレジットと同じく鍋隊の必要量から差し引く
	 * 材料（発動回数は実稼働で按分済み）。
	 */
	potAmount: number | null;
	/**
	 * 元気回復スキルの情報（全体回復の人数倍率は集計側で
	 * 掛ける）。"draw" で回復系スキルを持つ場合だけ入る。
	 */
	vigorRecovery: VigorRecoveryInfo | null;
	/** げんきチャージSの自己回復量（1回あたり。対象外は 0）。 */
	selfRecoveryAmount: number;
};

/**
 * すきま隊のチャンス／スキル（メンバ依存）効果をレート
 * （充当順・自動モード判定）に含めるための文脈。合計表側の
 * 最終計上はこの文脈によらず実稼働から行うため、文脈の
 * プールが合計表と多少ずれても合計の数字は変わらない
 * （レートの近似にだけ効く）。
 */
export type FillerEffectContext = {
	/** 食ごとの最終エナジー（朝・昼・夕）。チャンス増加の換算用。 */
	mealFinalEnergies: readonly number[];
	/** 本隊＋鍋隊＋夜間隊のチャンス発生源（すきま隊より前の帰属）。 */
	baseChanceSources: readonly MainTeamChanceSource[];
	/** メンバ依存の受け手プール（すきま隊以外の全隊メンバー）。 */
	recipientEntries: readonly MemberDependentRecipientEntry[];
	/** 受け手単価のキャッシュ（おてつだい条件が同じ範囲で共用）。 */
	recipientCache?: NightRecipientYieldCache;
	/** 全体回復の人数倍率に使うチーム人数（省略時5）。 */
	recoveryTeamSize?: number;
	/**
	 * 鍋クレジットが効く上限（本隊クレジットを引いた後の
	 * 必要量）。省略時は上限なし、0なら鍋の価値は0。
	 * レート近似にだけ使う（評価本体は反復で解く）。
	 */
	potCreditCap?: number;
	/** 鍋隊の1人日あたり拡張量（浮く人日への換算率）。 */
	potExpansionPerWorkDay?: number;
	/** 回復出力が効く上限（必要回復量の残り＋回復隊の出力）。 */
	vigorRecoveryCap?: number;
	/** 回復隊の1人日あたり回復ポイント（浮く人日への換算率）。 */
	vigorPointsPerWorkDay?: number;
	/**
	 * 浮いた人日をエナジーに換算する基準レート（1人日あたり）。
	 * 省略時はすきま隊員の基礎レート平均を使う。
	 */
	referenceEnergyPerWorkDay?: number;
};

/** すきま隊の計算結果（すべて参考値）。 */
export type FillerCrewResult = {
	/** 余り時間（人日）。本隊の日数が出ないとき null。 */
	remainingDays: number | null;
	/**
	 * メンバーごとの結果。枠順ではなく、採用モードの
	 * 1時間あたりエナジーが高い順（＝充当優先順）。
	 */
	members: FillerCrewMemberResult[];
	/** 要員が埋めた合計日数（人日）。 */
	totalDays: number;
	/** 要員合計のエナジー（各員の採用モードに応じた定義）。 */
	totalReferenceEnergy: number;
	/** うち鍋の隙間食材ぶんのエナジー合計（採用モード "draw" のみ）。 */
	totalIngredientEnergy: number;
};

/**
 * すきま隊員1匹のチャンス／スキル（メンバ依存）／鍋拡張／
 * 元気回復の効果エナジー。充当順・自動モード判定のレートと、
 * 軽い自動編成のすきま選択で共用する。チャンス分は本隊＋
 * 鍋隊＋夜間隊の発生源にこの要員（稼働区間 [0, hours]）を
 * 加えたときの限界増加、メンバ依存分は付与きのみ・直接
 * エナジーと付与食材の鍋隙間換算の合計。鍋・回復分は評価
 * 本体では必要量から差し引いて反復で解くため、ここでは
 * 「浮く人日 × 基準レート」の近似でレートにだけ含める
 * （近似がずれても評価本体の合計は膨らまない）。稼働0・
 * 対象外では 0。
 */
export function calculateFillerEffectEnergy(args: {
	item: PokemonBoxItem;
	/** 稼働時間（時間）。チャンスの蓄積区間になる。 */
	hours: number;
	/** 稼働時間ぶんの発動回数（期待値）。 */
	activations: number;
	/** チャンスの1回あたり確率上昇（対象外は null）。 */
	chanceAmount: number | null;
	chanceAwakeRate: number;
	chanceAsleepRate: number;
	/** 鍋拡張の1回あたり量（対象外は null）。レート近似用。 */
	potAmount?: number | null;
	/** 回復ポイント（1回あたり、人数倍率込み）。レート近似用。 */
	recoveryPointsPerActivation?: number;
	/** 実在メンバー（すきま隊の全員）。 */
	realMembers: readonly PokemonBoxItem[];
	/** realMembers の中での発生源の位置。 */
	sourceIndex: number;
	/** 実在メンバーの生産単価を出すときのおてぼ人数。 */
	realHelpBonusCount: number;
	context: FillerEffectContext;
	/** 付与食材の鍋隙間換算の倍率（フィールドボーナス等）。 */
	dishRate: number;
	helpParameter: StrengthParameter;
}): number {
	if (args.hours <= 0 || args.activations <= 0) {
		return 0;
	}
	const { awakeHours, asleepHours } = getAwakeAsleepWindow(
		args.helpParameter,
	);
	const dayHours = awakeHours + asleepHours;
	let energy = 0;
	if (args.chanceAmount !== null && args.chanceAmount > 0) {
		const baseSources = args.context.baseChanceSources;
		const gainOf = (sources: readonly MainTeamChanceSource[]): number =>
			enumerateChanceGain({
				accrualAt: (t) =>
					chanceSourcesAccrualAt(sources, t, awakeHours, asleepHours),
				finalEnergy: args.context.mealFinalEnergies,
				dayHours,
			}).gain;
		energy +=
			gainOf([
				...baseSources,
				{
					item: args.item,
					amount: args.chanceAmount,
					awakeRate: args.chanceAwakeRate,
					asleepRate: args.chanceAsleepRate,
					hours: args.hours,
				},
			]) - gainOf(baseSources);
	}
	const memberEffect = calculateMemberDependentEffect({
		item: args.item,
		activations: args.activations,
		realMembers: args.realMembers,
		sourceIndex: args.sourceIndex,
		realHelpBonusCount: args.realHelpBonusCount,
		virtualEntries: args.context.recipientEntries,
		helpParameter: args.helpParameter,
		recipientCache: args.context.recipientCache ?? new Map(),
	});
	if (memberEffect !== null) {
		energy +=
			memberEffect.directEnergy +
			memberEffect.grantedIngredients.reduce(
				(sum, entry) =>
					sum + entry.count * ingredientStrength[entry.name] * args.dishRate,
				0,
			);
	}
	// 鍋・回復のレート近似：クレジットで浮く人日に基準レートを
	// 掛ける。換算率（鍋隊・回復隊の1人日あたり出力）が
	// 渡されない場合は、この要員自身の24時間出力で割る
	// （浮く人日 ≒ 自分の稼働日数になる素朴な近似）。
	const referenceRate = args.context.referenceEnergyPerWorkDay ?? 0;
	if (referenceRate > 0) {
		if (args.potAmount !== null && args.potAmount !== undefined) {
			const credit = Math.min(
				args.potAmount * args.activations,
				args.context.potCreditCap ?? Number.POSITIVE_INFINITY,
			);
			const perWorkDay =
				args.context.potExpansionPerWorkDay ??
				(args.hours > 0
					? (args.potAmount * args.activations * 24) / args.hours
					: 0);
			if (credit > 0 && perWorkDay > 0) {
				energy += (credit / perWorkDay) * referenceRate;
			}
		}
		const recoveryPoints =
			(args.recoveryPointsPerActivation ?? 0) * args.activations;
		if (recoveryPoints > 0) {
			const credit = Math.min(
				recoveryPoints,
				args.context.vigorRecoveryCap ?? Number.POSITIVE_INFINITY,
			);
			const perWorkDay =
				args.context.vigorPointsPerWorkDay ??
				(args.hours > 0 ? (recoveryPoints * 24) / args.hours : 0);
			if (credit > 0 && perWorkDay > 0) {
				energy += (credit / perWorkDay) * referenceRate;
			}
		}
	}
	return energy;
}

/** すきま隊の鍋クレジット（実稼働で按分した拡張量の合計）。 */
export function fillerPotCreditOf(
	members: readonly FillerCrewMemberResult[],
): number {
	return members.reduce(
		(sum, member) =>
			sum + (member.potAmount ?? 0) * member.skillActivations,
		0,
	);
}

/**
 * すきま隊の回復出力（ポイント）。本隊の回復出力Mと同じく
 * 全体回復は人数倍率、つきのひかりは本隊メンバー扱い
 * （自分1＋仲間0.5）、きのみジュース期待値とげんき
 * チャージS自己分も含める。発動回数は実稼働で按分済みで、
 * "sneaky" と稼働0では 0。
 */
export function fillerRecoveryPointsOf(
	members: readonly FillerCrewMemberResult[],
	teamSize: number,
): number {
	return members.reduce((sum, member) => {
		const perActivation =
			(member.vigorRecovery === null
				? 0
				: vigorPointsPerActivation(
						member.vigorRecovery,
						teamSize,
						"member",
					)) + member.selfRecoveryAmount;
		return sum + perActivation * member.skillActivations;
	}, 0);
}

/**
 * すきま隊の計算（参考値専用）。
 *
 * 1日の編成は5枠＝のべ5人日が上限。本隊の食材集め・鍋要員・
 * チャンス要員・回復要員で使った分を差し引いた「余り時間」を、
 * きのみ／きのみバースト等で直接エナジーを稼ぐポケモンで
 * 埋めるための枠組み。余り時間そのものは呼び出し側が
 * 合計サマリーと同じ数え方（数えた枠の日数の合計を5から
 * 引いたもの）で求めて渡す。
 *
 * - 要員は最大2匹。モードは枠ごとに選べる（自動／いつのまに
 *   育成／抽選する）。自動は、そのポケモンの両モードの
 *   24時間エナジーを比べ、高い方を採用する。手動固定は
 *   自動より優先する。
 * - 余り時間の充当は枠順ではなく、採用モードの1時間あたり
 *   エナジー（24時間ぶん ÷ 24）が高い順。高い方が先に
 *   最大24時間まで受け持ち、なお余れば次が受け持つ。
 * - エナジーの数え方は採用モードで切り替わる。
 *   - "sneaky"（いつのまに育成・きのみだけ、本家同様）：
 *     食材抽選もスキル抽選もなく、おてつだいは全部きのみに
 *     なる。きのみエナジー = 稼働時間内のおてつだい回数
 *     （元気満タン前提の最速間隔）× 1回あたりのきのみ個数
 *     （きのみの数Sの +1 込み）× きのみ1個のエナジー
 *     （好きなきのみ2倍込み）。食材は拾わず、スキルも
 *     発動しない（{@link getSneakySnackingEnergy} の
 *     きのみ分のみを使う）。
 *   - "draw"（抽選する・全部あり）：きのみ・食材・スキルを
 *     そのポケモンの通常の供給計算と同じ抽選で回す。
 *     きのみとスキル（参考エナジーの定義で実エナジーとして
 *     数える分）は稼働時間で按分してエナジーに数える。
 *     獲得した食材はレシピの必要数には充てず、鍋の隙間食材
 *     として扱う：本家の仕様どおり、食材の素のエナジー
 *     だけが料理エナジーに加わり（レシピボーナス・個数
 *     ボーナス・レベルボーナスは付かない）、料理エナジー
 *     の式に倣ってフィールドボーナスとイベントの料理
 *     ボーナスは合計にかかるため、その倍率を掛けた分を
 *     この要員のエナジーとする。
 * - おてつだいボーナスは、残りの枠が本隊＋連隊のメンバーで
 *   埋まっている前提の期待所持者数で適用する（呼び出し側が
 *   fillerHelpingBonusExpectedCount で渡す。渡されない場合は
 *   すきま隊内の所持者数だけ）。
 *   独立した参考枠組みで、見出しの数字・供給には一切
 *   入らない（すきま隊の要員の自動選択には、自動で選ばれる
 *   モードのエナジーレートが selectRecipeCrews の物差しとして
 *   使われる）。
 * - 対象ポケモンの制限は設けない（直接エナジーを稼ぐ役の
 *   ため、スキル種別では絞らない）。
 * - "draw" の料理チャンスとスキル（メンバ依存）は夜間隊方式で
 *   計上する：チャンスは本隊→鍋隊→夜間隊→すきま隊→
 *   チャンス隊の帰属順で増加期待値を配分し、メンバ依存は
 *   受け手5枠（すきま隊員＋他隊の稼働時間重み平均の仮想枠）
 *   で付与分を出す。鍋拡張・元気回復のマイナス稼働は入れない
 *   （すきま隊は探索が選ぶ側で、分母だけ縮める穴になるため）。
 *   最終計上は合計表側で実稼働から行い、ここでは効果の文脈
 *   （effectContext）が渡された場合に充当順・自動モード判定の
 *   レートへ効果エナジーを含める。"sneaky" では効果は0。
 */
export function calculateFillerCrewResult(args: {
	/** 余り時間（人日）。本隊の日数が出ないとき null。 */
	remainingDays: number | null;
	/** すきま隊の要員（最大2匹。枠ごとのモード選択つき）。 */
	crew: readonly (PokemonBoxItem | FillerCrewMemberInput)[];
	helpParameter: StrengthParameter;
	/**
	 * 全員共通のモード選択（従来呼び出し用）。枠ごとの指定が
	 * ある場合はそちらが優先する。省略時は自動。
	 */
	mode?: FillerCrewModeSelection;
	/**
	 * レシピ側の計算条件（フィールドボーナス・イベント用）。
	 * 採用モード "draw" の隙間食材エナジーの倍率に使う。省略時は
	 * 倍率なし（フィールドボーナス0・イベントなし相当）。
	 */
	dishParameter?: StrengthParameter;
	/**
	 * すきま隊の期待所持者数 k（小数可。fillerHelpingBonus
	 * ExpectedCount で本隊＋連隊の稼働時間から出す）。渡すと
	 * その人数でおてぼを適用する。省略時は従来どおり
	 * すきま隊内の所持者数だけ。
	 */
	helpingBonusExpectedCount?: number;
	/** 要員生産データのキャッシュ（同じおてつだい条件で使い回す）。 */
	memberDataCache?: CrewMemberDataCache;
	/**
	 * チャンス／メンバ依存の効果をレートに含める文脈。省略時は
	 * 効果エナジー0で従来のレートになる（合計表側の最終計上は
	 * 文脈によらず行うため、表示・評価の合計は変わらない）。
	 */
	effectContext?: FillerEffectContext;
}): FillerCrewResult {
	const inputs: Required<FillerCrewMemberInput>[] = args.crew
		.slice(0, FILLER_TEAM_SIZE)
		.map((entry, index) =>
			entry instanceof PokemonBoxItem
				? {
						item: entry,
						slotIndex: index,
						modeSelection:
							args.mode ?? DEFAULT_FILLER_MODE_SELECTION,
					}
				: {
						item: entry.item,
						slotIndex: entry.slotIndex ?? index,
						modeSelection:
							entry.modeSelection ??
							args.mode ??
							DEFAULT_FILLER_MODE_SELECTION,
					},
		);
	// おてつだいボーナスは、すきま隊メンバーがフィールドにいる
	// 間、残りの枠が本隊＋連隊のメンバーで埋まっている前提の
	// 期待所持者数で数える（helpingBonusExpectedCount が渡された
	// 場合）。渡されない場合は従来どおりすきま隊内の所持者数
	// だけ。要員は余り時間を順に埋めるモデルだが、ボーナスは
	// 全員に同じ期待人数を適用する。
	const crewHelpBonusCount = countTeamHelpingBonus(
		inputs.map((input) => input.item),
	);
	const helpingBonusWeights: HelpingBonusCountWeights =
		args.helpingBonusExpectedCount === undefined
			? new Map([[crewHelpBonusCount, 1]])
			: helpingBonusWeightsForExpectedCount(
					args.helpingBonusExpectedCount,
				);
	const { remainingDays } = args;
	const { awakeHours, asleepHours } = getAwakeAsleepWindow(
		args.helpParameter,
	);
	const dayHours = awakeHours + asleepHours;
	// 隙間食材のエナジーにかける倍率：本家の料理エナジーは
	// 「（レシピ分＋追加食材分）の合計 × フィールドボーナス
	// × イベントボーナス」で、追加食材にも同じ倍率がかかる。
	// pokeday の getRecipeFinalEnergy も最終エナジー全体に
	// この倍率を掛けているので、それに倣う。
	const dishRate =
		args.dishParameter === undefined
			? 1
			: (1 + args.dishParameter.fieldBonus / 100) *
				getEventBonus(
					args.dishParameter.event,
					args.dishParameter.customEventBonus,
				).dish;
	/** 24時間ぶんの値と起きている時間帯ぶんの値から、稼働 hours ぶんを按分する。 */
	const prorate = (total: number, awakeValue: number, hours: number) =>
		awakeHours > 0 && asleepHours > 0
			? (awakeValue * Math.min(hours, awakeHours)) / awakeHours +
				((total - awakeValue) * Math.max(0, hours - awakeHours)) /
					asleepHours
			: (total * hours) / dayHours;

	type MemberEnergy = Omit<
		FillerCrewMemberResult,
		"item" | "slotIndex" | "modeSelection" | "mode" | "energyPerHour"
	>;
	const emptyEnergy = (hours: number): MemberEnergy => ({
		hours,
		referenceEnergy: 0,
		berryEnergy: 0,
		skillEnergy: 0,
		ingredientEnergy: 0,
		ingredients: [],
		skillIngredients: [],
		skillRandomCount: 0,
		skillBerryCount: 0,
		skillActivations: 0,
		chanceAmount: null,
		chanceAwakeRate: 0,
		chanceAsleepRate: 0,
		effectEnergy: 0,
		effectEnergyPerDay: 0,
		potAmount: null,
		vigorRecovery: null,
		selfRecoveryAmount: 0,
	});
	// 効果エナジーの受け手単価キャッシュ（文脈に無ければここで作る）。
	const effectContext: FillerEffectContext | undefined =
		args.effectContext === undefined
			? undefined
			: {
					...args.effectContext,
					recipientCache:
						args.effectContext.recipientCache ?? new Map(),
				};
	const realHelpBonusCount = Math.round(
		args.helpingBonusExpectedCount ?? crewHelpBonusCount,
	);
	/** 指定モード・指定稼働時間での1匹ぶんのエナジー内訳。 */
	const memberEnergyAt = (
		item: PokemonBoxItem,
		inputIndex: number,
		mode: FillerCrewMode,
		hours: number,
		includeEffect = true,
	): MemberEnergy => {
		if (hours <= 0) {
			return emptyEnergy(0);
		}
		if (mode === "sneaky") {
			// いつのまに育成：全部きのみ。スキル抽選もないので
			// スキルエナジーは上乗せしない（本家同様）。
			// 食材も集めない。
			// 期待所持者数が小数のときは、人数ごとの値を重みで混ぜる。
			let berryEnergy = 0;
			for (const [count, weight] of helpingBonusWeights) {
				berryEnergy +=
					weight *
					getSneakySnackingEnergy(
						item,
						args.helpParameter,
						hours,
						count,
					).berryEnergy;
			}
			return {
				...emptyEnergy(hours),
				referenceEnergy: berryEnergy,
				berryEnergy,
			};
		}
		// モード "draw"：通常の抽選。きのみ＋スキルは参考
		// エナジーの按分、食材は隙間食材として素のエナジー
		// × 料理の倍率で数える。
		const data = crewMemberProductionData(
			item,
			args.helpParameter,
			helpingBonusWeights,
			args.memberDataCache,
		);
		const berrySkillEnergy = prorate(
			data.fullEnergy,
			data.awakeEnergy,
			hours,
		);
		const split = splitProratedEnergy(
			data,
			hours,
			awakeHours,
			asleepHours,
		);
		const detailDay = data.detailMap;
		const detailAwake = data.awakeDetailMap;
		let ingredientEnergy = 0;
		const ingredients: CollectedIngredient[] = [];
		const skillIngredients: CollectedIngredient[] = [];
		let skillRandomCount = 0;
		for (const [name, detail] of Object.entries(detailDay)) {
			if (detail === undefined) {
				continue;
			}
			const key = name as IngredientName;
			const awakeDetail = detailAwake[key];
			const count = prorate(
				detail.total,
				awakeDetail?.total ?? 0,
				hours,
			);
			ingredientEnergy += count * ingredientStrength[key] * dishRate;
			if (count > 0) {
				ingredients.push({ name: key, count });
			}
			// スキル生産の表示用内訳（合計表のスキル欄用）：
			// スキル食材の固定分とランダム分を同じ按分で切り出す。
			const skillFixed = prorate(
				skillFixedPick(detail),
				awakeDetail === undefined ? 0 : skillFixedPick(awakeDetail),
				hours,
			);
			if (skillFixed > 0) {
				skillIngredients.push({ name: key, count: skillFixed });
			}
			skillRandomCount += prorate(
				detail.skillRandom ?? 0,
				awakeDetail?.skillRandom ?? 0,
				hours,
			);
		}
		ingredients.sort((a, b) => b.count - a.count);
		skillIngredients.sort((a, b) => b.count - a.count);
		const breakdown = getBerryBurstBreakdown(item, args.helpParameter);
		const skillActivations = prorate(
			data.skillCount,
			data.awakeSkillCount,
			hours,
		);
		const skillBerryCount =
			breakdown === null
				? 0
				: breakdown.totalBerryCount * skillActivations;
		// チャンス／メンバ依存の効果（夜間隊方式）。文脈が
		// 渡された場合だけレート・参考エナジーに含める。
		// 合計表側の最終計上は実稼働から別途行う。
		const chanceAmount = getTastyChanceAmount(item);
		const potAmount = getPotExpansionAmount(item);
		const vigorRecovery = getVigorRecoveryInfo(item);
		const selfRecoveryAmount = getSelfRecoveryAmount(item) ?? 0;
		const effectEnergy =
			effectContext === undefined || !includeEffect
				? 0
				: calculateFillerEffectEnergy({
						item,
						hours,
						activations: skillActivations,
						chanceAmount,
						chanceAwakeRate: data.awakeRate,
						chanceAsleepRate: data.asleepRate,
						potAmount,
						recoveryPointsPerActivation:
							(vigorRecovery === null
								? 0
								: vigorPointsPerActivation(
										vigorRecovery,
										effectContext.recoveryTeamSize ?? 5,
										"member",
									)) + selfRecoveryAmount,
						realMembers: inputs.map((input) => input.item),
						sourceIndex: inputIndex,
						realHelpBonusCount,
						context: effectContext,
						dishRate,
						helpParameter: args.helpParameter,
					});
		return {
			hours,
			referenceEnergy: berrySkillEnergy + ingredientEnergy + effectEnergy,
			berryEnergy: split.berry,
			skillEnergy: split.skill,
			ingredientEnergy,
			ingredients,
			skillIngredients,
			skillRandomCount,
			skillBerryCount,
			skillActivations,
			chanceAmount,
			chanceAwakeRate: data.awakeRate,
			chanceAsleepRate: data.asleepRate,
			effectEnergy,
			effectEnergyPerDay: 0,
			potAmount,
			vigorRecovery,
			selfRecoveryAmount,
		};
	};

	// 鍋・回復のレート近似の基準レート：文脈で渡されなければ、
	// すきま隊員の基礎レート（効果なし・自動で選ぶモード）の
	// 平均を使う。浮いた人日はすきま隊が埋めるため、その
	// 平均レートで換算するのが自然なため。
	if (
		effectContext !== undefined &&
		effectContext.referenceEnergyPerWorkDay === undefined &&
		inputs.length > 0
	) {
		const baseRates = inputs.map((input, inputIndex) =>
			Math.max(
				memberEnergyAt(input.item, inputIndex, "sneaky", dayHours, false)
					.referenceEnergy,
				memberEnergyAt(input.item, inputIndex, "draw", dayHours, false)
					.referenceEnergy,
			),
		);
		effectContext.referenceEnergyPerWorkDay =
			baseRates.reduce((sum, value) => sum + value, 0) / baseRates.length;
	}

	// まず各員の採用モードとレートを確定する。自動は両モードの
	// 24時間エナジーを比べ、手動固定はそのモードの値だけを使う。
	// 余り時間が定義できない場合も、採用モード表示のために確定する。
	const prepared = inputs.map((input, inputIndex) => {
		let mode: FillerCrewMode;
		let fullDay: MemberEnergy;
		if (input.modeSelection === "auto") {
			const sneaky = memberEnergyAt(input.item, inputIndex, "sneaky", dayHours);
			const draw = memberEnergyAt(input.item, inputIndex, "draw", dayHours);
			if (draw.referenceEnergy > sneaky.referenceEnergy) {
				mode = "draw";
				fullDay = draw;
			} else {
				mode = "sneaky";
				fullDay = sneaky;
			}
		} else {
			mode = input.modeSelection;
			fullDay = memberEnergyAt(input.item, inputIndex, mode, dayHours);
		}
		fullDay = { ...fullDay, effectEnergyPerDay: fullDay.effectEnergy };
		return {
			input,
			inputIndex,
			mode,
			fullDay,
			energyPerHour: dayHours > 0 ? fullDay.referenceEnergy / dayHours : 0,
		};
	});
	// 充当優先順：採用モードの時給換算が高い順。同点は枠順。
	const ordered = [...prepared].sort(
		(a, b) =>
			b.energyPerHour - a.energyPerHour ||
			a.input.slotIndex - b.input.slotIndex ||
			a.inputIndex - b.inputIndex,
	);
	const remainingHours =
		remainingDays === null ? 0 : Math.max(0, remainingDays) * dayHours;
	const members: FillerCrewMemberResult[] = ordered.map((entry, index) => {
		const hours =
			remainingDays === null
				? 0
				: Math.min(
						dayHours,
						Math.max(0, remainingHours - dayHours * index),
					);
		const energy =
			hours <= 0
				? emptyEnergy(0)
				: hours === dayHours
					? entry.fullDay
					: memberEnergyAt(
							entry.input.item,
							entry.inputIndex,
							entry.mode,
							hours,
						);
		return {
			item: entry.input.item,
			slotIndex: entry.input.slotIndex,
			modeSelection: entry.input.modeSelection,
			mode: entry.mode,
			energyPerHour: entry.energyPerHour,
			...energy,
			// 稼働0でも採用モードの24時間効果量はレートの材料として残す。
			effectEnergyPerDay: entry.fullDay.effectEnergy,
		};
	});
	return {
		remainingDays,
		members,
		totalDays:
			members.reduce((sum, member) => sum + member.hours, 0) / dayHours,
		totalReferenceEnergy: members.reduce(
			(sum, member) => sum + member.referenceEnergy,
			0,
		),
		totalIngredientEnergy: members.reduce(
			(sum, member) => sum + member.ingredientEnergy,
			0,
		),
	};
}

/** 夜間隊1匹分の結果（合計表の行の材料。他隊の要員結果と同じ形）。 */
export type NightCrewMemberResult = {
	item: PokemonBoxItem;
	/** 稼働時間（時間）。寝ている時間帯ぶん（睡眠スコア100で8.5時間）。 */
	hours: number;
	/** 夜間の参考エナジー（きのみ＋スキル、寝ている時間帯ぶん）。 */
	referenceEnergy: number;
	/** 参考エナジーのうち、きのみ分（合計表用）。 */
	berryEnergy: number;
	/** 参考エナジーのうち、スキル分（合計表用）。 */
	skillEnergy: number;
	/** 夜間に集める食材（合計表の表示とマイナス稼働換算の材料）。 */
	ingredients: CollectedIngredient[];
	/** スキル食材の固定分（夜間ぶん。合計表のスキル欄の表示用）。 */
	skillIngredients: CollectedIngredient[];
	/** スキル食材の全食材ランダム分の個数（合計表のスキル欄の表示用）。 */
	skillRandomCount: number;
	/** スキルできのみを集める個数（きのみバースト系のみ。合計表のスキル欄の表示用）。 */
	skillBerryCount: number;
	/** 稼働時間ぶんのスキル発動回数（期待値。スキル欄の表示用）。 */
	skillActivations: number;
};

/** 夜間隊の計算結果（すべて参考値）。 */
export type NightCrewResult = {
	members: NightCrewMemberResult[];
	/** 要員合計の稼働日数（人日）。1匹あたり寝ている時間 ÷ 24。 */
	totalDays: number;
	/** 要員合計の参考エナジー（きのみ＋スキル）。 */
	totalReferenceEnergy: number;
};

/**
 * 夜間隊の計算（参考値専用）。
 *
 * 夜間に育成したいポケモンを0〜5匹固定する枠で、全レシピ共通。
 * 各員が寝ている時間帯（睡眠スコア100で8.5時間）だけ働くもの
 * として、その生産（きのみ・スキルエナジー・食材）を合計表に
 * 加える。生産は「24時間ぶん − 起きている時間帯ぶん」の差し引き
 * で出す（寝ている時間帯のレート。抽選あり前提で、いつのまに
 * 育成にはしない）。おてつだいボーナスは夜間隊内の所持者数で
 * 適用する（他隊と同じ方式）。鍋拡張・元気回復・料理
 * チャンス・スキル（メンバ依存）の効果は、合計表側で
 * マイナス稼働またはエナジーとして別途反映する。
 *
 * 夜間隊の稼働は5人日の枠を消費する：すきま隊の余り時間は
 * 夜間隊の人日を差し引いて計算される（呼び出し側）。夜間隊が
 * 集めたレシピ食材のあまりは、鍋・チャンス・回復隊と同じ
 * マイナス稼働換算の対象になる（applySurplusWorkCredit へ
 * members を渡す）。0匹のときは空の結果になり、合計表は
 * 従来と完全に同じ数字になる。
 */
export function calculateNightCrewResult(args: {
	/** 夜間編成のポケモン（最大5匹）。 */
	crew: readonly PokemonBoxItem[];
	helpParameter: StrengthParameter;
}): NightCrewResult {
	const crew = args.crew.slice(0, NIGHT_TEAM_SIZE);
	const { asleepHours } = getAwakeAsleepWindow(args.helpParameter);
	const crewHelpBonusCount = countTeamHelpingBonus([...crew]);
	/** 24時間ぶんと起きている時間帯ぶんの差（寝ている時間帯ぶん）。 */
	const asleepPart = (total: number, awake: number): number =>
		Math.max(0, total - awake);
	const members: NightCrewMemberResult[] = crew.map((item) => {
		const stats = getMemberSkillStats(
			item,
			args.helpParameter,
			crewHelpBonusCount,
		);
		const awakeSplit = getMemberAwakeEnergySplit(
			item,
			args.helpParameter,
			crewHelpBonusCount,
		);
		const berryEnergy = asleepPart(stats.berryStrength, awakeSplit.berry);
		const skillEnergy = asleepPart(stats.skillEnergy, awakeSplit.skill);
		const detailDay = getDailyIngredientDetailMapWithStrengthParameter(
			item,
			args.helpParameter,
			crewHelpBonusCount,
		);
		const detailAwake = getDailyIngredientAwakeDetailMap(
			item,
			args.helpParameter,
			crewHelpBonusCount,
		);
		const ingredients: CollectedIngredient[] = [];
		const skillIngredients: CollectedIngredient[] = [];
		let skillRandomCount = 0;
		for (const [name, detail] of Object.entries(detailDay)) {
			if (detail === undefined) {
				continue;
			}
			const key = name as IngredientName;
			const awakeDetail = detailAwake[key];
			const count = asleepPart(detail.total, awakeDetail?.total ?? 0);
			if (count > 0) {
				ingredients.push({ name: key, count });
			}
			const skillFixed = asleepPart(
				skillFixedPick(detail),
				awakeDetail === undefined ? 0 : skillFixedPick(awakeDetail),
			);
			if (skillFixed > 0) {
				skillIngredients.push({ name: key, count: skillFixed });
			}
			skillRandomCount += asleepPart(
				detail.skillRandom ?? 0,
				awakeDetail?.skillRandom ?? 0,
			);
		}
		ingredients.sort((a, b) => b.count - a.count);
		skillIngredients.sort((a, b) => b.count - a.count);
		const breakdown = getBerryBurstBreakdown(item, args.helpParameter);
		const asleepActivations = asleepPart(
			stats.skillCount,
			getMemberAwakeSkillCount(
				item,
				args.helpParameter,
				crewHelpBonusCount,
			),
		);
		return {
			item,
			hours: asleepHours,
			referenceEnergy: berryEnergy + skillEnergy,
			berryEnergy,
			skillEnergy,
			ingredients,
			skillIngredients,
			skillRandomCount,
			skillBerryCount:
				breakdown === null
					? 0
					: breakdown.totalBerryCount * asleepActivations,
			skillActivations: asleepActivations,
		};
	});
	return {
		members,
		totalDays:
			members.reduce((sum, member) => sum + member.hours, 0) / 24,
		totalReferenceEnergy: members.reduce(
			(sum, member) => sum + member.referenceEnergy,
			0,
		),
	};
}

/**
 * 夜間隊の料理チャンス発生源を切り出す。発動は夕食後の
 * 寝ている時間帯だけに置くため、チャンス計算の持ち越しに
 * よって翌朝の開始ボーナスとして朝食前に積み上がる。
 * 蓄積モデル上の稼働枠は24時間だが、表示上の稼働は
 * 寝ている時間帯ぶん（displayHours）として分ける。
 */
export function calculateNightChanceSources(args: {
	crew: readonly PokemonBoxItem[];
	helpParameter: StrengthParameter;
}): MainTeamChanceSource[] {
	const crew = args.crew.slice(0, NIGHT_TEAM_SIZE);
	const { awakeHours, asleepHours } = getAwakeAsleepWindow(
		args.helpParameter,
	);
	const crewHelpBonusCount = countTeamHelpingBonus([...crew]);
	return crew.flatMap((item) => {
		const amount = getTastyChanceAmount(item);
		if (amount === null || asleepHours <= 0) {
			return [];
		}
		const stats = getMemberSkillStats(
			item,
			args.helpParameter,
			crewHelpBonusCount,
		);
		const awakeCount = getMemberAwakeSkillCount(
			item,
			args.helpParameter,
			crewHelpBonusCount,
		);
		const asleepCount = Math.max(0, stats.skillCount - awakeCount);
		return [
			{
				item,
				amount,
				awakeRate: 0,
				asleepRate: asleepCount / asleepHours,
				hours: awakeHours + asleepHours,
				displayHours: asleepHours,
			},
		];
	});
}

/** クルー候補1匹の発動レート（回/時）。クルー内のおてつだいボーナス人数ごとの値。 */
export type AutoCrewCandidateRates = {
	awakeRate: number;
	asleepRate: number;
};

/**
 * 自動編成（全隊）の候補プールの事前計算。
 *
 * 「自動編成」ボタンは全レシピぶんの隊を組み直すため、
 * レシピに依存しない候補データ（各隊の対象スキル持ちの
 * 発動レート・1回あたりの量・すきま隊のエナジーレート）は
 * ここで1回だけ計算し、レシピごとの選択（selectRecipeCrews）
 * では単体＋ペアの組み合わせ評価を純粋な算術だけで行う
 * （ボックス100体規模でも重くならないための構成）。
 *
 * 発動レートはおてつだいボーナス人数（0〜5。連隊＝鍋＋
 * チャンス＋回復の最大5枠で取りうる範囲）ごとに持つ。
 * 各隊の結果関数の内部計算と同じ基礎値
 * （getMemberSkillStats / getMemberAwakeSkillCount）から出す。
 */
export type AutoCrewCandidates = {
	/** 鍋隊の候補（対象スキル持ち）。rates はインデックス＝おてボ人数。 */
	pot: {
		item: PokemonBoxItem;
		/** 1回の発動の鍋拡張量。 */
		amount: number;
		rates: AutoCrewCandidateRates[];
	}[];
	/** チャンス隊の候補（料理チャンスS・ビルドアップ持ち）。 */
	chance: {
		item: PokemonBoxItem;
		/** 1回の発動で上げる大成功確率（%ポイント）。 */
		amount: number;
		rates: AutoCrewCandidateRates[];
	}[];
	/** 回復隊の候補（他者を回復できるスキル持ち）。 */
	vigor: {
		item: PokemonBoxItem;
		info: VigorRecoveryInfo;
		rates: AutoCrewCandidateRates[];
	}[];
	/** すきま隊の候補（全ポケモン。モードごとの24時間ぶんの参考エナジー）。 */
	filler: {
		item: PokemonBoxItem;
		sneakyEnergyPerDay: number;
		drawEnergyPerDay: number;
		/** 自動で選ばれるモード（両モードの高い方）。 */
		autoMode: FillerCrewMode;
		/** 自動で選ばれるモードの24時間エナジー（自動編成の物差し）。 */
		autoEnergyPerDay: number;
		/** チャンスの1回あたり確率上昇（対象外は null）。 */
		chanceAmount: number | null;
		chanceAwakeRate: number;
		chanceAsleepRate: number;
		/** 24時間ぶんの発動回数（期待値）。 */
		activationsPerDay: number;
		/** 鍋拡張の1回あたり量（対象外は null）。 */
		potAmount: number | null;
		/** 元気回復スキルの情報（対象外は null）。 */
		vigorRecovery: VigorRecoveryInfo | null;
		/** げんきチャージSの自己回復量（対象外は 0）。 */
		selfRecoveryAmount: number;
		/** スキル（メンバ依存）の持ち主かどうか。 */
		isMemberDependent: boolean;
	}[];
};

export function prepareAutoCrewCandidates(args: {
	items: readonly PokemonBoxItem[];
	helpParameter: StrengthParameter;
	/** すきま隊「抽選する」モードの隙間食材エナジーの倍率用（レシピ側の計算条件）。 */
	dishParameter: StrengthParameter;
}): AutoCrewCandidates {
	const { items, helpParameter, dishParameter } = args;
	const { awakeHours, asleepHours } = getAwakeAsleepWindow(helpParameter);
	const dayHours = awakeHours + asleepHours;
	// おてボ人数 0〜5 のときの発動レート（連隊の人数まで）。
	// 各隊の結果関数の memberData と同じ基礎値の取り方。
	const ratesOf = (item: PokemonBoxItem): AutoCrewCandidateRates[] =>
		[0, 1, 2, 3, 4, 5].map((count) => {
			const stats = getMemberSkillStats(item, helpParameter, count);
			const awakeCount = getMemberAwakeSkillCount(
				item,
				helpParameter,
				count,
			);
			const asleepCount = Math.max(0, stats.skillCount - awakeCount);
			return {
				awakeRate: awakeHours > 0 ? awakeCount / awakeHours : 0,
				asleepRate: asleepHours > 0 ? asleepCount / asleepHours : 0,
			};
		});
	const dishRate =
		(1 + dishParameter.fieldBonus / 100) *
		getEventBonus(dishParameter.event, dishParameter.customEventBonus)
			.dish;
	const pot: AutoCrewCandidates["pot"] = [];
	const chance: AutoCrewCandidates["chance"] = [];
	const vigor: AutoCrewCandidates["vigor"] = [];
	const filler: AutoCrewCandidates["filler"] = [];
	for (const item of items) {
		const potAmount = getPotExpansionAmount(item);
		if (potAmount !== null) {
			pot.push({ item, amount: potAmount, rates: ratesOf(item) });
		}
		const chanceAmount = getChanceCrewAmount(item);
		if (chanceAmount !== null) {
			chance.push({ item, amount: chanceAmount, rates: ratesOf(item) });
		}
		const vigorInfo = getVigorCrewRecoveryInfo(item);
		if (vigorInfo !== null) {
			vigor.push({ item, info: vigorInfo, rates: ratesOf(item) });
		}
		// すきま隊：対象制限なし。おてボ人数は単体で数えた値
		// （自分が所持者なら1）で24時間ぶんのエナジーを出す。
		const ownCount = countTeamHelpingBonus([item]);
		const sneakyEnergyPerDay = getSneakySnackingEnergy(
			item,
			helpParameter,
			dayHours,
			ownCount,
		).berryEnergy;
		const stats = getMemberSkillStats(item, helpParameter, ownCount);
		const detailMap = getDailyIngredientDetailMapWithStrengthParameter(
			item,
			helpParameter,
			ownCount,
		);
		let ingredientEnergy = 0;
		for (const [name, detail] of Object.entries(detailMap)) {
			if (detail === undefined) {
				continue;
			}
			ingredientEnergy +=
				detail.total *
				ingredientStrength[name as IngredientName] *
				dishRate;
		}
		const drawEnergyPerDay =
			stats.berryStrength + stats.skillEnergy + ingredientEnergy;
		const awakeSkillCount = getMemberAwakeSkillCount(
			item,
			helpParameter,
			ownCount,
		);
		filler.push({
			item,
			sneakyEnergyPerDay,
			drawEnergyPerDay,
			autoMode: drawEnergyPerDay > sneakyEnergyPerDay ? "draw" : "sneaky",
			autoEnergyPerDay: Math.max(sneakyEnergyPerDay, drawEnergyPerDay),
			chanceAmount: getTastyChanceAmount(item),
			chanceAwakeRate:
				awakeHours > 0 ? awakeSkillCount / awakeHours : 0,
			chanceAsleepRate:
				asleepHours > 0
					? Math.max(0, stats.skillCount - awakeSkillCount) /
						asleepHours
					: 0,
			activationsPerDay: stats.skillCount,
			potAmount,
			vigorRecovery: getVigorRecoveryInfo(item),
			selfRecoveryAmount: getSelfRecoveryAmount(item) ?? 0,
			isMemberDependent: isMemberDependentSkillName(
				resolveMainSkillName(item),
			),
		});
	}
	return { pot, chance, vigor, filler };
}

/**
 * すきま隊候補のスクリーニング用スコア（24時間エナジー換算）。
 * 基礎レートに、チャンス／スキル（メンバ依存）／鍋拡張／
 * 元気回復の効果の粗い近似を足す。480/2400・3食1日自動
 * 編成の候補プール抽出専用で、評価本体は合計表の正確な
 * 計上を使うため、近似がずれても探索の評価は膨らまない
 * （対象持ちがプールから漏れるのを防ぐのが目的）。
 */
export function fillerScreeningEnergyPerDay(
	candidate: AutoCrewCandidates["filler"][number],
	finalEnergy: number,
): number {
	let score = candidate.autoEnergyPerDay;
	if (candidate.chanceAmount !== null) {
		const accrual = Math.min(
			30,
			candidate.chanceAmount * candidate.activationsPerDay,
		);
		score += (accrual / 100) * finalEnergy * 2;
	}
	if (candidate.isMemberDependent) {
		score += candidate.autoEnergyPerDay * 0.25 + 5000;
	}
	if (candidate.potAmount !== null) {
		score +=
			candidate.potAmount * candidate.activationsPerDay * 150;
	}
	const recoveryPerActivation =
		(candidate.vigorRecovery === null
			? 0
			: vigorPointsPerActivation(candidate.vigorRecovery, 5, "member")) +
		candidate.selfRecoveryAmount;
	if (recoveryPerActivation > 0) {
		score += recoveryPerActivation * candidate.activationsPerDay * 200;
	}
	return score;
}

/**
 * 単体＋ペアの組み合わせ（候補の並び順を保つ）。
 * maxSize が1の隊（回復隊）では単体だけを返す。
 */
function crewCombinations<T>(
	candidates: readonly T[],
	maxSize: number = 2,
): T[][] {
	const combos: T[][] = [];
	for (let i = 0; i < candidates.length; i++) {
		combos.push([candidates[i]!]);
	}
	if (maxSize < 2) {
		return combos;
	}
	for (let i = 0; i < candidates.length; i++) {
		for (let j = i + 1; j < candidates.length; j++) {
			combos.push([candidates[i]!, candidates[j]!]);
		}
	}
	return combos;
}

/** 発動レートの区分線形の累積（起きている時間帯から先に使う）。 */
function crewActivationsAt(
	rates: AutoCrewCandidateRates,
	hours: number,
	awakeHours: number,
): number {
	return (
		rates.awakeRate * Math.min(hours, awakeHours) +
		rates.asleepRate * Math.max(0, hours - awakeHours)
	);
}

/**
 * 自動編成：本隊が決まった後に、鍋隊・チャンス隊・回復隊・
 * すきま隊を依存関係の順に自動で決める（「自動編成」ボタン用）。
 *
 * 選択基準（各隊の表示計算と同じ物差しで評価する）:
 * 1. 鍋隊：本隊の鍋拡張クレジットを差し引いた残りの必要
 *    発動回数を、最小ののべ人時（T × 人数）で届ける単体
 *    またはペア。本隊クレジットだけで足りる場合は空。
 *    24時間でも届かない組み合わせしかない場合は、不足
 *    （残りの拡張量）が最小の組み合わせを選ぶ。
 * 2. チャンス隊：本隊＋鍋隊の発生源を前提にした限界貢献
 *    （増加期待値）÷ のべ人日（＝表示上の稼働効率）が最大の
 *    単体またはペア。限界貢献が正にならない場合は空。
 * 3. 回復隊：主シナリオ（95維持）で、低下総量465から全隊の
 *    顔ぶれの無料分を引き、本隊の回復出力 M と鍋隊の回復
 *    クレジットを差し引いた残りの必要回復量を、最小の
 *    のべ人日でまかなう1匹（回復隊は1枠）。候補自身の無料分も
 *    稼働に応じて数える。残りが0以下の場合は空。24時間でも
 *    届かない場合は不足ポイントが最小の組み合わせを選ぶ。
 *    すきま隊の顔ぶれは選定後に決まるため、すきま隊が
 *    決まったら回復隊・すきま隊をもう1回だけ選び直す。
 * 4. すきま隊：95維持シナリオの本隊日数（鍋・チャンス・回復・夜間の
 *    各隊のレシピ食材あまりによるマイナス稼働で減った後の
 *    日数）と各隊の使用日数の合計を5人日から引いた余り時間を、
 *    各候補が自動で選ぶ
 *    モード（両モードの高い方）の24時間エナジーが大きい順に
 *    最大2匹で埋める。
 *    余り時間が無い場合・本隊の日数が出ない場合は空。
 *
 * 隊をまたいだ同じポケモンの重複は、手動選択と同様に許す
 * （枠ごとに独立した想定）。組み合わせ評価は
 * prepareAutoCrewCandidates の事前計算を使った算術のみで、
 * 選んだ隊の表示上の数字は従来の結果関数がそのまま出す。
 * 見出しの数字・本隊の自動選択には一切影響しない。
 */
export function selectRecipeCrews(args: {
	candidates: AutoCrewCandidates;
	/** 確定した本隊。 */
	team: PokemonBoxItem[];
	/** レシピ本来の食材（鍋隊の判定用。ON/OFF を見ない）。 */
	recipe: PokedayRecipe;
	/** 本隊の計算に使ったレシピ（回復隊の土台用）。 */
	teamRecipe: PokedayRecipe;
	/** レシピの最終エナジー（1食分）。 */
	finalEnergy: number;
	mealCount: 1 | 3;
	helpParameter: StrengthParameter;
	/** 確定した本隊の結果（鍋クレジット・チャンス発生源の出どころ）。 */
	mainResult: BoxRecipeResult;
	/** 鍋の基本容量（ステップ1の設定）。 */
	potCapacity: number;
	isGoodCampTicketSet: boolean;
	/** チャンス隊の目標発動回数（レシピごとの保存値）。 */
	chanceTargetActivations: number;
	/**
	 * 夜間編成（ユーザー固定。選択対象にはしないが、枠の消費と
	 * レシピ食材あまりのマイナス稼働をすきま隊選定に反映する）。
	 */
	nightCrew?: readonly PokemonBoxItem[];
	/** レシピ側の計算条件（すきま隊の採用モード判定用）。 */
	dishParameter?: StrengthParameter;
	/** 元気維持のシナリオ計算のキャッシュ（呼び出し側で使い回す）。 */
	vigorDataCache?: Map<string, PokedayMemberScenarioData>;
}): {
	potCrew: PokemonBoxItem[];
	chanceCrew: PokemonBoxItem[];
	vigorCrew: PokemonBoxItem[];
	fillerCrew: PokemonBoxItem[];
} {
	const { candidates, team, helpParameter, mainResult } = args;
	const { awakeHours, asleepHours } = getAwakeAsleepWindow(helpParameter);
	const dayHours = awakeHours + asleepHours;
	const windows = { awakeHours, asleepHours, dayHours };

	// ---- 1. 鍋隊 ----
	const potBase = calculatePotCrewResult({
		recipe: args.recipe,
		mealCount: args.mealCount,
		baseCapacity: args.potCapacity,
		isGoodCampTicketSet: args.isGoodCampTicketSet,
		crew: [],
		helpParameter,
		mainTeamCredit: mainResult.potExpansionCredit,
	});
	let potCrew: PokemonBoxItem[] = [];
	if (potBase.crewRequirement > 0 && candidates.pot.length > 0) {
		let best: {
			crew: PokemonBoxItem[];
			feasible: boolean;
			totalCrewHours: number;
			remainingShortfall: number;
		} | null = null;
		for (const combo of crewCombinations(candidates.pot)) {
			// 連隊のうち後続の隊（チャンス・回復）はまだ決まって
			// いないため、鍋隊内の所持者数だけで近似する。
			const count = countTeamHelpingBonus(combo.map((c) => c.item));
			const rates = combo.map(
				(c) => c.rates[Math.min(count, 4)] ?? c.rates[0]!,
			);
			const minAmount = Math.min(...combo.map((c) => c.amount));
			const requiredActivations =
				Math.ceil(
					potBase.crewRequirement / args.mealCount / minAmount - 1e-9,
				) * args.mealCount;
			const combinedAt = (t: number) =>
				rates.reduce(
					(sum, rate) => sum + crewActivationsAt(rate, t, awakeHours),
					0,
				);
			const hours = solveCrewWindowHours({
				target: requiredActivations,
				atAwakeEnd: combinedAt(awakeHours),
				atDayEnd: combinedAt(dayHours),
				...windows,
			});
			const expansionAtDayEnd = combo.reduce(
				(sum, c, index) =>
					sum +
					c.amount *
						crewActivationsAt(rates[index]!, dayHours, awakeHours),
				0,
			);
			const candidate = {
				crew: combo.map((c) => c.item),
				feasible: hours !== null,
				totalCrewHours:
					hours !== null
						? hours * combo.length
						: Number.POSITIVE_INFINITY,
				remainingShortfall:
					hours !== null
						? 0
						: Math.max(
								0,
								requiredActivations * minAmount - expansionAtDayEnd,
							),
			};
			if (
				best === null ||
				(candidate.feasible && !best.feasible) ||
				(candidate.feasible &&
					best.feasible &&
					(candidate.totalCrewHours < best.totalCrewHours ||
						(candidate.totalCrewHours === best.totalCrewHours &&
							candidate.crew.length < best.crew.length))) ||
				(!candidate.feasible &&
					!best.feasible &&
					(candidate.remainingShortfall < best.remainingShortfall ||
						(candidate.remainingShortfall === best.remainingShortfall &&
							candidate.crew.length < best.crew.length)))
			) {
				best = candidate;
			}
		}
		potCrew = best?.crew ?? [];
	}
	const potResult =
		potCrew.length > 0
			? calculatePotCrewResult({
					recipe: args.recipe,
					mealCount: args.mealCount,
					baseCapacity: args.potCapacity,
					isGoodCampTicketSet: args.isGoodCampTicketSet,
					crew: potCrew,
					helpParameter,
					mainTeamCredit: mainResult.potExpansionCredit,
				})
			: potBase;

	// ---- 鍋隊 → 回復隊のクレジット（calculatePotVigorPair と同じ量） ----
	let potRecoveryCredit = 0;
	{
		const potHours = potResult.members[0]?.hours ?? 0;
		if (potHours > 0 && team.length > 0) {
			const count = countTeamHelpingBonus(
				potResult.members.map((member) => member.item),
			);
			for (const member of potResult.members) {
				const info = getVigorRecoveryInfo(member.item);
				if (info === null) {
					continue;
				}
				const stats = getMemberSkillStats(
					member.item,
					helpParameter,
					count,
				);
				const awakeCount = getMemberAwakeSkillCount(
					member.item,
					helpParameter,
					count,
				);
				const asleepCount = Math.max(0, stats.skillCount - awakeCount);
				const activations =
					(awakeHours > 0 ? awakeCount / awakeHours : 0) *
						Math.min(potHours, awakeHours) +
					(asleepHours > 0 ? asleepCount / asleepHours : 0) *
						Math.max(0, potHours - awakeHours);
				if (activations > 0) {
					potRecoveryCredit +=
						vigorPointsPerActivation(info, team.length, "crew") *
						activations;
				}
			}
		}
	}

	// ---- 2. チャンス隊 ----
	const chanceSources = [
		...mainResult.mainTeamChanceSources,
		...potResult.mysticalFireChanceSources,
	];
	const baseAccrualAt = (t: number) =>
		chanceSourcesAccrualAt(chanceSources, t, awakeHours, asleepHours);
	const baseGain = enumerateChanceGain({
		accrualAt: baseAccrualAt,
		finalEnergy: args.finalEnergy,
		dayHours,
	}).gain;
	let chanceCrew: PokemonBoxItem[] = [];
	{
		const target = clampChanceTargetActivations(
			args.chanceTargetActivations,
		);
		let best: {
			crew: PokemonBoxItem[];
			efficiency: number;
			marginal: number;
			usedDays: number;
		} | null = null;
		for (const combo of crewCombinations(candidates.chance)) {
			// 連隊の近似：決まっている鍋隊と候補の所持者合計で
			// レートを読む（在籍時間の重なりは表示計算で正確に
			// 扱う。回復隊はまだ決まっていない）。
			const count =
				countTeamHelpingBonus(potCrew) +
				combo.filter(
					(c) => c.item.iv.hasHelpingBonusInActiveSubSkills,
				).length;
			const rates = combo.map(
				(c) => c.rates[Math.min(count, 4)] ?? c.rates[0]!,
			);
			const combinedAt = (t: number) =>
				rates.reduce(
					(sum, rate) => sum + crewActivationsAt(rate, t, awakeHours),
					0,
				);
			const solved = solveCrewWindowHours({
				target,
				atAwakeEnd: combinedAt(awakeHours),
				atDayEnd: combinedAt(dayHours),
				...windows,
			});
			const hours = solved ?? dayHours;
			const crewAccrualAt = (t: number) => {
				const stopped = Math.min(t, hours);
				return combo.reduce(
					(sum, c, index) =>
						sum +
						c.amount *
							crewActivationsAt(rates[index]!, stopped, awakeHours),
					0,
				);
			};
			const gain = enumerateChanceGain({
				accrualAt: (t) => baseAccrualAt(t) + crewAccrualAt(t),
				finalEnergy: args.finalEnergy,
				dayHours,
			}).gain;
			const marginal = gain - baseGain;
			if (marginal <= 0 || hours <= 0) {
				continue;
			}
			const usedDays = (hours * combo.length) / dayHours;
			const efficiency = marginal / usedDays;
			if (
				best === null ||
				efficiency > best.efficiency ||
				(efficiency === best.efficiency &&
					(marginal > best.marginal ||
						(marginal === best.marginal &&
							combo.length < best.crew.length)))
			) {
				best = {
					crew: combo.map((c) => c.item),
					efficiency,
					marginal,
					usedDays,
				};
			}
		}
		chanceCrew = best?.crew ?? [];
	}

	// チャンス隊・夜間隊の実結果は、必要回復量の顔ぶれと
	// マイナス稼働クレジットの材料として回復隊選定の前に出す。
	const chanceResult =
		chanceCrew.length > 0
			? calculateChanceCrewResult({
					finalEnergy: args.finalEnergy,
					crew: chanceCrew,
					targetActivations: args.chanceTargetActivations,
					helpParameter,
					mainTeamChance: mainResult.mainTeamChanceSources,
					potTeamChance: potResult.mysticalFireChanceSources,
				})
			: null;
	// 夜間編成はユーザー固定で選択対象にしないが、枠の消費と
	// レシピ食材あまりのマイナス稼働は表示計算と同じく反映する。
	const nightResult = calculateNightCrewResult({
		crew: args.nightCrew ?? [],
		helpParameter,
	});
	const otherFaceWorkDays: VigorFaceWorkDay[] = [
		...potResult.members.map((member) => ({
			item: member.item,
			days: member.hours / 24,
		})),
		...(chanceResult?.members ?? []).map((member) => ({
			item: member.item,
			days: member.hours / 24,
		})),
		...nightResult.members.map((member) => ({
			item: member.item,
			days: member.hours / 24,
		})),
	];
	const usedDaysExcludingMainAndVigor =
		potResult.members.reduce((sum, member) => sum + member.hours, 0) /
			24 +
		(chanceResult?.totalCrewHours ?? 0) / 24 +
		nightResult.totalDays;
	// すきま隊の効果文脈（表示計算と同じ帰属順・近似）。
	// 回復の上限は呼び出し側で現在の残りから渡す。
	const nightChanceSources = calculateNightChanceSources({
		crew: args.nightCrew ?? [],
		helpParameter,
	});
	const fillerEffectContext = (
		vigorRecoveryCap: number | undefined,
		referenceEnergyPerWorkDay?: number,
	): FillerEffectContext => ({
		mealFinalEnergies: [args.finalEnergy, args.finalEnergy, args.finalEnergy],
		baseChanceSources: [
			...mainResult.mainTeamChanceSources,
			...potResult.mysticalFireChanceSources,
			...nightChanceSources,
		],
		recipientEntries: [
			...team.map((item, index) => ({
				item,
				hours: mainResult.hoursByPokemon[index] ?? 0,
				helpBonusCount: countTeamHelpingBonus(team),
			})),
			...potResult.members.map((member) => ({
				item: member.item,
				hours: member.hours,
				helpBonusCount: countTeamHelpingBonus(potCrew),
			})),
			...(chanceResult?.members ?? []).map((member) => ({
				item: member.item,
				hours: member.hours,
				helpBonusCount: countTeamHelpingBonus(chanceCrew),
			})),
			...nightResult.members.map((member) => ({
				item: member.item,
				hours: member.hours,
				helpBonusCount: countTeamHelpingBonus(
					nightResult.members.map((entry) => entry.item),
				),
			})),
		],
		recoveryTeamSize: team.length,
		potCreditCap: potBase.crewRequirement,
		vigorRecoveryCap,
		referenceEnergyPerWorkDay,
	});

	// ---- 3. 回復隊 → 4. すきま隊（すきまの顔ぶれで1回だけ選び直す） ----
	let vigorCrew: PokemonBoxItem[] = [];
	let fillerCrew: PokemonBoxItem[] = [];
	let previousFillerWorkDays: VigorFaceWorkDay[] = [];
	for (let pass = 0; pass < 2; pass++) {
	const vigorBase = calculateVigorMaintenanceResult({
		team,
		recipe: args.teamRecipe,
		mealCount: args.mealCount,
		finalEnergy: args.finalEnergy,
		helpParameter,
		crew: [],
		potCrewRecoveryCredit: {
			total: potRecoveryCredit,
			members: [],
		},
		otherFaceWorkDays,
		fillerFace:
			fillerCrew.length === 0
				? undefined
				: {
						crew: fillerCrew.map((item, slotIndex) => ({
							item,
							slotIndex,
							modeSelection: "auto" as const,
						})),
						usedDaysExcludingMainAndVigor,
						dishParameter: args.dishParameter,
						// すきま隊の期待所持者数の近似（本隊＋鍋・
						// チャンスの稼働。回復隊の稼働は未確定）。
						helpingBonusExpectedCount:
							fillerHelpingBonusExpectedCount({
								fillerItems: fillerCrew,
								pool: [
									...team.map((item, index) => ({
										item,
										hours:
											(mainResult.hoursByPokemon[index] ??
												0),
									})),
									...potResult.members,
									...(chanceResult?.members ?? []),
								],
							}),
						effectContext: fillerEffectContext(undefined),
					},
		dataCache: args.vigorDataCache,
		maintain95Only: true,
	});
	vigorCrew = [];
	const remainder95 = vigorBase.maintain95.remainder;
	// 候補自身の顔ぶれの無料分は、候補を加えた分だけ必要量を
	// 減らす。重複所属は同一個体として集計されるため、既存の
	// 顔ぶれ（本隊・他隊・前回選んだすきま隊）と合わせて数える。
	const baseFaceWorkDays: VigorFaceWorkDay[] = [
		...otherFaceWorkDays,
		...team.map((item, index) => ({
			item,
			days: vigorBase.maintain95.main.workDaysByPokemon[index] ?? 0,
		})),
		...previousFillerWorkDays,
	];
	const baseFaceFreeAllowance = calculateVigorRequiredRecovery(
		95,
		baseFaceWorkDays,
	).faceFreeAllowance;
	if (remainder95 > 0 && candidates.vigor.length > 0 && team.length > 0) {
		let best: {
			crew: PokemonBoxItem[];
			feasible: boolean;
			crewDays: number;
			remainingPoints: number;
		} | null = null;
		for (const combo of crewCombinations(candidates.vigor, VIGOR_TEAM_SIZE)) {
			// 連隊の近似：鍋隊・チャンス隊・候補の所持者合計で
			// レートを読む（在籍時間の重なりは表示計算で正確に扱う）。
			const count =
				countTeamHelpingBonus(potCrew) +
				countTeamHelpingBonus(chanceCrew) +
				combo.filter(
					(c) => c.item.iv.hasHelpingBonusInActiveSubSkills,
				).length;
			const rates = combo.map(
				(c) => c.rates[Math.min(count, 4)] ?? c.rates[0]!,
			);
			const pointsAt = (t: number) =>
				combo.reduce(
					(sum, c, index) =>
						sum +
						vigorPointsPerActivation(c.info, team.length, "crew") *
							crewActivationsAt(rates[index]!, t, awakeHours),
					0,
				);
			// 候補の稼働で無料分が増える分だけ、まかなう残りが
			// 減る循環を、稼働を更新しながら最大3回で固定する。
			let target = remainder95;
			let hours: number | null = null;
			for (let iteration = 0; iteration < 3; iteration++) {
				hours = solveCrewWindowHours({
					target,
					atAwakeEnd: pointsAt(awakeHours),
					atDayEnd: pointsAt(dayHours),
					...windows,
				});
				const candidateDays =
					hours === null ? 1 : Math.max(0, hours) / dayHours;
				const freeIncrement =
					calculateVigorRequiredRecovery(95, [
						...baseFaceWorkDays,
						...combo.map((c) => ({
							item: c.item,
							days: candidateDays,
						})),
					]).faceFreeAllowance - baseFaceFreeAllowance;
				const nextTarget = Math.max(0, remainder95 - freeIncrement);
				if (Math.abs(nextTarget - target) <= 1e-9) {
					target = nextTarget;
					break;
				}
				target = nextTarget;
				if (iteration === 2) {
					hours = solveCrewWindowHours({
						target,
						atAwakeEnd: pointsAt(awakeHours),
						atDayEnd: pointsAt(dayHours),
						...windows,
					});
				}
			}
			const candidate = {
				crew: combo.map((c) => c.item),
				feasible: hours !== null,
				crewDays:
					hours !== null
						? (Math.max(0, hours) * combo.length) / dayHours
						: combo.length,
				remainingPoints:
					hours !== null
						? 0
						: Math.max(0, target - pointsAt(dayHours)),
			};
			if (
				best === null ||
				(candidate.feasible && !best.feasible) ||
				(candidate.feasible &&
					best.feasible &&
					(candidate.crewDays < best.crewDays ||
						(candidate.crewDays === best.crewDays &&
							candidate.crew.length < best.crew.length))) ||
				(!candidate.feasible &&
					!best.feasible &&
					(candidate.remainingPoints < best.remainingPoints ||
						(candidate.remainingPoints === best.remainingPoints &&
							candidate.crew.length < best.crew.length)))
			) {
				best = candidate;
			}
		}
		vigorCrew = best?.crew ?? [];
	}

	// ---- 4. すきま隊 ----
	// 余り時間は表示計算と同じ会計で出す：鍋・チャンス・回復・夜間の
	// 各隊が集めたレシピ食材のあまりは本隊の必要量を肩代わり
	// して本隊日数を減らす（マイナス稼働）ため、浮いた分だけ
	// 余り時間が増える。選んだ隊の実結果でクレジットを適用
	// してから余り時間を決める（クレジット前の日数で決めると
	// 浮いた分がすきま隊選定に反映されない）。
	const vigorArgs = {
		team,
		recipe: args.teamRecipe,
		mealCount: args.mealCount,
		finalEnergy: args.finalEnergy,
		helpParameter,
		crew: vigorCrew,
		potCrewRecoveryCredit: {
			total: potRecoveryCredit,
			members: [] as VigorPotCreditMember[],
		},
		otherFaceWorkDays,
		fillerFace:
			fillerCrew.length === 0
				? undefined
				: {
						crew: fillerCrew.map((item, slotIndex) => ({
							item,
							slotIndex,
							modeSelection: "auto" as const,
						})),
						usedDaysExcludingMainAndVigor,
						dishParameter: args.dishParameter,
						effectContext: fillerEffectContext(
							vigorBase.maintain95.remainder +
								vigorBase.maintain95.fillerRecoveryOutput,
						),
					},
		dataCache: args.vigorDataCache,
		maintain95Only: true,
	};
	const vigorCredited = applySurplusWorkCredit({
		vigor: vigorArgs,
		vigorResult: calculateVigorMaintenanceResult(vigorArgs),
		otherCrewSurplusMembers: [
			...potResult.members,
			...(chanceResult?.members ?? []),
			...nightResult.members,
		],
		otherFaceWorkDays,
		fillerFace: vigorArgs.fillerFace,
	});
	const mainDays95 = vigorCredited.maintain95.main.totalDays;
	fillerCrew = [];
	previousFillerWorkDays = [];
	if (mainDays95 !== null) {
		const vigorDays =
			vigorCredited.maintain95.crew.reduce(
				(sum, member) => sum + member.hours,
				0,
			) / dayHours;
		const usedDays =
			mainDays95 + usedDaysExcludingMainAndVigor + vigorDays;
		const leftoverDays = Math.max(0, 5 - usedDays);
		if (leftoverDays > 0) {
			// 候補の24時間エナジーは自分1匹ぶんのおてぼ人数で
			// 出ているため、期待所持者数の倍率で割り直して
			// 順位付けする（表示計算の充当順に近づける近似）。
			const fillerPool = [
				...team.map((item, index) => ({
					item,
					hours: mainResult.hoursByPokemon[index] ?? 0,
				})),
				...potResult.members,
				...(chanceResult?.members ?? []),
				...vigorCredited.maintain95.crew,
			];
			const dishRate =
				args.dishParameter === undefined
					? 1
					: (1 + args.dishParameter.fieldBonus / 100) *
						getEventBonus(
							args.dishParameter.event,
							args.dishParameter.customEventBonus,
						).dish;
			const scaledEnergy = (
				candidate: AutoCrewCandidates["filler"][number],
			): number => {
				const ownCount = candidate.item.iv
					.hasHelpingBonusInActiveSubSkills
					? 1
					: 0;
				const expected = fillerHelpingBonusExpectedCount({
					fillerItems: [candidate.item],
					pool: fillerPool,
				});
				const scale = (value: number): number =>
					(value * (1 - 0.05 * ownCount)) /
					(1 - 0.05 * expected);
				const sneaky = scale(candidate.sneakyEnergyPerDay);
				let draw = scale(candidate.drawEnergyPerDay);
				// チャンス／スキル（メンバ依存）／鍋・回復の効果を
				// 表示計算と同じ近似で加える（対象持ちだけ計算する）。
				if (
					candidate.chanceAmount !== null ||
					candidate.isMemberDependent ||
					candidate.potAmount !== null ||
					candidate.vigorRecovery !== null ||
					candidate.selfRecoveryAmount > 0
				) {
					draw += calculateFillerEffectEnergy({
						item: candidate.item,
						hours: dayHours,
						activations: candidate.activationsPerDay,
						chanceAmount: candidate.chanceAmount,
						chanceAwakeRate: candidate.chanceAwakeRate,
						chanceAsleepRate: candidate.chanceAsleepRate,
						potAmount: candidate.potAmount,
						recoveryPointsPerActivation:
							(candidate.vigorRecovery === null
								? 0
								: vigorPointsPerActivation(
										candidate.vigorRecovery,
										team.length,
										"member",
									)) + candidate.selfRecoveryAmount,
						realMembers: [candidate.item],
						sourceIndex: 0,
						realHelpBonusCount: ownCount,
						context: fillerEffectContext(
							vigorCredited.maintain95.remainder +
								vigorCredited.maintain95
									.fillerRecoveryOutput +
								vigorCredited.maintain95.crew.reduce(
									(sum, member) =>
										sum +
										member.pointsPerActivation *
											member.skillActivations,
									0,
								),
							scale(candidate.autoEnergyPerDay),
						),
						dishRate,
						helpParameter,
					});
				}
				return Math.max(sneaky, draw);
			};
			const scaledEnergies = new Map(
				candidates.filler.map((candidate) => [
					candidate,
					scaledEnergy(candidate),
				]),
			);
			fillerCrew = candidates.filler
				.filter((candidate) => (scaledEnergies.get(candidate) ?? 0) > 0)
				.slice()
				.sort(
					(a, b) =>
						(scaledEnergies.get(b) ?? 0) -
						(scaledEnergies.get(a) ?? 0),
				)
				.slice(0, FILLER_TEAM_SIZE)
				.map((candidate) => candidate.item);
			// 充当はエナジーレート順に最大1日ずつ（表示計算と同じ）。
			// 次の回の回復隊選定で、候補と重なる顔ぶれの集計に使う。
			previousFillerWorkDays = fillerCrew.map((item, index) => ({
				item,
				days: Math.min(1, Math.max(0, leftoverDays - index)),
			}));
		}
	}
	// すきま隊が決まると顔ぶれの無料分で必要量が動くため、
	// すきま隊がいる場合だけ回復隊・すきま隊を選び直す。
	if (pass === 0 && fillerCrew.length === 0) {
		break;
	}
	}

	return { potCrew, chanceCrew, vigorCrew, fillerCrew };
}

/** 合計表の行の区分。 */
/**
 * 合計表の行効率を表示する実質稼働の下限（時間）。
 * 実質稼働（稼働日数 − マイナス稼働）がこれ未満の行は
 * 効率を出さない（「—」）。微小稼働では1日換算レートが
 * 意味を持たず、表示が0.00日なのに効率だけ出て混乱する
 * ため。合計・合算効率の計算には影響しない（表示のみ）。
 */
export const MIN_ROW_EFFICIENCY_HOURS = 0.1;

/** 行の稼働効率。実質稼働が下限未満・null なら null。 */
function rowEfficiency(
	total: number,
	netDays: number | null,
): number | null {
	return netDays !== null && netDays * 24 >= MIN_ROW_EFFICIENCY_HOURS
		? total / netDays
		: null;
}

/**
 * 行効率のうちマイナス稼働による上乗せ分（表示用）。
 * 実質効率（合計 ÷ 相殺後日数）− 相殺前効率（合計 ÷ 稼働日数）。
 * 例えば実質効率30,000・上乗せ12,000なら、本体の生産
 * レートは18,000。マイナス稼働がない行、相殺前・相殺後の
 * どちらかが下限未満の行では null（カッコを出さない）。
 */
export function rowEfficiencyBonus(
	total: number,
	days: number,
	creditDays: number,
): number | null {
	const netDays = days - creditDays;
	if (
		creditDays <= 0 ||
		days * 24 < MIN_ROW_EFFICIENCY_HOURS ||
		netDays * 24 < MIN_ROW_EFFICIENCY_HOURS
	) {
		return null;
	}
	return total / netDays - total / days;
}

export type CombinedTableRole =
	| "main"
	| "pot"
	| "chance"
	| "vigor"
	| "night"
	| "filler";

/** 合計表の1行（ポケモン1匹ぶん）。 */
export type CombinedTableRow = {
	role: CombinedTableRole;
	/** 本隊行だけ（3食1日自動編成）：何食目か（0=朝・1=昼・2=夕）。 */
	mealIndex?: number;
	/** すきま隊の行だけ：実際に採用されたモード。 */
	fillerMode?: FillerCrewMode;
	/** すきま隊の行だけ：枠のモード選択（自動／手動固定）。 */
	fillerModeSelection?: FillerCrewModeSelection;
	/** 対象ポケモン。 */
	item: PokemonBoxItem;
	/** メインスキル名（英語キー。スキル欄に併記する表示用）。 */
	skillName: string;
	/** きのみのタイプ（きのみ欄のアイコン表示用）。 */
	berryType: PokemonType;
	/** おてつだい1回あたりのきのみ個数（きのみ欄の表示用）。 */
	berryCountPerHelp: number;
	/**
	 * きのみの好物倍率（きのみ欄の表示用）：好物でなければ 1、
	 * 好物なら 2、EXフィールドの好物効果が効く好物なら 2.4。
	 */
	berryStrengthBonus: number;
	/** きのみエナジー。 */
	berryEnergy: number;
	/**
	 * スキルエナジー。チャンス増加の配分（発生源で分けたもの）
	 * もここに合算する（専用の列は持たない）。
	 */
	skillEnergy: number;
	/**
	 * あまり食材エナジー：その行の稼働時間に集めた食材のうち
	 * 料理に使われなかった分を、隙間食材と同じ評価（食材の
	 * 素のエナジー × 料理倍率）で数えたもの。本隊は数えない
	 * （常に0。在庫として次の料理に使われた分は必要量相殺で
	 * 織り込み済みで、残りを頭打ちなしに数えると退化解が
	 * 最適になるため）、すきま隊は
	 * 集めた全量（同）、鍋・チャンス・回復・夜間の各要員は
	 * レシピ外のあまりと、必要量の頭打ちを超えたレシピ食材
	 * のあまりだけ（頭打ち以内のレシピ食材はマイナス稼働に
	 * 換算するため数えない）。すきま隊の「いつのまに育成」は 0。
	 */
	ingredientEnergy: number;
	/** 料理エナジーの配分（本隊のみ。大成功10%期待値込み）。 */
	cookingEnergy: number;
	/**
	 * スキル食材の固定分（個数。スキル欄の表示用）：その行の
	 * 稼働時間ぶんの自分のスキル食材（全食材ランダム分を除く）
	 * ＋その行に帰属したスキル（メンバ依存）の付与分。
	 */
	skillIngredients: CollectedIngredient[];
	/** スキル食材の全食材ランダム分の個数（スキル欄の表示用）。 */
	skillRandomCount: number;
	/**
	 * スキルできのみを集める個数（スキル欄の表示用）。
	 * きのみバースト系のみ（発動1回分の合計個数 × 発動回数）。
	 */
	skillBerryCount: number;
	/**
	 * 稼働時間中のスキル発動回数（期待値。スキル欄の表示用）。
	 * 既存の計算で使っている発動回数をそのまま出す。
	 * 稼働0の行は 0。
	 */
	skillActivations: number;
	/**
	 * あまり食材の内訳（個数。あまり食材欄の表示用）：
	 * ingredientEnergy と対になる量（本隊は必要数を超えた分、
	 * すきま隊は集めた全量、鍋・チャンス・回復・夜間の各要員は
	 * レシピ外＋頭打ちを超えたレシピ食材のあまり。
	 * すきま隊「いつのまに育成」は空）。
	 */
	surplusIngredients: CollectedIngredient[];
	/**
	 * レシピ食材のあまりのうち、料理列にカッコで参考表示する
	 * 分（個数）：鍋・チャンス・回復・夜間の各要員は本隊の必要量の
	 * 肩代わりに使われた分（「料理に使用」としてあまり食材欄
	 * にも分けて出す）、すきま隊はレシピ食材のあまり全量。
	 * 本隊行には付けない（本隊のあまりはエナジーに数えない）。
	 */
	recipeSurplusIngredients: CollectedIngredient[];
	/**
	 * recipeSurplusIngredients の全盛り換算値（参考表示専用）：
	 * 料理列と同じ単価（レシピボーナス・レベルボーナス・
	 * フィールド倍率・大成功10%込みの最終エナジー ÷ 必要
	 * 食材エナジー合計）で換算したもの。合計・効率には
	 * 入れない（すきま隊は鍋の隙間食材として計上済みの分と
	 * 二重に足さないための参考値）。
	 */
	recipeSurplusEnergy: number;
	/**
	 * マイナス稼働（日数）：他隊のあまり食材が本隊の稼働を
	 * 減らした分のうち、この行に按分された量。鍋・チャンス・
	 * 回復・夜間の各要員だけが対象で、本隊・すきま隊は 0。
	 * 行の効率の分母は days からこれを引いた日数になる。
	 */
	surplusWorkCreditDays: number;
	/**
	 * 夜間隊のスキル効果によるマイナス稼働（日数）。鍋拡張・
	 * 元気回復・付与レシピ食材を、他隊の必要量や稼働を変えずに
	 * 浮く人日へ換算した量。夜間隊以外は0。行の効率の分母と
	 * 合計稼働日数から差し引く。
	 */
	nightSkillWorkCreditDays: number;
	/** nightSkillWorkCreditDays の内訳。 */
	nightSkillWorkCreditBreakdown: {
		pot: number;
		vigor: number;
		memberDependent: number;
	};
	/**
	 * 料理に充当した食材（個数。料理欄の表示用。本隊のみ）：
	 * 届けた量に食材ごとの頭打ち倍率を掛けたもの。
	 */
	appliedIngredients: CollectedIngredient[];
	/**
	 * おてぼ効果（表示用・参考値）：おてつだいボーナス所持者
	 * が、在籍しているあいだに編成全体の倍率を平均でどれ
	 * だけ押し上げたか（1人ぶんの上乗せ倍率の時間重み平均）。所持者
	 * でない・稼働0のときは null。合計には影響しない。
	 */
	helpingBonusEffect: number | null;
	/** 行の合計エナジー。 */
	total: number;
	/** 稼働日数（人日）。出せないとき null。 */
	days: number | null;
	/**
	 * 稼働効率（合計 ÷（日数 − マイナス稼働））。
	 * 相殺後の実質稼働が MIN_ROW_EFFICIENCY_HOURS 未満・
	 * null のとき null（表示は「—」）。
	 */
	efficiency: number | null;
	/**
	 * 効率のうちマイナス稼働による上乗せ分（表示用）。
	 * 実質効率 − 相殺前効率。マイナス稼働がない行・
	 * 相殺前後のどちらかが下限未満の行では null。
	 */
	efficiencyBonus: number | null;
	/**
	 * その枠の稼働時間ぶんに集める食材（表示専用・読み出し
	 * 専用で、本隊の必要数や他の数字には影響しない）。
	 */
	ingredients: CollectedIngredient[];
};

/** 編成平均の重み付けプール：その日に稼働するポケモンと稼働時間。 */
export type BerryBurstPoolEntry = {
	item: PokemonBoxItem;
	/** その文脈（シナリオ・枠）での割り当て稼働時間（時間）。 */
	hours: number;
};

/**
 * きのみバースト系所持者のスキルエナジーを、その日の「編成平均」
 * で評価し直す倍率を返す。
 *
 * バースト1回分のうち自分の分は上流の自動編成計算のまま変えず、
 * 仲間分の単価だけを「所持者本人を除く、その日の全稼働ポケモン
 * のきのみ1個単価（きのみエナジー ÷ きのみ個数）を稼働時間で
 * 重み付け平均した値」に差し替える。個数（自分の分・仲間分・
 * species 由来の個数）は自動編成計算のまま。バースト系の
 * スキルエナジーは全額が1回分のバースト値に比例するため、
 * 倍率はそのままスキルエナジー全体に掛けられる。
 *
 * フォールバック：所持者以外に稼働ポケモンがいない（重みの
 * 合計が 0）ときと、バースト系でないときは 1（従来の自動
 * 編成の値をそのまま使う）。
 */
function berryBurstAverageScale(args: {
	holder: PokemonBoxItem;
	pool: BerryBurstPoolEntry[];
	helpParameter: StrengthParameter;
	unitPriceOf: (item: PokemonBoxItem) => number;
}): number {
	const breakdown = getBerryBurstBreakdown(args.holder, args.helpParameter);
	if (breakdown === null || breakdown.othersCount <= 0) {
		return 1;
	}
	let weightedPrice = 0;
	let totalHours = 0;
	for (const entry of args.pool) {
		if (entry.item === args.holder || entry.hours <= 0) {
			continue;
		}
		weightedPrice += args.unitPriceOf(entry.item) * entry.hours;
		totalHours += entry.hours;
	}
	if (totalHours <= 0) {
		return 1;
	}
	const averagePrice = weightedPrice / totalHours;
	const replaced =
		breakdown.selfTotal + breakdown.othersCount * 4 * averagePrice;
	return replaced / breakdown.total;
}

/** きのみ1個単価の遅延キャッシュ（ポケモンごとに1回だけ計算する）。 */
function berryUnitPriceCache(helpParameter: StrengthParameter) {
	const cache = new Map<PokemonBoxItem, number>();
	return (item: PokemonBoxItem): number => {
		const cached = cache.get(item);
		if (cached !== undefined) {
			return cached;
		}
		const price = getBerryUnitPrice(item, helpParameter);
		cache.set(item, price);
		return price;
	};
}

/**
 * きのみ表示情報の遅延キャッシュ（ポケモンごとに1回だけ
 * 計算する。好物判定・個数はおてつだい条件だけで決まり、
 * シナリオには依らない）。
 */
function berryDisplayInfoCache(helpParameter: StrengthParameter) {
	const cache = new Map<PokemonBoxItem, BerryDisplayInfo>();
	return (item: PokemonBoxItem): BerryDisplayInfo => {
		const cached = cache.get(item);
		if (cached !== undefined) {
			return cached;
		}
		const info = getBerryDisplayInfo(item, helpParameter);
		cache.set(item, info);
		return info;
	};
}

/**
 * すきま隊の表示用：バースト所持者のスキルエナジーを、その日の
 * 編成平均（合計表の主表＝95維持と同じ日の割り当て時間の
 * プール）で評価し直したすきま隊結果を返す。対象がいなければ
 * 渡された結果をそのまま返す。「いつのまに育成」を採用した
 * 要員はスキルエナジーが 0 のため変わらない（枠ごとに判定）。
 */
export function adjustFillerCrewBerryBurst(args: {
	filler: FillerCrewResult;
	pool: BerryBurstPoolEntry[];
	helpParameter: StrengthParameter;
}): FillerCrewResult {
	const unitPriceOf = berryUnitPriceCache(args.helpParameter);
	let changed = false;
	const members = args.filler.members.map((member) => {
		if (
			member.skillEnergy <= 0 ||
			!isBerryBurstFamilySkill(resolveMainSkillName(member.item))
		) {
			return member;
		}
		const scale = berryBurstAverageScale({
			holder: member.item,
			pool: args.pool,
			helpParameter: args.helpParameter,
			unitPriceOf,
		});
		if (scale === 1) {
			return member;
		}
		changed = true;
		const skillEnergy = member.skillEnergy * scale;
		return {
			...member,
			skillEnergy,
			referenceEnergy:
				member.referenceEnergy + (skillEnergy - member.skillEnergy),
		};
	});
	if (!changed) {
		return args.filler;
	}
	return {
		...args.filler,
		members,
		totalReferenceEnergy: members.reduce(
			(sum, member) => sum + member.referenceEnergy,
			0,
		),
	};
}

/**
 * 夜間隊のスキル（メンバ依存）の受け手1枠分の生産単価。
 * 夜間隊員本人と、夜間隊以外の全隊メンバーを稼働時間で
 * 重み付け平均した仮想メンバーで共用する。
 */
export type NightRecipientYield = {
	/** 実在メンバーならその項目。仮想枠では undefined。 */
	item?: PokemonBoxItem;
	/** 解決したメインスキル名。仮想枠では空文字。 */
	skillName: string;
	/** ポケモンのタイプ。仮想枠では undefined。 */
	type?: PokemonType;
	/** フォームID。仮想枠では undefined。 */
	idForm?: number;
	/** 24時間のスキル発動回数（仮想枠は稼働時間重み平均）。 */
	dailySkillCount: number;
	/** 24時間の通常おてつだい回数（仮想枠は稼働時間重み平均）。 */
	helpCount: number;
	/** スキル発動率（発動回数 ÷ 通常おてつだい回数）。 */
	skillRate: number;
	/** 通常おてつだい1回あたりの素の食材期待値。 */
	perHelpIngredients: Map<IngredientName, number>;
	/** 通常おてつだい1回あたりのきのみエナジー。 */
	perHelpBerryEnergy: number;
	/** 自分のスキル発動1回あたりの食材期待値。 */
	perActivationIngredients: Map<IngredientName, number>;
	/** 自分のスキル発動1回あたりの調整済みスキルエナジー。 */
	perActivationEnergy: number;
	/**
	 * スキルコピーで得られる発動1回あたりの食材期待値。
	 * コピー不可・コピー自身・サポートS／ブーストは0。
	 * 仮想枠では、コピー不可の割合も含めた全メンバーの
	 * 稼働時間重み平均として薄まる。
	 */
	copyIngredients: Map<IngredientName, number>;
	/** スキルコピーで得られる発動1回あたりのエナジー。 */
	copyEnergy: number;
};

/**
 * 夜間受け手単価のキャッシュ。おてつだい条件が同じ範囲で
 * 使い回す前提で、呼び出し側が条件ごとに作り直す。
 */
export type NightRecipientYieldCache = Map<string, NightRecipientYield>;

function emptyNightRecipientYield(): NightRecipientYield {
	return {
		skillName: "",
		dailySkillCount: 0,
		helpCount: 0,
		skillRate: 0,
		perHelpIngredients: new Map(),
		perHelpBerryEnergy: 0,
		perActivationIngredients: new Map(),
		perActivationEnergy: 0,
		copyIngredients: new Map(),
		copyEnergy: 0,
	};
}

function ingredientMapOf(
	detailMap: Partial<Record<IngredientName, PokedayIngredientDailyDetail>>,
	pick: (detail: PokedayIngredientDailyDetail) => number,
	divisor: number,
): Map<IngredientName, number> {
	const result = new Map<IngredientName, number>();
	if (divisor <= 0) {
		return result;
	}
	for (const [name, detail] of Object.entries(detailMap)) {
		if (detail === undefined) {
			continue;
		}
		const value = pick(detail) / divisor;
		if (value > 0) {
			result.set(name as IngredientName, value);
		}
	}
	return result;
}

function getNightRecipientYield(args: {
	item: PokemonBoxItem;
	helpParameter: StrengthParameter;
	helpBonusCount: number;
	copyLevel: number;
	cache: NightRecipientYieldCache;
}): NightRecipientYield {
	const key = `${args.item.serialize()}|${args.helpBonusCount}|${args.copyLevel}`;
	const cached = args.cache.get(key);
	if (cached !== undefined) {
		return cached;
	}
	const stats = getMemberSkillStats(
		args.item,
		args.helpParameter,
		args.helpBonusCount,
	);
	const detailMap = getDailyIngredientDetailMapWithStrengthParameter(
		args.item,
		args.helpParameter,
		args.helpBonusCount,
	);
	const skillName = resolveMainSkillName(args.item);
	const perActivationIngredients = ingredientMapOf(
		detailMap,
		(detail) => detail.skill,
		stats.skillCount,
	);
	const perActivationEnergy =
		stats.skillCount > 0 ? stats.skillEnergy / stats.skillCount : 0;
	let copyIngredients = new Map<IngredientName, number>();
	let copyEnergy = 0;
	if (
		!nonCopyableSkillNames.has(skillName) &&
		!isSkillCopySkill(skillName) &&
		skillName !== "Extra Helpful S" &&
		skillName !== "Helper Boost" &&
		skillName !== "Skillful Help S"
	) {
		if (args.copyLevel === args.item.iv.skillLevel) {
			copyIngredients = new Map(perActivationIngredients);
			copyEnergy = perActivationEnergy;
		} else {
			const variantItem = new PokemonBoxItem(
				args.item.iv.clone({ skillLevel: args.copyLevel }),
			);
			const variantStats = getMemberSkillStats(
				variantItem,
				args.helpParameter,
				args.helpBonusCount,
			);
			const variantMap = getDailyIngredientDetailMapWithStrengthParameter(
				variantItem,
				args.helpParameter,
				args.helpBonusCount,
			);
			copyIngredients = ingredientMapOf(
				variantMap,
				(detail) => detail.skill,
				variantStats.skillCount,
			);
			copyEnergy =
				variantStats.skillCount > 0
					? variantStats.skillEnergy / variantStats.skillCount
					: 0;
		}
	}
	const result: NightRecipientYield = {
		item: args.item,
		skillName,
		type: args.item.iv.pokemon.type,
		idForm: args.item.iv.idForm,
		dailySkillCount: stats.skillCount,
		helpCount: stats.helpCount,
		skillRate:
			stats.helpCount > 0
				? Math.min(1, Math.max(0, stats.skillCount / stats.helpCount))
				: 0,
		perHelpIngredients: ingredientMapOf(
			detailMap,
			(detail) => detail.base,
			stats.helpCount,
		),
		perHelpBerryEnergy:
			stats.helpCount > 0 ? stats.berryStrength / stats.helpCount : 0,
		perActivationIngredients,
		perActivationEnergy,
		copyIngredients,
		copyEnergy,
	};
	args.cache.set(key, result);
	return result;
}

function averageNightRecipientYield(
	entries: readonly { yield: NightRecipientYield; hours: number }[],
): NightRecipientYield {
	const totalHours = entries.reduce(
		(sum, entry) => sum + Math.max(0, entry.hours),
		0,
	);
	if (totalHours <= 0) {
		return emptyNightRecipientYield();
	}
	const averageMap = (
		pick: (value: NightRecipientYield) => Map<IngredientName, number>,
	): Map<IngredientName, number> => {
		const result = new Map<IngredientName, number>();
		for (const entry of entries) {
			const weight = Math.max(0, entry.hours) / totalHours;
			if (weight <= 0) {
				continue;
			}
			for (const [name, value] of pick(entry.yield)) {
				result.set(name, (result.get(name) ?? 0) + value * weight);
			}
		}
		return result;
	};
	const average = (pick: (value: NightRecipientYield) => number): number =>
		entries.reduce(
			(sum, entry) =>
				sum + (Math.max(0, entry.hours) / totalHours) * pick(entry.yield),
			0,
		);
	return {
		skillName: "",
		dailySkillCount: average((value) => value.dailySkillCount),
		helpCount: average((value) => value.helpCount),
		skillRate: average((value) => value.skillRate),
		perHelpIngredients: averageMap((value) => value.perHelpIngredients),
		perHelpBerryEnergy: average((value) => value.perHelpBerryEnergy),
		perActivationIngredients: averageMap(
			(value) => value.perActivationIngredients,
		),
		perActivationEnergy: average((value) => value.perActivationEnergy),
		copyIngredients: averageMap((value) => value.copyIngredients),
		copyEnergy: average((value) => value.copyEnergy),
	};
}

function mergeCollectedIngredients(
	...groups: readonly (readonly CollectedIngredient[])[]
): CollectedIngredient[] {
	const totals = new Map<IngredientName, number>();
	for (const group of groups) {
		for (const entry of group) {
			if (entry.count > 0) {
				totals.set(entry.name, (totals.get(entry.name) ?? 0) + entry.count);
			}
		}
	}
	return [...totals.entries()]
		.map(([name, count]) => ({ name, count }))
		.sort((a, b) => b.count - a.count);
}

function collectedFromIngredientMap(
	map: Map<IngredientName, number>,
): CollectedIngredient[] {
	return [...map.entries()]
		.filter(([, count]) => count > 1e-12)
		.map(([name, count]) => ({ name, count }))
		.sort((a, b) => b.count - a.count);
}

/** スキル（メンバ依存）のスキル名かどうか。 */
export function isMemberDependentSkillName(skillName: string): boolean {
	return (
		skillName === "Extra Helpful S" ||
		skillName === "Helper Boost" ||
		skillName === "Skillful Help S" ||
		isSkillCopySkill(skillName) ||
		skillName === "Energizing Cheer S (Nuzzle)"
	);
}

/** スキル（メンバ依存）の受け手プールの1件（仮想枠の材料）。 */
export type MemberDependentRecipientEntry = {
	item: PokemonBoxItem;
	/** その文脈での稼働時間（重み）。 */
	hours: number;
	/** そのポケモンの生産単価を出すときのおてぼ人数。 */
	helpBonusCount: number;
};

/**
 * スキル（メンバ依存）1匹分の効果（夜間隊・すきま隊で共用）。
 *
 * 受け手は常に5枠：実在メンバー（夜間隊員／すきま隊員）の
 * 人数分は本人たち、残りは実在メンバー以外の全隊メンバーを
 * 稼働時間で重み付け平均した仮想メンバーで埋める。同じ
 * ポケモンが複数隊にいる場合は、各隊の稼働時間がそのまま
 * 重みとして合算される。仮想枠の材料が無い場合は、仮想枠を
 * 実在メンバーの平均にする。
 *
 * - サポートS／カバーS：付与おてつだいは5枠へ均等に配る。
 *   カバーSは加えてランダムな1匹への追加発動抽選
 *   （ほっぺすりすりと同じ形、指数は副値）も行う。
 * - ブースト：付与数は同タイプの種類数の期待値で決める。
 *   実在メンバーの種類に、仮想枠数×「実在メンバーにいない
 *   同タイプの種類が仮想プールの稼働時間に占める割合」を
 *   足し、整数の種類数のあいだは付与数を直線で補間する。
 *   付与おてつだいは5枠全員に付く。
 * - コピー：自分の枠を除く5枠が対象で、実在するコピー不可の
 *   メンバーは分母から除く。仮想枠は分母に残り、その単価は
 *   コピー不可・コピー自身・サポートS／ブーストの割合も
 *   含めて薄まる。コピー先がチャンス持ちでもチャンス増加は
 *   数えない（単価にチャンス分が入っていないため）。
 * - ほっぺすりすり：自分を含む5枠が対象。仮想枠は発動率と
 *   1回分の生産をそれぞれ平均してから確率を掛ける近似。
 *   誘発先がチャンス持ちでもチャンス増加は数えない。
 *
 * 付与おてつだいではスキルは発動しないため、付与分は素の
 * 食材ときのみエナジーだけ。発動回数は呼び出し側が実稼働で
 * 按分した値を渡す（稼働0なら0で、効果も0になる）。
 * 対象スキルでない・発動0の場合は null。
 */
export function calculateMemberDependentEffect(args: {
	/** 発生源のポケモン。 */
	item: PokemonBoxItem;
	/** 実稼働で按分した発動回数（期待値）。 */
	activations: number;
	/** 実在メンバー（発生源を含む隊の全員）。 */
	realMembers: readonly PokemonBoxItem[];
	/** realMembers の中での発生源の位置。 */
	sourceIndex: number;
	/** 実在メンバーの生産単価を出すときのおてぼ人数。 */
	realHelpBonusCount: number;
	/** 仮想枠の材料（実在メンバー以外の全隊メンバー）。 */
	virtualEntries: readonly MemberDependentRecipientEntry[];
	helpParameter: StrengthParameter;
	recipientCache: NightRecipientYieldCache;
}): {
	/** 付与きのみ・コピー／誘発したスキルの直接エナジー。 */
	directEnergy: number;
	/** 付与された食材。 */
	grantedIngredients: CollectedIngredient[];
} | null {
	const skillName = resolveMainSkillName(args.item);
	if (!isMemberDependentSkillName(skillName) || args.activations <= 0) {
		return null;
	}
	const recipientYieldOf = (
		item: PokemonBoxItem,
		helpBonusCount: number,
		copyLevel: number,
	): NightRecipientYield =>
		getNightRecipientYield({
			item,
			helpParameter: args.helpParameter,
			helpBonusCount,
			copyLevel,
			cache: args.recipientCache,
		});
	const copyLevel = args.item.iv.skillLevel;
	const realYields = args.realMembers.map((entry) =>
		recipientYieldOf(entry, args.realHelpBonusCount, copyLevel),
	);
	const virtualEntries = args.virtualEntries.filter(
		(entry) => entry.hours > 0,
	);
	const virtualYield =
		virtualEntries.length > 0
			? averageNightRecipientYield(
					virtualEntries.map((entry) => ({
						yield: recipientYieldOf(
							entry.item,
							entry.helpBonusCount,
							copyLevel,
						),
						hours: entry.hours,
					})),
				)
			: averageNightRecipientYield(
					realYields.map((value) => ({ yield: value, hours: 1 })),
				);
	const virtualCount = Math.max(0, 5 - args.realMembers.length);
	const slots: {
		yield: NightRecipientYield;
		realIndex: number | null;
	}[] = [
		...realYields.map((value, index) => ({
			yield: value,
			realIndex: index,
		})),
		...Array.from({ length: virtualCount }, () => ({
			yield: virtualYield,
			realIndex: null,
		})),
	];
	const granted = new Map<IngredientName, number>();
	let directEnergy = 0;
	const addScaledIngredients = (
		source: Map<IngredientName, number>,
		scale: number,
	) => {
		if (scale === 0) {
			return;
		}
		for (const [name, value] of source) {
			granted.set(name, (granted.get(name) ?? 0) + value * scale);
		}
	};
	if (skillName === "Extra Helpful S" || skillName === "Skillful Help S") {
		const grantsPerActivation = getSkillValue(
			skillName,
			Math.min(args.item.iv.skillLevel, getMaxSkillLevel(skillName)),
		);
		const totalGrants = args.activations * grantsPerActivation;
		for (const slot of slots) {
			addScaledIngredients(
				slot.yield.perHelpIngredients,
				totalGrants / slots.length,
			);
			directEnergy +=
				(totalGrants * slot.yield.perHelpBerryEnergy) / slots.length;
		}
		if (skillName === "Skillful Help S") {
			const exponent = getSkillSubValue(
				"Skillful Help S",
				Math.min(
					args.item.iv.skillLevel,
					getMaxSkillLevel("Skillful Help S"),
				),
			);
			for (const slot of slots) {
				const probability = 1 - (1 - slot.yield.skillRate) ** exponent;
				const scale = (args.activations * probability) / slots.length;
				addScaledIngredients(slot.yield.perActivationIngredients, scale);
				directEnergy += scale * slot.yield.perActivationEnergy;
			}
		}
	} else if (skillName === "Helper Boost") {
		const realSpecies = new Set(
			args.realMembers
				.filter(
					(entry) => entry.iv.pokemon.type === args.item.iv.pokemon.type,
				)
				.map((entry) => entry.iv.idForm),
		);
		let species = realSpecies.size;
		if (virtualCount > 0 && virtualEntries.length > 0) {
			const totalHours = virtualEntries.reduce(
				(sum, entry) => sum + entry.hours,
				0,
			);
			const newSpeciesShare =
				totalHours > 0
					? virtualEntries
							.filter(
								(entry) =>
									entry.item.iv.pokemon.type ===
										args.item.iv.pokemon.type &&
									!realSpecies.has(entry.item.iv.idForm),
							)
							.reduce((sum, entry) => sum + entry.hours, 0) / totalHours
					: 0;
			species += virtualCount * newSpeciesShare;
		}
		species = Math.min(5, Math.max(1, species));
		const level = Math.min(
			args.item.iv.skillLevel,
			getMaxSkillLevel("Helper Boost"),
		);
		const lowerSpecies = Math.floor(species);
		const upperSpecies = Math.ceil(species);
		const lowerGrants = getSkillValue("Helper Boost", level, lowerSpecies);
		const upperGrants = getSkillValue("Helper Boost", level, upperSpecies);
		const grantsPerActivation =
			lowerGrants + (upperGrants - lowerGrants) * (species - lowerSpecies);
		const totalGrants = args.activations * grantsPerActivation;
		for (const slot of slots) {
			addScaledIngredients(slot.yield.perHelpIngredients, totalGrants);
			directEnergy += totalGrants * slot.yield.perHelpBerryEnergy;
		}
	} else if (isSkillCopySkill(skillName)) {
		const targets = slots.filter(
			(slot) =>
				slot.realIndex !== args.sourceIndex &&
				!(
					slot.realIndex !== null &&
					nonCopyableSkillNames.has(slot.yield.skillName)
				),
		);
		if (targets.length > 0) {
			for (const slot of targets) {
				addScaledIngredients(
					slot.yield.copyIngredients,
					args.activations / targets.length,
				);
				directEnergy +=
					(args.activations * slot.yield.copyEnergy) / targets.length;
			}
		}
	} else {
		const exponent = args.item.iv.skillLevel + 1;
		for (const slot of slots) {
			const probability = 1 - (1 - slot.yield.skillRate) ** exponent;
			const scale = (args.activations * probability) / slots.length;
			addScaledIngredients(slot.yield.perActivationIngredients, scale);
			directEnergy += scale * slot.yield.perActivationEnergy;
		}
	}
	return {
		directEnergy,
		grantedIngredients: collectedFromIngredientMap(granted),
	};
}

/** 夜間隊員1匹分のスキル効果（合計表の行へ反映する材料）。 */
type NightSkillEffect = {
	/** チャンス増加とスキル（メンバ依存）の直接エナジー。 */
	skillEnergy: number;
	/** スキル（メンバ依存）で付与された食材。 */
	grantedIngredients: CollectedIngredient[];
	/** 付与食材のうち本隊稼働を浮かせたレシピ食材。 */
	usedGrantIngredients: CollectedIngredient[];
	/** 鍋拡張によるマイナス稼働（日数）。 */
	potNegativeDays: number;
	/** 元気回復によるマイナス稼働（日数）。 */
	vigorNegativeDays: number;
	/** 付与レシピ食材によるマイナス稼働（日数）。 */
	memberNegativeDays: number;
};

function emptyNightSkillEffect(): NightSkillEffect {
	return {
		skillEnergy: 0,
		grantedIngredients: [],
		usedGrantIngredients: [],
		potNegativeDays: 0,
		vigorNegativeDays: 0,
		memberNegativeDays: 0,
	};
}

/** 合計表のシナリオ（元気の前提）。 */
export type CombinedScenario = "maintain95" | "maintain61" | "noRecovery";

/** 合計表1つぶん（シナリオごと）。 */
export type CombinedScenarioTable = {
	scenario: CombinedScenario;
	rows: CombinedTableRow[];
	/** 料理エナジーの合計（大成功なし）。 */
	cookingBaseTotal: number;
	/** 料理エナジーの合計（大成功10%期待値込み）。 */
	cookingExpectedTotal: number;
	/** 総エナジー（料理は10%期待値込みで数えた合計）。 */
	totalEnergy: number;
	/** 総エナジー（料理は大成功なしで数えた合計）。 */
	totalEnergyNoSuccess: number;
	/** 合計稼働日数（人日）。本隊の日数が出ないとき null。 */
	totalDays: number | null;
	/** 総合効率（総エナジー ÷ 合計稼働日数）。 */
	combinedEfficiency: number | null;
	/**
	 * 総合効率の分母を5人日に切り上げて計算したかどうか。
	 * 自動編成（480回試行・2400回試行）の評価・結果表示
	 * でのみ立つ（合計5人日未満に縮めても効率が上がらない
	 * ようにするため）。現在の編成の合計表では立たない。
	 */
	combinedEfficiencyFlooredToFiveDays?: boolean;
	/** 合計稼働日数が5人日を超えているかどうか。 */
	exceedsFiveDays: boolean;
	/** 全行分の食材ごとの合計（表示専用）。 */
	ingredientTotals: CollectedIngredient[];
	/**
	 * そのシナリオの回復要員が下限をまかなえるかどうか。
	 * 回復隊なしシナリオでは null。
	 */
	vigorCrewFeasible: boolean | null;
	/**
	 * すきま隊のチャンス増加（帰属順 本隊→鍋隊→夜間隊→
	 * すきま隊→チャンス隊 のすきま隊分。シナリオごとの
	 * 余り時間で変わる）。
	 */
	fillerChanceGain: number;
	/**
	 * チャンス隊の限界貢献（すきま隊の発生源を先に積んだ
	 * 後で測った分。すきま隊にチャンス持ちがいなければ
	 * チャンス隊結果の incrementalGain と一致する）。
	 */
	chanceCrewGain: number;
};

/**
 * 合計表（ポケモン × 項目）の集計（参考値専用）。
 *
 * 本隊と4つの参考枠（鍋要員・料理チャンス要員・元気維持・
 * すきま隊）の全ポケモンについて、エナジーの出どころごとに
 * 分けた表を、元気の前提が違う3シナリオぶん作る。見出しの
 * 稼働効率・合計稼働日数・自動編成には一切入れない。
 *
 * 帰属ルール：
 * - 料理エナジーは本隊に帰属し、メンバーへは「届けた食材
 *   エナジー」の比率で配分する：そのシナリオのLP割り当て
 *   日数 × 1日供給レートで届けた量に、スキル（メンバ依存）の
 *   付与分を発生源に帰属させた量を加え、食材ごとにフルの
 *   必要数（ボーナス差し引き前）で頭打ちしてから「個数 ×
 *   食材の素のエナジー」を合計したものが重み。付与分の
 *   帰属は、付与おてつだい＝所持者、コピーした食材系
 *   スキル＝コピーしたポケモン、ほっぺすりすりの追加
 *   発動＝ほっぺすりすり所持者（付与分はそのスキルで増えた
 *   分なので、発動した側の届けた分として数える）。
 *   日数の比率だと、短時間でたくさん集めるメンバーほど
 *   取り分が小さくなり実貢献より低く出るため、時間では
 *   なく届けた中身で配る。全員の重みが0になる異常ケース
 *   では割り当て日数の比率にフォールバックする。大成功
 *   なしの値と10%期待値込みの値の両方を合計として持ち、
 *   行の配分と総エナジーは10%期待値込みで数える（大成功
 *   なしの総エナジーも別に返す）。
 * - チャンス増加は発生源で分ける（帰属順は本隊→鍋隊→
 *   夜間隊→要員）：本隊の発動分（mainChanceGain）は本隊の
 *   チャンス持ちへ「1回あたりの確率上昇 × 推定発動回数」の
 *   比率で、鍋隊のマジカルフレイム分（potChanceGain）は
 *   鍋隊の持ち主へ、夜間隊分（nightChanceGain）は夜間隊の
 *   持ち主へ、要員の限界貢献分はチャンス要員へ同じ比率で
 *   配分する。各行の合計に他隊分は混ざらない。
 *   配分した額は専用の列には出さず、発生源の行のスキル欄
 *   に合算する（スキルが起こした増加なので、スキル名の
 *   併記で出どころが分かる）。
 * - 鍋要員には料理エナジーを配分しない（鍋隊自身の拡張は
 *   料理を作るための前提条件として扱う）。回復要員にも
 *   料理エナジーの配分・差し引きをしない。回復の効果（維持
 *   できた場合と回復なしの場合の日数の差）は合計に加算
 *   しない：他の数字がすべて元気維持前提の効果量なのに、
 *   維持できていない状態との差額を足すと前提が混ざるため。
 *   回復要員の働きは、シナリオごとの日数の違いとしてのみ
 *   表に現れる。夜間隊の鍋拡張・元気回復だけは、他隊の
 *   必要量・稼働を変えずにマイナス稼働として数える。
 * - きのみ・スキルエナジーは全隊分を含める（各ポケモンの
 *   生産分）。本隊と夜間隊のスキル（メンバ依存）の
 *   エナジーは発生源がスキルなので、独立した行は作らず、
 *   発生源のポケモンの行のスキル欄に寄せる（付与
 *   おてつだいのきのみ分を含む）。夜間隊の受け手は常に
 *   5枠で、夜間隊員以外の枠は夜間隊以外の全隊メンバーを
 *   稼働時間で重み付け平均した仮想メンバーにする。
 * - きのみバースト系のスキルエナジーは、その日の「編成
 *   平均」で評価し直す：バースト1回分の自分の分は上流の
 *   自動編成計算のまま、仲間分の単価だけを「所持者本人を
 *   除く、その日の全稼働ポケモンのきのみ1個単価を、その
 *   シナリオの割り当て時間で重み付け平均した値」に差し
 *   替える（個数は自動編成計算のまま）。本隊の所持者も
 *   ここでは編成平均に直す（レシピ詳細の本隊表示は隊内の
 *   実編成で評価した値で、合計表とは別になる）。所持者
 *   以外に稼働ポケモンがいないシナリオでは、従来の自動
 *   編成の値のまま。
 * - あまり食材の会計は隊で分かれる。鍋・チャンス・回復・夜間の
 *   各要員が集めたレシピ食材のあまりは、エナジー換算せず
 *   本隊の必要量から差し引いて本隊日数を減らし、浮いた
 *   日数を集めた要員へ「マイナス稼働」として按分する
 *   （元気維持側で計算済みの surplusWorkCredit を使う。
 *   必要量の頭打ちを超えた分は対象外）。レシピ外のあまりと
 *   頭打ちを超えた分は、すきま隊の隙間食材と同じ評価
 *   （食材の素のエナジー × 料理倍率＝フィールドボーナス・
 *   イベントの料理倍率込み）であまり食材エナジーとして
 *   数える。本隊のあまり（必要数を超えて集まった分）は
 *   エナジーに数えず、個数の内訳だけ出す。3食1日では次の
 *   料理に使われた分は在庫相殺で必要量を減らす形で既に
 *   価値が織り込まれており、最後に残った分を鍋容量の
 *   頭打ちなしに料理倍率で数えると、食材ゲットS系を本隊で
 *   長時間働かせてあまりを稼ぐ退化解が最適になってしまう
 *   ため（2026-12-27監査。単一レシピ版・手動編成も同じ
 *   会計にそろえる）。すきま隊のあまり（採用モードどおり。
 *   「抽選する」は全量、「いつのまに育成」は食材を集めない
 *   ので 0）は、レシピ食材分も含めて従来どおり隙間食材の
 *   評価で数える（1匹最大24時間の余り時間の生産で、すきま
 *   隊のあまりで本隊を減らすと余り時間が増えてもっと集める
 *   循環になるため）。
 * - レシピ食材のあまりは、料理列にカッコで参考表示する：
 *   個数と、料理列と同じ単価（最終エナジー÷必要食材
 *   エナジー合計。全盛り）で換算した値を併記するが、合計・
 *   効率には入れない（すきま隊は隙間食材として計上済みの
 *   分と二重に足さない）。鍋・チャンス・回復・夜間の各要員は
 *   肩代わりに使われた分だけをカッコに出し、あまり食材欄
 *   でも「料理に使用」として分けて出す。本隊行にはカッコ
 *   表示を付けない（本隊のあまりはエナジーに数えない）。
 * - 「集めた食材」は表示専用の読み出しで、各行にその枠の
 *   稼働時間ぶんの食材獲得数（通常おてつだいの食材＋スキル
 *   食材、その枠のパラメータ・おてつだいボーナス適用後の
 *   レート）を付ける。すきま隊で「いつのまに育成」を採用した
 *   要員は食材を集めないので空になる。スキル（メンバ依存）の付与
 *   おてつだいで得る食材は、発生源がスキル効果のため
 *   行には付けない。
 * - 表示用の内訳（どの数字にも影響しない）：スキル欄には
 *   その行のスキルで生まれるもの（スキル食材の固定分＋
 *   帰属した付与分、ランダム分の個数、きのみバースト系の
 *   スキルきのみ個数）、あまり食材欄にはあまり食材の内訳
 *   （個数）、料理欄には本隊の充当した食材（個数）を
 *   あわせて持つ。おてぼ効果は、おてつだいボーナス所持者が
 *   在籍中に編成全体の倍率を平均でどれだけ押し上げたか
 *   （その所持者1人ぶんの上乗せ倍率の時間重み平均）で、
 *   本隊はシナリオの割り当て日数での重なりの文脈、連隊
 *   （鍋＋チャンス＋回復）は連隊の稼働時間の重なりの文脈、
 *   すきま隊は期待所持者数の文脈、夜間隊は夜間隊内の
 *   所持者数の文脈で計算する参考表示。
 *
 * 日数の数え方：
 * - 本隊はシナリオごとの上限なしLP割り当て日数（元気維持の
 *   枠組みと同じ物差し。見出しの24時間上限ありの稼働日数
 *   とは一致しない場合がある）。他隊のあまり食材の
 *   マイナス稼働クレジットが適用されている場合は、差し引き
 *   後の日数になる。
 * - 要員は「稼働時間 ÷ 24」。到達不能な要員も24時間働いた
 *   ものとして数える（旧サマリーでは合計から除いていた）。
 *   行の効率の分母は、マイナス稼働を相殺した日数。
 * - 合計稼働日数は行の日数の合計から夜間隊のスキル効果に
 *   よるマイナス稼働を引いた値（減った本隊日数＋他隊の
 *   実稼働＋すきま隊稼働−夜間スキル分。あまり食材の
 *   マイナス稼働は本隊日数の減少として既に織り込み済み
 *   なので二重に引かない）。5人日を超えても
 *   そのまま出し、超えているかどうかを exceedsFiveDays で
 *   示す。総合効率は超過していてもそのまま計算する
 *   （分母が増えるだけ）。
 * - 本隊が集め切れない（LPが解けない）シナリオでは、
 *   料理エナジーを数えず、合計日数・総合効率は null。
 *
 * シナリオで変わるのは、本隊の日数と生産（元気曲線が違う
 * ため）、回復要員の時間、すきま隊の余り時間に加え、
 * それらを受ける夜間隊のスキル（メンバ依存）の受け手
 * 平均と、元気回復のマイナス稼働換算に使う回復隊・残り
 * 必要量である。鍋・チャンスの枠組みの数字はシナリオ共通
 * （それぞれの枠組みの定常状態モデルのまま）。
 */
/**
 * 合計表の本隊セグメント（3食1日自動編成用）：食ごとの本隊と
 * その食の料理エナジー。渡すと本隊行は食ごとに分かれ、料理
 * エナジーは食ごとに届けた食材エナジーの比率で配分される。
 * chanceWeights は本隊チャンス増加の配分ウェイト（メンバーと
 * 同じ並び。確率上昇 × 発動回数）。省略時は従来の単一本隊。
 */
export type CombinedMainSegment = {
	/** 何食目か（0=朝・1=昼・2=夕）。 */
	mealIndex: number;
	team: PokemonBoxItem[];
	main: VigorScenarioMain;
	/** その食の料理エナジー（大成功10%期待値込み）。 */
	cookingExpectedTotal: number;
	/** その食の料理エナジー（大成功なし）。 */
	cookingBaseTotal: number;
	chanceWeights?: readonly number[];
};

export function calculateCombinedTables(args: {
	/** レシピの現在の本隊。 */
	team: PokemonBoxItem[];
	/** レシピの最終エナジー（1食分）。 */
	finalEnergy: number;
	mealCount: 1 | 3;
	/**
	 * レシピの必要食材（1食分。元気維持の計算に使ったレシピと
	 * 同じもの）。あまり食材のレシピ／レシピ外の切り分けと、
	 * カッコ参考表示の換算単価（最終エナジー÷必要食材
	 * エナジー合計）に使う。
	 */
	recipeIngredients: readonly { name: IngredientName; count: number }[];
	/** 大成功期待値込みの料理エナジー合計（1日分）。 */
	greatSuccessExpectedEnergy: number;
	/** おてつだい条件（きのみ単価とバースト内訳の算出に使う）。 */
	helpParameter: StrengthParameter;
	/**
	 * レシピ側の計算条件（フィールドボーナス・イベント用）。
	 * あまり食材エナジーの料理倍率に使う。省略時は倍率なし
	 * （フィールドボーナス0・イベントなし相当）。
	 */
	dishParameter?: StrengthParameter;
	vigor: VigorMaintenanceResult;
	pot: PotCrewResult;
	chance: ChanceCrewResult;
	/**
	 * 夜間隊の結果（全レシピ共通の固定枠。省略時は0匹として
	 * 扱い、従来と完全に同じ表になる）。集めた食材のマイナス
	 * 稼働クレジットは vigor 側に適用済みの前提で、鍋拡張・
	 * 元気回復・チャンス・スキル（メンバ依存）の効果はここで反映する。
	 */
	night?: NightCrewResult;
	/**
	 * 夜間受け手単価のキャッシュ（おてつだい条件が同じ範囲で
	 * 使い回す。自動編成の評価をまたぐ再計算を避けるため）。
	 */
	nightRecipientYieldCache?: NightRecipientYieldCache;
	/** シナリオごとのすきま隊の結果（余り時間はシナリオごとに違う）。 */
	fillers: Record<CombinedScenario, FillerCrewResult>;
	/**
	 * 作るシナリオ（省略時は3つ全部）。自動編成（480回試行・2400回試行）の評価では
	 * ["maintain95"] だけを渡して残りの表構築を省く。
	 */
	scenarios?: readonly CombinedScenario[];
	/**
	 * 食ごとの本隊セグメント（3食1日自動編成用）。渡すと
	 * maintain95 の本隊行・料理按分・きのみバーストの母集団・
	 * 夜間受け手の母集団・すきま隊の期待所持者数の母集団は
	 * セグメント合算で計算する（vigor.maintain95.main は
	 * 使わない）。team は夜間隊の全体回復の人数倍率に使う
	 * 代表本隊として扱う。
	 */
	mainSegments?: readonly CombinedMainSegment[];
	/**
	 * 在庫として次の料理に使われた他隊のあまり食材（3食1日
	 * 自動編成用。要員結果オブジェクト → 使われた分）。渡された
	 * 要員は、その分をあまり食材エナジーに数えず「料理に使用」
	 * として分け、マイナス稼働も付けない（本隊の必要量を
	 * 減らす形で既に織り込み済みのため）。
	 */
	stockUsedByMember?: ReadonlyMap<object, CollectedIngredient[]>;
}): CombinedScenarioTable[] {
	const { team, finalEnergy, mealCount, chance } = args;
	const unitPriceOf = berryUnitPriceCache(args.helpParameter);
	const berryInfoOf = berryDisplayInfoCache(args.helpParameter);
	// あまり食材エナジーの料理倍率（すきま隊の隙間食材と同じ：
	// 食材の素のエナジーにフィールドボーナスとイベントの
	// 料理倍率がかかる）。
	const dishRate =
		args.dishParameter === undefined
			? 1
			: (1 + args.dishParameter.fieldBonus / 100) *
				getEventBonus(
					args.dishParameter.event,
					args.dishParameter.customEventBonus,
				).dish;
	/** 集めた食材（個数）→ あまり食材エナジー（隙間食材と同じ評価）。 */
	const surplusEnergyOf = (ingredients: CollectedIngredient[]): number =>
		ingredients.reduce(
			(sum, entry) =>
				sum + entry.count * ingredientStrength[entry.name] * dishRate,
			0,
		);
	const cookingBaseTotal = finalEnergy * mealCount;
	const cookingExpectedTotal = args.greatSuccessExpectedEnergy;
	// レシピ食材の切り分けと、カッコ参考表示の換算単価
	// （料理列と同じ単価：大成功10%期待値込みの最終エナジー
	// ÷ 必要食材エナジー合計。レシピボーナス・レベル
	// ボーナス・フィールド倍率が全部乗った「全盛り」の単価）。
	const recipeIngredientNames = new Set(
		args.recipeIngredients.map((ingredient) => ingredient.name),
	);
	const requirementEnergyTotal = args.recipeIngredients.reduce(
		(sum, ingredient) =>
			sum +
			ingredient.count * mealCount * ingredientStrength[ingredient.name],
		0,
	);
	const recipeSurplusUnitPrice =
		requirementEnergyTotal > 0
			? cookingExpectedTotal / requirementEnergyTotal
			: 0;
	/** レシピ食材のあまり（個数）→ カッコ参考表示の全盛り換算値。 */
	const recipeSurplusEnergyOf = (
		ingredients: CollectedIngredient[],
	): number =>
		ingredients.reduce(
			(sum, entry) =>
				sum +
				entry.count *
					ingredientStrength[entry.name] *
					recipeSurplusUnitPrice,
			0,
		);
	/** あまり食材のうちレシピ食材分だけを切り出す。 */
	const recipePartOf = (
		ingredients: CollectedIngredient[],
	): CollectedIngredient[] =>
		ingredients.filter((entry) => recipeIngredientNames.has(entry.name));
	// 本隊のチャンス持ちごとの配分ウェイト（確率上昇 × 発動回数）。
	const mainChanceWeights = new Map<PokemonBoxItem, number>();
	for (const member of chance.mainTeamMembers) {
		const weight = member.chancePerActivation * member.activations;
		mainChanceWeights.set(
			member.item,
			(mainChanceWeights.get(member.item) ?? 0) + weight,
		);
	}
	const mainChanceWeightTotal = [...mainChanceWeights.values()].reduce(
		(sum, weight) => sum + weight,
		0,
	);
	// チャンス要員ごとの配分ウェイト（同じく確率上昇 × 発動回数）。
	const crewChanceWeightTotal = chance.members.reduce(
		(sum, member) =>
			sum + member.chancePerActivation * member.activations,
		0,
	);
	// 鍋隊のマジカルフレイム持ちごとの配分ウェイト（同じ比率）。
	const potChanceWeights = new Map<PokemonBoxItem, number>();
	for (const member of chance.potTeamMembers) {
		const weight = member.chancePerActivation * member.activations;
		potChanceWeights.set(
			member.item,
			(potChanceWeights.get(member.item) ?? 0) + weight,
		);
	}
	const potChanceWeightTotal = [...potChanceWeights.values()].reduce(
		(sum, weight) => sum + weight,
		0,
	);
	const buildTable = (
		scenario: CombinedScenario,
		main: VigorScenarioMain,
		vigorCrew: VigorCrewMemberResult[],
		vigorCrewFeasible: boolean | null,
		filler: FillerCrewResult,
		credit: SurplusWorkCredit,
		vigorRemainder: number,
	): CombinedScenarioTable => {
		const rows: CombinedTableRow[] = [];
		// 本隊セグメント（3食1日自動編成では食ごと、従来は1つ）。
		const segments: readonly CombinedMainSegment[] =
			scenario === "maintain95" && args.mainSegments !== undefined
				? args.mainSegments
				: [
						{
							mealIndex: -1,
							team,
							main,
							cookingExpectedTotal,
							cookingBaseTotal,
						},
					];
		const mainDays = segments.some(
			(segment) => segment.main.totalDays === null,
		)
			? null
			: segments.reduce(
					(sum, segment) => sum + (segment.main.totalDays ?? 0),
					0,
				);
		// きのみバースト系の編成平均のプール：そのシナリオの
		// 割り当て時間で重み付けする（本隊はLP割り当て日数 ×
		// 24時間、要員は各枠の稼働時間）。
		const burstPool: BerryBurstPoolEntry[] = [
			...segments.flatMap((segment) =>
				segment.team.map((item, index) => ({
					item,
					hours: (segment.main.workDaysByPokemon[index] ?? 0) * 24,
				})),
			),
			...args.pot.members.map((member) => ({
				item: member.item,
				hours: member.hours,
			})),
			...chance.members.map((member) => ({
				item: member.item,
				hours: member.hours,
			})),
			...vigorCrew.map((member) => ({
				item: member.item,
				hours: member.hours,
			})),
			...(args.night?.members ?? []).map((member) => ({
				item: member.item,
				hours: member.hours,
			})),
			...filler.members.map((member) => ({
				item: member.item,
				hours: member.hours,
			})),
		];
		// バースト所持者のスキルエナジーを編成平均で評価し直す
		// （本隊の行も、レシピ詳細の隊内実編成の値ではなく
		// ここでは編成平均に直すのが合計表の仕様）。
		const adjustSkill = (item: PokemonBoxItem, skill: number): number => {
			if (
				skill <= 0 ||
				!isBerryBurstFamilySkill(resolveMainSkillName(item))
			) {
				return skill;
			}
			return (
				skill *
				berryBurstAverageScale({
					holder: item,
					pool: burstPool,
					helpParameter: args.helpParameter,
					unitPriceOf,
				})
			);
		};
		let cookingAttributed = 0;
		let cookingBaseAttributed = 0;
		// 本隊チャンス増加の配分ウェイト合計。セグメントが
		// ウェイトを持つ場合はその合計、無ければ従来の
		// 本隊メンバー集計を使う。
		const segmentChanceWeightTotal = segments.reduce(
			(sum, segment) =>
				sum +
				(segment.chanceWeights ?? []).reduce(
					(inner, weight) => inner + weight,
					0,
				),
			0,
		);
		const mainGainWeightTotal =
			segmentChanceWeightTotal > 0
				? segmentChanceWeightTotal
				: mainChanceWeightTotal;
		for (const segment of segments) {
			const segmentMain = segment.main;
			const segmentDays = segmentMain.totalDays;
			// 料理エナジーの按分の重み：その食で届けた食材
			// エナジー（正味の必要数で頭打ち済み）。全員の重みが
			// 0の異常ケースでは割り当て日数の比率にフォールバック
			// する（下の cooking の計算で分岐）。
			const deliveredWeights = segment.team.map(
				(_, index) =>
					segmentMain.deliveredIngredientEnergyByPokemon[index] ?? 0,
			);
			const deliveredWeightTotal = deliveredWeights.reduce(
				(sum, weight) => sum + weight,
				0,
			);
			segment.team.forEach((item, index) => {
				const days =
					segmentDays === null
						? null
						: (segmentMain.workDaysByPokemon[index] ?? 0);
				// 本隊の稼働が0日（集める食材が無い等）でも料理
				// エナジーは消さず、届けた量の重みがあればそれで、
				// 無ければ本隊で均等に配分する。
				const cooking =
					segmentDays === null || days === null
						? 0
						: deliveredWeightTotal > 0
							? (segment.cookingExpectedTotal *
									(deliveredWeights[index] ?? 0)) /
									deliveredWeightTotal
							: segmentDays > 0
								? (segment.cookingExpectedTotal * days) /
									segmentDays
								: segment.team.length > 0
									? segment.cookingExpectedTotal /
										segment.team.length
									: 0;
				cookingAttributed += cooking;
				cookingBaseAttributed +=
					segment.cookingExpectedTotal > 0
						? (cooking * segment.cookingBaseTotal) /
							segment.cookingExpectedTotal
						: 0;
				const weight =
					segment.chanceWeights?.[index] ??
					(segments.length === 1
						? (mainChanceWeights.get(item) ?? 0)
						: 0);
				const gain =
					mainGainWeightTotal > 0
						? (chance.mainChanceGain * weight) /
							mainGainWeightTotal
						: 0;
				const berry = segmentMain.berryEnergyByPokemon[index] ?? 0;
				// スキル（メンバ依存）のエナジーは、発生源の
				// ポケモンのスキル欄に寄せる（独立した行は
				// 作らない）。きのみバースト系の編成平均への
				// 評価し直しは自分自身のスキルエナジーにだけ
				// 掛け、寄せた分には掛けない。チャンス増加の
				// 配分もスキル欄に合算する（専用の列は持たない）。
				const skill =
					adjustSkill(
						item,
						segmentMain.skillEnergyByPokemon[index] ?? 0,
					) +
					(segmentMain.teamSkillBonusEnergyByPokemon[index] ?? 0) +
					gain;
				// あまり食材：必要数を超えて集まった分だけ
				// （充当量は料理按分の重みと対になる量）。本隊の
				// あまりはエナジーに数えない（個数の内訳だけ出す）。
				// 3食1日では次の料理に使われた分は在庫相殺で
				// 必要量を減らす形で既に価値が織り込まれており、
				// 最後に残った分を鍋容量の頭打ちなしに料理倍率で
				// 数えると、食材ゲットS系を本隊で長時間働かせて
				// あまりを稼ぐ退化解が最適になってしまうため
				// （2026-12-27監査）。単一レシピ版・手動編成でも
				// 同じ会計にそろえる（行・総量の歪み防止と、
				// 3食版との比較可能性のため）。
				const surplus =
					segmentDays === null
						? []
						: (segmentMain.surplusIngredientsByPokemon[index] ?? []);
				const ingredient = 0;
				const total = berry + skill + ingredient + cooking;
				const berryInfo = berryInfoOf(item);
				rows.push({
					role: "main",
					...(segment.mealIndex >= 0
						? { mealIndex: segment.mealIndex }
						: {}),
					item,
					skillName: resolveMainSkillName(item),
					berryType: berryInfo.type,
					berryCountPerHelp: berryInfo.countPerHelp,
					berryStrengthBonus: berryInfo.strengthBonus,
					berryEnergy: berry,
					skillEnergy: skill,
					ingredientEnergy: ingredient,
					cookingEnergy: cooking,
					skillIngredients:
						segmentDays === null
							? []
							: (segmentMain.skillIngredientsByPokemon[index] ?? []),
					skillRandomCount:
						segmentDays === null
							? 0
							: (segmentMain.skillRandomCountByPokemon[index] ?? 0),
					skillBerryCount:
						segmentDays === null
							? 0
							: (segmentMain.skillBerryCountByPokemon[index] ?? 0),
					skillActivations:
						segmentDays === null
							? 0
							: (segmentMain.skillActivationsByPokemon[index] ?? 0),
					surplusIngredients: surplus,
					// 本隊行にはカッコ参考表示を付けない。
					recipeSurplusIngredients: [],
					recipeSurplusEnergy: 0,
					surplusWorkCreditDays: 0,
					nightSkillWorkCreditDays: 0,
					nightSkillWorkCreditBreakdown: {
						pot: 0,
						vigor: 0,
						memberDependent: 0,
					},
					appliedIngredients:
						segmentDays === null
							? []
							: (segmentMain.deliveredIngredientsByPokemon[index] ?? []),
					helpingBonusEffect:
						segmentMain.helpingBonusEffectByPokemon[index] ?? null,
					total,
					days,
					efficiency: rowEfficiency(total, days),
					// 本隊行にはマイナス稼働がない。
					efficiencyBonus: null,
					ingredients:
						segmentDays === null
							? []
							: (segmentMain.ingredientTotalsByPokemon[index] ?? []),
				});
			});
		}
		// おてぼ効果の表示用。連隊（鍋＋チャンス＋回復）は
		// 在籍時間の重なりの文脈で、すきま隊は期待所持者数の
		// 文脈で、夜間隊は夜間隊内の所持者数で計算する。
		const holderCountOf = (items: PokemonBoxItem[]): number =>
			items.filter(
				(item) => item.iv.hasHelpingBonusInActiveSubSkills,
			).length;
		const nightHolderCount = holderCountOf(
			(args.night?.members ?? []).map((member) => member.item),
		);
		// 連隊メンバー（このシナリオの稼働時間つき）と、その
		// 重なりから出したメンバーごとの期待有効人数。
		const supportEntries = [
			...args.pot.members.map((member) => ({
				role: "pot" as const,
				item: member.item,
				hours: member.hours,
			})),
			...chance.members.map((member) => ({
				role: "chance" as const,
				item: member.item,
				hours: member.hours,
			})),
			...vigorCrew.map((member) => ({
				role: "vigor" as const,
				item: member.item,
				hours: member.hours,
			})),
		];
		const supportHolderIndexes = supportEntries.flatMap(
			(entry, index) =>
				entry.item.iv.hasHelpingBonusInActiveSubSkills ? [index] : [],
		);
		const supportHoursList = supportEntries.map((entry) => entry.hours);
		const supportExpectedCounts = helpingBonusWeightsByCount(
			supportHoursList,
			supportHolderIndexes,
			Math.min(5, supportHolderIndexes.length),
		).map((weights) =>
			[...weights.entries()].reduce(
				(sum, [count, weight]) => sum + count * weight,
				0,
			),
		);
		const supportEffectOf = (
			role: SupportCrewRole,
			member: { item: PokemonBoxItem; hours: number },
		): number | null => {
			const index = supportEntries.findIndex(
				(entry) => entry.role === role && entry.item === member.item,
			);
			return index < 0
				? null
				: helpingBonusMarginalEffect(
						supportHoursList,
						supportHolderIndexes,
						index,
					);
		};
		// すきま隊の期待所持者数（本隊＋連隊の稼働時間の母集団）。
		const fillerExpectedCount = fillerHelpingBonusExpectedCount({
			fillerItems: filler.members.map((member) => member.item),
			pool: [
				...segments.flatMap((segment) =>
					segment.team.map((item, index) => ({
						item,
						hours:
							(segment.main.workDaysByPokemon[index] ?? 0) * 24,
					})),
				),
				...supportEntries,
			],
		});
		const fillerEffectOf = (member: {
			item: PokemonBoxItem;
			hours: number;
		}): number | null => {
			if (
				!member.item.iv.hasHelpingBonusInActiveSubSkills ||
				member.hours <= 0 ||
				fillerExpectedCount <= 0
			) {
				return null;
			}
			// 限界倍率（もう1人所持者が増えたときの倍率の
			// 上乗せ分）を期待所持者数で評価する。
			const before = Math.min(5, fillerExpectedCount);
			const after = Math.min(5, Math.max(0, fillerExpectedCount - 1));
			return (1 - 0.05 * after) / (1 - 0.05 * before);
		};
		// 夜間隊のスキル効果。他隊の必要量・稼働は変えず、鍋拡張と
		// 元気回復は浮く人日（マイナス稼働）へ、料理チャンスと
		// スキル（メンバ依存）の直接生産はエナジーへ換算する。
		const nightMembers = args.night?.members ?? [];
		const nightEffects = new Map<object, NightSkillEffect>(
			nightMembers.map((member) => [member, emptyNightSkillEffect()]),
		);
		if (nightMembers.length > 0) {
			const recipientCache =
				args.nightRecipientYieldCache ??
				new Map<string, NightRecipientYield>();
			const recipientYieldOf = (
				item: PokemonBoxItem,
				helpBonusCount: number,
				copyLevel: number,
			): NightRecipientYield =>
				getNightRecipientYield({
					item,
					helpParameter: args.helpParameter,
					helpBonusCount,
					copyLevel,
					cache: recipientCache,
				});
			// 料理チャンス増加を発生源へ配分する。
			const nightChanceWeights = new Map<PokemonBoxItem, number>();
			for (const member of chance.nightTeamMembers) {
				const weight = member.chancePerActivation * member.activations;
				nightChanceWeights.set(
					member.item,
					(nightChanceWeights.get(member.item) ?? 0) + weight,
				);
			}
			const nightChanceWeightTotal = [...nightChanceWeights.values()].reduce(
				(sum, weight) => sum + weight,
				0,
			);
			if (nightChanceWeightTotal > 0 && chance.nightChanceGain !== 0) {
				for (const member of nightMembers) {
					const effect = nightEffects.get(member);
					if (effect !== undefined) {
						effect.skillEnergy +=
							(chance.nightChanceGain *
								(nightChanceWeights.get(member.item) ?? 0)) /
							nightChanceWeightTotal;
					}
				}
			}
			// スキル（メンバ依存）の受け手は常に5枠。夜間隊員の人数分は
			// 本人たち、残りは夜間隊以外の全隊メンバーを稼働時間で
			// 重み付け平均した仮想メンバーで埋める。同じポケモンが
			// 複数隊にいる場合は、各隊の稼働時間がそのまま重みとして
			// 合算される。夜間隊以外に稼働メンバーがいない場合は、
			// 仮想枠を夜間隊員の平均にする。
			const nightBonusCount = countTeamHelpingBonus(
				nightMembers.map((member) => member.item),
			);
			const nonNightEntries: {
				item: PokemonBoxItem;
				hours: number;
				helpBonusCount: number;
			}[] = [
				...segments.flatMap((segment) =>
					segment.team.map((item, index) => ({
						item,
						hours:
							(segment.main.workDaysByPokemon[index] ?? 0) * 24,
						helpBonusCount: countTeamHelpingBonus(segment.team),
					})),
				),
				// 連隊メンバーは重なりから出した期待有効人数
				// （整数に丸める）、すきま隊は期待所持者数で数える。
				...supportEntries.map((entry, index) => ({
					item: entry.item,
					hours: entry.hours,
					helpBonusCount: Math.round(
						supportExpectedCounts[index] ?? 0,
					),
				})),
				...filler.members.map((member) => ({
					item: member.item,
					hours: member.hours,
					helpBonusCount: Math.round(fillerExpectedCount),
				})),
			].filter((entry) => entry.hours > 0);
			nightMembers.forEach((member, sourceIndex) => {
				const effect = calculateMemberDependentEffect({
					item: member.item,
					activations: member.skillActivations,
					realMembers: nightMembers.map((entry) => entry.item),
					sourceIndex,
					realHelpBonusCount: nightBonusCount,
					virtualEntries: nonNightEntries,
					helpParameter: args.helpParameter,
					recipientCache,
				});
				if (effect === null) {
					return;
				}
				const nightEffect = nightEffects.get(member);
				if (nightEffect !== undefined) {
					nightEffect.skillEnergy += effect.directEnergy;
					nightEffect.grantedIngredients = mergeCollectedIngredients(
						nightEffect.grantedIngredients,
						effect.grantedIngredients,
					);
				}
			});
			// 鍋拡張：鍋隊の必要量・稼働は変えず、現在の鍋隊の
			// 1人日あたり拡張量で浮く人日に換算する。鍋隊が使えない
			// 場合は夜間隊員自身の24時間拡張量を1人日の基準にし、
			// 必要量を超える拡張分は数えない。
			const potEntries = nightMembers.flatMap((member) => {
				const amount = getPotExpansionAmount(member.item);
				return amount === null
					? []
					: [
							{
								member,
								amount,
								expansion: amount * member.skillActivations,
							},
						];
			});
			if (args.pot.crewRequirement > 0 && potEntries.length > 0) {
				const crewExpansion = args.pot.members.reduce(
					(sum, member) =>
						sum + member.amountPerActivation * member.skillActivations,
					0,
				);
				const crewDays =
					args.pot.members.reduce((sum, member) => sum + member.hours, 0) /
					24;
				let rawDays: number[];
				let capDays: number;
				if (crewDays > 0 && crewExpansion > 0) {
					const rate = crewExpansion / crewDays;
					rawDays = potEntries.map((entry) => entry.expansion / rate);
					capDays = crewDays;
				} else {
					rawDays = potEntries.map((entry) => {
						const dailyActivations = recipientYieldOf(
							entry.member.item,
							nightBonusCount,
							entry.member.item.iv.skillLevel,
						).dailySkillCount;
						const dailyExpansion = entry.amount * dailyActivations;
						return dailyExpansion > 0
							? entry.expansion / dailyExpansion
							: 0;
					});
					const totalExpansion = potEntries.reduce(
						(sum, entry) => sum + entry.expansion,
						0,
					);
					const rawTotal = rawDays.reduce((sum, value) => sum + value, 0);
					capDays =
						totalExpansion > args.pot.crewRequirement &&
						totalExpansion > 0
							? (rawTotal * args.pot.crewRequirement) / totalExpansion
							: rawTotal;
				}
				const rawTotal = rawDays.reduce((sum, value) => sum + value, 0);
				const scale =
					rawTotal > capDays && rawTotal > 0 ? capDays / rawTotal : 1;
				potEntries.forEach((entry, index) => {
					const effect = nightEffects.get(entry.member);
					if (effect !== undefined) {
						effect.potNegativeDays += (rawDays[index] ?? 0) * scale;
					}
				});
			}
			// 元気回復：必要回復量・回復隊の稼働は変えず、現在の
			// 回復隊の1人日あたり出力で浮く人日に換算する。全体回復の
			// 人数倍率は本隊メンバーと同じ扱い。回復隊が使えない場合は
			// 夜間隊員自身の24時間出力を1人日の基準にし、残り必要量を
			// 超える回復分は数えない。
			const vigorEntries = nightMembers.flatMap((member) => {
				const info = getVigorRecoveryInfo(member.item);
				const selfAmount = getSelfRecoveryAmount(member.item) ?? 0;
				if (info === null && selfAmount <= 0) {
					return [];
				}
				const pointsPerActivation =
					(info === null
						? 0
						: vigorPointsPerActivation(info, team.length, "member")) +
					selfAmount;
				return [
					{
						member,
						pointsPerActivation,
						points: pointsPerActivation * member.skillActivations,
					},
				];
			});
			if (vigorRemainder > 0 && vigorEntries.length > 0) {
				const crewPoints = vigorCrew.reduce(
					(sum, member) =>
						sum + member.pointsPerActivation * member.skillActivations,
					0,
				);
				const crewDays =
					vigorCrew.reduce((sum, member) => sum + member.hours, 0) / 24;
				let rawDays: number[];
				let capDays: number;
				if (crewDays > 0 && crewPoints > 0) {
					const rate = crewPoints / crewDays;
					rawDays = vigorEntries.map((entry) => entry.points / rate);
					capDays = crewDays;
				} else {
					rawDays = vigorEntries.map((entry) => {
						const dailyActivations = recipientYieldOf(
							entry.member.item,
							nightBonusCount,
							entry.member.item.iv.skillLevel,
						).dailySkillCount;
						const dailyPoints =
							entry.pointsPerActivation * dailyActivations;
						return dailyPoints > 0 ? entry.points / dailyPoints : 0;
					});
					const totalPoints = vigorEntries.reduce(
						(sum, entry) => sum + entry.points,
						0,
					);
					const rawTotal = rawDays.reduce((sum, value) => sum + value, 0);
					capDays =
						totalPoints > vigorRemainder && totalPoints > 0
							? (rawTotal * vigorRemainder) / totalPoints
							: rawTotal;
				}
				const rawTotal = rawDays.reduce((sum, value) => sum + value, 0);
				const scale =
					rawTotal > capDays && rawTotal > 0 ? capDays / rawTotal : 1;
				vigorEntries.forEach((entry, index) => {
					const effect = nightEffects.get(entry.member);
					if (effect !== undefined) {
						effect.vigorNegativeDays += (rawDays[index] ?? 0) * scale;
					}
				});
			}
			// 付与レシピ食材：本隊が実際に届けている量を上限に、
			// あまり食材と同じマイナス稼働へ換算する。本隊日数そのものは
			// 変えず、合計日数から差し引く。換算率は既存のあまり食材
			// クレジットがあればその実績率、なければ本隊日数÷届けた
			// 食材エナジーを使う。
			if (mainDays !== null && mainDays > 0) {
				const mainApplied = new Map<IngredientName, number>();
				for (const ingredients of segments.flatMap(
					(segment) => segment.main.deliveredIngredientsByPokemon,
				)) {
					for (const entry of ingredients) {
						mainApplied.set(
							entry.name,
							(mainApplied.get(entry.name) ?? 0) + entry.count,
						);
					}
				}
				const grantTotals = new Map<IngredientName, number>();
				for (const member of nightMembers) {
					const effect = nightEffects.get(member);
					for (const entry of effect?.grantedIngredients ?? []) {
						if (recipeIngredientNames.has(entry.name)) {
							grantTotals.set(
								entry.name,
								(grantTotals.get(entry.name) ?? 0) + entry.count,
							);
						}
					}
				}
				const usedTotals = new Map<IngredientName, number>();
				for (const [name, total] of grantTotals) {
					usedTotals.set(name, Math.min(total, mainApplied.get(name) ?? 0));
				}
				const usedSurplusEnergy = [...credit.byMember.values()].reduce(
					(sum, entry) =>
						sum +
						entry.usedIngredients.reduce(
							(inner, ingredient) =>
								inner +
								ingredient.count * ingredientStrength[ingredient.name],
							0,
						),
					0,
				);
				const appliedEnergy = [...mainApplied.entries()].reduce(
					(sum, [name, count]) => sum + count * ingredientStrength[name],
					0,
				);
				const daysPerEnergy =
					credit.savedDays > 0 && usedSurplusEnergy > 0
						? credit.savedDays / usedSurplusEnergy
						: appliedEnergy > 0
							? mainDays / appliedEnergy
							: 0;
				if (daysPerEnergy > 0) {
					const rawEntries = nightMembers.map((member) => {
						const effect = nightEffects.get(member)!;
						const used = effect.grantedIngredients.flatMap((entry) => {
							if (!recipeIngredientNames.has(entry.name)) {
								return [];
							}
							const total = grantTotals.get(entry.name) ?? 0;
							const usedTotal = usedTotals.get(entry.name) ?? 0;
							const count =
								total > 0 ? (entry.count * usedTotal) / total : 0;
							return count > 1e-12 ? [{ name: entry.name, count }] : [];
						});
						const usedEnergy = used.reduce(
							(sum, entry) =>
								sum + entry.count * ingredientStrength[entry.name],
							0,
						);
						return {
							effect,
							used,
							rawDays: usedEnergy * daysPerEnergy,
						};
					});
					const rawTotal = rawEntries.reduce(
						(sum, entry) => sum + entry.rawDays,
						0,
					);
					const scale =
						rawTotal > mainDays && rawTotal > 0 ? mainDays / rawTotal : 1;
					for (const entry of rawEntries) {
						entry.effect.usedGrantIngredients = entry.used;
						entry.effect.memberNegativeDays += entry.rawDays * scale;
					}
				}
			}
		}
		// すきま隊のスキル効果。チャンス帰属順は本隊→鍋隊→
		// 夜間隊→すきま隊→チャンス隊で、すきま隊の発生源を
		// 積んだ後でチャンス隊の限界貢献を測り直す（チャンス隊の
		// 読みをずらさないため）。スキル（メンバ依存）は夜間隊と
		// 同じ5枠受け手で、付与食材はあまり食材経路（鍋隙間換算
		// ＋カッコ参考表示）だけに入れ、マイナス稼働にはしない。
		// 鍋拡張・元気回復は必要量から差し引く形で連隊側に
		// 組み込み済みのため、ここでは数えない（二重計上回避）。
		// "sneaky" と稼働0ではどちらも0。
		const fillerEffects = new Map<
			object,
			{ skillEnergy: number; grantedIngredients: CollectedIngredient[] }
		>(
			filler.members.map((member) => [
				member,
				{ skillEnergy: 0, grantedIngredients: [] },
			]),
		);
		const fillerChanceSources: MainTeamChanceSource[] =
			filler.members.flatMap((member) =>
				member.mode === "draw" &&
				member.hours > 0 &&
				member.chanceAmount !== null
					? [
							{
								item: member.item,
								amount: member.chanceAmount,
								awakeRate: member.chanceAwakeRate,
								asleepRate: member.chanceAsleepRate,
								hours: member.hours,
							},
						]
					: [],
			);
		let fillerChanceGain = 0;
		let chanceCrewGain = chance.incrementalGain;
		if (fillerChanceSources.length > 0) {
			const { awakeHours, asleepHours } = getAwakeAsleepWindow(
				args.helpParameter,
			);
			const gainOf = (
				sources: readonly MainTeamChanceSource[],
			): number =>
				enumerateChanceGain({
					accrualAt: (t) =>
						chanceSourcesAccrualAt(
							sources,
							t,
							awakeHours,
							asleepHours,
						),
					finalEnergy: chance.mealFinalEnergies,
					dayHours: awakeHours + asleepHours,
				}).gain;
			const baseGain = gainOf(chance.baseChanceSources);
			const withFillerGain = gainOf([
				...chance.baseChanceSources,
				...fillerChanceSources,
			]);
			fillerChanceGain = withFillerGain - baseGain;
			chanceCrewGain =
				gainOf([
					...chance.baseChanceSources,
					...fillerChanceSources,
					...chance.crewChanceSources,
				]) - withFillerGain;
			const weights = filler.members.map((member) =>
				member.mode === "draw" && member.chanceAmount !== null
					? member.chanceAmount * member.skillActivations
					: 0,
			);
			const weightTotal = weights.reduce((sum, weight) => sum + weight, 0);
			if (weightTotal > 0 && fillerChanceGain !== 0) {
				filler.members.forEach((member, index) => {
					const effect = fillerEffects.get(member);
					if (effect !== undefined) {
						effect.skillEnergy +=
							(fillerChanceGain * (weights[index] ?? 0)) /
							weightTotal;
					}
				});
			}
		}
		{
			const recipientCache =
				args.nightRecipientYieldCache ??
				new Map<string, NightRecipientYield>();
			const nonFillerEntries: MemberDependentRecipientEntry[] = [
				...segments.flatMap((segment) =>
					segment.team.map((item, index) => ({
						item,
						hours:
							(segment.main.workDaysByPokemon[index] ?? 0) * 24,
						helpBonusCount: countTeamHelpingBonus(segment.team),
					})),
				),
				...supportEntries.map((entry, index) => ({
					item: entry.item,
					hours: entry.hours,
					helpBonusCount: Math.round(
						supportExpectedCounts[index] ?? 0,
					),
				})),
				...nightMembers.map((member) => ({
					item: member.item,
					hours: member.hours,
					helpBonusCount: countTeamHelpingBonus(
						nightMembers.map((entry) => entry.item),
					),
				})),
			].filter((entry) => entry.hours > 0);
			filler.members.forEach((member, sourceIndex) => {
				if (member.mode !== "draw" || member.hours <= 0) {
					return;
				}
				const effect = calculateMemberDependentEffect({
					item: member.item,
					activations: member.skillActivations,
					realMembers: filler.members.map((entry) => entry.item),
					sourceIndex,
					realHelpBonusCount: Math.round(fillerExpectedCount),
					virtualEntries: nonFillerEntries,
					helpParameter: args.helpParameter,
					recipientCache,
				});
				if (effect === null) {
					return;
				}
				const fillerEffect = fillerEffects.get(member);
				if (fillerEffect !== undefined) {
					fillerEffect.skillEnergy += effect.directEnergy;
					fillerEffect.grantedIngredients =
						mergeCollectedIngredients(
							fillerEffect.grantedIngredients,
							effect.grantedIngredients,
						);
				}
			});
		}
		const pushCrewRow = (
			role: CombinedTableRole,
			member: {
				item: PokemonBoxItem;
				hours: number;
				berryEnergy: number;
				skillEnergy: number;
				ingredients: CollectedIngredient[];
				skillIngredients: CollectedIngredient[];
				skillRandomCount: number;
				skillBerryCount: number;
				skillActivations: number;
			},
			gain: number,
			helpingBonusEffect: number | null,
			filler?: {
				mode: FillerCrewMode;
				modeSelection: FillerCrewModeSelection;
				ingredientEnergy: number;
				effectSkillEnergy: number;
				grantedIngredients: CollectedIngredient[];
			},
			nightEffect?: NightSkillEffect,
		) => {
			const { item, hours } = member;
			const ingredients = mergeCollectedIngredients(
				member.ingredients,
				mergeCollectedIngredients(
					nightEffect?.grantedIngredients ?? [],
					filler?.grantedIngredients ?? [],
				),
			);
			const days = hours / 24;
			// チャンス増加の配分はスキル欄に合算する
			// （バーストの編成平均の評価し直しは自分自身の
			// スキルエナジーにだけ掛け、配分には掛けない）。
			const adjustedSkill =
				adjustSkill(item, member.skillEnergy) +
				gain +
				(nightEffect?.skillEnergy ?? 0) +
				(filler?.effectSkillEnergy ?? 0);
			// あまり食材の会計：鍋・チャンス・回復・夜間の各要員は、
			// 本隊の必要量の肩代わりに使われたレシピ食材分を
			// マイナス稼働に換算し（エナジーには数えない）、
			// レシピ外＋頭打ちを超えた分だけを隙間食材として
			// 数える。すきま隊はレシピ食材分も含めて従来どおり
			// 全量を隙間食材として数える（循環回避のため
			// マイナス稼働にはしない）。
			let surplusIngredients: CollectedIngredient[];
			let recipeSurplus: CollectedIngredient[];
			let ingredient: number;
			let creditDays = 0;
			if (role === "filler") {
				surplusIngredients = ingredients;
				recipeSurplus = recipePartOf(ingredients);
				// 自分のあまり食材はすきま隊計算の値のまま、付与分は
				// 同じ鍋隙間換算で足す（対象なし編成では従来と一致）。
				ingredient =
					(filler?.ingredientEnergy ?? 0) +
					surplusEnergyOf(filler?.grantedIngredients ?? []);
			} else {
				const entry = credit.byMember.get(member);
				// 3食1日：在庫として次の料理に使われた分は
				// エナジーに数えず「料理に使用」に分ける
				// （マイナス稼働は付けない）。
				const stockUsed = args.stockUsedByMember?.get(member);
				const used = mergeCollectedIngredients(
					stockUsed ?? entry?.usedIngredients ?? [],
					nightEffect?.usedGrantIngredients ?? [],
				);
				creditDays = stockUsed === undefined ? (entry?.days ?? 0) : 0;
				recipeSurplus = used;
				const usedByName = new Map(
					used.map((usedEntry) => [usedEntry.name, usedEntry.count]),
				);
				surplusIngredients = ingredients
					.map((ingredientEntry) => ({
						name: ingredientEntry.name,
						count:
							ingredientEntry.count -
							(usedByName.get(ingredientEntry.name) ?? 0),
					}))
					.filter((ingredientEntry) => ingredientEntry.count > 1e-9);
				ingredient = surplusEnergyOf(surplusIngredients);
			}
			const total = member.berryEnergy + adjustedSkill + ingredient;
			const berryInfo = berryInfoOf(item);
			const nightCreditDays =
				(nightEffect?.potNegativeDays ?? 0) +
				(nightEffect?.vigorNegativeDays ?? 0) +
				(nightEffect?.memberNegativeDays ?? 0);
			const netDays = days - creditDays - nightCreditDays;
			rows.push({
				role,
				fillerMode: filler?.mode,
				fillerModeSelection: filler?.modeSelection,
				item,
				skillName: resolveMainSkillName(item),
				berryType: berryInfo.type,
				berryCountPerHelp: berryInfo.countPerHelp,
				berryStrengthBonus: berryInfo.strengthBonus,
				berryEnergy: member.berryEnergy,
				skillEnergy: adjustedSkill,
				ingredientEnergy: ingredient,
				cookingEnergy: 0,
				skillIngredients: mergeCollectedIngredients(
					member.skillIngredients,
					mergeCollectedIngredients(
						nightEffect?.grantedIngredients ?? [],
						filler?.grantedIngredients ?? [],
					),
				),
				skillRandomCount: member.skillRandomCount,
				skillBerryCount: member.skillBerryCount,
				skillActivations: member.skillActivations,
				surplusIngredients,
				recipeSurplusIngredients: recipeSurplus,
				recipeSurplusEnergy: recipeSurplusEnergyOf(recipeSurplus),
				surplusWorkCreditDays: creditDays,
				nightSkillWorkCreditDays: nightCreditDays,
				nightSkillWorkCreditBreakdown: {
					pot: nightEffect?.potNegativeDays ?? 0,
					vigor: nightEffect?.vigorNegativeDays ?? 0,
					memberDependent: nightEffect?.memberNegativeDays ?? 0,
				},
				appliedIngredients: [],
				helpingBonusEffect,
				total,
				days,
				// 行の効率はマイナス稼働を相殺した日数で割る。
				efficiency: rowEfficiency(total, netDays),
				efficiencyBonus: rowEfficiencyBonus(
					total,
					days,
					creditDays + nightCreditDays,
				),
				ingredients,
			});
		};
		for (const member of args.pot.members) {
			// 鍋隊のマジカルフレイム持ちには、その発動による
			// チャンス増加分（potChanceGain）を帰属させる
			// （料理エナジー自体は鍋隊に配分しない）。
			const weight = potChanceWeights.get(member.item) ?? 0;
			const gain =
				potChanceWeightTotal > 0
					? (chance.potChanceGain * weight) / potChanceWeightTotal
					: 0;
			pushCrewRow(
				"pot",
				member,
				gain,
				supportEffectOf("pot", member),
			);
		}
		for (const member of chance.members) {
			const weight = member.chancePerActivation * member.activations;
			const gain =
				crewChanceWeightTotal > 0
					? (chanceCrewGain * weight) / crewChanceWeightTotal
					: 0;
			pushCrewRow(
				"chance",
				member,
				gain,
				supportEffectOf("chance", member),
			);
		}
		for (const member of vigorCrew) {
			pushCrewRow(
				"vigor",
				member,
				0,
				supportEffectOf("vigor", member),
			);
		}
		for (const member of args.night?.members ?? []) {
			pushCrewRow(
				"night",
				member,
				0,
				crewHelpingBonusEffect(
					nightHolderCount,
					member.item.iv.hasHelpingBonusInActiveSubSkills,
					member.hours,
				),
				undefined,
				nightEffects.get(member),
			);
		}
		for (const member of filler.members) {
			pushCrewRow(
				"filler",
				member,
				0,
				fillerEffectOf(member),
				{
					mode: member.mode,
					modeSelection: member.modeSelection,
					ingredientEnergy: member.ingredientEnergy,
					effectSkillEnergy:
						fillerEffects.get(member)?.skillEnergy ?? 0,
					grantedIngredients:
						fillerEffects.get(member)?.grantedIngredients ?? [],
				},
			);
		}
		const totalEnergy = rows.reduce((sum, row) => sum + row.total, 0);
		const totalDays =
			mainDays === null
				? null
				: rows.reduce((sum, row) => sum + (row.days ?? 0), 0) -
					rows.reduce(
						(sum, row) => sum + row.nightSkillWorkCreditDays,
						0,
					);
		// 全行分の食材ごとの合計（表示専用）。
		const ingredientTotalsMap = new Map<IngredientName, number>();
		for (const row of rows) {
			for (const entry of row.ingredients) {
				ingredientTotalsMap.set(
					entry.name,
					(ingredientTotalsMap.get(entry.name) ?? 0) + entry.count,
				);
			}
		}
		const ingredientTotals: CollectedIngredient[] = [
			...ingredientTotalsMap.entries(),
		]
			.map(([name, count]) => ({ name, count }))
			.sort((a, b) => b.count - a.count);
		return {
			scenario,
			rows,
			ingredientTotals,
			cookingBaseTotal,
			cookingExpectedTotal,
			totalEnergy,
			totalEnergyNoSuccess:
				totalEnergy - cookingAttributed + cookingBaseAttributed,
			totalDays,
			combinedEfficiency:
				totalDays !== null && totalDays > 0
					? totalEnergy / totalDays
					: null,
			exceedsFiveDays: totalDays !== null && totalDays > 5 + 1e-9,
			vigorCrewFeasible,
			fillerChanceGain,
			chanceCrewGain,
		};
	};
	const builders: Record<CombinedScenario, () => CombinedScenarioTable> = {
		maintain95: () =>
			buildTable(
				"maintain95",
				args.vigor.maintain95.main,
				args.vigor.maintain95.crew,
				args.vigor.maintain95.crewFeasible,
				args.fillers.maintain95,
				args.vigor.maintain95.surplusWorkCredit,
				args.vigor.maintain95.remainder,
			),
		maintain61: () =>
			buildTable(
				"maintain61",
				args.vigor.maintain61.main,
				args.vigor.maintain61.crew,
				args.vigor.maintain61.crewFeasible,
				args.fillers.maintain61,
				args.vigor.maintain61.surplusWorkCredit,
				args.vigor.maintain61.remainder,
			),
		noRecovery: () =>
			buildTable(
				"noRecovery",
				args.vigor.noCrewMain,
				[],
				null,
				args.fillers.noRecovery,
				args.vigor.noCrewSurplusWorkCredit,
				args.vigor.maintain95.remainder,
			),
	};
	const scenarios = args.scenarios ?? [
		"maintain95",
		"maintain61",
		"noRecovery",
	];
	return scenarios.map((scenario) => builders[scenario]());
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

/**
 * 3食1日自動編成の編成入力：レシピ3つ（朝・昼・夕）と
 * 食ごとの本隊、1日共通の連隊（鍋・チャンス・回復）と
 * すきま隊。夜間隊は固定枠として別に渡す。
 */
export type DayPlanCompositionInput = {
	/** 食ごとのレシピ（本来の食材。鍋判定用）。 */
	recipes: readonly PokedayRecipe[];
	/** 食ごとのレシピ（集める／持ち越しスイッチ反映済み）。 */
	teamRecipes: readonly PokedayRecipe[];
	/** 食ごとの本隊（各最大5匹）。 */
	mains: readonly (readonly PokemonBoxItem[])[];
	pot: readonly PokemonBoxItem[];
	chance: readonly PokemonBoxItem[];
	chanceTarget: number;
	vigor: readonly PokemonBoxItem[];
	filler: readonly PokemonBoxItem[];
};

/** 3食1日自動編成の評価結果（95維持前提）。 */
export type DayPlanResult = {
	/** 合計表（本隊行は食ごと）。 */
	table: CombinedScenarioTable;
	potResult: PotCrewResult;
	chanceResult: ChanceCrewResult;
	/** 元気維持（95維持）の内訳。 */
	vigor: {
		requiredRecovery: number;
		faceFreeAllowance: number;
		faceCount: number;
		remainder: number;
		crewFeasible: boolean;
		crewRemainingPoints: number;
		crew: VigorCrewMemberResult[];
		/** 本隊3チーム分の回復出力（稼働日数で按分・個体上限あり）。 */
		memberRecoveryOutput: number;
		selfRecoveryTotal: number;
		/** すきま隊の回復出力（必要回復量から差し引いた分）。 */
		fillerRecoveryOutput: number;
	};
	/** 食ごとの本隊合計日数（集め切れない食は null）。 */
	mainDaysByMeal: (number | null)[];
	/** 全食の食材を集め切れるか。 */
	ingredientsFeasible: boolean;
	/**
	 * 日中枠（起き時間帯 × 5枠）を超えて夜間レートへ
	 * 振り替えた本隊の稼働人時。0なら振り替えなし。
	 */
	daytimeConvertedHours: number;
	/** 最終的に残った在庫食材（鍋隙間エナジーとして計上済み）。 */
	stockLeftover: CollectedIngredient[];
};

type DayPlanStockLot = {
	producer:
		| { kind: "member"; member: object }
		| { kind: "main"; mealIndex: number; memberIndex: number };
	name: IngredientName;
	count: number;
};

/**
 * 3食1日の編成評価（95維持前提・時間制約なしの総量モデル）。
 *
 * モデル：
 * - 本隊は食ごと、連隊（鍋2・チャンス2・回復1）とすきま隊は
 *   1日共通、夜間隊は固定。食材は在庫プールで食の順に処理し、
 *   各食の必要量は在庫で相殺してから本隊LPを解く。他隊
 *   （鍋・チャンス・回復・夜間）のあまり食材も在庫に入れて
 *   本隊の必要量を減らす（単一レシピ版のマイナス稼働帰属は
 *   付けない）。最終的に残った在庫は鍋隙間エナジーとして
 *   生産した行に計上する。在庫の消費は生産順（他隊→朝→昼）
 *   の先入れ先出しで帰属させる。
 * - 鍋の必要拡張量は各食の max(0, レシピ全食材合計 − 実効
 *   容量) の合計。本隊の鍋クレジットは3食分を合算する。
 * - 大成功は食ごとの最終エナジーで経路列挙し、前の料理で
 *   大成功したかどうか（蓄積リセット）を場合分けした期待値を
 *   使う（calculateChanceCrewResult の mealFinalEnergies）。
 * - 元気は95維持。必要回復量は全隊の顔ぶれの無料分を引く
 *   現行方式で、本隊の回復出力は3チーム分を稼働日数で按分し
 *   同一個体では1日分を上限に合算する。鍋隊マイナスの回復
 *   クレジットと回復隊マイナスの鍋クレジットは単一レシピ版と
 *   同じ一方向方式。
 * - 日中枠：連隊と本隊1・2・3の日中稼働人時の合計が
 *   起き時間帯 × 5枠を超えた場合、連隊分を先に確保し、
 *   超過分は本隊メンバー全員の日中稼働人時に比例して
 *   夜間（寝時間帯）レートへ振り替える。生産レートが変わると
 *   本隊日数も変わるため、振り替え量と日数が整合するよう
 *   最大5回反復する（決定的）。すきま隊・夜間隊は枠に入れない。
 * - 連隊⇔本隊の反復：本隊の鍋クレジット・チャンス発生源・
 *   回復出力と、連隊の稼働・あまり在庫は互いに依存するため、
 *   在庫相殺前の本隊から見積もった値を初期値として、連隊を
 *   解く→あまりを在庫として本隊を解き直す→最終稼働から
 *   クレジット等を導き直す、を最大5回反復して整合させる
 *   （決定的、変化が0.1%未満で早期終了）。最終稼働0の
 *   メンバーには鍋クレジット・チャンス増加分が付かず、
 *   回復隊のあまり在庫も最終稼働の分だけが在庫に入る。
 */
export function calculateDayPlanResult(args: {
	composition: DayPlanCompositionInput;
	/** レシピ側の計算条件。 */
	parameter: StrengthParameter;
	helpParameter: StrengthParameter;
	potCapacity: number;
	isGoodCampTicketSet: boolean;
	nightCrew?: readonly PokemonBoxItem[];
	/** 夜間隊の結果（省略時はここで計算する）。 */
	nightResult?: NightCrewResult;
	nightChanceSources?: readonly MainTeamChanceSource[];
	/** 1匹の稼働上限（日）。本隊LPの1食あたり上限として効く。 */
	workDaysCap?: number;
	detailMaps?: BoxDetailMaps;
	awakeDetailMaps?: BoxDetailMaps;
	vigorDataCache?: Map<string, PokedayMemberScenarioData>;
	memberDataCache?: CrewMemberDataCache;
	nightRecipientYieldCache?: NightRecipientYieldCache;
}): DayPlanResult {
	const { composition, parameter, helpParameter } = args;
	const mealIndexes = [0, 1, 2];
	const recipes = mealIndexes.map((index) => composition.recipes[index]!);
	const teamRecipes = mealIndexes.map(
		(index) => composition.teamRecipes[index]!,
	);
	const mains = mealIndexes.map((index) => [
		...(composition.mains[index] ?? []),
	]);
	const finalEnergies = recipes.map((recipe) =>
		getRecipeFinalEnergy(recipe, parameter),
	);
	const { awakeHours, asleepHours } = getAwakeAsleepWindow(helpParameter);
	const memberDataCache = args.memberDataCache ?? new Map();
	const nightResult =
		args.nightResult ??
		calculateNightCrewResult({
			crew: args.nightCrew ?? [],
			helpParameter,
		});
	const nightChanceSources =
		args.nightChanceSources ??
		calculateNightChanceSources({
			crew: args.nightCrew ?? [],
			helpParameter,
		});
	const recoveryTeamSize = Math.max(1, ...mains.map((team) => team.length));

	type MealSolve = {
		mealIndex: number;
		team: PokemonBoxItem[];
		main: VigorScenarioMain;
		vigor: VigorMaintenanceResult | null;
	};
	type MainsSolve = {
		meals: MealSolve[];
		usedByProducer: Map<string, Map<IngredientName, number>>;
		leftoverByProducer: Map<string, Map<IngredientName, number>>;
		stockLeftover: CollectedIngredient[];
	};
	const producerKey = (lot: DayPlanStockLot): string =>
		lot.producer.kind === "member"
			? `member:${(lot.producer.member as { item: PokemonBoxItem }).item.id}:${objectIdentity(lot.producer.member)}`
			: `main:${lot.producer.mealIndex}:${lot.producer.memberIndex}`;
	// 要員結果オブジェクトの同一性をキーにするための採番。
	const identityMap = new WeakMap<object, number>();
	let identitySeq = 0;
	function objectIdentity(object: object): number {
		let id = identityMap.get(object);
		if (id === undefined) {
			identitySeq += 1;
			id = identitySeq;
			identityMap.set(object, id);
		}
		return id;
	}
	const emptyMainOf = (team: PokemonBoxItem[]): VigorScenarioMain => ({
		totalDays: 0,
		workDaysByPokemon: team.map(() => 0),
		berryEnergyByPokemon: team.map(() => 0),
		skillEnergyByPokemon: team.map(() => 0),
		teamSkillBonusEnergy: 0,
		teamSkillBonusEnergyByPokemon: team.map(() => 0),
		ingredientTotalsByPokemon: team.map(() => []),
		deliveredIngredientEnergyByPokemon: team.map(() => 0),
		surplusIngredientsByPokemon: team.map(() => []),
		deliveredIngredientsByPokemon: team.map(() => []),
		skillIngredientsByPokemon: team.map(() => []),
		skillRandomCountByPokemon: team.map(() => 0),
		skillBerryCountByPokemon: team.map(() => 0),
		skillActivationsByPokemon: team.map(() => 0),
		helpingBonusEffectByPokemon: team.map(() => null),
	});

	const solveMains = (
		initialLots: readonly DayPlanStockLot[],
		scales?: readonly (
			| Parameters<
					typeof calculateVigorMaintenanceResult
			  >[0]["mainProductionScales"]
			| undefined
		)[],
	): MainsSolve => {
		const lots: DayPlanStockLot[] = initialLots.map((lot) => ({
			...lot,
		}));
		const usedByProducer = new Map<string, Map<IngredientName, number>>();
		const addUsed = (lot: DayPlanStockLot, count: number) => {
			const key = producerKey(lot);
			const byName = usedByProducer.get(key) ?? new Map();
			byName.set(lot.name, (byName.get(lot.name) ?? 0) + count);
			usedByProducer.set(key, byName);
		};
		const meals: MealSolve[] = [];
		for (const mealIndex of mealIndexes) {
			const team = mains[mealIndex]!;
			const enabled = teamRecipes[mealIndex]!.ingredients;
			// 在庫で必要量を相殺する（生産順の先入れ先出し）。
			const effectiveIngredients = enabled.map((ingredient) => {
				let remaining = ingredient.count;
				for (const lot of lots) {
					if (remaining <= 1e-12) {
						break;
					}
					if (lot.name !== ingredient.name || lot.count <= 0) {
						continue;
					}
					const used = Math.min(remaining, lot.count);
					lot.count -= used;
					remaining -= used;
					addUsed(lot, used);
				}
				return { name: ingredient.name, count: remaining };
			});
			const effectiveRecipe: PokedayRecipe = {
				...recipes[mealIndex]!,
				ingredients: effectiveIngredients.filter(
					(ingredient) => ingredient.count > 1e-9,
				),
			};
			let vigor: VigorMaintenanceResult | null = null;
			let main: VigorScenarioMain;
			if (effectiveRecipe.ingredients.length === 0) {
				main = emptyMainOf(team);
			} else if (team.length === 0) {
				main = { ...emptyMainOf(team), totalDays: null };
			} else {
				vigor = calculateVigorMaintenanceResult({
					team,
					recipe: effectiveRecipe,
					mealCount: 1,
					finalEnergy: finalEnergies[mealIndex]!,
					helpParameter,
					crew: [],
					dataCache: args.vigorDataCache,
					maintain95Only: true,
					mainWorkDaysCap: args.workDaysCap,
					memberDataCache,
					mainProductionScales: scales?.[mealIndex],
				});
				main = vigor.maintain95.main;
			}
			meals.push({
				mealIndex,
				team,
				main,
				vigor,
			});
			// 本隊のあまり食材を在庫に積む（次の食で使える）。
			main.surplusIngredientsByPokemon.forEach((surplus, memberIndex) => {
				for (const entry of surplus) {
					if (entry.count > 1e-12) {
						lots.push({
							producer: { kind: "main", mealIndex, memberIndex },
							name: entry.name,
							count: entry.count,
						});
					}
				}
			});
		}
		const leftoverByProducer = new Map<
			string,
			Map<IngredientName, number>
		>();
		const stockLeftoverMap = new Map<IngredientName, number>();
		for (const lot of lots) {
			if (lot.count <= 1e-12) {
				continue;
			}
			const key = producerKey(lot);
			const byName = leftoverByProducer.get(key) ?? new Map();
			byName.set(lot.name, (byName.get(lot.name) ?? 0) + lot.count);
			leftoverByProducer.set(key, byName);
			stockLeftoverMap.set(
				lot.name,
				(stockLeftoverMap.get(lot.name) ?? 0) + lot.count,
			);
		}
		return {
			meals,
			usedByProducer,
			leftoverByProducer,
			stockLeftover: [...stockLeftoverMap.entries()]
				.map(([name, count]) => ({ name, count }))
				.sort((a, b) => b.count - a.count),
		};
	};

	/** 本隊3チーム分の回復出力・自己回復（稼働日数按分・個体上限）。 */
	const mainRecoveryOf = (
		meals: MealSolve[],
	): { memberRecoveryOutput: number; selfRecoveryTotal: number } => {
		const outputByItem = new Map<
			number,
			{ raw: number; cap: number }
		>();
		const selfByItem = new Map<number, { raw: number; cap: number }>();
		for (const meal of meals) {
			if (meal.vigor === null) {
				continue;
			}
			meal.vigor.members.forEach((member, index) => {
				const days = meal.main.workDaysByPokemon[index] ?? 0;
				const output = outputByItem.get(member.item.id) ?? {
					raw: 0,
					cap: 0,
				};
				output.raw += member.recoveryOutputPerDay * days;
				output.cap = Math.max(output.cap, member.recoveryOutputPerDay);
				outputByItem.set(member.item.id, output);
				const self = selfByItem.get(member.item.id) ?? {
					raw: 0,
					cap: 0,
				};
				self.raw += member.selfRecoveryPerDay * days;
				self.cap = Math.max(self.cap, member.selfRecoveryPerDay);
				selfByItem.set(member.item.id, self);
			});
		}
		const sumCapped = (
			byItem: Map<number, { raw: number; cap: number }>,
		): number =>
			[...byItem.values()].reduce(
				(sum, entry) => sum + Math.min(entry.raw, entry.cap),
				0,
			);
		return {
			memberRecoveryOutput: sumCapped(outputByItem),
			selfRecoveryTotal: sumCapped(selfByItem),
		};
	};

	// 回復隊の解き方（単一レシピ版 solveCrew と同じ区分線形）。
	const vigorEligible = composition.vigor
		.map((item) => ({ item, info: getVigorCrewRecoveryInfo(item) }))
		.filter(
			(
				entry,
			): entry is { item: PokemonBoxItem; info: VigorRecoveryInfo } =>
				entry.info !== null,
		)
		.slice(0, VIGOR_TEAM_SIZE);
	const solveVigorCrew = (input: {
		weights?: ReadonlyMap<PokemonBoxItem, HelpingBonusCountWeights>;
		potRecoveryCredit: number;
		/** すきま隊の回復出力（前パスの最終稼働から導いた見積もり）。 */
		fillerRecoveryPoints: number;
		memberRecoveryOutput: number;
		selfRecoveryTotal: number;
		/** 本隊・鍋・チャンス・夜間・すきまの顔ぶれ（回復隊以外）。 */
		faceWorkDays: readonly VigorFaceWorkDay[];
	}): DayPlanResult["vigor"] => {
		const crewHelpBonusCount = countTeamHelpingBonus(
			vigorEligible.map((entry) => entry.item),
		);
		const crewData = vigorEligible.map(({ item, info }) => ({
			item,
			pointsPerActivation: vigorPointsPerActivation(
				info,
				recoveryTeamSize,
				"crew",
			),
			...crewMemberProductionData(
				item,
				helpParameter,
				input.weights?.get(item) ??
					new Map([[crewHelpBonusCount, 1]]),
				memberDataCache,
			),
		}));
		const dayHours = awakeHours + asleepHours;
		const solveOnce = (
			remainder: number,
		): {
			crewFeasible: boolean;
			crewRemainingPoints: number;
			crew: VigorCrewMemberResult[];
		} => {
			const emptyCrew = crewData.map((data) => ({
				item: data.item,
				pointsPerActivation: data.pointsPerActivation,
				hours: 0,
				referenceEnergy: 0,
				berryEnergy: 0,
				skillEnergy: 0,
				ingredients: [],
				skillIngredients: [],
				skillRandomCount: 0,
				skillBerryCount: 0,
				skillActivations: 0,
			}));
			if (remainder <= 0) {
				return {
					crewFeasible: true,
					crewRemainingPoints: 0,
					crew: emptyCrew,
				};
			}
			if (crewData.length === 0) {
				return {
					crewFeasible: false,
					crewRemainingPoints: remainder,
					crew: [],
				};
			}
			const pointsAt = (hours: number): number =>
				crewData.reduce(
					(sum, data) =>
						sum +
						data.pointsPerActivation *
							(data.awakeRate * Math.min(hours, awakeHours) +
								data.asleepRate *
									Math.max(0, hours - awakeHours)),
					0,
				);
			const pointsAtAwakeEnd = pointsAt(awakeHours);
			const pointsAtDayEnd = pointsAt(dayHours);
			let crewFeasible = false;
			let crewRemainingPoints = 0;
			let workHours: number;
			if (remainder <= pointsAtAwakeEnd) {
				const slope =
					awakeHours > 0 ? pointsAtAwakeEnd / awakeHours : 0;
				const exact = slope > 0 ? remainder / slope : 0;
				workHours = Math.ceil((exact - 1e-9) * 100) / 100;
				crewFeasible = true;
			} else if (remainder <= pointsAtDayEnd) {
				const slope =
					asleepHours > 0
						? (pointsAtDayEnd - pointsAtAwakeEnd) / asleepHours
						: 0;
				const exact =
					slope > 0
						? awakeHours + (remainder - pointsAtAwakeEnd) / slope
						: dayHours;
				workHours = Math.ceil((exact - 1e-9) * 100) / 100;
				crewFeasible = true;
			} else {
				crewRemainingPoints = Math.max(0, remainder - pointsAtDayEnd);
				workHours = dayHours;
			}
			const crew: VigorCrewMemberResult[] = crewData.map((data) => {
				const awakeUsed = Math.min(workHours, awakeHours);
				const asleepUsed = Math.max(0, workHours - awakeHours);
				const referenceEnergy =
					(awakeHours > 0
						? (data.awakeEnergy * awakeUsed) / awakeHours
						: 0) +
					(asleepHours > 0
						? (data.asleepEnergy * asleepUsed) / asleepHours
						: 0);
				const split = splitProratedEnergy(
					data,
					workHours,
					awakeHours,
					asleepHours,
				);
				const activations =
					data.awakeRate * Math.min(workHours, awakeHours) +
					data.asleepRate * Math.max(0, workHours - awakeHours);
				return {
					item: data.item,
					pointsPerActivation: data.pointsPerActivation,
					hours: workHours,
					referenceEnergy,
					berryEnergy: split.berry,
					skillEnergy: split.skill,
					ingredients: collectedIngredientsOf({
						detailMap: data.detailMap,
						awakeDetailMap: data.awakeDetailMap,
						hours: workHours,
						awakeHours,
						asleepHours,
					}),
					...skillProductionOf({
						item: data.item,
						detailMap: data.detailMap,
						awakeDetailMap: data.awakeDetailMap,
						hours: workHours,
						awakeHours,
						asleepHours,
						activations,
						parameter: helpParameter,
					}),
				};
			});
			return { crewFeasible, crewRemainingPoints, crew };
		};
		// 顔ぶれの無料分は回復隊の稼働にも依存するため、
		// 十分働く前提で1回解いてから実際の稼働で確定する
		// （単一レシピ版の2回反復と同じ流儀）。
		let face = calculateVigorRequiredRecovery(95, [
			...input.faceWorkDays,
			...vigorEligible.map(({ item }) => ({ item, days: 1 })),
		]);
		for (let iteration = 0; iteration < 2; iteration++) {
			const remainder = Math.max(
				0,
				face.requiredRecovery -
					input.selfRecoveryTotal -
					input.memberRecoveryOutput -
					input.potRecoveryCredit -
					input.fillerRecoveryPoints,
			);
			const solved = solveOnce(remainder);
			if (iteration === 0) {
				const actualFace = calculateVigorRequiredRecovery(95, [
					...input.faceWorkDays,
					...solved.crew.map((member) => ({
						item: member.item,
						days: member.hours / 24,
					})),
				]);
				if (
					Math.abs(actualFace.requiredRecovery - face.requiredRecovery) >
					1e-9
				) {
					face = actualFace;
					continue;
				}
				face = actualFace;
			}
			return {
				requiredRecovery: face.requiredRecovery,
				faceFreeAllowance: face.faceFreeAllowance,
				faceCount: face.faceCount,
				remainder,
				crewFeasible: solved.crewFeasible,
				crewRemainingPoints: solved.crewRemainingPoints,
				crew: solved.crew,
				memberRecoveryOutput: input.memberRecoveryOutput,
				selfRecoveryTotal: input.selfRecoveryTotal,
				fillerRecoveryOutput: input.fillerRecoveryPoints,
			};
		}
		throw new Error("unreachable");
	};

	// 1. 本隊の最終稼働から、連隊の計算に必要な見積もり
	// （鍋クレジット・チャンス発生源・回復出力・顔ぶれ）を
	// 導く。連隊⇔本隊の反復では、前回の本隊解から導いた
	// 見積もりで連隊を解き、そのあまり在庫で本隊を解き直して
	// 見積もりを更新する。稼働0のメンバーはクレジット・
	// 発生源を持たない（見積もりの段階で0になる）。
	type MainEstimates = {
		/** 食ごと・メンバーごとの鍋クレジット（鍋隊の必要量から引く分）。 */
		potCreditByMember: number[][];
		/** 本隊チャンス発生源（稼働のあるメンバーだけ）。 */
		chanceSources: MainTeamChanceSource[];
		/** 食ごと・メンバーごとのチャンス増加配分ウェイト。 */
		chanceWeights: number[][];
		memberRecoveryOutput: number;
		selfRecoveryTotal: number;
		/** 本隊の顔ぶれ（必要回復量の無料分の材料）。 */
		faceWorkDays: VigorFaceWorkDay[];
		/** チャンス隊・すきま隊の顔ぶれ（前回の連隊解から）。 */
		otherFaceWorkDays: VigorFaceWorkDay[];
		/** すきま隊の鍋クレジット（前パスの実稼働から）。 */
		fillerPotCredit: number;
		/** すきま隊の回復出力（前パスの実稼働から）。 */
		fillerRecoveryPoints: number;
	};
	const deriveEstimates = (
		meals: MealSolve[],
		convertedHours: number[][],
		otherFaceWorkDays: VigorFaceWorkDay[],
		fillerMembers: readonly FillerCrewMemberResult[] = [],
	): MainEstimates => {
		const potCreditByMember: number[][] = [];
		const chanceSources: MainTeamChanceSource[] = [];
		const chanceWeights: number[][] = [];
		for (const meal of meals) {
			const helpBonusCount = countTeamHelpingBonus(meal.team);
			const potRow: number[] = [];
			const weightRow: number[] = [];
			meal.team.forEach((item, index) => {
				const days = meal.main.workDaysByPokemon[index] ?? 0;
				if (days <= 1e-12) {
					potRow.push(0);
					weightRow.push(0);
					return;
				}
				const hours = days * 24;
				const data = crewMemberProductionDataAtCount(
					item,
					helpParameter,
					helpBonusCount,
					memberDataCache,
				);
				const { awakeUsed, asleepUsed } = splitWindowUsage(
					hours,
					awakeHours,
					asleepHours,
				);
				// 日中枠の振り替え分は夜間レートで発動する。
				const convertedForMember = Math.min(
					awakeUsed,
					convertedHours[meal.mealIndex]?.[index] ?? 0,
				);
				const activations =
					data.awakeRate * (awakeUsed - convertedForMember) +
					data.asleepRate * (asleepUsed + convertedForMember);
				const potAmount = getPotExpansionAmount(item);
				potRow.push(
					potAmount === null ? 0 : potAmount * activations,
				);
				const chanceAmount = getTastyChanceAmount(item);
				if (chanceAmount === null || activations <= 0) {
					weightRow.push(0);
					return;
				}
				// 発動の時間分布は元の形のまま、総発動回数が
				// 振り替え後の値に合うようレートを一様に縮める。
				const unconvertedActivations =
					data.awakeRate * awakeUsed + data.asleepRate * asleepUsed;
				const rateScale =
					unconvertedActivations > 0
						? activations / unconvertedActivations
						: 0;
				chanceSources.push({
					item,
					amount: chanceAmount,
					awakeRate: data.awakeRate * rateScale,
					asleepRate: data.asleepRate * rateScale,
					hours,
				});
				weightRow.push(chanceAmount * activations);
			});
			potCreditByMember.push(potRow);
			chanceWeights.push(weightRow);
		}
		const recovery = mainRecoveryOf(meals);
		return {
			potCreditByMember,
			chanceSources,
			chanceWeights,
			memberRecoveryOutput: recovery.memberRecoveryOutput,
			selfRecoveryTotal: recovery.selfRecoveryTotal,
			faceWorkDays: meals.flatMap((meal) =>
				meal.team.map((item, index) => ({
					item,
					days: meal.main.workDaysByPokemon[index] ?? 0,
				})),
			),
			otherFaceWorkDays,
			fillerPotCredit: fillerPotCreditOf(fillerMembers),
			fillerRecoveryPoints: fillerRecoveryPointsOf(
				fillerMembers,
				recoveryTeamSize,
			),
		};
	};
	const mealTotals = recipes.map((recipe) =>
		recipe.ingredients.reduce(
			(sum, ingredient) => sum + ingredient.count,
			0,
		),
	);

	// 2. 連隊（鍋＋チャンス＋回復）のおてぼ重なり反復。
	// calculateSupportCrews と同じ流儀（最大5回、決定的）。
	const eligibleByRole: Record<SupportCrewRole, PokemonBoxItem[]> = {
		pot: composition.pot
			.filter((item) => getPotExpansionAmount(item) !== null)
			.slice(0, POT_TEAM_SIZE),
		chance: composition.chance
			.filter((item) => getChanceCrewAmount(item) !== null)
			.slice(0, CHANCE_TEAM_SIZE),
		vigor: vigorEligible.map((entry) => entry.item),
	};
	const roles: SupportCrewRole[] = ["pot", "chance", "vigor"];
	const hasHolder = roles.some((role) =>
		eligibleByRole[role].some(
			(item) => item.iv.hasHelpingBonusInActiveSubSkills,
		),
	);
	const ownWeights = (): SupportHelpingBonusWeights => {
		const weights: SupportHelpingBonusWeights = {};
		for (const role of roles) {
			const count = countTeamHelpingBonus(eligibleByRole[role]);
			weights[role] = new Map(
				eligibleByRole[role].map((item) => [
					item,
					new Map([[count, 1]]),
				]),
			);
		}
		return weights;
	};
	type SupportPass = {
		potResult: PotCrewResult;
		chanceResult: ChanceCrewResult;
		vigor: DayPlanResult["vigor"];
		supportMembers: {
			role: SupportCrewRole;
			item: PokemonBoxItem;
			hours: number;
		}[];
	};
	const activationsAtHours = (
		item: PokemonBoxItem,
		hours: number,
		weights: HelpingBonusCountWeights,
	): number => {
		if (hours <= 0) {
			return 0;
		}
		const data = crewMemberProductionData(
			item,
			helpParameter,
			weights,
			memberDataCache,
		);
		return (
			data.awakeRate * Math.min(hours, awakeHours) +
			data.asleepRate * Math.max(0, hours - awakeHours)
		);
	};
	const runSupportPass = (
		weights: SupportHelpingBonusWeights,
		estimates: MainEstimates,
	): SupportPass => {
		const mainPotCredit = estimates.potCreditByMember
			.flat()
			.reduce((sum, value) => sum + value, 0);
		// 鍋隊→回復隊の逐次計算：マイナスは鍋隊でのみ選択可で
		// 回復隊から鍋枠へのクレジット経路が無いため、鍋隊を
		// 解いて最終稼働で回復クレジットを確定し、回復隊を解く
		// （calculatePotVigorPair と同じ。反復は不要）。
		const potArgs = {
			recipe: recipes[0]!,
			mealCount: 3 as const,
			mealTotals,
			baseCapacity: args.potCapacity,
			isGoodCampTicketSet: args.isGoodCampTicketSet,
			crew: [...composition.pot],
			helpParameter,
			mainTeamCredit: mainPotCredit,
			fillerCredit: estimates.fillerPotCredit,
			helpingBonusWeights: weights.pot,
			memberDataCache,
		};
		const potResult = calculatePotCrewResult(potArgs);
		const faceBase: VigorFaceWorkDay[] = [
			...estimates.faceWorkDays,
			...estimates.otherFaceWorkDays,
			...nightResult.members.map((member) => ({
				item: member.item,
				days: member.hours / 24,
			})),
		];
		// 鍋隊マイナスの回復クレジット（鍋隊の最終稼働 T で按分）。
		const potHours = potResult.members[0]?.hours ?? 0;
		const potCrewHelpBonusCount = countTeamHelpingBonus(
			potResult.members.map((member) => member.item),
		);
		let potRecoveryCredit = 0;
		for (const member of potResult.members) {
			const info = getVigorRecoveryInfo(member.item);
			if (info === null) {
				continue;
			}
			const activations = activationsAtHours(
				member.item,
				potHours,
				weights.pot?.get(member.item) ??
					new Map([[potCrewHelpBonusCount, 1]]),
			);
			potRecoveryCredit +=
				vigorPointsPerActivation(info, recoveryTeamSize, "crew") *
				activations;
		}
		const vigor = solveVigorCrew({
			weights: weights.vigor,
			potRecoveryCredit,
			fillerRecoveryPoints: estimates.fillerRecoveryPoints,
			memberRecoveryOutput: estimates.memberRecoveryOutput,
			selfRecoveryTotal: estimates.selfRecoveryTotal,
			faceWorkDays: [
				...faceBase,
				...potResult.members.map((member) => ({
					item: member.item,
					days: member.hours / 24,
				})),
			],
		});
		const chanceResult = calculateChanceCrewResult({
			finalEnergy: finalEnergies[0]!,
			mealFinalEnergies: finalEnergies,
			crew: [...composition.chance],
			targetActivations: composition.chanceTarget,
			helpParameter,
			mainTeamChance: estimates.chanceSources,
			potTeamChance: potResult.mysticalFireChanceSources,
			nightTeamChance: nightChanceSources,
			helpingBonusWeights: weights.chance,
			memberDataCache,
		});
		return {
			potResult,
			chanceResult,
			vigor,
			supportMembers: [
				...potResult.members.map((member) => ({
					role: "pot" as const,
					item: member.item,
					hours: member.hours,
				})),
				...chanceResult.members.map((member) => ({
					role: "chance" as const,
					item: member.item,
					hours: member.hours,
				})),
				...vigor.crew.map((member) => ({
					role: "vigor" as const,
					item: member.item,
					hours: member.hours,
				})),
			],
		};
	};
	const weightsFromHours = (
		supportMembers: SupportPass["supportMembers"],
	): SupportHelpingBonusWeights => {
		const hoursList = supportMembers.map((member) => member.hours);
		const holderIndexes = supportMembers.flatMap((member, index) =>
			member.item.iv.hasHelpingBonusInActiveSubSkills ? [index] : [],
		);
		const fullCount = Math.min(5, holderIndexes.length);
		const weightsList = helpingBonusWeightsByCount(
			hoursList,
			holderIndexes,
			fullCount,
		);
		const weights: SupportHelpingBonusWeights = {};
		supportMembers.forEach((member, index) => {
			let byRole = weights[member.role] as
				| Map<PokemonBoxItem, HelpingBonusCountWeights>
				| undefined;
			if (byRole === undefined) {
				byRole = new Map();
				weights[member.role] = byRole;
			}
			byRole.set(member.item, weightsList[index]!);
		});
		return weights;
	};
	const weightsDifference = (
		a: SupportHelpingBonusWeights,
		b: SupportHelpingBonusWeights,
	): number => {
		let max = 0;
		for (const role of roles) {
			for (const item of eligibleByRole[role]) {
				const weightsA = a[role]?.get(item);
				const weightsB = b[role]?.get(item);
				const counts = new Set([
					...(weightsA?.keys() ?? []),
					...(weightsB?.keys() ?? []),
				]);
				for (const count of counts) {
					max = Math.max(
						max,
						Math.abs(
							(weightsA?.get(count) ?? 0) -
								(weightsB?.get(count) ?? 0),
						),
					);
				}
			}
		}
		return max;
	};
	// 3. 連隊⇔本隊の反復。在庫相殺前の本隊から導いた見積もりを
	// 初期値として、連隊（おてぼ重なり反復込み）を解く→他隊の
	// あまりを在庫として本隊を解き直す（日中枠の振り替え込み）
	// →すきま隊の余り時間を出す→最終稼働から見積もりを導き
	// 直す、を繰り返す。見積もりの変化がすべて0.1%未満で
	// 早期終了し、最大5回。最終稼働0のメンバーにクレジット・
	// チャンス増加分が残っている場合は、収束判定によらず
	// 次の反復で0に確定し直す（見積もりの導出時点で0になる
	// ため、次パスでは付かない）。
	const crewLotsOf = (
		members: readonly { ingredients: CollectedIngredient[] }[],
	): DayPlanStockLot[] =>
		members.flatMap((member) =>
			member.ingredients
				.filter((entry) => entry.count > 1e-12)
				.map((entry) => ({
					producer: { kind: "member" as const, member },
					name: entry.name,
					count: entry.count,
				})),
		);
	const daytimeCapHours = awakeHours * 5;
	const mainDaytimeOf = (meals: MealSolve[]): number[][] =>
		meals.map((meal) =>
			meal.team.map(
				(_, index) =>
					splitWindowUsage(
						(meal.main.workDaysByPokemon[index] ?? 0) * 24,
						awakeHours,
						asleepHours,
					).awakeUsed,
			),
		);
	// 日中枠の振り替え量から、本隊メンバーの生産スケールを
	// 作る。基礎データは要員生産データのキャッシュを共用する
	// （同じおてつだい条件では探索全体で使い回せる）。
	const scalesOf = (
		meals: MealSolve[],
		convertedHours: number[][],
	): Parameters<
		typeof calculateVigorMaintenanceResult
	>[0]["mainProductionScales"][] =>
		meals.map((meal) => {
			const helpBonusCount = countTeamHelpingBonus(meal.team);
			const supply: Map<IngredientName, number>[] = [];
			const berry: number[] = [];
			const skill: number[] = [];
			const activations: number[] = [];
			meal.team.forEach((item, index) => {
				const days = meal.main.workDaysByPokemon[index] ?? 0;
				const convertedHoursForMember =
					convertedHours[meal.mealIndex]?.[index] ?? 0;
				const scaleOf = (
					daily: number,
					awakePart: number,
				): number => {
					if (days <= 0 || daily <= 0 || convertedHoursForMember <= 0) {
						return 1;
					}
					const awakeRate =
						awakeHours > 0 ? awakePart / awakeHours : 0;
					const asleepRate =
						asleepHours > 0
							? Math.max(0, daily - awakePart) / asleepHours
							: 0;
					const produced =
						days * daily -
						convertedHoursForMember * (awakeRate - asleepRate);
					return Math.max(0, produced / (days * daily));
				};
				const data = crewMemberProductionDataAtCount(
					item,
					helpParameter,
					helpBonusCount,
					memberDataCache,
				);
				const supplyMap = new Map<IngredientName, number>();
				for (const [name, detail] of Object.entries(data.detailMap)) {
					if (detail === undefined) {
						continue;
					}
					supplyMap.set(
						name as IngredientName,
						scaleOf(
							detail.total,
							data.awakeDetailMap[name as IngredientName]?.total ?? 0,
						),
					);
				}
				supply.push(supplyMap);
				berry.push(scaleOf(data.berryTotal, data.awakeBerry));
				skill.push(scaleOf(data.skillTotal, data.awakeSkill));
				activations.push(
					scaleOf(data.skillCount, data.awakeSkillCount),
				);
			});
			return { supply, berry, skill, activations };
		});

	let appliedWeights = ownWeights();
	let converted: number[][] = mains.map((team) => team.map(() => 0));
	// 初期見積もりは在庫相殺前の本隊から導く。
	let estimates = deriveEstimates(solveMains([]).meals, converted, []);
	// 最終パスで使った見積もり（合計表のチャンス配分に使う）。
	let estimatesUsed = estimates;
	let support: SupportPass | null = null;
	let mainsSolve: MainsSolve | null = null;
	let fillerResult: FillerCrewResult | null = null;
	let daytimeConvertedHours = 0;
	const estimateChange = (
		used: MainEstimates,
		derived: MainEstimates,
	): number => {
		const relative = (current: number, previous: number): number =>
			previous > 0
				? Math.abs(current - previous) / previous
				: Math.abs(current - previous);
		const potUsed = used.potCreditByMember.flat().reduce(
			(sum, value) => sum + value,
			0,
		);
		const potDerived = derived.potCreditByMember.flat().reduce(
			(sum, value) => sum + value,
			0,
		);
		const chanceUsed = used.chanceWeights.flat().reduce(
			(sum, value) => sum + value,
			0,
		);
		const chanceDerived = derived.chanceWeights.flat().reduce(
			(sum, value) => sum + value,
			0,
		);
		const faceUsed = used.faceWorkDays.reduce(
			(sum, entry) => sum + entry.days,
			0,
		);
		const faceDerived = derived.faceWorkDays.reduce(
			(sum, entry) => sum + entry.days,
			0,
		);
		return Math.max(
			relative(derived.fillerPotCredit, used.fillerPotCredit),
			relative(
				derived.fillerRecoveryPoints,
				used.fillerRecoveryPoints,
			),
			relative(potDerived, potUsed),
			relative(chanceDerived, chanceUsed),
			relative(
				derived.memberRecoveryOutput + derived.selfRecoveryTotal,
				used.memberRecoveryOutput + used.selfRecoveryTotal,
			),
			relative(faceDerived, faceUsed),
		);
	};
	for (let outer = 0; outer < 5; outer++) {
		estimatesUsed = estimates;
		// 連隊（おてぼ重なり反復。重みは外側反復をまたいで
		// 引き継ぎ、安定していれば1パスで終わる）。
		support = runSupportPass(appliedWeights, estimates);
		if (hasHolder) {
			for (let iteration = 1; iteration < 5; iteration++) {
				const targetWeights = weightsFromHours(support.supportMembers);
				if (weightsDifference(appliedWeights, targetWeights) <= 1e-9) {
					break;
				}
				const previousHours = support.supportMembers.map(
					(member) => member.hours,
				);
				appliedWeights = targetWeights;
				support = runSupportPass(appliedWeights, estimates);
				const hoursChange = Math.max(
					0,
					...support.supportMembers.map((member, index) => {
						const previous = previousHours[index] ?? 0;
						return previous > 0
							? Math.abs(member.hours - previous) / previous
							: Math.abs(member.hours - previous);
					}),
				);
				if (hoursChange < 0.001) {
					break;
				}
			}
		}
		const initialLots: DayPlanStockLot[] = [
			...crewLotsOf(support.potResult.members),
			...crewLotsOf(support.chanceResult.members),
			...crewLotsOf(support.vigor.crew),
			...crewLotsOf(nightResult.members),
		];
		// 本隊を在庫相殺＋日中枠振り替えで解く。振り替え量は
		// 外側反復をまたいで引き継ぎ、超過・不足に応じて
		// 増減させる（連隊の日中稼働が変わるため）。
		const supportDaytimeHours = support.supportMembers.reduce(
			(sum, member) =>
				sum +
				splitWindowUsage(member.hours, awakeHours, asleepHours)
					.awakeUsed,
			0,
		);
		// 引き継いだ振り替え量がある場合は、前回の本隊解の日数で
		// 作ったスケールで解き、下の反復で整合させる。
		const previousMeals = mainsSolve?.meals;
		mainsSolve = solveMains(
			initialLots,
			previousMeals !== undefined &&
				converted.flat().some((value) => value > 0)
				? scalesOf(previousMeals, converted)
				: undefined,
		);
		for (let iteration = 0; iteration < 4; iteration++) {
			const mainDaytime = mainDaytimeOf(mainsSolve.meals);
			const mainDaytimeTotal = mainDaytime.flat().reduce(
				(sum, value) => sum + value,
				0,
			);
			const convertedTotal = converted.flat().reduce(
				(sum, value) => sum + value,
				0,
			);
			const excess =
				supportDaytimeHours +
				mainDaytimeTotal -
				convertedTotal -
				daytimeCapHours;
			if (Math.abs(excess) <= 0.05 || mainDaytimeTotal <= 0) {
				break;
			}
			if (excess > 0) {
				converted = converted.map((row, mealIndex) =>
					row.map((value, index) => {
						const daytime = mainDaytime[mealIndex]?.[index] ?? 0;
						return Math.min(
							daytime,
							value + (excess * daytime) / mainDaytimeTotal,
						);
					}),
				);
			} else {
				// 枠に余りが出たら振り替えを戻す。
				const reduce = Math.min(convertedTotal, -excess);
				if (reduce <= 0.05) {
					break;
				}
				converted = converted.map((row) =>
					row.map((value) =>
						convertedTotal > 0
							? value * (1 - reduce / convertedTotal)
							: value,
					),
				);
			}
			mainsSolve = solveMains(
				initialLots,
				scalesOf(mainsSolve.meals, converted),
			);
		}
		daytimeConvertedHours = converted.flat().reduce(
			(sum, value) => sum + value,
			0,
		);
		// すきま隊の余り時間（回復隊は連隊解の最終稼働を使う）。
		const mainDaysTotal = mainsSolve.meals.reduce(
			(sum, meal) => sum + (meal.main.totalDays ?? 0),
			0,
		);
		const mainDaysFeasibleInner = mainsSolve.meals.every(
			(meal) => meal.main.totalDays !== null,
		);
		const potDays =
			support.potResult.members.reduce(
				(sum, member) => sum + member.hours,
				0,
			) / 24;
		const chanceDays = support.chanceResult.totalCrewHours / 24;
		const vigorDays =
			support.vigor.crew.reduce(
				(sum, member) => sum + member.hours,
				0,
			) / 24;
		const supportPass = support;
		fillerResult = calculateFillerCrewResult({
			remainingDays: mainDaysFeasibleInner
				? Math.max(
						0,
						5 -
							mainDaysTotal -
							potDays -
							chanceDays -
							vigorDays -
							nightResult.totalDays,
					)
				: null,
			crew: composition.filler.map((item, slotIndex) => ({
				item,
				slotIndex,
				modeSelection: "auto" as const,
			})),
			helpParameter,
			dishParameter: parameter,
			helpingBonusExpectedCount: fillerHelpingBonusExpectedCount({
				fillerItems: composition.filler,
				pool: [
					...mainsSolve.meals.flatMap((meal) =>
						meal.team.map((item, index) => ({
							item,
							hours:
								(meal.main.workDaysByPokemon[index] ?? 0) * 24,
						})),
					),
					...support.supportMembers,
				],
			}),
			memberDataCache,
			// チャンス／メンバ依存／鍋・回復の効果をレートに含める
			// 文脈（帰属順は本隊→鍋隊→夜間隊→すきま隊→チャンス隊）。
			effectContext: {
				mealFinalEnergies: finalEnergies,
				baseChanceSources: [
					...estimatesUsed.chanceSources,
					...supportPass.potResult.mysticalFireChanceSources,
					...nightChanceSources,
				],
				recipientEntries: [
					...mainsSolve.meals.flatMap((meal) =>
						meal.team.map((item, index) => ({
							item,
							hours:
								(meal.main.workDaysByPokemon[index] ?? 0) *
								24,
							helpBonusCount: countTeamHelpingBonus(meal.team),
						})),
					),
					...supportPass.supportMembers.map((member) => ({
						item: member.item,
						hours: member.hours,
						helpBonusCount: countTeamHelpingBonus(
							supportPass.supportMembers
								.filter((entry) => entry.role === member.role)
								.map((entry) => entry.item),
						),
					})),
					...nightResult.members.map((member) => ({
						item: member.item,
						hours: member.hours,
						helpBonusCount: countTeamHelpingBonus(
							nightResult.members.map((entry) => entry.item),
						),
					})),
				],
				recipientCache: args.nightRecipientYieldCache,
				recoveryTeamSize,
				potCreditCap: Math.max(
					0,
					supportPass.potResult.dayRequirement -
						supportPass.potResult.mainTeamCredit,
				),
				vigorRecoveryCap:
					supportPass.vigor.remainder +
					supportPass.vigor.fillerRecoveryOutput +
					supportPass.vigor.crew.reduce(
						(sum, member) =>
							sum +
							member.pointsPerActivation *
								member.skillActivations,
						0,
					),
			},
		});
		// 最終稼働から見積もりを導き直し、収束を判定する。
		const derived = deriveEstimates(mainsSolve.meals, converted, [
			...support.chanceResult.members.map((member) => ({
				item: member.item,
				days: member.hours / 24,
			})),
			...fillerResult.members.map((member) => ({
				item: member.item,
				days: member.hours / 24,
			})),
		], fillerResult.members);
		// 最終稼働0のメンバーにクレジット・チャンス配分が
		// 残っていたら、収束扱いにせず次パスで確定し直す。
		const fillerZeroWorkViolation =
			fillerResult.members.every((member) => member.hours <= 1e-12) &&
			(estimatesUsed.fillerPotCredit > 1e-9 ||
				estimatesUsed.fillerRecoveryPoints > 1e-9);
		const zeroWorkViolation = fillerZeroWorkViolation || mainsSolve.meals.some((meal) =>
			meal.team.some((_, index) => {
				const days = meal.main.workDaysByPokemon[index] ?? 0;
				return (
					days <= 1e-12 &&
					((estimatesUsed.potCreditByMember[meal.mealIndex]?.[index] ??
						0) >
						1e-9 ||
						(estimatesUsed.chanceWeights[meal.mealIndex]?.[index] ??
							0) >
							1e-9)
				);
			}),
		);
		const change = estimateChange(estimatesUsed, derived);
		estimates = derived;
		if (!zeroWorkViolation && change < 0.001) {
			break;
		}
	}
	if (support === null || mainsSolve === null || fillerResult === null) {
		throw new Error("unreachable");
	}
	const { potResult, chanceResult } = support;
	const vigor = support.vigor;
	const mainDaysFeasible = mainsSolve.meals.every(
		(meal) => meal.main.totalDays !== null,
	);
	// 鍋隊マイナスの回復クレジット（最終の鍋隊稼働で確定。
	// 合成の元気維持結果の表示用）。
	const potRecoveryCreditFinal = ((): number => {
		const potHours = potResult.members[0]?.hours ?? 0;
		const potCrewHelpBonusCount = countTeamHelpingBonus(
			potResult.members.map((member) => member.item),
		);
		let total = 0;
		for (const member of potResult.members) {
			const info = getVigorRecoveryInfo(member.item);
			if (info === null) {
				continue;
			}
			total +=
				vigorPointsPerActivation(info, recoveryTeamSize, "crew") *
				activationsAtHours(
					member.item,
					potHours,
					appliedWeights.pot?.get(member.item) ??
						new Map([[potCrewHelpBonusCount, 1]]),
				);
		}
		return total;
	})();
	// 6. 在庫の帰属を合計表へ渡す形に直す。他隊分は
	// stockUsedByMember、本隊分はあまり食材を残りだけに絞る。
	const stockUsedByMember = new Map<object, CollectedIngredient[]>();
	const registerUsed = (
		member: object,
		ingredients: CollectedIngredient[],
	) => {
		const key = producerKey({ producer: { kind: "member", member }, name: ingredients[0]?.name ?? ("" as IngredientName), count: 0 });
		const used = mainsSolve.usedByProducer.get(key);
		if (used === undefined) {
			return;
		}
		const list = [...used.entries()]
			.filter(([, count]) => count > 1e-12)
			.map(([name, count]) => ({ name, count }));
		if (list.length > 0) {
			stockUsedByMember.set(member, list);
		}
	};
	for (const member of potResult.members) {
		registerUsed(member, member.ingredients);
	}
	for (const member of chanceResult.members) {
		registerUsed(member, member.ingredients);
	}
	for (const member of nightResult.members) {
		registerUsed(member, member.ingredients);
	}
	// 回復隊も最終稼働の結果オブジェクトそのものが在庫の
	// 生産者なので、帰属はそのまま引ける（稼働0なら在庫も0）。
	for (const member of vigor.crew) {
		registerUsed(member, member.ingredients);
	}
	const segments: CombinedMainSegment[] = mainsSolve.meals.map((meal) => ({
		mealIndex: meal.mealIndex,
		team: meal.team,
		main: {
			...meal.main,
			surplusIngredientsByPokemon:
				meal.main.surplusIngredientsByPokemon.map(
					(surplus, memberIndex) => {
						const leftover = mainsSolve.leftoverByProducer.get(
							`main:${meal.mealIndex}:${memberIndex}`,
						);
						if (leftover === undefined) {
							return [];
						}
						return surplus
							.map((entry) => ({
								name: entry.name,
								count: Math.min(
									entry.count,
									leftover.get(entry.name) ?? 0,
								),
							}))
							.filter((entry) => entry.count > 1e-12);
					},
				),
		},
		cookingExpectedTotal: finalEnergies[meal.mealIndex]! * 1.1,
		cookingBaseTotal: finalEnergies[meal.mealIndex]!,
		// チャンス増加の配分は、最終パスの連隊計算に使った
		// 発生源見積もりと対になるウェイトを使う。
		chanceWeights: estimatesUsed.chanceWeights[meal.mealIndex] ?? [],
	}));
	// 合計表へ渡す合成の元気維持結果（95維持の回復隊と残りだけ使う）。
	const emptyMain = emptyMainOf([]);
	const syntheticVigor: VigorMaintenanceResult = {
		hasTeam: true,
		teamSize: recoveryTeamSize,
		memberRecoveryOutput: vigor.memberRecoveryOutput,
		members: [],
		potCrewRecoveryCredit: potRecoveryCreditFinal,
		potCrewRecoveryMembers: [],
		maintain95: {
			floor: 95,
			requiredRecovery: vigor.requiredRecovery,
			faceFreeAllowance: vigor.faceFreeAllowance,
			faceCount: vigor.faceCount,
			memberRecoveryOutput: vigor.memberRecoveryOutput,
			selfRecoveryTotal: vigor.selfRecoveryTotal,
			fillerRecoveryOutput: vigor.fillerRecoveryOutput,
			remainder: vigor.remainder,
			crewFeasible: vigor.crewFeasible,
			crewHours: vigor.crew[0]?.hours ?? 0,
			crewDays:
				vigor.crew.reduce((sum, member) => sum + member.hours, 0) /
				24,
			crewRemainingPoints: vigor.crewRemainingPoints,
			crew: vigor.crew,
			crewTotalReferenceEnergy: vigor.crew.reduce(
				(sum, member) => sum + member.referenceEnergy,
				0,
			),
			main: emptyMain,
			surplusWorkCredit: emptySurplusWorkCredit(),
			achievedMinVigor: 100,
		},
		maintain61: {
			floor: 61,
			requiredRecovery: 0,
			faceFreeAllowance: 0,
			faceCount: 0,
			memberRecoveryOutput: 0,
			selfRecoveryTotal: 0,
			fillerRecoveryOutput: 0,
			remainder: 0,
			crewFeasible: false,
			crewHours: null,
			crewDays: null,
			crewRemainingPoints: 0,
			crew: [],
			crewTotalReferenceEnergy: 0,
			main: emptyMain,
			surplusWorkCredit: emptySurplusWorkCredit(),
			achievedMinVigor: null,
		},
		noCrewMain: emptyMain,
		noCrewSurplusWorkCredit: emptySurplusWorkCredit(),
	};
	const unionIngredients = new Map<IngredientName, number>();
	for (const teamRecipe of teamRecipes) {
		for (const ingredient of teamRecipe.ingredients) {
			unionIngredients.set(
				ingredient.name,
				(unionIngredients.get(ingredient.name) ?? 0) +
					ingredient.count,
			);
		}
	}
	const representativeTeam =
		mains.reduce(
			(best, team) => (team.length > best.length ? team : best),
			mains[0] ?? [],
		) ?? [];
	const tables = calculateCombinedTables({
		team: representativeTeam,
		finalEnergy: finalEnergies.reduce((sum, value) => sum + value, 0),
		mealCount: 1,
		recipeIngredients: [...unionIngredients.entries()].map(
			([name, count]) => ({ name, count }),
		),
		greatSuccessExpectedEnergy:
			finalEnergies.reduce((sum, value) => sum + value, 0) * 1.1,
		helpParameter,
		dishParameter: parameter,
		vigor: syntheticVigor,
		pot: potResult,
		chance: chanceResult,
		night: nightResult,
		nightRecipientYieldCache: args.nightRecipientYieldCache,
		fillers: {
			maintain95: fillerResult,
			maintain61: fillerResult,
			noRecovery: fillerResult,
		},
		scenarios: ["maintain95"],
		mainSegments: segments,
		stockUsedByMember,
	});
	return {
		table: tables[0]!,
		potResult,
		chanceResult,
		vigor,
		mainDaysByMeal: mainsSolve.meals.map(
			(meal) => meal.main.totalDays,
		),
		ingredientsFeasible: mainDaysFeasible,
		daytimeConvertedHours,
		stockLeftover: mainsSolve.stockLeftover,
	};
}
