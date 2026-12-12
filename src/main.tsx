import CssBaseline from "@mui/material/CssBaseline";
import { createTheme, responsiveFontSizes, ThemeProvider } from "@mui/material/styles";
import React from "react";
import { createRoot } from "react-dom/client";
import { registerServiceWorker } from "./pwa/registerServiceWorker";
import PokedayApp from "./ui/PokedayApp";

// 上流ツールと同じフォント（M PLUS 1p）を使う。読み込めない環境では
// システムフォントにフォールバックする。
const theme = responsiveFontSizes(
	createTheme({
		typography: {
			allVariants: {
				fontFamily: `"M PLUS 1p", "Hiragino Kaku Gothic ProN", sans-serif`,
			},
		},
	}),
);

createRoot(document.getElementById("root") as HTMLElement).render(
	<React.StrictMode>
		<ThemeProvider theme={theme}>
			<CssBaseline />
			<PokedayApp />
		</ThemeProvider>
	</React.StrictMode>,
);

// Service Worker（キャッシュ＋オフライン対応）。本番ビルドのみ登録され、
// 開発時や未対応環境では何もしない（src/pwa/registerServiceWorker.ts）。
registerServiceWorker();
