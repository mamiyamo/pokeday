// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { describe, expect, test, vi } from "vitest";
import NumericTextField from "./NumericTextField";

/** 親が値を state で持つ現実的な使い方。 */
function renderField(initial: number, min = 0, max = 100) {
	const onChange = vi.fn();
	function Wrapper() {
		const [value, setValue] = React.useState(initial);
		return (
			<NumericTextField
				label="テスト"
				value={value}
				min={min}
				max={max}
				onChange={(v) => {
					onChange(v);
					setValue(v);
				}}
			/>
		);
	}
	render(<Wrapper />);
	const input = screen.getByLabelText("テスト") as HTMLInputElement;
	return { onChange, input };
}

describe("NumericTextField", () => {
	test("0を消して空欄にできる（編集中は空のまま）", () => {
		const { input, onChange } = renderField(0);
		fireEvent.focus(input);
		fireEvent.change(input, { target: { value: "" } });
		expect(input.value).toBe("");
		// 空欄の間は計算には最小値が使われる（上流と同じ）。
		expect(onChange).toHaveBeenLastCalledWith(0);
	});

	test("空欄のままフォーカスを外すと最小値で確定する", () => {
		const { input, onChange } = renderField(25, 1, 65);
		fireEvent.focus(input);
		fireEvent.change(input, { target: { value: "" } });
		fireEvent.blur(input);
		expect(onChange).toHaveBeenLastCalledWith(1);
		expect(input.value).toBe("1");
	});

	test("新しい値を打つとその値が伝わる", () => {
		const { input, onChange } = renderField(30, 1, 65);
		fireEvent.focus(input);
		fireEvent.change(input, { target: { value: "50" } });
		expect(onChange).toHaveBeenLastCalledWith(50);
		fireEvent.blur(input);
		expect(input.value).toBe("50");
	});

	test("範囲外の値はクランプされる", () => {
		const { input, onChange } = renderField(30, 1, 65);
		fireEvent.focus(input);
		fireEvent.change(input, { target: { value: "999" } });
		expect(onChange).toHaveBeenLastCalledWith(65);
		fireEvent.blur(input);
		expect(input.value).toBe("65");
	});

	test("外部から値が変わると表示が追従する", () => {
		const { input } = renderField(30, 1, 65);
		expect(input.value).toBe("30");
		fireEvent.focus(input);
		fireEvent.change(input, { target: { value: "45" } });
		fireEvent.blur(input);
		expect(input.value).toBe("45");
	});
});
