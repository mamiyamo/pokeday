// @vitest-environment jsdom
// アイコン表示のテスト：上流 SVG・Serebii フォールバック・料理画像。
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { PokemonIv, Nature } from "../calc/upstream";
import {
	DishImage,
	IngredientIconView,
	NatureEffectView,
	PokemonIconView,
	SUBSKILL_RARITY_STYLE,
	SubSkillBadge,
	dishImageUrl,
	serebiiIconUrl,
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
	test("通常のポケモンは上流の SVG アイコンを表示する", () => {
		const { container } = render(
			<PokemonIconView idForm={idFormOf("Venusaur")} label="フシギバナ" />,
		);
		expect(container.querySelector("svg")).not.toBeNull();
		expect(container.querySelector("img")).toBeNull();
	});

	test("バケッチャ（710）は Serebii の顔アイコンを使う", () => {
		// 上流のポケモンデータにあるのは「Pumpkaboo (Small)」など
		// サイズ付きの名前（素の "Pumpkaboo" は存在しない）。
		// idForm はフォーム込みの値なので、図鑑番号は getIdByIdForm で取る。
		const idForm = idFormOf("Pumpkaboo (Small)");
		expect(PokemonIv.getIdByIdForm(idForm)).toBe(710);
		const { container } = render(
			<PokemonIconView idForm={idForm} label="バケッチャ" />,
		);
		const img = container.querySelector("img") as HTMLImageElement | null;
		expect(img).not.toBeNull();
		expect(img?.getAttribute("src")).toBe(serebiiIconUrl(710));
		expect(img?.getAttribute("src")).toContain("710.png");
		// 読み込めなければ上流の SVG（灰色プレースホルダー）にフォールバックする。
		fireEvent.error(img as HTMLImageElement);
		expect(container.querySelector("svg")).not.toBeNull();
	});

	test("ストリンダー（849）も Serebii の顔アイコンを使う", () => {
		// 849 は上流のポケモンデータ自体にまだ無いため、idForm を直接渡す。
		const { container } = render(
			<PokemonIconView idForm={849} label="ストリンダー" />,
		);
		const img = container.querySelector("img") as HTMLImageElement | null;
		expect(img?.getAttribute("src")).toContain("849.png");
	});

	test("ヒスイガーディはフォーム専用アイコンで表示される（Serebii は使わない）", () => {
		const idForm = idFormOf("Growlithe (Hisui)");
		expect(idForm).not.toBe(58);
		const { container } = render(
			<PokemonIconView idForm={idForm} label="ガーディ (ヒスイ)" />,
		);
		expect(container.querySelector("svg")).not.toBeNull();
		expect(container.querySelector("img")).toBeNull();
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
