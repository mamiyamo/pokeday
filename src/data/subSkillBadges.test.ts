// サブスキルバッジ定義のテスト：上流の全サブスキルにバッジがあること、
// レアリティが上流と一致すること、ユーザーの指定した略称がそのまま使われていること。
import { describe, expect, test } from "vitest";
import { SubSkill } from "../calc/upstream";
import {
	SUBSKILL_SHORT_LABELS,
	getSubSkillBadge,
} from "./subSkillBadges";

describe("getSubSkillBadge", () => {
	test("上流の全サブスキルに短縮ラベルとレアリティがある", () => {
		for (const name of SubSkill.allSubSkillNames) {
			const badge = getSubSkillBadge(name);
			expect(badge, `${name} にバッジがない`).not.toBeNull();
			expect(badge?.short).not.toBe("");
			expect(badge?.rarity).toMatch(/^(gold|blue|white)$/);
		}
		// 定義の数も上流と一致する（片方だけ増えたら気づける）。
		expect(Object.keys(SUBSKILL_SHORT_LABELS)).toHaveLength(
			SubSkill.allSubSkillNames.length,
		);
	});

	test("レアリティは上流の isGold / isBlue / isWhite と一致する", () => {
		for (const name of SubSkill.allSubSkillNames) {
			const skill = new SubSkill(name);
			const badge = getSubSkillBadge(name);
			const expected = skill.isGold
				? "gold"
				: skill.isBlue
					? "blue"
					: "white";
			expect(badge?.rarity).toBe(expected);
		}
	});

	test("ユーザーの指定した略称がそのまま使われている", () => {
		expect(getSubSkillBadge("Helping Bonus")?.short).toBe("おてボ");
		expect(getSubSkillBadge("Berry Finding S")?.short).toBe("きのS");
		expect(getSubSkillBadge("Energy Recovery Bonus")?.short).toBe("げんボ");
		expect(getSubSkillBadge("Sleep EXP Bonus")?.short).toBe("睡ボ");
		expect(getSubSkillBadge("Inventory Up L")?.short).toBe("所持L");
		expect(getSubSkillBadge("Skill Trigger M")?.short).toBe("スキ確M");
		expect(getSubSkillBadge("Skill Level Up M")?.short).toBe("スキlvM");
		expect(getSubSkillBadge("Ingredient Finder M")?.short).toBe("食確M");
		expect(getSubSkillBadge("Helping Speed M")?.short).toBe("スピM");
		expect(getSubSkillBadge("Helping Speed S")?.short).toBe("スピS");
	});

	test("未知の名前は null", () => {
		expect(getSubSkillBadge("存在しないサブスキル")).toBeNull();
		expect(getSubSkillBadge("")).toBeNull();
	});
});
