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
} from "./Pokeday";
import {
	applySurplusWorkCredit,
	calculateBoxRecipeResult,
	calculateChanceCrewResult,
	calculateCombinedTables,
	calculateFillerCrewResult,
	calculatePotVigorPair,
	calculateVigorMaintenanceResult,
	prepareAutoCrewCandidates,
	selectRecipeCrews,
	selectRecipeTeam,
} from "./box";
import {
	createHeavyEvaluator,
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

describe("重い自動編成（searchHeavyAuto）", () => {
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

	test("チャンス目標回数が合算効率に応じて動く", async () => {
		const items = NAMES.map((name) => makeItem(name));
		const byName = new Map(items.map((item) => [item.iv.pokemonName, item]));
		const pick = (names: string[]) => names.map((name) => byName.get(name)!);
		const context = makeContext(items);
		// 目標1回ではチャンス隊がすぐ抜けてしまう初期解から始める。
		const current: HeavyComposition = {
			main: pick(["Venusaur", "Bewear", "Toxicroak", "Absol"]),
			pot: pick(["Magnezone", "Magneton"]),
			chance: pick(["Dedenne"]),
			chanceTarget: 1,
			vigor: pick(["Gardevoir"]),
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
		});
		// maintain95Only の元気計算が通常計算の95維持と一致すること。
		const vigor95Only = calculateVigorMaintenanceResult({
			...vigorArgs,
			maintain95Only: true,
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
