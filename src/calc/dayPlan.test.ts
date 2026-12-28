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
	calculateBoxRecipeResult,
	calculateChanceCrewResult,
	calculateDayPlanResult,
	calculateVigorMaintenanceResult,
	prepareAutoCrewCandidates,
	selectRecipeCrews,
	selectRecipeTeam,
} from "./box";
import { createHeavyEvaluator } from "./heavyAuto";
import {
	DEFAULT_DAY_PLAN_AUTO_OPTIONS,
	createDayPlanEvaluator,
	dayPlanCompositionKey,
	loadDayPlanAutoOptions,
	normalizeDayPlanAutoOptions,
	normalizeDayPlanComposition,
	saveDayPlanAutoOptions,
	searchDayPlanAuto,
	type DayPlanAutoContext,
	type DayPlanComposition,
} from "./dayPlanAuto";
import { pokedayRecipeGroups } from "../data/pokedayRecipes";

function makeItem(name: string): PokemonBoxItem {
	return new PokemonBoxItem(
		new PokemonIv({
			pokemonName: name,
			level: 60,
			skillLevel: 6,
			ingredient: "AAA",
		}),
	);
}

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
const dessert = pokedayRecipeGroups.find(
	(group) => group.category === "dessert",
)!;
const recipe = dessert.recipes.find(
	(entry) => entry.name === "みつあつめチョコワッフル",
)!;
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

function makeFixture() {
	const items = NAMES.map(makeItem);
	const detailMaps = new Map(
		items.map((item) => [
			item.id,
			getDailyIngredientDetailMap(item, { parameter: helpParameter }),
		]),
	);
	const crewCandidates = prepareAutoCrewCandidates({
		items,
		helpParameter,
		dishParameter: parameter,
	});
	const team = selectRecipeTeam(items, recipe, detailMaps, {
		mealCount: 3,
		awakeHours: 15.5,
		asleepHours: 8.5,
	});
	const mainResult = calculateBoxRecipeResult({
		items,
		recipe,
		parameter,
		helpParameter,
		mealCount: 3,
		detailMaps,
		team,
	});
	const selection = selectRecipeCrews({
		candidates: crewCandidates,
		team,
		recipe,
		teamRecipe: recipe,
		finalEnergy: getRecipeFinalEnergy(recipe, parameter),
		mealCount: 3,
		helpParameter,
		mainResult,
		potCapacity: 81,
		isGoodCampTicketSet: false,
		chanceTargetActivations: 3,
	});
	const composition: DayPlanComposition = {
		recipes: [recipe, recipe, recipe],
		mains: [team, team, team],
		pot: selection.potCrew,
		chance: selection.chanceCrew,
		chanceTarget: 3,
		vigor: selection.vigorCrew,
		filler: selection.fillerCrew,
	};
	const context: DayPlanAutoContext = {
		items,
		categoryRecipes: dessert.recipes,
		teamRecipeOf: (entry) => entry,
		parameter,
		helpParameter,
		potCapacity: 81,
		isGoodCampTicketSet: false,
		detailMaps,
		crewCandidates,
	};
	return { items, detailMaps, crewCandidates, team, composition, context };
}

describe("3食1日自動編成（calculateDayPlanResult / searchDayPlanAuto）", () => {
	test("回復隊のマイナスは正規化で落ちる（鍋隊でのみ選択可）", () => {
		const { composition } = makeFixture();
		const minun = makeItem("Minun");
		const normalized = normalizeDayPlanComposition({
			...composition,
			pot: [minun],
			vigor: [minun],
		});
		expect(normalized.pot).toEqual([minun]);
		expect(normalized.vigor).toEqual([]);
	});

	test("あまり食材が次の食の必要量を減らす（在庫プール）", () => {
		const { team, detailMaps, composition } = makeFixture();
		// 他隊のあまり食材が在庫として朝食の必要量を減らす：
		// 連隊ありの朝の本隊日数は、連隊なしより小さい。
		const withCrews = calculateDayPlanResult({
			composition: {
				recipes: composition.recipes,
				teamRecipes: composition.recipes,
				mains: composition.mains,
				pot: composition.pot,
				chance: composition.chance,
				chanceTarget: composition.chanceTarget,
				vigor: composition.vigor,
				filler: composition.filler,
			},
			parameter,
			helpParameter,
			potCapacity: 81,
			isGoodCampTicketSet: false,
			detailMaps,
		});
		const withoutCrews = calculateDayPlanResult({
			composition: {
				recipes: [recipe, recipe, recipe],
				teamRecipes: [recipe, recipe, recipe],
				mains: [team, team, team],
				pot: [],
				chance: [],
				chanceTarget: 3,
				vigor: [],
				filler: [],
			},
			parameter,
			helpParameter,
			potCapacity: 81,
			isGoodCampTicketSet: false,
			detailMaps,
		});
		expect(withCrews.ingredientsFeasible).toBe(true);
		expect(withCrews.mainDaysByMeal[0]!).toBeLessThan(
			withoutCrews.mainDaysByMeal[0]!,
		);
		// 本隊のあまりも次の食へ回る：昼がミルクだけのレシピ（朝のレシピ外あまり）
		// なら、朝のあまりで昼の本隊日数は単独計算より小さい。
		const milkRecipe = {
			...recipe,
			ingredients: [{ name: "milk" as const, count: 20 }],
		};
		const carried = calculateDayPlanResult({
			composition: {
				recipes: [recipe, milkRecipe, recipe],
				teamRecipes: [recipe, milkRecipe, recipe],
				mains: [team, team, team],
				pot: [],
				chance: [],
				chanceTarget: 3,
				vigor: [],
				filler: [],
			},
			parameter,
			helpParameter,
			potCapacity: 81,
			isGoodCampTicketSet: false,
			detailMaps,
		});
		const standalone = calculateVigorMaintenanceResult({
			team,
			recipe: milkRecipe,
			mealCount: 1,
			finalEnergy: getRecipeFinalEnergy(recipe, parameter),
			helpParameter,
			crew: [],
			maintain95Only: true,
		});
		expect(carried.mainDaysByMeal[1]!).toBeLessThan(
			standalone.maintain95.main.totalDays!,
		);
		// 合計表の本隊行は食ごとに分かれる。
		const mainRows = withCrews.table.rows.filter(
			(row) => row.role === "main",
		);
		expect(mainRows).toHaveLength(team.length * 3);
		expect(new Set(mainRows.map((row) => row.mealIndex))).toEqual(
			new Set([0, 1, 2]),
		);
	});

	test("大成功の期待値が食ごとのエナジーで計算される", () => {
		const dedenne = makeItem("Dedenne");
		const varied = calculateChanceCrewResult({
			finalEnergy: 10000,
			mealFinalEnergies: [10000, 20000, 40000],
			crew: [dedenne],
			targetActivations: 5,
			helpParameter,
		});
		// 素の10%は3食合計エナジーの10%。
		expect(varied.expectedGainWithout).toBeCloseTo(7000, 6);
		expect(varied.expectedGainWithCrew).toBeGreaterThan(
			varied.expectedGainWithout,
		);
		// 同じ合計でも食ごとの配分が違えば期待値は変わる
		// （前の料理の大成功で蓄積がリセットされるため）。
		const uniform = calculateChanceCrewResult({
			finalEnergy: 70000 / 3,
			mealFinalEnergies: [70000 / 3, 70000 / 3, 70000 / 3],
			crew: [dedenne],
			targetActivations: 5,
			helpParameter,
		});
		expect(uniform.expectedGainWithout).toBeCloseTo(7000, 6);
		expect(Math.abs(varied.expectedGainWithCrew - uniform.expectedGainWithCrew)).toBeGreaterThan(1);
		// mealFinalEnergies 省略時は従来計算と一致する。
		const legacy = calculateChanceCrewResult({
			finalEnergy: 10000,
			crew: [dedenne],
			targetActivations: 5,
			helpParameter,
		});
		const explicit = calculateChanceCrewResult({
			finalEnergy: 10000,
			mealFinalEnergies: [10000, 10000, 10000],
			crew: [dedenne],
			targetActivations: 5,
			helpParameter,
		});
		expect(explicit.expectedGainWithCrew).toBeCloseTo(legacy.expectedGainWithCrew, 9);
		expect(explicit.expectedGainWithout).toBeCloseTo(
			legacy.expectedGainWithout,
			9,
		);
	});

	test("同じレシピ×3食・同じ本隊×3食では単一レシピ版に近い（差分は日中枠の振り替え等）", () => {
		const { items, detailMaps, crewCandidates, composition, context } =
			makeFixture();
		const single = createHeavyEvaluator({
			items,
			recipe,
			teamRecipe: recipe,
			parameter,
			helpParameter,
			mealCount: 3,
			potCapacity: 81,
			isGoodCampTicketSet: false,
			detailMaps,
			crewCandidates,
		}).evaluate({
			main: composition.mains[0],
			pot: composition.pot,
			chance: composition.chance,
			chanceTarget: composition.chanceTarget,
			vigor: composition.vigor,
			filler: composition.filler,
		});
		const day = createDayPlanEvaluator(context).evaluate(composition);
		expect(single.efficiency).not.toBeNull();
		expect(day.efficiency).not.toBeNull();
		// 完全一致しない主な理由：3食版には日中枠（77.5人時）の
		// 制約があり、超過分が夜間レートになること。在庫プールで
		// 他隊のあまりを本隊必要量から引く分は単一版のマイナス
		// 稼働と等価に近いが、帰属と丸めが違う。
		expect(day.result.daytimeConvertedHours).toBeGreaterThan(0);
		expect(day.efficiency!).toBeLessThan(single.efficiency!);
		expect(day.efficiency!).toBeGreaterThan(single.efficiency! * 0.85);
	});

	test("日中枠以下では振り替えなし、超えると夜間レートで日数が増える", () => {
		const { team, detailMaps, composition, context } = makeFixture();
		// 必要量が小さい（持ち越しでほぼ不要）場合は日中枠以下。
		const lightTeamRecipe = {
			...recipe,
			ingredients: recipe.ingredients.slice(0, 1).map((ingredient) => ({
				...ingredient,
				count: 1,
			})),
		};
		const light = calculateDayPlanResult({
			composition: {
				recipes: [recipe, recipe, recipe],
				teamRecipes: [lightTeamRecipe, lightTeamRecipe, lightTeamRecipe],
				mains: [team, team, team],
				pot: [],
				chance: [],
				chanceTarget: 3,
				vigor: [],
				filler: [],
			},
			parameter,
			helpParameter,
			potCapacity: 1000,
			isGoodCampTicketSet: false,
			detailMaps,
		});
		expect(light.daytimeConvertedHours).toBe(0);
		// 代表編成では日中枠を超え、振り替えが発生する。
		const day = createDayPlanEvaluator(context).evaluate(composition);
		expect(day.result.daytimeConvertedHours).toBeGreaterThan(0);
		expect(day.ingredientsFeasible).toBe(true);
	});

	test("評価と表示の一致（評価器の合計表＝直接計算）", () => {
		const { composition, context, detailMaps } = makeFixture();
		const evaluated = createDayPlanEvaluator(context).evaluate(composition);
		const direct = calculateDayPlanResult({
			composition: {
				recipes: composition.recipes,
				teamRecipes: composition.recipes,
				mains: composition.mains,
				pot: composition.pot,
				chance: composition.chance,
				chanceTarget: composition.chanceTarget,
				vigor: composition.vigor,
				filler: composition.filler,
			},
			parameter,
			helpParameter,
			potCapacity: 81,
			isGoodCampTicketSet: false,
			detailMaps,
		});
		expect(evaluated.table.totalDays).toBeCloseTo(
			direct.table.totalDays!,
			9,
		);
		expect(evaluated.table.totalEnergy).toBeCloseTo(
			direct.table.totalEnergy,
			6,
		);
		expect(evaluated.efficiency).toBeCloseTo(
			direct.table.combinedEfficiency!,
			6,
		);
	});

	test("すきま隊のチャンス・鍋・回復が効き、評価と表示が一致する", () => {
		const { team, context, detailMaps } = makeFixture();
		const smallRecipe = {
			...recipe,
			ingredients: [{ name: "honey" as const, count: 20 }],
		};
		const composition: DayPlanComposition = {
			recipes: [smallRecipe, smallRecipe, smallRecipe],
			mains: [team, team, team],
			pot: [makeItem("Magnezone")],
			chance: [makeItem("Dedenne")],
			chanceTarget: 1,
			vigor: [makeItem("Gardevoir")],
			filler: [makeItem("Dedenne"), makeItem("Minun")],
		};
		const direct = calculateDayPlanResult({
			composition: {
				recipes: composition.recipes,
				teamRecipes: composition.recipes,
				mains: composition.mains,
				pot: composition.pot,
				chance: composition.chance,
				chanceTarget: composition.chanceTarget,
				vigor: composition.vigor,
				filler: composition.filler,
			},
			parameter,
			helpParameter,
			potCapacity: 10,
			isGoodCampTicketSet: false,
			detailMaps,
		});
		expect(direct.table.fillerChanceGain).toBeGreaterThan(0);
		expect(direct.potResult.fillerCredit).toBeGreaterThan(0);
		expect(direct.vigor.fillerRecoveryOutput).toBeGreaterThan(0);
		const evaluated = createDayPlanEvaluator({
			...context,
			potCapacity: 10,
		}).evaluate(composition);
		expect(evaluated.table.totalEnergy).toBeCloseTo(
			direct.table.totalEnergy,
			6,
		);
		expect(evaluated.table.totalDays).toBeCloseTo(
			direct.table.totalDays!,
			9,
		);
		expect(evaluated.table.fillerChanceGain).toBeCloseTo(
			direct.table.fillerChanceGain,
			9,
		);
	});

	test("稼働上限が3食合計に効く（既定は1日）", () => {
		const { composition, context } = makeFixture();
		const noCap = createDayPlanEvaluator({
			...context,
			options: { workDaysCap: null },
		}).evaluate(composition);
		expect(noCap.workCapExcessHours).toBe(0);
		// オプション省略時は既定の1日が効く（単一版の上限なし
		// 既定とは別。明示した null のときだけ上限なし）。
		const byDefault = createDayPlanEvaluator(context).evaluate(
			composition,
		);
		expect(byDefault.workCapExcessHours).toBeGreaterThan(0);
		const cap1 = createDayPlanEvaluator({
			...context,
			options: { workDaysCap: 1 },
		}).evaluate(composition);
		// 同じ本隊×3食＋連隊兼任では、個体合計で上限1日を超える。
		expect(cap1.workCapExcessHours).toBeGreaterThan(0);
		expect(cap1.feasible).toBe(false);
		const cap2 = createDayPlanEvaluator({
			...context,
			options: { workDaysCap: 2 },
		}).evaluate(composition);
		expect(cap2.workCapExcessHours).toBeLessThan(
			cap1.workCapExcessHours,
		);
	});

	test("最終稼働0の本隊メンバーに鍋クレジット・チャンス増加分が付かない", () => {
		// 在庫相殺前は働く鍋スキル持ち（ジバコイル）・チャンス
		// 持ち（ヘラクロス）が、チャンス隊のあまり在庫で必要量が
		// 賄われて最終稼働0になる編成。見積もり時点の稼働で
		// クレジット・増加分が確定していた頃は、働いていない
		// メンバーに全量付いて探索がそれを拾っていた。
		const honeyRecipe = {
			...recipe,
			ingredients: [{ name: "ginger" as const, count: 1 }],
		};
		const chanceCrew = ["Heracross", "Dedenne"].map(makeItem);
		const evaluate = (
			team: ReturnType<typeof makeItem>[],
			withChanceCrew: boolean,
		) =>
			calculateDayPlanResult({
				composition: {
					recipes: [recipe, recipe, recipe],
					teamRecipes: [honeyRecipe, honeyRecipe, honeyRecipe],
					mains: [team, team, team],
					pot: [],
					chance: withChanceCrew ? chanceCrew : [],
					chanceTarget: 10,
					vigor: [],
					filler: [],
				},
				parameter,
				helpParameter,
				potCapacity: 81,
				isGoodCampTicketSet: false,
			});
		// チャンス持ち：しょうが在庫で本隊ヘラクロスの稼働が0になり、
		// チャンス増加分も0になる。
		const chanceTeam = [
			"Venusaur",
			"Bewear",
			"Toxicroak",
			"Absol",
			"Heracross",
		].map(makeItem);
		const chanceBefore = evaluate(chanceTeam, false);
		const heracrossBefore = chanceBefore.table.rows.filter(
			(row) =>
				row.role === "main" && row.item.iv.pokemonName === "Heracross",
		);
		expect(
			heracrossBefore.some((row) => (row.days ?? 0) > 0),
		).toBe(true);
		expect(chanceBefore.chanceResult.mainChanceGain).toBeGreaterThan(0);
		const chanceAfter = evaluate(chanceTeam, true);
		const heracrossAfter = chanceAfter.table.rows.filter(
			(row) =>
				row.role === "main" && row.item.iv.pokemonName === "Heracross",
		);
		expect(heracrossAfter).toHaveLength(3);
		for (const row of heracrossAfter) {
			expect(row.days).toBe(0);
			expect(row.skillEnergy).toBe(0);
		}
		expect(chanceAfter.chanceResult.mainChanceGain).toBe(0);
		expect(chanceAfter.chanceResult.mainTeamActivations).toBe(0);
		// 鍋スキル持ち：同じく最終稼働0なら鍋クレジットは0で、
		// 鍋隊の必要量はまるごと残る。
		const oilRecipe = {
			...recipe,
			ingredients: [{ name: "oil" as const, count: 20 }],
		};
		const potTeam = [
			"Venusaur",
			"Bewear",
			"Toxicroak",
			"Absol",
			"Magnezone",
		].map(makeItem);
		const potResult = calculateDayPlanResult({
			composition: {
				recipes: [recipe, recipe, recipe],
				teamRecipes: [oilRecipe, oilRecipe, oilRecipe],
				mains: [potTeam, potTeam, potTeam],
				pot: [],
				chance: chanceCrew,
				chanceTarget: 10,
				vigor: [],
				filler: [],
			},
			parameter,
			helpParameter,
			potCapacity: 81,
			isGoodCampTicketSet: false,
		});
		const magnezoneRows = potResult.table.rows.filter(
			(row) =>
				row.role === "main" && row.item.iv.pokemonName === "Magnezone",
		);
		expect(magnezoneRows).toHaveLength(3);
		for (const row of magnezoneRows) {
			expect(row.days).toBe(0);
		}
		expect(potResult.potResult.mainTeamCredit).toBe(0);
		expect(potResult.potResult.remainingShortfall).toBe(
			potResult.potResult.dayRequirement,
		);
	});

	test("最終稼働0の回復隊の在庫は0（回復隊なしと数字が一致する）", () => {
		// 本隊ブラッキーの回復出力と、チャンス隊・すきま隊の
		// 顔ぶれ無料分で必要回復量が賄え、回復隊（ニンフィア）は
		// 最終稼働0になる編成。見積もり時点では回復隊が働いて
		// ミルク在庫を出していたため、その在庫が残ると本隊日数が
		// 不当に減っていた。
		const milkRecipe = {
			...recipe,
			ingredients: [{ name: "milk" as const, count: 20 }],
		};
		const team = [
			"Venusaur",
			"Bewear",
			"Toxicroak",
			"Absol",
			"Umbreon",
		].map(makeItem);
		const evaluate = (vigor: ReturnType<typeof makeItem>[]) =>
			calculateDayPlanResult({
				composition: {
					recipes: [recipe, recipe, recipe],
					teamRecipes: [milkRecipe, milkRecipe, milkRecipe],
					mains: [team, team, team],
					pot: [],
					chance: ["Dedenne", "Heracross"].map(makeItem),
					chanceTarget: 10,
					vigor,
					filler: ["Raichu", "Arcanine"].map(makeItem),
				},
				parameter,
				helpParameter,
				potCapacity: 1000,
				isGoodCampTicketSet: false,
			});
		const withVigor = evaluate([makeItem("Sylveon")]);
		expect(withVigor.vigor.crew).toHaveLength(1);
		expect(withVigor.vigor.crew[0]!.hours).toBe(0);
		expect(withVigor.vigor.crew[0]!.ingredients).toEqual([]);
		const withoutVigor = evaluate([]);
		expect(withVigor.mainDaysByMeal).toEqual(
			withoutVigor.mainDaysByMeal,
		);
		expect(withVigor.table.combinedEfficiency).toBeCloseTo(
			withoutVigor.table.combinedEfficiency!,
			9,
		);
		expect(withVigor.stockLeftover).toEqual(
			withoutVigor.stockLeftover,
		);
	});

	test("日中枠振り替えスケールがスキル（メンバ依存）と回復出力に効く", () => {
		// スケール0.5を全員に掛けると、スキル（メンバ依存）の
		// ボーナスエナジーは発生源の発動回数と受け手単価の両方に
		// 効いて大きく減り、本隊回復出力は発動回数分だけ減る。
		const team = [
			"Arcanine",
			"Venusaur",
			"Bewear",
			"Toxicroak",
			"Gardevoir",
		].map(makeItem);
		// ウインディ（おてつだいサポートS）が割り当てられるよう、
		// ハーブだけのレシピにする。
		const herbRecipe = {
			...recipe,
			ingredients: [{ name: "herb" as const, count: 30 }],
		};
		const base = calculateVigorMaintenanceResult({
			team,
			recipe: herbRecipe,
			mealCount: 3,
			finalEnergy: getRecipeFinalEnergy(recipe, parameter),
			helpParameter,
			crew: [],
			maintain95Only: true,
		});
		const halfScales = {
			supply: team.map(
				() =>
					new Map(
						herbRecipe.ingredients.map((ingredient) => [
							ingredient.name,
							0.5,
						]),
					),
			),
			berry: team.map(() => 0.5),
			skill: team.map(() => 0.5),
			activations: team.map(() => 0.5),
		};
		const scaled = calculateVigorMaintenanceResult({
			team,
			recipe: herbRecipe,
			mealCount: 3,
			finalEnergy: getRecipeFinalEnergy(recipe, parameter),
			helpParameter,
			crew: [],
			maintain95Only: true,
			mainProductionScales: halfScales,
		});
		expect(base.maintain95.main.teamSkillBonusEnergy).toBeGreaterThan(0);
		expect(scaled.maintain95.main.teamSkillBonusEnergy).toBeLessThan(
			base.maintain95.main.teamSkillBonusEnergy * 0.5,
		);
		// サーナイトはハーブ集めで割り当て0日のため按分後の
		// 回復出力は0。スケールの効果は按分前の量で見る。
		expect(base.members[4]?.recoveryOutputPerDay).toBeGreaterThan(0);
		expect(scaled.members[4]?.recoveryOutputPerDay).toBeCloseTo(
			(base.members[4]?.recoveryOutputPerDay ?? 0) * 0.5,
			6,
		);
		expect(base.memberRecoveryOutput).toBe(0);
		expect(scaled.memberRecoveryOutput).toBe(0);
	});

	test("探索：初期解以上・カテゴリ内レシピ・決定的", async () => {
		const { composition, context } = makeFixture();
		const run = () =>
			searchDayPlanAuto({
				context,
				initials: [composition],
				budget: 120,
				yieldControl: () => Promise.resolve(),
			});
		const first = await run();
		const second = await run();
		expect(first.evaluations).toBeLessThanOrEqual(120);
		expect(first.best.efficiency).not.toBeNull();
		expect(first.best.efficiency!).toBeGreaterThanOrEqual(
			first.initialBest.efficiency!,
		);
		for (const entry of first.best.composition.recipes) {
			expect(entry.category).toBe("dessert");
		}
		expect(second.best.efficiency).toBe(first.best.efficiency);
		expect(dayPlanCompositionKey(second.best.composition)).toBe(
			dayPlanCompositionKey(first.best.composition),
		);
	}, 60000);

	test("3食版オプション：既定1日・保存は単一版と別キー", () => {
		const store = new Map<string, string>();
		const original = globalThis.localStorage;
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
		try {
			// 保存が無ければ既定の1日。単一版の保存済み値
			// （上限なし）があっても3食版は1日で始まる。
			store.set(
				"PokedayHeavyAutoOptions",
				JSON.stringify({ workDaysCap: null, stockpileCount: null }),
			);
			expect(loadDayPlanAutoOptions()).toEqual(
				DEFAULT_DAY_PLAN_AUTO_OPTIONS,
			);
			expect(DEFAULT_DAY_PLAN_AUTO_OPTIONS.workDaysCap).toBe(1);
			saveDayPlanAutoOptions({ workDaysCap: null });
			expect(loadDayPlanAutoOptions()).toEqual({ workDaysCap: null });
			// 単一版の保存値は書き換えていない。
			expect(store.get("PokedayHeavyAutoOptions")).toBe(
				JSON.stringify({ workDaysCap: null, stockpileCount: null }),
			);
			saveDayPlanAutoOptions({ workDaysCap: 1.5 });
			expect(loadDayPlanAutoOptions()).toEqual({ workDaysCap: 1.5 });
			// 壊れた値・未指定は既定の1日に寄せる。
			expect(normalizeDayPlanAutoOptions(undefined)).toEqual({
				workDaysCap: 1,
			});
			expect(
				normalizeDayPlanAutoOptions({ workDaysCap: 3 as never }),
			).toEqual({ workDaysCap: 1 });
			store.set("PokedayDayPlanAutoOptions", "not json");
			expect(loadDayPlanAutoOptions()).toEqual(
				DEFAULT_DAY_PLAN_AUTO_OPTIONS,
			);
		} finally {
			globalThis.localStorage = original;
		}
	});

	test("食材ゲットS系のあまり稼ぎ退化解が通常編成を上回らない", () => {
		// 2026-12-27監査の退化解の縮小再現：朝の本隊を
		// 「レシピ食材をほぼ集められない4匹＋ストリンダー
		// （ハイ）（食材ゲットS（プラス））」にして長時間
		// 働かせ、あまり食材を大量に出す形。本隊の最終あまりは
		// エナジーに数えず、既定の稼働上限1日でも縛るため、
		// 通常編成を上回らない。
		const { composition, context, team } = makeFixture();
		const salad = pokedayRecipeGroups.find(
			(group) => group.category === "salad",
		)!;
		const byName = (name: string) =>
			salad.recipes.find((entry) => entry.name === name)!;
		const recipes: DayPlanComposition["recipes"] = [
			byName("りんごさんヨーグルト"),
			byName("ごろごろねっとうサラダ"),
			byName("じならしワカモレチップス"),
		];
		const weakMorning = [
			"Typhlosion",
			"Sceptile",
			"Gengar",
			"Luxio",
			"Toxtricity (Amped)",
		].map(makeItem);
		const degenerate: DayPlanComposition = {
			recipes,
			mains: [weakMorning, team, team],
			pot: [],
			chance: [],
			chanceTarget: 3,
			vigor: [],
			filler: composition.filler,
		};
		// 通常編成はフィクスチャの編成（最大級×3食＋連隊・
		// すきま隊つき）。退化解はこれを上回らない。
		const normal: DayPlanComposition = composition;
		// 上限なしでも本隊あまりエナジーは0で、通常編成を
		// 上回らない（案Bの効果を単独で見る）。
		const evaluator = createDayPlanEvaluator({
			...context,
			options: { workDaysCap: null },
		});
		const degenerateEval = evaluator.evaluate(degenerate);
		const normalEval = evaluator.evaluate(normal);
		const mainRows = degenerateEval.table.rows.filter(
			(row) => row.role === "main",
		);
		for (const row of mainRows) {
			expect(row.ingredientEnergy).toBe(0);
		}
		// あまり自体は大量に出ていて、個数の内訳は残る。
		const surplusCount = mainRows.reduce(
			(sum, row) =>
				sum +
				row.surplusIngredients.reduce(
					(inner, entry) => inner + entry.count,
					0,
				),
			0,
		);
		expect(surplusCount).toBeGreaterThan(100);
		expect(degenerateEval.efficiency).not.toBeNull();
		expect(normalEval.efficiency).not.toBeNull();
		expect(degenerateEval.efficiency!).toBeLessThan(
			normalEval.efficiency!,
		);
		// 在庫相殺は維持される：朝のあまりで昼の本隊日数は
		// 在庫なしの単独計算より小さい。
		const lunchStandalone = calculateVigorMaintenanceResult({
			team,
			recipe: recipes[1],
			mealCount: 1,
			finalEnergy: getRecipeFinalEnergy(recipes[1], parameter),
			helpParameter,
			crew: [],
			maintain95Only: true,
		});
		expect(degenerateEval.result.mainDaysByMeal[1]!).toBeLessThan(
			lunchStandalone.maintain95.main.totalDays!,
		);
		// 既定（上限1日）では退化解は本隊LPが解けず
		// （1匹1日では食材が集まらない）実行可能にならない。
		const byDefault = createDayPlanEvaluator(context).evaluate(
			degenerate,
		);
		expect(byDefault.feasible).toBe(false);
		expect(byDefault.efficiency).toBeNull();
	});

	test("探索（既定）で退化解が最適にならず上限も超えない", async () => {
		const { composition, context } = makeFixture();
		const result = await searchDayPlanAuto({
			context,
			initials: [composition],
			budget: 480,
			yieldControl: () => Promise.resolve(),
		});
		expect(result.best.efficiency).not.toBeNull();
		// 初期解は上限1日を超えているため、罰則込みで選ばれる
		// 最良解の効率は初期解を下回ってよい。代わりに上限超過
		// が初期解より減っていることを見る。
		expect(result.best.workCapExcessHours).toBeLessThan(
			result.initialBest.workCapExcessHours,
		);
		expect(result.best.workCapExcessHours).toBeLessThanOrEqual(1e-9);
		for (const row of result.best.table.rows) {
			if (row.role === "main") {
				expect(row.ingredientEnergy).toBe(0);
			}
		}
	}, 120000);
});
