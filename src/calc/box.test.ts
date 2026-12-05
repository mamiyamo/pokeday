import { beforeEach, describe, expect, test, vi } from "vitest";
import {
	createStrengthParameter,
	getSkillValue,
	Nature,
	PokemonBoxItem,
	PokemonIv,
	SubSkill,
	SubSkillList,
} from "./upstream";
import {
	calculateMinimumWorkDaysDetail,
	createPokedayHelpParameterWith,
	getDailyIngredientDetailMap,
	getMemberSkillStats,
} from "./Pokeday";
import {
	BOX_SORT_STORAGE_KEY,
	POKEDAY_AUTO_TEAMS_STORAGE_KEY,
	POKEDAY_INGREDIENT_ENABLED_STORAGE_KEY,
	boxEntryToFormValues,
	buildBoxEntryIv,
	calculateBoxRecipeResult,
	countTeamHelpingBonus,
	createBoxEntry,
	getIngredientSlotNames,
	isFavoriteEntry,
	loadAutoTeams,
	loadBoxEntries,
	loadBoxSort,
	loadIngredientEnabled,
	loadManualTeams,
	migrateAutoTeams,
	migrateManualTeams,
	parseBoxImportText,
	pruneAutoTeams,
	pruneManualTeams,
	resolveAutoTeam,
	resolveManualTeam,
	saveAutoTeams,
	saveBoxEntries,
	saveBoxSort,
	saveIngredientEnabled,
	saveManualTeams,
	selectRecipeTeam,
	serializeBoxEntries,
	setIngredientEnabled,
	sortBoxEntries,
	toggleFavoriteEntry,
	updateBoxEntry,
	type AutoTeams,
	type BoxEntry,
	type ManualTeams,
	type RecipeIngredientEnabled,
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

	test("既知のボックスでは新しい時間モデルの値と一致する", () => {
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
		// 新しい時間モデル（2026-12-05）：1匹の上限は24時間。
		// このボックスでは LP の割り当てが全員1日を超える
		// （後述の配線チェック参照）ため、全員24時間でも集め切れず、
		// 合計稼働日数・効率は出ない（不足だけが表示される）。
		expect(result.totalDays).toBeNull();
		expect(result.energyPerDay).toBeNull();
		expect(result.hoursByPokemon).toEqual([24, 24, 24, 24]);
		expect(result.workDaysByPokemon).toEqual([1, 1, 1, 1]);
		// 不足＝必要数 − 全員が24時間で集める量。
		expect(result.shortfall.map((entry) => entry.name)).toEqual([
			"honey",
			"corn",
			"oil",
			"cacao",
		]);
		expect(result.shortfall[0]?.count).toBeCloseTo(16.889611344895286, 6);
		expect(result.shortfall[1]?.count).toBeCloseTo(0.313647626074399, 6);
		expect(result.shortfall[2]?.count).toBeCloseTo(14.975512371972684, 6);
		expect(result.shortfall[3]?.count).toBeCloseTo(1.100803166256462, 6);
		// メンバーごとの不足（ハチミツはフシギバナだけが担当）。
		expect(result.memberShortfall[0]?.[0]?.name).toBe("honey");
		expect(result.memberShortfall[0]?.[0]?.count).toBeCloseTo(
			16.889611344895286,
			6,
		);
	});

	test("1食分なら24時間に収まり、合計稼働日数と効率が出る", () => {
		const result = calculateBoxRecipeResult({
			items: makeBox(),
			recipe,
			parameter,
			helpParameter,
			mealCount: 1,
		});
		expect(result.shortfall).toEqual([]);
		// 必要時間は全員が起きている時間帯（15.5時間）に収まる。
		expect(result.hoursByPokemon[0]).toBeCloseTo(9.391374214751, 6);
		expect(result.hoursByPokemon[1]).toBeCloseTo(8.020111533291557, 6);
		expect(result.hoursByPokemon[2]).toBeCloseTo(9.738706861854029, 6);
		expect(result.hoursByPokemon[3]).toBeCloseTo(8.129993672381852, 6);
		// 合計稼働日数 = 時間の合計 ÷ 24。効率は従来と同じ値になる
		// （3食分の旧モデル 4.41日 / 27,910.74 と比例関係）。
		expect(result.totalDays).toBeCloseTo(1.4700077617616014, 9);
		expect(result.energyPerDay).toBeCloseTo(27910.736981981892, 6);
	});

	test("配線チェック：割り当て（LP）は従来どおりで、時間モデルが上限をかける", () => {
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
		// LP の割り当て自体は従来モデルと同じ（合計4.41日・全員1日超）。
		expect(direct?.totalDays).toBeCloseTo(4.410023285284809, 9);
		expect(direct?.workDaysByPokemon[0]).toBeCloseTo(1.173921776843877, 9);
		// 時間モデルでは1匹24時間が上限のため集め切れない。
		expect(result.totalDays).toBeNull();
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

	test("明示チームは自動選択を使わず、そのまま使う", () => {
		const items = makeBox();
		// フシギバナ＋アブソルの2匹だけの手動チーム。
		// LP の割り当ては全てフシギバナに行くが、再配分でアブソルも
		// カカオ担当として24時間働く。それでもコーン・オイルは
		// ほぼ集まらない（フシギバナのわずかな分だけ）。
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
		// 24時間では集め切れないので合計稼働日数・効率は出ない。
		expect(result.totalDays).toBeNull();
		expect(result.energyPerDay).toBeNull();
		expect(result.hoursByPokemon).toEqual([24, 24]);
		expect(result.shortfall.map((entry) => entry.name)).toEqual([
			"honey",
			"corn",
			"oil",
			"cacao",
		]);
		expect(result.shortfall[1]?.count).toBeCloseTo(83.39754785283165, 6);
		expect(result.shortfall[3]?.count).toBeCloseTo(1.100803166256462, 6);
		// 不足は全てフシギバナの分として表示される（アブソルは担当分を
		// 集め切っている）。
		expect(result.memberShortfall[0]).toHaveLength(4);
		expect(result.memberShortfall[1]).toEqual([]);
		// 割り当て（LP）自体は従来どおり 139.43日（全てフシギバナ）。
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
		expect(direct?.totalDays).toBeCloseTo(139.43016120835193, 9);
		expect(direct?.workDaysByPokemon).toEqual([
			expect.closeTo(139.43016120835193, 9),
			0,
		]);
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
		// カカオ担当として24時間フルで働く扱いになり、
		// 他の食材は必要数がそのまま不足になる。
		expect(result.hoursByPokemon).toEqual([24]);
		expect(result.workDaysByPokemon).toEqual([1]);
		expect(result.shortfall.map((entry) => entry.name)).toEqual([
			"honey",
			"corn",
			"oil",
			"cacao",
		]);
		expect(result.shortfall[0]?.count).toBe(114);
		expect(result.shortfall[3]?.count).toBeCloseTo(1.7032553134248047, 6);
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

	test("おてつだいボーナスはチームのメンバーから数えて適用する", () => {
		// フシギバナとキテルグマが「おてつだいボーナス」を解放済み
		// （Lv10枠・Lv60）で持つボックス。人数は2になるはず。
		const withBonus = (pokemonName: string) =>
			new PokemonBoxItem(
				new PokemonIv({
					pokemonName,
					level: 60,
					skillLevel: 1,
					ingredient: "AAA",
					subSkills: new SubSkillList({
						lv10: new SubSkill("Helping Bonus"),
					}),
				}),
			);
		const items = [
			withBonus("Venusaur"),
			withBonus("Bewear"),
			makeItem("Toxicroak"),
			makeItem("Absol"),
		];
		const result = calculateBoxRecipeResult({
			items,
			recipe,
			parameter,
			helpParameter,
			mealCount: 3,
		});
		expect(result.helpBonusCount).toBe(2);
		// ボーナスなしの同じ顔ぶれより不足が減り、必要時間も減る。
		const plain = calculateBoxRecipeResult({
			items: makeBox(),
			recipe,
			parameter,
			helpParameter,
			mealCount: 3,
		});
		expect(plain.helpBonusCount).toBe(0);
		const shortfallSum = (r: typeof result) =>
			r.shortfall.reduce((sum, entry) => sum + entry.count, 0);
		const hoursSum = (r: typeof result) =>
			r.hoursByPokemon.reduce((sum, hours) => sum + hours, 0);
		// ボーナスなしでは4食材とも不足する（合計 約33.3個）が、
		// おてボ2匹分で不足はオイルだけ（約7.3個）まで減る。
		expect(shortfallSum(plain)).toBeCloseTo(33.27957450919883, 6);
		expect(result.shortfall.map((entry) => entry.name)).toEqual(["oil"]);
		expect(result.shortfall[0]?.count).toBeCloseTo(7.266748900416118, 6);
		expect(shortfallSum(result)).toBeLessThan(shortfallSum(plain));
		expect(hoursSum(result)).toBeLessThan(hoursSum(plain));
	});
});

describe("calculateBoxRecipeResult（チーム文脈スキル）", () => {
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

	const detailMapsOf = (team: PokemonBoxItem[]) =>
		new Map(
			team.map((item) => [
				item.id,
				getDailyIngredientDetailMap(item, { parameter: helpParameter }),
			]),
		);
	// 通常おてつだい1回あたりの素の食材期待値（base ÷ 通常おてつだい回数）。
	const perHelpYield = (
		detailMaps: ReturnType<typeof detailMapsOf>,
		item: PokemonBoxItem,
		name: "honey" | "corn" | "oil" | "cacao",
	): number => {
		const stats = getMemberSkillStats(item, helpParameter, 0);
		return stats.helpCount > 0
			? (detailMaps.get(item.id)?.[name]?.base ?? 0) / stats.helpCount
			: 0;
	};
	const bonusOf = (
		result: ReturnType<typeof calculateBoxRecipeResult>,
		name: string,
	): number =>
		result.teamSkillBonus.find((entry) => entry.name === name)?.count ?? 0;

	test("おてつだいサポートS：ボーナスは発動回数×付与数×全員の平均で計算される", () => {
		const team = [
			makeItem("Arcanine"),
			makeItem("Venusaur"),
			makeItem("Bewear"),
			makeItem("Toxicroak"),
		];
		const detailMaps = detailMapsOf(team);
		const meanYield = (name: "honey" | "corn" | "oil" | "cacao") =>
			team.reduce(
				(sum, item) => sum + perHelpYield(detailMaps, item, name),
				0,
			) / team.length;
		const arcanineStats = getMemberSkillStats(team[0]!, helpParameter, 0);
		const expectedHoney =
			arcanineStats.skillCount *
			getSkillValue("Extra Helpful S", 1) *
			meanYield("honey");
		expect(expectedHoney).toBeGreaterThan(0);

		const result = calculateBoxRecipeResult({
			items: team,
			recipe,
			parameter,
			helpParameter,
			mealCount: 1,
			team,
		});
		expect(bonusOf(result, "honey")).toBeCloseTo(expectedHoney, 6);
	});

	test("おてつだいサポートS：5匹目に所持者が入ると不足が減る", () => {
		const plain = calculateBoxRecipeResult({
			items: makeBox(),
			recipe,
			parameter,
			helpParameter,
			mealCount: 3,
		});
		const team = [...makeBox(), makeItem("Arcanine")];
		const result = calculateBoxRecipeResult({
			items: team,
			recipe,
			parameter,
			helpParameter,
			mealCount: 3,
			team,
		});
		expect(result.teamSkillBonus.length).toBeGreaterThan(0);
		const shortfallSum = (r: typeof result) =>
			r.shortfall.reduce((sum, entry) => sum + entry.count, 0);
		expect(shortfallSum(result)).toBeLessThan(shortfallSum(plain));
		// ハチミツの不足はボーナスの分だけ減る（全員24時間上限のまま）。
		const plainHoney =
			plain.shortfall.find((entry) => entry.name === "honey")?.count ?? 0;
		const resultHoney =
			result.shortfall.find((entry) => entry.name === "honey")?.count ?? 0;
		expect(resultHoney).toBeCloseTo(
			plainHoney - bonusOf(result, "honey"),
			4,
		);
	});

	test("おてつだいブースト：全員分の合計と、タイプの種類数で増える付与数を使う", () => {
		// チームA：炎タイプはエンテイだけ → 種類数1 → 付与数は Lv1 で 2。
		const teamA = [
			makeItem("Entei"),
			makeItem("Venusaur"),
			makeItem("Bewear"),
			makeItem("Toxicroak"),
		];
		// チームB：炎タイプが3種（エンテイ・リザードン・ブースター）
		// → 種類数3 → 付与数は Lv1 で 3。
		const teamB = [
			makeItem("Entei"),
			makeItem("Charizard"),
			makeItem("Flareon"),
			makeItem("Venusaur"),
		];
		expect(getSkillValue("Helper Boost", 1, 1)).toBe(2);
		expect(getSkillValue("Helper Boost", 1, 3)).toBe(3);

		const expectedBonus = (team: PokemonBoxItem[], species: number) => {
			const detailMaps = detailMapsOf(team);
			const sumYield = team.reduce(
				(sum, item) => sum + perHelpYield(detailMaps, item, "honey"),
				0,
			);
			const enteiStats = getMemberSkillStats(team[0]!, helpParameter, 0);
			return (
				enteiStats.skillCount *
				getSkillValue("Helper Boost", 1, species) *
				sumYield
			);
		};
		const resultA = calculateBoxRecipeResult({
			items: teamA,
			recipe,
			parameter,
			helpParameter,
			mealCount: 1,
			team: teamA,
		});
		expect(bonusOf(resultA, "honey")).toBeCloseTo(expectedBonus(teamA, 1), 6);
		const resultB = calculateBoxRecipeResult({
			items: teamB,
			recipe,
			parameter,
			helpParameter,
			mealCount: 1,
			team: teamB,
		});
		expect(bonusOf(resultB, "honey")).toBeCloseTo(expectedBonus(teamB, 3), 6);
		expect(bonusOf(resultB, "honey")).toBeGreaterThan(0);
	});

	// 発動1回あたりのスキル食材期待値（detailMaps の skill 成分 ÷ 発動回数）。
	const perActivationSkill = (
		detailMaps: ReturnType<typeof detailMapsOf>,
		item: PokemonBoxItem,
		name: "honey" | "corn" | "oil" | "cacao",
	): number => {
		const stats = getMemberSkillStats(item, helpParameter, 0);
		return stats.skillCount > 0
			? (detailMaps.get(item.id)?.[name]?.skill ?? 0) / stats.skillCount
			: 0;
	};

	test("スキルコピー：コピー先が食材スキル1匹だけなら、その発動1回分×自分の発動回数になる", () => {
		// バリヤード（Skill Copy (Mimic)）＋フシギバナ（食材ゲットS）。
		const team = [makeItem("Mr. Mime"), makeItem("Venusaur")];
		const detailMaps = detailMapsOf(team);
		const mimeStats = getMemberSkillStats(team[0]!, helpParameter, 0);
		const expectedHoney =
			mimeStats.skillCount *
			perActivationSkill(detailMaps, team[1]!, "honey");
		expect(expectedHoney).toBeGreaterThan(0);

		const result = calculateBoxRecipeResult({
			items: team,
			recipe,
			parameter,
			helpParameter,
			mealCount: 1,
			team,
		});
		expect(bonusOf(result, "honey")).toBeCloseTo(expectedHoney, 6);
	});

	test("スキルコピー：食材スキルでないメンバーも平均の分母に入る", () => {
		// アブソル（エナジーチャージM）はコピー可能だが食材は0
		// → フシギバナの発動1回分が平均で半分になる。
		const team = [
			makeItem("Mr. Mime"),
			makeItem("Venusaur"),
			makeItem("Absol"),
		];
		const detailMaps = detailMapsOf(team);
		const mimeStats = getMemberSkillStats(team[0]!, helpParameter, 0);
		const expectedHoney =
			(mimeStats.skillCount *
				perActivationSkill(detailMaps, team[1]!, "honey")) /
			2;
		expect(expectedHoney).toBeGreaterThan(0);

		const result = calculateBoxRecipeResult({
			items: team,
			recipe,
			parameter,
			helpParameter,
			mealCount: 1,
			team,
		});
		expect(bonusOf(result, "honey")).toBeCloseTo(expectedHoney, 6);
	});

	test("スキルコピー：コピー先がスキルコピー自身なら食材0の対象として数える", () => {
		// バリヤードとメタモンは互いのコピー先になるが食材は0。
		// どちらもフシギバナの発動1回分の半分だけを得る。
		const team = [
			makeItem("Mr. Mime"),
			makeItem("Ditto"),
			makeItem("Venusaur"),
		];
		const detailMaps = detailMapsOf(team);
		const perActivation = perActivationSkill(detailMaps, team[2]!, "honey");
		const mimeStats = getMemberSkillStats(team[0]!, helpParameter, 0);
		const dittoStats = getMemberSkillStats(team[1]!, helpParameter, 0);
		const expectedHoney =
			((mimeStats.skillCount + dittoStats.skillCount) * perActivation) / 2;
		expect(expectedHoney).toBeGreaterThan(0);

		const result = calculateBoxRecipeResult({
			items: team,
			recipe,
			parameter,
			helpParameter,
			mealCount: 1,
			team,
		});
		expect(bonusOf(result, "honey")).toBeCloseTo(expectedHoney, 6);
	});

	test("スキルコピー：コピー先がいない／コピー不可だけではボーナスは付かない", () => {
		const aloneTeam = [makeItem("Ditto")];
		const alone = calculateBoxRecipeResult({
			items: aloneTeam,
			recipe,
			parameter,
			helpParameter,
			mealCount: 1,
			team: aloneTeam,
		});
		expect(alone.teamSkillBonus).toEqual([]);

		// ダークライ（あくむ）はコピー不可 → コピー先候補が0。
		const nonCopyableTeam = [makeItem("Mr. Mime"), makeItem("Darkrai")];
		const nonCopyable = calculateBoxRecipeResult({
			items: nonCopyableTeam,
			recipe,
			parameter,
			helpParameter,
			mealCount: 1,
			team: nonCopyableTeam,
		});
		expect(nonCopyable.teamSkillBonus).toEqual([]);
	});

	test("ゆびをふる（ランダム系）はボーナス対象にしない", () => {
		// ピッピ（Metronome）がいてもボーナスは付かない。
		const team = [makeItem("Clefairy"), makeItem("Venusaur")];
		const result = calculateBoxRecipeResult({
			items: team,
			recipe,
			parameter,
			helpParameter,
			mealCount: 1,
			team,
		});
		expect(result.teamSkillBonus).toEqual([]);
	});

	test("所持者がボックスにいるだけではボーナスは付かない", () => {
		const box = [...makeBox(), makeItem("Arcanine")];
		const team = box.slice(0, 4);
		const result = calculateBoxRecipeResult({
			items: box,
			recipe,
			parameter,
			helpParameter,
			mealCount: 3,
			team,
		});
		expect(result.teamSkillBonus).toEqual([]);
		// 数値も既知の4匹のまま。
		expect(result.shortfall[0]?.count).toBeCloseTo(16.889611344895286, 6);
	});

	test("対象スキルを持つポケモンがいなければボーナスは空（回帰）", () => {
		const result = calculateBoxRecipeResult({
			items: makeBox(),
			recipe,
			parameter,
			helpParameter,
			mealCount: 3,
		});
		expect(result.teamSkillBonus).toEqual([]);
		expect(result.totalDays).toBeNull();
		expect(result.hoursByPokemon).toEqual([24, 24, 24, 24]);
	});

	test("決定的：同じ入力では同じ結果になる", () => {
		const team = [...makeBox(), makeItem("Arcanine")];
		const args = {
			items: team,
			recipe,
			parameter,
			helpParameter,
			mealCount: 3 as const,
			team,
		};
		const first = calculateBoxRecipeResult(args);
		const second = calculateBoxRecipeResult(args);
		expect(second.teamSkillBonus).toEqual(first.teamSkillBonus);
		expect(second.hoursByPokemon).toEqual(first.hoursByPokemon);
		expect(second.shortfall).toEqual(first.shortfall);
		expect(second.totalDays).toEqual(first.totalDays);
	});
});

describe("countTeamHelpingBonus", () => {
	const withSubSkill = (
		pokemonName: string,
		level: number,
		slot: "lv10" | "lv50",
		skillName: string,
	) =>
		new PokemonBoxItem(
			new PokemonIv({
				pokemonName,
				level,
				skillLevel: 1,
				ingredient: "AAA",
				subSkills: new SubSkillList({
					[slot]: new SubSkill(skillName as never),
				}),
			}),
		);

	test("解放済みのおてつだいボーナスの匹数を数える", () => {
		const team = [
			withSubSkill("Venusaur", 60, "lv10", "Helping Bonus"),
			withSubSkill("Bewear", 60, "lv10", "Helping Bonus"),
			makeItem("Absol"),
		];
		expect(countTeamHelpingBonus(team)).toBe(2);
	});

	test("まだ解放されていない枠のおてつだいボーナスは数えない", () => {
		// Lv50枠は Lv30 では未解放。
		const team = [withSubSkill("Venusaur", 30, "lv50", "Helping Bonus")];
		expect(countTeamHelpingBonus(team)).toBe(0);
	});

	test("別のサブスキルは数えず、上限は4", () => {
		expect(
			countTeamHelpingBonus([
				withSubSkill("Venusaur", 60, "lv10", "Helping Speed M"),
			]),
		).toBe(0);
		const five = ["Venusaur", "Bewear", "Toxicroak", "Absol", "Pikachu"].map(
			(name) => withSubSkill(name, 60, "lv10", "Helping Bonus"),
		);
		expect(countTeamHelpingBonus(five)).toBe(4);
	});
});

describe("getIngredientSlotNames", () => {
	test("食材タイプの文字順にスロットの食材を返す", () => {
		const ivAbc = new PokemonIv({
			pokemonName: "Venusaur",
			level: 60,
			skillLevel: 1,
			ingredient: "ABC",
		});
		expect(getIngredientSlotNames(ivAbc)).toEqual([
			ivAbc.pokemon.ing1.name,
			ivAbc.pokemon.ing2.name,
			ivAbc.pokemon.ing3!.name,
		]);
		const ivAac = new PokemonIv({
			pokemonName: "Venusaur",
			level: 60,
			skillLevel: 1,
			ingredient: "AAC",
		});
		expect(getIngredientSlotNames(ivAac)).toEqual([
			ivAac.pokemon.ing1.name,
			ivAac.pokemon.ing1.name,
			ivAac.pokemon.ing3!.name,
		]);
		const ivAaa = new PokemonIv({
			pokemonName: "Venusaur",
			level: 60,
			skillLevel: 1,
			ingredient: "AAA",
		});
		expect(getIngredientSlotNames(ivAaa)).toEqual([
			ivAaa.pokemon.ing1.name,
			ivAaa.pokemon.ing1.name,
			ivAaa.pokemon.ing1.name,
		]);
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

describe("updateBoxEntry（編集）", () => {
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

	function editEntry(
		entry: BoxEntry,
		patch: Partial<{ level: number; skillLevel: number }>,
	): BoxEntry {
		return updateBoxEntry(entry, {
			...boxEntryToFormValues(entry),
			...patch,
		});
	}

	function boxResult(entries: BoxEntry[]) {
		return calculateBoxRecipeResult({
			items: entries.map((entry) => entry.item),
			recipe,
			parameter,
			helpParameter,
			mealCount: 3,
		});
	}

	test("レベルを下げると1日供給量が減り、不足が増える", () => {
		const entries = makeBox().map((item) => ({ item, enabled: true }));
		const before = boxResult(entries);
		// 時間モデルでは、このボックスは3食分を24時間で集め切れない。
		expect(before.totalDays).toBeNull();
		const shortfallSum = (r: typeof before) =>
			r.shortfall.reduce((sum, entry) => sum + entry.count, 0);
		expect(shortfallSum(before)).toBeCloseTo(33.27957450919883, 6);

		// フシギバナ（ハニー担当）を Lv60 → Lv30 にする。
		const edited = editEntry(entries[0]!, { level: 30 });
		expect(edited.item.iv.level).toBe(30);
		expect(edited.item.iv.pokemonName).toBe("Venusaur");
		const honeyBefore = getDailyIngredientDetailMap(entries[0]!.item, {
			parameter: helpParameter,
		})["honey"]?.total;
		const honeyAfter = getDailyIngredientDetailMap(edited.item, {
			parameter: helpParameter,
		})["honey"]?.total;
		expect(honeyAfter).toBeLessThan(honeyBefore ?? 0);

		const after = boxResult([
			edited,
			entries[1]!,
			entries[2]!,
			entries[3]!,
		]);
		expect(after.totalDays).toBeNull();
		expect(shortfallSum(after)).toBeGreaterThan(shortfallSum(before));
	});

	test("スキルレベルを上げると供給量が増え、不足が減る", () => {
		// フシギバナのメインスキルは「食材ゲットS」で、スキルレベルが
		// 上がると発動で得られる食材が増える。食材ゲットSの最大
		// スキルレベルは 7（上流がスキルごとにクランプする）。
		const entries = makeBox().map((item) => ({ item, enabled: true }));
		const before = boxResult(entries);
		const shortfallSum = (r: typeof before) =>
			r.shortfall.reduce((sum, entry) => sum + entry.count, 0);
		const edited = editEntry(entries[0]!, { skillLevel: 7 });
		expect(edited.item.iv.skillLevel).toBe(7);
		const honeyBefore = getDailyIngredientDetailMap(entries[0]!.item, {
			parameter: helpParameter,
		})["honey"]?.total;
		const honeyAfter = getDailyIngredientDetailMap(edited.item, {
			parameter: helpParameter,
		})["honey"]?.total;
		expect(honeyAfter).toBeGreaterThan(honeyBefore ?? 0);
		const after = boxResult([
			edited,
			entries[1]!,
			entries[2]!,
			entries[3]!,
		]);
		expect(shortfallSum(after)).toBeLessThan(shortfallSum(before));
	});

	test("編集は保存キーで往復し、候補フラグ・属性・IDを引き継ぐ", () => {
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
		const original = createBoxEntry(
			new PokemonIv({
				pokemonName: "Venusaur",
				level: 60,
				skillLevel: 1,
				ingredient: "AAA",
				nature: new Nature("Adamant"),
				subSkills: new SubSkillList({
					lv10: new SubSkill("Helping Bonus"),
				}),
			}),
			"はなこ",
		);
		// お気に入り属性つき・候補OFFの項目にする。
		const withAttributes: BoxEntry = {
			item: new PokemonBoxItem(
				original.item.iv,
				original.item.nickname,
				"f3",
				original.item.id,
			),
			enabled: false,
		};
		const baseValues = boxEntryToFormValues(withAttributes);
		const edited = updateBoxEntry(withAttributes, {
			...baseValues,
			level: 30,
			skillLevel: 5,
			ingredient: "AAB",
			nature: "Modest",
			subSkills: { ...baseValues.subSkills, 25: "Berry Finding S" },
		});
		expect(edited.enabled).toBe(false);
		expect(edited.item.id).toBe(withAttributes.item.id);
		expect(edited.item.attributes).toBe("f3");
		expect(edited.item.nickname).toBe("はなこ");
		expect(edited.item.iv.level).toBe(30);
		expect(edited.item.iv.skillLevel).toBe(5);
		expect(edited.item.iv.ingredient).toBe("AAB");
		expect(edited.item.iv.nature.name).toBe("Modest");
		expect(edited.item.iv.subSkills.toProps().lv25?.name).toBe(
			"Berry Finding S",
		);
		// Lv10 のサブスキルは編集で触っていないので残る。
		expect(edited.item.iv.subSkills.toProps().lv10?.name).toBe(
			"Helping Bonus",
		);

		saveBoxEntries([edited]);
		const loaded = loadBoxEntries();
		expect(loaded).toHaveLength(1);
		expect(loaded[0]?.item.serialize()).toBe(edited.item.serialize());
		expect(loaded[0]?.enabled).toBe(false);
		expect(loaded[0]?.item.iv.level).toBe(30);
		expect(loaded[0]?.item.iv.skillLevel).toBe(5);
		expect(loaded[0]?.item.iv.ingredient).toBe("AAB");
		expect(loaded[0]?.item.iv.nature.name).toBe("Modest");
	});

	test("編集でシリアライズ文字列は変わる（手動チーム参照は別途移行が必要）", () => {
		const entry = createBoxEntry(
			new PokemonIv({ pokemonName: "Venusaur", level: 60, skillLevel: 1, ingredient: "AAA" }),
		);
		const edited = updateBoxEntry(entry, {
			...boxEntryToFormValues(entry),
			level: 30,
		});
		expect(edited.item.serialize()).not.toBe(entry.item.serialize());
	});
});

describe("migrateManualTeams（編集時の手動チーム移行）", () => {
	test("編集した項目の参照を新しいシリアライズ文字列に書き換える", () => {
		const entries = makeBox().map((item) => ({ item, enabled: true }));
		const teams: ManualTeams = {
			みつあつめチョコワッフル: [
				entries[0]!.item.serialize(),
				entries[3]!.item.serialize(),
				null,
				null,
				null,
			],
		};
		// フシギバナを Lv60 → Lv30 に編集する。
		const edited = updateBoxEntry(entries[0]!, {
			...boxEntryToFormValues(entries[0]!),
			level: 30,
		});
		const nextEntries = [edited, entries[1]!, entries[2]!, entries[3]!];
		const migrated = migrateManualTeams(teams, entries, nextEntries);
		expect(migrated["みつあつめチョコワッフル"]).toEqual([
			edited.item.serialize(),
			entries[3]!.item.serialize(),
			null,
			null,
			null,
		]);
		// 移行後の参照で手動チームが解決し、編集後の項目が入る。
		const resolved = resolveManualTeam(
			migrated["みつあつめチョコワッフル"],
			nextEntries.map((entry) => entry.item),
		);
		expect(resolved.isManual).toBe(true);
		expect(resolved.team.map((item) => item.iv.pokemonName)).toEqual([
			"Venusaur",
			"Absol",
		]);
		expect(resolved.team[0]?.iv.level).toBe(30);
	});

	test("何も変わらなければ・件数が変われば同じオブジェクトを返す", () => {
		const entries = makeBox().map((item) => ({ item, enabled: true }));
		const teams: ManualTeams = {
			みつあつめチョコワッフル: [
				entries[0]!.item.serialize(),
				null,
				null,
				null,
				null,
			],
		};
		// 編集なし（同じ項目のまま）。
		expect(migrateManualTeams(teams, entries, entries)).toBe(teams);
		// 削除（件数が変わる）では移行しない。
		expect(
			migrateManualTeams(teams, entries, entries.slice(1)),
		).toBe(teams);
		// 手動チームにない項目だけの編集でも変わらない。
		const edited = updateBoxEntry(entries[1]!, {
			...boxEntryToFormValues(entries[1]!),
			level: 30,
		});
		const nextEntries = [entries[0]!, edited, entries[2]!, entries[3]!];
		expect(migrateManualTeams(teams, entries, nextEntries)).toBe(teams);
	});
});

describe("ingredient enabled（集める／持ち越し）", () => {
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

	test("保存と読み込みで ON/OFF が往復し、壊れたデータは空になる", () => {
		const enabled: RecipeIngredientEnabled = {
			みつあつめチョコワッフル: { honey: false },
		};
		saveIngredientEnabled(enabled);
		expect(loadIngredientEnabled()).toEqual(enabled);
		globalThis.localStorage.setItem(
			POKEDAY_INGREDIENT_ENABLED_STORAGE_KEY,
			"not json",
		);
		expect(loadIngredientEnabled()).toEqual({});
	});

	test("setIngredientEnabled は OFF を記録し、全 ON に戻るとキーを消す", () => {
		const off = setIngredientEnabled(
			{},
			"みつあつめチョコワッフル",
			"honey",
			false,
		);
		expect(off).toEqual({
			みつあつめチョコワッフル: { honey: false },
		});
		const backOn = setIngredientEnabled(
			off,
			"みつあつめチョコワッフル",
			"honey",
			true,
		);
		expect(backOn).toEqual({});
	});

	test("OFF の食材はボックスの計算からも外れ、不足が減る", () => {
		const items = makeBox();
		const recipe = recipeByName("みつあつめチョコワッフル");
		const parameter = createStrengthParameter({
			recipeLevel: 30,
			recipeBonus: 25,
			fieldBonus: 0,
			isEnergyAlwaysFull: true,
			sleepScore: 100,
		});
		const helpParameter = createPokedayHelpParameterWith({
			helpBonusCount: 0,
		});
		const shortfallSum = (r: ReturnType<typeof calculateBoxRecipeResult>) =>
			r.shortfall.reduce((sum, entry) => sum + entry.count, 0);
		const allOn = calculateBoxRecipeResult({
			items,
			recipe,
			parameter,
			helpParameter,
			mealCount: 3,
		});
		const honeyOff = calculateBoxRecipeResult({
			items,
			recipe: {
				...recipe,
				ingredients: recipe.ingredients.filter(
					(i) => i.name !== "honey",
				),
			},
			parameter,
			helpParameter,
			mealCount: 3,
		});
		// どちらの場合も3食分は24時間で集め切れないが、ハチミツを
		// 持ち越しにすると、その分だけ不足が減る。
		expect(allOn.totalDays).toBeNull();
		expect(honeyOff.totalDays).toBeNull();
		expect(honeyOff.shortfall.map((entry) => entry.name)).toEqual([
			"corn",
			"oil",
			"cacao",
		]);
		expect(shortfallSum(honeyOff)).toBeLessThan(shortfallSum(allOn));
		expect(shortfallSum(honeyOff)).toBeCloseTo(16.389963164303545, 6);
	});
});

describe("お気に入り★", () => {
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

	test("トグルで★が付き、候補フラグと ID を引き継ぐ", () => {
		const entry: BoxEntry = { item: makeItem("Venusaur"), enabled: false };
		expect(isFavoriteEntry(entry)).toBe(false);
		const starred = toggleFavoriteEntry(entry);
		expect(isFavoriteEntry(starred)).toBe(true);
		expect(starred.enabled).toBe(false);
		expect(starred.item.id).toBe(entry.item.id);
		expect(isFavoriteEntry(toggleFavoriteEntry(starred))).toBe(false);
	});

	test("★は PokedayBox の保存を往復する（上流の属性 f1 で残る）", () => {
		const entries = makeBox().map((item, index) => ({
			item,
			enabled: true,
		}));
		const starred = toggleFavoriteEntry(entries[0]!);
		saveBoxEntries([starred, ...entries.slice(1)]);
		const loaded = loadBoxEntries();
		expect(loaded).toHaveLength(4);
		expect(isFavoriteEntry(loaded[0]!)).toBe(true);
		expect(isFavoriteEntry(loaded[1]!)).toBe(false);
		expect(loaded[0]?.item.serialize()).toBe(starred.item.serialize());
	});

	test("編集しても★は残る（属性を引き継ぐ）", () => {
		const entry = toggleFavoriteEntry({
			item: makeItem("Venusaur"),
			enabled: true,
		});
		const edited = updateBoxEntry(entry, {
			...boxEntryToFormValues(entry),
			level: 30,
		});
		expect(isFavoriteEntry(edited)).toBe(true);
	});
});

describe("性格無効化ミント", () => {
	const baseValues = {
		pokemonName: "Venusaur",
		level: 60,
		skillLevel: 1,
		ingredient: "AAA",
		subSkills: {},
		nickname: "",
	};

	test("ミント ON で作ると nature.mint が立ち、保存形式を往復する", () => {
		const iv = buildBoxEntryIv({
			...baseValues,
			nature: "Adamant",
			neutralizingMint: true,
		});
		expect(iv.nature.mint).toBe(true);
		const item = new PokemonBoxItem(iv);
		const restored = parseBoxImportText(
			JSON.stringify([item.serialize()]),
		);
		expect(restored.entries).toHaveLength(1);
		expect(restored.entries[0]?.item.iv.nature.mint).toBe(true);
		const values = boxEntryToFormValues(restored.entries[0]!);
		expect(values.neutralizingMint).toBe(true);
	});

	test("中立性格ではミントは使えない（上流が OFF にする）", () => {
		const iv = buildBoxEntryIv({
			...baseValues,
			nature: "Hardy",
			neutralizingMint: true,
		});
		expect(iv.nature.mint).toBe(false);
	});

	test("ミントを使うと性格補正が消え、無補正（Hardy）と同じ供給量になる", () => {
		const minted = new PokemonBoxItem(
			buildBoxEntryIv({
				...baseValues,
				nature: "Adamant",
				neutralizingMint: true,
			}),
		);
		const plain = new PokemonBoxItem(
			buildBoxEntryIv({
				...baseValues,
				nature: "Adamant",
				neutralizingMint: false,
			}),
		);
		const neutral = new PokemonBoxItem(
			buildBoxEntryIv({
				...baseValues,
				nature: "Hardy",
				neutralizingMint: false,
			}),
		);
		const mintedMap = getDailyIngredientDetailMap(minted);
		const plainMap = getDailyIngredientDetailMap(plain);
		const neutralMap = getDailyIngredientDetailMap(neutral);
		// Adamant は素のままだと Hardy と供給量が違う（補正が効いている）。
		expect(plainMap.honey?.total ?? 0).not.toBeCloseTo(
			neutralMap.honey?.total ?? 0,
			6,
		);
		// ミントで補正が消え、Hardy と一致する。
		expect(mintedMap.honey?.total ?? 0).toBeCloseTo(
			neutralMap.honey?.total ?? 0,
			6,
		);
	});
});

describe("selectRecipeTeam のカバレッジ（食材の種類）", () => {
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

	/** 供給量マップを任意の値で偽装する（実データに依存しない検証用）。 */
	function fakeDetailMaps(
		items: PokemonBoxItem[],
		totalsByIndex: Partial<Record<string, number>>[],
	) {
		return new Map(
			items.map((item, index) => {
				const detail: Record<
					string,
					{ base: number; skill: number; total: number }
				> = {};
				for (const [name, total] of Object.entries(totalsByIndex[index] ?? {})) {
					if (total !== undefined) {
						detail[name] = { base: total, skill: 0, total };
					}
				}
				return [item.id, detail] as const;
			}),
		);
	}

	/**
	 * 起きている時間帯ぶんの偽装マップ。合計に 15.5/24 を掛けて作る
	 * （時間帯ごとのレートが均一になる分け方）。
	 */
	function fakeAwakeDetailMaps(
		items: PokemonBoxItem[],
		totalsByIndex: Partial<Record<string, number>>[],
	) {
		return new Map(
			items.map((item, index) => {
				const detail: Record<
					string,
					{ base: number; skill: number; total: number }
				> = {};
				for (const [name, total] of Object.entries(totalsByIndex[index] ?? {})) {
					if (total !== undefined) {
						const awake = (total * 15.5) / 24;
						detail[name] = { base: awake, skill: 0, total: awake };
					}
				}
				return [item.id, detail] as const;
			}),
		);
	}

	test("供給量上位だけでは欠ける食材を、少量でも持って来るポケモンで補う", () => {
		// 上位5匹はハニー・コーン・オイルしか持って来ず、カカオが欠ける。
		// 6匹目だけがカカオを持って来る（供給量の合計は一番少ない）。
		const items = [
			"Venusaur",
			"Charizard",
			"Blastoise",
			"Gengar",
			"Pikachu",
			"Dragonite",
		].map((name) => makeItem(name));
		const totals = [
			{ honey: 50, corn: 50, oil: 50 },
			{ honey: 45, corn: 45, oil: 45 },
			{ honey: 40, corn: 40, oil: 40 },
			{ honey: 35, corn: 35, oil: 35 },
			{ honey: 30, corn: 30, oil: 30 },
			{ cacao: 25 },
		];
		const detailMaps = fakeDetailMaps(items, totals);
		const awakeDetailMaps = fakeAwakeDetailMaps(items, totals);

		// 旧方式（供給量の合計が多い上位5匹）ではカカオを誰も持って
		// 来られないため、LP は計算不能になる。
		const requirements = recipe.ingredients.map(
			(ingredient) => ingredient.count * 3,
		);
		const oldRates = items.slice(0, 5).map((item) =>
			recipe.ingredients.map(
				(ingredient) =>
					detailMaps.get(item.id)?.[ingredient.name]?.total ?? 0,
			),
		);
		expect(calculateMinimumWorkDaysDetail(requirements, oldRates)).toBeNull();

		// 新方式ではカカオ担当が入り、全食材をまかなえる。
		const team = selectRecipeTeam(items, recipe, detailMaps);
		expect(team).toHaveLength(5);
		expect(team.map((item) => item.iv.pokemonName)).toContain("Dragonite");
		for (const ingredient of recipe.ingredients) {
			expect(
				team.some(
					(item) =>
						(detailMaps.get(item.id)?.[ingredient.name]?.total ?? 0) > 0,
				),
			).toBe(true);
		}
		// 決定的であること（同じ入力では同じ顔ぶれ・同じ並び）。
		expect(
			selectRecipeTeam(items, recipe, detailMaps).map((item) =>
				item.serialize(),
			),
		).toEqual(team.map((item) => item.serialize()));

		// 1食分なら24時間に収まる：カカオ担当は 21個 ÷ 25個/日 で
		// 20.16時間、他の担当は先頭の1匹が 18.24時間で、残りは0時間。
		const oneMeal = calculateBoxRecipeResult({
			items,
			recipe,
			parameter,
			helpParameter,
			mealCount: 1,
			detailMaps,
			awakeDetailMaps,
		});
		expect(oneMeal.team.map((item) => item.iv.pokemonName)).toContain(
			"Dragonite",
		);
		expect(oneMeal.shortfall).toEqual([]);
		expect(oneMeal.totalDays).toBeCloseTo(1.6, 9);
		const dragoniteIndex = oneMeal.team.findIndex(
			(item) => item.iv.pokemonName === "Dragonite",
		);
		expect(oneMeal.hoursByPokemon[dragoniteIndex]).toBeCloseTo(20.16, 9);

		// 3食分ではカカオ担当が24時間でも届かない（63個 ÷ 25個/日）。
		// 他の食材は残りのメンバーが肩代わりして集め切るため、
		// 不足はカカオ 38個（63 − 25）だけになる。
		const threeMeals = calculateBoxRecipeResult({
			items,
			recipe,
			parameter,
			helpParameter,
			mealCount: 3,
			detailMaps,
			awakeDetailMaps,
		});
		expect(threeMeals.totalDays).toBeNull();
		expect(threeMeals.energyPerDay).toBeNull();
		expect(threeMeals.shortfall).toHaveLength(1);
		expect(threeMeals.shortfall[0]?.name).toBe("cacao");
		expect(threeMeals.shortfall[0]?.count).toBeCloseTo(38, 6);
	});

	test("全食材をまかなえないボックスでは、まかなえる食材の数を最大化する", () => {
		// カカオを持って来るポケモンがボックスにいない。
		const items = ["Venusaur", "Charizard", "Blastoise", "Gengar", "Pikachu", "Dragonite"].map(
			(name) => makeItem(name),
		);
		const totals = [
			{ honey: 50 },
			{ corn: 50 },
			{ oil: 50 },
			{ honey: 40, corn: 40 },
			{ honey: 30, oil: 30 },
			{ corn: 20, oil: 20 },
		];
		const detailMaps = fakeDetailMaps(items, totals);
		const awakeDetailMaps = fakeAwakeDetailMaps(items, totals);
		const team = selectRecipeTeam(items, recipe, detailMaps);
		expect(team).toHaveLength(5);
		// ハニー・コーン・オイルの3種はまかなえている（カカオは不可能）。
		const covered = recipe.ingredients.filter((ingredient) =>
			team.some(
				(item) =>
					(detailMaps.get(item.id)?.[ingredient.name]?.total ?? 0) > 0,
			),
		);
		expect(covered.map((ingredient) => ingredient.name)).toEqual([
			"honey",
			"corn",
			"oil",
		]);
		// 計算不能なものは正直に null のまま（数値をごまかさない）。
		const result = calculateBoxRecipeResult({
			items,
			recipe,
			parameter,
			helpParameter,
			mealCount: 3,
			detailMaps,
			awakeDetailMaps,
		});
		expect(result.totalDays).toBeNull();
		expect(result.energyPerDay).toBeNull();
		// 不足はカカオの必要数そのまま（63個）と、選ばれた5匹では
		// あと4個届かないオイル。
		expect(result.shortfall).toEqual([
			{ name: "oil", count: 4 },
			{ name: "cacao", count: 63 },
		]);
	});
});

describe("自動編成スナップショット", () => {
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

	function makeAutoTeams(items: PokemonBoxItem[]): AutoTeams {
		return {
			みつあつめチョコワッフル: {
				members: items.map((item) => item.serialize()),
				ingredients: ["honey", "corn", "oil", "cacao"],
			},
		};
	}

	test("保存と読み込みでメンバーと食材が往復し、壊れたデータは空になる", () => {
		const teams = makeAutoTeams(makeBox());
		saveAutoTeams(teams);
		expect(loadAutoTeams()).toEqual(teams);
		expect(
			globalThis.localStorage.getItem(POKEDAY_AUTO_TEAMS_STORAGE_KEY),
		).toContain("みつあつめチョコワッフル");
		globalThis.localStorage.setItem(
			POKEDAY_AUTO_TEAMS_STORAGE_KEY,
			"not json",
		);
		expect(loadAutoTeams()).toEqual({});
		globalThis.localStorage.setItem(
			POKEDAY_AUTO_TEAMS_STORAGE_KEY,
			JSON.stringify({ みつあつめチョコワッフル: { members: "x" } }),
		);
		expect(loadAutoTeams()).toEqual({});
	});

	test("resolveAutoTeam は順序を保ち、ボックスにないメンバーだけを落とす", () => {
		const items = makeBox();
		const snapshot = makeAutoTeams(items)["みつあつめチョコワッフル"]!;
		expect(
			resolveAutoTeam(snapshot, items).map((item) => item.iv.pokemonName),
		).toEqual(["Venusaur", "Bewear", "Toxicroak", "Absol"]);
		// アブソルがボックスから消えたら、その1匹だけが落ちる。
		const withoutAbsol = items.filter(
			(item) => item.iv.pokemonName !== "Absol",
		);
		expect(
			resolveAutoTeam(snapshot, withoutAbsol).map(
				(item) => item.iv.pokemonName,
			),
		).toEqual(["Venusaur", "Bewear", "Toxicroak"]);
		expect(resolveAutoTeam(undefined, items)).toEqual([]);
	});

	test("pruneAutoTeams は消えたメンバーを落とし、スナップショット自体は残す", () => {
		const entries: BoxEntry[] = makeBox().map((item) => ({
			item,
			enabled: true,
		}));
		const teams = makeAutoTeams(entries.map((entry) => entry.item));
		const remaining = entries.slice(0, 3);
		const pruned = pruneAutoTeams(teams, remaining);
		expect(
			pruned["みつあつめチョコワッフル"]?.members,
		).toEqual(remaining.map((entry) => entry.item.serialize()));
		expect(
			pruned["みつあつめチョコワッフル"]?.ingredients,
		).toEqual(["honey", "corn", "oil", "cacao"]);
		// 全員消えてもスナップショット（食材の顔ぶれ）は残る。
		const emptied = pruneAutoTeams(teams, []);
		expect(emptied["みつあつめチョコワッフル"]?.members).toEqual([]);
		expect(emptied["みつあつめチョコワッフル"]?.ingredients).toEqual([
			"honey",
			"corn",
			"oil",
			"cacao",
		]);
		// 何も変わらなければ同じオブジェクトを返す。
		expect(pruneAutoTeams(teams, entries)).toBe(teams);
	});

	test("migrateAutoTeams は編集したメンバーの参照を書き換える", () => {
		const entries: BoxEntry[] = makeBox().map((item) => ({
			item,
			enabled: true,
		}));
		const teams = makeAutoTeams(entries.map((entry) => entry.item));
		const edited = updateBoxEntry(entries[0]!, {
			...boxEntryToFormValues(entries[0]!),
			level: 30,
		});
		const nextEntries = [edited, entries[1]!, entries[2]!, entries[3]!];
		const migrated = migrateAutoTeams(teams, entries, nextEntries);
		expect(migrated["みつあつめチョコワッフル"]?.members[0]).toBe(
			edited.item.serialize(),
		);
		// 移行後の参照で解決すると、編集後のフシギバナがチームに残る。
		const resolved = resolveAutoTeam(
			migrated["みつあつめチョコワッフル"],
			nextEntries.map((entry) => entry.item),
		);
		expect(resolved.map((item) => item.iv.pokemonName)).toEqual([
			"Venusaur",
			"Bewear",
			"Toxicroak",
			"Absol",
		]);
		expect(resolved[0]?.iv.level).toBe(30);
		// 件数が変わる変更（削除）では移行しない。
		expect(migrateAutoTeams(teams, entries, entries.slice(1))).toBe(teams);
	});
});
