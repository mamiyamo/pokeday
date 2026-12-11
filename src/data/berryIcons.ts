// きのみアイコン対応表（タイプ → public/berries/ のファイル名と日本語名）。
// tools/fetch-berry-icons.py が生成する。手で編集しないこと。
// 出所: ポケモンスリープ攻略・検証Wiki*「きのみ」のゲーム内画像。
import type { PokemonType } from "../calc/upstream";

export const BERRY_ICON_FILES: Readonly<Record<PokemonType, string>> = {
	normal: "persimberry.webp", // キーのみ
	fire: "leppaberry.webp", // ヒメリのみ
	water: "oranberry.webp", // オレンのみ
	electric: "grepaberry.webp", // ウブのみ
	grass: "durinberry.webp", // ドリのみ
	ice: "rawstberry.webp", // チーゴのみ
	fighting: "cheriberry.webp", // クラボのみ
	poison: "chestoberry.webp", // カゴのみ
	ground: "figyberry.webp", // フィラのみ
	flying: "pamtreberry.webp", // シーヤのみ
	psychic: "magoberry.webp", // マゴのみ
	bug: "lumberry.webp", // ラムのみ
	rock: "sitrusberry.webp", // オボンのみ
	ghost: "blukberry.webp", // ブリーのみ
	dragon: "yacheberry.webp", // ヤチェのみ
	dark: "wikiberry.webp", // ウイのみ
	steel: "belueberry.webp", // ベリブのみ
	fairy: "pechaberry.webp", // モモンのみ
};

/** きのみの日本語名（タイプ順）。 */
export const BERRY_NAME_JA: Readonly<Record<PokemonType, string>> = {
	normal: "キーのみ",
	fire: "ヒメリのみ",
	water: "オレンのみ",
	electric: "ウブのみ",
	grass: "ドリのみ",
	ice: "チーゴのみ",
	fighting: "クラボのみ",
	poison: "カゴのみ",
	ground: "フィラのみ",
	flying: "シーヤのみ",
	psychic: "マゴのみ",
	bug: "ラムのみ",
	rock: "オボンのみ",
	ghost: "ブリーのみ",
	dragon: "ヤチェのみ",
	dark: "ウイのみ",
	steel: "ベリブのみ",
	fairy: "モモンのみ",
};
