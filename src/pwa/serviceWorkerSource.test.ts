// Service Worker 生成ソースのテスト。
// 生成した sw.js をモックの SW 環境（self / caches / fetch）で
// 実際に評価し、install / activate / fetch の挙動を検証する。
import { describe, expect, it, vi } from "vitest";
import { buildServiceWorkerSource } from "./serviceWorkerSource";

const BASE = "/pokeday/";
const ORIGIN = "https://mamiyamo.github.io";
const PRECACHE = [
	"/pokeday/index.html",
	"/pokeday/assets/index-abc123.js",
	"/pokeday/pokemon/001.webp",
	"/pokeday/dishes/curry.png",
	"/pokeday/manifest.webmanifest",
];

interface MockResponse {
	ok: boolean;
	status: number;
	type: string;
	body: string;
	clone: () => MockResponse;
}

function mockResponse(body: string, ok = true): MockResponse {
	return {
		ok,
		status: ok ? 200 : 404,
		type: "basic",
		body,
		clone: () => mockResponse(body, ok),
	};
}

type RequestLike = string | { url: string };

function requestUrl(request: RequestLike): string {
	const raw = typeof request === "string" ? request : request.url;
	// 相対パスはオリジン付きに正規化してキーにする。
	return raw.startsWith("/") ? `${ORIGIN}${raw}` : raw;
}

class MockCache {
	readonly store = new Map<string, MockResponse>();

	async match(
		request: RequestLike,
		options?: { ignoreSearch?: boolean },
	): Promise<MockResponse | undefined> {
		const url = requestUrl(request);
		if (this.store.has(url)) {
			return this.store.get(url);
		}
		if (options?.ignoreSearch) {
			const noSearch = url.split("?")[0];
			for (const [key, value] of this.store) {
				if (key.split("?")[0] === noSearch) {
					return value;
				}
			}
		}
		return undefined;
	}

	async put(request: RequestLike, response: MockResponse): Promise<void> {
		this.store.set(requestUrl(request), response);
	}

	async addAll(urls: string[]): Promise<void> {
		for (const url of urls) {
			this.store.set(requestUrl(url), mockResponse(`precached:${url}`));
		}
	}
}

class MockCacheStorage {
	readonly caches = new Map<string, MockCache>();

	async open(name: string): Promise<MockCache> {
		let cache = this.caches.get(name);
		if (!cache) {
			cache = new MockCache();
			this.caches.set(name, cache);
		}
		return cache;
	}

	async keys(): Promise<string[]> {
		return [...this.caches.keys()];
	}

	async delete(name: string): Promise<boolean> {
		return this.caches.delete(name);
	}

	async match(
		request: RequestLike,
		options?: { ignoreSearch?: boolean },
	): Promise<MockResponse | undefined> {
		for (const cache of this.caches.values()) {
			const hit = await cache.match(request, options);
			if (hit) {
				return hit;
			}
		}
		return undefined;
	}
}

interface FetchEventMock {
	request: { url: string; method: string; mode: string };
	respondWith: ReturnType<typeof vi.fn>;
	waitUntil: ReturnType<typeof vi.fn>;
}

function createSwEnv() {
	const handlers = new Map<string, (event: FetchEventMock) => void>();
	const cacheStorage = new MockCacheStorage();
	const fetchMock = vi.fn(
		async (input: string | { url: string }): Promise<MockResponse> => {
			const url = requestUrl(input);
			return mockResponse(`network:${url}`);
		},
	);
	const self = {
		location: { origin: ORIGIN },
		addEventListener: (type: string, handler: (e: FetchEventMock) => void) => {
			handlers.set(type, handler);
		},
		skipWaiting: vi.fn(async () => undefined),
		clients: { claim: vi.fn(async () => undefined) },
	};
	return { handlers, cacheStorage, fetchMock, self };
}

function loadServiceWorker(
	env: ReturnType<typeof createSwEnv>,
	version = "2026-12-12T00:00:00.000Z-abc1234",
) {
	const source = buildServiceWorkerSource({
		version,
		basePath: BASE,
		precacheUrls: PRECACHE,
	});
	const run = new Function("self", "caches", "fetch", "URL", source);
	run(env.self, env.cacheStorage, env.fetchMock, URL);
	return source;
}

async function dispatchLifecycle(
	env: ReturnType<typeof createSwEnv>,
	type: "install" | "activate",
): Promise<void> {
	const handler = env.handlers.get(type);
	expect(handler).toBeTruthy();
	let waited: Promise<unknown> | undefined;
	handler?.({
		request: { url: `${ORIGIN}${BASE}`, method: "GET", mode: "navigate" },
		respondWith: vi.fn(),
		waitUntil: vi.fn((p: Promise<unknown>) => {
			waited = p;
		}),
	});
	await waited;
}

/** fetch イベントを発火し、respondWith された応答（無ければ null）を返す。 */
async function dispatchFetch(
	env: ReturnType<typeof createSwEnv>,
	request: { url: string; method?: string; mode?: string },
): Promise<MockResponse | null> {
	const handler = env.handlers.get("fetch");
	expect(handler).toBeTruthy();
	let responded: Promise<MockResponse> | undefined;
	handler?.({
		request: {
			url: request.url,
			method: request.method ?? "GET",
			mode: request.mode ?? "cors",
		},
		respondWith: vi.fn((p: Promise<MockResponse>) => {
			responded = p;
		}),
		waitUntil: vi.fn(),
	});
	if (!responded) {
		return null;
	}
	return responded;
}

describe("buildServiceWorkerSource", () => {
	it("バージョンとプリキャッシュ一覧が埋め込まれる", () => {
		const env = createSwEnv();
		const source = loadServiceWorker(env);
		expect(source).toContain("2026-12-12T00:00:00.000Z-abc1234");
		for (const url of PRECACHE) {
			expect(source).toContain(url);
		}
		// version.json はプリキャッシュに含めない前提（呼び出し側で除外）。
		expect(source).toContain('BASE_PATH + "version.json"');
	});

	it("install で全プリキャッシュをバージョン付きキャッシュに入れ skipWaiting する", async () => {
		const env = createSwEnv();
		loadServiceWorker(env);
		await dispatchLifecycle(env, "install");
		const cache = env.cacheStorage.caches.get(
			"pokeday-2026-12-12T00:00:00.000Z-abc1234",
		);
		expect(cache).toBeTruthy();
		for (const url of PRECACHE) {
			expect(cache?.store.has(`${ORIGIN}${url}`)).toBe(true);
		}
		expect(env.self.skipWaiting).toHaveBeenCalledTimes(1);
	});

	it("install 時、画像は旧キャッシュからコピーし index.html は新規取得する", async () => {
		const env = createSwEnv();
		const oldCache = await env.cacheStorage.open("pokeday-old-version");
		await oldCache.put(
			"/pokeday/pokemon/001.webp",
			mockResponse("old-image"),
		);
		await oldCache.put("/pokeday/index.html", mockResponse("old-html"));
		loadServiceWorker(env);
		await dispatchLifecycle(env, "install");
		const cache = env.cacheStorage.caches.get(
			"pokeday-2026-12-12T00:00:00.000Z-abc1234",
		);
		// 画像はコピー（fetch されていない）。
		expect(
			cache?.store.get(`${ORIGIN}/pokeday/pokemon/001.webp`)?.body,
		).toBe("old-image");
		const fetchedUrls = env.fetchMock.mock.calls.map((c) => String(c[0]));
		expect(fetchedUrls).not.toContain("/pokeday/pokemon/001.webp");
		// index.html は新規取得。
		expect(fetchedUrls).toContain("/pokeday/index.html");
		expect(cache?.store.get(`${ORIGIN}/pokeday/index.html`)?.body).toBe(
			`network:${ORIGIN}/pokeday/index.html`,
		);
	});

	it("activate で旧キャッシュを消し、現行とフォント用は残して claim する", async () => {
		const env = createSwEnv();
		await env.cacheStorage.open("pokeday-old-version");
		await env.cacheStorage.open("pokeday-fonts");
		await env.cacheStorage.open("unrelated-cache");
		loadServiceWorker(env);
		await dispatchLifecycle(env, "install");
		await dispatchLifecycle(env, "activate");
		const names = await env.cacheStorage.keys();
		expect(names).not.toContain("pokeday-old-version");
		expect(names).toContain("pokeday-2026-12-12T00:00:00.000Z-abc1234");
		expect(names).toContain("pokeday-fonts");
		expect(names).toContain("unrelated-cache");
		expect(env.self.clients.claim).toHaveBeenCalledTimes(1);
	});

	it("ナビゲーションは network-first で、キャッシュの index.html も最新化する", async () => {
		const env = createSwEnv();
		loadServiceWorker(env);
		await dispatchLifecycle(env, "install");
		env.fetchMock.mockClear();
		const response = await dispatchFetch(env, {
			url: `${ORIGIN}${BASE}?v=12345`,
			mode: "navigate",
		});
		expect(response?.body).toBe(`network:${ORIGIN}${BASE}?v=12345`);
		// 非同期のキャッシュ更新を待つ。
		await new Promise((resolve) => setTimeout(resolve, 0));
		const cache = env.cacheStorage.caches.get(
			"pokeday-2026-12-12T00:00:00.000Z-abc1234",
		);
		expect(cache?.store.get(`${ORIGIN}/pokeday/index.html`)?.body).toBe(
			`network:${ORIGIN}${BASE}?v=12345`,
		);
	});

	it("オフラインのナビゲーションはキャッシュの index.html を返す（v= 付きでも）", async () => {
		const env = createSwEnv();
		loadServiceWorker(env);
		await dispatchLifecycle(env, "install");
		env.fetchMock.mockRejectedValue(new Error("offline"));
		const response = await dispatchFetch(env, {
			url: `${ORIGIN}${BASE}?v=99999`,
			mode: "navigate",
		});
		expect(response?.body).toBe(`network:${ORIGIN}/pokeday/index.html`);
	});

	it("version.json はキャッシュせず素通しする", async () => {
		const env = createSwEnv();
		loadServiceWorker(env);
		await dispatchLifecycle(env, "install");
		const response = await dispatchFetch(env, {
			url: `${ORIGIN}${BASE}version.json?t=12345`,
		});
		expect(response).toBeNull();
	});

	it("画像は cache-first（キャッシュにあればネットワークへ行かない）", async () => {
		const env = createSwEnv();
		loadServiceWorker(env);
		await dispatchLifecycle(env, "install");
		env.fetchMock.mockClear();
		const response = await dispatchFetch(env, {
			url: `${ORIGIN}/pokeday/pokemon/001.webp`,
		});
		expect(response?.body).toBe(`network:${ORIGIN}/pokeday/pokemon/001.webp`);
		expect(env.fetchMock).not.toHaveBeenCalled();
	});

	it("キャッシュに無い同一オリジン資源は取得して実行時キャッシュする", async () => {
		const env = createSwEnv();
		loadServiceWorker(env);
		await dispatchLifecycle(env, "install");
		const response = await dispatchFetch(env, {
			url: `${ORIGIN}/pokeday/pokemon/999.webp`,
		});
		expect(response?.body).toBe(`network:${ORIGIN}/pokeday/pokemon/999.webp`);
		await new Promise((resolve) => setTimeout(resolve, 0));
		const cache = env.cacheStorage.caches.get(
			"pokeday-2026-12-12T00:00:00.000Z-abc1234",
		);
		expect(cache?.store.has(`${ORIGIN}/pokeday/pokemon/999.webp`)).toBe(true);
	});

	it("GET 以外と対象外オリジンは素通しする", async () => {
		const env = createSwEnv();
		loadServiceWorker(env);
		await dispatchLifecycle(env, "install");
		expect(
			await dispatchFetch(env, {
				url: `${ORIGIN}/pokeday/pokemon/001.webp`,
				method: "POST",
			}),
		).toBeNull();
		expect(
			await dispatchFetch(env, { url: "https://example.com/x.png" }),
		).toBeNull();
	});

	it("Google Fonts は stale-while-revalidate で別キャッシュに入る", async () => {
		const env = createSwEnv();
		loadServiceWorker(env);
		await dispatchLifecycle(env, "install");
		const fontUrl =
			"https://fonts.googleapis.com/css2?family=M+PLUS+1p&display=swap";
		const first = await dispatchFetch(env, { url: fontUrl });
		expect(first?.body).toBe(`network:${fontUrl}`);
		await new Promise((resolve) => setTimeout(resolve, 0));
		const fontCache = env.cacheStorage.caches.get("pokeday-fonts");
		expect(fontCache?.store.has(fontUrl)).toBe(true);
		// 2回目はキャッシュを即返しつつ裏で再取得する。
		env.fetchMock.mockClear();
		const second = await dispatchFetch(env, { url: fontUrl });
		expect(second?.body).toBe(`network:${fontUrl}`);
		expect(env.fetchMock).toHaveBeenCalledTimes(1);
	});
});
