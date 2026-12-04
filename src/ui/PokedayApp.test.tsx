// @vitest-environment jsdom
// 最小UIのスモークテスト：計算が走り、レシピ表が表示されること。
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, test } from "vitest";
import PokedayApp from "./PokedayApp";
import { PokemonBoxItem, PokemonIv } from "../calc/upstream";
import { POKEDAY_BOX_STORAGE_KEY, serializeBoxEntries } from "../calc/box";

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
});
