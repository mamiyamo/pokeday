// @vitest-environment jsdom
// アイコン表示のテスト：同梱の Wiki 顔アイコン・上流 SVG フォールバック・料理画像。
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { PokemonIv, Nature, type IngredientName } from "../calc/upstream";
import {
	berryImageUrl,
	BerryIconView,
	DishImage,
	INGREDIENT_SLOT_UNLOCK_LEVELS,
	IngredientIconView,
	IngredientSlotsView,
	NatureEffectView,
	PokemonIconView,
	SUBSKILL_RARITY_STYLE,
	SubSkillBadge,
	dishImageUrl,
	pokemonIconUrl,
} from "./icons";

function idFormOf(pokemonName: string): number {
	return new PokemonIv({
		pokemonName,
		level: 1,
		skillLevel: 1,
		ingredient: "AAA",
	}).idForm;
}

describe("PokemonIconView", () => {
	test("通常のポケモンは同梱の Wiki 顔アイコンを表示する", () => {
		const { container } = render(
			<PokemonIconView idForm={idFormOf("Venusaur")} label="フシギバナ" />,
		);
		const img = container.querySelector("img") as HTMLImageElement | null;
		expect(img).not.toBeNull();
		expect(img?.getAttribute("src")).toBe(pokemonIconUrl("003.webp"));
		expect(img?.getAttribute("src")).toContain("pokemon/003.webp");
		expect(container.querySelector("svg")).toBeNull();
		// 読み込めなければ上流の SVG アイコンにフォールバックする。
		fireEvent.error(img as HTMLImageElement);
		expect(container.querySelector("svg")).not.toBeNull();
	});

	test("バケッチャ（710）も Wiki 顔アイコンを使う", () => {
		// 上流のポケモンデータにあるのは「Pumpkaboo (Small)」など
		// サイズ付きの名前。サイズ違いは同一の顔アイコンを使う。
		const idForm = idFormOf("Pumpkaboo (Small)");
		expect(PokemonIv.getIdByIdForm(idForm)).toBe(710);
		const { container } = render(
			<PokemonIconView idForm={idForm} label="バケッチャ" />,
		);
		const img = container.querySelector("img") as HTMLImageElement | null;
		expect(img).not.toBeNull();
		expect(img?.getAttribute("src")).toContain("pokemon/710.webp");
		fireEvent.error(img as HTMLImageElement);
		expect(container.querySelector("svg")).not.toBeNull();
	});

	test("ストリンダー（849）はフォルム別の Wiki 顔アイコンを使う", () => {
		const { container } = render(
			<PokemonIconView
				idForm={idFormOf("Toxtricity (Amped)")}
				label="ストリンダー"
			/>,
		);
		const img = container.querySelector("img") as HTMLImageElement | null;
		expect(img?.getAttribute("src")).toContain("pokemon/849-amped.webp");
	});

	test("対応表にない idForm は上流の SVG アイコンを表示する", () => {
		// 849 はフォルムなしの素の値では実在しない（実在は Amped/Low Key）。
		// 対応表にないため上流 SVG（プレースホルダー）になる。
		const { container } = render(
			<PokemonIconView idForm={849} label="ストリンダー" />,
		);
		expect(container.querySelector("img")).toBeNull();
		expect(container.querySelector("svg")).not.toBeNull();
	});

	test("ヒスイガーディはフォルム専用の Wiki 顔アイコンを使う", () => {
		const idForm = idFormOf("Growlithe (Hisui)");
		expect(idForm).not.toBe(58);
		const { container } = render(
			<PokemonIconView idForm={idForm} label="ガーディ (ヒスイ)" />,
		);
		const img = container.querySelector("img") as HTMLImageElement | null;
		expect(img).not.toBeNull();
		expect(img?.getAttribute("src")).toContain("pokemon/058-hisui.webp");
		expect(container.querySelector("svg")).toBeNull();
	});
});

describe("IngredientIconView", () => {
	test("ナッツとシッポを含む全食材のアイコンが描画される", () => {
		for (const name of ["nuts", "tail", "apple", "honey"] as const) {
			const { container, unmount } = render(
				<IngredientIconView name={name} label={name} />,
			);
			expect(container.querySelector("svg")).not.toBeNull();
			unmount();
		}
	});
});

describe("IngredientSlotsView", () => {
	/** 要素に適用された生成 CSS（emotion）の宣言部分を取り出す。 */
	function cssRuleFor(el: HTMLElement): string {
		const styleText = Array.from(document.querySelectorAll("style"))
			.map((s) => s.textContent ?? "")
			.join("\n");
		return Array.from(el.classList)
			.map(
				(cls) =>
					styleText.match(new RegExp(`\\.${cls}\\{([^}]*)\\}`))?.[1] ??
					"",
			)
			.join(";");
	}

	const names: IngredientName[] = ["honey", "honey", "honey"];
	// 解放境界：2枠目は Lv30、3枠目は Lv60 で解放される。
	const cases: { level: number; locked: number[] }[] = [
		{ level: 29, locked: [1, 2] },
		{ level: 30, locked: [2] },
		{ level: 59, locked: [2] },
		{ level: 60, locked: [] },
	];
	for (const { level, locked } of cases) {
		test(`Lv${level} では未解放のスロットだけが薄くなる`, () => {
			render(
				<IngredientSlotsView names={names} level={level} size={18} />,
			);
			const icons = screen.getAllByRole("img", { name: "あまいミツ" });
			expect(icons).toHaveLength(3);
			icons.forEach((icon, index) => {
				const el = icon as HTMLElement;
				if (locked.includes(index)) {
					// 薄く（opacity 0.35）なり、title で解放レベルが分かる。
					expect(el.getAttribute("title")).toContain(
						`Lv${INGREDIENT_SLOT_UNLOCK_LEVELS[index]}で解放`,
					);
					expect(cssRuleFor(el)).toMatch(/opacity:\s*0\.35/);
				} else {
					expect(el.getAttribute("title")).toBe("あまいミツ");
					expect(cssRuleFor(el)).not.toMatch(/opacity/);
				}
			});
		});
	}
});

describe("DishImage", () => {
	test("料理画像の URL が dishes 配下を指す", () => {
		expect(dishImageUrl("bouncecurryudon.webp")).toContain(
			"dishes/bouncecurryudon.webp",
		);
	});

	test("料理画像が img として表示される", () => {
		render(
			<DishImage
				image="bouncecurryudon.webp"
				title="とびはねるカレーうどん"
			/>,
		);
		const img = screen.getByRole("img", {
			name: "とびはねるカレーうどん",
		}) as HTMLImageElement;
		expect(img.getAttribute("src")).toContain(
			"dishes/bouncecurryudon.webp",
		);
	});

	test("読み込めない画像は表示されない", () => {
		const { container } = render(
			<DishImage image="does-not-exist.webp" title="ない料理" />,
		);
		const img = container.querySelector("img") as HTMLImageElement | null;
		expect(img).not.toBeNull();
		fireEvent.error(img as HTMLImageElement);
		expect(container.querySelector("img")).toBeNull();
	});
});

describe("NatureEffectView", () => {
	test("アップ・ダウンを短縮ラベル＋▲▼で表示する", () => {
		// いじっぱり（Adamant）は上流定義で
		// おてつだいスピードアップ・食材確率ダウン。
		render(<NatureEffectView nature={new Nature("Adamant")} />);
		const view = screen.getByText("スピ▲食材▼");
		expect(view.getAttribute("aria-label")).toContain("いじっぱり");
		expect(view.getAttribute("aria-label")).toContain(
			"おてつだいスピードアップ",
		);
		expect(view.getAttribute("aria-label")).toContain("食材確率ダウン");
		// 食材アップの性格（ひかえめ=Modest は食材確率アップ・
		// おてつだいスピードダウン）は「食材▲スピ▼」になる。
		const { unmount } = render(
			<NatureEffectView nature={new Nature("Modest")} />,
		);
		expect(screen.getByText("食材▲スピ▼")).toBeTruthy();
		unmount();
	});

	test("中立性格は「—」で、正式名が aria-label に残る", () => {
		render(<NatureEffectView nature={new Nature("Hardy")} />);
		const view = screen.getByText("—");
		expect(view.getAttribute("aria-label")).toContain("がんばりや");
		expect(view.getAttribute("aria-label")).toContain("補正なし");
	});

	test("ミントで無効化すると補正なし表示になる", () => {
		render(<NatureEffectView nature={new Nature("Adamant", true)} />);
		const view = screen.getByText("—");
		expect(view.getAttribute("aria-label")).toContain("ミント");
	});
});

describe("SubSkillBadge", () => {
	test("金サブスキルは略称と金色で表示され、正式名が title に残る", () => {
		render(<SubSkillBadge name="Helping Bonus" />);
		const badge = screen.getByText("おてボ");
		expect(badge.getAttribute("data-rarity")).toBe("gold");
		expect(badge.getAttribute("title")).toBe("おてつだいボーナス");
		expect(badge.getAttribute("aria-label")).toBe("おてつだいボーナス");
	});

	test("青・白サブスキルも略称とレアリティが付く", () => {
		const { rerender } = render(<SubSkillBadge name="Skill Trigger M" />);
		expect(screen.getByText("スキ確M").getAttribute("data-rarity")).toBe(
			"blue",
		);
		rerender(<SubSkillBadge name="Skill Trigger S" />);
		expect(screen.getByText("スキ確S").getAttribute("data-rarity")).toBe(
			"white",
		);
		rerender(<SubSkillBadge name="Inventory Up L" />);
		expect(screen.getByText("所持L").getAttribute("data-rarity")).toBe(
			"blue",
		);
	});

	test("未知のサブスキルは何も表示しない", () => {
		const { container } = render(
			<SubSkillBadge name="存在しないサブスキル" />,
		);
		expect(container.innerHTML).toBe("");
	});

	test("レアリティ色は上流の配色と同じ", () => {
		expect(SUBSKILL_RARITY_STYLE.gold.background).toBe("#fbe778");
		expect(SUBSKILL_RARITY_STYLE.blue.background).toBe("#d3e9f7");
		expect(SUBSKILL_RARITY_STYLE.white.background).toBe("#f3f3f3");
	});
});

describe("BerryIconView", () => {
	test("タイプごとの同梱きのみ画像を表示し、読めなければ汎用SVGに落ちる", () => {
		const { container } = render(<BerryIconView type="water" />);
		const img = container.querySelector("img") as HTMLImageElement | null;
		expect(img).not.toBeNull();
		expect(img?.getAttribute("src")).toBe(berryImageUrl("oranberry.webp"));
		expect(img?.getAttribute("src")).toContain("berries/oranberry.webp");
		expect(container.querySelector("svg")).toBeNull();
		// 読み込めなければタイプ色の汎用 SVG にフォールバックする。
		fireEvent.error(img as HTMLImageElement);
		expect(container.querySelector("svg")).not.toBeNull();
	});

	test("好物は背景色が付き、EX好物（2.4倍）は一段濃くなる", () => {
		// MUI の sx は emotion のクラスで適用されるため、倍率に
		// よってクラス（＝背景色・枠のスタイル）が変わることで
		// 区別が付くことを確認する。
		const { container, rerender } = render(<BerryIconView type="grass" />);
		const plainClass = container.firstElementChild?.getAttribute("class");
		rerender(<BerryIconView type="grass" strengthBonus={2} />);
		const favoriteClass = container.firstElementChild?.getAttribute("class");
		expect(favoriteClass).not.toBe(plainClass);
		rerender(<BerryIconView type="grass" strengthBonus={2.4} />);
		const expertClass = container.firstElementChild?.getAttribute("class");
		expect(expertClass).not.toBe(favoriteClass);
		expect(expertClass).not.toBe(plainClass);
	});
});
