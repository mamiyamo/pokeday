// レシピのチェック（お気に入り）の保存。
// ふだん作るのは上位レシピ数品だけなので、チェックした料理だけに
// 絞って表示できるようにする。チェックは料理そのものへの印であり、
// ボックスのプロファイルとは独立した全体設定として扱う
// （プロファイルの切り替え対象キーには含めない。profiles.ts 参照）。
// 保存形式はレシピ名（保存キーとして使われている name）の JSON 配列。
// 保存がまだ無い（初回）場合は、カテゴリごとの上位3品を初期チェック
// とする。保存値がある場合は（空の保存も含め）決して上書きしない。

import { pokedayRecipeGroups } from "../data/pokedayRecipes";

export const CHECKED_RECIPES_STORAGE_KEY = "PokedayCheckedRecipes";

/**
 * 初期チェック：カテゴリごとに baseEnergy の降順で上位3品。
 * レシピレベルの補正は全品共通なので、順位は baseEnergy で決まる。
 * 同点は名前順（コードポイント順）で決定的に並べる。
 */
export function getDefaultCheckedRecipes(): Set<string> {
	const defaults = new Set<string>();
	for (const group of pokedayRecipeGroups) {
		const top = [...group.recipes]
			.sort(
				(a, b) =>
					b.baseEnergy - a.baseEnergy ||
					(a.name < b.name ? -1 : a.name > b.name ? 1 : 0),
			)
			.slice(0, 3);
		for (const recipe of top) {
			defaults.add(recipe.name);
		}
	}
	return defaults;
}

/**
 * チェック済みレシピ名の集合を読み込む。
 * 保存が無い場合は初期チェック（カテゴリごとの上位3品）を返す。
 * 保存が壊れている場合は空。
 */
export function loadCheckedRecipes(): Set<string> {
	try {
		if (typeof globalThis.localStorage === "undefined") {
			return new Set();
		}
		const raw = globalThis.localStorage.getItem(CHECKED_RECIPES_STORAGE_KEY);
		if (raw === null) {
			return getDefaultCheckedRecipes();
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
