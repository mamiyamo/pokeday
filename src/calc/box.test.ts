import { beforeEach, describe, expect, test, vi } from "vitest";
import {
	createStrengthParameter,
	PokemonBoxItem,
	PokemonIv,
} from "./upstream";
import {
	calculateMinimumWorkDaysDetail,
	createPokedayHelpParameterWith,
	getDailyIngredientDetailMap,
	getRecipeFinalEnergy,
} from "./Pokeday";
import {
	calculateBoxRecipeResult,
	loadBoxEntries,
	parseBoxImportText,
	saveBoxEntries,
	selectRecipeTeam,
	serializeBoxEntries,
} from "./box";
import { pokedayRecipeGroups } from "../data/pokedayRecipes";
import { pokemonLabel, pokemonNameList } from "../data/names";

describe("upstream pokemon flow", () => {
	test("上流で追加されたポケモンがコード変更なしで名前一覧に現れる", () => {
		// ヒスイガーディ／ヒスイウインディは上流 660dcbdc（2026-11-26）で
		// pokemon.json に追加され、ピン留め b3688fda に含まれている。
		// 名前一覧は上流の i18n JSON を直接読むため、追加の手作業は不要。
		expect(pokemonNameList).toContain("Growlithe (Hisui)");
		expect(pokemonNameList).toContain("Arcanine (Hisui)");
		expect(pokemonLabel("Growlithe (Hisui)")).toBe("ガーディ (ヒスイ)");
		expect(pokemonLabel("Arcanine (Hisui)")).toBe("ウインディ (ヒスイ)");
	});
});

function makeItem(pokemonName: string, level = 60): PokemonBoxItem {
	return new PokemonBoxItem(
		new PokemonIv({ pokemonName, level, skillLevel: 1, ingredient: "AAA" }),
	);
}

function makeBox() {
	return ["Venusaur", "Bewear", "Toxicroak", "Absol"].map((name) =>
		makeItem(name),
	);
}

function recipeByName(name: string) {
	const recipe = pokedayRecipeGroups
		.flatMap((group) => group.recipes)
		.find((r) => r.name === name);
	if (recipe === undefined) {
		throw new Error(`unknown recipe: ${name}`);
	}
	return recipe;
}

describe("parseBoxImportText", () => {
	test("PstPokeBox 形式の JSON 配列を取り込める", () => {
		const serialized = [
			makeItem("Venusaur").serialize(),
			new PokemonBoxItem(
				new PokemonIv({
					pokemonName: "Blissey",
					level: 50,
					skillLevel: 2,
					ingredient: "AAA",
				}),
				"たまご係",
			).serialize(),
		];
		const result = parseBoxImportText(JSON.stringify(serialized));
		expect(result.error).toBeUndefined();
		expect(result.skipped).toBe(0);
		expect(result.entries).toHaveLength(2);
		expect(result.entries[0]?.item.iv.pokemonName).toBe("Venusaur");
		expect(result.entries[0]?.item.iv.level).toBe(60);
		expect(result.entries[1]?.item.iv.pokemonName).toBe("Blissey");
		expect(result.entries[1]?.item.iv.skillLevel).toBe(2);
		expect(result.entries[1]?.item.nickname).toBe("たまご係");
		expect(result.entries.every((entry) => entry.enabled)).toBe(true);
	});

	test("壊れた項目は数えてスキップし、残りを取り込む", () => {
		const valid = makeItem("Venusaur").serialize();
		const result = parseBoxImportText(
			JSON.stringify([valid, "not-a-serialized-iv", 123, ""]),
		);
		expect(result.error).toBeUndefined();
		expect(result.entries).toHaveLength(1);
		expect(result.skipped).toBe(3);
	});

	test("空・JSONでない・配列でない入力はエラーになり、落とさない", () => {
		expect(parseBoxImportText("").error).toBeDefined();
		expect(parseBoxImportText("   ").error).toBeDefined();
		expect(parseBoxImportText("[]").error).toBeDefined();
		expect(parseBoxImportText('{"a": 1}').error).toBeDefined();
		expect(parseBoxImportText("@@@@").error).toBeDefined();
	});

	test("改行区切りのシリアライズ文字列も取り込める", () => {
		const text = [
			makeItem("Venusaur").serialize(),
			makeItem("Absol").serialize(),
		].join("\n");
		const result = parseBoxImportText(text);
		expect(result.error).toBeUndefined();
		expect(result.entries).toHaveLength(2);
		expect(result.skipped).toBe(0);
	});
});

describe("box persistence", () => {
	beforeEach(() => {
		let store: Record<string, string> = {};
		vi.stubGlobal("localStorage", {
			getItem: (key: string) => store[key] ?? null,
			setItem: (key: string, value: string) => {
				store[key] = value;
			},
			removeItem: (key: string) => {
				delete store[key];
			},
			clear: () => {
				store = {};
			},
		});
	});

	test("保存と読み込みで内容と候補フラグが往復する", () => {
		const entries = makeBox().map((item, index) => ({
			item,
			enabled: index !== 1,
		}));
		saveBoxEntries(entries);
		const loaded = loadBoxEntries();
		expect(loaded).toHaveLength(4);
		expect(
			loaded.map((entry) => entry.item.serialize()),
		).toEqual(entries.map((entry) => entry.item.serialize()));
		expect(loaded.map((entry) => entry.enabled)).toEqual([
			true,
			false,
			true,
			true,
		]);
	});

	test("壊れた保存データは空として扱う", () => {
		globalThis.localStorage.setItem("PokedayBox", "not json at all");
		expect(loadBoxEntries()).toEqual([]);
		globalThis.localStorage.setItem("PokedayBox", '{"not": "an array"}');
		expect(loadBoxEntries()).toEqual([]);
	});
});

describe("calculateBoxRecipeResult", () => {
	const parameter = createStrengthParameter({
		recipeLevel: 30,
		recipeBonus: 25,
		fieldBonus: 0,
		event: "none",
		isEnergyAlwaysFull: true,
		sleepScore: 100,
	});
	const helpParameter = createPokedayHelpParameterWith({
		helpBonusCount: 0,
		baseParameter: { event: "none" },
	});
	const recipe = recipeByName("みつあつめチョコワッフル");

	test("既知のボックスで回帰値と一致する", () => {
		const result = calculateBoxRecipeResult({
			items: makeBox(),
			recipe,
			parameter,
			helpParameter,
			mealCount: 3,
		});
		expect(result.team.map((item) => item.iv.pokemonName)).toEqual([
			"Venusaur",
			"Bewear",
			"Toxicroak",
			"Absol",
		]);
		// 期待値は元のダイアログと同じ計算経路（24時間・常時タップ・
		// 元気満タン・睡眠100・好物のきのみなし）で求めたもの。
		expect(result.totalDays).toBeCloseTo(4.410023285284809, 9);
		expect(result.energyPerDay).toBeCloseTo(27910.736981981892, 6);
		expect(result.workDaysByPokemon).toHaveLength(4);
		expect(result.workDaysByPokemon[0]).toBeCloseTo(1.173921776843877, 9);
		// 効率式：エナジー ÷ 稼働日数（基準版と同一の式）。
		expect(result.energyPerDay).toBeCloseTo(
			(getRecipeFinalEnergy(recipe, parameter) * 3) /
				(result.totalDays ?? 1),
			6,
		);
	});

	test("配線チェック：直接のLP計算と一致する", () => {
		const items = makeBox();
		const result = calculateBoxRecipeResult({
			items,
			recipe,
			parameter,
			helpParameter,
			mealCount: 3,
		});
		const requirements = recipe.ingredients.map(
			(ingredient) => ingredient.count * 3,
		);
		const rates = items.map((item) =>
			recipe.ingredients.map(
				(ingredient) =>
					getDailyIngredientDetailMap(item, { parameter: helpParameter })[
						ingredient.name
					]?.total ?? 0,
			),
		);
		const direct = calculateMinimumWorkDaysDetail(requirements, rates);
		expect(result.totalDays).toBeCloseTo(direct?.totalDays ?? 0, 9);
	});

	test("空のボックスは null を返す", () => {
		const result = calculateBoxRecipeResult({
			items: [],
			recipe,
			parameter,
			helpParameter,
			mealCount: 3,
		});
		expect(result.totalDays).toBeNull();
		expect(result.energyPerDay).toBeNull();
		expect(result.team).toEqual([]);
	});
});

describe("selectRecipeTeam", () => {
	test("供給量の多い上位5匹までを選ぶ", () => {
		const helpParameter = createPokedayHelpParameterWith({
			helpBonusCount: 0,
			baseParameter: { event: "none" },
		});
		const items = [...makeBox(), makeItem("Caterpie", 5), makeItem("Pikachu", 10)];
		const detailMaps = new Map(
			items.map((item) => [
				item.id,
				getDailyIngredientDetailMap(item, { parameter: helpParameter }),
			]),
		);
		const team = selectRecipeTeam(
			items,
			recipeByName("みつあつめチョコワッフル"),
			detailMaps,
		);
		expect(team).toHaveLength(5);
		expect(team.map((item) => item.iv.pokemonName)).toContain("Venusaur");
		// ピカチュウはこのレシピの食材を一切出さないので選ばれない。
		expect(team.map((item) => item.iv.pokemonName)).not.toContain("Pikachu");
		// キャタピーはハニーを出すので、供給量が少なくても候補に入る。
		expect(team.map((item) => item.iv.pokemonName)).toContain("Caterpie");
	});

	test("serializeBoxEntries は save/load と往復する", () => {
		let store: Record<string, string> = {};
		vi.stubGlobal("localStorage", {
			getItem: (key: string) => store[key] ?? null,
			setItem: (key: string, value: string) => {
				store[key] = value;
			},
			removeItem: (key: string) => {
				delete store[key];
			},
			clear: () => {
				store = {};
			},
		});
		const entries = makeBox().map((item) => ({ item, enabled: true }));
		// 保存形式は {s, enabled} の配列（PstPokeBox 形式とは別物）。
		expect(() => serializeBoxEntries(entries)).not.toThrow();
		saveBoxEntries(entries);
		const loaded = loadBoxEntries();
		expect(loaded.map((entry) => entry.item.serialize())).toEqual(
			entries.map((entry) => entry.item.serialize()),
		);
	});
});
