import { describe, expect, test } from "vitest";
import {
	PokemonBoxItem,
	PokemonIv,
	createStrengthParameter,
} from "./upstream";
import {
	createPokedayHelpParameterWith,
	getDailyIngredientDetailMap,
	getRecipeFinalEnergy,
	type PokedayMemberScenarioData,
} from "./Pokeday";
import {
	applySurplusWorkCredit,
	calculateBoxRecipeResult,
	calculateChanceCrewResult,
	calculateCombinedTables,
	calculateFillerCrewResult,
	calculateNightChanceSources,
	calculateNightCrewResult,
	calculatePotVigorPair,
	calculateVigorMaintenanceResult,
	prepareAutoCrewCandidates,
	selectRecipeCrews,
	selectRecipeTeam,
} from "./box";
import {
	DEFAULT_HEAVY_AUTO_OPTIONS,
	HEAVY_AUTO_ANNEALING_BUDGET,
	HEAVY_AUTO_EFFICIENCY_FLOOR_DAYS,
	HEAVY_AUTO_OPTIONS_STORAGE_KEY,
	HEAVY_AUTO_WORK_DAYS_CAPS,
	compareHeavyEvaluations,
	createHeavyEvaluator,
	loadHeavyAutoOptions,
	normalizeHeavyAutoOptions,
	saveHeavyAutoOptions,
	heavyCompositionKey,
	searchHeavyAuto,
	type HeavyAutoContext,
	type HeavyComposition,
} from "./heavyAuto";
import { pokedayRecipeGroups } from "../data/pokedayRecipes";

function makeItem(name: string, level = 60, skillLevel = 6): PokemonBoxItem {
	return new PokemonBoxItem(
		new PokemonIv({ pokemonName: name, level, skillLevel, ingredient: "AAA" }),
	);
}

const recipe = pokedayRecipeGroups
	.flatMap((group) => group.recipes)
	.find((entry) => entry.name === "みつあつめチョコワッフル")!;
const parameter = createStrengthParameter({
	recipeLevel: 70,
	recipeBonus: recipe.recipeBonus,
	fieldBonus: 95,
	event: "none",
	isEnergyAlwaysFull: true,
	sleepScore: 100,
});
const helpParameter = createPokedayHelpParameterWith({
	helpBonusCount: 0,
	baseParameter: { event: "none", fieldBonus: 95 },
});
const NAMES = [
	"Venusaur",
	"Bewear",
	"Toxicroak",
	"Absol",
	"Magnezone",
	"Magneton",
	"Dedenne",
	"Gardevoir",
	"Minun",
	"Flareon",
	"Jolteon",
	"Clefairy",
	"Charizard",
	"Blastoise",
	"Gengar",
	"Dragonite",
	"Tyranitar",
	"Umbreon",
	"Comfey",
	"Shuckle",
	"Weavile",
	"Lucario",
	"Togedemaru",
	"Pikachu",
	"Raichu",
	"Golem",
	"Arcanine",
	"Empoleon",
	"Salamence",
	"Heracross",
];

function makeContext(items: PokemonBoxItem[]): HeavyAutoContext {
	return {
		items,
		recipe,
		teamRecipe: recipe,
		parameter,
		helpParameter,
		mealCount: 3,
		potCapacity: 81,
		isGoodCampTicketSet: false,
		detailMaps: new Map(
			items.map((item) => [
				item.id,
				getDailyIngredientDetailMap(item, { parameter: helpParameter }),
			]),
		),
		crewCandidates: prepareAutoCrewCandidates({
			items,
			helpParameter,
			dishParameter: parameter,
		}),
	};
}

function lightInitial(
	context: HeavyAutoContext,
	chanceTarget: number,
): HeavyComposition {
	const team = selectRecipeTeam(
		context.items,
		context.teamRecipe,
		context.detailMaps!,
		{ mealCount: 3, awakeHours: 15.5, asleepHours: 8.5 },
	);
	const mainResult = calculateBoxRecipeResult({
		items: context.items,
		recipe: context.teamRecipe,
		parameter,
		helpParameter,
		mealCount: 3,
		detailMaps: context.detailMaps,
		team,
	});
	const selection = selectRecipeCrews({
		candidates: context.crewCandidates!,
		team,
		recipe,
		teamRecipe: context.teamRecipe,
		finalEnergy: getRecipeFinalEnergy(recipe, parameter),
		mealCount: 3,
		helpParameter,
		mainResult,
		potCapacity: 81,
		isGoodCampTicketSet: false,
		chanceTargetActivations: chanceTarget,
	});
	return {
		main: team,
		pot: selection.potCrew,
		chance: selection.chanceCrew,
		chanceTarget,
		vigor: selection.vigorCrew,
		filler: selection.fillerCrew,
	};
}

describe("自動編成（480回試行・2400回試行）（searchHeavyAuto）", () => {
	test("初期解以上で、硬い制約（鍋・回復・食材）を満たす", async () => {
		const items = NAMES.map((name) => makeItem(name));
		const byName = new Map(items.map((item) => [item.iv.pokemonName, item]));
		const pick = (names: string[]) => names.map((name) => byName.get(name)!);
		const context = makeContext(items);
		const current: HeavyComposition = {
			main: pick(["Venusaur", "Bewear", "Toxicroak", "Absol"]),
			pot: pick(["Magnezone", "Magneton"]),
			chance: pick(["Dedenne"]),
			chanceTarget: 3,
			vigor: pick(["Gardevoir"]),
			filler: [],
		};
		const result = await searchHeavyAuto({
			context,
			initials: [current, lightInitial(context, 3)],
			yieldControl: () => Promise.resolve(),
		});
		expect(result.cancelled).toBe(false);
		expect(result.evaluations).toBeLessThanOrEqual(result.budget);
		expect(result.best.feasible).toBe(true);
		expect(result.best.potShortfall).toBe(0);
		expect(result.best.vigorShortfall).toBe(0);
		expect(result.best.ingredientsFeasible).toBe(true);
		expect(result.best.efficiency).not.toBeNull();
		expect(result.initialBest.efficiency).not.toBeNull();
		expect(result.best.efficiency!).toBeGreaterThanOrEqual(
			result.initialBest.efficiency!,
		);
		// 代表フィクスチャでは初期解よりはっきり改善する。
		expect(result.best.efficiency!).toBeGreaterThan(
			result.initialBest.efficiency! * 1.01,
		);
	}, 60000);

	test("決定的：同じ入力で同じ結果になる", async () => {
		const items = NAMES.map((name) => makeItem(name));
		const context = makeContext(items);
		const initials = [lightInitial(context, 3)];
		const run = () =>
			searchHeavyAuto({
				context: makeContext(items),
				initials,
				budget: 240,
				yieldControl: () => Promise.resolve(),
			});
		const first = await run();
		const second = await run();
		expect(heavyCompositionKey(second.best.composition)).toBe(
			heavyCompositionKey(first.best.composition),
		);
		expect(second.best.efficiency).toBe(first.best.efficiency);
		expect(second.evaluations).toBe(first.evaluations);
	}, 60000);

	test("2400回試行（焼きなまし）は480回試行を下回らない", async () => {
		const items = NAMES.map((name) => makeItem(name));
		const byName = new Map(items.map((item) => [item.iv.pokemonName, item]));
		const pick = (names: string[]) => names.map((name) => byName.get(name)!);
		const context = makeContext(items);
		const initials: HeavyComposition[] = [
			{
				main: pick(["Venusaur", "Bewear", "Toxicroak", "Absol"]),
				pot: pick(["Magnezone", "Magneton"]),
				chance: pick(["Dedenne"]),
				chanceTarget: 3,
				vigor: pick(["Gardevoir"]),
				filler: [],
			},
			lightInitial(context, 3),
		];
		const hill = await searchHeavyAuto({
			context: makeContext(items),
			initials,
			yieldControl: () => Promise.resolve(),
		});
		const anneal = await searchHeavyAuto({
			context: makeContext(items),
			initials,
			budget: HEAVY_AUTO_ANNEALING_BUDGET,
			annealing: true,
			yieldControl: () => Promise.resolve(),
		});
		expect(anneal.cancelled).toBe(false);
		expect(anneal.evaluations).toBeLessThanOrEqual(anneal.budget);
		expect(anneal.budget).toBe(2400);
		// 焼きなまし版は480回試行の山登りを内包するため、
		// その結果を下回ることはない。
		expect(anneal.best.feasible).toBe(true);
		expect(anneal.best.efficiency!).toBeGreaterThanOrEqual(
			hill.best.efficiency!,
		);
	}, 180000);

	test("2400回試行（焼きなまし）は決定的：同じ入力で同じ結果になる", async () => {
		const items = NAMES.map((name) => makeItem(name));
		const context = makeContext(items);
		const initials = [lightInitial(context, 3)];
		const run = () =>
			searchHeavyAuto({
				context: makeContext(items),
				initials,
				// 焼きなまし部分を短くして回す（固定シードの
				// 決定性は予算によらない）。
				budget: 720,
				annealing: true,
				yieldControl: () => Promise.resolve(),
			});
		const first = await run();
		const second = await run();
		expect(heavyCompositionKey(second.best.composition)).toBe(
			heavyCompositionKey(first.best.composition),
		);
		expect(second.best.efficiency).toBe(first.best.efficiency);
		expect(second.evaluations).toBe(first.evaluations);
	}, 120000);

	test("チャンス目標回数が合算効率に応じて動く", async () => {
		const items = NAMES.map((name) => makeItem(name));
		const byName = new Map(items.map((item) => [item.iv.pokemonName, item]));
		const pick = (names: string[]) => names.map((name) => byName.get(name)!);
		const context = makeContext(items);
		// 目標1回ではチャンス隊がすぐ抜けてしまう初期解から始める。
		// 回復は必要量をまかなえる2匹で固定し、探索が
		// チャンス目標の調整に集中できる状態にする。
		const current: HeavyComposition = {
			main: pick(["Venusaur", "Bewear", "Toxicroak", "Absol"]),
			pot: pick(["Magnezone", "Magneton"]),
			chance: pick(["Dedenne"]),
			chanceTarget: 1,
			vigor: pick(["Gardevoir", "Shuckle"]),
			filler: [],
		};
		const result = await searchHeavyAuto({
			context,
			initials: [current],
			budget: 320,
			yieldControl: () => Promise.resolve(),
		});
		expect(result.best.composition.chanceTarget).toBeGreaterThan(1);
		expect(result.best.efficiency!).toBeGreaterThan(
			result.initialBest.efficiency!,
		);
	}, 60000);

	test("中止すると途中までの最良を返し、初期解を下回らない", async () => {
		const items = NAMES.map((name) => makeItem(name));
		const context = makeContext(items);
		let progressCalls = 0;
		const result = await searchHeavyAuto({
			context,
			initials: [lightInitial(context, 3)],
			onProgress: () => {
				progressCalls += 1;
			},
			shouldCancel: () => progressCalls >= 2,
			yieldControl: () => Promise.resolve(),
		});
		expect(result.cancelled).toBe(true);
		expect(result.evaluations).toBeLessThan(result.budget);
		expect(result.best.efficiency!).toBeGreaterThanOrEqual(
			result.initialBest.efficiency!,
		);
	}, 60000);

	test("評価器の95維持表は表示計算（3シナリオ）の95維持と一致する", () => {
		const items = NAMES.map((name) => makeItem(name));
		const byName = new Map(items.map((item) => [item.iv.pokemonName, item]));
		const pick = (names: string[]) => names.map((name) => byName.get(name)!);
		const context = makeContext(items);
		const composition: HeavyComposition = {
			main: pick(["Venusaur", "Bewear", "Toxicroak", "Absol"]),
			pot: pick(["Magnezone", "Magneton"]),
			chance: pick(["Dedenne"]),
			chanceTarget: 3,
			vigor: pick(["Gardevoir"]),
			filler: pick(["Raichu"]),
		};
		const evaluated = createHeavyEvaluator(context).evaluate(composition);

		// 表示側と同じ手順を3シナリオで回した95維持と比較する。
		const finalEnergy = getRecipeFinalEnergy(recipe, parameter);
		const mainResult = calculateBoxRecipeResult({
			items,
			recipe,
			parameter,
			helpParameter,
			mealCount: 3,
			detailMaps: context.detailMaps,
			team: composition.main,
		});
		const vigorArgs = {
			team: composition.main,
			recipe,
			mealCount: 3 as const,
			finalEnergy,
			helpParameter,
			crew: composition.vigor,
		};
		const { potResult, vigorResult: vigorBase } = calculatePotVigorPair({
			pot: {
				recipe,
				mealCount: 3,
				baseCapacity: 81,
				isGoodCampTicketSet: false,
				crew: composition.pot,
				helpParameter,
				mainTeamCredit: mainResult.potExpansionCredit,
			},
			vigor: vigorArgs,
		});
		const chanceResult = calculateChanceCrewResult({
			finalEnergy,
			crew: composition.chance,
			targetActivations: composition.chanceTarget,
			helpParameter,
			mainTeamChance: mainResult.mainTeamChanceSources,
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
			fillerFace: {
				crew: composition.filler.map((item, slotIndex) => ({
					item,
					slotIndex,
					modeSelection: "auto" as const,
				})),
				usedDaysExcludingMainAndVigor:
					potResult.members.reduce((sum, m) => sum + m.hours, 0) / 24 +
					chanceResult.totalCrewHours / 24,
				dishParameter: parameter,
			},
		});
		// maintain95Only の元気計算が通常計算の95維持と一致すること。
		// pair の途中計算は鍋隊の顔ぶれまで数えるため、単独計算側にも
		// 同じ顔ぶれを渡す。
		const vigor95Only = calculateVigorMaintenanceResult({
			...vigorArgs,
			maintain95Only: true,
			otherFaceWorkDays: potResult.members.map((member) => ({
				item: member.item,
				days: member.hours / 24,
			})),
		});
		expect(vigor95Only.maintain95.main.totalDays).toBe(
			vigorBase.maintain95.main.totalDays,
		);
		expect(vigor95Only.maintain95.remainder).toBe(
			vigorBase.maintain95.remainder,
		);
		const usedDays =
			(vigorResult.maintain95.main.totalDays ?? 0) +
			potResult.members.reduce((sum, m) => sum + m.hours, 0) / 24 +
			chanceResult.totalCrewHours / 24 +
			vigorResult.maintain95.crew.reduce((sum, m) => sum + m.hours, 0) / 24;
		const fillerResult = calculateFillerCrewResult({
			remainingDays: Math.max(0, 5 - usedDays),
			crew: composition.filler.map((item, slotIndex) => ({
				item,
				slotIndex,
				modeSelection: "auto" as const,
			})),
			helpParameter,
			dishParameter: parameter,
		});
		const tables = calculateCombinedTables({
			team: composition.main,
			finalEnergy,
			mealCount: 3,
			recipeIngredients: recipe.ingredients,
			greatSuccessExpectedEnergy: finalEnergy * 3 * 1.1,
			helpParameter,
			dishParameter: parameter,
			vigor: vigorResult,
			pot: potResult,
			chance: chanceResult,
			fillers: {
				maintain95: fillerResult,
				maintain61: fillerResult,
				noRecovery: fillerResult,
			},
		});
		expect(evaluated.efficiency).toBeCloseTo(
			tables[0]!.combinedEfficiency!,
			9,
		);
		expect(evaluated.table.totalDays).toBeCloseTo(tables[0]!.totalDays!, 9);
	});

	test("回復隊が稼働し鍋隊マイナスのクレジットも効く編成で評価と表示が一致する", () => {
		const items = NAMES.map((name) => makeItem(name));
		const byName = new Map(items.map((item) => [item.iv.pokemonName, item]));
		const pick = (names: string[]) => names.map((name) => byName.get(name)!);
		// 本隊に回復出力が無く、必要回復量を本隊＋鍋隊マイナスの
		// クレジットで賄い切れず、回復隊が実際に稼働する編成。
		// 夜間隊あり・シナリオキャッシュ共有（UIと同じ使い方）でも
		// 評価経路（maintain95Only）と表示経路（3シナリオ）で
		// 回復隊の稼働がずれないことを固定する。
		const composition: HeavyComposition = {
			main: pick([
				"Charizard",
				"Blastoise",
				"Gengar",
				"Dragonite",
				"Tyranitar",
			]),
			pot: pick(["Minun", "Magnezone"]),
			chance: pick(["Dedenne"]),
			chanceTarget: 3,
			vigor: pick(["Gardevoir"]),
			filler: pick(["Raichu"]),
		};
		// 鍋拡張・料理チャンス・元気回復・サポートS・ほっぺすりすりの
		// 夜間効果をすべて含む固定夜間隊で、評価＝表示を固定する。
		const nightCrew = pick([
			"Dedenne",
			"Magnezone",
			"Gardevoir",
			"Arcanine",
			"Togedemaru",
		]);
		const sharedCache = new Map<string, PokedayMemberScenarioData>();
		const context: HeavyAutoContext = {
			...makeContext(items),
			nightCrew,
			vigorDataCache: sharedCache,
		};
		const evaluated = createHeavyEvaluator(context).evaluate(composition);

		// 表示側（現在の編成タブ）と同じ手順を3シナリオで回す。
		const finalEnergy = getRecipeFinalEnergy(recipe, parameter);
		const mainResult = calculateBoxRecipeResult({
			items,
			recipe,
			parameter,
			helpParameter,
			mealCount: 3,
			detailMaps: context.detailMaps,
			team: composition.main,
		});
		const vigorArgs = {
			team: composition.main,
			recipe,
			mealCount: 3 as const,
			finalEnergy,
			helpParameter,
			crew: composition.vigor,
			dataCache: sharedCache,
		};
		const { potResult, vigorResult: vigorBase } = calculatePotVigorPair({
			pot: {
				recipe,
				mealCount: 3,
				baseCapacity: 81,
				isGoodCampTicketSet: false,
				crew: composition.pot,
				helpParameter,
				mainTeamCredit: mainResult.potExpansionCredit,
			},
			vigor: vigorArgs,
		});
		const chanceResult = calculateChanceCrewResult({
			finalEnergy,
			crew: composition.chance,
			targetActivations: composition.chanceTarget,
			helpParameter,
			mainTeamChance: mainResult.mainTeamChanceSources,
			potTeamChance: potResult.mysticalFireChanceSources,
			nightTeamChance: calculateNightChanceSources({
				crew: nightCrew,
				helpParameter,
			}),
		});
		const nightResult = calculateNightCrewResult({
			crew: nightCrew,
			helpParameter,
		});
		const vigorResult = applySurplusWorkCredit({
			vigor: vigorArgs,
			vigorResult: vigorBase,
			otherCrewSurplusMembers: [
				...potResult.members,
				...chanceResult.members,
				...nightResult.members,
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
				...nightResult.members.map((member) => ({
					item: member.item,
					days: member.hours / 24,
				})),
			],
			fillerFace: {
				crew: composition.filler.map((item, slotIndex) => ({
					item,
					slotIndex,
					modeSelection: "auto" as const,
				})),
				usedDaysExcludingMainAndVigor:
					potResult.members.reduce((sum, m) => sum + m.hours, 0) / 24 +
					chanceResult.totalCrewHours / 24 +
					nightResult.totalDays,
				dishParameter: parameter,
			},
		});
		// 前提の確認：必要回復量が残り、鍋隊マイナスのクレジットが
		// 効いたうえで回復隊が0より大きく24時間未満働く。
		expect(vigorResult.maintain95.requiredRecovery).toBeGreaterThan(0);
		expect(vigorResult.potCrewRecoveryCredit).toBeGreaterThan(0);
		expect(vigorResult.maintain95.remainder).toBeGreaterThan(0);
		expect(vigorResult.maintain95.crewHours).not.toBeNull();
		expect(vigorResult.maintain95.crewHours!).toBeGreaterThan(0);
		expect(vigorResult.maintain95.crewHours!).toBeLessThan(24);
		const usedDays =
			(vigorResult.maintain95.main.totalDays ?? 0) +
			potResult.members.reduce((sum, m) => sum + m.hours, 0) / 24 +
			chanceResult.totalCrewHours / 24 +
			vigorResult.maintain95.crew.reduce((sum, m) => sum + m.hours, 0) /
				24 +
			nightResult.totalDays;
		const fillerResult = calculateFillerCrewResult({
			remainingDays: Math.max(0, 5 - usedDays),
			crew: composition.filler.map((item, slotIndex) => ({
				item,
				slotIndex,
				modeSelection: "auto" as const,
			})),
			helpParameter,
			dishParameter: parameter,
		});
		const tables = calculateCombinedTables({
			team: composition.main,
			finalEnergy,
			mealCount: 3,
			recipeIngredients: recipe.ingredients,
			greatSuccessExpectedEnergy: finalEnergy * 3 * 1.1,
			helpParameter,
			dishParameter: parameter,
			vigor: vigorResult,
			pot: potResult,
			chance: chanceResult,
			night: nightResult,
			fillers: {
				maintain95: fillerResult,
				maintain61: fillerResult,
				noRecovery: fillerResult,
			},
		});
		const vigorDaysOf = (table: typeof evaluated.table) =>
			table.rows.filter((row) => row.role === "vigor").map((row) => row.days);
		expect(vigorDaysOf(evaluated.table)).toEqual(vigorDaysOf(tables[0]!));
		expect(vigorDaysOf(evaluated.table)[0]).toBeCloseTo(
			vigorResult.maintain95.crewHours! / 24,
			9,
		);
		expect(chanceResult.nightChanceGain).toBeGreaterThan(0);
		expect(
			evaluated.table.rows
				.filter((row) => row.role === "night")
				.reduce((sum, row) => sum + row.nightSkillWorkCreditDays, 0),
		).toBeGreaterThan(0);
		expect(evaluated.efficiency).toBeCloseTo(
			tables[0]!.combinedEfficiency!,
			9,
		);
		expect(evaluated.table.totalDays).toBeCloseTo(tables[0]!.totalDays!, 9);
	});

	test("対象外メンバーは編成から落として表示と合計表を一致させる", () => {
		const items = NAMES.map((name) => makeItem(name));
		const byName = new Map(items.map((item) => [item.iv.pokemonName, item]));
		const pick = (names: string[]) => names.map((name) => byName.get(name)!);
		// 保存済み枠に対象外スキル持ちが残っている初期解。
		// 各隊の計算は対象外を除外するので、編成表示にも
		// 残さない（手動ピッカーでも選べないため）。
		const evaluated = createHeavyEvaluator(makeContext(items)).evaluate({
			main: pick(["Venusaur", "Bewear", "Toxicroak", "Absol"]),
			pot: pick(["Venusaur", "Minun"]),
			chance: pick(["Venusaur", "Dedenne"]),
			chanceTarget: 3,
			vigor: pick(["Clefairy", "Gardevoir"]),
			filler: [],
		});
		const namesOf = (crew: PokemonBoxItem[]) =>
			crew.map((item) => item.iv.pokemonName);
		expect(namesOf(evaluated.composition.pot)).toEqual(["Minun"]);
		expect(namesOf(evaluated.composition.chance)).toEqual(["Dedenne"]);
		expect(namesOf(evaluated.composition.vigor)).toEqual(["Gardevoir"]);
		expect(
			evaluated.table.rows
				.filter((row) => row.role === "vigor")
				.map((row) => row.item.iv.pokemonName),
		).toEqual(["Gardevoir"]);
	});
});

describe("軽い自動編成のすきま隊選定（マイナス稼働の反映）", () => {
	test("他隊あまりで浮いた余り時間ですきま隊が選ばれる", () => {
		const items = NAMES.map((name) => makeItem(name));
		const byName = new Map(items.map((item) => [item.iv.pokemonName, item]));
		const team = ["Venusaur", "Bewear", "Toxicroak", "Absol"].map(
			(name) => byName.get(name)!,
		);
		// 必要量を1.5倍にしたレシピ：マイナス稼働クレジット前は
		// 使用日数が5人日を超えて余り時間が無いが、クレジット後は
		// 余り時間が生まれる境界ケース。
		const teamRecipe = {
			...recipe,
			ingredients: recipe.ingredients.map((ingredient) => ({
				...ingredient,
				count: Math.round(ingredient.count * 1.5),
			})),
		};
		const detailMaps = new Map(
			items.map((item) => [
				item.id,
				getDailyIngredientDetailMap(item, { parameter: helpParameter }),
			]),
		);
		const mainResult = calculateBoxRecipeResult({
			items,
			recipe: teamRecipe,
			parameter,
			helpParameter,
			mealCount: 1,
			detailMaps,
			team,
		});
		const selection = selectRecipeCrews({
			candidates: prepareAutoCrewCandidates({
				items,
				helpParameter,
				dishParameter: parameter,
			}),
			team,
			recipe,
			teamRecipe,
			finalEnergy: getRecipeFinalEnergy(recipe, parameter),
			mealCount: 1,
			helpParameter,
			mainResult,
			potCapacity: 20,
			isGoodCampTicketSet: false,
			chanceTargetActivations: 10,
		});
		// クレジット前の余り時間が無いことを確認する。
		const vigorArgs = {
			team,
			recipe: teamRecipe,
			mealCount: 1 as const,
			finalEnergy: getRecipeFinalEnergy(recipe, parameter),
			helpParameter,
			crew: selection.vigorCrew,
			maintain95Only: true,
		};
		const { potResult, vigorResult: vigorBase } = calculatePotVigorPair({
			pot: {
				recipe,
				mealCount: 1,
				baseCapacity: 20,
				isGoodCampTicketSet: false,
				crew: selection.potCrew,
				helpParameter,
				mainTeamCredit: mainResult.potExpansionCredit,
			},
			vigor: vigorArgs,
		});
		const chanceResult = calculateChanceCrewResult({
			finalEnergy: getRecipeFinalEnergy(recipe, parameter),
			crew: selection.chanceCrew,
			targetActivations: 10,
			helpParameter,
			mainTeamChance: mainResult.mainTeamChanceSources,
			potTeamChance: potResult.mysticalFireChanceSources,
		});
		const credited = applySurplusWorkCredit({
			vigor: vigorArgs,
			vigorResult: vigorBase,
			otherCrewSurplusMembers: [
				...potResult.members,
				...chanceResult.members,
			],
		});
		const crewDays =
			potResult.members.reduce((sum, m) => sum + m.hours, 0) / 24 +
			chanceResult.totalCrewHours / 24 +
			credited.maintain95.crew.reduce((sum, m) => sum + m.hours, 0) / 24;
		const leftoverBeforeCredit =
			5 - ((vigorBase.maintain95.main.totalDays ?? 99) + crewDays);
		const leftoverAfterCredit =
			5 - ((credited.maintain95.main.totalDays ?? 99) + crewDays);
		expect(leftoverBeforeCredit).toBeLessThanOrEqual(0);
		expect(leftoverAfterCredit).toBeGreaterThan(0);
		// 浮いた分で生まれた余り時間にすきま隊が入る。
		expect(selection.fillerCrew.length).toBeGreaterThan(0);
	});

	test("夜間編成は探索の変数にならず、枠消費と生産が評価に含まれる", () => {
		const items = NAMES.map((name) => makeItem(name));
		const byName = new Map(items.map((item) => [item.iv.pokemonName, item]));
		const pick = (names: string[]) => names.map((name) => byName.get(name)!);
		const composition: HeavyComposition = {
			main: pick(["Venusaur", "Bewear", "Toxicroak", "Absol"]),
			pot: pick(["Magnezone", "Magneton"]),
			chance: pick(["Dedenne"]),
			chanceTarget: 3,
			vigor: pick(["Gardevoir"]),
			filler: pick(["Raichu"]),
		};
		const base = createHeavyEvaluator(makeContext(items)).evaluate(
			composition,
		);
		const nightCrew = pick(["Clefairy", "Comfey", "Umbreon"]);
		const withNight = createHeavyEvaluator({
			...makeContext(items),
			nightCrew,
		}).evaluate(composition);
		// 夜間隊の行が3行入り、合計日数に8.5時間×3ぶんが乗る
		// （マイナス稼働で本隊が縮む分だけ差は小さくなる）。
		const nightRows = withNight.table.rows.filter(
			(row) => row.role === "night",
		);
		expect(nightRows).toHaveLength(3);
		for (const row of nightRows) {
			expect(row.days).toBeCloseTo(8.5 / 24, 9);
		}
		expect(base.table.rows.some((row) => row.role === "night")).toBe(
			false,
		);
		expect(withNight.table.totalDays).not.toBe(base.table.totalDays);
		expect(withNight.efficiency).not.toBe(base.efficiency);
		// 夜間編成は編成キーに現れない（探索対象ではない）。
		expect(heavyCompositionKey(composition)).not.toContain("Clefairy");
	});
});

describe("自動編成のオプション（稼働上限・食材の備蓄）", () => {
	const fixtureComposition = (items: PokemonBoxItem[]): HeavyComposition => {
		const byName = new Map(items.map((item) => [item.iv.pokemonName, item]));
		const pick = (names: string[]) => names.map((name) => byName.get(name)!);
		return {
			main: pick(["Venusaur", "Bewear", "Toxicroak", "Absol"]),
			pot: pick(["Magnezone", "Magneton"]),
			chance: pick(["Dedenne"]),
			chanceTarget: 3,
			vigor: pick(["Gardevoir"]),
			filler: pick(["Raichu"]),
		};
	};

	test("既定（上限なし・スイッチ通り）は従来と完全一致", () => {
		const items = NAMES.map((name) => makeItem(name));
		const composition = fixtureComposition(items);
		const base = createHeavyEvaluator(makeContext(items)).evaluate(
			composition,
		);
		const explicit = createHeavyEvaluator({
			...makeContext(items),
			options: { ...DEFAULT_HEAVY_AUTO_OPTIONS },
		}).evaluate(composition);
		expect(explicit.efficiency).toBe(base.efficiency);
		expect(explicit.table.totalDays).toBe(base.table.totalDays);
		expect(explicit.table.totalEnergy).toBe(base.table.totalEnergy);
		expect(heavyCompositionKey(explicit.composition)).toBe(
			heavyCompositionKey(base.composition),
		);
		expect(base.composition.stockpiledIngredients).toEqual([]);
	});

	test("稼働上限1.5日で本隊の割り当てが上限を超えない", async () => {
		const items = NAMES.map((name) => makeItem(name));
		const composition = fixtureComposition(items);
		// 必要量2倍の極端フィクスチャ：上限なしでは解けるが、
		// 上限1.5日では集め切れず不足扱いになる。
		const scaled = {
			...recipe,
			ingredients: recipe.ingredients.map((ingredient) => ({
				...ingredient,
				count: ingredient.count * 2,
			})),
		};
		const scaledContext = {
			...makeContext(items),
			recipe: scaled,
			teamRecipe: scaled,
		};
		const uncapped = createHeavyEvaluator(scaledContext).evaluate(
			composition,
		);
		expect(uncapped.ingredientsFeasible).toBe(true);
		expect(
			Math.max(
				...uncapped.table.rows
					.filter((row) => row.role === "main")
					.map((row) => row.days ?? 0),
			),
		).toBeGreaterThan(1.5);
		const capped = createHeavyEvaluator({
			...scaledContext,
			options: { workDaysCap: 1.5, stockpileCount: null },
		}).evaluate(composition);
		expect(capped.ingredientsFeasible).toBe(false);
		expect(capped.efficiency).toBeNull();
		// 探索でも上限を超える割り当ては出ない。
		const result = await searchHeavyAuto({
			context: {
				...makeContext(items),
				options: { workDaysCap: 1.5, stockpileCount: null },
			},
			initials: [composition],
			yieldControl: () => Promise.resolve(),
		});
		expect(result.options).toEqual({
			workDaysCap: 1.5,
			stockpileCount: null,
		});
		for (const row of result.best.table.rows.filter(
			(entry) => entry.role === "main",
		)) {
			expect(row.days ?? 0).toBeLessThanOrEqual(1.5 + 1e-9);
		}
	}, 60000);

	test("稼働上限1日が選べて、集め切れない候補は不足扱いになる", () => {
		expect(HEAVY_AUTO_WORK_DAYS_CAPS).toEqual([null, 1, 1.5, 2]);
		expect(
			normalizeHeavyAutoOptions({ workDaysCap: 1, stockpileCount: null }),
		).toEqual({ workDaysCap: 1, stockpileCount: null });
		const items = NAMES.map((name) => makeItem(name));
		const composition = fixtureComposition(items);
		// 上限なしでは集め切れる編成でも、本隊4匹全員1日では
		// 3食分の食材に届かず、不足扱い（効率なし）になる。
		const uncapped = createHeavyEvaluator(makeContext(items)).evaluate(
			composition,
		);
		expect(uncapped.ingredientsFeasible).toBe(true);
		const capped = createHeavyEvaluator({
			...makeContext(items),
			options: { workDaysCap: 1, stockpileCount: null },
		}).evaluate(composition);
		expect(capped.ingredientsFeasible).toBe(false);
		expect(capped.efficiency).toBeNull();
		expect(capped.feasible).toBe(false);
		// 辞書式比較でも、集め切れる候補が上に来る。
		expect(compareHeavyEvaluations(uncapped, capped)).toBeGreaterThan(0);
	});

	test("合計5人日未満は分母5人日換算で、すきまを埋めた方が高く評価される", () => {
		const items = NAMES.map((name) => makeItem(name));
		const composition = fixtureComposition(items);
		// 1食なら合計は5人日に届かない。
		const context = { ...makeContext(items), mealCount: 1 as const };
		const evaluator = createHeavyEvaluator(context);
		const empty = evaluator.evaluate({ ...composition, filler: [] });
		const filled = evaluator.evaluate(composition);
		expect(empty.table.totalDays!).toBeLessThan(
			HEAVY_AUTO_EFFICIENCY_FLOOR_DAYS,
		);
		expect(filled.table.totalDays!).toBeLessThan(
			HEAVY_AUTO_EFFICIENCY_FLOOR_DAYS,
		);
		// どちらも分母は5人日に切り上げられ、表示側の表の
		// 総合効率と評価値が一致する。
		for (const evaluation of [empty, filled]) {
			expect(evaluation.table.combinedEfficiencyFlooredToFiveDays).toBe(
				true,
			);
			expect(evaluation.efficiency).toBe(
				evaluation.table.totalEnergy /
					HEAVY_AUTO_EFFICIENCY_FLOOR_DAYS,
			);
			expect(evaluation.table.combinedEfficiency).toBe(
				evaluation.efficiency,
			);
		}
		// すきまを埋めれば分子が増える分だけ効率が上がり、
		// 空の候補が高く評価されることはない。
		expect(filled.table.totalEnergy).toBeGreaterThan(
			empty.table.totalEnergy,
		);
		expect(filled.efficiency!).toBeGreaterThan(empty.efficiency!);
		expect(compareHeavyEvaluations(filled, empty)).toBeGreaterThan(0);
	});

	test("合計5人日以上では分母フロアは効かず従来と一致", () => {
		const items = NAMES.map((name) => makeItem(name));
		const composition = fixtureComposition(items);
		const evaluated = createHeavyEvaluator(makeContext(items)).evaluate(
			composition,
		);
		expect(evaluated.table.totalDays!).toBeGreaterThanOrEqual(
			HEAVY_AUTO_EFFICIENCY_FLOOR_DAYS,
		);
		expect(
			evaluated.table.combinedEfficiencyFlooredToFiveDays,
		).toBeUndefined();
		expect(evaluated.efficiency).toBe(
			evaluated.table.totalEnergy / evaluated.table.totalDays!,
		);
		expect(evaluated.table.combinedEfficiency).toBe(evaluated.efficiency);
	});

	test("備蓄1種類は最も重いハチミツが選ばれて合算効率が上がる", async () => {
		const items = NAMES.map((name) => makeItem(name));
		const byName = new Map(items.map((item) => [item.iv.pokemonName, item]));
		// 回復は必要量をまかなえる2匹から始め、備蓄の
		// 選択そのものを見比べられる状態にする。
		const composition: HeavyComposition = {
			...fixtureComposition(items),
			vigor: [byName.get("Gardevoir")!, byName.get("Comfey")!],
		};
		const base = await searchHeavyAuto({
			context: makeContext(items),
			initials: [composition],
			yieldControl: () => Promise.resolve(),
		});
		const stocked = await searchHeavyAuto({
			context: {
				...makeContext(items),
				options: { workDaysCap: null, stockpileCount: 1 },
			},
			initials: [composition],
			yieldControl: () => Promise.resolve(),
		});
		expect(stocked.options).toEqual({
			workDaysCap: null,
			stockpileCount: 1,
		});
		expect(stocked.best.composition.stockpiledIngredients).toEqual([
			"honey",
		]);
		expect(stocked.best.efficiency!).toBeGreaterThan(base.best.efficiency!);
	}, 60000);

	test("備蓄は全食材から合計○種類（手動スイッチは数えない）", () => {
		const items = NAMES.map((name) => makeItem(name));
		const composition = fixtureComposition(items);
		// 手動でハチミツを持ち越し（スイッチOFF）にした状態。
		const teamRecipeNoHoney = {
			...recipe,
			ingredients: recipe.ingredients.filter(
				(ingredient) => ingredient.name !== "honey",
			),
		};
		const switchMode = createHeavyEvaluator({
			...makeContext(items),
			teamRecipe: teamRecipeNoHoney,
		}).evaluate(composition);
		// 備蓄1種類でハチミツを選ぶとスイッチ通りと一致する。
		const stockHoney = createHeavyEvaluator({
			...makeContext(items),
			teamRecipe: teamRecipeNoHoney,
			options: { workDaysCap: null, stockpileCount: 1 },
		}).evaluate({ ...composition, stockpiledIngredients: ["honey"] });
		expect(stockHoney.efficiency).toBe(switchMode.efficiency);
		// 備蓄1種類でとうもろこしを選ぶと、ハチミツは集める
		// 対象に戻る（合計1種類だけが集めなくてよい）。
		const stockCorn = createHeavyEvaluator({
			...makeContext(items),
			teamRecipe: teamRecipeNoHoney,
			options: { workDaysCap: null, stockpileCount: 1 },
		}).evaluate({ ...composition, stockpiledIngredients: ["corn"] });
		const stockCornFull = createHeavyEvaluator({
			...makeContext(items),
			options: { workDaysCap: null, stockpileCount: 1 },
		}).evaluate({ ...composition, stockpiledIngredients: ["corn"] });
		expect(stockCorn.efficiency).toBe(stockCornFull.efficiency);
		expect(stockCorn.efficiency!).toBeLessThan(switchMode.efficiency!);
		// 0種類は全食材を集める前提（手動OFFも戻る）。
		const stockZero = createHeavyEvaluator({
			...makeContext(items),
			teamRecipe: teamRecipeNoHoney,
			options: { workDaysCap: null, stockpileCount: 0 },
		}).evaluate(composition);
		const full = createHeavyEvaluator(makeContext(items)).evaluate(
			composition,
		);
		expect(stockZero.efficiency).toBe(full.efficiency);
	});

	test("全種類備蓄でも合算効率が出て本隊は0日", () => {
		const items = NAMES.map((name) => makeItem(name));
		const composition = fixtureComposition(items);
		const evaluated = createHeavyEvaluator({
			...makeContext(items),
			options: { workDaysCap: null, stockpileCount: 4 },
		}).evaluate({
			...composition,
			stockpiledIngredients: ["honey", "corn", "oil", "cacao"],
		});
		expect(evaluated.efficiency).not.toBeNull();
		for (const row of evaluated.table.rows.filter(
			(entry) => entry.role === "main",
		)) {
			expect(row.days).toBe(0);
		}
		// 料理エナジーは消えずに配分される。
		const cookingTotal = evaluated.table.rows.reduce(
			(sum, row) => sum + row.cookingEnergy,
			0,
		);
		expect(cookingTotal).toBeGreaterThan(0);
	});

	test("オプションつき探索も決定的", async () => {
		const items = NAMES.map((name) => makeItem(name));
		const composition = fixtureComposition(items);
		const run = () =>
			searchHeavyAuto({
				context: {
					...makeContext(items),
					options: { workDaysCap: 2, stockpileCount: 2 },
				},
				initials: [composition],
				budget: 240,
				yieldControl: () => Promise.resolve(),
			});
		const first = await run();
		const second = await run();
		expect(heavyCompositionKey(second.best.composition)).toBe(
			heavyCompositionKey(first.best.composition),
		);
		expect(second.best.efficiency).toBe(first.best.efficiency);
		expect(first.best.composition.stockpiledIngredients).toHaveLength(2);
	}, 60000);

	test("オプションの保存と正規化", () => {
		// calc のテスト環境は node のため localStorage を用意する。
		const store = new Map<string, string>();
		globalThis.localStorage = {
			getItem: (key: string) => store.get(key) ?? null,
			setItem: (key: string, value: string) => {
				store.set(key, value);
			},
			removeItem: (key: string) => {
				store.delete(key);
			},
			clear: () => store.clear(),
			key: () => null,
			length: 0,
		} as Storage;
		expect(loadHeavyAutoOptions()).toEqual(DEFAULT_HEAVY_AUTO_OPTIONS);
		saveHeavyAutoOptions({ workDaysCap: 1, stockpileCount: null });
		expect(loadHeavyAutoOptions()).toEqual({
			workDaysCap: 1,
			stockpileCount: null,
		});
		saveHeavyAutoOptions({ workDaysCap: 1.5, stockpileCount: 2 });
		expect(loadHeavyAutoOptions()).toEqual({
			workDaysCap: 1.5,
			stockpileCount: 2,
		});
		expect(
			JSON.parse(
				globalThis.localStorage.getItem(
					HEAVY_AUTO_OPTIONS_STORAGE_KEY,
				) ?? "{}",
			),
		).toEqual({ workDaysCap: 1.5, stockpileCount: 2 });
		saveHeavyAutoOptions({ workDaysCap: null, stockpileCount: null });
		expect(loadHeavyAutoOptions()).toEqual(DEFAULT_HEAVY_AUTO_OPTIONS);
		// 壊れた値は既定に寄せる。
		expect(
			normalizeHeavyAutoOptions({
				workDaysCap: 3 as never,
				stockpileCount: -1,
			}),
		).toEqual({ workDaysCap: null, stockpileCount: 0 });
		globalThis.localStorage.setItem(
			HEAVY_AUTO_OPTIONS_STORAGE_KEY,
			"not json",
		);
		expect(loadHeavyAutoOptions()).toEqual(DEFAULT_HEAVY_AUTO_OPTIONS);
	});
});
