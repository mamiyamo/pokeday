// @vitest-environment jsdom
// 最小UIのスモークテスト：計算が走り、レシピ一覧が表示されること。
import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import PokedayApp from "./PokedayApp";
import { COLOR_MODE_STORAGE_KEY } from "./colorMode";
import { PokemonBoxItem, PokemonIv, createStrengthParameter } from "../calc/upstream";
import {
	BOX_SORT_STORAGE_KEY,
	POKEDAY_AUTO_TEAMS_STORAGE_KEY,
	POKEDAY_BOX_STORAGE_KEY,
	POKEDAY_CHANCE_TEAMS_STORAGE_KEY,
	POKEDAY_FILLER_TEAMS_STORAGE_KEY,
	POKEDAY_INGREDIENT_ENABLED_STORAGE_KEY,
	POKEDAY_MANUAL_TEAMS_STORAGE_KEY,
	POKEDAY_POT_TEAMS_STORAGE_KEY,
	POKEDAY_VIGOR_TEAMS_STORAGE_KEY,
	boxEntryToFormValues,
	calculateBoxRecipeResult,
	loadBoxEntries,
	serializeBoxEntries,
	updateBoxEntry,
	type BoxEntry,
} from "../calc/box";
import { createPokedayHelpParameterWith } from "../calc/Pokeday";
import { loadCheckedRecipes, saveCheckedRecipes } from "../calc/recipeChecks";
import { SECTION_COLLAPSED_STORAGE_KEY } from "../calc/sectionCollapse";
import { HEAVY_AUTO_OPTIONS_STORAGE_KEY } from "../calc/heavyAuto";
import { FIELD_SETTINGS_STORAGE_KEY } from "../calc/settings";
import { pokedayRecipeGroups } from "../data/pokedayRecipes";

/** useMediaQuery 用に window.matchMedia を差し替える。 */
function stubMatchMedia(matchesNarrow: boolean) {
	vi.stubGlobal(
		"matchMedia",
		(query: string) => ({
			matches: matchesNarrow && query.includes("max-width:599.95px"),
			media: query,
			onchange: null,
			addListener: () => {},
			removeListener: () => {},
			addEventListener: () => {},
			removeEventListener: () => {},
			dispatchEvent: () => false,
		}),
	);
}

/** レシピカード（アコーディオン）を料理名から取得する。
 * 見出しの統計は常時描画されるが、詳細（チーム・ピッカー・要員
 * ブロック等）は開いたカードだけ描画される（unmountOnExit）。 */
function recipeCard(title: string): HTMLElement {
	return screen
		.getByText(title)
		.closest(".MuiAccordion-root") as HTMLElement;
}

/** レシピカードを開き、カード要素を返す。 */
function openRecipeCard(title: string): HTMLElement {
	fireEvent.click(screen.getByText(title));
	return recipeCard(title);
}

/** カード見出しの統計（ラベル＋値）の値を返す。 */
function cardStatValue(title: string, label: string): string | undefined {
	const labelEl = within(recipeCard(title)).getByText(label);
	return labelEl.nextElementSibling?.textContent ?? undefined;
}

/** カード詳細の「合計稼働日数：基準 X ／ 自分 Y」行を分解して返す。 */
function cardTotalDays(title: string): {
	baseline: string | undefined;
	own: string | undefined;
} {
	const line =
		within(recipeCard(title)).getByText(/合計稼働日数：/).textContent ?? "";
	return {
		baseline: /基準 (\S+)/.exec(line)?.[1],
		own: /自分 (\S+)/.exec(line)?.[1],
	};
}

describe("PokedayApp", () => {
	beforeEach(() => {
		globalThis.localStorage.clear();
	});

	test("基準ポケモンの既定チェックは M 系2つが ON で、バッジは新しい短縮ラベル", async () => {
		render(<PokedayApp />);
		expect(await screen.findByText(/食材シミュ/)).toBeTruthy();
		// 既定（2026-12-11）：食材確率アップM・おてつだいスピードM
		// にチェックが入った状態で表示される。S 系は OFF。
		// チェックボックスはバッジのラベル要素からたどる。
		const checkboxFor = (labelText: string) => {
			const label = screen.getByText(labelText).closest("label");
			return within(label as HTMLElement).getByRole(
				"checkbox",
			) as HTMLInputElement;
		};
		const finderM = checkboxFor("食確M");
		const speedM = checkboxFor("スピM");
		const finderS = checkboxFor("食確S");
		const speedS = checkboxFor("スピS");
		expect(finderM.checked).toBe(true);
		expect(speedM.checked).toBe(true);
		expect(finderS.checked).toBe(false);
		expect(speedS.checked).toBe(false);
		// 旧ラベル（おて速）はどこにも出ない。
		expect(screen.queryByText(/おて速/)).toBeNull();
	});

	test("レシピ一覧が表示される", async () => {
		render(<PokedayApp />);
		expect(await screen.findByText(/食材シミュ/)).toBeTruthy();
		// 初期表示は「チェックしたものだけ」が ON で、初期チェック
		// （カテゴリごとの上位3品）だけが出る。
		expect(await screen.findByText("しんりょくアボカドグラタン")).toBeTruthy();
		expect(await screen.findByText("くさむすびサラダラップ")).toBeTruthy();
		// 詳細（基準ポケモン等）は開いたカードだけ描画される。
		openRecipeCard("しんりょくアボカドグラタン");
		expect(screen.getAllByText(/基準ポケモン/).length).toBeGreaterThan(0);
	});

	test("ボックスが空のときは基準のみ表示される", async () => {
		render(<PokedayApp />);
		expect(await screen.findByText("ボックス（自分のポケモン）")).toBeTruthy();
		expect(
			await screen.findByText(/ボックスが空のときは基準のみ表示します/),
		).toBeTruthy();
		expect(screen.getAllByText("—").length).toBeGreaterThan(0);
	});

	test("ボックスがあるときは自分のチームと稼働効率が表示される", async () => {
		const entries = ["Venusaur", "Bewear", "Toxicroak", "Absol"].map(
			(pokemonName) => ({
				item: new PokemonBoxItem(
					new PokemonIv({
						pokemonName,
						level: 60,
						skillLevel: 1,
						ingredient: "AAA",
					}),
				),
				enabled: true,
			}),
		);
		globalThis.localStorage.setItem(
			POKEDAY_BOX_STORAGE_KEY,
			serializeBoxEntries(entries),
		);
		render(<PokedayApp />);
		// 自分のチームは「自動編成」ボタンを押したときだけ組まれる。
		fireEvent.click(
			await screen.findByRole("button", { name: "自動編成" }),
		);
		// 詳細は開いたカードだけ描画されるので、チョコワッフルの
		// カードを開いてからチームを確認する。
		openRecipeCard("みつあつめチョコワッフル");
		// みつあつめチョコワッフルのチームにフシギバナが表示される。
		expect((await screen.findAllByText(/自分のチーム：/)).length).toBeGreaterThan(0);
		expect(screen.getAllByText(/フシギバナ/).length).toBeGreaterThan(0);
		// 各カードの見出しに「稼働効率（自分）」が出る（初期表示9品分）。
		expect(screen.getAllByText("稼働効率（自分）").length).toBe(9);
		// 項目7の構造確認：「自分のチーム：」ラベルはメンバーと同じ
		// flex 行に入っていない（1匹目だけ右にずれる原因だった）。
		// フシギバナ＋キテルグマを含むチーム表示ブロック（＝チョコ
		// ワッフルの4匹チーム）を取り出し、ラベルとメンバー行が
		// 兄弟要素として分かれていることを確認する。
		const teamBlock = screen
			.getAllByText(/自分のチーム：/)
			.map((label) => label.parentElement as HTMLElement)
			.find(
				(block) =>
					within(block).queryByText(/フシギバナ/) !== null &&
					within(block).queryByText(/キテルグマ/) !== null,
			);
		expect(teamBlock).toBeDefined();
		// 先頭の子はラベル行（不足がある場合はその次の行が不足表示で、
		// メンバー行コンテナは最後の子）。
		expect(teamBlock!.children[0]?.textContent).toContain("自分のチーム：");
		const membersContainer = teamBlock!.children[
			teamBlock!.children.length - 1
		] as HTMLElement;
		expect(
			within(membersContainer).queryByText(/自分のチーム：/),
		).toBeNull();
		// メンバー全員が同じコンテナの直接の子として並ぶ。
		expect(membersContainer.children.length).toBeGreaterThan(1);
		expect(
			within(membersContainer).getByText(/フシギバナ/),
		).toBeTruthy();
		// メンバーは「名前 Lv・食材アイコン列・必要時間（何日（何時間））」
		// の形式で出る。このチームは24時間では集め切れないため、
		// 2026-12-11 の改訂で上限なしで解き直され、メンバーは
		// 24時間を超える必要時間で表示される（メンバーごとの
		// 「+不足」は上限なしの解では出ない）。
		expect(membersContainer.textContent).toContain("フシギバナ Lv60");
		expect(membersContainer.textContent).toContain("1.17日（28.2時間）");
		expect(membersContainer.textContent).not.toContain("+不足");
		// レシピレベルの不足サマリは「24時間時点の不足」として出る。
		expect(teamBlock!.textContent).toContain("24時間時点ではあと");
		expect(teamBlock!.textContent).toContain("不足します");
	});

	test("鍋要員を設定すると鍋要員ブロックに結果が出る", async () => {
		const magnezone = new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Magnezone",
				level: 60,
				skillLevel: 1,
				ingredient: "AAA",
			}),
		);
		globalThis.localStorage.setItem(
			POKEDAY_BOX_STORAGE_KEY,
			serializeBoxEntries([{ item: magnezone, enabled: true }]),
		);
		globalThis.localStorage.setItem(
			POKEDAY_POT_TEAMS_STORAGE_KEY,
			JSON.stringify({
				いあいぎりすき焼きカレー: [magnezone.serialize(), null],
			}),
		);
		// 初期表示はチェックしたものだけなので、対象の2品を
		// チェック済みにしておく。
		saveCheckedRecipes(
			new Set(["いあいぎりすき焼きカレー", "なりきりバケッチャシチュー"]),
		);
		render(<PokedayApp />);
		// 要員ブロックはレシピ詳細の中にあるので、対象2品のカードを開く。
		openRecipeCard("いあいぎりすき焼きカレー");
		openRecipeCard("なりきりバケッチャシチュー");
		// すき焼きカレーは1食101個で容量81を超える。既定の3食では
		// 必要量60にジバコイル1匹（最大 約32）では届かず、不足表示になる。
		const block = await screen.findByTestId(
			"pot-crew-いあいぎりすき焼きカレー",
		);
		expect(block.textContent).toContain("鍋容量 81（1食 101個）");
		expect(block.textContent).toContain("1日 60個分の拡張が必要です");
		expect(block.textContent).toContain("ジバコイル");
		expect(block.textContent).toContain("+7/回");
		expect(block.textContent).toContain("24.0時間");
		expect(block.textContent).toContain("足りません");
		// 鍋容量に収まるレシピ（1食69個）では「鍋拡張は不要です」になる。
		const stewBlock = await screen.findByTestId(
			"pot-crew-なりきりバケッチャシチュー",
		);
		expect(stewBlock.textContent).toContain("鍋拡張は不要です");
	});

	test("鍋要員が到達可能なとき合計稼働時間（人時）が出る", async () => {
		const magnezone = new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Magnezone",
				level: 60,
				skillLevel: 7,
				ingredient: "AAA",
			}),
		);
		globalThis.localStorage.setItem(
			POKEDAY_BOX_STORAGE_KEY,
			serializeBoxEntries([{ item: magnezone, enabled: true }]),
		);
		globalThis.localStorage.setItem(
			POKEDAY_POT_TEAMS_STORAGE_KEY,
			JSON.stringify({
				いあいぎりすき焼きカレー: [magnezone.serialize(), null],
			}),
		);
		saveCheckedRecipes(new Set(["いあいぎりすき焼きカレー"]));
		render(<PokedayApp />);
		openRecipeCard("いあいぎりすき焼きカレー");
		const block = await screen.findByTestId(
			"pot-crew-いあいぎりすき焼きカレー",
		);
		// スキルLv7は1回 +31。3食の必要発動回数は
		// ceil(20 ÷ 31) × 3 = 3回で、24時間以内に到達できる。
		expect(block.textContent).toContain("合計3回");
		expect(block.textContent).toContain("到達します");
		// T の後ろに人時（合計時間・人数）が出る。
		expect(block.textContent).toMatch(/（合計\d+\.\d時間・1人分）/);
		// 合計表にも鍋要員の行が出る（本隊が集め切れないため、
		// 合計日数・総合効率は出ない）。
		const summaryBlock = await screen.findByTestId(
			"combined-summary-いあいぎりすき焼きカレー",
		);
		expect(summaryBlock.textContent).toContain("全編成の合計（ポケモン別）");
		expect(summaryBlock.textContent).toContain("ジバコイル");
		expect(summaryBlock.textContent).toContain(
			"本隊が集め切れないため、合計日数・総合効率は出せません",
		);
		// 集めた食材の内訳（ポケモンごと＋全員分）も出る。
		expect(summaryBlock.textContent).toContain("集めた食材");
		expect(summaryBlock.textContent).toContain("全員分");
	});

	test("料理チャンス要員と本隊の鍋拡張クレジットが表示される", async () => {
		const make = (pokemonName: string, skillLevel = 1) =>
			new PokemonBoxItem(
				new PokemonIv({
					pokemonName,
					level: 60,
					skillLevel,
					ingredient: "AAA",
				}),
			);
		const boxItems = [
			"Venusaur",
			"Bewear",
			"Toxicroak",
			"Absol",
			"Magnezone",
		].map((name) => make(name));
		const dedenne = make("Dedenne", 6);
		globalThis.localStorage.setItem(
			POKEDAY_BOX_STORAGE_KEY,
			serializeBoxEntries(
				[...boxItems, dedenne].map((item) => ({ item, enabled: true })),
			),
		);
		globalThis.localStorage.setItem(
			"PokedayChanceTeams",
			JSON.stringify({
				みつあつめチョコワッフル: {
					slots: [dedenne.serialize(), null],
					targetActivations: 3,
				},
			}),
		);
		// 本隊はジバコイル単独（手動チーム）→ 鍋拡張クレジットが付く。
		const magnezone = boxItems[4]!;
		globalThis.localStorage.setItem(
			POKEDAY_MANUAL_TEAMS_STORAGE_KEY,
			JSON.stringify({
				みつあつめチョコワッフル: [
					magnezone.serialize(),
					null,
					null,
					null,
					null,
				],
			}),
		);
		render(<PokedayApp />);
		// 要員ブロックはレシピ詳細の中にあるので、チョコワッフルの
		// カードを開く。
		openRecipeCard("みつあつめチョコワッフル");
		const block = await screen.findByTestId(
			"chance-crew-みつあつめチョコワッフル",
		);
		expect(block.textContent).toContain("料理チャンス要員");
		expect(block.textContent).toContain("デデンネ");
		expect(block.textContent).toContain("+10%/回");
		expect(block.textContent).toContain("大成功の増加期待値");
		// 稼働時間はのべ人日・合計時間でも出す。
		expect(block.textContent).toMatch(/のべ\d+\.\d+人日・合計\d+\.\d+時間/);
		// 鍋要員ブロックの見出し行に本隊分クレジットが出る。
		const potBlock = await screen.findByTestId(
			"pot-crew-みつあつめチョコワッフル",
		);
		expect(potBlock.textContent).toContain("本隊分 −32.1");
	});

	test("本隊のチャンス持ちがいると、本隊の積み上げと参考エナジーの内訳が出る", async () => {
		const make = (pokemonName: string, skillLevel = 1) =>
			new PokemonBoxItem(
				new PokemonIv({
					pokemonName,
					level: 60,
					skillLevel,
					ingredient: "AAA",
				}),
			);
		// ジジーロン（料理チャンスS Lv6）を本隊に置く。
		// アボカドグラタンは初期チェック（カレー上位3品）に入って
		// いて、ジジーロンは第2枠のアボカド（パターン ABA）を
		// 供給できる。
		const drampa = new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Drampa",
				level: 60,
				skillLevel: 6,
				ingredient: "ABA",
			}),
		);
		const boxItems = [
			"Venusaur",
			"Bewear",
			"Toxicroak",
			"Absol",
		].map((name) => make(name));
		globalThis.localStorage.setItem(
			POKEDAY_BOX_STORAGE_KEY,
			serializeBoxEntries(
				[...boxItems, drampa].map((item) => ({ item, enabled: true })),
			),
		);
		globalThis.localStorage.setItem(
			POKEDAY_MANUAL_TEAMS_STORAGE_KEY,
			JSON.stringify({
				しんりょくアボカドグラタン: [
					drampa.serialize(),
					null,
					null,
					null,
					null,
				],
			}),
		);
		render(<PokedayApp />);
		openRecipeCard("しんりょくアボカドグラタン");
		// チャンス枠：要員がいなくても本隊の積み上げが出る。
		const block = await screen.findByTestId(
			"chance-crew-しんりょくアボカドグラタン",
		);
		expect(block.textContent).toContain("本隊のチャンス");
		expect(block.textContent).toContain("回発動");
		expect(block.textContent).toContain("積み上げ");
		expect(block.textContent).toContain("ジジーロン");
		expect(block.textContent).toContain("（本隊）");
		expect(block.textContent).toContain("+10%/回");
		expect(block.textContent).not.toContain("料理チャンス要員が未設定です");
		// 本隊分の増加期待値は参考エナジー側の内訳に出る。
		const card = recipeCard("しんりょくアボカドグラタン");
		expect(card.textContent).toContain("参考エナジー：合計");
		expect(card.textContent).toContain("うち料理チャンス +");
		// 合計表にもチャンスの帰属が出る（本隊分は本隊の行、
		// 要員分は要員の行）。
		const summaryBlock = await screen.findByTestId(
			"combined-summary-しんりょくアボカドグラタン",
		);
		expect(summaryBlock.textContent).toContain("全編成の合計（ポケモン別）");
		expect(summaryBlock.textContent).toContain("95維持：総エナジー");
		expect(summaryBlock.textContent).toContain("チャンス");
	});

	test("鍋隊のマジカルフレイムがチャンス枠に反映され、チャンス枠の保存分は対象外表示になる", async () => {
		const make = (pokemonName: string, skillLevel = 1) =>
			new PokemonBoxItem(
				new PokemonIv({
					pokemonName,
					level: 60,
					skillLevel,
					ingredient: "AAA",
				}),
			);
		const boxItems = ["Venusaur", "Bewear", "Toxicroak", "Absol"].map(
			(name) => make(name),
		);
		const mismagius = make("Mismagius", 7);
		globalThis.localStorage.setItem(
			POKEDAY_BOX_STORAGE_KEY,
			serializeBoxEntries(
				[...boxItems, mismagius].map((item) => ({ item, enabled: true })),
			),
		);
		// 鍋隊にムウマージ（マジカルフレイム）を置く。
		globalThis.localStorage.setItem(
			POKEDAY_POT_TEAMS_STORAGE_KEY,
			JSON.stringify({
				みつあつめチョコワッフル: [mismagius.serialize(), null],
			}),
		);
		// チャンス隊の枠にもムウマージが保存されている（旧仕様の
		// 保存データ）。計算からは除外され、ピッカーでは対象外と
		// 明示される。
		globalThis.localStorage.setItem(
			"PokedayChanceTeams",
			JSON.stringify({
				みつあつめチョコワッフル: {
					slots: [mismagius.serialize(), null],
					targetActivations: 3,
				},
			}),
		);
		render(<PokedayApp />);
		openRecipeCard("みつあつめチョコワッフル");
		const block = await screen.findByTestId(
			"chance-crew-みつあつめチョコワッフル",
		);
		// 鍋隊分の積み上げが本隊分と同じ形で出る。
		expect(block.textContent).toContain("鍋隊のチャンス");
		expect(block.textContent).toContain("ムウマージ");
		expect(block.textContent).toContain("（鍋隊）");
		expect(block.textContent).toContain("+5%/回");
		// チャンス要員としては計算されない（目標到達の行は出ない）。
		expect(block.textContent).not.toContain("目標3回まで約");
		// ピッカーでは保存済みのムウマージが対象外として表示される。
		expect(block.textContent).toContain(
			"マジカルフレイムは鍋隊でのみ選択可・対象外",
		);
	});

	test("元気維持ブロックに3シナリオの日数と下限ごとの回復要員が出る", async () => {
		const make = (pokemonName: string, skillLevel = 1) =>
			new PokemonBoxItem(
				new PokemonIv({
					pokemonName,
					level: 60,
					skillLevel,
					ingredient: "AAA",
				}),
			);
		const boxItems = ["Venusaur", "Bewear", "Toxicroak", "Absol"].map(
			(name) => make(name),
		);
		// ニックネーム付きの要員：表示は種族名でなくニックネーム優先。
		const gardevoir = new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Gardevoir",
				level: 60,
				skillLevel: 6,
				ingredient: "AAA",
			}),
			"まもり",
		);
		globalThis.localStorage.setItem(
			POKEDAY_BOX_STORAGE_KEY,
			serializeBoxEntries(
				[...boxItems, gardevoir].map((item) => ({ item, enabled: true })),
			),
		);
		// 本隊は既知の4匹（手動チーム）。回復スキル持ちはいない。
		globalThis.localStorage.setItem(
			POKEDAY_MANUAL_TEAMS_STORAGE_KEY,
			JSON.stringify({
				みつあつめチョコワッフル: [
					...boxItems.map((item) => item.serialize()),
					null,
				],
			}),
		);
		globalThis.localStorage.setItem(
			POKEDAY_VIGOR_TEAMS_STORAGE_KEY,
			JSON.stringify({
				みつあつめチョコワッフル: [gardevoir.serialize(), null],
			}),
		);
		// 初期表示はチェックしたものだけなので、対象の2品を
		// チェック済みにしておく（チョコワッフルは初期チェックにも
		// 含まれるが、明示しておく）。
		saveCheckedRecipes(
			new Set(["みつあつめチョコワッフル", "なりきりバケッチャシチュー"]),
		);
		render(<PokedayApp />);
		// 元気維持ブロックはレシピ詳細の中にあるので、対象2品の
		// カードを開く。
		openRecipeCard("みつあつめチョコワッフル");
		openRecipeCard("なりきりバケッチャシチュー");
		const block = await screen.findByTestId(
			"vigor-maintenance-みつあつめチョコワッフル",
		);
		expect(block.textContent).toContain("元気維持");
		// 上限なしLP：95維持 4.41日 / 61維持 5.12日 / 回復隊なし
		// 6.14日（既知の回帰値）。
		expect(block.textContent).toContain(
			"95維持 4.41日 / 61維持 5.12日 / 回復隊なし 6.14日",
		);
		// 必要回復量は低下総量465から顔ぶれの無料分を引く。
		// 本隊4匹＋回復隊1匹＝5匹が十分働くため、
		// 下限95で440（無料分25）、下限61で270（無料分195）。
		// 本隊の回復は 0。
		expect(block.textContent).toContain(
			"95維持：必要回復量 440（465 − 顔ぶれ5匹の無料分 −25・本隊の回復 −0）",
		);
		expect(block.textContent).toContain(
			"61維持：必要回復量 270（465 − 顔ぶれ5匹の無料分 −195・本隊の回復 −0）",
		);
		// 本隊の回復出力の合計も独立した行で明示する（この編成では0）。
		expect(block.textContent).toContain("本隊の回復出力：合計 0ポイント/日");
		// げんきチャージS持ちがいない編成では、自己回復の行は出ない。
		expect(block.textContent).not.toContain("げんきチャージSの自己回復");
		// 回復要員（ニックネーム「まもり」）Lv6：全体回復 18 × 本隊
		// 4匹 = 72/回。表示名はニックネーム優先になる。
		// 61維持は約21.9時間で到達できるが、95維持は24時間でも
		// 足りない（正直に不足が出る）。
		expect(block.textContent).toContain("まもり");
		expect(block.textContent).not.toContain("サーナイト");
		expect(block.textContent).toContain("回復72/回");
		expect(block.textContent).toMatch(/回復要員：約21\.9時間/);
		// 稼働時間はのべ人日・合計時間でも出す（1匹×21.9時間）。
		expect(block.textContent).toMatch(/のべ0\.91人日・合計21\.9時間/);
		expect(block.textContent).toMatch(/24時間でも[\d.]+ポイント足りません/);
		// 差し引き・貢献の表示は廃止（回復の差額は合計に加算しない）。
		expect(block.textContent).not.toContain("差し引き");
		expect(block.textContent).not.toContain("エナジー貢献");
		// チームが未設定のレシピでは注記になる。
		const noTeamBlock = await screen.findByTestId(
			"vigor-maintenance-なりきりバケッチャシチュー",
		);
		expect(noTeamBlock.textContent).toContain(
			"チームが未設定のため、元気維持の目安は出せません",
		);
		// 合計表：3シナリオの総エナジー比較と95維持の表が出る。
		// 本隊の日数は上限なしLPの物差しなので、見出しで集め
		// 切れない3食でも表の合計は出る。
		const summaryBlock = await screen.findByTestId(
			"combined-summary-みつあつめチョコワッフル",
		);
		expect(summaryBlock.textContent).toContain("全編成の合計（ポケモン別）");
		expect(summaryBlock.textContent).toContain("95維持：総エナジー");
		expect(summaryBlock.textContent).toContain("61維持：総エナジー");
		expect(summaryBlock.textContent).toContain("回復隊なし：総エナジー");
		// 95維持の表には回復要員の行があり、到達不能の注記が出る。
		expect(summaryBlock.textContent).toContain("まもり");
		expect(summaryBlock.textContent).toContain(
			"回復要員だけではこの下限を維持できません",
		);
		// 合計表の日数列には時間も併記される。
		expect(summaryBlock.textContent).toMatch(/\d+\.\d+日（\d+\.\d+時間）/);
		// 合計表の列は ポケモン／きのみ／スキル／おてぼ効果／
		// あまり食材／料理／合計／日数／効率（チャンス列は
		// 廃止され、スキル欄に合算される）。
		const headerTexts = [...summaryBlock.querySelectorAll("th")].map(
			(th) => th.textContent,
		);
		expect(headerTexts.slice(0, 9)).toEqual([
			"ポケモン",
			"きのみ",
			"スキル",
			"おてぼ効果",
			"あまり食材",
			"料理",
			"合計",
			"日数",
			"効率",
		]);
		// スキル欄にはメインスキル名が併記される。
		expect(summaryBlock.textContent).toContain("食材ゲットS");
		// スキル名とレベルは別々の要素（狭い画面ではレベルが
		// 名前の下の段に出る構造）。レベルの横に稼働時間中の
		// スキル発動回数（期待値）が「×○.○回」で出る。
		const levelOnly = [...summaryBlock.querySelectorAll("span, p")].some(
			(element) => /^Lv1 ×\d+\.\d回$/.test(element.textContent ?? ""),
		);
		expect(levelOnly).toBe(true);
		// スキルで生まれるものの内訳：フシギバナ（食材ゲットS）
		// の行にはランダム食材の❓チップが出る。
		expect(
			summaryBlock.querySelector('[aria-label="ランダムな食材"]'),
		).not.toBeNull();
		// あまり食材・料理の内訳チップ：表のセル内にも食材
		// アイコン×個数のチップ（title="食材名 ○個"）が出る。
		const mainTableElement = summaryBlock.querySelector("table")!;
		expect(
			mainTableElement.querySelector('td [title$="個"]'),
		).not.toBeNull();
		// この編成におてつだいボーナス所持者はいないので、
		// おてぼ効果の列は全行「—」。
		const effectCells = [
			...mainTableElement.querySelectorAll("tbody tr"),
		].map((tr) => tr.querySelectorAll("td")[3]?.textContent);
		expect(effectCells.length).toBeGreaterThan(0);
		expect(effectCells.every((text) => text === "—")).toBe(true);
		// きのみ欄には実画像のアイコンが出る（フシギバナ＝
		// くさタイプのドリのみ。既定のフィールドは好物なし）。
		expect(
			summaryBlock.querySelector('img[src*="berries/durinberry.webp"]'),
		).not.toBeNull();
		expect(
			summaryBlock.querySelector('[aria-label*="ドリのみ（1回1個）"]'),
		).not.toBeNull();
		// チームも要員も無いレシピではサマリー自体が出ない。
		expect(
			screen.queryByTestId("combined-summary-なりきりバケッチャシチュー"),
		).toBeNull();
	});

	test("合計表のマイナス稼働：鍋隊のレシピ食材あまりは「料理に使用」とカッコ参考表示、日数欄に併記", async () => {
		const make = (pokemonName: string) =>
			new PokemonBoxItem(
				new PokemonIv({
					pokemonName,
					level: 60,
					skillLevel: 1,
					ingredient: "AAA",
				}),
			);
		// 本隊4匹＋鍋隊2匹（ジバコイル・レアコイルは食材AAAが
		// オイル＝ワッフルのレシピ食材）。
		const boxItems = [
			"Venusaur",
			"Bewear",
			"Toxicroak",
			"Absol",
			"Magnezone",
			"Magneton",
		].map(make);
		globalThis.localStorage.setItem(
			POKEDAY_BOX_STORAGE_KEY,
			serializeBoxEntries(boxItems.map((item) => ({ item, enabled: true }))),
		);
		globalThis.localStorage.setItem(
			POKEDAY_MANUAL_TEAMS_STORAGE_KEY,
			JSON.stringify({
				みつあつめチョコワッフル: [
					...boxItems.slice(0, 4).map((item) => item.serialize()),
					null,
				],
			}),
		);
		globalThis.localStorage.setItem(
			POKEDAY_POT_TEAMS_STORAGE_KEY,
			JSON.stringify({
				みつあつめチョコワッフル: [
					boxItems[4]!.serialize(),
					boxItems[5]!.serialize(),
				],
			}),
		);
		render(<PokedayApp />);
		openRecipeCard("みつあつめチョコワッフル");
		const summaryBlock = await screen.findByTestId(
			"combined-summary-みつあつめチョコワッフル",
		);
		// あまり食材欄：鍋隊のオイルあまりは「料理に使用」と分けて出る。
		expect(summaryBlock.textContent).toContain("は料理に使用");
		// 日数欄：マイナス稼働が併記される。
		expect(summaryBlock.textContent).toMatch(
			/食材による稼働 -\d+\.\d\d日/,
		);
		// 料理欄：カッコ書きの参考エナジーが出る。
		expect(summaryBlock.textContent).toMatch(/\(\d[\d,]*\)/);
	});

	test("合計表のきのみ欄：好物は背景色つき、個数は実データどおり", async () => {
		const make = (pokemonName: string, skillLevel = 1) =>
			new PokemonBoxItem(
				new PokemonIv({
					pokemonName,
					level: 60,
					skillLevel,
					ingredient: "AAA",
				}),
			);
		// フシギバナ（くさ・食材とくい）とライチュウ（でんき・
		// きのみとくい）の2匹を本隊にする。
		const boxItems = ["Venusaur", "Raichu"].map((name) => make(name));
		globalThis.localStorage.setItem(
			POKEDAY_BOX_STORAGE_KEY,
			serializeBoxEntries(boxItems.map((item) => ({ item, enabled: true }))),
		);
		globalThis.localStorage.setItem(
			POKEDAY_MANUAL_TEAMS_STORAGE_KEY,
			JSON.stringify({
				みつあつめチョコワッフル: [
					...boxItems.map((item) => item.serialize()),
					null,
					null,
					null,
				],
			}),
		);
		// フィールドはラピスラズリ湖畔（好きなきのみは
		// くさ・エスパー・かくとうで固定）。
		globalThis.localStorage.setItem(
			FIELD_SETTINGS_STORAGE_KEY,
			JSON.stringify({
				fieldIndex: 4,
				favoriteTypes: ["normal", "fire", "water"],
				expertEffect: "berry",
				fieldBonusByField: {},
			}),
		);
		saveCheckedRecipes(new Set(["みつあつめチョコワッフル"]));
		render(<PokedayApp />);
		openRecipeCard("みつあつめチョコワッフル");
		const summaryBlock = await screen.findByTestId(
			"combined-summary-みつあつめチョコワッフル",
		);
		// フシギバナ：好物（2倍）なので背景色つきで出る。
		const venusaurBerry = summaryBlock.querySelector(
			'[aria-label*="ドリのみ（1回1個・好物で2倍）"]',
		);
		expect(venusaurBerry).not.toBeNull();
		// ライチュウはこのシナリオでは稼働日数0のため、行は
		// 既定で隠れる。「稼働0も表示」スイッチで出せる。
		expect(
			summaryBlock.querySelector('[aria-label*="ウブのみ（1回2個）"]'),
		).toBeNull();
		const zeroToggle = within(summaryBlock).getByLabelText(
			"稼働0も表示",
		) as HTMLInputElement;
		expect(zeroToggle.checked).toBe(false);
		fireEvent.click(zeroToggle);
		expect(zeroToggle.checked).toBe(true);
		// ライチュウ：きのみとくいなので2個、好物ではない。
		expect(
			summaryBlock.querySelector('[aria-label*="ウブのみ（1回2個）"]'),
		).not.toBeNull();
		expect(
			summaryBlock.querySelector('img[src*="berries/grepaberry.webp"]'),
		).not.toBeNull();
	});

	test("合計表のポケモン列は横スクロール時に左端へ固定される", async () => {
		const make = (pokemonName: string, skillLevel = 1) =>
			new PokemonBoxItem(
				new PokemonIv({
					pokemonName,
					level: 60,
					skillLevel,
					ingredient: "AAA",
				}),
			);
		const boxItems = ["Venusaur", "Bewear", "Toxicroak", "Absol"].map(
			(name) => make(name),
		);
		globalThis.localStorage.setItem(
			POKEDAY_BOX_STORAGE_KEY,
			serializeBoxEntries(boxItems.map((item) => ({ item, enabled: true }))),
		);
		globalThis.localStorage.setItem(
			POKEDAY_MANUAL_TEAMS_STORAGE_KEY,
			JSON.stringify({
				みつあつめチョコワッフル: [
					...boxItems.map((item) => item.serialize()),
					null,
				],
			}),
		);
		saveCheckedRecipes(new Set(["みつあつめチョコワッフル"]));
		render(<PokedayApp />);
		openRecipeCard("みつあつめチョコワッフル");
		const summaryBlock = await screen.findByTestId(
			"combined-summary-みつあつめチョコワッフル",
		);
		const table = summaryBlock.querySelector("table")!;
		// ヘッダーのポケモン列セルが固定表示（sticky・left 0）に
		// なっている。
		const headerStyle = window.getComputedStyle(
			table.querySelector("thead th")!,
		);
		expect(headerStyle.position).toBe("sticky");
		expect(headerStyle.left).toMatch(/^0(px)?$/);
		// 本体行のポケモン列セルも固定表示になっている。
		const bodyStyle = window.getComputedStyle(
			table.querySelector("tbody td")!,
		);
		expect(bodyStyle.position).toBe("sticky");
		expect(bodyStyle.left).toMatch(/^0(px)?$/);
	});

	test("本隊に回復持ちがいると回復出力の合計と内訳が出る", async () => {
		const gardevoir = new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Gardevoir",
				level: 60,
				skillLevel: 6,
				ingredient: "AAA",
			}),
		);
		globalThis.localStorage.setItem(
			POKEDAY_BOX_STORAGE_KEY,
			serializeBoxEntries([{ item: gardevoir, enabled: true }]),
		);
		// サーナイトがりんご集めで実際に稼働するレシピにする
		// （回復出力は割り当て稼働日数で按分されるため）。
		globalThis.localStorage.setItem(
			POKEDAY_MANUAL_TEAMS_STORAGE_KEY,
			JSON.stringify({
				とくせんリンゴカレー: [
					gardevoir.serialize(),
					null,
					null,
					null,
					null,
				],
			}),
		);
		saveCheckedRecipes(new Set(["とくせんリンゴカレー"]));
		render(<PokedayApp />);
		openRecipeCard("とくせんリンゴカレー");
		const block = await screen.findByTestId(
			"vigor-maintenance-とくせんリンゴカレー",
		);
		// 合計が0でない数字で出て、内訳チップにメンバー名と
		// 1日あたりの回復量が出る。
		expect(block.textContent).toMatch(/本隊の回復出力：合計 [1-9]/);
		expect(block.textContent).toContain("サーナイト");
		expect(block.textContent).toMatch(/回復[\d.]+\/日/);
		// サーナイトに自己回復はないので、自己回復の行は出ない。
		expect(block.textContent).not.toContain("げんきチャージSの自己回復");
	});

	test("本隊にげんきチャージS持ちがいると自己回復の合計と内訳が出る", async () => {
		// ラッタはげんきチャージS持ちで、りんご集めで実際に
		// 稼働する。回復出力（他人を回復する分）は0で、自分の
		// 発動ぶんは必要回復量から自己相殺される。その相殺量
		// （割り当て稼働日数で按分）を表示でも出す。
		const raticate = new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Raticate",
				level: 60,
				skillLevel: 6,
				ingredient: "AAA",
			}),
		);
		globalThis.localStorage.setItem(
			POKEDAY_BOX_STORAGE_KEY,
			serializeBoxEntries([{ item: raticate, enabled: true }]),
		);
		globalThis.localStorage.setItem(
			POKEDAY_MANUAL_TEAMS_STORAGE_KEY,
			JSON.stringify({
				とくせんリンゴカレー: [
					raticate.serialize(),
					null,
					null,
					null,
					null,
				],
			}),
		);
		saveCheckedRecipes(new Set(["とくせんリンゴカレー"]));
		render(<PokedayApp />);
		openRecipeCard("とくせんリンゴカレー");
		const block = await screen.findByTestId(
			"vigor-maintenance-とくせんリンゴカレー",
		);
		// 自己回復の合計行（相殺である旨のラベルつき）と、内訳
		// チップ（メンバー名・1日あたりの自己回復量）が出る。
		expect(block.textContent).toMatch(/げんきチャージSの自己回復：合計 [1-9]/);
		expect(block.textContent).toContain("必要回復量から相殺");
		expect(block.textContent).toContain("ラッタ");
		expect(block.textContent).toMatch(/自己回復[\d.]+\/日/);
		// 回復出力のほうは0のまま（自己回復はプールに入らない）。
		expect(block.textContent).toContain("本隊の回復出力：合計 0ポイント/日");
	});

	test("すきま隊を設定するとすきま隊ブロックとサマリーの行が出る", async () => {
		const make = (pokemonName: string, skillLevel = 1) =>
			new PokemonBoxItem(
				new PokemonIv({
					pokemonName,
					level: 60,
					skillLevel,
					ingredient: "AAA",
				}),
			);
		const boxItems = ["Venusaur", "Bewear", "Toxicroak", "Absol"].map(
			(name) => make(name),
		);
		// ニックネーム付きの要員：表示は種族名でなくニックネーム優先。
		const gardevoir = new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Gardevoir",
				level: 60,
				skillLevel: 6,
				ingredient: "AAA",
			}),
			"まもり",
		);
		globalThis.localStorage.setItem(
			POKEDAY_BOX_STORAGE_KEY,
			serializeBoxEntries(
				[...boxItems, gardevoir].map((item) => ({ item, enabled: true })),
			),
		);
		// 本隊は既知の4匹（手動チーム）。見出し（24時間上限）
		// では3食を集め切れないが、余り時間は合計表と同じ
		// 上限なしLP（95維持シナリオ）の日数から出すため、
		// 5 − 4.41 = 0.59日が余る。
		globalThis.localStorage.setItem(
			POKEDAY_MANUAL_TEAMS_STORAGE_KEY,
			JSON.stringify({
				みつあつめチョコワッフル: [
					...boxItems.map((item) => item.serialize()),
					null,
				],
			}),
		);
		globalThis.localStorage.setItem(
			POKEDAY_FILLER_TEAMS_STORAGE_KEY,
			JSON.stringify({
				みつあつめチョコワッフル: [gardevoir.serialize(), null],
			}),
		);
		saveCheckedRecipes(new Set(["みつあつめチョコワッフル"]));
		render(<PokedayApp />);
		openRecipeCard("みつあつめチョコワッフル");
		const block = await screen.findByTestId(
			"filler-crew-みつあつめチョコワッフル",
		);
		expect(block.textContent).toContain("すきま隊");
		expect(block.textContent).toContain("余り時間 0.59日");
		// 選択中の要員がピッカーに出る。
		expect(block.textContent).toContain("まもり");
		// モードは枠ごとに選べ、既定は自動。サーナイトは抽選が
		// 勝つため、採用モードが「自動→抽選する」と表示される。
		expect(block.textContent).toContain("自動→抽選する（全部あり）");
		const modeLabel = within(block)
			.getAllByText("すきま隊1のモード")
			.find((el) => el.tagName === "LABEL") as HTMLElement;
		const modeControl = modeLabel.closest(
			".MuiFormControl-root",
		) as HTMLElement;
		expect(modeControl.textContent).toContain("自動（高い方）");
		// 枠1だけ手動でいつのまに育成に固定すると、その枠の
		// モードだけが保存され、採用表示も固定表示になる。
		fireEvent.mouseDown(within(modeControl).getByRole("combobox"));
		fireEvent.click(
			within(screen.getByRole("listbox")).getByRole("option", {
				name: "いつのまに育成（きのみだけ）",
			}),
		);
		expect(block.textContent).toContain(
			"いつのまに育成（きのみだけ）（固定）",
		);
		expect(
			JSON.parse(
				globalThis.localStorage.getItem(
					POKEDAY_FILLER_TEAMS_STORAGE_KEY,
				) ?? "{}",
			),
		).toEqual({
			みつあつめチョコワッフル: {
				slots: [gardevoir.serialize(), null],
				modes: ["sneaky", "auto"],
			},
		});
		// 合計表（95維持）のすきま隊の行にも要員が出る。
		const summaryBlock = await screen.findByTestId(
			"combined-summary-みつあつめチョコワッフル",
		);
		expect(summaryBlock.textContent).toContain("全編成の合計（ポケモン別）");
		expect(summaryBlock.textContent).toContain("すきま隊（いつのまに）");
		expect(summaryBlock.textContent).toContain("まもり");
	});

	test("すきま隊の旧全体モードは両枠とも自動へ移行して表示・保存される", async () => {
		const gardevoir = new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Gardevoir",
				level: 60,
				skillLevel: 6,
				ingredient: "AAA",
			}),
		);
		globalThis.localStorage.setItem(
			POKEDAY_BOX_STORAGE_KEY,
			serializeBoxEntries([{ item: gardevoir, enabled: true }]),
		);
		globalThis.localStorage.setItem(
			POKEDAY_FILLER_TEAMS_STORAGE_KEY,
			JSON.stringify({
				みつあつめチョコワッフル: {
					slots: [gardevoir.serialize(), null],
					mode: "draw",
				},
			}),
		);
		saveCheckedRecipes(new Set(["みつあつめチョコワッフル"]));
		render(<PokedayApp />);
		openRecipeCard("みつあつめチョコワッフル");
		const block = await screen.findByTestId(
			"filler-crew-みつあつめチョコワッフル",
		);
		// 旧形式の全体 mode は読まず、両枠とも自動になる。
		// サーナイトは抽選が勝つため採用表示は自動→抽選。
		expect(block.textContent).toContain("自動→抽選する（全部あり）");
		const modeLabel = within(block)
			.getAllByText("すきま隊1のモード")
			.find((el) => el.tagName === "LABEL") as HTMLElement;
		const modeControl = modeLabel.closest(
			".MuiFormControl-root",
		) as HTMLElement;
		expect(modeControl.textContent).toContain("自動（高い方）");
		// 読み込み後の保存で新形式（枠ごとの modes）に書き換わる。
		expect(
			JSON.parse(
				globalThis.localStorage.getItem(
					POKEDAY_FILLER_TEAMS_STORAGE_KEY,
				) ?? "{}",
			),
		).toEqual({
			みつあつめチョコワッフル: {
				slots: [gardevoir.serialize(), null],
				modes: ["auto", "auto"],
			},
		});
	});

	test("編成ピッカーの並び順がボックスの並べ替えと一致する", async () => {
		const make = (pokemonName: string, level: number) =>
			new PokemonBoxItem(
				new PokemonIv({ pokemonName, level, ingredient: "AAA" }),
			);
		const venusaur = make("Venusaur", 60);
		const blastoise = make("Blastoise", 30);
		globalThis.localStorage.setItem(
			POKEDAY_BOX_STORAGE_KEY,
			serializeBoxEntries(
				[venusaur, blastoise].map((item) => ({ item, enabled: true })),
			),
		);
		// ボックスの並べ替えを「レベル昇順」にしておく。
		globalThis.localStorage.setItem(
			BOX_SORT_STORAGE_KEY,
			JSON.stringify({ sort: "level", descending: false }),
		);
		saveCheckedRecipes(new Set(["みつあつめチョコワッフル"]));
		render(<PokedayApp />);
		openRecipeCard("みつあつめチョコワッフル");
		await screen.findByText(/枠ごとにポケモンを選べます/);
		const slot1Combobox = () => {
			const labelEl = screen
				.getAllByText("枠1")
				.find((el) => el.tagName === "LABEL") as HTMLElement;
			const formControl = labelEl.closest(
				".MuiFormControl-root",
			) as HTMLElement;
			return within(formControl).getByRole("combobox");
		};
		const pickerOptionNames = async (): Promise<string[]> => {
			await waitFor(() =>
				expect(screen.queryByRole("listbox")).toBeNull(),
			);
			fireEvent.mouseDown(slot1Combobox());
			const names = screen
				.getAllByRole("option")
				.map((el) => el.textContent ?? "")
				.filter((text) => text.includes("Lv"));
			// 「なし」を選んでメニューを閉じる。
			fireEvent.click(screen.getAllByRole("option")[0] as HTMLElement);
			return names;
		};
		// レベル昇順：Lv30のカメックスが先、Lv60のフシギバナが後。
		const ascending = await pickerOptionNames();
		expect(ascending[0]).toContain("カメックス");
		expect(ascending[1]).toContain("フシギバナ");
		// ボックス側で降順に切り替えると、ピッカーの順も変わる。
		fireEvent.click(screen.getByRole("button", { name: /昇順/ }));
		const descending = await pickerOptionNames();
		expect(descending[0]).toContain("フシギバナ");
		expect(descending[1]).toContain("カメックス");
	});

	test("鍋隊のマイナスの回復分が表示され、回復隊のマイナスは対象外になる", async () => {
		const make = (pokemonName: string, skillLevel = 1) =>
			new PokemonBoxItem(
				new PokemonIv({
					pokemonName,
					level: 60,
					skillLevel,
					ingredient: "AAA",
				}),
			);
		const boxItems = ["Venusaur", "Bewear", "Toxicroak", "Absol"].map(
			(name) => make(name),
		);
		const potMinun = make("Minun");
		const vigorMinun = new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Minun",
				level: 60,
				skillLevel: 1,
				ingredient: "AAA",
			}),
			"かいふく",
		);
		globalThis.localStorage.setItem(
			POKEDAY_BOX_STORAGE_KEY,
			serializeBoxEntries(
				[...boxItems, potMinun, vigorMinun].map((item) => ({
					item,
					enabled: true,
				})),
			),
		);
		globalThis.localStorage.setItem(
			POKEDAY_MANUAL_TEAMS_STORAGE_KEY,
			JSON.stringify({
				いあいぎりすき焼きカレー: [
					...boxItems.map((item) => item.serialize()),
					null,
				],
			}),
		);
		globalThis.localStorage.setItem(
			POKEDAY_POT_TEAMS_STORAGE_KEY,
			JSON.stringify({
				いあいぎりすき焼きカレー: [potMinun.serialize(), null],
			}),
		);
		globalThis.localStorage.setItem(
			POKEDAY_VIGOR_TEAMS_STORAGE_KEY,
			JSON.stringify({
				いあいぎりすき焼きカレー: [vigorMinun.serialize(), null],
			}),
		);
		saveCheckedRecipes(new Set(["いあいぎりすき焼きカレー"]));
		render(<PokedayApp />);
		openRecipeCard("いあいぎりすき焼きカレー");
		// 鍋枠：回復隊のマイナンからのクレジットは無く、鍋隊は
		// 実際に働く（必要量がそのまま残る）。
		const potBlock = await screen.findByTestId(
			"pot-crew-いあいぎりすき焼きカレー",
		);
		expect(potBlock.textContent).not.toMatch(/回復隊分 −[\d.]+/);
		expect(potBlock.textContent).toContain("1日 60個分の拡張が必要です");
		// 元気維持枠：鍋隊のマイナンの回復分が「鍋隊のマイナス分」
		// として出て、必要回復量の差し引きにも入る。
		const vigorBlock = await screen.findByTestId(
			"vigor-maintenance-いあいぎりすき焼きカレー",
		);
		expect(vigorBlock.textContent).toMatch(/鍋隊のマイナス分：合計 [\d.]+ポイント\/日/);
		expect(vigorBlock.textContent).toMatch(/鍋隊のマイナス分 −[\d.]+/);
		expect(vigorBlock.textContent).toContain("（鍋隊）");
		// 保存済みの回復隊マイナンは対象外として表示される。
		expect(vigorBlock.textContent).toContain(
			"（マイナスは鍋隊でのみ選択可・対象外）",
		);
	});

	test("フィールドを選ぶと好きなきのみと島ごとのボーナスが保存される", async () => {
		render(<PokedayApp />);
		await screen.findByText("みつあつめチョコワッフル");
		const pickField = async (label: string) => {
			// 前回のメニューが閉じて DOM から消えるまで待ってから
			// 開く（残っている listbox がラベル検索に引っかかるため）。
			await waitFor(() =>
				expect(screen.queryByRole("listbox")).toBeNull(),
			);
			fireEvent.mouseDown(
				screen.getByRole("combobox", { name: "フィールド" }),
			);
			const option = screen
				.getAllByRole("option")
				.find((el) => (el.textContent ?? "") === label);
			expect(option, `option: ${label}`).toBeDefined();
			fireEvent.click(option as HTMLElement);
		};
		const savedFieldSettings = () =>
			JSON.parse(
				globalThis.localStorage.getItem(FIELD_SETTINGS_STORAGE_KEY) ??
					"{}",
			) as {
				fieldIndex?: number;
				fieldBonusByField?: Record<string, number>;
			};
		const bonusInput = () =>
			screen.getByLabelText("フィールドボーナス (%)") as HTMLInputElement;

		// 既定は「指定なし」で、好きなきのみ・EX効果のUIは出ない。
		expect(screen.queryByLabelText("EXフィールドの効果")).toBeNull();
		expect(screen.queryByText(/みず・フェアリー・ひこう/)).toBeNull();

		// シアンの砂浜を選ぶと、固定の好きなきのみが表示され、
		// 選択が保存される。EX効果の選択は出ない。
		await pickField("シアンの砂浜");
		expect(screen.getByText(/みず・フェアリー・ひこう/)).toBeTruthy();
		expect(savedFieldSettings().fieldIndex).toBe(1);
		expect(screen.queryByLabelText("EXフィールドの効果")).toBeNull();

		// フィールドボーナスは島ごとに保持される。
		fireEvent.change(bonusInput(), { target: { value: "50" } });
		expect(savedFieldSettings().fieldBonusByField).toEqual({ "1": 50 });
		await pickField("指定なし");
		expect(bonusInput().value).toBe("95");
		await pickField("シアンの砂浜");
		expect(bonusInput().value).toBe("50");

		// EX フィールドでは好きなきのみと EX 効果の選択が出る。
		await pickField("ワカクサ本島 EX");
		expect(screen.getByLabelText("好きなきのみ（メイン）")).toBeTruthy();
		expect(screen.getByLabelText("EXフィールドの効果")).toBeTruthy();
		expect(savedFieldSettings().fieldIndex).toBe(7);
	});

	test("食材を「持ち越し」にすると基準の稼働日数が減り、設定が保存される", async () => {
		render(<PokedayApp />);
		await screen.findByText("みつあつめチョコワッフル");
		// 食材トグルはレシピ詳細の中にあるので、カードを開く。
		openRecipeCard("みつあつめチョコワッフル");
		// 基準の稼働日数は詳細の「合計稼働日数」行、効率は見出しの統計で見る。
		const daysBefore = cardTotalDays("みつあつめチョコワッフル").baseline;
		const efficiencyBefore = cardStatValue(
			"みつあつめチョコワッフル",
			"稼働効率（基準）",
		);

		const toggle = screen.getByLabelText(
			"みつあつめチョコワッフル honey collect toggle",
		) as HTMLInputElement;
		expect(toggle.checked).toBe(true);
		fireEvent.click(toggle);
		expect(toggle.checked).toBe(false);
		// ハチミツが持ち越しになり、基準の稼働日数が減って効率が上がる。
		expect(cardTotalDays("みつあつめチョコワッフル").baseline).not.toBe(
			daysBefore,
		);
		expect(
			cardStatValue("みつあつめチョコワッフル", "稼働効率（基準）"),
		).not.toBe(efficiencyBefore);
		expect(screen.getAllByText("持ち越し").length).toBeGreaterThan(0);
		expect(
			JSON.parse(
				globalThis.localStorage.getItem(
					POKEDAY_INGREDIENT_ENABLED_STORAGE_KEY,
				) ?? "{}",
			),
		).toEqual({ みつあつめチョコワッフル: { honey: false } });

		// 戻すと全 ON になり、保存キーからも消える。
		fireEvent.click(toggle);
		expect(toggle.checked).toBe(true);
		expect(cardTotalDays("みつあつめチョコワッフル").baseline).toBe(
			daysBefore,
		);
		expect(
			globalThis.localStorage.getItem(
				POKEDAY_INGREDIENT_ENABLED_STORAGE_KEY,
			),
		).toBe("{}");
	});

	test("食材からレシピを探す（逆引き）が表示される", async () => {
		render(<PokedayApp />);
		expect(
			await screen.findByText("食材からレシピを探す"),
		).toBeTruthy();
		// 閉じている間は中身を描画しない（unmountOnExit）ため、開いてから確認する。
		fireEvent.click(screen.getByText("食材からレシピを探す"));
		// ハチミツの行にチョコワッフル（×38・Lv1 25,484）が出る。
		expect(
			await screen.findByText("みつあつめチョコワッフル ×38（Lv1 25,484）"),
		).toBeTruthy();
		// ナッツの行には新レシピのタネばくだんナンカレーが出る。
		expect(
			screen.getByText("タネばくだんナンカレー ×15（Lv1 7,950）"),
		).toBeTruthy();
	});

	test("チーム選択で枠を変えると自分のチームの不足が変わり、自動に戻すで元に戻る", async () => {
		const entries = ["Venusaur", "Bewear", "Toxicroak", "Absol"].map(
			(pokemonName) => ({
				item: new PokemonBoxItem(
					new PokemonIv({
						pokemonName,
						level: 60,
						skillLevel: 1,
						ingredient: "AAA",
					}),
				),
				enabled: true,
			}),
		);
		globalThis.localStorage.setItem(
			POKEDAY_BOX_STORAGE_KEY,
			serializeBoxEntries(entries),
		);
		render(<PokedayApp />);
		await screen.findByText("みつあつめチョコワッフル");
		// 自分のチームは「自動編成」ボタンを押したときだけ組まれる。
		fireEvent.click(screen.getByRole("button", { name: "自動編成" }));

		// 詳細は開いたカードだけ描画されるので、チョコワッフルの
		// カードを開く。自分の稼働日数は詳細の「合計稼働日数」行、
		// 効率は見出しの統計で見る。
		openRecipeCard("みつあつめチョコワッフル");
		const ownDays = () => cardTotalDays("みつあつめチョコワッフル").own;
		const ownEfficiency = () =>
			cardStatValue("みつあつめチョコワッフル", "稼働効率（自分）");
		const picker = screen.getByTestId("team-picker-みつあつめチョコワッフル");
		const detailText = () =>
			(picker.parentElement as HTMLElement).textContent ?? "";
		// このボックスは3食分を24時間では集め切れないため、
		// 2026-12-11 の改訂で上限なしで解き直され、稼働日数
		// （自分）・効率（自分）が出る（「24時間を超えて計算」
		// の印付き）。詳細には24時間時点の不足が出る
		// （コーンの不足は 0.3個）。
		expect(ownDays()).toBe("4.41日（4日9時間50分）（24時間を超えて計算）");
		expect(ownEfficiency()).toBe("121,022");
		expect(detailText()).toContain("ワカクサコーン 0.3個");

		const slotComboboxes = () =>
			within(picker).getAllByRole("combobox");
		expect(slotComboboxes()).toHaveLength(5);
		expect(within(picker).queryByText("手動")).toBeNull();

		// 枠2（キテルグマ）と枠3（ドクロッグ）を「なし」にし、
		// フシギバナ＋アブソルの2匹だけの手動チームにする。
		const pickNone = (slotIndex: number) => {
			fireEvent.mouseDown(slotComboboxes()[slotIndex]!);
			fireEvent.click(screen.getByRole("option", { name: "なし" }));
		};
		pickNone(1);
		pickNone(2);

		// 手動チーム（フシギバナ＋アブソル）では不足が大きく変わる
		// （コーンの不足が 0.3個 → 83.4個）。日数・効率も上限なしで
		// 解き直した値に変わる。
		expect(ownDays()).toBe(
			"139.43日（139日10時間19分）（24時間を超えて計算）",
		);
		expect(ownEfficiency()).toBe("3,828");
		expect(detailText()).toContain("ワカクサコーン 83.4個");
		expect(within(picker).getByText("手動")).toBeTruthy();
		expect(
			JSON.parse(
				globalThis.localStorage.getItem(
					POKEDAY_MANUAL_TEAMS_STORAGE_KEY,
				) ?? "{}",
			)["みつあつめチョコワッフル"],
		).toHaveLength(5);

		// 自動に戻すとスナップショットのチームの値に戻り、手動表示が消える。
		fireEvent.click(within(picker).getByText("自動に戻す"));
		expect(ownDays()).toBe("4.41日（4日9時間50分）（24時間を超えて計算）");
		expect(ownEfficiency()).toBe("121,022");
		expect(detailText()).toContain("ワカクサコーン 0.3個");
		expect(within(picker).queryByText("手動")).toBeNull();
		expect(within(picker).queryByText("自動に戻す")).toBeNull();
		expect(
			globalThis.localStorage.getItem(POKEDAY_MANUAL_TEAMS_STORAGE_KEY),
		).toBe("{}");
	});

	test("おてつだいサポートSをセットしたスキルLv8のミュウをチームに入れても落ちない", async () => {
		// ミュウのスキルレベルは最大8だが、おてつだいサポートSの
		// 最大は7。スキル（メンバ依存）の計算がレベルを丸めずに上流へ
		// 渡して例外になり、画面がホワイトアウトした不具合の回帰。
		const mew = new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Mew",
				level: 60,
				skillLevel: 8,
				ingredient: "AAA",
				versatileSkill: "Extra Helpful S" as never,
			}),
		);
		const others = ["Venusaur", "Bewear", "Toxicroak", "Absol"].map(
			(pokemonName) =>
				new PokemonBoxItem(
					new PokemonIv({
						pokemonName,
						level: 60,
						skillLevel: 1,
						ingredient: "AAA",
					}),
				),
		);
		const entries = [mew, ...others].map((item) => ({
			item,
			enabled: true,
		}));
		globalThis.localStorage.setItem(
			POKEDAY_BOX_STORAGE_KEY,
			serializeBoxEntries(entries),
		);
		globalThis.localStorage.setItem(
			POKEDAY_MANUAL_TEAMS_STORAGE_KEY,
			JSON.stringify({
				"みつあつめチョコワッフル": [
					mew.serialize(),
					others[0]!.serialize(),
					others[1]!.serialize(),
					others[2]!.serialize(),
					null,
				],
			}),
		);
		render(<PokedayApp />);
		expect(await screen.findByText("みつあつめチョコワッフル")).toBeTruthy();
		// 詳細は開いたカードだけ描画されるので、チョコワッフルの
		// カードを開いてからチームを確認する。
		openRecipeCard("みつあつめチョコワッフル");
		const teamLabels = await screen.findAllByText(/自分のチーム：/);
		expect(teamLabels.length).toBeGreaterThan(0);
		const teamBlock = teamLabels
			.map((label) => label.parentElement as HTMLElement)
			.find(
				(block) =>
					within(block).queryByText(/ミュウ/) !== null &&
					within(block).queryByText(/フシギバナ/) !== null,
			);
		expect(teamBlock).toBeDefined();
		expect(teamBlock!.textContent).toContain("ミュウ Lv60");
		// チームの内訳（不足など）まで描画できていれば、例外で
		// ホワイトアウトしていない。なお反復モデルでは、この
		// 編成のミュウは割り当てが0時間になるため、チーム
		// ボーナス（スキル：+○○個）の行は出ない（発生源が
		// 稼働0ならボーナスは0）。レベルの丸め自体の検証は
		// box.test.ts の計算レベルで行っている。
		expect(teamBlock!.textContent).toContain("不足");
	});

	test("基準ポケモンの内訳は最初は閉じていて、開くと個数/日が出る", async () => {
		const entries = ["Venusaur", "Bewear", "Toxicroak", "Absol"].map(
			(pokemonName) => ({
				item: new PokemonBoxItem(
					new PokemonIv({
						pokemonName,
						level: 60,
						skillLevel: 1,
						ingredient: "AAA",
					}),
				),
				enabled: true,
			}),
		);
		globalThis.localStorage.setItem(
			POKEDAY_BOX_STORAGE_KEY,
			serializeBoxEntries(entries),
		);
		render(<PokedayApp />);
		await screen.findByText("みつあつめチョコワッフル");
		// 詳細は開いたカードだけ描画されるので、チョコワッフルの
		// カードを開いてからピッカーを確認する。
		openRecipeCard("みつあつめチョコワッフル");
		// 本隊（自分のチーム＋チーム選択）が折り畳みセクションに
		// 入ったため、ピッカーの親要素では詳細全体を指せない。
		// カード全体を範囲にする。
		const detail = recipeCard("みつあつめチョコワッフル");
		const accordion = within(detail)
			.getByText("基準ポケモン")
			.closest(".MuiAccordion-root") as HTMLElement;
		// 閉じている間は中身を描画しない（unmountOnExit）ため、
		// 個数/日 の表記はまだ出ていない。
		expect(within(accordion).queryByText(/個\/日/)).toBeNull();
		// 開くと、基準ポケモンの顔と「食材アイコン＋個数/日」が出る。
		fireEvent.click(within(accordion).getByText("基準ポケモン"));
		expect(
			(await within(accordion).findAllByText(/個\/日/)).length,
		).toBeGreaterThan(0);
	});

	test("必要時間が0のメンバーは「編成不要」と表示される", async () => {
		// ピカチュウはチョコワッフルの食材を1つも持って来られない。
		const entries = ["Venusaur", "Bewear", "Toxicroak", "Absol", "Pikachu"].map(
			(pokemonName) => ({
				item: new PokemonBoxItem(
					new PokemonIv({
						pokemonName,
						level: 60,
						skillLevel: 1,
						ingredient: "AAA",
					}),
				),
				enabled: true,
			}),
		);
		globalThis.localStorage.setItem(
			POKEDAY_BOX_STORAGE_KEY,
			serializeBoxEntries(entries),
		);
		// 5匹全員の手動チームにする。
		globalThis.localStorage.setItem(
			POKEDAY_MANUAL_TEAMS_STORAGE_KEY,
			JSON.stringify({
				みつあつめチョコワッフル: entries.map((entry) =>
					entry.item.serialize(),
				),
			}),
		);
		render(<PokedayApp />);
		await screen.findByText("みつあつめチョコワッフル");
		// 詳細は開いたカードだけ描画されるので、チョコワッフルの
		// カードを開いてからピッカーを確認する。
		openRecipeCard("みつあつめチョコワッフル");
		const picker = screen.getByTestId("team-picker-みつあつめチョコワッフル");
		const detail = picker.parentElement as HTMLElement;
		expect(within(detail).getAllByText(/ピカチュウ/).length).toBeGreaterThan(0);
		expect(within(detail).getByText("編成不要")).toBeTruthy();
		// 他のメンバーには必要時間（何日（何時間））が出る。
		// 24時間では集め切れない編成なので、上限なしで解き直した
		// 24時間超の時間が出るメンバーがいる。
		expect(detail.textContent).toMatch(/\d+\.\d+日（2[5-9]\.\d時間）/);
	});
});

describe("PokedayApp モバイル表示（狭い画面）", () => {
	beforeEach(() => {
		globalThis.localStorage.clear();
		stubMatchMedia(true);
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	test("レシピカードが表示され、広い画面と同じ値が出る", async () => {
		const entries = ["Venusaur", "Bewear", "Toxicroak", "Absol"].map(
			(pokemonName) => ({
				item: new PokemonBoxItem(
					new PokemonIv({
						pokemonName,
						level: 60,
						skillLevel: 1,
						ingredient: "AAA",
					}),
				),
				enabled: true,
			}),
		);
		globalThis.localStorage.setItem(
			POKEDAY_BOX_STORAGE_KEY,
			serializeBoxEntries(entries),
		);
		render(<PokedayApp />);
		// 横長の表は出ない。カードの「稼働効率（自分）」ラベルは
		// 初期表示分（チェックしたものだけ＝初期チェック9品）だけ出る。
		expect(await screen.findByText("しんりょくアボカドグラタン")).toBeTruthy();
		expect(screen.queryByText("合計稼働日数（自分）")).toBeNull();
		expect(screen.getAllByText("稼働効率（自分）")).toHaveLength(9);
		// 自分のチームは「自動編成」ボタンを押したときだけ組まれる。
		fireEvent.click(screen.getByRole("button", { name: "自動編成" }));
		// みつあつめチョコワッフルのカードには、広い画面と同じ自分の値が出る。
		// 3食分は24時間で集め切れないが、2026-12-11 の改訂で
		// 上限なしで解き直されるため、効率（自分）にも数値が出る。
		expect(
			cardStatValue("みつあつめチョコワッフル", "稼働効率（自分）"),
		).toBe("121,022");
		// カードを開くとチームとピッカーが出る。
		fireEvent.click(screen.getByText("みつあつめチョコワッフル"));
		expect(
			await screen.findByTestId("team-picker-みつあつめチョコワッフル"),
		).toBeTruthy();
		expect(screen.getAllByText(/自分のチーム：/).length).toBeGreaterThan(0);
		expect(screen.getAllByText(/フシギバナ/).length).toBeGreaterThan(0);
	});
});

describe("PokedayApp のボックス編集", () => {
	beforeEach(() => {
		globalThis.localStorage.clear();
	});

	test("ボックスの編集で手動チームが維持され、不足がリロードなしで変わる", async () => {
		const entries: BoxEntry[] = ["Venusaur", "Bewear", "Toxicroak", "Absol"].map(
			(pokemonName) => ({
				item: new PokemonBoxItem(
					new PokemonIv({
						pokemonName,
						level: 60,
						skillLevel: 1,
						ingredient: "AAA",
					}),
				),
				enabled: true,
			}),
		);
		globalThis.localStorage.setItem(
			POKEDAY_BOX_STORAGE_KEY,
			serializeBoxEntries(entries),
		);
		// みつあつめチョコワッフルをフシギバナ＋アブソルの手動チームにする。
		globalThis.localStorage.setItem(
			POKEDAY_MANUAL_TEAMS_STORAGE_KEY,
			JSON.stringify({
				みつあつめチョコワッフル: [
					entries[0]!.item.serialize(),
					entries[3]!.item.serialize(),
					null,
					null,
					null,
				],
			}),
		);
		render(<PokedayApp />);
		await screen.findByText("みつあつめチョコワッフル");

		// 詳細は開いたカードだけ描画されるので、チョコワッフルの
		// カードを開く。ピッカーは再描画で差し替わることがあるため
		// 都度取り直す。
		openRecipeCard("みつあつめチョコワッフル");
		const picker = () =>
			screen.getByTestId("team-picker-みつあつめチョコワッフル");
		const detailText = () =>
			(picker().parentElement as HTMLElement).textContent ?? "";
		const ownEfficiency = () =>
			cardStatValue("みつあつめチョコワッフル", "稼働効率（自分）");
		// 手動チーム（フシギバナ＋アブソル）は3食分を24時間で集め
		// 切れないため、上限なしで解き直した効率が出て、詳細に
		// 24時間時点の不足が出る（ハチミツの不足は 16.9個）。
		expect(ownEfficiency()).toBe("3,828");
		expect(detailText()).toContain("あまいミツ 16.9個");
		expect(within(picker()).getByText("手動")).toBeTruthy();

		// ボックス一覧でフシギバナを編集し、Lv60 → Lv30 にする。
		// 編集フォームは即時保存方式なので、保存ボタンは押さず、
		// レベルを変えた瞬間に保存・再計算される前提で確認する
		// （旧「保存ボタンで保存」前提から書き換え）。
		const listAccordion = screen
			.getByRole("button", { name: /一覧（/ })
			.closest(".MuiAccordion-root") as HTMLElement;
		const boxTable = within(listAccordion).getByRole("table");
		const venusaurRow = within(boxTable)
			.getByText("フシギバナ")
			.closest("tr") as HTMLElement;
		fireEvent.click(
			within(venusaurRow).getByRole("button", { name: "編集" }),
		);
		const form = screen.getByTestId("box-edit-form");
		fireEvent.change(within(form).getByLabelText("レベル"), {
			target: { value: "30" },
		});

		// リロードなしで再計算され、手動チームのまま不足が変わる
		// （フシギバナのレベルが下がり、ハチミツの不足が増える）。
		const editedVenusaur = updateBoxEntry(entries[0]!, {
			...boxEntryToFormValues(entries[0]!),
			level: 30,
		});
		const recipe = pokedayRecipeGroups
			.flatMap((group) => group.recipes)
			.find((r) => r.name === "みつあつめチョコワッフル")!;
		const expected = calculateBoxRecipeResult({
			items: entries.map((entry) => entry.item),
			recipe,
			// UI の既定値（レシピLv70・フィールド95）と同じ条件で期待値を出す。
			parameter: createStrengthParameter({
				recipeLevel: 70,
				fieldBonus: 95,
				event: "none",
				isEnergyAlwaysFull: true,
				sleepScore: 100,
			}),
			helpParameter: createPokedayHelpParameterWith({
				helpBonusCount: 0,
				baseParameter: { event: "none" },
			}),
			mealCount: 3,
			team: [editedVenusaur.item, entries[3]!.item],
		});
		expect(expected.exceedsDayLimit).toBe(true);
		const expectedHoneyShortfall = expected.shortfall.find(
			(entry) => entry.name === "honey",
		);
		expect(expectedHoneyShortfall?.count ?? 0).toBeGreaterThan(16.9);
		expect(ownEfficiency()).toBe(
			Math.round(expected.energyPerDay ?? 0).toLocaleString("ja-JP"),
		);
		expect(detailText()).not.toContain("あまいミツ 16.9個");
		expect(detailText()).toContain("不足します");
		expect(within(picker()).getByText("手動")).toBeTruthy();

		// 手動チームの参照が編集後のシリアライズ文字列に移行している。
		const savedTeams = JSON.parse(
			globalThis.localStorage.getItem(POKEDAY_MANUAL_TEAMS_STORAGE_KEY) ??
				"{}",
		) as Record<string, (string | null)[]>;
		expect(savedTeams["みつあつめチョコワッフル"]?.[0]).toBe(
			editedVenusaur.item.serialize(),
		);
		// ボックスの保存も編集後の値になっている。
		const savedBox = JSON.parse(
			globalThis.localStorage.getItem(POKEDAY_BOX_STORAGE_KEY) ?? "[]",
		) as { s: string }[];
		expect(savedBox[0]?.s).toBe(editedVenusaur.item.serialize());
	});
});

describe("PokedayApp のピッカー内編集", () => {
	beforeEach(() => {
		globalThis.localStorage.clear();
	});

	function seedBox(): BoxEntry[] {
		const entries: BoxEntry[] = [
			"Venusaur",
			"Bewear",
			"Toxicroak",
			"Absol",
		].map((pokemonName) => ({
			item: new PokemonBoxItem(
				new PokemonIv({
					pokemonName,
					level: 60,
					skillLevel: 1,
					ingredient: "AAA",
				}),
			),
			enabled: true,
		}));
		globalThis.localStorage.setItem(
			POKEDAY_BOX_STORAGE_KEY,
			serializeBoxEntries(entries),
		);
		return entries;
	}

	/** ピッカー内の枠 Select の combobox を開く。要素は再描画で
	 * 差し替わるため、その都度取り直す（枠ラベルの探し方は既存の
	 * 並び順テストと同じ方式）。ダイアログを閉じた直後は Modal の
	 * aria-hidden が残って combobox が不可視扱いになることがある
	 * ため、waitFor で取得できるまで待つ。 */
	async function openSlotMenu(container: HTMLElement, slotLabel: string) {
		const labelEl = within(container)
			.getAllByText(slotLabel)
			.find((el) => el.tagName === "LABEL") as HTMLElement;
		const control = labelEl.closest(
			".MuiFormControl-root",
		) as HTMLElement;
		const combobox = await waitFor(() =>
			within(control).getByRole("combobox"),
		);
		fireEvent.mouseDown(combobox);
	}

	test("本隊ピッカーの候補の編集ボタンから即時保存でき、選択は変わらない", async () => {
		seedBox();
		render(<PokedayApp />);
		await screen.findByText("みつあつめチョコワッフル");
		openRecipeCard("みつあつめチョコワッフル");
		const picker = () =>
			screen.getByTestId("team-picker-みつあつめチョコワッフル");

		// 枠1の候補一覧を開き、フシギバナ（Lv60）の編集ボタンを押す。
		await openSlotMenu(picker(), "枠1");
		const editButton = screen.getByRole("button", {
			name: "フシギバナを編集",
		});
		expect(
			editButton.closest('[role="option"]')?.textContent,
		).toContain("Lv60");
		fireEvent.click(editButton);

		// メニューは閉じ、編集ダイアログが開く。編集ボタンのクリック
		// では選択は発動しない（手動チームにならない）。
		expect(screen.queryByRole("listbox")).toBeNull();
		const form = await screen.findByTestId("box-edit-form");
		expect(within(picker()).queryByText("手動")).toBeNull();
		const manualTeams = JSON.parse(
			globalThis.localStorage.getItem(POKEDAY_MANUAL_TEAMS_STORAGE_KEY) ??
				"{}",
		) as Record<string, unknown>;
		expect(manualTeams["みつあつめチョコワッフル"]).toBeUndefined();

		// 編集フォームは即時保存方式：レベルを変えた瞬間にボックス
		// データ（localStorage）へ保存される。
		fireEvent.change(within(form).getByLabelText("レベル"), {
			target: { value: "70" },
		});
		const savedVenusaur = loadBoxEntries().find(
			(entry) => entry.item.iv.pokemonName === "Venusaur",
		);
		expect(savedVenusaur?.item.iv.level).toBe(70);

		// 「閉じる」でダイアログを閉じ、ピッカーを再度開くと候補の
		// レベル表示が Lv70 に更新されている。
		fireEvent.click(within(form).getByRole("button", { name: "閉じる" }));
		expect(screen.queryByTestId("box-edit-form")).toBeNull();
		await openSlotMenu(picker(), "枠1");
		expect(
			screen
				.getByRole("button", { name: "フシギバナを編集" })
				.closest('[role="option"]')?.textContent,
		).toContain("Lv70");
	});

	test("すきま隊ピッカーの候補もその場で編集でき、選択は変わらない", async () => {
		seedBox();
		render(<PokedayApp />);
		await screen.findByText("みつあつめチョコワッフル");
		openRecipeCard("みつあつめチョコワッフル");
		// すきま隊ピッカーは枠ラベルが「すきま隊1」形式で、セクション
		// （filler-crew-…）の中にある。
		const fillerSection = await screen.findByTestId(
			"filler-crew-みつあつめチョコワッフル",
		);
		await openSlotMenu(fillerSection, "すきま隊1");
		fireEvent.click(
			screen.getByRole("button", { name: "ドクロッグを編集" }),
		);
		expect(screen.queryByRole("listbox")).toBeNull();
		const form = await screen.findByTestId("box-edit-form");
		// 選択は発動していない（すきま隊の保存は空のまま）。
		const fillerTeams = JSON.parse(
			globalThis.localStorage.getItem(POKEDAY_FILLER_TEAMS_STORAGE_KEY) ??
				"{}",
		) as Record<string, unknown>;
		expect(fillerTeams["みつあつめチョコワッフル"]).toBeUndefined();

		// スキルレベルを変えた瞬間に保存される。
		fireEvent.change(within(form).getByLabelText("スキルレベル"), {
			target: { value: "3" },
		});
		const savedToxicroak = loadBoxEntries().find(
			(entry) => entry.item.iv.pokemonName === "Toxicroak",
		);
		expect(savedToxicroak?.item.iv.skillLevel).toBe(3);
		fireEvent.click(within(form).getByRole("button", { name: "閉じる" }));
		expect(screen.queryByTestId("box-edit-form")).toBeNull();
	});
});

describe("PokedayApp の自動編成ボタン", () => {
	beforeEach(() => {
		globalThis.localStorage.clear();
	});

	const WAFFLE = "みつあつめチョコワッフル";

	function seedBox() {
		const entries: BoxEntry[] = ["Venusaur", "Bewear", "Toxicroak", "Absol"].map(
			(pokemonName) => ({
				item: new PokemonBoxItem(
					new PokemonIv({
						pokemonName,
						level: 60,
						skillLevel: 1,
						ingredient: "AAA",
					}),
				),
				enabled: true,
			}),
		);
		globalThis.localStorage.setItem(
			POKEDAY_BOX_STORAGE_KEY,
			serializeBoxEntries(entries),
		);
		return entries;
	}

	/** チョコワッフルのカード見出しに出る「稼働効率（自分）」。 */
	function waffleOwnEfficiency() {
		return cardStatValue(WAFFLE, "稼働効率（自分）");
	}

	/** チョコワッフルのカード詳細に出る合計稼働日数（自分）。
	 * 詳細は開いたカードだけ描画されるため、先に開いておくこと。 */
	function waffleOwnDays() {
		return cardTotalDays(WAFFLE).own;
	}

	/** チョコワッフルのカード詳細に出る合計稼働日数（基準）。 */
	function waffleBaselineDays() {
		return cardTotalDays(WAFFLE).baseline;
	}

	/** チョコワッフルの「自分のチーム」表示ブロック。
	 * ピッカー（レシピ固有の testid）と同じ詳細ブロック内から探す。 */
	function waffleTeamBlock() {
		const picker = screen.getByTestId(`team-picker-${WAFFLE}`);
		const detail = picker.parentElement as HTMLElement;
		const label = within(detail).queryByText(/自分のチーム：/);
		return (label?.parentElement as HTMLElement | null) ?? undefined;
	}

	function pressAutoTeam() {
		fireEvent.click(screen.getByRole("button", { name: "自動編成" }));
	}

	test("(a) ボタンを押す前は自分の欄が「—」で、チームも組まれない", async () => {
		seedBox();
		render(<PokedayApp />);
		await screen.findByText(WAFFLE);
		expect(screen.getByRole("button", { name: "自動編成" })).toBeTruthy();
		// 合計稼働日数（自分）・稼働効率（自分）はプレースホルダ。
		// 詳細は開いたカードだけ描画されるので、カードを開いて確認する
		// （チームが無い間は、開いても「自分のチーム」は出ない）。
		openRecipeCard(WAFFLE);
		expect(waffleOwnDays()).toBe("—");
		expect(waffleOwnEfficiency()).toBe("—");
		expect(screen.queryAllByText(/自分のチーム：/)).toHaveLength(0);
		// スナップショットはまだ保存されていない（空のまま）。
		expect(
			JSON.parse(
				globalThis.localStorage.getItem(
					POKEDAY_AUTO_TEAMS_STORAGE_KEY,
				) ?? "{}",
			),
		).toEqual({});
	});

	test("(b) ボタンを押すとチームが組まれ、スナップショットが保存される", async () => {
		seedBox();
		render(<PokedayApp />);
		await screen.findByText(WAFFLE);
		pressAutoTeam();
		openRecipeCard(WAFFLE);
		// このボックスは3食分を24時間では集め切れないため、
		// 2026-12-11 の改訂で上限なしで解き直され、自分の欄にも
		// 日数・効率が出る（詳細には24時間時点の不足が出る）。
		expect(waffleOwnDays()).toBe("4.41日（4日9時間50分）（24時間を超えて計算）");
		expect(waffleOwnEfficiency()).toBe("121,022");
		expect(waffleTeamBlock()).toBeDefined();
		expect(waffleTeamBlock()?.textContent).toContain("24時間時点ではあと");
		const saved = JSON.parse(
			globalThis.localStorage.getItem(POKEDAY_AUTO_TEAMS_STORAGE_KEY) ??
				"{}",
		) as Record<string, { members: string[]; ingredients: string[] }>;
		expect(saved[WAFFLE]?.members).toHaveLength(4);
		expect(saved[WAFFLE]?.ingredients).toEqual([
			"honey",
			"corn",
			"oil",
			"cacao",
		]);
	});

	test("(b2) ボタンを押すと鍋・チャンス・回復・すきま隊の要員も自動で決まる", async () => {
		const entries = seedBox();
		const extra = (pokemonName: string, skillLevel = 1) => ({
			item: new PokemonBoxItem(
				new PokemonIv({
					pokemonName,
					level: 60,
					skillLevel,
					ingredient: "AAA",
				}),
			),
			enabled: true,
		});
		const magnezone = extra("Magnezone");
		const dedenne = extra("Dedenne", 6);
		const gardevoir = extra("Gardevoir");
		globalThis.localStorage.setItem(
			POKEDAY_BOX_STORAGE_KEY,
			serializeBoxEntries([...entries, magnezone, dedenne, gardevoir]),
		);
		render(<PokedayApp />);
		await screen.findByText(WAFFLE);
		pressAutoTeam();

		// 鍋隊：候補はジバコイルだけなので、ワッフルの鍋隊に
		// ジバコイルが保存される。
		const potTeams = JSON.parse(
			globalThis.localStorage.getItem(POKEDAY_POT_TEAMS_STORAGE_KEY) ??
				"{}",
		) as Record<string, (string | null)[]>;
		expect(potTeams[WAFFLE]).toContain(magnezone.item.serialize());
		// チャンス隊：デデンネが保存される（目標回数は既定の3）。
		const chanceTeams = JSON.parse(
			globalThis.localStorage.getItem(
				POKEDAY_CHANCE_TEAMS_STORAGE_KEY,
			) ?? "{}",
		) as Record<string, { slots: (string | null)[]; targetActivations: number }>;
		expect(chanceTeams[WAFFLE]?.slots).toContain(
			dedenne.item.serialize(),
		);
		expect(chanceTeams[WAFFLE]?.targetActivations).toBe(3);
		// 回復隊：サーナイトが保存される。
		const vigorTeams = JSON.parse(
			globalThis.localStorage.getItem(POKEDAY_VIGOR_TEAMS_STORAGE_KEY) ??
				"{}",
		) as Record<string, (string | null)[]>;
		expect(vigorTeams[WAFFLE]).toContain(gardevoir.item.serialize());
		// すきま隊の設定も全レシピぶん作られる（両枠とも自動）。
		const fillerTeams = JSON.parse(
			globalThis.localStorage.getItem(
				POKEDAY_FILLER_TEAMS_STORAGE_KEY,
			) ?? "{}",
		) as Record<string, { slots: (string | null)[]; modes: string[] }>;
		expect(fillerTeams[WAFFLE]?.modes).toEqual(["auto", "auto"]);

		// カードを開くと、鍋要員ブロックにジバコイルが出る。
		openRecipeCard(WAFFLE);
		expect(
			(await screen.findAllByText(/ジバコイル/)).length,
		).toBeGreaterThan(0);
	});

	test("(c) 押した後に食材をOFF/ONしても自分のチームと数値は変わらない（基準は変わる）", async () => {
		seedBox();
		render(<PokedayApp />);
		await screen.findByText(WAFFLE);
		pressAutoTeam();
		openRecipeCard(WAFFLE);
		const ownDays = waffleOwnDays();
		const ownEfficiency = waffleOwnEfficiency();
		const baselineDays = waffleBaselineDays();

		const toggle = screen.getByLabelText(
			`${WAFFLE} honey collect toggle`,
		) as HTMLInputElement;
		fireEvent.click(toggle);
		expect(toggle.checked).toBe(false);
		// 基準は持ち越し分だけ変わるが、自分はスナップショットのまま。
		expect(waffleBaselineDays()).not.toBe(baselineDays);
		expect(waffleOwnDays()).toBe(ownDays);
		expect(waffleOwnEfficiency()).toBe(ownEfficiency);
		expect(waffleTeamBlock()).toBeDefined();

		// ONに戻しても自分の数値は元のまま。
		fireEvent.click(toggle);
		expect(waffleOwnDays()).toBe(ownDays);
		expect(waffleOwnEfficiency()).toBe(ownEfficiency);
	});

	test("(d) 押した後にボックスを編集してもチームは組み直されない（不足だけ変わる）", async () => {
		const entries = seedBox();
		render(<PokedayApp />);
		await screen.findByText(WAFFLE);
		pressAutoTeam();
		openRecipeCard(WAFFLE);
		const blockTextBefore = waffleTeamBlock()?.textContent ?? "";
		expect(blockTextBefore).toContain("あまいミツ 16.9個");

		// フシギバナを Lv60 → Lv30 に編集する。編集フォームは即時
		// 保存方式なので、レベルを変えた瞬間に保存される（旧「保存
		// ボタンで保存」前提から書き換え）。
		const listAccordion = screen
			.getByRole("button", { name: /一覧（/ })
			.closest(".MuiAccordion-root") as HTMLElement;
		const boxTable = within(listAccordion).getByRole("table");
		const venusaurRow = within(boxTable)
			.getByText("フシギバナ")
			.closest("tr") as HTMLElement;
		fireEvent.click(
			within(venusaurRow).getByRole("button", { name: "編集" }),
		);
		const form = screen.getByTestId("box-edit-form");
		fireEvent.change(within(form).getByLabelText("レベル"), {
			target: { value: "30" },
		});

		// メンバーは4匹のまま（組み直しも、編集した個体の脱落もない）。
		const block = waffleTeamBlock();
		expect(block).toBeDefined();
		for (const name of ["フシギバナ", "キテルグマ", "ドクロッグ", "アブソル"]) {
			expect(
				within(block!).queryByText(new RegExp(name)),
			).not.toBeNull();
		}
		// 供給量が下がった分、不足は増える（＝編集は計算に効いている）。
		expect(block!.textContent).not.toBe(blockTextBefore);
		expect(block!.textContent).not.toContain("あまいミツ 16.9個");
		// 日数も上限なしで解き直した値のまま出続ける。
		expect(waffleOwnDays()).toContain("（24時間を超えて計算）");
		// スナップショットの参照は編集後の個体に移行している。
		const editedVenusaur = updateBoxEntry(entries[0]!, {
			...boxEntryToFormValues(entries[0]!),
			level: 30,
		});
		const saved = JSON.parse(
			globalThis.localStorage.getItem(POKEDAY_AUTO_TEAMS_STORAGE_KEY) ??
				"{}",
		) as Record<string, { members: string[] }>;
		expect(saved[WAFFLE]?.members).toContain(
			editedVenusaur.item.serialize(),
		);
		expect(saved[WAFFLE]?.members).toHaveLength(4);
	});

	test("(e) もう一度押すと、その時点の状態で組み直される", async () => {
		seedBox();
		render(<PokedayApp />);
		await screen.findByText(WAFFLE);
		pressAutoTeam();
		openRecipeCard(WAFFLE);
		expect(waffleOwnDays()).toBe("4.41日（4日9時間50分）（24時間を超えて計算）");
		const shortfallLineBefore = within(waffleTeamBlock()!).getByText(/不足/);
		expect(shortfallLineBefore.textContent).toContain("あまいミツ");

		// ハニーを「持ち越し」にしてから押し直すと、ハニー抜きで
		// 組み直されて不足の顔ぶれが変わり、スナップショットも更新される。
		const toggle = screen.getByLabelText(
			`${WAFFLE} honey collect toggle`,
		) as HTMLInputElement;
		fireEvent.click(toggle);
		pressAutoTeam();
		expect(waffleOwnDays()).toContain("（24時間を超えて計算）");
		const shortfallLineAfter = within(waffleTeamBlock()!).getByText(/不足/);
		expect(shortfallLineAfter.textContent).not.toContain("あまいミツ");
		expect(shortfallLineAfter.textContent).toContain("ワカクサコーン");
		const saved = JSON.parse(
			globalThis.localStorage.getItem(POKEDAY_AUTO_TEAMS_STORAGE_KEY) ??
				"{}",
		) as Record<string, { members: string[]; ingredients: string[] }>;
		expect(saved[WAFFLE]?.ingredients).toEqual(["corn", "oil", "cacao"]);
	});

	test("(f) スナップショットのメンバーを削除すると、その1匹だけが外れる", async () => {
		seedBox();
		render(<PokedayApp />);
		await screen.findByText(WAFFLE);
		pressAutoTeam();
		openRecipeCard(WAFFLE);
		expect(waffleTeamBlock()).toBeDefined();

		// ボックス一覧でアブソルを削除する。
		const listAccordion = screen
			.getByRole("button", { name: /一覧（/ })
			.closest(".MuiAccordion-root") as HTMLElement;
		const boxTable = within(listAccordion).getByRole("table");
		const absolRow = within(boxTable)
			.getByText("アブソル")
			.closest("tr") as HTMLElement;
		fireEvent.click(
			within(absolRow).getByRole("button", { name: "削除" }),
		);

		// チョコワッフルのチームは残り3匹になり、アブソルだけが外れる。
		const block = waffleTeamBlock();
		expect(block).toBeDefined();
		expect(within(block!).queryByText(/アブソル/)).toBeNull();
		for (const name of ["フシギバナ", "キテルグマ", "ドクロッグ"]) {
			expect(
				within(block!).queryByText(new RegExp(name)),
			).not.toBeNull();
		}
		const saved = JSON.parse(
			globalThis.localStorage.getItem(POKEDAY_AUTO_TEAMS_STORAGE_KEY) ??
				"{}",
		) as Record<string, { members: string[] }>;
		expect(saved[WAFFLE]?.members).toHaveLength(3);
	});
});

describe("PokedayApp のボックスプロファイル", () => {
	beforeEach(() => {
		globalThis.localStorage.clear();
	});

	test("計算方法ボタンで解説ダイアログが開く", async () => {
		render(<PokedayApp />);
		fireEvent.click(screen.getByRole("button", { name: "計算方法" }));
		expect(
			await screen.findByRole("heading", { name: "計算方法" }),
		).not.toBeNull();
		expect(
			screen.getByRole("heading", { name: "3. pokeday 側の当てはめ" }),
		).not.toBeNull();
	}, 30000);

	test("複製して切り替えてもボックスがプロファイルごとに保持される", async () => {		const entries: BoxEntry[] = [
			{
				item: new PokemonBoxItem(
					new PokemonIv({
						pokemonName: "Venusaur",
						level: 60,
						skillLevel: 1,
						ingredient: "AAA",
					}),
				),
				enabled: true,
			},
		];
		globalThis.localStorage.setItem(
			POKEDAY_BOX_STORAGE_KEY,
			serializeBoxEntries(entries),
		);
		render(<PokedayApp />);
		await screen.findByText(/食材シミュ/);
		const boxSelect = screen
			.getAllByRole("combobox")
			.find((el) => el.textContent?.includes("ボックス"))!;
		expect(boxSelect).toBeDefined();
		expect(boxSelect.textContent).toContain("ボックス1");

		// 複製すると「ボックス1 のコピー」がアクティブになり、
		// 中身（フシギバナ）も引き継がれる。
		fireEvent.click(screen.getByRole("button", { name: "ボックスを複製" }));
		expect(boxSelect.textContent).toContain("ボックス1 のコピー");
		expect(loadBoxEntries().map((e) => e.item.iv.pokemonName)).toEqual([
			"Venusaur",
		]);
		const profiles = JSON.parse(
			globalThis.localStorage.getItem("PokedayProfiles") ?? "{}",
		) as { profiles: { id: string; name: string }[]; activeId: string };
		expect(profiles.profiles.map((p) => p.name)).toEqual([
			"ボックス1",
			"ボックス1 のコピー",
		]);

		// 追加すると空のボックスに切り替わる。
		fireEvent.click(screen.getByRole("button", { name: "ボックスを追加" }));
		expect(boxSelect.textContent).toContain("ボックス2");
		expect(loadBoxEntries()).toEqual([]);

		// 最初のボックスに戻るとフシギバナが戻る。
		fireEvent.mouseDown(boxSelect);
		fireEvent.click(screen.getByRole("option", { name: "ボックス1" }));
		expect(boxSelect.textContent).toContain("ボックス1");
		expect(loadBoxEntries().map((e) => e.item.iv.pokemonName)).toEqual([
			"Venusaur",
		]);
		// アプリ全体の描画が重い環境では既定の5秒を超えるため、
		// このテストだけ制限を緩める（既知のスモークテストと同じ事情）。
	}, 30000);

	test("レシピをカテゴリと食材で絞り込める", async () => {
		render(<PokedayApp />);
		// 初期表示は「チェックしたものだけ」が ON で9品。
		// OFF にすると全81品になる。
		expect(await screen.findByText("9品を表示中")).toBeTruthy();
		fireEvent.click(screen.getByLabelText("チェックしたものだけ"));
		expect(await screen.findByText("81品を表示中")).toBeTruthy();

		const groupAccordion = (title: string) =>
			[...document.querySelectorAll(".MuiAccordion-root")].find((el) =>
				el
					.querySelector(".MuiAccordionSummary-root")
					?.textContent?.includes(title),
			);
		const pickOption = (label: string) => {
			const option = screen
				.getAllByRole("option")
				.find((el) => (el.textContent ?? "").includes(label));
			expect(option, `option: ${label}`).toBeDefined();
			fireEvent.click(option as HTMLElement);
		};

		// カテゴリでサラダだけに絞る（27品）。
		fireEvent.mouseDown(screen.getByLabelText("カテゴリ"));
		pickOption("サラダ");
		expect(await screen.findByText("27品を表示中")).toBeTruthy();
		expect(groupAccordion("カレー・シチュー")).toBeUndefined();
		const salad = groupAccordion("サラダ");
		expect(salad).toBeDefined();
		expect(
			within(salad as HTMLElement).getByText("あんみんトマトサラダ"),
		).toBeTruthy();

		// 食材（あまいミツ）でさらに絞る。サラダでミツを使うのは1品だけ。
		fireEvent.mouseDown(screen.getByLabelText("食材"));
		pickOption("あまいミツ");
		expect(await screen.findByText("1品を表示中")).toBeTruthy();
		expect(
			within(salad as HTMLElement).getByText("めいそうスイートサラダ"),
		).toBeTruthy();
		// アプリ全体の描画が重い環境では既定の5秒を超えるため制限を緩める。
	}, 30000);

	test("レシピをチェックして、チェックしたものだけに絞り込める", async () => {
		// 空の集合を保存済みにしておく（保存値がある場合は初期チェック
		// より保存値が優先される）。
		saveCheckedRecipes(new Set());
		render(<PokedayApp />);

		const checkedOnlySwitch = screen.getByLabelText("チェックしたものだけ");

		// 「チェックしたものだけ」は初期 ON。チェックが0件だと、
		// 空であることが分かる表示になる。
		expect(await screen.findByText("0品を表示中")).toBeTruthy();
		expect(screen.getByText(/チェックした料理がありません/)).toBeTruthy();
		fireEvent.click(checkedOnlySwitch);
		expect(await screen.findByText("81品を表示中")).toBeTruthy();

		// 星でチェックすると保存され、絞り込みでその1品だけになる。
		fireEvent.click(
			screen.getByRole("button", {
				name: "とびはねるカレーうどん をチェックする",
			}),
		);
		expect(loadCheckedRecipes()).toEqual(new Set(["とびはねるカレーうどん"]));
		fireEvent.click(checkedOnlySwitch);
		expect(await screen.findByText("1品を表示中")).toBeTruthy();
		expect(screen.getByText("とびはねるカレーうどん")).toBeTruthy();
		expect(screen.queryByText("ニンジャカレー")).toBeNull();

		// チェックを外すと絞り込み結果は空に戻る。
		fireEvent.click(
			screen.getByRole("button", {
				name: "とびはねるカレーうどん のチェックを外す",
			}),
		);
		expect(loadCheckedRecipes()).toEqual(new Set());
		expect(await screen.findByText("0品を表示中")).toBeTruthy();
		// アプリ全体の描画が重い環境では既定の5秒を超えるため制限を緩める。
	}, 30000);

	test("初期表示は9品だけが計算され、絞り込みを外しても表示中の値は変わらない", async () => {
		render(<PokedayApp />);
		// 初期チェック9品（カテゴリごと上位3品）だけが表示される。
		expect(await screen.findByText("9品を表示中")).toBeTruthy();
		for (const name of [
			"とびはねるカレーうどん",
			"しんりょくアボカドグラタン",
			"いあいぎりすき焼きカレー",
			"くさむすびサラダラップ",
			"ごろごろねっとうサラダ",
			"じならしワカモレチップス",
			"みつあつめチョコワッフル",
			"ドキドキこわいかおパンケーキ",
			"ドオーのエクレア",
		]) {
			expect(screen.getByText(name)).toBeTruthy();
		}
		// 初期チェック外のレシピは表示されない（計算もされない）。
		expect(screen.queryByText("めざめるパワーシチュー")).toBeNull();

		// 表示中のレシピの計算結果（最終エナジー・基準の稼働日数と
		// 効率）を控える。最終エナジーと効率はカード見出しの統計、
		// 稼働日数は詳細の「合計稼働日数」行で見る（詳細は開いた
		// カードだけ描画されるので、先に開いておく）。
		openRecipeCard("みつあつめチョコワッフル");
		const finalEnergyBefore = cardStatValue(
			"みつあつめチョコワッフル",
			"最終エナジー",
		);
		const baselineDaysBefore = cardTotalDays(
			"みつあつめチョコワッフル",
		).baseline;
		const baselineEfficiencyBefore = cardStatValue(
			"みつあつめチョコワッフル",
			"稼働効率（基準）",
		);
		expect(baselineDaysBefore).not.toBe("—");
		expect(baselineDaysBefore).toBeTruthy();

		// 絞り込みを外すと全81品が出る。その時点で新たに対象になった
		// レシピが計算され、表示中だったレシピの値は従来と一致する。
		fireEvent.click(screen.getByLabelText("チェックしたものだけ"));
		expect(await screen.findByText("81品を表示中")).toBeTruthy();
		expect(screen.getByText("めざめるパワーシチュー")).toBeTruthy();
		expect(cardStatValue("みつあつめチョコワッフル", "最終エナジー")).toBe(
			finalEnergyBefore,
		);
		expect(cardTotalDays("みつあつめチョコワッフル").baseline).toBe(
			baselineDaysBefore,
		);
		expect(
			cardStatValue("みつあつめチョコワッフル", "稼働効率（基準）"),
		).toBe(baselineEfficiencyBefore);
		// アプリ全体の描画が重い環境では既定の5秒を超えるため制限を緩める。
	}, 30000);

	test("各隊セクションは折り畳めて、サマリーは残り、状態は全レシピ共通で保存される", async () => {
		const entries = ["Venusaur", "Bewear", "Toxicroak", "Absol"].map(
			(pokemonName) => ({
				item: new PokemonBoxItem(
					new PokemonIv({
						pokemonName,
						level: 60,
						skillLevel: 1,
						ingredient: "AAA",
					}),
				),
				enabled: true,
			}),
		);
		globalThis.localStorage.setItem(
			POKEDAY_BOX_STORAGE_KEY,
			serializeBoxEntries(entries),
		);
		const first = render(<PokedayApp />);
		fireEvent.click(await screen.findByRole("button", { name: "自動編成" }));
		openRecipeCard("みつあつめチョコワッフル");
		const mainSection = screen.getByTestId(
			"main-team-みつあつめチョコワッフル",
		);
		// 見出しに1行サマリー（稼働日数・効率）が出て、既定は展開。
		expect(mainSection.textContent).toMatch(/\d+\.\d\d日・効率 [\d,]+/);
		expect(within(mainSection).getByText("チーム選択")).toBeTruthy();
		// 鍋隊を折り畳むとピッカーは外れ、サマリーだけ残る。
		const potSection = screen.getByTestId("pot-crew-みつあつめチョコワッフル");
		fireEvent.click(within(potSection).getByText("鍋要員"));
		// 閉じたら中身はアンマウントされる（遷移の完了を待つ）。
		await waitFor(() =>
			expect(within(potSection).queryAllByText("鍋要員1")).toHaveLength(0),
		);
		expect(potSection.textContent).toMatch(
			/鍋拡張は不要|まかなえます|未設定|到達|届きません/,
		);
		// 本隊を折り畳むと中身は外れ、サマリーだけ残る。
		fireEvent.click(within(mainSection).getByText("本隊"));
		await waitFor(() =>
			expect(within(mainSection).queryByText("チーム選択")).toBeNull(),
		);
		expect(mainSection.textContent).toMatch(/\d+\.\d\d日・効率 [\d,]+/);
		// 折り畳み状態は全体設定として保存される。
		expect(
			JSON.parse(
				globalThis.localStorage.getItem(SECTION_COLLAPSED_STORAGE_KEY) ??
					"{}",
			),
		).toMatchObject({ main: true, pot: true, chance: false });
		// 別のレシピでも本隊は折り畳まれたまま（全レシピ共通）。
		openRecipeCard("しんりょくアボカドグラタン");
		const otherMain = screen.getByTestId(
			"main-team-しんりょくアボカドグラタン",
		);
		expect(within(otherMain).queryByText("チーム選択")).toBeNull();
		expect(otherMain.textContent).toMatch(/日・効率|チーム未設定|集め切れません/);
		// 再描画（リロード相当）でも折り畳みが復元される。
		first.unmount();
		render(<PokedayApp />);
		await screen.findByText("みつあつめチョコワッフル");
		openRecipeCard("みつあつめチョコワッフル");
		const restoredMain = screen.getByTestId(
			"main-team-みつあつめチョコワッフル",
		);
		expect(within(restoredMain).queryByText("チーム選択")).toBeNull();
		// 見出しを押すと展開に戻り、保存も戻る。
		fireEvent.click(within(restoredMain).getByText("本隊"));
		expect(within(restoredMain).getByText("チーム選択")).toBeTruthy();
		expect(
			JSON.parse(
				globalThis.localStorage.getItem(SECTION_COLLAPSED_STORAGE_KEY) ??
					"{}",
			),
		).toMatchObject({ main: false });
	}, 30000);

	test("カード上部の合算効率は合計表（95維持）の総合効率と一致する", async () => {
		const entries = ["Venusaur", "Bewear", "Toxicroak", "Absol"].map(
			(pokemonName) => ({
				item: new PokemonBoxItem(
					new PokemonIv({
						pokemonName,
						level: 60,
						skillLevel: 1,
						ingredient: "AAA",
					}),
				),
				enabled: true,
			}),
		);
		globalThis.localStorage.setItem(
			POKEDAY_BOX_STORAGE_KEY,
			serializeBoxEntries(entries),
		);
		render(<PokedayApp />);
		fireEvent.click(await screen.findByRole("button", { name: "自動編成" }));
		// カードを開かなくても合算効率が出る。
		const cardValue = cardStatValue("みつあつめチョコワッフル", "合算効率");
		expect(cardValue).toBeTruthy();
		expect(cardValue).not.toBe("—");
		// 合計表の95維持の総合効率と一致する。
		openRecipeCard("みつあつめチョコワッフル");
		const combined = screen.getByTestId(
			"combined-summary-みつあつめチョコワッフル",
		);
		const maintain95Line = [...combined.querySelectorAll("p")]
			.map((p) => p.textContent ?? "")
			.find((text) => text.startsWith("95維持："));
		expect(maintain95Line).toBeTruthy();
		const tableEfficiency = /総合効率 ([\d,]+)/.exec(maintain95Line ?? "")?.[1];
		expect(tableEfficiency).toBe(cardValue);
		// 「5人日を超過」の注記は、合計表の95維持が超過しているときだけ付く。
		const statBox = within(recipeCard("みつあつめチョコワッフル"))
			.getByText("合算効率")
			.closest("div") as HTMLElement;
		expect(statBox.textContent?.includes("5人日を超過")).toBe(
			(maintain95Line ?? "").includes("5人日を超過"),
		);
	}, 30000);

	test("ボックスが空のとき合算効率は「—」", async () => {
		render(<PokedayApp />);
		await screen.findByText("みつあつめチョコワッフル");
		expect(cardStatValue("みつあつめチョコワッフル", "合算効率")).toBe("—");
	});
});

describe("自動編成（480回試行・2400回試行）（合計表セクション）", () => {
	beforeEach(() => {
		globalThis.localStorage.clear();
	});

	test("バックグラウンド探索中も現在の編成が見えて、結果タブは保存済み編成を変えない", async () => {
		const names = [
			"Venusaur",
			"Bewear",
			"Toxicroak",
			"Absol",
			"Magnezone",
			"Magneton",
			"Dedenne",
			"Gardevoir",
			"Minun",
			"Flareon",
			"Jolteon",
			"Clefairy",
			"Charizard",
			"Blastoise",
			"Gengar",
			"Dragonite",
			"Tyranitar",
			"Umbreon",
			"Comfey",
			"Shuckle",
			"Weavile",
			"Lucario",
			"Togedemaru",
			"Pikachu",
			"Raichu",
			"Golem",
			"Arcanine",
			"Empoleon",
			"Salamence",
			"Heracross",
		];
		const items = names.map(
			(pokemonName) =>
				new PokemonBoxItem(
					new PokemonIv({
						pokemonName,
						level: 60,
						skillLevel: 6,
						ingredient: "AAA",
					}),
				),
		);
		const byName = new Map(items.map((item) => [item.iv.pokemonName, item]));
		const serializeOf = (name: string) => byName.get(name)!.serialize();
		globalThis.localStorage.setItem(
			POKEDAY_BOX_STORAGE_KEY,
			serializeBoxEntries(items.map((item) => ({ item, enabled: true }))),
		);
		const manualTeams = {
			みつあつめチョコワッフル: [
				serializeOf("Venusaur"),
				serializeOf("Bewear"),
				serializeOf("Toxicroak"),
				serializeOf("Absol"),
				null,
			],
		};
		globalThis.localStorage.setItem(
			POKEDAY_MANUAL_TEAMS_STORAGE_KEY,
			JSON.stringify(manualTeams),
		);
		globalThis.localStorage.setItem(
			POKEDAY_POT_TEAMS_STORAGE_KEY,
			JSON.stringify({
				みつあつめチョコワッフル: [
					serializeOf("Magnezone"),
					serializeOf("Magneton"),
				],
			}),
		);
		globalThis.localStorage.setItem(
			POKEDAY_CHANCE_TEAMS_STORAGE_KEY,
			JSON.stringify({
				みつあつめチョコワッフル: {
					slots: [serializeOf("Dedenne"), null],
					targetActivations: 3,
				},
			}),
		);
		globalThis.localStorage.setItem(
			POKEDAY_VIGOR_TEAMS_STORAGE_KEY,
			JSON.stringify({
				みつあつめチョコワッフル: [serializeOf("Gardevoir"), null],
			}),
		);
		saveCheckedRecipes(new Set(["みつあつめチョコワッフル"]));
		render(<PokedayApp />);
		openRecipeCard("みつあつめチョコワッフル");
		const combined = await screen.findByTestId(
			"combined-summary-みつあつめチョコワッフル",
		);
		const runButton = within(combined).getByRole("button", {
			name: "自動編成（480回試行）",
		});
		// 2400回試行のボタンも並んで出る（独立に実行できる）。
		expect(
			within(combined).getByRole("button", {
				name: "自動編成（2400回試行）",
			}),
		).toBeTruthy();
		// オプションの既定は上限なし・スイッチ通り（従来）。
		expect(combined.textContent).toContain("上限なし");
		expect(combined.textContent).toContain("スイッチ通り（従来）");
		// 稼働上限1.5日・備蓄1種類に変えると保存される。
		const capLabel = within(combined)
			.getAllByText("1匹の稼働上限")
			.find((el) => el.tagName === "LABEL") as HTMLElement;
		fireEvent.mouseDown(
			within(capLabel.closest(".MuiFormControl-root") as HTMLElement).getByRole(
				"combobox",
			),
		);
		// 選択肢は上限なし／1日／1.5日／2日。
		expect(
			within(screen.getByRole("listbox")).getByRole("option", {
				name: "1日",
			}),
		).toBeTruthy();
		fireEvent.click(
			within(screen.getByRole("listbox")).getByRole("option", {
				name: "1.5日",
			}),
		);
		const stockLabel = within(combined)
			.getAllByText("食材の備蓄")
			.find((el) => el.tagName === "LABEL") as HTMLElement;
		fireEvent.mouseDown(
			within(
				stockLabel.closest(".MuiFormControl-root") as HTMLElement,
			).getByRole("combobox"),
		);
		fireEvent.click(
			within(screen.getByRole("listbox")).getByRole("option", {
				name: "1種類備蓄",
			}),
		);
		expect(
			JSON.parse(
				globalThis.localStorage.getItem(
					HEAVY_AUTO_OPTIONS_STORAGE_KEY,
				) ?? "{}",
			),
		).toEqual({ workDaysCap: 1.5, stockpileCount: 1 });
		fireEvent.click(runButton);
		// 探索中：進捗が小さく出て、現在の編成の合計表は
		// そのまま見えている（ブロックしない）。
		expect(await within(combined).findByText(/探索中/)).toBeTruthy();
		expect(combined.textContent).toContain("95維持：総エナジー");
		expect(
			(within(combined).getByRole("button", { name: "自動編成（480回試行）" }) as HTMLButtonElement)
				.disabled,
		).toBe(true);
		// 完了するとタブで見比べられる。差分表示も出る。
		const heavyTab = await within(combined).findByRole(
			"tab",
			{ name: "自動編成（480回試行）" },
			{ timeout: 20000 },
		);
		expect(combined.textContent).toContain(
			"自動編成（480回試行）（95維持）の合算効率",
		);
		expect(combined.textContent).toContain("現在の編成");
		fireEvent.click(heavyTab);
		const resultBlock = await screen.findByTestId(
			"heavy-auto-result-480-みつあつめチョコワッフル",
		);
		expect(resultBlock.textContent).toContain("本隊：");
		expect(resultBlock.textContent).toContain("チャンス隊：");
		// 備蓄した食材と稼働上限が結果タブに出る。
		const stockpileBlock = within(resultBlock).getByTestId(
			"heavy-auto-stockpile-480-みつあつめチョコワッフル",
		);
		expect(stockpileBlock.textContent).toContain("は備蓄（集めなくてよい）");
		expect(resultBlock.textContent).toContain("1匹の稼働上限：1.5日");
		// 結果を見ても保存済み編成は変わらない（適用ボタンは無い）。
		expect(
			JSON.parse(
				globalThis.localStorage.getItem(POKEDAY_MANUAL_TEAMS_STORAGE_KEY) ??
					"{}",
			),
		).toEqual(manualTeams);
		expect(
			within(combined).queryByRole("button", { name: /この編成を使う/ }),
		).toBeNull();
		// 現在の編成タブに戻れる。
		fireEvent.click(
			within(combined).getByRole("tab", { name: "現在の編成" }),
		);
		expect(combined.textContent).toContain("95維持：総エナジー");
		// オプションを従来（上限なし・スイッチ通り）に戻せる。
		fireEvent.mouseDown(
			within(capLabel.closest(".MuiFormControl-root") as HTMLElement).getByRole(
				"combobox",
			),
		);
		fireEvent.click(
			within(screen.getByRole("listbox")).getByRole("option", {
				name: "上限なし",
			}),
		);
		fireEvent.mouseDown(
			within(
				stockLabel.closest(".MuiFormControl-root") as HTMLElement,
			).getByRole("combobox"),
		);
		fireEvent.click(
			within(screen.getByRole("listbox")).getByRole("option", {
				name: "スイッチ通り（従来）",
			}),
		);
		expect(
			JSON.parse(
				globalThis.localStorage.getItem(
					HEAVY_AUTO_OPTIONS_STORAGE_KEY,
				) ?? "{}",
			),
		).toEqual({ workDaysCap: null, stockpileCount: null });
		// 2400回試行も独立に実行でき、タブがもう一つ増える。
		fireEvent.click(
			within(combined).getByRole("button", {
				name: "自動編成（2400回試行）",
			}),
		);
		const annealTab = await within(combined).findByRole(
			"tab",
			{ name: "自動編成（2400回試行）" },
			{ timeout: 60000 },
		);
		expect(combined.textContent).toContain(
			"自動編成（2400回試行）（95維持）の合算効率",
		);
		fireEvent.click(annealTab);
		const annealBlock = await screen.findByTestId(
			"heavy-auto-result-2400-みつあつめチョコワッフル",
		);
		expect(annealBlock.textContent).toContain("本隊：");
		// 480回試行の結果も残っている。
		expect(
			within(combined).getByRole("tab", {
				name: "自動編成（480回試行）",
			}),
		).toBeTruthy();
	}, 120000);

	test("タブごとのスクロール位置を覚え、追随ボタンで切り替えられる", async () => {
		// IntersectionObserver を差し替えて、セクションの
		// 見え方をテストから制御する。
		type IoEntry = {
			isIntersecting: boolean;
			intersectionRect: { height: number };
			target: Element;
		};
		const ioInstances: {
			callback: (entries: IoEntry[]) => void;
			observed: Element[];
		}[] = [];
		class StubIntersectionObserver {
			callback: (entries: IoEntry[]) => void;
			observed: Element[] = [];
			constructor(callback: (entries: IoEntry[]) => void) {
				this.callback = callback;
				ioInstances.push(this);
			}
			observe(element: Element) {
				this.observed.push(element);
			}
			unobserve() {}
			disconnect() {
				this.observed = [];
			}
		}
		vi.stubGlobal("IntersectionObserver", StubIntersectionObserver);
		// ページの縦スクロールと要素位置を差し替える
		// （jsdom にはレイアウトが無いため）。
		let scrollYValue = 0;
		Object.defineProperty(window, "scrollY", {
			configurable: true,
			get: () => scrollYValue,
		});
		const scrollToMock = vi.fn((_x: number, y: number) => {
			scrollYValue = y;
		});
		vi.stubGlobal("scrollTo", scrollToMock);
		let sectionTop = 0;
		let tableTop = 0;
		const rectOf = (top: number): DOMRect =>
			({
				top,
				bottom: top + 400,
				left: 0,
				right: 375,
				width: 375,
				height: 400,
				x: 0,
				y: top,
				toJSON: () => ({}),
			}) as DOMRect;
		const rectSpy = vi
			.spyOn(HTMLElement.prototype, "getBoundingClientRect")
			.mockImplementation(function (this: HTMLElement) {
				if (
					this.dataset?.testid?.startsWith("combined-summary-")
				) {
					return rectOf(sectionTop);
				}
				if (
					this.tagName === "DIV" &&
					this.firstElementChild?.tagName === "TABLE"
				) {
					return rectOf(tableTop);
				}
				return rectOf(0);
			});
		try {
			const names = [
				"Venusaur",
				"Bewear",
				"Toxicroak",
				"Absol",
				"Magnezone",
				"Magneton",
				"Dedenne",
				"Gardevoir",
			];
			const items = names.map(
				(pokemonName) =>
					new PokemonBoxItem(
						new PokemonIv({
							pokemonName,
							level: 60,
							skillLevel: 6,
							ingredient: "AAA",
						}),
					),
			);
			const byName = new Map(
				items.map((item) => [item.iv.pokemonName, item]),
			);
			const serializeOf = (name: string) =>
				byName.get(name)!.serialize();
			globalThis.localStorage.setItem(
				POKEDAY_BOX_STORAGE_KEY,
				serializeBoxEntries(
					items.map((item) => ({ item, enabled: true })),
				),
			);
			globalThis.localStorage.setItem(
				POKEDAY_MANUAL_TEAMS_STORAGE_KEY,
				JSON.stringify({
					とびはねるカレーうどん: [
						serializeOf("Venusaur"),
						serializeOf("Bewear"),
						serializeOf("Toxicroak"),
						serializeOf("Absol"),
						null,
					],
				}),
			);
			saveCheckedRecipes(new Set(["とびはねるカレーうどん"]));
			render(<PokedayApp />);
			openRecipeCard("とびはねるカレーうどん");
			const combined = await screen.findByTestId(
				"combined-summary-とびはねるカレーうどん",
			);
			fireEvent.click(
				within(combined).getByRole("button", {
					name: "自動編成（480回試行）",
				}),
			);
			await within(combined).findByRole(
				"tab",
				{ name: "自動編成（480回試行）" },
				{ timeout: 20000 },
			);
			// セクションが見えていない間は追随ボタンは出ない。
			expect(
				screen.queryByTestId(
					"combined-tab-floater-とびはねるカレーうどん",
				),
			).toBeNull();
			// セクションが画面内に入ると右端に追随ボタンが出る。
			const notifyIntersection = (
				isIntersecting: boolean,
				height: number,
			) => {
				act(() => {
					for (const instance of ioInstances) {
						if (instance.observed.includes(combined)) {
							instance.callback([
								{
									isIntersecting,
									intersectionRect: { height },
									target: combined,
								},
							]);
						}
					}
				});
			};
			notifyIntersection(true, 400);
			const floater = await screen.findByTestId(
				"combined-tab-floater-とびはねるカレーうどん",
			);
			const floaterCurrent = within(floater).getByRole("button", {
				name: "現在の編成タブへ切替",
			});
			const floaterHeavy = within(floater).getByRole("button", {
				name: "自動編成（480回試行）タブへ切替",
			});
			expect(floaterCurrent.getAttribute("aria-pressed")).toBe(
				"true",
			);
			expect(floaterHeavy.textContent).toBe("480");
			// 現在の編成タブで表の中までスクロールした状態にする
			// （縦：表先頭が画面上端より100px上、横：120px）。
			const currentTableScroll = combined.querySelector(
				"table",
			)!.parentElement as HTMLElement;
			scrollYValue = 1000;
			sectionTop = -200;
			tableTop = -100;
			currentTableScroll.scrollLeft = 120;
			// 追随ボタンで480回タブへ。初めて開くタブは今の
			// 表示位置を引き継ぐ（縦1000のまま・横120）。
			fireEvent.click(floaterHeavy);
			const resultBlock = await screen.findByTestId(
				"heavy-auto-result-480-とびはねるカレーうどん",
			);
			const heavyTableScroll = resultBlock.querySelector(
				"table",
			)!.parentElement as HTMLElement;
			expect(scrollToMock).toHaveBeenLastCalledWith(0, 1000);
			expect(heavyTableScroll.scrollLeft).toBe(120);
			expect(floaterHeavy.getAttribute("aria-pressed")).toBe(
				"true",
			);
			// 480回タブで別の位置までスクロールしてから戻ると、
			// 現在の編成タブは覚えていた位置（縦は表基準で
			// 100px分・横120）に戻る。
			scrollYValue = 1400;
			sectionTop = -500;
			tableTop = -450;
			heavyTableScroll.scrollLeft = 30;
			fireEvent.click(floaterCurrent);
			await waitFor(() =>
				expect(
					screen.queryByTestId(
						"heavy-auto-result-480-とびはねるカレーうどん",
					),
				).toBeNull(),
			);
			// 表先頭の絶対位置（-450+1400=950）に覚えた
			// オフセット100を足した位置へ戻る。
			expect(scrollToMock).toHaveBeenLastCalledWith(0, 1050);
			const restoredTableScroll = combined.querySelector(
				"table",
			)!.parentElement as HTMLElement;
			expect(restoredTableScroll.scrollLeft).toBe(120);
			// 480回タブに戻ると、そちらで覚えた横位置30に戻る。
			fireEvent.click(floaterHeavy);
			const resultBlockAgain = await screen.findByTestId(
				"heavy-auto-result-480-とびはねるカレーうどん",
			);
			expect(
				(
					resultBlockAgain.querySelector("table")!
						.parentElement as HTMLElement
				).scrollLeft,
			).toBe(30);
			// セクションが画面外に出ると追随ボタンは消える。
			notifyIntersection(false, 0);
			await waitFor(() =>
				expect(
					screen.queryByTestId(
						"combined-tab-floater-とびはねるカレーうどん",
					),
				).toBeNull(),
			);
		} finally {
			rectSpy.mockRestore();
			vi.unstubAllGlobals();
			Reflect.deleteProperty(window, "scrollY");
		}
	}, 60000);
});

describe("ダークモード", () => {
	beforeEach(() => {
		globalThis.localStorage.clear();
		stubMatchMedia(false);
	});
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	test("切替ボタンでモードが変わり、選択が保存される", async () => {
		render(<PokedayApp />);
		await screen.findByText("食材シミュ (Pokeday)");
		const toggle = screen.getByRole("button", {
			name: "ダークモードに切り替え",
		});
		fireEvent.click(toggle);
		expect(
			screen.getByRole("button", { name: "ライトモードに切り替え" }),
		).toBeTruthy();
		expect(globalThis.localStorage.getItem(COLOR_MODE_STORAGE_KEY)).toBe(
			"dark",
		);
		fireEvent.click(
			screen.getByRole("button", { name: "ライトモードに切り替え" }),
		);
		expect(
			screen.getByRole("button", { name: "ダークモードに切り替え" }),
		).toBeTruthy();
		expect(globalThis.localStorage.getItem(COLOR_MODE_STORAGE_KEY)).toBe(
			"light",
		);
	});

	test("保存済みのダークが初期値になる", async () => {
		globalThis.localStorage.setItem(COLOR_MODE_STORAGE_KEY, "dark");
		render(<PokedayApp />);
		await screen.findByText("食材シミュ (Pokeday)");
		expect(
			screen.getByRole("button", { name: "ライトモードに切り替え" }),
		).toBeTruthy();
	});

	test("保存が無ければ端末設定（prefers-color-scheme）に従う", async () => {
		vi.stubGlobal(
			"matchMedia",
			(query: string) => ({
				matches: query.includes("prefers-color-scheme: dark"),
				media: query,
				onchange: null,
				addListener: () => {},
				removeListener: () => {},
				addEventListener: () => {},
				removeEventListener: () => {},
				dispatchEvent: () => false,
			}),
		);
		render(<PokedayApp />);
		await screen.findByText("食材シミュ (Pokeday)");
		expect(
			screen.getByRole("button", { name: "ライトモードに切り替え" }),
		).toBeTruthy();
		// 端末設定で始めただけでは保存しない（選択したときだけ保存）。
		expect(globalThis.localStorage.getItem(COLOR_MODE_STORAGE_KEY)).toBeNull();
	});
});
