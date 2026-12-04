// @vitest-environment jsdom
// ボックスUIのテスト：貼り付け取り込み・候補チェック・削除・手入力追加。
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { PokemonBoxItem, PokemonIv } from "../calc/upstream";
import BoxView from "./BoxView";
import type { BoxEntry } from "../calc/box";

function serialized(pokemonName: string, level = 60): string {
	return new PokemonBoxItem(
		new PokemonIv({ pokemonName, level, skillLevel: 1, ingredient: "AAA" }),
	).serialize();
}

describe("BoxView", () => {
	beforeEach(() => {
		vi.stubGlobal("confirm", () => true);
	});

	test("JSONを貼り付けて取り込める", () => {
		let entries: BoxEntry[] = [];
		const onChange = vi.fn((next: BoxEntry[]) => {
			entries = next;
		});
		render(<BoxView entries={entries} onChange={onChange} />);
		fireEvent.change(
			screen.getByLabelText(/ボックスJSONを貼り付け/),
			{ target: { value: JSON.stringify([serialized("Venusaur")]) } },
		);
		fireEvent.click(screen.getByRole("button", { name: "取り込む" }));
		expect(onChange).toHaveBeenCalledTimes(1);
		expect(onChange.mock.calls[0]?.[0]).toHaveLength(1);
		expect(onChange.mock.calls[0]?.[0][0]?.item.iv.pokemonName).toBe(
			"Venusaur",
		);
	});

	test("壊れたJSONはエラーを出して落とさない", () => {
		const onChange = vi.fn();
		render(<BoxView entries={[]} onChange={onChange} />);
		fireEvent.change(screen.getByLabelText(/ボックスJSONを貼り付け/), {
			target: { value: "this is not json" },
		});
		fireEvent.click(screen.getByRole("button", { name: "取り込む" }));
		expect(onChange).not.toHaveBeenCalled();
		expect(screen.getByText(/有効なボックスデータ/)).toBeTruthy();
	});

	test("候補チェックと削除ができる", () => {
		const entries: BoxEntry[] = [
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
		const onChange = vi.fn();
		render(<BoxView entries={entries} onChange={onChange} />);
		expect(screen.getByText("フシギバナ")).toBeTruthy();
		fireEvent.click(
			screen.getByLabelText(/フシギバナを候補にする/),
		);
		expect(onChange.mock.calls[0]?.[0][0]?.enabled).toBe(false);
		fireEvent.click(screen.getByRole("button", { name: "削除" }));
		expect(onChange.mock.calls[1]?.[0]).toHaveLength(0);
	});

	test("手入力フォームから追加できる", () => {
		const onChange = vi.fn();
		render(<BoxView entries={[]} onChange={onChange} />);
		fireEvent.click(screen.getByText("手入力で追加する"));
		fireEvent.click(screen.getByRole("button", { name: "追加する" }));
		expect(onChange).toHaveBeenCalledTimes(1);
		expect(onChange.mock.calls[0]?.[0]).toHaveLength(1);
		// 既定は先頭のポケモン（フシギダネ）・Lv30・スキルLv1・AAA。
		expect(onChange.mock.calls[0]?.[0][0]?.item.iv.pokemonName).toBe(
			"Bulbasaur",
		);
	});
});
