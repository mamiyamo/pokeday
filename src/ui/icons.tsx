// アイコン表示の薄いラッパー。
// ポケモンの顔アイコンは、ポケモンスリープ攻略・検証Wiki*のゲーム内アイコンを
// public/pokemon/ に同梱した画像を使う（tools/fetch-pokemon-icons.py で取得）。
// Wiki にアイコンがない1件だけ、上流の SVG アイコンにフォールバックする。
// 食材のアイコンは上流（nitoyon/pokesleep-tool）の自作 SVG で、
// submodule 経由で import するだけ（ダウンロード不要・オフライン可）。
// 料理画像も public/dishes/ にバンドルした外部画像を使う。
// サブスキルバッジは自作の小さい色付きチップ（メインスキルは対象外）。
import Box from "@mui/material/Box";
import React from "react";
import {
	IngredientIcon,
	Nature,
	PokemonIcon,
	type IngredientName,
} from "../calc/upstream";
import { POKEMON_ICON_FILES } from "../data/pokemonIcons";
import {
	getSubSkillBadge,
	type SubSkillRarity,
} from "../data/subSkillBadges";
import { ingredientLabel, natureLabel, subSkillLabel } from "../data/names";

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
export const SubSkillBadge = React.memo(function SubSkillBadge({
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
});

/**
 * 性格の効果の短縮表記。アップは短縮ラベル＋▲、ダウンは短縮ラベル＋▼で示す
 * （例：食材▲スピ▼）。短縮ラベルはゲーム・コミュニティの通称：
 * 元気（げんき回復量）/ EXP / スピ（おてつだいスピード）/
 * 食材（食材確率）/ スキル（スキル確率）。
 * アップ・ダウンの判定は上流 Nature の upEffect / downEffect を使う
 * （ミントで無効化されている場合は上流側で "No effect" になる）。
 * 補正なし（中立・ミント）は「—」。正式名と効果の説明は title / aria-label。
 */
const NATURE_EFFECT_LABELS: Record<
	string,
	{ short: string; full: string }
> = {
	"Energy recovery": { short: "元気", full: "げんき回復量" },
	"EXP gains": { short: "EXP", full: "EXP" },
	"Speed of help": { short: "スピ", full: "おてつだいスピード" },
	"Ingredient finding": { short: "食材", full: "食材確率" },
	"Main skill chance": { short: "スキル", full: "スキル確率" },
};

export const NatureEffectView = React.memo(function NatureEffectView({
	nature,
}: {
	nature: Nature;
}): React.JSX.Element {
	const up = NATURE_EFFECT_LABELS[nature.upEffect];
	const down = NATURE_EFFECT_LABELS[nature.downEffect];
	const name = natureLabel(nature.name);
	const parts: string[] = [];
	if (up !== undefined) {
		parts.push(`${up.full}アップ`);
	}
	if (down !== undefined) {
		parts.push(`${down.full}ダウン`);
	}
	// ミント使用時は upEffect / downEffect が両方 "No effect" になる
	// （上流の hasEffect がミントで false を返す）ため、parts は空になる。
	const title =
		parts.length > 0
			? `${name}（${parts.join("・")}）`
			: `${name}（補正なし${nature.mint ? "・ミント" : ""}）`;
	return (
		<Box
			component="span"
			role="img"
			aria-label={title}
			title={title}
			sx={{ whiteSpace: "nowrap", fontSize: "0.85rem" }}
		>
			{up !== undefined ? `${up.short}▲` : ""}
			{down !== undefined ? `${down.short}▼` : ""}
			{up === undefined && down === undefined ? "—" : ""}
		</Box>
	);
});

/** 料理画像の URL。Vite は public/ をそのまま dist に写す。 */
export function dishImageUrl(image: string): string {
	const base = import.meta.env.BASE_URL || "/";
	return `${base}dishes/${image}`;
}

/** ポケモン顔アイコンの URL。Vite は public/ をそのまま dist に写す。 */
export function pokemonIconUrl(file: string): string {
	const base = import.meta.env.BASE_URL || "/";
	return `${base}pokemon/${file}`;
}

/**
 * ポケモンの顔アイコン。原則は同梱した Wiki の顔アイコン画像。
 * 対応表にない idForm（Wiki にアイコンがない1件と未知の値）は
 * 上流の SVG アイコンにフォールバックする。画像の読み込みに
 * 失敗した場合も同様にフォールバックする。
 */
export const PokemonIconView = React.memo(function PokemonIconView({
	idForm,
	size = 40,
	label,
}: {
	idForm: number;
	size?: number;
	label?: string;
}): React.JSX.Element {
	const [failedIdForm, setFailedIdForm] = React.useState<number | null>(
		null,
	);
	const file = POKEMON_ICON_FILES[idForm];
	if (file !== undefined && failedIdForm !== idForm) {
		return (
			<Box
				component="img"
				src={pokemonIconUrl(file)}
				alt={label ?? ""}
				width={size}
				height={size}
				onError={() => setFailedIdForm(idForm)}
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
});

/** 食材アイコン。上流の SVG を指定サイズで表示する。 */
export const IngredientIconView = React.memo(function IngredientIconView({
	name,
	size = 24,
	label,
	title,
	dimmed = false,
}: {
	name: IngredientName;
	size?: number;
	label?: string;
	/** ツールチップ。未指定なら label（無ければ名前）を使う。 */
	title?: string;
	/** 未解放の食材スロットなど、薄く表示する。 */
	dimmed?: boolean;
}): React.JSX.Element {
	return (
		<Box
			component="span"
			role="img"
			aria-label={label ?? name}
			title={title ?? label ?? name}
			sx={{
				display: "inline-flex",
				flexShrink: 0,
				opacity: dimmed ? 0.35 : undefined,
				"& svg": { width: size, height: size },
			}}
		>
			<IngredientIcon name={name} />
		</Box>
	);
});

/**
 * ランダム食材アイコン。スキルで全食材からランダムに得られる分を
 * まとめて表示するための、グレーの丸に「？」のアイコン。
 * 食材アイコンと同じ大きさ・並びで使う。
 */
export const RandomIngredientIconView = React.memo(
	function RandomIngredientIconView({
		size = 24,
		label = "ランダムな食材",
		title,
	}: {
		size?: number;
		label?: string;
		/** ツールチップ。未指定なら label を使う。 */
		title?: string;
	}): React.JSX.Element {
		return (
			<Box
				component="span"
				role="img"
				aria-label={label}
				title={title ?? label}
				sx={{
					display: "inline-flex",
					alignItems: "center",
					justifyContent: "center",
					flexShrink: 0,
					width: size,
					height: size,
					borderRadius: "50%",
					backgroundColor: "#9e9e9e",
					color: "#fff",
					fontSize: size * 0.68,
					fontWeight: 700,
					lineHeight: 1,
					userSelect: "none",
				}}
			>
				？
			</Box>
		);
	},
);

/** 食材スロットの解放レベル（1枠目=Lv1、2枠目=Lv30、3枠目=Lv60）。 */
export const INGREDIENT_SLOT_UNLOCK_LEVELS = [1, 30, 60];

/**
 * 特定のポケモンの食材スロットのアイコン列。スロット順にアイコンを
 * 並べ、ポケモンのレベルが解放レベルに届いていないスロットは薄く
 * 表示する（title に「Lv○○で解放」と出す）。レシピの必要食材など、
 * ポケモンの解放状態と無関係な表示には使わないこと。
 */
export const IngredientSlotsView = React.memo(function IngredientSlotsView({
	names,
	level,
	size,
}: {
	names: IngredientName[];
	level: number;
	size: number;
}): React.JSX.Element {
	return (
		<Box sx={{ display: "inline-flex", alignItems: "center", gap: 0.25 }}>
			{names.map((name, slotIndex) => {
				const unlockLevel =
					INGREDIENT_SLOT_UNLOCK_LEVELS[slotIndex] ?? 1;
				const locked = level < unlockLevel;
				const label = ingredientLabel(name);
				return (
					<IngredientIconView
						key={`${name}:${slotIndex}`}
						name={name}
						size={size}
						label={label}
						dimmed={locked}
						title={
							locked
								? `${label}（Lv${unlockLevel}で解放）`
								: undefined
						}
					/>
				);
			})}
		</Box>
	);
});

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
