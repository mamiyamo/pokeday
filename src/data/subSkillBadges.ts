// サブスキルの短縮バッジ定義。唯一の定義元。
// 短縮ラベルは pokeday 独自のもの（ユーザーの指定をそのまま使う）。
// レアリティ（金・青・白）は上流の SubSkill クラス（isGold / isBlue / isWhite）
// から導くので、上流でレアリティが変わればここも自動で追従する。
// 上流にサブスキルが追加された場合、短縮ラベルが未定義だと getSubSkillBadge が
// null を返し、テスト（全サブスキルにバッジがあること）が落ちて気づける。
import { SubSkill } from "../calc/upstream";

export type SubSkillRarity = "gold" | "blue" | "white";

/** 上流のサブスキル英語名 → 短縮ラベル。 */
export const SUBSKILL_SHORT_LABELS: Readonly<Record<string, string>> = {
	"Helping Bonus": "おてボ",
	"Berry Finding S": "きのS",
	"Energy Recovery Bonus": "げんボ",
	"Sleep EXP Bonus": "睡ボ",
	"Dream Shard Bonus": "ゆめボ",
	"Research EXP Bonus": "リサボ",
	"Skill Level Up M": "スキlvM",
	"Skill Level Up S": "スキlvS",
	"Skill Trigger M": "スキ確M",
	"Skill Trigger S": "スキ確S",
	"Ingredient Finder M": "食確M",
	"Ingredient Finder S": "食確S",
	"Inventory Up L": "所持L",
	"Inventory Up M": "所持M",
	"Inventory Up S": "所持S",
	"Helping Speed M": "おて速M",
	"Helping Speed S": "おて速S",
};

export interface SubSkillBadgeInfo {
	/** バッジに表示する短縮ラベル。 */
	short: string;
	/** 金・青・白（上流の SubSkill から導いたもの）。 */
	rarity: SubSkillRarity;
}

/**
 * サブスキル（英語名）のバッジ情報を返す。短縮ラベルが未定義の名前や
 * 上流に存在しない名前の場合は null。
 */
export function getSubSkillBadge(name: string): SubSkillBadgeInfo | null {
	const short = SUBSKILL_SHORT_LABELS[name];
	if (short === undefined) {
		return null;
	}
	let skill: SubSkill;
	try {
		skill = new SubSkill(name as never);
	} catch {
		return null;
	}
	const rarity: SubSkillRarity = skill.isGold
		? "gold"
		: skill.isBlue
			? "blue"
			: "white";
	return { short, rarity };
}
