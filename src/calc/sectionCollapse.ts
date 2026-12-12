// レシピ詳細の各隊セクション（本隊・鍋隊・チャンス隊・
// 元気維持・すきま隊）の折り畳み状態の保存。
// 隊の種類ごとに全体設定として扱い、全レシピで共通に効く
// （ボックスのプロファイルとは独立。プロファイルの切り替え
// 対象キーには含めない。profiles.ts 参照）。
// 既定は全て展開（false）で、従来の見え方を変えない。
// 保存形式は { main: boolean, pot: boolean, ... } の JSON。

export const SECTION_COLLAPSED_STORAGE_KEY = "PokedaySectionCollapsed";

/** 折り畳み可能な隊セクションの種類。 */
export type CrewSectionKey = "main" | "pot" | "chance" | "vigor" | "filler";

export const CREW_SECTION_KEYS: readonly CrewSectionKey[] = [
	"main",
	"pot",
	"chance",
	"vigor",
	"filler",
];

/** 隊ごとの折り畳み状態（true = 折り畳み）。 */
export type SectionCollapsedState = Record<CrewSectionKey, boolean>;

/** 既定の折り畳み状態（全て展開）。 */
export function defaultSectionCollapsed(): SectionCollapsedState {
	return {
		main: false,
		pot: false,
		chance: false,
		vigor: false,
		filler: false,
	};
}

/**
 * 折り畳み状態を読み込む。保存が無い・壊れている場合は
 * 既定（全て展開）。未知のキーは無視し、boolean でない
 * 値は展開として扱う。
 */
export function loadSectionCollapsed(): SectionCollapsedState {
	const state = defaultSectionCollapsed();
	try {
		if (typeof globalThis.localStorage === "undefined") {
			return state;
		}
		const raw = globalThis.localStorage.getItem(
			SECTION_COLLAPSED_STORAGE_KEY,
		);
		if (raw === null) {
			return state;
		}
		const parsed: unknown = JSON.parse(raw);
		if (typeof parsed !== "object" || parsed === null) {
			return state;
		}
		const record = parsed as Record<string, unknown>;
		for (const key of CREW_SECTION_KEYS) {
			if (record[key] === true) {
				state[key] = true;
			}
		}
		return state;
	} catch {
		return defaultSectionCollapsed();
	}
}

/** 折り畳み状態を保存する。失敗しても例外を投げない。 */
export function saveSectionCollapsed(state: SectionCollapsedState): void {
	try {
		if (typeof globalThis.localStorage === "undefined") {
			return;
		}
		globalThis.localStorage.setItem(
			SECTION_COLLAPSED_STORAGE_KEY,
			JSON.stringify(state),
		);
	} catch {
		// 保存に失敗しても表示は続ける。
	}
}

/** 指定の隊の折り畳みを反転した新しい状態を返す（元の状態は変更しない）。 */
export function toggleSectionCollapsed(
	state: SectionCollapsedState,
	key: CrewSectionKey,
): SectionCollapsedState {
	return { ...state, [key]: !state[key] };
}
