// レシピのチェック（お気に入り）の保存。
// ふだん作るのは上位レシピ数品だけなので、チェックした料理だけに
// 絞って表示できるようにする。チェックは料理そのものへの印であり、
// ボックスのプロファイルとは独立した全体設定として扱う
// （プロファイルの切り替え対象キーには含めない。profiles.ts 参照）。
// 保存形式はレシピ名（保存キーとして使われている name）の JSON 配列。

export const CHECKED_RECIPES_STORAGE_KEY = "PokedayCheckedRecipes";

/** チェック済みレシピ名の集合を読み込む。保存が無い・壊れている場合は空。 */
export function loadCheckedRecipes(): Set<string> {
	try {
		if (typeof globalThis.localStorage === "undefined") {
			return new Set();
		}
		const raw = globalThis.localStorage.getItem(CHECKED_RECIPES_STORAGE_KEY);
		if (raw === null) {
			return new Set();
		}
		const parsed: unknown = JSON.parse(raw);
		if (!Array.isArray(parsed)) {
			return new Set();
		}
		return new Set(
			parsed.filter(
				(value): value is string =>
					typeof value === "string" && value !== "",
			),
		);
	} catch {
		return new Set();
	}
}

/** チェック済みレシピ名の集合を保存する。失敗しても例外を投げない。 */
export function saveCheckedRecipes(checked: ReadonlySet<string>): void {
	try {
		if (typeof globalThis.localStorage === "undefined") {
			return;
		}
		globalThis.localStorage.setItem(
			CHECKED_RECIPES_STORAGE_KEY,
			JSON.stringify([...checked]),
		);
	} catch {
		// 保存に失敗しても表示は続ける。
	}
}

/** チェックを付け外しした新しい集合を返す（元の集合は変更しない）。 */
export function toggleCheckedRecipe(
	checked: ReadonlySet<string>,
	recipeName: string,
): Set<string> {
	const next = new Set(checked);
	if (next.has(recipeName)) {
		next.delete(recipeName);
	} else {
		next.add(recipeName);
	}
	return next;
}
