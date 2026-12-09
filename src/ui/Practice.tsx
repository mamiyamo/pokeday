// プラクティスの再生ダイアログ。
//
// コア（src/calc/practice.ts のステッパー）を時計で駆動して
// 1日を約3分に圧縮再生する。ユーザーがするのは編成の変更くらい、
// というコンセプトで、タップ・回収は自動（コア側の前提）。
// 交代は実行中でも停止中でもでき、queuePracticeSwap 経由で
// コアの単一の適用箇所を通る。
import * as React from "react";
import {
	Box,
	Button,
	Chip,
	Dialog,
	DialogContent,
	DialogTitle,
	FormControl,
	IconButton,
	LinearProgress,
	MenuItem,
	Select,
	Tooltip,
	Typography,
} from "@mui/material";
import BedtimeIcon from "@mui/icons-material/Bedtime";
import CloseIcon from "@mui/icons-material/Close";
import FastForwardIcon from "@mui/icons-material/FastForward";
import PauseIcon from "@mui/icons-material/Pause";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import RestartAltIcon from "@mui/icons-material/RestartAlt";
import WbSunnyIcon from "@mui/icons-material/WbSunny";
import {
	PokemonBoxItem,
	type IngredientName,
	type StrengthParameter,
} from "../calc/upstream";
import {
	applyQueuedPracticeSwaps,
	createPracticeSession,
	practiceShortfall,
	practiceVigorAt,
	queuePracticeSwap,
	runPracticeToEnd,
	advancePracticeTo,
	type PracticeEvent,
	type PracticeState,
} from "../calc/practice";
import {
	ingredientLabel,
	mainSkillNameJa,
	pokemonLabel,
} from "../data/names";
import { IngredientIconView, PokemonIconView } from "./icons";

export type PracticeDialogProps = {
	open: boolean;
	onClose: () => void;
	/** レシピ名（表示用）。 */
	recipeName: string;
	/** 食数込みの必要食材（「集める」食材のみ）。 */
	requirements: { name: IngredientName; count: number }[];
	/** 料理の総エナジー（最終エナジー × 食数）。完了時に表示する。 */
	dishEnergyTotal: number;
	/** 初期編成（現在の表示チーム）。 */
	initialTeam: PokemonBoxItem[];
	/** 交代候補（チェック済みボックス）。 */
	boxItems: PokemonBoxItem[];
	helpParameter: StrengthParameter;
	isGoodCampTicketSet: boolean;
};

/** 再生速度の選択肢（1 = 24時間を180秒）。 */
const SPEED_OPTIONS = [1, 2, 4] as const;
/** タイマーの刻み（ミリ秒）。 */
const TICK_MS = 100;
/** 1倍速で1ティックに進めるゲーム内秒数（480秒/秒 × 0.1秒）。 */
const GAME_SEC_PER_TICK = 48;

function formatClock(sec: number): string {
	const within = Math.floor(sec % 86400);
	const hh = Math.floor(within / 3600);
	const mm = Math.floor((within % 3600) / 60);
	return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

function formatDay(sec: number): number {
	return Math.floor(sec / 86400) + 1;
}

function formatElapsed(sec: number): string {
	const days = Math.floor(sec / 86400);
	const hours = Math.floor((sec % 86400) / 3600);
	const minutes = Math.floor((sec % 3600) / 60);
	if (days > 0) {
		return `${days}日 ${hours}時間 ${minutes}分`;
	}
	if (hours > 0) {
		return `${hours}時間 ${minutes}分`;
	}
	return `${minutes}分`;
}

function skillLabel(skillName: string): string {
	return mainSkillNameJa[skillName] ?? skillName;
}

function eventText(event: PracticeEvent): string {
	switch (event.type) {
		case "skill": {
			const who =
				event.pokemonName !== undefined
					? pokemonLabel(event.pokemonName)
					: "";
			const skill =
				event.skillName !== undefined ? skillLabel(event.skillName) : "";
			let detail = "";
			if (event.ingredientCounts !== undefined) {
				const total = Object.values(event.ingredientCounts).reduce(
					(sum, count) => sum + (count ?? 0),
					0,
				);
				detail = `食材+${total}`;
			} else if (event.extraHelpsGranted !== undefined) {
				detail = `おてつだい+${event.extraHelpsGranted}`;
			} else if (event.vigorRecovered !== undefined) {
				detail = `元気+${event.vigorRecovered}`;
			}
			const target =
				event.targetPokemonName !== undefined
					? ` → ${pokemonLabel(event.targetPokemonName)}`
					: "";
			return `${who}：${skill}${target}${detail ? ` ${detail}` : ""}`;
		}
		case "swap":
			if (event.pokemonName !== undefined) {
				return `${pokemonLabel(event.pokemonName)} が参加`;
			}
			return `${pokemonLabel(event.outPokemonName ?? "")} が離脱`;
		case "sleep":
			return "就寝";
		case "wake":
			return "起床";
		case "finish":
			return "食材が集まりました";
		case "timeout":
			return "7日で集め切れませんでした";
	}
}

export default function PracticeDialog(
	props: PracticeDialogProps,
): React.JSX.Element {
	const { open, onClose, recipeName } = props;
	// 開くたび・「最初から」のたびにセッションを作り直すためのキー。
	const [sessionKey, setSessionKey] = React.useState(0);
	return (
		<Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
			<DialogTitle sx={{ pr: 6 }}>
				プラクティス（{recipeName}）
				<IconButton
					aria-label="閉じる"
					onClick={onClose}
					sx={{ position: "absolute", right: 8, top: 8 }}
				>
					<CloseIcon />
				</IconButton>
			</DialogTitle>
			<DialogContent dividers>
				{open && (
					<PracticeBody
						key={sessionKey}
						{...props}
						onRestart={() => setSessionKey((key) => key + 1)}
					/>
				)}
			</DialogContent>
		</Dialog>
	);
}

function PracticeBody(
	props: PracticeDialogProps & { onRestart: () => void },
): React.JSX.Element {
	const {
		requirements,
		dishEnergyTotal,
		initialTeam,
		boxItems,
		helpParameter,
		isGoodCampTicketSet,
		onRestart,
	} = props;
	const [session] = React.useState<PracticeState>(() =>
		createPracticeSession({
			team: initialTeam,
			slotCount: 5,
			requirements,
			helpParameter,
			isGoodCampTicketSet,
			seed: (Date.now() % 2147483646) + 1,
		}),
	);
	const [playing, setPlaying] = React.useState(false);
	const [speed, setSpeed] = React.useState<number>(1);
	const [, setTick] = React.useState(0);
	const refresh = React.useCallback(() => setTick((tick) => tick + 1), []);

	React.useEffect(() => {
		if (!playing) {
			return;
		}
		const id = setInterval(() => {
			advancePracticeTo(
				session,
				session.timeSec + GAME_SEC_PER_TICK * speed,
			);
			if (session.status !== "running") {
				setPlaying(false);
			}
			refresh();
		}, TICK_MS);
		return () => clearInterval(id);
	}, [playing, speed, session, refresh]);

	const handleRunToEnd = () => {
		setPlaying(false);
		runPracticeToEnd(session);
		refresh();
	};

	const handleSwap = (slotIndex: number, value: string) => {
		const item =
			value === ""
				? null
				: (boxItems.find((entry) => String(entry.id) === value) ??
					null);
		queuePracticeSwap(session, { slotIndex, item });
		// 停止中でも交代がすぐ見えるよう、その場で適用する
		// （適用箇所はコアの単一経路）。
		applyQueuedPracticeSwaps(session);
		refresh();
	};

	const now = session.timeSec;
	const isAwake = now % 86400 < session.awakeSec;
	const shortfall = practiceShortfall(session);
	const recentEvents = session.events.slice(-10).reverse();
	const usedIds = new Set(
		session.slots
			.map((member) => member?.item.id)
			.filter((id) => id !== undefined),
	);

	return (
		<Box>
			<Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
				予行演習です。元気は自然に減る前提で回すため、本番の計算
				（元気は常時満タン）とは結果がずれます。抽選で毎回結果が
				変わります。
			</Typography>

			{/* 時計と再生コントロール */}
			<Box
				sx={{
					display: "flex",
					alignItems: "center",
					gap: 1,
					flexWrap: "wrap",
					mb: 1.5,
				}}
			>
				{isAwake ? (
					<WbSunnyIcon fontSize="small" color="warning" />
				) : (
					<BedtimeIcon fontSize="small" color="action" />
				)}
				<Typography variant="h6" sx={{ fontWeight: 700 }}>
					{formatDay(now)}日目 {formatClock(now)}
				</Typography>
				{session.status === "finished" && (
					<Chip label="完了" color="success" size="small" />
				)}
				{session.status === "timeout" && (
					<Chip label="打ち切り" color="error" size="small" />
				)}
				<Box sx={{ flexGrow: 1 }} />
				<Tooltip title={playing ? "一時停止" : "再生"}>
					<IconButton
						aria-label={playing ? "一時停止" : "再生"}
						onClick={() => setPlaying((value) => !value)}
						disabled={session.status !== "running"}
						color="primary"
					>
						{playing ? <PauseIcon /> : <PlayArrowIcon />}
					</IconButton>
				</Tooltip>
				<FormControl size="small">
					<Select
						aria-label="再生速度"
						value={speed}
						onChange={(e) => setSpeed(Number(e.target.value))}
					>
						{SPEED_OPTIONS.map((option) => (
							<MenuItem key={option} value={option}>
								×{option}
							</MenuItem>
						))}
					</Select>
				</FormControl>
				<Button
					size="small"
					variant="outlined"
					startIcon={<FastForwardIcon />}
					onClick={handleRunToEnd}
					disabled={session.status !== "running"}
				>
					結果まで
				</Button>
				<Tooltip title="最初から">
					<IconButton aria-label="最初から" onClick={onRestart}>
						<RestartAltIcon />
					</IconButton>
				</Tooltip>
			</Box>

			{/* 結果 */}
			{session.status === "finished" && (
				<Typography variant="body1" sx={{ fontWeight: 700, mb: 1 }}>
					集まりました：{formatElapsed(session.finishTimeSec ?? 0)}
					／総エナジー {Math.round(dishEnergyTotal).toLocaleString()}
				</Typography>
			)}
			{session.status === "timeout" && (
				<Typography variant="body1" color="error.main" sx={{ fontWeight: 700, mb: 1 }}>
					不足：
					{shortfall
						.map(
							(entry) =>
								`${ingredientLabel(entry.name)}×${entry.count}`,
						)
						.join("、")}
				</Typography>
			)}
			{session.status === "running" && (
				<Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
					参考エナジー（きのみ＋スキル）：
					{Math.round(
						session.totalBerryEnergy + session.totalSkillEnergy,
					).toLocaleString()}
				</Typography>
			)}

			{/* 食材の進捗 */}
			<Box sx={{ display: "flex", flexDirection: "column", gap: 0.75, mb: 2 }}>
				{requirements.map((requirement) => {
					const stock = session.stock[requirement.name] ?? 0;
					const ratio = Math.min(1, stock / requirement.count);
					return (
						<Box
							key={requirement.name}
							sx={{ display: "flex", alignItems: "center", gap: 1 }}
						>
							<IngredientIconView
								name={requirement.name}
								size={22}
								label={ingredientLabel(requirement.name)}
							/>
							<Box sx={{ flexGrow: 1 }}>
								<LinearProgress
									variant="determinate"
									value={ratio * 100}
									color={ratio >= 1 ? "success" : "primary"}
								/>
							</Box>
							<Typography
								variant="body2"
								sx={{ minWidth: 64, textAlign: "right" }}
							>
								{stock} / {requirement.count}
							</Typography>
						</Box>
					);
				})}
			</Box>

			{/* メンバー */}
			<Box sx={{ display: "flex", flexDirection: "column", gap: 1, mb: 2 }}>
				{session.slots.map((member, slotIndex) => {
					const vigor =
						member === null ? 0 : practiceVigorAt(member, now);
					return (
						<Box
							key={slotIndex}
							sx={{
								display: "flex",
								alignItems: "center",
								gap: 1,
								flexWrap: "wrap",
							}}
						>
							{member !== null ? (
								<PokemonIconView
									idForm={member.item.iv.idForm}
									size={36}
									label={pokemonLabel(member.item.iv.pokemonName)}
								/>
							) : (
								<Box sx={{ width: 36, height: 36 }} />
							)}
							<Box sx={{ minWidth: 118, flexGrow: 1 }}>
								{member !== null ? (
									<>
										<Typography variant="body2" sx={{ fontWeight: 700 }}>
											{pokemonLabel(member.item.iv.pokemonName)} Lv
											{member.item.iv.level}
										</Typography>
										<Box
											sx={{
												display: "flex",
												alignItems: "center",
												gap: 0.5,
											}}
										>
											<Box sx={{ width: 56 }}>
												<LinearProgress
													variant="determinate"
													value={Math.min(100, vigor)}
													color={
														vigor > 40 ? "success" : "warning"
													}
												/>
											</Box>
											<Typography variant="caption" color="text.secondary">
												元気 {Math.floor(vigor)}・おてつだい{" "}
												{member.helpCount}
												{member.extraHelpCount > 0 &&
													`+${member.extraHelpCount}`}
												・食材 {member.ingredientProduced}
											</Typography>
										</Box>
										{member.lastSkillName !== null && (
											<Typography variant="caption" color="text.secondary">
												直近：{skillLabel(member.lastSkillName)}
												（{member.skillCount}回）
											</Typography>
										)}
									</>
								) : (
									<Typography variant="body2" color="text.secondary">
										空き
									</Typography>
								)}
							</Box>
							<FormControl size="small" sx={{ minWidth: 132 }}>
								<Select
									aria-label={`枠${slotIndex + 1}の交代`}
									value={
										member === null ? "" : String(member.item.id)
									}
									onChange={(e) =>
										handleSwap(slotIndex, e.target.value)
									}
									displayEmpty
								>
									<MenuItem value="">（空き）</MenuItem>
									{boxItems
										.filter(
											(entry) =>
												entry.id === member?.item.id ||
												!usedIds.has(entry.id),
										)
										.map((entry) => (
											<MenuItem
												key={entry.id}
												value={String(entry.id)}
											>
												{pokemonLabel(entry.iv.pokemonName)} Lv
												{entry.iv.level}
											</MenuItem>
										))}
								</Select>
							</FormControl>
						</Box>
					);
				})}
			</Box>

			{/* イベントログ */}
			{recentEvents.length > 0 && (
				<Box>
					<Typography variant="subtitle2" sx={{ mb: 0.5 }}>
						ログ
					</Typography>
					{recentEvents.map((event, index) => (
						<Typography
							key={`${event.timeSec}-${index}`}
							variant="caption"
							color="text.secondary"
							sx={{ display: "block" }}
						>
							{formatDay(event.timeSec)}日目 {formatClock(event.timeSec)}{" "}
							{eventText(event)}
						</Typography>
					))}
				</Box>
			)}
		</Box>
	);
}
