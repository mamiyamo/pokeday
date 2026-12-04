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
export { default as PokemonIv } from "../../upstream/src/util/PokemonIv";
export type { IngredientType } from "../../upstream/src/util/PokemonIv";
export {
	default as PokemonStrength,
	recipeLevelBonus,
} from "../../upstream/src/util/PokemonStrength";
export {
	createStrengthParameter,
	noFavoriteFieldIndex,
	type StrengthParameter,
} from "../../upstream/src/util/StrengthParameter";
export { default as SubSkill } from "../../upstream/src/util/SubSkill";
export {
	default as SubSkillList,
	type SubSkillListProps,
} from "../../upstream/src/util/SubSkillList";
export { AlwaysTap } from "../../upstream/src/util/Energy";
export { getIngredientDrawIngredients } from "../../upstream/src/util/MainSkill";
export { getEventBonus } from "../../upstream/src/data/events";
export {
	IngredientNames,
	type IngredientName,
} from "../../upstream/src/data/pokemons";
export { PokemonBoxItem } from "../../upstream/src/util/Box/PokemonBox";
export { default as upstreamEvents } from "../../upstream/src/data/events";
