// 上流（nitoyon/pokesleep-tool）への依存はこのファイル経由でのみ行う。
// 上流のリネーム・移動はここで吸収する。Pokeday の計算コードはこのアダプタ以外から
// upstream/ を直接 import しないこと。
//
// ピン留め: upstream/ は nitoyon/pokesleep-tool の git submodule。
// 更新するときは submodule のコミットを上げるだけでよい。
// 吸収済みの差分（2026-12-02 時点の上流 b3688fda に対して）:
// - StrengthParameter が別ファイル（upstream/src/util/StrengthParameter.ts）に分割された
// - PokemonBoxItem が upstream/src/util/Box/PokemonBox.ts に移動した
// - IngredientType が upstream/src/util/PokemonIv.ts に移動した（旧 Pokeday は PokemonRp から import していた）
// - useSkillPity は上流から削除された。PokemonStrength.calculate() では使われて
//   いなかったため、Pokeday 側では落としてある（実効するのは pityProc、既定 true）

export { default as Nature } from "../../upstream/src/util/Nature";
import PokemonIv from "../../upstream/src/util/PokemonIv";
export { default as PokemonIv } from "../../upstream/src/util/PokemonIv";
export type { IngredientType } from "../../upstream/src/util/PokemonIv";
export {
	calculateBerryBurstStrength,
	default as PokemonStrength,
	getBerryBurstTeam,
	recipeLevelBonus,
} from "../../upstream/src/util/PokemonStrength";
export {
	createStrengthParameter,
	noFavoriteFieldIndex,
	normalizeStrengthParameter,
	type BerryBurstTeam,
	type BerryBurstTeamMember,
	type ExpertEffects,
	type StrengthParameter,
} from "../../upstream/src/util/StrengthParameter";
export {
	default as fieldsData,
	getFavoriteBerries,
	isExpertField,
	type FieldData,
} from "../../upstream/src/data/fields";
export { PokemonTypes, type PokemonType } from "../../upstream/src/data/pokemons";
export { default as SubSkill } from "../../upstream/src/util/SubSkill";
export {
	default as SubSkillList,
	type SubSkillListProps,
} from "../../upstream/src/util/SubSkillList";
export { AlwaysTap, NoTap } from "../../upstream/src/util/Energy";
export {
	default as Energy,
	type EnergyResult,
} from "../../upstream/src/util/Energy";
export { ingredientStrength } from "../../upstream/src/util/PokemonRp";
export {
	berryJuiceRate,
	getIngredientDrawIngredients,
	getMaxSkillLevel,
	getSkillSubValue,
	getSkillValue,
	VersatileCandidates,
	type MainSkillName,
} from "../../upstream/src/util/MainSkill";
export { getEventBonus } from "../../upstream/src/data/events";
export {
	IngredientNames,
	type IngredientName,
	type PokemonData,
} from "../../upstream/src/data/pokemons";
export { default as pokemonsData } from "../../upstream/src/data/pokemons";
export { PokemonBoxItem, deserializeBoxItem } from "../../upstream/src/util/Box/PokemonBox";
export { default as upstreamEvents } from "../../upstream/src/data/events";
export { IngredientTypes } from "../../upstream/src/util/PokemonIv";
export {
	default as PokemonIcon,
	createIconElements,
} from "../../upstream/src/ui/IvCalc/PokemonIcon";
export { default as PokemonIconData } from "../../upstream/src/ui/IvCalc/PokemonIconData";
export { default as IngredientIcon } from "../../upstream/src/ui/IvCalc/IngredientIcon";

/**
 * ポケモン名（英語キー）から idForm を求める。
 * PokemonIv のコンストラクタが名前から図鑑番号・フォームを解決する。
 * フォーム違い（ヒスイなど）は idForm にエンコードされたまま返す。
 * 上流の PokemonIcon は idForm を受け取り、フォーム専用データがなければ
 * 図鑑番号にフォールバックする。
 */
export function pokemonIdFormByName(pokemonName: string): number {
	return new PokemonIv({
		pokemonName,
		level: 1,
		skillLevel: 1,
		ingredient: "AAA",
	}).idForm;
}

/**
 * サブスキルの解放レベル（上流が正）。
 * 出典: upstream/src/util/SubSkillList.ts の SubSkillListProps
 * （lv10 / lv25 / lv50 / lv70 / lv80）と getActiveSubSkills(level)。
 * 旧コードで使われていた [10, 25, 50, 75, 100] は古い仕様で、
 * lv75 / lv100 は上流の SubSkillList には存在しない（コンストラクタで無視される）。
 */
export const SUBSKILL_UNLOCK_LEVELS = [10, 25, 50, 70, 80] as const;
export type SubSkillUnlockLevel = (typeof SUBSKILL_UNLOCK_LEVELS)[number];
