// @vitest-environment jsdom
// アイコン表示のテスト：上流 SVG・Serebii フォールバック・料理画像。
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { PokemonIv } from "../calc/upstream";
import {
	DishImage,
	IngredientIconView,
	PokemonIconView,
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
