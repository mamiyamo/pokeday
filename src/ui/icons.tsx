// アイコン表示の薄いラッパー。描画そのものは上流の SVG コンポーネントに任せる。
// ポケモン・食材のアイコンは上流（nitoyon/pokesleep-tool）の自作 SVG で、
// submodule 経由で import するだけ（ダウンロード不要・オフライン可）。
// 料理画像だけは public/dishes/ にバンドルした外部画像を使う。
import Box from "@mui/material/Box";
import React from "react";
import {
	IngredientIcon,
	PokemonIcon,
	PokemonIv,
	type IngredientName,
} from "../calc/upstream";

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
	image: string;
	title: string;
	size?: number;
}): React.JSX.Element | null {
	const [failed, setFailed] = React.useState(false);
	if (failed) {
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
