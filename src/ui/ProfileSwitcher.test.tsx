// @vitest-environment jsdom
// プロファイル切り替え UI のテスト：切り替え・追加・複製・
// 名前変更・削除（確認と最後の1件ガード）。
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import ProfileSwitcher from "./ProfileSwitcher";
import type { BoxProfile } from "../calc/profiles";

const twoProfiles: BoxProfile[] = [
	{ id: "p1", name: "ボックス1" },
	{ id: "p2", name: "理想ボックス" },
];

function renderSwitcher(
	profiles: BoxProfile[] = twoProfiles,
	activeId = "p1",
) {
	const handlers = {
		onSwitch: vi.fn(),
		onAdd: vi.fn(),
		onDuplicate: vi.fn(),
		onRename: vi.fn(),
		onDelete: vi.fn(),
	};
	render(
		<ProfileSwitcher profiles={profiles} activeId={activeId} {...handlers} />,
	);
	return handlers;
}

describe("ProfileSwitcher", () => {
	test("プロファイルを選ぶと切り替えが通知される", () => {
		const handlers = renderSwitcher();
		fireEvent.mouseDown(screen.getByRole("combobox"));
		fireEvent.click(screen.getByRole("option", { name: "理想ボックス" }));
		expect(handlers.onSwitch).toHaveBeenCalledWith("p2");
	});

	test("追加・複製ボタンが通知される（複製は表示中のプロファイル）", () => {
		const handlers = renderSwitcher();
		fireEvent.click(screen.getByRole("button", { name: "ボックスを追加" }));
		expect(handlers.onAdd).toHaveBeenCalledTimes(1);
		fireEvent.click(screen.getByRole("button", { name: "ボックスを複製" }));
		expect(handlers.onDuplicate).toHaveBeenCalledWith("p1");
	});

	test("名前変更ダイアログで保存すると通知される", () => {
		const handlers = renderSwitcher();
		fireEvent.click(screen.getByRole("button", { name: "名前を変更" }));
		const dialog = screen.getByRole("dialog");
		fireEvent.change(within(dialog).getByLabelText("ボックス名"), {
			target: { value: "現実ボックス" },
		});
		fireEvent.click(within(dialog).getByRole("button", { name: "保存" }));
		expect(handlers.onRename).toHaveBeenCalledWith("p1", "現実ボックス");
	});

	test("削除は確認ダイアログを挟み、キャンセルでは通知されない", () => {
		const handlers = renderSwitcher();
		fireEvent.click(screen.getByRole("button", { name: "ボックスを削除" }));
		const dialog = screen.getByRole("dialog");
		expect(within(dialog).getByText(/「ボックス1」を削除しますか/)).toBeTruthy();
		fireEvent.click(within(dialog).getByRole("button", { name: "キャンセル" }));
		expect(handlers.onDelete).not.toHaveBeenCalled();
	});

	test("削除ダイアログで確定すると通知される", () => {
		const handlers = renderSwitcher();
		fireEvent.click(screen.getByRole("button", { name: "ボックスを削除" }));
		const dialog = screen.getByRole("dialog");
		fireEvent.click(within(dialog).getByRole("button", { name: "削除" }));
		expect(handlers.onDelete).toHaveBeenCalledWith("p1");
	});

	test("プロファイルが1件だけのときは削除ボタンが無効", () => {
		renderSwitcher([twoProfiles[0]!], "p1");
		expect(
			(screen.getByRole("button", { name: "ボックスを削除" }) as HTMLButtonElement)
				.disabled,
		).toBe(true);
	});
});
