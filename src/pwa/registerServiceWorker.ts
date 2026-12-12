/**
 * Service Worker の登録。
 *
 * - 本番ビルド（import.meta.env.PROD）でのみ登録する。開発時
 *   （vite dev）に登録すると、キャッシュが開発中の変更を隠して
 *   しまうため。
 * - 登録パスとスコープは Vite の base（GitHub Pages の
 *   プロジェクトサイト /pokeday/ 配下）に合わせる。
 * - 登録に失敗してもアプリ自体は従来どおり動くので、失敗は
 *   静かに諦める（オフライン対応が効かないだけ）。
 */

export interface ServiceWorkerRegistrationEnv {
	/** 本番ビルドかどうか。 */
	isProd: boolean;
	/** Vite の base（例 "/pokeday/"）。 */
	baseUrl: string;
	/** navigator.serviceWorker 相当。未対応環境では undefined。 */
	serviceWorker:
		| {
				register: (
					scriptURL: string,
					options?: { scope?: string },
				) => Promise<unknown>;
		  }
		| undefined;
}

function defaultEnv(): ServiceWorkerRegistrationEnv {
	return {
		isProd: import.meta.env.PROD,
		baseUrl: import.meta.env.BASE_URL || "/",
		serviceWorker:
			typeof navigator !== "undefined" && "serviceWorker" in navigator
				? navigator.serviceWorker
				: undefined,
	};
}

/**
 * Service Worker を登録する。条件を満たさない環境では何もしない。
 * テストからは env を差し替えられる。
 */
export function registerServiceWorker(
	env: ServiceWorkerRegistrationEnv = defaultEnv(),
): void {
	if (!env.isProd || env.serviceWorker === undefined) {
		return;
	}
	const base = env.baseUrl.endsWith("/") ? env.baseUrl : `${env.baseUrl}/`;
	try {
		// 登録自体は軽いが、install のプリキャッシュ（画像一式）が
		// 初回表示の読み込みと競合しないよう、load 後に回す。
		const register = () => {
			env.serviceWorker
				?.register(`${base}sw.js`, { scope: base })
				.catch(() => {
					// 登録失敗時は従来どおり（キャッシュなし）で動く。
				});
		};
		if (
			typeof document !== "undefined" &&
			document.readyState !== "complete" &&
			typeof window !== "undefined"
		) {
			window.addEventListener("load", register, { once: true });
		} else {
			register();
		}
	} catch {
		// 同期的に失敗する環境でもアプリは止めない。
	}
}
