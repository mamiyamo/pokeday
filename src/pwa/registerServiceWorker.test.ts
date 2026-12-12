// Service Worker 登録条件のテスト：本番のみ・base 配下に登録し、
// 失敗しても例外を投げないこと。
import { describe, expect, it, vi } from "vitest";
import { registerServiceWorker } from "./registerServiceWorker";

describe("registerServiceWorker", () => {
	it("本番では base 配下の sw.js を base スコープで登録する", () => {
		const register = vi.fn(async () => undefined);
		registerServiceWorker({
			isProd: true,
			baseUrl: "/pokeday/",
			serviceWorker: { register },
		});
		expect(register).toHaveBeenCalledWith("/pokeday/sw.js", {
			scope: "/pokeday/",
		});
	});

	it("開発時（isProd=false）は登録しない", () => {
		const register = vi.fn(async () => undefined);
		registerServiceWorker({
			isProd: false,
			baseUrl: "/pokeday/",
			serviceWorker: { register },
		});
		expect(register).not.toHaveBeenCalled();
	});

	it("Service Worker 未対応環境では何もしない", () => {
		expect(() =>
			registerServiceWorker({
				isProd: true,
				baseUrl: "/pokeday/",
				serviceWorker: undefined,
			}),
		).not.toThrow();
	});

	it("登録が失敗（reject）しても例外を投げない", async () => {
		const register = vi.fn(async () => {
			throw new Error("registration failed");
		});
		expect(() =>
			registerServiceWorker({
				isProd: true,
				baseUrl: "/pokeday/",
				serviceWorker: { register },
			}),
		).not.toThrow();
		// reject が未処理にならないことを確認する（少し待つ）。
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(register).toHaveBeenCalledTimes(1);
	});
});
