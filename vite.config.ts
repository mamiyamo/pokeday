import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin, type ResolvedConfig } from "vite";
import { configDefaults } from "vitest/config";
import { buildServiceWorkerSource } from "./src/pwa/serviceWorkerSource";

/**
 * Service Worker（sw.js）をビルド成果物として生成するプラグイン。
 *
 * プリキャッシュ一覧は「バンドル成果物（index.html・ハッシュ付き
 * アセット）＋ public/ 配下の全ファイル（画像・manifest・アイコン）」
 * から作る。version.json は更新検知用なので含めない。
 * キャッシュ名に使うビルド識別子は prebuild が書いた
 * public/version.json から読む（アプリの実行中バージョンと一致
 * させるため）。読めない場合は時刻で代用する。
 */
function pokedayServiceWorkerPlugin(): Plugin {
	let config: ResolvedConfig;
	return {
		name: "pokeday-service-worker",
		apply: "build",
		configResolved(resolved) {
			config = resolved;
		},
		generateBundle(_options, bundle) {
			const base = config.base.endsWith("/")
				? config.base
				: `${config.base}/`;
			const precacheUrls = new Set<string>();
			// index.html は Vite の HTML 生成より先にこのフックが
			// 走ることがあり bundle に含まれないため、明示的に入れる
			// （オフライン時のナビゲーションフォールバックに必須）。
			precacheUrls.add(`${base}index.html`);
			// バンドル成果物（assets/index-*.js 等）。
			for (const fileName of Object.keys(bundle)) {
				precacheUrls.add(`${base}${fileName}`);
			}
			// public/ 配下（画像・manifest・アイコン）。version.json は除外。
			const publicDir = config.publicDir;
			const walk = (dir: string): void => {
				for (const entry of readdirSync(dir)) {
					const fullPath = join(dir, entry);
					if (statSync(fullPath).isDirectory()) {
						walk(fullPath);
					} else {
						const rel = relative(publicDir, fullPath)
							.split(sep)
							.join("/");
						if (rel !== "version.json") {
							precacheUrls.add(`${base}${rel}`);
						}
					}
				}
			};
			walk(publicDir);
			// ビルド識別子（prebuild の write-version.mjs が生成）。
			let version = Date.now().toString(36);
			try {
				const parsed: unknown = JSON.parse(
					readFileSync(join(publicDir, "version.json"), "utf8"),
				);
				if (
					typeof parsed === "object" &&
					parsed !== null &&
					typeof (parsed as { version?: unknown }).version === "string"
				) {
					version = (parsed as { version: string }).version;
				}
			} catch {
				// version.json が無い環境では時刻の識別子で代用する。
			}
			this.emitFile({
				type: "asset",
				fileName: "sw.js",
				source: buildServiceWorkerSource({
					version,
					basePath: base,
					precacheUrls: [...precacheUrls],
				}),
			});
		},
	};
}

export default defineConfig({
	base: "/pokeday/",
	plugins: [react(), pokedayServiceWorkerPlugin()],
	test: {
		globals: true,
		environment: "node",
		// 上流（upstream/）のテストは対象外。自リポジトリのテストのみ実行する。
		include: ["src/**/*.test.{ts,tsx}"],
		exclude: [...configDefaults.exclude],
		// 全81レシピ化で初期描画が重くなり、CI ランナーでは既定の 5000ms を
		// PokedayApp.test.tsx が恒常的に超えるため、タイムアウトを引き上げる。
		testTimeout: 30000,
	},
});
