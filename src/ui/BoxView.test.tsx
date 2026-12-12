// @vitest-environment jsdom
// ボックスUIのテスト：貼り付け取り込み・候補チェック・削除・手入力追加。
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { Nature, PokemonBoxItem, PokemonIv, SubSkill, SubSkillList } from "../calc/upstream";
import BoxView from "./BoxView";
import {
	buildBoxEntryIv,
	createBoxEntry,
	toggleFavoriteEntry,
	type BoxDetailMaps,
	type BoxEntry,
} from "../calc/box";
import { getDailyIngredientDetailMap } from "../calc/Pokeday";
import { ingredientLabel } from "../data/names";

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
		// 表ではなくカードで、名前と Lv・食材・性格が1枚にまとまる。
		expect(screen.getByText("フシギバナ")).toBeTruthy();
		expect(screen.getByText("Lv60")).toBeTruthy();
		expect(screen.getByText("スキルLv1")).toBeTruthy();
		// 食材タイプの文字（AAA）は出さず、スロット順の食材アイコンを
		// 並べる。フシギバナ AAA は全枠あまいミツなので3つ出る。
		expect(screen.queryByText(/食材AAA/)).toBeNull();
		expect(screen.getAllByRole("img", { name: "あまいミツ" })).toHaveLength(3);
		// 性格は名前ではなく効果表示（中立のまじめは「—」）。
		expect(
			screen.getByRole("img", { name: /まじめ（補正なし）/ }),
		).toBeTruthy();
		expect(screen.queryByText("スキルLv")).toBeNull();
		fireEvent.click(screen.getByLabelText(/フシギバナを候補にする/));
		expect(onChange.mock.calls[0]?.[0][0]?.enabled).toBe(false);
		fireEvent.click(screen.getByRole("button", { name: "削除" }));
		expect(onChange.mock.calls[1]?.[0]).toHaveLength(0);
	});

	test("狭い画面のカードでは名前が1文字幅に潰れず、編集・削除は別の行に分かれる", () => {
		// スクリーンショットの再現：長い名前＋ニックネーム付き。
		const entry = createBoxEntry(
			new PokemonIv({
				pokemonName: "Gardevoir",
				level: 60,
				skillLevel: 6,
				ingredient: "AAA",
			}),
			"サブナ60",
		);
		const onChange = vi.fn();
		stubMatchMedia(true);
		render(<BoxView entries={[entry]} onChange={onChange} />);
		const nameEl = screen.getByText(/サブナ60（サーナイト）/);
		// 1段目：名前と同じ行に★ボタンがあり、編集・削除は無い。
		const nameRow = nameEl.parentElement as HTMLElement;
		expect(
			within(nameRow).getByRole("button", {
				name: "サーナイトのお気に入り",
			}),
		).toBeTruthy();
		expect(
			within(nameRow).queryByRole("button", { name: "編集" }),
		).toBeNull();
		expect(
			within(nameRow).queryByRole("button", { name: "削除" }),
		).toBeNull();
		// 2段目：編集・削除は名前を含まない別の行に並ぶ。
		const actionRow = screen.getByRole("button", { name: "編集" })
			.parentElement as HTMLElement;
		expect(actionRow.contains(nameEl)).toBe(false);
		expect(
			within(actionRow).getByRole("button", { name: "削除" }),
		).toBeTruthy();
		// 潰れ対策として、名前の生成 CSS に flex:1 と min-width:0 が入る
		// （無いと日本語の名前が min-content の1文字幅まで縮む）。
		const styleText = Array.from(document.querySelectorAll("style"))
			.map((s) => s.textContent ?? "")
			.join("\n");
		const nameCss = Array.from(nameEl.classList)
			.map(
				(cls) =>
					styleText.match(new RegExp(`\\.${cls}\\{([^}]*)\\}`))?.[1] ??
					"",
			)
			.join(";");
		expect(nameCss).toMatch(/flex:\s*1(?![0-9])/);
		expect(nameCss).toMatch(/min-width:\s*0/);
		// ★・編集・削除が従来どおり動く。
		fireEvent.click(
			screen.getByRole("button", { name: "サーナイトのお気に入り" }),
		);
		expect(onChange).toHaveBeenCalledTimes(1);
		fireEvent.click(screen.getByRole("button", { name: "編集" }));
		expect(screen.getByTestId("box-edit-form")).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "削除" }));
		expect(onChange.mock.calls.at(-1)?.[0]).toHaveLength(0);
	});

	test("未解放の食材スロットは title で解放レベルが分かる", () => {
		// Lv29 のフシギバナ（AAA＝あまいミツ×3）：1枠目だけ解放済みで、
		// 2枠目（Lv30）・3枠目（Lv60）は未解放。
		const entries: BoxEntry[] = [
			{
				item: new PokemonBoxItem(
					new PokemonIv({
						pokemonName: "Venusaur",
						level: 29,
						skillLevel: 1,
						ingredient: "AAA",
					}),
				),
				enabled: true,
			},
		];
		render(<BoxView entries={entries} onChange={vi.fn()} />);
		const icons = screen.getAllByRole("img", { name: "あまいミツ" });
		expect(icons).toHaveLength(3);
		expect(icons[0]?.getAttribute("title")).toBe("あまいミツ");
		expect(icons[1]?.getAttribute("title")).toContain("Lv30で解放");
		expect(icons[2]?.getAttribute("title")).toContain("Lv60で解放");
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
		const importSummary = screen.getByRole("button", {
			name: "取り込み・エクスポート",
		});
		expect(importSummary.getAttribute("aria-expanded")).toBe("true");
		fireEvent.click(importSummary);
		expect(importSummary.getAttribute("aria-expanded")).toBe("false");
	});

	test("一覧を折りたたむと中身がDOMから外れる（即時開閉＋アンマウント）", async () => {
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
		expect(screen.queryByText("1日供給")).not.toBeNull();
		const listSummary = screen.getByRole("button", { name: /一覧（/ });
		fireEvent.click(listSummary);
		// アニメーションなし（timeout 0）で閉じ、中身はアンマウントされる。
		await waitFor(() => {
			expect(screen.queryByText("1日供給")).toBeNull();
		});
		// 再度開くと中身が戻る。
		fireEvent.click(listSummary);
		await waitFor(() => {
			expect(screen.queryByText("1日供給")).not.toBeNull();
		});
	});
});

describe("BoxView の編集", () => {
	const venusaurEntry: BoxEntry = {
		item: new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Venusaur",
				level: 60,
				skillLevel: 1,
				ingredient: "AAA",
				nature: new Nature("Hardy"),
				subSkills: new SubSkillList({
					lv10: new SubSkill("Helping Bonus"),
				}),
			}),
			"はなこ",
		),
		enabled: true,
	};

	// 編集フォームは即時保存方式（変更のたびに onChange で保存され、
	// 保存・キャンセルボタンは無い）。旧「保存ボタンで保存」前提の
	// テストを即時保存前提に書き換えた。
	test("編集ボタンでフォームが開き、レベルを変えた瞬間に保存される", () => {
		const onChange = vi.fn();
		render(<BoxView entries={[venusaurEntry]} onChange={onChange} />);
		fireEvent.click(screen.getByRole("button", { name: "編集" }));
		const form = screen.getByTestId("box-edit-form");
		// 現在の値で初期化されている。
		expect(
			(within(form).getByLabelText("レベル") as HTMLInputElement).value,
		).toBe("60");
		expect(
			(within(form).getByLabelText("スキルレベル") as HTMLInputElement)
				.value,
		).toBe("1");
		expect(
			(
				within(form).getByLabelText(
					"ニックネーム（任意）",
				) as HTMLInputElement
			).value,
		).toBe("はなこ");
		// 保存・キャンセルボタンは無く、「閉じる」だけがある。
		expect(within(form).queryByRole("button", { name: "保存" })).toBeNull();
		expect(
			within(form).queryByRole("button", { name: "キャンセル" }),
		).toBeNull();

		// 変更した瞬間に保存され、フォームは開いたままになる。
		fireEvent.change(within(form).getByLabelText("レベル"), {
			target: { value: "30" },
		});
		expect(onChange).toHaveBeenCalledTimes(1);
		const saved = onChange.mock.calls[0]?.[0] as BoxEntry[];
		expect(saved).toHaveLength(1);
		expect(saved[0]?.item.iv.pokemonName).toBe("Venusaur");
		expect(saved[0]?.item.iv.level).toBe(30);
		// 触っていない値は残り、候補フラグも引き継がれる。
		expect(saved[0]?.item.iv.skillLevel).toBe(1);
		expect(saved[0]?.item.iv.ingredient).toBe("AAA");
		expect(saved[0]?.item.nickname).toBe("はなこ");
		expect(saved[0]?.enabled).toBe(true);
		expect(screen.getByTestId("box-edit-form")).toBeTruthy();
	});

	test("レベルは100まで入力でき、上限超えは100に丸まる", () => {
		// 即時保存前提：フォームは開いたまま続けて編集でき、入力値は
		// その場でクランプされて保存される。
		const onChange = vi.fn();
		render(<BoxView entries={[venusaurEntry]} onChange={onChange} />);
		fireEvent.click(screen.getByRole("button", { name: "編集" }));
		const form = screen.getByTestId("box-edit-form");
		// 本家の現行上限70もそのまま入る（従来は60で頭打ちだった）。
		fireEvent.change(within(form).getByLabelText("レベル"), {
			target: { value: "70" },
		});
		expect(onChange).toHaveBeenCalledTimes(1);
		expect(
			(onChange.mock.calls[0]?.[0] as BoxEntry[])[0]?.item.iv.level,
		).toBe(70);

		// 100を超えた値は入力した瞬間に100に丸まって保存される。
		fireEvent.change(within(form).getByLabelText("レベル"), {
			target: { value: "150" },
		});
		expect(onChange).toHaveBeenCalledTimes(2);
		expect(
			(onChange.mock.calls[1]?.[0] as BoxEntry[])[0]?.item.iv.level,
		).toBe(100);
	});

	test("「閉じる」では追加の保存は起きず、編集フォームが閉じる", () => {
		// 旧「キャンセルでは onChange が呼ばれない」テストの置き換え。
		// 即時保存方式では変更はその場で保存済みで、キャンセルは無い。
		// 「閉じる」は保存を伴わずフォームを閉じるだけであることを見る。
		const onChange = vi.fn();
		render(<BoxView entries={[venusaurEntry]} onChange={onChange} />);
		fireEvent.click(screen.getByRole("button", { name: "編集" }));
		fireEvent.change(
			within(screen.getByTestId("box-edit-form")).getByLabelText("レベル"),
			{ target: { value: "30" } },
		);
		// 変更した瞬間に保存されている。
		expect(onChange).toHaveBeenCalledTimes(1);
		fireEvent.click(
			within(screen.getByTestId("box-edit-form")).getByRole("button", {
				name: "閉じる",
			}),
		);
		expect(onChange).toHaveBeenCalledTimes(1);
		expect(screen.queryByTestId("box-edit-form")).toBeNull();
	});

	test("食材タイプとサブスキルも変えられる", () => {
		// 即時保存前提：変更のたびに onChange が呼ばれ、最後の呼び出し
		// には両方の変更が累積して入っていることを見る。
		const onChange = vi.fn();
		render(<BoxView entries={[venusaurEntry]} onChange={onChange} />);
		fireEvent.click(screen.getByRole("button", { name: "編集" }));
		const form = screen.getByTestId("box-edit-form");
		// フォーム内の Select は表示順に並ぶ（ポケモン・食材タイプ・性格・
		// サブスキル Lv10/25/50/70/80）。accessible name が付かないため
		// 順番で指定する。
		const comboboxes = within(form).getAllByRole("combobox");
		fireEvent.mouseDown(comboboxes[1]!); // 食材タイプ
		fireEvent.click(screen.getByRole("option", { name: "AAB" }));

		// 即時保存で再描画され要素が差し替わるため、取り直してから
		// 次の Select を開く。Lv10 は fixture が既に
		// おてつだいボーナスを持っているため、別のサブスキル
		// （きのみの数S）へ変える（同じ値では onChange が発火しない）。
		fireEvent.mouseDown(within(form).getAllByRole("combobox")[3]!); // サブスキル Lv10
		fireEvent.click(
			screen.getByRole("option", { name: /きのみの数S/ }),
		);

		expect(onChange).toHaveBeenCalledTimes(2);
		const saved = onChange.mock.calls.at(-1)?.[0] as BoxEntry[];
		expect(saved[0]?.item.iv.ingredient).toBe("AAB");
		expect(saved[0]?.item.iv.subSkills.toProps().lv10?.name).toBe(
			"Berry Finding S",
		);
	});

	test("狭い画面のカード表示でも編集できる", () => {
		const onChange = vi.fn();
		stubMatchMedia(true);
		render(<BoxView entries={[venusaurEntry]} onChange={onChange} />);
		fireEvent.click(screen.getByRole("button", { name: "編集" }));
		const form = screen.getByTestId("box-edit-form");
		fireEvent.change(within(form).getByLabelText("スキルレベル"), {
			target: { value: "5" },
		});
		// 即時保存：変更した瞬間に onChange が呼ばれる。
		expect(onChange).toHaveBeenCalledTimes(1);
		const saved = onChange.mock.calls[0]?.[0] as BoxEntry[];
		expect(saved[0]?.item.iv.skillLevel).toBe(5);
		expect(saved[0]?.item.iv.level).toBe(60);
	});

	const mewEntry: BoxEntry = {
		item: new PokemonBoxItem(
			new PokemonIv({
				pokemonName: "Mew",
				level: 60,
				skillLevel: 1,
				ingredient: "AAA",
				nature: new Nature("Hardy"),
				subSkills: new SubSkillList({}),
			}),
		),
		enabled: true,
	};

	test("ミュウの編集ではセットスキルを選ぶと即時保存される", () => {
		const onChange = vi.fn();
		render(<BoxView entries={[mewEntry]} onChange={onChange} />);
		fireEvent.click(screen.getByRole("button", { name: "編集" }));
		const form = screen.getByTestId("box-edit-form");
		// Select の並びは ポケモン・セットスキル・食材タイプ・性格・
		// サブスキル…。セットスキルはミュウのときだけ出る。
		const comboboxes = within(form).getAllByRole("combobox");
		fireEvent.mouseDown(comboboxes[1]!); // セットスキル
		fireEvent.click(screen.getByRole("option", { name: "食材ゲットS" }));
		expect(onChange).toHaveBeenCalledTimes(1);
		const saved = onChange.mock.calls[0]?.[0] as BoxEntry[];
		expect(saved[0]?.item.iv.pokemonName).toBe("Mew");
		expect(saved[0]?.item.iv.versatileSkill).toBe("Ingredient Magnet S");
	});

	test("ミュウ以外ではセットスキルの選択欄は出ない", () => {
		const onChange = vi.fn();
		render(<BoxView entries={[venusaurEntry]} onChange={onChange} />);
		fireEvent.click(screen.getByRole("button", { name: "編集" }));
		const form = screen.getByTestId("box-edit-form");
		expect(
			within(form).queryByText("セットスキル（オールマイティー）"),
		).toBeNull();
	});
});

describe("BoxView のコピー", () => {
	beforeEach(() => {
		vi.stubGlobal("confirm", () => true);
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	function makeEntry(): BoxEntry {
		return createBoxEntry(
			new PokemonIv({
				pokemonName: "Venusaur",
				level: 60,
				skillLevel: 1,
				ingredient: "AAA",
			}),
			"はなこ",
		);
	}

	test("コピーで複製が元の直後に追加され、コピー側の編集フォームが開く", () => {
		const entry = makeEntry();
		const onChange = vi.fn();
		const { rerender } = render(
			<BoxView entries={[entry]} onChange={onChange} />,
		);
		fireEvent.click(screen.getByRole("button", { name: "コピー" }));
		expect(onChange).toHaveBeenCalledTimes(1);
		const next = onChange.mock.calls[0]?.[0] as BoxEntry[];
		expect(next).toHaveLength(2);
		// 元はそのまま、複製は新しい ID で全項目が一致する。
		expect(next[0]?.item.id).toBe(entry.item.id);
		expect(next[1]?.item.id).not.toBe(entry.item.id);
		expect(next[1]?.item.serialize()).toBe(entry.item.serialize());
		// 親が新しい一覧を渡すと、コピー側の編集フォームが開いている。
		rerender(<BoxView entries={next} onChange={onChange} />);
		const form = screen.getByTestId("box-edit-form");
		expect(
			(within(form).getByLabelText("レベル") as HTMLInputElement)
				.value,
		).toBe("60");
		expect(
			(
				within(form).getByLabelText(
					"ニックネーム（任意）",
				) as HTMLInputElement
			).value,
		).toBe("はなこ");
		// コピー側だけを編集すると、その瞬間にコピー側だけが保存され、
		// 元の項目は変わらない（即時保存）。
		fireEvent.change(within(form).getByLabelText("レベル"), {
			target: { value: "30" },
		});
		expect(onChange).toHaveBeenCalledTimes(2);
		const saved = onChange.mock.calls[1]?.[0] as BoxEntry[];
		expect(saved[0]?.item.iv.level).toBe(60);
		expect(saved[0]?.item.id).toBe(entry.item.id);
		expect(saved[1]?.item.iv.level).toBe(30);
		expect(saved[1]?.item.id).toBe(next[1]?.item.id);
	});

	test("狭い画面のカード表示でもコピーできる", () => {
		const entry = makeEntry();
		const onChange = vi.fn();
		stubMatchMedia(true);
		const { rerender } = render(
			<BoxView entries={[entry]} onChange={onChange} />,
		);
		fireEvent.click(screen.getByRole("button", { name: "コピー" }));
		expect(onChange).toHaveBeenCalledTimes(1);
		const next = onChange.mock.calls[0]?.[0] as BoxEntry[];
		expect(next).toHaveLength(2);
		expect(next[1]?.item.id).not.toBe(entry.item.id);
		expect(next[1]?.item.serialize()).toBe(entry.item.serialize());
		rerender(<BoxView entries={next} onChange={onChange} />);
		expect(screen.getByTestId("box-edit-form")).toBeTruthy();
	});
});

describe("BoxView の1日供給・お気に入り・ミント", () => {
	beforeEach(() => {
		// 前の describe の matchMedia スタブが残っていても表表示にする。
		stubMatchMedia(false);
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	function makeEntry(pokemonName: string): BoxEntry {
		return {
			item: new PokemonBoxItem(
				new PokemonIv({
					pokemonName,
					level: 60,
					skillLevel: 1,
					ingredient: "AAA",
				}),
			),
			enabled: true,
		};
	}

	test("1日供給量が一覧に表示される", () => {
		const entry = makeEntry("Venusaur");
		const detailMap = getDailyIngredientDetailMap(entry.item);
		const maps: BoxDetailMaps = new Map([[entry.item.id, detailMap]]);
		const onChange = vi.fn();
		render(
			<BoxView
				entries={[entry]}
				onChange={onChange}
				dailySupplyMaps={maps}
			/>,
		);
		expect(screen.getByText("1日供給")).toBeTruthy();
		// ハニーの1日供給量（小数1桁）が表示される。フシギバナは
		// 食材ゲットS持ちなので、ハニーの表示はランダム分を除いた
		// 固定分で、ランダム分は❓側にまとまる。
		const honeyFixed =
			(detailMap.honey?.total ?? 0) - (detailMap.honey?.skillRandom ?? 0);
		expect(screen.getByText(honeyFixed.toFixed(1))).toBeTruthy();
		expect(screen.getByLabelText("ランダムな食材")).toBeTruthy();
	});

	test("全種ランダムのスキル分は❓×総数にまとめ、固定分は食材ごとに表示される", () => {
		const entry = makeEntry("Plusle");
		const detailMap = getDailyIngredientDetailMap(entry.item);
		const maps: BoxDetailMaps = new Map([[entry.item.id, detailMap]]);
		const onChange = vi.fn();
		const { container } = render(
			<BoxView
				entries={[entry]}
				onChange={onChange}
				dailySupplyMaps={maps}
			/>,
		);
		// ❓は1つだけ出て、数はランダム分の合計（小数1桁）。
		const randomTotal = Object.values(detailMap).reduce(
			(sum, d) => sum + (d?.skillRandom ?? 0),
			0,
		);
		expect(randomTotal).toBeGreaterThan(0);
		expect(screen.getAllByLabelText("ランダムな食材")).toHaveLength(1);
		expect(
			container.querySelector(
				`[title^="ランダムな食材（スキルで全食材から） 1日 ${randomTotal.toFixed(1)}個"]`,
			),
		).toBeTruthy();
		// コーヒーは固定分（ベース＋追加分）だけが食材ごとに表示され、
		// ランダム分は差し引かれている。
		const coffeeFixed =
			(detailMap.coffee?.total ?? 0) - (detailMap.coffee?.skillRandom ?? 0);
		expect(
			container.querySelector(
				`[title^="${ingredientLabel("coffee")} 1日 ${coffeeFixed.toFixed(1)}個"]`,
			),
		).toBeTruthy();
		// ランダム分しかない食材（カカオ）は個別には並ばない。
		expect(
			container.querySelector(
				`[title^="${ingredientLabel("cacao")} 1日"]`,
			),
		).toBeNull();
		// 表示の合計（固定分＋❓）は従来の total 合計と一致する。
		const totalSum = Object.values(detailMap).reduce(
			(sum, d) => sum + (d?.total ?? 0),
			0,
		);
		const fixedSum = Object.values(detailMap).reduce(
			(sum, d) => sum + (d?.total ?? 0) - (d?.skillRandom ?? 0),
			0,
		);
		expect(fixedSum + randomTotal).toBeCloseTo(totalSum, 8);
	});

	test("★ボタンでお気に入りを付け外しできる", () => {
		const entry = makeEntry("Venusaur");
		const onChange = vi.fn();
		render(<BoxView entries={[entry]} onChange={onChange} />);
		const star = screen.getByRole("button", {
			name: "フシギバナのお気に入り",
		});
		expect(star.getAttribute("aria-pressed")).toBe("false");
		fireEvent.click(star);
		expect(onChange).toHaveBeenCalledTimes(1);
		const next = onChange.mock.calls[0]?.[0] as BoxEntry[];
		expect(next[0]?.item.favorites).not.toBe(0);
	});

	test("★のみで絞り込むとお気に入り以外が隠れる", () => {
		const starred = toggleFavoriteEntry(makeEntry("Venusaur"));
		const plain = makeEntry("Absol");
		const onChange = vi.fn();
		render(<BoxView entries={[starred, plain]} onChange={onChange} />);
		expect(screen.getByText("アブソル")).toBeTruthy();
		fireEvent.click(screen.getByLabelText(/★のみ/));
		expect(screen.queryByText("アブソル")).toBeNull();
		expect(screen.getByText("フシギバナ")).toBeTruthy();
	});

	test("ミント使用中は一覧の性格表示が補正なし（ミント）になる", () => {
		const entry: BoxEntry = {
			item: new PokemonBoxItem(
				buildBoxEntryIv({
					pokemonName: "Venusaur",
					level: 60,
					skillLevel: 1,
					ingredient: "AAA",
					nature: "Adamant",
					neutralizingMint: true,
					subSkills: {},
					nickname: "",
				}),
			),
			enabled: true,
		};
		render(<BoxView entries={[entry]} onChange={vi.fn()} />);
		// 性格は効果表示になり、ミントで無効化されると「—」＋
		// aria-label にミントと補正なしが入る。
		const view = screen.getByRole("img", { name: /ミント/ });
		expect(view.getAttribute("aria-label")).toContain("補正なし");
		expect(view.textContent).toBe("—");
	});

	test("手入力フォームにミントのチェックがあり、中立性格では無効", () => {
		render(<BoxView entries={[]} onChange={vi.fn()} />);
		fireEvent.click(screen.getByText("手入力で追加する"));
		const mint = screen.getByLabelText(
			"性格無効化ミント",
		) as HTMLInputElement;
		expect(mint.checked).toBe(false);
		// 既定の性格は Hardy（中立）なのでミントは使えない。
		expect(mint.disabled).toBe(true);
	});

	test("エクスポートでクリップボードに PstPokeBox 形式をコピーできる", async () => {
		const writeText = vi.fn(async (_text: string) => undefined);
		Object.defineProperty(navigator, "clipboard", {
			value: { writeText },
			configurable: true,
		});
		try {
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
							pokemonName: "Absol",
							level: 70,
							skillLevel: 1,
							ingredient: "AAA",
						}),
					),
					enabled: false,
				},
			];
			render(
				<BoxView
					entries={entries}
					onChange={vi.fn()}
					profileName="ボックス1"
				/>,
			);
			// どのプロファイルの何匹分か分かる表示になっている。
			expect(screen.getByText(/エクスポート（ボックス1）：2匹/)).toBeTruthy();
			fireEvent.click(
				screen.getByRole("button", { name: "クリップボードにコピー" }),
			);
			await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
			const copied = writeText.mock.calls[0]?.[0] as string;
			expect(JSON.parse(copied)).toEqual(
				entries.map((entry) => entry.item.serialize()),
			);
			expect(
				await screen.findByText(/クリップボードにコピーしました/),
			).toBeTruthy();
		} finally {
			Object.defineProperty(navigator, "clipboard", {
				value: undefined,
				configurable: true,
			});
		}
	});

	test("クリップボードが使えない場合は手動コピー用テキストを表示する", async () => {
		Object.defineProperty(navigator, "clipboard", {
			value: {
				writeText: vi.fn(async () => {
					throw new Error("denied");
				}),
			},
			configurable: true,
		});
		try {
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
			render(<BoxView entries={entries} onChange={vi.fn()} />);
			fireEvent.click(
				screen.getByRole("button", { name: "クリップボードにコピー" }),
			);
			const field = (await screen.findByLabelText(
				/エクスポートしたボックスJSON/,
			)) as HTMLTextAreaElement;
			expect(JSON.parse(field.value)).toEqual([
				entries[0]?.item.serialize(),
			]);
		} finally {
			Object.defineProperty(navigator, "clipboard", {
				value: undefined,
				configurable: true,
			});
		}
	});

	test("エクスポートでプロファイル名入りのファイルをダウンロードできる", () => {
		const createObjectURL = vi.fn((_blob: Blob) => "blob:mock");
		const revokeObjectURL = vi.fn((_url: string) => undefined);
		Object.defineProperty(URL, "createObjectURL", {
			value: createObjectURL,
			configurable: true,
		});
		Object.defineProperty(URL, "revokeObjectURL", {
			value: revokeObjectURL,
			configurable: true,
		});
		let clicked: { href: string; download: string } | undefined;
		const clickSpy = vi
			.spyOn(HTMLAnchorElement.prototype, "click")
			.mockImplementation(function (this: HTMLAnchorElement) {
				clicked = { href: this.href, download: this.download };
			});
		try {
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
			render(
				<BoxView
					entries={entries}
					onChange={vi.fn()}
					profileName="実ボックス"
				/>,
			);
			fireEvent.click(screen.getByRole("button", { name: "ファイルに保存" }));
			expect(createObjectURL).toHaveBeenCalledTimes(1);
			expect(clicked?.href).toBe("blob:mock");
			expect(clicked?.download).toBe("pokeday-box-実ボックス.json");
			expect(
				screen.getByText(/pokeday-box-実ボックス\.json として保存しました/),
			).toBeTruthy();
		} finally {
			clickSpy.mockRestore();
			// @ts-expect-error テスト用モックの後片付け
			delete URL.createObjectURL;
			// @ts-expect-error テスト用モックの後片付け
			delete URL.revokeObjectURL;
		}
	});

	test("ボックスが空のときエクスポートボタンは無効", () => {
		render(<BoxView entries={[]} onChange={vi.fn()} />);
		expect(
			(
				screen.getByRole("button", {
					name: "クリップボードにコピー",
				}) as HTMLButtonElement
			).disabled,
		).toBe(true);
		expect(
			(
				screen.getByRole("button", {
					name: "ファイルに保存",
				}) as HTMLButtonElement
			).disabled,
		).toBe(true);
	});
});
