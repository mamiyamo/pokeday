// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
	COLOR_MODE_STORAGE_KEY,
	loadColorMode,
	saveColorMode,
} from "./colorMode";

/** prefers-color-scheme: dark の一致だけを差し替える。 */
function stubPrefersDark(prefersDark: boolean) {
	vi.stubGlobal(
		"matchMedia",
		(query: string) => ({
			matches: prefersDark && query.includes("prefers-color-scheme: dark"),
			media: query,
			onchange: null,
			addListener: () => {},
			removeListener: () => {},
			addEventListener: () => {},
			removeEventListener: () => {},
			dispatchEvent: () => false,
		}),
	);
}

describe("カラーモード（colorMode）", () => {
	beforeEach(() => {
		globalThis.localStorage.clear();
	});
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	test("保存が無ければ端末設定に従う", () => {
		stubPrefersDark(true);
		expect(loadColorMode()).toBe("dark");
		stubPrefersDark(false);
		expect(loadColorMode()).toBe("light");
	});

	test("保存済みの選択は端末設定より優先する", () => {
		saveColorMode("light");
		stubPrefersDark(true);
		expect(loadColorMode()).toBe("light");
		saveColorMode("dark");
		stubPrefersDark(false);
		expect(loadColorMode()).toBe("dark");
		expect(globalThis.localStorage.getItem(COLOR_MODE_STORAGE_KEY)).toBe(
			"dark",
		);
	});

	test("壊れた保存値は無視して端末設定に従う", () => {
		globalThis.localStorage.setItem(COLOR_MODE_STORAGE_KEY, "sepia");
		stubPrefersDark(true);
		expect(loadColorMode()).toBe("dark");
	});
});
