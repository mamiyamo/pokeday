import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import Accordion from "@mui/material/Accordion";
import AccordionDetails from "@mui/material/AccordionDetails";
import AccordionSummary from "@mui/material/AccordionSummary";
import Box from "@mui/material/Box";
import Checkbox from "@mui/material/Checkbox";
import Container from "@mui/material/Container";
import FormControl from "@mui/material/FormControl";
import FormControlLabel from "@mui/material/FormControlLabel";
import InputLabel from "@mui/material/InputLabel";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Select from "@mui/material/Select";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Typography from "@mui/material/Typography";
import React from "react";
import {
	calculateMinimumWorkDaysDetail,
	createPokedayHelpParameterWith,
	defaultIngredientBaselinePokemonConfig,
	getDailyIngredientDetailMap,
	getIngredientBaselineDetailMaps,
	getRecipeFinalEnergy,
	ingredientBaselineSources,
	type IngredientBaselinePokemonConfig,
} from "../calc/Pokeday";
import {
	calculateBoxRecipeResult,
	loadBoxEntries,
	saveBoxEntries,
	type BoxDetailMaps,
	type BoxEntry,
} from "../calc/box";
import BoxView from "./BoxView";
import {
	createStrengthParameter,
	upstreamEvents,
} from "../calc/upstream";
import { pokedayRecipeGroups, type PokedayRecipe } from "../data/pokedayRecipes";
import { eventLabel, ingredientLabel, pokemonLabel } from "../data/names";

function formatNumber(value: number): string {
	return Math.round(value).toLocaleString("ja-JP");
}

function formatDays(value: number): string {
	const days = Math.floor(value);
	const hours = Math.floor((value - days) * 24);
	const minutes = Math.round(((value - days) * 24 - hours) * 60);
	return `${value.toFixed(2)}日（${days}日${hours}時間${minutes}分）`;
}

type RecipeRow = {
	recipe: PokedayRecipe;
	finalEnergy: number;
	greatSuccessExpectedEnergy: number;
	baselineTotalDays: number | null;
	energyPerDay: number | null;
	boxTotalDays: number | null;
	boxEnergyPerDay: number | null;
	/** 自分のボックスの稼働効率と基準の差（%）。ボックス未使用時は null。 */
	boxDiffPercent: number | null;
	/** レシピに使われた自分のチーム（名前と稼働日数）。 */
	boxTeam: { name: string; workDays: number }[];
};

export default function PokedayApp(): React.JSX.Element {
	const [recipeLevel, setRecipeLevel] = React.useState(30);
	const [recipeBonus, setRecipeBonus] = React.useState(25);
	const [fieldBonus, setFieldBonus] = React.useState(0);
	const [event, setEvent] = React.useState("none");
	const [mealCount, setMealCount] = React.useState<1 | 3>(3);
	const [greatSuccessRatePercent, setGreatSuccessRatePercent] = React.useState(10);
	const [baselineConfig, setBaselineConfig] =
		React.useState<IngredientBaselinePokemonConfig>(
			defaultIngredientBaselinePokemonConfig,
		);

	// 計算パラメータ。おてつだいの前提は Pokeday 既定のまま固定する
	// （24時間・常時タップ・元気は常時満タン・睡眠スコア100・好物のきのみなし）。
	const parameter = React.useMemo(
		() =>
			createStrengthParameter({
				recipeLevel,
				recipeBonus,
				fieldBonus,
				event,
				isEnergyAlwaysFull: true,
				sleepScore: 100,
			}),
		[recipeLevel, recipeBonus, fieldBonus, event],
	);
	const helpParameter = React.useMemo(
		() =>
			createPokedayHelpParameterWith({
				helpBonusCount: 0,
				baseParameter: { event },
			}),
		[event],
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

	// 計算の「候補」にチェックしたポケモンだけを使う。
	const checkedBoxItems = React.useMemo(
		() => boxEntries.filter((entry) => entry.enabled).map((entry) => entry.item),
		[boxEntries],
	);

	// チェック済みボックスの1日あたり食材供給量（全レシピで一度だけ計算する）。
	const boxDetailMaps: BoxDetailMaps = React.useMemo(() => {
		const maps: BoxDetailMaps = new Map();
		for (const item of checkedBoxItems) {
			maps.set(
				item.id,
				getDailyIngredientDetailMap(item, { parameter: helpParameter }),
			);
		}
		return maps;
	}, [checkedBoxItems, helpParameter]);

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

	const rowsByGroup = React.useMemo(() => {
		return pokedayRecipeGroups.map((group) => {
			const rows: RecipeRow[] = group.recipes.map((recipe) => {
				const finalEnergy = getRecipeFinalEnergy(recipe, parameter);
				const greatSuccessExpectedEnergy =
					finalEnergy * mealCount * (1 + greatSuccessRatePercent / 100);
				const requirements = recipe.ingredients.map(
					(ingredient) => ingredient.count * mealCount,
				);
				// 基準行：必要食材ごとに基準ポケモン1匹ずつの行を作る。
				// 各行はその基準ポケモンの全食材に対する1日供給量を持つ。
				const baselineRows = recipe.ingredients.map((ingredient) =>
					recipe.ingredients.map(
						(target) =>
							baselineDetailMaps[ingredient.name]?.[target.name]?.total ??
							0,
					),
				);
				const baselineTotalDays =
					calculateMinimumWorkDaysDetail(requirements, baselineRows)
						?.totalDays ?? null;
				const energyPerDay =
					baselineTotalDays === null || baselineTotalDays <= 0
						? null
						: (finalEnergy * mealCount) / baselineTotalDays;
				// 自分のボックス：チェック済みのポケモンから供給量上位5匹を
				// チームとして自動選択し、同じLPで最小稼働日数を求める。
				const boxResult = calculateBoxRecipeResult({
					items: checkedBoxItems,
					recipe,
					parameter,
					helpParameter,
					mealCount,
					detailMaps: boxDetailMaps,
				});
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
					boxDiffPercent,
					boxTeam: boxResult.team.map((item, index) => ({
						name: pokemonLabel(item.iv.pokemonName),
						workDays: boxResult.workDaysByPokemon[index] ?? 0,
					})),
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
	]);

	return (
		<Container maxWidth="md" sx={{ py: 3 }}>
			<Typography variant="h5" component="h1" gutterBottom>
				食材シミュ (Pokeday)
			</Typography>
			<Typography variant="body2" color="text.secondary" gutterBottom>
				料理の最終エナジーと、必要な食材を集めるのにかかる稼働時間から、
				料理ごとの稼働効率（エナジー ÷ 稼働日数）を見ます。
				基準ポケモンと自分のボックスの両方で比べられます。
				ボックスが空のときは基準のみ表示します。
			</Typography>

			<Paper sx={{ p: 2, mb: 2 }}>
				<Typography variant="subtitle1" gutterBottom>
					設定
				</Typography>
				<Box sx={{ display: "flex", flexWrap: "wrap", gap: 2 }}>
					<TextField
						label="レシピレベル"
						type="number"
						size="small"
						value={recipeLevel}
						onChange={(e) =>
							setRecipeLevel(
								Math.max(1, Math.min(65, Number(e.target.value) || 1)),
							)
						}
						slotProps={{ htmlInput: { min: 1, max: 65 } }}
					/>
					<TextField
						label="レシピボーナス (%)"
						type="number"
						size="small"
						value={recipeBonus}
						onChange={(e) => setRecipeBonus(Number(e.target.value) || 0)}
					/>
					<TextField
						label="フィールドボーナス (%)"
						type="number"
						size="small"
						value={fieldBonus}
						onChange={(e) => setFieldBonus(Number(e.target.value) || 0)}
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
					<TextField
						label="大成功率 (%)"
						type="number"
						size="small"
						value={greatSuccessRatePercent}
						onChange={(e) =>
							setGreatSuccessRatePercent(Number(e.target.value) || 0)
						}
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
						label="食材確率アップM"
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
						label="食材確率アップS"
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
						label="おてつだいスピードM"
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
						label="おてつだいスピードS"
					/>
				</Box>
			</Paper>

			<BoxView entries={boxEntries} onChange={setBoxEntries} />

			{rowsByGroup.map(({ group, rows }) => (
				<Accordion key={group.category} defaultExpanded>
					<AccordionSummary expandIcon={<ExpandMoreIcon />}>
						<Typography variant="subtitle1">{group.title}</Typography>
					</AccordionSummary>
					<AccordionDetails sx={{ p: 0 }}>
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
										<TableCell>{row.recipe.title}</TableCell>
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
						<Box sx={{ p: 2 }}>
							{rows.map((row) => (
								<Box key={row.recipe.name} sx={{ mb: 1 }}>
									<Typography variant="body2">
										{row.recipe.title}：
										{row.recipe.ingredients
											.map(
												(ingredient) =>
													`${ingredientLabel(ingredient.name)}×${
														ingredient.count * mealCount
													}（基準1日${
														baselineDetailMaps[ingredient.name]?.[
															ingredient.name
														]?.total?.toFixed(1) ?? "—"
													}個・${
														pokemonLabel(
															ingredientBaselineSources[ingredient.name]
																?.pokemonName ?? "",
														) || "—"
													}）`,
											)
											.join("、")}
									</Typography>
									{row.boxTeam.length > 0 && (
										<Typography variant="body2" color="text.secondary">
											自分のチーム：
											{row.boxTeam
												.map(
													(member) =>
														`${member.name}（${member.workDays.toFixed(2)}日）`,
												)
												.join("、")}
										</Typography>
									)}
								</Box>
							))}
						</Box>
					</AccordionDetails>
				</Accordion>
			))}
			<Typography variant="caption" color="text.secondary" sx={{ mt: 2, display: "block" }}>
				稼働効率＝最終エナジー×食数÷合計稼働日数。大きいほど効率がよい。
				合計稼働日数はチーム合計の稼働日数（並行稼働の合計）で、カレンダー日数ではない。
				自分のボックスでは、チェックしたポケモンのうち、そのレシピの食材供給量が多い上位5匹をチームとして自動選択する。
				おてつだいの前提は24時間・常時タップ・元気は常時満タン・睡眠スコア100・好物のきのみなし。
			</Typography>
		</Container>
	);
}
