// 表示名の日本語マップ。上流の i18n JSON を直接読む（ハードコードしない）。
// 必要なのは食材名・ポケモン名・イベント名・メインスキル名・
// フィールド名・タイプ名。
import ingredientDataJa from "../../upstream/src/i18n/ja/data.json";
import commonJa from "../../upstream/src/i18n/ja/common.json";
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

// フィールド名（上流 i18n の area 配列。フィールド index と同じ並び）。
export const fieldNameJa: string[] = (() => {
	const area = (commonJa as { area?: unknown }).area;
	if (!Array.isArray(area)) {
		return [];
	}
	return area.filter((x): x is string => typeof x === "string");
})();

export const pokemonTypeNameJa: StringMap = asStringMap(
	(ingredientDataJa as { types?: unknown }).types,
);

export function fieldLabel(index: number): string {
	return fieldNameJa[index] ?? `フィールド${index + 1}`;
}

export function pokemonTypeLabel(name: string): string {
	return pokemonTypeNameJa[name] ?? name;
}

export function ingredientLabel(name: string): string {
	return ingredientNameJa[name] ?? name;
}

export function pokemonLabel(name: string): string {
	return pokemonNameJa[name] ?? name;
}

/**
 * ボックス項目の表示名。ニックネームが付いているポケモンは
 * 種族名よりニックネームを優先する。
 */
export function boxItemLabel(item: {
	nickname: string;
	iv: { pokemonName: string };
}): string {
	return item.nickname !== ""
		? item.nickname
		: pokemonLabel(item.iv.pokemonName);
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
