import { beforeEach, describe, expect, test, vi } from "vitest";
import {
	berryJuiceRate,
	calculateBerryBurstStrength,
	createStrengthParameter,
	Energy,
	getEventBonus,
	getSkillValue,
	ingredientStrength,
	Nature,
	PokemonBoxItem,
	PokemonIv,
	PokemonStrength,
	SubSkill,
	SubSkillList,
	type IngredientName,
	upstreamEvents,
} from "./upstream";
import {
	buildBerryBurstTeamParameter,
	calculateMinimumWorkDaysDetail,
	createPokedayHelpParameter,
	createPokedayHelpParameterFromSettings,
	createPokedayHelpParameterWith,
	getAwakeAsleepWindow,
	getBerryBurstBreakdown,
	getBerryDisplayInfo,
	getBerryUnitPrice,
	getDailyIngredientAwakeDetailMap,
	getDailyIngredientDetailMap,
	getDailyIngredientDetailMapWithStrengthParameter,
	getMemberAwakeEnergy,
	getMemberAwakeSkillCount,
	getMemberScenarioData,
	getMemberSkillStats,
	getRecipeFinalEnergy,
	getSneakySnackingEnergy,
	referenceSkillEnergy,
} from "./Pokeday";
import {
	BOX_SORT_STORAGE_KEY,
	MIN_ROW_EFFICIENCY_HOURS,
	POKEDAY_AUTO_TEAMS_STORAGE_KEY,
	POKEDAY_CHANCE_TEAMS_STORAGE_KEY,
	POKEDAY_FILLER_TEAMS_STORAGE_KEY,
	POKEDAY_NIGHT_TEAM_STORAGE_KEY,
	POKEDAY_INGREDIENT_ENABLED_STORAGE_KEY,
	POKEDAY_POT_TEAMS_STORAGE_KEY,
	POKEDAY_VIGOR_TEAMS_STORAGE_KEY,
	adjustFillerCrewBerryBurst,
	applySurplusWorkCredit,
	boxEntryToFormValues,
	buildBoxEntryIv,
	calculateBoxRecipeResult,
	calculateChanceCrewResult,
	calculateCombinedTables,
	calculateFillerCrewResult,
	calculateNightChanceSources,
	calculateNightCrewResult,
	calculatePotCrewResult,
	calculatePotVigorPair,
	calculateSupportCrews,
	calculateTeamSkillBonus,
	calculateVigorMaintenanceResult,
	calculateVigorRequiredRecovery,
	clampChanceTargetActivations,
	countTeamHelpingBonus,
	createBoxEntry,
	duplicateBoxEntry,
	fillerHelpingBonusExpectedCount,
	getChanceCrewAmount,
	getIngredientSlotNames,
	getPotExpansionAmount,
	getTastyChanceAmount,
	getVigorRecoveryAmount,
	isChanceCrewCandidate,
	isFavoriteEntry,
	isPotCrewCandidate,
	isVigorCrewCandidate,
	loadAutoTeams,
	loadBoxEntries,
	loadBoxSort,
	loadChanceTeams,
	loadFillerTeams,
	loadIngredientEnabled,
	loadManualTeams,
	loadNightTeam,
	loadPotTeams,
	loadVigorTeams,
	migrateAutoTeams,
	migrateChanceTeams,
	migrateFillerTeams,
	migrateManualTeams,
	migrateNightTeam,
	migratePotTeams,
	migrateVigorTeams,
	exportBoxEntriesText,
	parseBoxImportText,
	prepareAutoCrewCandidates,
	pruneAutoTeams,
	pruneChanceTeams,
	pruneFillerTeams,
	pruneManualTeams,
	pruneNightTeam,
	prunePotTeams,
	pruneVigorTeams,
	resolveAutoTeam,
	resolveChanceTeam,
	resolveFillerCrew,
	resolveFillerTeam,
	resolveManualTeam,
	resolveNightTeam,
	resolvePotTeam,
	resolveVigorTeam,
	rowEfficiencyBonus,
	saveAutoTeams,
	saveBoxEntries,
	saveBoxSort,
	saveChanceTeams,
	saveFillerTeams,
	saveIngredientEnabled,
	saveManualTeams,
	saveNightTeam,
	savePotTeams,
	saveVigorTeams,
	selectRecipeCrews,
	selectRecipeTeam,
	serializeBoxEntries,
	setIngredientEnabled,
	sortBoxEntries,
	toggleFavoriteEntry,
	updateBoxEntry,
	type AutoTeams,
	type BoxEntry,
	type ChanceTeams,
	type FillerTeams,
	type MainTeamChanceSource,
	type ManualTeams,
	type NightTeam,
	type PotTeams,
	type RecipeIngredientEnabled,
	type VigorTeams,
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

describe("exportBoxEntriesText", () => {
	test("PstPokeBox 形式（文字列の JSON 配列）で出力し、取り込みで往復できる", () => {
		const entries: BoxEntry[] = [
			{ item: makeItem("Venusaur"), enabled: true },
			{
				item: new PokemonBoxItem(
					new PokemonIv({
						pokemonName: "Blissey",
						level: 50,
						skillLevel: 2,
						ingredient: "AAA",
					}),
					"たまご係",
				),
				// 候補フラグは形式に無いため引き継がれない（取り込み後は
				// 全員候補になる）。項目自体は一致すること。
				enabled: false,
			},
			{ item: makeItem("Absol", 70), enabled: true },
		];
		const text = exportBoxEntriesText(entries);
		// 上流 PstPokeBox と同じ「シリアライズ文字列の JSON 配列」。
		const parsed: unknown = JSON.parse(text);
		expect(Array.isArray(parsed)).toBe(true);
		expect(
			(parsed as unknown[]).every((value) => typeof value === "string"),
		).toBe(true);
		// 空のボックスへ取り込み直すと項目が一致する。
		const result = parseBoxImportText(text);
		expect(result.error).toBeUndefined();
		expect(result.skipped).toBe(0);
		expect(result.entries).toHaveLength(entries.length);
		expect(result.entries.map((entry) => entry.item.serialize())).toEqual(
			entries.map((entry) => entry.item.serialize()),
		);
		expect(result.entries[1]?.item.nickname).toBe("たまご係");
		expect(result.entries.every((entry) => entry.enabled)).toBe(true);
	});

	test("空のボックスは空配列になる", () => {
		expect(exportBoxEntriesText([])).toBe("[]");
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
		// 時間モデル（2026-12-05〜）：まず1匹24時間の上限で解く。
		// このボックスでは LP の割り当てが全員1日を超える
		// （後述の配線チェック参照）ため24時間では集め切れない。
		// 2026-12-11 の改訂で、集め切れない場合は上限なし
		// （24時間を超えて働き続ける前提）で解き直し、合計
		// 稼働日数・効率も常に出すようになった。
		expect(result.exceedsDayLimit).toBe(true);
		expect(result.totalDays).toBeCloseTo(4.410023285284808, 9);
		// 効率は1食分（1.4700077617616014日・27910.736981981892）と
		// 同じになる（必要数も日数も食数に比例するため）。
		expect(result.energyPerDay).toBeCloseTo(27910.7369819819, 6);
		expect(result.hoursByPokemon[0]).toBeCloseTo(28.17412264425304, 6);
		expect(result.hoursByPokemon[1]).toBeCloseTo(24.060334599874707, 6);
		expect(result.hoursByPokemon[2]).toBeCloseTo(29.216120585562113, 6);
		expect(result.hoursByPokemon[3]).toBeCloseTo(24.389981017145537, 6);
		expect(result.workDaysByPokemon[0]).toBeCloseTo(1.1739217768438766, 9);
		expect(result.workDaysByPokemon[2]).toBeCloseTo(1.2173383577317547, 9);
		// 不足は「24時間時点」の補助情報として残る
		// （＝必要数 − 全員が24時間で集める量）。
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
		// メンバーごとの不足は上限なしの解のものになるため、
		// 解き切れる今回は全員ぶん空になる。
		expect(result.memberShortfall).toEqual([[], [], [], []]);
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
		// 24時間の上限では集め切れないため、上限なしで解き直した
		// 合計稼働日数が出る（このフィクスチャでは LP の日数と
		// 一致する。時間帯ごとのレートが比例関係にあるため）。
		expect(result.exceedsDayLimit).toBe(true);
		expect(result.totalDays).toBeCloseTo(4.410023285284808, 9);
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
		// LP の割り当ては全てフシギバナに行く（上限ありの解では
		// 再配分でアブソルもカカオ担当として24時間働く）。それでも
		// コーン・オイルはほぼ集まらない（フシギバナのわずかな
		// 分だけ）。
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
		// 24時間では集め切れないため、上限なしで解き直した
		// 合計稼働日数・効率が出る。結果の稼働時間は上限なしの
		// 解のもの（合計日数を最小化する割り当てなので、
		// アブソルは0時間になる）。
		expect(result.exceedsDayLimit).toBe(true);
		expect(result.totalDays).toBeCloseTo(139.43016120835193, 9);
		expect(result.energyPerDay).toBeCloseTo(882.7860409346426, 6);
		expect(result.hoursByPokemon[0]).toBeCloseTo(3346.3238690004464, 4);
		expect(result.hoursByPokemon[1]).toBe(0);
		// 不足は24時間時点の補助情報（従来どおり）。
		expect(result.shortfall.map((entry) => entry.name)).toEqual([
			"honey",
			"corn",
			"oil",
			"cacao",
		]);
		expect(result.shortfall[1]?.count).toBeCloseTo(83.39754785283165, 6);
		expect(result.shortfall[3]?.count).toBeCloseTo(1.100803166256462, 6);
		// メンバーごとの不足は上限なしの解のもの（解き切れる
		// ため全員ぶん空）。
		expect(result.memberShortfall).toEqual([[], []]);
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
		// おてボ2匹分で不足はハチミツとオイルまで減る。
		// 従来方式（2人分が全時間効く前提）ではオイル約7.27個だけ
		// だったが、キテルグマが約20.5時間で抜けるため、それ以降の
		// 時間帯はボーナスが1人分に減り、不足は少し増える
		// （在籍時間の重なりモデル）。
		expect(shortfallSum(plain)).toBeCloseTo(33.27957450919883, 6);
		expect(result.shortfall.map((entry) => entry.name)).toEqual([
			"honey",
			"oil",
		]);
		expect(result.shortfall[0]?.count).toBeCloseTo(6.652130207204891, 6);
		expect(result.shortfall[1]?.count).toBeCloseTo(7.698876989116371, 6);
		expect(shortfallSum(result)).toBeLessThan(shortfallSum(plain));
		expect(hoursSum(result)).toBeLessThan(hoursSum(plain));
	});
});

describe("calculateBoxRecipeResult（おてつだいボーナスの在籍時間の重なり）", () => {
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
	const shortfallSum = (r: ReturnType<typeof calculateBoxRecipeResult>) =>
		r.shortfall.reduce((sum, entry) => sum + entry.count, 0);

	test("所持者が最後まで働く編成では従来方式（全時間フル人数）と一致する", () => {
		// 所持者のフシギバナが他のメンバーよりはるかに長く
		// 働き続けるため、他のメンバーの稼働区間ではボーナス
		// 人数は全区間で1のままになり、重なりモデルの数字は
		// 従来方式と一致する。
		const team = [
			withBonus("Venusaur"),
			makeItem("Bewear"),
			makeItem("Toxicroak"),
		];
		const result = calculateBoxRecipeResult({
			items: team,
			recipe,
			parameter,
			helpParameter,
			mealCount: 3,
			team,
		});
		expect(result.helpBonusCount).toBe(1);
		// 24時間では集め切れず、上限なしで解き直される
		// （フシギバナが突出して長く働く編成）。
		expect(result.exceedsDayLimit).toBe(true);
		expect(result.hoursByPokemon[0]).toBeCloseTo(2384.255756662815, 6);
		expect(result.hoursByPokemon[0]).toBeGreaterThan(
			result.hoursByPokemon[1] ?? 0,
		);
		expect(result.hoursByPokemon[0]).toBeGreaterThan(
			result.hoursByPokemon[2] ?? 0,
		);
		// 上限ありの解（24時間時点の不足）は従来方式の値と
		// 一致する（重なりが効かずフル人数のまま計算される）。
		expect(shortfallSum(result)).toBeCloseTo(85.48702307720584, 6);
		// 参考エナジーは上限なしの稼働時間で按分されるため、
		// 従来（全員24時間前提の 24254.96…）より大きくなる。
		expect(result.totalEnergy).toBeCloseTo(774181.0057515219, 4);
	});

	test("0時間しか働かない所持者のボーナスは消える", () => {
		// ゲンガー（所持者）は担当が割り当たらず0時間しか働かない。
		// 従来方式では0時間の所持者でも全員にボーナスが効いたが、
		// 重なりモデルでは在籍時間が無いためボーナスは出ず、
		// 結果はボーナスなしの同じ顔ぶれと一致する。
		const team = [
			makeItem("Venusaur"),
			makeItem("Bewear"),
			makeItem("Toxicroak"),
			makeItem("Absol"),
			withBonus("Gengar"),
		];
		const result = calculateBoxRecipeResult({
			items: team,
			recipe,
			parameter,
			helpParameter,
			mealCount: 3,
			team,
		});
		expect(result.helpBonusCount).toBe(1);
		expect(result.hoursByPokemon[4]).toBe(0);
		const plainTeam = [
			makeItem("Venusaur"),
			makeItem("Bewear"),
			makeItem("Toxicroak"),
			makeItem("Absol"),
			makeItem("Gengar"),
		];
		const plain = calculateBoxRecipeResult({
			items: plainTeam,
			recipe,
			parameter,
			helpParameter,
			mealCount: 3,
			team: plainTeam,
		});
		expect(result.hoursByPokemon).toEqual(plain.hoursByPokemon);
		expect(shortfallSum(result)).toBeCloseTo(shortfallSum(plain), 6);
		expect(result.totalEnergy).toBeCloseTo(plain.totalEnergy ?? 0, 6);
		// 参考：従来方式では不足合計が約23.1個まで減っていた。
		expect(shortfallSum(result)).toBeGreaterThan(23.2);
	});

	test("同じ入力では決定的に同じ結果になる", () => {
		const items = [
			withBonus("Venusaur"),
			withBonus("Bewear"),
			makeItem("Toxicroak"),
			makeItem("Absol"),
		];
		const first = calculateBoxRecipeResult({
			items,
			recipe,
			parameter,
			helpParameter,
			mealCount: 3,
		});
		const second = calculateBoxRecipeResult({
			items,
			recipe,
			parameter,
			helpParameter,
			mealCount: 3,
		});
		expect(second).toEqual(first);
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

	// calculateTeamSkillBonus の直接呼び出し（稼働率なし＝従来の
	// 一方向計算）。ボーナスの「公式」の検証はこちらで行い、
	// calculateBoxRecipeResult の反復モデルでの振る舞いは
	// 「チーム文脈スキル（反復モデル）」の describe で検証する。
	const directBonus = (team: PokemonBoxItem[]) =>
		calculateTeamSkillBonus({
			team,
			detailMaps: detailMapsOf(team),
			helpParameter,
			helpBonusCount: 0,
			ingredientNames: recipe.ingredients.map(
				(ingredient) => ingredient.name,
			),
			memberStats: team.map((item) =>
				getMemberSkillStats(item, helpParameter, 0),
			),
		});
	const directBonusOf = (team: PokemonBoxItem[], name: string): number => {
		const index = recipe.ingredients.findIndex(
			(ingredient) => ingredient.name === name,
		);
		return directBonus(team).ingredientBonus[index] ?? 0;
	};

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

		expect(directBonusOf(team, "honey")).toBeCloseTo(expectedHoney, 6);
	});

	test("おてつだいサポートS：5匹目に所持者が入ると不足が減る", () => {
		const plain = calculateBoxRecipeResult({
			items: makeBox(),
			recipe,
			parameter,
			helpParameter,
			mealCount: 3,
		});
		// 5匹目はエンペルト（おてつだいサポートS、AAC でハチミツも
		// 担当できる）。ウインディ（AAA）はこのレシピの食材を
		// 持って来ないため割り当てが0時間になり、反復モデルでは
		// 発生源が稼働0＝ボーナスも0になる。ここでは「実際に働く
		// 所持者が加わる」ケースとしてエンペルトを使う。
		const empoleon = new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Empoleon",
				level: 60,
				skillLevel: 1,
				ingredient: "AAC",
			}),
		);
		const team = [...makeBox(), empoleon];
		const result = calculateBoxRecipeResult({
			items: team,
			recipe,
			parameter,
			helpParameter,
			mealCount: 3,
			team,
		});
		// ボーナスが付く（上限ありの反復ではエンペルトも実際に
		// 働いて発生源になる）。
		expect(result.teamSkillBonus.length).toBeGreaterThan(0);
		// 結果の稼働時間は上限なしの解のものになる。合計日数を
		// 最小化する割り当てではエンペルトに担当が付かず
		// 0時間になる（寄与はスキル（メンバ依存）側に出る）。
		expect(result.exceedsDayLimit).toBe(true);
		expect(result.hoursByPokemon[4]).toBe(0);
		const shortfallSum = (r: typeof result) =>
			r.shortfall.reduce((sum, entry) => sum + entry.count, 0);
		expect(shortfallSum(result)).toBeLessThan(shortfallSum(plain));
		// ハチミツのボーナスは、発生源と受け手が稼働率で按分・
		// 重み付けされるため、一方向計算（directBonus）より小さい。
		expect(bonusOf(result, "honey")).toBeGreaterThan(0);
		expect(bonusOf(result, "honey")).toBeLessThan(
			directBonusOf(team, "honey"),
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
		expect(directBonusOf(teamA, "honey")).toBeCloseTo(
			expectedBonus(teamA, 1),
			6,
		);
		expect(directBonusOf(teamB, "honey")).toBeCloseTo(
			expectedBonus(teamB, 3),
			6,
		);
		expect(directBonusOf(teamB, "honey")).toBeGreaterThan(0);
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

		expect(directBonusOf(team, "honey")).toBeCloseTo(expectedHoney, 6);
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

		expect(directBonusOf(team, "honey")).toBeCloseTo(expectedHoney, 6);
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

		expect(directBonusOf(team, "honey")).toBeCloseTo(expectedHoney, 6);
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
		// 24時間では集め切れないため上限なしで解き直される
		// （2026-12-11 の改訂。旧仕様では totalDays は null で
		// 稼働時間は全員24時間だった）。
		expect(result.exceedsDayLimit).toBe(true);
		expect(result.totalDays).toBeCloseTo(4.410023285284808, 9);
		expect(result.hoursByPokemon[0]).toBeCloseTo(28.17412264425304, 6);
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

describe("calculateBoxRecipeResult（チーム文脈スキル：反復モデル）", () => {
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
	const waffle = recipeByName("みつあつめチョコワッフル");
	const macaron = recipeByName("フラワーギフトマカロン");

	const detailMapsOf = (team: PokemonBoxItem[]) =>
		new Map(
			team.map((item) => [
				item.id,
				getDailyIngredientDetailMap(item, { parameter: helpParameter }),
			]),
		);
	// 一方向計算（稼働率なし、または指定した稼働率）のボーナス。
	const directBonus = (
		team: PokemonBoxItem[],
		recipe: typeof waffle,
		activityWeights?: number[],
	) =>
		calculateTeamSkillBonus({
			team,
			detailMaps: detailMapsOf(team),
			helpParameter,
			helpBonusCount: 0,
			ingredientNames: recipe.ingredients.map(
				(ingredient) => ingredient.name,
			),
			memberStats: team.map((item) =>
				getMemberSkillStats(item, helpParameter, 0),
			),
			activityWeights,
		});
	const vecTotal = (bonus: ReturnType<typeof directBonus>) =>
		bonus.ingredientBonus.reduce((sum, value) => sum + value, 0);
	const appliedTotal = (
		result: ReturnType<typeof calculateBoxRecipeResult>,
	) => result.teamSkillBonus.reduce((sum, entry) => sum + entry.count, 0);

	test("短時間しか働かないメンバーがいる編成では、ボーナスは一方向計算より小さくなる", () => {
		// フラワーギフトマカロン：エンペルト（サポートS）がタマゴ
		// 担当で約19時間、他のメンバーは数時間だけ働く。
		const team = [
			makeItem("Empoleon"),
			makeItem("Absol"),
			makeItem("Venusaur"),
			makeItem("Jolteon"),
		];
		const result = calculateBoxRecipeResult({
			items: team,
			recipe: macaron,
			parameter,
			helpParameter,
			mealCount: 1,
			team,
		});
		const supporterHours = result.hoursByPokemon[0] ?? 0;
		expect(supporterHours).toBeGreaterThan(0);
		expect(supporterHours).toBeLessThan(24);
		// ボーナスは付くが、発生源の按分と受け手の重み付けで
		// 一方向計算（全員24時間前提）より小さくなる。
		const onePass = directBonus(team, macaron);
		expect(appliedTotal(result)).toBeGreaterThan(0);
		expect(appliedTotal(result)).toBeLessThan(vecTotal(onePass));
		expect(result.teamSkillBonusEnergy).toBeGreaterThan(0);
		expect(result.teamSkillBonusEnergy).toBeLessThan(onePass.energyBonus);
	});

	test("稼働0のメンバーは受け手から外れ、発生源が稼働0ならボーナスは付かない", () => {
		const team = [
			makeItem("Arcanine"),
			makeItem("Venusaur"),
			makeItem("Bewear"),
			makeItem("Toxicroak"),
		];
		const honeyIndex = waffle.ingredients.findIndex(
			(ingredient) => ingredient.name === "honey",
		);
		const full = directBonus(team, waffle);
		expect(full.ingredientBonus[honeyIndex]).toBeGreaterThan(0);
		// フシギバナ（ハチミツの1回あたり単価が突出して高い）を
		// 稼働0にすると、受け手の平均から外れてボーナスが激減する。
		const withoutVenusaur = directBonus(team, waffle, [1, 0, 1, 1]);
		expect(withoutVenusaur.ingredientBonus[honeyIndex]).toBeLessThan(
			(full.ingredientBonus[honeyIndex] ?? 0) * 0.5,
		);
		// 発生源（ウインディ）が稼働0なら、発動自体が無いので0。
		const sourceZero = directBonus(team, waffle, [0, 1, 1, 1]);
		expect(sourceZero.ingredientBonus.every((value) => value === 0)).toBe(
			true,
		);
		expect(sourceZero.energyBonus).toBe(0);
		// 編成評価でも、割り当てが0時間のウインディのボーナスは
		// 付かない（従来の一方向計算では付いていた）。
		const result = calculateBoxRecipeResult({
			items: team,
			recipe: waffle,
			parameter,
			helpParameter,
			mealCount: 1,
			team,
		});
		expect(result.hoursByPokemon[0]).toBe(0);
		expect(result.teamSkillBonus).toEqual([]);
		expect(result.teamSkillBonusEnergy).toBe(0);
	});

	test("スキル支配的な編成でも反復は振動せず、固定点の近くで安定する", () => {
		// サポートS Lv7 のエンペルト：ボーナス（一方向で約40個）が
		// 必要数（77個）の半分を超えるスキル支配的な編成。
		const empoleon = new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Empoleon",
				level: 60,
				skillLevel: 7,
				ingredient: "AAA",
			}),
		);
		const team = [
			empoleon,
			makeItem("Absol"),
			makeItem("Venusaur"),
			makeItem("Jolteon"),
		];
		const args = {
			items: team,
			recipe: macaron,
			parameter,
			helpParameter,
			mealCount: 1 as const,
			team,
		};
		const result = calculateBoxRecipeResult(args);
		expect(result.totalDays).not.toBeNull();
		// 決定的：同じ入力では同じ結果。
		const second = calculateBoxRecipeResult(args);
		expect(second.teamSkillBonus).toEqual(result.teamSkillBonus);
		expect(second.hoursByPokemon).toEqual(result.hoursByPokemon);
		// 固定点の近くにある：最終の稼働時間から組み直したボーナスと
		// 適用されたボーナスの合計がほぼ一致する（振動したまま
		// 終わっていない）。
		const rawAtFinal = directBonus(
			team,
			macaron,
			result.hoursByPokemon.map((hours) => hours / 24),
		);
		const applied = appliedTotal(result);
		const rawTotal = vecTotal(rawAtFinal);
		expect(Math.abs(applied - rawTotal) / rawTotal).toBeLessThan(0.02);
		// 一方向計算よりは小さい（按分が効いている）。
		expect(applied).toBeLessThan(vecTotal(directBonus(team, macaron)));
	});

	test("対象スキルが居ないチームでは従来と完全に同じ結果になる", () => {
		// ボーナス対象スキルが居なければ反復自体が走らず、
		// 既知の固定値と一致する（固定値は2026-12-11 の
		// 上限なしフォールバック改訂後のもの）。
		const result = calculateBoxRecipeResult({
			items: makeBox(),
			recipe: waffle,
			parameter,
			helpParameter,
			mealCount: 3,
		});
		expect(result.teamSkillBonus).toEqual([]);
		expect(result.teamSkillBonusEnergy).toBe(0);
		expect(result.exceedsDayLimit).toBe(true);
		expect(result.totalDays).toBeCloseTo(4.410023285284808, 9);
		expect(result.hoursByPokemon[0]).toBeCloseTo(28.17412264425304, 6);
		expect(
			result.shortfall.find((entry) => entry.name === "honey")?.count,
		).toBeCloseTo(16.889611344895286, 6);
	});

	test("全員がほぼフル稼働する編成では、ボーナスは一方向計算とほぼ同じになる", () => {
		// サンダース（サポートS、ABB でカカオ担当）入りの編成は
		// 3食分で全員が20時間以上働く。
		const jolteon = new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Jolteon",
				level: 60,
				skillLevel: 1,
				ingredient: "ABB",
			}),
		);
		const team = [
			makeItem("Venusaur"),
			makeItem("Bewear"),
			makeItem("Toxicroak"),
			jolteon,
		];
		const result = calculateBoxRecipeResult({
			items: team,
			recipe: waffle,
			parameter,
			helpParameter,
			mealCount: 3,
			team,
		});
		for (const hours of result.hoursByPokemon) {
			expect(hours).toBeGreaterThan(20);
		}
		const onePass = directBonus(team, waffle);
		const applied = appliedTotal(result);
		expect(applied).toBeGreaterThan(0);
		expect(Math.abs(applied - vecTotal(onePass)) / vecTotal(onePass)).toBeLessThan(
			0.02,
		);
		expect(
			Math.abs(result.teamSkillBonusEnergy - onePass.energyBonus) /
				onePass.energyBonus,
		).toBeLessThan(0.02);
	});
});

describe("オールマイティー・ほっぺすりすり・コピーのレベル参照", () => {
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
	const bonusOf = (
		result: ReturnType<typeof calculateBoxRecipeResult>,
		name: string,
	): number =>
		result.teamSkillBonus.find((entry) => entry.name === name)?.count ?? 0;

	// calculateTeamSkillBonus の直接呼び出し（稼働率なし＝従来の
	// 一方向計算）。公式の検証はこちらで行う。
	const directBonusOf = (team: PokemonBoxItem[], name: string): number => {
		const detailMaps = new Map(
			team.map((item) => [
				item.id,
				getDailyIngredientDetailMap(item, { parameter: helpParameter }),
			]),
		);
		const bonus = calculateTeamSkillBonus({
			team,
			detailMaps,
			helpParameter,
			helpBonusCount: 0,
			ingredientNames: recipe.ingredients.map(
				(ingredient) => ingredient.name,
			),
			memberStats: team.map((item) =>
				getMemberSkillStats(item, helpParameter, 0),
			),
		});
		const index = recipe.ingredients.findIndex(
			(ingredient) => ingredient.name === name,
		);
		return bonus.ingredientBonus[index] ?? 0;
	};

	const makeSkillItem = (
		pokemonName: string,
		skillLevel: number,
		versatileSkill?: string,
	): PokemonBoxItem =>
		new PokemonBoxItem(
			new PokemonIv({
				pokemonName,
				level: 60,
				skillLevel,
				ingredient: "AAA",
				...(versatileSkill !== undefined
					? { versatileSkill: versatileSkill as never }
					: {}),
			}),
		);
	const skillIngredientSum = (item: PokemonBoxItem): number => {
		const detailMap = getDailyIngredientDetailMap(item, {
			parameter: helpParameter,
		});
		return Object.values(detailMap).reduce(
			(sum, detail) => sum + (detail?.skill ?? 0),
			0,
		);
	};

	test("オールマイティー：食材ゲットSをセットすると全種均等のスキル食材が出る", () => {
		const mew = makeSkillItem("Mew", 1, "Ingredient Magnet S");
		const detailMap = getDailyIngredientDetailMap(mew, {
			parameter: helpParameter,
		});
		const skillOf = (name: "cacao" | "oil" | "honey") =>
			detailMap[name]?.skill ?? 0;
		expect(skillOf("cacao")).toBeGreaterThan(0);
		// 全種均等なので、どの食材も同量になる。
		expect(skillOf("cacao")).toBeCloseTo(skillOf("oil"), 10);
		expect(skillOf("honey")).toBeCloseTo(skillOf("cacao"), 10);
	});

	test("オールマイティー：エナジーチャージMをセットするとスキルエナジーが出て食材は出ない", () => {
		const mew = makeSkillItem("Mew", 1, "Charge Strength M");
		const stats = getMemberSkillStats(mew, helpParameter, 0);
		expect(stats.skillEnergy).toBeGreaterThan(0);
		expect(skillIngredientSum(mew)).toBe(0);
	});

	test("オールマイティー：ゆびをふる・ゆめのかけらゲットS（ランダム）・未設定では食材もエナジーも0", () => {
		for (const setSkill of [
			"Metronome",
			"Dream Shard Magnet S (Random)",
			undefined,
		]) {
			const mew = makeSkillItem("Mew", 1, setSkill);
			expect(getMemberSkillStats(mew, helpParameter, 0).skillEnergy).toBe(0);
			expect(skillIngredientSum(mew)).toBe(0);
		}
		// 未設定の既定は上流どおり ゆびをふる。
		expect(makeSkillItem("Mew", 1).iv.versatileSkill).toBe("Metronome");
	});

	test("オールマイティー：おてつだいサポートSをセットするとスキル（メンバ依存）に参加する", () => {
		const team = [
			makeSkillItem("Mew", 1, "Extra Helpful S"),
			makeItem("Venusaur"),
			makeItem("Bewear"),
			makeItem("Toxicroak"),
		];
		const detailMaps = new Map(
			team.map((item) => [
				item.id,
				getDailyIngredientDetailMap(item, { parameter: helpParameter }),
			]),
		);
		const perHelpYield = (item: PokemonBoxItem) => {
			const stats = getMemberSkillStats(item, helpParameter, 0);
			return stats.helpCount > 0
				? (detailMaps.get(item.id)?.honey?.base ?? 0) / stats.helpCount
				: 0;
		};
		const meanYield =
			team.reduce((sum, item) => sum + perHelpYield(item), 0) / team.length;
		const mewStats = getMemberSkillStats(team[0]!, helpParameter, 0);
		const expected =
			mewStats.skillCount * getSkillValue("Extra Helpful S", 1) * meanYield;
		expect(expected).toBeGreaterThan(0);
		expect(directBonusOf(team, "honey")).toBeCloseTo(expected, 6);
	});

	test("おてつだいカバーS（ヒスイウインディ）：付与おてつだい＋追加発動がスキル（メンバ依存）に入り、参考エナジーでは二重計上しない", () => {
		const team = [
			makeItem("Arcanine (Hisui)"),
			makeItem("Venusaur"),
			makeItem("Bewear"),
			makeItem("Toxicroak"),
		];
		const stats = getMemberSkillStats(team[0]!, helpParameter, 0);
		expect(stats.skillCount).toBeGreaterThan(0);
		// 上流の skillStrength（付与分）はメンバ依存側で数えるため
		// 参考エナジーでは 0。
		expect(stats.skillEnergy).toBe(0);
		// 付与おてつだい分だけでも正のボーナスになる。
		expect(directBonusOf(team, "honey")).toBeGreaterThan(0);
	});

	test("holiday 2026 イベントが上流定義に含まれ、効果が引ける", () => {
		const holiday = upstreamEvents.bonus.find(
			(event) => event.name === "holiday 2026",
		);
		expect(holiday).toBeDefined();
		const bonus = getEventBonus("holiday 2026", helpParameter.customEventBonus);
		expect(bonus.ingredient).toBe(1);
		expect(bonus.skillTrigger).toBe(1.25);
		expect(bonus.skillLevel).toBe(3);
	});

	test("オールマイティー：おてつだいサポートSをスキルLv8でセットしても落ちず、Lv7として計算する", () => {
		// ミュウのスキルレベルは最大8だが、おてつだいサポートSの
		// 最大は7。丸めずに getSkillValue へ渡すと上流が例外を
		// 投げ、画面がホワイトアウトした（2026-12-05 の不具合）。
		const team = [
			makeSkillItem("Mew", 8, "Extra Helpful S"),
			makeItem("Venusaur"),
			makeItem("Bewear"),
			makeItem("Toxicroak"),
		];
		const detailMaps = new Map(
			team.map((item) => [
				item.id,
				getDailyIngredientDetailMap(item, { parameter: helpParameter }),
			]),
		);
		const perHelpYield = (item: PokemonBoxItem) => {
			const stats = getMemberSkillStats(item, helpParameter, 0);
			return stats.helpCount > 0
				? (detailMaps.get(item.id)?.honey?.base ?? 0) / stats.helpCount
				: 0;
		};
		const meanYield =
			team.reduce((sum, item) => sum + perHelpYield(item), 0) / team.length;
		const mewStats = getMemberSkillStats(team[0]!, helpParameter, 0);
		// 付与数はスキルLv7（サポートSの最大）で評価する。
		const expected =
			mewStats.skillCount * getSkillValue("Extra Helpful S", 7) * meanYield;
		expect(expected).toBeGreaterThan(0);
		expect(directBonusOf(team, "honey")).toBeCloseTo(expected, 6);
		// Lv7のミュウとボーナスが一致することも確認する。
		const teamLv7 = [
			makeSkillItem("Mew", 7, "Extra Helpful S"),
			makeItem("Venusaur"),
			makeItem("Bewear"),
			makeItem("Toxicroak"),
		];
		expect(directBonusOf(team, "honey")).toBeCloseTo(
			directBonusOf(teamLv7, "honey"),
			10,
		);
		// 編成評価（反復モデル）でも例外にならず、Lv7と同じ結果になる。
		const result = calculateBoxRecipeResult({
			items: team,
			recipe,
			parameter,
			helpParameter,
			mealCount: 1,
			team,
		});
		const resultLv7 = calculateBoxRecipeResult({
			items: teamLv7,
			recipe,
			parameter,
			helpParameter,
			mealCount: 1,
			team: teamLv7,
		});
		expect(bonusOf(result, "honey")).toBeCloseTo(
			bonusOf(resultLv7, "honey"),
			6,
		);
	});

	test("オールマイティー：セットスキルはシリアライズを往復し、フィールドなし文字列も読める", () => {
		const mew = makeSkillItem("Mew", 1, "Berry Burst");
		const restored = parseBoxImportText(JSON.stringify([mew.serialize()]));
		expect(restored.entries).toHaveLength(1);
		expect(restored.entries[0]?.item.iv.versatileSkill).toBe("Berry Burst");

		// セット先スキルのビット（array16[4] の上位バイトの下位4ビット）を
		// 潰した「フィールドなし」文字列も、例外なく既定の
		// ゆびをふる として読み込める。
		const stripVersatileField = (serialized: string): string => {
			const bin = atob(serialized.replace(/-/g, "/"));
			const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
			bytes[9] = bytes[9]! & 0xf0;
			let out = "";
			bytes.forEach((b) => {
				out += String.fromCharCode(b);
			});
			return btoa(out).replace(/\//g, "-").substring(0, serialized.length);
		};
		const parsed = parseBoxImportText(
			JSON.stringify([stripVersatileField(mew.serialize())]),
		);
		expect(parsed.entries).toHaveLength(1);
		expect(parsed.entries[0]?.item.iv.pokemonName).toBe("Mew");
		expect(parsed.entries[0]?.item.iv.versatileSkill).toBe("Metronome");
	});

	// ほっぺすりすりの期待値（上流 Team の EnergizingCheerNuzzleSkill と
	// 同じ式）：自分の発動回数 × 全員の (p × 発動1回あたり) の平均。
	// p = 1 − (1 − 対象の発動率) ^ (トゲデマルのスキルレベル + 1)。
	const nuzzleExpectedHoney = (team: PokemonBoxItem[]): number => {
		const togeStats = getMemberSkillStats(team[0]!, helpParameter, 0);
		const exponent = team[0]!.iv.skillLevel + 1;
		let sum = 0;
		for (const member of team) {
			const stats = getMemberSkillStats(member, helpParameter, 0);
			const rate =
				stats.helpCount > 0 ? stats.skillCount / stats.helpCount : 0;
			const p = 1 - (1 - rate) ** exponent;
			const detailMap = getDailyIngredientDetailMap(member, {
				parameter: helpParameter,
			});
			const perActivation =
				stats.skillCount > 0
					? (detailMap.honey?.skill ?? 0) / stats.skillCount
					: 0;
			sum += p * perActivation;
		}
		return (togeStats.skillCount * sum) / team.length;
	};

	test("ほっぺすりすり：ボーナスは p × 発動1回あたりの期待値になる", () => {
		const team = [makeSkillItem("Togedemaru", 1), makeItem("Venusaur")];
		const expected = nuzzleExpectedHoney(team);
		expect(expected).toBeGreaterThan(0);
		expect(directBonusOf(team, "honey")).toBeCloseTo(expected, 6);
	});

	test("ほっぺすりすり：確率はトゲデマルのレベルで変わり、対象のレベルでは変わらない", () => {
		// トゲデマルのレベルを上げると指数が増えて p が上がる
		// （発動回数の増加分を除いても式どおりに増える）。
		const teamLv1 = [makeSkillItem("Togedemaru", 1), makeItem("Venusaur")];
		const teamLv3 = [makeSkillItem("Togedemaru", 3), makeItem("Venusaur")];
		for (const team of [teamLv1, teamLv3]) {
			expect(directBonusOf(team, "honey")).toBeCloseTo(
				nuzzleExpectedHoney(team),
				6,
			);
		}
		expect(directBonusOf(teamLv3, "honey")).toBeGreaterThan(
			directBonusOf(teamLv1, "honey"),
		);
		// 対象（フシギバナ）のレベルを変えても p は同じで、
		// 変わるのは発動1回あたりの量だけ（式どおり）。
		const teamTargetLv3 = [
			makeSkillItem("Togedemaru", 1),
			makeSkillItem("Venusaur", 3),
		];
		expect(directBonusOf(teamTargetLv3, "honey")).toBeCloseTo(
			nuzzleExpectedHoney(teamTargetLv3),
			6,
		);
	});

	test("スキルコピー：単価はコピー側のスキルレベルで評価する", () => {
		// バリヤード Lv3 がフシギバナ Lv1 の食材ゲットSをコピーする。
		// 発動1回あたりは全種均等なので、ハチミツの単価は
		// 食材ゲットS Lv3 の1回分 ÷ 20種 で手計算できる。
		const team = [makeSkillItem("Mr. Mime", 3), makeSkillItem("Venusaur", 1)];
		const mimeStats = getMemberSkillStats(team[0]!, helpParameter, 0);
		const expected =
			(mimeStats.skillCount * getSkillValue("Ingredient Magnet S", 3)) / 20;
		expect(expected).toBeGreaterThan(0);
		expect(directBonusOf(team, "honey")).toBeCloseTo(expected, 4);
		// コピー先自身のレベル（Lv1）で評価した値より大きい
		// （レベル参照がコピー側であることの確認）。
		const teamSameLevel = [
			makeSkillItem("Mr. Mime", 1),
			makeSkillItem("Venusaur", 1),
		];
		expect(directBonusOf(team, "honey")).toBeGreaterThan(
			directBonusOf(teamSameLevel, "honey"),
		);
	});
});

describe("calculateBoxRecipeResult（参考エナジー）", () => {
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
	const { awakeHours, asleepHours } = getAwakeAsleepWindow(helpParameter);

	// 上流を直接叩いて、その期間のきのみエナジーとスキルエナジーを求める。
	// skill は上流の生の値（skillStrength + skillStrength2）、
	// adjustedSkill は参考エナジーの定義（referenceSkillEnergy）適用後。
	const upstreamEnergy = (item: PokemonBoxItem, period: number) => {
		const strength = new PokemonStrength(item.iv, {
			...helpParameter,
			period,
			helpBonusCount: 0,
		});
		const result = strength.calculate();
		const skillName =
			item.iv.pokemon.skill === "Versatile"
				? item.iv.versatileSkill
				: item.iv.pokemon.skill;
		return {
			berry: result.berryTotalStrength,
			skill: result.skillStrength + result.skillStrength2,
			adjustedSkill: referenceSkillEnergy(
				skillName,
				result.skillStrength,
				result.skillStrength2,
			),
		};
	};
	// 稼働時間の按分（起きている時間帯→寝ている時間帯の順）。
	const prorate = (item: PokemonBoxItem, hours: number): number => {
		const full = upstreamEnergy(item, 24);
		const awake = upstreamEnergy(item, awakeHours);
		const fullEnergy = full.berry + full.adjustedSkill;
		const awakeEnergy = awake.berry + awake.adjustedSkill;
		const asleepEnergy = Math.max(0, fullEnergy - awakeEnergy);
		return (
			(awakeEnergy * Math.min(hours, awakeHours)) / awakeHours +
			(asleepEnergy * Math.max(0, hours - awakeHours)) / asleepHours
		);
	};
	const bonusOf = (
		result: ReturnType<typeof calculateBoxRecipeResult>,
		name: string,
	): number =>
		result.teamSkillBonus.find((entry) => entry.name === name)?.count ?? 0;

	// calculateTeamSkillBonus の直接呼び出し（稼働率なし＝従来の
	// 一方向計算）。ボーナスエナジーの公式の検証はこちらで行う。
	const directBonus = (team: PokemonBoxItem[]) =>
		calculateTeamSkillBonus({
			team,
			detailMaps: new Map(
				team.map((item) => [
					item.id,
					getDailyIngredientDetailMap(item, { parameter: helpParameter }),
				]),
			),
			helpParameter,
			helpBonusCount: 0,
			ingredientNames: recipe.ingredients.map(
				(ingredient) => ingredient.name,
			),
			memberStats: team.map((item) =>
				getMemberSkillStats(item, helpParameter, 0),
			),
		});

	test("メンバー分は上流の期間別エナジーを稼働時間で按分した値になる", () => {
		const result = calculateBoxRecipeResult({
			items: makeBox(),
			recipe,
			parameter,
			helpParameter,
			mealCount: 1,
		});
		expect(result.shortfall).toEqual([]);
		// 全員が起きている時間帯に収まる（既存テストの時間）。
		expect(result.hoursByPokemon[0]).toBeCloseTo(9.391374214751, 6);
		result.team.forEach((item, index) => {
			expect(result.energyByPokemon[index]).toBeCloseTo(
				prorate(item, result.hoursByPokemon[index] ?? 0),
				4,
			);
			expect(result.energyByPokemon[index]).toBeGreaterThan(0);
		});
		// ボーナスが無いチームでは合計＝メンバー分の合計。
		expect(result.teamSkillBonusEnergy).toBe(0);
		expect(result.totalEnergy).toBeCloseTo(
			result.energyByPokemon.reduce((sum, value) => sum + value, 0),
			4,
		);
		// 1日あたり＝合計 ÷ 合計稼働日数。効率（料理エナジー側）は不変。
		expect(result.referenceEnergyPerDay).toBeCloseTo(
			(result.totalEnergy ?? 0) / (result.totalDays ?? 1),
			4,
		);
		expect(result.energyPerDay).toBeCloseTo(27910.736981981892, 6);
	});

	test("寝ている時間帯まで使う場合は、寝ている時間帯のレートでも按分する", () => {
		// カカオだけの仮レシピで、アブソル1匹が起きている時間帯を
		// 超えて寝ている時間帯まで働くケースを作る。
		const absol = makeItem("Absol");
		const cacaoRecipe = {
			...recipe,
			name: "テスト用カカオのみ",
			ingredients: [{ name: "cacao" as const, count: 50 }],
		};
		const result = calculateBoxRecipeResult({
			items: [absol],
			recipe: cacaoRecipe,
			parameter,
			helpParameter,
			mealCount: 1,
			team: [absol],
		});
		const hours = result.hoursByPokemon[0] ?? 0;
		expect(hours).toBeGreaterThan(awakeHours);
		expect(hours).toBeLessThan(24);
		expect(result.shortfall).toEqual([]);
		expect(result.energyByPokemon[0]).toBeCloseTo(prorate(absol, hours), 4);
	});

	test("食材ゲットS持ちの本人分はきのみ分のみ（スキル分は入らない）", () => {
		const venusaur = makeItem("Venusaur");
		// 上流の生 skillStrength は食材のエナジー換算で正の値を持つ。
		expect(upstreamEnergy(venusaur, 24).skill).toBeGreaterThan(0);
		// 参考エナジーの定義では食材スキルは0。
		expect(getMemberSkillStats(venusaur, helpParameter, 0).skillEnergy).toBe(
			0,
		);
		const result = calculateBoxRecipeResult({
			items: makeBox(),
			recipe,
			parameter,
			helpParameter,
			mealCount: 1,
		});
		const hours = result.hoursByPokemon[0] ?? 0;
		const awakeBerry = upstreamEnergy(venusaur, awakeHours).berry;
		expect(result.energyByPokemon[0]).toBeCloseTo(
			(awakeBerry * hours) / awakeHours,
			4,
		);
	});

	test("エナジーチャージS持ち（ライチュウ）は本人分にスキル分が入る", () => {
		// ライチュウは ABA でショウガ担当にできる（AAA は全枠リンゴ）。
		const raichu = new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Raichu",
				level: 60,
				skillLevel: 1,
				ingredient: "ABA",
			}),
		);
		const stats = getMemberSkillStats(raichu, helpParameter, 0);
		// Charge Strength S は調整後も正のスキルエナジーを持つ。
		expect(stats.skillEnergy).toBeGreaterThan(0);
		expect(stats.skillEnergy).toBeCloseTo(upstreamEnergy(raichu, 24).skill, 6);
		// ショウガ担当として24時間働く（他の食材はまかなえない）。
		const curry = recipeByName("とびはねるカレーうどん");
		const result = calculateBoxRecipeResult({
			items: [raichu],
			recipe: curry,
			parameter,
			helpParameter,
			mealCount: 1,
			team: [raichu],
		});
		expect(result.hoursByPokemon[0]).toBe(24);
		const full = upstreamEnergy(raichu, 24);
		expect(result.energyByPokemon[0]).toBeCloseTo(full.berry + full.skill, 4);
		expect(result.energyByPokemon[0]).toBeGreaterThan(full.berry);
	});

	test("おてつだいサポートS：ボーナスエナジーは発動回数×付与数×全員の平均（きのみ）", () => {
		const team = [
			makeItem("Arcanine"),
			makeItem("Venusaur"),
			makeItem("Bewear"),
			makeItem("Toxicroak"),
		];
		const statsList = team.map((item) =>
			getMemberSkillStats(item, helpParameter, 0),
		);
		const perHelpBerry = statsList.map((stats) =>
			stats.helpCount > 0 ? stats.berryStrength / stats.helpCount : 0,
		);
		const meanBerry =
			perHelpBerry.reduce((sum, value) => sum + value, 0) / team.length;
		const expected =
			(statsList[0]?.skillCount ?? 0) *
			getSkillValue("Extra Helpful S", 1) *
			meanBerry;
		expect(expected).toBeGreaterThan(0);

		expect(directBonus(team).energyBonus).toBeCloseTo(expected, 4);
		// 編成評価（反復モデル）の合計エナジーは、メンバー分の按分と
		// 反復後のボーナスエナジーの合計と一致する（内部整合）。
		const result = calculateBoxRecipeResult({
			items: team,
			recipe,
			parameter,
			helpParameter,
			mealCount: 1,
			team,
		});
		expect(result.totalEnergy).toBeCloseTo(
			result.energyByPokemon.reduce((sum, value) => sum + value, 0) +
				result.teamSkillBonusEnergy,
			4,
		);
	});

	test("おてつだいブースト：ボーナスエナジーは全員のきのみ合計を使う", () => {
		const team = [
			makeItem("Entei"),
			makeItem("Venusaur"),
			makeItem("Bewear"),
			makeItem("Toxicroak"),
		];
		const statsList = team.map((item) =>
			getMemberSkillStats(item, helpParameter, 0),
		);
		const sumBerry = statsList.reduce(
			(sum, stats) =>
				sum +
				(stats.helpCount > 0 ? stats.berryStrength / stats.helpCount : 0),
			0,
		);
		// 炎タイプはエンテイだけ → 種類数1 → 付与数は Lv1 で 2。
		const expected =
			(statsList[0]?.skillCount ?? 0) *
			getSkillValue("Helper Boost", 1, 1) *
			sumBerry;
		expect(expected).toBeGreaterThan(0);
		expect(directBonus(team).energyBonus).toBeCloseTo(expected, 4);
	});

	test("サポートS所持者の本人分にスキル分は入らず、価値はボーナス分だけに入る", () => {
		// ウインディがハーブ担当として実際に働くレシピ。
		const team = [
			makeItem("Arcanine"),
			makeItem("Bewear"),
			makeItem("Tyranitar"),
		];
		const curry = recipeByName("れんごくコーンキーマカレー");
		// 上流の生 skillStrength は付与おてつだいの換算値として正の値。
		const arcanine = team[0]!;
		expect(upstreamEnergy(arcanine, 24).skill).toBeGreaterThan(0);
		expect(getMemberSkillStats(arcanine, helpParameter, 0).skillEnergy).toBe(
			0,
		);

		const result = calculateBoxRecipeResult({
			items: team,
			recipe: curry,
			parameter,
			helpParameter,
			mealCount: 1,
			team,
		});
		const hours = result.hoursByPokemon[0] ?? 0;
		expect(hours).toBeGreaterThan(0);
		// 本人分はきのみだけの按分（prorate は調整済みスキル＝0で計算される）。
		expect(result.energyByPokemon[0]).toBeCloseTo(
			prorate(arcanine, hours),
			4,
		);
		const fullBerry = upstreamEnergy(arcanine, 24).berry;
		const awakeBerry = upstreamEnergy(arcanine, awakeHours).berry;
		const berryOnly =
			(awakeBerry * Math.min(hours, awakeHours)) / awakeHours +
			((fullBerry - awakeBerry) * Math.max(0, hours - awakeHours)) /
				asleepHours;
		expect(result.energyByPokemon[0]).toBeCloseTo(berryOnly, 4);
		// 付与おてつだいの価値はボーナスエナジー側にだけ入る。
		expect(result.teamSkillBonusEnergy).toBeGreaterThan(0);
	});

	test("スキルコピー：エナジーチャージSをコピーするとボーナスエナジーが付く", () => {
		// バリヤード＋ピカチュウ（Charge Strength S）。
		const team = [makeItem("Mr. Mime"), makeItem("Pikachu")];
		const mimeStats = getMemberSkillStats(team[0]!, helpParameter, 0);
		const pikachuStats = getMemberSkillStats(team[1]!, helpParameter, 0);
		expect(pikachuStats.skillEnergy).toBeGreaterThan(0);
		const expected =
			mimeStats.skillCount *
			(pikachuStats.skillEnergy / pikachuStats.skillCount);
		expect(expected).toBeGreaterThan(0);

		const bonus = directBonus(team);
		expect(bonus.energyBonus).toBeCloseTo(expected, 4);
		// ピカチュウは食材スキルではないので食材ボーナスは付かない。
		expect(bonus.ingredientBonus.every((amount) => amount === 0)).toBe(
			true,
		);
	});

	test("スキルコピー：コピー先が食材スキルだけならボーナスエナジーは0", () => {
		// バリヤード＋フシギバナ（食材ゲットS）。
		const team = [makeItem("Mr. Mime"), makeItem("Venusaur")];
		const bonus = directBonus(team);
		// 食材ボーナスは付くが、エナジーは付かない（食材分は食材側で数える）。
		const honeyIndex = recipe.ingredients.findIndex(
			(ingredient) => ingredient.name === "honey",
		);
		expect(bonus.ingredientBonus[honeyIndex]).toBeGreaterThan(0);
		expect(bonus.energyBonus).toBe(0);
	});

	test("24時間で集め切れないチームでも、日数・効率・1日あたりまで出る", () => {
		// 2026-12-11 の改訂で、24時間で集め切れない編成は
		// 上限なしで解き直すようになった（旧仕様では合計だけが
		// 出て、1日あたりは出なかった）。
		const result = calculateBoxRecipeResult({
			items: makeBox(),
			recipe,
			parameter,
			helpParameter,
			mealCount: 3,
		});
		expect(result.exceedsDayLimit).toBe(true);
		expect(result.totalDays).toBeCloseTo(4.410023285284808, 9);
		expect(result.energyPerDay).toBeCloseTo(27910.7369819819, 6);
		expect(result.referenceEnergyPerDay).toBeCloseTo(8354.694594383, 6);
		expect(result.totalEnergy).toBeCloseTo(36844.39770267214, 6);
		// 各メンバーの参考エナジーは、上限なしの稼働時間ぶんを
		// 1日のパターン（起きている時間帯→寝ている時間帯）の
		// 繰り返しで按分した値。
		expect(result.energyByPokemon[0]).toBeCloseTo(8641.707083556008, 6);
		expect(result.energyByPokemon[1]).toBeCloseTo(7756.990982429432, 6);
		expect(result.energyByPokemon[2]).toBeCloseTo(9616.195542452198, 6);
		expect(result.energyByPokemon[3]).toBeCloseTo(10829.504094234506, 6);
		// 全員が24時間を超えて働くため、24時間分（従来の値）より
		// 大きくなる。
		result.team.forEach((item, index) => {
			const full = upstreamEnergy(item, 24);
			expect(result.energyByPokemon[index]).toBeGreaterThan(
				(full.berry + full.adjustedSkill) * 0.99,
			);
		});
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

	test("別のサブスキルは数えず、上限は5", () => {
		expect(
			countTeamHelpingBonus([
				withSubSkill("Venusaur", 60, "lv10", "Helping Speed M"),
			]),
		).toBe(0);
		const five = ["Venusaur", "Bewear", "Toxicroak", "Absol", "Pikachu"].map(
			(name) => withSubSkill(name, 60, "lv10", "Helping Bonus"),
		);
		expect(countTeamHelpingBonus(five)).toBe(5);
	});
});

describe("おてつだいボーナス人数の上流変換", () => {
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
	const helpParameter = createPokedayHelpParameterWith({
		helpBonusCount: 0,
		baseParameter: { event: "none" },
	});

	test("所持者本人は二重に数えず、合計人数でレートが決まる", () => {
		// 同種・同レベルでサブスキルだけ違う2匹は、同じ合計人数
		// では同じおてつだい回数になる（上流は本人の分を内部で
		// +1 するため、pokeday 側で合計から本人分を引いて渡す）。
		const holder = withBonus("Venusaur");
		const plain = makeItem("Venusaur");
		for (const total of [1, 2, 3, 4]) {
			expect(
				getMemberSkillStats(holder, helpParameter, total).helpCount,
			).toBeCloseTo(
				getMemberSkillStats(plain, helpParameter, total).helpCount,
				9,
			);
		}
	});

	test("5人全員おてぼでは25%短縮（レート1/0.75）が効く", () => {
		const holder = withBonus("Venusaur");
		const at = (total: number) =>
			getMemberSkillStats(holder, helpParameter, total).helpCount;
		// 人数4→5でも増える。合計1人（本人だけ）との比は
		// 間隔比 0.95/0.75 に近い（元気帯域等の非線形で
		// 完全な比例にはならない）。
		expect(at(5)).toBeGreaterThan(at(4));
		expect(at(5) / at(1)).toBeCloseTo(0.95 / 0.75, 1);
		expect(at(4) / at(1)).toBeCloseTo(0.95 / 0.8, 1);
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
		// このボックスは3食分を24時間で集め切れないため、
		// 日数は上限なしで解き直した値になる（旧仕様では null）。
		expect(before.exceedsDayLimit).toBe(true);
		expect(before.totalDays).toBeCloseTo(4.410023285284808, 9);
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
		// レベルを下げても上限なしでは解けるため、日数は増える。
		expect(after.totalDays).toBeGreaterThan(before.totalDays ?? 0);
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
		// どちらの場合も3食分は24時間で集め切れない（日数は
		// 上限なしで解き直した値になる。旧仕様では null）が、
		// ハチミツを持ち越しにすると、その分だけ不足が減り、
		// 日数も減る。
		expect(allOn.exceedsDayLimit).toBe(true);
		expect(allOn.totalDays).toBeCloseTo(4.410023285284808, 9);
		expect(honeyOff.totalDays).not.toBeNull();
		expect(honeyOff.totalDays ?? Number.POSITIVE_INFINITY).toBeLessThan(
			allOn.totalDays ?? 0,
		);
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

describe("レベル上限（100）と項目のコピー", () => {
	const baseValues = {
		pokemonName: "Venusaur",
		skillLevel: 1,
		ingredient: "AAA",
		nature: "Hardy",
		neutralizingMint: false,
		subSkills: {},
		nickname: "",
	};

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

	test("フォームのレベルは100まで入り、上限超えは100・下限は1に丸まる", () => {
		expect(buildBoxEntryIv({ ...baseValues, level: 70 }).level).toBe(70);
		expect(buildBoxEntryIv({ ...baseValues, level: 100 }).level).toBe(100);
		expect(buildBoxEntryIv({ ...baseValues, level: 150 }).level).toBe(100);
		expect(buildBoxEntryIv({ ...baseValues, level: 0 }).level).toBe(1);
	});

	test("Lv70・Lv100の項目は保存→再読み込みでレベルが保持される", () => {
		const entries: BoxEntry[] = [70, 100].map((level) => ({
			item: new PokemonBoxItem(
				buildBoxEntryIv({ ...baseValues, level }),
			),
			enabled: true,
		}));
		saveBoxEntries(entries);
		const loaded = loadBoxEntries();
		expect(loaded.map((entry) => entry.item.iv.level)).toEqual([70, 100]);
		expect(loaded.map((entry) => entry.item.serialize())).toEqual(
			entries.map((entry) => entry.item.serialize()),
		);
	});

	test("Lv100でも上流の計算がそのまま動き、1日供給量はLv70より多い", () => {
		const sumSupply = (level: number) =>
			Object.values(
				getDailyIngredientDetailMap(
					new PokemonBoxItem(
						buildBoxEntryIv({ ...baseValues, level }),
					),
				),
			).reduce((sum, detail) => sum + (detail?.total ?? 0), 0);
		expect(sumSupply(70)).toBeGreaterThan(0);
		expect(sumSupply(100)).toBeGreaterThan(sumSupply(70));
	});

	test("duplicateBoxEntry は全項目を引き継ぎ、IDだけが新しい", () => {
		const source = createBoxEntry(
			buildBoxEntryIv({
				...baseValues,
				level: 70,
				skillLevel: 6,
				nature: "Adamant",
				subSkills: {
					10: "Helping Bonus",
					25: "Ingredient Finder M",
				},
			}),
			"はなこ",
		);
		const original: BoxEntry = {
			...toggleFavoriteEntry(source),
			enabled: false,
		};
		const copy = duplicateBoxEntry(original);
		expect(copy.item.id).not.toBe(original.item.id);
		// ID 以外は完全一致（シリアライズ・ニックネーム・★・候補フラグ）。
		expect(copy.item.serialize()).toBe(original.item.serialize());
		expect(copy.item.nickname).toBe("はなこ");
		expect(isFavoriteEntry(copy)).toBe(true);
		expect(copy.enabled).toBe(false);
		expect(copy.item.iv.level).toBe(70);
		expect(copy.item.iv.skillLevel).toBe(6);
		expect(copy.item.iv.subSkills.toProps().lv10?.name).toBe(
			"Helping Bonus",
		);
		expect(copy.item.iv.subSkills.toProps().lv25?.name).toBe(
			"Ingredient Finder M",
		);
	});

	test("オールマイティーのセット先もコピーされる（ミュウ）", () => {
		const mew = createBoxEntry(
			buildBoxEntryIv({
				...baseValues,
				pokemonName: "Mew",
				level: 60,
				versatileSkill: "Ingredient Magnet S",
			}),
		);
		const copy = duplicateBoxEntry(mew);
		expect(copy.item.id).not.toBe(mew.item.id);
		expect(copy.item.iv.versatileSkill).toBe("Ingredient Magnet S");
	});

	test("コピーを編集・削除しても元の項目に影響しない", () => {
		const original = createBoxEntry(
			buildBoxEntryIv({ ...baseValues, level: 70 }),
			"はなこ",
		);
		const copy = duplicateBoxEntry(original);
		const before = original.item.serialize();
		const edited = updateBoxEntry(copy, {
			...boxEntryToFormValues(copy),
			level: 30,
			nickname: "こぴー",
		});
		expect(edited.item.id).toBe(copy.item.id);
		expect(edited.item.iv.level).toBe(30);
		expect(original.item.serialize()).toBe(before);
		expect(original.item.iv.level).toBe(70);
		// 削除は配列からコピーだけを除く操作で、元はそのまま残る。
		const afterDelete = [original, copy].filter(
			(entry) => entry.item.id !== copy.item.id,
		);
		expect(afterDelete).toHaveLength(1);
		expect(afterDelete[0]?.item.id).toBe(original.item.id);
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

describe("selectRecipeTeam のおてつだいボーナス考慮", () => {
	const helpParameter = createPokedayHelpParameterWith({
		helpBonusCount: 0,
		baseParameter: { event: "none" },
	});
	const recipe = recipeByName("みつあつめチョコワッフル");
	const speedAbsol = () =>
		new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Absol",
				level: 60,
				skillLevel: 1,
				ingredient: "AAA",
				subSkills: new SubSkillList({
					lv25: new SubSkill("Helping Speed S"),
				}),
			}),
		);
	const bonusAbsol = () =>
		new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Absol",
				level: 60,
				skillLevel: 1,
				ingredient: "AAA",
				subSkills: new SubSkillList({
					lv10: new SubSkill("Helping Bonus"),
				}),
			}),
		);
	// カカオ担当が競合する顔ぶれ：おてスピSのアブソル（素の供給は
	// わずかに上）とおてぼ持ちアブソル。素の供給だけでは後者は
	// 選ばれないが、チーム全員への割り増しを織り込むと逆転する。
	const fixture = () => [
		makeItem("Venusaur"),
		makeItem("Bewear"),
		makeItem("Toxicroak"),
		speedAbsol(),
		bonusAbsol(),
		makeItem("Venusaur"),
		makeItem("Lucario"),
	];
	const detailMapsOf = (items: PokemonBoxItem[]) =>
		new Map(
			items.map((item) => [
				item.id,
				getDailyIngredientDetailMap(item, { parameter: helpParameter }),
			]),
		);

	test("入れ替え評価でおてぼ持ちが選ばれる（LP評価）", () => {
		const items = fixture();
		const team = selectRecipeTeam(items, recipe, detailMapsOf(items));
		expect(team).toContain(items[4]);
	});

	test("入れ替え評価でおてぼ持ちが選ばれる（時間モデル評価）", () => {
		const items = fixture();
		const awakeDetailMaps = new Map(
			items.map((item) => [
				item.id,
				getDailyIngredientAwakeDetailMap(item, helpParameter, 0),
			]),
		);
		const { awakeHours, asleepHours } = getAwakeAsleepWindow(helpParameter);
		const team = selectRecipeTeam(items, recipe, detailMapsOf(items), {
			awakeDetailMaps,
			mealCount: 3,
			awakeHours,
			asleepHours,
		});
		expect(team).toContain(items[4]);
		expect(team).not.toContain(items[3]);
	});

	test("おてぼ持ちがいないボックスでは従来どおりの選択になる", () => {
		const items = fixture().filter((_, index) => index !== 4);
		const team = selectRecipeTeam(items, recipe, detailMapsOf(items));
		expect(team).toHaveLength(5);
		expect(team).toContain(items[3]);
		expect(team.filter((item) => item.iv.pokemonName === "Venusaur")).toHaveLength(2);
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
		// 24時間時点の不足はカカオ 38個（63 − 25）だけになる。
		// 日数・効率は上限なしで解き直した値が出る
		// （合計 4.8日。旧仕様では null だった）。
		const threeMeals = calculateBoxRecipeResult({
			items,
			recipe,
			parameter,
			helpParameter,
			mealCount: 3,
			detailMaps,
			awakeDetailMaps,
		});
		expect(threeMeals.exceedsDayLimit).toBe(true);
		expect(threeMeals.totalDays).toBeCloseTo(4.8, 9);
		expect(threeMeals.energyPerDay).not.toBeNull();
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

describe("鍋要員（calculatePotCrewResult）", () => {
	const helpParameter = createPokedayHelpParameterWith({
		helpBonusCount: 0,
		baseParameter: { event: "none" },
	});
	// いあいぎりすき焼きカレーは1食101個（27+26+26+22）。
	const recipe = recipeByName("いあいぎりすき焼きカレー");
	const baseArgs = {
		recipe,
		baseCapacity: 81,
		isGoodCampTicketSet: false,
		helpParameter,
	};

	test("対象スキルと1回あたりの拡張量（上流 getSkillValue）", () => {
		expect(getPotExpansionAmount(makeItem("Magnezone"))).toBe(7);
		expect(getPotExpansionAmount(makeItem("Magneton"))).toBe(7);
		// マイナスは鍋拡張量の表が別（スキルLv1で5）。
		expect(getPotExpansionAmount(makeItem("Minun"))).toBe(5);
		// マジカルフレイムは料理パワーアップSと同じ表。
		expect(getPotExpansionAmount(makeItem("Mismagius"))).toBe(7);
		expect(getPotExpansionAmount(makeItem("Venusaur"))).toBeNull();
		expect(isPotCrewCandidate(makeItem("Magnezone"))).toBe(true);
		expect(isPotCrewCandidate(makeItem("Venusaur"))).toBe(false);
		// スキルレベルで増える（スキルLv7で31）。
		const lv7 = new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Magnezone",
				level: 60,
				skillLevel: 7,
				ingredient: "AAA",
			}),
		);
		expect(getPotExpansionAmount(lv7)).toBe(31);
		// ミュウに料理パワーアップSをセットすると対象になる。
		const mew = new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Mew",
				level: 60,
				skillLevel: 1,
				ingredient: "AAA",
				versatileSkill: "Cooking Power-Up S",
			}),
		);
		expect(getPotExpansionAmount(mew)).toBe(7);
		// 未設定（既定のゆびをふる）では対象外。
		expect(getPotExpansionAmount(makeItem("Mew"))).toBeNull();
	});

	test("1匹の必要時間は必要発動回数（整数）からの手計算と一致する", () => {
		// 容量81では1食あたり 101 − 81 = 20 個不足し、1食分なら
		// 1日の必要量は20。ジバコイル Lv60・スキルLv1 は1回 +7 で、
		// 必要発動回数は ceil(20 ÷ 7) = 3回（発動に小数はない）。
		// 発動回数（期待値・おてつだい条件は既定）は
		// 24時間 4.5799回／起きている時間帯 2.9578回（上流計算）。
		// 起きている時間帯の 2.9578回では3回に届かないので
		// 寝ている時間帯に入って解け、
		// T = 15.5 + (3 − 2.9578) ÷ ((4.5799 − 2.9578) ÷ 8.5)
		//   = 15.7211… → 0.01切り上げで 15.73。
		const crew = makeItem("Magnezone");
		const result = calculatePotCrewResult({
			...baseArgs,
			mealCount: 1,
			crew: [crew],
		});
		expect(result.perMealTotal).toBe(101);
		expect(result.effectiveCapacity).toBe(81);
		expect(result.shortfallPerMeal).toBe(20);
		expect(result.dayRequirement).toBe(20);
		expect(result.requiredActivations).toBe(3);
		expect(result.required).toBe(true);
		expect(result.feasible).toBe(true);
		// 基礎値から組み立てた手計算と一致する。
		const stats = getMemberSkillStats(crew, helpParameter, 0);
		const awakeCount = getMemberAwakeSkillCount(crew, helpParameter, 0);
		const { awakeHours, asleepHours } = getAwakeAsleepWindow(helpParameter);
		expect(stats.skillCount).toBeCloseTo(4.5799, 3);
		expect(awakeCount).toBeCloseTo(2.9578, 3);
		const asleepCount = stats.skillCount - awakeCount;
		const expectedExact =
			awakeHours + (3 - awakeCount) / (asleepCount / asleepHours);
		const expectedHours = Math.ceil((expectedExact - 1e-9) * 100) / 100;
		expect(result.hours).toBe(expectedHours);
		expect(result.hours).toBeCloseTo(15.73, 2);
		expect(result.members).toHaveLength(1);
		expect(result.members[0]?.amountPerActivation).toBe(7);
		expect(result.members[0]?.hours).toBe(result.hours);
		// 推定発動回数は T 時点で必要回数（3回）にほぼ一致する。
		expect(result.totalActivations).toBeCloseTo(
			awakeCount +
				(asleepCount / asleepHours) * (expectedHours - awakeHours),
			6,
		);
		expect(result.totalActivations).toBeGreaterThanOrEqual(3);
		// 参考エナジーは起きている時間帯ぶん＋寝ている時間帯ぶんの按分。
		const awakeEnergy = getMemberAwakeEnergy(crew, helpParameter, 0);
		const asleepEnergy =
			stats.berryStrength + stats.skillEnergy - awakeEnergy;
		expect(result.members[0]?.referenceEnergy).toBeCloseTo(
			awakeEnergy +
				asleepEnergy * ((expectedHours - awakeHours) / asleepHours),
			6,
		);
		expect(result.totalReferenceEnergy).toBeCloseTo(
			result.members[0]?.referenceEnergy ?? 0,
			9,
		);
	});

	test("2匹ではどちらの1匹だけより速く、全員同じ時間になる", () => {
		const magnezone = makeItem("Magnezone");
		const magneton = makeItem("Magneton");
		const single1 = calculatePotCrewResult({
			...baseArgs,
			mealCount: 1,
			crew: [magnezone],
		});
		const single2 = calculatePotCrewResult({
			...baseArgs,
			mealCount: 1,
			crew: [magneton],
		});
		const both = calculatePotCrewResult({
			...baseArgs,
			mealCount: 1,
			crew: [magnezone, magneton],
		});
		expect(both.feasible).toBe(true);
		expect(both.hours).not.toBeNull();
		expect(both.hours ?? 0).toBeLessThan(single1.hours ?? 0);
		expect(both.hours ?? 0).toBeLessThan(single2.hours ?? 0);
		expect(both.members.map((member) => member.hours)).toEqual([
			both.hours,
			both.hours,
		]);
		// 手計算：必要発動回数は1匹のときと同じ ceil(20 ÷ 7) = 3回。
		// 2匹とも1回 +7 で、起きている時間帯の発動回数は
		// ジバコイル 2.9578回・レアコイル 2.4333回。
		// 合計 5.3912回 ≥ 3回 なので起きている時間帯の中で解け、
		// T = 3 ÷ (5.3912 ÷ 15.5) = 8.6250… → 8.63。
		expect(both.requiredActivations).toBe(3);
		const awakeA = getMemberAwakeSkillCount(magnezone, helpParameter, 0);
		const awakeB = getMemberAwakeSkillCount(magneton, helpParameter, 0);
		const { awakeHours } = getAwakeAsleepWindow(helpParameter);
		const expectedExact = 3 / ((awakeA + awakeB) / awakeHours);
		const expectedHours = Math.ceil((expectedExact - 1e-9) * 100) / 100;
		expect(both.hours).toBe(expectedHours);
		expect(both.hours).toBeCloseTo(8.63, 2);
	});

	test("容量が足りれば拡張不要で T=0（チケットは容量×1.5）", () => {
		const result = calculatePotCrewResult({
			...baseArgs,
			mealCount: 3,
			baseCapacity: 101,
			crew: [makeItem("Magnezone")],
		});
		expect(result.required).toBe(false);
		expect(result.dayRequirement).toBe(0);
		expect(result.feasible).toBe(true);
		expect(result.hours).toBe(0);
		expect(result.members[0]?.hours).toBe(0);
		expect(result.totalReferenceEnergy).toBe(0);
		// 良いキャンプチケット使用時は 81 × 1.5 = 121（切り捨て）で、
		// 1食101個のこのレシピは拡張不要になる。
		const ticket = calculatePotCrewResult({
			...baseArgs,
			mealCount: 3,
			isGoodCampTicketSet: true,
			crew: [],
		});
		expect(ticket.effectiveCapacity).toBe(121);
		expect(ticket.required).toBe(false);
	});

	test("24時間でも足りなければ到達不能として不足を残す", () => {
		// 3食では必要量 60。必要発動回数は食ごとに
		// ceil(20 ÷ 7) = 3回で合計9回、整数化した目標は 9 × 7 = 63。
		// ジバコイル1匹の最大拡張量は 7 × 4.5799 = 32.06 しかない。
		const crew = makeItem("Magnezone");
		const result = calculatePotCrewResult({
			...baseArgs,
			mealCount: 3,
			crew: [crew],
		});
		expect(result.dayRequirement).toBe(60);
		expect(result.requiredActivations).toBe(9);
		expect(result.feasible).toBe(false);
		expect(result.hours).toBeNull();
		const stats = getMemberSkillStats(crew, helpParameter, 0);
		expect(result.remainingShortfall).toBeCloseTo(
			63 - 7 * stats.skillCount,
			6,
		);
		expect(result.remainingShortfall).toBeGreaterThan(0);
		// メンバーは24時間働いたものとして表示する。
		expect(result.members[0]?.hours).toBe(24);
		// クルーがいなければ不足は必要量そのもの。
		const noCrew = calculatePotCrewResult({
			...baseArgs,
			mealCount: 3,
			crew: [],
		});
		expect(noCrew.feasible).toBe(false);
		expect(noCrew.hours).toBeNull();
		expect(noCrew.remainingShortfall).toBe(60);
		expect(noCrew.members).toEqual([]);
		// 対象外のポケモンはクルーとして扱わない。
		const ineligible = calculatePotCrewResult({
			...baseArgs,
			mealCount: 3,
			crew: [makeItem("Venusaur")],
		});
		expect(ineligible.members).toEqual([]);
		expect(ineligible.remainingShortfall).toBe(60);
	});

	test("必要発動回数は食ごとに切り上げる（必要115・元81・拡張31の例）", () => {
		// みつあつめチョコワッフルは1食115個。容量81では1食あたり
		// 34個不足する。ジバコイル Lv60・スキルLv7 は1回 +31 で、
		// 必要発動回数は食ごとに ceil(34 ÷ 31) = 2回、3食で6回。
		// 従来の小数モデルでは 102 ÷ 31 = 約3.29回ぶんの拡張量で
		// T = 17.25（到達可能）だったが、整数モデルでは1匹の
		// 1日の発動回数（期待値 約4.58回）では6回に届かず到達不能。
		const waffle = recipeByName("みつあつめチョコワッフル");
		const magnezone7 = new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Magnezone",
				level: 60,
				skillLevel: 7,
				ingredient: "AAA",
			}),
		);
		expect(getPotExpansionAmount(magnezone7)).toBe(31);
		const single = calculatePotCrewResult({
			recipe: waffle,
			mealCount: 3,
			baseCapacity: 81,
			isGoodCampTicketSet: false,
			crew: [magnezone7],
			helpParameter,
		});
		expect(single.perMealTotal).toBe(115);
		expect(single.shortfallPerMeal).toBe(34);
		expect(single.dayRequirement).toBe(102);
		expect(single.requiredActivations).toBe(6);
		expect(single.feasible).toBe(false);
		expect(single.hours).toBeNull();
		const stats = getMemberSkillStats(magnezone7, helpParameter, 0);
		// 不足は整数化した目標 6 × 31 = 186 に対して測る。
		expect(single.remainingShortfall).toBeCloseTo(
			186 - 31 * stats.skillCount,
			6,
		);
		// 2匹（レアコイルもスキルLv7で +31）なら合計の発動回数が
		// 6回に届き、到達可能になる。T は基礎値からの手計算と一致。
		const magneton7 = new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Magneton",
				level: 60,
				skillLevel: 7,
				ingredient: "AAA",
			}),
		);
		const both = calculatePotCrewResult({
			recipe: waffle,
			mealCount: 3,
			baseCapacity: 81,
			isGoodCampTicketSet: false,
			crew: [magnezone7, magneton7],
			helpParameter,
		});
		expect(both.requiredActivations).toBe(6);
		expect(both.feasible).toBe(true);
		const awakeA = getMemberAwakeSkillCount(magnezone7, helpParameter, 0);
		const awakeB = getMemberAwakeSkillCount(magneton7, helpParameter, 0);
		const totalA = getMemberSkillStats(magnezone7, helpParameter, 0)
			.skillCount;
		const totalB = getMemberSkillStats(magneton7, helpParameter, 0)
			.skillCount;
		const { awakeHours, asleepHours } = getAwakeAsleepWindow(helpParameter);
		const awakeSum = awakeA + awakeB;
		const asleepSum = totalA - awakeA + (totalB - awakeB);
		// 起きている時間帯の合計（約5.39回）では6回に届かず、
		// 寝ている時間帯に入って解ける。
		expect(awakeSum).toBeLessThan(6);
		const expectedExact =
			awakeHours + (6 - awakeSum) / (asleepSum / asleepHours);
		const expectedHours = Math.ceil((expectedExact - 1e-9) * 100) / 100;
		expect(both.hours).toBe(expectedHours);
		expect(both.totalActivations).toBeGreaterThanOrEqual(6);
	});

	test("拡張量が異なる要員では最小の拡張量で切り上げる", () => {
		// すき焼きカレー（1食101個）・容量81・1食では不足20。
		// ジバコイル（スキルLv7で +31）とマイナン（+5）の2匹では、
		// 最小の拡張量5で切り上げて ceil(20 ÷ 5) = 4回が必要になる
		// （大きい方の31で割ると1回になってしまう）。
		const magnezone7 = new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Magnezone",
				level: 60,
				skillLevel: 7,
				ingredient: "AAA",
			}),
		);
		const result = calculatePotCrewResult({
			...baseArgs,
			mealCount: 1,
			crew: [magnezone7, makeItem("Minun")],
		});
		expect(result.requiredActivations).toBe(4);
		expect(result.feasible).toBe(true);
	});

	test("鍋要員はメイン編成の計算（稼働・効率・供給・ボーナス）に影響しない", () => {
		const parameter = createStrengthParameter({
			recipeLevel: 30,
			recipeBonus: 25,
			fieldBonus: 0,
			event: "none",
			isEnergyAlwaysFull: true,
			sleepScore: 100,
		});
		const items = makeBox();
		const waffle = recipeByName("みつあつめチョコワッフル");
		const args = {
			items,
			recipe: waffle,
			parameter,
			helpParameter,
			mealCount: 3 as const,
			team: items,
		};
		const before = calculateBoxRecipeResult(args);
		// 鍋要員の計算を挟んでも、メインの結果は一切変わらない
		// （鍋要員は独立した参考枠組みで、共有する状態を持たない）。
		calculatePotCrewResult({
			recipe: waffle,
			mealCount: 3,
			baseCapacity: 81,
			isGoodCampTicketSet: false,
			crew: [makeItem("Magnezone"), makeItem("Minun")],
			helpParameter,
		});
		const after = calculateBoxRecipeResult(args);
		expect(after.totalDays).toBe(before.totalDays);
		expect(after.energyPerDay).toBe(before.energyPerDay);
		expect(after.hoursByPokemon).toEqual(before.hoursByPokemon);
		expect(after.shortfall).toEqual(before.shortfall);
		expect(after.teamSkillBonus).toEqual(before.teamSkillBonus);
		expect(after.teamSkillBonusEnergy).toBe(before.teamSkillBonusEnergy);
		expect(after.totalEnergy).toBe(before.totalEnergy);
		expect(after.helpBonusCount).toBe(before.helpBonusCount);
	});

	test("合計稼働時間（人時）は T × 人数で、到達不能・不要時は hours に倣う", () => {
		// 1匹：人時は T そのもの。
		const single = calculatePotCrewResult({
			...baseArgs,
			mealCount: 1,
			crew: [makeItem("Magnezone")],
		});
		expect(single.hours).not.toBeNull();
		expect(single.totalCrewHours).toBe(single.hours);
		// 2匹：人時は T × 2。
		const both = calculatePotCrewResult({
			...baseArgs,
			mealCount: 1,
			crew: [makeItem("Magnezone"), makeItem("Magneton")],
		});
		expect(both.hours).not.toBeNull();
		expect(both.totalCrewHours).toBeCloseTo((both.hours ?? 0) * 2, 9);
		// 拡張が不要なときは 0。
		const notRequired = calculatePotCrewResult({
			...baseArgs,
			mealCount: 3,
			baseCapacity: 101,
			crew: [makeItem("Magnezone")],
		});
		expect(notRequired.required).toBe(false);
		expect(notRequired.totalCrewHours).toBe(0);
		// 要員がいない（到達不能）ときは null。
		const noCrew = calculatePotCrewResult({
			...baseArgs,
			mealCount: 1,
			crew: [],
		});
		expect(noCrew.hours).toBeNull();
		expect(noCrew.totalCrewHours).toBeNull();
		// 24時間でも届かない（到達不能）ときも null。
		const infeasible = calculatePotCrewResult({
			...baseArgs,
			mealCount: 3,
			crew: [makeItem("Magnezone")],
		});
		expect(infeasible.feasible).toBe(false);
		expect(infeasible.hours).toBeNull();
		expect(infeasible.totalCrewHours).toBeNull();
	});
});

describe("鍋要員の保存（PokedayPotTeams）", () => {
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

	test("保存と読み込みが往復する", () => {
		const magnezone = makeItem("Magnezone");
		const minun = makeItem("Minun");
		const teams: PotTeams = {
			いあいぎりすき焼きカレー: [magnezone.serialize(), null],
			みつあつめチョコワッフル: [minun.serialize(), magnezone.serialize()],
		};
		savePotTeams(teams);
		expect(globalThis.localStorage.getItem(POKEDAY_POT_TEAMS_STORAGE_KEY)).not.toBeNull();
		expect(loadPotTeams()).toEqual(teams);
		// 壊れた保存データは空として扱う。
		globalThis.localStorage.setItem(POKEDAY_POT_TEAMS_STORAGE_KEY, "not json");
		expect(loadPotTeams()).toEqual({});
	});

	test("resolvePotTeam はチェック済みボックスから枠順に解決し、重複は1匹にする", () => {
		const magnezone = makeItem("Magnezone");
		const minun = makeItem("Minun");
		const resolved = resolvePotTeam(
			[magnezone.serialize(), minun.serialize()],
			[magnezone, minun],
		);
		expect(resolved.map((item) => item.iv.pokemonName)).toEqual([
			"Magnezone",
			"Minun",
		]);
		// ボックスにない（チェックOFF・削除）ものはその場で落とす。
		expect(resolvePotTeam([magnezone.serialize(), minun.serialize()], [magnezone])).toEqual([
			magnezone,
		]);
		// 同じシリアライズ文字列の重複は1匹として扱う。
		expect(
			resolvePotTeam(
				[magnezone.serialize(), magnezone.serialize()],
				[magnezone],
			),
		).toHaveLength(1);
		expect(resolvePotTeam(undefined, [magnezone])).toEqual([]);
	});

	test("prunePotTeams はボックスにいないポケモンを落とし、チェックOFFでは落とさない", () => {
		const magnezone = makeItem("Magnezone");
		const minun = makeItem("Minun");
		const teams: PotTeams = {
			いあいぎりすき焼きカレー: [magnezone.serialize(), minun.serialize()],
		};
		// チェックOFF（候補フラグだけ false）では落とさない。
		const unchecked: BoxEntry[] = [
			{ item: magnezone, enabled: false },
			{ item: minun, enabled: true },
		];
		expect(prunePotTeams(teams, unchecked)).toBe(teams);
		// ボックスから消えたら枠が null になる。
		const entries: BoxEntry[] = [{ item: minun, enabled: true }];
		expect(prunePotTeams(teams, entries)).toEqual({
			いあいぎりすき焼きカレー: [null, minun.serialize()],
		});
		// 全員消えたらキーごと消える。
		expect(prunePotTeams(teams, [])).toEqual({});
	});

	test("migratePotTeams は編集した項目の参照を書き換える", () => {
		const entries: BoxEntry[] = [
			{ item: makeItem("Magnezone"), enabled: true },
			{ item: makeItem("Minun"), enabled: true },
		];
		const teams: PotTeams = {
			いあいぎりすき焼きカレー: [entries[0]!.item.serialize(), null],
		};
		const edited = updateBoxEntry(entries[0]!, {
			...boxEntryToFormValues(entries[0]!),
			level: 30,
		});
		const nextEntries = [edited, entries[1]!];
		const migrated = migratePotTeams(teams, entries, nextEntries);
		expect(migrated["いあいぎりすき焼きカレー"]).toEqual([
			edited.item.serialize(),
			null,
		]);
		// 件数が変わる変更では移行しない。
		expect(migratePotTeams(teams, entries, entries.slice(1))).toBe(teams);
		// 何も変わらなければ同じオブジェクトを返す。
		expect(migratePotTeams(teams, entries, entries)).toBe(teams);
	});
});

describe("本隊の鍋拡張クレジット", () => {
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
	const waffle = recipeByName("みつあつめチョコワッフル");
	const sukiyaki = recipeByName("いあいぎりすき焼きカレー");

	test("既知のボックス（鍋拡張スキル持ちなし）ではクレジットは0", () => {
		const result = calculateBoxRecipeResult({
			items: makeBox(),
			recipe: waffle,
			parameter,
			helpParameter,
			mealCount: 3,
		});
		expect(result.potExpansionCredit).toBe(0);
	});

	test("ジバコイル単独チーム：24時間フル稼働でクレジット＝7×発動回数", () => {
		const magnezone = new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Magnezone",
				level: 60,
				skillLevel: 1,
				ingredient: "AAA",
			}),
		);
		const result = calculateBoxRecipeResult({
			items: [magnezone],
			recipe: waffle,
			parameter,
			helpParameter,
			mealCount: 3,
			team: [magnezone],
		});
		// オイル担当として24時間働き切る（他食材が集まらず未達）。
		expect(result.hoursByPokemon).toEqual([24]);
		// 手計算：クレジット = 1回あたりの拡張量7 × 24時間の発動回数。
		const stats = getMemberSkillStats(magnezone, helpParameter, 0);
		expect(result.potExpansionCredit).toBeCloseTo(7 * stats.skillCount, 6);
		expect(result.potExpansionCredit).toBeCloseTo(32.059, 2);

		// 鍋要員に渡すと、必要量102からクレジットぶんが差し引かれる。
		// （ワッフル3食の必要量102はクルー2匹の上限約58でも届かない
		// ため、ここでは不足量の変化で確かめる。まかない切る場合の
		// T = 0 はマイナンのテストで確認する。）
		// 不足量は整数化した目標（必要発動回数 × 最小の拡張量7）に
		// 対して測る：クレジットなしでは食ごとに ceil(34 ÷ 7) = 5回
		// で目標 15 × 7 = 105、クレジット 32.06 を引くと1食あたり
		// 約23.31 で ceil(23.31 ÷ 7) = 4回、目標 12 × 7 = 84。
		// そのため不足量の減り幅はクレジットそのものではなく
		// 目標の差（105 − 84 = 21）になる。
		const crewItems = [makeItem("Magnezone"), makeItem("Magneton")];
		const without = calculatePotCrewResult({
			recipe: waffle,
			mealCount: 3,
			baseCapacity: 81,
			isGoodCampTicketSet: false,
			crew: crewItems,
			helpParameter,
		});
		const withCredit = calculatePotCrewResult({
			recipe: waffle,
			mealCount: 3,
			baseCapacity: 81,
			isGoodCampTicketSet: false,
			crew: crewItems,
			helpParameter,
			mainTeamCredit: result.potExpansionCredit,
		});
		expect(withCredit.dayRequirement).toBe(102);
		expect(withCredit.mainTeamCredit).toBeCloseTo(
			result.potExpansionCredit,
			6,
		);
		expect(withCredit.crewRequirement).toBeCloseTo(
			102 - result.potExpansionCredit,
			6,
		);
		expect(without.feasible).toBe(false);
		expect(withCredit.feasible).toBe(false);
		expect(without.requiredActivations).toBe(15);
		expect(withCredit.requiredActivations).toBe(12);
		const crewMaxExpansion =
			7 *
			(getMemberSkillStats(crewItems[0]!, helpParameter, 0).skillCount +
				getMemberSkillStats(crewItems[1]!, helpParameter, 0).skillCount);
		expect(without.remainingShortfall).toBeCloseTo(
			105 - crewMaxExpansion,
			6,
		);
		expect(withCredit.remainingShortfall).toBeCloseTo(
			84 - crewMaxExpansion,
			6,
		);
	});

	test("マイナン単独チーム：クレジットだけで必要量をまかなうとクルー時間は0", () => {
		const minun = new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Minun",
				level: 60,
				skillLevel: 1,
				ingredient: "AAA",
			}),
		);
		const result = calculateBoxRecipeResult({
			items: [minun],
			recipe: sukiyaki,
			parameter,
			helpParameter,
			mealCount: 1,
			team: [minun],
		});
		// ハチミツ担当として24時間働き切る。
		expect(result.hoursByPokemon).toEqual([24]);
		// 手計算：クレジット = 1回あたりの拡張量5 × 24時間の発動回数。
		const stats = getMemberSkillStats(minun, helpParameter, 0);
		expect(result.potExpansionCredit).toBeCloseTo(5 * stats.skillCount, 6);
		expect(result.potExpansionCredit).toBeCloseTo(23.31, 2);

		// すき焼きカレーは1食101個。容量95なら必要量は6で、
		// クレジット23.31だけで十分まかなえる。
		const pot = calculatePotCrewResult({
			recipe: sukiyaki,
			mealCount: 1,
			baseCapacity: 95,
			isGoodCampTicketSet: false,
			crew: [makeItem("Magneton")],
			helpParameter,
			mainTeamCredit: result.potExpansionCredit,
		});
		expect(pot.dayRequirement).toBe(6);
		expect(pot.mainTeamCredit).toBe(6);
		expect(pot.crewRequirement).toBe(0);
		expect(pot.required).toBe(true);
		expect(pot.feasible).toBe(true);
		expect(pot.hours).toBe(0);
		expect(pot.remainingShortfall).toBe(0);
		expect(pot.members.every((member) => member.hours === 0)).toBe(true);
	});

	test("クレジット省略時は従来どおり（回帰）", () => {
		const pot = calculatePotCrewResult({
			recipe: waffle,
			mealCount: 3,
			baseCapacity: 81,
			isGoodCampTicketSet: false,
			crew: [makeItem("Magneton")],
			helpParameter,
		});
		expect(pot.mainTeamCredit).toBe(0);
		expect(pot.crewRequirement).toBe(pot.dayRequirement);
	});
});

describe("本隊の料理チャンス持ちの切り出し（mainTeamChanceSources）", () => {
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
	const stew = recipeByName("めざめるパワーシチュー");
	const waffle = recipeByName("みつあつめチョコワッフル");

	test("既知のボックス（チャンス持ちなし）では空配列", () => {
		const result = calculateBoxRecipeResult({
			items: makeBox(),
			recipe: waffle,
			parameter,
			helpParameter,
			mealCount: 3,
		});
		expect(result.mainTeamChanceSources).toEqual([]);
	});

	test("ジジーロンが本隊にいると、量・レート・割り当て時間が切り出される", () => {
		const drampa = new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Drampa",
				level: 60,
				skillLevel: 6,
				ingredient: "AAA",
			}),
		);
		const result = calculateBoxRecipeResult({
			items: [drampa],
			recipe: stew,
			parameter,
			helpParameter,
			mealCount: 3,
			team: [drampa],
		});
		expect(result.mainTeamChanceSources).toHaveLength(1);
		const source = result.mainTeamChanceSources[0]!;
		// 料理チャンスS Lv6 → +10%/回。
		expect(source.amount).toBe(10);
		expect(source.item).toBe(drampa);
		// 割り当て時間は本隊の計算の割り当てそのもの。
		expect(source.hours).toBe(result.hoursByPokemon[0]);
		expect(source.hours).toBeGreaterThan(0);
		// レート × 割り当て時間（時間帯で按分）が、その時間内の
		// 推定発動回数になる。
		const { awakeHours, asleepHours } = getAwakeAsleepWindow(helpParameter);
		const activations =
			source.awakeRate * Math.min(source.hours, awakeHours) +
			source.asleepRate * Math.max(0, source.hours - awakeHours);
		const awakeCount = getMemberAwakeSkillCount(drampa, helpParameter, 0);
		const stats = getMemberSkillStats(drampa, helpParameter, 0);
		const expectedActivations =
			(awakeCount / awakeHours) * Math.min(source.hours, awakeHours) +
			((stats.skillCount - awakeCount) / asleepHours) *
				Math.max(0, source.hours - awakeHours);
		expect(activations).toBeCloseTo(expectedActivations, 9);
		expect(activations).toBeGreaterThan(0);
		expect(activations).toBeLessThanOrEqual(stats.skillCount + 1e-9);

		// 切り出しをチャンス計算に渡すと、本隊分が独立に出る。
		const finalEnergy = getRecipeFinalEnergy(stew, parameter);
		const chance = calculateChanceCrewResult({
			finalEnergy,
			crew: [],
			targetActivations: 3,
			helpParameter,
			mainTeamChance: result.mainTeamChanceSources,
		});
		expect(chance.mainChanceGain).toBeGreaterThan(0);
		expect(chance.mainTeamMembers).toHaveLength(1);
		expect(chance.mainTeamActivations).toBeCloseTo(activations, 6);
	});
});

describe("getTastyChanceAmount（料理チャンスの量）", () => {
	test("料理チャンスSはスキル値（Lv1=4、Lv6=10）", () => {
		expect(getTastyChanceAmount(makeItem("Dedenne"))).toBe(4);
		const lv6 = new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Dedenne",
				level: 60,
				skillLevel: 6,
				ingredient: "AAA",
			}),
		);
		expect(getTastyChanceAmount(lv6)).toBe(10);
		expect(isChanceCrewCandidate(lv6)).toBe(true);
	});

	test("ビルドアップはサブ値（Lv1=1、Lv7=5）(e)", () => {
		expect(getTastyChanceAmount(makeItem("Heracross"))).toBe(1);
		const lv7 = new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Heracross",
				level: 60,
				skillLevel: 7,
				ingredient: "AAA",
			}),
		);
		expect(getTastyChanceAmount(lv7)).toBe(5);
	});

	test("マジカルフレイムはサブ値（Lv1=1）", () => {
		expect(getTastyChanceAmount(makeItem("Mismagius"))).toBe(1);
	});

	test("対象外のスキルは null", () => {
		expect(getTastyChanceAmount(makeItem("Venusaur"))).toBeNull();
		expect(getTastyChanceAmount(makeItem("Magnezone"))).toBeNull();
		expect(isChanceCrewCandidate(makeItem("Venusaur"))).toBe(false);
	});
});

/** 大成功の期待値を経路の全数え上げで計算する独立した検算用。
 * bonusCap = null のとき上限なし。 */
function enumerateGreatSuccessGain(args: {
	finalEnergy: number;
	/** 食事k（0始まり）までに積み上がるボーナス（開始ボーナス込み）。 */
	accrualAtMeal: number[];
	/** 食事kからk+1までの間に積み上がるボーナス。 */
	intervalAccrual: number[];
	bonusCap: number | null;
}): number {
	const cap = (bonus: number): number =>
		args.bonusCap === null ? bonus : Math.min(bonus, args.bonusCap);
	let total = 0;
	const walk = (meal: number, bonus: number, probability: number): void => {
		const p = Math.min(10 + cap(bonus), 80) / 100;
		total += probability * p * args.finalEnergy;
		if (meal >= 2) {
			return;
		}
		const interval = args.intervalAccrual[meal] ?? 0;
		// 大成功：リセットされて区間の分だけが残る。
		walk(meal + 1, interval, probability * p);
		// 失敗：積み上がったまま区間の分が増える。
		walk(meal + 1, cap(bonus) + interval, probability * (1 - p));
	};
	walk(0, args.accrualAtMeal[0] ?? 0, 1);
	return total;
}

describe("calculateChanceCrewResult（料理チャンス要員）", () => {
	const helpParameter = createPokedayHelpParameterWith({
		helpBonusCount: 0,
		baseParameter: { event: "none" },
	});
	const finalEnergy = recipeByName("みつあつめチョコワッフル").baseEnergy;

	function makeDedenne(skillLevel: number, trigger = false): PokemonBoxItem {
		return new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Dedenne",
				level: 60,
				skillLevel,
				ingredient: "AAA",
				...(trigger
					? {
							subSkills: new SubSkillList({
								lv25: new SubSkill("Skill Trigger S"),
								lv50: new SubSkill("Skill Trigger M"),
							}),
						}
					: {}),
			}),
		);
	}

	test("(a) デデンネ1匹・目標1回：経路の閉形式と一致する", () => {
		// 手計算（Lv60・スキルLv6・+10%/回、おてボ0）：
		// 起きている時間帯の発動回数 ≈ 2.7188回 / 15.5時間
		// → レート r ≈ 0.17541回/時。目標1回に届くのは
		// T = ceil(1 / r) ≈ 5.71時間（朝食2時と昼食8時の間）。
		// 蓄積 B(t) = 10 × r × min(t, T)：
		//   B(2) ≈ 3.508 → 朝食の成功率 p1 ≈ 13.51%
		//   B(8) = B(14) ≈ 10.02（T で発動が止まる）
		//   区間 (2→8) の増加 ≈ 6.51、(8→14) は 0。
		// 8通りの経路を数えると E[成功率の合計] ≈ 0.5071 で、
		// 増加期待値 ≈ (0.5071 − 0.3) × 最終エナジー。
		const dedenne = makeDedenne(6);
		const result = calculateChanceCrewResult({
			finalEnergy,
			crew: [dedenne],
			targetActivations: 1,
			helpParameter,
		});
		const { awakeHours } = getAwakeAsleepWindow(helpParameter);
		const awakeCount = getMemberAwakeSkillCount(dedenne, helpParameter, 0);
		const rate = awakeCount / awakeHours;
		const expectedHours =
			Math.ceil((1 / rate - 1e-9) * 100) / 100;
		expect(result.targetReached).toBe(true);
		expect(result.hours).toBeCloseTo(expectedHours, 6);
		expect(result.hours).toBeGreaterThan(2);
		expect(result.hours).toBeLessThan(8);
		expect(result.totalActivations).toBeCloseTo(rate * result.hours, 6);
		expect(result.carryoverBonus).toBe(0);
		const accrualAt = (t: number): number =>
			10 * rate * Math.min(t, result.hours);
		const expected = enumerateGreatSuccessGain({
			finalEnergy,
			accrualAtMeal: [accrualAt(2), accrualAt(8), accrualAt(14)],
			intervalAccrual: [accrualAt(8) - accrualAt(2), accrualAt(14) - accrualAt(8)],
			bonusCap: 70,
		});
		expect(result.expectedGainWithCrew).toBeCloseTo(expected, 4);
		expect(result.expectedGainWithout).toBeCloseTo(0.3 * finalEnergy, 6);
		expect(result.incrementalGain).toBeCloseTo(
			expected - 0.3 * finalEnergy,
			4,
		);
		expect(result.incrementalGain).toBeGreaterThan(0.2 * finalEnergy);
		expect(result.incrementalGain).toBeLessThan(0.21 * finalEnergy);
		// 稼働効率 = 増加期待値 ÷（合計稼働時間 ÷ 24）。
		expect(result.totalCrewHours).toBeCloseTo(result.hours, 6);
		expect(result.gainPerWorkDay).toBeCloseTo(
			(result.incrementalGain / result.totalCrewHours) * 24,
			4,
		);
		expect(result.members).toHaveLength(1);
		expect(result.members[0]?.chancePerActivation).toBe(10);
		expect(result.members[0]?.hours).toBe(result.hours);
	});

	test("(b) 上限：蓄積が+70%を超える状況でも成功率は80%で頭打ちになる", () => {
		// スキル確率アップ持ちデデンネ2匹（各 +10%/回）。
		// 夕食までの蓄積は +70% を超えるが、ゲーム内では
		// ボーナスは +70% で切り捨てられ、成功率は最大80%。
		// （成功率側にも min(10 + 蓄積, 80) の上限があるため、
		// 蓄積の切り捨ては期待値を変えないこともあわせて確かめる。）
		const crew = [makeDedenne(6, true), makeDedenne(6, true)];
		const result = calculateChanceCrewResult({
			finalEnergy,
			crew,
			targetActivations: 30,
			helpParameter,
		});
		expect(result.targetReached).toBe(false);
		expect(result.hours).toBe(24);
		// 原始値からの検算：各メンバーの発動回数（区分レート）。
		const { awakeHours, asleepHours } = getAwakeAsleepWindow(helpParameter);
		const accrualAt = (t: number): number =>
			crew.reduce((sum, item) => {
				const stats = getMemberSkillStats(item, helpParameter, 0);
				const awakeCount = getMemberAwakeSkillCount(item, helpParameter, 0);
				const asleepCount = stats.skillCount - awakeCount;
				const activations =
					(awakeCount / awakeHours) * Math.min(t, awakeHours) +
					(asleepCount / asleepHours) * Math.max(0, t - awakeHours);
				return sum + 10 * activations;
			}, 0);
		const carryover = accrualAt(24) - accrualAt(14);
		expect(result.carryoverBonus).toBeCloseTo(carryover, 6);
		expect(result.carryoverBonus).toBeGreaterThan(40);
		const capped = enumerateGreatSuccessGain({
			finalEnergy,
			accrualAtMeal: [
				carryover + accrualAt(2),
				carryover + accrualAt(8),
				carryover + accrualAt(14),
			],
			intervalAccrual: [accrualAt(8) - accrualAt(2), accrualAt(14) - accrualAt(8)],
			bonusCap: 70,
		});
		const uncapped = enumerateGreatSuccessGain({
			finalEnergy,
			accrualAtMeal: [
				carryover + accrualAt(2),
				carryover + accrualAt(8),
				carryover + accrualAt(14),
			],
			intervalAccrual: [accrualAt(8) - accrualAt(2), accrualAt(14) - accrualAt(8)],
			bonusCap: null,
		});
		expect(result.expectedGainWithCrew).toBeCloseTo(capped, 4);
		// 前提の確認：夕食時点の素の蓄積（持ち越し込み）は +70% を超えている。
		expect(carryover + accrualAt(14)).toBeGreaterThan(70);
		// 蓄積を切り捨てない数え上げとも一致する（成功率の上限80%が
		// 先に効くため、+70% 超の蓄積は期待値に影響しない）。
		expect(uncapped).toBeCloseTo(capped, 4);
		// 成功率は最大80%なので、3食の期待値は 3 × 0.8 × 最終エナジーが上限。
		expect(result.expectedGainWithCrew).toBeLessThanOrEqual(
			2.4 * finalEnergy + 1e-6,
		);
	});

	test("(c) 持ち越し：T > 14 のとき開始ボーナスが付き、T ≤ 14 では付かない", () => {
		const dedenne = makeDedenne(6);
		const { awakeHours, asleepHours } = getAwakeAsleepWindow(helpParameter);
		const rate =
			getMemberAwakeSkillCount(dedenne, helpParameter, 0) / awakeHours;
		// 目標3回：T ≈ 3 / r ≈ 17.1時間 > 14。
		const late = calculateChanceCrewResult({
			finalEnergy,
			crew: [dedenne],
			targetActivations: 3,
			helpParameter,
		});
		expect(late.targetReached).toBe(true);
		expect(late.hours).toBeGreaterThan(14);
		// 持ち越し = 夕食後（14時→T）の蓄積。原始値と T から導く。
		const stats = getMemberSkillStats(dedenne, helpParameter, 0);
		const asleepRate =
			(stats.skillCount -
				getMemberAwakeSkillCount(dedenne, helpParameter, 0)) /
			asleepHours;
		const activationsAt = (t: number): number =>
			rate * Math.min(t, awakeHours) +
			asleepRate * Math.max(0, t - awakeHours);
		expect(late.carryoverBonus).toBeCloseTo(
			10 * (activationsAt(late.hours) - activationsAt(14)),
			6,
		);
		expect(late.carryoverBonus).toBeGreaterThan(5);
		expect(late.carryoverBonus).toBeLessThan(6);
		// 目標2回：T ≈ 11.4時間 ≤ 14 なので持ち越しなし。
		const early = calculateChanceCrewResult({
			finalEnergy,
			crew: [dedenne],
			targetActivations: 2,
			helpParameter,
		});
		expect(early.hours).toBeLessThanOrEqual(14);
		expect(early.carryoverBonus).toBe(0);
		// 開始ボーナスがある分、朝食の成功率が上がり増加期待値も大きい。
		expect(late.incrementalGain).toBeGreaterThan(early.incrementalGain);
	});

	test("(d) クルーなし・目標未達のケース", () => {
		const empty = calculateChanceCrewResult({
			finalEnergy,
			crew: [],
			targetActivations: 3,
			helpParameter,
		});
		expect(empty.hours).toBe(0);
		expect(empty.totalActivations).toBe(0);
		expect(empty.incrementalGain).toBe(0);
		expect(empty.gainPerWorkDay).toBeNull();
		expect(empty.members).toEqual([]);
		// 対象外のポケモンだけでも同じ。
		const ineligible = calculateChanceCrewResult({
			finalEnergy,
			crew: [makeItem("Venusaur")],
			targetActivations: 3,
			helpParameter,
		});
		expect(ineligible.members).toEqual([]);
		expect(ineligible.incrementalGain).toBe(0);
		// 発動回数の少ないマニューラ（料理チャンスS）で目標30回は
		// 24時間でも届かない：T = 24・到達不能の印・実発動回数で計算。
		const weavile = makeItem("Weavile");
		const unmet = calculateChanceCrewResult({
			finalEnergy,
			crew: [weavile],
			targetActivations: 30,
			helpParameter,
		});
		expect(unmet.targetReached).toBe(false);
		expect(unmet.hours).toBe(24);
		const stats = getMemberSkillStats(weavile, helpParameter, 0);
		expect(unmet.totalActivations).toBeCloseTo(stats.skillCount, 6);
		expect(unmet.incrementalGain).toBeGreaterThan(0);
	});

	test("(e) ビルドアップ持ちはサブ値（+1%/回）で計算される", () => {
		const heracross = makeItem("Heracross");
		const result = calculateChanceCrewResult({
			finalEnergy,
			crew: [heracross],
			targetActivations: 1,
			helpParameter,
		});
		expect(result.members[0]?.chancePerActivation).toBe(1);
		expect(result.targetReached).toBe(true);
		expect(result.incrementalGain).toBeGreaterThan(0);
		// +1%/回では増加は小さい（料理チャンスS Lv6 の +10%/回より明確に小さい）。
		const dedenne = calculateChanceCrewResult({
			finalEnergy,
			crew: [makeDedenne(6)],
			targetActivations: 1,
			helpParameter,
		});
		expect(result.incrementalGain).toBeLessThan(dedenne.incrementalGain);
	});

	/** 本隊のチャンス持ちの切り出しを手組みする
	 * （calculateBoxRecipeResult の mainTeamChanceSources と
	 * 同じ前提。ここではおてボ0で作る）。 */
	function makeMainSource(
		item: PokemonBoxItem,
		hours: number,
	): MainTeamChanceSource {
		const stats = getMemberSkillStats(item, helpParameter, 0);
		const awakeCount = getMemberAwakeSkillCount(item, helpParameter, 0);
		const asleepCount = Math.max(0, stats.skillCount - awakeCount);
		const { awakeHours, asleepHours } = getAwakeAsleepWindow(helpParameter);
		return {
			item,
			amount: getTastyChanceAmount(item) ?? 0,
			awakeRate: awakeHours > 0 ? awakeCount / awakeHours : 0,
			asleepRate: asleepHours > 0 ? asleepCount / asleepHours : 0,
			hours,
		};
	}
	/** 本隊の蓄積 B_main(t)（割り当て時間で止まる）。 */
	function mainAccrualOf(
		source: MainTeamChanceSource,
	): (t: number) => number {
		const { awakeHours } = getAwakeAsleepWindow(helpParameter);
		return (t: number) => {
			const stopped = Math.min(t, source.hours);
			const activations =
				source.awakeRate * Math.min(stopped, awakeHours) +
				source.asleepRate * Math.max(0, stopped - awakeHours);
			return source.amount * activations;
		};
	}

	test("(f) 本隊のみ（要員なし）：mainOnly が数え上げと一致し、本隊分が独立に出る", () => {
		const dedenne = makeDedenne(6);
		const source = makeMainSource(dedenne, 24);
		const result = calculateChanceCrewResult({
			finalEnergy,
			crew: [],
			targetActivations: 3,
			helpParameter,
			mainTeamChance: [source],
		});
		// 要員はいない（限界貢献は0、効率は出ない）。
		expect(result.members).toEqual([]);
		expect(result.hours).toBe(0);
		expect(result.incrementalGain).toBe(0);
		expect(result.gainPerWorkDay).toBeNull();
		// 本隊分は base より大きく、独立した値として出る。
		expect(result.expectedGainWithMainTeam).toBeGreaterThan(
			result.expectedGainWithout,
		);
		expect(result.mainChanceGain).toBeCloseTo(
			result.expectedGainWithMainTeam - result.expectedGainWithout,
			9,
		);
		expect(result.mainChanceGain).toBeGreaterThan(0);
		// 要員がいないので「本隊＋要員」=「本隊のみ」。
		expect(result.expectedGainWithCrew).toBe(
			result.expectedGainWithMainTeam,
		);
		// 数え上げとの照合（本隊の蓄積＋持ち越し）。
		const accrualAt = mainAccrualOf(source);
		const carryover = accrualAt(24) - accrualAt(14);
		const expected = enumerateGreatSuccessGain({
			finalEnergy,
			accrualAtMeal: [
				carryover + accrualAt(2),
				carryover + accrualAt(8),
				carryover + accrualAt(14),
			],
			intervalAccrual: [
				accrualAt(8) - accrualAt(2),
				accrualAt(14) - accrualAt(8),
			],
			bonusCap: 70,
		});
		expect(result.expectedGainWithMainTeam).toBeCloseTo(expected, 4);
		expect(result.carryoverBonus).toBeCloseTo(carryover, 6);
		// 本隊の発動回数・積み上げの表示値（24時間フル稼働）。
		const stats = getMemberSkillStats(dedenne, helpParameter, 0);
		expect(result.mainTeamActivations).toBeCloseTo(stats.skillCount, 6);
		expect(result.mainTeamAccrual).toBeCloseTo(10 * stats.skillCount, 6);
		expect(result.mainTeamMembers).toHaveLength(1);
		expect(result.mainTeamMembers[0]?.chancePerActivation).toBe(10);
		expect(result.mainTeamMembers[0]?.hours).toBe(24);
		// 食事ごとの累積（開始ボーナス込み）は増えていく。
		expect(result.mainTeamAccrualAtMeals[0]).toBeCloseTo(
			carryover + accrualAt(2),
			6,
		);
		expect(result.mainTeamAccrualAtMeals[2]).toBeGreaterThan(
			result.mainTeamAccrualAtMeals[0] ?? 0,
		);
	});

	test("(g) 本隊＋要員：要員の増加期待値・稼働効率は限界貢献になる", () => {
		const source = makeMainSource(makeDedenne(6), 24);
		const crewItem = makeDedenne(6);
		const result = calculateChanceCrewResult({
			finalEnergy,
			crew: [crewItem],
			targetActivations: 1,
			helpParameter,
			mainTeamChance: [source],
		});
		expect(result.mainChanceGain).toBeGreaterThan(0);
		// 限界貢献の定義そのもの（本隊＋要員 − 本隊のみ）。
		expect(result.incrementalGain).toBeCloseTo(
			result.expectedGainWithCrew - result.expectedGainWithMainTeam,
			9,
		);
		// 分解：本隊分 ＋ 要員の限界貢献 = 本隊＋要員 − base。
		expect(result.mainChanceGain + result.incrementalGain).toBeCloseTo(
			result.expectedGainWithCrew - result.expectedGainWithout,
			6,
		);
		// 稼働効率は限界貢献 ÷ 要員人時。本隊分まで要員の効率に
		// 混ぜると、本隊分だけ大きくなる。
		expect(result.totalCrewHours).toBeGreaterThan(0);
		expect(result.gainPerWorkDay).toBeCloseTo(
			(result.incrementalGain / result.totalCrewHours) * 24,
			4,
		);
		const creditedWithMain =
			((result.expectedGainWithCrew - result.expectedGainWithout) /
				result.totalCrewHours) *
			24;
		expect(result.gainPerWorkDay).toBeLessThan(creditedWithMain);
		// 本隊がいない場合の要員の増加（従来値）とは別物になる。
		const withoutMain = calculateChanceCrewResult({
			finalEnergy,
			crew: [crewItem],
			targetActivations: 1,
			helpParameter,
		});
		expect(withoutMain.mainChanceGain).toBe(0);
		expect(withoutMain.incrementalGain).not.toBeCloseTo(
			result.incrementalGain,
			4,
		);
	});

	test("(h) 本隊の発動は割り当て時間で止まる", () => {
		const dedenne = makeDedenne(6);
		// 割り当て1時間：朝食（2時間目）より前に止まる。
		const source = makeMainSource(dedenne, 1);
		const result = calculateChanceCrewResult({
			finalEnergy,
			crew: [],
			targetActivations: 3,
			helpParameter,
			mainTeamChance: [source],
		});
		const accrualAt = mainAccrualOf(source);
		const stoppedAccrual = accrualAt(1);
		expect(stoppedAccrual).toBeGreaterThan(0);
		// 積み上げは1時間時点のまま全食事で一定。持ち越しもない。
		expect(result.mainTeamAccrual).toBeCloseTo(stoppedAccrual, 6);
		for (const mealAccrual of result.mainTeamAccrualAtMeals) {
			expect(mealAccrual).toBeCloseTo(stoppedAccrual, 6);
		}
		expect(result.carryoverBonus).toBe(0);
		const { awakeHours } = getAwakeAsleepWindow(helpParameter);
		expect(result.mainTeamActivations).toBeCloseTo(
			getMemberAwakeSkillCount(dedenne, helpParameter, 0) / awakeHours,
			6,
		);
		// mainOnly は「全食事で同じ蓄積・区間の増加0」の数え上げと一致。
		const expected = enumerateGreatSuccessGain({
			finalEnergy,
			accrualAtMeal: [stoppedAccrual, stoppedAccrual, stoppedAccrual],
			intervalAccrual: [0, 0],
			bonusCap: 70,
		});
		expect(result.expectedGainWithMainTeam).toBeCloseTo(expected, 4);
		expect(result.mainChanceGain).toBeGreaterThan(0);
	});

	test("(i) 本隊の指定がなければ従来と完全に同じ（本隊分は0）", () => {
		const result = calculateChanceCrewResult({
			finalEnergy,
			crew: [makeDedenne(6)],
			targetActivations: 1,
			helpParameter,
		});
		expect(result.mainChanceGain).toBe(0);
		expect(result.expectedGainWithMainTeam).toBe(
			result.expectedGainWithout,
		);
		expect(result.mainTeamMembers).toEqual([]);
		expect(result.mainTeamActivations).toBe(0);
		expect(result.mainTeamAccrual).toBe(0);
		expect(result.mainTeamAccrualAtMeals).toEqual([0, 0, 0]);
		// 限界貢献 = 従来の増加期待値（本隊＋要員 − base）。
		expect(result.incrementalGain).toBeCloseTo(
			result.expectedGainWithCrew - result.expectedGainWithout,
			9,
		);
	});
});

describe("マジカルフレイムの扱い（鍋隊のみ・チャンスは鍋隊から反映）", () => {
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
	const waffle = recipeByName("みつあつめチョコワッフル");
	const finalEnergy = getRecipeFinalEnergy(waffle, parameter);
	const mismagius7 = () =>
		new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Mismagius",
				level: 60,
				skillLevel: 7,
				ingredient: "AAA",
			}),
		);
	const dedenne6 = () =>
		new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Dedenne",
				level: 60,
				skillLevel: 6,
				ingredient: "AAA",
			}),
		);
	/** 鍋隊にムウマージを置いた結果（ワッフル×1・鍋81で T が立つ）。 */
	const potWithMismagius = () =>
		calculatePotCrewResult({
			recipe: waffle,
			mealCount: 1,
			baseCapacity: 81,
			isGoodCampTicketSet: false,
			crew: [mismagius7()],
			helpParameter,
		});

	test("チャンス要員としては選べない（候補・量ともに落ちる）が、チャンス量自体は残る", () => {
		const mismagius = mismagius7();
		expect(getTastyChanceAmount(mismagius)).toBe(5);
		expect(getChanceCrewAmount(mismagius)).toBeNull();
		expect(isChanceCrewCandidate(mismagius)).toBe(false);
		expect(isChanceCrewCandidate(dedenne6())).toBe(true);
	});

	test("保存済みのマジカルフレイムはチャンス要員の計算から除外される", () => {
		const result = calculateChanceCrewResult({
			finalEnergy,
			crew: [mismagius7()],
			targetActivations: 3,
			helpParameter,
		});
		expect(result.members).toEqual([]);
		expect(result.totalActivations).toBe(0);
		expect(result.incrementalGain).toBe(0);
	});

	test("鍋隊のマジカルフレイムがチャンス枠の確率を積み上げる", () => {
		const pot = potWithMismagius();
		expect(pot.hours).not.toBeNull();
		expect(pot.hours ?? 0).toBeGreaterThan(0);
		expect(pot.mysticalFireChanceSources).toHaveLength(1);
		expect(pot.mysticalFireChanceSources[0]?.hours).toBe(pot.hours);
		expect(pot.mysticalFireChanceSources[0]?.amount).toBe(5);
		const result = calculateChanceCrewResult({
			finalEnergy,
			crew: [],
			targetActivations: 3,
			helpParameter,
			potTeamChance: pot.mysticalFireChanceSources,
		});
		expect(result.potTeamMembers).toHaveLength(1);
		expect(result.potTeamActivations).toBeGreaterThan(0);
		expect(result.potTeamAccrual).toBeGreaterThan(0);
		expect(result.potTeamAccrualAtMeals[2]).toBeGreaterThanOrEqual(
			result.potTeamAccrualAtMeals[0] ?? 0,
		);
		expect(result.potChanceGain).toBeGreaterThan(0);
		expect(result.expectedGainWithMainAndPot).toBeGreaterThan(
			result.expectedGainWithout,
		);
		// 要員はいないので限界貢献は0、全体 = 本隊＋鍋隊の状態。
		expect(result.incrementalGain).toBe(0);
		expect(result.expectedGainWithCrew).toBe(
			result.expectedGainWithMainAndPot,
		);
	});

	test("チャンス要員の効率に鍋隊分が混ざらない", () => {
		const pot = potWithMismagius();
		const withPot = calculateChanceCrewResult({
			finalEnergy,
			crew: [dedenne6()],
			targetActivations: 3,
			helpParameter,
			potTeamChance: pot.mysticalFireChanceSources,
		});
		const withoutPot = calculateChanceCrewResult({
			finalEnergy,
			crew: [dedenne6()],
			targetActivations: 3,
			helpParameter,
		});
		// 要員の到達時間は鍋隊分に影響されない。
		expect(withPot.hours).toBe(withoutPot.hours);
		// 限界貢献は「本隊＋鍋隊＋要員 − 本隊＋鍋隊」で、鍋隊の
		// 増加分（potChanceGain）は分子に入っていない。
		expect(withPot.potChanceGain).toBeGreaterThan(0);
		expect(withPot.incrementalGain).toBeCloseTo(
			withPot.expectedGainWithCrew - withPot.expectedGainWithMainAndPot,
			9,
		);
		expect(withPot.incrementalGain).toBeLessThan(
			withPot.expectedGainWithCrew - withPot.expectedGainWithout,
		);
		expect(withPot.gainPerWorkDay).toBeCloseTo(
			withPot.incrementalGain / (withPot.totalCrewHours / 24),
			9,
		);
	});

	test("合計表では鍋隊分が鍋隊のマジカルフレイム持ちに帰属する", () => {
		const pot = potWithMismagius();
		const chance = calculateChanceCrewResult({
			finalEnergy,
			crew: [dedenne6()],
			targetActivations: 3,
			helpParameter,
			potTeamChance: pot.mysticalFireChanceSources,
		});
		expect(chance.potChanceGain).toBeGreaterThan(0);
		const vigor = calculateVigorMaintenanceResult({
			team: makeBox(),
			recipe: waffle,
			mealCount: 3,
			finalEnergy,
			helpParameter,
			crew: [],
		});
		const filler = calculateFillerCrewResult({
			remainingDays: 0,
			crew: [],
			helpParameter,
		});
		const tables = calculateCombinedTables({
			team: makeBox(),
			finalEnergy,
			mealCount: 3,
			recipeIngredients: waffle.ingredients,
			greatSuccessExpectedEnergy: finalEnergy * 3 * 1.1,
			helpParameter,
			vigor,
			pot,
			chance,
			fillers: {
				maintain95: filler,
				maintain61: filler,
				noRecovery: filler,
			},
		});
		const table = tables[0]!;
		const potRows = table.rows.filter((row) => row.role === "pot");
		expect(potRows).toHaveLength(1);
		// 鍋隊の行のチャンス増加はスキル欄に合算される
		// （専用の列は廃止）：自分自身のスキルエナジー +
		// potChanceGain の全量（持ち主は1匹）。
		expect(potRows[0]?.skillEnergy).toBeCloseTo(
			(pot.members[0]?.skillEnergy ?? 0) + chance.potChanceGain,
			6,
		);
		// チャンス要員の行には鍋隊分が混ざらない（限界貢献の
		// 範囲だけがスキル欄に合算される）。
		const chanceRows = table.rows.filter((row) => row.role === "chance");
		const chanceGainSum = chanceRows.reduce(
			(sum, row, index) =>
				sum +
				(row.skillEnergy - (chance.members[index]?.skillEnergy ?? 0)),
			0,
		);
		expect(chanceGainSum).toBeCloseTo(chance.incrementalGain, 6);
	});
});

describe("料理チャンス要員の保存（PokedayChanceTeams）", () => {
	beforeEach(() => {
		globalThis.localStorage.clear();
		vi.restoreAllMocks();
	});

	test("保存と読み込みが往復する（目標回数つき）", () => {
		const dedenne = makeItem("Dedenne");
		const teams: ChanceTeams = {
			"みつあつめチョコワッフル": {
				slots: [dedenne.serialize(), null],
				targetActivations: 5,
			},
		};
		saveChanceTeams(teams);
		expect(
			globalThis.localStorage.getItem(POKEDAY_CHANCE_TEAMS_STORAGE_KEY),
		).not.toBeNull();
		expect(loadChanceTeams()).toEqual(teams);
	});

	test("目標回数は1〜30の整数に丸められ、壊れた値は既定値になる", () => {
		expect(clampChanceTargetActivations(0)).toBe(1);
		expect(clampChanceTargetActivations(31)).toBe(30);
		expect(clampChanceTargetActivations(2.7)).toBe(2);
		expect(clampChanceTargetActivations("x")).toBe(3);
		expect(clampChanceTargetActivations(undefined)).toBe(3);
		globalThis.localStorage.setItem(
			POKEDAY_CHANCE_TEAMS_STORAGE_KEY,
			JSON.stringify({
				"みつあつめチョコワッフル": {
					slots: [null, null],
					targetActivations: 99,
				},
			}),
		);
		// 全枠空きでも目標が既定値と違う設定は保持される。
		expect(loadChanceTeams()).toEqual({
			"みつあつめチョコワッフル": {
				slots: [null, null],
				targetActivations: 30,
			},
		});
		globalThis.localStorage.setItem(
			POKEDAY_CHANCE_TEAMS_STORAGE_KEY,
			"not json",
		);
		expect(loadChanceTeams()).toEqual({});
	});

	test("解決・剪定・移行は鍋要員と同じ規則", () => {
		const dedenne = makeItem("Dedenne");
		const heracross = makeItem("Heracross");
		const entries = [dedenne, heracross].map((item) =>
			createBoxEntry(item.iv),
		);
		const setting = {
			slots: [dedenne.serialize(), dedenne.serialize()],
			targetActivations: 4,
		};
		// 重複は1匹として扱う。
		const resolved = resolveChanceTeam(setting, [dedenne, heracross]);
		expect(resolved.members.map((item) => item.iv.pokemonName)).toEqual([
			"Dedenne",
		]);
		expect(resolved.targetActivations).toBe(4);
		// ボックスから消えたら落とす。全枠空き＋目標既定値ならキーも消える。
		const teams: ChanceTeams = {
			"みつあつめチョコワッフル": {
				slots: [dedenne.serialize(), null],
				targetActivations: 3,
			},
		};
		expect(pruneChanceTeams(teams, entries.slice(1))).toEqual({});
		expect(pruneChanceTeams(teams, entries)).toBe(teams);
		// 編集でシリアライズが変わったら参照を書き換える。
		const edited = updateBoxEntry(entries[0] as BoxEntry, {
			...boxEntryToFormValues(entries[0] as BoxEntry),
			level: 61,
		});
		const migrated = migrateChanceTeams(teams, entries, [
			edited,
			entries[1] as BoxEntry,
		]);		expect(
			migrated["みつあつめチョコワッフル"]?.slots[0],
		).toBe(edited.item.serialize());
		expect(migrateChanceTeams(teams, entries, entries)).toBe(teams);
	});
});

describe("getVigorRecoveryAmount（回復量）", () => {
	test("全体回復は getSkillValue（げんきオールS・ベリージュース・みかづきのいのり）", () => {
		// げんきオールS Lv1 = 5。
		expect(getVigorRecoveryAmount(makeItem("Gardevoir"))).toBe(5);
		// ベリージュースも元気分は getSkillValue（げんきオールSと同表）。
		// skillValue2 はベリージュースの期待個数で、元気分ではない。
		expect(getVigorRecoveryAmount(makeItem("Shuckle"))).toBe(5);
		// みかづきのいのりの元気分は getSkillValue Lv1 = 3
		// （skillValue2 はきのみバーストの強さ）。
		expect(getVigorRecoveryAmount(makeItem("Cresselia"))).toBe(3);
	});

	test("単体回復は getSkillValue（エール・ヒールパルス・ほっぺすりすり・つきのひかり）", () => {
		expect(getVigorRecoveryAmount(makeItem("Comfey"))).toBe(12);
		// ヒールパルスの元気分は getSkillValue Lv1 = 6
		// （getSkillSubValue の 1 は付与おてつだい回数）。
		expect(getVigorRecoveryAmount(makeItem("Latias"))).toBe(6);
		expect(getVigorRecoveryAmount(makeItem("Togedemaru"))).toBe(9);
		expect(getVigorRecoveryAmount(makeItem("Umbreon"))).toBe(12);
	});

	test("マイナスは条件つき元気分の getSkillSubValue（Lv1 = 8）", () => {
		expect(getVigorRecoveryAmount(makeItem("Minun"))).toBe(8);
	});

	test("対象外と自分だけの回復（げんきチャージS）は null", () => {
		expect(getVigorRecoveryAmount(makeItem("Venusaur"))).toBeNull();
		expect(getVigorRecoveryAmount(makeItem("Dragonite"))).toBeNull();
		expect(isVigorCrewCandidate(makeItem("Dragonite"))).toBe(false);
		expect(isVigorCrewCandidate(makeItem("Gardevoir"))).toBe(true);
	});

	test("ミュウにオールマイティーで回復スキルをセットした場合も対象", () => {
		const mew = new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Mew",
				level: 60,
				skillLevel: 1,
				ingredient: "AAA",
				versatileSkill: "Energy for Everyone S",
			}),
		);
		expect(getVigorRecoveryAmount(mew)).toBe(5);
		expect(isVigorCrewCandidate(mew)).toBe(true);
	});
});

describe("元気維持（calculateVigorMaintenanceResult）", () => {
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
	const helpParameterB = {
		...helpParameter,
		isEnergyAlwaysFull: true,
		sleepScore: 100,
	};
	const waffle = recipeByName("みつあつめチョコワッフル");
	const finalEnergy = getRecipeFinalEnergy(waffle, parameter);

	test("必要回復量は低下総量465から顔ぶれの無料分を引く（本隊1匹なら460・426）", () => {
		const venusaur = makeItem("Venusaur");
		const result = calculateVigorMaintenanceResult({
			team: [venusaur],
			recipe: waffle,
			mealCount: 3,
			finalEnergy,
			helpParameter,
			crew: [],
		});
		// 独立した導出：上流 Energy を直接回し、起きている時間帯
		// （起床〜就寝）のイベントから最低元気を読む。元気は経過
		// 時間で下がる（10分で1）ため、区間の最低値は次のイベントの
		// energyBefore。先頭イベントの energyBefore は就寝中の
		// 最低値の引き継ぎなので含めない。
		const paramA = {
			...helpParameter,
			isEnergyAlwaysFull: false,
			sleepScore: 100,
			// 自然な曲線は「回復サポートなし」が前提なので、
			// げんきオールS の想定（既定 18 × 3回）も 0 にする。
			e4eEnergy: 0,
			e4eCount: 0,
		};
		const energy = new Energy(venusaur.iv).calculate(paramA);
		let minAwake = Number.POSITIVE_INFINITY;
		energy.events.forEach((event, index) => {
			if (event.minutes > energy.sleepTime) {
				return;
			}
			minAwake = Math.min(minAwake, event.energyAfter);
			if (index > 0) {
				minAwake = Math.min(minAwake, event.energyBefore);
			}
		});
		const morning = energy.events[0]?.energyAfter ?? 0;
		// フィクスチャの固定値：朝100 → 就寝時17（起きている
		// 930分の時間低下93を、料理の回復 +1/+3/+6＝合計+10が
		// 一部相殺する。料理の回復は元気が低いほど大きい）。
		expect(morning).toBe(100);
		expect(minAwake).toBe(17);
		const member = result.members[0];
		expect(member?.morningVigor).toBe(morning);
		expect(member?.minAwakeVigor).toBe(minAwake);
		expect(member?.decline).toBe(morning - minAwake);
		// 必要回復量は低下総量465から顔ぶれの無料分を引く。
		// 本隊1匹が十分働く場合は95維持465−5=460、
		// 61維持465−39=426。回復スキル持ちがいないため
		// 残りもそのまま。
		expect(result.maintain95.requiredRecovery).toBe(460);
		expect(result.maintain61.requiredRecovery).toBe(426);
		expect(result.maintain95.faceCount).toBe(1);
		expect(result.maintain95.faceFreeAllowance).toBe(5);
		expect(result.maintain61.faceFreeAllowance).toBe(39);
		expect(result.maintain95.remainder).toBe(460);
		expect(result.maintain61.remainder).toBe(426);
	});

	test("顔ぶれの無料分：5匹で440/270、9匹で420、重複・稼働0・短時間の扱い", () => {
		const names = [
			"Venusaur",
			"Bewear",
			"Toxicroak",
			"Absol",
			"Pikachu",
			"Raichu",
			"Gengar",
			"Dragonite",
			"Tyranitar",
		];
		const items = names.map((name) => makeItem(name));
		const fullDays = (list: PokemonBoxItem[]) =>
			list.map((item) => ({ item, days: 1 }));
		// 顔ぶれ5匹全員が十分働く場合は従来の440/270と一致する。
		expect(calculateVigorRequiredRecovery(95, fullDays(items.slice(0, 5)))).toEqual({
			requiredRecovery: 440,
			faceFreeAllowance: 25,
			faceCount: 5,
		});
		expect(calculateVigorRequiredRecovery(61, fullDays(items.slice(0, 5)))).toEqual({
			requiredRecovery: 270,
			faceFreeAllowance: 195,
			faceCount: 5,
		});
		// 顔ぶれ9匹では95維持で465−5×9=420になる。
		expect(calculateVigorRequiredRecovery(95, fullDays(items))).toEqual({
			requiredRecovery: 420,
			faceFreeAllowance: 45,
			faceCount: 9,
		});
		// 同じポケモンの複数隊所属は1匹と数え、稼働日数を
		// 合計してから無料分を頭打ちする（0.01日×2隊では
		// 93×0.02=1.86ポイント）。
		const duplicate = calculateVigorRequiredRecovery(95, [
			{ item: items[0]!, days: 0.01 },
			{ item: items[0]!, days: 0.01 },
		]);
		expect(duplicate.faceCount).toBe(1);
		expect(duplicate.faceFreeAllowance).toBeCloseTo(1.86, 9);
		expect(duplicate.requiredRecovery).toBeCloseTo(463.14, 9);
		// 稼働0のメンバーを置くだけでは減らない。
		expect(
			calculateVigorRequiredRecovery(95, [
				...fullDays(items.slice(0, 5)),
				{ item: items[5]!, days: 0 },
			]),
		).toEqual({
			requiredRecovery: 440,
			faceFreeAllowance: 25,
			faceCount: 5,
		});
		// 稼働がごく短いメンバーは無料分が稼働に応じて比例する。
		const short = calculateVigorRequiredRecovery(61, [
			{ item: items[0]!, days: 0.01 },
		]);
		expect(short.faceFreeAllowance).toBeCloseTo(0.93, 9);
		expect(short.requiredRecovery).toBeCloseTo(464.07, 9);
	});

	test("夜間隊・すきま隊の顔ぶれも必要回復量に入り、重複と稼働0は数えない", () => {
		const box = makeBox();
		// 夜間隊員は8.5時間（約0.354日）働く。95維持では
		// 無料分5ポイント満額、61維持では93×8.5/24ポイント。
		const nightItem = makeItem("Umbreon");
		const nightResult = calculateNightCrewResult({
			crew: [nightItem],
			helpParameter,
		});
		const withNight = calculateVigorMaintenanceResult({
			team: box,
			recipe: waffle,
			mealCount: 3,
			finalEnergy,
			helpParameter,
			crew: [],
			otherFaceWorkDays: nightResult.members.map((member) => ({
				item: member.item,
				days: member.hours / 24,
			})),
		});
		expect(withNight.maintain95.faceCount).toBe(5);
		expect(withNight.maintain95.requiredRecovery).toBe(440);
		expect(withNight.maintain61.faceCount).toBe(5);
		expect(withNight.maintain61.requiredRecovery).toBeCloseTo(
			465 - 39 * 4 - (93 * 8.5) / 24,
			9,
		);
		// 本隊と同じポケモンを他隊にも置いても1匹のまま。
		const duplicate = calculateVigorMaintenanceResult({
			team: box,
			recipe: waffle,
			mealCount: 3,
			finalEnergy,
			helpParameter,
			crew: [],
			otherFaceWorkDays: [{ item: box[0]!, days: 1 }],
		});
		expect(duplicate.maintain95.faceCount).toBe(4);
		expect(duplicate.maintain95.requiredRecovery).toBe(445);
		// 稼働0の他隊メンバーでは減らない。
		const zeroWork = calculateVigorMaintenanceResult({
			team: box,
			recipe: waffle,
			mealCount: 3,
			finalEnergy,
			helpParameter,
			crew: [],
			otherFaceWorkDays: [{ item: makeItem("Pikachu"), days: 0 }],
		});
		expect(zeroWork.maintain95.faceCount).toBe(4);
		expect(zeroWork.maintain95.requiredRecovery).toBe(445);
		// すきま隊員が余り時間で働く場合も顔ぶれに入る。
		const withFiller = calculateVigorMaintenanceResult({
			team: box,
			recipe: waffle,
			mealCount: 3,
			finalEnergy,
			helpParameter,
			crew: [],
			fillerFace: {
				crew: [makeItem("Raichu")],
				usedDaysExcludingMainAndVigor: 0,
				dishParameter: parameter,
			},
		});
		expect(withFiller.maintain95.faceCount).toBe(5);
		expect(withFiller.maintain95.requiredRecovery).toBe(440);
	});

	test("鍋隊クレジットは顔ぶれで決まる必要回復量の残りから引かれる", () => {
		const box = makeBox();
		const credited = calculateVigorMaintenanceResult({
			team: box,
			recipe: waffle,
			mealCount: 3,
			finalEnergy,
			helpParameter,
			crew: [],
			potCrewRecoveryCredit: { total: 50, members: [] },
		});
		// 本隊4匹だけなら95維持445・61維持309が総量。
		expect(credited.maintain95.requiredRecovery).toBe(445);
		expect(credited.maintain95.remainder).toBe(395);
		expect(credited.maintain61.requiredRecovery).toBe(309);
		expect(credited.maintain61.remainder).toBe(259);
	});

	test("3シナリオの日数：95維持は上限なしLPと一致し、61維持はその間、回復隊なしが最大", () => {
		const box = makeBox();
		const result = calculateVigorMaintenanceResult({
			team: box,
			recipe: waffle,
			mealCount: 3,
			finalEnergy,
			helpParameter,
			crew: [],
		});
		// 独立したLP：満タンの24時間供給量マップへ素の必要数を
		// 割り当てる（このチームにチーム文脈スキルのボーナスは無い）。
		const rates = box.map((item) =>
			waffle.ingredients.map(
				(ingredient) =>
					getDailyIngredientDetailMapWithStrengthParameter(
						item,
						helpParameterB,
						0,
					)[ingredient.name]?.total ?? 0,
			),
		);
		const requirements = waffle.ingredients.map(
			(ingredient) => ingredient.count * 3,
		);
		const lp = calculateMinimumWorkDaysDetail(requirements, rates);
		expect(lp).not.toBeNull();
		// 95維持の日数は常時満タンのLPと一致する（既知の回帰値
		// 4.41日とも一致）。
		expect(result.maintain95.main.totalDays).toBeCloseTo(
			lp?.totalDays ?? 0,
			9,
		);
		expect(result.maintain95.main.totalDays).toBeCloseTo(4.41, 2);
		// メンバーごとの割り当て日数の合計が総日数と一致し、
		// 生産（きのみ・スキル）も日数ぶん出ている。
		const workSum = result.maintain95.main.workDaysByPokemon.reduce(
			(sum, days) => sum + days,
			0,
		);
		expect(workSum).toBeCloseTo(lp?.totalDays ?? 0, 9);
		expect(result.maintain95.main.berryEnergyByPokemon).toHaveLength(4);
		expect(
			result.maintain95.main.berryEnergyByPokemon.some((v) => v > 0),
		).toBe(true);
		// 回復隊なし（本隊の回復スキルなし＝自然低下そのもの）は
		// 旧モデルの「維持なし」と同じ固定値。
		expect(result.noCrewMain.totalDays).toBeCloseTo(
			6.144159278341307,
			9,
		);
		// 61維持はその間に入り、到達した最低元気は61付近。
		expect(result.maintain61.main.totalDays ?? 0).toBeGreaterThan(
			result.maintain95.main.totalDays ?? 0,
		);
		expect(result.maintain61.main.totalDays ?? 0).toBeLessThan(
			result.noCrewMain.totalDays ?? 0,
		);
		expect(result.maintain61.achievedMinVigor).toBeCloseTo(61, 6);
		// 回復スキル持ちがいないチーム：顔ぶれは本隊4匹で、
		// 必要回復量はR95 = 465−20 = 445、R61 = 465−156 = 309、M = 0。
		expect(result.maintain95.requiredRecovery).toBe(445);
		expect(result.maintain61.requiredRecovery).toBe(309);
		expect(result.memberRecoveryOutput).toBe(0);
		expect(result.maintain95.remainder).toBe(445);
		expect(result.maintain61.remainder).toBe(309);
	});

	test("スキル（メンバ依存）：稼働0の発生源はボーナス0で本隊日数が4匹編成と一致する", () => {
		// 回帰テスト：合計表のシナリオ計算がボーナスを稼働率1で
		// 1回だけ差し引いていたため、LPで割り当て0日になった
		// おてつだいサポートS持ち（ユーザーのミュウ事例）の
		// ボーナス全量が残り、入れるだけで合算効率が上がって
		// いた。反復モデルでは発生源の稼働率0でボーナスも0に
		// なり、本隊日数は発生源なしの4匹編成と一致する。
		const base = calculateVigorMaintenanceResult({
			team: makeBox(),
			recipe: waffle,
			mealCount: 3,
			finalEnergy,
			helpParameter,
			crew: [],
		});
		const mew = new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Mew",
				level: 60,
				skillLevel: 6,
				ingredient: "AAA",
				versatileSkill: "Extra Helpful S" as never,
			}),
		);
		// ウインディ（サポートS、レシピ食材を持って来ない）でも同じ。
		for (const holder of [mew, makeItem("Arcanine")]) {
			const result = calculateVigorMaintenanceResult({
				team: [...makeBox(), holder],
				recipe: waffle,
				mealCount: 3,
				finalEnergy,
				helpParameter,
				crew: [],
			});
			const scenarios = [
				[result.maintain95.main, base.maintain95.main],
				[result.maintain61.main, base.maintain61.main],
				[result.noCrewMain, base.noCrewMain],
			] as const;
			for (const [main, baseMain] of scenarios) {
				expect(main.workDaysByPokemon[4]).toBe(0);
				expect(main.teamSkillBonusEnergy).toBe(0);
				expect(main.teamSkillBonusEnergyByPokemon[4]).toBe(0);
				expect(main.totalDays).toBeCloseTo(baseMain.totalDays ?? 0, 9);
				expect(main.workDaysByPokemon.slice(0, 4)).toEqual(
					baseMain.workDaysByPokemon,
				);
			}
		}
	});

	test("スキル（メンバ依存）：発生源が働く編成ではボーナスが従来に近い値で残る", () => {
		// エンペルト（サポートS・AAC）が実際に割り当てられる
		// 編成。反復前（稼働率1の一方向計算）のボーナス
		// エナジーは95維持で約2,200。発生源の稼働率は1
		// （7.4日）で、受け手の重み付けぶんだけわずかに
		// 変わる程度にとどまる。
		const empoleon = new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Empoleon",
				level: 60,
				skillLevel: 1,
				ingredient: "AAC",
			}),
		);
		const result = calculateVigorMaintenanceResult({
			team: [empoleon, ...makeBox().slice(1)],
			recipe: waffle,
			mealCount: 3,
			finalEnergy,
			helpParameter,
			crew: [],
		});
		const main95 = result.maintain95.main;
		expect(main95.workDaysByPokemon[0] ?? 0).toBeGreaterThan(1);
		expect(main95.teamSkillBonusEnergy).toBeGreaterThan(2000);
		expect(main95.teamSkillBonusEnergy).toBeLessThan(2400);
		expect(main95.teamSkillBonusEnergyByPokemon[0]).toBeCloseTo(
			main95.teamSkillBonusEnergy,
			9,
		);
	});

	test("本隊の回復量：全体回復は人数倍、単体回復はそのまま", () => {
		const gardevoir = makeItem("Gardevoir");
		const comfey = makeItem("Comfey");
		const venusaur = makeItem("Venusaur");
		const result = calculateVigorMaintenanceResult({
			team: [gardevoir, comfey, venusaur],
			recipe: waffle,
			mealCount: 3,
			finalEnergy,
			helpParameter,
			crew: [],
		});
		const actGardevoir = getMemberSkillStats(
			gardevoir,
			helpParameterB,
			0,
		).skillCount;
		const actComfey = getMemberSkillStats(comfey, helpParameterB, 0)
			.skillCount;
		// げんきオールS：発動回数 × 5 × チーム人数（3）。
		expect(result.members[0]?.recoveryOutputPerDay).toBeCloseTo(
			actGardevoir * 5 * 3,
			9,
		);
		// げんきエールS：発動回数 × 12 × 1。
		expect(result.members[1]?.recoveryOutputPerDay).toBeCloseTo(
			actComfey * 12,
			9,
		);
		expect(result.members[2]?.recoveryOutputPerDay).toBe(0);
		// この編成では本隊が食材を集め切れず割り当て0日のため、
		// 按分後の回復量は全員0（置くだけでは数えない）。
		expect(result.members[0]?.recoveryOutput).toBe(0);
		expect(result.members[1]?.recoveryOutput).toBe(0);
		expect(result.memberRecoveryOutput).toBe(0);
	});

	test("ツボツボのきのみジュースは期待値ぶんが全体回復に加わる（本隊・要員の両経路）", () => {
		const shuckle = makeItem("Shuckle");
		const venusaur = makeItem("Venusaur");
		// ジュースの期待値：上流の確率 × ジュース1個の回復量20。
		const juice = berryJuiceRate * 20;
		expect(juice).toBeCloseTo(3.7, 9);
		// 本体は全体回復（げんきオールSと同表、Lv1は5）。
		expect(getVigorRecoveryAmount(shuckle)).toBe(5);
		// 本隊メンバーとして：1発動あたり (5 × 人数 + 3.7)。
		const asMember = calculateVigorMaintenanceResult({
			team: [shuckle, venusaur],
			recipe: waffle,
			mealCount: 3,
			finalEnergy,
			helpParameter,
			crew: [],
		});
		const actShuckle = getMemberSkillStats(shuckle, helpParameterB, 0)
			.skillCount;
		expect(asMember.members[0]?.recoveryOutputPerDay).toBeCloseTo(
			actShuckle * (5 * 2 + juice),
			9,
		);
		// 本隊が集め切れず割り当て0日のため按分後は0。
		expect(asMember.members[0]?.recoveryOutput).toBe(0);
		expect(asMember.memberRecoveryOutput).toBe(0);
		// 回復要員として：1発動あたりのポイントにも加わる
		// （本隊4匹なら 5 × 4 + 3.7）。
		const asCrew = calculateVigorMaintenanceResult({
			team: makeBox(),
			recipe: waffle,
			mealCount: 3,
			finalEnergy,
			helpParameter,
			crew: [shuckle],
		});
		expect(asCrew.maintain61.crew[0]?.pointsPerActivation).toBeCloseTo(
			5 * 4 + juice,
			9,
		);
		expect(asCrew.maintain95.crew[0]?.pointsPerActivation).toBeCloseTo(
			5 * 4 + juice,
			9,
		);
		// 他の回復スキルには影響しない（サーナイトLv6は従来
		// どおり 18 × 4 = 72）。
		const gardevoirCrew = calculateVigorMaintenanceResult({
			team: makeBox(),
			recipe: waffle,
			mealCount: 3,
			finalEnergy,
			helpParameter,
			crew: [
				new PokemonBoxItem(
					new PokemonIv({
						pokemonName: "Gardevoir",
						level: 60,
						skillLevel: 6,
						ingredient: "AAA",
					}),
				),
			],
		});
		expect(
			gardevoirCrew.maintain61.crew[0]?.pointsPerActivation,
		).toBe(72);
	});

	test("つきのひかりは ×1.5、マイナスは条件分、げんきチャージSは必要回復量から相殺する", () => {
		const umbreon = makeItem("Umbreon");
		const moonlight = calculateVigorMaintenanceResult({
			team: [umbreon],
			recipe: waffle,
			mealCount: 3,
			finalEnergy,
			helpParameter,
			crew: [],
		});
		const actUmbreon = getMemberSkillStats(umbreon, helpParameterB, 0)
			.skillCount;
		// 自分分は上流 Energy の曲線に入っていないため、プール側で
		// 自分1 + 仲間0.5（期待値）= ×1.5 で数える。
		expect(moonlight.members[0]?.recoveryOutputPerDay).toBeCloseTo(
			actUmbreon * 12 * 1.5,
			9,
		);
		// 単独では集め切れず割り当て0日のため按分後は0。
		expect(moonlight.members[0]?.recoveryOutput).toBe(0);

		const minun = makeItem("Minun");
		const minus = calculateVigorMaintenanceResult({
			team: [minun],
			recipe: waffle,
			mealCount: 3,
			finalEnergy,
			helpParameter,
			crew: [],
		});
		const actMinun = getMemberSkillStats(minun, helpParameterB, 0)
			.skillCount;
		expect(minus.members[0]?.recoveryOutputPerDay).toBeCloseTo(
			actMinun * 8,
			9,
		);
		expect(minus.members[0]?.recoveryOutput).toBe(0);

		const dragonite = new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Dragonite",
				level: 60,
				skillLevel: 6,
				ingredient: "AAA",
			}),
		);
		const selfHeal = calculateVigorMaintenanceResult({
			team: [dragonite],
			recipe: waffle,
			mealCount: 3,
			finalEnergy,
			helpParameter,
			crew: [],
		});
		const actDragonite = getMemberSkillStats(dragonite, helpParameterB, 0)
			.skillCount;
		// げんきチャージSはプールには入らず（他人を回復できない）、
		// 自分の発動ぶんが必要回復量の総量から相殺される。
		// ただしカイリュー単独ではレシピ食材を集め切れず本隊の
		// 割り当てが0日のため、自己回復は按分で0になり相殺も
		// されない。顔ぶれの無料分も0で総量は465。
		expect(selfHeal.members[0]?.recoveryOutput).toBe(0);
		expect(selfHeal.members[0]?.selfRecoveryPerDay).toBeCloseTo(
			actDragonite * 43,
			9,
		);
		expect(selfHeal.members[0]?.selfRecovery).toBe(0);
		expect(selfHeal.maintain95.selfRecoveryTotal).toBe(0);
		expect(selfHeal.maintain95.requiredRecovery).toBe(465);
		expect(selfHeal.maintain95.faceCount).toBe(0);
		expect(selfHeal.maintain61.requiredRecovery).toBe(465);
		expect(selfHeal.maintain95.remainder).toBe(465);
		expect(selfHeal.maintain61.remainder).toBe(465);
	});

	test("本隊の回復持ちが稼働0日なら回復量は数えず61維持も要員がまかなう", () => {
		const gardevoir6 = new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Gardevoir",
				level: 60,
				skillLevel: 6,
				ingredient: "AAA",
			}),
		);
		const team = [...makeBox(), gardevoir6];
		const result = calculateVigorMaintenanceResult({
			team,
			recipe: waffle,
			mealCount: 3,
			finalEnergy,
			helpParameter,
			crew: [makeItem("Comfey")],
		});
		// 本隊のサーナイトの割り当ては0日のため、顔ぶれにも
		// 回復量 M にも数えない（24時間ぶん全量は約370だが
		// 按分で0）。働く本隊4匹＋回復隊1匹＝5匹のため
		// 必要量は95維持440・61維持270で、残りもそのまま残る。
		expect(result.members[4]?.recoveryOutputPerDay).toBeGreaterThan(300);
		expect(result.members[4]?.recoveryOutput).toBe(0);
		expect(result.memberRecoveryOutput).toBe(0);
		expect(result.maintain95.requiredRecovery).toBe(440);
		expect(result.maintain95.faceCount).toBe(5);
		expect(result.maintain61.requiredRecovery).toBe(270);
		expect(result.maintain61.faceCount).toBe(5);
		expect(result.maintain61.remainder).toBe(270);
		expect(result.maintain95.remainder).toBe(440);
	});

	test("本隊の回復量・自己回復は割り当て稼働日数に比例する（1日以上で全量）", () => {
		const gardevoir6 = new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Gardevoir",
				level: 60,
				skillLevel: 6,
				ingredient: "AAA",
			}),
		);
		const dragonite6 = new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Dragonite",
				level: 60,
				skillLevel: 6,
				ingredient: "AAA",
			}),
		);
		// サーナイトはりんご、カイリューはハーブを集める
		// レシピにして、両者とも部分稼働になる形にする。
		const recipe = {
			...waffle,
			ingredients: [
				{ name: "apple" as const, count: 10 },
				{ name: "herb" as const, count: 10 },
			],
		};
		const result = calculateVigorMaintenanceResult({
			team: [gardevoir6, dragonite6],
			recipe,
			mealCount: 1,
			finalEnergy,
			helpParameter,
			crew: [],
		});
		const days = result.maintain95.main.workDaysByPokemon;
		expect(days[0] ?? 0).toBeGreaterThan(0);
		expect(days[0] ?? 0).toBeLessThan(1);
		expect(days[1] ?? 0).toBeGreaterThan(0);
		expect(days[1] ?? 0).toBeLessThan(1);
		// 按分量 = 24時間ぶん全量 × 稼働日数。
		expect(result.members[0]?.recoveryOutput).toBeCloseTo(
			(result.members[0]?.recoveryOutputPerDay ?? 0) * (days[0] ?? 0),
			9,
		);
		expect(result.memberRecoveryOutput).toBeCloseTo(
			result.members[0]?.recoveryOutput ?? 0,
			9,
		);
		expect(result.members[1]?.selfRecovery).toBeCloseTo(
			(result.members[1]?.selfRecoveryPerDay ?? 0) * (days[1] ?? 0),
			9,
		);
		expect(result.maintain95.selfRecoveryTotal).toBeCloseTo(
			result.members[1]?.selfRecovery ?? 0,
			9,
		);
		// 残りは必要量から按分量を引いたものと一致する。
		expect(result.maintain95.remainder).toBeCloseTo(
			Math.max(
				0,
				result.maintain95.requiredRecovery -
					result.maintain95.memberRecoveryOutput -
					result.maintain95.selfRecoveryTotal,
			),
			9,
		);
		// 稼働1日以上では全量（頭打ち）。
		const full = calculateVigorMaintenanceResult({
			team: [gardevoir6],
			recipe: {
				...waffle,
				ingredients: [{ name: "apple" as const, count: 40 }],
			},
			mealCount: 1,
			finalEnergy,
			helpParameter,
			crew: [],
		});
		expect(full.maintain95.main.workDaysByPokemon[0] ?? 0).toBeGreaterThan(1);
		expect(full.members[0]?.recoveryOutput).toBeCloseTo(
			full.members[0]?.recoveryOutputPerDay ?? 0,
			9,
		);
	});

	test("回復要員の時間 T は下限ごとに区分線形の手計算と一致し、95維持は到達不能になりうる", () => {
		const box = makeBox();
		const crewItem = new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Gardevoir",
				level: 60,
				skillLevel: 6,
				ingredient: "AAA",
			}),
		);
		const result = calculateVigorMaintenanceResult({
			team: box,
			recipe: waffle,
			mealCount: 3,
			finalEnergy,
			helpParameter,
			crew: [crewItem],
		});
		// 全体回復：1回あたり 18 × 本隊4匹 = 72ポイント。
		// 顔ぶれは本隊4匹＋回復隊1匹＝5匹で、残りは
		// 95維持440・61維持270。
		expect(result.maintain61.crew[0]?.pointsPerActivation).toBe(72);
		expect(result.maintain95.remainder).toBe(440);
		expect(result.maintain61.remainder).toBe(270);
		// 61維持の手計算：起きている時間帯／寝ている時間帯の
		// 区分線形で残り270に届く時刻を解く。
		const stats = getMemberSkillStats(crewItem, helpParameter, 0);
		const awakeCount = getMemberAwakeSkillCount(crewItem, helpParameter, 0);
		const { awakeHours, asleepHours } =
			getAwakeAsleepWindow(helpParameter);
		const pointsAtAwakeEnd = 72 * awakeCount;
		const pointsAtDayEnd = 72 * stats.skillCount;
		expect(pointsAtDayEnd).toBeGreaterThan(270);
		const exactT =
			270 <= pointsAtAwakeEnd
				? (270 / pointsAtAwakeEnd) * awakeHours
				: awakeHours +
					((270 - pointsAtAwakeEnd) /
						(pointsAtDayEnd - pointsAtAwakeEnd)) *
						asleepHours;
		const expectedT = Math.ceil((exactT - 1e-9) * 100) / 100;
		expect(result.maintain61.crewFeasible).toBe(true);
		expect(result.maintain61.crewHours).toBeCloseTo(expectedT, 9);
		expect(result.maintain61.crew[0]?.hours).toBeCloseTo(expectedT, 9);
		expect(result.maintain61.crewDays).toBeCloseTo(expectedT / 24, 9);
		// 95維持は24時間の総量（72 × 発動回数）でも残り440に
		// 届かず、到達不能として不足ポイントが残る。
		expect(72 * stats.skillCount).toBeLessThan(440);
		expect(result.maintain95.crewFeasible).toBe(false);
		expect(result.maintain95.crewHours).toBeNull();
		expect(result.maintain95.crewDays).toBeNull();
		expect(result.maintain95.crewRemainingPoints).toBeCloseTo(
			440 - 72 * stats.skillCount,
			9,
		);
		expect(result.maintain95.crew[0]?.hours).toBe(24);
	});

	test("24時間でも届かない要員は両下限とも到達不能で、不足ポイントが残る", () => {
		const comfey = makeItem("Comfey");
		const result = calculateVigorMaintenanceResult({
			team: makeBox(),
			recipe: waffle,
			mealCount: 3,
			finalEnergy,
			helpParameter,
			crew: [comfey],
		});
		// キュワワーの24時間の回復ポイント = 発動回数 × 12 では
		// どちらの残り（440・270）にも届かない。
		const stats = getMemberSkillStats(comfey, helpParameter, 0);
		expect(stats.skillCount * 12).toBeLessThan(270);
		expect(result.maintain95.crewFeasible).toBe(false);
		expect(result.maintain95.crewHours).toBeNull();
		expect(result.maintain95.crewDays).toBeNull();
		expect(result.maintain95.crewRemainingPoints).toBeCloseTo(
			440 - stats.skillCount * 12,
			9,
		);
		expect(result.maintain61.crewFeasible).toBe(false);
		expect(result.maintain61.crewRemainingPoints).toBeCloseTo(
			270 - stats.skillCount * 12,
			9,
		);
		expect(result.maintain95.crew[0]?.hours).toBe(24);
	});

	test("要員なしで残りがある場合も到達不能（不足は残りそのもの）", () => {
		const result = calculateVigorMaintenanceResult({
			team: makeBox(),
			recipe: waffle,
			mealCount: 3,
			finalEnergy,
			helpParameter,
			crew: [],
		});
		expect(result.maintain95.crewFeasible).toBe(false);
		expect(result.maintain95.crewHours).toBeNull();
		expect(result.maintain95.crewRemainingPoints).toBe(445);
		expect(result.maintain95.crew).toEqual([]);
		expect(result.maintain61.crewRemainingPoints).toBe(309);
		expect(result.maintain61.crew).toEqual([]);
	});

	test("チームが無い場合は hasTeam=false で数値は出ない", () => {
		const result = calculateVigorMaintenanceResult({
			team: [],
			recipe: waffle,
			mealCount: 3,
			finalEnergy,
			helpParameter,
			crew: [makeItem("Comfey")],
		});
		expect(result.hasTeam).toBe(false);
		expect(result.maintain95.main.totalDays).toBeNull();
		expect(result.maintain61.main.totalDays).toBeNull();
		expect(result.noCrewMain.totalDays).toBeNull();
		expect(result.members).toEqual([]);
	});

	test("おてつだい条件で満タンOFFにしても枠組みのシナリオは変わらない（回帰）", () => {
		const box = makeBox();
		const crew = [makeItem("Gardevoir")];
		const on = calculateVigorMaintenanceResult({
			team: box,
			recipe: waffle,
			mealCount: 3,
			finalEnergy,
			helpParameter,
			crew,
		});
		const helpOff = createPokedayHelpParameterWith({
			helpBonusCount: 0,
			baseParameter: { event: "none", isEnergyAlwaysFull: false },
		});
		const off = calculateVigorMaintenanceResult({
			team: box,
			recipe: waffle,
			mealCount: 3,
			finalEnergy,
			helpParameter: helpOff,
			crew,
		});
		// シナリオは枠組み側で固定するため、ユーザーの設定に
		// 引きずられない（要員の基礎値は現在の設定で計算する
		// ため、要員の時間だけは設定で変わりうる）。
		expect(off.noCrewMain.totalDays).toBeCloseTo(
			on.noCrewMain.totalDays ?? 0,
			9,
		);
		expect(off.maintain95.main.totalDays).toBeCloseTo(
			on.maintain95.main.totalDays ?? 0,
			9,
		);
		expect(off.maintain61.main.totalDays).toBeCloseTo(
			on.maintain61.main.totalDays ?? 0,
			9,
		);
		expect(off.maintain95.requiredRecovery).toBe(
			on.maintain95.requiredRecovery,
		);
		expect(off.memberRecoveryOutput).toBeCloseTo(
			on.memberRecoveryOutput,
			9,
		);
	});
});

describe("マイナスは鍋隊でのみ選択可（calculatePotVigorPair）", () => {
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
	const waffle = recipeByName("みつあつめチョコワッフル");
	const finalEnergy = getRecipeFinalEnergy(waffle, parameter);
	// すき焼きカレーは1食101個で、容量81では拡張が必要になる。
	const sukiyaki = recipeByName("いあいぎりすき焼きカレー");
	const team = makeBox();
	const gardevoir = new PokemonBoxItem(
		new PokemonIv({
			pokemonName: "Gardevoir",
			level: 60,
			skillLevel: 6,
			ingredient: "AAA",
		}),
	);
	const vigorArgs = {
		team,
		recipe: waffle,
		mealCount: 3 as const,
		finalEnergy,
		helpParameter,
	};

	test("鍋隊のマイナスの回復分が元気維持の残りを減らす", () => {
		const minun = makeItem("Minun");
		const { potResult, vigorResult } = calculatePotVigorPair({
			pot: {
				recipe: sukiyaki,
				mealCount: 1,
				baseCapacity: 81,
				isGoodCampTicketSet: false,
				crew: [minun],
				helpParameter,
			},
			vigor: { ...vigorArgs, crew: [gardevoir] },
		});
		// 比較側にも鍋隊の顔ぶれを入れて、クレジットだけの
		// 差を見る（顔ぶれの無料分は両側で同じになる）。
		const base = calculateVigorMaintenanceResult({
			...vigorArgs,
			crew: [gardevoir],
			otherFaceWorkDays: potResult.members.map((member) => ({
				item: member.item,
				days: member.hours / 24,
			})),
		});
		// 鍋隊のマイナンは T=20.6時間働き、その間の発動
		// 約4.0回 × 回復8/回 ≒ 32.0 ポイントがクレジットになる。
		expect(potResult.hours).toBeCloseTo(20.6, 1);
		expect(vigorResult.potCrewRecoveryCredit).toBeCloseTo(32.0, 0);
		expect(vigorResult.potCrewRecoveryMembers).toHaveLength(1);
		expect(vigorResult.potCrewRecoveryMembers[0]?.item).toBe(minun);
		// 残りはクレジットの分だけ減り、61維持の要員時間が縮む。
		expect(
			base.maintain61.remainder - vigorResult.maintain61.remainder,
		).toBeCloseTo(vigorResult.potCrewRecoveryCredit, 9);
		expect(vigorResult.maintain61.crewHours).toBeLessThan(
			base.maintain61.crewHours ?? 0,
		);
		// 95維持は顔ぶれ6匹で必要回復量435に対して
		// サーナイト1匹ではクレジット込みでも届かず、
		// 不足がクレジットの分だけ減る。
		expect(base.maintain95.crewFeasible).toBe(false);
		expect(vigorResult.maintain95.crewFeasible).toBe(false);
		expect(
			base.maintain95.crewRemainingPoints -
				vigorResult.maintain95.crewRemainingPoints,
		).toBeCloseTo(vigorResult.potCrewRecoveryCredit, 9);
	});

	test("回復隊のマイナスは対象外で、鍋不足は消えない（相互クレジットの穴の回帰）", () => {
		const minun = makeItem("Minun");
		const magnezone = makeItem("Magnezone");
		// マイナスは鍋隊候補にはなるが回復隊候補にはならない。
		expect(isPotCrewCandidate(minun)).toBe(true);
		expect(isVigorCrewCandidate(minun)).toBe(false);
		const potArgs = {
			recipe: sukiyaki,
			mealCount: 1 as const,
			baseCapacity: 81,
			isGoodCampTicketSet: false,
			crew: [magnezone],
			helpParameter,
		};
		const { potResult, vigorResult } = calculatePotVigorPair({
			pot: potArgs,
			vigor: { ...vigorArgs, crew: [minun] },
		});
		const base = calculatePotCrewResult(potArgs);
		// 回復隊のマイナスから鍋枠へのクレジット経路は無い。
		// 鍋隊は実際に働き、必要量も単独計算と一致する
		// （旧仕様では回復隊マイナンの24時間稼働を根拠に
		// クレジット20が付き、鍋隊0時間になっていた）。
		expect(potResult.crewRequirement).toBe(base.crewRequirement);
		expect(potResult.crewRequirement).toBe(20);
		expect(potResult.hours).toBe(base.hours);
		expect(potResult.hours ?? 0).toBeGreaterThan(0);
		// 回復隊のマイナスは計算から除外され、要員は空になる。
		expect(vigorResult.maintain95.crew).toEqual([]);
		expect(vigorResult.maintain61.crew).toEqual([]);
	});

	test("同じマイナスを鍋隊と回復隊の両方に置いても両枠は無料化しない", () => {
		const minun = makeItem("Minun");
		const { potResult, vigorResult } = calculatePotVigorPair({
			pot: {
				recipe: sukiyaki,
				mealCount: 3 as const,
				baseCapacity: 81,
				isGoodCampTicketSet: false,
				crew: [minun],
				helpParameter,
			},
			vigor: { ...vigorArgs, crew: [minun] },
		});
		// 鍋隊は実際に働く（旧仕様の穴では鍋隊0h＋回復隊
		// わずかで両枠を満たせた）。回復クレジットは鍋隊の
		// 最終稼働で按分され、回復隊のマイナスは除外される。
		expect(potResult.members[0]?.hours ?? 0).toBeGreaterThan(0);
		expect(vigorResult.potCrewRecoveryCredit).toBeGreaterThan(0);
		expect(vigorResult.maintain95.crew).toEqual([]);
	});

	test("鍋隊に回復成分を持つメンバーがいなければクレジット0で、鍋隊の顔ぶれだけが無料分に入る", () => {
		const potArgs = {
			recipe: sukiyaki,
			mealCount: 3 as const,
			baseCapacity: 81,
			isGoodCampTicketSet: false,
			crew: [makeItem("Magnezone")],
			helpParameter,
		};
		const vigorFullArgs = { ...vigorArgs, crew: [gardevoir] };
		const { potResult, vigorResult } = calculatePotVigorPair({
			pot: potArgs,
			vigor: vigorFullArgs,
		});
		expect(vigorResult.potCrewRecoveryCredit).toBe(0);
		expect(potResult).toEqual(calculatePotCrewResult(potArgs));
		// 単独計算側にも鍋隊の顔ぶれを渡せば完全に一致する。
		expect(vigorResult).toEqual(
			calculateVigorMaintenanceResult({
				...vigorFullArgs,
				otherFaceWorkDays: potResult.members.map((member) => ({
					item: member.item,
					days: member.hours / 24,
				})),
			}),
		);
	});
});

describe("回復要員の保存（PokedayVigorTeams）", () => {
	beforeEach(() => {
		globalThis.localStorage.clear();
		vi.restoreAllMocks();
	});

	test("保存と読み込みが往復する", () => {
		const comfey = makeItem("Comfey");
		const teams: VigorTeams = {
			"みつあつめチョコワッフル": [comfey.serialize(), null],
		};
		saveVigorTeams(teams);
		expect(
			globalThis.localStorage.getItem(POKEDAY_VIGOR_TEAMS_STORAGE_KEY),
		).not.toBeNull();
		expect(loadVigorTeams()).toEqual(teams);
		globalThis.localStorage.setItem(
			POKEDAY_VIGOR_TEAMS_STORAGE_KEY,
			"not json",
		);
		expect(loadVigorTeams()).toEqual({});
	});

	test("解決・剪定・移行は鍋要員と同じ規則", () => {
		const comfey = makeItem("Comfey");
		const gardevoir = makeItem("Gardevoir");
		const entries = [comfey, gardevoir].map((item) =>
			createBoxEntry(item.iv),
		);
		// 重複は1匹として扱う。
		const resolved = resolveVigorTeam(
			[comfey.serialize(), comfey.serialize()],
			[comfey, gardevoir],
		);
		expect(resolved.map((item) => item.iv.pokemonName)).toEqual(["Comfey"]);
		// ボックスから消えたら落とし、全枠空きになったらキーも消える。
		const teams: VigorTeams = {
			"みつあつめチョコワッフル": [comfey.serialize(), null],
		};
		expect(pruneVigorTeams(teams, entries.slice(1))).toEqual({});
		expect(pruneVigorTeams(teams, entries)).toBe(teams);
		// 編集でシリアライズが変わったら参照を書き換える。
		const edited = updateBoxEntry(entries[0] as BoxEntry, {
			...boxEntryToFormValues(entries[0] as BoxEntry),
			level: 61,
		});
		const migrated = migrateVigorTeams(teams, entries, [
			edited,
			entries[1] as BoxEntry,
		]);
		expect(migrated["みつあつめチョコワッフル"]?.[0]).toBe(
			edited.item.serialize(),
		);
		expect(migrateVigorTeams(teams, entries, entries)).toBe(teams);
	});

	test("旧仕様の2枠目は保持されるが計算対象外になる", () => {
		const comfey = makeItem("Comfey");
		const gardevoir = makeItem("Gardevoir");
		const entries = [comfey, gardevoir].map((item) =>
			createBoxEntry(item.iv),
		);
		const teams: VigorTeams = {
			"みつあつめチョコワッフル": [
				comfey.serialize(),
				gardevoir.serialize(),
			],
		};
		// 保存・読み込み・剪定・移行では2枠目も残る。
		saveVigorTeams(teams);
		expect(loadVigorTeams()).toEqual(teams);
		expect(pruneVigorTeams(teams, entries)).toBe(teams);
		// 解決では1枠目だけが対象になる。
		expect(
			resolveVigorTeam(teams["みつあつめチョコワッフル"], [
				comfey,
				gardevoir,
			]).map((item) => item.iv.pokemonName),
		).toEqual(["Comfey"]);
		// 1枠目が空きでも2枠目は繰り上がらない。
		expect(
			resolveVigorTeam([null, gardevoir.serialize()], [
				comfey,
				gardevoir,
			]),
		).toEqual([]);
	});
});

describe("夜間編成の保存（PokedayNightTeam）", () => {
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
		});
	});

	test("保存と読み込みが往復し、壊れた値・不正な枠は空き枠になる", () => {
		const gardevoir = makeItem("Gardevoir");
		const team: NightTeam = [
			gardevoir.serialize(),
			null,
			null,
			null,
			null,
		];
		saveNightTeam(team);
		expect(
			globalThis.localStorage.getItem(POKEDAY_NIGHT_TEAM_STORAGE_KEY),
		).not.toBeNull();
		expect(loadNightTeam()).toEqual(team);
		globalThis.localStorage.setItem(
			POKEDAY_NIGHT_TEAM_STORAGE_KEY,
			"not json",
		);
		expect(loadNightTeam()).toEqual([null, null, null, null, null]);
		// 枠数が足りない・型が違う値は正規化される。
		globalThis.localStorage.setItem(
			POKEDAY_NIGHT_TEAM_STORAGE_KEY,
			JSON.stringify([gardevoir.serialize(), 123]),
		);
		expect(loadNightTeam()).toEqual([
			gardevoir.serialize(),
			null,
			null,
			null,
			null,
		]);
	});

	test("解決は枠順で重複と不在を除き、prune/migrate が追随する", () => {
		const gardevoir = makeItem("Gardevoir");
		const dedenne = makeItem("Dedenne");
		const team: NightTeam = [
			gardevoir.serialize(),
			gardevoir.serialize(),
			dedenne.serialize(),
			null,
			null,
		];
		expect(
			resolveNightTeam(team, [gardevoir, dedenne]).map(
				(item) => item.iv.pokemonName,
			),
		).toEqual(["Gardevoir", "Dedenne"]);
		const entries: BoxEntry[] = [
			{ item: gardevoir, enabled: true },
			{ item: dedenne, enabled: true },
		];
		expect(pruneNightTeam(team, entries.slice(0, 1))).toEqual([
			gardevoir.serialize(),
			gardevoir.serialize(),
			null,
			null,
			null,
		]);
		const edited = makeItem("Gardevoir", 61);
		const migrated = migrateNightTeam(team, entries, [
			{ item: edited, enabled: true },
			{ item: dedenne, enabled: true },
		]);
		expect(migrated[0]).toBe(edited.serialize());
		expect(migrated[2]).toBe(dedenne.serialize());
	});
});

describe("すきま隊の保存（PokedayFillerTeams）", () => {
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
		});
	});

	test("保存と読み込みが往復し、壊れた値は空になる", () => {
		const gardevoir = makeItem("Gardevoir");
		const teams: FillerTeams = {
			"みつあつめチョコワッフル": {
				slots: [gardevoir.serialize(), null],
				modes: ["draw", "auto"],
			},
		};
		saveFillerTeams(teams);
		expect(
			globalThis.localStorage.getItem(POKEDAY_FILLER_TEAMS_STORAGE_KEY),
		).not.toBeNull();
		expect(loadFillerTeams()).toEqual(teams);
		globalThis.localStorage.setItem(
			POKEDAY_FILLER_TEAMS_STORAGE_KEY,
			"not json",
		);
		expect(loadFillerTeams()).toEqual({});
	});

	test("旧形式は両枠とも自動へ移行し、手動モードだけの設定も残る", () => {
		const gardevoir = makeItem("Gardevoir");
		// 初期実装の保存形式：レシピ名 → 枠の配列。
		globalThis.localStorage.setItem(
			POKEDAY_FILLER_TEAMS_STORAGE_KEY,
			JSON.stringify({
				"みつあつめチョコワッフル": [gardevoir.serialize(), null],
			}),
		);
		expect(loadFillerTeams()).toEqual({
			"みつあつめチョコワッフル": {
				slots: [gardevoir.serialize(), null],
				modes: ["auto", "auto"],
			},
		});
		// 全体モード形式も、保存されていた mode によらず両枠自動へ移行。
		globalThis.localStorage.setItem(
			POKEDAY_FILLER_TEAMS_STORAGE_KEY,
			JSON.stringify({
				"みつあつめチョコワッフル": {
					slots: [gardevoir.serialize(), null],
					mode: "draw",
				},
			}),
		);
		expect(loadFillerTeams()).toEqual({
			"みつあつめチョコワッフル": {
				slots: [gardevoir.serialize(), null],
				modes: ["auto", "auto"],
			},
		});
		// 全枠空きでも、手動モードがあれば設定として保持する。
		globalThis.localStorage.setItem(
			POKEDAY_FILLER_TEAMS_STORAGE_KEY,
			JSON.stringify({
				"みつあつめチョコワッフル": {
					slots: [null, null],
					modes: ["draw", "sneaky"],
				},
			}),
		);
		expect(loadFillerTeams()).toEqual({
			"みつあつめチョコワッフル": {
				slots: [null, null],
				modes: ["draw", "sneaky"],
			},
		});
		// 全枠空き＋全枠自動は「未設定」と同じなので落とす。
		// 旧全体モードだけの設定も移行後は自動なので落とす。
		for (const value of [
			{ slots: [null, null], modes: ["auto", "auto"] },
			{ slots: [null, null], mode: "draw" },
		]) {
			globalThis.localStorage.setItem(
				POKEDAY_FILLER_TEAMS_STORAGE_KEY,
				JSON.stringify({ "みつあつめチョコワッフル": value }),
			);
			expect(loadFillerTeams()).toEqual({});
		}
		// 不正なモード値は自動に丸める。
		globalThis.localStorage.setItem(
			POKEDAY_FILLER_TEAMS_STORAGE_KEY,
			JSON.stringify({
				"みつあつめチョコワッフル": {
					slots: [gardevoir.serialize(), null],
					modes: ["unknown"],
				},
			}),
		);
		expect(loadFillerTeams()["みつあつめチョコワッフル"]?.modes).toEqual([
			"auto",
			"auto",
		]);
	});

	test("解決・剪定・移行は鍋要員と同じ規則（対象の制限なし）", () => {
		const venusaur = makeItem("Venusaur");
		const gardevoir = makeItem("Gardevoir");
		const entries = [venusaur, gardevoir].map((item) =>
			createBoxEntry(item.iv),
		);
		// 重複は1匹として扱う。食材スキル持ちでも回復スキル
		// 持ちでもないポケモンもそのまま解決できる（制限なし）。
		const resolved = resolveFillerTeam(
			[venusaur.serialize(), venusaur.serialize()],
			[venusaur, gardevoir],
		);
		expect(resolved.map((item) => item.iv.pokemonName)).toEqual([
			"Venusaur",
		]);
		// ボックスから消えたら落とし、全枠空きになったらキーも消える
		// （モードは既定値のケース）。
		const teams: FillerTeams = {
			"みつあつめチョコワッフル": {
				slots: [venusaur.serialize(), null],
				modes: ["auto", "auto"],
			},
		};
		// 前の枠が解決できなくても、後ろの枠のモードはその枠のまま。
		const resolvedCrew = resolveFillerCrew(
			{
				slots: ["missing", gardevoir.serialize()],
				modes: ["draw", "sneaky"],
			},
			[venusaur, gardevoir],
		);
		expect(resolvedCrew).toHaveLength(1);
		expect(resolvedCrew[0]?.item).toBe(gardevoir);
		expect(resolvedCrew[0]?.slotIndex).toBe(1);
		expect(resolvedCrew[0]?.modeSelection).toBe("sneaky");
		expect(pruneFillerTeams(teams, entries.slice(1))).toEqual({});
		expect(pruneFillerTeams(teams, entries)).toBe(teams);
		// 手動モードがあれば、全枠空きになっても設定は残る。
		const drawTeams: FillerTeams = {
			"みつあつめチョコワッフル": {
				slots: [venusaur.serialize(), null],
				modes: ["draw", "sneaky"],
			},
		};
		expect(pruneFillerTeams(drawTeams, entries.slice(1))).toEqual({
			"みつあつめチョコワッフル": {
				slots: [null, null],
				modes: ["draw", "sneaky"],
			},
		});
		// 編集でシリアライズが変わったら参照を書き換える（モードは保持）。
		const edited = updateBoxEntry(entries[0] as BoxEntry, {
			...boxEntryToFormValues(entries[0] as BoxEntry),
			level: 61,
		});
		const migrated = migrateFillerTeams(drawTeams, entries, [
			edited,
			entries[1] as BoxEntry,
		]);
		expect(migrated["みつあつめチョコワッフル"]?.slots[0]).toBe(
			edited.item.serialize(),
		);
		expect(migrated["みつあつめチョコワッフル"]?.modes).toEqual([
			"draw",
			"sneaky",
		]);
		expect(migrateFillerTeams(teams, entries, entries)).toBe(teams);
	});
});

describe("すきま隊（calculateFillerCrewResult）", () => {
	const helpParameter = createPokedayHelpParameterWith({
		helpBonusCount: 0,
		baseParameter: { event: "none" },
	});

	test("モード「いつのまに育成」は全部きのみで、スキルは上乗せしない", () => {
		const venusaur = makeItem("Venusaur");
		const pikachu = makeItem("Pikachu");
		const result = calculateFillerCrewResult({
			remainingDays: 1.5,
			crew: [venusaur, pikachu],
			helpParameter,
			mode: "sneaky",
		});
		expect(result.remainingDays).toBe(1.5);
		expect(result.members.map((member) => member.mode)).toEqual([
			"sneaky",
			"sneaky",
		]);
		// 充当は枠順ではなく時給換算の高い順：ピカチュウが先に
		// 上限の24時間、フシギバナは残りの12時間。
		expect(result.members.map((member) => member.item)).toEqual([
			pikachu,
			venusaur,
		]);
		expect(result.members.map((member) => member.slotIndex)).toEqual([1, 0]);
		expect(result.members[0]?.hours).toBe(24);
		expect(result.members[1]?.hours).toBe(12);
		// スキル抽選がないので発動回数も0。
		expect(
			result.members.every((member) => member.skillActivations === 0),
		).toBe(true);
		expect(result.totalDays).toBeCloseTo(1.5, 9);
		// エナジーはきのみ分のみ（getSneakySnackingEnergy の
		// berryEnergy そのまま）。食材は拾わないので隙間食材は0。
		const venusaurResult = result.members.find(
			(member) => member.item === venusaur,
		)!;
		const sneakyA = getSneakySnackingEnergy(venusaur, helpParameter, 12);
		expect(venusaurResult.referenceEnergy).toBeCloseTo(
			sneakyA.berryEnergy,
			6,
		);
		expect(venusaurResult.ingredientEnergy).toBe(0);
		expect(venusaurResult.ingredients).toEqual([]);
		// ピカチュウ（エナジーチャージS持ち）でもスキル抽選が
		// ないので、スキルエナジーは乗らない。
		const pikachuResult = result.members.find(
			(member) => member.item === pikachu,
		)!;
		const sneakyB = getSneakySnackingEnergy(pikachu, helpParameter, 24);
		expect(sneakyB.skillEnergy).toBeGreaterThan(0);
		expect(pikachuResult.referenceEnergy).toBeCloseTo(
			sneakyB.berryEnergy,
			6,
		);
		expect(pikachuResult.skillEnergy).toBe(0);
		expect(result.totalIngredientEnergy).toBe(0);
		expect(result.totalReferenceEnergy).toBeCloseTo(
			(result.members[0]?.referenceEnergy ?? 0) +
				(result.members[1]?.referenceEnergy ?? 0),
			9,
		);
		// モード省略時は既定の自動（この2匹はどちらも抽選が勝つ）。
		const defaulted = calculateFillerCrewResult({
			remainingDays: 1.5,
			crew: [venusaur, pikachu],
			helpParameter,
		});
		expect(defaulted.members.map((member) => member.modeSelection)).toEqual([
			"auto",
			"auto",
		]);
		expect(defaulted.members.map((member) => member.mode)).toEqual([
			"draw",
			"draw",
		]);
		expect(defaulted.totalReferenceEnergy).toBeGreaterThan(
			result.totalReferenceEnergy,
		);
	});

	test("モード「抽選する」は通常抽選＋隙間食材（素のエナジー×料理の倍率）", () => {
		const venusaur = makeItem("Venusaur");
		const { awakeHours, asleepHours } = getAwakeAsleepWindow(helpParameter);
		const prorate = (total: number, awakeValue: number, hours: number) =>
			(awakeValue * Math.min(hours, awakeHours)) / awakeHours +
			((total - awakeValue) * Math.max(0, hours - awakeHours)) /
				asleepHours;
		// 隙間食材の期待値：通常供給（24h と起きている時間帯）の
		// 個数を稼働時間で按分し、食材の素のエナジーを掛ける。
		const expectedIngredientEnergy = (hours: number, rate: number) => {
			const detailDay = getDailyIngredientDetailMapWithStrengthParameter(
				venusaur,
				helpParameter,
			);
			const detailAwake = getDailyIngredientAwakeDetailMap(
				venusaur,
				helpParameter,
			);
			let sum = 0;
			for (const [name, detail] of Object.entries(detailDay)) {
				if (detail === undefined) {
					continue;
				}
				const key = name as IngredientName;
				sum +=
					prorate(detail.total, detailAwake[key]?.total ?? 0, hours) *
					ingredientStrength[key] *
					rate;
			}
			return sum;
		};
		const noBonusDish = createStrengthParameter({
			fieldBonus: 0,
			event: "none",
		});
		const result = calculateFillerCrewResult({
			remainingDays: 1,
			crew: [venusaur],
			helpParameter,
			mode: "draw",
			dishParameter: noBonusDish,
		});
		expect(result.members[0]?.mode).toBe("draw");
		expect(result.members[0]?.hours).toBe(24);
		// きのみ＋スキルは通常の参考エナジー（24h ぶんそのまま）。
		const stats = getMemberSkillStats(venusaur, helpParameter, 0);
		const expectedIngredient = expectedIngredientEnergy(24, 1);
		expect(expectedIngredient).toBeGreaterThan(0);
		expect(result.members[0]?.ingredientEnergy).toBeCloseTo(
			expectedIngredient,
			6,
		);
		expect(result.members[0]?.referenceEnergy).toBeCloseTo(
			stats.berryStrength + stats.skillEnergy + expectedIngredient,
			6,
		);
		expect(result.totalIngredientEnergy).toBeCloseTo(expectedIngredient, 6);
		// フィールドボーナスは追加食材分も含めた合計にかかる
		// （本家の料理エナジー式）ので、隙間食材のエナジーは
		// 倍率ぶん増える。きのみ＋スキル分は変わらない。
		const fieldDish = createStrengthParameter({
			fieldBonus: 100,
			event: "none",
		});
		const withField = calculateFillerCrewResult({
			remainingDays: 1,
			crew: [venusaur],
			helpParameter,
			mode: "draw",
			dishParameter: fieldDish,
		});
		expect(withField.members[0]?.ingredientEnergy).toBeCloseTo(
			expectedIngredient * 2,
			6,
		);
		expect(withField.members[0]?.referenceEnergy).toBeCloseTo(
			stats.berryStrength + stats.skillEnergy + expectedIngredient * 2,
			6,
		);
	});

	test("充当優先順位は枠順ではなく採用モードの時給換算の高い順", () => {
		// 同じ種族・同じ手動モードでレベルだけ違う2匹を、弱い方を
		// 枠1、強い方を枠2に置く。枠順と逆に強い方が先に24時間。
		const low = makeItem("Venusaur", 30);
		const high = makeItem("Venusaur", 60);
		const result = calculateFillerCrewResult({
			remainingDays: 1.5,
			crew: [
				{ item: low, slotIndex: 0, modeSelection: "sneaky" },
				{ item: high, slotIndex: 1, modeSelection: "sneaky" },
			],
			helpParameter,
		});
		expect(result.members.map((member) => member.item)).toEqual([high, low]);
		expect(result.members.map((member) => member.slotIndex)).toEqual([1, 0]);
		expect(result.members.map((member) => member.hours)).toEqual([24, 12]);
		expect(result.members[0]!.energyPerHour).toBeGreaterThan(
			result.members[1]!.energyPerHour,
		);
	});

	test("自動モードは両方向ともエナジーが高い方を採用し、手動固定が優先する", () => {
		const venusaur = makeItem("Venusaur");
		const salamence = makeItem("Salamence");
		const totalOf = (
			item: PokemonBoxItem,
			modeSelection: "auto" | "sneaky" | "draw",
		) =>
			calculateFillerCrewResult({
				remainingDays: 1,
				crew: [{ item, modeSelection }],
				helpParameter,
			}).members[0]!;
		// フシギバナは抽選、ボーマンダはいつのまに育成が勝つ。
		expect(totalOf(venusaur, "draw").referenceEnergy).toBeGreaterThan(
			totalOf(venusaur, "sneaky").referenceEnergy,
		);
		expect(totalOf(venusaur, "auto").mode).toBe("draw");
		expect(totalOf(salamence, "sneaky").referenceEnergy).toBeGreaterThan(
			totalOf(salamence, "draw").referenceEnergy,
		);
		expect(totalOf(salamence, "auto").mode).toBe("sneaky");
		// 手動固定は自動の判定より優先し、負ける方の値そのままになる。
		const venusaurSneaky = totalOf(venusaur, "sneaky");
		expect(venusaurSneaky.modeSelection).toBe("sneaky");
		expect(venusaurSneaky.mode).toBe("sneaky");
		expect(venusaurSneaky.ingredients).toEqual([]);
		const salamenceDraw = totalOf(salamence, "draw");
		expect(salamenceDraw.modeSelection).toBe("draw");
		expect(salamenceDraw.mode).toBe("draw");
		expect(salamenceDraw.ingredients.length).toBeGreaterThan(0);
	});

	test("枠ごとに違う採用モードでも、時給換算の高い順に充当する", () => {
		const venusaur = makeItem("Venusaur");
		const salamence = makeItem("Salamence");
		const result = calculateFillerCrewResult({
			remainingDays: 1.5,
			crew: [
				{ item: venusaur, slotIndex: 0, modeSelection: "auto" },
				{ item: salamence, slotIndex: 1, modeSelection: "auto" },
			],
			helpParameter,
		});
		// ボーマンダ（いつのまに）の時給換算がフシギバナ（抽選）より
		// 高いため、枠順と逆にボーマンダが先に24時間受け持つ。
		expect(result.members.map((member) => member.item)).toEqual([
			salamence,
			venusaur,
		]);
		expect(result.members.map((member) => member.mode)).toEqual([
			"sneaky",
			"draw",
		]);
		expect(result.members.map((member) => member.hours)).toEqual([24, 12]);
		expect(result.members[0]?.ingredients).toEqual([]);
		expect(result.members[1]?.ingredients.length).toBeGreaterThan(0);
		expect(result.members[1]?.ingredientEnergy).toBeGreaterThan(0);
	});

	test("余り0・余りが要員の上限を超える・余りが定義できない場合", () => {
		const crew = [makeItem("Venusaur"), makeItem("Bewear")];
		// 余り0なら全員稼働なし。
		const zero = calculateFillerCrewResult({
			remainingDays: 0,
			crew,
			helpParameter,
		});
		expect(zero.members.map((member) => member.hours)).toEqual([0, 0]);
		expect(zero.totalDays).toBe(0);
		expect(zero.totalReferenceEnergy).toBe(0);
		// 余りが2匹の上限（2人日）を超えても、埋められるのは2人日まで。
		const over = calculateFillerCrewResult({
			remainingDays: 3.5,
			crew,
			helpParameter,
		});
		expect(over.members.map((member) => member.hours)).toEqual([24, 24]);
		expect(over.totalDays).toBeCloseTo(2, 9);
		// 本隊の日数が出ない（余りが定義できない）ときは null で、
		// 要員は稼働しない。
		const undef = calculateFillerCrewResult({
			remainingDays: null,
			crew,
			helpParameter,
		});
		expect(undef.remainingDays).toBeNull();
		expect(undef.members.map((member) => member.hours)).toEqual([0, 0]);
		expect(undef.totalDays).toBe(0);
	});

	test("すきま隊はメイン編成の計算（稼働・効率・供給・ボーナス）に影響しない", () => {
		const parameter = createStrengthParameter({
			recipeLevel: 30,
			recipeBonus: 25,
			fieldBonus: 0,
			event: "none",
			isEnergyAlwaysFull: true,
			sleepScore: 100,
		});
		const items = makeBox();
		const waffle = recipeByName("みつあつめチョコワッフル");
		const args = {
			items,
			recipe: waffle,
			parameter,
			helpParameter,
			mealCount: 3 as const,
			team: items,
		};
		const before = calculateBoxRecipeResult(args);
		calculateFillerCrewResult({
			remainingDays: 2,
			crew: [makeItem("Venusaur"), makeItem("Gardevoir")],
			helpParameter,
		});
		const after = calculateBoxRecipeResult(args);
		expect(after.totalDays).toBe(before.totalDays);
		expect(after.energyPerDay).toBe(before.energyPerDay);
		expect(after.hoursByPokemon).toEqual(before.hoursByPokemon);
		expect(after.shortfall).toEqual(before.shortfall);
		expect(after.teamSkillBonus).toEqual(before.teamSkillBonus);
		expect(after.totalEnergy).toBe(before.totalEnergy);
	});

	test("フィールドボーナスがきのみ・スキルエナジーにも上流どおり掛かる（ラピス・86%・ジュカイン）", () => {
		// 検証フィクスチャ：ラピスラズリ湖畔（fieldIndex 4）・
		// フィールドボーナス86・ジュカイン Lv70・性格 Naive・
		// サブスキル おてボ/きのみS/おてスピS/所持M・スキルLv6。
		const sceptile = new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Sceptile",
				level: 70,
				skillLevel: 6,
				ingredient: "AAA",
				nature: new Nature("Naive"),
				subSkills: new SubSkillList({
					lv10: new SubSkill("Helping Bonus"),
					lv25: new SubSkill("Berry Finding S"),
					lv50: new SubSkill("Helping Speed S"),
					// 上流 SubSkillList の枠は lv70（第4枠）。
					lv70: new SubSkill("Inventory Up M"),
				}),
			}),
		);
		const fieldParameter = createPokedayHelpParameterWith({
			// 上流の定義は「自分以外」の人数。ジュカイン本人が
			// 所持者なので、合計1人分は上流へは0で渡る。
			helpBonusCount: 0,
			baseParameter: { fieldIndex: 4, fieldBonus: 86 },
		});
		expect(fieldParameter.fieldBonus).toBe(86);
		// 上流を同じパラメータで直接計算した値。
		const upstream = new PokemonStrength(sceptile.iv, {
			...fieldParameter,
			period: 24,
			helpBonusCount: 0,
		}).calculate();
		// 参考エナジー（getMemberSkillStats）は上流の値と一致する。
		const stats = getMemberSkillStats(sceptile, fieldParameter, 1);
		expect(stats.berryStrength).toBeCloseTo(upstream.berryTotalStrength, 6);
		expect(stats.skillEnergy).toBeCloseTo(
			referenceSkillEnergy(
				"Berry Burst",
				upstream.skillStrength,
				upstream.skillStrength2,
			),
			6,
		);
		// 目安：きのみ ≈120,689（フィールドボーナスなしでは約34,000）。
		expect(stats.berryStrength).toBeGreaterThan(120_000);
		expect(stats.berryStrength).toBeLessThan(135_000);
		// フィールドボーナスは個数・回数には効かない（上流は
		// エナジー値への乗算のみ）。供給量マップは不変。
		const noBonusParameter = createPokedayHelpParameterWith({
			helpBonusCount: 1,
			baseParameter: { fieldIndex: 4, fieldBonus: 0 },
		});
		const statsNoBonus = getMemberSkillStats(sceptile, noBonusParameter, 1);
		expect(stats.helpCount).toBeCloseTo(statsNoBonus.helpCount, 9);
		expect(stats.skillCount).toBeCloseTo(statsNoBonus.skillCount, 9);
		expect(
			getDailyIngredientDetailMapWithStrengthParameter(
				sceptile,
				fieldParameter,
				1,
			),
		).toEqual(
			getDailyIngredientDetailMapWithStrengthParameter(
				sceptile,
				noBonusParameter,
				1,
			),
		);
		// すきま隊 draw：24時間フル稼働なら きのみ・スキルは
		// 参考エナジーの値そのまま（按分なし）。
		const draw = calculateFillerCrewResult({
			remainingDays: 1,
			crew: [sceptile],
			helpParameter: fieldParameter,
			mode: "draw",
			dishParameter: createStrengthParameter({
				fieldBonus: 0,
				event: "none",
			}),
		});
		expect(draw.members[0]?.berryEnergy).toBeCloseTo(stats.berryStrength, 4);
		expect(draw.members[0]?.skillEnergy).toBeCloseTo(stats.skillEnergy, 4);
		// すきま隊 sneaky：きのみ単価は berryStrength から逆算する
		// ので、フィールドボーナス込みの単価になる（上流の内訳
		// から再構成した期待値と一致する）。
		const sneaky = getSneakySnackingEnergy(sceptile, fieldParameter, 24, 1);
		const unit =
			upstream.berryStrength /
			(upstream.berryCountPerNormalHelp * upstream.berryNormalHelpCount +
				upstream.berryCountPerSneakySnacking *
					upstream.total.sneakySnacking);
		const expectedSneaky =
			upstream.total.all * upstream.berryCountPerNormalHelp * unit;
		expect(sneaky.berryEnergy).toBeCloseTo(expectedSneaky, 4);
		expect(sneaky.berryEnergy).toBeGreaterThan(stats.berryStrength);
		const fillerSneaky = calculateFillerCrewResult({
			remainingDays: 1,
			crew: [sceptile],
			helpParameter: fieldParameter,
			mode: "sneaky",
		});
		expect(fillerSneaky.members[0]?.referenceEnergy).toBeCloseTo(
			sneaky.berryEnergy,
			4,
		);
	});

	test("パリティ：アプリ構築パラメータ（非既定のステップ1設定）が上流直接計算と一致する（きのみとくい）", () => {
		// きのみとくいの代表としてライチュウ。ステップ1設定は
		// アプリの単一経路（全項目必須）で構築し、フィールド
		// ボーナス・島・イベントをすべて非既定値にする。
		// 設定の渡し漏れが再発すると上流直接計算とずれて落ちる。
		const raichu = makeItem("Raichu", 60);
		const param = createPokedayHelpParameterFromSettings(
			{
				event: "latios and the soul dew 2nd week",
				fieldIndex: 4,
				favoriteType: ["grass", "psychic", "fighting"],
				expertEffect: "berry",
				fieldBonus: 86,
				tapFrequencyAwake: 1,
				tapFrequencyAsleep: 1,
				isGoodCampTicketSet: false,
				isEnergyAlwaysFull: true,
			},
			0,
		);
		const upstream = new PokemonStrength(raichu.iv, {
			...param,
			period: 24,
			helpBonusCount: 0,
		}).calculate();
		const stats = getMemberSkillStats(raichu, param, 0);
		expect(stats.berryStrength).toBeCloseTo(upstream.berryTotalStrength, 6);
		expect(stats.skillEnergy).toBeCloseTo(
			referenceSkillEnergy(
				"Charge Strength S",
				upstream.skillStrength,
				upstream.skillStrength2,
			),
			6,
		);
		expect(stats.berryStrength).toBeGreaterThan(0);
		expect(stats.skillEnergy).toBeGreaterThan(0);
		// すきま隊 draw の きのみ・スキルも同じ値になる。
		const draw = calculateFillerCrewResult({
			remainingDays: 1,
			crew: [raichu],
			helpParameter: param,
			mode: "draw",
			dishParameter: createStrengthParameter({
				fieldBonus: 0,
				event: "none",
			}),
		});
		expect(draw.members[0]?.berryEnergy).toBeCloseTo(stats.berryStrength, 4);
		expect(draw.members[0]?.skillEnergy).toBeCloseTo(stats.skillEnergy, 4);
	});
});

describe("要員枠のおてつだいボーナス（連隊・すきま隊の期待人数）", () => {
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
	const withBonus = (pokemonName: string, skillLevel = 1) =>
		new PokemonBoxItem(
			new PokemonIv({
				pokemonName,
				level: 60,
				skillLevel,
				ingredient: "AAA",
				subSkills: new SubSkillList({
					lv10: new SubSkill("Helping Bonus"),
				}),
			}),
		);
	const makeSkillItem = (pokemonName: string, skillLevel: number) =>
		new PokemonBoxItem(
			new PokemonIv({
				pokemonName,
				level: 60,
				skillLevel,
				ingredient: "AAA",
			}),
		);

	test("鍋隊：隊内の所持者数が全員の発動レートに効く（閉形式と一致）", () => {
		// ジバコイル2匹（1匹がおてボ持ち）→ 隊内の人数は1。
		// 必要発動回数3回に届く T は、人数1で計算した2匹分の
		// レート（起きている時間帯／寝ている時間帯）の合計から
		// 閉形式で求まる。
		const recipe = recipeByName("いあいぎりすき焼きカレー");
		const crew = [withBonus("Magnezone"), makeItem("Magnezone")];
		const result = calculatePotCrewResult({
			recipe,
			baseCapacity: 81,
			isGoodCampTicketSet: false,
			helpParameter,
			mealCount: 1,
			crew,
		});
		const { awakeHours, asleepHours } = getAwakeAsleepWindow(helpParameter);
		let awakeRate = 0;
		let asleepRate = 0;
		for (const item of crew) {
			const stats = getMemberSkillStats(item, helpParameter, 1);
			const awakeCount = getMemberAwakeSkillCount(item, helpParameter, 1);
			awakeRate += awakeCount / awakeHours;
			asleepRate += (stats.skillCount - awakeCount) / asleepHours;
		}
		const atAwakeEnd = awakeRate * awakeHours;
		const exact =
			3 <= atAwakeEnd
				? 3 / awakeRate
				: awakeHours + (3 - atAwakeEnd) / asleepRate;
		const expectedHours = Math.ceil((exact - 1e-9) * 100) / 100;
		expect(result.requiredActivations).toBe(3);
		expect(result.hours).toBe(expectedHours);
		// 所持者がいない同じ顔ぶれより短い時間で届く。
		const without = calculatePotCrewResult({
			recipe,
			baseCapacity: 81,
			isGoodCampTicketSet: false,
			helpParameter,
			mealCount: 1,
			crew: [makeItem("Magnezone"), makeItem("Magnezone")],
		});
		expect(result.hours ?? 0).toBeLessThan(without.hours ?? 0);
	});

	test("チャンス隊：隊内の所持者数で目標発動までの時間が縮む", () => {
		const waffle = recipeByName("みつあつめチョコワッフル");
		const withCrew = calculateChanceCrewResult({
			finalEnergy: waffle.baseEnergy,
			crew: [withBonus("Dedenne", 6), makeSkillItem("Dedenne", 6)],
			targetActivations: 3,
			helpParameter,
		});
		const withoutCrew = calculateChanceCrewResult({
			finalEnergy: waffle.baseEnergy,
			crew: [makeSkillItem("Dedenne", 6), makeSkillItem("Dedenne", 6)],
			targetActivations: 3,
			helpParameter,
		});
		expect(withCrew.targetReached).toBe(true);
		expect(withoutCrew.targetReached).toBe(true);
		expect(withCrew.hours).toBeLessThan(withoutCrew.hours);
		expect(withCrew.totalActivations).toBeCloseTo(3, 0);
	});

	test("回復隊は1枠：2匹渡しても1匹だけが対象で、所持者なら速い", () => {
		const waffle = recipeByName("みつあつめチョコワッフル");
		const args = {
			team: makeBox(),
			recipe: waffle,
			mealCount: 3 as const,
			finalEnergy: getRecipeFinalEnergy(waffle, parameter),
			helpParameter,
		};
		const withCrew = calculateVigorMaintenanceResult({
			...args,
			crew: [withBonus("Gardevoir", 6), makeSkillItem("Gardevoir", 6)],
		});
		const withoutCrew = calculateVigorMaintenanceResult({
			...args,
			crew: [makeSkillItem("Gardevoir", 6), makeSkillItem("Gardevoir", 6)],
		});
		// 1枠化により2匹目は計算対象外（要員は1匹だけ）。
		expect(withCrew.maintain95.crew).toHaveLength(1);
		expect(withoutCrew.maintain95.crew).toHaveLength(1);
		// 所持者の方が同じ時間で多く回復できる（不足が小さいか
		// 必要時間が短い）。
		const withShortfall =
			withCrew.maintain95.crewRemainingPoints +
			(withCrew.maintain95.crewHours ?? 24);
		const withoutShortfall =
			withoutCrew.maintain95.crewRemainingPoints +
			(withoutCrew.maintain95.crewHours ?? 24);
		expect(withShortfall).toBeLessThan(withoutShortfall);
	});

	test("連隊：他隊の所持者が鍋隊・回復隊の生産を速くする", () => {
		const waffle = recipeByName("みつあつめチョコワッフル");
		const finalEnergy = getRecipeFinalEnergy(waffle, parameter);
		const supportArgs = (chanceItem: PokemonBoxItem) => ({
			pot: {
				recipe: waffle,
				mealCount: 3 as const,
				baseCapacity: 81,
				isGoodCampTicketSet: false,
				crew: [makeSkillItem("Magnezone", 6), makeSkillItem("Magneton", 6)],
				helpParameter,
			},
			chance: {
				finalEnergy,
				crew: [chanceItem],
				targetActivations: 3,
				helpParameter,
			},
			vigor: {
				team: makeBox(),
				recipe: waffle,
				mealCount: 3 as const,
				finalEnergy,
				helpParameter,
				crew: [makeSkillItem("Gardevoir", 6)],
			},
		});
		const withHolder = calculateSupportCrews(
			supportArgs(withBonus("Dedenne", 6)),
		);
		const withoutHolder = calculateSupportCrews(
			supportArgs(makeSkillItem("Dedenne", 6)),
		);
		// チャンス隊の所持者がいる間、鍋隊・回復隊も速くなる
		// （連隊全体でおてぼを数えるため）。
		expect(withHolder.iterations).toBeGreaterThan(1);
		expect(withHolder.potResult.hours ?? 24).toBeLessThan(
			withoutHolder.potResult.hours ?? 24,
		);
		const vigorScore = (result: typeof withHolder) =>
			result.vigorResult.maintain95.crewRemainingPoints +
			(result.vigorResult.maintain95.crewHours ?? 24);
		expect(vigorScore(withHolder)).toBeLessThan(vigorScore(withoutHolder));
	});

	test("連隊：所持者がいなければ従来の個別計算と完全一致", () => {
		const waffle = recipeByName("みつあつめチョコワッフル");
		const finalEnergy = getRecipeFinalEnergy(waffle, parameter);
		const potArgs = {
			recipe: waffle,
			mealCount: 3 as const,
			baseCapacity: 81,
			isGoodCampTicketSet: false,
			crew: [makeSkillItem("Magnezone", 6), makeSkillItem("Magneton", 6)],
			helpParameter,
		};
		const vigorArgs = {
			team: makeBox(),
			recipe: waffle,
			mealCount: 3 as const,
			finalEnergy,
			helpParameter,
			crew: [makeSkillItem("Gardevoir", 6)],
		};
		const support = calculateSupportCrews({
			pot: potArgs,
			chance: {
				finalEnergy,
				crew: [makeSkillItem("Dedenne", 6)],
				targetActivations: 3,
				helpParameter,
			},
			vigor: vigorArgs,
		});
		const { potResult, vigorResult: vigorBase } = calculatePotVigorPair({
			pot: potArgs,
			vigor: vigorArgs,
		});
		const chanceResult = calculateChanceCrewResult({
			finalEnergy,
			crew: [makeSkillItem("Dedenne", 6)],
			targetActivations: 3,
			helpParameter,
			potTeamChance: potResult.mysticalFireChanceSources,
		});
		const vigorResult = applySurplusWorkCredit({
			vigor: vigorArgs,
			vigorResult: vigorBase,
			otherCrewSurplusMembers: [
				...potResult.members,
				...chanceResult.members,
			],
			otherFaceWorkDays: [
				...potResult.members.map((member) => ({
					item: member.item,
					days: member.hours / 24,
				})),
				...chanceResult.members.map((member) => ({
					item: member.item,
					days: member.hours / 24,
				})),
			],
		});
		expect(support.iterations).toBe(1);
		expect(support.potResult.hours).toBe(potResult.hours);
		expect(support.chanceResult.hours).toBe(chanceResult.hours);
		expect(support.vigorResult.maintain95.crewHours).toBe(
			vigorResult.maintain95.crewHours,
		);
		expect(support.vigorResult.maintain95.remainder).toBe(
			vigorResult.maintain95.remainder,
		);
		expect(support.vigorResult.maintain95.main.totalDays).toBe(
			vigorResult.maintain95.main.totalDays,
		);
	});

	test("すきま隊：期待所持者数の計算（仮想枠・上限5）", () => {
		const holder = withBonus("Venusaur");
		const plain = makeItem("Pikachu");
		// 本人1枠＋仮想4枠。母集団の半分が所持者なら k=2。
		expect(
			fillerHelpingBonusExpectedCount({
				fillerItems: [plain],
				pool: [
					{ item: holder, hours: 24 },
					{ item: plain, hours: 24 },
				],
			}),
		).toBeCloseTo(2, 9);
		// 相方が所持者で母集団に所持者なしなら k=1。
		expect(
			fillerHelpingBonusExpectedCount({
				fillerItems: [holder, plain],
				pool: [{ item: plain, hours: 24 }],
			}),
		).toBeCloseTo(1, 9);
		// 上限5で頭打ち（2人＋仮想3枠全て所持者）。
		expect(
			fillerHelpingBonusExpectedCount({
				fillerItems: [holder, withBonus("Bewear")],
				pool: [{ item: holder, hours: 24 }],
			}),
		).toBe(5);
		// 母集団が空ならすきま隊内の人数だけ。
		expect(
			fillerHelpingBonusExpectedCount({
				fillerItems: [holder, plain],
				pool: [],
			}),
		).toBe(1);
	});

	test("すきま隊：期待所持者数で生産レートが決まる（小数も可）", () => {
		const pikachu = makeItem("Pikachu");
		const atCount = (expectedCount: number) =>
			calculateFillerCrewResult({
				remainingDays: 1,
				crew: [pikachu],
				helpParameter,
				mode: "sneaky",
				helpingBonusExpectedCount: expectedCount,
			}).members[0]!.referenceEnergy;
		expect(atCount(2)).toBeCloseTo(
			getSneakySnackingEnergy(pikachu, helpParameter, 24, 2).berryEnergy,
			6,
		);
		// 小数は隣り合う人数の値の線形補間。
		expect(atCount(0.5)).toBeCloseTo((atCount(0) + atCount(1)) / 2, 6);
		expect(atCount(2)).toBeGreaterThan(atCount(0));
	});

	test("すきま隊：隊内の所持者数が全員のエナジーに効く（両モード）", () => {
		// いつのまに育成：所持者本人だけでなく、もう1匹の
		// エナジーも人数1の計算と一致する（隊全員に効く）。
		const sneaky = calculateFillerCrewResult({
			remainingDays: 1.5,
			crew: [withBonus("Venusaur"), makeItem("Pikachu")],
			helpParameter,
			mode: "sneaky",
		});
		const pikachu = makeItem("Pikachu");
		const pikachuResult = sneaky.members.find(
			(member) => member.item.iv.pokemonName === "Pikachu",
		)!;
		// 充当順は時給換算順なので、ピカチュウが先に24時間受け持つ。
		expect(pikachuResult.hours).toBe(24);
		expect(pikachuResult.referenceEnergy).toBeCloseTo(
			getSneakySnackingEnergy(pikachu, helpParameter, 24, 1).berryEnergy,
			6,
		);
		const sneakyWithout = calculateFillerCrewResult({
			remainingDays: 1.5,
			crew: [makeItem("Venusaur"), makeItem("Pikachu")],
			helpParameter,
			mode: "sneaky",
		});
		expect(sneaky.totalReferenceEnergy).toBeGreaterThan(
			sneakyWithout.totalReferenceEnergy,
		);
		// 抽選する：合計エナジーが増える。
		const draw = calculateFillerCrewResult({
			remainingDays: 1,
			crew: [withBonus("Venusaur"), makeItem("Venusaur")],
			helpParameter,
			mode: "draw",
		});
		const drawWithout = calculateFillerCrewResult({
			remainingDays: 1,
			crew: [makeItem("Venusaur"), makeItem("Venusaur")],
			helpParameter,
			mode: "draw",
		});
		expect(draw.totalReferenceEnergy).toBeGreaterThan(
			drawWithout.totalReferenceEnergy,
		);
	});
});

describe("合計表（calculateCombinedTables）", () => {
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
	const waffle = recipeByName("みつあつめチョコワッフル");
	const finalEnergy = getRecipeFinalEnergy(waffle, parameter);
	const gardevoir6 = () =>
		new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Gardevoir",
				level: 60,
				skillLevel: 6,
				ingredient: "AAA",
			}),
		);
	const dedenne6 = () =>
		new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Dedenne",
				level: 60,
				skillLevel: 6,
				ingredient: "AAA",
			}),
		);
	const noFiller = () =>
		calculateFillerCrewResult({
			remainingDays: 0,
			crew: [],
			helpParameter,
		});
	const fillersOf = (filler: ReturnType<typeof noFiller>) => ({
		maintain95: filler,
		maintain61: filler,
		noRecovery: filler,
	});
	// 大成功10%期待値込みの料理エナジー（1食分）。
	const expectedCooking = finalEnergy * 1.1;

	test("帰属ルール：料理は本隊だけ、チャンスは発生源で分かれ、鍋・回復には配分しない", () => {
		const items = makeBox();
		const pot = calculatePotCrewResult({
			recipe: recipeByName("いあいぎりすき焼きカレー"),
			mealCount: 1,
			baseCapacity: 81,
			isGoodCampTicketSet: false,
			crew: [makeItem("Magnezone"), makeItem("Magneton")],
			helpParameter,
		});
		// 本隊のチャンス持ちの切り出し（items[0] を24時間フル稼働
		// として手組みする。候補の切り出し自体は別のテストで担保）。
		const mainItem = items[0]!;
		const stats = getMemberSkillStats(mainItem, helpParameter, 0);
		const awakeCount = getMemberAwakeSkillCount(mainItem, helpParameter, 0);
		const { awakeHours, asleepHours } = getAwakeAsleepWindow(helpParameter);
		const mainSource: MainTeamChanceSource = {
			item: mainItem,
			amount: 10,
			awakeRate: awakeCount / awakeHours,
			asleepRate: (stats.skillCount - awakeCount) / asleepHours,
			hours: 24,
		};
		const chance = calculateChanceCrewResult({
			finalEnergy,
			crew: [dedenne6()],
			targetActivations: 3,
			helpParameter,
			mainTeamChance: [mainSource],
		});
		expect(chance.mainChanceGain).toBeGreaterThan(0);
		expect(chance.incrementalGain).toBeGreaterThan(0);
		const vigor = calculateVigorMaintenanceResult({
			team: items,
			recipe: waffle,
			mealCount: 1,
			finalEnergy,
			helpParameter,
			crew: [gardevoir6()],
		});
		const tables = calculateCombinedTables({
			team: items,
			finalEnergy,
			mealCount: 1,
			recipeIngredients: waffle.ingredients,
			greatSuccessExpectedEnergy: expectedCooking,
			helpParameter,
			vigor,
			pot,
			chance,
			fillers: fillersOf(noFiller()),
		});
		expect(tables.map((table) => table.scenario)).toEqual([
			"maintain95",
			"maintain61",
			"noRecovery",
		]);
		const table = tables[0]!;
		const mainRows = table.rows.filter((row) => row.role === "main");
		const potRows = table.rows.filter((row) => row.role === "pot");
		const chanceRows = table.rows.filter((row) => row.role === "chance");
		const vigorRows = table.rows.filter((row) => row.role === "vigor");
		expect(mainRows).toHaveLength(4);
		expect(potRows).toHaveLength(2);
		expect(chanceRows).toHaveLength(1);
		expect(vigorRows).toHaveLength(1);
		// 料理エナジーは本隊だけに、合計が期待値込みの全量になる。
		const cookingSum = mainRows.reduce(
			(sum, row) => sum + row.cookingEnergy,
			0,
		);
		expect(cookingSum).toBeCloseTo(expectedCooking, 6);
		expect(table.cookingBaseTotal).toBeCloseTo(finalEnergy, 9);
		expect(table.cookingExpectedTotal).toBeCloseTo(expectedCooking, 9);
		for (const row of [...potRows, ...chanceRows, ...vigorRows]) {
			expect(row.cookingEnergy).toBe(0);
		}
		// チャンス増加は発生源で分かれてスキル欄に合算される
		// （専用の列は廃止）：本隊分は本隊の持ち主のスキル欄に
		// だけ、要員の限界貢献分はチャンス要員のスキル欄にだけ
		// 入る。基準は「そのシナリオの自分自身のスキルエナジー
		// ＋スキル（メンバ依存）の寄せ分」。
		const main95 = vigor.maintain95.main;
		const baseSkill = (index: number) =>
			(main95.skillEnergyByPokemon[index] ?? 0) +
			(main95.teamSkillBonusEnergyByPokemon[index] ?? 0);
		const holderRow = mainRows.find((row) => row.item === mainItem);
		const holderIndex = mainRows.findIndex(
			(row) => row.item === mainItem,
		);
		expect(holderRow?.skillEnergy).toBeCloseTo(
			baseSkill(holderIndex) + chance.mainChanceGain,
			6,
		);
		mainRows.forEach((row, index) => {
			if (row.item !== mainItem) {
				expect(row.skillEnergy).toBeCloseTo(baseSkill(index), 6);
			}
		});
		expect(chanceRows[0]?.skillEnergy).toBeCloseTo(
			(chance.members[0]?.skillEnergy ?? 0) + chance.incrementalGain,
			6,
		);
		// 総エナジーは行の合計そのもの。大成功なしの総エナジーは
		// 料理の差分（10%分）だけ小さい。
		const rowTotal = table.rows.reduce((sum, row) => sum + row.total, 0);
		expect(table.totalEnergy).toBeCloseTo(rowTotal, 9);
		expect(table.totalEnergyNoSuccess).toBeCloseTo(
			table.totalEnergy - finalEnergy * 0.1,
			6,
		);
		// 総合効率は定義どおり。
		expect(table.totalDays).not.toBeNull();
		expect(table.combinedEfficiency).toBeCloseTo(
			table.totalEnergy / (table.totalDays ?? 1),
			9,
		);
	});

	test("料理エナジーは届けた食材エナジーの比率で配分する（日数比率ではない）", () => {
		const items = makeBox();
		const vigor = calculateVigorMaintenanceResult({
			team: items,
			recipe: waffle,
			mealCount: 1,
			finalEnergy,
			helpParameter,
			crew: [],
		});
		const tables = calculateCombinedTables({
			team: items,
			finalEnergy,
			mealCount: 1,
			recipeIngredients: waffle.ingredients,
			greatSuccessExpectedEnergy: expectedCooking,
			helpParameter,
			vigor,
			pot: calculatePotCrewResult({
				recipe: waffle,
				mealCount: 1,
				baseCapacity: 81,
				isGoodCampTicketSet: false,
				crew: [],
				helpParameter,
			}),
			chance: calculateChanceCrewResult({
				finalEnergy,
				crew: [],
				targetActivations: 3,
				helpParameter,
			}),
			fillers: fillersOf(noFiller()),
		});
		const table = tables[0]!;
		const main = vigor.maintain95.main;
		const weights = main.deliveredIngredientEnergyByPokemon;
		const weightTotal = weights.reduce((sum, w) => sum + w, 0);
		expect(weightTotal).toBeGreaterThan(0);
		const mainRows = table.rows.filter((row) => row.role === "main");
		// 各行の料理配分は「届けた食材エナジー」の比率どおり。
		mainRows.forEach((row, index) => {
			expect(row.cookingEnergy).toBeCloseTo(
				(expectedCooking * (weights[index] ?? 0)) / weightTotal,
				6,
			);
		});
		// キテルグマ（2番目）は割り当て日数が最少だが、コーン
		// （高エナジー食材）を大量に届けるため、日数比率だった
		// 頃の取り分より大きくなる。
		const daysRatioCooking =
			(expectedCooking * (main.workDaysByPokemon[1] ?? 0)) /
			(main.totalDays ?? 1);
		expect(mainRows[1]?.cookingEnergy).toBeGreaterThan(daysRatioCooking);
		// 配分の総量は日数比率だった頃と一致する（変わるのは
		// 行ごとの配分だけ）。総エナジー・総合効率は、あまり
		// 食材を全行で数えるようになった分だけ従来値
		// （総エナジー 57413.36590089072・総合効率
		// 39056.50527456309）から増えている：差分は本隊の
		// あまり食材（必要数を超えて集まった分。倍率なし＝
		// dishParameter 未指定）の合計と一致する。
		const cookingSum = mainRows.reduce(
			(sum, row) => sum + row.cookingEnergy,
			0,
		);
		expect(cookingSum).toBeCloseTo(expectedCooking, 6);
		const surplusSum = table.rows.reduce(
			(sum, row) => sum + row.ingredientEnergy,
			0,
		);
		expect(surplusSum).toBeGreaterThan(0);
		expect(table.totalEnergy).toBeCloseTo(
			57413.36590089072 + surplusSum,
			3,
		);
		expect(table.totalEnergy).toBeCloseTo(57967.36406202675, 3);
		expect(table.combinedEfficiency).toBeCloseTo(39433.37278203267, 3);
	});

	test("料理按分：スキル（メンバ依存）の付与分は発生源の届けた分として数える", () => {
		// エンペルト（おてつだいサポートS・AAC）が実際に割り
		// 当てられる編成。稼働0の発生源は反復モデルでボーナス
		// 0になるため、帰属の検証は発生源が働く編成で行う。
		const empoleon = new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Empoleon",
				level: 60,
				skillLevel: 1,
				ingredient: "AAC",
			}),
		);
		const items = [
			empoleon,
			makeItem("Bewear"),
			makeItem("Toxicroak"),
			makeItem("Absol"),
		];
		const vigor = calculateVigorMaintenanceResult({
			team: items,
			recipe: waffle,
			mealCount: 3,
			finalEnergy,
			helpParameter,
			crew: [],
		});
		const main = vigor.maintain95.main;
		expect(main.totalDays).not.toBeNull();
		// 95維持シナリオの前提（scenarioParameterB・dataB）を
		// 独立に再現し、ボーナスとLPから期待する重みを組み立てる。
		const helpBonusCount = countTeamHelpingBonus(items);
		const parameterB = {
			...helpParameter,
			isEnergyAlwaysFull: true,
			sleepScore: 100,
		};
		const dataList = items.map((item) =>
			getMemberScenarioData(item, parameterB, helpBonusCount),
		);
		const detailMaps = new Map(
			items.map((item, index) => [item.id, dataList[index]!.detailMap]),
		);
		const ingredientNames = waffle.ingredients.map(
			(ingredient) => ingredient.name,
		);
		// ボーナスは割り当て日数から求めた稼働率との反復で確定
		// する（scenarioMain と同じモデルを独立に再現する）。
		const ratesForBonus = dataList.map((data) =>
			ingredientNames.map((name) => data.detailMap[name]?.total ?? 0),
		);
		const requirementsForBonus = waffle.ingredients.map(
			(ingredient) => ingredient.count * 3,
		);
		const bonusOf = (activityWeights?: number[]) =>
			calculateTeamSkillBonus({
				team: items,
				detailMaps,
				helpParameter: parameterB,
				helpBonusCount,
				ingredientNames,
				memberStats: dataList.map((data) => data.stats),
				activityWeights,
			});
		const lpOf = (value: ReturnType<typeof bonusOf>) =>
			calculateMinimumWorkDaysDetail(
				requirementsForBonus.map((requirement, j) =>
					Math.max(0, requirement - (value.ingredientBonus[j] ?? 0)),
				),
				ratesForBonus,
			);
		let bonus = bonusOf();
		let previousRawBonus = bonus;
		let iteratedLp = lpOf(bonus);
		for (let iteration = 1; iteration < 5; iteration++) {
			const rawBonus = bonusOf(
				iteratedLp!.workDaysByPokemon.map((days) =>
					Math.min(1, Math.max(0, days)),
				),
			);
			const relaxedBonus = {
				ingredientBonus: rawBonus.ingredientBonus.map(
					(amount, j) =>
						(amount + (previousRawBonus.ingredientBonus[j] ?? 0)) /
						2,
				),
				ingredientBonusByPokemon:
					rawBonus.ingredientBonusByPokemon.map((row, index) =>
						row.map(
							(amount, j) =>
								(amount +
									(previousRawBonus
										.ingredientBonusByPokemon[index]?.[j] ??
										0)) /
								2,
						),
					),
				energyBonus:
					(rawBonus.energyBonus + previousRawBonus.energyBonus) / 2,
				energyBonusByPokemon: rawBonus.energyBonusByPokemon.map(
					(amount, index) =>
						(amount +
							(previousRawBonus.energyBonusByPokemon[index] ??
								0)) /
						2,
				),
			};
			const solved = lpOf(relaxedBonus);
			if (solved === null) {
				break;
			}
			const previousTotalDays = iteratedLp!.totalDays;
			const previousBonusTotal = bonus.ingredientBonus.reduce(
				(sum, amount) => sum + amount,
				0,
			);
			const previousEnergyBonus = bonus.energyBonus;
			bonus = relaxedBonus;
			iteratedLp = solved;
			previousRawBonus = rawBonus;
			const relativeChange = (current: number, previous: number) =>
				previous > 0
					? Math.abs(current - previous) / previous
					: Math.abs(current - previous);
			if (
				relativeChange(solved.totalDays, previousTotalDays) < 0.001 &&
				relativeChange(
					relaxedBonus.ingredientBonus.reduce(
						(sum, amount) => sum + amount,
						0,
					),
					previousBonusTotal,
				) < 0.001 &&
				relativeChange(relaxedBonus.energyBonus, previousEnergyBonus) <
					0.001
			) {
				break;
			}
		}
		expect(bonus.ingredientBonus.some((amount) => amount > 0)).toBe(true);
		// 発生源別内訳の合計はボーナス総量と一致し、発生源は
		// 所持者（エンペルト）だけ。
		ingredientNames.forEach((_, j) => {
			const splitTotal = items.reduce(
				(sum, _item, index) =>
					sum + (bonus.ingredientBonusByPokemon[index]?.[j] ?? 0),
				0,
			);
			expect(splitTotal).toBeCloseTo(bonus.ingredientBonus[j] ?? 0, 9);
		});
		expect(
			bonus.ingredientBonusByPokemon[0]?.some((amount) => amount > 0),
		).toBe(true);
		for (let index = 1; index < items.length; index++) {
			expect(
				bonus.ingredientBonusByPokemon[index]?.every(
					(amount) => amount === 0,
				),
			).toBe(true);
		}
		const requirements = waffle.ingredients.map(
			(ingredient) => ingredient.count * 3,
		);
		const adjusted = requirements.map((requirement, j) =>
			Math.max(0, requirement - (bonus.ingredientBonus[j] ?? 0)),
		);
		const rates = dataList.map((data) =>
			ingredientNames.map((name) => data.detailMap[name]?.total ?? 0),
		);
		const lp = calculateMinimumWorkDaysDetail(adjusted, rates);
		expect(lp).not.toBeNull();
		expect(lp?.workDaysByPokemon).toEqual(main.workDaysByPokemon);
		// 期待する重み：自分自身の届けた分＋帰属した付与分を、
		// 食材ごとにフルの必要数で頭打ちして食材エナジー換算。
		const expectedWeights = items.map((_, index) => {
			let weight = 0;
			ingredientNames.forEach((name, j) => {
				const delivered = items.map(
					(_item, memberIndex) =>
						(lp!.workDaysByPokemon[memberIndex] ?? 0) *
							(rates[memberIndex]?.[j] ?? 0) +
						(bonus.ingredientBonusByPokemon[memberIndex]?.[j] ??
							0),
				);
				const deliveredTotal = delivered.reduce(
					(sum, value) => sum + value,
					0,
				);
				const requirement = requirements[j] ?? 0;
				const scale =
					deliveredTotal > requirement && deliveredTotal > 0
						? requirement / deliveredTotal
						: 1;
				weight += (delivered[index] ?? 0) * scale * ingredientStrength[name];
			});
			return weight;
		});
		items.forEach((_, index) => {
			expect(
				main.deliveredIngredientEnergyByPokemon[index],
			).toBeCloseTo(expectedWeights[index] ?? 0, 4);
		});
		// 所持者の重みは付与分ぶん増えている：自分自身の届けた
		// 分だけの重み（同じ頭打ち）より大きい。
		const ownOnlyHolderWeight = (() => {
			let weight = 0;
			ingredientNames.forEach((name, j) => {
				const delivered = items.map(
					(_item, memberIndex) =>
						(lp!.workDaysByPokemon[memberIndex] ?? 0) *
						(rates[memberIndex]?.[j] ?? 0),
				);
				const deliveredTotal = delivered.reduce(
					(sum, value) => sum + value,
					0,
				);
				const requirement = requirements[j] ?? 0;
				const scale =
					deliveredTotal > requirement && deliveredTotal > 0
						? requirement / deliveredTotal
						: 1;
				weight += (delivered[0] ?? 0) * scale * ingredientStrength[name];
			});
			return weight;
		})();
		expect(main.deliveredIngredientEnergyByPokemon[0] ?? 0).toBeGreaterThan(
			ownOnlyHolderWeight,
		);
		// 合計表の所持者の行の料理配分も、付与分込みの重みの
		// 比率どおりになる。
		const tables = calculateCombinedTables({
			team: items,
			finalEnergy,
			mealCount: 3,
			recipeIngredients: waffle.ingredients,
			greatSuccessExpectedEnergy: expectedCooking * 3,
			helpParameter,
			vigor,
			pot: calculatePotCrewResult({
				recipe: waffle,
				mealCount: 3,
				baseCapacity: 81,
				isGoodCampTicketSet: false,
				crew: [],
				helpParameter,
			}),
			chance: calculateChanceCrewResult({
				finalEnergy,
				crew: [],
				targetActivations: 3,
				helpParameter,
			}),
			fillers: fillersOf(noFiller()),
		});
		const weightTotal = expectedWeights.reduce((sum, w) => sum + w, 0);
		const holderRow = tables[0]?.rows.find(
			(row) => row.role === "main" && row.item === items[0],
		);
		expect(holderRow?.cookingEnergy).toBeGreaterThan(0);
		expect(holderRow?.cookingEnergy).toBeCloseTo(
			(expectedCooking * 3 * (expectedWeights[0] ?? 0)) / weightTotal,
			6,
		);
	});

	test("スキル（メンバ依存）のエナジーは独立行を作らず発動者のスキル欄に寄せる", () => {
		// エンペルト（おてつだいサポートS・AAC）が実際に割り
		// 当てられる編成（稼働0の発生源はボーナス0になるため）。
		const empoleon = new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Empoleon",
				level: 60,
				skillLevel: 1,
				ingredient: "AAC",
			}),
		);
		const items = [
			empoleon,
			makeItem("Bewear"),
			makeItem("Toxicroak"),
			makeItem("Absol"),
		];
		const vigor = calculateVigorMaintenanceResult({
			team: items,
			recipe: waffle,
			mealCount: 3,
			finalEnergy,
			helpParameter,
			crew: [],
		});
		const main = vigor.maintain95.main;
		// 前提：スキル（メンバ依存）のエナジーが発生し、発生源は
		// 所持者（エンペルト）だけ。発生源別の合計は総量と一致
		// する。
		expect(main.teamSkillBonusEnergy).toBeGreaterThan(0);
		expect(main.teamSkillBonusEnergyByPokemon[0]).toBeCloseTo(
			main.teamSkillBonusEnergy,
			9,
		);
		for (let index = 1; index < items.length; index++) {
			expect(main.teamSkillBonusEnergyByPokemon[index]).toBe(0);
		}
		const pot = calculatePotCrewResult({
			recipe: waffle,
			mealCount: 3,
			baseCapacity: 81,
			isGoodCampTicketSet: false,
			crew: [],
			helpParameter,
		});
		const chance = calculateChanceCrewResult({
			finalEnergy,
			crew: [],
			targetActivations: 3,
			helpParameter,
		});
		const table = calculateCombinedTables({
			team: items,
			finalEnergy,
			mealCount: 3,
			recipeIngredients: waffle.ingredients,
			greatSuccessExpectedEnergy: expectedCooking * 3,
			helpParameter,
			vigor,
			pot,
			chance,
			fillers: fillersOf(noFiller()),
		})[0]!;
		// 独立した行は作られない：本隊の行はメンバーの数と
		// 一致する。
		const mainRows = table.rows.filter((row) => row.role === "main");
		expect(mainRows).toHaveLength(items.length);
		// 発動者（エンペルト）のスキル欄には、発生源別の額が
		// 自分自身のスキルエナジーに上乗せされている。
		const holderRow = mainRows[0]!;
		expect(holderRow.skillEnergy).toBeCloseTo(
			(main.skillEnergyByPokemon[0] ?? 0) +
				(main.teamSkillBonusEnergyByPokemon[0] ?? 0),
			6,
		);
		expect(holderRow.skillEnergy).toBeGreaterThan(
			main.skillEnergyByPokemon[0] ?? 0,
		);
		// 他のメンバーのスキル欄は自分自身の分だけ。
		mainRows.forEach((row, index) => {
			if (index === 0) return;
			expect(row.skillEnergy).toBeCloseTo(
				main.skillEnergyByPokemon[index] ?? 0,
				6,
			);
		});
		// スキル欄の合計は「自分自身の分の合計＋スキル
		// （メンバ依存）の総量」と一致し、総エナジーは行の
		// 合計と一致する（行の付け替え前後で総量は変わらない）。
		const skillSum = table.rows.reduce(
			(sum, row) => sum + row.skillEnergy,
			0,
		);
		const ownSkillSum = main.skillEnergyByPokemon.reduce(
			(sum, value) => sum + value,
			0,
		);
		expect(skillSum).toBeCloseTo(
			ownSkillSum + main.teamSkillBonusEnergy,
			6,
		);
		const rowTotal = table.rows.reduce((sum, row) => sum + row.total, 0);
		expect(table.totalEnergy).toBeCloseTo(rowTotal, 9);
	});

	test("きのみ表示情報：好物・個数・スキル名が実データどおり付く", () => {
		// ラピスラズリ湖畔（fieldIndex 4。好きなきのみは
		// くさ・エスパー・かくとうで固定）をおてつだい条件に
		// する。
		const lapisParameter = createPokedayHelpParameterWith({
			helpBonusCount: 0,
			baseParameter: { event: "none", fieldIndex: 4 },
		});
		const items = makeBox();
		const vigor = calculateVigorMaintenanceResult({
			team: items,
			recipe: waffle,
			mealCount: 1,
			finalEnergy,
			helpParameter: lapisParameter,
			crew: [],
		});
		const table = calculateCombinedTables({
			team: items,
			finalEnergy,
			mealCount: 1,
			recipeIngredients: waffle.ingredients,
			greatSuccessExpectedEnergy: expectedCooking,
			helpParameter: lapisParameter,
			vigor,
			pot: calculatePotCrewResult({
				recipe: waffle,
				mealCount: 1,
				baseCapacity: 81,
				isGoodCampTicketSet: false,
				crew: [],
				helpParameter: lapisParameter,
			}),
			chance: calculateChanceCrewResult({
				finalEnergy,
				crew: [],
				targetActivations: 3,
				helpParameter: lapisParameter,
			}),
			fillers: fillersOf(noFiller()),
		})[0]!;
		const mainRows = table.rows.filter((row) => row.role === "main");
		// 行のきのみ表示情報は、上流の計算結果と一致する。
		mainRows.forEach((row) => {
			const strength = new PokemonStrength(row.item.iv, {
				...lapisParameter,
				period: 24,
			});
			expect(row.berryType).toBe(row.item.iv.pokemon.type);
			expect(row.berryCountPerHelp).toBe(
				strength.calculate().berryCountPerNormalHelp,
			);
			expect(row.berryStrengthBonus).toBe(strength.berryStrengthBonus);
		});
		// フシギバナ（くさ・食材とくい）：好物で2倍、個数は1個。
		// スキル名も行に付く。
		const venusaurRow = mainRows[0]!;
		expect(venusaurRow.berryType).toBe("grass");
		expect(venusaurRow.berryStrengthBonus).toBe(2);
		expect(venusaurRow.berryCountPerHelp).toBe(1);
		expect(venusaurRow.skillName).toBe("Ingredient Magnet S");
		// キテルグマ（かくとう）：好物で2倍。
		expect(mainRows[1]?.berryStrengthBonus).toBe(2);
		// アブソル（あく）：好物ではないので1倍。
		expect(mainRows[3]?.berryStrengthBonus).toBe(1);
		// 個数の規則：きのみとくいは基本2個、きのみの数Sで+1。
		const raichu = makeItem("Raichu");
		expect(getBerryDisplayInfo(raichu, lapisParameter).countPerHelp).toBe(2);
		const raichuBfs = new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Raichu",
				level: 60,
				skillLevel: 6,
				ingredient: "AAA",
				subSkills: new SubSkillList({
					lv25: new SubSkill("Berry Finding S"),
				}),
			}),
		);
		expect(
			getBerryDisplayInfo(raichuBfs, lapisParameter).countPerHelp,
		).toBe(3);
		// EXフィールドの好物効果（きのみ2.4倍）が効くと2.4倍。
		const exParameter = createPokedayHelpParameterWith({
			helpBonusCount: 0,
			baseParameter: {
				event: "none",
				fieldIndex: 8,
				favoriteType: ["water", "fairy", "flying"],
				expertEffect: "berry",
			},
		});
		const blastoiseInfo = getBerryDisplayInfo(
			makeItem("Blastoise"),
			exParameter,
		);
		expect(blastoiseInfo.isFavorite).toBe(true);
		expect(blastoiseInfo.strengthBonus).toBe(2.4);
	});

	test("あまり食材は全行が対象で、本隊は充当量と二重計上にならない", () => {
		const items = makeBox();
		const pot = calculatePotCrewResult({
			recipe: recipeByName("いあいぎりすき焼きカレー"),
			mealCount: 1,
			baseCapacity: 81,
			isGoodCampTicketSet: false,
			crew: [makeItem("Magnezone"), makeItem("Magneton")],
			helpParameter,
		});
		const chance = calculateChanceCrewResult({
			finalEnergy,
			crew: [dedenne6()],
			targetActivations: 3,
			helpParameter,
		});
		const vigor = calculateVigorMaintenanceResult({
			team: items,
			recipe: waffle,
			mealCount: 1,
			finalEnergy,
			helpParameter,
			crew: [gardevoir6()],
		});
		// dishParameter はこの describe の parameter（フィールド
		// ボーナス0・イベントなし）で料理倍率は1。
		const build = (dishParameter?: typeof parameter) =>
			calculateCombinedTables({
				team: items,
				finalEnergy,
				mealCount: 1,
				recipeIngredients: waffle.ingredients,
				greatSuccessExpectedEnergy: expectedCooking,
				helpParameter,
				dishParameter,
				vigor,
				pot,
				chance,
				fillers: fillersOf(noFiller()),
			})[0]!;
		const table = build(parameter);
		const main = vigor.maintain95.main;
		const mainRows = table.rows.filter((row) => row.role === "main");
		// 本隊：あまり食材（倍率1）＋料理按分の重み（充当量 ×
		// 食材エナジー）＝ 集めた量（全食材）× 食材エナジー。
		// この編成には付与分がないため、「集めた量」は
		// ingredientTotalsByPokemon そのもの。料理側と二重に
		// 数えていないことの確認になる。
		mainRows.forEach((row, index) => {
			const gatheredBase = (
				main.ingredientTotalsByPokemon[index] ?? []
			).reduce(
				(sum, entry) => sum + entry.count * ingredientStrength[entry.name],
				0,
			);
			expect(
				row.ingredientEnergy +
					(main.deliveredIngredientEnergyByPokemon[index] ?? 0),
			).toBeCloseTo(gatheredBase, 4);
		});
		// 本隊のうち少なくとも1匹は必要数を超えて集めている。
		expect(
			mainRows.some((row) => row.ingredientEnergy > 0),
		).toBe(true);
		// 他隊（鍋・チャンス・回復）の行：集めた食材は料理に
		// 使われないため全量があまり食材になる（集めた食材 ×
		// 食材エナジー × 料理倍率1）。
		const crewMembers = [
			...pot.members,
			...chance.members,
			...vigor.maintain95.crew,
		];
		const crewRows = table.rows.filter((row) => row.role !== "main");
		expect(crewRows).toHaveLength(crewMembers.length);
		crewRows.forEach((row, index) => {
			const expected = (crewMembers[index]?.ingredients ?? []).reduce(
				(sum, entry) => sum + entry.count * ingredientStrength[entry.name],
				0,
			);
			expect(row.ingredientEnergy).toBeCloseTo(expected, 6);
			expect(row.ingredientEnergy).toBeGreaterThan(0);
		});
		// 料理倍率が掛かる：フィールドボーナス100%の
		// dishParameter では、あまり食材だけが2倍になる。
		const doubled = build({ ...parameter, fieldBonus: 100 });
		doubled.rows.forEach((row, index) => {
			expect(row.ingredientEnergy).toBeCloseTo(
				(table.rows[index]?.ingredientEnergy ?? 0) * 2,
				6,
			);
			expect(row.cookingEnergy).toBeCloseTo(
				table.rows[index]?.cookingEnergy ?? 0,
				9,
			);
		});
		// 総エナジーの増加分はあまり食材の追加分と一致する
		// （従来値＝あまり食材を除いた行合計）。
		const withoutSurplus = table.rows.reduce(
			(sum, row) => sum + (row.total - row.ingredientEnergy),
			0,
		);
		const surplusTotal = table.rows.reduce(
			(sum, row) => sum + row.ingredientEnergy,
			0,
		);
		expect(surplusTotal).toBeGreaterThan(0);
		expect(table.totalEnergy).toBeCloseTo(
			withoutSurplus + surplusTotal,
			9,
		);
	});

	test("おてぼ効果：単独所持者は限界倍率の平均が1/0.95、非所持者は出ない", () => {
		const holder = new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Venusaur",
				level: 60,
				skillLevel: 1,
				ingredient: "AAA",
				subSkills: new SubSkillList({
					lv10: new SubSkill("Helping Bonus"),
				}),
			}),
		);
		const team = [
			holder,
			makeItem("Bewear"),
			makeItem("Toxicroak"),
			makeItem("Absol"),
		];
		const vigor = calculateVigorMaintenanceResult({
			team,
			recipe: waffle,
			mealCount: 1,
			finalEnergy,
			helpParameter,
			crew: [],
		});
		const tables = calculateCombinedTables({
			team,
			finalEnergy,
			mealCount: 1,
			recipeIngredients: waffle.ingredients,
			greatSuccessExpectedEnergy: expectedCooking,
			helpParameter,
			vigor,
			pot: calculatePotCrewResult({
				recipe: waffle,
				mealCount: 1,
				baseCapacity: 81,
				isGoodCampTicketSet: false,
				crew: [],
				helpParameter,
			}),
			chance: calculateChanceCrewResult({
				finalEnergy,
				crew: [],
				targetActivations: 3,
				helpParameter,
			}),
			fillers: fillersOf(noFiller()),
		});
		const table = tables[0]!;
		const holderRow = table.rows.find(
			(row) => row.role === "main" && row.item === holder,
		)!;
		expect(holderRow.days).not.toBeNull();
		expect(holderRow.days!).toBeGreaterThan(0);
		// 所持者は自分だけなので、在籍中ずっと所持者数は1人。
		// 限界倍率（もう1人所持者が増えたときの倍率の上乗せ分）
		// は 1/0.95 で一定だから、時間重み平均も同じ値になる。
		expect(holderRow.helpingBonusEffect).toBeCloseTo(1 / 0.95, 9);
		// 非所持者の行には出ない。
		for (const row of table.rows) {
			if (row.item !== holder) {
				expect(row.helpingBonusEffect).toBeNull();
			}
		}
	});

	test("おてぼ効果：2人所持では、先に抜ける方はずっと2人そろった限界倍率", () => {
		const holderOf = (pokemonName: string) =>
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
		const team = [
			holderOf("Venusaur"),
			holderOf("Bewear"),
			makeItem("Toxicroak"),
			makeItem("Absol"),
		];
		const vigor = calculateVigorMaintenanceResult({
			team,
			recipe: waffle,
			mealCount: 1,
			finalEnergy,
			helpParameter,
			crew: [],
		});
		const main = vigor.maintain95.main;
		const days = main.workDaysByPokemon;
		const effects = main.helpingBonusEffectByPokemon;
		expect(days[0]).toBeGreaterThan(0);
		expect(days[1]).toBeGreaterThan(0);
		// 所持者2人のときの限界倍率（もう1人増えたときの
		// 上乗せ分）と、1人だけのときの限界倍率。
		const m2 = 0.95 / 0.9;
		const m1 = 1 / 0.95;
		const shorter = days[0]! <= days[1]! ? 0 : 1;
		const longer = 1 - shorter;
		// 先に抜ける所持者の稼働中は2人とも在籍する（全員の
		// 稼働は0時点から始まる）ので、限界倍率は m2 で一定。
		expect(effects[shorter]).toBeCloseTo(m2, 9);
		// 残る所持者は相方が抜けた後の区間では m1 になるため、
		// 平均は [m1, m2] の範囲に入り、日数が違う場合は
		// 区間の長さで重み付けした手計算と一致する。
		expect(effects[longer]).toBeGreaterThanOrEqual(m1 - 1e-9);
		expect(effects[longer]).toBeLessThanOrEqual(m2 + 1e-9);
		if (days[longer]! - days[shorter]! > 1e-6) {
			const expected =
				(days[shorter]! * m2 +
					(days[longer]! - days[shorter]!) * m1) /
				days[longer]!;
			expect(effects[longer]).toBeCloseTo(expected, 9);
		}
		// 非所持者は null のまま。
		expect(effects[2]).toBeNull();
		expect(effects[3]).toBeNull();
	});

	test("おてぼ効果は期待所持者数で計算し、スキル生産の内訳がすきま隊の行に出る", () => {
		// ミミッキュ（きのみバースト（ばけのかわ））に
		// おてつだいボーナスを持たせてすきま隊（抽選）に入れる。
		const mimikyu = new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Mimikyu",
				level: 60,
				skillLevel: 1,
				ingredient: "AAA",
				subSkills: new SubSkillList({
					lv10: new SubSkill("Helping Bonus"),
				}),
			}),
		);
		const filler = calculateFillerCrewResult({
			remainingDays: 1,
			crew: [mimikyu],
			helpParameter,
			mode: "draw",
			dishParameter: parameter,
		});
		expect(filler.members[0]?.hours).toBe(24);
		// バーストのスキルきのみ個数（自分分＋仲間分）が付く。
		expect(filler.members[0]?.skillBerryCount).toBeGreaterThan(0);
		const items = makeBox();
		const vigor = calculateVigorMaintenanceResult({
			team: items,
			recipe: waffle,
			mealCount: 1,
			finalEnergy,
			helpParameter,
			crew: [],
		});
		const tables = calculateCombinedTables({
			team: items,
			finalEnergy,
			mealCount: 1,
			recipeIngredients: waffle.ingredients,
			greatSuccessExpectedEnergy: expectedCooking,
			helpParameter,
			vigor,
			pot: calculatePotCrewResult({
				recipe: waffle,
				mealCount: 1,
				baseCapacity: 81,
				isGoodCampTicketSet: false,
				crew: [],
				helpParameter,
			}),
			chance: calculateChanceCrewResult({
				finalEnergy,
				crew: [],
				targetActivations: 3,
				helpParameter,
			}),
			fillers: fillersOf(filler),
		});
		const row = tables[0]!.rows.find(
			(candidate) => candidate.role === "filler",
		)!;
		// 本隊・連隊に所持者がいないので期待所持者数は自分だけの1。
		// 限界倍率（もう1人増えたときの上乗せ分）は 1/0.95。
		expect(row.helpingBonusEffect).toBeCloseTo(1 / 0.95, 9);
		expect(row.skillBerryCount).toBeCloseTo(
			filler.members[0]!.skillBerryCount,
			9,
		);
		// スキル発動回数（期待値）は要員計算の値をそのまま出す。
		expect(row.skillActivations).toBeCloseTo(
			filler.members[0]!.skillActivations,
			9,
		);
		expect(row.skillActivations).toBeGreaterThan(0);
		// 要員の行に料理の充当量は付かない。
		expect(row.appliedIngredients).toEqual([]);
	});

	test("おてぼ効果：連隊メンバーは連隊の重なりで計算する", () => {
		const holderOf = (pokemonName: string, skillLevel = 6) =>
			new PokemonBoxItem(
				new PokemonIv({
					pokemonName,
					level: 60,
					skillLevel,
					ingredient: "AAA",
					subSkills: new SubSkillList({
						lv10: new SubSkill("Helping Bonus"),
					}),
				}),
			);
		const items = makeBox();
		const support = calculateSupportCrews({
			pot: {
				recipe: waffle,
				mealCount: 3,
				baseCapacity: 81,
				isGoodCampTicketSet: false,
				crew: [holderOf("Magnezone")],
				helpParameter,
			},
			chance: {
				finalEnergy,
				crew: [holderOf("Dedenne")],
				targetActivations: 3,
				helpParameter,
			},
			vigor: {
				team: items,
				recipe: waffle,
				mealCount: 3,
				finalEnergy,
				helpParameter,
				crew: [],
			},
		});
		const tables = calculateCombinedTables({
			team: items,
			finalEnergy,
			mealCount: 3,
			recipeIngredients: waffle.ingredients,
			greatSuccessExpectedEnergy: expectedCooking,
			helpParameter,
			vigor: support.vigorResult,
			pot: support.potResult,
			chance: support.chanceResult,
			fillers: fillersOf(noFiller()),
		});
		const potRow = tables[0]!.rows.find((row) => row.role === "pot")!;
		const chanceRow = tables[0]!.rows.find(
			(row) => row.role === "chance",
		)!;
		// 連隊内に所持者が2人いるため、重なる時間帯の限界倍率
		// （もう1人増えたときの上乗せ分）は2人そろった値
		// 0.95/0.9 になり、平均は1人だけの値 1/0.95 より大きい。
		const m1 = 1 / 0.95;
		const m2 = 0.95 / 0.9;
		for (const row of [potRow, chanceRow]) {
			expect(row.helpingBonusEffect).not.toBeNull();
			expect(row.helpingBonusEffect!).toBeGreaterThan(m1);
			expect(row.helpingBonusEffect!).toBeLessThanOrEqual(m2 + 1e-9);
		}
	});

	test("スキル生産の内訳と料理の充当量：マグネットはランダム分、充当量の合計は必要数", () => {
		const items = makeBox();
		const vigor = calculateVigorMaintenanceResult({
			team: items,
			recipe: waffle,
			mealCount: 1,
			finalEnergy,
			helpParameter,
			crew: [],
		});
		const tables = calculateCombinedTables({
			team: items,
			finalEnergy,
			mealCount: 1,
			recipeIngredients: waffle.ingredients,
			greatSuccessExpectedEnergy: expectedCooking,
			helpParameter,
			vigor,
			pot: calculatePotCrewResult({
				recipe: waffle,
				mealCount: 1,
				baseCapacity: 81,
				isGoodCampTicketSet: false,
				crew: [],
				helpParameter,
			}),
			chance: calculateChanceCrewResult({
				finalEnergy,
				crew: [],
				targetActivations: 3,
				helpParameter,
			}),
			fillers: fillersOf(noFiller()),
		});
		const table = tables[0]!;
		const mainRows = table.rows.filter((row) => row.role === "main");
		// フシギバナ（食材ゲットS）は全食材ランダムなので、
		// 固定分の食材は出ずランダム分の個数だけが出る。
		const venusaurRow = mainRows[0]!;
		expect(venusaurRow.skillRandomCount).toBeGreaterThan(0);
		expect(venusaurRow.skillIngredients).toEqual([]);
		// 本隊の行にも稼働時間ぶんの発動回数（期待値）が出る。
		expect(venusaurRow.skillActivations).toBeGreaterThan(0);
		// エナジーチャージ系の3匹は食材もきのみも生まない。
		for (const row of mainRows.slice(1)) {
			expect(row.skillRandomCount).toBe(0);
			expect(row.skillIngredients).toEqual([]);
			expect(row.skillBerryCount).toBe(0);
		}
		// 充当量（頭打ち後）：本隊全員の合計は、食材ごとに
		// レシピの必要数（×食数）と一致する。
		for (const entry of waffle.ingredients) {
			const applied = mainRows.reduce(
				(sum, row) =>
					sum +
					(row.appliedIngredients.find(
						(candidate) => candidate.name === entry.name,
					)?.count ?? 0),
				0,
			);
			expect(applied).toBeCloseTo(entry.count, 3);
		}
		// あまり食材の内訳は行に付き、充当量＋あまりが集めた量を
		// 超えない（この編成には付与分がない）。
		const main = vigor.maintain95.main;
		mainRows.forEach((row, index) => {
			for (const entry of main.ingredientTotalsByPokemon[index] ??
				[]) {
				const applied =
					row.appliedIngredients.find(
						(candidate) => candidate.name === entry.name,
					)?.count ?? 0;
				const surplus =
					row.surplusIngredients.find(
						(candidate) => candidate.name === entry.name,
					)?.count ?? 0;
				expect(applied + surplus).toBeCloseTo(entry.count, 6);
			}
		});
	});

	test("回復の差額は合計に加算されない（回復要員の行は自身の生産だけ）", () => {
		const items = makeBox();
		const pot = calculatePotCrewResult({
			recipe: waffle,
			mealCount: 1,
			baseCapacity: 81,
			isGoodCampTicketSet: false,
			crew: [],
			helpParameter,
		});
		const chance = calculateChanceCrewResult({
			finalEnergy,
			crew: [],
			targetActivations: 3,
			helpParameter,
		});
		const vigorWithCrew = calculateVigorMaintenanceResult({
			team: items,
			recipe: waffle,
			mealCount: 1,
			finalEnergy,
			helpParameter,
			crew: [gardevoir6()],
		});
		const vigorNoCrew = calculateVigorMaintenanceResult({
			team: items,
			recipe: waffle,
			mealCount: 1,
			finalEnergy,
			helpParameter,
			crew: [],
		});
		const build = (vigor: typeof vigorWithCrew) =>
			calculateCombinedTables({
				team: items,
				finalEnergy,
				mealCount: 1,
				recipeIngredients: waffle.ingredients,
				greatSuccessExpectedEnergy: expectedCooking,
				helpParameter,
				vigor,
				pot,
				chance,
				fillers: fillersOf(noFiller()),
			})[0]!;
		const withCrew = build(vigorWithCrew);
		const withoutCrew = build(vigorNoCrew);
		const vigorRow = withCrew.rows.find((row) => row.role === "vigor");
		expect(vigorRow).toBeDefined();
		// 95維持ではサーナイト1匹では到達不能で、24時間働いた
		// ものとして1日数える。
		expect(vigorRow?.days).toBeCloseTo(1, 9);
		// 総エナジーの差は回復要員の行の生産（きのみ＋スキル＋
		// あまり食材）だけ。浮く日数×効率のような回復の差額は
		// 入らない。
		expect((withCrew.totalEnergy ?? 0) - (withoutCrew.totalEnergy ?? 0))
			.toBeCloseTo(vigorRow?.total ?? 0, 6);
		expect((withCrew.totalDays ?? 0) - (withoutCrew.totalDays ?? 0))
			.toBeCloseTo(1, 9);
		// 回復隊なしシナリオには回復行が無く、到達可否も null。
		const noRecovery = calculateCombinedTables({
			team: items,
			finalEnergy,
			mealCount: 1,
			recipeIngredients: waffle.ingredients,
			greatSuccessExpectedEnergy: expectedCooking,
			helpParameter,
			vigor: vigorWithCrew,
			pot,
			chance,
			fillers: fillersOf(noFiller()),
		})[2]!;
		expect(noRecovery.rows.some((row) => row.role === "vigor")).toBe(
			false,
		);
		expect(noRecovery.vigorCrewFeasible).toBeNull();
		// 95維持の到達可否は正直に出る（この構成では到達不能）。
		expect(withCrew.vigorCrewFeasible).toBe(false);
	});

	test("シナリオで本隊の日数が変わり、すきま隊はシナリオごとの余り時間で埋まる", () => {
		const items = makeBox();
		const pot = calculatePotCrewResult({
			recipe: waffle,
			mealCount: 3,
			baseCapacity: 81,
			isGoodCampTicketSet: false,
			crew: [],
			helpParameter,
		});
		const chance = calculateChanceCrewResult({
			finalEnergy,
			crew: [],
			targetActivations: 3,
			helpParameter,
		});
		const vigor = calculateVigorMaintenanceResult({
			team: items,
			recipe: waffle,
			mealCount: 3,
			finalEnergy,
			helpParameter,
			crew: [],
		});
		const fillerWith = (remainingDays: number) =>
			calculateFillerCrewResult({
				remainingDays,
				crew: [makeItem("Venusaur")],
				helpParameter,
			});
		const tables = calculateCombinedTables({
			team: items,
			finalEnergy,
			mealCount: 3,
			recipeIngredients: waffle.ingredients,
			greatSuccessExpectedEnergy: finalEnergy * 3 * 1.1,
			helpParameter,
			vigor,
			pot,
			chance,
			fillers: {
				maintain95: fillerWith(1),
				maintain61: fillerWith(0.5),
				noRecovery: fillerWith(0),
			},
		});
		const mainDaysOf = (table: (typeof tables)[number]) =>
			table.rows
				.filter((row) => row.role === "main")
				.reduce((sum, row) => sum + (row.days ?? 0), 0);
		// 本隊の日数はシナリオの順に増える（95 < 61 < 回復なし）。
		expect(mainDaysOf(tables[0]!)).toBeCloseTo(
			vigor.maintain95.main.totalDays ?? 0,
			9,
		);
		expect(mainDaysOf(tables[1]!)).toBeGreaterThan(mainDaysOf(tables[0]!));
		expect(mainDaysOf(tables[2]!)).toBeGreaterThan(mainDaysOf(tables[1]!));
		// すきま隊の行の日数はシナリオごとの余り時間どおり。
		const fillerDaysOf = (table: (typeof tables)[number]) =>
			table.rows
				.filter((row) => row.role === "filler")
				.reduce((sum, row) => sum + (row.days ?? 0), 0);
		expect(fillerDaysOf(tables[0]!)).toBeCloseTo(1, 9);
		expect(fillerDaysOf(tables[1]!)).toBeCloseTo(0.5, 9);
		expect(fillerDaysOf(tables[2]!)).toBeCloseTo(0, 9);
	});

	test("合計が5人日を超えると exceedsFiveDays が立つ", () => {
		const items = makeBox();
		// 3食分の本隊（95維持で約4.41日）に、到達不能な鍋要員
		// 2匹（24時間×2＝2日）を足すと5人日を超える。
		const pot = calculatePotCrewResult({
			recipe: recipeByName("いあいぎりすき焼きカレー"),
			mealCount: 3,
			baseCapacity: 81,
			isGoodCampTicketSet: false,
			crew: [makeItem("Magnezone"), makeItem("Magneton")],
			helpParameter,
		});
		const chance = calculateChanceCrewResult({
			finalEnergy,
			crew: [],
			targetActivations: 3,
			helpParameter,
		});
		const vigor = calculateVigorMaintenanceResult({
			team: items,
			recipe: waffle,
			mealCount: 3,
			finalEnergy,
			helpParameter,
			crew: [],
		});
		const tables = calculateCombinedTables({
			team: items,
			finalEnergy,
			mealCount: 3,
			recipeIngredients: waffle.ingredients,
			greatSuccessExpectedEnergy: finalEnergy * 3 * 1.1,
			helpParameter,
			vigor,
			pot,
			chance,
			fillers: fillersOf(noFiller()),
		});
		expect(tables[0]?.totalDays ?? 0).toBeGreaterThan(5);
		expect(tables[0]?.exceedsFiveDays).toBe(true);
		// 総合効率は超過していてもそのまま計算する。
		expect(tables[0]?.combinedEfficiency).toBeCloseTo(
			(tables[0]?.totalEnergy ?? 0) / (tables[0]?.totalDays ?? 1),
			9,
		);
		// 小さい構成では立たない。
		const small = calculateCombinedTables({
			team: items,
			finalEnergy,
			mealCount: 1,
			recipeIngredients: waffle.ingredients,
			greatSuccessExpectedEnergy: expectedCooking,
			helpParameter,
			vigor: calculateVigorMaintenanceResult({
				team: items,
				recipe: waffle,
				mealCount: 1,
				finalEnergy,
				helpParameter,
				crew: [],
			}),
			pot: calculatePotCrewResult({
				recipe: waffle,
				mealCount: 1,
				baseCapacity: 81,
				isGoodCampTicketSet: false,
				crew: [],
				helpParameter,
			}),
			chance,
			fillers: fillersOf(noFiller()),
		});
		expect(small[0]?.totalDays ?? 0).toBeLessThan(5);
		expect(small[0]?.exceedsFiveDays).toBe(false);
	});

	test("本隊が集め切れないシナリオでは合計日数・総合効率が null で料理も数えない", () => {
		// ジバコイル単独では食材をまかなえず LP が解けない。
		const items = [makeItem("Magnezone")];
		const vigor = calculateVigorMaintenanceResult({
			team: items,
			recipe: waffle,
			mealCount: 1,
			finalEnergy,
			helpParameter,
			crew: [],
		});
		expect(vigor.maintain95.main.totalDays).toBeNull();
		const tables = calculateCombinedTables({
			team: items,
			finalEnergy,
			mealCount: 1,
			recipeIngredients: waffle.ingredients,
			greatSuccessExpectedEnergy: expectedCooking,
			helpParameter,
			vigor,
			pot: calculatePotCrewResult({
				recipe: waffle,
				mealCount: 1,
				baseCapacity: 81,
				isGoodCampTicketSet: false,
				crew: [],
				helpParameter,
			}),
			chance: calculateChanceCrewResult({
				finalEnergy,
				crew: [],
				targetActivations: 3,
				helpParameter,
			}),
			fillers: fillersOf(noFiller()),
		});
		expect(tables[0]?.totalDays).toBeNull();
		expect(tables[0]?.combinedEfficiency).toBeNull();
		expect(
			tables[0]?.rows.every((row) => row.cookingEnergy === 0),
		).toBe(true);
		expect(tables[0]?.totalEnergy).toBe(0);
	});

	// あまり食材のマイナス稼働会計：鍋隊（Magnezone/Magneton は
	// 食材AAAがオイル＝ワッフルのレシピ食材）、チャンス隊
	// （Dedenne はリンゴ＝レシピ外）、回復隊（Gardevoir は
	// リンゴ＝レシピ外）のフィクスチャ。
	const surplusFixture = (mealCount: 1 | 3) => {
		const items = makeBox();
		const pot = calculatePotCrewResult({
			recipe: waffle,
			mealCount,
			baseCapacity: 81,
			isGoodCampTicketSet: false,
			crew: [makeItem("Magnezone"), makeItem("Magneton")],
			helpParameter,
		});
		const chance = calculateChanceCrewResult({
			finalEnergy,
			crew: [dedenne6()],
			targetActivations: 3,
			helpParameter,
		});
		const vigorArgs = {
			team: items,
			recipe: waffle,
			mealCount,
			finalEnergy,
			helpParameter,
			crew: [gardevoir6()],
		};
		const baseVigor = calculateVigorMaintenanceResult(vigorArgs);
		const vigor = applySurplusWorkCredit({
			vigor: vigorArgs,
			vigorResult: baseVigor,
			otherCrewSurplusMembers: [...pot.members, ...chance.members],
			// 表示計算と同じく全隊の顔ぶれを渡す（本隊4＋鍋2＋
			// チャンス1＋回復1＝8匹）。
			otherFaceWorkDays: [...pot.members, ...chance.members].map(
				(member) => ({ item: member.item, days: member.hours / 24 }),
			),
			fillerFace: {
				crew: [],
				usedDaysExcludingMainAndVigor:
					pot.members.reduce((sum, m) => sum + m.hours, 0) / 24 +
					chance.totalCrewHours / 24,
			},
		});
		const tables = calculateCombinedTables({
			team: items,
			finalEnergy,
			mealCount,
			recipeIngredients: waffle.ingredients,
			greatSuccessExpectedEnergy: expectedCooking * mealCount,
			helpParameter,
			vigor,
			pot,
			chance,
			fillers: fillersOf(noFiller()),
		});
		return { items, pot, chance, baseVigor, vigor, tables };
	};

	test("マイナス稼働：他隊のレシピ食材あまりで本隊日数が減り、按分の合計が浮いた日数に一致する（3シナリオ）", () => {
		const { baseVigor, vigor, tables } = surplusFixture(3);
		const scenarios = [
			{
				base: baseVigor.maintain95.main.totalDays,
				credited: vigor.maintain95.main.totalDays,
				credit: vigor.maintain95.surplusWorkCredit,
				table: tables[0]!,
			},
			{
				base: baseVigor.maintain61.main.totalDays,
				credited: vigor.maintain61.main.totalDays,
				credit: vigor.maintain61.surplusWorkCredit,
				table: tables[1]!,
			},
			{
				base: baseVigor.noCrewMain.totalDays,
				credited: vigor.noCrewMain.totalDays,
				credit: vigor.noCrewSurplusWorkCredit,
				table: tables[2]!,
			},
		];
		for (const scenario of scenarios) {
			expect(scenario.base).not.toBeNull();
			expect(scenario.credited).not.toBeNull();
			// 本隊日数が減り、減少分＝浮いた日数。
			expect(scenario.credited!).toBeLessThan(scenario.base!);
			expect(scenario.credit.savedDays).toBeCloseTo(
				scenario.base! - scenario.credited!,
				9,
			);
			expect(scenario.credit.savedDays).toBeGreaterThan(0);
			// 按分の合計が浮いた日数に一致する。
			const attributed = [...scenario.credit.byMember.values()].reduce(
				(sum, entry) => sum + entry.days,
				0,
			);
			expect(attributed).toBeCloseTo(scenario.credit.savedDays, 9);
			// 表の行のマイナス稼働の合計も一致する。
			const rowCredit = scenario.table.rows.reduce(
				(sum, row) => sum + row.surplusWorkCreditDays,
				0,
			);
			expect(rowCredit).toBeCloseTo(scenario.credit.savedDays, 9);
			// 本隊行の日数合計は解き直した本隊日数と一致する。
			const mainDays = scenario.table.rows
				.filter((row) => row.role === "main")
				.reduce((sum, row) => sum + (row.days ?? 0), 0);
			expect(mainDays).toBeCloseTo(scenario.credited!, 9);
		}
		// 回復隊の稼働時間はクレジット適用で変わらない。
		expect(vigor.maintain95.crewHours).toBe(
			baseVigor.maintain95.crewHours,
		);
		// 顔ぶれ8匹のため95維持の必要回復量は465−40=425
		// （定数時代は440）。回復隊はどちらも24時間で届かない
		// ため、代表値の総エナジー・合計日数・合算効率は不変。
		expect(vigor.maintain95.faceCount).toBe(8);
		expect(vigor.maintain95.requiredRecovery).toBe(425);
		// 代表値（会計変更後。変更前は総エナジー 234,481・
		// 合計日数 8.12・合算効率 28,867 で、鍋隊のオイルあまりが
		// 隙間エナジーとして数えられていた）。
		expect(tables[0]?.totalEnergy).toBeCloseTo(222081.8000441534, 6);
		expect(tables[0]?.totalDays).toBeCloseTo(7.356515103381254, 9);
		expect(tables[0]?.combinedEfficiency).toBeCloseTo(
			30188.451586550622,
			6,
		);
	});

	test("マイナス稼働：レシピ外あまりは従来どおりエナジー計上、レシピあまりはカッコ参考表示のみ", () => {
		const { tables } = surplusFixture(3);
		const table = tables[0]!;
		// 鍋隊（オイル＝レシピ食材）：全量が肩代わりに使われ、
		// あまり食材エナジーは0、カッコ値だけが出る。
		const potRows = table.rows.filter((row) => row.role === "pot");
		expect(potRows).toHaveLength(2);
		for (const row of potRows) {
			expect(row.ingredientEnergy).toBe(0);
			expect(row.surplusIngredients).toEqual([]);
			expect(row.recipeSurplusIngredients).toHaveLength(1);
			expect(row.recipeSurplusIngredients[0]?.name).toBe("oil");
			expect(row.recipeSurplusEnergy).toBeGreaterThan(0);
			expect(row.surplusWorkCreditDays).toBeGreaterThan(0);
		}
		// カッコ値の単価は料理列と同じ単価（大成功込み最終
		// エナジー合計 ÷ 必要食材エナジー合計）。
		const requirementEnergy = waffle.ingredients.reduce(
			(sum, ingredient) =>
				sum +
				ingredient.count * 3 * ingredientStrength[ingredient.name],
			0,
		);
		const unitPrice = (expectedCooking * 3) / requirementEnergy;
		for (const row of potRows) {
			const expected = row.recipeSurplusIngredients.reduce(
				(sum, entry) =>
					sum + entry.count * ingredientStrength[entry.name] * unitPrice,
				0,
			);
			expect(row.recipeSurplusEnergy).toBeCloseTo(expected, 6);
		}
		// チャンス隊・回復隊（リンゴ＝レシピ外）：従来どおり
		// あまり食材エナジーとして計上され、マイナス稼働も
		// カッコ値も付かない。
		for (const role of ["chance", "vigor"] as const) {
			const rows = table.rows.filter((row) => row.role === role);
			expect(rows.length).toBeGreaterThan(0);
			for (const row of rows) {
				expect(row.ingredientEnergy).toBeGreaterThan(0);
				expect(row.surplusWorkCreditDays).toBe(0);
				expect(row.recipeSurplusEnergy).toBe(0);
				expect(row.recipeSurplusIngredients).toEqual([]);
			}
		}
		// カッコ値は合計に入らない：各行の合計は4列の和で、
		// 総エナジーは行合計の和。
		for (const row of table.rows) {
			expect(row.total).toBeCloseTo(
				row.berryEnergy +
					row.skillEnergy +
					row.ingredientEnergy +
					row.cookingEnergy,
				6,
			);
		}
		expect(table.totalEnergy).toBeCloseTo(
			table.rows.reduce((sum, row) => sum + row.total, 0),
			6,
		);
		// 本隊行にはカッコ表示を付けない（あまりは隙間計上のまま）。
		for (const row of table.rows.filter((row) => row.role === "main")) {
			expect(row.recipeSurplusEnergy).toBe(0);
			expect(row.recipeSurplusIngredients).toEqual([]);
			expect(row.surplusWorkCreditDays).toBe(0);
		}
	});

	test("マイナス稼働：行の効率は相殺後の日数で計算される", () => {
		const { tables } = surplusFixture(3);
		for (const table of tables) {
			for (const row of table.rows) {
				if (row.surplusWorkCreditDays > 0) {
					expect(row.efficiency).not.toBeNull();
					expect(row.efficiency!).toBeCloseTo(
						row.total / (row.days! - row.surplusWorkCreditDays),
						6,
					);
					// 相殺しない場合より効率は高く出る。
					expect(row.efficiency!).toBeGreaterThan(
						row.total / row.days!,
					);
				}
			}
		}
	});

	test("マイナス稼働：必要量の頭打ちを超えた分は隙間食材としてエナジー計上される", () => {
		// 鍋容量を小さくして鍋隊を24時間働かせ、オイルのあまりが
		// 必要量（1食分28個）を超える状況を作る。
		const items = makeBox();
		const pot = calculatePotCrewResult({
			recipe: waffle,
			mealCount: 1,
			baseCapacity: 10,
			isGoodCampTicketSet: false,
			crew: [makeItem("Magnezone"), makeItem("Magneton")],
			helpParameter,
		});
		const gatheredOil = pot.members.reduce(
			(sum, member) =>
				sum +
				(member.ingredients.find((entry) => entry.name === "oil")
					?.count ?? 0),
			0,
		);
		expect(gatheredOil).toBeGreaterThan(28);
		const vigorArgs = {
			team: items,
			recipe: waffle,
			mealCount: 1 as const,
			finalEnergy,
			helpParameter,
			crew: [gardevoir6()],
		};
		const vigor = applySurplusWorkCredit({
			vigor: vigorArgs,
			vigorResult: calculateVigorMaintenanceResult(vigorArgs),
			otherCrewSurplusMembers: pot.members,
		});
		const credit = vigor.maintain95.surplusWorkCredit;
		const usedOil = [...credit.byMember.values()].reduce(
			(sum, entry) =>
				sum +
				(entry.usedIngredients.find((used) => used.name === "oil")
					?.count ?? 0),
			0,
		);
		// 肩代わりに使われるのは必要量まで。
		expect(usedOil).toBeCloseTo(28, 6);
		const tables = calculateCombinedTables({
			team: items,
			finalEnergy,
			mealCount: 1,
			recipeIngredients: waffle.ingredients,
			greatSuccessExpectedEnergy: expectedCooking,
			helpParameter,
			vigor,
			pot,
			chance: calculateChanceCrewResult({
				finalEnergy,
				crew: [],
				targetActivations: 3,
				helpParameter,
			}),
			fillers: fillersOf(noFiller()),
		});
		// 超えた分はあまり食材欄に残り、エナジー計上される。
		const potRows = tables[0]!.rows.filter((row) => row.role === "pot");
		const excessOil = potRows.reduce(
			(sum, row) =>
				sum +
				(row.surplusIngredients.find((entry) => entry.name === "oil")
					?.count ?? 0),
			0,
		);
		expect(excessOil).toBeCloseTo(gatheredOil - 28, 6);
		for (const row of potRows) {
			expect(row.ingredientEnergy).toBeGreaterThan(0);
		}
	});

	test("すきま隊のレシピ食材あまりは隙間計上のまま＋カッコ参考表示（合計に二重加算しない）", () => {
		const { vigor, pot, chance, items } = surplusFixture(3);
		// すきま隊にオイル持ち（レシピ食材）を抽選モードで入れる。
		const filler = calculateFillerCrewResult({
			remainingDays: 1,
			crew: [{ item: makeItem("Magnezone"), modeSelection: "draw" }],
			helpParameter,
		});
		expect(filler.members[0]?.ingredientEnergy).toBeGreaterThan(0);
		const tables = calculateCombinedTables({
			team: items,
			finalEnergy,
			mealCount: 3,
			recipeIngredients: waffle.ingredients,
			greatSuccessExpectedEnergy: expectedCooking * 3,
			helpParameter,
			vigor,
			pot,
			chance,
			fillers: fillersOf(filler),
		});
		const fillerRow = tables[0]!.rows.find(
			(row) => row.role === "filler",
		)!;
		// レシピ食材分も含めて従来どおりあまり食材エナジーに計上。
		expect(fillerRow.ingredientEnergy).toBeCloseTo(
			filler.members[0]!.ingredientEnergy,
			6,
		);
		expect(
			fillerRow.surplusIngredients.some(
				(entry) => entry.name === "oil",
			),
		).toBe(true);
		// カッコ参考表示は付き、マイナス稼働にはならない。
		expect(fillerRow.recipeSurplusEnergy).toBeGreaterThan(0);
		expect(
			fillerRow.recipeSurplusIngredients.every(
				(entry) => entry.name === "oil",
			),
		).toBe(true);
		expect(fillerRow.surplusWorkCreditDays).toBe(0);
		// 合計にはカッコ値を加算しない。
		expect(fillerRow.total).toBeCloseTo(
			fillerRow.berryEnergy +
				fillerRow.skillEnergy +
				fillerRow.ingredientEnergy +
				fillerRow.cookingEnergy,
			6,
		);
	});

	test("マイナス稼働：すきま隊の余り時間は浮いた日数ぶん増える", () => {
		const { baseVigor, vigor, pot, chance } = surplusFixture(1);
		const usedDaysOf = (
			mainDays: number | null,
			crewHours: number | null,
		) =>
			mainDays === null
				? null
				: mainDays +
					pot.members.reduce((sum, member) => sum + member.hours, 0) /
						24 +
					chance.totalCrewHours / 24 +
					(crewHours ?? 24) / 24;
		const baseUsed = usedDaysOf(
			baseVigor.maintain95.main.totalDays,
			baseVigor.maintain95.crewHours,
		);
		const creditedUsed = usedDaysOf(
			vigor.maintain95.main.totalDays,
			vigor.maintain95.crewHours,
		);
		expect(baseUsed).not.toBeNull();
		expect(creditedUsed).not.toBeNull();
		// 余り時間（5人日 − 使用日数）が浮いた日数ぶん増える。
		expect(5 - creditedUsed! - (5 - baseUsed!)).toBeCloseTo(
			vigor.maintain95.surplusWorkCredit.savedDays,
			9,
		);
		expect(vigor.maintain95.surplusWorkCredit.savedDays).toBeGreaterThan(
			0,
		);
	});

	test("マイナス稼働：他隊も回復隊もいなければクレジットは付かない", () => {
		const items = makeBox();
		const vigorArgs = {
			team: items,
			recipe: waffle,
			mealCount: 3 as const,
			finalEnergy,
			helpParameter,
			crew: [] as ReturnType<typeof gardevoir6>[],
		};
		const base = calculateVigorMaintenanceResult(vigorArgs);
		const applied = applySurplusWorkCredit({
			vigor: vigorArgs,
			vigorResult: base,
			otherCrewSurplusMembers: [],
		});
		expect(applied).toBe(base);
		expect(base.maintain95.surplusWorkCredit.savedDays).toBe(0);
	});

	// 夜間編成：固定枠の生産が合計に加わり、すきま隊の余りが減る。
	const nightFixture = (
		nightCrew: PokemonBoxItem[],
		options: {
			potCrew?: PokemonBoxItem[];
			chanceCrew?: PokemonBoxItem[];
			vigorCrew?: PokemonBoxItem[];
			fillerCrew?: PokemonBoxItem[];
			mealCount?: 1 | 3;
			baseCapacity?: number;
		} = {},
	) => {
		const items = makeBox();
		const mealCount = options.mealCount ?? (1 as const);
		const pot = calculatePotCrewResult({
			recipe: waffle,
			mealCount,
			baseCapacity: options.baseCapacity ?? 81,
			isGoodCampTicketSet: false,
			crew: options.potCrew ?? [],
			helpParameter,
		});
		const chance = calculateChanceCrewResult({
			finalEnergy,
			crew: options.chanceCrew ?? [],
			targetActivations: 3,
			helpParameter,
			nightTeamChance: calculateNightChanceSources({
				crew: nightCrew,
				helpParameter,
			}),
		});
		const night = calculateNightCrewResult({
			crew: nightCrew,
			helpParameter,
		});
		const vigorArgs = {
			team: items,
			recipe: waffle,
			mealCount,
			finalEnergy,
			helpParameter,
			crew: options.vigorCrew ?? [gardevoir6()],
		};
		const baseVigor = calculateVigorMaintenanceResult(vigorArgs);
		const vigor = applySurplusWorkCredit({
			vigor: vigorArgs,
			vigorResult: baseVigor,
			otherCrewSurplusMembers: [...night.members],
		});
		const mainDays = vigor.maintain95.main.totalDays;
		const usedDays =
			mainDays === null
				? null
				: mainDays +
					pot.members.reduce((sum, member) => sum + member.hours, 0) /
						24 +
					chance.totalCrewHours / 24 +
					vigor.maintain95.crew.reduce(
						(sum, member) => sum + member.hours,
						0,
					) /
						24 +
					night.totalDays;
		const remainingDays =
			usedDays === null ? 0 : Math.max(0, 5 - usedDays);
		const filler = calculateFillerCrewResult({
			remainingDays,
			crew: (options.fillerCrew ?? [dedenne6(), gardevoir6()]).map(
				(item, slotIndex) => ({
					item,
					slotIndex,
					modeSelection: "auto" as const,
				}),
			),
			helpParameter,
		});
		const tables = calculateCombinedTables({
			team: items,
			finalEnergy,
			mealCount,
			recipeIngredients: waffle.ingredients,
			greatSuccessExpectedEnergy: expectedCooking * mealCount,
			helpParameter,
			vigor,
			pot,
			chance,
			night,
			fillers: fillersOf(filler),
		});
		return {
			items,
			pot,
			chance,
			night,
			baseVigor,
			vigor,
			remainingDays,
			filler,
			tables,
		};
	};

	test("夜間編成0匹では従来と完全に同じ合計表になる", () => {
		const withEmptyNight = nightFixture([]);
		expect(withEmptyNight.night.members).toEqual([]);
		expect(withEmptyNight.night.totalDays).toBe(0);
		expect(withEmptyNight.night.totalReferenceEnergy).toBe(0);
		// night 引数を省略した従来経路と数値が一致する。
		const items = makeBox();
		const vigor = calculateVigorMaintenanceResult({
			team: items,
			recipe: waffle,
			mealCount: 1,
			finalEnergy,
			helpParameter,
			crew: [gardevoir6()],
		});
		const legacy = calculateCombinedTables({
			team: items,
			finalEnergy,
			mealCount: 1,
			recipeIngredients: waffle.ingredients,
			greatSuccessExpectedEnergy: expectedCooking,
			helpParameter,
			vigor,
			pot: calculatePotCrewResult({
				recipe: waffle,
				mealCount: 1,
				baseCapacity: 81,
				isGoodCampTicketSet: false,
				crew: [],
				helpParameter,
			}),
			chance: calculateChanceCrewResult({
				finalEnergy,
				crew: [],
				targetActivations: 3,
				helpParameter,
			}),
			fillers: fillersOf(withEmptyNight.filler),
		});
		for (let i = 0; i < 3; i++) {
			expect(withEmptyNight.tables[i]?.totalEnergy).toBe(
				legacy[i]?.totalEnergy,
			);
			expect(withEmptyNight.tables[i]?.totalDays).toBe(
				legacy[i]?.totalDays,
			);
			expect(withEmptyNight.tables[i]?.combinedEfficiency).toBe(
				legacy[i]?.combinedEfficiency,
			);
			expect(
				withEmptyNight.tables[i]?.rows.map((row) => row.role),
			).toEqual(legacy[i]?.rows.map((row) => row.role));
		}
	});

	test("実質稼働0.1時間未満の行は効率を表示しない", () => {
		expect(MIN_ROW_EFFICIENCY_HOURS).toBe(0.1);
		const tableWithFillerHours = (hours: number) => {
			const filler = calculateFillerCrewResult({
				remainingDays: hours / 24,
				crew: [makeItem("Raichu")],
				helpParameter,
			});
			const tables = calculateCombinedTables({
				team: makeBox(),
				finalEnergy,
				mealCount: 1,
				recipeIngredients: waffle.ingredients,
				greatSuccessExpectedEnergy: expectedCooking,
				helpParameter,
				vigor: calculateVigorMaintenanceResult({
					team: makeBox(),
					recipe: waffle,
					mealCount: 1,
					finalEnergy,
					helpParameter,
					crew: [gardevoir6()],
				}),
				pot: calculatePotCrewResult({
					recipe: waffle,
					mealCount: 1,
					baseCapacity: 81,
					isGoodCampTicketSet: false,
					crew: [],
					helpParameter,
				}),
				chance: calculateChanceCrewResult({
					finalEnergy,
					crew: [],
					targetActivations: 3,
					helpParameter,
				}),
				fillers: fillersOf(filler),
			});
			return tables[0]!;
		};
		// 0.05時間だけ働くすきま隊員：合計は出るが効率は null。
		const tiny = tableWithFillerHours(0.05);
		const tinyRow = tiny.rows.find((row) => row.role === "filler")!;
		expect(tinyRow.days).toBeCloseTo(0.05 / 24, 9);
		expect(tinyRow.total).toBeGreaterThan(0);
		expect(tinyRow.efficiency).toBeNull();
		// 0.2時間なら従来どおり合計÷日数が出る。
		const enough = tableWithFillerHours(0.2);
		const enoughRow = enough.rows.find((row) => row.role === "filler")!;
		expect(enoughRow.days).toBeCloseTo(0.2 / 24, 9);
		expect(enoughRow.efficiency).toBeCloseTo(
			enoughRow.total / enoughRow.days!,
			6,
		);
		// 合計・合算効率は表示閾値の影響を受けない。
		expect(tiny.combinedEfficiency).not.toBeNull();
		expect(enough.combinedEfficiency).not.toBeNull();
	});

	test("行効率のカッコ内はマイナス稼働による上乗せ分", () => {
		// 実質効率30,000・相殺前レート18,000なら上乗せ12,000。
		// 合計18,000・稼働1日・マイナス稼働0.4日で
		// 実質効率は18,000÷0.6=30,000。
		expect(rowEfficiencyBonus(18000, 1, 0.4)).toBeCloseTo(12000, 6);
		// マイナス稼働がなければカッコなし。
		expect(rowEfficiencyBonus(18000, 1, 0)).toBeNull();
		// 相殺後の実質稼働が0.1時間未満ならカッコなし
		// （効率自体も「—」）。
		expect(rowEfficiencyBonus(18000, 1, 1 - 0.05 / 24)).toBeNull();
		// 相殺前が0.1時間未満でもカッコなし。
		expect(rowEfficiencyBonus(100, 0.05 / 24, 0.01 / 24)).toBeNull();

		// 合計表の行でも、効率−上乗せ分＝相殺前レートになる。
		// 夜間ブラッキーは回復のマイナス稼働が小さく、相殺後も
		// 効率が出る行になる。
		const withNight = nightFixture([makeItem("Umbreon")]);
		let checked = 0;
		for (const row of withNight.tables[0]!.rows) {
			const credit =
				row.surplusWorkCreditDays + row.nightSkillWorkCreditDays;
			if (credit <= 0) {
				expect(row.efficiencyBonus).toBeNull();
				continue;
			}
			if (row.efficiency === null) {
				expect(row.efficiencyBonus).toBeNull();
				continue;
			}
			expect(row.efficiencyBonus).not.toBeNull();
			expect(row.efficiency - row.efficiencyBonus!).toBeCloseTo(
				row.total / row.days!,
				6,
			);
			checked += 1;
		}
		expect(checked).toBeGreaterThan(0);
	});

	test("夜間編成3匹で枠が25.5時間ぶん減り、すきま隊が縮む", () => {
		// Gardevoir（リンゴ＝ワッフルのレシピ外）3匹なら
		// 食材によるマイナス稼働は起きず、本隊日数は変わらない。
		// 元気回復のスキル効果だけがマイナス稼働になる。
		const base = nightFixture([]);
		const withNight = nightFixture([
			gardevoir6(),
			gardevoir6(),
			gardevoir6(),
		]);
		expect(withNight.night.totalDays).toBeCloseTo(25.5 / 24, 9);
		expect(withNight.vigor.maintain95.main.totalDays).toBe(
			base.vigor.maintain95.main.totalDays,
		);
		expect(withNight.remainingDays).toBeCloseTo(
			base.remainingDays - 25.5 / 24,
			9,
		);
		expect(withNight.filler.totalDays).toBeLessThan(
			base.filler.totalDays,
		);
		const nightRows = withNight.tables[0]!.rows.filter(
			(row) => row.role === "night",
		);
		expect(nightRows).toHaveLength(3);
		for (const row of nightRows) {
			expect(row.days).toBeCloseTo(8.5 / 24, 9);
			// レシピ外あまりは鍋隙間エナジー計上で、食材による
			// マイナス稼働もカッコ値も付かない。回復分は付く。
			expect(row.ingredientEnergy).toBeGreaterThan(0);
			expect(row.surplusWorkCreditDays).toBe(0);
			expect(row.nightSkillWorkCreditBreakdown.vigor).toBeGreaterThan(0);
			expect(row.recipeSurplusEnergy).toBe(0);
		}
	});

	test("夜間隊のレシピ食材あまりはマイナス稼働になる", () => {
		// Magnezone は食材AAAがオイル（ワッフルのレシピ食材）。
		const base = nightFixture([]);
		const withNight = nightFixture([makeItem("Magnezone")]);
		const baseMain = base.vigor.maintain95.main.totalDays;
		const creditedMain = withNight.vigor.maintain95.main.totalDays;
		expect(baseMain).not.toBeNull();
		expect(creditedMain).not.toBeNull();
		expect(creditedMain!).toBeLessThan(baseMain!);
		const credit = withNight.vigor.maintain95.surplusWorkCredit;
		expect(credit.savedDays).toBeCloseTo(baseMain! - creditedMain!, 9);
		const nightRows = withNight.tables[0]!.rows.filter(
			(row) => row.role === "night",
		);
		expect(nightRows).toHaveLength(1);
		const row = nightRows[0]!;
		expect(row.surplusWorkCreditDays).toBeGreaterThan(0);
		expect(row.recipeSurplusIngredients.map((entry) => entry.name)).toContain(
			"oil",
		);
		expect(row.recipeSurplusEnergy).toBeGreaterThan(0);
		// 鍋隊が空でも、自分の24時間拡張量を基準にした
		// 鍋拡張のマイナス稼働が付く。
		expect(row.nightSkillWorkCreditBreakdown.pot).toBeGreaterThan(0);
		// 効率は食材分とスキル分の両方を相殺した日数で計算され、
		// 相殺後が0以下なら null になる。
		const netDays =
			row.days! - row.surplusWorkCreditDays - row.nightSkillWorkCreditDays;
		if (netDays > 0) {
			expect(row.efficiency).toBeCloseTo(row.total / netDays, 6);
		} else {
			expect(row.efficiency).toBeNull();
		}
	});

	test("夜間隊の鍋拡張は鍋隊を変えずマイナス稼働になり、必要量0では付かない", () => {
		const options = {
			potCrew: [makeItem("Magnezone"), makeItem("Magneton")],
			fillerCrew: [] as PokemonBoxItem[],
			mealCount: 3 as const,
		};
		const base = nightFixture([], options);
		const withNight = nightFixture([makeItem("Magnezone")], options);
		expect(withNight.pot.crewRequirement).toBe(base.pot.crewRequirement);
		expect(withNight.pot.hours).toBe(base.pot.hours);
		expect(withNight.pot.members.map((member) => member.hours)).toEqual(
			base.pot.members.map((member) => member.hours),
		);
		const table = withNight.tables[0]!;
		const row = table.rows.find((entry) => entry.role === "night")!;
		const potCrewDays =
			withNight.pot.members.reduce((sum, member) => sum + member.hours, 0) /
			24;
		expect(row.nightSkillWorkCreditBreakdown.pot).toBeGreaterThan(0);
		expect(row.nightSkillWorkCreditBreakdown.pot).toBeLessThanOrEqual(
			potCrewDays + 1e-9,
		);
		const rowDays = table.rows.reduce(
			(sum, entry) => sum + (entry.days ?? 0),
			0,
		);
		const nightCredit = table.rows.reduce(
			(sum, entry) => sum + entry.nightSkillWorkCreditDays,
			0,
		);
		expect(table.totalDays).toBeCloseTo(rowDays - nightCredit, 9);

		const covered = nightFixture([makeItem("Magnezone")], {
			baseCapacity: 1000,
			fillerCrew: [],
		});
		expect(covered.pot.crewRequirement).toBeLessThanOrEqual(0);
		expect(
			covered.tables[0]!.rows.find((entry) => entry.role === "night")!
				.nightSkillWorkCreditBreakdown.pot,
		).toBe(0);
	});

	test("夜間隊の料理チャンスは朝食前に積み上がり、要員の稼働は変わらない", () => {
		const options = {
			chanceCrew: [dedenne6()],
			fillerCrew: [] as PokemonBoxItem[],
		};
		const base = nightFixture([], options);
		const withNight = nightFixture([dedenne6()], options);
		expect(withNight.chance.hours).toBe(base.chance.hours);
		expect(withNight.chance.totalActivations).toBe(
			base.chance.totalActivations,
		);
		expect(withNight.chance.mainChanceGain).toBe(base.chance.mainChanceGain);
		expect(withNight.chance.potChanceGain).toBe(base.chance.potChanceGain);
		expect(withNight.chance.nightTeamActivations).toBeGreaterThan(0);
		expect(withNight.chance.nightTeamAccrual).toBeGreaterThan(0);
		expect(withNight.chance.nightTeamAccrualAtMeals[0]).toBeGreaterThan(0);
		expect(withNight.chance.nightChanceGain).toBeGreaterThan(0);
		const row = withNight.tables[0]!.rows.find(
			(entry) => entry.role === "night",
		)!;
		expect(row.skillEnergy).toBeCloseTo(
			withNight.night.members[0]!.skillEnergy +
				withNight.chance.nightChanceGain,
			6,
		);
	});

	test("夜間隊の元気回復は必要量を変えずマイナス稼働になる（空の回復隊・全シナリオ・自分回復）", () => {
		const base = nightFixture([], { fillerCrew: [] });
		const withNight = nightFixture([gardevoir6()], { fillerCrew: [] });
		expect(withNight.vigor.maintain95.requiredRecovery).toBe(
			base.vigor.maintain95.requiredRecovery,
		);
		expect(withNight.vigor.maintain95.remainder).toBe(
			base.vigor.maintain95.remainder,
		);
		expect(withNight.vigor.maintain95.crewHours).toBe(
			base.vigor.maintain95.crewHours,
		);
		for (const table of withNight.tables) {
			const row = table.rows.find((entry) => entry.role === "night")!;
			expect(row.nightSkillWorkCreditBreakdown.vigor).toBeGreaterThan(0);
		}
		const row95 = withNight.tables[0]!.rows.find(
			(entry) => entry.role === "night",
		)!;
		const vigorCrewDays =
			withNight.vigor.maintain95.crew.reduce(
				(sum, member) => sum + member.hours,
				0,
			) / 24;
		expect(row95.nightSkillWorkCreditBreakdown.vigor).toBeLessThanOrEqual(
			vigorCrewDays + 1e-9,
		);

		const noVigorCrew = nightFixture([gardevoir6()], {
			vigorCrew: [],
			fillerCrew: [],
		});
		expect(
			noVigorCrew.tables[0]!.rows.find((entry) => entry.role === "night")!
				.nightSkillWorkCreditBreakdown.vigor,
		).toBeGreaterThan(0);

		const selfRecovery = nightFixture([makeItem("Rattata")], {
			fillerCrew: [],
		});
		expect(
			selfRecovery.tables[0]!.rows.find((entry) => entry.role === "night")!
				.nightSkillWorkCreditBreakdown.vigor,
		).toBeGreaterThan(0);
	});

	test("夜間隊のスキル（メンバ依存）は5枠で付与生産が発生源に付く", () => {
		const cases = [
			makeItem("Arcanine"), // おてつだいサポートS
			makeItem("Entei"), // おてつだいブースト
			makeItem("Mr. Mime"), // スキルコピー
			makeItem("Togedemaru"), // ほっぺすりすり
		];
		for (const item of cases) {
			const result = nightFixture([item], { fillerCrew: [] });
			const row = result.tables[0]!.rows.find(
				(entry) => entry.role === "night",
			)!;
			const member = result.night.members[0]!;
			const grantedCount = row.skillIngredients.reduce(
				(sum, entry) => sum + entry.count,
				0,
			);
			const ownSkillCount = member.skillIngredients.reduce(
				(sum, entry) => sum + entry.count,
				0,
			);
			expect(grantedCount).toBeGreaterThan(ownSkillCount);
			expect(row.skillEnergy).toBeGreaterThan(member.skillEnergy);
			expect(row.ingredients.reduce((sum, entry) => sum + entry.count, 0)).toBeGreaterThan(
				member.ingredients.reduce((sum, entry) => sum + entry.count, 0),
			);
		}
	});

	test("夜間隊以外に稼働メンバーがいなければ仮想枠は夜間隊平均になる", () => {
		const night = calculateNightCrewResult({
			crew: [makeItem("Arcanine")],
			helpParameter,
		});
		const vigor = calculateVigorMaintenanceResult({
			team: [],
			recipe: waffle,
			mealCount: 1,
			finalEnergy,
			helpParameter,
			crew: [],
		});
		const tables = calculateCombinedTables({
			team: [],
			finalEnergy,
			mealCount: 1,
			recipeIngredients: waffle.ingredients,
			greatSuccessExpectedEnergy: expectedCooking,
			helpParameter,
			vigor,
			pot: calculatePotCrewResult({
				recipe: waffle,
				mealCount: 1,
				baseCapacity: 81,
				isGoodCampTicketSet: false,
				crew: [],
				helpParameter,
			}),
			chance: calculateChanceCrewResult({
				finalEnergy,
				crew: [],
				targetActivations: 3,
				helpParameter,
			}),
			night,
			fillers: fillersOf(noFiller()),
		});
		const row = tables[0]!.rows.find((entry) => entry.role === "night")!;
		expect(
			row.skillIngredients.reduce((sum, entry) => sum + entry.count, 0),
		).toBeGreaterThan(0);
		expect(row.skillEnergy).toBeGreaterThan(night.members[0]!.skillEnergy);
	});

	test("夜間隊に対象スキルがなければスキルによるマイナス稼働は付かない", () => {
		const result = nightFixture([makeItem("Venusaur")], { fillerCrew: [] });
		const row = result.tables[0]!.rows.find((entry) => entry.role === "night")!;
		expect(row.nightSkillWorkCreditDays).toBe(0);
		expect(row.nightSkillWorkCreditBreakdown).toEqual({
			pot: 0,
			vigor: 0,
			memberDependent: 0,
		});
	});
});

describe("すきま隊のスキル効果（チャンス・メンバ依存・鍋・回復）", () => {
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
	const waffle = recipeByName("みつあつめチョコワッフル");
	const finalEnergy = getRecipeFinalEnergy(waffle, parameter);
	const skilled = (name: string, skillLevel = 6) =>
		new PokemonBoxItem(
			new PokemonIv({
				pokemonName: name,
				level: 60,
				skillLevel,
				ingredient: "AAA",
			}),
		);
	type FillerInput = {
		item: PokemonBoxItem;
		slotIndex: number;
		modeSelection: "auto" | "draw" | "sneaky";
	};
	const fillerOf = (
		entries: [PokemonBoxItem, FillerInput["modeSelection"]][],
	): FillerInput[] =>
		entries.map(([item, modeSelection], slotIndex) => ({
			item,
			slotIndex,
			modeSelection,
		}));
	// 表示経路（連隊→すきま→合計表）と同じ手順で1編成を評価する。
	const run = (
		filler: FillerInput[],
		options: {
			potCrew?: PokemonBoxItem[];
			chanceCrew?: PokemonBoxItem[];
			vigorCrew?: PokemonBoxItem[];
			extraUsedDays?: number;
		} = {},
	) => {
		const team = makeBox();
		const support = calculateSupportCrews({
			pot: {
				recipe: waffle,
				mealCount: 1,
				baseCapacity: 81,
				isGoodCampTicketSet: false,
				crew: options.potCrew ?? [skilled("Magnezone")],
				helpParameter,
			},
			chance: {
				finalEnergy,
				crew: options.chanceCrew ?? [skilled("Dedenne")],
				targetActivations: 1,
				helpParameter,
			},
			vigor: {
				team,
				recipe: waffle,
				mealCount: 1,
				finalEnergy,
				helpParameter,
				crew: options.vigorCrew ?? [skilled("Gardevoir")],
			},
			fillerFace: {
				crew: filler,
				extraUsedDays: options.extraUsedDays ?? 0,
				dishParameter: parameter,
			},
			mainWorkHours: team.map((item) => ({ item, hours: 24 })),
		});
		const tables = calculateCombinedTables({
			team,
			finalEnergy,
			mealCount: 1,
			recipeIngredients: waffle.ingredients,
			greatSuccessExpectedEnergy: finalEnergy * 1.1,
			helpParameter,
			dishParameter: parameter,
			vigor: support.vigorResult,
			pot: support.potResult,
			chance: support.chanceResult,
			fillers: support.fillerResults!,
		});
		return { support, tables, table: tables[0]! };
	};
	const fillerRow = (
		table: ReturnType<typeof run>["table"],
		name: string,
	) =>
		table.rows.find(
			(row) => row.role === "filler" && row.item.iv.pokemonName === name,
		)!;

	test("チャンス持ちすきま隊でチャンス増加が入り、チャンス隊の限界貢献は後で測り直される", () => {
		const { support, table } = run(
			fillerOf([[skilled("Dedenne"), "draw"]]),
		);
		expect(support.fillerResults!.maintain95.members[0]!.hours).toBeGreaterThan(0);
		expect(table.fillerChanceGain).toBeGreaterThan(0);
		// 帰属順 本隊→鍋隊→夜間隊→すきま隊→チャンス隊：
		// すきま分を積んだ後なのでチャンス隊分は従来の
		// incrementalGain より小さくなる。
		expect(table.chanceCrewGain).toBeLessThan(
			support.chanceResult.incrementalGain,
		);
		expect(table.chanceCrewGain).toBeGreaterThan(0);
		const row = fillerRow(table, "Dedenne");
		const member = support.fillerResults!.maintain95.members[0]!;
		expect(row.skillEnergy).toBeCloseTo(
			member.skillEnergy + table.fillerChanceGain,
			6,
		);
		const chanceRow = table.rows.find((entry) => entry.role === "chance")!;
		expect(chanceRow.skillEnergy).toBeCloseTo(
			support.chanceResult.members[0]!.skillEnergy +
				table.chanceCrewGain,
			6,
		);
	});

	test("シナリオごとに余り時間が変わればすきまチャンスも変わる", () => {
		const { support, tables } = run(
			fillerOf([[skilled("Dedenne"), "draw"]]),
			{ extraUsedDays: 2.5 },
		);
		const hours95 = support.fillerResults!.maintain95.members[0]!.hours;
		const hoursNo = support.fillerResults!.noRecovery.members[0]!.hours;
		expect(hours95).not.toBeCloseTo(hoursNo, 6);
		expect(tables[0]!.fillerChanceGain).not.toBeCloseTo(
			tables[2]!.fillerChanceGain,
			6,
		);
		expect(Math.sign(tables[0]!.fillerChanceGain - tables[2]!.fillerChanceGain)).toBe(
			Math.sign(hours95 - hoursNo),
		);
	});

	test("サポートS持ちすきま隊で付与分があまり食材経路に入り、マイナス稼働は付かない", () => {
		const { support, table } = run(
			fillerOf([[skilled("Arcanine"), "draw"]]),
		);
		const member = support.fillerResults!.maintain95.members[0]!;
		const row = fillerRow(table, "Arcanine");
		const ownCount = member.ingredients.reduce(
			(sum, entry) => sum + entry.count,
			0,
		);
		const rowCount = row.ingredients.reduce(
			(sum, entry) => sum + entry.count,
			0,
		);
		expect(rowCount).toBeGreaterThan(ownCount);
		expect(row.ingredientEnergy).toBeGreaterThan(member.ingredientEnergy);
		expect(row.surplusWorkCreditDays).toBe(0);
		expect(row.nightSkillWorkCreditDays).toBe(0);
		// 付与レシピ食材はカッコ参考表示にも入る。
		expect(row.recipeSurplusIngredients.length).toBeGreaterThan(0);
		expect(row.recipeSurplusEnergy).toBeGreaterThan(0);
	});

	test("マイナスをすきま隊に入れると鍋隊が短くなり、合計人日は5のまま", () => {
		const withMinus = run(fillerOf([[skilled("Minun"), "draw"]]), {
			extraUsedDays: 1.5,
		});
		const without = run(fillerOf([[skilled("Absol"), "draw"]]), {
			extraUsedDays: 1.5,
		});
		expect(withMinus.support.potResult.fillerCredit).toBeGreaterThan(0);
		expect(withMinus.support.potResult.hours!).toBeLessThan(
			without.support.potResult.hours!,
		);
		// 鍋隊が短くなった分すきま隊が長くなる。
		expect(
			withMinus.support.fillerResults!.maintain95.members[0]!.hours,
		).toBeGreaterThan(
			without.support.fillerResults!.maintain95.members[0]!.hours,
		);
		expect(withMinus.table.totalDays!).toBeCloseTo(
			without.table.totalDays!,
			1,
		);
	});

	test("回復持ちをすきま隊に入れると回復隊が短くなる", () => {
		const withMinus = run(fillerOf([[skilled("Minun"), "draw"]]));
		const without = run(fillerOf([[skilled("Absol"), "draw"]]));
		expect(
			withMinus.support.vigorResult.maintain95.fillerRecoveryOutput,
		).toBeGreaterThan(0);
		expect(
			withMinus.support.vigorResult.maintain95.remainder,
		).toBeLessThan(without.support.vigorResult.maintain95.remainder);
		const crewHoursOf = (result: ReturnType<typeof run>) =>
			result.support.vigorResult.maintain95.crew.reduce(
				(sum, member) => sum + member.hours,
				0,
			);
		expect(crewHoursOf(withMinus)).toBeLessThanOrEqual(
			crewHoursOf(without),
		);
	});

	test("いつのまにモードではチャンス・メンバ依存・鍋・回復すべて0", () => {
		const { support, table } = run(
			fillerOf([
				[skilled("Dedenne"), "sneaky"],
				[skilled("Minun"), "sneaky"],
			]),
		);
		expect(table.fillerChanceGain).toBe(0);
		expect(table.chanceCrewGain).toBe(support.chanceResult.incrementalGain);
		expect(support.potResult.fillerCredit).toBe(0);
		expect(support.vigorResult.maintain95.fillerRecoveryOutput).toBe(0);
		for (const member of support.fillerResults!.maintain95.members) {
			expect(member.effectEnergy).toBe(0);
			expect(member.potAmount).toBeNull();
			expect(member.vigorRecovery).toBeNull();
		}
	});

	test("稼働0ではクレジットが残らない", () => {
		// 夜間隊等で枠を使い切った前提（extraUsedDays=5）。
		const { support, table } = run(
			fillerOf([
				[skilled("Dedenne"), "draw"],
				[skilled("Minun"), "draw"],
			]),
			{ extraUsedDays: 5 },
		);
		for (const member of support.fillerResults!.maintain95.members) {
			expect(member.hours).toBe(0);
			expect(member.effectEnergy).toBe(0);
		}
		expect(table.fillerChanceGain).toBe(0);
		expect(support.potResult.fillerCredit).toBe(0);
		expect(support.vigorResult.maintain95.fillerRecoveryOutput).toBe(0);
	});

	test("対象持ちがいない編成では従来の数字と一致する", () => {
		const { support, table } = run(
			fillerOf([
				[skilled("Absol"), "draw"],
				[skilled("Bewear"), "draw"],
			]),
		);
		expect(table.fillerChanceGain).toBe(0);
		expect(table.chanceCrewGain).toBe(support.chanceResult.incrementalGain);
		expect(support.potResult.fillerCredit).toBe(0);
		expect(support.vigorResult.maintain95.fillerRecoveryOutput).toBe(0);
		for (const member of support.fillerResults!.maintain95.members) {
			const row = fillerRow(table, member.item.iv.pokemonName);
			expect(row.skillEnergy).toBeCloseTo(member.skillEnergy, 9);
			expect(row.ingredientEnergy).toBeCloseTo(member.ingredientEnergy, 9);
			expect(member.effectEnergy).toBe(0);
		}
	});

	test("充当順と自動モード判定のレートに効果が含まれる", () => {
		// 効果込みレートではデデンネが優先1になることと、
		// 自動判定で抽選が選ばれることを固定する。
		const { support } = run(
			fillerOf([
				[skilled("Absol"), "auto"],
				[skilled("Dedenne"), "auto"],
			]),
		);
		const members = support.fillerResults!.maintain95.members;
		const dedenne = members.find(
			(member) => member.item.iv.pokemonName === "Dedenne",
		)!;
		expect(dedenne.mode).toBe("draw");
		expect(dedenne.effectEnergyPerDay).toBeGreaterThan(0);
		expect(dedenne.hours).toBeGreaterThanOrEqual(
			members.find((member) => member.item.iv.pokemonName === "Absol")!
				.hours,
		);
	});
});

describe("合計表の集めた食材（表示専用）", () => {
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
	const waffle = recipeByName("みつあつめチョコワッフル");
	const finalEnergy = getRecipeFinalEnergy(waffle, parameter);
	const gardevoir6 = () =>
		new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Gardevoir",
				level: 60,
				skillLevel: 6,
				ingredient: "AAA",
			}),
		);
	const dedenne6 = () =>
		new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Dedenne",
				level: 60,
				skillLevel: 6,
				ingredient: "AAA",
			}),
		);
	const noFiller = () =>
		calculateFillerCrewResult({
			remainingDays: 0,
			crew: [],
			helpParameter,
		});

	test("各行に稼働時間ぶんの食材が付き、合計は行の合算と一致する", () => {
		const items = makeBox();
		const pot = calculatePotCrewResult({
			recipe: recipeByName("いあいぎりすき焼きカレー"),
			mealCount: 1,
			baseCapacity: 81,
			isGoodCampTicketSet: false,
			crew: [makeItem("Magnezone")],
			helpParameter,
		});
		const chance = calculateChanceCrewResult({
			finalEnergy,
			crew: [dedenne6()],
			targetActivations: 3,
			helpParameter,
		});
		const vigor = calculateVigorMaintenanceResult({
			team: items,
			recipe: waffle,
			mealCount: 1,
			finalEnergy,
			helpParameter,
			crew: [gardevoir6()],
		});
		const filler = noFiller();
		const tables = calculateCombinedTables({
			team: items,
			finalEnergy,
			mealCount: 1,
			recipeIngredients: waffle.ingredients,
			greatSuccessExpectedEnergy: finalEnergy * 1.1,
			helpParameter,
			vigor,
			pot,
			chance,
			fillers: {
				maintain95: filler,
				maintain61: filler,
				noRecovery: filler,
			},
		});
		const table = tables[0]!;
		// 働いている行には食材が付く。
		for (const role of ["main", "pot", "chance", "vigor"] as const) {
			const rows = table.rows.filter((row) => row.role === role);
			expect(rows.length).toBeGreaterThan(0);
			for (const row of rows) {
				expect(row.ingredients.length).toBeGreaterThan(0);
			}
		}
		// 合計（全員分）は行の合算と一致する。
		for (const entry of table.ingredientTotals) {
			const sum = table.rows.reduce(
				(total, row) =>
					total +
					(row.ingredients.find((e) => e.name === entry.name)
						?.count ?? 0),
				0,
			);
			expect(entry.count).toBeCloseTo(sum, 9);
		}
		// 多い順に並んでいる。
		const counts = table.ingredientTotals.map((entry) => entry.count);
		expect(counts).toEqual([...counts].sort((a, b) => b - a));
	});

	test("鍋隊は稼働時間 T に比例して増える（食数が増えると T も増える）", () => {
		const recipe = recipeByName("いあいぎりすき焼きカレー");
		const magnezone7 = () =>
			new PokemonBoxItem(
				new PokemonIv({
					pokemonName: "Magnezone",
					level: 60,
					skillLevel: 7,
					ingredient: "AAA",
				}),
			);
		const one = calculatePotCrewResult({
			recipe,
			mealCount: 1,
			baseCapacity: 81,
			isGoodCampTicketSet: false,
			crew: [magnezone7()],
			helpParameter,
		});
		const three = calculatePotCrewResult({
			recipe,
			mealCount: 3,
			baseCapacity: 81,
			isGoodCampTicketSet: false,
			crew: [magnezone7()],
			helpParameter,
		});
		expect(one.hours ?? 0).toBeGreaterThan(0);
		expect(three.hours ?? 0).toBeGreaterThan(one.hours ?? 0);
		const oneTop = one.members[0]?.ingredients[0];
		const threeTop = three.members[0]?.ingredients.find(
			(entry) => entry.name === oneTop?.name,
		);
		expect(oneTop).toBeDefined();
		expect(threeTop?.count ?? 0).toBeGreaterThan(oneTop?.count ?? 0);
	});

	test("すきま隊はモードで切り替わる（sneaky は0、draw は実数）＋時間に比例する", () => {
		const venusaur = makeItem("Venusaur");
		const sneaky = calculateFillerCrewResult({
			remainingDays: 0.5,
			crew: [venusaur],
			helpParameter,
			mode: "sneaky",
		});
		expect(sneaky.members[0]?.hours).toBe(12);
		expect(sneaky.members[0]?.ingredients).toEqual([]);
		const drawHalf = calculateFillerCrewResult({
			remainingDays: 0.5,
			crew: [venusaur],
			helpParameter,
			mode: "draw",
		});
		const drawQuarter = calculateFillerCrewResult({
			remainingDays: 0.25,
			crew: [venusaur],
			helpParameter,
			mode: "draw",
		});
		const halfTop = drawHalf.members[0]?.ingredients[0];
		expect(halfTop).toBeDefined();
		expect(drawHalf.members[0]?.ingredientEnergy ?? 0).toBeGreaterThan(0);
		// 6時間と12時間はどちらも起きている時間帯（15.5時間）の
		// 内側なので、獲得数はちょうど半分になる。
		const quarterTop = drawQuarter.members[0]?.ingredients.find(
			(entry) => entry.name === halfTop?.name,
		);
		expect(quarterTop?.count ?? 0).toBeCloseTo(
			(halfTop?.count ?? 0) / 2,
			6,
		);
	});
});

describe("selectRecipeCrews（自動編成の全隊選択）", () => {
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
	const finalEnergy = getRecipeFinalEnergy(recipe, parameter);

	function makeDedenne(): PokemonBoxItem {
		return new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Dedenne",
				level: 60,
				skillLevel: 6,
				ingredient: "AAA",
			}),
		);
	}

	/** 候補が揃ったボックス（本隊4匹＋各隊の候補）。 */
	function richBox(): PokemonBoxItem[] {
		return [
			...makeBox(),
			makeItem("Magnezone"),
			makeItem("Magneton"),
			makeDedenne(),
			makeItem("Gardevoir"),
			makeItem("Minun"),
		];
	}

	function selectFor(args: {
		items: PokemonBoxItem[];
		team: PokemonBoxItem[];
		mealCount: 1 | 3;
		potCapacity?: number;
		chanceTargetActivations?: number;
		recipeOverride?: typeof recipe;
	}) {
		const targetRecipe = args.recipeOverride ?? recipe;
		const mainResult = calculateBoxRecipeResult({
			items: args.items,
			recipe: targetRecipe,
			parameter,
			helpParameter,
			mealCount: args.mealCount,
			team: args.team,
		});
		const candidates = prepareAutoCrewCandidates({
			items: args.items,
			helpParameter,
			dishParameter: parameter,
		});
		const selection = selectRecipeCrews({
			candidates,
			team: args.team,
			recipe: targetRecipe,
			teamRecipe: targetRecipe,
			finalEnergy: getRecipeFinalEnergy(targetRecipe, parameter),
			mealCount: args.mealCount,
			helpParameter,
			mainResult,
			potCapacity: args.potCapacity ?? 81,
			isGoodCampTicketSet: false,
			chanceTargetActivations: args.chanceTargetActivations ?? 3,
			dishParameter: parameter,
		});
		return { mainResult, candidates, selection };
	}

	const names = (crew: PokemonBoxItem[]) =>
		crew.map((item) => item.iv.pokemonName);
	/** 単体＋ペアの全組み合わせ（選択側と同じ列挙順）。 */
	function combos<T>(list: readonly T[]): T[][] {
		const result: T[][] = list.map((entry) => [entry]);
		for (let i = 0; i < list.length; i++) {
			for (let j = i + 1; j < list.length; j++) {
				result.push([list[i]!, list[j]!]);
			}
		}
		return result;
	}

	test("各隊が基準どおりに埋まり、実関数の勝者と一致する", () => {
		const items = richBox();
		const team = makeBox();
		const { mainResult, selection } = selectFor({
			items,
			team,
			mealCount: 3,
		});

		// 鍋隊：全組み合わせを実関数で評価し、選択基準
		// （到達可能なら最小ののべ人時、無理なら不足最小）
		// の勝者と一致する。
		const potCandidates = items.filter(isPotCrewCandidate);
		const potScored = combos(potCandidates).map((crew) => {
			const result = calculatePotCrewResult({
				recipe,
				mealCount: 3,
				baseCapacity: 81,
				isGoodCampTicketSet: false,
				crew,
				helpParameter,
				mainTeamCredit: mainResult.potExpansionCredit,
			});
			return { crew, result };
		});
		const potBest = potScored.reduce((best, entry) =>
			(entry.result.feasible && !best.result.feasible) ||
			(entry.result.feasible &&
				best.result.feasible &&
				(entry.result.totalCrewHours ?? 0) <
					(best.result.totalCrewHours ?? 0)) ||
			(!entry.result.feasible &&
				!best.result.feasible &&
				entry.result.remainingShortfall <
					best.result.remainingShortfall)
				? entry
				: best,
		);
		expect(names(selection.potCrew)).toEqual(names(potBest.crew));
		expect(selection.potCrew.length).toBeGreaterThan(0);

		// チャンス隊：デデンネ（唯一の候補）が選ばれ、実関数の
		// 稼働効率が正で最大になる。
		expect(names(selection.chanceCrew)).toEqual(["Dedenne"]);
		const chanceResult = calculateChanceCrewResult({
			finalEnergy,
			crew: selection.chanceCrew,
			targetActivations: 3,
			helpParameter,
			mainTeamChance: mainResult.mainTeamChanceSources,
			potTeamChance: calculatePotCrewResult({
				recipe,
				mealCount: 3,
				baseCapacity: 81,
				isGoodCampTicketSet: false,
				crew: selection.potCrew,
				helpParameter,
				mainTeamCredit: mainResult.potExpansionCredit,
			}).mysticalFireChanceSources,
		});
		expect(chanceResult.incrementalGain).toBeGreaterThan(0);
		expect(chanceResult.gainPerWorkDay).toBeGreaterThan(0);

		// 回復隊：1枠なので単体候補を実関数で評価した勝者と
		// 一致する（この編成では95維持に届かず、不足最小の1匹）。
		const vigorCandidates = items.filter(isVigorCrewCandidate);
		// 選択側と同じく、鍋隊・チャンス隊の顔ぶれも無料分に入れる。
		const potResultForFaces = calculatePotCrewResult({
			recipe,
			mealCount: 3,
			baseCapacity: 81,
			isGoodCampTicketSet: false,
			crew: selection.potCrew,
			helpParameter,
			mainTeamCredit: mainResult.potExpansionCredit,
		});
		const vigorScored = vigorCandidates.map((item) => [item]).map((crew) => {
			const result = calculateVigorMaintenanceResult({
				team,
				recipe,
				mealCount: 3,
				finalEnergy,
				helpParameter,
				crew,
				otherFaceWorkDays: [
					...potResultForFaces.members.map((member) => ({
						item: member.item,
						days: member.hours / 24,
					})),
					...chanceResult.members.map((member) => ({
						item: member.item,
						days: member.hours / 24,
					})),
				],
			});
			return { crew, floor: result.maintain95 };
		});
		const vigorBest = vigorScored.reduce((best, entry) =>
			(entry.floor.crewFeasible && !best.floor.crewFeasible) ||
			(entry.floor.crewFeasible &&
				best.floor.crewFeasible &&
				(entry.floor.crewDays ?? 0) < (best.floor.crewDays ?? 0)) ||
			(!entry.floor.crewFeasible &&
				!best.floor.crewFeasible &&
				entry.floor.crewRemainingPoints <
					best.floor.crewRemainingPoints)
				? entry
				: best,
		);
		expect(names(selection.vigorCrew)).toEqual(names(vigorBest.crew));
		expect(selection.vigorCrew).toHaveLength(1);
		expect(vigorBest.floor.crewFeasible).toBe(false);

		// すきま隊：本隊＋各隊の使用日数が5人日を超えるため空。
		expect(selection.fillerCrew).toEqual([]);
	});

	test("鍋の必要量が無い場合は鍋隊が空になり、すきま隊はレート順に埋まる", () => {
		const items = richBox();
		const { candidates, selection } = selectFor({
			items,
			team: makeBox(),
			mealCount: 1,
			potCapacity: 200,
			chanceTargetActivations: 1,
		});
		// 容量200では鍋拡張が不要 → 鍋隊は空。
		expect(selection.potCrew).toEqual([]);
		expect(names(selection.chanceCrew)).toEqual(["Dedenne"]);
		// すきま隊：各候補が自動で選ぶモード（両モードの高い方）の
		// 24時間エナジーが大きい順の2匹。
		for (const candidate of candidates.filler) {
			expect(candidate.autoEnergyPerDay).toBe(
				Math.max(candidate.sneakyEnergyPerDay, candidate.drawEnergyPerDay),
			);
			expect(candidate.autoMode).toBe(
				candidate.drawEnergyPerDay > candidate.sneakyEnergyPerDay
					? "draw"
					: "sneaky",
			);
		}
		// すきま選択のレートにはチャンス／スキル（メンバ依存）／
		// 鍋・回復の効果も含まれるため、基礎レート上位2匹
		// （Absol・Bewear）ではなく、チャンス持ちのデデンネと
		// マイナス（鍋＋回復）のマイナンが選ばれる。
		expect(names(selection.fillerCrew)).toEqual(["Dedenne", "Minun"]);
		expect(selection.fillerCrew).toHaveLength(2);
	});

	test("回復の残りが0以下の場合は回復隊が空になる", () => {
		// げんきオールS Lv6 のサーナイト（りんご）とつきのひかり
		// Lv6 のブラッキー（ミルク）がどちらも1日以上働く本隊なら、
		// 本隊の回復出力（按分後）だけで95維持の必要量をまかなえる。
		const gardevoir = () =>
			new PokemonBoxItem(
				new PokemonIv({
					pokemonName: "Gardevoir",
					level: 60,
					skillLevel: 6,
					ingredient: "AAA",
				}),
			);
		const umbreon = new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Umbreon",
				level: 60,
				skillLevel: 6,
				ingredient: "AAA",
			}),
		);
		const items = [
			gardevoir(),
			umbreon,
			makeItem("Venusaur"),
			makeItem("Bewear"),
			makeItem("Absol"),
			makeItem("Minun"),
		];
		const appleRecipe = {
			...recipe,
			ingredients: [
				{ name: "apple" as const, count: 30 },
				{ name: "milk" as const, count: 30 },
			],
		};
		const { selection } = selectFor({
			items,
			team: items.slice(0, 5),
			mealCount: 3,
			recipeOverride: appleRecipe,
		});
		const vigorBase = calculateVigorMaintenanceResult({
			team: items.slice(0, 5),
			recipe: appleRecipe,
			mealCount: 3,
			finalEnergy,
			helpParameter,
			crew: [],
		});
		expect(vigorBase.maintain95.remainder).toBe(0);
		expect(selection.vigorCrew).toEqual([]);
	});

	test("鍋隊のマイナスの回復クレジットが回復隊の残りを減らす", () => {
		// 鍋候補はマイナスだけにする（鍋隊＝マイナス単体）。
		const items = [...makeBox(), makeItem("Minun"), makeItem("Gardevoir")];
		const { selection } = selectFor({
			items,
			team: makeBox(),
			mealCount: 3,
		});
		expect(names(selection.potCrew)).toEqual(["Minun"]);
		// 鍋隊→回復隊クレジットの実計算（calculatePotVigorPair）で、
		// 鍋隊のマイナスから回復クレジットが出て、95維持の
		// 残りがクレジットなしより減る。
		const pair = calculatePotVigorPair({
			pot: {
				recipe,
				mealCount: 3,
				baseCapacity: 81,
				isGoodCampTicketSet: false,
				crew: selection.potCrew,
				helpParameter,
				mainTeamCredit: 0,
			},
			vigor: {
				team: makeBox(),
				recipe,
				mealCount: 3,
				finalEnergy,
				helpParameter,
				crew: [],
			},
		});
		expect(pair.vigorResult.potCrewRecoveryCredit).toBeGreaterThan(0);
		const noCredit = calculateVigorMaintenanceResult({
			team: makeBox(),
			recipe,
			mealCount: 3,
			finalEnergy,
			helpParameter,
			crew: [],
		});
		expect(pair.vigorResult.maintain95.remainder).toBeLessThan(
			noCredit.maintain95.remainder,
		);
		// 回復隊はクレジット込みの残りを前提に選ばれる：
		// クレジット込みの残りで全組み合わせを実関数評価した
		// 勝者と一致する（マイナスは回復隊候補に入らない）。
		const creditedScored = combos(
			items.filter(isVigorCrewCandidate),
		).map((crew) => {
			const result = calculateVigorMaintenanceResult({
				team: makeBox(),
				recipe,
				mealCount: 3,
				finalEnergy,
				helpParameter,
				crew,
				otherFaceWorkDays: pair.potResult.members.map((member) => ({
					item: member.item,
					days: member.hours / 24,
				})),
				potCrewRecoveryCredit: {
					total: pair.vigorResult.potCrewRecoveryCredit,
					members: pair.vigorResult.potCrewRecoveryMembers,
				},
			});
			return { crew, floor: result.maintain95 };
		});
		const creditedBest = creditedScored.reduce((best, entry) =>
			(entry.floor.crewFeasible && !best.floor.crewFeasible) ||
			(entry.floor.crewFeasible &&
				best.floor.crewFeasible &&
				(entry.floor.crewDays ?? 0) < (best.floor.crewDays ?? 0)) ||
			(!entry.floor.crewFeasible &&
				!best.floor.crewFeasible &&
				entry.floor.crewRemainingPoints <
					best.floor.crewRemainingPoints)
				? entry
				: best,
		);
		expect(names(selection.vigorCrew)).toEqual(names(creditedBest.crew));
		expect(selection.vigorCrew.length).toBeGreaterThan(0);
	});

	test("候補がいない隊は空になる", () => {
		const { selection } = selectFor({
			items: makeBox(),
			team: makeBox(),
			mealCount: 3,
		});
		expect(selection.potCrew).toEqual([]);
		expect(selection.chanceCrew).toEqual([]);
		expect(selection.vigorCrew).toEqual([]);
	});
});

describe("きのみバースト系の実編成評価", () => {
	const helpParameter = createPokedayHelpParameter();
	const dishParameter = createStrengthParameter({
		recipeLevel: 70,
		fieldBonus: 0,
		event: "none",
		isEnergyAlwaysFull: true,
		sleepScore: 100,
	});
	// ジュカイン（きのみバースト持ち・たまご供給）＋カレーの
	// 材料供給役4匹。仲間は Lv30 にして、自動編成チーム
	// （全員が所持者と同じ Lv60 で組まれる）との差を出す。
	const burstTeam = () => [
		new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Sceptile",
				level: 60,
				skillLevel: 6,
				ingredient: "AAA",
			}),
		),
		makeItem("Venusaur", 30),
		makeItem("Golem", 30),
		makeItem("Arbok", 30),
		makeItem("Gengar", 30),
	];
	const bulkUpCurry = () => recipeByName("ビルドアップマメカレー");
	// 時間モデルの按分（splitWindowUsage と同じ周期式）で、
	// 24時間の基礎値と起きている時間帯の値から稼働時間ぶんの
	// 参考エナジーを再構成する。
	const prorateEnergy = (
		item: PokemonBoxItem,
		parameter: typeof helpParameter,
		hours: number,
	): number => {
		const stats = getMemberSkillStats(item, parameter, 0);
		const awake = getMemberAwakeEnergy(item, parameter, 0);
		const full = stats.berryStrength + stats.skillEnergy;
		const { awakeHours, asleepHours } = getAwakeAsleepWindow(helpParameter);
		const dayHours = awakeHours + asleepHours;
		const fullDays = Math.floor(hours / dayHours);
		const rest = hours - fullDays * dayHours;
		const awakeUsed =
			fullDays * awakeHours + Math.min(rest, awakeHours);
		const asleepUsed =
			fullDays * asleepHours + Math.max(0, rest - awakeHours);
		return (
			(awake * awakeUsed) / awakeHours +
			((full - awake) * asleepUsed) / asleepHours
		);
	};

	test("本隊では実編成で評価され、上流の実編成計算と一致する", () => {
		const team = burstTeam();
		const sceptile = team[0]!;
		const result = calculateBoxRecipeResult({
			items: team,
			recipe: bulkUpCurry(),
			parameter: dishParameter,
			helpParameter,
			mealCount: 1,
			team,
		});
		const hours = result.hoursByPokemon[0]!;
		expect(hours).toBeGreaterThan(0);
		const realParameter = buildBerryBurstTeamParameter(
			helpParameter,
			team,
			0,
		);
		// 参考エナジーは実編成パラメータで按分した値と一致する。
		expect(result.energyByPokemon[0]).toBeCloseTo(
			prorateEnergy(sceptile, realParameter, hours),
			6,
		);
		// 自動編成（仮編成）の値とは異なる。
		expect(
			Math.abs(
				result.energyByPokemon[0]! -
					prorateEnergy(sceptile, helpParameter, hours),
			),
		).toBeGreaterThan(1);
		// 実編成のスキルエナジーは、上流 calculateBerryBurstStrength
		// に実編成チームを渡した1回分 × 発動回数と一致する。
		const stats = getMemberSkillStats(sceptile, realParameter, 0);
		const direct = calculateBerryBurstStrength(
			sceptile.iv,
			realParameter.berryBurstTeam,
			realParameter,
			getEventBonus("none", helpParameter.customEventBonus).berryBurst,
			6,
		);
		expect(stats.skillEnergy).toBeCloseTo(
			direct.total * stats.skillCount,
			6,
		);
		// 食材の個数・発動回数・おてつだい回数は仮編成と変わらない。
		const autoStats = getMemberSkillStats(sceptile, helpParameter, 0);
		expect(stats.skillCount).toBeCloseTo(autoStats.skillCount, 9);
		expect(stats.helpCount).toBeCloseTo(autoStats.helpCount, 9);
	});

	test("スキルコピーで違うレベルでコピーしたバーストも実編成で評価される", () => {
		const mime = new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Mr. Mime",
				level: 60,
				skillLevel: 2,
				ingredient: "AAA",
			}),
		);
		const sceptile = new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Sceptile",
				level: 60,
				skillLevel: 6,
				ingredient: "AAA",
			}),
		);
		const team = [mime, sceptile];
		const recipe = bulkUpCurry();
		const detailMaps = new Map(
			team.map((item) => [
				item.id,
				getDailyIngredientDetailMap(item, { parameter: helpParameter }),
			]),
		);
		const ingredientNames = recipe.ingredients.map(
			(ingredient) => ingredient.name,
		);
		const memberParameters = team.map((_, index) =>
			buildBerryBurstTeamParameter(helpParameter, team, index),
		);
		const withReal = calculateTeamSkillBonus({
			team,
			detailMaps,
			helpParameter,
			helpBonusCount: 0,
			ingredientNames,
			memberParameters,
		});
		const withAuto = calculateTeamSkillBonus({
			team,
			detailMaps,
			helpParameter,
			helpBonusCount: 0,
			ingredientNames,
		});
		// 期待値：コピー側の発動回数 × コピー先をコピー側の
		// レベル（2）で実編成評価した1回あたりのエナジー。
		const variant = new PokemonBoxItem(
			sceptile.iv.clone({ skillLevel: 2 }),
		);
		const variantStats = getMemberSkillStats(
			variant,
			memberParameters[1]!,
			0,
		);
		const mimeStats = getMemberSkillStats(mime, helpParameter, 0);
		const expected =
			mimeStats.skillCount *
			(variantStats.skillEnergy / variantStats.skillCount);
		expect(withReal.energyBonus).toBeCloseTo(expected, 6);
		// 実編成の単価が流れない（自動編成のままの）計算とは異なる。
		expect(
			Math.abs(withReal.energyBonus - withAuto.energyBonus),
		).toBeGreaterThan(1);
	});

	test("合計表ではその日の編成平均で評価し直される", () => {
		const team = burstTeam();
		const sceptile = team[0]!;
		const recipe = bulkUpCurry();
		const finalEnergy = getRecipeFinalEnergy(recipe, dishParameter);
		const vigor = calculateVigorMaintenanceResult({
			team,
			recipe,
			mealCount: 1,
			finalEnergy,
			helpParameter,
			crew: [
				new PokemonBoxItem(
					new PokemonIv({
						pokemonName: "Gardevoir",
						level: 60,
						skillLevel: 6,
						ingredient: "AAA",
					}),
				),
			],
		});
		const pot = calculatePotCrewResult({
			recipe,
			mealCount: 1,
			baseCapacity: 81,
			isGoodCampTicketSet: false,
			crew: [makeItem("Magnezone"), makeItem("Magneton")],
			helpParameter,
		});
		const chance = calculateChanceCrewResult({
			finalEnergy,
			crew: [
				new PokemonBoxItem(
					new PokemonIv({
						pokemonName: "Dedenne",
						level: 60,
						skillLevel: 6,
						ingredient: "AAA",
					}),
				),
			],
			targetActivations: 3,
			helpParameter,
		});
		const filler = calculateFillerCrewResult({
			remainingDays: 1,
			crew: [makeItem("Raichu")],
			helpParameter,
			mode: "draw",
		});
		const tables = calculateCombinedTables({
			team,
			finalEnergy,
			mealCount: 1,
			recipeIngredients: recipe.ingredients,
			greatSuccessExpectedEnergy: finalEnergy * 1.1,
			helpParameter,
			vigor,
			pot,
			chance,
			fillers: {
				maintain95: filler,
				maintain61: filler,
				noRecovery: filler,
			},
		});
		const table = tables[0]!;
		const row = table.rows.find((entry) => entry.item === sceptile)!;
		const base = vigor.maintain95.main.skillEnergyByPokemon[0]!;
		expect(base).toBeGreaterThan(0);
		// 期待倍率：本人を除くその日の全稼働ポケモンの
		// きのみ1個単価を、95維持の割り当て時間で重み付け
		// 平均し、仲間分の単価だけを差し替える。
		const breakdown = getBerryBurstBreakdown(sceptile, helpParameter)!;
		const pool = [
			...team.map((item, index) => ({
				item,
				hours:
					(vigor.maintain95.main.workDaysByPokemon[index] ?? 0) *
					24,
			})),
			...pot.members.map((member) => ({
				item: member.item,
				hours: member.hours,
			})),
			...chance.members.map((member) => ({
				item: member.item,
				hours: member.hours,
			})),
			...vigor.maintain95.crew.map((member) => ({
				item: member.item,
				hours: member.hours,
			})),
			...filler.members.map((member) => ({
				item: member.item,
				hours: member.hours,
			})),
		];
		let weighted = 0;
		let totalHours = 0;
		for (const entry of pool) {
			if (entry.item === sceptile || entry.hours <= 0) {
				continue;
			}
			weighted += getBerryUnitPrice(entry.item, helpParameter) * entry.hours;
			totalHours += entry.hours;
		}
		expect(totalHours).toBeGreaterThan(0);
		const scale =
			(breakdown.selfTotal +
				breakdown.othersCount * 4 * (weighted / totalHours)) /
			breakdown.total;
		expect(Math.abs(scale - 1)).toBeGreaterThan(0.01);
		expect(row.skillEnergy).toBeCloseTo(base * scale, 6);
		// バースト系でない行（すきま隊のライチュウ）は変わらない。
		const fillerRow = table.rows.find(
			(entry) => entry.role === "filler",
		)!;
		expect(fillerRow.skillEnergy).toBeCloseTo(
			filler.members[0]!.skillEnergy,
			9,
		);
	});

	test("合計表：所持者以外が稼働しない日は従来の自動編成の値のまま", () => {
		const sceptile = burstTeam()[0]!;
		const absol = makeItem("Absol");
		const team = [sceptile, absol];
		// たまごだけのレシピにすれば、アブソル（カカオ供給）は
		// LP割り当てが 0 になり、その日の稼働はジュカインだけ。
		const baseRecipe = bulkUpCurry();
		const recipe = {
			...baseRecipe,
			ingredients: [{ name: "egg" as IngredientName, count: 8 }],
		};
		const finalEnergy = getRecipeFinalEnergy(baseRecipe, dishParameter);
		const vigor = calculateVigorMaintenanceResult({
			team,
			recipe,
			mealCount: 1,
			finalEnergy,
			helpParameter,
			crew: [],
		});
		expect(
			vigor.maintain95.main.workDaysByPokemon[0],
		).toBeGreaterThan(0);
		expect(vigor.maintain95.main.workDaysByPokemon[1] ?? 0).toBe(0);
		const pot = calculatePotCrewResult({
			recipe: baseRecipe,
			mealCount: 1,
			baseCapacity: 81,
			isGoodCampTicketSet: false,
			crew: [],
			helpParameter,
		});
		const chance = calculateChanceCrewResult({
			finalEnergy,
			crew: [],
			targetActivations: 3,
			helpParameter,
		});
		const filler = calculateFillerCrewResult({
			remainingDays: 0,
			crew: [],
			helpParameter,
		});
		const tables = calculateCombinedTables({
			team,
			finalEnergy,
			mealCount: 1,
			recipeIngredients: recipe.ingredients,
			greatSuccessExpectedEnergy: finalEnergy * 1.1,
			helpParameter,
			vigor,
			pot,
			chance,
			fillers: {
				maintain95: filler,
				maintain61: filler,
				noRecovery: filler,
			},
		});
		const row = tables[0]!.rows.find((entry) => entry.item === sceptile)!;
		// フォールバック：編成平均に直さず、自動編成の値のまま。
		expect(row.skillEnergy).toBeCloseTo(
			vigor.maintain95.main.skillEnergyByPokemon[0]!,
			9,
		);
	});

	test("すきま隊の表示は編成平均で評価し直され、プールが本人だけなら従来のまま", () => {
		const sceptile = burstTeam()[0]!;
		const filler = calculateFillerCrewResult({
			remainingDays: 1,
			crew: [sceptile],
			helpParameter,
			mode: "draw",
		});
		const before = filler.members[0]!;
		expect(before.skillEnergy).toBeGreaterThan(0);
		const others = [makeItem("Venusaur"), makeItem("Golem")];
		const pool = [
			{ item: others[0]!, hours: 24 },
			{ item: others[1]!, hours: 12 },
			{ item: sceptile, hours: before.hours },
		];
		const adjusted = adjustFillerCrewBerryBurst({
			filler,
			pool,
			helpParameter,
		});
		const breakdown = getBerryBurstBreakdown(sceptile, helpParameter)!;
		const average =
			(getBerryUnitPrice(others[0]!, helpParameter) * 24 +
				getBerryUnitPrice(others[1]!, helpParameter) * 12) /
			36;
		const scale =
			(breakdown.selfTotal + breakdown.othersCount * 4 * average) /
			breakdown.total;
		expect(adjusted.members[0]!.skillEnergy).toBeCloseTo(
			before.skillEnergy * scale,
			6,
		);
		expect(adjusted.members[0]!.referenceEnergy).toBeCloseTo(
			before.referenceEnergy + before.skillEnergy * (scale - 1),
			6,
		);
		expect(adjusted.totalReferenceEnergy).toBeCloseTo(
			adjusted.members[0]!.referenceEnergy,
			6,
		);
		// フォールバック：プールが所持者だけなら同じ結果を返す。
		expect(
			adjustFillerCrewBerryBurst({
				filler,
				pool: [{ item: sceptile, hours: 24 }],
				helpParameter,
			}),
		).toBe(filler);
		// 「いつのまに育成」はスキルエナジーが無いため変わらない。
		const sneaky = calculateFillerCrewResult({
			remainingDays: 1,
			crew: [sceptile],
			helpParameter,
			mode: "sneaky",
		});
		expect(
			adjustFillerCrewBerryBurst({
				filler: sneaky,
				pool,
				helpParameter,
			}),
		).toBe(sneaky);
	});
});
