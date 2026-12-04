// アイコン表示の薄いラッパー。描画そのものは上流の SVG コンポーネントに任せる。
// ポケモン・食材のアイコンは上流（nitoyon/pokesleep-tool）の自作 SVG で、
// submodule 経由で import するだけ（ダウンロード不要・オフライン可）。
// 料理画像だけは public/dishes/ にバンドルした外部画像を使う。
// サブスキルバッジは自作の小さい色付きチップ（メインスキルは対象外）。
import Box from "@mui/material/Box";
import React from "react";
import {
	IngredientIcon,
	PokemonIcon,
	PokemonIv,
	type IngredientName,
} from "../calc/upstream";
import {
	getSubSkillBadge,
	type SubSkillRarity,
} from "../data/subSkillBadges";
import { subSkillLabel } from "../data/names";

/**
 * サブスキルのレアリティ色。上流の SubSkillControl.tsx と同じ配色
 * （金 #fbe778 / 青 #d3e9f7 / 白 #f3f3f3）。淡い背景＋濃い文字の
 * 固定色なので、ライト・ダークどちらのテーマでも読める。
 */
export const SUBSKILL_RARITY_STYLE: Record<
	SubSkillRarity,
	{ background: string; borderColor: string }
> = {
	gold: { background: "#fbe778", borderColor: "#c19255" },
	blue: { background: "#d3e9f7", borderColor: "#5e7da0" },
	white: { background: "#f3f3f3", borderColor: "#999999" },
};

/**
 * サブスキルの短縮バッジ（自作アイコン風チップ）。
 * 短縮ラベルと金・青・白の色で示し、正式名は title / aria-label に残す。
 * 未知の名前の場合は何も表示しない。
 */
export function SubSkillBadge({
	name,
}: {
	name: string;
}): React.JSX.Element | null {
	const badge = getSubSkillBadge(name);
	if (badge === null) {
		return null;
	}
	const style = SUBSKILL_RARITY_STYLE[badge.rarity];
	return (
		<Box
			component="span"
			data-rarity={badge.rarity}
			title={subSkillLabel(name)}
			aria-label={subSkillLabel(name)}
			sx={{
				display: "inline-flex",
				alignItems: "center",
				flexShrink: 0,
				padding: "1px 6px",
				border: `1px solid ${style.borderColor}`,
				borderRadius: "0.4rem",
				background: style.background,
				color: "#212121",
				fontSize: "0.75rem",
				fontWeight: 700,
				lineHeight: 1.6,
				whiteSpace: "nowrap",
			}}
		>
			{badge.short}
		</Box>
	);
}

/** 料理画像の URL。Vite は public/ をそのまま dist に写す。 */
export function dishImageUrl(image: string): string {
	const base = import.meta.env.BASE_URL || "/";
	return `${base}dishes/${image}`;
}

/**
 * 上流のアイコンデータにない図鑑番号。
 * 710 バケッチャ / 711 パンプジン / 849 エレズン（=ストリンダー）の3匹だけ、
 * Serebii のポケモンスリープ顔アイコンで補う。他のポケモンでは使わない。
 */
const SEREBII_FALLBACK_DEX = new Set([710, 711, 849]);

export function serebiiIconUrl(dex: number): string {
	return `https://www.serebii.net/pokemonsleep/pokemon/icon/${dex
		.toString()
		.padStart(3, "0")}.png`;
}

/**
 * ポケモンの顔アイコン。既定は上流の SVG アイコン。
 * 上流にデータがない3匹だけ Serebii の画像を使い、読み込めなければ
 * 上流の灰色プレースホルダーにフォールバックする。
 */
export function PokemonIconView({
	idForm,
	size = 40,
	label,
}: {
	idForm: number;
	size?: number;
	label?: string;
}): React.JSX.Element {
	const [imgFailed, setImgFailed] = React.useState(false);
	const dex = PokemonIv.getIdByIdForm(idForm);
	if (SEREBII_FALLBACK_DEX.has(dex) && !imgFailed) {
		return (
			<Box
				component="img"
				src={serebiiIconUrl(dex)}
				alt={label ?? ""}
				width={size}
				height={size}
				onError={() => setImgFailed(true)}
				sx={{
					border: "1px solid #999",
					borderRadius: "8px",
					display: "block",
					flexShrink: 0,
				}}
			/>
		);
	}
	return <PokemonIcon idForm={idForm} shiny={false} size={size} />;
}

/** 食材アイコン。上流の SVG を指定サイズで表示する。 */
export function IngredientIconView({
	name,
	size = 24,
	label,
}: {
	name: IngredientName;
	size?: number;
	label?: string;
}): React.JSX.Element {
	return (
		<Box
			component="span"
			role="img"
			aria-label={label ?? name}
			title={label ?? name}
			sx={{
				display: "inline-flex",
				flexShrink: 0,
				"& svg": { width: size, height: size },
			}}
		>
			<IngredientIcon name={name} />
		</Box>
	);
}

/** 料理画像。読み込めなければ何も表示しない（壊れた画像を出さない）。 */
export function DishImage({
	image,
	title,
	size = 64,
}: {
	image?: string;
	title: string;
	size?: number;
}): React.JSX.Element | null {
	const [failed, setFailed] = React.useState(false);
	if (image === undefined || failed) {
		return null;
	}
	return (
		<Box
			component="img"
			src={dishImageUrl(image)}
			alt={title}
			width={size}
			height={size}
			onError={() => setFailed(true)}
			sx={{ objectFit: "contain", display: "block", flexShrink: 0 }}
		/>
	);
}
