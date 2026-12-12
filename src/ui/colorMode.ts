// カラーモード（ライト／ダーク）の選択。
// AppBar の切替ボタンで選んだら localStorage に保存し、
// 保存が無ければ端末の設定（prefers-color-scheme）に従う。
// プロファイルとは独立した全体設定。

export type PokedayColorMode = "light" | "dark";

export const COLOR_MODE_STORAGE_KEY = "PokedayColorMode";

/**
 * 初期カラーモード：保存済みの選択があればそれを、無ければ
 * 端末の設定（ダークなら dark）を使う。どちらも取れない
 * 環境ではライト。
 */
export function loadColorMode(): PokedayColorMode {
	try {
		const stored = localStorage.getItem(COLOR_MODE_STORAGE_KEY);
		if (stored === "light" || stored === "dark") {
			return stored;
		}
	} catch {
		// localStorage が使えない環境では端末設定に進む。
	}
	if (
		typeof window !== "undefined" &&
		typeof window.matchMedia === "function" &&
		window.matchMedia("(prefers-color-scheme: dark)").matches
	) {
		return "dark";
	}
	return "light";
}

/** カラーモードの選択を保存する（次回以降は端末設定より優先）。 */
export function saveColorMode(mode: PokedayColorMode): void {
	try {
		localStorage.setItem(COLOR_MODE_STORAGE_KEY, mode);
	} catch {
		// 保存できなくても表示の切り替え自体は行う。
	}
}
