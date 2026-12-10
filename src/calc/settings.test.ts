// @vitest-environment jsdom
import { afterEach, describe, expect, test } from "vitest";
import {
	DEFAULT_POKEDAY_FIELD_SETTINGS,
	DEFAULT_POKEDAY_HELP_SETTINGS,
	FIELD_SETTINGS_STORAGE_KEY,
	fieldBonusOf,
	HELP_SETTINGS_STORAGE_KEY,
	loadFieldSettings,
	loadHelpSettings,
	saveFieldSettings,
	saveHelpSettings,
} from "./settings";

describe("help settings", () => {
	afterEach(() => {
		localStorage.removeItem(HELP_SETTINGS_STORAGE_KEY);
	});

	test("既定値は従来の固定の前提と同じ", () => {
		const settings = loadHelpSettings();
		expect(settings).toEqual(DEFAULT_POKEDAY_HELP_SETTINGS);
		expect(settings.tapFrequencyAwake).toBe(1);
		expect(settings.tapFrequencyAsleep).toBe(1);
		expect(settings.isGoodCampTicketSet).toBe(false);
		expect(settings.isEnergyAlwaysFull).toBe(true);
	});

	test("保存して読み込むと元に戻る", () => {
		saveHelpSettings({
			...DEFAULT_POKEDAY_HELP_SETTINGS,
			tapFrequencyAwake: 60,
			isGoodCampTicketSet: true,
		});
		const loaded = loadHelpSettings();
		expect(loaded.tapFrequencyAwake).toBe(60);
		expect(loaded.isGoodCampTicketSet).toBe(true);
	});

	test("過去に保存された sleepScore / helpBonusCount は無視される", () => {
		// 2026-12-05 以前はステップ1で保存されていた項目。
		// 睡眠スコアは内部で常に100、おてつだいボーナスは編成ごとに
		// 数えるようになったため、保存値があっても読み込まない。
		localStorage.setItem(
			HELP_SETTINGS_STORAGE_KEY,
			JSON.stringify({
				tapFrequencyAwake: 30,
				sleepScore: 40,
				helpBonusCount: 3,
			}),
		);
		const loaded = loadHelpSettings();
		expect(loaded.tapFrequencyAwake).toBe(30);
		expect(loaded).not.toHaveProperty("sleepScore");
		expect(loaded).not.toHaveProperty("helpBonusCount");
	});

	test("範囲外の値は丸められる", () => {
		saveHelpSettings({
			...DEFAULT_POKEDAY_HELP_SETTINGS,
			tapFrequencyAwake: 9999,
		});
		const loaded = loadHelpSettings();
		expect(loaded.tapFrequencyAwake).toBe(1440);
	});

	test("壊れた保存値は既定値に戻る", () => {
		localStorage.setItem(HELP_SETTINGS_STORAGE_KEY, "{not json");
		expect(loadHelpSettings()).toEqual(DEFAULT_POKEDAY_HELP_SETTINGS);
	});
});

describe("field settings", () => {
	afterEach(() => {
		localStorage.removeItem(FIELD_SETTINGS_STORAGE_KEY);
	});

	test("既定値は従来の固定の前提（指定なし・ボーナス95）と同じ", () => {
		const settings = loadFieldSettings();
		expect(settings).toEqual(DEFAULT_POKEDAY_FIELD_SETTINGS);
		expect(settings.fieldIndex).toBe(-1);
		expect(settings.favoriteTypes).toEqual(["normal", "fire", "water"]);
		expect(settings.expertEffect).toBe("berry");
		expect(fieldBonusOf(settings)).toBe(95);
	});

	test("保存して読み込むと元に戻り、ボーナスは島ごとに保持される", () => {
		saveFieldSettings({
			fieldIndex: 1,
			favoriteTypes: ["water", "fairy", "flying"],
			expertEffect: "ing",
			fieldBonusByField: { "-1": 80, "1": 50 },
		});
		const loaded = loadFieldSettings();
		expect(loaded.fieldIndex).toBe(1);
		expect(loaded.favoriteTypes).toEqual(["water", "fairy", "flying"]);
		expect(loaded.expertEffect).toBe("ing");
		// 現在の島（シアンの砂浜）の値が使われる。
		expect(fieldBonusOf(loaded)).toBe(50);
		// 指定なしに戻すと、指定なし用の値が使われる。
		expect(fieldBonusOf({ ...loaded, fieldIndex: -1 })).toBe(80);
		// 未設定の島は既定値 95。
		expect(fieldBonusOf({ ...loaded, fieldIndex: 2 })).toBe(95);
	});

	test("範囲外・不正な値は既定値に丸められる", () => {
		localStorage.setItem(
			FIELD_SETTINGS_STORAGE_KEY,
			JSON.stringify({
				fieldIndex: 99,
				favoriteTypes: ["water", "bogus", 42],
				expertEffect: "bogus",
				fieldBonusByField: { "1": 50, "99": 10, "2": -5, x: 30 },
			}),
		);
		const loaded = loadFieldSettings();
		expect(loaded.fieldIndex).toBe(-1);
		// 不正な枠だけ既定タイプに戻る。
		expect(loaded.favoriteTypes).toEqual(["water", "fire", "water"]);
		expect(loaded.expertEffect).toBe("berry");
		expect(loaded.fieldBonusByField).toEqual({ "1": 50 });
	});

	test("壊れた保存値は既定値に戻る", () => {
		localStorage.setItem(FIELD_SETTINGS_STORAGE_KEY, "{not json");
		expect(loadFieldSettings()).toEqual(DEFAULT_POKEDAY_FIELD_SETTINGS);
	});
});
