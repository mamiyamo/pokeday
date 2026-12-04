// おてつだい条件の設定（ステップ1）。
// 上流の EnergyParameter のうち、1日の食材獲得量に効くもの。
// 既定値は従来の固定の前提と同じ（常時タップ・キャンチケなし・
// 元気は常時満タン）で、既存の回帰ゲートの数値が動かないようにしてある。
//
// 睡眠スコアとおてつだいボーナス人数はステップ1から外した（2026-12-05）:
// - 睡眠スコアは内部で常に100を使う。上流の Energy 計算では、
//   「元気は常時満タン」のとき元気イベントが100に固定されるため
//   睡眠スコアは結果に効かない（効くのは満タンOFFのときだけ）。
//   過去に PokedayHelpSettings へ保存された sleepScore は読み込まない。
// - おてつだいボーナス人数は編成（チーム）ごとに数えるため、
//   ここでは持たない。過去に保存された helpBonusCount も読み込まない。
import { AlwaysTap } from "./upstream";

export type PokedayHelpSettings = {
	/** 起きている間のタップ頻度（分）。1=常時タップ、0=タップなし。 */
	tapFrequencyAwake: number;
	/** 寝ている間のタップ頻度（分）。1=常時タップ、0=タップなし。 */
	tapFrequencyAsleep: number;
	/** 良いキャンプチケットを使うか（持ち越し上限×1.2）。 */
	isGoodCampTicketSet: boolean;
	/** 元気は常時満タンか。 */
	isEnergyAlwaysFull: boolean;
};

export const DEFAULT_POKEDAY_HELP_SETTINGS: PokedayHelpSettings = {
	tapFrequencyAwake: AlwaysTap,
	tapFrequencyAsleep: AlwaysTap,
	isGoodCampTicketSet: false,
	isEnergyAlwaysFull: true,
};

export const HELP_SETTINGS_STORAGE_KEY = "PokedayHelpSettings";

export function loadHelpSettings(): PokedayHelpSettings {
	try {
		const raw = localStorage.getItem(HELP_SETTINGS_STORAGE_KEY);
		if (raw === null) {
			return { ...DEFAULT_POKEDAY_HELP_SETTINGS };
		}
		const parsed = JSON.parse(raw) as Partial<PokedayHelpSettings>;
		// sleepScore / helpBonusCount が保存されていても無視する
		// （型に無いキーはここで明示的に落とす）。
		return {
			tapFrequencyAwake: clampTapFrequency(parsed.tapFrequencyAwake),
			tapFrequencyAsleep: clampTapFrequency(parsed.tapFrequencyAsleep),
			isGoodCampTicketSet:
				typeof parsed.isGoodCampTicketSet === "boolean"
					? parsed.isGoodCampTicketSet
					: DEFAULT_POKEDAY_HELP_SETTINGS.isGoodCampTicketSet,
			isEnergyAlwaysFull:
				typeof parsed.isEnergyAlwaysFull === "boolean"
					? parsed.isEnergyAlwaysFull
					: DEFAULT_POKEDAY_HELP_SETTINGS.isEnergyAlwaysFull,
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
