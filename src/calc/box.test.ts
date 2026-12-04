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
	BOX_SORT_STORAGE_KEY,
	calculateBoxRecipeResult,
	loadBoxEntries,
	loadBoxSort,
	loadManualTeams,
	parseBoxImportText,
	pruneManualTeams,
	resolveManualTeam,
	saveBoxEntries,
	saveBoxSort,
	saveManualTeams,
	selectRecipeTeam,
	serializeBoxEntries,
	sortBoxEntries,
	type BoxEntry,
	type ManualTeams,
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

	test("明示チームは自動選択を使わず、そのままLPにかける", () => {
		const items = makeBox();
		// フシギバナ＋アブソルの2匹だけでは、自動チーム（4匹）より
		// 大幅に稼働日数が増える（アブソルはこのレシピでは働かない）。
		const byName = new Map(items.map((item) => [item.iv.pokemonName, item]));
		const manualTeam = [byName.get("Venusaur")!, byName.get("Absol")!];
		const result = calculateBoxRecipeResult({
			items,
			recipe,
			parameter,
			helpParameter,
			mealCount: 3,
			team: manualTeam,
		});
		expect(result.team.map((item) => item.iv.pokemonName)).toEqual([
			"Venusaur",
			"Absol",
		]);
		expect(result.totalDays).toBeCloseTo(139.43016120835193, 9);
		expect(result.energyPerDay).toBeCloseTo(882.7860409346426, 6);
		const auto = calculateBoxRecipeResult({
			items,
			recipe,
			parameter,
			helpParameter,
			mealCount: 3,
		});
		expect(result.totalDays).toBeGreaterThan(auto.totalDays ?? 0);
		expect(result.energyPerDay).toBeLessThan(auto.energyPerDay ?? 0);
		// 配線チェック：直接のLP計算とも一致する。
		const requirements = recipe.ingredients.map(
			(ingredient) => ingredient.count * 3,
		);
		const rates = manualTeam.map((item) =>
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

	test("明示チームが食材をまかなえないと null を返す", () => {
		const items = makeBox();
		// アブソルだけではこのレシピの食材を集めきれない。
		const result = calculateBoxRecipeResult({
			items,
			recipe,
			parameter,
			helpParameter,
			mealCount: 3,
			team: [items.find((item) => item.iv.pokemonName === "Absol")!],
		});
		expect(result.team.map((item) => item.iv.pokemonName)).toEqual(["Absol"]);
		expect(result.totalDays).toBeNull();
		expect(result.energyPerDay).toBeNull();
		expect(result.workDaysByPokemon).toEqual([]);
	});

	test("明示の空チームは null を返す", () => {
		const result = calculateBoxRecipeResult({
			items: makeBox(),
			recipe,
			parameter,
			helpParameter,
			mealCount: 3,
			team: [],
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

describe("manual teams", () => {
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

	function makeManualTeams(): ManualTeams {
		const items = makeBox();
		const byName = new Map(items.map((item) => [item.iv.pokemonName, item]));
		return {
			みつあつめチョコワッフル: [
				byName.get("Venusaur")!.serialize(),
				byName.get("Absol")!.serialize(),
				null,
				null,
				null,
			],
		};
	}

	test("保存と読み込みでレシピ→枠順のシリアライズ文字列が往復する", () => {
		const teams = makeManualTeams();
		saveManualTeams(teams);
		expect(loadManualTeams()).toEqual(teams);
		// 保存形式はレシピ名をキー、枠順の文字列配列を値とする JSON。
		expect(
			globalThis.localStorage.getItem("PokedayManualTeams"),
		).toContain("みつあつめチョコワッフル");
	});

	test("壊れた保存データは空として扱う", () => {
		globalThis.localStorage.setItem("PokedayManualTeams", "not json at all");
		expect(loadManualTeams()).toEqual({});
		globalThis.localStorage.setItem("PokedayManualTeams", '["not", "an object"]');
		expect(loadManualTeams()).toEqual({});
		globalThis.localStorage.setItem(
			"PokedayManualTeams",
			JSON.stringify({ みつあつめチョコワッフル: "not an array" }),
		);
		expect(loadManualTeams()).toEqual({});
	});

	test("resolveManualTeam は枠順を保ち、ボックスにない枠を飛ばす", () => {
		const items = makeBox();
		const resolved = resolveManualTeam(
			makeManualTeams()["みつあつめチョコワッフル"],
			items,
		);
		expect(resolved.isManual).toBe(true);
		expect(resolved.team.map((item) => item.iv.pokemonName)).toEqual([
			"Venusaur",
			"Absol",
		]);

		// ボックスから抜けたポケモンの枠は飛ばされ、残りだけで手動のまま。
		const withoutAbsol = items.filter(
			(item) => item.iv.pokemonName !== "Absol",
		);
		const pruned = resolveManualTeam(
			makeManualTeams()["みつあつめチョコワッフル"],
			withoutAbsol,
		);
		expect(pruned.isManual).toBe(true);
		expect(pruned.team.map((item) => item.iv.pokemonName)).toEqual([
			"Venusaur",
		]);

		// 誰も残らなければ手動ではなくなる（呼び出し側は自動に戻す）。
		expect(
			resolveManualTeam(makeManualTeams()["みつあつめチョコワッフル"], []),
		).toEqual({ team: [], isManual: false });
		expect(resolveManualTeam(undefined, items)).toEqual({
			team: [],
			isManual: false,
		});
		expect(resolveManualTeam([null, null], items)).toEqual({
			team: [],
			isManual: false,
		});
	});

	test("pruneManualTeams はボックスにいないポケモンを落とし、チェックOFFでは落とさない", () => {
		const entries: BoxEntry[] = makeBox().map((item, index) => ({
			item,
			enabled: index !== 1, // キテルグマを候補から外すだけ
		}));
		const teams: ManualTeams = {
			みつあつめチョコワッフル: [
				entries[0]!.item.serialize(),
				entries[1]!.item.serialize(),
				"iv-of-removed-pokemon",
				null,
				null,
			],
		};
		const pruned = pruneManualTeams(teams, entries);
		// キテルグマ（チェックOFF・ボックスにはいる）は残り、
		// 存在しないシリアライズ文字列だけが null になる。
		expect(pruned["みつあつめチョコワッフル"]).toEqual([
			entries[0]!.item.serialize(),
			entries[1]!.item.serialize(),
			null,
			null,
			null,
		]);

		// 全枠いなくなったレシピのキーは消える。
		const gone = pruneManualTeams(
			{ みつあつめチョコワッフル: ["iv-of-removed-pokemon"] },
			entries,
		);
		expect(gone).toEqual({});

		// 何も変わらなければ同じオブジェクトを返す。
		const intact: ManualTeams = {
			みつあつめチョコワッフル: [
				entries[0]!.item.serialize(),
				entries[1]!.item.serialize(),
				null,
				null,
				null,
			],
		};
		expect(pruneManualTeams(intact, entries)).toBe(intact);
	});
});

describe("sortBoxEntries", () => {
	const makeEntry = (pokemonName: string, level: number, skillLevel = 1): BoxEntry => ({
		item: new PokemonBoxItem(
			new PokemonIv({ pokemonName, level, skillLevel, ingredient: "AAA" }),
		),
		enabled: true,
	});
	const names = (entries: BoxEntry[]) =>
		entries.map((e) => pokemonLabel(e.item.iv.pokemonName));

	test("レベル降順が既定で、元の配列は変更しない", () => {
		const entries = [
			makeEntry("Bulbasaur", 30),
			makeEntry("Ivysaur", 60),
			makeEntry("Venusaur", 50),
		];
		const sorted = sortBoxEntries(entries, { sort: "level", descending: true }, pokemonLabel);
		expect(names(sorted)).toEqual(["フシギソウ", "フシギバナ", "フシギダネ"]);
		expect(names(entries)).toEqual(["フシギダネ", "フシギソウ", "フシギバナ"]);
	});

	test("名前順とスキルLv順で並べ替えられる", () => {
		const entries = [
			makeEntry("Venusaur", 60, 1),
			makeEntry("Bulbasaur", 60, 8),
			makeEntry("Ivysaur", 60, 3),
		];
		expect(
			names(sortBoxEntries(entries, { sort: "name", descending: false }, pokemonLabel)),
		).toEqual(["フシギソウ", "フシギダネ", "フシギバナ"]);
		expect(
			names(sortBoxEntries(entries, { sort: "skillLevel", descending: true }, pokemonLabel)),
		).toEqual(["フシギダネ", "フシギソウ", "フシギバナ"]);
	});

	test("並べ替え設定を保存して読み込める", () => {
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
		saveBoxSort({ sort: "name", descending: false });
		expect(loadBoxSort()).toEqual({ sort: "name", descending: false });
		localStorage.removeItem(BOX_SORT_STORAGE_KEY);
		expect(loadBoxSort()).toEqual({ sort: "level", descending: true });
	});
});
