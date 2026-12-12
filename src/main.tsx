import React from "react";
import { createRoot } from "react-dom/client";
import { registerServiceWorker } from "./pwa/registerServiceWorker";
import PokedayApp from "./ui/PokedayApp";

// テーマ（ライト／ダーク）は PokedayApp 側で提供する。
createRoot(document.getElementById("root") as HTMLElement).render(
	<React.StrictMode>
		<PokedayApp />
	</React.StrictMode>,
);

// Service Worker（キャッシュ＋オフライン対応）。本番ビルドのみ登録され、
// 開発時や未対応環境では何もしない（src/pwa/registerServiceWorker.ts）。
registerServiceWorker();
