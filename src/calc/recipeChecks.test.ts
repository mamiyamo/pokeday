// @vitest-environment jsdom
import { afterEach, describe, expect, test } from "vitest";
import {
	CHECKED_RECIPES_STORAGE_KEY,
	loadCheckedRecipes,
	saveCheckedRecipes,
	toggleCheckedRecipe,
} from "./recipeChecks";
import { PROFILE_DATA_KEYS } from "./profiles";

describe("checked recipes", () => {
	afterEach(() => {
		localStorage.removeItem(CHECKED_RECIPES_STORAGE_KEY);
	});

	test("保存が無ければカテゴリごとの上位3品が初期チェックになる", () => {
		// baseEnergy 降順の上位3品（カレー・シチュー／サラダ／
		// デザート・ドリンク）。初期チェックは保存されない
		// （読み込むだけでは localStorage に書かない）。
		expect(loadCheckedRecipes()).toEqual(
			new Set([
				"とびはねるカレーうどん",
				"しんりょくアボカドグラタン",
				"いあいぎりすき焼きカレー",
				"くさむすびサラダラップ",
				"ごろごろねっとうサラダ",
				"じならしワカモレチップス",
				"みつあつめチョコワッフル",
				"ドキドキこわいかおパンケーキ",
				"ドオーのエクレア",
			]),
		);
		expect(localStorage.getItem(CHECKED_RECIPES_STORAGE_KEY)).toBeNull();
	});

	test("保存して読み込むと元に戻る", () => {
		saveCheckedRecipes(new Set(["とびはねるカレーうどん", "ニンジャカレー"]));
		expect(loadCheckedRecipes()).toEqual(
			new Set(["とびはねるカレーうどん", "ニンジャカレー"]),
		);
	});

	test("空の集合を保存すると空で読み戻る", () => {
		saveCheckedRecipes(new Set(["ニンジャカレー"]));
		saveCheckedRecipes(new Set());
		expect(loadCheckedRecipes()).toEqual(new Set());
	});

	test("壊れた保存値は空として扱う", () => {
		localStorage.setItem(CHECKED_RECIPES_STORAGE_KEY, "{not json");
		expect(loadCheckedRecipes()).toEqual(new Set());
		localStorage.setItem(CHECKED_RECIPES_STORAGE_KEY, JSON.stringify({ a: 1 }));
		expect(loadCheckedRecipes()).toEqual(new Set());
	});

	test("文字列でない要素は読み飛ばす", () => {
		localStorage.setItem(
			CHECKED_RECIPES_STORAGE_KEY,
			JSON.stringify(["ニンジャカレー", 42, "", null]),
		);
		expect(loadCheckedRecipes()).toEqual(new Set(["ニンジャカレー"]));
	});

	test("プロファイルの切り替え対象キーには含まれない（全体設定）", () => {
		expect(PROFILE_DATA_KEYS).not.toContain(CHECKED_RECIPES_STORAGE_KEY);
	});

	test("toggle で付け外しでき、元の集合は変わらない", () => {
		const before = new Set(["ニンジャカレー"]);
		const added = toggleCheckedRecipe(before, "ワカクササラダ");
		expect(added).toEqual(new Set(["ニンジャカレー", "ワカクササラダ"]));
		expect(before).toEqual(new Set(["ニンジャカレー"]));
		const removed = toggleCheckedRecipe(added, "ニンジャカレー");
		expect(removed).toEqual(new Set(["ワカクササラダ"]));
	});
});
