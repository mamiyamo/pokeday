import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import AppBar from "@mui/material/AppBar";
import Accordion from "@mui/material/Accordion";
import AccordionDetails from "@mui/material/AccordionDetails";
import AccordionSummary from "@mui/material/AccordionSummary";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import Container from "@mui/material/Container";
import FormControl from "@mui/material/FormControl";
import FormControlLabel from "@mui/material/FormControlLabel";
import InputLabel from "@mui/material/InputLabel";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Select from "@mui/material/Select";
import Switch from "@mui/material/Switch";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Toolbar from "@mui/material/Toolbar";
import Typography from "@mui/material/Typography";
import { useMediaQuery, useTheme } from "@mui/material";
import React from "react";
import {
	calculateMinimumWorkDaysDetail,
	createPokedayHelpParameterWith,
	defaultIngredientBaselinePokemonConfig,
	filterEnabledIngredients,
	getAwakeAsleepWindow,
	getDailyIngredientDetailMap,
	getDailyIngredientDetailMapWithStrengthParameter,
	getIngredientBaselineDetailMaps,
	getRecipeFinalEnergy,
	ingredientBaselineSources,
	type IngredientBaselineDetailMaps,
	type IngredientBaselinePokemonConfig,
	type PokedayIngredientDailyDetail,
} from "../calc/Pokeday";
import {
	calculateBoxRecipeResult,
	getIngredientSlotNames,
	loadAutoTeams,
	loadBoxEntries,
	loadIngredientEnabled,
	loadManualTeams,
	migrateAutoTeams,
	migrateManualTeams,
	pruneAutoTeams,
	pruneManualTeams,
	resolveAutoTeam,
	resolveManualTeam,
	saveAutoTeams,
	saveBoxEntries,
	saveIngredientEnabled,
	saveManualTeams,
	selectRecipeTeam,
	setIngredientEnabled,
	RECIPE_TEAM_SIZE,
	type AutoTeams,
	type BoxDetailMaps,
	type BoxEntry,
	type BoxRecipeResult,
	type ManualTeams,
	type RecipeIngredientEnabled,
} from "../calc/box";
import BoxView from "./BoxView";
import {
	loadHelpSettings,
	saveHelpSettings,
	type PokedayHelpSettings,
} from "../calc/settings";
import {
	createStrengthParameter,
	pokemonIdFormByName,
	upstreamEvents,
	NoTap,
	type IngredientName,
	type PokemonBoxItem,
	type StrengthParameter,
} from "../calc/upstream";
import {
	getRecipesByIngredient,
	pokedayRecipeGroups,
	type PokedayRecipe,
} from "../data/pokedayRecipes";
import { eventLabel, ingredientLabel, pokemonLabel } from "../data/names";
import {
	DishImage,
	IngredientIconView,
	PokemonIconView,
	SubSkillBadge,
} from "./icons";
import NumericTextField from "./NumericTextField";

/** タップ頻度の選択肢（上流の TapFrequencyControl と同じ刻み）。
 * 1=常時タップ、0=タップなし、それ以外は分単位。 */
const TAP_FREQUENCY_OPTIONS: { value: number; label: string }[] = [
	{ value: 1, label: "常時タップ" },
	{ value: 30, label: "30分ごと" },
	{ value: 60, label: "1時間ごと" },
	{ value: 120, label: "2時間ごと" },
	{ value: 180, label: "3時間ごと" },
	{ value: 300, label: "5時間ごと" },
	{ value: 0, label: "タップなし" },
];

function formatNumber(value: number): string {
	return Math.round(value).toLocaleString("ja-JP");
}

function formatDays(value: number): string {
	const days = Math.floor(value);
	const hours = Math.floor((value - days) * 24);
	const minutes = Math.round(((value - days) * 24 - hours) * 60);
	return `${value.toFixed(2)}日（${days}日${hours}時間${minutes}分）`;
}

/** 自分のチームのメンバー1匹の必要時間（何日（何時間））。 */
function formatTeamHours(hours: number): string {
	return `${(hours / 24).toFixed(2)}日（${hours.toFixed(1)}時間）`;
}

/** 不足の個数（小数1桁、.0 は省く）。 */
function formatShortfallCount(value: number): string {
	const text = value.toFixed(1);
	return text.endsWith(".0") ? text.slice(0, -2) : text;
}

/** 不足1件分の表示（例：ハチミツ 16.9個）。 */
type ShortfallEntry = { label: string; count: number };

function formatShortfall(entries: ShortfallEntry[]): string {
	return entries
		.map((entry) => `${entry.label} ${formatShortfallCount(entry.count)}個`)
		.join("・");
}

type RecipeRow = {
	recipe: PokedayRecipe;
	finalEnergy: number;
	greatSuccessExpectedEnergy: number;
	baselineTotalDays: number | null;
	energyPerDay: number | null;
	boxTotalDays: number | null;
	boxEnergyPerDay: number | null;
	/** 自分のチームに適用したおてつだいボーナスの人数（0-4）。 */
	boxHelpBonusCount: number;
	/** 自分のボックスの稼働効率と基準の差（%）。ボックス未使用時は null。 */
	boxDiffPercent: number | null;
	/** レシピに使われた自分のチーム（アイコン・レベル・食材・必要時間）。 */
	boxTeam: {
		name: string;
		idForm: number;
		level: number;
		ingredientNames: IngredientName[];
		/** 必要時間（時間、0〜24）。0 なら「編成不要」。 */
		hours: number;
		/** このメンバーの不足（不足がある食材だけ）。 */
		shortfall: ShortfallEntry[];
		/** このメンバーの参考エナジー（きのみ＋スキル、稼働時間で按分）。 */
		energy: number;
	}[];
	/** チーム全体の不足（不足がある食材だけ）。 */
	boxShortfall: ShortfallEntry[];
	/**
	 * チーム文脈スキル（おてつだいサポートS・おてつだいブースト）で
	 * 差し引かれた食材（差し引いた食材だけ）。
	 */
	boxTeamSkillBonus: { name: IngredientName; label: string; count: number }[];
	/** 参考エナジーの合計（きのみ＋スキル）。チームが無いとき null。 */
	boxTotalEnergy: number | null;
	/** 1日あたりの参考エナジー。合計稼働日数が出ないとき null。 */
	boxReferenceEnergyPerDay: number | null;
	/** チーム文脈スキルのボーナスエナジー（合計の内数）。 */
	boxTeamSkillBonusEnergy: number;
	/** 手動チームかどうか（false なら自動選択）。 */
	isManual: boolean;
	/** ピッカーに表示中のチーム（枠順のシリアライズ文字列、空き枠は null）。 */
	teamSlots: (string | null)[];
};

/** カード表示の数値1つ分（ラベル＋太字の値）。 */
function RecipeStat({
	label,
	value,
	valueColor,
}: {
	label: string;
	value: string;
	valueColor?: string;
}): React.JSX.Element {
	return (
		<Box>
			<Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
				{label}
			</Typography>
			<Typography
				variant="body1"
				sx={{ fontWeight: 700, color: valueColor }}
			>
				{value}
			</Typography>
		</Box>
	);
}

type TeamPickerProps = {
	row: RecipeRow;
	pickerBoxItems: PokemonBoxItem[];
	recipeSupplyPerDay: (item: PokemonBoxItem, recipe: PokedayRecipe) => number;
	onSlotChange: (
		recipeName: string,
		slotIndex: number,
		value: string,
		currentSlots: (string | null)[],
	) => void;
	onReset: (recipeName: string) => void;
};

/** レシピの5枠チーム選択。元のダイアログと同じくレスポンシブな
 * グリッドに並べ、狭い画面では1列（＝タップしやすい大きさ）になる。 */
const RecipeTeamPicker = React.memo(function RecipeTeamPicker({
	row,
	pickerBoxItems,
	recipeSupplyPerDay,
	onSlotChange,
	onReset,
}: TeamPickerProps): React.JSX.Element {
	return (
		<Box sx={{ mt: 1 }} data-testid={`team-picker-${row.recipe.name}`}>
			<Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
				<Typography variant="subtitle2">チーム選択</Typography>
				{row.isManual && (
					<Chip label="手動" size="small" color="primary" />
				)}
				{row.isManual && (
					<Button
						size="small"
						sx={{ minHeight: 44 }}
						onClick={() => onReset(row.recipe.name)}
					>
						自動に戻す
					</Button>
				)}
			</Box>
			<Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
				枠ごとにポケモンを選べます。何も選ばなければ「自動編成」のチームになります。
			</Typography>
			<Box
				sx={{
					display: "grid",
					gridTemplateColumns: "repeat(auto-fit, minmax(14rem, 1fr))",
					gap: 1,
					mt: 1,
				}}
			>
				{row.teamSlots.map((slotValue, slotIndex) => {
					// 他の枠で選ばれているポケモンは選べない。
					const chosenElsewhere = new Set(
						row.teamSlots.filter((_, index) => index !== slotIndex),
					);
					return (
						<FormControl key={slotIndex} size="small" fullWidth>
							<InputLabel>{`枠${slotIndex + 1}`}</InputLabel>
							<Select
								label={`枠${slotIndex + 1}`}
								value={slotValue ?? ""}
								onChange={(e) =>
									onSlotChange(
										row.recipe.name,
										slotIndex,
										e.target.value,
										row.teamSlots,
									)
								}
							>
								<MenuItem value="">
									<em>なし</em>
								</MenuItem>
								{pickerBoxItems
									.filter((item) => {
										const serialized = item.serialize();
										return (
											serialized === slotValue ||
											!chosenElsewhere.has(serialized)
										);
									})
									.map((item) => (
										<MenuItem
											key={item.serialize()}
											value={item.serialize()}
										>
											<Box
												sx={{
													display: "flex",
													alignItems: "center",
													gap: 1,
													flexWrap: "wrap",
												}}
											>
												<PokemonIconView
													idForm={item.iv.idForm}
													size={28}
													label={pokemonLabel(item.iv.pokemonName)}
												/>
												<Typography variant="body2">
													{pokemonLabel(item.iv.pokemonName)}{" "}
													Lv{item.iv.level}
												</Typography>
												<Box
													sx={{
														display: "flex",
														alignItems: "center",
														gap: 0.25,
													}}
												>
													{getIngredientSlotNames(item.iv).map(
														(name, index) => (
															<IngredientIconView
																key={index}
																name={name}
																size={18}
																label={ingredientLabel(name)}
															/>
														),
													)}
												</Box>
												<Typography variant="body2">
													（
													{recipeSupplyPerDay(item, row.recipe).toFixed(1)}
													個/日）
												</Typography>
											</Box>
										</MenuItem>
									))}
							</Select>
						</FormControl>
					);
				})}
			</Box>
		</Box>
	);
});

type RecipeDetailProps = {
	row: RecipeRow;
	mealCount: 1 | 3;
	baselineDetailMaps: IngredientBaselineDetailMaps;
	/** 食材名→基準ポケモンの idForm（アイコン用）。 */
	baselineIdFormByIngredient: Map<string, number>;
	hasCheckedBoxItems: boolean;
	pickerBoxItems: PokemonBoxItem[];
	recipeSupplyPerDay: (item: PokemonBoxItem, recipe: PokedayRecipe) => number;
	onSlotChange: TeamPickerProps["onSlotChange"];
	onReset: (recipeName: string) => void;
	/** そのレシピの食材 ON/OFF（未記録は ON）。 */
	ingredientEnabled: Partial<Record<string, boolean>>;
	onIngredientToggle: (
		recipeName: string,
		ingredientName: IngredientName,
		enabled: boolean,
	) => void;
};

/** レシピ1品分の詳細：必要食材・基準ポケモン・自分のチーム・チーム選択。
 * 食材はアイコン＋個数が主で、名前はアイコンの説明に入れる。
 * 基準ポケモンの供給量は折りたたみの中に食材アイコン＋個数/日で示す。
 * 自分のチームはメンバーごとに必要時間を何日（何時間）で示す。 */
const RecipeDetail = React.memo(function RecipeDetail({
	row,
	mealCount,
	baselineDetailMaps,
	baselineIdFormByIngredient,
	hasCheckedBoxItems,
	pickerBoxItems,
	recipeSupplyPerDay,
	onSlotChange,
	onReset,
	ingredientEnabled,
	onIngredientToggle,
}: RecipeDetailProps): React.JSX.Element {
	return (
		<Box>
			<Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 0.5 }}>
				レシピボーナス {row.recipe.recipeBonus}%（料理ごとに決まっていて、Lv1エナジーに含まれています）
			</Typography>
			<Box
				sx={{
					display: "flex",
					flexWrap: "wrap",
					gap: 1.5,
					alignItems: "center",
				}}
			>
				{row.recipe.ingredients.map((ingredient) => {
					// OFF の食材は持ち越し（最初から持っている前提）で、
					// 必要数は 0 として計算から外れる。表示も薄くする。
					const enabled = ingredientEnabled[ingredient.name] !== false;
					const requiredCount = enabled
						? ingredient.count * mealCount
						: 0;
					return (
						<Box
							key={ingredient.name}
							sx={{ display: "flex", alignItems: "center", gap: 0.5 }}
							title={`${ingredientLabel(ingredient.name)}×${
								ingredient.count * mealCount
							}`}
						>
							<IngredientIconView
								name={ingredient.name}
								size={22}
								label={ingredientLabel(ingredient.name)}
							/>
							<Box
								sx={{
									display: "flex",
									flexDirection: "column",
									alignItems: "flex-end",
								}}
							>
								<Box
									sx={{
										display: "flex",
										alignItems: "center",
										gap: 0,
									}}
								>
									<Typography
										variant="body2"
										sx={{
											fontWeight: 700,
											opacity: enabled ? 1 : 0.45,
										}}
									>
										×{requiredCount}
									</Typography>
									<Switch
										size="small"
										checked={enabled}
										onChange={(e) =>
											onIngredientToggle(
												row.recipe.name,
												ingredient.name,
												e.target.checked,
											)
										}
										slotProps={{
											input: {
												"aria-label": `${row.recipe.name} ${ingredient.name} collect toggle`,
											},
										}}
										sx={{
											transform: "scale(0.82)",
											ml: -0.6,
											mr: -0.8,
										}}
									/>
								</Box>
								<Typography
									variant="caption"
									color="text.secondary"
									sx={{ lineHeight: 1 }}
								>
									{enabled ? "集める" : "持ち越し"}
								</Typography>
							</Box>
						</Box>
					);
				})}
			</Box>
			{/* 基準ポケモンの供給量は、見たいときだけ開けるよう
				既定では折りたたんでおく。食材アイコン＋個数/日で示す。 */}
			<Accordion
				disableGutters
				elevation={0}
				slotProps={{ transition: { unmountOnExit: true } }}
				sx={{
					mt: 0.5,
					backgroundColor: "transparent",
					"&:before": { display: "none" },
				}}
			>
				<AccordionSummary
					expandIcon={<ExpandMoreIcon />}
					sx={{ px: 0, minHeight: 36, "& .MuiAccordionSummary-content": { my: 0.5 } }}
				>
					<Typography variant="body2" color="text.secondary">
						基準ポケモン
					</Typography>
				</AccordionSummary>
				<AccordionDetails sx={{ px: 0, pt: 0, pb: 0.5 }}>
					<Box
						sx={{
							display: "flex",
							flexWrap: "wrap",
							gap: 1.5,
							alignItems: "center",
						}}
					>
						{row.recipe.ingredients.map((ingredient) => {
							const baselineIdForm = baselineIdFormByIngredient.get(
								ingredient.name,
							);
							const baselineName = pokemonLabel(
								ingredientBaselineSources[ingredient.name]
									?.pokemonName ?? "",
							);
							const supply =
								baselineDetailMaps[ingredient.name]?.[
									ingredient.name
								]?.total;
							return (
								<Box
									key={ingredient.name}
									sx={{
										display: "flex",
										alignItems: "center",
										gap: 0.5,
									}}
									title={`${baselineName}の${ingredientLabel(ingredient.name)}`}
								>
									{baselineIdForm !== undefined && (
										<PokemonIconView
											idForm={baselineIdForm}
											size={24}
											label={baselineName}
										/>
									)}
									<IngredientIconView
										name={ingredient.name}
										size={22}
										label={ingredientLabel(ingredient.name)}
									/>
									<Typography variant="body2">
										{supply === undefined
											? "—"
											: `${supply.toFixed(1)}個/日`}
									</Typography>
								</Box>
							);
						})}
					</Box>
				</AccordionDetails>
			</Accordion>
			{row.boxTeam.length > 0 && (
				<Box sx={{ mt: 0.5 }}>
					{/* ラベルとメンバーを同じ flex 行に入れると、1匹目だけが
						ラベルの分だけ右にずれて他のメンバーと揃わなくなるため、
						ラベルは独立した行にし、メンバーは全員同じ行レイアウトで
						並べる（アイコンも固定サイズの枠で高さを揃える）。 */}
					<Typography variant="body2" color="text.secondary">
						自分のチーム：
						{row.boxHelpBonusCount > 0 &&
							`おてつだいボーナス${row.boxHelpBonusCount}匹分を適用`}
					</Typography>
					{row.boxShortfall.length > 0 && (
						<Typography variant="body2" color="error.main">
							不足：{formatShortfall(row.boxShortfall)}
							（24時間では集め切れません）
						</Typography>
					)}
					{row.boxTeamSkillBonus.length > 0 && (
						<Box
							sx={{
								display: "flex",
								alignItems: "center",
								flexWrap: "wrap",
								gap: 0.5,
								mt: 0.25,
							}}
						>
							<Typography variant="body2" color="text.secondary">
								スキル：
							</Typography>
							{row.boxTeamSkillBonus.map((entry) => (
								<Box
									key={entry.name}
									sx={{ display: "flex", alignItems: "center", gap: 0.25 }}
								>
									<IngredientIconView
										name={entry.name}
										size={18}
										label={entry.label}
									/>
									<Typography variant="body2">
										+{formatShortfallCount(entry.count)}個
									</Typography>
								</Box>
							))}
						</Box>
					)}
					{row.boxTotalEnergy !== null && (
						<Typography
							variant="body2"
							color="text.secondary"
							sx={{ mt: 0.25 }}
						>
							参考エナジー：合計 {formatNumber(row.boxTotalEnergy)}
							{row.boxReferenceEnergyPerDay !== null &&
								`（1日あたり ${formatNumber(row.boxReferenceEnergyPerDay)}）`}
							{row.boxTeamSkillBonusEnergy > 0 &&
								`・スキルボーナス +${formatNumber(row.boxTeamSkillBonusEnergy)}`}
						</Typography>
					)}
					<Box
						sx={{
							display: "flex",
							flexWrap: "wrap",
							gap: 1,
							alignItems: "center",
							mt: 0.25,
						}}
					>
						{row.boxTeam.map((member) => (
							<Box
								key={member.name}
								sx={{ display: "flex", alignItems: "center", gap: 0.5 }}
							>
								<Box
									sx={{
										width: 28,
										height: 28,
										display: "flex",
										alignItems: "center",
										justifyContent: "center",
										flexShrink: 0,
									}}
								>
									<PokemonIconView
										idForm={member.idForm}
										size={28}
										label={member.name}
									/>
								</Box>
								<Typography variant="body2">
									{member.name} Lv{member.level}
								</Typography>
								<Box
									sx={{
										display: "flex",
										alignItems: "center",
										gap: 0.25,
									}}
								>
									{member.ingredientNames.map((name, index) => (
										<IngredientIconView
											key={index}
											name={name}
											size={18}
											label={ingredientLabel(name)}
										/>
									))}
								</Box>
								<Typography variant="body2">
									{member.hours <= 0 ? (
										"編成不要"
									) : (
										<>
											{formatTeamHours(member.hours)}
											{member.shortfall.length > 0 &&
												` +不足${formatShortfall(member.shortfall)}`}
										</>
									)}
								</Typography>
								{member.hours > 0 && (
									<Typography variant="body2" color="text.secondary">
										参考 {formatNumber(member.energy)}
									</Typography>
								)}
							</Box>
						))}
					</Box>
				</Box>
			)}
			{hasCheckedBoxItems && (
				<RecipeTeamPicker
					row={row}
					pickerBoxItems={pickerBoxItems}
					recipeSupplyPerDay={recipeSupplyPerDay}
					onSlotChange={onSlotChange}
					onReset={onReset}
				/>
			)}
		</Box>
	);
});

type RecipeCardProps = RecipeDetailProps & {
	mealCount: 1 | 3;
};

/** 狭い画面（iPhone 13 mini など 375px）用のレシピカード。
 * 横長の表の代わりに、1品ずつカードで見せる。タップで詳細が開く。 */
const RecipeCard = React.memo(function RecipeCard(
	props: RecipeCardProps,
): React.JSX.Element {
	const { row, mealCount } = props;
	const diffText =
		row.boxDiffPercent === null
			? "—"
			: `${row.boxDiffPercent >= 0 ? "+" : ""}${row.boxDiffPercent.toFixed(1)}%`;
	return (
		<Accordion
			disableGutters
			slotProps={{ transition: { unmountOnExit: true } }}
			sx={{
				mb: 1,
				border: 1,
				borderColor: "divider",
				borderRadius: 1,
				"&:before": { display: "none" },
			}}
		>
			<AccordionSummary expandIcon={<ExpandMoreIcon />}>
				<Box sx={{ width: "100%", pr: 1 }}>
					<Box
						sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}
					>
						<DishImage
							image={row.recipe.image}
							title={row.recipe.title}
							size={56}
						/>
						<Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
							{row.recipe.title}
						</Typography>
						{row.isManual && (
							<Chip label="手動" size="small" color="primary" />
						)}
					</Box>
					<Box
						sx={{
							display: "grid",
							gridTemplateColumns: "1fr 1fr",
							gap: 0.5,
							mt: 0.5,
						}}
					>
						<RecipeStat
							label="最終エナジー"
							value={formatNumber(row.finalEnergy * mealCount)}
						/>
						<RecipeStat
							label="稼働効率（基準）"
							value={
								row.energyPerDay === null
									? "—"
									: formatNumber(row.energyPerDay)
							}
						/>
						<RecipeStat
							label="稼働効率（自分）"
							value={
								row.boxEnergyPerDay === null
									? "—"
									: formatNumber(row.boxEnergyPerDay)
							}
						/>
						<RecipeStat
							label="差（自分/基準）"
							value={diffText}
							valueColor={
								row.boxDiffPercent === null
									? undefined
									: row.boxDiffPercent >= 0
										? "success.main"
										: "error.main"
							}
						/>
					</Box>
				</Box>
			</AccordionSummary>
			<AccordionDetails>
				<Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
					合計稼働日数：基準{" "}
					{row.baselineTotalDays === null
						? "—"
						: formatDays(row.baselineTotalDays)}
					／ 自分{" "}
					{row.boxTotalDays === null ? "—" : formatDays(row.boxTotalDays)}
				</Typography>
				<RecipeDetail {...props} />
			</AccordionDetails>
		</Accordion>
	);
});

/** 食材→レシピ逆引きはレシピ定義だけから決まるので、モジュールで一度だけ作る。 */
const RECIPES_BY_INGREDIENT = getRecipesByIngredient();

type DetailMapCompute = (
	item: PokemonBoxItem,
) => Partial<Record<string, PokedayIngredientDailyDetail>>;

/**
 * ボックス全体の供給量マップを、項目単位（id＋シリアライズ文字列）で
 * キャッシュしながら作る。100匹規模で1匹の編集のたびに全員分を
 * 再計算しないため。パラメータが変わったらキャッシュは破棄する。
 */
function useCachedDetailMaps(
	boxEntries: BoxEntry[],
	parameter: StrengthParameter,
	compute: DetailMapCompute,
): BoxDetailMaps {
	const stateRef = React.useRef<{
		parameter: StrengthParameter | null;
		compute: DetailMapCompute | null;
		cache: Map<string, Partial<Record<string, PokedayIngredientDailyDetail>>>;
	}>({ parameter: null, compute: null, cache: new Map() });
	return React.useMemo(() => {
		const state = stateRef.current;
		if (state.parameter !== parameter || state.compute !== compute) {
			state.parameter = parameter;
			state.compute = compute;
			state.cache = new Map();
		}
		const cache = state.cache;
		const maps: BoxDetailMaps = new Map();
		const currentKeys = new Set<string>();
		for (const entry of boxEntries) {
			const key = `${entry.item.id}:${entry.item.serialize()}`;
			currentKeys.add(key);
			let detail = cache.get(key);
			if (detail === undefined) {
				detail = compute(entry.item);
				cache.set(key, detail);
			}
			maps.set(entry.item.id, detail);
		}
		// 編集・削除で残った古いキーは、たまったら掃除する。
		if (cache.size > currentKeys.size + 32) {
			for (const key of [...cache.keys()]) {
				if (!currentKeys.has(key)) {
					cache.delete(key);
				}
			}
		}
		return maps;
	}, [boxEntries, parameter, compute]);
}

/** 食材 ON/OFF が未記録のレシピに渡す空マップ（memo を効かせるため共有する）。 */
const EMPTY_INGREDIENT_ENABLED: Partial<Record<string, boolean>> = {};

export default function PokedayApp(): React.JSX.Element {
	const theme = useTheme();
	const isSmallScreen = useMediaQuery(theme.breakpoints.down("sm"));
	// 既定値は現在のゲーム内最大（レシピレベル70・フィールドボーナス95）。
	// この2つは localStorage に保存していないため、既定値の変更が
	// そのまま全員に効く（保存済みの値に上書きされることはない）。
	const [recipeLevel, setRecipeLevel] = React.useState(70);
	const [fieldBonus, setFieldBonus] = React.useState(95);
	const [event, setEvent] = React.useState("none");
	const [mealCount, setMealCount] = React.useState<1 | 3>(3);
	const [greatSuccessRatePercent, setGreatSuccessRatePercent] = React.useState(10);
	const [baselineConfig, setBaselineConfig] =
		React.useState<IngredientBaselinePokemonConfig>(
			defaultIngredientBaselinePokemonConfig,
		);

	// 料理の最終エナジー用のパラメータ（レシピレベル・フィールド・
	// イベント）。レシピボーナスは料理ごとの値が Lv1 エナジー
	// （baseEnergy）に既に含まれているため、ここでは渡さない
	// （渡しても getRecipeFinalEnergy は読まない。二重計算の防止）。
	// 元気・睡眠スコアは最終エナジーには効かないため既定値のまま。
	const parameter = React.useMemo(
		() =>
			createStrengthParameter({
				recipeLevel,
				fieldBonus,
				event,
				isEnergyAlwaysFull: true,
				sleepScore: 100,
			}),
		[recipeLevel, fieldBonus, event],
	);

	// おてつだいの条件（ステップ1）。localStorage（キー PokedayHelpSettings）
	// に保存する。既定値は従来の固定の前提と同じ。
	const [helpSettings, setHelpSettings] =
		React.useState<PokedayHelpSettings>(() => loadHelpSettings());
	React.useEffect(() => {
		saveHelpSettings(helpSettings);
	}, [helpSettings]);
	const updateHelpSettings = (patch: Partial<PokedayHelpSettings>) => {
		setHelpSettings((prev) => ({ ...prev, ...patch }));
	};
	// おてつだいボーナス人数はここでは 0 に固定する。実際の人数は
	// レシピごとのチーム（自分のボックス）から calculateBoxRecipeResult が
	// 数えて適用する。基準側は基準ポケモンの設定に「おてつだいボーナス」が
	// 無いため常に 0（従来どおり）。睡眠スコアは内部で常に 100
	// （createPokedayHelpParameterWith の既定値）。
	const helpParameter = React.useMemo(
		() =>
			createPokedayHelpParameterWith({
				helpBonusCount: 0,
				baseParameter: {
					event,
					tapFrequencyAwake: helpSettings.tapFrequencyAwake,
					tapFrequencyAsleep: helpSettings.tapFrequencyAsleep,
					isGoodCampTicketSet: helpSettings.isGoodCampTicketSet,
					isEnergyAlwaysFull: helpSettings.isEnergyAlwaysFull,
				},
			}),
		[event, helpSettings],
	);

	const ingredientNames = React.useMemo(() => {
		const names = new Set<string>();
		for (const group of pokedayRecipeGroups) {
			for (const recipe of group.recipes) {
				for (const ingredient of recipe.ingredients) {
					names.add(ingredient.name);
				}
			}
		}
		return [...names] as Parameters<
			typeof getIngredientBaselineDetailMaps
		>[1];
	}, []);

	// ボックス：localStorage（キー PokedayBox）から読み込み、変更時に保存する。
	const [boxEntries, setBoxEntries] = React.useState<BoxEntry[]>(() =>
		loadBoxEntries(),
	);
	React.useEffect(() => {
		saveBoxEntries(boxEntries);
	}, [boxEntries]);

	// ボックスの変更（編集を含む）を反映する。編集で項目の
	// シリアライズ文字列が変わると手動チームの参照が切れるため、
	// 先に migrateManualTeams で参照を新しい文字列に書き換える。
	// BoxView の memo を効かせるため、最新の boxEntries は ref で読む
	// 安定したコールバックにする。
	const boxEntriesRef = React.useRef(boxEntries);
	boxEntriesRef.current = boxEntries;
	const handleBoxChange = React.useCallback((nextEntries: BoxEntry[]) => {
		setManualTeams((prev) =>
			migrateManualTeams(prev, boxEntriesRef.current, nextEntries),
		);
		setAutoTeams((prev) =>
			migrateAutoTeams(prev, boxEntriesRef.current, nextEntries),
		);
		setBoxEntries(nextEntries);
	}, []);

	// 手動チーム：localStorage（キー PokedayManualTeams）から読み込み、変更時に保存する。
	const [manualTeams, setManualTeams] = React.useState<ManualTeams>(() =>
		loadManualTeams(),
	);
	React.useEffect(() => {
		saveManualTeams(manualTeams);
	}, [manualTeams]);

	// 自動編成のスナップショット：localStorage（キー PokedayAutoTeams）
	// から読み込み、変更時に保存する。「自動編成」ボタンを押した
	// ときだけ中身が作り直され、それ以外の操作ではチームも
	// 計算対象の食材も変わらない。
	const [autoTeams, setAutoTeams] = React.useState<AutoTeams>(() =>
		loadAutoTeams(),
	);
	React.useEffect(() => {
		saveAutoTeams(autoTeams);
	}, [autoTeams]);

	// 食材の集める／持ち越し：localStorage（キー PokedayIngredientEnabled）
	// から読み込み、変更時に保存する。既定はすべて ON。
	const [ingredientEnabled, setIngredientEnabledState] =
		React.useState<RecipeIngredientEnabled>(() => loadIngredientEnabled());
	React.useEffect(() => {
		saveIngredientEnabled(ingredientEnabled);
	}, [ingredientEnabled]);
	const handleIngredientToggle = React.useCallback(
		(recipeName: string, ingredientName: IngredientName, enabled: boolean) => {
			setIngredientEnabledState((prev) =>
				setIngredientEnabled(prev, recipeName, ingredientName, enabled),
			);
		},
		[],
	);

	// ボックスから消えたポケモンを手動チーム・自動編成スナップショット
	// から落とす。チェックOFFだけでは落とさない（再チェックで復活する）。
	React.useEffect(() => {
		setManualTeams((prev) => pruneManualTeams(prev, boxEntries));
		setAutoTeams((prev) => pruneAutoTeams(prev, boxEntries));
	}, [boxEntries]);

	// 計算の「候補」にチェックしたポケモンだけを使う。
	const checkedBoxItems = React.useMemo(
		() => boxEntries.filter((entry) => entry.enabled).map((entry) => entry.item),
		[boxEntries],
	);

	// チェック済みボックスの1日あたり食材供給量（全レシピで一度だけ計算する）。
	// ボックス一覧の「1日供給」表示にも使うため、チェックOFFの分も含めて
	// ボックス全体で計算する。チーム選択に使うのはチェック済みだけ。
	// 100匹規模で1匹の編集のたびに全員分を再計算しないよう、
	// 項目ごとにキャッシュする（useCachedDetailMaps）。
	// おてつだい条件が変わったら全て破棄する。
	const computeTotalDetail = React.useCallback<DetailMapCompute>(
		(item) => getDailyIngredientDetailMap(item, { parameter: helpParameter }),
		[helpParameter],
	);
	const boxDetailMaps = useCachedDetailMaps(
		boxEntries,
		helpParameter,
		computeTotalDetail,
	);

	// 起きている時間帯ぶんの供給量（時間モデル用）。上流の period に
	// 起きている時間を渡して計算する。寝ている時間帯ぶんは
	// 24時間の供給量から差し引いて求める（calculateBoxRecipeResult）。
	const computeAwakeDetail = React.useCallback<DetailMapCompute>(
		(item) =>
			getDailyIngredientDetailMapWithStrengthParameter(
				item,
				helpParameter,
				0,
				getAwakeAsleepWindow(helpParameter).awakeHours,
			),
		[helpParameter],
	);
	const awakeBoxDetailMaps = useCachedDetailMaps(
		boxEntries,
		helpParameter,
		computeAwakeDetail,
	);

	// 基準ポケモンの1日あたり食材供給量（全レシピの食材分を一度だけ計算する）。
	const baselineDetailMaps = React.useMemo(
		() =>
			getIngredientBaselineDetailMaps(
				helpParameter,
				ingredientNames,
				baselineConfig,
			),
		[helpParameter, ingredientNames, baselineConfig],
	);

	// 「自動編成」ボタン：現在のボックス・食材ON/OFF・おてつだい条件で
	// 全レシピのチームを組み直し、スナップショットとして固定する。
	// 自動選択が走るのはこのタイミングだけ。
	const handleAutoTeam = React.useCallback(() => {
		const { awakeHours, asleepHours } = getAwakeAsleepWindow(helpParameter);
		const next: AutoTeams = {};
		for (const group of pokedayRecipeGroups) {
			for (const recipe of group.recipes) {
				const enabledIngredients = filterEnabledIngredients(
					recipe,
					ingredientEnabled[recipe.name],
				);
				const team = selectRecipeTeam(
					checkedBoxItems,
					{ ...recipe, ingredients: enabledIngredients },
					boxDetailMaps,
					{
						awakeDetailMaps: awakeBoxDetailMaps,
						mealCount,
						awakeHours,
						asleepHours,
					},
				);
				next[recipe.name] = {
					members: team.map((item) => item.serialize()),
					ingredients: enabledIngredients.map(
						(ingredient) => ingredient.name,
					),
				};
			}
		}
		setAutoTeams(next);
	}, [
		checkedBoxItems,
		boxDetailMaps,
		awakeBoxDetailMaps,
		ingredientEnabled,
		helpParameter,
		mealCount,
	]);

	const rowsByGroup = React.useMemo(() => {
		return pokedayRecipeGroups.map((group) => {
			const rows: RecipeRow[] = group.recipes.map((recipe) => {
				const finalEnergy = getRecipeFinalEnergy(recipe, parameter);
				const greatSuccessExpectedEnergy =
					finalEnergy * mealCount * (1 + greatSuccessRatePercent / 100);
				// OFF の食材は持ち越しとして必要数から外す。全部 OFF なら
				// 稼働日数 0・効率なし（「—」表示）になる。
				const enabledIngredients = filterEnabledIngredients(
					recipe,
					ingredientEnabled[recipe.name],
				);
				const enabledRecipe = { ...recipe, ingredients: enabledIngredients };
				const requirements = enabledIngredients.map(
					(ingredient) => ingredient.count * mealCount,
				);
				// 基準行：必要食材ごとに基準ポケモン1匹ずつの行を作る。
				// 各行はその基準ポケモンの全食材に対する1日供給量を持つ。
				const baselineRows = enabledIngredients.map((ingredient) =>
					enabledIngredients.map(
						(target) =>
							baselineDetailMaps[ingredient.name]?.[target.name]?.total ??
							0,
					),
				);
				const baselineTotalDays =
					enabledIngredients.length === 0
						? null
						: (calculateMinimumWorkDaysDetail(requirements, baselineRows)
								?.totalDays ?? null);
				const energyPerDay =
					baselineTotalDays === null || baselineTotalDays <= 0
						? null
						: (finalEnergy * mealCount) / baselineTotalDays;
				// 自分のボックス：手動チームがあればそれを使い（従来どおり
				// 現在の ON の食材で計算する）、なければ「自動編成」の
				// スナップショットのチームを使う。スナップショットが
				// 無い（まだボタンを押していない）レシピは「—」表示。
				// スナップショットがある場合は、編成した時点で ON だった
				// 食材の顔ぶれで計算するので、後から食材を ON/OFF しても
				// チームも数値も変わらない（次にボタンを押すまで）。
				const manual = resolveManualTeam(
					manualTeams[recipe.name],
					checkedBoxItems,
				);
				const isManual = manual.isManual;
				const snapshot = autoTeams[recipe.name];
				const displayTeam = isManual
					? manual.team
					: resolveAutoTeam(snapshot, checkedBoxItems);
				let boxResult: BoxRecipeResult;
				if (isManual) {
					boxResult = calculateBoxRecipeResult({
						items: checkedBoxItems,
						recipe: enabledRecipe,
						parameter,
						helpParameter,
						mealCount,
						detailMaps: boxDetailMaps,
						awakeDetailMaps: awakeBoxDetailMaps,
						team: displayTeam,
					});
				} else if (snapshot === undefined || displayTeam.length === 0) {
					boxResult = {
						team: [],
						totalDays: null,
						energyPerDay: null,
						workDaysByPokemon: [],
						hoursByPokemon: [],
						shortfall: [],
						memberShortfall: [],
						helpBonusCount: 0,
						teamSkillBonus: [],
						energyByPokemon: [],
						teamSkillBonusEnergy: 0,
						totalEnergy: null,
						referenceEnergyPerDay: null,
					};
				} else {
					const snapshotRecipe = {
						...recipe,
						ingredients: recipe.ingredients.filter((ingredient) =>
							snapshot.ingredients.includes(ingredient.name),
						),
					};
					boxResult = calculateBoxRecipeResult({
						items: checkedBoxItems,
						recipe: snapshotRecipe,
						parameter,
						helpParameter,
						mealCount,
						detailMaps: boxDetailMaps,
						awakeDetailMaps: awakeBoxDetailMaps,
						team: displayTeam,
					});
				}
				const boxDiffPercent =
					boxResult.energyPerDay === null || energyPerDay === null
						? null
						: ((boxResult.energyPerDay - energyPerDay) / energyPerDay) * 100;
				return {
					recipe,
					finalEnergy,
					greatSuccessExpectedEnergy,
					baselineTotalDays,
					energyPerDay,
					boxTotalDays: boxResult.totalDays,
					boxEnergyPerDay: boxResult.energyPerDay,
					boxHelpBonusCount: boxResult.helpBonusCount,
					boxDiffPercent,
					boxTeam: boxResult.team.map((item, index) => ({
						name: pokemonLabel(item.iv.pokemonName),
						idForm: item.iv.idForm,
						level: item.iv.level,
						ingredientNames: getIngredientSlotNames(item.iv),
						hours: boxResult.hoursByPokemon[index] ?? 0,
						shortfall: (boxResult.memberShortfall[index] ?? []).map(
							(entry) => ({
								label: ingredientLabel(entry.name),
								count: entry.count,
							}),
						),
						energy: boxResult.energyByPokemon[index] ?? 0,
					})),
					boxShortfall: boxResult.shortfall.map((entry) => ({
						label: ingredientLabel(entry.name),
						count: entry.count,
					})),
					boxTeamSkillBonus: boxResult.teamSkillBonus.map((entry) => ({
						name: entry.name,
						label: ingredientLabel(entry.name),
						count: entry.count,
					})),
					boxTotalEnergy: boxResult.totalEnergy,
					boxReferenceEnergyPerDay: boxResult.referenceEnergyPerDay,
					boxTeamSkillBonusEnergy: boxResult.teamSkillBonusEnergy,
					isManual,
					// ピッカーの初期表示は現在使っているチーム（手動がなければ自動）。
					// 枠を変えるまで手動にはならず、保存もしない。
					teamSlots: Array.from(
						{ length: RECIPE_TEAM_SIZE },
						(_, index) => displayTeam[index]?.serialize() ?? null,
					),
				};
			});
			// 稼働効率が高い順に並べる。
			rows.sort((a, b) => (b.energyPerDay ?? 0) - (a.energyPerDay ?? 0));
			return { group, rows };
		});
	}, [
		parameter,
		helpParameter,
		mealCount,
		greatSuccessRatePercent,
		baselineDetailMaps,
		checkedBoxItems,
		boxDetailMaps,
		awakeBoxDetailMaps,
		manualTeams,
		autoTeams,
		ingredientEnabled,
	]);

	// 基準ポケモンのアイコン用 idForm（食材名→idForm）。
	// 基準の顔ぶれは固定なので一度だけ計算する。
	const baselineIdFormByIngredient = React.useMemo(() => {
		const map = new Map<string, number>();
		for (const [ingredientName, source] of Object.entries(
			ingredientBaselineSources,
		)) {
			if (source?.pokemonName !== undefined && source.pokemonName !== "") {
				map.set(ingredientName, pokemonIdFormByName(source.pokemonName));
			}
		}
		return map;
	}, []);

	// チームピッカーの選択肢。同じ内容のボックス項目が複数あると
	// シリアライズ文字列が重複するため、重複は1つにまとめる。
	const pickerBoxItems = React.useMemo(
		() =>
			[...new Map(checkedBoxItems.map((item) => [item.serialize(), item])).values()],
		[checkedBoxItems],
	);

	// ポケモン1匹の、そのレシピの食材に対する1日供給量の合計。
	// OFF の食材への供給は数えない。
	const recipeSupplyPerDay = React.useCallback(
		(item: PokemonBoxItem, recipe: PokedayRecipe): number => {
			let total = 0;
			for (const ingredient of filterEnabledIngredients(
				recipe,
				ingredientEnabled[recipe.name],
			)) {
				total += boxDetailMaps.get(item.id)?.[ingredient.name]?.total ?? 0;
			}
			return total;
		},
		[boxDetailMaps, ingredientEnabled],
	);

	// ピッカーの枠を変更する。現在表示中のチームを土台に、その枠だけを
	// 置き換えて保存する。ここで初めてそのレシピが手動になる。
	// 全枠「なし」にした場合は手動のキーを消し、自動に戻す。
	const handleTeamSlotChange = React.useCallback(
		(
			recipeName: string,
			slotIndex: number,
			value: string,
			currentSlots: (string | null)[],
		) => {
			setManualTeams((prev) => {
				const nextSlots = [...currentSlots];
				nextSlots[slotIndex] = value === "" ? null : value;
				const next = { ...prev };
				if (nextSlots.every((slot) => slot === null)) {
					delete next[recipeName];
				} else {
					next[recipeName] = nextSlots;
				}
				return next;
			});
		},
		[],
	);

	// 手動チームを消し、自動選択に戻す。
	const handleResetTeam = React.useCallback((recipeName: string) => {
		setManualTeams((prev) => {
			if (!(recipeName in prev)) {
				return prev;
			}
			const next = { ...prev };
			delete next[recipeName];
			return next;
		});
	}, []);

	return (
		<>
			<AppBar position="sticky">
				<Toolbar variant="dense" sx={{ minHeight: 48 }}>
					<Typography variant="h6" component="div" sx={{ fontWeight: 700 }}>
						食材シミュ (Pokeday)
					</Typography>
				</Toolbar>
			</AppBar>
			<Container maxWidth="md" sx={{ px: { xs: 1.5, sm: 3 }, py: 2 }}>
				<Typography variant="body2" color="text.secondary" gutterBottom>
					料理の最終エナジーと、必要な食材を集めるのにかかる稼働時間から、
					料理ごとの稼働効率（エナジー ÷ 稼働日数）を見ます。
					基準ポケモンと自分のボックスの両方で比べられます。
					ボックスが空のときは基準のみ表示します。
				</Typography>

				<Paper sx={{ p: { xs: 1.5, sm: 2 }, mb: 2 }}>
					<Box
						sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1 }}
					>
						<Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
							設定
						</Typography>
						<Chip label="ステップ 1" size="small" variant="outlined" />
					</Box>
					<Box
						sx={{
							display: "flex",
							flexDirection: { xs: "column", sm: "row" },
							flexWrap: "wrap",
							gap: 2,
						}}
					>
					<NumericTextField
						label="レシピレベル"
						value={recipeLevel}
						min={1}
						max={70}
						onChange={(v) => setRecipeLevel(v)}
					/>
					<NumericTextField
						label="フィールドボーナス (%)"
						value={fieldBonus}
						min={0}
						onChange={(v) => setFieldBonus(v)}
					/>
					<FormControl size="small" sx={{ minWidth: 200 }}>
						<InputLabel>イベント</InputLabel>
						<Select
							label="イベント"
							value={event}
							onChange={(e) => setEvent(e.target.value)}
						>
							<MenuItem value="none">なし</MenuItem>
							{upstreamEvents.bonus.map((bonusEvent) => (
								<MenuItem key={bonusEvent.name} value={bonusEvent.name}>
									{eventLabel(bonusEvent.name)}
								</MenuItem>
							))}
						</Select>
					</FormControl>
					<FormControl size="small" sx={{ minWidth: 120 }}>
						<InputLabel>食数</InputLabel>
						<Select
							label="食数"
							value={mealCount}
							onChange={(e) =>
								setMealCount(e.target.value === 1 ? 1 : 3)
							}
						>
							<MenuItem value={1}>1食</MenuItem>
							<MenuItem value={3}>3食</MenuItem>
						</Select>
					</FormControl>
					<NumericTextField
						label="大成功率 (%)"
						value={greatSuccessRatePercent}
						min={0}
						max={100}
						onChange={(v) => setGreatSuccessRatePercent(v)}
					/>
				</Box>
				<Typography variant="subtitle2" sx={{ mt: 2 }}>
					おてつだいの条件
				</Typography>
				<Typography variant="body2" color="text.secondary" gutterBottom>
					1日の食材獲得量に効きます。基準と自分のボックスの両方に同じ条件を使います。
					おてつだいボーナスは編成ごとに、チームメンバーのサブスキルから自動で数えます（基準側は常に0）。
					睡眠スコアは100で固定です。
				</Typography>
				<Box
					sx={{
						display: "flex",
						flexDirection: { xs: "column", sm: "row" },
						flexWrap: "wrap",
						gap: 2,
						alignItems: { sm: "center" },
					}}
				>
					<FormControl size="small" sx={{ minWidth: 180 }}>
						<InputLabel>タップ頻度（起きている間）</InputLabel>
						<Select
							label="タップ頻度（起きている間）"
							value={helpSettings.tapFrequencyAwake}
							onChange={(e) =>
								updateHelpSettings({
									tapFrequencyAwake: Number(e.target.value),
								})
							}
						>
							{TAP_FREQUENCY_OPTIONS.map((option) => (
								<MenuItem key={option.value} value={option.value}>
									{option.label}
								</MenuItem>
							))}
						</Select>
					</FormControl>
					<FormControl size="small" sx={{ minWidth: 180 }}>
						<InputLabel>タップ頻度（寝ている間）</InputLabel>
						<Select
							label="タップ頻度（寝ている間）"
							value={helpSettings.tapFrequencyAsleep}
							disabled={helpSettings.tapFrequencyAwake === NoTap}
							onChange={(e) =>
								updateHelpSettings({
									tapFrequencyAsleep: Number(e.target.value),
								})
							}
						>
							{TAP_FREQUENCY_OPTIONS.map((option) => (
								<MenuItem key={option.value} value={option.value}>
									{option.label}
								</MenuItem>
							))}
						</Select>
					</FormControl>
					<FormControlLabel
						control={
							<Checkbox
								checked={helpSettings.isGoodCampTicketSet}
								onChange={(e) =>
									updateHelpSettings({
										isGoodCampTicketSet: e.target.checked,
									})
								}
							/>
						}
						label="良いキャンプチケット"
					/>
					<FormControlLabel
						control={
							<Checkbox
								checked={helpSettings.isEnergyAlwaysFull}
								onChange={(e) =>
									updateHelpSettings({
										isEnergyAlwaysFull: e.target.checked,
									})
								}
							/>
						}
						label="元気は常時満タン"
					/>
				</Box>
				<Typography variant="subtitle2" sx={{ mt: 2 }}>
					基準ポケモン
				</Typography>
				<Box sx={{ display: "flex", flexWrap: "wrap", gap: 2, alignItems: "center" }}>
					<ToggleButtonGroup
						size="small"
						exclusive
						value={baselineConfig.level}
						sx={{ "& .MuiToggleButton-root": { minHeight: 44, px: 2 } }}
						onChange={(_e, value) => {
							if (value === 30 || value === 60) {
								setBaselineConfig({ ...baselineConfig, level: value });
							}
						}}
					>
						<ToggleButton value={30}>Lv30</ToggleButton>
						<ToggleButton value={60}>Lv60</ToggleButton>
					</ToggleButtonGroup>
					<FormControlLabel
						control={
							<Checkbox
								checked={baselineConfig.ingredientFinderM}
								onChange={(e) =>
									setBaselineConfig({
										...baselineConfig,
										ingredientFinderM: e.target.checked,
									})
								}
							/>
						}
						label={<SubSkillBadge name="Ingredient Finder M" />}
					/>
					<FormControlLabel
						control={
							<Checkbox
								checked={baselineConfig.ingredientFinderS}
								onChange={(e) =>
									setBaselineConfig({
										...baselineConfig,
										ingredientFinderS: e.target.checked,
									})
								}
							/>
						}
						label={<SubSkillBadge name="Ingredient Finder S" />}
					/>
					<FormControlLabel
						control={
							<Checkbox
								checked={baselineConfig.helpingSpeedM}
								onChange={(e) =>
									setBaselineConfig({
										...baselineConfig,
										helpingSpeedM: e.target.checked,
									})
								}
							/>
						}
						label={<SubSkillBadge name="Helping Speed M" />}
					/>
					<FormControlLabel
						control={
							<Checkbox
								checked={baselineConfig.helpingSpeedS}
								onChange={(e) =>
									setBaselineConfig({
										...baselineConfig,
										helpingSpeedS: e.target.checked,
									})
								}
							/>
						}
						label={<SubSkillBadge name="Helping Speed S" />}
					/>
				</Box>
			</Paper>

			<BoxView
				entries={boxEntries}
				onChange={handleBoxChange}
				dailySupplyMaps={boxDetailMaps}
			/>

			<Box
				sx={{ display: "flex", alignItems: "center", gap: 1, mt: 1, mb: 0.5 }}
			>
				<Typography variant="h6" sx={{ fontWeight: 700 }}>
					料理の比較
				</Typography>
				<Chip label="ステップ 3" size="small" variant="outlined" />
			</Box>
			<Typography variant="body2" color="text.secondary" gutterBottom>
				稼働効率＝エナジー ÷ 稼働日数。数字が大きいほど、食材集めの手間に対して
				エナジーが多い料理です。「基準」は決まった強いポケモン、「自分」はボックスの
				ポケモンで計算しています。
			</Typography>
			<Box
				sx={{
					display: "flex",
					alignItems: "center",
					gap: 1,
					flexWrap: "wrap",
					mb: 1,
				}}
			>
				<Button
					variant="contained"
					onClick={handleAutoTeam}
					disabled={checkedBoxItems.length === 0}
					sx={{ minHeight: 44 }}
				>
					自動編成
				</Button>
				<Typography variant="body2" color="text.secondary">
					{Object.keys(autoTeams).length > 0
						? "チームは「自動編成」を押した時点のものです。ボックスや食材のON/OFFを変えたら、もう一度押すと組み直します。"
						: "ボックスのポケモンで料理ごとのチームを組みます。押すまでは「自分」の欄は「—」です。"}
				</Typography>
			</Box>

			{rowsByGroup.map(({ group, rows }) => (
				<Accordion key={group.category} defaultExpanded>
					<AccordionSummary expandIcon={<ExpandMoreIcon />}>
						<Typography variant="subtitle1">{group.title}</Typography>
					</AccordionSummary>
					<AccordionDetails sx={{ p: 0 }}>
						{isSmallScreen ? (
							<Box sx={{ p: 1.5 }}>
								{rows.map((row) => (
									<RecipeCard
										key={row.recipe.name}
										row={row}
										mealCount={mealCount}
										baselineDetailMaps={baselineDetailMaps}
										baselineIdFormByIngredient={baselineIdFormByIngredient}
										hasCheckedBoxItems={checkedBoxItems.length > 0}
										pickerBoxItems={pickerBoxItems}
										recipeSupplyPerDay={recipeSupplyPerDay}
										onSlotChange={handleTeamSlotChange}
										onReset={handleResetTeam}
										ingredientEnabled={
											ingredientEnabled[row.recipe.name] ?? EMPTY_INGREDIENT_ENABLED
										}
										onIngredientToggle={handleIngredientToggle}
									/>
								))}
							</Box>
						) : (
							<>
								<TableContainer sx={{ overflowX: "auto" }}>
									<Table size="small">
										<TableHead>
											<TableRow>
												<TableCell>料理</TableCell>
												<TableCell align="right">最終エナジー</TableCell>
												<TableCell align="right">大成功期待値</TableCell>
												<TableCell align="right">合計稼働日数（基準）</TableCell>
												<TableCell align="right">稼働効率（基準）</TableCell>
												<TableCell align="right">合計稼働日数（自分）</TableCell>
												<TableCell align="right">稼働効率（自分）</TableCell>
												<TableCell align="right">差（自分/基準）</TableCell>
											</TableRow>
										</TableHead>
										<TableBody>
											{rows.map((row) => (
												<TableRow key={row.recipe.name}>
													<TableCell>
														<Box
															sx={{
																display: "flex",
																alignItems: "center",
																gap: 1,
															}}
														>
															<DishImage
																image={row.recipe.image}
																title={row.recipe.title}
																size={40}
															/>
															{row.recipe.title}
														</Box>
													</TableCell>
													<TableCell align="right">
														{formatNumber(row.finalEnergy * mealCount)}
													</TableCell>
													<TableCell align="right">
														{formatNumber(row.greatSuccessExpectedEnergy)}
													</TableCell>
													<TableCell align="right">
														{row.baselineTotalDays === null
															? "—"
															: formatDays(row.baselineTotalDays)}
													</TableCell>
													<TableCell align="right">
														{row.energyPerDay === null
															? "—"
															: formatNumber(row.energyPerDay)}
													</TableCell>
													<TableCell align="right">
														{row.boxTotalDays === null
															? "—"
															: formatDays(row.boxTotalDays)}
													</TableCell>
													<TableCell align="right">
														{row.boxEnergyPerDay === null
															? "—"
															: formatNumber(row.boxEnergyPerDay)}
													</TableCell>
													<TableCell align="right">
														{row.boxDiffPercent === null
															? "—"
															: `${row.boxDiffPercent >= 0 ? "+" : ""}${row.boxDiffPercent.toFixed(1)}%`}
													</TableCell>
												</TableRow>
											))}
										</TableBody>
									</Table>
								</TableContainer>
								<Box sx={{ p: 2 }}>
									{rows.map((row) => (
										<Box key={row.recipe.name} sx={{ mb: 1 }}>
											<RecipeDetail
												row={row}
												mealCount={mealCount}
												baselineDetailMaps={baselineDetailMaps}
												baselineIdFormByIngredient={
													baselineIdFormByIngredient
												}
												hasCheckedBoxItems={checkedBoxItems.length > 0}
												pickerBoxItems={pickerBoxItems}
												recipeSupplyPerDay={recipeSupplyPerDay}
												onSlotChange={handleTeamSlotChange}
												onReset={handleResetTeam}
												ingredientEnabled={
													ingredientEnabled[row.recipe.name] ?? EMPTY_INGREDIENT_ENABLED
												}
												onIngredientToggle={handleIngredientToggle}
											/>
										</Box>
									))}
								</Box>
							</>
						)}
					</AccordionDetails>
				</Accordion>
			))}
			{/* 食材→レシピの逆引き。レシピ定義だけから作る。
				閉じている間は中身を描画しない（20食材分の行があるため）。 */}
			<Accordion
				sx={{ mt: 2 }}
				slotProps={{ transition: { unmountOnExit: true } }}
			>
				<AccordionSummary expandIcon={<ExpandMoreIcon />}>
					<Typography variant="subtitle1">
						食材からレシピを探す
					</Typography>
				</AccordionSummary>
				<AccordionDetails>
					<Typography variant="body2" color="text.secondary" gutterBottom>
						食材ごとに、その食材を使うレシピを Lv1
						エナジーの高い順に並べています。個数は1食分の必要数です。
					</Typography>
					{RECIPES_BY_INGREDIENT.map(({ ingredient, recipes }) => (
						<Box
							key={ingredient}
							sx={{
								display: "flex",
								flexWrap: "wrap",
								gap: 1,
								alignItems: "center",
								py: 0.5,
								borderBottom: 1,
								borderColor: "divider",
							}}
						>
							<Box
								sx={{
									display: "flex",
									alignItems: "center",
									gap: 0.5,
									minWidth: 120,
								}}
							>
								<IngredientIconView
									name={ingredient}
									size={22}
									label={ingredientLabel(ingredient)}
								/>
								<Typography variant="body2" sx={{ fontWeight: 700 }}>
									{ingredientLabel(ingredient)}
								</Typography>
								<Typography variant="caption" color="text.secondary">
									{recipes.length}品
								</Typography>
							</Box>
							<Box
								sx={{
									display: "flex",
									flexWrap: "wrap",
									gap: 0.5,
								}}
							>
								{recipes.map((recipe) => (
									<Chip
										key={recipe.title}
										size="small"
										variant="outlined"
										label={`${recipe.title} ×${recipe.count}（Lv1 ${formatNumber(recipe.baseEnergy)}）`}
									/>
								))}
							</Box>
						</Box>
					))}
				</AccordionDetails>
			</Accordion>
			<Typography variant="caption" color="text.secondary" sx={{ mt: 2, display: "block" }}>
				稼働効率＝最終エナジー×食数÷合計稼働日数。大きいほど効率がよい。
				基準の合計稼働日数は、基準ポケモンが並行して働く日数の合計です。
				自分のチームの必要時間は、起きている時間（15.5時間）を先に使い、
				足りなければ寝ている時間（8.5時間）も使って計算します
				（タップ頻度で時間帯ごとの集める速さが変わります）。
				1匹の上限は24時間で、上限でも集め切れない分は「不足」として
				表示し、その料理の稼働効率（自分）は「—」になります。
				合計稼働日数（自分）はメンバー全員の必要時間の合計 ÷ 24時間です。
				必要時間が0のメンバーは「編成不要」です。
				自分のボックスのチームは、ステップ3の「自動編成」を押したときだけ組みます。
				必要な食材をすべて持って来られる顔ぶれを優先し、そのうえで稼働日数が少なくなるように選びます。
				食材のON/OFFやボックスの変更は、次にボタンを押すまで自分のチームには反映されません
				（削除したポケモンだけはその場でチームから外れます）。
				各レシピの詳細にあるチーム選択で枠を変えると、そのレシピだけ手動チームになり「手動」と表示されます。
				「自動に戻す」と、スナップショットのチームに戻ります。
				各レシピの食材のスイッチで「持ち越し」にすると、その食材は
				最初から持っている前提として必要数から外れる（集める手間が
				いらない分、稼働日数が短くなる）。
				おてつだいの前提は24時間・好物のきのみなしです。タップ頻度・
				良いキャンプチケット・元気はステップ1の「おてつだいの条件」で
				変えられます。睡眠スコアは100で固定です（元気が常時満タンの
				前提では計算に効きません）。レシピボーナスは料理ごとに
				決まっていて、各料理の Lv1 エナジーに含まれています。
				おてつだいボーナスは、各レシピのチームメンバー（自分の
				ボックス）のサブスキルから自動で数えて適用します
				（基準側は常に0です）。
			</Typography>
		</Container>
		</>
	);
}
