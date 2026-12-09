// プラクティス：予行演習のための「眺めるシミュレーション」。
//
// 本番の計算（解析的な期待値。src/calc/Pokeday.ts / box.ts）とは独立した
// モジュールで、既存の計算には一切触らない。1回分の抽選をイベント駆動で
// 再生し、「この編成で回すとどうなるか」を体感するためのもの。
// 1回ごとの抽選で結果は揺れるので、効率の確定値ではない。
//
// コアは UI タイマーから分離した純粋なステッパーとして実装する：
// - createPracticeSession で状態を作り、stepPractice で次のイベントまで
//   1つ進める。advancePracticeTo / runPracticeToEnd はその繰り返し。
// - 乱数はシード付き（mulberry32）で、状態内に rngState を保持する。
//   同じシード・同じ交代列なら結果は完全に一致する（テスト可能）。
//
// 基礎値はすべて上流（nitoyon/pokesleep-tool）の定義に従う：
// - おてつだい間隔：PokemonIv.getBaseFrequency（おてつだいボーナス・
//   キャンプチケット込み）に、元気帯域の倍率 getFrequencyRateByEnergy を
//   掛ける（上流 Team の Help.scheduleNextHelp と同じ）。
// - 食材抽選：PokemonIv.getBagUsagePerHelpDetail の分布から1回ごとに
//   引く。通常おてつだいは inventory bonus 付き（上流 Team の
//   normalBagUsage）、付与おてつだいは bonus なし（extraBagUsage）。
//   レベル帯ごとの食材確率・個数はこの分布に織り込み済み。
// - スキル発動抽選：1回あたり発動率 = 上流の1日発動回数 ÷ 1日
//   おてつだい回数（getMemberSkillStats）。発動は即時解決し、
//   ストックや pity は入れない（率モデルの簡略化）。
// - スキルの実効レベル：上流 Team の MemberProfile と同じく
//   min(最大レベル, 個体レベル + サブスキルのレベルアップ分)。
// - 元気：上流 Team の TeamEnergy と同じく（元気, 最終回復時刻）で
//   保持し、経過で 600秒ごとに −1。睡眠回復は MemberProfile の
//   sleepRecovery 式。料理での回復は入れない。元気回復スキルは
//   イベントとして適用する（上限は上流 setEnergy と同じ 150）。
// - きのみ／スキルエナジーの単価は、本番側の基礎値（getMemberSkillStats）
//   と辻褄が合うよう「1日の合計 ÷ 1日の回数・個数」で求める。
//   スキルエナジーは referenceSkillEnergy の定義どおり（食材・
//   チーム文脈スキルは 0 で、二重計上しない）。
//
// 本番計算との前提の違い（意図的）：
// - 元気は自然曲線で減る（本番の見出しは「元気は常時満タン」が既定）。
//   そのためプラクティスの結果は本番の数字より悪めに出やすい。
// - タップは自動で回収も即時（持ち越し上限・つまみ食いなし）。
//   タップ頻度の設定は使わない。
// - 寝ている間もおてつだい・スキル発動は即時に処理する
//   （自動タップの前提の簡略化）。
//
// 交代の集約（将来の自動交代ポリシーへの差し込み口）：
// - 交代の判断は PracticeSwapDecision の列として pendingSwaps に
//   集約される。手動交代は queuePracticeSwap で、将来の自動ポリシーは
//   swapPolicy（PracticeSwapPolicy）で、同じキューに流し込む。
// - 交代の適用は stepPractice 内の applyPendingSwaps の1か所だけ。
//   ポリシーも手動も、適用経路はここを通る。
import {
	IngredientNames,
	PokemonBoxItem,
	PokemonStrength,
	bonusEffectToInventoryBonus,
	getFrequencyRateByEnergy,
	getMaxSkillLevel,
	getSkillSubValue,
	getSkillValue,
	type BagUsagePerHelpDetailItem,
	type IngredientName,
	type MainSkillName,
	type StrengthParameter,
} from "./upstream";
import {
	getAwakeAsleepWindow,
	getDailyIngredientDetailMap,
	getMemberSkillStats,
	getSkillIngredientPool,
	referenceSkillEnergy,
} from "./Pokeday";
import { countTeamHelpingBonus } from "./box";

/** プラクティスの上限（ゲーム内7日）。 */
export const PRACTICE_MAX_DURATION_SEC = 7 * 24 * 3600;
/** イベントログの保持件数。 */
const PRACTICE_EVENT_LOG_LIMIT = 200;
/** 元気の上限（上流 setEnergy の clamp と同じ）。 */
const VIGOR_CAP = 150;

export type PracticeRequirement = {
	name: IngredientName;
	/** 必要数（食数込み）。 */
	count: number;
};

/** 交代の判断1件。item が null なら枠を空ける。 */
export type PracticeSwapDecision = {
	slotIndex: number;
	item: PokemonBoxItem | null;
};

/** ポリシーに渡す読み取り専用の状態ビュー。 */
export type PracticeStateView = {
	timeSec: number;
	/** 1始まりの日数。 */
	day: number;
	stock: Partial<Record<IngredientName, number>>;
	slots: ({ id: number; pokemonName: string } | null)[];
	finished: boolean;
};

/**
 * 自動交代ポリシーの差し込み口。ステップごとに呼ばれ、返した判断は
 * 手動交代と同じキュー・同じ適用経路を通る。MVP では未使用
 * （セッションの swapPolicy は通常 undefined）。
 */
export type PracticeSwapPolicy = (
	view: PracticeStateView,
) => PracticeSwapDecision[];

export type PracticeEventType =
	| "skill"
	| "swap"
	| "sleep"
	| "wake"
	| "finish"
	| "timeout";

export type PracticeEvent = {
	timeSec: number;
	type: PracticeEventType;
	/** 発生したメンバーの枠（skill / swap）。 */
	slotIndex?: number;
	/** ポケモン名（英語キー）。 */
	pokemonName?: string;
	/** スキル名（英語キー）。コピーのときはコピー先のスキル名。 */
	skillName?: string;
	/** スキルで得た食材（skill）。 */
	ingredientCounts?: Partial<Record<IngredientName, number>>;
	/** 付与した追加おてつだいの回数（skill）。 */
	extraHelpsGranted?: number;
	/** 付与・回復の対象ポケモン名（英語キー、skill）。 */
	targetPokemonName?: string;
	/** 回復した元気（skill）。 */
	vigorRecovered?: number;
	/** 交代で抜けたポケモン名（英語キー、swap）。 */
	outPokemonName?: string;
};

/** メンバー1匹の基礎値（チーム確定時に計算する）。 */
type PracticeMemberProfile = {
	/** おてつだい間隔の基準（秒）。元気帯域の倍率は都度掛ける。 */
	baseFreqSec: number;
	/** おてつだい1回あたりのスキル発動率（0〜1）。 */
	skillRatePerHelp: number;
	/** 通常おてつだい1回の結果分布。 */
	bagUsage: BagUsagePerHelpDetailItem[];
	/** 付与おてつだい1回の結果分布（bonus なし）。 */
	extraBagUsage: BagUsagePerHelpDetailItem[];
	/** きのみ1個あたりのエナジー。 */
	berryEnergyPerBerry: number;
	/** スキル発動1回あたりの（参考）スキルエナジー。 */
	skillEnergyPerActivation: number;
	/** 解決済みのメインスキル名（へんげんじざいはセット先）。 */
	skillName: string;
	/** 実効スキルレベル。 */
	skillLevel: number;
	/** 睡眠で回復する元気（起床時の値）。 */
	sleepRecovery: number;
};

export type PracticeMemberState = {
	item: PokemonBoxItem;
	profile: PracticeMemberProfile;
	/** vigorUpdatedAtSec 時点の元気。現在値は vigorAt で求める。 */
	vigor: number;
	vigorUpdatedAtSec: number;
	/** 次のおてつだいの時刻（ゲーム内秒）。 */
	nextHelpAtSec: number;
	/** 通常おてつだいの回数。 */
	helpCount: number;
	/** 付与おてつだいの回数。 */
	extraHelpCount: number;
	/** スキル発動回数（ほっぺすりすりの追加発動を含む）。 */
	skillCount: number;
	/** 生産した食材の総数（スキル・付与分を含む）。 */
	ingredientProduced: number;
	/** 得たきのみの総数。 */
	berryCount: number;
	/** 直近のスキル名（英語キー。未発動なら null）。 */
	lastSkillName: string | null;
	/** 参加した時刻（ゲーム内秒）。 */
	joinedAtSec: number;
};

export type PracticeState = {
	status: "running" | "finished" | "timeout";
	/** 現在時刻（ゲーム内秒、開始 = 1日目の起床）。 */
	timeSec: number;
	slots: (PracticeMemberState | null)[];
	stock: Partial<Record<IngredientName, number>>;
	requirements: PracticeRequirement[];
	events: PracticeEvent[];
	pendingSwaps: PracticeSwapDecision[];
	swapPolicy?: PracticeSwapPolicy;
	rngState: number;
	helpParameter: StrengthParameter;
	isGoodCampTicketSet: boolean;
	awakeSec: number;
	asleepSec: number;
	finishTimeSec: number | null;
	/** シミュレーション中に得たきのみエナジーの累計（参考表示用）。 */
	totalBerryEnergy: number;
	/** シミュレーション中に得たスキルエナジーの累計（参考表示用）。 */
	totalSkillEnergy: number;
	maxDurationSec: number;
};

/** メインスキル名の解決（へんげんじざいはセット先。本番の供給量計算と同じ）。 */
function resolveSkillName(item: PokemonBoxItem): string {
	return item.iv.pokemon.skill === "Versatile"
		? item.iv.versatileSkill
		: item.iv.pokemon.skill;
}

/** スキルコピーでコピーできないスキル（本番のチームボーナスと同じ）。 */
const nonCopyableSkillNames: ReadonlySet<string> = new Set([
	"Charge Strength M (Bad Dreams)",
	"Energizing Cheer S (Heal Pulse)",
	"Berry Burst (Draco Meteor)",
	"Berry Zone (Psystrike)",
]);

/** チーム文脈スキルか（コピー・追加発動の連鎖を止める対象）。 */
function isTeamContextSkill(skillName: string): boolean {
	return (
		skillName === "Extra Helpful S" ||
		skillName === "Helper Boost" ||
		skillName === "Energizing Cheer S (Nuzzle)" ||
		skillName.startsWith("Skill Copy")
	);
}

/** おてつだいブーストの付与数に使う種族数（同じタイプの異なる idForm の数、所持者を含む）。 */
function countSpecies(
	slots: (PracticeMemberState | null)[],
	holder: PracticeMemberState,
): number {
	const type = holder.item.iv.pokemon.type;
	const idForms = new Set<number>();
	for (const member of slots) {
		if (member !== null && member.item.iv.pokemon.type === type) {
			idForms.add(member.item.iv.idForm);
		}
	}
	return idForms.size;
}

function buildMemberProfile(
	item: PokemonBoxItem,
	helpParameter: StrengthParameter,
	helpBonusCount: number,
	isGoodCampTicketSet: boolean,
): PracticeMemberProfile {
	const iv = item.iv;
	const helpBonus = Math.max(
		0,
		Math.min(4, Math.floor(helpBonusCount)),
	) as 0 | 1 | 2 | 3 | 4;
	const strength = new PokemonStrength(iv, {
		...helpParameter,
		period: 24,
		helpBonusCount: helpBonus,
	});
	const result = strength.calculate();
	const bonus = strength.bonusEffects;
	const skillName = resolveSkillName(item);
	// 基礎値の定義は getMemberSkillStats と同じ（1日の回数・合計）。
	const stats = {
		helpCount: result.total.normal,
		skillCount: result.skillCount,
		berryStrength: result.berryTotalStrength,
		skillEnergy: referenceSkillEnergy(
			skillName,
			result.skillStrength,
			result.skillStrength2,
		),
	};
	const bagUsage = iv.getBagUsagePerHelpDetail(
		bonusEffectToInventoryBonus(bonus),
	);
	const extraBagUsage = iv.getBagUsagePerHelpDetail({});
	const expectedBerriesPerHelp = bagUsage
		.filter((entry) => entry.name === "berry")
		.reduce((sum, entry) => sum + entry.p * entry.count, 0);
	const dailyBerryCount = stats.helpCount * expectedBerriesPerHelp;
	const skillLevel = Math.min(
		getMaxSkillLevel(skillName as MainSkillName),
		iv.skillLevel + bonus.skillLevel,
	);
	// 睡眠回復（上流 Team の MemberProfile と同じ式）。
	const wakeMax = iv.hasEnergyRecoveryBonusInActiveSubSkills ? 105 : 100;
	const sleepMinutes = (helpParameter.sleepScore * 510) / 100;
	const sleepRecovery = Math.min(
		wakeMax,
		Math.ceil(
			Math.round((sleepMinutes / 510) * 100) *
				iv.nature.energyRecoveryFactor *
				(1 + 0.14 * (helpParameter.recoveryBonusCount ?? 0)),
		),
	);
	return {
		baseFreqSec: iv.getBaseFrequency(
			helpBonus,
			isGoodCampTicketSet,
			false,
			false,
			helpParameter.fieldIndex,
		),
		skillRatePerHelp:
			stats.helpCount > 0 ? stats.skillCount / stats.helpCount : 0,
		bagUsage,
		extraBagUsage,
		berryEnergyPerBerry:
			dailyBerryCount > 0 ? stats.berryStrength / dailyBerryCount : 0,
		skillEnergyPerActivation:
			stats.skillCount > 0 ? stats.skillEnergy / stats.skillCount : 0,
		skillName,
		skillLevel,
		sleepRecovery,
	};
}

function createMemberState(
	state: PracticeState,
	item: PokemonBoxItem,
	helpBonusCount: number,
	joinedAtSec: number,
	initialVigor: number,
): PracticeMemberState {
	const profile = buildMemberProfile(
		item,
		state.helpParameter,
		helpBonusCount,
		state.isGoodCampTicketSet,
	);
	return {
		item,
		profile,
		vigor: initialVigor,
		vigorUpdatedAtSec: joinedAtSec,
		nextHelpAtSec:
			joinedAtSec +
			profile.baseFreqSec * getFrequencyRateByEnergy(initialVigor),
		helpCount: 0,
		extraHelpCount: 0,
		skillCount: 0,
		ingredientProduced: 0,
		berryCount: 0,
		lastSkillName: null,
		joinedAtSec,
	};
}

/** チーム構成に依存する基礎値（おてつだい間隔・発動率）を全員分計算し直す。 */
function refreshTeamProfiles(state: PracticeState): void {
	const members = state.slots.filter(
		(member): member is PracticeMemberState => member !== null,
	);
	const helpBonusCount = countTeamHelpingBonus(
		members.map((member) => member.item),
	);
	for (const member of members) {
		member.profile = buildMemberProfile(
			member.item,
			state.helpParameter,
			helpBonusCount,
			state.isGoodCampTicketSet,
		);
	}
}

export function createPracticeSession(args: {
	/** 初期編成（先頭の枠から詰める）。 */
	team: PokemonBoxItem[];
	/** 枠の数（既定 5）。 */
	slotCount?: number;
	requirements: PracticeRequirement[];
	helpParameter: StrengthParameter;
	isGoodCampTicketSet: boolean;
	seed: number;
	swapPolicy?: PracticeSwapPolicy;
	maxDurationSec?: number;
}): PracticeState {
	const { awakeHours, asleepHours } = getAwakeAsleepWindow(
		args.helpParameter,
	);
	const slotCount = Math.max(args.slotCount ?? 5, args.team.length);
	const state: PracticeState = {
		status: "running",
		timeSec: 0,
		slots: new Array<PracticeMemberState | null>(slotCount).fill(null),
		stock: {},
		requirements: args.requirements,
		events: [],
		pendingSwaps: [],
		swapPolicy: args.swapPolicy,
		rngState: args.seed | 0,
		helpParameter: args.helpParameter,
		isGoodCampTicketSet: args.isGoodCampTicketSet,
		awakeSec: awakeHours * 3600,
		asleepSec: asleepHours * 3600,
		finishTimeSec: null,
		totalBerryEnergy: 0,
		totalSkillEnergy: 0,
		maxDurationSec: args.maxDurationSec ?? PRACTICE_MAX_DURATION_SEC,
	};
	const helpBonusCount = countTeamHelpingBonus(args.team);
	args.team.forEach((item, index) => {
		// 初期メンバーは1日目の起床から。元気は睡眠回復後の値
		// （上流の定常状態の朝と同じ）。
		const profile = buildMemberProfile(
			item,
			state.helpParameter,
			helpBonusCount,
			state.isGoodCampTicketSet,
		);
		state.slots[index] = {
			item,
			profile,
			vigor: profile.sleepRecovery,
			vigorUpdatedAtSec: 0,
			nextHelpAtSec:
				profile.baseFreqSec *
				getFrequencyRateByEnergy(profile.sleepRecovery),
			helpCount: 0,
			extraHelpCount: 0,
			skillCount: 0,
			ingredientProduced: 0,
			berryCount: 0,
			lastSkillName: null,
			joinedAtSec: 0,
		};
	});
	if (isComplete(state)) {
		state.status = "finished";
		state.finishTimeSec = 0;
	}
	return state;
}

/** 手動交代をキューに積む。適用は次の stepPractice の冒頭で行われる。 */
export function queuePracticeSwap(
	state: PracticeState,
	decision: PracticeSwapDecision,
): void {
	state.pendingSwaps.push(decision);
}

/** 現在の元気（経過で減った分を差し引く。上流 TeamEnergy と同じ）。 */
export function practiceVigorAt(
	member: PracticeMemberState,
	timeSec: number,
): number {
	return Math.max(
		0,
		member.vigor - Math.floor((timeSec - member.vigorUpdatedAtSec) / 600),
	);
}

function setVigor(
	member: PracticeMemberState,
	timeSec: number,
	value: number,
): void {
	member.vigor = Math.max(0, Math.min(VIGOR_CAP, value));
	member.vigorUpdatedAtSec = timeSec;
}

function addVigor(
	member: PracticeMemberState,
	timeSec: number,
	diff: number,
): void {
	setVigor(member, timeSec, practiceVigorAt(member, timeSec) + diff);
}

/** mulberry32。状態内の rngState を進める。 */
function nextRandom(state: PracticeState): number {
	state.rngState = (state.rngState + 0x6d2b79f5) | 0;
	let t = state.rngState;
	t = Math.imul(t ^ (t >>> 15), t | 1);
	t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
	return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function drawFromBag(
	state: PracticeState,
	usage: BagUsagePerHelpDetailItem[],
): BagUsagePerHelpDetailItem {
	const roll = nextRandom(state);
	let cumulative = 0;
	for (const entry of usage) {
		cumulative += entry.p;
		if (roll < cumulative) {
			return entry;
		}
	}
	return usage[usage.length - 1]!;
}

/** 候補から一様に1つ選ぶ（空なら -1）。 */
function drawUniformIndex(state: PracticeState, count: number): number {
	if (count <= 0) {
		return -1;
	}
	return Math.min(count - 1, Math.floor(nextRandom(state) * count));
}

function addStock(
	state: PracticeState,
	name: IngredientName,
	count: number,
): void {
	state.stock[name] = (state.stock[name] ?? 0) + count;
}

function isComplete(state: PracticeState): boolean {
	return state.requirements.every(
		(requirement) => (state.stock[requirement.name] ?? 0) >= requirement.count,
	);
}

/** 不足（必要数 − 在庫、正の分のみ）。 */
export function practiceShortfall(
	state: PracticeState,
): PracticeRequirement[] {
	return state.requirements
		.map((requirement) => ({
			name: requirement.name,
			count: requirement.count - (state.stock[requirement.name] ?? 0),
		}))
		.filter((requirement) => requirement.count > 0);
}

function pushEvents(state: PracticeState, events: PracticeEvent[]): void {
	state.events.push(...events);
	if (state.events.length > PRACTICE_EVENT_LOG_LIMIT) {
		state.events.splice(0, state.events.length - PRACTICE_EVENT_LOG_LIMIT);
	}
}

function activeMembers(
	state: PracticeState,
): { slotIndex: number; member: PracticeMemberState }[] {
	const ret: { slotIndex: number; member: PracticeMemberState }[] = [];
	state.slots.forEach((member, slotIndex) => {
		if (member !== null) {
			ret.push({ slotIndex, member });
		}
	});
	return ret;
}

function stateView(state: PracticeState): PracticeStateView {
	return {
		timeSec: state.timeSec,
		day: Math.floor(state.timeSec / 86400) + 1,
		stock: { ...state.stock },
		slots: state.slots.map((member) =>
			member === null
				? null
				: {
						id: member.item.id,
						pokemonName: member.item.iv.pokemonName,
					},
		),
		finished: state.status !== "running",
	};
}

/**
 * 交代の適用（この関数が唯一の適用箇所）。
 * 手動キューもポリシーの判断も、ここを通って初めて編成が変わる。
 */
function applyPendingSwaps(
	state: PracticeState,
	events: PracticeEvent[],
): void {
	if (state.pendingSwaps.length === 0) {
		return;
	}
	const decisions = state.pendingSwaps.splice(0);
	let teamChanged = false;
	for (const decision of decisions) {
		const { slotIndex, item } = decision;
		if (slotIndex < 0 || slotIndex >= state.slots.length) {
			continue;
		}
		const current = state.slots[slotIndex];
		if (item === null) {
			if (current !== null) {
				state.slots[slotIndex] = null;
				teamChanged = true;
				events.push({
					timeSec: state.timeSec,
					type: "swap",
					slotIndex,
					outPokemonName: current.item.iv.pokemonName,
				});
			}
			continue;
		}
		if (current !== null && current.item.id === item.id) {
			continue;
		}
		// 同じ個体が別の枠にいれば、その枠を空けてから移す。
		const existingIndex = state.slots.findIndex(
			(member) => member !== null && member.item.id === item.id,
		);
		if (existingIndex >= 0) {
			state.slots[existingIndex] = null;
		}
		const members = activeMembers(state).map(({ member }) => member.item);
		const helpBonusCount = countTeamHelpingBonus([...members, item]);
		state.slots[slotIndex] = createMemberState(
			state,
			item,
			helpBonusCount,
			state.timeSec,
			// 交代で入るメンバーはボックスで休んでいた前提で元気100から。
			100,
		);
		teamChanged = true;
		events.push({
			timeSec: state.timeSec,
			type: "swap",
			slotIndex,
			pokemonName: item.iv.pokemonName,
			outPokemonName: current?.item.iv.pokemonName,
		});
	}
	if (teamChanged) {
		refreshTeamProfiles(state);
	}
}

/** おてつだい1回分の抽選と加算。追加おてつだいではスキルは発動しない。 */
function performHelp(
	state: PracticeState,
	member: PracticeMemberState,
	extra: boolean,
): void {
	const usage = extra ? member.profile.extraBagUsage : member.profile.bagUsage;
	const outcome = drawFromBag(state, usage);
	if (outcome.name === "berry") {
		member.berryCount += outcome.count;
		state.totalBerryEnergy +=
			outcome.count * member.profile.berryEnergyPerBerry;
	} else {
		addStock(state, outcome.name, outcome.count);
		member.ingredientProduced += outcome.count;
	}
	if (extra) {
		member.extraHelpCount++;
	} else {
		member.helpCount++;
	}
}

/**
 * スキル食材の抽選（本番の buildIngredientDetailMap の配分規則を
 * 1個ずつの抽選に読み替えたもの）：
 * - マグネット系・セレクト系・ビルドアップはプール内を均等に引く。
 * - それ以外（コピー経由など）は所持者の普段の供給比率で重み付け。
 */
function drawSkillIngredients(
	state: PracticeState,
	holder: PokemonBoxItem,
	skillName: string,
	totalCount: number,
): Partial<Record<IngredientName, number>> {
	const ret: Partial<Record<IngredientName, number>> = {};
	if (totalCount <= 0) {
		return ret;
	}
	const pool = getSkillIngredientPool(holder, skillName);
	if (pool.length === 0) {
		return ret;
	}
	const useEqualWeight =
		skillName.startsWith("Ingredient Magnet S") ||
		skillName.startsWith("Ingredient Draw S") ||
		skillName === "Cooking Assist S (Bulk Up)";
	let weights: number[];
	if (useEqualWeight) {
		weights = pool.map(() => 1);
	} else {
		const detailMap = getDailyIngredientDetailMap(holder, {
			parameter: state.helpParameter,
		});
		weights = pool.map(
			(name) => detailMap[name]?.base ?? 0,
		);
		if (weights.every((weight) => weight <= 0)) {
			weights = pool.map(() => 1);
		}
	}
	const weightSum = weights.reduce((sum, weight) => sum + weight, 0);
	for (let i = 0; i < totalCount; i++) {
		let roll = nextRandom(state) * weightSum;
		let picked = pool[pool.length - 1]!;
		for (let j = 0; j < pool.length; j++) {
			roll -= weights[j]!;
			if (roll < 0) {
				picked = pool[j]!;
				break;
			}
		}
		ret[picked] = (ret[picked] ?? 0) + 1;
	}
	return ret;
}

function addIngredientCounts(
	state: PracticeState,
	member: PracticeMemberState,
	counts: Partial<Record<IngredientName, number>>,
): void {
	for (const name of IngredientNames) {
		const count = counts[name] ?? 0;
		if (count > 0) {
			addStock(state, name, count);
			member.ingredientProduced += count;
		}
	}
}

/**
 * スキル発動1回分の効果解決。
 * - actorSlot：発動するメンバー（コピーのときはコピー役）。
 * - skillName / skillLevel：解決するスキルとそのレベル参照
 *   （コピーのときはコピー先のスキルを、コピー役のレベルで）。
 * - poolHolder：食材プールの持ち主（コピーのときはコピー先）。
 * - energyUnit：エナジー系スキルの発動1回あたり単価
 *   （コピーのときはコピー先の単価）。
 * - secondary：ほっぺすりすりの追加発動から来た発動。チーム文脈
 *   スキルは解決しない（本番の期待値モデルで単価0に相当）。
 */
function resolveSkillActivation(
	state: PracticeState,
	actorSlot: number,
	skillName: string,
	skillLevel: number,
	poolHolder: PokemonBoxItem,
	energyUnit: number,
	events: PracticeEvent[],
	secondary: boolean,
	copyTargetName?: string,
): void {
	const actor = state.slots[actorSlot];
	if (actor === null || actor === undefined) {
		return;
	}
	// ほっぺすりすりの追加発動ではチーム文脈スキルは効果なし
	// （本番の期待値モデルで単価0に相当）。発動自体も数えない。
	if (secondary && isTeamContextSkill(skillName)) {
		return;
	}
	const members = activeMembers(state);

	if (skillName.startsWith("Skill Copy")) {
		// コピー先は自分以外・コピー不可スキル所持者を除く（本番と同じ）。
		const candidates = members.filter(
			({ slotIndex, member }) =>
				slotIndex !== actorSlot &&
				!nonCopyableSkillNames.has(member.profile.skillName),
		);
		const picked = candidates[drawUniformIndex(state, candidates.length)];
		actor.skillCount++;
		actor.lastSkillName = skillName;
		if (picked === undefined) {
			events.push({
				timeSec: state.timeSec,
				type: "skill",
				slotIndex: actorSlot,
				pokemonName: actor.item.iv.pokemonName,
				skillName,
			});
			return;
		}
		const targetSkill = picked.member.profile.skillName;
		// サポートS／ブースト／コピーをコピーしても効果なし（再帰回避）。
		if (
			targetSkill === "Extra Helpful S" ||
			targetSkill === "Helper Boost" ||
			targetSkill.startsWith("Skill Copy")
		) {
			events.push({
				timeSec: state.timeSec,
				type: "skill",
				slotIndex: actorSlot,
				pokemonName: actor.item.iv.pokemonName,
				skillName,
				targetPokemonName: picked.member.item.iv.pokemonName,
			});
			return;
		}
		// コピー先のスキルを、コピー役のレベルで解決する
		// （レベル参照はコピー側＝本番の規則と同じ）。発動回数は
		// ここで数えた1回だけ（再帰先では数えない）。
		actor.skillCount--;
		resolveSkillActivation(
			state,
			actorSlot,
			targetSkill,
			actor.profile.skillLevel,
			picked.member.item,
			picked.member.profile.skillEnergyPerActivation,
			events,
			false,
			picked.member.item.iv.pokemonName,
		);
		return;
	}

	actor.skillCount++;
	actor.lastSkillName = skillName;
	const event: PracticeEvent = {
		timeSec: state.timeSec,
		type: "skill",
		slotIndex: actorSlot,
		pokemonName: actor.item.iv.pokemonName,
		skillName,
	};
	if (copyTargetName !== undefined) {
		event.targetPokemonName = copyTargetName;
	}
	events.push(event);

	// 食材スキル（本番の配分規則で食材になるもの）。
	if (
		skillName.startsWith("Ingredient Magnet S") ||
		skillName.startsWith("Ingredient Draw S") ||
		skillName === "Cooking Assist S (Bulk Up)"
	) {
		const counts = drawSkillIngredients(
			state,
			poolHolder,
			skillName,
			getSkillValue(skillName as MainSkillName, skillLevel),
		);
		if (skillName === "Ingredient Magnet S (Plus)") {
			// 追加分は1枠目の食材へ（相方条件は「いる前提」の既存判断どおり）。
			const ing1 = poolHolder.iv.pokemon.ing1.name;
			counts[ing1] =
				(counts[ing1] ?? 0) +
				getSkillSubValue(skillName as MainSkillName, skillLevel);
		}
		event.ingredientCounts = counts;
		addIngredientCounts(state, actor, counts);
		return;
	}

	// チーム文脈スキルは secondary（追加発動）からは解決しない。
	if (secondary && isTeamContextSkill(skillName)) {
		return;
	}

	if (skillName === "Extra Helpful S") {
		const count = getSkillValue(skillName as MainSkillName, skillLevel);
		const targetIndex = drawUniformIndex(state, members.length);
		const target = members[targetIndex];
		if (target !== undefined && count > 0) {
			event.extraHelpsGranted = count;
			event.targetPokemonName = target.member.item.iv.pokemonName;
			for (let i = 0; i < count; i++) {
				performHelp(state, target.member, true);
			}
		}
		return;
	}

	if (skillName === "Helper Boost") {
		const count = getSkillValue(
			skillName as MainSkillName,
			skillLevel,
			countSpecies(state.slots, actor),
		);
		if (count > 0) {
			event.extraHelpsGranted = count * members.length;
			for (const { member } of members) {
				for (let i = 0; i < count; i++) {
					performHelp(state, member, true);
				}
			}
		}
		return;
	}

	if (
		skillName === "Energizing Cheer S" ||
		skillName === "Energizing Cheer S (Nuzzle)" ||
		skillName === "Energizing Cheer S (Heal Pulse)"
	) {
		// 回復対象はチーム全員（自分を含む）から一様
		// （本番の期待値モデルの読みと同じ）。
		const targetIndex = drawUniformIndex(state, members.length);
		const target = members[targetIndex];
		if (target === undefined) {
			return;
		}
		const value = getSkillValue(skillName as MainSkillName, skillLevel);
		addVigor(target.member, state.timeSec, value);
		event.vigorRecovered = value;
		event.targetPokemonName = target.member.item.iv.pokemonName;
		if (skillName === "Energizing Cheer S (Nuzzle)") {
			// ほっぺすりすり：回復したメンバーが確率で追加発動1回を得る。
			// p = 1 − (1 − 対象の発動率) ^ (所持者のレベル + 1)（上流と同じ）。
			const targetRate = target.member.profile.skillRatePerHelp;
			const p = 1 - Math.pow(1 - targetRate, skillLevel + 1);
			if (nextRandom(state) < p) {
				resolveSkillActivation(
					state,
					target.slotIndex,
					target.member.profile.skillName,
					target.member.profile.skillLevel,
					target.member.item,
					target.member.profile.skillEnergyPerActivation,
					events,
					true,
				);
			}
		}
		// ヒールパルスの付与おてつだいは本番でもモデル化しない方針に合わせ、
		// ここでも回復のみ。
		return;
	}

	if (
		skillName === "Charge Energy S" ||
		skillName === "Charge Energy S (Moonlight)"
	) {
		// つきのひかりの月齢係数は入れない簡略化（値は getSkillValue）。
		const value = getSkillValue(skillName as MainSkillName, skillLevel);
		addVigor(actor, state.timeSec, value);
		event.vigorRecovered = value;
		event.targetPokemonName = actor.item.iv.pokemonName;
		return;
	}

	if (skillName.startsWith("Energy for Everyone S")) {
		const value = getSkillValue(skillName as MainSkillName, skillLevel);
		for (const { member } of members) {
			addVigor(member, state.timeSec, value);
		}
		event.vigorRecovered = value;
		return;
	}

	// それ以外（エナジーチャージ系・きのみバースト系・ゆめのかけら系・
	// 料理系・ランダム系など）は、食材にはならずエナジーだけを数える。
	// referenceSkillEnergy の定義で 0 のスキルは自動的に 0 になる。
	state.totalSkillEnergy += energyUnit;
}

/** 通常おてつだい1回の処理（抽選→次回予約→スキル抽選→完了判定）。 */
function processHelp(
	state: PracticeState,
	slotIndex: number,
	events: PracticeEvent[],
): void {
	const member = state.slots[slotIndex];
	if (member === null || member === undefined) {
		return;
	}
	performHelp(state, member, false);
	const vigor = practiceVigorAt(member, state.timeSec);
	member.nextHelpAtSec =
		state.timeSec +
		member.profile.baseFreqSec * getFrequencyRateByEnergy(vigor);
	if (nextRandom(state) < member.profile.skillRatePerHelp) {
		resolveSkillActivation(
			state,
			slotIndex,
			member.profile.skillName,
			member.profile.skillLevel,
			member.item,
			member.profile.skillEnergyPerActivation,
			events,
			false,
		);
	}
	if (state.status === "running" && isComplete(state)) {
		state.status = "finished";
		state.finishTimeSec = state.timeSec;
		events.push({ timeSec: state.timeSec, type: "finish" });
	}
}

/** 次の睡眠／起床の境界時刻（現在時刻より後）。 */
function nextBoundarySec(state: PracticeState): {
	sec: number;
	kind: "sleep" | "wake";
} {
	const daySec = state.awakeSec + state.asleepSec;
	const dayStart = Math.floor(state.timeSec / daySec) * daySec;
	const sleepAt = dayStart + state.awakeSec;
	if (state.timeSec < sleepAt) {
		return { sec: sleepAt, kind: "sleep" };
	}
	return { sec: dayStart + daySec, kind: "wake" };
}

/**
 * 交代の判断をキューへ流し込み、適用する（stepPractice と共通の
 * 前処理）。ポリシーの判断も手動キューも、適用は
 * applyPendingSwaps の1か所を通る。
 */
function drainSwapQueue(state: PracticeState, events: PracticeEvent[]): void {
	if (state.swapPolicy !== undefined) {
		const decisions = state.swapPolicy(stateView(state));
		for (const decision of decisions) {
			state.pendingSwaps.push(decision);
		}
	}
	applyPendingSwaps(state, events);
}

/**
 * 交代キューだけを適用する（時刻は進めない）。停止中に交代した
 * ときに UI が即時反映するために使う。
 */
export function applyQueuedPracticeSwaps(
	state: PracticeState,
): PracticeEvent[] {
	if (state.status !== "running") {
		return [];
	}
	const events: PracticeEvent[] = [];
	drainSwapQueue(state, events);
	pushEvents(state, events);
	return events;
}

/**
 * 次のイベントまで1つ進める。返り値はこのステップで起きた
 * イベント（おてつだい自体は件数が多いためイベントに含めない）。
 */
export function stepPractice(state: PracticeState): PracticeEvent[] {
	if (state.status !== "running") {
		return [];
	}
	const events: PracticeEvent[] = [];
	drainSwapQueue(state, events);

	const boundary = nextBoundarySec(state);
	let nextSec = boundary.sec;
	let helpSlot = -1;
	state.slots.forEach((member, slotIndex) => {
		if (member !== null && member.nextHelpAtSec < nextSec) {
			nextSec = member.nextHelpAtSec;
			helpSlot = slotIndex;
		}
	});
	if (nextSec > state.maxDurationSec) {
		state.timeSec = state.maxDurationSec;
		state.status = "timeout";
		events.push({ timeSec: state.timeSec, type: "timeout" });
		pushEvents(state, events);
		return events;
	}
	state.timeSec = nextSec;
	if (helpSlot >= 0) {
		processHelp(state, helpSlot, events);
	} else if (boundary.kind === "sleep") {
		events.push({ timeSec: state.timeSec, type: "sleep" });
	} else {
		// 起床：全員の元気を睡眠回復後の値にする。
		for (const member of state.slots) {
			if (member !== null) {
				setVigor(member, state.timeSec, member.profile.sleepRecovery);
			}
		}
		events.push({ timeSec: state.timeSec, type: "wake" });
	}
	// 上限ちょうどに着地したイベントを処理した後も、集め切れて
	// いなければ打ち切る。
	if (state.status === "running" && state.timeSec >= state.maxDurationSec) {
		state.status = "timeout";
		events.push({ timeSec: state.timeSec, type: "timeout" });
	}
	pushEvents(state, events);
	return events;
}

/** 目標時刻まで進める（再生用）。終了状態になったらそこで止まる。 */
export function advancePracticeTo(
	state: PracticeState,
	targetSec: number,
): void {
	let guard = 0;
	while (state.status === "running" && state.timeSec < targetSec) {
		stepPractice(state);
		if (++guard > 1_000_000) {
			break;
		}
	}
}

/** 最後まで一気に進める（「結果まで進める」用）。 */
export function runPracticeToEnd(state: PracticeState): void {
	advancePracticeTo(state, state.maxDurationSec);
}
