// ボックス入力 UI：貼り付け取り込み・一覧・手入力フォーム。
// 計算そのものは src/calc/box.ts と src/calc/Pokeday.ts に任せる。
import Accordion from "@mui/material/Accordion";
import AccordionDetails from "@mui/material/AccordionDetails";
import AccordionSummary from "@mui/material/AccordionSummary";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import FormControl from "@mui/material/FormControl";
import InputLabel from "@mui/material/InputLabel";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Select from "@mui/material/Select";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useMediaQuery, useTheme } from "@mui/material";
import React from "react";
import {
	BOX_SORT_LABELS,
	MAX_BOX_ENTRIES,
	SUBSKILL_SLOT_LEVELS,
	createBoxEntry,
	loadBoxSort,
	parseBoxImportText,
	saveBoxSort,
	sortBoxEntries,
	type BoxEntry,
	type BoxSortConfig,
	type BoxSortKey,
} from "../calc/box";
import {
	IngredientTypes,
	Nature,
	PokemonIv,
	SubSkill,
	SubSkillList,
	pokemonIdFormByName,
} from "../calc/upstream";
import {
	ingredientLabel,
	natureLabel,
	pokemonLabel,
	pokemonNameList,
	subSkillLabel,
} from "../data/names";
import { IngredientIconView, PokemonIconView, SubSkillBadge } from "./icons";
import NumericTextField from "./NumericTextField";

const SUBSKILL_OPTIONS = ["", ...SubSkill.allSubSkills.map((s) => s.name)];
const NATURE_OPTIONS = Nature.allNatures.map((n) => n.name);

/** ボックス項目のサブスキルを「Lv10 バッジ」の並びで表示する。 */
function SubSkillBadges({ entry }: { entry: BoxEntry }): React.JSX.Element {
	const props = entry.item.iv.subSkills.toProps();
	const items: React.JSX.Element[] = [];
	for (const level of SUBSKILL_SLOT_LEVELS) {
		const skill = props[`lv${level}`];
		if (skill !== null) {
			items.push(
				<Box
					key={level}
					component="span"
					sx={{ display: "inline-flex", alignItems: "center", gap: 0.5 }}
				>
					<Typography
						component="span"
						variant="caption"
						color="text.secondary"
					>
						Lv{level}
					</Typography>
					<SubSkillBadge name={skill.name} />
				</Box>,
			);
		}
	}
	if (items.length === 0) {
		return (
			<Typography component="span" variant="body2" color="text.secondary">
				—
			</Typography>
		);
	}
	return (
		<Box
			sx={{
				display: "flex",
				flexWrap: "wrap",
				gap: 0.75,
				alignItems: "center",
			}}
		>
			{items}
		</Box>
	);
}

function ManualAddForm({ onAdd }: { onAdd: (entry: BoxEntry) => void }) {
	const [pokemonName, setPokemonName] = React.useState(pokemonNameList[0] ?? "");
	const [level, setLevel] = React.useState(30);
	const [skillLevel, setSkillLevel] = React.useState(1);
	const [ingredient, setIngredient] = React.useState<string>("AAA");
	const [nature, setNature] = React.useState("Hardy");
	const [subSkills, setSubSkills] = React.useState<Record<number, string>>({});
	const [nickname, setNickname] = React.useState("");
	const [error, setError] = React.useState("");

	// ポケモン名→idForm（アイコン用）。一覧は上流のデータから来るので、
	// ここで一度だけ計算する。
	const idFormByName = React.useMemo(() => {
		const map = new Map<string, number>();
		for (const name of pokemonNameList) {
			map.set(name, pokemonIdFormByName(name));
		}
		return map;
	}, []);

	const handleAdd = () => {
		try {
			const props: Partial<{
				lv10: SubSkill | null;
				lv25: SubSkill | null;
				lv50: SubSkill | null;
				lv70: SubSkill | null;
				lv80: SubSkill | null;
			}> = {};
			for (const slotLevel of SUBSKILL_SLOT_LEVELS) {
				const name = subSkills[slotLevel] ?? "";
				props[`lv${slotLevel}`] =
					name === "" ? null : new SubSkill(name as never);
			}
			const iv = new PokemonIv({
				pokemonName,
				level: Math.max(1, Math.min(60, level || 1)),
				skillLevel: Math.max(1, Math.min(8, skillLevel || 1)),
				ingredient: ingredient as (typeof IngredientTypes)[number],
				nature: new Nature(nature as never),
				subSkills: new SubSkillList(props),
			});
			onAdd(createBoxEntry(iv, nickname.trim()));
			setNickname("");
			setError("");
		} catch (e) {
			setError(e instanceof Error ? e.message : "追加できませんでした");
		}
	};

	return (
		<Box sx={{ display: "flex", flexWrap: "wrap", gap: 2, alignItems: "center" }}>
			<FormControl size="small" sx={{ minWidth: 180, width: { xs: "100%", sm: "auto" } }}>
				<InputLabel>ポケモン</InputLabel>
				<Select
					label="ポケモン"
					value={pokemonName}
					onChange={(e) => setPokemonName(e.target.value)}
				>
					{pokemonNameList.map((name) => (
						<MenuItem key={name} value={name}>
							<Box
								sx={{ display: "flex", alignItems: "center", gap: 1 }}
							>
								<PokemonIconView
									idForm={idFormByName.get(name) ?? 0}
									size={28}
									label={pokemonLabel(name)}
								/>
								{pokemonLabel(name)}
							</Box>
						</MenuItem>
					))}
				</Select>
			</FormControl>
			<NumericTextField
				label="レベル"
				value={level}
				min={1}
				max={60}
				onChange={(v) => setLevel(v)}
				sx={{ width: { xs: "100%", sm: 90 } }}
			/>
			<NumericTextField
				label="スキルレベル"
				value={skillLevel}
				min={1}
				max={8}
				onChange={(v) => setSkillLevel(v)}
				sx={{ width: { xs: "100%", sm: 110 } }}
			/>
			<FormControl size="small" sx={{ minWidth: 110, width: { xs: "100%", sm: "auto" } }}>
				<InputLabel>食材タイプ</InputLabel>
				<Select
					label="食材タイプ"
					value={ingredient}
					onChange={(e) => setIngredient(e.target.value)}
				>
					{IngredientTypes.map((type) => (
						<MenuItem key={type} value={type}>
							{type}
						</MenuItem>
					))}
				</Select>
			</FormControl>
			<FormControl size="small" sx={{ minWidth: 130, width: { xs: "100%", sm: "auto" } }}>
				<InputLabel>性格</InputLabel>
				<Select
					label="性格"
					value={nature}
					onChange={(e) => setNature(e.target.value)}
				>
					{NATURE_OPTIONS.map((name) => (
						<MenuItem key={name} value={name}>
							{natureLabel(name)}
						</MenuItem>
					))}
				</Select>
			</FormControl>
			{SUBSKILL_SLOT_LEVELS.map((slotLevel) => (
				<FormControl
					key={slotLevel}
					size="small"
					sx={{ minWidth: 170, width: { xs: "100%", sm: "auto" } }}
				>
					<InputLabel>{`サブスキル Lv${slotLevel}`}</InputLabel>
					<Select
						label={`サブスキル Lv${slotLevel}`}
						value={subSkills[slotLevel] ?? ""}
						renderValue={(value) => {
							const selected = value as string;
							return selected === "" ? (
								"なし"
							) : (
								<SubSkillBadge name={selected} />
							);
						}}
						onChange={(e) =>
							setSubSkills((prev) => ({
								...prev,
								[slotLevel]: e.target.value,
							}))
						}
					>
						<MenuItem value="">なし</MenuItem>
						{SUBSKILL_OPTIONS.filter((name) => name !== "").map((name) => (
							<MenuItem key={name} value={name}>
								<Box
									sx={{ display: "flex", alignItems: "center", gap: 1 }}
								>
									<SubSkillBadge name={name} />
									{subSkillLabel(name)}
								</Box>
							</MenuItem>
						))}
					</Select>
				</FormControl>
			))}
			<TextField
				label="ニックネーム（任意）"
				size="small"
				value={nickname}
				onChange={(e) => setNickname(e.target.value)}
				sx={{ width: { xs: "100%", sm: "auto" } }}
			/>
			<Button
				variant="contained"
				size="small"
				sx={{ minHeight: 44, px: 2 }}
				onClick={handleAdd}
			>
				追加する
			</Button>
			{error !== "" && (
				<Typography variant="body2" color="error">
					{error}
				</Typography>
			)}
		</Box>
	);
}

export default function BoxView({
	entries,
	onChange,
}: {
	entries: BoxEntry[];
	onChange: (entries: BoxEntry[]) => void;
}): React.JSX.Element {
	const [importText, setImportText] = React.useState("");
	const [importMessage, setImportMessage] = React.useState("");
	const [importIsError, setImportIsError] = React.useState(false);

	const handleImport = () => {
		const result = parseBoxImportText(importText);
		if (result.error !== undefined) {
			setImportMessage(result.error);
			setImportIsError(true);
			return;
		}
		const next = [...entries, ...result.entries].slice(0, MAX_BOX_ENTRIES);
		onChange(next);
		setImportText("");
		setImportIsError(false);
		setImportMessage(
			`${result.entries.length}匹取り込みました` +
				(result.skipped > 0 ? `、${result.skipped}件スキップしました` : "") +
				`（現在 ${next.length}匹）`,
		);
	};

	const handleClearAll = () => {
		if (entries.length === 0) {
			return;
		}
		if (
			window.confirm(`ボックスの ${entries.length}匹をすべて削除しますか？`)
		) {
			onChange([]);
			setImportMessage("ボックスをすべて削除しました");
			setImportIsError(false);
		}
	};

	const toggleEnabled = (index: number) => (e: React.ChangeEvent<HTMLInputElement>) => {
		onChange(
			entries.map((entry, i) =>
				i === index ? { ...entry, enabled: e.target.checked } : entry,
			),
		);
	};

	const removeEntry = (index: number) => () => {
		onChange(entries.filter((_, i) => i !== index));
	};

	const enabledCount = entries.filter((entry) => entry.enabled).length;
	const theme = useTheme();
	const isSmallScreen = useMediaQuery(theme.breakpoints.down("sm"));

	// 並べ替え（上流の BoxSortConfig と同じ考え方）。保存して次回も使う。
	const [sortConfig, setSortConfig] = React.useState<BoxSortConfig>(() =>
		loadBoxSort(),
	);
	React.useEffect(() => {
		saveBoxSort(sortConfig);
	}, [sortConfig]);
	// 表示順に並べ替えた（項目・元の位置）の組。削除・チェックは元の位置で行う。
	const sortedRows = React.useMemo(() => {
		const indexByEntry = new Map(entries.map((entry, index) => [entry, index]));
		return sortBoxEntries(entries, sortConfig, pokemonLabel).map(
			(entry) => ({ entry, index: indexByEntry.get(entry) ?? 0 }),
		);
	}, [entries, sortConfig]);

	const sortControls = (
		<Box
			sx={{
				display: "flex",
				gap: 1,
				mb: 1,
				alignItems: "center",
				flexWrap: "wrap",
			}}
		>
			<FormControl size="small" sx={{ minWidth: 140 }}>
				<InputLabel>並べ替え</InputLabel>
				<Select
					label="並べ替え"
					value={sortConfig.sort}
					onChange={(e) =>
						setSortConfig((prev) => ({
							...prev,
							sort: e.target.value as BoxSortKey,
						}))
					}
				>
					{(
						Object.entries(BOX_SORT_LABELS) as [BoxSortKey, string][]
					).map(([key, label]) => (
						<MenuItem key={key} value={key}>
							{label}
						</MenuItem>
					))}
				</Select>
			</FormControl>
			<Button
				size="small"
				variant="outlined"
				sx={{ minHeight: 44 }}
				onClick={() =>
					setSortConfig((prev) => ({
						...prev,
						descending: !prev.descending,
					}))
				}
			>
				{sortConfig.descending ? "降順 ↓" : "昇順 ↑"}
			</Button>
			<Typography variant="body2" color="text.secondary">
				{entries.length}匹・候補{enabledCount}匹
			</Typography>
		</Box>
	);

	return (
		<Paper sx={{ p: { xs: 1.5, sm: 2 }, mb: 2 }}>
			<Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
				<Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
					ボックス（自分のポケモン）
				</Typography>
				<Chip label="ステップ 2" size="small" variant="outlined" />
			</Box>
			<Typography variant="body2" color="text.secondary" gutterBottom>
				既存ツール（PstPokeBox）の JSON
				を貼り付けて取り込むか、下のフォームから手入力で追加できます。
				「候補」にチェックしたポケモンだけが計算に使われます。
				ボックスはこのブラウザに保存されます。
			</Typography>

			<Accordion defaultExpanded>
				<AccordionSummary expandIcon={<ExpandMoreIcon />}>
					<Typography variant="subtitle2">取り込み</Typography>
				</AccordionSummary>
				<AccordionDetails>
					<TextField
						label="ボックスJSONを貼り付け（PstPokeBox の内容）"
						multiline
						minRows={3}
						fullWidth
						size="small"
						value={importText}
						onChange={(e) => setImportText(e.target.value)}
						placeholder='例： ["...","..."]'
						sx={{ mb: 1 }}
					/>
					<Box sx={{ display: "flex", gap: 1, mb: 1 }}>
						<Button
							variant="contained"
							size="small"
							sx={{ minHeight: 44, px: 2 }}
							onClick={handleImport}
							disabled={importText.trim() === ""}
						>
							取り込む
						</Button>
						<Button
							variant="outlined"
							size="small"
							color="error"
							sx={{ minHeight: 44, px: 2 }}
							onClick={handleClearAll}
							disabled={entries.length === 0}
						>
							全削除
						</Button>
					</Box>
					{importMessage !== "" && (
						<Typography
							variant="body2"
							color={importIsError ? "error" : "text.secondary"}
							sx={{ mb: 1 }}
						>
							{importMessage}
						</Typography>
					)}
				</AccordionDetails>
			</Accordion>

			<Accordion defaultExpanded sx={{ mt: 1 }}>
				<AccordionSummary expandIcon={<ExpandMoreIcon />}>
					<Typography variant="subtitle2">
						一覧（{entries.length}匹・候補{enabledCount}匹）
					</Typography>
				</AccordionSummary>
				<AccordionDetails>
					{sortControls}
					{entries.length === 0 ? (
						<Typography variant="body2" color="text.secondary">
							まだポケモンがいません。取り込むか、手入力で追加してください。
						</Typography>
					) : isSmallScreen ? (
						<Stack spacing={1}>
							{sortedRows.map(({ entry, index }) => (
								<Paper
									key={`${entry.item.serialize()}:${index}`}
									variant="outlined"
									sx={{ p: 1.5 }}
								>
									<Box
										sx={{
											display: "flex",
											alignItems: "center",
											gap: 0.5,
										}}
									>
										<Checkbox
											checked={entry.enabled}
											onChange={toggleEnabled(index)}
											inputProps={{
												"aria-label": `${pokemonLabel(entry.item.iv.pokemonName)}を候補にする`,
											}}
										/>
										<PokemonIconView
											idForm={entry.item.iv.idForm}
											size={32}
											label={pokemonLabel(entry.item.iv.pokemonName)}
										/>
										<Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
											{pokemonLabel(entry.item.iv.pokemonName)}
											{entry.item.nickname !== "" &&
												`（${entry.item.nickname}）`}
										</Typography>
										<Box sx={{ flexGrow: 1 }} />
										<Button
											size="small"
											color="error"
											sx={{ minHeight: 44 }}
											onClick={removeEntry(index)}
										>
											削除
										</Button>
									</Box>
									<Box
										sx={{
											display: "grid",
											gridTemplateColumns: "1fr 1fr",
											gap: 0.5,
											mt: 0.5,
										}}
									>
										<Typography variant="body2" color="text.secondary">
											Lv{entry.item.iv.level}
										</Typography>
										<Typography variant="body2" color="text.secondary">
											スキルLv{entry.item.iv.skillLevel}
										</Typography>
										<Box
											sx={{
												display: "flex",
												alignItems: "center",
												gap: 0.5,
											}}
										>
											<Typography variant="body2" color="text.secondary">
												食材{entry.item.iv.ingredient}
											</Typography>
											{entry.item.iv.getIngredients(false).map((name) => (
												<IngredientIconView
													key={name}
													name={name}
													size={18}
													label={ingredientLabel(name)}
												/>
											))}
										</Box>
										<Typography variant="body2" color="text.secondary">
											{natureLabel(entry.item.iv.nature.name)}
										</Typography>
									</Box>
									<SubSkillBadges entry={entry} />
								</Paper>
							))}
						</Stack>
					) : (
						<Table size="small">
							<TableHead>
								<TableRow>
									<TableCell>候補</TableCell>
									<TableCell>ポケモン</TableCell>
									<TableCell align="right">Lv</TableCell>
									<TableCell align="right">スキルLv</TableCell>
									<TableCell>食材</TableCell>
									<TableCell>性格</TableCell>
									<TableCell>サブスキル</TableCell>
									<TableCell />
								</TableRow>
							</TableHead>
							<TableBody>
								{sortedRows.map(({ entry, index }) => (
									<TableRow key={`${entry.item.serialize()}:${index}`}>
										<TableCell padding="checkbox">
											<Checkbox
												checked={entry.enabled}
												onChange={toggleEnabled(index)}
												inputProps={{
													"aria-label": `${pokemonLabel(entry.item.iv.pokemonName)}を候補にする`,
												}}
											/>
										</TableCell>
										<TableCell>
											<Box
												sx={{
													display: "flex",
													alignItems: "center",
													gap: 0.5,
												}}
											>
												<PokemonIconView
													idForm={entry.item.iv.idForm}
													size={32}
													label={pokemonLabel(entry.item.iv.pokemonName)}
												/>
												{pokemonLabel(entry.item.iv.pokemonName)}
												{entry.item.nickname !== "" &&
													`（${entry.item.nickname}）`}
											</Box>
										</TableCell>
										<TableCell align="right">{entry.item.iv.level}</TableCell>
										<TableCell align="right">
											{entry.item.iv.skillLevel}
										</TableCell>
										<TableCell>
											<Box
												sx={{
													display: "flex",
													alignItems: "center",
													gap: 0.5,
												}}
											>
												{entry.item.iv.ingredient}
												{entry.item.iv.getIngredients(false).map((name) => (
													<IngredientIconView
														key={name}
														name={name}
														size={20}
														label={ingredientLabel(name)}
													/>
												))}
											</Box>
										</TableCell>
										<TableCell>
											{natureLabel(entry.item.iv.nature.name)}
										</TableCell>
										<TableCell>
											<SubSkillBadges entry={entry} />
										</TableCell>
										<TableCell>
											<Button size="small" color="error" onClick={removeEntry(index)}>
												削除
											</Button>
										</TableCell>
									</TableRow>
								))}
							</TableBody>
						</Table>
					)}
				</AccordionDetails>
			</Accordion>

			<Accordion sx={{ mt: 1 }}>
				<AccordionSummary expandIcon={<ExpandMoreIcon />}>
					<Typography variant="subtitle2">手入力で追加する</Typography>
				</AccordionSummary>
				<AccordionDetails>
					<ManualAddForm
						onAdd={(entry) => {
							if (entries.length >= MAX_BOX_ENTRIES) {
								setImportMessage(
									`ボックスは最大 ${MAX_BOX_ENTRIES}匹までです`,
								);
								setImportIsError(true);
								return;
							}
							onChange([...entries, entry]);
						}}
					/>
					<Typography variant="caption" color="text.secondary">
						サブスキルの枠は上流の仕様に合わせて Lv10 / 25 / 50 / 70 /
						80 です。レベル・スキルレベルは範囲外の値を入れても自動で調整されます。
					</Typography>
				</AccordionDetails>
			</Accordion>
		</Paper>
	);
}
