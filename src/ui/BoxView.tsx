// ボックス入力 UI：貼り付け取り込み・エクスポート・一覧・手入力フォーム。
// 計算そのものは src/calc/box.ts と src/calc/Pokeday.ts に任せる。
//
// パフォーマンス方針（100匹規模で一覧が重くならないように）:
// - 行・カードは React.memo 化し、props が変わらない行は再描画しない。
//   そのためにハンドラは entries の最新値を ref 経由で読む安定した
//   コールバックにし、行には「その行の項目オブジェクト」だけを渡す。
// - 閉じたアコーディオンの中身は unmountOnExit で描画しない
//   （手入力フォームは 257 件のポケモン選択肢を持つため特に重い）。
import Accordion from "@mui/material/Accordion";
import AccordionDetails from "@mui/material/AccordionDetails";
import AccordionSummary from "@mui/material/AccordionSummary";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import Divider from "@mui/material/Divider";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import StarIcon from "@mui/icons-material/Star";
import StarBorderIcon from "@mui/icons-material/StarBorder";
import FormControl from "@mui/material/FormControl";
import FormControlLabel from "@mui/material/FormControlLabel";
import IconButton from "@mui/material/IconButton";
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
	boxEntryToFormValues,
	buildBoxEntryIv,
	createBoxEntry,
	duplicateBoxEntry,
	exportBoxEntriesText,
	getIngredientSlotNames,
	isFavoriteEntry,
	loadBoxSort,
	parseBoxImportText,
	saveBoxSort,
	sortBoxEntries,
	toggleFavoriteEntry,
	updateBoxEntry,
	type BoxDetailMaps,
	type BoxEntry,
	type BoxEntryFormValues,
	type BoxSortConfig,
	type BoxSortKey,
} from "../calc/box";
import {
	IngredientTypes,
	Nature,
	PokemonIv,
	SubSkill,
	VersatileCandidates,
	pokemonIdFormByName,
	type IngredientName,
} from "../calc/upstream";
import type { PokedayIngredientDailyDetail } from "../calc/Pokeday";
import {
	ingredientLabel,
	mainSkillLabel,
	natureLabel,
	pokemonLabel,
	pokemonNameList,
	subSkillLabel,
} from "../data/names";
import {
	IngredientIconView,
	IngredientSlotsView,
	NatureEffectView,
	PokemonIconView,
	RandomIngredientIconView,
	SubSkillBadge,
} from "./icons";
import NumericTextField from "./NumericTextField";

const SUBSKILL_OPTIONS = ["", ...SubSkill.allSubSkills.map((s) => s.name)];
const NATURE_OPTIONS = Nature.allNatures.map((n) => n.name);

/** 行・カード共通の操作ハンドラ。すべて元の配列での位置で操作する。 */
type BoxRowHandlers = {
	onToggleEnabled: (index: number, checked: boolean) => void;
	onToggleFavorite: (index: number) => void;
	onRemove: (index: number) => void;
	onCopy: (index: number) => void;
	onToggleEdit: (index: number) => void;
	/** 編集フォームの変更（即時保存：変更のたびに呼ばれる）。 */
	onEditChange: (index: number, entry: BoxEntry) => void;
	onCloseEdit: () => void;
};

/** ボックス項目のサブスキルを「Lv10 バッジ」の並びで表示する。 */
const SubSkillBadges = React.memo(function SubSkillBadges({
	entry,
}: {
	entry: BoxEntry;
}): React.JSX.Element {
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
});

/**
 * ボックス項目の1日供給量（食材アイコン＋個数/日）を表示する。
 * スキルで全食材からランダムに得られる分（detail.skillRandom）は
 * 食材ごとに並べず、末尾に「❓×総数」の1項目にまとめる。
 * 各食材の表示数は total からランダム分を除いた分（通常おてつだい＋
 * 固定のスキル分）で、合計は従来の total の合計と一致する。
 */
const DailySupply = React.memo(function DailySupply({
	detailMap,
}: {
	detailMap:
		| Partial<Record<IngredientName, PokedayIngredientDailyDetail>>
		| undefined;
}): React.JSX.Element {
	if (detailMap === undefined) {
		return (
			<Typography component="span" variant="body2" color="text.secondary">
				—
			</Typography>
		);
	}
	const entries = Object.entries(detailMap) as [
		IngredientName,
		PokedayIngredientDailyDetail,
	][];
	const randomTotal = entries.reduce(
		(sum, [, detail]) => sum + (detail.skillRandom ?? 0),
		0,
	);
	const items = entries
		.map(([name, detail]) => ({
			name,
			detail,
			fixedTotal: detail.total - (detail.skillRandom ?? 0),
		}))
		.filter(({ fixedTotal }) => fixedTotal > 1e-9)
		.sort((a, b) => b.fixedTotal - a.fixedTotal);
	if (items.length === 0 && randomTotal <= 1e-9) {
		return (
			<Typography component="span" variant="body2" color="text.secondary">
				—
			</Typography>
		);
	}
	return (
		<Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
			{items.map(({ name, fixedTotal }) => (
				<Box
					key={name}
					component="span"
					sx={{ display: "inline-flex", alignItems: "center", gap: 0.25 }}
					title={`${ingredientLabel(name)} 1日 ${fixedTotal.toFixed(1)}個`}
				>
					<IngredientIconView
						name={name}
						size={18}
						label={ingredientLabel(name)}
					/>
					<Typography component="span" variant="body2">
						{fixedTotal.toFixed(1)}
					</Typography>
				</Box>
			))}
			{randomTotal > 1e-9 && (
				<Box
					component="span"
					sx={{ display: "inline-flex", alignItems: "center", gap: 0.25 }}
					title={`ランダムな食材（スキルで全食材から） 1日 ${randomTotal.toFixed(1)}個`}
				>
					<RandomIngredientIconView size={18} />
					<Typography component="span" variant="body2">
						{randomTotal.toFixed(1)}
					</Typography>
				</Box>
			)}
		</Box>
	);
});

/**
 * 食材スロット順のアイコン列。食材タイプ「AAC」なら
 * [A食材][A食材][C食材] の順にアイコンだけを並べる（文字は出さない）。
 * スロット解決は src/calc/box.ts の getIngredientSlotNames が担い、
 * 未解放スロットを薄くする表示は icons.tsx の IngredientSlotsView が担う。
 */
const IngredientSlots = React.memo(function IngredientSlots({
	iv,
	size,
}: {
	iv: PokemonIv;
	size: number;
}): React.JSX.Element {
	return (
		<IngredientSlotsView
			names={getIngredientSlotNames(iv)}
			level={iv.level}
			size={size}
		/>
	);
});

/** 手入力フォームと編集フォームで共通の入力欄。 */
function BoxEntryFormFields({
	values,
	onChange,
}: {
	values: BoxEntryFormValues;
	onChange: (patch: Partial<BoxEntryFormValues>) => void;
}): React.JSX.Element {
	// ポケモン名→idForm（アイコン用）。一覧は上流のデータから来るので、
	// ここで一度だけ計算する。
	const idFormByName = React.useMemo(() => {
		const map = new Map<string, number>();
		for (const name of pokemonNameList) {
			map.set(name, pokemonIdFormByName(name));
		}
		return map;
	}, []);

	// 選択中のポケモンのメインスキル（オールマイティーかどうかで
	// セット先スキルの選択欄を出すために使う）。
	const selectedMainSkill = React.useMemo(() => {
		try {
			return new PokemonIv({
				pokemonName: values.pokemonName,
				level: 1,
				skillLevel: 1,
				ingredient: "AAA",
			}).pokemon.skill;
		} catch {
			return "";
		}
	}, [values.pokemonName]);

	return (
		<>
			<FormControl size="small" sx={{ minWidth: 180, width: { xs: "100%", sm: "auto" } }}>
				<InputLabel>ポケモン</InputLabel>
				<Select
					label="ポケモン"
					value={values.pokemonName}
					onChange={(e) => onChange({ pokemonName: e.target.value })}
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
				value={values.level}
				min={1}
				max={100}
				onChange={(v) => onChange({ level: v })}
				sx={{ width: { xs: "100%", sm: 90 } }}
			/>
			<NumericTextField
				label="スキルレベル"
				value={values.skillLevel}
				min={1}
				max={8}
				onChange={(v) => onChange({ skillLevel: v })}
				sx={{ width: { xs: "100%", sm: 110 } }}
			/>
			{selectedMainSkill === "Versatile" && (
				<FormControl size="small" sx={{ minWidth: 200, width: { xs: "100%", sm: "auto" } }}>
					<InputLabel>セットスキル（オールマイティー）</InputLabel>
					<Select
						label="セットスキル（オールマイティー）"
						value={values.versatileSkill ?? "Metronome"}
						onChange={(e) => onChange({ versatileSkill: e.target.value })}
					>
						{VersatileCandidates.map((name) => (
							<MenuItem key={name} value={name}>
								{mainSkillLabel(name)}
							</MenuItem>
						))}
					</Select>
				</FormControl>
			)}
			<FormControl size="small" sx={{ minWidth: 110, width: { xs: "100%", sm: "auto" } }}>
				<InputLabel>食材タイプ</InputLabel>
				<Select
					label="食材タイプ"
					value={values.ingredient}
					onChange={(e) => onChange({ ingredient: e.target.value })}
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
					value={values.nature}
					onChange={(e) => onChange({ nature: e.target.value })}
				>
					{NATURE_OPTIONS.map((name) => (
						<MenuItem key={name} value={name}>
							<Box
								sx={{ display: "flex", alignItems: "center", gap: 1 }}
							>
								{natureLabel(name)}
								<NatureEffectView
									nature={
										new Nature(
											name as never,
											values.neutralizingMint,
										)
									}
								/>
							</Box>
						</MenuItem>
					))}
				</Select>
			</FormControl>
			<FormControlLabel
				control={
					<Checkbox
						checked={values.neutralizingMint}
						disabled={!new Nature(values.nature as never).canUseMint}
						onChange={(e) =>
							onChange({ neutralizingMint: e.target.checked })
						}
					/>
				}
				label="性格無効化ミント"
			/>
			{SUBSKILL_SLOT_LEVELS.map((slotLevel) => (
				<FormControl
					key={slotLevel}
					size="small"
					sx={{ minWidth: 170, width: { xs: "100%", sm: "auto" } }}
				>
					<InputLabel>{`サブスキル Lv${slotLevel}`}</InputLabel>
					<Select
						label={`サブスキル Lv${slotLevel}`}
						value={values.subSkills[slotLevel] ?? ""}
						renderValue={(value) => {
							const selected = value as string;
							return selected === "" ? (
								"なし"
							) : (
								<SubSkillBadge name={selected} />
							);
						}}
						onChange={(e) =>
							onChange({
								subSkills: {
									...values.subSkills,
									[slotLevel]: e.target.value,
								},
							})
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
				value={values.nickname}
				onChange={(e) => onChange({ nickname: e.target.value })}
				sx={{ width: { xs: "100%", sm: "auto" } }}
			/>
		</>
	);
}

function ManualAddForm({ onAdd }: { onAdd: (entry: BoxEntry) => void }) {
	const [values, setValues] = React.useState<BoxEntryFormValues>(() => ({
		pokemonName: pokemonNameList[0] ?? "",
		level: 30,
		skillLevel: 1,
		ingredient: "AAA",
		nature: "Hardy",
		neutralizingMint: false,
		subSkills: {},
		nickname: "",
		versatileSkill: "Metronome",
	}));
	const [error, setError] = React.useState("");

	const handleAdd = () => {
		try {
			onAdd(
				createBoxEntry(
					buildBoxEntryIv(values),
					values.nickname.trim(),
				),
			);
			setValues((prev) => ({ ...prev, nickname: "" }));
			setError("");
		} catch (e) {
			setError(e instanceof Error ? e.message : "追加できませんでした");
		}
	};

	return (
		<Box sx={{ display: "flex", flexWrap: "wrap", gap: 2, alignItems: "center" }}>
			<BoxEntryFormFields
				values={values}
				onChange={(patch) =>
					setValues((prev) => ({ ...prev, ...patch }))
				}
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

/** 既存のボックス項目の編集フォーム。手入力フォームと同じ入力欄を
 * 現在の値で初期化する。保存ボタンは無く、フィールドを変更する
 * たびに onChange で即時保存される（上流 nitoyon の BoxItemEditor
 * と同じ方式）。閉じるときは「閉じる」だけ。
 * ボックス一覧の行内編集と、PokedayApp の編成ピッカーから開く
 * 編集ダイアログで共用する（export してあるのはそのため）。 */
export function EditEntryForm({
	entry,
	onChange,
	onClose,
}: {
	entry: BoxEntry;
	/** 変更のたびに呼ばれる（即時保存）。 */
	onChange: (entry: BoxEntry) => void;
	/** 「閉じる」を押したとき。 */
	onClose: () => void;
}): React.JSX.Element {
	const [values, setValues] = React.useState<BoxEntryFormValues>(() =>
		boxEntryToFormValues(entry),
	);
	const [error, setError] = React.useState("");

	// 変更のたびに、フォームの全値から項目を作り直して即時保存する。
	// 数値フィールドは入力途中でも NumericTextField 側でクランプ
	// 済みの値が来るので、そのまま正規化を通して反映される。
	const handleChange = (patch: Partial<BoxEntryFormValues>) => {
		const nextValues = { ...values, ...patch };
		setValues(nextValues);
		try {
			onChange(updateBoxEntry(entry, nextValues));
			setError("");
		} catch (e) {
			setError(e instanceof Error ? e.message : "保存できませんでした");
		}
	};

	return (
		<Box
			data-testid="box-edit-form"
			sx={{ display: "flex", flexWrap: "wrap", gap: 2, alignItems: "center" }}
		>
			<BoxEntryFormFields values={values} onChange={handleChange} />
			<Button
				variant="outlined"
				size="small"
				sx={{ minHeight: 44, px: 2 }}
				onClick={onClose}
			>
				閉じる
			</Button>
			{error !== "" && (
				<Typography variant="body2" color="error">
					{error}
				</Typography>
			)}
		</Box>
	);
}

/** 一覧テーブルの1行（＋編集中はその下の編集フォーム行）。 */
const BoxTableRowView = React.memo(function BoxTableRowView({
	entry,
	index,
	detailMap,
	editing,
	handlers,
}: {
	entry: BoxEntry;
	index: number;
	detailMap:
		| Partial<Record<IngredientName, PokedayIngredientDailyDetail>>
		| undefined;
	editing: boolean;
	handlers: BoxRowHandlers;
}): React.JSX.Element {
	const iv = entry.item.iv;
	const label = pokemonLabel(iv.pokemonName);
	const favorite = isFavoriteEntry(entry);
	return (
		<>
			<TableRow>
				<TableCell padding="checkbox">
					<Checkbox
						checked={entry.enabled}
						onChange={(e) =>
							handlers.onToggleEnabled(index, e.target.checked)
						}
						inputProps={{
							"aria-label": `${label}を候補にする`,
						}}
					/>
				</TableCell>
				<TableCell padding="checkbox">
					<IconButton
						size="small"
						onClick={() => handlers.onToggleFavorite(index)}
						aria-label={`${label}のお気に入り`}
						aria-pressed={favorite}
					>
						{favorite ? (
							<StarIcon sx={{ color: "warning.main" }} />
						) : (
							<StarBorderIcon />
						)}
					</IconButton>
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
							idForm={iv.idForm}
							size={32}
							label={label}
						/>
						{entry.item.nickname !== ""
							? `${entry.item.nickname}（${label}）`
							: label}
					</Box>
				</TableCell>
				<TableCell align="right">{iv.level}</TableCell>
				<TableCell align="right">{iv.skillLevel}</TableCell>
				<TableCell>
					<IngredientSlots iv={iv} size={20} />
				</TableCell>
				<TableCell>
					<NatureEffectView nature={iv.nature} />
				</TableCell>
				<TableCell>
					<SubSkillBadges entry={entry} />
				</TableCell>
				<TableCell>
					<DailySupply detailMap={detailMap} />
				</TableCell>
				<TableCell>
					<Box sx={{ display: "flex", gap: 0.5 }}>
						<Button
							size="small"
							onClick={() => handlers.onToggleEdit(index)}
						>
							編集
						</Button>
						<Button
							size="small"
							onClick={() => handlers.onCopy(index)}
						>
							コピー
						</Button>
						<Button
							size="small"
							color="error"
							onClick={() => handlers.onRemove(index)}
						>
							削除
						</Button>
					</Box>
				</TableCell>
			</TableRow>
			{editing && (
				<TableRow>
					<TableCell colSpan={10}>
						<EditEntryForm
							entry={entry}
							onChange={(next) => handlers.onEditChange(index, next)}
							onClose={handlers.onCloseEdit}
						/>
					</TableCell>
				</TableRow>
			)}
		</>
	);
});

/** 狭い画面用の一覧カード1枚。 */
const BoxCardView = React.memo(function BoxCardView({
	entry,
	index,
	detailMap,
	editing,
	handlers,
}: {
	entry: BoxEntry;
	index: number;
	detailMap:
		| Partial<Record<IngredientName, PokedayIngredientDailyDetail>>
		| undefined;
	editing: boolean;
	handlers: BoxRowHandlers;
}): React.JSX.Element {
	const iv = entry.item.iv;
	const label = pokemonLabel(iv.pokemonName);
	const favorite = isFavoriteEntry(entry);
	return (
		<Paper variant="outlined" sx={{ p: 1.5 }}>
			{/* ヘッダーは2段組。1段目にチェック・アイコン・名前・★を置き、
				名前には flex: 1 + minWidth: 0 を与えて残り幅いっぱいを使わせる
				（横一列に固定幅の要素を並べると、日本語の名前が min-content の
				1文字幅まで潰れて縦書きのようになるため）。
				編集・コピー・削除は2段目の右寄せの行に分ける。 */}
			<Box
				sx={{
					display: "flex",
					alignItems: "center",
					gap: 0.5,
				}}
			>
				<Checkbox
					checked={entry.enabled}
					onChange={(e) =>
						handlers.onToggleEnabled(index, e.target.checked)
					}
					inputProps={{
						"aria-label": `${label}を候補にする`,
					}}
				/>
				<PokemonIconView idForm={iv.idForm} size={32} label={label} />
				<Typography
					variant="subtitle2"
					sx={{ fontWeight: 700, flex: 1, minWidth: 0 }}
				>
					{entry.item.nickname !== ""
						? `${entry.item.nickname}（${label}）`
						: label}
				</Typography>
				<IconButton
					size="small"
					sx={{ minWidth: 44, minHeight: 44 }}
					onClick={() => handlers.onToggleFavorite(index)}
					aria-label={`${label}のお気に入り`}
					aria-pressed={favorite}
				>
					{favorite ? (
						<StarIcon sx={{ color: "warning.main" }} />
					) : (
						<StarBorderIcon />
					)}
				</IconButton>
			</Box>
			<Box
				sx={{
					display: "flex",
					justifyContent: "flex-end",
					gap: 0.5,
				}}
			>
				<Button
					size="small"
					sx={{ minHeight: 44 }}
					onClick={() => handlers.onToggleEdit(index)}
				>
					編集
				</Button>
				<Button
					size="small"
					sx={{ minHeight: 44 }}
					onClick={() => handlers.onCopy(index)}
				>
					コピー
				</Button>
				<Button
					size="small"
					color="error"
					sx={{ minHeight: 44 }}
					onClick={() => handlers.onRemove(index)}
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
					Lv{iv.level}
				</Typography>
				<Typography variant="body2" color="text.secondary">
					スキルLv{iv.skillLevel}
				</Typography>
				<IngredientSlots iv={iv} size={18} />
				<NatureEffectView nature={iv.nature} />
			</Box>
			<SubSkillBadges entry={entry} />
			<Box
				sx={{
					display: "flex",
					alignItems: "center",
					gap: 0.5,
					mt: 0.5,
				}}
			>
				<Typography variant="body2" color="text.secondary">
					1日供給：
				</Typography>
				<DailySupply detailMap={detailMap} />
			</Box>
			{editing && (
				<Box sx={{ mt: 1 }}>
					<EditEntryForm
						entry={entry}
						onChange={(next) => handlers.onEditChange(index, next)}
						onClose={handlers.onCloseEdit}
					/>
				</Box>
			)}
		</Paper>
	);
});

const BoxView = React.memo(function BoxView({
	entries,
	onChange,
	dailySupplyMaps,
	sortConfig: controlledSortConfig,
	onSortConfigChange,
	profileName,
}: {
	entries: BoxEntry[];
	onChange: (entries: BoxEntry[]) => void;
	/** 1日供給量（item.id → 食材ごとの供給量）。一覧の「1日供給」表示用。 */
	dailySupplyMaps?: BoxDetailMaps;
	/** 並べ替え設定（親が持つ場合）。渡されない場合は内部で保持する。 */
	sortConfig?: BoxSortConfig;
	onSortConfigChange?: (config: BoxSortConfig) => void;
	/** アクティブプロファイル名。エクスポート対象の表示用。 */
	profileName?: string;
}): React.JSX.Element {
	const [importText, setImportText] = React.useState("");
	const [importMessage, setImportMessage] = React.useState("");
	const [importIsError, setImportIsError] = React.useState(false);
	const [exportMessage, setExportMessage] = React.useState("");
	// クリップボードコピーに失敗したとき、手動コピー用に表示するテキスト。
	const [exportFallbackText, setExportFallbackText] = React.useState("");
	// 編集中の項目（元の配列での位置。並べ替え表示でも位置で扱う）。
	// 一度に1匹だけ編集できる。
	const [editingIndex, setEditingIndex] = React.useState<number | null>(null);

	// 行コンポーネントの memo を効かせるため、ハンドラは entries の
	// 最新値を ref から読む安定したコールバックにする。
	const entriesRef = React.useRef(entries);
	entriesRef.current = entries;
	const handlers = React.useMemo<BoxRowHandlers>(
		() => ({
			onToggleEnabled: (index, checked) => {
				onChange(
					entriesRef.current.map((entry, i) =>
						i === index ? { ...entry, enabled: checked } : entry,
					),
				);
			},
			onToggleFavorite: (index) => {
				onChange(
					entriesRef.current.map((entry, i) =>
						i === index ? toggleFavoriteEntry(entry) : entry,
					),
				);
			},
			onRemove: (index) => {
				onChange(entriesRef.current.filter((_, i) => i !== index));
				setEditingIndex(null);
			},
			onCopy: (index) => {
				const current = entriesRef.current;
				const source = current[index];
				if (source === undefined) {
					return;
				}
				if (current.length >= MAX_BOX_ENTRIES) {
					setImportMessage(
						`ボックスは最大 ${MAX_BOX_ENTRIES}匹までです`,
					);
					setImportIsError(true);
					return;
				}
				// 複製は元の項目のすぐ後ろに入れ、そのまま編集フォームを
				// 開く（「コピーした上で編集したい」という用途のため）。
				const next = [...current];
				next.splice(index + 1, 0, duplicateBoxEntry(source));
				onChange(next);
				setEditingIndex(index + 1);
			},
			onToggleEdit: (index) => {
				setEditingIndex((prev) => (prev === index ? null : index));
			},
			onEditChange: (index, nextEntry) => {
				// 即時保存：編集フォームは開いたままにする。
				onChange(
					entriesRef.current.map((entry, i) =>
						i === index ? nextEntry : entry,
					),
				);
			},
			onCloseEdit: () => {
				setEditingIndex(null);
			},
		}),
		[onChange],
	);

	const handleImport = () => {
		const result = parseBoxImportText(importText);
		if (result.error !== undefined) {
			setImportMessage(result.error);
			setImportIsError(true);
			return;
		}
		const next = [...entries, ...result.entries].slice(0, MAX_BOX_ENTRIES);
		onChange(next);
		setEditingIndex(null);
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
			setEditingIndex(null);
			setImportMessage("ボックスをすべて削除しました");
			setImportIsError(false);
		}
	};

	// エクスポート：改行区切り（1行1匹）で出力する。上流ツールの
	// インポートにも pokeday の取り込みにもそのまま貼れる形式。
	// ホーム画面アプリ等、保存場所が別の環境へ移すための手段。
	const handleExportCopy = async () => {
		const text = exportBoxEntriesText(entries);
		try {
			if (navigator.clipboard?.writeText === undefined) {
				throw new Error("clipboard unavailable");
			}
			await navigator.clipboard.writeText(text);
			setExportFallbackText("");
			setExportMessage(
				`${entries.length}匹分をクリップボードにコピーしました。移行先の取り込みに貼り付けてください。`,
			);
		} catch {
			// コピーできない環境ではテキストを表示して手動コピーに回す。
			setExportFallbackText(text);
			setExportMessage(
				"自動でコピーできませんでした。下のテキストを長押し（または全選択）でコピーしてください。",
			);
		}
	};

	const handleExportDownload = () => {
		const text = exportBoxEntriesText(entries);
		const safeProfileName = (profileName ?? "")
			.replace(/[\\/:*?"<>|\s]+/g, "-")
			.replace(/^-+|-+$/g, "");
		const fileName = safeProfileName
			? `pokeday-box-${safeProfileName}.txt`
			: "pokeday-box.txt";
		const blob = new Blob([text], { type: "text/plain" });
		const url = URL.createObjectURL(blob);
		const anchor = document.createElement("a");
		anchor.href = url;
		anchor.download = fileName;
		document.body.appendChild(anchor);
		anchor.click();
		anchor.remove();
		// クリック直後の revoke は一部ブラウザでダウンロードを
		// 妨げることがあるため、少し遅らせる。
		window.setTimeout(() => URL.revokeObjectURL(url), 1000);
		setExportMessage(
			`${entries.length}匹分を ${fileName} として保存しました。`,
		);
	};

	const enabledCount = entries.filter((entry) => entry.enabled).length;
	const theme = useTheme();
	const isSmallScreen = useMediaQuery(theme.breakpoints.down("sm"));

	// 並べ替え（上流の BoxSortConfig と同じ考え方）。保存して次回も使う。
	// 親（PokedayApp）が設定を持っている場合はそちらを使い、
	// 編成ピッカーの並び順とボックスの並び順を一致させる。
	const [ownSortConfig, setOwnSortConfig] =
		React.useState<BoxSortConfig>(() => loadBoxSort());
	const sortConfig = controlledSortConfig ?? ownSortConfig;
	const setSortConfig = React.useCallback(
		(
			updater:
				| BoxSortConfig
				| ((prev: BoxSortConfig) => BoxSortConfig),
		) => {
			const next =
				typeof updater === "function"
					? (updater as (prev: BoxSortConfig) => BoxSortConfig)(
							sortConfig,
						)
					: updater;
			if (onSortConfigChange !== undefined) {
				onSortConfigChange(next);
			} else {
				setOwnSortConfig(next);
			}
		},
		[sortConfig, onSortConfigChange],
	);
	React.useEffect(() => {
		saveBoxSort(sortConfig);
	}, [sortConfig]);
	// 表示順に並べ替えた（項目・元の位置）の組。削除・チェックは元の位置で行う。
	// ★のみ絞り込みが ON のときは、お気に入りの項目だけを表示する
	// （元の配列の位置は保つので、編集・削除はそのまま動く）。
	const [favoritesOnly, setFavoritesOnly] = React.useState(false);
	const sortedRows = React.useMemo(() => {
		const indexByEntry = new Map(entries.map((entry, index) => [entry, index]));
		return sortBoxEntries(entries, sortConfig, pokemonLabel)
			.filter((entry) => !favoritesOnly || isFavoriteEntry(entry))
			.map((entry) => ({ entry, index: indexByEntry.get(entry) ?? 0 }));
	}, [entries, sortConfig, favoritesOnly]);
	const favoriteCount = entries.filter((entry) =>
		isFavoriteEntry(entry),
	).length;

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
			<FormControlLabel
				control={
					<Checkbox
						checked={favoritesOnly}
						onChange={(e) => setFavoritesOnly(e.target.checked)}
					/>
				}
				label={`★のみ（${favoriteCount}匹）`}
			/>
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
				既存ツールのボックスデータ（PstPokeBox の JSON 配列、または
				改行区切り）を貼り付けて取り込むか、下のフォームから
				手入力で追加できます。
				「候補」にチェックしたポケモンだけが計算に使われます。
				一覧の「編集」からレベル・スキルレベル・性格・食材タイプ・
				サブスキルを変えられます。編集は変更した瞬間に保存されます
				（保存ボタンはありません）。手入力の追加だけは、項目を
				作る起点が要るため「追加する」を押した時点で作成されます。
				「コピー」で複製すると、
				そのままコピー側の編集が開きます。
				★でお気に入りを付けると「★のみ」で絞り込めます。
				性格無効化ミントはフォームで設定でき、性格の補正が
				効かなくなります（中立性格では使えません）。
				ボックスはこのブラウザに保存されます。
			</Typography>

			<Accordion defaultExpanded>
				<AccordionSummary expandIcon={<ExpandMoreIcon />}>
					<Typography variant="subtitle2">
						取り込み・エクスポート
					</Typography>
				</AccordionSummary>
				<AccordionDetails>
					<TextField
						label="ボックスデータを貼り付け（JSON配列／改行区切り）"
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
					<Divider sx={{ my: 1.5 }} />
					<Typography variant="subtitle2" gutterBottom>
						エクスポート
						{profileName !== undefined && `（${profileName}）`}：
						{entries.length}匹
					</Typography>
					<Typography
						variant="body2"
						color="text.secondary"
						gutterBottom
					>
						現在のボックスを改行区切り（1行1匹）で出力します。
						既存ツールのインポートにもそのまま貼れます。
						ホーム画面に追加したアプリなど、
						保存場所が別の環境へ移すときに、移行先の取り込みへ
						貼り付けてください。候補チェックは引き継がれず、
						取り込み後は全員候補になります。
					</Typography>
					<Box sx={{ display: "flex", gap: 1, mb: 1, flexWrap: "wrap" }}>
						<Button
							variant="contained"
							size="small"
							sx={{ minHeight: 44, px: 2 }}
							onClick={handleExportCopy}
							disabled={entries.length === 0}
						>
							クリップボードにコピー
						</Button>
						<Button
							variant="outlined"
							size="small"
							sx={{ minHeight: 44, px: 2 }}
							onClick={handleExportDownload}
							disabled={entries.length === 0}
						>
							ファイルに保存
						</Button>
					</Box>
					{exportMessage !== "" && (
						<Typography
							variant="body2"
							color="text.secondary"
							sx={{ mb: 1 }}
						>
							{exportMessage}
						</Typography>
					)}
					{exportFallbackText !== "" && (
						<TextField
							label="エクスポートしたボックスデータ"
							multiline
							minRows={3}
							fullWidth
							size="small"
							value={exportFallbackText}
							slotProps={{ input: { readOnly: true } }}
							onFocus={(e) => e.target.select()}
							sx={{ mb: 1 }}
						/>
					)}
				</AccordionDetails>
			</Accordion>

			{/* 一覧は約100匹分の行（1万超のDOM要素）を含むため、
				高さアニメーションを切って即座に開閉し、閉じたら中身を
				アンマウントしてページ自体も軽く保つ。 */}
			<Accordion
				defaultExpanded
				sx={{ mt: 1 }}
				slotProps={{ transition: { timeout: 0, unmountOnExit: true } }}
			>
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
					) : sortedRows.length === 0 ? (
						<Typography variant="body2" color="text.secondary">
							★のお気に入りがいません。一覧の★を押すとお気に入りにできます。
						</Typography>
					) : isSmallScreen ? (
						<Stack spacing={1}>
							{sortedRows.map(({ entry, index }) => (
								<BoxCardView
									// キーは項目 ID（編集でも保持される）にする。
									// シリアライズ文字列だと、即時保存のたびに
									// 変わって行が再マウントし、編集中の入力
									// フォーカスが外れてしまうため。
									key={`${entry.item.id}:${index}`}
									entry={entry}
									index={index}
									detailMap={dailySupplyMaps?.get(entry.item.id)}
									editing={editingIndex === index}
									handlers={handlers}
								/>
							))}
						</Stack>
					) : (
						<Table size="small">
							<TableHead>
								<TableRow>
									<TableCell>候補</TableCell>
									<TableCell>★</TableCell>
									<TableCell>ポケモン</TableCell>
									<TableCell align="right">Lv</TableCell>
									<TableCell align="right">スキルLv</TableCell>
									<TableCell>食材</TableCell>
									<TableCell>性格</TableCell>
									<TableCell>サブスキル</TableCell>
									<TableCell>1日供給</TableCell>
									<TableCell />
								</TableRow>
							</TableHead>
							<TableBody>
								{sortedRows.map(({ entry, index }) => (
									<BoxTableRowView
										// キーは項目 ID（カード表示と同じ理由）。
										key={`${entry.item.id}:${index}`}
										entry={entry}
										index={index}
										detailMap={dailySupplyMaps?.get(entry.item.id)}
										editing={editingIndex === index}
										handlers={handlers}
									/>
								))}
							</TableBody>
						</Table>
					)}
				</AccordionDetails>
			</Accordion>

			<Accordion
				sx={{ mt: 1 }}
				slotProps={{ transition: { unmountOnExit: true } }}
			>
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
});

export default BoxView;
