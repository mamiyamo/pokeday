import React from "react";
import { BUILD_VERSION } from "../buildVersion";

/**
 * 新しいデプロイ（新バージョン）の検出と、キャッシュ回避リロード。
 *
 * 背景：GitHub Pages の index.html が Safari のキャッシュに残ると、
 * 古い JS を読み続けて更新できないことがある。
 *
 * 「実行中バージョン」は JS バンドルに埋め込まれたビルド識別子
 * （src/buildVersion.ts、scripts/write-version.mjs がビルド時に生成）
 * を正とする。起動時に取得した version.json の値を実行中バージョンに
 * してしまうと、アプリを閉じた状態から開き直した際、index.html が
 * キャッシュから返されて古い JS が動いているのに version.json だけ
 * 新しい値が返り、それを新版として記録して更新を検出できなくなる
 * （冷起動の穴）。埋め込み識別子なら、動いている JS が古ければ
 * 実行中バージョンも必ず古いので、確実に食い違いを検出できる。
 *
 * サーバー上の最新バージョンは version.json（同じ識別子を書き出した
 * もの）をキャッシュなしで取得して比べる。チェックは起動時と
 * フォアグラウンド復帰時だけ。ポーリングはしない。取得に失敗した
 * とき（オフライン、dev で version.json が無い等）は静かに何もしない。
 */

/**
 * 実行中バージョン。埋め込み識別子が空なら null（チェック無効）。
 * 生成モジュールは prebuild / predev / pretest で必ず生成されるため
 * 通常は文字列が入っている。
 */
export const RUNNING_VERSION: string | null =
	BUILD_VERSION.length > 0 ? BUILD_VERSION : null;

/** version.json の URL。毎回変わるクエリで HTTP キャッシュを回避する。 */
export function buildVersionUrl(baseUrl: string, cacheBuster: number): string {
	const base = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
	return `${base}version.json?t=${cacheBuster}`;
}

/** 取得した JSON が version.json として妥当なら version 文字列を返す。 */
export function parseVersion(data: unknown): string | null {
	if (typeof data !== "object" || data === null) {
		return null;
	}
	const version = (data as { version?: unknown }).version;
	return typeof version === "string" && version.length > 0 ? version : null;
}

/** 実行中バージョンと最新バージョンが食い違えば更新あり。 */
export function hasUpdate(
	runningVersion: string | null,
	latestVersion: string | null,
): boolean {
	return (
		runningVersion !== null &&
		latestVersion !== null &&
		runningVersion !== latestVersion
	);
}

type VersionFetcher = (
	url: string,
	init?: RequestInit,
) => Promise<Pick<Response, "ok" | "json">>;

/**
 * サーバー上の最新バージョンを取得する。
 * 失敗（通信エラー・404・不正な JSON）はすべて null を返し、
 * 呼び出し側は静かに諦める。
 */
export async function fetchLatestVersion(
	baseUrl: string,
	fetcher?: VersionFetcher,
	now: number = Date.now(),
): Promise<string | null> {
	try {
		const doFetch = fetcher ?? fetch;
		const response = await doFetch(buildVersionUrl(baseUrl, now), {
			cache: "no-store",
		});
		if (!response.ok) {
			return null;
		}
		return parseVersion(await response.json());
	} catch {
		return null;
	}
}

/**
 * キャッシュ回避リロード用の URL。
 * 現在の URL に v=<値> を付け、既存のクエリとハッシュはそのまま残す。
 * index.html がキャッシュから返されても、URL が変わることで
 * ブラウザに再取得させる。
 */
export function buildReloadUrl(currentUrl: string, cacheBuster: number): string {
	const url = new URL(currentUrl);
	url.searchParams.set("v", String(cacheBuster));
	return url.toString();
}

export type UpdateCheckResult =
	// 最新バージョンが実行中と異なる（リロードすべき）
	| "update"
	// 最新バージョンと実行中が同じ（最新版であることが確認できた）
	| "latest"
	// バージョンを取得できなかった（未検出。ただし検出済みの場合は "update"）
	| "unknown";

/**
 * バージョン監視フック。
 * - 実行中バージョンはバンドル埋め込みの識別子（RUNNING_VERSION）で
 *   固定。取得値で上書きすることは決してない（冷起動の穴対策）。
 * - 起動時と、タブがフォアグラウンドに戻るたび（visibilitychange /
 *   focus）に version.json を再取得し、埋め込みと食い違えば
 *   updateAvailable を立てる。
 * - checkManually はボタン押下用：再取得して結果を返す。
 * - runningVersion が null（埋め込みなし）の環境ではチェック無効：
 *   目印は付けず、checkManually は "unknown" を返す。
 *   テストからは第2引数で実行中バージョンを差し替えられる。
 */
export function useUpdateCheck(
	baseUrl: string = import.meta.env.BASE_URL || "/",
	runningVersion: string | null = RUNNING_VERSION,
): {
	updateAvailable: boolean;
	checkManually: () => Promise<UpdateCheckResult>;
} {
	const updateAvailableRef = React.useRef(false);
	const [updateAvailable, setUpdateAvailable] = React.useState(false);

	const check = React.useCallback(async (): Promise<UpdateCheckResult> => {
		if (runningVersion === null) {
			return updateAvailableRef.current ? "update" : "unknown";
		}
		const latest = await fetchLatestVersion(baseUrl);
		if (latest === null) {
			return updateAvailableRef.current ? "update" : "unknown";
		}
		if (hasUpdate(runningVersion, latest)) {
			updateAvailableRef.current = true;
			setUpdateAvailable(true);
			return "update";
		}
		return "latest";
	}, [baseUrl, runningVersion]);

	React.useEffect(() => {
		// 起動時チェック。冷起動で古い JS が動いていれば、この時点で
		// 埋め込みと最新が食い違い、そのまま更新を検出できる。
		void check();
		const onForeground = () => {
			void check();
		};
		const onVisibilityChange = () => {
			if (document.visibilityState === "visible") {
				onForeground();
			}
		};
		document.addEventListener("visibilitychange", onVisibilityChange);
		window.addEventListener("focus", onForeground);
		return () => {
			document.removeEventListener("visibilitychange", onVisibilityChange);
			window.removeEventListener("focus", onForeground);
		};
	}, [check]);

	return { updateAvailable, checkManually: check };
}
