// ボックス（自分のポケモン）まわりのデータ層。
//
// 取り込み形式は元のツールと同じ：localStorage キー `PstPokeBox` に保存される
// シリアライズ文字列（`iv[.attributes][@ニックネーム]`）の JSON 配列。
// 復元には上流の deserializeBoxItem を使う（src/calc/upstream.ts 経由）。
// 保存先は旧ツールと衝突しないよう別キー `PokedayBox` を使う。
import {
	deserializeBoxItem,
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
	getMemberSkillStats,
	getRecipeFinalEnergy,
	type PokedayIngredientDailyDetail,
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
 * モデル（一方向・決定的・反復なし）:
 * - 入力は各メンバーの24時間供給量（detailMaps）と
 *   おてつだい回数・スキル発動回数（getMemberSkillStats）だけ。
 *   ここで計算したボーナスや稼働時間は入力に戻さない。
 * - 「通常おてつだい1回あたりの素の食材期待値」は
 *   base ÷ 通常おてつだい回数。上流のチームシミュレーションでも
 *   追加おてつだいは通常おてつだい1回の結果分布（extraBagUsage）を
 *   引くだけで、スキルは発動しない（PendingExtraHelp.ts）。
 *   そのため付与されたおてつだいからは素の食材・きのみだけが出る
 *   前提で、スキル由来の食材は数えない。
 * - おてつだいサポートS：対象はチーム全員（自分を含む）から
 *   一様ランダムなので、期待値は「発動回数 × 1回あたりの付与数
 *   （上流 getSkillValue）× 全員の1回あたり期待値の平均」。
 * - おてつだいブースト：全員に付与されるので合計を使う。
 *   付与数は所持者と同じタイプの「異なる idForm の数」で増える
 *   （上流 Team の calculateSpecies と同じ数え方。単体計算の
 *   既定値 helperBoostSpecies は使わない）。
 * - スキルコピー：コピー先は自分以外のチームメンバーから
 *   一様ランダム（コピー不可スキル所持者を除く、上流
 *   SkillCopy.ts と同じ）。期待値は「自分の発動回数 ×
 *   コピー先全員の『発動1回あたりのスキル食材ベクトル』の
 *   平均」。発動するのは自分なので、発動1回あたりの単価は
 *   コピー先のスキルを「自分のスキルレベル」で評価し直した
 *   値を使う（レベル参照はコピー側。コピー先自身のレベルで
 *   評価した detailMaps の skill 成分は使わない）。食材スキル
 *   でないメンバーは0ベクトルとして平均の分母に入る
 *   （コピー先がスキルコピー自身の場合も、上流では
 *   エナジーチャージSになるため0）。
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
 *   全員の (p × 単価) の平均」。げんき回復そのものは数えない
 *   （ユーザーの判断）。対象がサポートS／ブースト／コピーの
 *   場合は単価が0なので自然に0になる（再帰しない）。
 *
 * ボーナスエナジーも同じ枠組み（毎日の発動回数ベースの1日分、
 * 稼働時間にはよらない）で数える：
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
}): { ingredientBonus: number[]; energyBonus: number } {
	const { team, detailMaps, helpParameter, helpBonusCount, ingredientNames } =
		args;
	const bonus = new Array<number>(ingredientNames.length).fill(0);
	let energyBonus = 0;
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
		const sumYields = ingredientNames.map((_, j) =>
			perHelpYields.reduce((sum, row) => sum + (row[j] ?? 0), 0),
		);
		const meanYields = sumYields.map((value) => value / team.length);
		// メンバーごとの「通常おてつだい1回あたり」のきのみエナジー。
		const perHelpBerry = statsList.map((stats) =>
			stats.helpCount > 0 ? stats.berryStrength / stats.helpCount : 0,
		);
		const sumBerry = perHelpBerry.reduce((sum, value) => sum + value, 0);
		const meanBerry = sumBerry / team.length;
		for (const holder of holders) {
			const holderIndex = team.indexOf(holder);
			const stats = statsList[holderIndex];
			if (stats === undefined || stats.skillCount <= 0) {
				continue;
			}
			if (resolveMainSkillName(holder) === "Extra Helpful S") {
				const grantsPerActivation = getSkillValue(
					"Extra Helpful S",
					holder.iv.skillLevel,
				);
				const totalGrants = stats.skillCount * grantsPerActivation;
				ingredientNames.forEach((_, j) => {
					bonus[j] = (bonus[j] ?? 0) + totalGrants * (meanYields[j] ?? 0);
				});
				energyBonus += totalGrants * meanBerry;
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
					holder.iv.skillLevel,
					species,
				);
				const totalGrants = stats.skillCount * grantsPerActivation;
				ingredientNames.forEach((_, j) => {
					bonus[j] = (bonus[j] ?? 0) + totalGrants * (sumYields[j] ?? 0);
				});
				energyBonus += totalGrants * sumBerry;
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
		// コピー先の「発動1回あたりのスキル食材ベクトル」の合計。
		// 単価はコピーする側（自分）のスキルレベルで評価する
		// （発動するのは自分だから）。発動回数が0のメンバーは
		// 0ベクトルとして分母に入る。スキルコピー自身・
		// サポートS／ブーストは単価が 0 なので、自然に 0 として
		// 分母に入る（コピー先がスキルコピー自身の場合は、上流
		// ではエナジーチャージSとして発動するため食材は0）。
		const sumVectors = new Array<number>(ingredientNames.length).fill(0);
		let sumPerActivationEnergy = 0;
		for (const targetIndex of targetIndexes) {
			if (isSkillCopySkill(resolveMainSkillName(team[targetIndex]!))) {
				continue;
			}
			const yields = perActivationYieldAtLevel(
				targetIndex,
				copier.iv.skillLevel,
			);
			ingredientNames.forEach((_, j) => {
				sumVectors[j] = (sumVectors[j] ?? 0) + (yields.ingredients[j] ?? 0);
			});
			sumPerActivationEnergy += yields.energy;
		}
		ingredientNames.forEach((_, j) => {
			bonus[j] =
				(bonus[j] ?? 0) +
				(copierStats.skillCount * (sumVectors[j] ?? 0)) /
					targetIndexes.length;
		});
		energyBonus +=
			(copierStats.skillCount * sumPerActivationEnergy) /
			targetIndexes.length;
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
		const sumVectors = new Array<number>(ingredientNames.length).fill(0);
		let sumEnergy = 0;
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
			const detailMap = detailMaps.get(team[targetIndex]!.id);
			ingredientNames.forEach((name, j) => {
				sumVectors[j] =
					(sumVectors[j] ?? 0) +
					(probability * (detailMap?.[name]?.skill ?? 0)) /
						targetStats.skillCount;
			});
			sumEnergy +=
				(probability * targetStats.skillEnergy) / targetStats.skillCount;
		}
		ingredientNames.forEach((_, j) => {
			bonus[j] =
				(bonus[j] ?? 0) +
				(nuzzlerStats.skillCount * (sumVectors[j] ?? 0)) / team.length;
		});
		energyBonus += (nuzzlerStats.skillCount * sumEnergy) / team.length;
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
	// チーム文脈スキル（おてつだいサポートS・おてつだいブースト・
	// スキルコピー・ほっぺすりすり）の
	// ボーナスを、LP 割り当て・時間変換の前に必要数から差し引く。
	// ボーナスは24時間供給量だけから一方向に計算する（稼働時間を
	// 入力に戻さないので、再計算が繰り返しになることはない）。
	const teamSkillBonusResult = calculateTeamSkillBonus({
		team,
		detailMaps: effectiveDetailMaps,
		helpParameter,
		helpBonusCount,
		ingredientNames: recipe.ingredients.map(
			(ingredient) => ingredient.name,
		),
		memberStats,
	});
	const teamSkillBonusVector = teamSkillBonusResult.ingredientBonus;
	const teamSkillBonusEnergy = teamSkillBonusResult.energyBonus;
	const adjustedRequirements = requirements.map((requirement, j) =>
		Math.max(0, requirement - (teamSkillBonusVector[j] ?? 0)),
	);
	// 記録・表示用は「実際に差し引いた量」（必要数で頭打ち）。
	const appliedTeamSkillBonus = teamSkillBonusVector.map((amount, j) =>
		Math.min(amount, requirements[j] ?? 0),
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
	const hoursResult = calculateTeamWorkHours(
		adjustedRequirements,
		awakeRates,
		asleepRates,
		awakeHours,
		asleepHours,
	);
	if (hoursResult === null) {
		return emptyBoxRecipeResult(team, helpBonusCount);
	}
	const dayHours = awakeHours + asleepHours;
	const totalDays =
		hoursResult.totalDays !== null && hoursResult.totalDays > 0
			? hoursResult.totalDays
			: null;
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
