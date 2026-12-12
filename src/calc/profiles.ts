// ボックスのプロファイル（複数ボックス）管理。
//
// 使い方の想定：現実の所持ポケモンのボックスと、全員育成済みの
// 理想ボックスなどを分けて切り替える。ボックス本体だけでなく、
// ボックス内のポケモンを参照するチーム類（手動チーム・自動編成・
// 鍋要員・チャンス要員・回復要員）もボックスとセットで切り替える。
// おてつだい条件・ボックスの並び順・食材ON/OFFは料理側／全体の
// 設定なのでプロファイル対象外（グローバルのまま）。
//
// 保存方式（既存の load/save を壊さないための設計）:
// - アクティブなプロファイルのデータは、従来のフラットキー
//   （PokedayBox 等）にそのまま置く。box.ts の load/save は
//   一切変更しない。
// - 非アクティブなプロファイルのデータは
//   `PokedayProfileData:<id>` に生文字列の JSON オブジェクトとして
//   退避し、切り替え時にフラットキーと入れ替える。
// - プロファイル一覧とアクティブ ID は `PokedayProfiles` に置く。
//
// マイグレーション：`PokedayProfiles` が無い初回は、プロファイル
// 1件（名前「ボックス1」）を作るだけでよい。既存のフラットキー群は
// そのままプロファイル1件目のデータとして扱われるため、データの
// コピーも旧キーの削除も発生しない（フラットキーは「アクティブな
// プロファイルの置き場」として残り続ける）。
import {
	POKEDAY_AUTO_TEAMS_STORAGE_KEY,
	POKEDAY_BOX_STORAGE_KEY,
	POKEDAY_CHANCE_TEAMS_STORAGE_KEY,
	POKEDAY_FILLER_TEAMS_STORAGE_KEY,
	POKEDAY_MANUAL_TEAMS_STORAGE_KEY,
	POKEDAY_NIGHT_TEAM_STORAGE_KEY,
	POKEDAY_POT_TEAMS_STORAGE_KEY,
	POKEDAY_VIGOR_TEAMS_STORAGE_KEY,
} from "./box";

/** プロファイル一覧の保存キー。 */
export const POKEDAY_PROFILES_STORAGE_KEY = "PokedayProfiles";

/** 非アクティブなプロファイルのデータ退避キーの接頭辞。 */
export const POKEDAY_PROFILE_DATA_KEY_PREFIX = "PokedayProfileData:";

/** プロファイルとセットで切り替えるデータキー（box.ts の保存キー）。 */
export const PROFILE_DATA_KEYS: readonly string[] = [
	POKEDAY_BOX_STORAGE_KEY,
	POKEDAY_MANUAL_TEAMS_STORAGE_KEY,
	POKEDAY_AUTO_TEAMS_STORAGE_KEY,
	POKEDAY_POT_TEAMS_STORAGE_KEY,
	POKEDAY_CHANCE_TEAMS_STORAGE_KEY,
	POKEDAY_VIGOR_TEAMS_STORAGE_KEY,
	POKEDAY_FILLER_TEAMS_STORAGE_KEY,
	POKEDAY_NIGHT_TEAM_STORAGE_KEY,
];

/** 1件目のプロファイルの既定名。 */
export const DEFAULT_PROFILE_NAME = "ボックス1";

export type BoxProfile = {
	id: string;
	name: string;
};

export type BoxProfilesState = {
	profiles: BoxProfile[];
	activeId: string;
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

function writeStorage(key: string, value: string): void {
	try {
		if (typeof globalThis.localStorage === "undefined") {
			return;
		}
		globalThis.localStorage.setItem(key, value);
	} catch {
		// 保存できない環境では諦める。
	}
}

function removeStorage(key: string): void {
	try {
		if (typeof globalThis.localStorage === "undefined") {
			return;
		}
		globalThis.localStorage.removeItem(key);
	} catch {
		// 削除できない環境では諦める。
	}
}

let profileIdCounter = 0;

/** プロファイル ID を作る（時刻＋連番＋乱数で衝突を避ける）。 */
function createProfileId(): string {
	profileIdCounter += 1;
	const random = Math.floor(Math.random() * 0xffffffff).toString(36);
	return `p${Date.now().toString(36)}-${profileIdCounter.toString(36)}${random}`;
}

function profileDataKey(id: string): string {
	return `${POKEDAY_PROFILE_DATA_KEY_PREFIX}${id}`;
}

/** 現在のフラットキー群の生値をまとめて読む（無いキーは含めない）。 */
function snapshotFlatData(): Record<string, string> {
	const snapshot: Record<string, string> = {};
	for (const key of PROFILE_DATA_KEYS) {
		const value = readStorage(key);
		if (value !== null) {
			snapshot[key] = value;
		}
	}
	return snapshot;
}

/** 退避データをフラットキー群へ書き戻す（退避に無いキーは消す）。 */
function restoreFlatData(snapshot: Record<string, string>): void {
	for (const key of PROFILE_DATA_KEYS) {
		const value = snapshot[key];
		if (typeof value === "string") {
			writeStorage(key, value);
		} else {
			removeStorage(key);
		}
	}
}

/** プロファイルの退避データを読む。壊れていたら空として扱う。 */
function loadStashedData(id: string): Record<string, string> {
	const raw = readStorage(profileDataKey(id));
	if (raw === null || raw.trim() === "") {
		return {};
	}
	try {
		const parsed: unknown = JSON.parse(raw);
		if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
			return {};
		}
		const snapshot: Record<string, string> = {};
		for (const key of PROFILE_DATA_KEYS) {
			const value = (parsed as Record<string, unknown>)[key];
			if (typeof value === "string") {
				snapshot[key] = value;
			}
		}
		return snapshot;
	} catch {
		return {};
	}
}

function saveStashedData(id: string, snapshot: Record<string, string>): void {
	if (Object.keys(snapshot).length === 0) {
		removeStorage(profileDataKey(id));
		return;
	}
	writeStorage(profileDataKey(id), JSON.stringify(snapshot));
}

function removeStashedData(id: string): void {
	removeStorage(profileDataKey(id));
}

function persistProfiles(state: BoxProfilesState): void {
	writeStorage(POKEDAY_PROFILES_STORAGE_KEY, JSON.stringify(state));
}

function defaultProfilesState(): BoxProfilesState {
	return {
		profiles: [{ id: createProfileId(), name: DEFAULT_PROFILE_NAME }],
		activeId: "",
	};
}

/**
 * プロファイル一覧とアクティブ ID を読み込む。
 * 保存が無い・壊れている場合はプロファイル1件（「ボックス1」）で
 * 初期化して保存する。このとき既存のフラットキー群には一切
 * 触れない（それがプロファイル1件目のデータになる）。
 */
export function loadBoxProfiles(): BoxProfilesState {
	const raw = readStorage(POKEDAY_PROFILES_STORAGE_KEY);
	if (raw !== null && raw.trim() !== "") {
		try {
			const parsed = JSON.parse(raw) as Partial<BoxProfilesState>;
			if (Array.isArray(parsed.profiles)) {
				const profiles: BoxProfile[] = [];
				for (const entry of parsed.profiles) {
					if (
						typeof entry === "object" &&
						entry !== null &&
						typeof entry.id === "string" &&
						entry.id !== "" &&
						typeof entry.name === "string"
					) {
						profiles.push({ id: entry.id, name: entry.name });
					}
				}
				if (profiles.length > 0) {
					const activeId = profiles.some(
						(profile) => profile.id === parsed.activeId,
					)
						? (parsed.activeId as string)
						: profiles[0]!.id;
					return { profiles, activeId };
				}
			}
		} catch {
			// 壊れていたら初期化し直す。
		}
	}
	const state = defaultProfilesState();
	state.activeId = state.profiles[0]!.id;
	persistProfiles(state);
	return state;
}

/** アクティブなプロファイル（無ければ先頭）を返す。 */
export function activeProfile(state: BoxProfilesState): BoxProfile {
	return (
		state.profiles.find((profile) => profile.id === state.activeId) ??
		state.profiles[0]!
	);
}

/** まだ使われていない「ボックスN」という名前を作る（最小の N）。 */
function nextProfileName(profiles: BoxProfile[]): string {
	const used = new Set(profiles.map((profile) => profile.name));
	let n = 1;
	while (used.has(`ボックス${n}`)) {
		n += 1;
	}
	return `ボックス${n}`;
}

/**
 * プロファイルを切り替える。現在のフラットキー群を旧プロファイルの
 * 退避に書き出し、対象プロファイルの退避をフラットキー群へ
 * 書き戻す。呼び出し側はこの後に box.ts の load 系で状態を
 * 読み直すこと。対象が現在のもの・存在しない場合は state を
 * そのまま返す（同一オブジェクト）。
 */
export function switchBoxProfile(
	state: BoxProfilesState,
	targetId: string,
): BoxProfilesState {
	const current = activeProfile(state);
	if (targetId === current.id) {
		return state;
	}
	if (!state.profiles.some((profile) => profile.id === targetId)) {
		return state;
	}
	// 現在のデータを旧プロファイルへ退避し、対象の退避を戻す。
	saveStashedData(current.id, snapshotFlatData());
	const snapshot = loadStashedData(targetId);
	restoreFlatData(snapshot);
	removeStashedData(targetId);
	const next: BoxProfilesState = { profiles: state.profiles, activeId: targetId };
	persistProfiles(next);
	return next;
}

/**
 * 空のプロファイルを新規作成し、それに切り替える。
 * 現在のデータは旧プロファイルの退避として残る。
 */
export function addBoxProfile(state: BoxProfilesState): BoxProfilesState {
	const profile: BoxProfile = {
		id: createProfileId(),
		name: nextProfileName(state.profiles),
	};
	const withNew: BoxProfilesState = {
		profiles: [...state.profiles, profile],
		activeId: state.activeId,
	};
	return switchBoxProfile(withNew, profile.id);
}

/**
 * プロファイルを複製し、複製側に切り替える。
 * 複製元がアクティブな場合はフラットキー群（＝現在のデータ）を
 * 複製元へ退避し、複製がそのままフラットキー群を引き継ぐ。
 * 存在しない ID の場合は state をそのまま返す。
 */
export function duplicateBoxProfile(
	state: BoxProfilesState,
	sourceId: string,
): BoxProfilesState {
	const source = state.profiles.find((profile) => profile.id === sourceId);
	if (source === undefined) {
		return state;
	}
	const copy: BoxProfile = {
		id: createProfileId(),
		name: `${source.name} のコピー`,
	};
	const withCopy: BoxProfilesState = {
		profiles: [...state.profiles, copy],
		activeId: state.activeId,
	};
	if (sourceId === activeProfile(state).id) {
		// 現在のデータを複製元へ退避し、複製をアクティブにする
		// （フラットキー群の中身は複製のものとしてそのまま残る）。
		saveStashedData(source.id, snapshotFlatData());
		const next: BoxProfilesState = {
			profiles: withCopy.profiles,
			activeId: copy.id,
		};
		persistProfiles(next);
		return next;
	}
	saveStashedData(copy.id, loadStashedData(sourceId));
	return switchBoxProfile(withCopy, copy.id);
}

/** プロファイルの名前を変える。空名・存在しない ID では何もしない。 */
export function renameBoxProfile(
	state: BoxProfilesState,
	id: string,
	name: string,
): BoxProfilesState {
	const trimmed = name.trim();
	if (trimmed === "") {
		return state;
	}
	if (!state.profiles.some((profile) => profile.id === id)) {
		return state;
	}
	const next: BoxProfilesState = {
		profiles: state.profiles.map((profile) =>
			profile.id === id ? { ...profile, name: trimmed } : profile,
		),
		activeId: state.activeId,
	};
	persistProfiles(next);
	return next;
}

/**
 * プロファイルを削除する。最後の1件は削除できない（state を
 * そのまま返す）。アクティブなものを消す場合は、残りの先頭へ
 * 切り替えてからその退避データを消す。
 */
export function deleteBoxProfile(
	state: BoxProfilesState,
	id: string,
): BoxProfilesState {
	if (state.profiles.length <= 1) {
		return state;
	}
	if (!state.profiles.some((profile) => profile.id === id)) {
		return state;
	}
	const remaining = state.profiles.filter((profile) => profile.id !== id);
	let working: BoxProfilesState = {
		profiles: remaining,
		activeId: state.activeId,
	};
	if (activeProfile(state).id === id) {
		// アクティブを消す：残りの先頭へ切り替える（現在のフラットは
		// 削除対象のものなので、退避せずに対象の退避で上書きする）。
		const targetId = remaining[0]!.id;
		const snapshot = loadStashedData(targetId);
		restoreFlatData(snapshot);
		removeStashedData(targetId);
		working = { profiles: remaining, activeId: targetId };
	}
	removeStashedData(id);
	persistProfiles(working);
	return working;
}
