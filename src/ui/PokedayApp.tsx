import DarkModeIcon from "@mui/icons-material/DarkMode";
import EditIcon from "@mui/icons-material/Edit";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import LightModeIcon from "@mui/icons-material/LightMode";
import MenuBookIcon from "@mui/icons-material/MenuBook";
import RefreshIcon from "@mui/icons-material/Refresh";
import StarBorderIcon from "@mui/icons-material/StarBorder";
import StarIcon from "@mui/icons-material/Star";
import AppBar from "@mui/material/AppBar";
import Badge from "@mui/material/Badge";
import Accordion from "@mui/material/Accordion";
import AccordionDetails from "@mui/material/AccordionDetails";
import AccordionSummary from "@mui/material/AccordionSummary";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import Container from "@mui/material/Container";
import Dialog from "@mui/material/Dialog";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import FormControl from "@mui/material/FormControl";
import FormControlLabel from "@mui/material/FormControlLabel";
import IconButton from "@mui/material/IconButton";
import InputLabel from "@mui/material/InputLabel";
import LinearProgress from "@mui/material/LinearProgress";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Select from "@mui/material/Select";
import Snackbar from "@mui/material/Snackbar";
import Switch from "@mui/material/Switch";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import Tab from "@mui/material/Tab";
import TableRow from "@mui/material/TableRow";
import Tabs from "@mui/material/Tabs";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Toolbar from "@mui/material/Toolbar";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import CssBaseline from "@mui/material/CssBaseline";
import {
	alpha,
	createTheme,
	responsiveFontSizes,
	ThemeProvider,
} from "@mui/material/styles";
import React from "react";
import {
	calculateMinimumWorkDaysDetail,
	createPokedayHelpParameterFromSettings,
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
	type PokedayMemberScenarioData,
} from "../calc/Pokeday";
import {
	adjustFillerCrewBerryBurst,
	calculateBoxRecipeResult,
	calculateCombinedTables,
	calculateFillerCrewResult,
	fillerHelpingBonusExpectedCount,
	calculateNightChanceSources,
	calculateNightCrewResult,
	calculateSupportCrews,
	type CrewMemberDataCache,
	type CollectedIngredient,
	type CombinedScenario,
	type CombinedScenarioTable,
	type CombinedTableRole,
	type CombinedTableRow,
	type NightRecipientYieldCache,
	type VigorCrewMemberResult,
	type VigorScenarioMain,
	getIngredientSlotNames,
	getPotExpansionAmount,
	getTastyChanceAmount,
	getVigorRecoveryAmount,
	isChanceCrewCandidate,
	isPotCrewCandidate,
	isVigorCrewCandidate,
	loadAutoTeams,
	loadBoxEntries,
	loadBoxSort,
	loadChanceTeams,
	loadFillerTeams,
	loadIngredientEnabled,
	loadManualTeams,
	loadNightTeam,
	loadPotTeams,
	loadVigorTeams,
	migrateAutoTeams,
	migrateChanceTeams,
	migrateFillerTeams,
	migrateManualTeams,
	migrateNightTeam,
	migratePotTeams,
	migrateVigorTeams,
	prepareAutoCrewCandidates,
	pruneAutoTeams,
	pruneChanceTeams,
	pruneFillerTeams,
	pruneManualTeams,
	pruneNightTeam,
	prunePotTeams,
	pruneVigorTeams,
	resolveAutoTeam,
	resolveChanceTeam,
	resolveFillerCrew,
	resolveManualTeam,
	resolveNightTeam,
	resolvePotTeam,
	resolveVigorTeam,
	saveAutoTeams,
	saveBoxEntries,
	saveChanceTeams,
	saveFillerTeams,
	saveIngredientEnabled,
	saveManualTeams,
	saveNightTeam,
	savePotTeams,
	saveVigorTeams,
	selectRecipeCrews,
	selectRecipeTeam,
	setIngredientEnabled,
	sortBoxEntries,
	CHANCE_TEAM_SIZE,
	DEFAULT_CHANCE_TARGET_ACTIVATIONS,
	DEFAULT_FILLER_MODE_SELECTION,
	FILLER_TEAM_SIZE,
	NIGHT_TEAM_SIZE,
	POT_TEAM_SIZE,
	RECIPE_TEAM_SIZE,
	VIGOR_STORED_SLOT_COUNT,
	VIGOR_TEAM_SIZE,
	type AutoTeams,
	type BoxDetailMaps,
	type BoxEntry,
	type BoxRecipeResult,
	type BoxSortConfig,
	type ChanceTeams,
	type FillerCrewMode,
	type FillerCrewModeSelection,
	type FillerTeams,
	type ManualTeams,
	type NightTeam,
	type PotTeams,
	type RecipeIngredientEnabled,
	type VigorTeams,
} from "../calc/box";
import {
	HEAVY_AUTO_VARIANTS,
	loadHeavyAutoOptions,
	saveHeavyAutoOptions,
	searchHeavyAuto,
	type HeavyAutoVariant,
	type HeavyAutoOptions,
	type HeavyComposition,
	type HeavySearchProgress,
	type HeavySearchResult,
} from "../calc/heavyAuto";
import {
	DAY_PLAN_VARIANTS,
	searchDayPlanAuto,
	type DayPlanComposition,
	type DayPlanSearchProgress,
	type DayPlanSearchResult,
} from "../calc/dayPlanAuto";
import {
	loadCheckedRecipes,
	saveCheckedRecipes,
	toggleCheckedRecipe,
} from "../calc/recipeChecks";
import {
	loadSectionCollapsed,
	saveSectionCollapsed,
	toggleSectionCollapsed,
	type CrewSectionKey,
	type SectionCollapsedState,
} from "../calc/sectionCollapse";
import {
	addBoxProfile,
	deleteBoxProfile,
	duplicateBoxProfile,
	loadBoxProfiles,
	renameBoxProfile,
	switchBoxProfile,
	type BoxProfilesState,
} from "../calc/profiles";
import BoxView, { EditEntryForm } from "./BoxView";
import CalculationGuideDialog from "./CalculationGuide";
import {
	loadColorMode,
	saveColorMode,
	type PokedayColorMode,
} from "./colorMode";
import ProfileSwitcher from "./ProfileSwitcher";
import { buildReloadUrl, useUpdateCheck } from "./updateCheck";
import {
	fieldBonusOf,
	loadFieldSettings,
	loadHelpSettings,
	saveFieldSettings,
	saveHelpSettings,
	type PokedayFieldSettings,
	type PokedayHelpSettings,
} from "../calc/settings";
import {
	createStrengthParameter,
	fieldsData,
	getFavoriteBerries,
	isExpertField,
	noFavoriteFieldIndex,
	normalizeStrengthParameter,
	pokemonIdFormByName,
	PokemonTypes,
	upstreamEvents,
	NoTap,
	type IngredientName,
	type PokemonBoxItem,
	type PokemonType,
	type StrengthParameter,
} from "../calc/upstream";
import {
	getRecipesByIngredient,
	pokedayRecipeGroups,
	type PokedayRecipe,
	type PokedayRecipeCategory,
} from "../data/pokedayRecipes";
import {
	boxItemLabel,
	eventLabel,
	fieldLabel,
	ingredientLabel,
	mainSkillLabel,
	pokemonLabel,
	pokemonTypeLabel,
} from "../data/names";
import {
	berryLabel,
	BerryIconView,
	DishImage,
	IngredientIconView,
	IngredientSlotsView,
	OtherIngredientIconView,
	PokemonIconView,
	RandomIngredientIconView,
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
	/**
	 * 24時間では集め切れず、上限なし（24時間超の稼働前提）で
	 * 解き直した結果かどうか。true のとき boxShortfall は
	 * 24時間時点の不足を表す。
	 */
	boxExceedsDayLimit: boolean;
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
		/** 必要時間（時間）。0 なら「編成不要」。24時間超で解き直した場合は24を超える。 */
		hours: number;
		/** このメンバーの不足（不足がある食材だけ）。 */
		shortfall: ShortfallEntry[];
		/** このメンバーの参考エナジー（きのみ＋スキル、稼働時間で按分）。 */
		energy: number;
	}[];
	/** チーム全体の不足（不足がある食材だけ）。 */
	boxShortfall: ShortfallEntry[];
	/**
	 * スキル（メンバ依存）（おてつだいサポートS・おてつだい
	 * ブーストなど）で差し引かれた食材（差し引いた食材だけ）。
	 */
	boxTeamSkillBonus: { name: IngredientName; label: string; count: number }[];
	/** 参考エナジーの合計（きのみ＋スキル）。チームが無いとき null。 */
	boxTotalEnergy: number | null;
	/** 1日あたりの参考エナジー。合計稼働日数が出ないとき null。 */
	boxReferenceEnergyPerDay: number | null;
	/** スキル（メンバ依存）のエナジー（合計の内数）。 */
	boxTeamSkillBonusEnergy: number;
	/** 手動チームかどうか（false なら自動選択）。 */
	isManual: boolean;
	/** ピッカーに表示中のチーム（枠順のシリアライズ文字列、空き枠は null）。 */
	teamSlots: (string | null)[];
	/** 鍋要員のピッカーに表示中の枠（枠順のシリアライズ文字列、空き枠は null）。 */
	potSlots: (string | null)[];
	/** 鍋要員の計算結果（参考値。効率には入らない）。 */
	pot: {
		/** 拡張が必要かどうか。 */
		required: boolean;
		/** 1食分の食材合計。 */
		perMealTotal: number;
		/** 実効鍋容量（チケット使用時は基本容量×1.5）。 */
		effectiveCapacity: number;
		/** 1日に必要な拡張量。 */
		dayRequirement: number;
		/** 本隊の鍋拡張クレジットの充当量。 */
		mainTeamCredit: number;
		/** 回復隊の鍋拡張クレジットの充当量（相互クレジット）。 */
		vigorCrewCredit: number;
		/** 回復隊クレジットの出どころ（メンバーごとの内訳）。 */
		vigorCrewCreditMembers: {
			name: string;
			idForm: number;
			level: number;
			amountPerActivation: number;
			activations: number;
			amount: number;
		}[];
		/** 鍋要員がまかなう必要量。 */
		crewRequirement: number;
		/** 要員が1日に必要な発動回数（整数）。 */
		requiredActivations: number;
		/** 24時間以内に到達できるかどうか。 */
		feasible: boolean;
		/** クルー全員の必要時間（到達不能・未設定のとき null）。 */
		hours: number | null;
		/** クルー全員の合計稼働時間（人時 = T × 人数）。到達不能のとき null。 */
		totalCrewHours: number | null;
		/** 推定総発動回数。 */
		totalActivations: number;
		/** 24時間でも足りない拡張量。 */
		remainingShortfall: number;
		/** クルー合計の参考エナジー。 */
		totalReferenceEnergy: number;
		/** メンバーごとの表示情報。 */
		members: {
			name: string;
			idForm: number;
			level: number;
			amountPerActivation: number;
			hours: number;
			referenceEnergy: number;
		}[];
	};
	/** 回復要員のピッカーに表示中の枠（空き枠は null）。 */
	vigorSlots: (string | null)[];
	/** 元気維持の計算結果（参考値。効率には入らない）。 */
	vigor: {
		/** 本隊が設定されているかどうか。 */
		hasTeam: boolean;
		/** 本隊メンバーの回復量（元気ポイント/日）。 */
		memberRecoveryOutput: number;
		/** 回復を出している本隊メンバーごとの内訳（回復量>0のみ）。 */
		memberRecoveryMembers: {
			name: string;
			idForm: number;
			level: number;
			recoveryOutput: number;
		}[];
		/** げんきチャージSの自己回復の合計（元気ポイント/日）。
		 * 必要回復量の総量から相殺される分で、回復出力には入らない。 */
		selfRecoveryTotal: number;
		/** 自己回復を持つ本隊メンバーごとの内訳（自己回復量>0のみ）。 */
		selfRecoveryMembers: {
			name: string;
			idForm: number;
			level: number;
			selfRecovery: number;
		}[];
		/** 鍋隊からの回復クレジット（相互クレジット。元気ポイント/日）。 */
		potCrewRecoveryCredit: number;
		/** 鍋隊クレジットの出どころ（鍋隊メンバーごとの内訳）。 */
		potCrewRecoveryMembers: {
			name: string;
			idForm: number;
			level: number;
			pointsPerActivation: number;
			activations: number;
			points: number;
		}[];
		/** 下限ごとの結果（95・61の並び）。 */
		floors: {
			/** 維持する下限。 */
			floor: number;
			/** 必要回復量（元気ポイント/日。低下総量465 − 無料分）。 */
			requiredRecovery: number;
			/** 全隊の顔ぶれの無料分の合計。 */
			faceFreeAllowance: number;
			/** 実際に働いた顔ぶれの異なり数。 */
			faceCount: number;
			/** 本隊の回復量（この下限の割り当て稼働日数で按分）。 */
			memberRecoveryOutput: number;
			/** 自己回復の相殺（この下限の割り当て稼働日数で按分）。 */
			selfRecoveryTotal: number;
			/** 回復要員がまかなう残り。 */
			remainder: number;
			/** 回復要員が24時間以内にまかなえるかどうか。 */
			crewFeasible: boolean;
			/** 回復要員全員の必要時間。 */
			crewHours: number | null;
			/** 回復要員の稼働日数。 */
			crewDays: number | null;
			/** 24時間でも足りない回復ポイント。 */
			crewRemainingPoints: number;
			/** 回復要員合計の参考エナジー。 */
			totalReferenceEnergy: number;
			/** 回復要員ごとの表示情報。 */
			members: {
				name: string;
				idForm: number;
				level: number;
				pointsPerActivation: number;
				hours: number;
				referenceEnergy: number;
			}[];
		}[];
		/** シナリオごとの本隊の上限なしLP稼働日数。 */
		scenarioDays: {
			maintain95: number | null;
			maintain61: number | null;
			noRecovery: number | null;
		};
	};
	/** 料理チャンス要員のピッカーに表示中の枠（空き枠は null）。 */
	chanceSlots: (string | null)[];
	/** 料理チャンス要員の目標発動回数（1日あたり・合計）。 */
	chanceTarget: number;
	/** 料理チャンス要員の計算結果（参考値。効率には入らない）。 */
	chance: {
		/** 目標に到達できるかどうか。 */
		targetReached: boolean;
		/** クルー全員の必要時間。 */
		hours: number;
		/** クルー全員の合計稼働時間（人時 = T × 人数）。 */
		totalCrewHours: number;
		/** 推定総発動回数。 */
		totalActivations: number;
		/** 持ち越しの開始ボーナス（%）。 */
		carryoverBonus: number;
		/** 要員の限界貢献としてのエナジー増加期待値（1日分）。 */
		incrementalGain: number;
		/** 稼働効率（要員の限界貢献 ÷ 稼働日数）。稼働なしのとき null。 */
		gainPerWorkDay: number | null;
		/** クルー合計の参考エナジー。 */
		totalReferenceEnergy: number;
		/** メンバーごとの表示情報。 */
		members: {
			name: string;
			idForm: number;
			level: number;
			chancePerActivation: number;
			hours: number;
			referenceEnergy: number;
		}[];
		/**
		 * 本隊のチャンスによる増加期待値（1日分）。チャンス枠の
		 * 増加期待値には混ぜず、本隊の参考エナジー側に加算する。
		 */
		mainChanceGain: number;
		/** 本隊のチャンス持ちの推定発動回数合計（1日分）。 */
		mainTeamActivations: number;
		/** 本隊だけで1日を通して積み上がる確率の合計（%ポイント）。 */
		mainTeamAccrual: number;
		/** 本隊だけで食事ごとに積み上がっている確率（%ポイント）。 */
		mainTeamAccrualAtMeals: number[];
		/** 本隊のチャンス持ちごとの表示情報。 */
		mainTeamMembers: {
			name: string;
			idForm: number;
			level: number;
			chancePerActivation: number;
			hours: number;
			activations: number;
		}[];
		/**
		 * 鍋隊のマジカルフレイムによる増加期待値（1日分）。
		 * チャンス要員の増加期待値には混ぜない。
		 */
		potChanceGain: number;
		/** 鍋隊のマジカルフレイム持ちの推定発動回数合計（1日分）。 */
		potTeamActivations: number;
		/** 鍋隊だけで1日を通して積み上がる確率の合計（%ポイント）。 */
		potTeamAccrual: number;
		/** 鍋隊だけで食事ごとに積み上がっている確率（%ポイント）。 */
		potTeamAccrualAtMeals: number[];
		/** 鍋隊のマジカルフレイム持ちごとの表示情報。 */
		potTeamMembers: {
			name: string;
			idForm: number;
			level: number;
			chancePerActivation: number;
			hours: number;
			activations: number;
		}[];
		/** 夜間隊のチャンスによる増加期待値（1日分）。 */
		nightChanceGain: number;
		/** 夜間隊のチャンス持ちの推定発動回数合計（寝時間内）。 */
		nightTeamActivations: number;
		/** 夜間隊だけで積み上がる確率の合計（%ポイント）。 */
		nightTeamAccrual: number;
		/** 夜間隊だけで食事ごとに積み上がっている確率。 */
		nightTeamAccrualAtMeals: number[];
		/** 夜間隊のチャンス持ちごとの表示情報。 */
		nightTeamMembers: {
			name: string;
			idForm: number;
			level: number;
			chancePerActivation: number;
			hours: number;
			activations: number;
		}[];
	};
	/** 合計表（ポケモン×項目、シナリオ別。参考値）。 */
	tables: CombinedScenarioTable[];
	/** すきま隊のピッカーに表示中の枠（空き枠は null）。 */
	fillerSlots: (string | null)[];
	/** すきま隊の枠ごとのモード選択（表示枠の並び）。 */
	fillerModeSelections: FillerCrewModeSelection[];
	/** すきま隊の計算結果（参考値。効率には入らない）。 */
	filler: {
		/** 余り時間（人日）。本隊の日数が出ないとき null。 */
		remainingDays: number | null;
		/** 要員が埋めた合計日数（人日）。 */
		totalDays: number;
		/** 要員合計の参考エナジー。 */
		totalReferenceEnergy: number;
		/** うち鍋の隙間食材ぶんのエナジー合計（モード「抽選する」のみ）。 */
		totalIngredientEnergy: number;
		/** メンバーごとの表示情報。 */
		members: {
			name: string;
			idForm: number;
			level: number;
			slotIndex: number;
			modeSelection: FillerCrewModeSelection;
			mode: FillerCrewMode;
			energyPerHour: number;
			hours: number;
			referenceEnergy: number;
		}[];
	};
};

/** カード表示の数値1つ分（ラベル＋太字の値）。note は値の下に
 * 小さく添える注記（合算効率の「5人日を超過」など）。 */
function RecipeStat({
	label,
	value,
	valueColor,
	note,
}: {
	label: string;
	value: string;
	valueColor?: string;
	note?: string;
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
			{note !== undefined && (
				<Typography
					variant="caption"
					color="error.main"
					sx={{ display: "block", lineHeight: 1.2 }}
				>
					{note}
				</Typography>
			)}
		</Box>
	);
}

/** 隊セクションの見出しに出す1行サマリー。isError のときは
 * 不足・未達などを示すため赤く出す。 */
type SectionSummary = { text: string; isError?: boolean };

/** 本隊のサマリー：稼働日数と稼働効率（自分のチーム）。 */
function mainSectionSummary(row: RecipeRow): SectionSummary {
	if (row.boxTeam.length === 0) {
		return { text: "チーム未設定" };
	}
	if (row.boxTotalDays === null) {
		return { text: "集め切れません", isError: true };
	}
	const efficiency =
		row.boxEnergyPerDay === null
			? "—"
			: formatNumber(row.boxEnergyPerDay);
	return {
		text: `${row.boxTotalDays.toFixed(2)}日・効率 ${efficiency}${
			row.boxExceedsDayLimit ? "（24時間超）" : ""
		}`,
	};
}

/** 鍋隊のサマリー：のべ人日と必要発動回数への到達可否。 */
function potSectionSummary(row: RecipeRow): SectionSummary {
	const pot = row.pot;
	if (!pot.required) {
		return { text: "鍋拡張は不要" };
	}
	if (pot.crewRequirement <= 0) {
		return {
			text:
				pot.vigorCrewCredit > 0 &&
				pot.mainTeamCredit < pot.dayRequirement
					? "本隊と回復隊でまかなえます"
					: "本隊でまかなえます",
		};
	}
	if (pot.members.length === 0) {
		return {
			text: `未設定（あと${formatShortfallCount(pot.crewRequirement)}個分不足）`,
			isError: true,
		};
	}
	if (!pot.feasible) {
		return {
			text: `必要${pot.requiredActivations}回に24時間では届きません`,
			isError: true,
		};
	}
	const personDays =
		pot.totalCrewHours === null ? null : pot.totalCrewHours / 24;
	return {
		text: `${
			personDays === null ? "" : `のべ${personDays.toFixed(2)}人日・`
		}必要${pot.requiredActivations}回に到達`,
	};
}

/** チャンス隊のサマリー：増加期待値と稼働効率（限界貢献÷人日）。 */
function chanceSectionSummary(row: RecipeRow): SectionSummary {
	const chance = row.chance;
	if (chance.members.length === 0) {
		return {
			text:
				chance.mainTeamMembers.length === 0 &&
				chance.potTeamMembers.length === 0 &&
				chance.nightTeamMembers.length === 0
					? "未設定"
					: "要員未設定（本隊・鍋隊・夜間隊分のみ）",
		};
	}
	const efficiency =
		chance.gainPerWorkDay === null
			? "—"
			: formatNumber(chance.gainPerWorkDay);
	return {
		text: `増加期待値 +${formatNumber(chance.incrementalGain)}・効率 ${efficiency}/日${
			chance.targetReached ? "" : "（目標未達）"
		}`,
		isError: !chance.targetReached,
	};
}

/** 元気維持のサマリー：95%維持の回復要員の人日と可否。 */
function vigorSectionSummary(row: RecipeRow): SectionSummary {
	const vigor = row.vigor;
	if (!vigor.hasTeam) {
		return { text: "チーム未設定" };
	}
	const floor95 = vigor.floors.find((floor) => floor.floor === 95);
	if (floor95 === undefined) {
		return { text: "—" };
	}
	if (floor95.remainder <= 0) {
		return {
			text:
				vigor.potCrewRecoveryCredit > 0 &&
				vigor.memberRecoveryOutput + vigor.selfRecoveryTotal <
					floor95.requiredRecovery
					? "95維持：本隊と鍋隊でまかなえます"
					: "95維持：本隊でまかなえます",
		};
	}
	if (floor95.members.length === 0) {
		return { text: "95維持：回復要員が未設定", isError: true };
	}
	if (!floor95.crewFeasible) {
		return { text: "95維持：24時間では足りません", isError: true };
	}
	return { text: `95維持：のべ${(floor95.crewDays ?? 0).toFixed(2)}人日` };
}

/** すきま隊のサマリー：余り時間・稼働人日・参考エナジー。 */
function fillerSectionSummary(row: RecipeRow): SectionSummary {
	const filler = row.filler;
	if (filler.remainingDays === null) {
		return { text: "余り時間を出せません" };
	}
	if (filler.remainingDays <= 0) {
		return { text: "余りなし（5人日を使い切り）" };
	}
	if (filler.members.length === 0) {
		return { text: `余り${filler.remainingDays.toFixed(2)}日・未設定` };
	}
	return {
		text: `余り${filler.remainingDays.toFixed(2)}日・稼働${filler.totalDays.toFixed(2)}人日・参考 ${formatNumber(filler.totalReferenceEnergy)}`,
	};
}

/**
 * 折り畳み可能な隊セクション。見出し（隊名＋1行サマリー）は
 * 折り畳んでも常時見え、サマリーで要点だけ分かるようにする。
 * 折り畳み状態は隊の種類ごとに全体設定として保存され、全レシピで
 * 共通に効く（sectionCollapse.ts）。開閉は重いアコーディオンと
 * 同じ高速化方針で、アニメーションなし・閉じたら中身を外す。
 * 見出し内の操作要素（スイッチ等）はクリックの伝播を止めて
 * 開閉と競合しないようにすること。
 */
function CollapsibleCrewSection({
	testId,
	title,
	summary,
	headerExtra,
	collapsed,
	onToggle,
	marginTop = 1.5,
	children,
}: {
	testId: string;
	title: string;
	summary: SectionSummary;
	headerExtra?: React.ReactNode;
	collapsed: boolean;
	onToggle: () => void;
	marginTop?: number;
	children: React.ReactNode;
}): React.JSX.Element {
	return (
		<Accordion
			disableGutters
			elevation={0}
			expanded={!collapsed}
			onChange={onToggle}
			slotProps={{ transition: { timeout: 0, unmountOnExit: true } }}
			sx={{
				mt: marginTop,
				backgroundColor: "transparent",
				"&:before": { display: "none" },
			}}
			data-testid={testId}
		>
			<AccordionSummary
				expandIcon={<ExpandMoreIcon />}
				sx={{
					px: 0,
					"& .MuiAccordionSummary-content": { my: 0.5, minWidth: 0 },
				}}
			>
				<Box sx={{ width: "100%", minWidth: 0 }}>
					<Box
						sx={{
							display: "flex",
							alignItems: "center",
							gap: 1,
							flexWrap: "wrap",
						}}
					>
						<Typography variant="subtitle2">{title}</Typography>
						{headerExtra}
					</Box>
					<Typography
						variant="body2"
						color={summary.isError ? "error.main" : "text.secondary"}
						sx={{
							mt: 0.25,
							whiteSpace: "nowrap",
							overflow: "hidden",
							textOverflow: "ellipsis",
						}}
					>
						{summary.text}
					</Typography>
				</Box>
			</AccordionSummary>
			<AccordionDetails sx={{ px: 0, pt: 0, pb: 0 }}>
				{children}
			</AccordionDetails>
		</Accordion>
	);
}

/** 編成ピッカーの候補ポケモン1匹分の編集ボタン。押しても候補が
 * 選択されてしまわないよう、マウスイベントの伝播を止める。
 * メニューを閉じて編集ダイアログを開くところまでが役目で、
 * 実際の開閉は呼び出し側の onEditBoxItem ハンドラが担う。 */
function PickerItemEditButton({
	item,
	onEditBoxItem,
}: {
	item: PokemonBoxItem;
	onEditBoxItem: (item: PokemonBoxItem) => void;
}): React.JSX.Element {
	return (
		<IconButton
			aria-label={`${boxItemLabel(item)}を編集`}
			onMouseDown={(event) => event.stopPropagation()}
			onClick={(event) => {
				event.stopPropagation();
				onEditBoxItem(item);
			}}
			sx={{ ml: "auto", flexShrink: 0 }}
		>
			<EditIcon fontSize="small" />
		</IconButton>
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
	/** 候補ポケモンの編集（ピッカーからボックス編集ダイアログを開く）。 */
	onEditBoxItem: (item: PokemonBoxItem) => void;
};

/** レシピの5枠チーム選択。元のダイアログと同じくレスポンシブな
 * グリッドに並べ、狭い画面では1列（＝タップしやすい大きさ）になる。 */
const RecipeTeamPicker = React.memo(function RecipeTeamPicker({
	row,
	pickerBoxItems,
	recipeSupplyPerDay,
	onSlotChange,
	onReset,
	onEditBoxItem,
}: TeamPickerProps): React.JSX.Element {
	// 編集ボタンを押したときにメニューを閉じられるよう、開いている
	// 枠をこのピッカーで管理する（Select の open を制御する）。
	const [openSlot, setOpenSlot] = React.useState<number | null>(null);
	const handleEditBoxItem = (item: PokemonBoxItem) => {
		setOpenSlot(null);
		onEditBoxItem(item);
	};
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
								open={openSlot === slotIndex}
								onOpen={() => setOpenSlot(slotIndex)}
								onClose={() => setOpenSlot(null)}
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
													label={boxItemLabel(item)}
												/>
												<Typography variant="body2">
													{boxItemLabel(item)}{" "}
													Lv{item.iv.level}
												</Typography>
												<IngredientSlotsView
													names={getIngredientSlotNames(item.iv)}
													level={item.iv.level}
													size={18}
												/>
												<Typography variant="body2">
													（
													{recipeSupplyPerDay(item, row.recipe).toFixed(1)}
													個/日）
												</Typography>
											</Box>
											<PickerItemEditButton
												item={item}
												onEditBoxItem={handleEditBoxItem}
											/>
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

type NightTeamPickerProps = {
	/** 枠順のシリアライズ文字列（null は空き枠）。 */
	slots: NightTeam;
	/** 候補（チェック済みボックス項目）。 */
	pickerBoxItems: PokemonBoxItem[];
	onSlotChange: (slotIndex: number, value: string) => void;
	/** 候補ポケモンの編集（ピッカーからボックス編集ダイアログを開く）。 */
	onEditBoxItem: (item: PokemonBoxItem) => void;
};

/**
 * 夜間編成の選択（ステップ1）。夜間に育成したいポケモンを
 * 0〜5匹固定する全レシピ共通の枠で、夜間（8.5時間）の生産が
 * 各レシピの合計に加わり、その分すきま隊の枠が減る。
 */
function NightTeamPicker({
	slots,
	pickerBoxItems,
	onSlotChange,
	onEditBoxItem,
}: NightTeamPickerProps): React.JSX.Element {
	const [openSlot, setOpenSlot] = React.useState<number | null>(null);
	const handleEditBoxItem = (item: PokemonBoxItem) => {
		setOpenSlot(null);
		onEditBoxItem(item);
	};
	const filledCount = slots.filter((slot) => slot !== null).length;
	return (
		<Box sx={{ mt: 2 }} data-testid="night-team-picker">
			<Typography variant="subtitle2">夜間編成</Typography>
			<Typography variant="body2" color="text.secondary" gutterBottom>
				夜間（睡眠8.5時間）に育成したいポケモンを0〜5匹固定できます。
				夜間の生産（きのみ・スキル・食材）が各レシピの合計に加わり、
				その分すきま隊の枠が減ります。自動編成では選び直されません。
				{filledCount > 0 &&
					`現在${filledCount}匹で、枠を${(filledCount * 8.5).toFixed(1)}時間ぶん使います。`}
			</Typography>
			<Box
				sx={{
					display: "grid",
					gridTemplateColumns: "repeat(auto-fit, minmax(14rem, 1fr))",
					gap: 1,
				}}
			>
				{slots.map((slotValue, slotIndex) => {
					const chosenElsewhere = new Set(
						slots.filter((_, index) => index !== slotIndex),
					);
					return (
						<FormControl key={slotIndex} size="small" fullWidth>
							<InputLabel>{`夜間${slotIndex + 1}`}</InputLabel>
							<Select
								label={`夜間${slotIndex + 1}`}
								value={slotValue ?? ""}
								open={openSlot === slotIndex}
								onOpen={() => setOpenSlot(slotIndex)}
								onClose={() => setOpenSlot(null)}
								onChange={(e) =>
									onSlotChange(slotIndex, e.target.value)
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
													label={boxItemLabel(item)}
												/>
												<Typography variant="body2">
													{boxItemLabel(item)}{" "}
													Lv{item.iv.level}
												</Typography>
												<IngredientSlotsView
													names={getIngredientSlotNames(item.iv)}
													level={item.iv.level}
													size={18}
												/>
											</Box>
											<PickerItemEditButton
												item={item}
												onEditBoxItem={handleEditBoxItem}
											/>
										</MenuItem>
									))}
							</Select>
						</FormControl>
					);
				})}
			</Box>
		</Box>
	);
}

type PotCrewSectionProps = {
	row: RecipeRow;
	/** 鍋要員の候補（鍋拡張スキル持ちのチェック済みボックス項目）。 */
	potPickerItems: PokemonBoxItem[];
	onPotSlotChange: (
		recipeName: string,
		slotIndex: number,
		value: string,
		currentSlots: (string | null)[],
	) => void;
	/** 候補ポケモンの編集（ピッカーからボックス編集ダイアログを開く）。 */
	onEditBoxItem: (item: PokemonBoxItem) => void;
	/** セクションが折り畳まれているか（全体設定）。 */
	collapsed: boolean;
	onToggleSection: (key: CrewSectionKey) => void;
};

/** 鍋要員の表示と2枠の選択。鍋容量が足りないレシピで、鍋拡張スキル
 * 持ちを最大2匹セットし、必要な拡張量に到達するまでの時間（全員同じ）
 * と参考エナジーを出す。稼働効率には入らない参考値。 */
const RecipePotCrew = React.memo(function RecipePotCrew({
	row,
	potPickerItems,
	onPotSlotChange,
	onEditBoxItem,
	collapsed,
	onToggleSection,
}: PotCrewSectionProps): React.JSX.Element {
	const pot = row.pot;
	// 編集ボタンを押したときにメニューを閉じられるよう、開いている
	// 枠をこのピッカーで管理する（Select の open を制御する）。
	const [openSlot, setOpenSlot] = React.useState<number | null>(null);
	const handleEditBoxItem = (item: PokemonBoxItem) => {
		setOpenSlot(null);
		onEditBoxItem(item);
	};
	return (
		<CollapsibleCrewSection
			testId={`pot-crew-${row.recipe.name}`}
			title="鍋要員"
			summary={potSectionSummary(row)}
			headerExtra={<Chip label="参考" size="small" variant="outlined" />}
			collapsed={collapsed}
			onToggle={() => onToggleSection("pot")}
		>
			<Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
				鍋容量 {pot.effectiveCapacity}（1食 {pot.perMealTotal}個）
				{pot.required &&
					`・1日 ${pot.dayRequirement}個分の拡張が必要です`}
				{pot.mainTeamCredit > 0 &&
					`（本隊分 −${formatShortfallCount(pot.mainTeamCredit)}）`}
				{pot.vigorCrewCredit > 0 &&
					`（回復隊分 −${formatShortfallCount(pot.vigorCrewCredit)}）`}
			</Typography>
			{pot.vigorCrewCreditMembers.length > 0 && (
				<Box
					sx={{
						display: "flex",
						flexWrap: "wrap",
						gap: 1,
						alignItems: "center",
						mt: 0.25,
					}}
				>
					{pot.vigorCrewCreditMembers.map((member) => (
						<Box
							key={member.idForm + member.name + member.level}
							sx={{ display: "flex", alignItems: "center", gap: 0.5 }}
						>
							<PokemonIconView
								idForm={member.idForm}
								size={28}
								label={member.name}
							/>
							<Typography variant="body2">
								{member.name} Lv{member.level}（回復隊）
							</Typography>
							<Typography variant="body2">
								+{formatShortfallCount(member.amountPerActivation)}
								個/回 × 約
								{formatShortfallCount(member.activations)}回
							</Typography>
						</Box>
					))}
				</Box>
			)}
			{!pot.required ? (
				<Typography variant="body2" color="text.secondary">
					鍋拡張は不要です。
				</Typography>
			) : pot.crewRequirement <= 0 ? (
				<Typography variant="body2" color="text.secondary">
					{pot.vigorCrewCredit > 0 &&
					pot.mainTeamCredit < pot.dayRequirement
						? "本隊と回復隊の鍋拡張でまかなえます。"
						: "本隊の鍋拡張でまかなえます。"}
				</Typography>
			) : pot.members.length === 0 ? (
				<Typography variant="body2" color="error.main">
					鍋要員が未設定です（拡張が
					{formatShortfallCount(pot.crewRequirement)}個分足りません）
				</Typography>
			) : (
				<>
					{pot.feasible ? (
						<Typography variant="body2" color="text.secondary">
							合計{pot.requiredActivations}回・
							{pot.hours?.toFixed(1)}時間で到達します
							{pot.totalCrewHours !== null &&
								pot.totalCrewHours > 0 &&
								`（合計${pot.totalCrewHours.toFixed(1)}時間・${pot.members.length}人分）`}
							{pot.totalReferenceEnergy > 0 &&
								`・参考エナジー合計 ${formatNumber(pot.totalReferenceEnergy)}`}
						</Typography>
					) : pot.remainingShortfall > 0 ? (
						<Typography variant="body2" color="error.main">
							24時間では拡張が
							{formatShortfallCount(pot.remainingShortfall)}
							個分足りません
						</Typography>
					) : (
						<Typography variant="body2" color="error.main">
							24時間では発動回数があと約
							{formatShortfallCount(
								pot.requiredActivations - pot.totalActivations,
							)}
							回足りません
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
						{pot.members.map((member) => (
							<Box
								key={member.idForm + member.name + member.level}
								sx={{ display: "flex", alignItems: "center", gap: 0.5 }}
							>
								<PokemonIconView
									idForm={member.idForm}
									size={28}
									label={member.name}
								/>
								<Typography variant="body2">
									{member.name} Lv{member.level}
								</Typography>
								<Typography variant="body2">
									+{member.amountPerActivation}/回
								</Typography>
								<Typography variant="body2">
									{member.hours.toFixed(1)}時間
								</Typography>
								{member.hours > 0 && (
									<Typography variant="body2" color="text.secondary">
										参考 {formatNumber(member.referenceEnergy)}
									</Typography>
								)}
							</Box>
						))}
					</Box>
				</>
			)}
			<Box
				sx={{
					display: "grid",
					gridTemplateColumns: "repeat(auto-fit, minmax(14rem, 1fr))",
					gap: 1,
					mt: 1,
				}}
			>
				{row.potSlots.map((slotValue, slotIndex) => {
					const chosenElsewhere = new Set(
						row.potSlots.filter((_, index) => index !== slotIndex),
					);
					return (
						<FormControl key={slotIndex} size="small" fullWidth>
							<InputLabel>{`鍋要員${slotIndex + 1}`}</InputLabel>
							<Select
								label={`鍋要員${slotIndex + 1}`}
								value={slotValue ?? ""}
								open={openSlot === slotIndex}
								onOpen={() => setOpenSlot(slotIndex)}
								onClose={() => setOpenSlot(null)}
								onChange={(e) =>
									onPotSlotChange(
										row.recipe.name,
										slotIndex,
										e.target.value,
										row.potSlots,
									)
								}
							>
								<MenuItem value="">
									<em>なし</em>
								</MenuItem>
								{potPickerItems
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
													label={boxItemLabel(item)}
												/>
												<Typography variant="body2">
													{boxItemLabel(item)}{" "}
													Lv{item.iv.level}
												</Typography>
												<Typography variant="body2">
													（+{getPotExpansionAmount(item)}/回）
												</Typography>
											</Box>
											<PickerItemEditButton
												item={item}
												onEditBoxItem={handleEditBoxItem}
											/>
										</MenuItem>
									))}
							</Select>
						</FormControl>
					);
				})}
			</Box>
		</CollapsibleCrewSection>
	);
});

type ChanceCrewSectionProps = {
	row: RecipeRow;
	/** 料理チャンス要員の候補（チャンス系スキル持ちのチェック済みボックス項目）。 */
	chancePickerItems: PokemonBoxItem[];
	/**
	 * ピッカー全体の項目（保存済みの対象外項目の表示用）。
	 * チャンス要員に保存されたマジカルフレイムなど、候補から
	 * 外れた項目が枠に入っている場合に、その項目を対象外と
	 * 明示して表示するために使う。
	 */
	pickerBoxItems: PokemonBoxItem[];
	onChanceSlotChange: (
		recipeName: string,
		slotIndex: number,
		value: string,
		currentSlots: (string | null)[],
		currentTarget: number,
	) => void;
	onChanceTargetChange: (
		recipeName: string,
		target: number,
		currentSlots: (string | null)[],
	) => void;
	/** 候補ポケモンの編集（ピッカーからボックス編集ダイアログを開く）。 */
	onEditBoxItem: (item: PokemonBoxItem) => void;
	/** セクションが折り畳まれているか（全体設定）。 */
	collapsed: boolean;
	onToggleSection: (key: CrewSectionKey) => void;
};

/** 料理チャンス要員の表示と2枠の選択＋目標発動回数。
 * 目標回数に到達するまでの時間（全員同じ）と、大成功による
 * エナジー増加期待値・稼働効率を出す。稼働効率には入らない参考値。
 * 本隊にチャンス持ちがいる場合は、本隊だけで積み上がる量
 * （発動回数・確率）もあわせて出す。本隊分の増加期待値は
 * ここには混ぜず、本隊の参考エナジー側に加算する。
 * 鍋隊にマジカルフレイム持ちがいる場合も、鍋隊だけで
 * 積み上がる量を同じ形で出す（マジカルフレイムは鍋隊でのみ
 * 選択でき、そのチャンス効果がここに反映される）。夜間隊の
 * チャンス発動は翌朝の開始ボーナスとして同じ形で出す。 */
const RecipeChanceCrew = React.memo(function RecipeChanceCrew({
	row,
	chancePickerItems,
	pickerBoxItems,
	onChanceSlotChange,
	onChanceTargetChange,
	onEditBoxItem,
	collapsed,
	onToggleSection,
}: ChanceCrewSectionProps): React.JSX.Element {
	const chance = row.chance;
	// 編集ボタンを押したときにメニューを閉じられるよう、開いている
	// 枠をこのピッカーで管理する（Select の open を制御する）。
	const [openSlot, setOpenSlot] = React.useState<number | null>(null);
	const handleEditBoxItem = (item: PokemonBoxItem) => {
		setOpenSlot(null);
		onEditBoxItem(item);
	};
	return (
		<CollapsibleCrewSection
			testId={`chance-crew-${row.recipe.name}`}
			title="料理チャンス要員"
			summary={chanceSectionSummary(row)}
			headerExtra={<Chip label="参考" size="small" variant="outlined" />}
			collapsed={collapsed}
			onToggle={() => onToggleSection("chance")}
		>
			{chance.mainTeamMembers.length > 0 && (
				<>
					<Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
						本隊のチャンス：1日約
						{formatShortfallCount(chance.mainTeamActivations)}
						回発動・確率 +
						{formatShortfallCount(chance.mainTeamAccrual)}
						%まで積み上げ（朝食 +
						{formatShortfallCount(chance.mainTeamAccrualAtMeals[0] ?? 0)}
						%／昼食 +
						{formatShortfallCount(chance.mainTeamAccrualAtMeals[1] ?? 0)}
						%／夕食 +
						{formatShortfallCount(chance.mainTeamAccrualAtMeals[2] ?? 0)}
						%・大成功でリセット）
					</Typography>
					<Box
						sx={{
							display: "flex",
							flexWrap: "wrap",
							gap: 1,
							alignItems: "center",
							mt: 0.25,
						}}
					>
						{chance.mainTeamMembers.map((member) => (
							<Box
								key={member.idForm + member.name + member.level}
								sx={{ display: "flex", alignItems: "center", gap: 0.5 }}
							>
								<PokemonIconView
									idForm={member.idForm}
									size={28}
									label={member.name}
								/>
								<Typography variant="body2">
									{member.name} Lv{member.level}（本隊）
								</Typography>
								<Typography variant="body2">
									+{member.chancePerActivation}%/回
								</Typography>
								<Typography variant="body2">
									{member.hours.toFixed(1)}時間
								</Typography>
							</Box>
						))}
					</Box>
				</>
			)}
			{chance.potTeamMembers.length > 0 && (
				<>
					<Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
						鍋隊のチャンス：1日約
						{formatShortfallCount(chance.potTeamActivations)}
						回発動・確率 +
						{formatShortfallCount(chance.potTeamAccrual)}
						%まで積み上げ（朝食 +
						{formatShortfallCount(chance.potTeamAccrualAtMeals[0] ?? 0)}
						%／昼食 +
						{formatShortfallCount(chance.potTeamAccrualAtMeals[1] ?? 0)}
						%／夕食 +
						{formatShortfallCount(chance.potTeamAccrualAtMeals[2] ?? 0)}
						%・大成功でリセット）
					</Typography>
					<Box
						sx={{
							display: "flex",
							flexWrap: "wrap",
							gap: 1,
							alignItems: "center",
							mt: 0.25,
						}}
					>
						{chance.potTeamMembers.map((member) => (
							<Box
								key={member.idForm + member.name + member.level}
								sx={{ display: "flex", alignItems: "center", gap: 0.5 }}
							>
								<PokemonIconView
									idForm={member.idForm}
									size={28}
									label={member.name}
								/>
								<Typography variant="body2">
									{member.name} Lv{member.level}（鍋隊）
								</Typography>
								<Typography variant="body2">
									+{member.chancePerActivation}%/回
								</Typography>
								<Typography variant="body2">
									{member.hours.toFixed(1)}時間
								</Typography>
							</Box>
						))}
					</Box>
				</>
			)}
			{chance.nightTeamMembers.length > 0 && (
				<>
					<Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
						夜間隊のチャンス：寝時間に約
						{formatShortfallCount(chance.nightTeamActivations)}
						回発動・翌朝の開始確率 +
						{formatShortfallCount(chance.nightTeamAccrual)}
						%（朝食 +
						{formatShortfallCount(chance.nightTeamAccrualAtMeals[0] ?? 0)}
						%／昼食 +
						{formatShortfallCount(chance.nightTeamAccrualAtMeals[1] ?? 0)}
						%／夕食 +
						{formatShortfallCount(chance.nightTeamAccrualAtMeals[2] ?? 0)}
						%・大成功でリセット・増加期待値 +
						{formatNumber(chance.nightChanceGain)}）
					</Typography>
					<Box
						sx={{
							display: "flex",
							flexWrap: "wrap",
							gap: 1,
							alignItems: "center",
							mt: 0.25,
						}}
					>
						{chance.nightTeamMembers.map((member) => (
							<Box
								key={member.idForm + member.name + member.level}
								sx={{ display: "flex", alignItems: "center", gap: 0.5 }}
							>
								<PokemonIconView
									idForm={member.idForm}
									size={28}
									label={member.name}
								/>
								<Typography variant="body2">
									{member.name} Lv{member.level}（夜間隊）
								</Typography>
								<Typography variant="body2">
									+{member.chancePerActivation}%/回
								</Typography>
								<Typography variant="body2">
									{member.hours.toFixed(1)}時間
								</Typography>
							</Box>
						))}
					</Box>
				</>
			)}
			{chance.members.length === 0 ? (
				chance.mainTeamMembers.length === 0 &&
				chance.potTeamMembers.length === 0 &&
				chance.nightTeamMembers.length === 0 ? (
					<Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
						料理チャンス要員が未設定です。
					</Typography>
				) : null
			) : (
				<>
					{chance.targetReached ? (
						<Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
							目標{row.chanceTarget}回まで約
							{formatShortfallCount(chance.totalActivations)}回・
							{chance.hours.toFixed(1)}時間
							{chance.carryoverBonus > 0 &&
								`（持ち越し +${formatShortfallCount(chance.carryoverBonus)}%）`}
							（のべ{(chance.totalCrewHours / 24).toFixed(2)}
							人日・合計{chance.totalCrewHours.toFixed(1)}時間）
						</Typography>
					) : (
						<Typography variant="body2" color="error.main" sx={{ mt: 0.5 }}>
							24時間でも約
							{formatShortfallCount(chance.totalActivations)}
							回までで、目標{row.chanceTarget}回に届きません
							（のべ{(chance.totalCrewHours / 24).toFixed(2)}
							人日・合計{chance.totalCrewHours.toFixed(1)}時間）
						</Typography>
					)}
					<Typography variant="body2" color="text.secondary">
						大成功の増加期待値 +{formatNumber(chance.incrementalGain)}
						{chance.gainPerWorkDay !== null &&
							`（稼働効率 ${formatNumber(chance.gainPerWorkDay)}/日）`}
						{chance.totalReferenceEnergy > 0 &&
							`・参考エナジー合計 ${formatNumber(chance.totalReferenceEnergy)}`}
					</Typography>
					<Box
						sx={{
							display: "flex",
							flexWrap: "wrap",
							gap: 1,
							alignItems: "center",
							mt: 0.25,
						}}
					>
						{chance.members.map((member) => (
							<Box
								key={member.idForm + member.name + member.level}
								sx={{ display: "flex", alignItems: "center", gap: 0.5 }}
							>
								<PokemonIconView
									idForm={member.idForm}
									size={28}
									label={member.name}
								/>
								<Typography variant="body2">
									{member.name} Lv{member.level}
								</Typography>
								<Typography variant="body2">
									+{member.chancePerActivation}%/回
								</Typography>
								<Typography variant="body2">
									{member.hours.toFixed(1)}時間
								</Typography>
								{member.hours > 0 && (
									<Typography variant="body2" color="text.secondary">
										参考 {formatNumber(member.referenceEnergy)}
									</Typography>
								)}
							</Box>
						))}
					</Box>
				</>
			)}
			<Box
				sx={{
					display: "grid",
					gridTemplateColumns: "repeat(auto-fit, minmax(14rem, 1fr))",
					gap: 1,
					mt: 1,
					alignItems: "start",
				}}
			>
				{row.chanceSlots.map((slotValue, slotIndex) => {
					const chosenElsewhere = new Set(
						row.chanceSlots.filter((_, index) => index !== slotIndex),
					);
					// 保存済みの項目が候補から外れている場合（チャンス
					// 要員に保存されたマジカルフレイムなど）は、対象外
					// と明示したうえで現在の値として表示する（計算
					// からは除外される。保存データは書き換えない）。
					const savedItem =
						slotValue === null
							? undefined
							: pickerBoxItems.find(
									(item) => item.serialize() === slotValue,
								);
					const savedNotCandidate =
						savedItem !== undefined &&
						!chancePickerItems.some(
							(item) => item.serialize() === slotValue,
						);
					return (
						<FormControl key={slotIndex} size="small" fullWidth>
							<InputLabel>{`チャンス要員${slotIndex + 1}`}</InputLabel>
							<Select
								label={`チャンス要員${slotIndex + 1}`}
								value={slotValue ?? ""}
								open={openSlot === slotIndex}
								onOpen={() => setOpenSlot(slotIndex)}
								onClose={() => setOpenSlot(null)}
								onChange={(e) =>
									onChanceSlotChange(
										row.recipe.name,
										slotIndex,
										e.target.value,
										row.chanceSlots,
										row.chanceTarget,
									)
								}
							>
								<MenuItem value="">
									<em>なし</em>
								</MenuItem>
								{savedNotCandidate && savedItem !== undefined && (
									<MenuItem value={slotValue ?? ""}>
										<Box
											sx={{
												display: "flex",
												alignItems: "center",
												gap: 1,
												flexWrap: "wrap",
											}}
										>
											<PokemonIconView
												idForm={savedItem.iv.idForm}
												size={28}
												label={boxItemLabel(savedItem)}
											/>
											<Typography variant="body2">
												{boxItemLabel(savedItem)}{" "}
												Lv{savedItem.iv.level}
											</Typography>
											<Typography variant="body2">
												{getTastyChanceAmount(savedItem) !== null
													? "（マジカルフレイムは鍋隊でのみ選択可・対象外）"
													: "（対象外）"}
											</Typography>
										</Box>
										<PickerItemEditButton
											item={savedItem}
											onEditBoxItem={handleEditBoxItem}
										/>
									</MenuItem>
								)}
								{chancePickerItems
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
													label={boxItemLabel(item)}
												/>
												<Typography variant="body2">
													{boxItemLabel(item)}{" "}
													Lv{item.iv.level}
												</Typography>
												<Typography variant="body2">
													（+{getTastyChanceAmount(item)}%/回）
												</Typography>
											</Box>
											<PickerItemEditButton
												item={item}
												onEditBoxItem={handleEditBoxItem}
											/>
										</MenuItem>
									))}
							</Select>
						</FormControl>
					);
				})}
				<NumericTextField
					label="目標発動回数/日"
					value={row.chanceTarget}
					min={1}
					max={30}
					onChange={(value) =>
						onChanceTargetChange(row.recipe.name, value, row.chanceSlots)
					}
				/>
			</Box>
		</CollapsibleCrewSection>
	);
});

type VigorSectionProps = {
	row: RecipeRow;
	/** 回復要員の候補（他者を回復できるスキル持ちのチェック済みボックス項目）。 */
	vigorPickerItems: PokemonBoxItem[];
	/**
	 * ピッカー全体の項目（保存済みの対象外項目の表示用）。
	 * 旧仕様で保存された回復要員2枠目は計算対象外のため、
	 * その項目を対象外と明示して表示するために使う。
	 */
	pickerBoxItems: PokemonBoxItem[];
	onVigorSlotChange: (
		recipeName: string,
		slotIndex: number,
		value: string,
		currentSlots: (string | null)[],
	) => void;
	/** 候補ポケモンの編集（ピッカーからボックス編集ダイアログを開く）。 */
	onEditBoxItem: (item: PokemonBoxItem) => void;
	/** セクションが折り畳まれているか（全体設定）。 */
	collapsed: boolean;
	onToggleSection: (key: CrewSectionKey) => void;
};

/** 元気維持の表示と回復要員1枠の選択（旧仕様の2枠目は対象外表示）。アプリの既定（元気は
 * 常時満タン）が「自然な元気曲線と比べて何日浮き、その維持に
 * 回復要員の時間がどれだけかかるか」を切り出す参考表示。
 * 稼働効率には入らない。 */
const RecipeVigorMaintenance = React.memo(function RecipeVigorMaintenance({
	row,
	vigorPickerItems,
	pickerBoxItems,
	onVigorSlotChange,
	onEditBoxItem,
	collapsed,
	onToggleSection,
}: VigorSectionProps): React.JSX.Element {
	const vigor = row.vigor;
	// 編集ボタンを押したときにメニューを閉じられるよう、開いている
	// 枠をこのピッカーで管理する（Select の open を制御する）。
	const [openSlot, setOpenSlot] = React.useState<number | null>(null);
	const handleEditBoxItem = (item: PokemonBoxItem) => {
		setOpenSlot(null);
		onEditBoxItem(item);
	};
	const formatDays2 = (value: number | null): string =>
		value === null ? "—" : value.toFixed(2);
	return (
		<CollapsibleCrewSection
			testId={`vigor-maintenance-${row.recipe.name}`}
			title="元気維持"
			summary={vigorSectionSummary(row)}
			headerExtra={<Chip label="参考" size="small" variant="outlined" />}
			collapsed={collapsed}
			onToggle={() => onToggleSection("vigor")}
		>
			{!vigor.hasTeam ? (
				<Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
					チームが未設定のため、元気維持の目安は出せません。
				</Typography>
			) : (
				<>
					<Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
						本隊の稼働日数（上限なしLP）：95維持{" "}
						{formatDays2(vigor.scenarioDays.maintain95)}日 / 61維持{" "}
						{formatDays2(vigor.scenarioDays.maintain61)}日 / 回復隊なし{" "}
						{formatDays2(vigor.scenarioDays.noRecovery)}日
					</Typography>
					<Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
						本隊の回復出力：合計{" "}
						{formatShortfallCount(vigor.memberRecoveryOutput)}
						ポイント/日
					</Typography>
					{vigor.memberRecoveryMembers.length > 0 && (
						<Box
							sx={{
								display: "flex",
								flexWrap: "wrap",
								gap: 1,
								alignItems: "center",
								mt: 0.25,
							}}
						>
							{vigor.memberRecoveryMembers.map((member) => (
								<Box
									key={member.idForm + member.name + member.level}
									sx={{ display: "flex", alignItems: "center", gap: 0.5 }}
								>
									<PokemonIconView
										idForm={member.idForm}
										size={28}
										label={member.name}
									/>
									<Typography variant="body2">
										{member.name} Lv{member.level}
									</Typography>
									<Typography variant="body2">
										回復
										{formatShortfallCount(member.recoveryOutput)}
										/日
									</Typography>
								</Box>
							))}
						</Box>
					)}
					{vigor.selfRecoveryMembers.length > 0 && (
						<>
							<Typography
								variant="body2"
								color="text.secondary"
								sx={{ mt: 0.5 }}
							>
								げんきチャージSの自己回復：合計{" "}
								{formatShortfallCount(vigor.selfRecoveryTotal)}
								ポイント/日（必要回復量から相殺）
							</Typography>
							<Box
								sx={{
									display: "flex",
									flexWrap: "wrap",
									gap: 1,
									alignItems: "center",
									mt: 0.25,
								}}
							>
								{vigor.selfRecoveryMembers.map((member) => (
									<Box
										key={member.idForm + member.name + member.level}
										sx={{
											display: "flex",
											alignItems: "center",
											gap: 0.5,
										}}
									>
										<PokemonIconView
											idForm={member.idForm}
											size={28}
											label={member.name}
										/>
										<Typography variant="body2">
											{member.name} Lv{member.level}
										</Typography>
										<Typography variant="body2">
											自己回復
											{formatShortfallCount(member.selfRecovery)}
											/日
										</Typography>
									</Box>
								))}
							</Box>
						</>
					)}
					{vigor.potCrewRecoveryCredit > 0 && (
						<>
							<Typography
								variant="body2"
								color="text.secondary"
								sx={{ mt: 0.5 }}
							>
								鍋隊のマイナス分：合計{" "}
								{formatShortfallCount(vigor.potCrewRecoveryCredit)}
								ポイント/日
							</Typography>
							<Box
								sx={{
									display: "flex",
									flexWrap: "wrap",
									gap: 1,
									alignItems: "center",
									mt: 0.25,
								}}
							>
								{vigor.potCrewRecoveryMembers.map((member) => (
									<Box
										key={member.idForm + member.name + member.level}
										sx={{
											display: "flex",
											alignItems: "center",
											gap: 0.5,
										}}
									>
										<PokemonIconView
											idForm={member.idForm}
											size={28}
											label={member.name}
										/>
										<Typography variant="body2">
											{member.name} Lv{member.level}（鍋隊）
										</Typography>
										<Typography variant="body2">
											回復
											{formatShortfallCount(
												member.pointsPerActivation,
											)}
											/回 × 約
											{formatShortfallCount(member.activations)}
											回
										</Typography>
									</Box>
								))}
							</Box>
						</>
					)}
					{vigor.floors.map((floorResult) => (
						<Box key={floorResult.floor} sx={{ mt: 0.5 }}>
							<Typography variant="body2" color="text.secondary">
								{floorResult.floor}維持：必要回復量{" "}
								{formatShortfallCount(floorResult.requiredRecovery)}
								（465 − 顔ぶれ{floorResult.faceCount}匹の無料分 −
								{formatShortfallCount(floorResult.faceFreeAllowance)}
								・本隊の回復 −
								{formatShortfallCount(floorResult.memberRecoveryOutput)}
								{floorResult.selfRecoveryTotal > 0 &&
									`・自己回復 −${formatShortfallCount(floorResult.selfRecoveryTotal)}`}
								{vigor.potCrewRecoveryCredit > 0 &&
									`・鍋隊のマイナス分 −${formatShortfallCount(vigor.potCrewRecoveryCredit)}`}
								）
							</Typography>
							{floorResult.remainder <= 0 ? (
								<Typography variant="body2" color="text.secondary">
									{vigor.potCrewRecoveryCredit > 0 &&
									floorResult.memberRecoveryOutput +
										floorResult.selfRecoveryTotal <
										floorResult.requiredRecovery
										? "本隊と鍋隊の回復でまかなえます。"
										: "本隊の回復でまかなえます。"}
								</Typography>
							) : floorResult.members.length === 0 ? (
								<Typography variant="body2" color="error.main">
									回復要員が未設定です（あと
									{formatShortfallCount(floorResult.remainder)}
									ポイント必要です）
								</Typography>
							) : floorResult.crewFeasible ? (
								<Typography variant="body2" color="text.secondary">
									回復要員：約{floorResult.crewHours?.toFixed(1)}時間
									{floorResult.crewDays !== null &&
										`（のべ${floorResult.crewDays.toFixed(2)}人日・合計${(floorResult.crewDays * 24).toFixed(1)}時間）`}
									{floorResult.totalReferenceEnergy > 0 &&
										`・参考エナジー合計 ${formatNumber(floorResult.totalReferenceEnergy)}`}
								</Typography>
							) : (
								<Typography variant="body2" color="error.main">
									24時間でも
									{formatShortfallCount(floorResult.crewRemainingPoints)}
									ポイント足りません
								</Typography>
							)}
							{floorResult.members.length > 0 && (
								<Box
									sx={{
										display: "flex",
										flexWrap: "wrap",
										gap: 1,
										alignItems: "center",
										mt: 0.25,
									}}
								>
									{floorResult.members.map((member) => (
										<Box
											key={member.idForm + member.name + member.level}
											sx={{ display: "flex", alignItems: "center", gap: 0.5 }}
										>
											<PokemonIconView
												idForm={member.idForm}
												size={28}
												label={member.name}
											/>
											<Typography variant="body2">
												{member.name} Lv{member.level}
											</Typography>
											<Typography variant="body2">
												回復{formatShortfallCount(member.pointsPerActivation)}/回
											</Typography>
											<Typography variant="body2">
												{member.hours.toFixed(1)}時間
											</Typography>
											{member.hours > 0 && (
												<Typography variant="body2" color="text.secondary">
													参考 {formatNumber(member.referenceEnergy)}
												</Typography>
											)}
										</Box>
									))}
								</Box>
							)}
						</Box>
					))}
				</>
			)}
			{(vigorPickerItems.length > 0 ||
				row.vigorSlots.some((slot) => slot !== null)) && (
			<Box
				sx={{
					display: "grid",
					gridTemplateColumns: "repeat(auto-fit, minmax(14rem, 1fr))",
					gap: 1,
					mt: 1,
				}}
			>
				{row.vigorSlots.map((slotValue, slotIndex) => {
					const chosenElsewhere = new Set(
						row.vigorSlots.filter((_, index) => index !== slotIndex),
					);
					// 旧仕様で保存された2枠目は計算対象外。現在の値
					// として対象外と明示して表示し、「なし」に戻す
					// ことだけできる（保存データは書き換えない）。
					const excludedSlot = slotIndex >= VIGOR_TEAM_SIZE;
					const savedItem =
						slotValue === null
							? undefined
							: pickerBoxItems.find(
									(item) => item.serialize() === slotValue,
								);
					return (
						<FormControl key={slotIndex} size="small" fullWidth>
							<InputLabel>{`回復要員${slotIndex + 1}`}</InputLabel>
							<Select
								label={`回復要員${slotIndex + 1}`}
								value={slotValue ?? ""}
								open={openSlot === slotIndex}
								onOpen={() => setOpenSlot(slotIndex)}
								onClose={() => setOpenSlot(null)}
								onChange={(e) =>
									onVigorSlotChange(
										row.recipe.name,
										slotIndex,
										e.target.value,
										row.vigorSlots,
									)
								}
							>
								<MenuItem value="">
									<em>なし</em>
								</MenuItem>
								{excludedSlot && savedItem !== undefined && (
									<MenuItem value={slotValue ?? ""}>
										<Box
											sx={{
												display: "flex",
												alignItems: "center",
												gap: 1,
												flexWrap: "wrap",
											}}
										>
											<PokemonIconView
												idForm={savedItem.iv.idForm}
												size={28}
												label={boxItemLabel(savedItem)}
											/>
											<Typography variant="body2">
												{boxItemLabel(savedItem)} Lv
												{savedItem.iv.level}
											</Typography>
											<Typography variant="body2">
												（回復隊は1枠のため対象外）
											</Typography>
										</Box>
										<PickerItemEditButton
											item={savedItem}
											onEditBoxItem={handleEditBoxItem}
										/>
									</MenuItem>
								)}
								{(excludedSlot ? [] : vigorPickerItems)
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
													label={boxItemLabel(item)}
												/>
												<Typography variant="body2">
													{boxItemLabel(item)}{" "}
													Lv{item.iv.level}
												</Typography>
												<Typography variant="body2">
													（回復{getVigorRecoveryAmount(item)}/回）
												</Typography>
											</Box>
											<PickerItemEditButton
												item={item}
												onEditBoxItem={handleEditBoxItem}
											/>
										</MenuItem>
									))}
							</Select>
						</FormControl>
					);
				})}
			</Box>
			)}
		</CollapsibleCrewSection>
	);
});

type FillerCrewSectionProps = {
	row: RecipeRow;
	/** すきま隊の候補（制限なし：チェック済みボックス項目すべて）。 */
	fillerPickerItems: PokemonBoxItem[];
	onFillerSlotChange: (
		recipeName: string,
		slotIndex: number,
		value: string,
		currentSlots: (string | null)[],
		currentModes: FillerCrewModeSelection[],
	) => void;
	onFillerModeChange: (
		recipeName: string,
		slotIndex: number,
		modeSelection: FillerCrewModeSelection,
		currentSlots: (string | null)[],
		currentModes: FillerCrewModeSelection[],
	) => void;
	/** 候補ポケモンの編集（ピッカーからボックス編集ダイアログを開く）。 */
	onEditBoxItem: (item: PokemonBoxItem) => void;
	/** セクションが折り畳まれているか（全体設定）。 */
	collapsed: boolean;
	onToggleSection: (key: CrewSectionKey) => void;
};

/** すきま隊の採用モードの短い表示名。 */
function fillerModeLabel(mode: FillerCrewMode): string {
	return mode === "sneaky"
		? "いつのまに育成（きのみだけ）"
		: "抽選する（全部あり）";
}

/** すきま隊の表示と2枠の選択。1日の上限5人日から、本隊と各要員が
 * 使った日数を差し引いた余り時間を、採用モードの時給換算が高い順に
 * 埋める要員を置き（1匹あたり最大24時間）、参考エナジーと稼働効率を
 * 出す。モードは枠ごとに自動／いつのまに育成／抽選するを選べる。
 * 稼働効率には入らない参考値。 */
const RecipeFillerCrew = React.memo(function RecipeFillerCrew({
	row,
	fillerPickerItems,
	onFillerSlotChange,
	onFillerModeChange,
	onEditBoxItem,
	collapsed,
	onToggleSection,
}: FillerCrewSectionProps): React.JSX.Element {
	// 編集ボタンを押したときにメニューを閉じられるよう、開いている
	// 枠をこのピッカーで管理する（Select の open を制御する）。
	const [openSlot, setOpenSlot] = React.useState<number | null>(null);
	const handleEditBoxItem = (item: PokemonBoxItem) => {
		setOpenSlot(null);
		onEditBoxItem(item);
	};
	const filler = row.filler;
	return (
		<CollapsibleCrewSection
			testId={`filler-crew-${row.recipe.name}`}
			title="すきま隊"
			summary={fillerSectionSummary(row)}
			headerExtra={
				<Chip label="参考" size="small" variant="outlined" />
			}
			collapsed={collapsed}
			onToggle={() => onToggleSection("filler")}
		>
			{filler.remainingDays === null ? (
				<>
					<Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
						本隊が集め切れないため、余り時間は出せません。
					</Typography>
					{filler.members.length > 0 && (
						<Box
							sx={{
								display: "flex",
								flexWrap: "wrap",
								gap: 1,
								alignItems: "center",
								mt: 0.25,
							}}
						>
							{filler.members.map((member, priorityIndex) => (
								<Box
									key={`${member.slotIndex}-${member.idForm}-${member.name}-${member.level}`}
									sx={{ display: "flex", alignItems: "center", gap: 0.5, flexWrap: "wrap" }}
								>
									<PokemonIconView
										idForm={member.idForm}
										size={28}
										label={member.name}
									/>
									<Typography variant="body2">
										{member.name} Lv{member.level}
									</Typography>
									<Chip
										label={`優先${priorityIndex + 1}・${
											member.modeSelection === "auto"
												? `自動→${fillerModeLabel(member.mode)}`
												: `${fillerModeLabel(member.mode)}（固定）`
										}`}
										size="small"
										variant="outlined"
									/>
								</Box>
							))}
						</Box>
					)}
				</>
			) : (
				<>
					<Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
						余り時間 {filler.remainingDays.toFixed(2)}日
						{filler.remainingDays <= 0 &&
							"（5人日を使い切っています）"}
					</Typography>
					{filler.members.length === 0 ? (
						<Typography variant="body2" color="text.secondary">
							すきま隊が未設定です。
						</Typography>
					) : (
						<>
							<Box
								sx={{
									display: "flex",
									flexWrap: "wrap",
									gap: 1,
									alignItems: "center",
									mt: 0.25,
								}}
							>
								{filler.members.map((member, priorityIndex) => (
									<Box
										key={`${member.slotIndex}-${member.idForm}-${member.name}-${member.level}`}
										sx={{ display: "flex", alignItems: "center", gap: 0.5, flexWrap: "wrap" }}
									>
										<PokemonIconView
											idForm={member.idForm}
											size={28}
											label={member.name}
										/>
										<Typography variant="body2">
											{member.name} Lv{member.level}
										</Typography>
										<Chip
											label={`優先${priorityIndex + 1}・${
												member.modeSelection === "auto"
													? `自動→${fillerModeLabel(member.mode)}`
													: `${fillerModeLabel(member.mode)}（固定）`
											}`}
											size="small"
											variant="outlined"
										/>
										<Typography variant="body2">
											{member.hours.toFixed(1)}時間
										</Typography>
										{member.hours > 0 && (
											<Typography variant="body2" color="text.secondary">
												参考 {formatNumber(member.referenceEnergy)}
												（稼働効率{" "}
												{formatNumber(
													member.referenceEnergy / (member.hours / 24),
												)}
												）
											</Typography>
										)}
									</Box>
								))}
							</Box>
							{filler.totalDays > 0 && (
								<Typography variant="body2" color="text.secondary">
									合計 {filler.totalDays.toFixed(2)}
									日・参考エナジー合計{" "}
									{formatNumber(filler.totalReferenceEnergy)}
									（稼働効率{" "}
									{formatNumber(
										filler.totalReferenceEnergy / filler.totalDays,
									)}
									）
								</Typography>
							)}
							{filler.members.some((member) => member.mode === "draw") &&
								filler.totalIngredientEnergy > 0 && (
									<Typography variant="body2" color="text.secondary">
										うち鍋の隙間食材{" "}
										{formatNumber(filler.totalIngredientEnergy)}
									</Typography>
								)}
						</>
					)}
				</>
			)}
			<Box
				sx={{
					display: "grid",
					gridTemplateColumns: "repeat(auto-fit, minmax(14rem, 1fr))",
					gap: 1,
					mt: 1,
				}}
			>
				{row.fillerSlots.map((slotValue, slotIndex) => {
					const chosenElsewhere = new Set(
						row.fillerSlots.filter((_, index) => index !== slotIndex),
					);
					const modeSelection =
						row.fillerModeSelections[slotIndex] ??
						DEFAULT_FILLER_MODE_SELECTION;
					return (
						<Box
							key={slotIndex}
							sx={{ display: "flex", flexDirection: "column", gap: 1 }}
						>
							<FormControl size="small" fullWidth>
								<InputLabel>{`すきま隊${slotIndex + 1}`}</InputLabel>
								<Select
									label={`すきま隊${slotIndex + 1}`}
									value={slotValue ?? ""}
									open={openSlot === slotIndex}
									onOpen={() => setOpenSlot(slotIndex)}
									onClose={() => setOpenSlot(null)}
									onChange={(e) =>
										onFillerSlotChange(
											row.recipe.name,
											slotIndex,
											e.target.value,
											row.fillerSlots,
											row.fillerModeSelections,
										)
									}
								>
									<MenuItem value="">
										<em>なし</em>
									</MenuItem>
									{fillerPickerItems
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
														label={boxItemLabel(item)}
													/>
													<Typography variant="body2">
														{boxItemLabel(item)}{" "}
														Lv{item.iv.level}
													</Typography>
												</Box>
												<PickerItemEditButton
													item={item}
													onEditBoxItem={handleEditBoxItem}
												/>
											</MenuItem>
										))}
								</Select>
							</FormControl>
							<FormControl size="small" fullWidth>
								<InputLabel>{`すきま隊${slotIndex + 1}のモード`}</InputLabel>
								<Select
									label={`すきま隊${slotIndex + 1}のモード`}
									value={modeSelection}
									onChange={(e) =>
										onFillerModeChange(
											row.recipe.name,
											slotIndex,
											e.target.value as FillerCrewModeSelection,
											row.fillerSlots,
											row.fillerModeSelections,
										)
									}
									slotProps={{
										input: {
											"aria-label": `すきま隊${slotIndex + 1}のモード（${row.recipe.name}）`,
										},
									}}
								>
									<MenuItem value="auto">自動（高い方）</MenuItem>
									<MenuItem value="sneaky">
										いつのまに育成（きのみだけ）
									</MenuItem>
									<MenuItem value="draw">抽選する（全部あり）</MenuItem>
								</Select>
							</FormControl>
						</Box>
					);
				})}
			</Box>
		</CollapsibleCrewSection>
	);
});

/** 自動編成（480回試行・2400回試行）の実行状態（レシピごと・セッション内のみ保持）。 */
type HeavyAutoUiState = {
	status: "running" | "done" | "cancelled" | "error";
	progress?: HeavySearchProgress;
	result?: HeavySearchResult;
};

/** 480回試行・2400回試行それぞれの状態（未実行の種類は無い）。 */
type HeavyAutoUiStates = Partial<Record<HeavyAutoVariant, HeavyAutoUiState>>;

type CombinedTablesSectionProps = {
	row: RecipeRow;
	/** 自動編成のオプション（480回・2400回共通）。 */
	heavyAutoOptions: HeavyAutoOptions;
	onHeavyAutoOptionsChange: (options: HeavyAutoOptions) => void;
	/** 備蓄できる最大種類数（料理に必要な全食材の種類数）。 */
	maxStockpileCount: number;
	/** 自動編成（480回試行・2400回試行）の状態。 */
	heavyAuto?: HeavyAutoUiStates;
	onRunHeavyAuto: (variant: HeavyAutoVariant) => void;
	onCancelHeavyAuto: (variant: HeavyAutoVariant) => void;
	onClearHeavyAuto: (variant: HeavyAutoVariant) => void;
};

const COMBINED_SCENARIO_LABELS: Record<CombinedScenario, string> = {
	maintain95: "95維持",
	maintain61: "61維持",
	noRecovery: "回復隊なし",
};

const COMBINED_ROLE_LABELS: Record<CombinedTableRow["role"], string> = {
	main: "本隊",
	pot: "鍋",
	chance: "チャンス",
	vigor: "回復",
	night: "夜間隊",
	filler: "すきま隊",
};

/** 役割チップの色（テーマのパレット色で両モード対応にする）。 */
const COMBINED_ROLE_COLOR_KEYS: Record<
	CombinedTableRole,
	"success" | "warning" | "secondary" | "error" | "info" | "primary"
> = {
	main: "success",
	pot: "warning",
	chance: "secondary",
	vigor: "error",
	night: "primary",
	filler: "info",
};

/** 合計表の役割ラベルを、枠ごとに色分けした丸チップで出す。
 * すきま隊は採用モードも併記する。 */
function CombinedRoleChip({
	role,
	fillerMode,
	mealIndex,
}: {
	role: CombinedTableRole;
	fillerMode?: FillerCrewMode;
	/** 3食1日自動編成の本隊行だけ（0=朝、1=昼、2=夕）。 */
	mealIndex?: number;
}): React.JSX.Element {
	const colorKey = COMBINED_ROLE_COLOR_KEYS[role];
	return (
		<Box
			component="span"
			sx={(theme) => ({
				display: "inline-block",
				mt: 0.25,
				px: 0.75,
				borderRadius: 999,
				fontSize: "0.65rem",
				fontWeight: 700,
				lineHeight: 1.6,
				color: theme.palette[colorKey].main,
				backgroundColor: alpha(
					theme.palette[colorKey].main,
					theme.palette.mode === "dark" ? 0.28 : 0.14,
				),
			})}
		>
			{COMBINED_ROLE_LABELS[role]}
			{role === "main" && mealIndex !== undefined
				? `（${DAY_PLAN_MEAL_LABELS[mealIndex] ?? ""}）`
				: ""}
			{role === "filler" && fillerMode !== undefined
				? fillerMode === "sneaky"
					? "（いつのまに）"
					: "（抽選）"
				: ""}
		</Box>
	);
}

/**
 * 合計表のきのみ欄のアイコン列：そのポケモンのきのみを、
 * おてつだい1回あたりの個数ぶん並べる。好物（エナジー2倍、
 * EXフィールドの好物効果では2.4倍）のときはアイコンの背景に
 * 色が付く。個数が整数でない・多い場合はアイコン1個＋×N。
 */
function CombinedBerryHelpView({
	row,
}: {
	row: CombinedTableRow;
}): React.JSX.Element {
	const count = row.berryCountPerHelp;
	const favorite = row.berryStrengthBonus > 1;
	const label =
		`${berryLabel(row.berryType)}（1回${count}個` +
		(favorite ? `・好物で${row.berryStrengthBonus}倍` : "") +
		"）";
	const repeat =
		Number.isInteger(count) && count >= 1 && count <= 4 ? count : null;
	return (
		<Box
			component="span"
			role="img"
			aria-label={label}
			title={label}
			sx={{ display: "inline-flex", alignItems: "center", gap: 0.25 }}
		>
			{repeat !== null ? (
				Array.from({ length: repeat }, (_, i) => (
					<BerryIconView
						key={i}
						type={row.berryType}
						size={20}
						strengthBonus={row.berryStrengthBonus}
					/>
				))
			) : (
				<>
					<BerryIconView
						type={row.berryType}
						size={20}
						strengthBonus={row.berryStrengthBonus}
					/>
					<Typography component="span" variant="body2">
						×{count}
					</Typography>
				</>
			)}
		</Box>
	);
}

/** 個数の表示形式（「集めた食材」の表示と同じ小数1桁）。 */
function productionCountLabel(count: number): string {
	return count.toFixed(1);
}

/**
 * 合計表のセル内に出す食材アイコン×個数の並び：多い順に
 * 上位3種まで出し、4種目以降は「他」アイコン×合計個数に
 * 丸める。スキル欄・あまり食材欄・料理欄で共通に使う。
 */
function GroupedIngredientChips({
	ingredients,
}: {
	ingredients: CollectedIngredient[];
}): React.JSX.Element | null {
	if (ingredients.length === 0) {
		return null;
	}
	const sorted = [...ingredients].sort((a, b) => b.count - a.count);
	const top = sorted.slice(0, 3);
	const rest = sorted.slice(3);
	const restCount = rest.reduce((sum, entry) => sum + entry.count, 0);
	const chipSx = {
		display: "inline-flex",
		alignItems: "center",
		gap: 0.25,
		px: 0.5,
		py: 0.125,
		borderRadius: 999,
		backgroundColor: "action.hover",
	} as const;
	return (
		<Box
			sx={{
				display: "flex",
				flexWrap: "wrap",
				gap: 0.5,
				justifyContent: "flex-end",
			}}
		>
			{top.map((entry) => (
				<Box
					key={entry.name}
					component="span"
					sx={chipSx}
					title={`${ingredientLabel(entry.name)} ${productionCountLabel(entry.count)}個`}
				>
					<IngredientIconView
						name={entry.name}
						size={16}
						label={ingredientLabel(entry.name)}
					/>
					<Typography component="span" variant="caption">
						×{productionCountLabel(entry.count)}
					</Typography>
				</Box>
			))}
			{rest.length > 0 && restCount > 0 && (
				<Box
					component="span"
					sx={chipSx}
					title={`その他の食材 ${rest.length}種 ${productionCountLabel(restCount)}個`}
				>
					<OtherIngredientIconView size={16} />
					<Typography component="span" variant="caption">
						×{productionCountLabel(restCount)}
					</Typography>
				</Box>
			)}
		</Box>
	);
}

/**
 * 合計表のスキル欄に出す、そのポケモンのスキルで生まれる
 * ものの内訳：きのみバースト系はきのみアイコン×個数、食材は
 * アイコン×個数（上位3種＋丸め）、全食材ランダム分は
 * ❓アイコン×個数。エナジー系スキルなど、生まれるものが
 * 無い行では何も出さない。
 */
function CombinedSkillProductionView({
	row,
}: {
	row: CombinedTableRow;
}): React.JSX.Element | null {
	const hasBerry = row.skillBerryCount > 0;
	const hasIngredients = row.skillIngredients.length > 0;
	const hasRandom = row.skillRandomCount > 0;
	if (!hasBerry && !hasIngredients && !hasRandom) {
		return null;
	}
	return (
		<Box
			sx={{
				display: "flex",
				flexWrap: "wrap",
				gap: 0.5,
				justifyContent: "flex-end",
				alignItems: "center",
			}}
		>
			{hasBerry && (
				<Box
					component="span"
					sx={{
						display: "inline-flex",
						alignItems: "center",
						gap: 0.25,
						px: 0.5,
						py: 0.125,
						borderRadius: 999,
						backgroundColor: "action.hover",
					}}
					title={`${berryLabel(row.berryType)}（スキルで集めるきのみ） ${productionCountLabel(row.skillBerryCount)}個`}
				>
					<BerryIconView type={row.berryType} size={16} />
					<Typography component="span" variant="caption">
						×{productionCountLabel(row.skillBerryCount)}
					</Typography>
				</Box>
			)}
			<GroupedIngredientChips ingredients={row.skillIngredients} />
			{hasRandom && (
				<Box
					component="span"
					sx={{
						display: "inline-flex",
						alignItems: "center",
						gap: 0.25,
						px: 0.5,
						py: 0.125,
						borderRadius: 999,
						backgroundColor: "action.hover",
					}}
					title={`ランダムな食材（スキルで全食材から） ${productionCountLabel(row.skillRandomCount)}個`}
				>
					<RandomIngredientIconView size={16} />
					<Typography component="span" variant="caption">
						×{productionCountLabel(row.skillRandomCount)}
					</Typography>
				</Box>
			)}
		</Box>
	);
}

/** 色文字列（#hex / rgb() / rgba()）を [r, g, b, a] に分解する。 */
function parseCssColor(
	color: string,
): [number, number, number, number] | null {
	const hex = color.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
	if (hex !== null) {
		const digits =
			hex[1]!.length === 3
				? [...hex[1]!].map((ch) => ch + ch).join("")
				: hex[1]!;
		return [
			parseInt(digits.slice(0, 2), 16),
			parseInt(digits.slice(2, 4), 16),
			parseInt(digits.slice(4, 6), 16),
			1,
		];
	}
	const rgb = color
		.trim()
		.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/);
	if (rgb !== null) {
		return [
			Number(rgb[1]),
			Number(rgb[2]),
			Number(rgb[3]),
			rgb[4] === undefined ? 1 : Number(rgb[4]),
		];
	}
	return null;
}

/**
 * 不透明な背景色の上に半透明の色を重ねた見た目を、不透明な
 * 色のまま返す。横スクロールで固定する列のセルは、後ろを
 * スクロールするセルが透けないよう不透明な背景が必要な
 * ため、行の色味（ヘッダーの帯・ゼブラ・合計行）を面の色へ
 * 混ぜて再現する。
 */
function opaqueTint(base: string, overlay: string, overlayAlpha: number): string {
	const baseColor = parseCssColor(base);
	const overlayColor = parseCssColor(overlay);
	if (baseColor === null || overlayColor === null) {
		return base;
	}
	// overlayAlpha は MUI の alpha() と同じ「重ねる色の最終的な
	// 不透明度」として扱う（元の色の alpha は無視する）。
	const a = overlayAlpha;
	const mix = (index: 0 | 1 | 2): number =>
		Math.round(overlayColor[index] * a + baseColor[index] * (1 - a));
	return `rgb(${mix(0)}, ${mix(1)}, ${mix(2)})`;
}

/** 合計表1つぶんの描画（ポケモン × 項目）。 */
function CombinedScenarioTableView({
	table,
	showZeroDays,
	scrollRef,
}: {
	table: CombinedScenarioTable;
	/** 稼働日数0の行も出すかどうか（既定は出さない）。 */
	showZeroDays: boolean;
	/** 横スクロール要素への ref（タブ切替時の位置記憶用）。 */
	scrollRef?: React.Ref<HTMLDivElement>;
}): React.JSX.Element {
	// 稼働日数0の行は既定で隠す（合計行の数値は全行ぶんで
	// 数えたまま変えない）。日数が出ない（null）行は隠さない。
	const visibleRows = table.rows.filter(
		(row) => showZeroDays || row.days === null || row.days > 0,
	);
	const cell = (value: number): string =>
		value === 0 ? "—" : formatNumber(value);
	// 日数列は時間も併記する（例：0.43日（10.3時間））。
	const daysCell = (days: number | null): string =>
		days === null
			? "—"
			: `${days.toFixed(2)}日（${(days * 24).toFixed(1)}時間）`;
	const sums = table.rows.reduce(
		(acc, row) => ({
			berry: acc.berry + row.berryEnergy,
			skill: acc.skill + row.skillEnergy,
			ingredient: acc.ingredient + row.ingredientEnergy,
			cooking: acc.cooking + row.cookingEnergy,
			nightSkillCredit: acc.nightSkillCredit + row.nightSkillWorkCreditDays,
		}),
		{ berry: 0, skill: 0, ingredient: 0, cooking: 0, nightSkillCredit: 0 },
	);
	// 列ごとの最大値（表示中の行だけが対象）。最大の行の数字を
	// 太字＋アクセント色にして、列の中での大小が目で分かる
	// ようにするための表示専用の計算。
	const maxima = {
		berry: Math.max(0, ...visibleRows.map((row) => row.berryEnergy)),
		skill: Math.max(0, ...visibleRows.map((row) => row.skillEnergy)),
		ingredient: Math.max(
			0,
			...visibleRows.map((row) => row.ingredientEnergy),
		),
		cooking: Math.max(0, ...visibleRows.map((row) => row.cookingEnergy)),
		total: Math.max(0, ...visibleRows.map((row) => row.total)),
		efficiency: Math.max(
			0,
			...visibleRows.map((row) => row.efficiency ?? 0),
		),
	};
	const isMax = (value: number, max: number): boolean =>
		value > 0 && value === max;
	return (
		<Box>
			<Box ref={scrollRef} sx={{ overflowX: "auto" }}>
				<Table
					size="small"
					sx={(theme) => {
						// 左端のポケモン列は、横スクロール時に左端へ
						// 固定する。固定セルの背景は、後ろをスクロール
						// するセルが透けないよう不透明色にし、行ごとの
						// 色味（ヘッダーの帯・ゼブラ・合計行の色）を
						// 面の色（background.paper）へ混ぜて再現する。
						const paper = theme.palette.background.paper;
						const headerTint =
							theme.palette.mode === "dark" ? 0.2 : 0.07;
						const totalTint =
							theme.palette.mode === "dark" ? 0.22 : 0.09;
						// 固定列の右端に落とす薄い影（固定されて
						// いることが視覚的に分かるように）。
						const stickyShadow = `inset -10px 0 10px -10px ${
							theme.palette.mode === "dark"
								? "rgba(0, 0, 0, 0.7)"
								: "rgba(0, 0, 0, 0.35)"
						}`;
						return {
							// 数字は等幅で桁を揃える。
							fontVariantNumeric: "tabular-nums",
							"& thead th": {
								fontWeight: 700,
								whiteSpace: "nowrap",
								backgroundColor: alpha(
									theme.palette.primary.main,
									headerTint,
								),
							},
							"& tbody tr:nth-of-type(even)": {
								backgroundColor: alpha(
									theme.palette.text.primary,
									0.025,
								),
							},
							"& thead th:first-of-type": {
								position: "sticky",
								left: 0,
								zIndex: 2,
								backgroundColor: opaqueTint(
									paper,
									theme.palette.primary.main,
									headerTint,
								),
								boxShadow: stickyShadow,
							},
							"& tbody td:first-of-type": {
								position: "sticky",
								left: 0,
								zIndex: 1,
								backgroundColor: paper,
								boxShadow: stickyShadow,
							},
							"& tbody tr:nth-of-type(even) td:first-of-type": {
								backgroundColor: opaqueTint(
									paper,
									theme.palette.text.primary,
									0.025,
								),
							},
							// 合計行（tbody の最終行）の固定セルは、
							// 合計行と同じプライマリの色味にする。
							// ゼブラ用のルールより詳細度が上になる
							// よう :last-child も重ねている。
							"& tbody tr:last-of-type:last-child td:first-of-type":
								{
									backgroundColor: opaqueTint(
										paper,
										theme.palette.primary.main,
										totalTint,
									),
								},
						};
					}}
				>
					<TableHead>
						<TableRow>
							<TableCell>ポケモン</TableCell>
							<TableCell align="right">きのみ</TableCell>
							<TableCell align="right">スキル</TableCell>
							<TableCell align="right">おてぼ効果</TableCell>
							<TableCell align="right">あまり食材</TableCell>
							<TableCell align="right">料理</TableCell>
							<TableCell align="right">合計</TableCell>
							<TableCell align="right">日数</TableCell>
							<TableCell align="right">効率</TableCell>
						</TableRow>
					</TableHead>
					<TableBody>
						{visibleRows.map((tableRow) => (
							<TableRow
								key={`${tableRow.role}-${tableRow.item.id}-${tableRow.item.iv.idForm}`}
							>
								<TableCell>
									<Box
										sx={{
											display: "flex",
											alignItems: "center",
											gap: 0.5,
										}}
									>
										<PokemonIconView
											idForm={tableRow.item.iv.idForm}
											size={28}
											label={boxItemLabel(tableRow.item)}
										/>
										<Box>
											<Typography
												variant="body2"
												sx={{ fontWeight: 600 }}
											>
												{boxItemLabel(tableRow.item)} Lv
												{tableRow.item.iv.level}
											</Typography>
											<CombinedRoleChip role={tableRow.role} fillerMode={tableRow.fillerMode} mealIndex={tableRow.mealIndex} />
										</Box>
									</Box>
								</TableCell>
								<TableCell align="right">
									<Box
										sx={{
											display: "flex",
											flexDirection: "column",
											alignItems: "flex-end",
											gap: 0.25,
										}}
									>
										<CombinedBerryHelpView row={tableRow} />
										<Box
											component="span"
											sx={
												isMax(
													tableRow.berryEnergy,
													maxima.berry,
												)
													? {
															fontWeight: 700,
															color: "primary.main",
														}
													: undefined
											}
										>
											{cell(tableRow.berryEnergy)}
										</Box>
									</Box>
								</TableCell>
								<TableCell align="right">
									<Box
										sx={{
											display: "flex",
											flexDirection: "column",
											alignItems: "flex-end",
											gap: 0.25,
										}}
									>
										<Box
											sx={{
												display: "flex",
												flexDirection: {
													xs: "column",
													sm: "row",
												},
												alignItems: {
													xs: "flex-end",
													sm: "baseline",
												},
												columnGap: 0.5,
											}}
										>
											<Typography
												variant="caption"
												color="text.secondary"
												sx={{
													whiteSpace: {
														xs: "normal",
														sm: "nowrap",
													},
													textAlign: "right",
												}}
											>
												{mainSkillLabel(tableRow.skillName)}
											</Typography>
											<Typography
												variant="caption"
												color="text.secondary"
												sx={{ whiteSpace: "nowrap" }}
											>
												Lv{tableRow.item.iv.skillLevel} ×{tableRow.skillActivations.toFixed(1)}回
											</Typography>
										</Box>
										<CombinedSkillProductionView
											row={tableRow}
										/>
										<Box
											component="span"
											sx={
												isMax(
													tableRow.skillEnergy,
													maxima.skill,
												)
													? {
															fontWeight: 700,
															color: "primary.main",
														}
													: undefined
											}
										>
											{cell(tableRow.skillEnergy)}
										</Box>
									</Box>
								</TableCell>
								<TableCell align="right">
									{tableRow.helpingBonusEffect === null ? (
										"—"
									) : (
										<Box
											component="span"
											sx={(theme) => ({
												display: "inline-block",
												px: 0.75,
												borderRadius: 999,
												fontSize: "0.72rem",
												fontWeight: 700,
												lineHeight: 1.7,
												color: theme.palette.success.main,
												backgroundColor: alpha(
													theme.palette.success.main,
													theme.palette.mode === "dark"
														? 0.28
														: 0.13,
												),
											})}
										>
											{`+${(
												(tableRow.helpingBonusEffect - 1) *
												100
											).toFixed(1)}%`}
										</Box>
									)}
								</TableCell>
								<TableCell align="right">
									<Box
										sx={{
											display: "flex",
											flexDirection: "column",
											alignItems: "flex-end",
											gap: 0.25,
										}}
									>
										<GroupedIngredientChips
											ingredients={
												tableRow.surplusIngredients
											}
										/>
										{/* 鍋・チャンス・回復隊のレシピ食材の
										    あまりは、本隊の必要量の肩代わりに
										    使われた分を分けて示す（エナジー
										    換算ではなくマイナス稼働になる）。 */}
										{(tableRow.role === "pot" ||
											tableRow.role === "chance" ||
											tableRow.role === "vigor") &&
											tableRow.recipeSurplusIngredients.map(
												(entry) => (
													<Box
														key={entry.name}
														component="span"
														sx={{
															display:
																"inline-flex",
															alignItems:
																"center",
															gap: 0.25,
														}}
														title={`${ingredientLabel(entry.name)} ${productionCountLabel(entry.count)}個は料理に使用（本隊の稼働を減らす分）`}
													>
														<IngredientIconView
															name={entry.name}
															size={16}
															label={ingredientLabel(
																entry.name,
															)}
														/>
														<Typography
															component="span"
															variant="caption"
															color="text.secondary"
														>
															×
															{productionCountLabel(
																entry.count,
															)}
															は料理に使用
														</Typography>
													</Box>
												),
											)}
										<Box
											component="span"
											sx={
												isMax(
													tableRow.ingredientEnergy,
													maxima.ingredient,
												)
													? {
															fontWeight: 700,
															color: "primary.main",
														}
													: undefined
											}
										>
											{cell(tableRow.ingredientEnergy)}
										</Box>
									</Box>
								</TableCell>
								<TableCell align="right">
									<Box
										sx={{
											display: "flex",
											flexDirection: "column",
											alignItems: "flex-end",
											gap: 0.25,
										}}
									>
										<GroupedIngredientChips
											ingredients={
												tableRow.appliedIngredients
											}
										/>
										{(tableRow.cookingEnergy > 0 ||
											tableRow.recipeSurplusEnergy <=
												0) && (
											<Box
												component="span"
												sx={
													isMax(
														tableRow.cookingEnergy,
														maxima.cooking,
													)
														? {
																fontWeight: 700,
																color: "primary.main",
															}
														: undefined
												}
											>
												{cell(tableRow.cookingEnergy)}
											</Box>
										)}
										{/* レシピ食材のあまりの全盛り換算値
										    （参考表示。合計には入らない）。 */}
										{tableRow.recipeSurplusEnergy > 0 && (
											<Box
												sx={{
													display: "flex",
													flexDirection: "column",
													alignItems: "flex-end",
													gap: 0.25,
													color: "text.secondary",
												}}
												title="レシピ食材のあまりを料理と同じ単価で換算した参考値（合計には入りません）"
											>
												<Box
													sx={{
														display: "flex",
														alignItems: "center",
														gap: 0.25,
													}}
												>
													<Typography
														component="span"
														variant="caption"
													>
														(
													</Typography>
													<GroupedIngredientChips
														ingredients={
															tableRow.recipeSurplusIngredients
														}
													/>
													<Typography
														component="span"
														variant="caption"
													>
														)
													</Typography>
												</Box>
												<Typography
													component="span"
													variant="body2"
												>
													(
													{formatNumber(
														tableRow.recipeSurplusEnergy,
													)}
													)
												</Typography>
											</Box>
										)}
									</Box>
								</TableCell>
								<TableCell
									align="right"
									sx={{
										fontWeight: 700,
										fontSize: "0.95rem",
										color: isMax(tableRow.total, maxima.total)
											? "primary.main"
											: undefined,
									}}
								>
									{formatNumber(tableRow.total)}
								</TableCell>
								<TableCell align="right">
									<Box
										sx={{
											display: "flex",
											flexDirection: "column",
											alignItems: "flex-end",
											gap: 0.25,
										}}
									>
										<Box component="span">
											{daysCell(tableRow.days)}
										</Box>
										{tableRow.surplusWorkCreditDays >
											0 && (
											<Typography
												component="span"
												variant="caption"
												color="text.secondary"
												title="この要員のあまり食材が本隊の稼働を減らした分（行の効率は相殺後の日数で計算）"
											>
												食材による稼働 -
												{tableRow.surplusWorkCreditDays.toFixed(
													2,
												)}
												日
											</Typography>
										)}
										{tableRow.nightSkillWorkCreditDays > 0 && (
											<Typography
												component="span"
												variant="caption"
												color="text.secondary"
												title={`夜間隊のスキル効果で浮く稼働（鍋拡張 -${tableRow.nightSkillWorkCreditBreakdown.pot.toFixed(2)}日・元気回復 -${tableRow.nightSkillWorkCreditBreakdown.vigor.toFixed(2)}日・付与食材 -${tableRow.nightSkillWorkCreditBreakdown.memberDependent.toFixed(2)}日。行の効率と合計日数は相殺後）`}
											>
												スキルによる稼働 -
												{tableRow.nightSkillWorkCreditDays.toFixed(2)}日
											</Typography>
										)}
									</Box>
								</TableCell>
								<TableCell
									align="right"
									sx={{
										fontWeight: 700,
										fontSize: "0.95rem",
										color:
											tableRow.efficiency !== null &&
											isMax(
												tableRow.efficiency,
												maxima.efficiency,
											)
												? "primary.main"
												: undefined,
									}}
								>
									{tableRow.efficiency === null ? (
										"—"
									) : (
										<Box
											component="span"
											sx={{
												display: "flex",
												flexDirection: "column",
												alignItems: "flex-end",
												gap: 0.25,
											}}
										>
											<Box component="span">
												{formatNumber(tableRow.efficiency)}
											</Box>
											{tableRow.efficiencyBonus !== null &&
												tableRow.efficiencyBonus > 0 && (
													<Typography
														component="span"
														variant="caption"
														color="text.secondary"
														title="効率のうちマイナス稼働による上乗せ分（実質効率 − 相殺前の生産レート）"
													>
														(+{formatNumber(tableRow.efficiencyBonus)})
													</Typography>
												)}
										</Box>
									)}
								</TableCell>
							</TableRow>
						))}
						<TableRow
							sx={(theme) => ({
								"& td": {
									backgroundColor: alpha(
										theme.palette.primary.main,
										theme.palette.mode === "dark"
											? 0.22
											: 0.09,
									),
									fontWeight: 700,
									borderTop: `2px solid ${theme.palette.primary.main}`,
								},
							})}
						>
							<TableCell>
								<Typography variant="body2" sx={{ fontWeight: "bold" }}>
									合計
								</Typography>
							</TableCell>
							<TableCell align="right">{cell(sums.berry)}</TableCell>
							<TableCell align="right">{cell(sums.skill)}</TableCell>
							<TableCell align="right">—</TableCell>
							<TableCell align="right">
								{cell(sums.ingredient)}
							</TableCell>
							<TableCell align="right">{cell(sums.cooking)}</TableCell>
							<TableCell
								align="right"
								sx={{ fontSize: "1rem" }}
							>
								{formatNumber(table.totalEnergy)}
							</TableCell>
							<TableCell align="right">
								<Box
									sx={{
										display: "flex",
										flexDirection: "column",
										alignItems: "flex-end",
										gap: 0.25,
									}}
								>
									<Box component="span">{daysCell(table.totalDays)}</Box>
									{sums.nightSkillCredit > 0 && (
										<Typography
											component="span"
											variant="caption"
											color="text.secondary"
											title="夜間隊のスキル効果によるマイナス稼働を差し引いた合計日数"
										>
											スキルによる稼働 -{sums.nightSkillCredit.toFixed(2)}日込み
										</Typography>
									)}
								</Box>
							</TableCell>
							<TableCell
								align="right"
								sx={{ fontSize: "1rem" }}
							>
								{table.combinedEfficiency === null
									? "—"
									: formatNumber(table.combinedEfficiency)}
							</TableCell>
						</TableRow>
					</TableBody>
				</Table>
			</Box>
			<Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
				料理エナジー：大成功なし {formatNumber(table.cookingBaseTotal)} /
				10%期待値込み {formatNumber(table.cookingExpectedTotal)}
				（表の料理・合計は10%期待値込み）
			</Typography>
			{table.totalDays === null && (
				<Typography variant="body2" color="error.main">
					本隊が集め切れないため、合計日数・総合効率は出せません。
				</Typography>
			)}
			{table.vigorCrewFeasible === false && (
				<Typography variant="body2" color="error.main">
					回復要員だけではこの下限を維持できません（日数は維持できた前提の値です）。
				</Typography>
			)}
			{table.exceedsFiveDays && (
				<Typography variant="body2" color="error.main">
					合計稼働日数が5人日を超えています。
				</Typography>
			)}
			{table.combinedEfficiencyFlooredToFiveDays === true && (
				<Typography variant="body2" color="text.secondary">
					合計が5人日未満のため、総合効率は5人日換算
					（総エナジー ÷ 5日）で表示しています。
				</Typography>
			)}
			{visibleRows.some((tableRow) => tableRow.ingredients.length > 0) && (
				<Box sx={{ mt: 1 }}>
					<Typography variant="body2" sx={{ fontWeight: "bold" }}>
						集めた食材（参考・本隊の必要数には影響しません）
					</Typography>
					{visibleRows
						.filter((tableRow) => tableRow.ingredients.length > 0)
						.map((tableRow) => (
							<Box
								key={`ingredients-${tableRow.role}-${tableRow.item.id}-${tableRow.item.iv.idForm}`}
								sx={{
									display: "flex",
									alignItems: "center",
									gap: 1,
									flexWrap: "wrap",
									mt: 0.5,
								}}
							>
								<Box
									sx={{
										display: "flex",
										alignItems: "center",
										gap: 0.5,
									}}
								>
									<PokemonIconView
										idForm={tableRow.item.iv.idForm}
										size={24}
										label={boxItemLabel(tableRow.item)}
									/>
									<Typography variant="body2">
										{boxItemLabel(tableRow.item)}（
										{COMBINED_ROLE_LABELS[tableRow.role]}）
									</Typography>
								</Box>
								<CollectedIngredientChips
									ingredients={tableRow.ingredients}
								/>
							</Box>
						))}
					{table.ingredientTotals.length > 0 && (
						<Box
							sx={{
								display: "flex",
								alignItems: "center",
								gap: 1,
								flexWrap: "wrap",
								mt: 0.5,
							}}
						>
							<Typography variant="body2" sx={{ fontWeight: "bold" }}>
								全員分
							</Typography>
							<CollectedIngredientChips
								ingredients={table.ingredientTotals}
							/>
						</Box>
					)}
				</Box>
			)}
		</Box>
	);
}

/** 集めた食材の内訳（食材アイコン×個数。ボックスの1日供給表示と同じ形式）。 */
function CollectedIngredientChips({
	ingredients,
}: {
	ingredients: { name: IngredientName; count: number }[];
}): React.JSX.Element {
	return (
		<Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
			{ingredients.map((entry) => (
				<Box
					key={entry.name}
					component="span"
					sx={{
						display: "inline-flex",
						alignItems: "center",
						gap: 0.25,
						px: 0.5,
						py: 0.125,
						borderRadius: 999,
						backgroundColor: "action.hover",
					}}
					title={`${ingredientLabel(entry.name)} ${entry.count.toFixed(1)}個`}
				>
					<IngredientIconView
						name={entry.name}
						size={18}
						label={ingredientLabel(entry.name)}
					/>
					<Typography component="span" variant="body2">
						{entry.count.toFixed(1)}
					</Typography>
				</Box>
			))}
		</Box>
	);
}

/** 合計表セクションのタブ（現在の編成／自動編成の結果）。 */
type CombinedTableTab = "current" | HeavyAutoVariant;

/**
 * タブごとのスクロール位置の記憶（レシピ名＋タブごと、
 * セッション内のみ）。縦位置はセクション先頭と主表先頭の
 * 両方からのオフセットで覚える。表の中を見ていたときは
 * 表基準で戻すと、タブごとに表の上にある説明文の長さが
 * 違っても同じ行あたりに戻れる。横位置は主表の
 * scrollLeft を覚える。
 */
type CombinedTabScrollPosition = {
	/** セクション先頭が画面上端より上にある量（px）。 */
	sectionOffsetY: number;
	/** 主表先頭が画面上端より上にある量（px）。 */
	tableOffsetY: number;
	/** 主表の横スクロール量（px）。 */
	tableScrollLeft: number;
};
const combinedTabScrollMemory = new Map<string, CombinedTabScrollPosition>();

/**
 * 追随タブ切替ボタンを出すセクションの調整用レジストリ。
 * 合計表セクションはレシピごとに複数並ぶため、画面内に
 * 見えている高さが最も大きいセクション1つだけにボタンを
 * 出す（右端の同じ場所に重なって出ないように）。
 */
type CombinedSectionVisibility = {
	visibleHeight: number;
	setActive: (active: boolean) => void;
};
const combinedSectionVisibility = new Map<
	string,
	CombinedSectionVisibility
>();
function refreshCombinedFloatingButton(): void {
	let winner: string | null = null;
	let bestHeight = 0;
	for (const [key, entry] of combinedSectionVisibility) {
		if (entry.visibleHeight > bestHeight) {
			bestHeight = entry.visibleHeight;
			winner = key;
		}
	}
	for (const [key, entry] of combinedSectionVisibility) {
		entry.setActive(key === winner);
	}
}

/** 合計表（参考値）：全隊のポケモンを項目別に分けた表。
 * 主表は95維持前提で、61維持・回復隊なしは折りたたみ。
 * 3シナリオの総エナジーの比較だけは常時見える。
 * 見出しの稼働効率には入らない。
 *
 * 自動編成（480回試行・2400回試行）：95維持の合算効率を
 * 最大化する編成をバックグラウンドで探索し、現在の編成
 * （ライブ表示）とタブで見比べる。2種類は独立に実行でき、
 * 探索は開始時点のスナップショットに対して行われ、実行中も
 * 現在の編成の表示・編集は通常どおりできる。結果は保存済み
 * 編成へ書き込まない（見比べるだけ。手直しはユーザーが行う）。 */
const RecipeCombinedTables = React.memo(function RecipeCombinedTables({
	row,
	heavyAutoOptions,
	onHeavyAutoOptionsChange,
	maxStockpileCount,
	heavyAuto,
	onRunHeavyAuto,
	onCancelHeavyAuto,
	onClearHeavyAuto,
}: CombinedTablesSectionProps): React.JSX.Element | null {
	// 稼働日数0の行も出すかどうか（既定は出さない。保存は
	// しない＝開いているあいだだけの切り替え）。
	const [showZeroDays, setShowZeroDays] = React.useState(false);
	// 現在の編成／自動編成（480回試行）／自動編成（2400回試行）の
	// タブ（結果がある種類のタブだけ出す）。
	const [tab, setTab] = React.useState<CombinedTableTab>("current");
	// タブごとのスクロール位置の記憶・復元用。
	const sectionRef = React.useRef<HTMLDivElement | null>(null);
	const tableScrollRef = React.useRef<HTMLDivElement | null>(null);
	const pendingScrollRestoreRef =
		React.useRef<CombinedTabScrollPosition | null>(null);
	// 追随タブ切替ボタンをこのセクションに出すかどうか。
	const [floatingActive, setFloatingActive] = React.useState(false);
	const sectionVisibilityKey = React.useId();
	const hasTables =
		row.tables.length > 0 &&
		row.tables.some((table) => table.rows.length > 0);
	const heavyVariants = ["hill", "anneal"] as const;
	const heavyBestOf = (variant: HeavyAutoVariant) =>
		heavyAuto?.[variant]?.result?.best;
	const hasAnyHeavyResult = heavyVariants.some(
		(variant) => heavyBestOf(variant) !== undefined,
	);
	// 選択中のタブの結果が消されたら現在の編成に戻す。
	const effectiveTab: CombinedTableTab =
		tab !== "current" && heavyBestOf(tab) === undefined ? "current" : tab;
	// タブ切替：今のタブのスクロール位置を覚えてから切り替え、
	// 切替先で覚えていた位置に戻す。初めて開くタブは今の
	// 表示位置をそのまま引き継ぐ（画面が跳ねないように）。
	const switchTab = (next: CombinedTableTab) => {
		if (next === effectiveTab) {
			return;
		}
		const currentPosition: CombinedTabScrollPosition = {
			sectionOffsetY: -(
				sectionRef.current?.getBoundingClientRect().top ?? 0
			),
			tableOffsetY: -(
				tableScrollRef.current?.getBoundingClientRect().top ?? 0
			),
			tableScrollLeft: tableScrollRef.current?.scrollLeft ?? 0,
		};
		combinedTabScrollMemory.set(
			`${row.recipe.name}\0${effectiveTab}`,
			currentPosition,
		);
		pendingScrollRestoreRef.current =
			combinedTabScrollMemory.get(`${row.recipe.name}\0${next}`) ??
			currentPosition;
		setTab(next);
	};
	// 切替後の描画が終わった時点でスクロール位置を復元する。
	// 表の中を見ていた（表先頭が画面上端より上にある）場合は
	// 表基準、そうでなければセクション基準で合わせる。
	React.useLayoutEffect(() => {
		const pending = pendingScrollRestoreRef.current;
		if (pending === null) {
			return;
		}
		pendingScrollRestoreRef.current = null;
		const anchor =
			pending.tableOffsetY > 0
				? tableScrollRef.current
				: sectionRef.current;
		const anchorOffsetY =
			pending.tableOffsetY > 0
				? pending.tableOffsetY
				: pending.sectionOffsetY;
		if (anchor !== null) {
			const anchorTop =
				anchor.getBoundingClientRect().top + window.scrollY;
			window.scrollTo(0, anchorTop + anchorOffsetY);
		}
		if (tableScrollRef.current !== null) {
			tableScrollRef.current.scrollLeft = pending.tableScrollLeft;
		}
	}, [effectiveTab]);
	// セクションが画面内にある間だけ追随ボタンを出す。複数
	// セクションが同時に見えるときは、見えている高さが最も
	// 大きいもの1つだけに出す（レジストリで調整）。
	React.useEffect(() => {
		const section = sectionRef.current;
		if (
			section === null ||
			!hasAnyHeavyResult ||
			typeof IntersectionObserver === "undefined"
		) {
			setFloatingActive(false);
			return;
		}
		const entry: CombinedSectionVisibility = {
			visibleHeight: 0,
			setActive: setFloatingActive,
		};
		combinedSectionVisibility.set(sectionVisibilityKey, entry);
		const observer = new IntersectionObserver(
			(entries) => {
				for (const observed of entries) {
					entry.visibleHeight = observed.isIntersecting
						? observed.intersectionRect.height
						: 0;
				}
				refreshCombinedFloatingButton();
			},
			{ threshold: [0, 0.1, 0.25, 0.5, 0.75, 1] },
		);
		observer.observe(section);
		return () => {
			observer.disconnect();
			combinedSectionVisibility.delete(sectionVisibilityKey);
			refreshCombinedFloatingButton();
		};
	}, [hasAnyHeavyResult, hasTables, sectionVisibilityKey]);
	if (!hasTables) {
		return null;
	}
	const mainTable =
		row.tables.find((table) => table.scenario === "maintain95") ??
		row.tables[0]!;
	const subTables = row.tables.filter(
		(table) => table.scenario !== "maintain95",
	);
	const currentEfficiency = mainTable.combinedEfficiency;
	const tabBest =
		effectiveTab === "current" ? undefined : heavyBestOf(effectiveTab);
	const compositionLine = (
		label: string,
		items: PokemonBoxItem[],
		extra?: string,
	) => (
		<Typography key={label} variant="body2" sx={{ mt: 0.25 }}>
			{label}：
			{items.length > 0
				? items.map((item) => boxItemLabel(item)).join("・")
				: "（なし）"}
			{extra ?? ""}
		</Typography>
	);
	// 追随ボタンに出すタブの一覧（短いラベル付き）。
	const tabOptions: {
		value: CombinedTableTab;
		label: string;
		shortLabel: string;
	}[] = [
		{ value: "current", label: "現在の編成", shortLabel: "現在" },
		...heavyVariants
			.filter((variant) => heavyBestOf(variant) !== undefined)
			.map((variant) => ({
				value: variant as CombinedTableTab,
				label: HEAVY_AUTO_VARIANTS[variant].label,
				shortLabel: String(HEAVY_AUTO_VARIANTS[variant].budget),
			})),
	];
	return (
		<Box
			ref={sectionRef}
			sx={{ mt: 1.5 }}
			data-testid={`combined-summary-${row.recipe.name}`}
		>
			{/* 合計表を見ている間、画面右端に追随するタブ切替
				ボタン。表の内容を大きく隠さないよう小さくし、
				半透明の面＋影で両モードで読めるようにする。 */}
			{floatingActive && hasAnyHeavyResult && (
				<Box
					data-testid={`combined-tab-floater-${row.recipe.name}`}
					sx={(theme) => ({
						position: "fixed",
						right: 4,
						top: "50%",
						transform: "translateY(-50%)",
						zIndex: 1000,
						display: "flex",
						flexDirection: "column",
						gap: 0.5,
						p: 0.5,
						borderRadius: 2,
						backgroundColor: alpha(
							theme.palette.background.paper,
							0.92,
						),
						border: `1px solid ${theme.palette.divider}`,
						boxShadow: theme.shadows[4],
					})}
				>
					{tabOptions.map((option) => (
						<Button
							key={option.value}
							size="small"
							variant={
								effectiveTab === option.value
									? "contained"
									: "text"
							}
							aria-label={`${option.label}タブへ切替`}
							aria-pressed={effectiveTab === option.value}
							onClick={() => switchTab(option.value)}
							sx={{
								minWidth: 42,
								px: 0.5,
								py: 0.25,
								fontSize: 12,
								lineHeight: 1.4,
							}}
						>
							{option.shortLabel}
						</Button>
					))}
				</Box>
			)}
			<Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
				<Typography variant="subtitle2">全編成の合計（ポケモン別）</Typography>
				<Chip label="参考" size="small" variant="outlined" />
				<FormControlLabel
					control={
						<Switch
							size="small"
							checked={showZeroDays}
							onChange={(event) =>
								setShowZeroDays(event.target.checked)
							}
							inputProps={{
								"aria-label": "稼働0も表示",
							}}
						/>
					}
					label={
						<Typography variant="body2">稼働0も表示</Typography>
					}
				/>
				{/* 自動編成のオプション（480回・2400回共通。実行開始
					時点の値でスナップショットされる） */}
				<FormControl size="small" sx={{ minWidth: 118 }}>
					<InputLabel>1匹の稼働上限</InputLabel>
					<Select
						label="1匹の稼働上限"
						value={
							heavyAutoOptions.workDaysCap === null
								? "none"
								: String(heavyAutoOptions.workDaysCap)
						}
						onChange={(event) =>
							onHeavyAutoOptionsChange({
								...heavyAutoOptions,
								workDaysCap:
									event.target.value === "none"
										? null
										: Number(event.target.value),
							})
						}
						slotProps={{
							input: {
								"aria-label": `1匹の稼働上限（${row.recipe.name}）`,
							},
						}}
					>
						<MenuItem value="none">上限なし</MenuItem>
						<MenuItem value="1">1日</MenuItem>
						<MenuItem value="1.5">1.5日</MenuItem>
						<MenuItem value="2">2日</MenuItem>
					</Select>
				</FormControl>
				<FormControl size="small" sx={{ minWidth: 118 }}>
					<InputLabel>食材の備蓄</InputLabel>
					<Select
						label="食材の備蓄"
						value={
							heavyAutoOptions.stockpileCount === null
								? "switch"
								: String(
									Math.min(
										heavyAutoOptions.stockpileCount,
										maxStockpileCount,
									),
								)
						}
						onChange={(event) =>
							onHeavyAutoOptionsChange({
								...heavyAutoOptions,
								stockpileCount:
									event.target.value === "switch"
										? null
										: Number(event.target.value),
							})
						}
						slotProps={{
							input: {
								"aria-label": `備蓄する食材の種類数（${row.recipe.name}）`,
							},
						}}
					>
						<MenuItem value="switch">スイッチ通り（従来）</MenuItem>
						{Array.from(
							{ length: maxStockpileCount + 1 },
							(_, count) => (
								<MenuItem key={count} value={String(count)}>
									{count}種類備蓄
								</MenuItem>
							),
						)}
					</Select>
				</FormControl>
				{heavyVariants.map((variant) => {
					const state = heavyAuto?.[variant];
					return (
						<React.Fragment key={variant}>
							<Button
								size="small"
								variant="outlined"
								disabled={state?.status === "running"}
								onClick={() => onRunHeavyAuto(variant)}
							>
								{HEAVY_AUTO_VARIANTS[variant].label}
							</Button>
							{state?.status === "running" && (
								<>
									<Typography variant="body2" color="text.secondary">
										探索中…
										{state.progress !== undefined &&
											` ${state.progress.evaluations}/${state.progress.budget}`}
									</Typography>
									<Button
										size="small"
										aria-label={`${HEAVY_AUTO_VARIANTS[variant].label}を中止`}
										onClick={() => onCancelHeavyAuto(variant)}
									>
										中止
									</Button>
								</>
							)}
							{state?.result !== undefined &&
								state.status !== "running" && (
									<Button
										size="small"
										aria-label={`${HEAVY_AUTO_VARIANTS[variant].label}の結果を消す`}
										onClick={() => onClearHeavyAuto(variant)}
									>
										結果を消す
									</Button>
								)}
						</React.Fragment>
					);
				})}
			</Box>
			{heavyVariants.map((variant) => {
				const state = heavyAuto?.[variant];
				if (state?.status !== "running") {
					return null;
				}
				return (
					<LinearProgress
						key={variant}
						variant={
							state.progress !== undefined
								? "determinate"
								: "indeterminate"
						}
						value={
							state.progress !== undefined
								? Math.min(
										100,
										(state.progress.evaluations /
											state.progress.budget) *
											100,
									)
								: undefined
						}
						sx={{ mt: 0.5, height: 3 }}
					/>
				);
			})}
			{heavyVariants.map((variant) =>
				heavyAuto?.[variant]?.status === "error" ? (
					<Typography
						key={variant}
						variant="body2"
						color="error"
						sx={{ mt: 0.5 }}
					>
						{HEAVY_AUTO_VARIANTS[variant].label}
						でエラーが発生しました。もう一度お試しください。
					</Typography>
				) : null,
			)}
			{heavyVariants.map((variant) => {
				const state = heavyAuto?.[variant];
				const best = state?.result?.best;
				if (best === undefined) {
					return null;
				}
				const efficiency = best.efficiency;
				const diff =
					currentEfficiency !== null && efficiency !== null
						? efficiency - currentEfficiency
						: null;
				return (
					<Typography key={variant} variant="body2" sx={{ mt: 0.5 }}>
						{HEAVY_AUTO_VARIANTS[variant].label}（95維持）の合算効率{" "}
						{efficiency !== null ? formatNumber(efficiency) : "—"}
						{currentEfficiency !== null &&
							`（現在の編成 ${formatNumber(currentEfficiency)}`}
						{diff !== null &&
							`、差 ${diff >= 0 ? "+" : ""}${formatNumber(diff)}`}
						{currentEfficiency !== null && "）"}
						{state?.status === "cancelled" &&
							"（中止したため途中までの最良）"}
					</Typography>
				);
			})}
			{hasAnyHeavyResult && (
				<Tabs
					value={effectiveTab}
					onChange={(_, value: CombinedTableTab) =>
						switchTab(value)
					}
					sx={{ minHeight: 36, mt: 0.5 }}
				>
					<Tab
						value="current"
						label="現在の編成"
						sx={{ minHeight: 36, py: 0.5 }}
					/>
					{heavyVariants
						.filter((variant) => heavyBestOf(variant) !== undefined)
						.map((variant) => (
							<Tab
								key={variant}
								value={variant}
								label={HEAVY_AUTO_VARIANTS[variant].label}
								sx={{ minHeight: 36, py: 0.5 }}
							/>
						))}
				</Tabs>
			)}
			{effectiveTab === "current" && (
				<>
					{row.tables.map((table) => (
						<Typography
							key={table.scenario}
							variant="body2"
							color="text.secondary"
							sx={{ mt: 0.5 }}
						>
							{COMBINED_SCENARIO_LABELS[table.scenario]}：総エナジー{" "}
							{formatNumber(table.totalEnergy)}（大成功なし{" "}
							{formatNumber(table.totalEnergyNoSuccess)}）
							{table.totalDays !== null &&
								`・合計 ${table.totalDays.toFixed(2)}日`}
							{table.combinedEfficiency !== null &&
								`・総合効率 ${formatNumber(table.combinedEfficiency)}`}
							{table.exceedsFiveDays && "（5人日を超過）"}
						</Typography>
					))}
					<CombinedScenarioTableView
						table={mainTable}
						showZeroDays={showZeroDays}
						scrollRef={tableScrollRef}
					/>
					{subTables.map((table) => (
						<Accordion
							key={table.scenario}
							disableGutters
							elevation={0}
							sx={{ mt: 1, backgroundColor: "transparent" }}
							slotProps={{
								transition: { timeout: 0, unmountOnExit: true },
							}}
						>
							<AccordionSummary expandIcon={<ExpandMoreIcon />}>
								<Typography variant="body2">
									{COMBINED_SCENARIO_LABELS[table.scenario]}の合計表
								</Typography>
							</AccordionSummary>
							<AccordionDetails>
								<CombinedScenarioTableView
									table={table}
									showZeroDays={showZeroDays}
								/>
							</AccordionDetails>
						</Accordion>
					))}
				</>
			)}
			{tabBest !== undefined && effectiveTab !== "current" && (
				<Box data-testid={`heavy-auto-result-${HEAVY_AUTO_VARIANTS[effectiveTab].budget}-${row.recipe.name}`}>
					<Typography
						variant="body2"
						color="text.secondary"
						sx={{ mt: 0.5 }}
					>
						探索開始時点のボックス・設定で、95維持の合算効率が
						最大になるよう探した編成です（保存済み編成は
						変わりません）。
					</Typography>
					{compositionLine("本隊", tabBest.composition.main)}
					{compositionLine("鍋隊", tabBest.composition.pot)}
					{compositionLine(
						"チャンス隊",
						tabBest.composition.chance,
						`（目標 ${tabBest.composition.chanceTarget}回）`,
					)}
					{compositionLine("回復隊", tabBest.composition.vigor)}
					{compositionLine(
						"すきま隊",
						tabBest.composition.filler,
						"（自動）",
					)}
					{(tabBest.composition.stockpiledIngredients ?? []).length >
						0 && (
						<Box
							data-testid={`heavy-auto-stockpile-${HEAVY_AUTO_VARIANTS[effectiveTab].budget}-${row.recipe.name}`}
							sx={{
								display: "flex",
								alignItems: "center",
								gap: 0.5,
								mt: 0.25,
								flexWrap: "wrap",
							}}
						>
							<Typography variant="body2">備蓄：</Typography>
							{(tabBest.composition.stockpiledIngredients ?? []).map(
								(name) => (
									<IngredientIconView
										key={name}
										name={name}
										size={20}
										label={ingredientLabel(name)}
									/>
								),
							)}
							<Typography variant="body2">
								は備蓄（集めなくてよい）
							</Typography>
						</Box>
					)}
					{heavyAuto?.[effectiveTab]?.result?.options.workDaysCap !==
						null &&
						heavyAuto?.[effectiveTab]?.result?.options.workDaysCap !==
							undefined && (
							<Typography variant="body2" sx={{ mt: 0.25 }}>
								1匹の稼働上限：
								{
									heavyAuto[effectiveTab]!.result!.options.workDaysCap
								}
								日（他隊・夜間隊を含む個体合計。起き時間・
								寝時間それぞれ上限×時間帯の長さまで）
							</Typography>
						)}
					{!tabBest.feasible && (
						<Typography variant="body2" color="error" sx={{ mt: 0.5 }}>
							制約を満たす編成が見つかりませんでした
							{!tabBest.ingredientsFeasible &&
								"（食材を集め切れません）"}
							{tabBest.potShortfall > 0 &&
								`（鍋拡張があと${formatNumber(tabBest.potShortfall)}不足）`}
							{tabBest.vigorShortfall > 0 &&
								`（95維持の回復があと${formatNumber(tabBest.vigorShortfall)}不足）`}
							{tabBest.workCapExcessHours > 0 &&
								`（稼働上限をあと${formatNumber(tabBest.workCapExcessHours)}時間超過）`}
							。
						</Typography>
					)}
					<CombinedScenarioTableView
						table={tabBest.table}
						showZeroDays={showZeroDays}
						scrollRef={tableScrollRef}
					/>
				</Box>
			)}
		</Box>
	);
});


/** 3食1日自動編成の実行状態（カテゴリごと・セッション内のみ保持）。 */
type DayPlanUiState = {
	status: "running" | "done" | "cancelled" | "error";
	progress?: DayPlanSearchProgress;
	result?: DayPlanSearchResult;
};

type DayPlanUiStates = Partial<Record<HeavyAutoVariant, DayPlanUiState>>;

const DAY_PLAN_MEAL_LABELS = ["朝", "昼", "夕"] as const;

/**
 * 3食1日自動編成セクション（ステップ3上部）：カテゴリタブごとに、
 * カテゴリ内のレシピから食ごとのレシピと本隊、1日共通の
 * 連隊・すきま隊を探索する。レシピ一覧自体は既存の
 * カテゴリフィルター・アコーディオンのままにし、タブは
 * このセクションだけに付ける（既存の表示・操作を壊さないため）。
 * 結果は見比べるためのもので、保存済み編成へは書き込まない。
 */
function DayPlanSection({
	dayPlanByCategory,
	heavyAutoOptions,
	onHeavyAutoOptionsChange,
	hasCheckedBoxItems,
	onRunDayPlan,
	onCancelDayPlan,
	onClearDayPlan,
}: {
	dayPlanByCategory: Partial<Record<PokedayRecipeCategory, DayPlanUiStates>>;
	heavyAutoOptions: HeavyAutoOptions;
	onHeavyAutoOptionsChange: (options: HeavyAutoOptions) => void;
	hasCheckedBoxItems: boolean;
	onRunDayPlan: (
		category: PokedayRecipeCategory,
		variant: HeavyAutoVariant,
	) => void;
	onCancelDayPlan: (
		category: PokedayRecipeCategory,
		variant: HeavyAutoVariant,
	) => void;
	onClearDayPlan: (
		category: PokedayRecipeCategory,
		variant: HeavyAutoVariant,
	) => void;
}): React.JSX.Element {
	const [category, setCategory] =
		React.useState<PokedayRecipeCategory>("curry");
	const [showZeroDays, setShowZeroDays] = React.useState(false);
	const states = dayPlanByCategory[category];
	const variants: HeavyAutoVariant[] = ["hill", "anneal"];
	return (
		<Paper variant="outlined" sx={{ p: 1.5, mb: 1.5 }}>
			<Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
				<Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
					3食1日の自動編成
				</Typography>
				<Chip label="95維持" size="small" variant="outlined" />
			</Box>
			<Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
				カテゴリ内のレシピから朝・昼・夕のレシピと本隊（食ごとに入れ替え可）、
				1日共通の鍋・チャンス・回復・すきま隊をまとめて探索します。
				あまり食材は次の料理に回し、大成功は前の料理でした／しないを
				場合分けした期待値で計算します。食事までの時間制約はない総量モデルで、
				連隊と本隊の日中稼働が日中枠（起きている時間×5枠）を超えた分は
				夜間レートで計算します。食材の備蓄オプションは対象外です
				（集める／持ち越しスイッチ通り）。結果は保存済み編成へ書き込みません。
			</Typography>
			<Tabs
				value={category}
				onChange={(_, value: PokedayRecipeCategory) => setCategory(value)}
				sx={{ minHeight: 36, mt: 0.5 }}
			>
				{pokedayRecipeGroups.map((group) => (
					<Tab
						key={group.category}
						value={group.category}
						label={group.title}
						sx={{ minHeight: 36, py: 0.5 }}
					/>
				))}
			</Tabs>
			<Box
				sx={{
					display: "flex",
					alignItems: "center",
					gap: 1,
					flexWrap: "wrap",
					mt: 1,
				}}
			>
				<FormControl size="small" sx={{ minWidth: 118 }}>
					<InputLabel>1匹の稼働上限</InputLabel>
					<Select
						label="1匹の稼働上限"
						value={
							heavyAutoOptions.workDaysCap === null
								? "none"
								: String(heavyAutoOptions.workDaysCap)
						}
						onChange={(event) =>
							onHeavyAutoOptionsChange({
								...heavyAutoOptions,
								workDaysCap:
									event.target.value === "none"
										? null
										: Number(event.target.value),
							})
						}
						slotProps={{
							input: {
								"aria-label": "1匹の稼働上限（3食1日自動編成）",
							},
						}}
					>
						<MenuItem value="none">上限なし</MenuItem>
						<MenuItem value="1">1日</MenuItem>
						<MenuItem value="1.5">1.5日</MenuItem>
						<MenuItem value="2">2日</MenuItem>
					</Select>
				</FormControl>
				<FormControlLabel
					control={
						<Switch
							size="small"
							checked={showZeroDays}
							onChange={(event) =>
								setShowZeroDays(event.target.checked)
							}
							inputProps={{ "aria-label": "稼働0も表示（3食）" }}
						/>
					}
					label={<Typography variant="body2">稼働0も表示</Typography>}
				/>
				{variants.map((variant) => {
					const state = states?.[variant];
					return (
						<React.Fragment key={variant}>
							<Button
								size="small"
								variant="outlined"
								disabled={
									state?.status === "running" ||
									!hasCheckedBoxItems
								}
								onClick={() => onRunDayPlan(category, variant)}
							>
								{DAY_PLAN_VARIANTS[variant].label}
							</Button>
							{state?.status === "running" && (
								<>
									<Typography variant="body2" color="text.secondary">
										探索中…
										{state.progress !== undefined &&
											` ${state.progress.evaluations}/${state.progress.budget}`}
									</Typography>
									<Button
										size="small"
										aria-label={`${DAY_PLAN_VARIANTS[variant].label}を中止`}
										onClick={() =>
											onCancelDayPlan(category, variant)
										}
									>
										中止
									</Button>
								</>
							)}
							{state?.result !== undefined &&
								state.status !== "running" && (
									<Button
										size="small"
										aria-label={`${DAY_PLAN_VARIANTS[variant].label}の結果を消す`}
										onClick={() =>
											onClearDayPlan(category, variant)
										}
									>
										結果を消す
									</Button>
								)}
						</React.Fragment>
					);
				})}
			</Box>
			{variants.map((variant) => {
				const state = states?.[variant];
				if (state?.status !== "running") {
					return null;
				}
				return (
					<LinearProgress
						key={variant}
						variant={
							state.progress !== undefined
								? "determinate"
								: "indeterminate"
						}
						value={
							state.progress !== undefined
								? Math.min(
										100,
										(state.progress.evaluations /
											state.progress.budget) *
											100,
									)
								: undefined
						}
						sx={{ mt: 0.5, height: 3 }}
					/>
				);
			})}
			{variants.map((variant) =>
				states?.[variant]?.status === "error" ? (
					<Typography
						key={variant}
						variant="body2"
						color="error"
						sx={{ mt: 0.5 }}
					>
						{DAY_PLAN_VARIANTS[variant].label}
						でエラーが発生しました。もう一度お試しください。
					</Typography>
				) : null,
			)}
			{variants.map((variant) => {
				const state = states?.[variant];
				const best = state?.result?.best;
				if (best === undefined) {
					return null;
				}
				const shortfalls: string[] = [];
				if (!best.ingredientsFeasible) {
					shortfalls.push("食材不足");
				}
				if (best.potShortfall > 1e-9) {
					shortfalls.push(
						`鍋拡張が${best.potShortfall.toFixed(1)}不足`,
					);
				}
				if (best.vigorShortfall > 1e-9) {
					shortfalls.push(
						`回復が${best.vigorShortfall.toFixed(1)}不足`,
					);
				}
				if (best.workCapExcessHours > 1e-9) {
					shortfalls.push(
						`稼働上限を${best.workCapExcessHours.toFixed(1)}時間超過`,
					);
				}
				return (
					<Box key={variant} sx={{ mt: 1 }}>
						<Typography variant="body2" sx={{ fontWeight: 700 }}>
							{DAY_PLAN_VARIANTS[variant].label}（95維持）の合算効率{" "}
							{best.efficiency !== null
								? formatNumber(best.efficiency)
								: "—"}
							{best.table.totalDays !== null &&
								`・合計 ${best.table.totalDays.toFixed(2)}日`}
							{best.table.combinedEfficiencyFlooredToFiveDays &&
								"（5人日換算）"}
							{state?.status === "cancelled" &&
								"（中止したため途中までの最良）"}
						</Typography>
						<Box
							sx={{
								display: "flex",
								flexWrap: "wrap",
								gap: 1.5,
								mt: 0.5,
							}}
						>
							{best.composition.recipes.map((recipe, mealIndex) => (
								<Box
									key={mealIndex}
									sx={{
										display: "flex",
										alignItems: "center",
										gap: 0.5,
										minWidth: 0,
									}}
								>
									<Chip
										label={DAY_PLAN_MEAL_LABELS[mealIndex]}
										size="small"
										variant="outlined"
									/>
									<DishImage
										image={recipe.image}
										title={recipe.title}
										size={36}
									/>
									<Typography
										variant="body2"
										sx={{ fontWeight: 600 }}
									>
										{recipe.title}
									</Typography>
								</Box>
							))}
						</Box>
						{shortfalls.length > 0 && (
							<Typography variant="body2" color="error" sx={{ mt: 0.5 }}>
								{shortfalls.join("・")}
							</Typography>
						)}
						{best.result.daytimeConvertedHours > 0.05 && (
							<Typography
								variant="body2"
								color="text.secondary"
								sx={{ mt: 0.5 }}
							>
								日中枠を超えた本隊の稼働
								{best.result.daytimeConvertedHours.toFixed(1)}
								人時は夜間レートで計算しています。
							</Typography>
						)}
						<CombinedScenarioTableView
							table={best.table}
							showZeroDays={showZeroDays}
						/>
					</Box>
				);
			})}
		</Paper>
	);
}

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
	/** 鍋要員の候補（鍋拡張スキル持ち）。 */
	potPickerItems: PokemonBoxItem[];
	onPotSlotChange: PotCrewSectionProps["onPotSlotChange"];
	/** 回復要員の候補（他者を回復できるスキル持ち）。 */
	vigorPickerItems: PokemonBoxItem[];
	onVigorSlotChange: VigorSectionProps["onVigorSlotChange"];
	/** 料理チャンス要員の候補（チャンス系スキル持ち）。 */
	chancePickerItems: PokemonBoxItem[];
	onChanceSlotChange: ChanceCrewSectionProps["onChanceSlotChange"];
	onChanceTargetChange: ChanceCrewSectionProps["onChanceTargetChange"];
	/** すきま隊の候補（制限なし：チェック済みボックス項目すべて）。 */
	fillerPickerItems: PokemonBoxItem[];
	onFillerSlotChange: FillerCrewSectionProps["onFillerSlotChange"];
	onFillerModeChange: FillerCrewSectionProps["onFillerModeChange"];
	/** そのレシピの食材 ON/OFF（未記録は ON）。 */
	ingredientEnabled: Partial<Record<string, boolean>>;
	onIngredientToggle: (
		recipeName: string,
		ingredientName: IngredientName,
		enabled: boolean,
	) => void;
	/** 候補ポケモンの編集（各ピッカーからボックス編集ダイアログを開く）。 */
	onEditBoxItem: (item: PokemonBoxItem) => void;
	/** 各隊セクションの折り畳み状態（全体設定・全レシピ共通）。 */
	sectionCollapsed: SectionCollapsedState;
	onToggleSection: (key: CrewSectionKey) => void;
	/** 自動編成（480回試行・2400回試行）の状態（合計表セクション用）。 */
	heavyAuto?: HeavyAutoUiStates;
	heavyAutoOptions: HeavyAutoOptions;
	onHeavyAutoOptionsChange: (options: HeavyAutoOptions) => void;
	onRunHeavyAuto: (row: RecipeRow, variant: HeavyAutoVariant) => void;
	onCancelHeavyAuto: (recipeName: string, variant: HeavyAutoVariant) => void;
	onClearHeavyAuto: (recipeName: string, variant: HeavyAutoVariant) => void;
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
	potPickerItems,
	onPotSlotChange,
	vigorPickerItems,
	onVigorSlotChange,
	chancePickerItems,
	onChanceSlotChange,
	onChanceTargetChange,
	fillerPickerItems,
	onFillerSlotChange,
	onFillerModeChange,
	ingredientEnabled,
	onIngredientToggle,
	onEditBoxItem,
	sectionCollapsed,
	onToggleSection,
	heavyAuto,
	heavyAutoOptions,
	onHeavyAutoOptionsChange,
	onRunHeavyAuto,
	onCancelHeavyAuto,
	onClearHeavyAuto,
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
			{hasCheckedBoxItems && (
				<CollapsibleCrewSection
					testId={`main-team-${row.recipe.name}`}
					title="本隊"
					summary={mainSectionSummary(row)}
					collapsed={sectionCollapsed.main}
					onToggle={() => onToggleSection("main")}
					marginTop={1}
				>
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
									{row.boxExceedsDayLimit
										? `24時間時点ではあと${formatShortfall(row.boxShortfall)}不足します`
										: `不足：${formatShortfall(row.boxShortfall)}（24時間では集め切れません）`}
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
									参考エナジー：合計{" "}
									{formatNumber(row.boxTotalEnergy + row.chance.mainChanceGain)}
									{row.boxReferenceEnergyPerDay !== null &&
										row.boxTotalDays !== null &&
										`（1日あたり ${formatNumber(row.boxReferenceEnergyPerDay + row.chance.mainChanceGain / row.boxTotalDays)}）`}
									{row.boxTeamSkillBonusEnergy > 0 &&
										`・スキル（メンバ依存） +${formatNumber(row.boxTeamSkillBonusEnergy)}`}
									{row.chance.mainChanceGain > 0 &&
										`・うち料理チャンス +${formatNumber(row.chance.mainChanceGain)}`}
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
										<IngredientSlotsView
											names={member.ingredientNames}
											level={member.level}
											size={18}
										/>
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
					<RecipeTeamPicker
						row={row}
						pickerBoxItems={pickerBoxItems}
						recipeSupplyPerDay={recipeSupplyPerDay}
						onSlotChange={onSlotChange}
						onReset={onReset}
						onEditBoxItem={onEditBoxItem}
					/>
				</CollapsibleCrewSection>
			)}
			{hasCheckedBoxItems && (
				<RecipePotCrew
					row={row}
					potPickerItems={potPickerItems}
					onPotSlotChange={onPotSlotChange}
					onEditBoxItem={onEditBoxItem}
					collapsed={sectionCollapsed.pot}
					onToggleSection={onToggleSection}
				/>
			)}
			{hasCheckedBoxItems && (
				<RecipeChanceCrew
					row={row}
					chancePickerItems={chancePickerItems}
					pickerBoxItems={pickerBoxItems}
					onChanceSlotChange={onChanceSlotChange}
					onChanceTargetChange={onChanceTargetChange}
					onEditBoxItem={onEditBoxItem}
					collapsed={sectionCollapsed.chance}
					onToggleSection={onToggleSection}
				/>
			)}
			{hasCheckedBoxItems && (
				<RecipeVigorMaintenance
					row={row}
					vigorPickerItems={vigorPickerItems}
					pickerBoxItems={pickerBoxItems}
					onVigorSlotChange={onVigorSlotChange}
					onEditBoxItem={onEditBoxItem}
					collapsed={sectionCollapsed.vigor}
					onToggleSection={onToggleSection}
				/>
			)}
			{hasCheckedBoxItems && (
				<RecipeFillerCrew
					row={row}
					fillerPickerItems={fillerPickerItems}
					onFillerSlotChange={onFillerSlotChange}
					onFillerModeChange={onFillerModeChange}
					onEditBoxItem={onEditBoxItem}
					collapsed={sectionCollapsed.filler}
					onToggleSection={onToggleSection}
				/>
			)}
			{hasCheckedBoxItems && (
				<RecipeCombinedTables
					row={row}
					heavyAuto={heavyAuto}
					heavyAutoOptions={heavyAutoOptions}
					onHeavyAutoOptionsChange={onHeavyAutoOptionsChange}
					maxStockpileCount={row.recipe.ingredients.length}
					onRunHeavyAuto={(variant) => onRunHeavyAuto(row, variant)}
					onCancelHeavyAuto={(variant) =>
						onCancelHeavyAuto(row.recipe.name, variant)
					}
					onClearHeavyAuto={(variant) =>
						onClearHeavyAuto(row.recipe.name, variant)
					}
				/>
			)}
		</Box>
	);
});

/** レシピのチェック（お気に入り）を付け外しする星ボタン。
 * カードの見出し（アコーディオンのサマリー）の中にも置くため、
 * クリックで開閉が起きないよう伝播を止める。 */
function RecipeCheckButton({
	recipeTitle,
	checked,
	onToggle,
}: {
	recipeTitle: string;
	checked: boolean;
	onToggle: () => void;
}): React.JSX.Element {
	return (
		<IconButton
			aria-label={
				checked
					? `${recipeTitle} のチェックを外す`
					: `${recipeTitle} をチェックする`
			}
			aria-pressed={checked}
			onClick={(event) => {
				event.stopPropagation();
				onToggle();
			}}
			onFocus={(event) => event.stopPropagation()}
			sx={{ minWidth: 44, minHeight: 44, flexShrink: 0 }}
		>
			{checked ? (
				<StarIcon sx={{ color: "#f6b73c" }} />
			) : (
				<StarBorderIcon color="action" />
			)}
		</IconButton>
	);
}

type RecipeCardProps = RecipeDetailProps & {
	mealCount: 1 | 3;
	/** このレシピにチェック（お気に入り）が付いているか。 */
	isRecipeChecked: boolean;
	onToggleRecipeCheck: (recipeName: string) => void;
};

/** レシピカード（全画面幅共通）。
 * 1品ずつアコーディオンで見せ、開くとその場に詳細（編成など）が出る。
 * 閉じている間は詳細を描画しない（unmountOnExit）ため、初期描画が軽い。 */
const RecipeCard = React.memo(function RecipeCard(
	props: RecipeCardProps,
): React.JSX.Element {
	const { row, mealCount, isRecipeChecked, onToggleRecipeCheck } = props;
	const diffText =
		row.boxDiffPercent === null
			? "—"
			: `${row.boxDiffPercent >= 0 ? "+" : ""}${row.boxDiffPercent.toFixed(1)}%`;
	// 合算効率は合計表（95%維持前提）の総エナジー÷合計人日。
	// 合計表は表示対象レシピ分だけ rowsByGroup で計算済みなので、
	// ここでは読むだけで追加の計算はしない。合計稼働はすきま隊で
	// 埋まって基本5人日になるため、5人日を超えたときだけ添える。
	const mainTable = row.tables.find(
		(table) => table.scenario === "maintain95",
	);
	return (
		<Accordion
			disableGutters
			slotProps={{ transition: { timeout: 0, unmountOnExit: true } }}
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
						<RecipeCheckButton
							recipeTitle={row.recipe.title}
							checked={isRecipeChecked}
							onToggle={() => onToggleRecipeCheck(row.recipe.name)}
						/>
					</Box>
					<Box
						sx={{
							display: "grid",
							gridTemplateColumns: { xs: "1fr 1fr", sm: "repeat(5, 1fr)" },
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
						<RecipeStat
							label="合算効率"
							value={
								mainTable?.combinedEfficiency == null
									? "—"
									: formatNumber(mainTable.combinedEfficiency)
							}
							note={
								mainTable?.exceedsFiveDays
									? "5人日を超過"
									: undefined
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
					{row.boxExceedsDayLimit && "（24時間を超えて計算）"}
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

function PokedayAppInner({
	colorMode,
	onToggleColorMode,
}: {
	colorMode: PokedayColorMode;
	onToggleColorMode: () => void;
}): React.JSX.Element {
	// 既定値は現在のゲーム内最大（レシピレベル70・フィールドボーナス95）。
	// レシピレベルは localStorage に保存していないため、既定値の変更が
	// そのまま全員に効く（保存済みの値に上書きされることはない）。
	const [recipeLevel, setRecipeLevel] = React.useState(70);
	// フィールド（島）の設定と、島ごとのフィールドボーナス。
	// localStorage（キー PokedayFieldSettings）に保存する全体設定。
	// 既定は「指定なし」で、従来の前提（好きなきのみなし・
	// フィールドボーナス95）と一致する。
	const [fieldSettings, setFieldSettings] =
		React.useState<PokedayFieldSettings>(() => loadFieldSettings());
	React.useEffect(() => {
		saveFieldSettings(fieldSettings);
	}, [fieldSettings]);
	const updateFieldSettings = (patch: Partial<PokedayFieldSettings>) => {
		setFieldSettings((prev) => ({ ...prev, ...patch }));
	};
	const fieldBonus = fieldBonusOf(fieldSettings);
	// 鍋の基本容量（ゲーム内の現在の最大値。既定81）。
	// レシピレベル等と同じく localStorage には保存しない。
	const [potCapacity, setPotCapacity] = React.useState(81);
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
			// helpParameter と同じく、イベントの好きなきのみ固定を
			// 反映するため正規化を通す（生成直後の新規オブジェクト
			// にだけ適用する）。
			normalizeStrengthParameter(
				createStrengthParameter({
					recipeLevel,
					fieldBonus,
					event,
					isEnergyAlwaysFull: true,
					sleepScore: 100,
				}),
			),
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
	// （createPokedayHelpParameterFromSettings の固定値）。
	// ステップ1設定は全項目必須の型で渡す（渡し漏れは型エラーになる）。
	const helpParameter = React.useMemo(
		() =>
			createPokedayHelpParameterFromSettings(
				{
					event,
					fieldIndex: fieldSettings.fieldIndex,
					favoriteType: fieldSettings.favoriteTypes,
					expertEffect: fieldSettings.expertEffect,
					// フィールドボーナスは きのみ・スキルエナジーにも
					// 上流どおり掛かる（レシピ側の parameter と同じ値を渡す）。
					fieldBonus,
					tapFrequencyAwake: helpSettings.tapFrequencyAwake,
					tapFrequencyAsleep: helpSettings.tapFrequencyAsleep,
					isGoodCampTicketSet: helpSettings.isGoodCampTicketSet,
					isEnergyAlwaysFull: helpSettings.isEnergyAlwaysFull,
				},
				0,
			),
		[event, helpSettings, fieldSettings, fieldBonus],
	);

	// フィールドの好きなきのみの扱い（上流の仕様どおり）。
	// 固定の島（シアンの砂浜など）ではフィールド側の好きなきのみが
	// 使われる。ワカクサ本島と EX フィールドでは設定したタイプが
	// 使われ、EX では [0] がメインきのみになる。シアンの砂浜 EX は
	// 上流の UI と同じく、選べる候補がフィールドの3タイプに限られる。
	const isExpertFieldSelected =
		fieldSettings.fieldIndex >= 0 &&
		isExpertField(fieldSettings.fieldIndex);
	const fieldFavoriteBerries =
		fieldSettings.fieldIndex >= 0
			? getFavoriteBerries(fieldSettings.fieldIndex)
			: [];
	const fixedFavoriteBerries =
		!isExpertFieldSelected && fieldFavoriteBerries.length === 3
			? fieldFavoriteBerries
			: null;
	const favoriteTypeCandidates: readonly PokemonType[] =
		isExpertFieldSelected && fieldFavoriteBerries.length === 3
			? fieldFavoriteBerries
			: PokemonTypes;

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

	// ボックスの並べ替え設定。BoxView と共有し、編成ピッカーの
	// 並び順もボックスの表示順と一致させる。保存は BoxView 側の
	// 効果（saveBoxSort）が担う。
	const [boxSortConfig, setBoxSortConfig] =
		React.useState<BoxSortConfig>(() => loadBoxSort());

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
		setPotTeams((prev) =>
			migratePotTeams(prev, boxEntriesRef.current, nextEntries),
		);
		setChanceTeams((prev) =>
			migrateChanceTeams(prev, boxEntriesRef.current, nextEntries),
		);
		setVigorTeams((prev) =>
			migrateVigorTeams(prev, boxEntriesRef.current, nextEntries),
		);
		setFillerTeams((prev) =>
			migrateFillerTeams(prev, boxEntriesRef.current, nextEntries),
		);
		setNightTeam((prev) =>
			migrateNightTeam(prev, boxEntriesRef.current, nextEntries),
		);
		setBoxEntries(nextEntries);
	}, []);

	// 編成ピッカーから開くボックス編集ダイアログ。対象は item.id で
	// 持ち、保存は BoxView と同じ handleBoxChange の経路を通す
	// （チーム参照の移行込みで、保存先もアクティブプロファイル）。
	const [editingBoxItemId, setEditingBoxItemId] = React.useState<
		number | null
	>(null);
	const editingBoxEntry =
		editingBoxItemId === null
			? undefined
			: boxEntries.find((entry) => entry.item.id === editingBoxItemId);
	const handleOpenBoxItemEdit = React.useCallback(
		(item: PokemonBoxItem) => {
			setEditingBoxItemId(item.id);
		},
		[],
	);
	const handleCloseBoxItemEdit = React.useCallback(() => {
		setEditingBoxItemId(null);
	}, []);
	// 編集フォームは変更のたびに呼ばれる（即時保存）。ダイアログは
	// 開いたままにし、閉じるのは「閉じる」ボタン・背景クリック側。
	const handlePickerEditChange = React.useCallback(
		(nextEntry: BoxEntry) => {
			handleBoxChange(
				boxEntriesRef.current.map((entry) =>
					entry.item.id === nextEntry.item.id ? nextEntry : entry,
				),
			);
		},
		[handleBoxChange],
	);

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

	// 鍋要員：localStorage（キー PokedayPotTeams）から読み込み、変更時に保存する。
	const [potTeams, setPotTeams] = React.useState<PotTeams>(() =>
		loadPotTeams(),
	);
	React.useEffect(() => {
		savePotTeams(potTeams);
	}, [potTeams]);

	// 料理チャンス要員：localStorage（キー PokedayChanceTeams）から
	// 読み込み、変更時に保存する。参考値専用。
	const [chanceTeams, setChanceTeams] = React.useState<ChanceTeams>(() =>
		loadChanceTeams(),
	);
	React.useEffect(() => {
		saveChanceTeams(chanceTeams);
	}, [chanceTeams]);

	// 回復要員：localStorage（キー PokedayVigorTeams）から読み込み、
	// 変更時に保存する。参考値専用。
	const [vigorTeams, setVigorTeams] = React.useState<VigorTeams>(() =>
		loadVigorTeams(),
	);
	React.useEffect(() => {
		saveVigorTeams(vigorTeams);
	}, [vigorTeams]);

	// すきま隊：localStorage（キー PokedayFillerTeams）から読み込み、
	// 変更時に保存する。参考値専用。
	const [fillerTeams, setFillerTeams] = React.useState<FillerTeams>(() =>
		loadFillerTeams(),
	);
	React.useEffect(() => {
		saveFillerTeams(fillerTeams);
	}, [fillerTeams]);

	// 夜間編成：localStorage（キー PokedayNightTeam）から読み込み、
	// 変更時に保存する。全レシピ共通の固定枠で、プロファイル単位。
	const [nightTeam, setNightTeam] = React.useState<NightTeam>(() =>
		loadNightTeam(),
	);
	React.useEffect(() => {
		saveNightTeam(nightTeam);
	}, [nightTeam]);

	// ボックスのプロファイル（複数ボックス）。アクティブな
	// プロファイルのデータは従来のフラットキーにあり、切り替え時は
	// profiles.ts がフラットキーと退避データを入れ替える。
	// ここでは入れ替え後に各状態を読み直すだけ（保存用 effect が
	// 読み直した内容をそのままフラットキーへ書き戻すが無害）。
	const [profilesState, setProfilesState] =
		React.useState<BoxProfilesState>(() => loadBoxProfiles());
	const [guideOpen, setGuideOpen] = React.useState(false);
	// 新しいデプロイの検出と再読み込み（Safari のキャッシュで古い版に
	// 留まる問題への対策）。詳細は updateCheck.ts。
	const { updateAvailable, checkManually } = useUpdateCheck();
	const [latestSnackOpen, setLatestSnackOpen] = React.useState(false);
	const handleReloadClick = React.useCallback(async () => {
		const result = await checkManually();
		if (result === "latest") {
			setLatestSnackOpen(true);
			return;
		}
		// 新版がある（または取得できなかった）場合は、URL にクエリを
		// 付けてキャッシュを回避しつつ読み込み直す。ボックスデータは
		// localStorage なので消えない。
		window.location.replace(buildReloadUrl(window.location.href, Date.now()));
	}, [checkManually]);
	const reloadProfileData = React.useCallback(() => {
		setBoxEntries(loadBoxEntries());
		setManualTeams(loadManualTeams());
		setAutoTeams(loadAutoTeams());
		setPotTeams(loadPotTeams());
		setChanceTeams(loadChanceTeams());
		setVigorTeams(loadVigorTeams());
		setFillerTeams(loadFillerTeams());
		setNightTeam(loadNightTeam());
	}, []);
	const handleSwitchProfile = (id: string) => {
		const next = switchBoxProfile(profilesState, id);
		if (next !== profilesState) {
			setProfilesState(next);
			reloadProfileData();
		}
	};
	const handleAddProfile = () => {
		setProfilesState(addBoxProfile(profilesState));
		reloadProfileData();
	};
	const handleDuplicateProfile = (id: string) => {
		const next = duplicateBoxProfile(profilesState, id);
		if (next !== profilesState) {
			setProfilesState(next);
			reloadProfileData();
		}
	};
	const handleRenameProfile = (id: string, name: string) => {
		setProfilesState((prev) => renameBoxProfile(prev, id, name));
	};
	const handleDeleteProfile = (id: string) => {
		const next = deleteBoxProfile(profilesState, id);
		if (next !== profilesState) {
			setProfilesState(next);
			reloadProfileData();
		}
	};

	// 元気維持のシナリオ計算のキャッシュ（メンバー×シナリオ）。
	// おてつだい条件が変わったら破棄する（useCachedDetailMaps と
	// 同じ考え方）。レシピをまたいでチームメンバーを使い回す。
	const vigorDataCacheRef = React.useRef<{
		parameter: StrengthParameter | null;
		cache: Map<string, PokedayMemberScenarioData>;
	}>({ parameter: null, cache: new Map() });
	const nightRecipientYieldCacheRef = React.useRef<{
		parameter: StrengthParameter | null;
		cache: NightRecipientYieldCache;
	}>({ parameter: null, cache: new Map() });
	// 連隊・すきま隊の要員生産データ（おてぼ人数ごと）の
	// キャッシュ。おてつだい条件が変わったら破棄する。
	const crewMemberDataCacheRef = React.useRef<{
		parameter: StrengthParameter | null;
		cache: CrewMemberDataCache;
	}>({ parameter: null, cache: new Map() });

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
		setPotTeams((prev) => prunePotTeams(prev, boxEntries));
		setChanceTeams((prev) => pruneChanceTeams(prev, boxEntries));
		setVigorTeams((prev) => pruneVigorTeams(prev, boxEntries));
		setFillerTeams((prev) => pruneFillerTeams(prev, boxEntries));
		setNightTeam((prev) => pruneNightTeam(prev, boxEntries));
	}, [boxEntries]);

	// 計算の「候補」にチェックしたポケモンだけを使う。
	const checkedBoxItems = React.useMemo(
		() => boxEntries.filter((entry) => entry.enabled).map((entry) => entry.item),
		[boxEntries],
	);

	// 夜間編成の解決と生産計算。全レシピ共通の固定枠で、結果は
	// レシピに依存しないためここで1回だけ計算して使い回す。
	const nightCrewItems = React.useMemo(
		() => resolveNightTeam(nightTeam, checkedBoxItems),
		[nightTeam, checkedBoxItems],
	);
	const nightResult = React.useMemo(
		() =>
			calculateNightCrewResult({
				crew: nightCrewItems,
				helpParameter,
			}),
		[nightCrewItems, helpParameter],
	);
	const nightChanceSources = React.useMemo(
		() =>
			calculateNightChanceSources({
				crew: nightCrewItems,
				helpParameter,
			}),
		[nightCrewItems, helpParameter],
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
	// 自動選択が走るのはこのタイミングだけ。本隊に続けて、鍋隊・
	// チャンス隊・回復隊・すきま隊も依存関係の順に自動で決め、
	// 各隊の保存キーへ書き込む（手動選択は上書きされる。
	// チャンス隊の目標回数はレシピごとの保存値をそのまま使い、
	// すきま隊は自動モード評価に合わせて両枠とも自動にする）。
	const handleAutoTeam = React.useCallback(() => {
		const { awakeHours, asleepHours } = getAwakeAsleepWindow(helpParameter);
		const next: AutoTeams = {};
		const nextPotTeams: PotTeams = {};
		const nextChanceTeams: ChanceTeams = {};
		const nextVigorTeams: VigorTeams = {};
		const nextFillerTeams: FillerTeams = {};
		// 隊の候補データはレシピに依存しないため、押した時点で
		// 1回だけ事前計算する（レシピごとの組み合わせ評価は
		// 算術のみ）。
		const crewCandidates = prepareAutoCrewCandidates({
			items: checkedBoxItems,
			helpParameter,
			dishParameter: parameter,
		});
		const vigorDataCache = new Map<
			string,
			PokedayMemberScenarioData
		>();
		for (const group of pokedayRecipeGroups) {
			for (const recipe of group.recipes) {
				const enabledIngredients = filterEnabledIngredients(
					recipe,
					ingredientEnabled[recipe.name],
				);
				const snapshotRecipe = {
					...recipe,
					ingredients: enabledIngredients,
				};
				const team = selectRecipeTeam(
					checkedBoxItems,
					snapshotRecipe,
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
				// 本隊が決まった後の結果を土台に、各隊を順に決める。
				const mainResult = calculateBoxRecipeResult({
					items: checkedBoxItems,
					recipe: snapshotRecipe,
					parameter,
					helpParameter,
					mealCount,
					detailMaps: boxDetailMaps,
					awakeDetailMaps: awakeBoxDetailMaps,
					team,
				});
				const chanceSetting = chanceTeams[recipe.name];
				const selection = selectRecipeCrews({
					candidates: crewCandidates,
					team,
					recipe,
					teamRecipe: snapshotRecipe,
					finalEnergy: getRecipeFinalEnergy(recipe, parameter),
					mealCount,
					helpParameter,
					mainResult,
					potCapacity,
					isGoodCampTicketSet: helpSettings.isGoodCampTicketSet,
					chanceTargetActivations:
						resolveChanceTeam(chanceSetting, checkedBoxItems)
							.targetActivations,
					nightCrew: nightCrewItems,
					dishParameter: parameter,
					vigorDataCache,
				});
				const slotsOf = (crew: PokemonBoxItem[]) => [
					crew[0]?.serialize() ?? null,
					crew[1]?.serialize() ?? null,
				];
				nextPotTeams[recipe.name] = slotsOf(selection.potCrew);
				nextChanceTeams[recipe.name] = {
					slots: slotsOf(selection.chanceCrew),
					targetActivations: resolveChanceTeam(
						chanceSetting,
						checkedBoxItems,
					).targetActivations,
				};
				nextVigorTeams[recipe.name] = [
					selection.vigorCrew[0]?.serialize() ?? null,
				];
				nextFillerTeams[recipe.name] = {
					slots: slotsOf(selection.fillerCrew),
					modes: Array.from(
						{ length: FILLER_TEAM_SIZE },
						() => DEFAULT_FILLER_MODE_SELECTION,
					),
				};
			}
		}
		setAutoTeams(next);
		setPotTeams(nextPotTeams);
		setChanceTeams(nextChanceTeams);
		setVigorTeams(nextVigorTeams);
		setFillerTeams(nextFillerTeams);
	}, [
		checkedBoxItems,
		boxDetailMaps,
		awakeBoxDetailMaps,
		ingredientEnabled,
		helpParameter,
		mealCount,
		parameter,
		potCapacity,
		helpSettings.isGoodCampTicketSet,
		chanceTeams,
		nightCrewItems,
	]);

	// 自動編成（480回試行・2400回試行）（合計表セクション）：
	// 95維持の合算効率を最大化する編成を、開始時点の編成と
	// ボックスのスナップショットに対してバックグラウンドで
	// 探索する。2種類は独立に実行でき、実行中も現在の編成の
	// 表示・編集は通常どおりできる。結果はタブで見比べる
	// だけで保存済み編成へは書き込まない。
	const [heavyAutoByRecipe, setHeavyAutoByRecipe] = React.useState<
		Record<string, HeavyAutoUiStates>
	>({});
	// 自動編成のオプション（1匹の稼働上限・食材の備蓄種類数）。
	// 全レシピ共通の全体設定として保存し、実行開始時点の値を
	// スナップショットして探索に渡す（実行中に変えても
	// 走行中の探索には影響しない）。
	const [heavyAutoOptions, setHeavyAutoOptions] =
		React.useState<HeavyAutoOptions>(() => loadHeavyAutoOptions());
	const handleHeavyAutoOptionsChange = React.useCallback(
		(options: HeavyAutoOptions) => {
			setHeavyAutoOptions(options);
			saveHeavyAutoOptions(options);
		},
		[],
	);
	const heavyCancelRef = React.useRef<
		Record<string, { cancelled: boolean }>
	>({});
	const heavyTokenKey = (recipeName: string, variant: HeavyAutoVariant) =>
		`${recipeName}:${variant}`;
	const setHeavyAutoState = React.useCallback(
		(
			recipeName: string,
			variant: HeavyAutoVariant,
			state: HeavyAutoUiState | undefined,
		) => {
			setHeavyAutoByRecipe((prev) => {
				const nextForRecipe = { ...prev[recipeName] };
				if (state === undefined) {
					delete nextForRecipe[variant];
				} else {
					nextForRecipe[variant] = state;
				}
				return { ...prev, [recipeName]: nextForRecipe };
			});
		},
		[],
	);
	const handleCancelHeavyAuto = React.useCallback(
		(recipeName: string, variant: HeavyAutoVariant) => {
			const token = heavyCancelRef.current[heavyTokenKey(recipeName, variant)];
			if (token !== undefined) {
				token.cancelled = true;
			}
		},
		[],
	);
	const handleClearHeavyAuto = React.useCallback(
		(recipeName: string, variant: HeavyAutoVariant) => {
			const key = heavyTokenKey(recipeName, variant);
			const token = heavyCancelRef.current[key];
			if (token !== undefined) {
				token.cancelled = true;
				delete heavyCancelRef.current[key];
			}
			setHeavyAutoState(recipeName, variant, undefined);
		},
		[setHeavyAutoState],
	);
	const handleRunHeavyAuto = React.useCallback(
		(row: RecipeRow, variant: HeavyAutoVariant) => {
			const recipe = row.recipe;
			const tokenKey = heavyTokenKey(recipe.name, variant);
			if (heavyCancelRef.current[tokenKey] !== undefined) {
				return;
			}
			const token = { cancelled: false };
			heavyCancelRef.current[tokenKey] = token;
			setHeavyAutoState(recipe.name, variant, { status: "running" });
			const optionsSnapshot: HeavyAutoOptions = {
				...heavyAutoOptions,
			};
			// 開始時点のスナップショット：編成（行の枠）・ボックス・
			// 設定をここで固定する。実行中にユーザーが編成や
			// ボックスを変えても、探索はこの内容で進む。
			const items = checkedBoxItems.slice();
			const bySerialize = new Map(
				items.map((item) => [item.serialize(), item]),
			);
			const resolveSlots = (slots: (string | null)[]) =>
				slots.flatMap((slot) => {
					const item =
						slot === null ? undefined : bySerialize.get(slot);
					return item === undefined ? [] : [item];
				});
			const current: HeavyComposition = {
				main: resolveSlots(row.teamSlots),
				pot: resolveSlots(row.potSlots),
				chance: resolveSlots(row.chanceSlots),
				chanceTarget: row.chanceTarget,
				vigor: resolveSlots(row.vigorSlots.slice(0, VIGOR_TEAM_SIZE)),
				filler: resolveSlots(row.fillerSlots),
			};
			// 食材の集める／持ち越しは、軽い自動編成
			// スナップショットの顔ぶれではなく現在のスイッチで
			// 計算する（備蓄オプション「スイッチ通り」の意味
			// どおり）。スナップショット基準のまま探索すると、
			// 結果どおりに手動編成した途端に表示側が現在の
			// スイッチ基準へ切り替わり、本隊の鍋クレジット→
			// 鍋隊の稼働→マイナスからの回復クレジット経由で
			// 回復隊の稼働までずれてしまう。
			const teamRecipe = {
				...recipe,
				ingredients: filterEnabledIngredients(
					recipe,
					ingredientEnabled[recipe.name],
				),
			};
			const detailMapsSnapshot = boxDetailMaps;
			const awakeDetailMapsSnapshot = awakeBoxDetailMaps;
			const vigorDataCache =
				vigorDataCacheRef.current.parameter === helpParameter
					? vigorDataCacheRef.current.cache
					: new Map<string, PokedayMemberScenarioData>();
			void (async () => {
				try {
					// 初期解の準備（軽い自動編成）も分割実行の
					// 最初の譲りの後に行い、クリック直後に
					// UIを固めない。
					await new Promise<void>((resolve) =>
						setTimeout(resolve, 0),
					);
					const crewCandidates = prepareAutoCrewCandidates({
						items,
						helpParameter,
						dishParameter: parameter,
					});
					const { awakeHours, asleepHours } =
						getAwakeAsleepWindow(helpParameter);
					const lightTeam = selectRecipeTeam(
						items,
						teamRecipe,
						detailMapsSnapshot,
						{
							awakeDetailMaps: awakeDetailMapsSnapshot,
							mealCount,
							awakeHours,
							asleepHours,
						},
					);
					const lightMainResult = calculateBoxRecipeResult({
						items,
						recipe: teamRecipe,
						parameter,
						helpParameter,
						mealCount,
						detailMaps: detailMapsSnapshot,
						awakeDetailMaps: awakeDetailMapsSnapshot,
						team: lightTeam,
					});
					const lightSelection = selectRecipeCrews({
						candidates: crewCandidates,
						team: lightTeam,
						recipe,
						teamRecipe,
						finalEnergy: getRecipeFinalEnergy(recipe, parameter),
						mealCount,
						helpParameter,
						mainResult: lightMainResult,
						potCapacity,
						isGoodCampTicketSet: helpSettings.isGoodCampTicketSet,
						chanceTargetActivations: current.chanceTarget,
						nightCrew: nightCrewItems,
						dishParameter: parameter,
						vigorDataCache,
					});
					const light: HeavyComposition = {
						main: lightTeam,
						pot: lightSelection.potCrew,
						chance: lightSelection.chanceCrew,
						chanceTarget: current.chanceTarget,
						vigor: lightSelection.vigorCrew,
						filler: lightSelection.fillerCrew,
					};
					const result = await searchHeavyAuto({
						context: {
							items,
							recipe,
							teamRecipe,
							parameter,
							helpParameter,
							mealCount,
							potCapacity,
							isGoodCampTicketSet: helpSettings.isGoodCampTicketSet,
							nightCrew: nightCrewItems.slice(),
							greatSuccessRatePercent,
							detailMaps: detailMapsSnapshot,
							awakeDetailMaps: awakeDetailMapsSnapshot,
							vigorDataCache,
							crewCandidates,
							options: optionsSnapshot,
						},
						initials: [current, light],
						budget: HEAVY_AUTO_VARIANTS[variant].budget,
						annealing: HEAVY_AUTO_VARIANTS[variant].annealing,
						onProgress: (progress) => {
							setHeavyAutoByRecipe((prev) =>
								prev[recipe.name]?.[variant]?.status === "running"
									? {
										...prev,
										[recipe.name]: {
											...prev[recipe.name],
											[variant]: {
												status: "running",
												progress,
											},
										},
									}
								: prev,
							);
						},
						shouldCancel: () => token.cancelled,
					});
					setHeavyAutoState(recipe.name, variant, {
						status: result.cancelled ? "cancelled" : "done",
						result,
					});
				} catch {
					setHeavyAutoState(recipe.name, variant, {
						status: "error",
					});
				} finally {
					if (heavyCancelRef.current[tokenKey] === token) {
						delete heavyCancelRef.current[tokenKey];
					}
				}
			})();
		},
		[
			checkedBoxItems,
			boxDetailMaps,
			awakeBoxDetailMaps,
			ingredientEnabled,
			helpParameter,
			parameter,
			mealCount,
			potCapacity,
			helpSettings.isGoodCampTicketSet,
			greatSuccessRatePercent,
			nightCrewItems,
			heavyAutoOptions,
			setHeavyAutoState,
		],
	);


	// 3食1日自動編成（ステップ3上部）：カテゴリごとに食ごとの
	// レシピ・本隊と1日共通の各隊を探索する。開始時点の
	// スナップショットに対してバックグラウンド実行し、結果は
	// 保存済み編成へ書き込まない。稼働上限オプションは単一
	// レシピ版と共有し、食材備蓄は3食版では対象外。
	const [dayPlanByCategory, setDayPlanByCategory] = React.useState<
		Partial<Record<PokedayRecipeCategory, DayPlanUiStates>>
	>({});
	const dayPlanCancelRef = React.useRef<
		Record<string, { cancelled: boolean }>
	>({});
	const dayPlanTokenKey = (
		category: PokedayRecipeCategory,
		variant: HeavyAutoVariant,
	) => `${category}:${variant}`;
	const setDayPlanState = React.useCallback(
		(
			category: PokedayRecipeCategory,
			variant: HeavyAutoVariant,
			state: DayPlanUiState | undefined,
		) => {
			setDayPlanByCategory((prev) => {
				const nextForCategory = { ...prev[category] };
				if (state === undefined) {
					delete nextForCategory[variant];
				} else {
					nextForCategory[variant] = state;
				}
				return { ...prev, [category]: nextForCategory };
			});
		},
		[],
	);
	const handleCancelDayPlan = React.useCallback(
		(category: PokedayRecipeCategory, variant: HeavyAutoVariant) => {
			const token =
				dayPlanCancelRef.current[dayPlanTokenKey(category, variant)];
			if (token !== undefined) {
				token.cancelled = true;
			}
		},
		[],
	);
	const handleClearDayPlan = React.useCallback(
		(category: PokedayRecipeCategory, variant: HeavyAutoVariant) => {
			const key = dayPlanTokenKey(category, variant);
			const token = dayPlanCancelRef.current[key];
			if (token !== undefined) {
				token.cancelled = true;
				delete dayPlanCancelRef.current[key];
			}
			setDayPlanState(category, variant, undefined);
		},
		[setDayPlanState],
	);
	const handleRunDayPlan = React.useCallback(
		(category: PokedayRecipeCategory, variant: HeavyAutoVariant) => {
			const tokenKey = dayPlanTokenKey(category, variant);
			if (dayPlanCancelRef.current[tokenKey] !== undefined) {
				return;
			}
			const group = pokedayRecipeGroups.find(
				(entry) => entry.category === category,
			);
			if (group === undefined || checkedBoxItems.length === 0) {
				return;
			}
			const token = { cancelled: false };
			dayPlanCancelRef.current[tokenKey] = token;
			setDayPlanState(category, variant, { status: "running" });
			const workDaysCapSnapshot = heavyAutoOptions.workDaysCap;
			const items = checkedBoxItems.slice();
			const ingredientEnabledSnapshot = ingredientEnabled;
			const teamRecipeOf = (recipe: PokedayRecipe): PokedayRecipe => ({
				...recipe,
				ingredients: filterEnabledIngredients(
					recipe,
					ingredientEnabledSnapshot[recipe.name],
				),
			});
			const detailMapsSnapshot = boxDetailMaps;
			const awakeDetailMapsSnapshot = awakeBoxDetailMaps;
			const vigorDataCache =
				vigorDataCacheRef.current.parameter === helpParameter
					? vigorDataCacheRef.current.cache
					: new Map<string, PokedayMemberScenarioData>();
			void (async () => {
				try {
					await new Promise<void>((resolve) =>
						setTimeout(resolve, 0),
					);
					const crewCandidates = prepareAutoCrewCandidates({
						items,
						helpParameter,
						dishParameter: parameter,
					});
					const { awakeHours, asleepHours } =
						getAwakeAsleepWindow(helpParameter);
					// 初期解：カテゴリ内上位レシピ×3食（軽い自動編成
					// 相当）と、上位3品を食ごとに割り当てたもの。
					const topRecipes = group.recipes
						.slice()
						.sort(
							(a, b) =>
								b.baseEnergy - a.baseEnergy ||
								a.name.localeCompare(b.name),
						)
						.slice(0, 3);
					const lightTeamOf = (recipe: PokedayRecipe) =>
						selectRecipeTeam(
							items,
							teamRecipeOf(recipe),
							detailMapsSnapshot,
							{
								awakeDetailMaps: awakeDetailMapsSnapshot,
								mealCount: 3,
								awakeHours,
								asleepHours,
							},
						);
					const topRecipe = topRecipes[0]!;
					const topTeam = lightTeamOf(topRecipe);
					const chanceTarget = resolveChanceTeam(
						chanceTeams[topRecipe.name],
						items,
					).targetActivations;
					const topMainResult = calculateBoxRecipeResult({
						items,
						recipe: teamRecipeOf(topRecipe),
						parameter,
						helpParameter,
						mealCount: 3,
						detailMaps: detailMapsSnapshot,
						awakeDetailMaps: awakeDetailMapsSnapshot,
						team: topTeam,
					});
					const selection = selectRecipeCrews({
						candidates: crewCandidates,
						team: topTeam,
						recipe: topRecipe,
						teamRecipe: teamRecipeOf(topRecipe),
						finalEnergy: getRecipeFinalEnergy(topRecipe, parameter),
						mealCount: 3,
						helpParameter,
						mainResult: topMainResult,
						potCapacity,
						isGoodCampTicketSet: helpSettings.isGoodCampTicketSet,
						chanceTargetActivations: chanceTarget,
						nightCrew: nightCrewItems,
						dishParameter: parameter,
						vigorDataCache,
					});
					const crews = {
						pot: selection.potCrew,
						chance: selection.chanceCrew,
						chanceTarget,
						vigor: selection.vigorCrew,
						filler: selection.fillerCrew,
					};
					const initials: DayPlanComposition[] = [
						{
							recipes: [topRecipe, topRecipe, topRecipe],
							mains: [topTeam, topTeam, topTeam],
							...crews,
						},
					];
					if (topRecipes.length >= 3) {
						initials.push({
							recipes: [
								topRecipes[0]!,
								topRecipes[1]!,
								topRecipes[2]!,
							],
							mains: [
								lightTeamOf(topRecipes[0]!),
								lightTeamOf(topRecipes[1]!),
								lightTeamOf(topRecipes[2]!),
							],
							...crews,
						});
					}
					const result = await searchDayPlanAuto({
						context: {
							items,
							categoryRecipes: group.recipes,
							teamRecipeOf,
							parameter,
							helpParameter,
							potCapacity,
							isGoodCampTicketSet:
								helpSettings.isGoodCampTicketSet,
							nightCrew: nightCrewItems.slice(),
							options: { workDaysCap: workDaysCapSnapshot },
							detailMaps: detailMapsSnapshot,
							awakeDetailMaps: awakeDetailMapsSnapshot,
							vigorDataCache,
							crewCandidates,
						},
						initials,
						budget: DAY_PLAN_VARIANTS[variant].budget,
						annealing: DAY_PLAN_VARIANTS[variant].annealing,
						onProgress: (progress) => {
							setDayPlanByCategory((prev) =>
								prev[category]?.[variant]?.status === "running"
									? {
											...prev,
											[category]: {
												...prev[category],
												[variant]: {
													status: "running",
													progress,
												},
											},
										}
									: prev,
							);
						},
						shouldCancel: () => token.cancelled,
					});
					setDayPlanState(category, variant, {
						status: result.cancelled ? "cancelled" : "done",
						result,
					});
				} catch {
					setDayPlanState(category, variant, { status: "error" });
				} finally {
					if (dayPlanCancelRef.current[tokenKey] === token) {
						delete dayPlanCancelRef.current[tokenKey];
					}
				}
			})();
		},
		[
			checkedBoxItems,
			boxDetailMaps,
			awakeBoxDetailMaps,
			ingredientEnabled,
			helpParameter,
			parameter,
			potCapacity,
			helpSettings.isGoodCampTicketSet,
			nightCrewItems,
			heavyAutoOptions.workDaysCap,
			chanceTeams,
			setDayPlanState,
		],
	);

	// レシピの絞り込み（カテゴリ／食材／チェック）。フィルター条件は
	// 保存しない（セッション内だけ）。rowsByGroup の計算対象を決める
	// ため、rowsByGroup より前に置く。
	const [recipeCategoryFilter, setRecipeCategoryFilter] =
		React.useState<PokedayRecipeCategory | "all">("all");
	const [recipeIngredientFilter, setRecipeIngredientFilter] =
		React.useState<IngredientName | "all">("all");
	// レシピのチェック（お気に入り）。プロファイルとは独立した全体設定で、
	// localStorage に保存する（フィルター条件と違い、再訪しても残る）。
	// 保存が無ければカテゴリごとの上位3品が初期チェックになる
	// （recipeChecks.ts 参照）。
	const [checkedRecipes, setCheckedRecipes] =
		React.useState<ReadonlySet<string>>(() => loadCheckedRecipes());
	const handleToggleRecipeCheck = React.useCallback((recipeName: string) => {
		setCheckedRecipes((prev) => {
			const next = toggleCheckedRecipe(prev, recipeName);
			saveCheckedRecipes(next);
			return next;
		});
	}, []);
	// 各隊セクションの折り畳み状態。隊の種類ごとの全体設定で、
	// 全レシピで共通に効く（sectionCollapse.ts 参照）。
	const [sectionCollapsed, setSectionCollapsed] =
		React.useState<SectionCollapsedState>(() => loadSectionCollapsed());
	const handleToggleSection = React.useCallback((key: CrewSectionKey) => {
		setSectionCollapsed((prev) => {
			const next = toggleSectionCollapsed(prev, key);
			saveSectionCollapsed(next);
			return next;
		});
	}, []);
	// ふだん作るのはチェックした数品だけなので、初期表示は
	// 「チェックしたものだけ」を ON にする。
	const [recipeCheckedOnly, setRecipeCheckedOnly] = React.useState(true);

	const rowsByGroup = React.useMemo(() => {
		return pokedayRecipeGroups.map((group) => {
			// 表示対象のレシピだけを計算する（フィルターで隠れるレシピの
			// 重いチーム計算は行わない）。絞り込み条件は
			// visibleRowsByGroup と揃えること。
			if (
				recipeCategoryFilter !== "all" &&
				group.category !== recipeCategoryFilter
			) {
				return { group, rows: [] as RecipeRow[] };
			}
			const rows: RecipeRow[] = group.recipes
				.filter(
					(recipe) =>
						(recipeIngredientFilter === "all" ||
							recipe.ingredients.some(
								(ingredient) => ingredient.name === recipeIngredientFilter,
							)) &&
						(!recipeCheckedOnly || checkedRecipes.has(recipe.name)),
				)
				.map((recipe) => {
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
				// boxResult の計算に使ったレシピ（元気維持の枠組みも
				// 同じ土台で計算するため控える）。
				let teamRecipe = enabledRecipe;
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
						exceedsDayLimit: false,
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
						potExpansionCredit: 0,
						mainTeamChanceSources: [],
					};
				} else {
					const snapshotRecipe = {
						...recipe,
						ingredients: recipe.ingredients.filter((ingredient) =>
							snapshot.ingredients.includes(ingredient.name),
						),
					};
					teamRecipe = snapshotRecipe;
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
				// 鍋要員（参考値）：鍋容量はレシピ本来の食材合計で判定する
				// （持ち越しの食材も鍋には入るため、ON/OFF は見ない）。
				// 効率・稼働日数には一切入れない。計算自体は元気維持と
				// セットで、下の calculateSupportCrews で行う（連隊の
				// おてぼと鍋隊⇔回復隊の相互クレジットがあるため）。
				const potCrewItems = resolvePotTeam(
					potTeams[recipe.name],
					checkedBoxItems,
				);
				// 料理チャンス要員（参考値）：常に3食の枠組みで計算する。
				// 計算自体は鍋隊の結果（マジカルフレイムのチャンス
				// 発生源）が必要なため、calculateSupportCrews の中で
				// 行う。
				const chanceTeam = resolveChanceTeam(
					chanceTeams[recipe.name],
					checkedBoxItems,
				);
				// 元気維持（参考値）：現在の本隊について、元気の前提が
				// 違う2シナリオの上限なしLP日数と、維持に必要な
				// 回復要員の時間を切り出す。見出しの数字には入れない。
				// シナリオ計算はメンバー単位でキャッシュし、
				// おてつだい条件が変わったら破棄する。
				if (vigorDataCacheRef.current.parameter !== helpParameter) {
					vigorDataCacheRef.current = {
						parameter: helpParameter,
						cache: new Map(),
					};
				}
				if (
					crewMemberDataCacheRef.current.parameter !== helpParameter
				) {
					crewMemberDataCacheRef.current = {
						parameter: helpParameter,
						cache: new Map(),
					};
				}
				const vigorCrewItems = resolveVigorTeam(
					vigorTeams[recipe.name],
					checkedBoxItems,
				);
				// 鍋枠と元気維持枠はセットで計算する：鍋隊にいる
				// マイナス等の元気回復の副成分は元気維持枠の回復
				// ソースに、回復隊にいるマイナス等の鍋拡張分は
				// 鍋枠のクレジットになる（相互クレジット。
				// 解き方は一方向方式：クレジットなしの T で量を
				// 確定し、1回だけ解き直す）。
				// すきま隊の編成は必要回復量の顔ぶれにも入るため、
				// 連隊の計算より先に解決する。
				const fillerSetting = fillerTeams[recipe.name];
				const fillerCrew = resolveFillerCrew(
					fillerSetting,
					checkedBoxItems,
				);
				// 鍋・チャンス・回復の3隊は「連隊」（最大5枠）として
				// まとめて計算する：おてつだいボーナスは連隊全体の
				// 所持者の在籍時間の重なりで決まり、鍋隊⇔回復隊の
				// 相互クレジットと、他隊のあまり食材によるマイナス
				// 稼働クレジット、必要回復量の顔ぶれ（全隊分）も
				// この中で確定する（自動編成の評価と同じ渡し方）。
				// 本隊の鍋拡張クレジットとチャンス発生源、夜間隊の
				// チャンス発生源・あまり食材・顔ぶれもここで渡す。
				const supportResult = calculateSupportCrews({
					pot: {
						recipe,
						mealCount,
						baseCapacity: potCapacity,
						isGoodCampTicketSet:
							helpSettings.isGoodCampTicketSet,
						crew: potCrewItems,
						helpParameter,
						// 本隊の鍋拡張クレジット：本隊が稼働中に発動する
						// 鍋拡張ぶんを必要量から先に差し引く。
						mainTeamCredit: boxResult.potExpansionCredit,
					},
					chance: {
						finalEnergy,
						crew: chanceTeam.members,
						targetActivations: chanceTeam.targetActivations,
						helpParameter,
						mainTeamChance: boxResult.mainTeamChanceSources,
						nightTeamChance: nightChanceSources,
					},
					vigor: {
						team: boxResult.team,
						recipe: teamRecipe,
						mealCount,
						finalEnergy,
						helpParameter,
						crew: vigorCrewItems,
						dataCache: vigorDataCacheRef.current.cache,
					},
					extraSurplusMembers: nightResult.members,
					extraFaceWorkDays: nightResult.members.map((member) => ({
						item: member.item,
						days: member.hours / 24,
					})),
					fillerFace: {
						crew: fillerCrew,
						extraUsedDays: nightResult.totalDays,
						dishParameter: parameter,
					},
					mainWorkHours: boxResult.team.map((item, index) => ({
						item,
						hours: boxResult.hoursByPokemon[index] ?? 0,
					})),
					memberDataCache: crewMemberDataCacheRef.current.cache,
				});
				const { potResult, chanceResult, vigorResult } = supportResult;
				const potUsedDays =
					potResult.members.reduce(
						(sum, member) => sum + member.hours,
						0,
					) / 24;
				const chanceUsedDays = chanceResult.totalCrewHours / 24;
				// すきま隊（参考値）：シナリオごとに「使った日数の
				// 合計」を出し、5人日から引いた残りを余り時間と
				// する。本隊の日数が出ないシナリオでは余りも
				// 定義できない。すきま隊セクションの表示には主表
				// （95維持）の結果を使う。
				const fillerForScenario = (
					main: VigorScenarioMain,
					crew: VigorCrewMemberResult[],
				) => {
					const usedDays =
						main.totalDays === null
							? null
							: main.totalDays +
								potUsedDays +
								chanceUsedDays +
								nightResult.totalDays +
								crew.reduce(
									(sum, member) => sum + member.hours,
									0,
								) /
									24;
					return calculateFillerCrewResult({
						remainingDays:
							usedDays === null
								? null
								: Math.max(0, 5 - usedDays),
						crew: fillerCrew,
						helpParameter,
						dishParameter: parameter,
						// 期待所持者数：残りの枠が本隊＋連隊の
						// メンバーで埋まっている前提（シナリオの
						// 本隊・回復隊の稼働で母集団を作る）。
						memberDataCache:
							crewMemberDataCacheRef.current.cache,
						helpingBonusExpectedCount:
							fillerHelpingBonusExpectedCount({
								fillerItems: fillerCrew.map(
									(entry) => entry.item,
								),
								pool: [
									...boxResult.team.map((item, index) => ({
										item,
										hours:
											(main.workDaysByPokemon[index] ??
												0) * 24,
									})),
									...potResult.members,
									...chanceResult.members,
									...crew,
								],
							}),
					});
				};
				const filler95 = fillerForScenario(
					vigorResult.maintain95.main,
					vigorResult.maintain95.crew,
				);
				const filler61 = fillerForScenario(
					vigorResult.maintain61.main,
					vigorResult.maintain61.crew,
				);
				const fillerNoRecovery = fillerForScenario(
					vigorResult.noCrewMain,
					[],
				);
				// すきま隊の表示用：きのみバースト系所持者のスキル
				// エナジーを、その日の編成平均（合計表の主表＝
				// 95維持と同じ日の割り当て時間）で評価し直す。
				// 合計表には未調整の filler95 を渡し、合計表側で
				// シナリオごとに評価し直す（二重に掛けない）。
				const fillerResult = adjustFillerCrewBerryBurst({
					filler: filler95,
					pool: [
						...boxResult.team.map((item, index) => ({
							item,
							hours:
								(vigorResult.maintain95.main
									.workDaysByPokemon[index] ?? 0) * 24,
						})),
						...potResult.members.map((member) => ({
							item: member.item,
							hours: member.hours,
						})),
						...chanceResult.members.map((member) => ({
							item: member.item,
							hours: member.hours,
						})),
						...vigorResult.maintain95.crew.map((member) => ({
							item: member.item,
							hours: member.hours,
						})),
						...nightResult.members.map((member) => ({
							item: member.item,
							hours: member.hours,
						})),
						...filler95.members.map((member) => ({
							item: member.item,
							hours: member.hours,
						})),
					],
					helpParameter,
				});
				if (
					nightRecipientYieldCacheRef.current.parameter !== helpParameter
				) {
					nightRecipientYieldCacheRef.current = {
						parameter: helpParameter,
						cache: new Map(),
					};
				}
				// 合計表（参考値）：ポケモン × 項目の表を
				// シナリオ別に作る。見出しの数字には一切入れない。
				const tables = calculateCombinedTables({
					team: boxResult.team,
					finalEnergy,
					mealCount,
					recipeIngredients: teamRecipe.ingredients,
					greatSuccessExpectedEnergy,
					helpParameter,
					dishParameter: parameter,
					vigor: vigorResult,
					pot: potResult,
					chance: chanceResult,
					night: nightResult,
					nightRecipientYieldCache:
						nightRecipientYieldCacheRef.current.cache,
					fillers: {
						maintain95: filler95,
						maintain61: filler61,
						noRecovery: fillerNoRecovery,
					},
				});
				return {
					recipe,
					finalEnergy,
					greatSuccessExpectedEnergy,
					baselineTotalDays,
					energyPerDay,
					boxTotalDays: boxResult.totalDays,
					boxEnergyPerDay: boxResult.energyPerDay,
					boxExceedsDayLimit: boxResult.exceedsDayLimit,
					boxHelpBonusCount: boxResult.helpBonusCount,
					boxDiffPercent,
					boxTeam: boxResult.team.map((item, index) => ({
						name: boxItemLabel(item),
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
					potSlots: Array.from(
						{ length: POT_TEAM_SIZE },
						(_, index) => potCrewItems[index]?.serialize() ?? null,
					),
					pot: {
						required: potResult.required,
						perMealTotal: potResult.perMealTotal,
						effectiveCapacity: potResult.effectiveCapacity,
						dayRequirement: potResult.dayRequirement,
						mainTeamCredit: potResult.mainTeamCredit,
						vigorCrewCredit: potResult.vigorCrewCredit,
						vigorCrewCreditMembers:
							potResult.vigorCrewCreditMembers.map((member) => ({
								name: boxItemLabel(member.item),
								idForm: member.item.iv.idForm,
								level: member.item.iv.level,
								amountPerActivation: member.amountPerActivation,
								activations: member.activations,
								amount: member.amount,
							})),
						crewRequirement: potResult.crewRequirement,
						requiredActivations: potResult.requiredActivations,
						feasible: potResult.feasible,
						hours: potResult.hours,
						totalCrewHours: potResult.totalCrewHours,
						totalActivations: potResult.totalActivations,
						remainingShortfall: potResult.remainingShortfall,
						totalReferenceEnergy: potResult.totalReferenceEnergy,
						members: potResult.members.map((member) => ({
							name: boxItemLabel(member.item),
							idForm: member.item.iv.idForm,
							level: member.item.iv.level,
							amountPerActivation: member.amountPerActivation,
							hours: member.hours,
							referenceEnergy: member.referenceEnergy,
						})),
					},
					// 回復要員は1枠。旧仕様で保存された2枠目は
					// 対象外表示のためだけに残す（計算には入らない）。
					vigorSlots: [
						vigorCrewItems[0]?.serialize() ?? null,
						...Array.from(
							{ length: VIGOR_STORED_SLOT_COUNT - VIGOR_TEAM_SIZE },
							(_, index) => {
								const stored =
									vigorTeams[recipe.name]?.[
										VIGOR_TEAM_SIZE + index
									] ?? null;
								return stored !== null &&
									checkedBoxItems.some(
										(item) => item.serialize() === stored,
									)
									? stored
									: null;
							},
						),
					].filter(
						(slot, index) => index < VIGOR_TEAM_SIZE || slot !== null,
					),
					vigor: {
						hasTeam: vigorResult.hasTeam,
						memberRecoveryOutput: vigorResult.memberRecoveryOutput,
						memberRecoveryMembers: vigorResult.members
							.filter((member) => member.recoveryOutput > 0)
							.map((member) => ({
								name: boxItemLabel(member.item),
								idForm: member.item.iv.idForm,
								level: member.item.iv.level,
								recoveryOutput: member.recoveryOutput,
							})),
						selfRecoveryTotal: vigorResult.members.reduce(
							(sum, member) => sum + member.selfRecovery,
							0,
						),
						selfRecoveryMembers: vigorResult.members
							.filter((member) => member.selfRecovery > 0)
							.map((member) => ({
								name: boxItemLabel(member.item),
								idForm: member.item.iv.idForm,
								level: member.item.iv.level,
								selfRecovery: member.selfRecovery,
							})),
						potCrewRecoveryCredit: vigorResult.potCrewRecoveryCredit,
						potCrewRecoveryMembers:
							vigorResult.potCrewRecoveryMembers.map((member) => ({
								name: boxItemLabel(member.item),
								idForm: member.item.iv.idForm,
								level: member.item.iv.level,
								pointsPerActivation: member.pointsPerActivation,
								activations: member.activations,
								points: member.points,
							})),
						floors: [vigorResult.maintain95, vigorResult.maintain61].map(
							(floorResult) => ({
								floor: floorResult.floor,
								requiredRecovery: floorResult.requiredRecovery,
								faceFreeAllowance: floorResult.faceFreeAllowance,
								faceCount: floorResult.faceCount,
								memberRecoveryOutput:
									floorResult.memberRecoveryOutput,
								selfRecoveryTotal: floorResult.selfRecoveryTotal,
								remainder: floorResult.remainder,
								crewFeasible: floorResult.crewFeasible,
								crewHours: floorResult.crewHours,
								crewDays: floorResult.crewDays,
								crewRemainingPoints: floorResult.crewRemainingPoints,
								totalReferenceEnergy:
									floorResult.crewTotalReferenceEnergy,
								members: floorResult.crew.map((member) => ({
									name: boxItemLabel(member.item),
									idForm: member.item.iv.idForm,
									level: member.item.iv.level,
									pointsPerActivation: member.pointsPerActivation,
									hours: member.hours,
									referenceEnergy: member.referenceEnergy,
								})),
							}),
						),
						scenarioDays: {
							maintain95: vigorResult.maintain95.main.totalDays,
							maintain61: vigorResult.maintain61.main.totalDays,
							noRecovery: vigorResult.noCrewMain.totalDays,
						},
					},
					chanceSlots: Array.from(
						{ length: CHANCE_TEAM_SIZE },
						(_, index) => chanceTeam.members[index]?.serialize() ?? null,
					),
					chanceTarget: chanceTeam.targetActivations,
					chance: {
						targetReached: chanceResult.targetReached,
						hours: chanceResult.hours,
						totalCrewHours: chanceResult.totalCrewHours,
						totalActivations: chanceResult.totalActivations,
						carryoverBonus: chanceResult.carryoverBonus,
						incrementalGain: chanceResult.incrementalGain,
						gainPerWorkDay: chanceResult.gainPerWorkDay,
						totalReferenceEnergy: chanceResult.totalReferenceEnergy,
						members: chanceResult.members.map((member) => ({
							name: boxItemLabel(member.item),
							idForm: member.item.iv.idForm,
							level: member.item.iv.level,
							chancePerActivation: member.chancePerActivation,
							hours: member.hours,
							referenceEnergy: member.referenceEnergy,
						})),
						mainChanceGain: chanceResult.mainChanceGain,
						mainTeamActivations: chanceResult.mainTeamActivations,
						mainTeamAccrual: chanceResult.mainTeamAccrual,
						mainTeamAccrualAtMeals: chanceResult.mainTeamAccrualAtMeals,
						mainTeamMembers: chanceResult.mainTeamMembers.map(
							(member) => ({
								name: boxItemLabel(member.item),
								idForm: member.item.iv.idForm,
								level: member.item.iv.level,
								chancePerActivation: member.chancePerActivation,
								hours: member.hours,
								activations: member.activations,
							}),
						),
						potChanceGain: chanceResult.potChanceGain,
						potTeamActivations: chanceResult.potTeamActivations,
						potTeamAccrual: chanceResult.potTeamAccrual,
						potTeamAccrualAtMeals: chanceResult.potTeamAccrualAtMeals,
						potTeamMembers: chanceResult.potTeamMembers.map(
							(member) => ({
								name: boxItemLabel(member.item),
								idForm: member.item.iv.idForm,
								level: member.item.iv.level,
								chancePerActivation: member.chancePerActivation,
								hours: member.hours,
								activations: member.activations,
							}),
						),
						nightChanceGain: chanceResult.nightChanceGain,
						nightTeamActivations: chanceResult.nightTeamActivations,
						nightTeamAccrual: chanceResult.nightTeamAccrual,
						nightTeamAccrualAtMeals:
							chanceResult.nightTeamAccrualAtMeals,
						nightTeamMembers: chanceResult.nightTeamMembers.map(
							(member) => ({
								name: boxItemLabel(member.item),
								idForm: member.item.iv.idForm,
								level: member.item.iv.level,
								chancePerActivation: member.chancePerActivation,
								hours: member.hours,
								activations: member.activations,
							}),
						),
					},
					// 合計表（参考値）：ポケモン × 項目の表
					// （シナリオ別）。見出しの数字には一切入れない。
					tables,
					// 枠の位置は保存どおりに保つ。前の枠が空き・未解決でも
					// 後ろの枠のポケモンとモードを前に詰めない。
					fillerSlots: Array.from(
						{ length: FILLER_TEAM_SIZE },
						(_, index) =>
							fillerCrew.find((member) => member.slotIndex === index)
								?.item.serialize() ?? null,
					),
					fillerModeSelections: Array.from(
						{ length: FILLER_TEAM_SIZE },
						(_, index) =>
							fillerSetting?.modes[index] ??
							DEFAULT_FILLER_MODE_SELECTION,
					),
					filler: {
						remainingDays: fillerResult.remainingDays,
						totalDays: fillerResult.totalDays,
						totalReferenceEnergy: fillerResult.totalReferenceEnergy,
						totalIngredientEnergy: fillerResult.totalIngredientEnergy,
						members: fillerResult.members.map((member) => ({
							name: boxItemLabel(member.item),
							idForm: member.item.iv.idForm,
							level: member.item.iv.level,
							slotIndex: member.slotIndex,
							modeSelection: member.modeSelection,
							mode: member.mode,
							energyPerHour: member.energyPerHour,
							hours: member.hours,
							referenceEnergy: member.referenceEnergy,
						})),
					},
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
		potTeams,
		chanceTeams,
		vigorTeams,
		fillerTeams,
		nightResult,
		nightChanceSources,
		potCapacity,
		helpSettings.isGoodCampTicketSet,
		recipeCategoryFilter,
		recipeIngredientFilter,
		recipeCheckedOnly,
		checkedRecipes,
	]);

	// 表示用の絞り込み。rowsByGroup の時点で計算対象が同じ条件で
	// 絞られているため、ここでは実質そのまま通る（条件の二重管理を
	// 避けるため、条件を変えるときは両方を揃えること）。
	const visibleRowsByGroup = React.useMemo(() => {
		return rowsByGroup
			.filter(
				({ group }) =>
					recipeCategoryFilter === "all" ||
					group.category === recipeCategoryFilter,
			)
			.map(({ group, rows }) => ({
				group,
				rows: rows.filter(
					(row) =>
						(recipeIngredientFilter === "all" ||
							row.recipe.ingredients.some(
								(ingredient) => ingredient.name === recipeIngredientFilter,
							)) &&
						(!recipeCheckedOnly || checkedRecipes.has(row.recipe.name)),
				),
			}))
			.filter(({ rows }) => rows.length > 0);
	}, [
		rowsByGroup,
		recipeCategoryFilter,
		recipeIngredientFilter,
		recipeCheckedOnly,
		checkedRecipes,
	]);
	const visibleRecipeCount = visibleRowsByGroup.reduce(
		(sum, { rows }) => sum + rows.length,
		0,
	);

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
	// 並び順はボックスの現在の並べ替え設定と一致させる。
	const pickerBoxItems = React.useMemo(
		() => [
			...new Map(
				sortBoxEntries(
					boxEntries.filter((entry) => entry.enabled),
					boxSortConfig,
					pokemonLabel,
				).map((entry) => [entry.item.serialize(), entry.item]),
			).values(),
		],
		[boxEntries, boxSortConfig],
	);

	// 鍋要員の選択肢。鍋拡張スキル持ちだけに絞る（重複は1つにまとめる）。
	const potPickerItems = React.useMemo(
		() => pickerBoxItems.filter((item) => isPotCrewCandidate(item)),
		[pickerBoxItems],
	);

	// 料理チャンス要員の選択肢。チャンス系スキル持ちだけに絞る。
	const chancePickerItems = React.useMemo(
		() => pickerBoxItems.filter((item) => isChanceCrewCandidate(item)),
		[pickerBoxItems],
	);

	// 回復要員の選択肢。他者を回復できるスキル持ちだけに絞る。
	const vigorPickerItems = React.useMemo(
		() => pickerBoxItems.filter((item) => isVigorCrewCandidate(item)),
		[pickerBoxItems],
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

	// 鍋要員の枠を変更する。全枠「なし」にした場合はキーを消す。
	const handlePotSlotChange = React.useCallback(
		(
			recipeName: string,
			slotIndex: number,
			value: string,
			currentSlots: (string | null)[],
		) => {
			setPotTeams((prev) => {
				const nextSlots = Array.from(
					{ length: POT_TEAM_SIZE },
					(_, index) => currentSlots[index] ?? null,
				);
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

	// 回復要員の枠を変更する。全枠「なし」にした場合はキーを消す。
	const handleVigorSlotChange = React.useCallback(
		(
			recipeName: string,
			slotIndex: number,
			value: string,
			currentSlots: (string | null)[],
		) => {
			setVigorTeams((prev) => {
				// 旧仕様の2枠目（対象外）も含め、保存済みの枠を
				// 土台にする（表示に出ていない枠を消さないため）。
				const baseSlots = prev[recipeName] ?? currentSlots;
				const nextSlots = Array.from(
					{ length: VIGOR_STORED_SLOT_COUNT },
					(_, index) => baseSlots[index] ?? null,
				);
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

	// 夜間編成の枠を変更する（全レシピ共通の固定枠）。
	const handleNightSlotChange = React.useCallback(
		(slotIndex: number, value: string) => {
			setNightTeam((prev) => {
				const next = Array.from(
					{ length: NIGHT_TEAM_SIZE },
					(_, index) => prev[index] ?? null,
				);
				next[slotIndex] = value === "" ? null : value;
				return next;
			});
		},
		[],
	);

	// すきま隊の枠を変更する。その枠のモード選択は保持し、
	// 全枠「なし」で全枠自動の場合だけキーを消す（保存側の
	// loadFillerTeams と同じ規則）。
	const handleFillerSlotChange = React.useCallback(
		(
			recipeName: string,
			slotIndex: number,
			value: string,
			currentSlots: (string | null)[],
			currentModes: FillerCrewModeSelection[],
		) => {
			setFillerTeams((prev) => {
				const nextSlots = Array.from(
					{ length: FILLER_TEAM_SIZE },
					(_, index) => currentSlots[index] ?? null,
				);
				nextSlots[slotIndex] = value === "" ? null : value;
				const modes = Array.from(
					{ length: FILLER_TEAM_SIZE },
					(_, index) =>
						currentModes[index] ?? DEFAULT_FILLER_MODE_SELECTION,
				);
				const next = { ...prev };
				if (
					nextSlots.every((slot) => slot === null) &&
					modes.every(
						(mode) => mode === DEFAULT_FILLER_MODE_SELECTION,
					)
				) {
					delete next[recipeName];
				} else {
					next[recipeName] = { slots: nextSlots, modes };
				}
				return next;
			});
		},
		[],
	);

	// すきま隊の枠ごとのモード選択を変更する。枠は保持し、
	// 全枠「なし」で全枠自動に戻した場合はキーを消す。
	const handleFillerModeChange = React.useCallback(
		(
			recipeName: string,
			slotIndex: number,
			modeSelection: FillerCrewModeSelection,
			currentSlots: (string | null)[],
			currentModes: FillerCrewModeSelection[],
		) => {
			setFillerTeams((prev) => {
				const slots = Array.from(
					{ length: FILLER_TEAM_SIZE },
					(_, index) => currentSlots[index] ?? null,
				);
				const modes = Array.from(
					{ length: FILLER_TEAM_SIZE },
					(_, index) =>
						currentModes[index] ?? DEFAULT_FILLER_MODE_SELECTION,
				);
				modes[slotIndex] = modeSelection;
				const next = { ...prev };
				if (
					slots.every((slot) => slot === null) &&
					modes.every(
						(mode) => mode === DEFAULT_FILLER_MODE_SELECTION,
					)
				) {
					delete next[recipeName];
				} else {
					next[recipeName] = { slots, modes };
				}
				return next;
			});
		},
		[],
	);

	// 料理チャンス要員の枠を変更する。全枠「なし」で目標も既定値の
	// 場合はキーを消す（保存側の loadChanceTeams と同じ規則）。
	const handleChanceSlotChange = React.useCallback(
		(
			recipeName: string,
			slotIndex: number,
			value: string,
			currentSlots: (string | null)[],
			currentTarget: number,
		) => {
			setChanceTeams((prev) => {
				const nextSlots = Array.from(
					{ length: CHANCE_TEAM_SIZE },
					(_, index) => currentSlots[index] ?? null,
				);
				nextSlots[slotIndex] = value === "" ? null : value;
				const next = { ...prev };
				if (
					nextSlots.every((slot) => slot === null) &&
					currentTarget === DEFAULT_CHANCE_TARGET_ACTIVATIONS
				) {
					delete next[recipeName];
				} else {
					next[recipeName] = {
						slots: nextSlots,
						targetActivations: currentTarget,
					};
				}
				return next;
			});
		},
		[],
	);

	// 料理チャンス要員の目標発動回数を変更する（1〜30に丸める）。
	const handleChanceTargetChange = React.useCallback(
		(
			recipeName: string,
			target: number,
			currentSlots: (string | null)[],
		) => {
			const clamped = Math.max(
				1,
				Math.min(
					30,
					Number.isFinite(target)
						? Math.floor(target)
						: DEFAULT_CHANCE_TARGET_ACTIVATIONS,
				),
			);
			setChanceTeams((prev) => {
				const next = { ...prev };
				if (
					currentSlots.every((slot) => slot === null) &&
					clamped === DEFAULT_CHANCE_TARGET_ACTIVATIONS
				) {
					delete next[recipeName];
				} else {
					next[recipeName] = {
						slots: currentSlots,
						targetActivations: clamped,
					};
				}
				return next;
			});
		},
		[],
	);

	return (
		<>
			<AppBar position="sticky">
				<Toolbar variant="dense" sx={{ minHeight: 48 }}>
					<Typography variant="h6" component="div" sx={{ fontWeight: 700 }}>
						食材シミュ (Pokeday)
					</Typography>
					<Box sx={{ flexGrow: 1 }} />
					<Tooltip
						title={colorMode === "dark" ? "ライトモード" : "ダークモード"}
					>
						<IconButton
							aria-label={
								colorMode === "dark"
									? "ライトモードに切り替え"
									: "ダークモードに切り替え"
							}
							color="inherit"
							onClick={onToggleColorMode}
						>
							{colorMode === "dark" ? (
								<LightModeIcon />
							) : (
								<DarkModeIcon />
							)}
						</IconButton>
					</Tooltip>
					<Tooltip title="再読み込み">
						<IconButton
							aria-label="再読み込み"
							color="inherit"
							onClick={() => void handleReloadClick()}
						>
							<Badge
								color="error"
								variant="dot"
								invisible={!updateAvailable}
							>
								<RefreshIcon />
							</Badge>
						</IconButton>
					</Tooltip>
					<Tooltip title="計算方法">
						<IconButton
							aria-label="計算方法"
							color="inherit"
							onClick={() => setGuideOpen(true)}
						>
							<MenuBookIcon />
						</IconButton>
					</Tooltip>
				</Toolbar>
			</AppBar>
			<CalculationGuideDialog
				open={guideOpen}
				onClose={() => setGuideOpen(false)}
			/>
			{/* 編成ピッカーから開くボックス編集。フォームは BoxView の
				行内編集と共用の EditEntryForm をそのまま使う。 */}
			<Dialog
				open={editingBoxEntry !== undefined}
				onClose={handleCloseBoxItemEdit}
				fullWidth
				maxWidth="md"
			>
				<DialogTitle>ポケモンを編集</DialogTitle>
				<DialogContent>
					{editingBoxEntry !== undefined && (
						<EditEntryForm
							key={editingBoxEntry.item.id}
							entry={editingBoxEntry}
							onChange={handlePickerEditChange}
							onClose={handleCloseBoxItemEdit}
						/>
					)}
				</DialogContent>
			</Dialog>
			<Snackbar
				open={latestSnackOpen}
				autoHideDuration={3000}
				onClose={() => setLatestSnackOpen(false)}
				message="最新版です"
				anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
			/>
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
					<FormControl size="small" sx={{ minWidth: 200 }}>
						<InputLabel id="field-select-label">フィールド</InputLabel>
						<Select
							labelId="field-select-label"
							label="フィールド"
							value={fieldSettings.fieldIndex}
							onChange={(e) =>
								updateFieldSettings({
									fieldIndex: Number(e.target.value),
								})
							}
						>
							<MenuItem value={noFavoriteFieldIndex}>指定なし</MenuItem>
							{fieldsData.map((field) => (
								<MenuItem key={field.index} value={field.index}>
									{fieldLabel(field.index)}
								</MenuItem>
							))}
						</Select>
					</FormControl>
					<NumericTextField
						label="フィールドボーナス (%)"
						value={fieldBonus}
						min={0}
						onChange={(v) =>
							updateFieldSettings({
								fieldBonusByField: {
									...fieldSettings.fieldBonusByField,
									[String(fieldSettings.fieldIndex)]: v,
								},
							})
						}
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
					<NumericTextField
						label="鍋容量"
						value={potCapacity}
						min={1}
						max={999}
						onChange={(v) => setPotCapacity(v)}
					/>
				</Box>
				{fieldSettings.fieldIndex >= 0 && (
					<Box
						sx={{
							display: "flex",
							flexDirection: { xs: "column", sm: "row" },
							flexWrap: "wrap",
							gap: 2,
							alignItems: { sm: "center" },
							mt: 2,
						}}
					>
						{fixedFavoriteBerries !== null ? (
							<Typography variant="body2" color="text.secondary">
								好きなきのみ：
								{fixedFavoriteBerries
									.map((type) => pokemonTypeLabel(type))
									.join("・")}
								（フィールドで固定）
							</Typography>
						) : (
							fieldSettings.favoriteTypes.map((type, i) => {
								const label = isExpertFieldSelected
									? `好きなきのみ（${["メイン", "サブ1", "サブ2"][i]}）`
									: `好きなきのみ${i + 1}`;
								const labelId = `favorite-berry-select-label-${i}`;
								return (
									<FormControl
										key={label}
										size="small"
										sx={{ minWidth: 170 }}
									>
										<InputLabel id={labelId}>{label}</InputLabel>
										<Select
											labelId={labelId}
											label={label}
											value={type}
											onChange={(e) => {
												const next = [
													...fieldSettings.favoriteTypes,
												] as [
													PokemonType,
													PokemonType,
													PokemonType,
												];
												next[i] = e.target
													.value as PokemonType;
												updateFieldSettings({
													favoriteTypes: next,
												});
											}}
										>
											{favoriteTypeCandidates.map(
												(candidate) => (
													<MenuItem
														key={candidate}
														value={candidate}
													>
														{pokemonTypeLabel(candidate)}
													</MenuItem>
												),
											)}
										</Select>
									</FormControl>
								);
							})
						)}
						{isExpertFieldSelected && (
							<FormControl size="small" sx={{ minWidth: 200 }}>
								<InputLabel id="expert-effect-select-label">
									EXフィールドの効果
								</InputLabel>
								<Select
									labelId="expert-effect-select-label"
									label="EXフィールドの効果"
									value={fieldSettings.expertEffect}
									onChange={(e) =>
										updateFieldSettings({
											expertEffect: e.target
												.value as PokedayFieldSettings["expertEffect"],
										})
									}
								>
									<MenuItem value="berry">
										きのみエナジー2.4倍
									</MenuItem>
									<MenuItem value="ing">食材+1</MenuItem>
									<MenuItem value="skill">スキル1.25倍</MenuItem>
								</Select>
							</FormControl>
						)}
					</Box>
				)}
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
				<NightTeamPicker
					slots={nightTeam}
					pickerBoxItems={pickerBoxItems}
					onSlotChange={handleNightSlotChange}
					onEditBoxItem={handleOpenBoxItemEdit}
				/>
			</Paper>

			<ProfileSwitcher
				profiles={profilesState.profiles}
				activeId={profilesState.activeId}
				onSwitch={handleSwitchProfile}
				onAdd={handleAddProfile}
				onDuplicate={handleDuplicateProfile}
				onRename={handleRenameProfile}
				onDelete={handleDeleteProfile}
			/>

			<BoxView
				entries={boxEntries}
				onChange={handleBoxChange}
				dailySupplyMaps={boxDetailMaps}
				sortConfig={boxSortConfig}
				onSortConfigChange={setBoxSortConfig}
				profileName={
					profilesState.profiles.find(
						(profile) => profile.id === profilesState.activeId,
					)?.name
				}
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
						? "チームは「自動編成」を押した時点のものです。鍋・チャンス・回復・すきま隊の要員もあわせて決まります。ボックスや食材のON/OFFを変えたら、もう一度押すと組み直します。"
						: "ボックスのポケモンで料理ごとのチームを組みます。鍋・チャンス・回復・すきま隊の要員もあわせて決まります。押すまでは「自分」の欄は「—」です。"}
				</Typography>
			</Box>

			<DayPlanSection
				dayPlanByCategory={dayPlanByCategory}
				heavyAutoOptions={heavyAutoOptions}
				onHeavyAutoOptionsChange={handleHeavyAutoOptionsChange}
				hasCheckedBoxItems={checkedBoxItems.length > 0}
				onRunDayPlan={handleRunDayPlan}
				onCancelDayPlan={handleCancelDayPlan}
				onClearDayPlan={handleClearDayPlan}
			/>

			<Box
				sx={{
					display: "flex",
					alignItems: "center",
					gap: 1,
					flexWrap: "wrap",
					mb: 1,
				}}
			>
				<FormControl size="small" sx={{ minWidth: 150 }}>
					<InputLabel id="recipe-category-filter-label">カテゴリ</InputLabel>
					<Select
						labelId="recipe-category-filter-label"
						label="カテゴリ"
						value={recipeCategoryFilter}
						onChange={(event) =>
							setRecipeCategoryFilter(
								event.target.value as PokedayRecipeCategory | "all",
							)
						}
					>
						<MenuItem value="all">すべて</MenuItem>
						{pokedayRecipeGroups.map((group) => (
							<MenuItem key={group.category} value={group.category}>
								{group.title}
							</MenuItem>
						))}
					</Select>
				</FormControl>
				<FormControl size="small" sx={{ minWidth: 150 }}>
					<InputLabel id="recipe-ingredient-filter-label">食材</InputLabel>
					<Select
						labelId="recipe-ingredient-filter-label"
						label="食材"
						value={recipeIngredientFilter}
						onChange={(event) =>
							setRecipeIngredientFilter(
								event.target.value as IngredientName | "all",
							)
						}
					>
						<MenuItem value="all">すべて</MenuItem>
						{RECIPES_BY_INGREDIENT.map(({ ingredient }) => (
							<MenuItem key={ingredient} value={ingredient}>
								<Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
									<IngredientIconView name={ingredient} />
									{ingredientLabel(ingredient)}
								</Box>
							</MenuItem>
						))}
					</Select>
				</FormControl>
				<FormControlLabel
					control={
						<Switch
							checked={recipeCheckedOnly}
							onChange={(event) =>
								setRecipeCheckedOnly(event.target.checked)
							}
						/>
					}
					label="チェックしたものだけ"
				/>
				<Typography variant="body2" color="text.secondary">
					{visibleRecipeCount}品を表示中
				</Typography>
			</Box>
			{visibleRowsByGroup.length === 0 && (
				<Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
					{recipeCheckedOnly && checkedRecipes.size === 0
						? "チェックした料理がありません。料理名の横の星でチェックできます。"
						: "条件に合う料理がありません。"}
				</Typography>
			)}

			{/* レシピグループは全レシピ分のカードで重いため、高さ
				アニメーションを切って即座に開閉し、閉じたら中身を
				アンマウントする（ボックス一覧と同じ対策）。 */}
			{visibleRowsByGroup.map(({ group, rows }) => (
				<Accordion
					key={group.category}
					defaultExpanded
					slotProps={{ transition: { timeout: 0, unmountOnExit: true } }}
				>
					<AccordionSummary expandIcon={<ExpandMoreIcon />}>
						<Typography variant="subtitle1">{group.title}</Typography>
					</AccordionSummary>
					<AccordionDetails sx={{ p: 0 }}>
						<Box sx={{ p: 1.5 }}>
							{rows.map((row) => (
								<RecipeCard
									key={row.recipe.name}
									row={row}
									mealCount={mealCount}
									isRecipeChecked={checkedRecipes.has(row.recipe.name)}
									onToggleRecipeCheck={handleToggleRecipeCheck}
									baselineDetailMaps={baselineDetailMaps}
									baselineIdFormByIngredient={baselineIdFormByIngredient}
									hasCheckedBoxItems={checkedBoxItems.length > 0}
									pickerBoxItems={pickerBoxItems}
									recipeSupplyPerDay={recipeSupplyPerDay}
									onSlotChange={handleTeamSlotChange}
									onReset={handleResetTeam}
									potPickerItems={potPickerItems}
									onPotSlotChange={handlePotSlotChange}
									chancePickerItems={chancePickerItems}
									onChanceSlotChange={handleChanceSlotChange}
									vigorPickerItems={vigorPickerItems}
									onVigorSlotChange={handleVigorSlotChange}
									onChanceTargetChange={handleChanceTargetChange}
									fillerPickerItems={pickerBoxItems}
									onFillerSlotChange={handleFillerSlotChange}
									onFillerModeChange={handleFillerModeChange}
									ingredientEnabled={
										ingredientEnabled[row.recipe.name] ?? EMPTY_INGREDIENT_ENABLED
									}
									onIngredientToggle={handleIngredientToggle}
									onEditBoxItem={handleOpenBoxItemEdit}
									sectionCollapsed={sectionCollapsed}
									onToggleSection={handleToggleSection}
									heavyAuto={heavyAutoByRecipe[row.recipe.name]}
								heavyAutoOptions={heavyAutoOptions}
								onHeavyAutoOptionsChange={handleHeavyAutoOptionsChange}
									onRunHeavyAuto={handleRunHeavyAuto}
									onCancelHeavyAuto={handleCancelHeavyAuto}
									onClearHeavyAuto={handleClearHeavyAuto}
								/>
							))}
						</Box>
					</AccordionDetails>
				</Accordion>
			))}
			{/* 食材→レシピの逆引き。レシピ定義だけから作る。
				閉じている間は中身を描画しない（20食材分の行があるため）。
				全レシピ化で行数が増えたため、開閉も即時にする。 */}
			<Accordion
				sx={{ mt: 2 }}
				slotProps={{ transition: { timeout: 0, unmountOnExit: true } }}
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
				鍋要員は参考表示で、稼働効率には入りません。鍋容量は
				ステップ1で変えられ、良いキャンプチケット使用時は
				容量×1.5（切り捨て）で判定します。鍋要員は最大2匹まで
				同時に働き、合計の拡張量が必要な量に到達した時点で
				全員が抜けるものとして、必要時間と参考エナジーを出します。
				本隊のメンバーに鍋拡張スキル持ちがいると、その発動分
				（本隊分）が必要量から先に差し引かれます。
				料理チャンス要員も参考表示です。料理チャンスSなどの
				スキル持ち（最大2匹）が目標回数まで発動する時間と、
				大成功によるエナジー増加の期待値・稼働効率を出します
				（平日の2倍・素の確率10%、夕食後の発動は翌朝への
				持ち越しとして計算します）。
			</Typography>
		</Container>
		</>
	);
}

/**
 * アプリの入口：カラーモード（ライト／ダーク）のテーマを
 * 提供する。初期値は保存済みの選択、無ければ端末の設定
 * （prefers-color-scheme）。切替ボタン（AppBar）で選んだら
 * 保存し、次回以降は端末設定より優先する。
 * ライトのテーマは従来どおり（フォントのみ指定）。
 */
export default function PokedayApp(): React.JSX.Element {
	const [colorMode, setColorMode] =
		React.useState<PokedayColorMode>(loadColorMode);
	const theme = React.useMemo(
		() =>
			responsiveFontSizes(
				createTheme({
					palette: { mode: colorMode },
					typography: {
						allVariants: {
							// 上流ツールと同じフォント（M PLUS 1p）を使う。
							// 読み込めない環境ではシステムフォントに
							// フォールバックする。
							fontFamily: `"M PLUS 1p", "Hiragino Kaku Gothic ProN", sans-serif`,
						},
					},
				}),
			),
		[colorMode],
	);
	const handleToggleColorMode = React.useCallback(() => {
		const next: PokedayColorMode = colorMode === "dark" ? "light" : "dark";
		saveColorMode(next);
		setColorMode(next);
	}, [colorMode]);
	// ブラウザのUI色（theme-color）もモードに合わせる。
	React.useEffect(() => {
		const meta = document.querySelector('meta[name="theme-color"]');
		if (meta !== null) {
			meta.setAttribute(
				"content",
				colorMode === "dark" ? "#121212" : "#1976d2",
			);
		}
	}, [colorMode]);
	return (
		<ThemeProvider theme={theme}>
			<CssBaseline />
			<PokedayAppInner
				colorMode={colorMode}
				onToggleColorMode={handleToggleColorMode}
			/>
		</ThemeProvider>
	);
}
