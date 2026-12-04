// @vitest-environment jsdom
// 最小UIのスモークテスト：計算が走り、レシピ表が表示されること。
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import PokedayApp from "./PokedayApp";
import { PokemonBoxItem, PokemonIv } from "../calc/upstream";
import {
	POKEDAY_BOX_STORAGE_KEY,
	POKEDAY_MANUAL_TEAMS_STORAGE_KEY,
	serializeBoxEntries,
} from "../calc/box";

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

describe("PokedayApp", () => {
	beforeEach(() => {
		globalThis.localStorage.clear();
	});

	test("レシピ表が表示される", async () => {
		render(<PokedayApp />);
		expect(await screen.findByText(/食材シミュ/)).toBeTruthy();
		expect(await screen.findByText("しんりょくアボカドグラタン")).toBeTruthy();
		expect(await screen.findByText("めざめるパワーシチュー")).toBeTruthy();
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
		// みつあつめチョコワッフルのチームにフシギバナが表示される。
		expect((await screen.findAllByText(/自分のチーム：/)).length).toBeGreaterThan(0);
		expect(screen.getAllByText(/フシギバナ/).length).toBeGreaterThan(0);
		// 自分の稼働効率の列に数値が入る（ボックスなしの「—」だけではない）。
		expect(screen.getAllByText("稼働効率（自分）").length).toBe(3);
	});

	test("チーム選択で枠を変えると自分の稼働日数が変わり、自動に戻すで元に戻る", async () => {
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

		// みつあつめチョコワッフルの表の行。セル順は
		// 料理・最終エナジー・大成功期待値・稼働日数（基準）・効率（基準）・
		// 稼働日数（自分）・効率（自分）・差。
		const row = screen
			.getByText("みつあつめチョコワッフル")
			.closest("tr") as HTMLElement;
		const ownCells = () => within(row).getAllByRole("cell");
		expect(ownCells()[5]?.textContent).toContain("4.41日");
		expect(ownCells()[6]?.textContent).toContain("27,911");

		const picker = screen.getByTestId("team-picker-みつあつめチョコワッフル");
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

		// 手動チーム（フシギバナ＋アブソル）の稼働日数・効率に変わる。
		expect(ownCells()[5]?.textContent).toContain("139.43日");
		expect(ownCells()[6]?.textContent).toContain("883");
		expect(within(picker).getByText("手動")).toBeTruthy();
		expect(
			JSON.parse(
				globalThis.localStorage.getItem(
					POKEDAY_MANUAL_TEAMS_STORAGE_KEY,
				) ?? "{}",
			)["みつあつめチョコワッフル"],
		).toHaveLength(5);

		// 自動に戻すと自動チームの値に戻り、手動表示が消える。
		fireEvent.click(within(picker).getByText("自動に戻す"));
		expect(ownCells()[5]?.textContent).toContain("4.41日");
		expect(ownCells()[6]?.textContent).toContain("27,911");
		expect(within(picker).queryByText("手動")).toBeNull();
		expect(within(picker).queryByText("自動に戻す")).toBeNull();
		expect(
			globalThis.localStorage.getItem(POKEDAY_MANUAL_TEAMS_STORAGE_KEY),
		).toBe("{}");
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

	test("横長の表の代わりにレシピカードが表示され、同じ値が出る", async () => {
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
		// 表の見出しは出ない。カードの「稼働効率（自分）」ラベルが17品分出る。
		expect(await screen.findByText("しんりょくアボカドグラタン")).toBeTruthy();
		expect(screen.queryByText("合計稼働日数（自分）")).toBeNull();
		expect(screen.getAllByText("稼働効率（自分）")).toHaveLength(17);
		// みつあつめチョコワッフルのカードに、表と同じ自分の稼働効率が出る。
		const card = screen
			.getByText("みつあつめチョコワッフル")
			.closest(".MuiAccordion-root") as HTMLElement;
		expect(within(card).getAllByText("27,911").length).toBeGreaterThan(0);
		// カードを開くとチームとピッカーが出る。
		fireEvent.click(screen.getByText("みつあつめチョコワッフル"));
		expect(
			await screen.findByTestId("team-picker-みつあつめチョコワッフル"),
		).toBeTruthy();
		expect(screen.getAllByText(/自分のチーム：/).length).toBeGreaterThan(0);
		expect(screen.getAllByText(/フシギバナ/).length).toBeGreaterThan(0);
	});
});
