// 数値入力：上流の NumericInputKeyboard と同じ方式。
// 編集中の生テキストを別に持ち、空欄を許す。フォーカスを外したときに
// 数値へ確定する（空欄は最小値、範囲外はクランプ、読めない文字は元の値）。
// MUI の TextField type="number" を数値 state に直結すると、
// "0" を消した瞬間に 0 へ戻ってしまい消せないため、この方式にする。
import TextField from "@mui/material/TextField";
import React from "react";

export default function NumericTextField({
	label,
	value,
	min,
	max,
	onChange,
	size = "small",
	disabled = false,
	sx,
	inputProps,
	"data-testid": testId,
}: {
	label: string;
	value: number;
	min?: number;
	max?: number;
	onChange: (value: number) => void;
	size?: "small" | "medium";
	disabled?: boolean;
	sx?: React.ComponentProps<typeof TextField>["sx"];
	inputProps?: React.ComponentProps<typeof TextField>["inputProps"];
	"data-testid"?: string;
}): React.JSX.Element {
	const minValue = min ?? 0;
	const maxValue = max ?? Number.MAX_SAFE_INTEGER;
	// 編集中の生テキスト。"" は空欄のままを表す。
	const [rawText, setRawText] = React.useState(value.toString());
	const [focused, setFocused] = React.useState(false);

	const clampValue = React.useCallback(
		(v: number): number => Math.max(minValue, Math.min(maxValue, v)),
		[minValue, maxValue],
	);

	// 外部から値が変わったら生テキストを追従させる（編集中は除く）。
	React.useEffect(() => {
		if (!focused) {
			setRawText(value.toString());
		}
	}, [value, focused]);

	const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
		const text = e.target.value.replace(/,/g, "");
		setRawText(text);
		if (text === "") {
			// 空欄のまま確定させず、最小値を計算には使う（上流と同じ）。
			onChange(minValue);
			return;
		}
		const parsed = Number(text);
		if (Number.isNaN(parsed)) {
			return;
		}
		onChange(clampValue(parsed));
	};

	const commit = () => {
		const text = rawText.replace(/,/g, "");
		if (text === "") {
			onChange(minValue);
			setRawText(minValue.toString());
		} else {
			const parsed = Number(text);
			if (Number.isNaN(parsed)) {
				setRawText(value.toString());
			} else {
				const clamped = clampValue(parsed);
				onChange(clamped);
				setRawText(clamped.toString());
			}
		}
		setFocused(false);
	};

	return (
		<TextField
			label={label}
			type="number"
			size={size}
			disabled={disabled}
			value={focused ? rawText : value.toString()}
			onChange={handleChange}
			onFocus={() => {
				setFocused(true);
				setRawText(value.toString());
			}}
			onBlur={commit}
			onKeyDown={(e) => {
				if (e.key === "Enter") {
					(e.target as HTMLInputElement).blur();
				}
			}}
			slotProps={{ htmlInput: { min: minValue, max: maxValue, ...inputProps } }}
			sx={sx}
			data-testid={testId}
		/>
	);
}
