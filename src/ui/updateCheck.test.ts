// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BUILD_VERSION } from "../buildVersion";
import {
	buildReloadUrl,
	buildVersionUrl,
	fetchLatestVersion,
	hasUpdate,
	parseVersion,
	RUNNING_VERSION,
	useUpdateCheck,
} from "./updateCheck";

describe("buildVersionUrl", () => {
	it("末尾スラッシュありのベースに version.json とクエリを付ける", () => {
		expect(buildVersionUrl("/pokeday/", 123)).toBe(
			"/pokeday/version.json?t=123",
		);
	});

	it("末尾スラッシュなしのベースでもスラッシュを補う", () => {
		expect(buildVersionUrl("/pokeday", 5)).toBe("/pokeday/version.json?t=5");
	});
});

describe("parseVersion", () => {
	it("妥当な version.json から version を取り出す", () => {
		expect(parseVersion({ version: "2026-12-09T00:00:00.000Z-abc1234" })).toBe(
			"2026-12-09T00:00:00.000Z-abc1234",
		);
	});

	it("形が違うものは null", () => {
		expect(parseVersion(null)).toBeNull();
		expect(parseVersion("v1")).toBeNull();
		expect(parseVersion({})).toBeNull();
		expect(parseVersion({ version: 42 })).toBeNull();
		expect(parseVersion({ version: "" })).toBeNull();
	});
});

describe("hasUpdate", () => {
	it("両方あり、異なれば true", () => {
		expect(hasUpdate("v1", "v2")).toBe(true);
	});

	it("同じなら false、どちらか欠けても false", () => {
		expect(hasUpdate("v1", "v1")).toBe(false);
		expect(hasUpdate(null, "v2")).toBe(false);
		expect(hasUpdate("v1", null)).toBe(false);
		expect(hasUpdate(null, null)).toBe(false);
	});
});

describe("buildReloadUrl", () => {
	it("v クエリを付け、既存のクエリとハッシュを壊さない", () => {
		expect(buildReloadUrl("https://example.com/pokeday/?a=1#frag", 999)).toBe(
			"https://example.com/pokeday/?a=1&v=999#frag",
		);
	});

	it("既存の v は新しい値に置き換える", () => {
		expect(buildReloadUrl("https://example.com/pokeday/?v=1", 2)).toBe(
			"https://example.com/pokeday/?v=2",
		);
	});
});

describe("fetchLatestVersion", () => {
	it("no-store で取得し、version を返す", async () => {
		const fetcher = vi.fn(async () => ({
			ok: true,
			json: async () => ({ version: "v9" }),
		}));
		await expect(fetchLatestVersion("/pokeday/", fetcher, 7)).resolves.toBe(
			"v9",
		);
		expect(fetcher).toHaveBeenCalledWith("/pokeday/version.json?t=7", {
			cache: "no-store",
		});
	});

	it("HTTP エラー・例外・不正な JSON はすべて null（静かに失敗）", async () => {
		const notOk = vi.fn(async () => ({
			ok: false,
			json: async () => ({}),
		}));
		await expect(fetchLatestVersion("/", notOk)).resolves.toBeNull();

		const throwing = vi.fn(async () => {
			throw new Error("offline");
		});
		await expect(fetchLatestVersion("/", throwing)).resolves.toBeNull();

		const badJson = vi.fn(async () => ({
			ok: true,
			json: async () => ({ nope: true }),
		}));
		await expect(fetchLatestVersion("/", badJson)).resolves.toBeNull();
	});
});

describe("useUpdateCheck", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	function stubVersionFetch(versionRef: { current: string }) {
		const fetcher = vi.fn(async () => ({
			ok: true,
			json: async () => ({ version: versionRef.current }),
		}));
		vi.stubGlobal("fetch", fetcher);
		return fetcher;
	}

	it("実行中バージョンと最新が一致すれば latest で、目印も付かない", async () => {
		const version = { current: "v1" };
		stubVersionFetch(version);
		const { result } = renderHook(() => useUpdateCheck("/pokeday/", "v1"));
		await expect(
			act(async () => result.current.checkManually()),
		).resolves.toBe("latest");
		expect(result.current.updateAvailable).toBe(false);
	});

	it("冷起動：起動時点で最新と食い違えば、手動チェックなしで検出する", async () => {
		// 古い JS（実行中 v1）がキャッシュから起動し、version.json は
		// no-store で新しい v2 が返るケース。旧実装では v2 を実行中
		// バージョンとして記録してしまい検出できなかった。
		const version = { current: "v2" };
		stubVersionFetch(version);
		const { result } = renderHook(() => useUpdateCheck("/pokeday/", "v1"));
		await waitFor(() => expect(result.current.updateAvailable).toBe(true));
		await expect(
			act(async () => result.current.checkManually()),
		).resolves.toBe("update");
	});

	it("フォアグラウンド復帰時に新しいバージョンを検出する", async () => {
		const version = { current: "v1" };
		stubVersionFetch(version);
		const { result } = renderHook(() => useUpdateCheck("/pokeday/", "v1"));
		await act(async () => {
			await result.current.checkManually();
		});
		expect(result.current.updateAvailable).toBe(false);
		version.current = "v2";
		await act(async () => {
			window.dispatchEvent(new Event("focus"));
		});
		await waitFor(() => expect(result.current.updateAvailable).toBe(true));
		// 検出済みの状態で手動チェックすると update を返す。
		await expect(
			act(async () => result.current.checkManually()),
		).resolves.toBe("update");
	});

	it("取得できない環境では unknown を返し、目印も付けない", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => {
				throw new Error("offline");
			}),
		);
		const { result } = renderHook(() => useUpdateCheck("/pokeday/", "v1"));
		await expect(
			act(async () => result.current.checkManually()),
		).resolves.toBe("unknown");
		expect(result.current.updateAvailable).toBe(false);
	});

	it("実行中バージョンが埋め込まれていない環境ではチェック無効", async () => {
		const version = { current: "v2" };
		stubVersionFetch(version);
		const { result } = renderHook(() => useUpdateCheck("/pokeday/", null));
		await expect(
			act(async () => result.current.checkManually()),
		).resolves.toBe("unknown");
		expect(result.current.updateAvailable).toBe(false);
	});
});

describe("BUILD_VERSION（生成モジュール）", () => {
	it("pretest / prebuild で生成された識別子が文字列で入っている", () => {
		expect(typeof BUILD_VERSION).toBe("string");
		expect(BUILD_VERSION.length).toBeGreaterThan(0);
		expect(RUNNING_VERSION).toBe(BUILD_VERSION);
	});
});
