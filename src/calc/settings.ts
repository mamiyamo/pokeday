// おてつだい条件の設定（ステップ1）。
// 上流の EnergyParameter のうち、1日の食材獲得量に効くもの。
// 既定値は従来の固定の前提と同じ（常時タップ・キャンチケなし・
// 元気は常時満タン・睡眠スコア100・おてつだいボーナス0）で、
// 既存の回帰ゲートの数値が動かないようにしてある。
import { AlwaysTap } from "./upstream";

export type PokedayHelpSettings = {
	/** 起きている間のタップ頻度（分）。1=常時タップ、0=タップなし。 */
	tapFrequencyAwake: number;
	/** 寝ている間のタップ頻度（分）。1=常時タップ、0=タップなし。 */
	tapFrequencyAsleep: number;
	/** よいキャンプチケットを使うか（持ち越し上限×1.2）。 */
	isGoodCampTicketSet: boolean;
	/** 元気は常時満タンか。オフにすると睡眠スコアが効いてくる。 */
	isEnergyAlwaysFull: boolean;
	/** 睡眠スコア（0-100）。元気が常時満タンでないときに効く。 */
	sleepScore: number;
	/** おてつだいボーナスの人数（0-4）。 */
	helpBonusCount: number;
};

export const DEFAULT_POKEDAY_HELP_SETTINGS: PokedayHelpSettings = {
	tapFrequencyAwake: AlwaysTap,
	tapFrequencyAsleep: AlwaysTap,
	isGoodCampTicketSet: false,
	isEnergyAlwaysFull: true,
	sleepScore: 100,
	helpBonusCount: 0,
};

export const HELP_SETTINGS_STORAGE_KEY = "PokedayHelpSettings";

export function loadHelpSettings(): PokedayHelpSettings {
	try {
		const raw = localStorage.getItem(HELP_SETTINGS_STORAGE_KEY);
		if (raw === null) {
			return { ...DEFAULT_POKEDAY_HELP_SETTINGS };
		}
		const parsed = JSON.parse(raw) as Partial<PokedayHelpSettings>;
		return {
			...DEFAULT_POKEDAY_HELP_SETTINGS,
			...parsed,
			tapFrequencyAwake: clampTapFrequency(parsed.tapFrequencyAwake),
			tapFrequencyAsleep: clampTapFrequency(parsed.tapFrequencyAsleep),
			sleepScore: clampNumber(parsed.sleepScore, 0, 100, 100),
			helpBonusCount: clampNumber(parsed.helpBonusCount, 0, 4, 0),
		};
	} catch {
		return { ...DEFAULT_POKEDAY_HELP_SETTINGS };
	}
}

export function saveHelpSettings(settings: PokedayHelpSettings): void {
	try {
		localStorage.setItem(
			HELP_SETTINGS_STORAGE_KEY,
			JSON.stringify(settings),
		);
	} catch {
		// 保存に失敗しても計算は続ける。
	}
}

function clampTapFrequency(value: unknown): number {
	if (typeof value !== "number" || Number.isNaN(value)) {
		return AlwaysTap;
	}
	// 0=なし、1=常時、それ以外は分単位（2-1440）。
	if (value === 0 || value === 1) {
		return value;
	}
	return Math.max(2, Math.min(1440, Math.floor(value)));
}

function clampNumber(
	value: unknown,
	min: number,
	max: number,
	fallback: number,
): number {
	if (typeof value !== "number" || Number.isNaN(value)) {
		return fallback;
	}
	return Math.max(min, Math.min(max, Math.floor(value)));
}
