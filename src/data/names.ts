// 表示名の日本語マップ。上流の i18n JSON を直接読む（ハードコードしない）。
// 必要なのは食材名・ポケモン名・イベント名・メインスキル名だけ。
import ingredientDataJa from "../../upstream/src/i18n/ja/data.json";
import eventNamesJa from "../../upstream/src/i18n/ja/events.json";
import pokemonNamesJa from "../../upstream/src/i18n/ja/pokemons.json";
import skillNamesJa from "../../upstream/src/i18n/ja/skills.json";

type StringMap = Record<string, string>;

function asStringMap(value: unknown): StringMap {
	if (typeof value !== "object" || value === null) {
		return {};
	}
	const ret: StringMap = {};
	for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
		if (typeof val === "string") {
			ret[key] = val;
		}
	}
	return ret;
}

export const ingredientNameJa: StringMap = asStringMap(
	(ingredientDataJa as { ingredients?: unknown }).ingredients,
);

export const pokemonNameJa: StringMap = asStringMap(
	(pokemonNamesJa as { pokemons?: unknown }).pokemons,
);

// ポケモン名（英語キー）の全一覧。手入力フォームの選択肢に使う。
export const pokemonNameList: string[] = Object.keys(pokemonNameJa);

export const natureNameJa: StringMap = asStringMap(
	(ingredientDataJa as { natures?: unknown }).natures,
);

export const subSkillNameJa: StringMap = asStringMap(
	(ingredientDataJa as { subskill?: unknown }).subskill,
);

export const eventNameJa: StringMap = asStringMap(
	(eventNamesJa as { events?: unknown }).events,
);

// メインスキル名は skills.json の {スキル名: {name: 日本語名, ...}} 形式。
export const mainSkillNameJa: StringMap = (() => {
	const skills = (skillNamesJa as { skills?: unknown }).skills;
	if (typeof skills !== "object" || skills === null) {
		return {};
	}
	const ret: StringMap = {};
	for (const [key, val] of Object.entries(skills as Record<string, unknown>)) {
		if (typeof val === "object" && val !== null) {
			const name = (val as { name?: unknown }).name;
			if (typeof name === "string") {
				ret[key] = name;
			}
		}
	}
	return ret;
})();

export function ingredientLabel(name: string): string {
	return ingredientNameJa[name] ?? name;
}

export function pokemonLabel(name: string): string {
	return pokemonNameJa[name] ?? name;
}

export function eventLabel(name: string): string {
	if (name === "none") {
		return "なし";
	}
	return eventNameJa[name] ?? name;
}

export function natureLabel(name: string): string {
	return natureNameJa[name] ?? name;
}

export function subSkillLabel(name: string): string {
	return subSkillNameJa[name] ?? name;
}

export function mainSkillLabel(name: string): string {
	return mainSkillNameJa[name] ?? name;
}
