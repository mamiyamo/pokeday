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
		expect(settings.sleepScore).toBe(100);
		expect(settings.helpBonusCount).toBe(0);
	});

	test("保存して読み込むと元に戻る", () => {
		saveHelpSettings({
			...DEFAULT_POKEDAY_HELP_SETTINGS,
			tapFrequencyAwake: 60,
			isGoodCampTicketSet: true,
			sleepScore: 80,
			helpBonusCount: 2,
		});
		const loaded = loadHelpSettings();
		expect(loaded.tapFrequencyAwake).toBe(60);
		expect(loaded.isGoodCampTicketSet).toBe(true);
		expect(loaded.sleepScore).toBe(80);
		expect(loaded.helpBonusCount).toBe(2);
	});

	test("範囲外の値は丸められる", () => {
		saveHelpSettings({
			...DEFAULT_POKEDAY_HELP_SETTINGS,
			sleepScore: 150,
			helpBonusCount: 9,
			tapFrequencyAwake: 9999,
		});
		const loaded = loadHelpSettings();
		expect(loaded.sleepScore).toBe(100);
		expect(loaded.helpBonusCount).toBe(4);
		expect(loaded.tapFrequencyAwake).toBe(1440);
	});

	test("壊れた保存値は既定値に戻る", () => {
		localStorage.setItem(HELP_SETTINGS_STORAGE_KEY, "{not json");
		expect(loadHelpSettings()).toEqual(DEFAULT_POKEDAY_HELP_SETTINGS);
	});
});
