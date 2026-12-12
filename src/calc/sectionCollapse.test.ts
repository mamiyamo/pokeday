// @vitest-environment jsdom
import { afterEach, describe, expect, test } from "vitest";
import {
	SECTION_COLLAPSED_STORAGE_KEY,
	defaultSectionCollapsed,
	loadSectionCollapsed,
	saveSectionCollapsed,
	toggleSectionCollapsed,
} from "./sectionCollapse";
import { PROFILE_DATA_KEYS } from "./profiles";

describe("section collapsed", () => {
	afterEach(() => {
		localStorage.removeItem(SECTION_COLLAPSED_STORAGE_KEY);
	});

	test("保存が無ければ全て展開（既定）で、読み込むだけでは保存しない", () => {
		expect(loadSectionCollapsed()).toEqual({
			main: false,
			pot: false,
			chance: false,
			vigor: false,
			filler: false,
		});
		expect(localStorage.getItem(SECTION_COLLAPSED_STORAGE_KEY)).toBeNull();
	});

	test("保存して読み込むと元に戻る", () => {
		const state = { ...defaultSectionCollapsed(), pot: true, filler: true };
		saveSectionCollapsed(state);
		expect(loadSectionCollapsed()).toEqual(state);
	});

	test("壊れた保存値は既定として扱う", () => {
		localStorage.setItem(SECTION_COLLAPSED_STORAGE_KEY, "{not json");
		expect(loadSectionCollapsed()).toEqual(defaultSectionCollapsed());
		localStorage.setItem(
			SECTION_COLLAPSED_STORAGE_KEY,
			JSON.stringify(["pot"]),
		);
		expect(loadSectionCollapsed()).toEqual(defaultSectionCollapsed());
	});

	test("未知のキーと boolean でない値は無視する", () => {
		localStorage.setItem(
			SECTION_COLLAPSED_STORAGE_KEY,
			JSON.stringify({ pot: true, chance: "yes", unknown: true }),
		);
		expect(loadSectionCollapsed()).toEqual({
			...defaultSectionCollapsed(),
			pot: true,
		});
	});

	test("プロファイルの切り替え対象キーには含まれない（全体設定）", () => {
		expect(PROFILE_DATA_KEYS).not.toContain(SECTION_COLLAPSED_STORAGE_KEY);
	});

	test("toggle で隊ごとに反転でき、元の状態は変わらない", () => {
		const before = defaultSectionCollapsed();
		const collapsed = toggleSectionCollapsed(before, "vigor");
		expect(collapsed).toEqual({ ...before, vigor: true });
		expect(before).toEqual(defaultSectionCollapsed());
		expect(toggleSectionCollapsed(collapsed, "vigor")).toEqual(before);
	});
});
