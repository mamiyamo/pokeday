import { describe, expect, test } from "vitest";
import {
	PokemonBoxItem,
	PokemonIv,
	type IngredientName,
	type IngredientType,
} from "./upstream";
import { createPokedayHelpParameter } from "./Pokeday";
import {
	advancePracticeTo,
	createPracticeSession,
	practiceShortfall,
	practiceVigorAt,
	queuePracticeSwap,
	runPracticeToEnd,
	stepPractice,
	type PracticeState,
	type PracticeSwapPolicy,
} from "./practice";

function makeItem(
	pokemonName: string,
	level: number,
	skillLevel: number = 1,
	ingredient: IngredientType = "AAA",
): PokemonBoxItem {
	return new PokemonBoxItem(
		new PokemonIv({ pokemonName, level, skillLevel, ingredient }),
	);
}

function makeSession(
	team: PokemonBoxItem[],
	requirements: { name: IngredientName; count: number }[],
	seed: number,
	extra?: Partial<Parameters<typeof createPracticeSession>[0]>,
): PracticeState {
	return createPracticeSession({
		team,
		requirements,
		helpParameter: createPokedayHelpParameter(),
		isGoodCampTicketSet: false,
		seed,
		...extra,
	});
}

/** 集め切れない requirement（全食材×大数）で、時間経過の観察に使う。 */
const unreachableRequirements: { name: IngredientName; count: number }[] = [
	{ name: "apple", count: 100000 },
	{ name: "milk", count: 100000 },
	{ name: "honey", count: 100000 },
];

describe("practice core", () => {
	test("同じシードでは結果が完全に一致する（決定的）", () => {
		const build = () =>
			makeSession(
				[
					makeItem("Venusaur", 60, 3),
					makeItem("Empoleon", 60, 7),
					makeItem("Mawile", 60, 6, "AAB"),
				],
				[
					{ name: "honey", count: 25 },
					{ name: "herb", count: 25 },
				],
				12345,
			);
		const a = build();
		const b = build();
		runPracticeToEnd(a);
		runPracticeToEnd(b);
		expect(a.status).toBe(b.status);
		expect(a.finishTimeSec).toBe(b.finishTimeSec);
		expect(a.stock).toEqual(b.stock);
		expect(
			a.slots.map((member) => member?.helpCount ?? null),
		).toEqual(b.slots.map((member) => member?.helpCount ?? null));
		expect(
			a.slots.map((member) => member?.skillCount ?? null),
		).toEqual(b.slots.map((member) => member?.skillCount ?? null));
	});

	test("時間とともに食材が増え、おてつだい回数が伸びる", () => {
		const state = makeSession(
			[makeItem("Venusaur", 60, 3), makeItem("Mawile", 60, 6, "AAB")],
			unreachableRequirements,
			42,
		);
		advancePracticeTo(state, 12 * 3600);
		const totalStock = Object.values(state.stock).reduce(
			(sum, count) => sum + (count ?? 0),
			0,
		);
		expect(totalStock).toBeGreaterThan(0);
		const totalHelps = state.slots.reduce(
			(sum, member) => sum + (member?.helpCount ?? 0),
			0,
		);
		expect(totalHelps).toBeGreaterThan(0);
		expect(state.status).toBe("running");
	});

	test("必要数が集まった時点で完了して止まる", () => {
		// まずプローブ：3時間で最初に手に入る食材を固定シードで特定する。
		const probe = makeSession(
			[makeItem("Venusaur", 60, 3)],
			unreachableRequirements,
			777,
		);
		advancePracticeTo(probe, 3 * 3600);
		const firstIngredient = (
			Object.entries(probe.stock) as [IngredientName, number][]
		).find(([, count]) => count >= 1)?.[0];
		expect(firstIngredient).toBeDefined();

		// 同じシード・同じ編成で、その食材1個だけを requirement にすると
		// 抽選の流れは同じで、集まった瞬間に完了するはず。
		const state = makeSession(
			[makeItem("Venusaur", 60, 3)],
			[{ name: firstIngredient!, count: 1 }],
			777,
		);
		runPracticeToEnd(state);
		expect(state.status).toBe("finished");
		expect(state.finishTimeSec).not.toBeNull();
		expect(state.finishTimeSec!).toBeGreaterThan(0);
		// プローブが実際に進んだ時刻（目標＋次のイベントまでの overshoot
		// 込み）以内に、その食材は出現していたはず。
		expect(state.finishTimeSec!).toBeLessThanOrEqual(probe.timeSec);
		expect(state.stock[firstIngredient!]).toBeGreaterThanOrEqual(1);
		// 完了後は step しても進まない。
		const timeAtFinish = state.timeSec;
		stepPractice(state);
		expect(state.timeSec).toBe(timeAtFinish);
	});

	test("集め切れない場合は7日で打ち切り、不足が出る", () => {
		const state = makeSession(
			[makeItem("Venusaur", 60, 3)],
			unreachableRequirements,
			42,
		);
		runPracticeToEnd(state);
		expect(state.status).toBe("timeout");
		expect(state.timeSec).toBe(7 * 24 * 3600);
		expect(practiceShortfall(state).length).toBeGreaterThan(0);
	});

	test("おてつだいサポートSがイベントとして解決され、追加おてつだいが付く", () => {
		const state = makeSession(
			[
				makeItem("Empoleon", 60, 7),
				makeItem("Venusaur", 60, 3),
				makeItem("Mawile", 60, 6, "AAB"),
			],
			unreachableRequirements,
			42,
		);
		advancePracticeTo(state, 2 * 24 * 3600);
		const supportEvents = state.events.filter(
			(event) =>
				event.type === "skill" &&
				event.skillName === "Extra Helpful S" &&
				(event.extraHelpsGranted ?? 0) > 0,
		);
		expect(supportEvents.length).toBeGreaterThan(0);
		const totalExtraHelps = state.slots.reduce(
			(sum, member) => sum + (member?.extraHelpCount ?? 0),
			0,
		);
		expect(totalExtraHelps).toBeGreaterThan(0);
	});

	test("食材スキルがイベントとして食材を生む", () => {
		const state = makeSession(
			[makeItem("Mawile", 60, 6, "AAB")],
			unreachableRequirements,
			42,
		);
		advancePracticeTo(state, 3 * 24 * 3600);
		const drawEvents = state.events.filter(
			(event) =>
				event.type === "skill" &&
				event.skillName === "Ingredient Draw S (Hyper Cutter)",
		);
		expect(drawEvents.length).toBeGreaterThan(0);
		const skillIngredients = drawEvents.reduce(
			(sum, event) =>
				sum +
				Object.values(event.ingredientCounts ?? {}).reduce(
					(inner, count) => inner + (count ?? 0),
					0,
				),
			0,
		);
		expect(skillIngredients).toBeGreaterThan(0);
	});

	test("交代したメンバーはその時刻から参加し、供給し始める", () => {
		const venusaur = makeItem("Venusaur", 60, 3);
		const state = makeSession(
			[makeItem("Empoleon", 60, 7)],
			unreachableRequirements,
			42,
			{ slotCount: 5 },
		);
		advancePracticeTo(state, 3600);
		expect(state.slots[1]).toBeNull();
		const swapAtSec = state.timeSec;
		queuePracticeSwap(state, { slotIndex: 1, item: venusaur });
		stepPractice(state);
		const joined = state.slots[1];
		expect(joined).not.toBeNull();
		expect(joined!.joinedAtSec).toBe(swapAtSec);
		// 参加した時刻より前には働いていない（おてつだいは参加後に
		// 予約された分だけ）。この後さらに進めると供給が増える。
		advancePracticeTo(state, 7 * 3600);
		expect(joined!.helpCount).toBeGreaterThan(0);
		expect(joined!.ingredientProduced + joined!.berryCount).toBeGreaterThan(0);
	});

	test("自動交代ポリシーは手動と同じキュー・適用経路を通る", () => {
		const venusaur = makeItem("Venusaur", 60, 3);
		const policy: PracticeSwapPolicy = (view) => {
			if (view.timeSec >= 3600 && view.slots[1] === null) {
				return [{ slotIndex: 1, item: venusaur }];
			}
			return [];
		};
		const state = makeSession(
			[makeItem("Empoleon", 60, 7)],
			unreachableRequirements,
			42,
			{ slotCount: 5, swapPolicy: policy },
		);
		advancePracticeTo(state, 2 * 3600);
		expect(state.slots[1]).not.toBeNull();
		expect(state.slots[1]!.item.iv.pokemonName).toBe("Venusaur");
		expect(state.slots[1]!.joinedAtSec).toBeGreaterThanOrEqual(3600);
		const swapEvents = state.events.filter(
			(event) => event.type === "swap",
		);
		expect(swapEvents.length).toBe(1);
	});

	test("元気は時間で減り、睡眠で回復する", () => {
		const state = makeSession(
			[makeItem("Venusaur", 60, 3)],
			unreachableRequirements,
			42,
		);
		const member = state.slots[0]!;
		const morningVigor = practiceVigorAt(member, 0);
		expect(morningVigor).toBe(member.profile.sleepRecovery);
		advancePracticeTo(state, 5 * 3600);
		// 5時間時点で −30（10分ごとに −1）。回復スキルは持っていない。
		// advance の overshoot を避けるため、時刻を固定して評価する。
		expect(practiceVigorAt(member, 5 * 3600)).toBe(morningVigor - 30);
		// 翌朝の起床で睡眠回復後の値に戻る（起床イベントが元気を設定する）。
		advancePracticeTo(state, 24 * 3600);
		expect(member.vigorUpdatedAtSec).toBe(24 * 3600);
		expect(member.vigor).toBe(member.profile.sleepRecovery);
	});
});
