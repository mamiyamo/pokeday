// @vitest-environment jsdom
// 最小UIのスモークテスト：計算が走り、レシピ表が表示されること。
import { render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import PokedayApp from "./PokedayApp";

describe("PokedayApp", () => {
	test("レシピ表が表示される", async () => {
		render(<PokedayApp />);
		expect(await screen.findByText(/食材シミュ/)).toBeTruthy();
		expect(await screen.findByText("しんりょくアボカドグラタン")).toBeTruthy();
		expect(await screen.findByText("めざめるパワーシチュー")).toBeTruthy();
		expect(screen.getAllByText(/基準ポケモン/).length).toBeGreaterThan(0);
		expect(await screen.findByText(/自分のボックスでの計算は準備中です/)).toBeTruthy();
	});
});
