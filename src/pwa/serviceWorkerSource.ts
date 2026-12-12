/**
 * Service Worker 本体（sw.js）のソース生成。
 *
 * ビルド時（vite.config.ts のプラグイン）に、ビルドバージョンと
 * プリキャッシュ一覧を埋め込んだ sw.js を dist へ出力する。
 * 生成物はコミットしない（dist/ は .gitignore 済み）。
 *
 * キャッシュ戦略：
 * - ナビゲーション（index.html）：network-first。オンラインでは常に
 *   最新 HTML を取得し、オフライン時だけキャッシュにフォールバック
 *   する。これにより「古い HTML が古い JS を読み続ける」状態を
 *   避ける（既存の version.json 更新検知＋再読み込みボタンとも
 *   併存できる）。
 * - ハッシュ付きアセット（assets/index-*.js 等）と画像
 *   （pokemon/ dishes/ berries/ icons/）：cache-first。初回訪問時の
 *   install で全てプリキャッシュするため、2回目以降は高速表示＋
 *   オフラインでも開ける。
 * - version.json：一切キャッシュしない（fetch ハンドラで素通し）。
 *   更新検知が古い値を掴むと再読み込みボタンが機能しなくなるため。
 * - Google Fonts：stale-while-revalidate（別キャッシュに保持し、
 *   バージョン更新でも消さない）。オフラインでもフォントが効く。
 *
 * 更新時の挙動：install で新バージョンのキャッシュを作り終えたら
 * skipWaiting + clients.claim で即座に切り替える。表示中のページは
 * メモリ上の旧 JS のまま動き続け、次回ナビゲーション（再読み込み
 * ボタンの v= 付き遷移を含む）は network-first で新 HTML を取る
 * ため、旧 HTML × 新アセットの混在は起きない。アプリは単一
 * バンドルで遅延チャンクが無く、画像は新キャッシュにも全て
 * プリキャッシュ済みなので、切り替え直後に旧ページが何かを取得
 * しに行っても不足しない。
 *
 * install 時の取得コスト：旧バージョンのキャッシュに同じ URL が
 * あればコピーして再ダウンロードを避ける（画像は URL が変わら
 * ないため）。ただし index.html とハッシュ付きアセットは常に
 * 新規取得する。トレードオフとして、同じファイル名のまま中身
 * だけ差し替えた画像は旧キャッシュのコピーが残り続ける（画像の
 * 差し替え時はファイル名を変えるか、サイトデータを消す必要が
 * ある）。
 */

export interface ServiceWorkerBuildOptions {
	/** ビルド識別子（scripts/write-version.mjs の version と同じ）。 */
	version: string;
	/** Vite の base（例 "/pokeday/"）。末尾スラッシュ付きを想定。 */
	basePath: string;
	/** プリキャッシュする絶対パス一覧（base 込み）。 */
	precacheUrls: string[];
}

/**
 * sw.js のソース文字列を生成する。
 * 生成コードは素の JavaScript で、テンプレートリテラルや
 * アロー関数に依存しない書き方にしてある（この関数側の
 * テンプレートリテラルと衝突させないため）。
 */
export function buildServiceWorkerSource(
	options: ServiceWorkerBuildOptions,
): string {
	const basePath = options.basePath.endsWith("/")
		? options.basePath
		: `${options.basePath}/`;
	const precacheUrls = [...new Set(options.precacheUrls)].sort();
	return `// pokeday Service Worker（ビルド時に生成。直接編集しない）
// 戦略: ナビゲーションは network-first、アセット・画像は cache-first、
// version.json はキャッシュしない。詳細は src/pwa/serviceWorkerSource.ts。
"use strict";

var VERSION = ${JSON.stringify(options.version)};
var BASE_PATH = ${JSON.stringify(basePath)};
var INDEX_URL = BASE_PATH + "index.html";
var CACHE_NAME = "pokeday-" + VERSION;
var FONT_CACHE_NAME = "pokeday-fonts";
var PRECACHE_URLS = ${JSON.stringify(precacheUrls, null, "\t")};

self.addEventListener("install", function (event) {
	event.waitUntil(
		(async function () {
			var cache = await caches.open(CACHE_NAME);
			// 旧バージョンのキャッシュから、同じ URL のものをコピーして
			// 再ダウンロードを避ける。index.html だけは常に新規取得する。
			var names = await caches.keys();
			var oldCaches = [];
			for (var i = 0; i < names.length; i++) {
				var name = names[i];
				if (
					name.indexOf("pokeday-") === 0 &&
					name !== CACHE_NAME &&
					name !== FONT_CACHE_NAME
				) {
					oldCaches.push(await caches.open(name));
				}
			}
			await Promise.all(
				PRECACHE_URLS.map(async function (url) {
					if (url !== INDEX_URL) {
						for (var j = 0; j < oldCaches.length; j++) {
							var hit = await oldCaches[j].match(url);
							if (hit) {
								await cache.put(url, hit);
								return;
							}
						}
					}
					var response = await fetch(url, { cache: "reload" });
					if (!response.ok) {
						throw new Error("precache failed: " + url);
					}
					await cache.put(url, response);
				}),
			);
			await self.skipWaiting();
		})(),
	);
});

self.addEventListener("activate", function (event) {
	event.waitUntil(
		(async function () {
			var names = await caches.keys();
			await Promise.all(
				names.map(function (name) {
					if (
						name.indexOf("pokeday-") === 0 &&
						name !== CACHE_NAME &&
						name !== FONT_CACHE_NAME
					) {
						return caches.delete(name);
					}
					return undefined;
				}),
			);
			await self.clients.claim();
		})(),
	);
});

function isFontRequest(url) {
	return (
		url.hostname === "fonts.googleapis.com" ||
		url.hostname === "fonts.gstatic.com"
	);
}

self.addEventListener("fetch", function (event) {
	var request = event.request;
	if (request.method !== "GET") {
		return;
	}
	var url;
	try {
		url = new URL(request.url);
	} catch (e) {
		return;
	}
	if (url.protocol !== "http:" && url.protocol !== "https:") {
		return;
	}
	var sameOrigin = url.origin === self.location.origin;

	// version.json は素通し（更新検知・再読み込みボタンのため）。
	if (sameOrigin && url.pathname === BASE_PATH + "version.json") {
		return;
	}

	// ナビゲーションは network-first。成功したら index.html の
	// キャッシュも最新化し、失敗（オフライン）したらキャッシュを返す。
	// 再読み込みボタンの v= 付き URL もここを通る。
	if (request.mode === "navigate") {
		event.respondWith(
			fetch(request)
				.then(function (response) {
					if (response && response.ok) {
						var copy = response.clone();
						caches.open(CACHE_NAME).then(function (cache) {
							return cache.put(INDEX_URL, copy);
						});
					}
					return response;
				})
				.catch(function () {
					return caches
						.match(INDEX_URL, { ignoreSearch: true })
						.then(function (cached) {
							if (cached) {
								return cached;
							}
							throw new Error("offline and no cached index.html");
						});
				}),
		);
		return;
	}

	// Google Fonts は stale-while-revalidate。
	if (isFontRequest(url)) {
		event.respondWith(
			caches.open(FONT_CACHE_NAME).then(function (cache) {
				return cache.match(request).then(function (cached) {
					var network = fetch(request)
						.then(function (response) {
							if (
								response &&
								(response.ok || response.type === "opaque")
							) {
								cache.put(request, response.clone());
							}
							return response;
						})
						.catch(function () {
							return cached;
						});
					return cached || network;
				});
			}),
		);
		return;
	}

	// 同一オリジン（base 配下）は cache-first。プリキャッシュに
	// 無いもの（更新直後の新画像など）は取得して実行時キャッシュする。
	if (sameOrigin && url.pathname.indexOf(BASE_PATH) === 0) {
		event.respondWith(
			caches
				.match(request, { ignoreSearch: true })
				.then(function (cached) {
					if (cached) {
						return cached;
					}
					return fetch(request).then(function (response) {
						if (response && response.ok) {
							var copy = response.clone();
							caches.open(CACHE_NAME).then(function (cache) {
								return cache.put(request, copy);
							});
						}
						return response;
					});
				}),
		);
	}
});
`;
}
