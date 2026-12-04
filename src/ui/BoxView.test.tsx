// @vitest-environment jsdom
// ボックスUIのテスト：貼り付け取り込み・候補チェック・削除・手入力追加。
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { PokemonBoxItem, PokemonIv, SubSkill, SubSkillList } from "../calc/upstream";
import BoxView from "./BoxView";
import { createBoxEntry, type BoxEntry } from "../calc/box";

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

function serialized(pokemonName: string, level = 60): string {
	return new PokemonBoxItem(
		new PokemonIv({ pokemonName, level, skillLevel: 1, ingredient: "AAA" }),
	).serialize();
}

describe("BoxView", () => {
	beforeEach(() => {
		vi.stubGlobal("confirm", () => true);
	});

	afterEach(() => {
		vi.unstubAllGlobals();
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

	test("狭い画面ではカード表示になり、候補チェックと削除ができる", () => {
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
		stubMatchMedia(true);
		render(<BoxView entries={entries} onChange={onChange} />);
		// 表ではなくカードで、名前と Lv・食材タイプ・性格が1枚にまとまる。
		expect(screen.getByText("フシギバナ")).toBeTruthy();
		expect(screen.getByText("Lv60")).toBeTruthy();
		expect(screen.getByText("スキルLv1")).toBeTruthy();
		expect(screen.getByText(/食材AAA/)).toBeTruthy();
		expect(screen.queryByText("スキルLv")).toBeNull();
		fireEvent.click(screen.getByLabelText(/フシギバナを候補にする/));
		expect(onChange.mock.calls[0]?.[0][0]?.enabled).toBe(false);
		fireEvent.click(screen.getByRole("button", { name: "削除" }));
		expect(onChange.mock.calls[1]?.[0]).toHaveLength(0);
	});

	test("サブスキルは長い名前ではなく金・青・白のバッジで表示される", () => {
		const entry = createBoxEntry(
			new PokemonIv({
				pokemonName: "Venusaur",
				level: 60,
				skillLevel: 1,
				ingredient: "AAA",
				subSkills: new SubSkillList({
					lv10: new SubSkill("Helping Bonus"),
					lv25: new SubSkill("Berry Finding S"),
					lv50: new SubSkill("Skill Trigger M"),
				}),
			}),
		);
		render(<BoxView entries={[entry]} onChange={() => {}} />);
		expect(screen.getByText("おてボ").getAttribute("data-rarity")).toBe(
			"gold",
		);
		expect(screen.getByText("きのS").getAttribute("data-rarity")).toBe(
			"gold",
		);
		expect(screen.getByText("スキ確M").getAttribute("data-rarity")).toBe(
			"blue",
		);
		expect(screen.getByText("Lv10")).toBeTruthy();
		expect(screen.getByText("Lv25")).toBeTruthy();
		// 長い名前は表示テキストとしては出ない（title 属性にだけ残る）。
		expect(screen.queryByText("おてつだいボーナス")).toBeNull();
		expect(screen.queryByText("きのみの数S")).toBeNull();
		expect(screen.queryByText("スキル確率アップM")).toBeNull();
	});

	test("並べ替えで一覧の順番が変わる", () => {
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
			{
				item: new PokemonBoxItem(
					new PokemonIv({
						pokemonName: "Bulbasaur",
						level: 50,
						skillLevel: 1,
						ingredient: "AAA",
					}),
				),
				enabled: true,
			},
		];
		const { container } = render(<BoxView entries={entries} onChange={() => {}} />);
		const firstRowName = () =>
			container.querySelector("tbody tr")?.textContent ?? "";
		// 既定はレベル降順：フシギバナ（Lv60）が先。
		expect(firstRowName()).toContain("フシギバナ");
		// 昇順に変えるとフシギダネ（Lv50）が先になる。
		fireEvent.click(screen.getByRole("button", { name: "降順 ↓" }));
		expect(firstRowName()).toContain("フシギダネ");
		// 名前に変えて降順に戻すとフシギバナが先になる。
		fireEvent.mouseDown(screen.getByRole("combobox"));
		fireEvent.click(screen.getByText("名前"));
		fireEvent.click(screen.getByRole("button", { name: "昇順 ↑" }));
		expect(firstRowName()).toContain("フシギバナ");
	});

	test("一覧と取り込みは折りたたみできる", () => {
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
		render(<BoxView entries={entries} onChange={() => {}} />);
		const listSummary = screen.getByRole("button", { name: /一覧（/ });
		expect(listSummary.getAttribute("aria-expanded")).toBe("true");
		fireEvent.click(listSummary);
		expect(listSummary.getAttribute("aria-expanded")).toBe("false");
		const importSummary = screen.getByRole("button", { name: "取り込み" });
		expect(importSummary.getAttribute("aria-expanded")).toBe("true");
		fireEvent.click(importSummary);
		expect(importSummary.getAttribute("aria-expanded")).toBe("false");
	});
});
