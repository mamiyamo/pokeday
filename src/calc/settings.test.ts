// @vitest-environment jsdom
import { afterEach, describe, expect, test } from "vitest";
import {
	DEFAULT_POKEDAY_HELP_SETTINGS,
	HELP_SETTINGS_STORAGE_KEY,
	loadHelpSettings,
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
