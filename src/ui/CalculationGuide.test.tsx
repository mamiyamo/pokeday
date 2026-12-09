// @vitest-environment jsdom
// 計算方法の解説ダイアログのテスト：3層の見出し表示と閉じる操作。
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import CalculationGuideDialog from "./CalculationGuide";

describe("CalculationGuideDialog", () => {
	it("3層の見出しと参考枠の見出しが表示される", () => {
		render(<CalculationGuideDialog open onClose={() => {}} />);
		expect(
			screen.getByRole("heading", { name: "計算方法" }),
		).toBeTruthy();
		expect(
			screen.getByRole("heading", {
				name: "1. 前提条件（pokeday 側で決めていること）",
			}),
		).toBeTruthy();
		expect(
			screen.getByRole("heading", { name: "2. 上流の計算から得る数値" }),
		).toBeTruthy();
		expect(
			screen.getByRole("heading", { name: "3. pokeday 側の当てはめ" }),
		).toBeTruthy();
		expect(
			screen.getByRole("heading", {
				name: "参考枠の計算（効率には含めません）",
			}),
		).toBeTruthy();
		// 効率式と前提のキーワードが本文に含まれる。
		expect(
			screen.getByText(/稼働効率 ＝ 料理の最終エナジー × 食数 ÷ 合計稼働日数/),
		).toBeTruthy();
		expect(screen.getByText(/起きている時間 15.5時間/)).toBeTruthy();
	});

	it("閉じるボタンで onClose が呼ばれる", () => {
		const onClose = vi.fn();
		render(<CalculationGuideDialog open onClose={onClose} />);
		fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it("閉じているときは何も表示しない", () => {
		render(<CalculationGuideDialog open={false} onClose={() => {}} />);
		expect(screen.queryByRole("heading", { name: "計算方法" })).toBeNull();
	});
});
