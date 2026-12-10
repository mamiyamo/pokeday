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
import {
	AlwaysTap,
	fieldsData,
	noFavoriteFieldIndex,
	PokemonTypes,
	type ExpertEffects,
	type PokemonType,
} from "./upstream";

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

// フィールド（島）の設定（ステップ1）。
// 既定は「指定なし」（noFavoriteFieldIndex）で、従来の固定の前提
// （好きなきのみなし）と一致する。島を選んだときだけ、その島の
// 好きなきのみが上流の仕様どおりにきのみエナジーへ反映される。
// フィールドボーナスは島ごとに保持する（本家では島ごとに値が
// 違うため）。未設定の島は既定値 95 を使う。
// おてつだい条件と同じく全体設定（プロファイルには含めない）。

export type PokedayFieldSettings = {
	/**
	 * フィールドの index（上流 fieldsData の並び）。
	 * noFavoriteFieldIndex（-1）が「指定なし」。
	 */
	fieldIndex: number;
	/**
	 * 好きなきのみのタイプ（3つ）。ワカクサ本島と EX フィールドで
	 * だけ意味を持つ（固定の島ではフィールド側の値が優先される）。
	 * EX では [0] がメイン、[1]・[2] がサブ。
	 */
	favoriteTypes: [PokemonType, PokemonType, PokemonType];
	/** EX フィールドの効果。既定は上流の既定（"berry"）。 */
	expertEffect: ExpertEffects;
	/**
	 * フィールドごとのフィールドボーナス（%）。
	 * キーは fieldIndex の文字列（"-1" は指定なし）。
	 */
	fieldBonusByField: Record<string, number>;
};

/** フィールドボーナスの既定値（%）。従来の単独設定の既定と同じ。 */
export const DEFAULT_FIELD_BONUS = 95;

/** 上流 createStrengthParameter の favoriteType の既定と同じ。 */
export const DEFAULT_FAVORITE_TYPES: [
	PokemonType,
	PokemonType,
	PokemonType,
] = ["normal", "fire", "water"];

export const DEFAULT_POKEDAY_FIELD_SETTINGS: PokedayFieldSettings = {
	fieldIndex: noFavoriteFieldIndex,
	favoriteTypes: [...DEFAULT_FAVORITE_TYPES],
	expertEffect: "berry",
	fieldBonusByField: {},
};

export const FIELD_SETTINGS_STORAGE_KEY = "PokedayFieldSettings";

export function loadFieldSettings(): PokedayFieldSettings {
	try {
		const raw = localStorage.getItem(FIELD_SETTINGS_STORAGE_KEY);
		if (raw === null) {
			return { ...DEFAULT_POKEDAY_FIELD_SETTINGS };
		}
		const parsed = JSON.parse(raw) as Partial<PokedayFieldSettings>;
		return {
			fieldIndex: clampFieldIndex(parsed.fieldIndex),
			favoriteTypes: clampFavoriteTypes(parsed.favoriteTypes),
			expertEffect: clampExpertEffect(parsed.expertEffect),
			fieldBonusByField: clampFieldBonusByField(parsed.fieldBonusByField),
		};
	} catch {
		return { ...DEFAULT_POKEDAY_FIELD_SETTINGS };
	}
}

export function saveFieldSettings(settings: PokedayFieldSettings): void {
	try {
		localStorage.setItem(
			FIELD_SETTINGS_STORAGE_KEY,
			JSON.stringify(settings),
		);
	} catch {
		// 保存に失敗しても計算は続ける。
	}
}

/** 現在のフィールドに対するフィールドボーナス（%）。 */
export function fieldBonusOf(settings: PokedayFieldSettings): number {
	return (
		settings.fieldBonusByField[String(settings.fieldIndex)] ??
		DEFAULT_FIELD_BONUS
	);
}

function clampFieldIndex(value: unknown): number {
	if (
		typeof value !== "number" ||
		!Number.isInteger(value) ||
		value < noFavoriteFieldIndex ||
		value >= fieldsData.length
	) {
		return noFavoriteFieldIndex;
	}
	return value;
}

function clampFavoriteTypes(
	value: unknown,
): [PokemonType, PokemonType, PokemonType] {
	const ret: [PokemonType, PokemonType, PokemonType] = [
		...DEFAULT_FAVORITE_TYPES,
	];
	if (Array.isArray(value)) {
		for (let i = 0; i < 3; i++) {
			const entry: unknown = value[i];
			if (
				typeof entry === "string" &&
				(PokemonTypes as readonly string[]).includes(entry)
			) {
				ret[i] = entry as PokemonType;
			}
		}
	}
	return ret;
}

function clampExpertEffect(value: unknown): ExpertEffects {
	if (value === "berry" || value === "ing" || value === "skill") {
		return value;
	}
	return "berry";
}

function clampFieldBonusByField(value: unknown): Record<string, number> {
	const ret: Record<string, number> = {};
	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		return ret;
	}
	for (const [key, entry] of Object.entries(value)) {
		const index = Number(key);
		if (
			!Number.isInteger(index) ||
			index < noFavoriteFieldIndex ||
			index >= fieldsData.length ||
			String(index) !== key
		) {
			continue;
		}
		if (typeof entry === "number" && Number.isFinite(entry) && entry >= 0) {
			ret[key] = entry;
		}
	}
	return ret;
}
