import CssBaseline from "@mui/material/CssBaseline";
import { createTheme, ThemeProvider } from "@mui/material/styles";
import React from "react";
import { createRoot } from "react-dom/client";
import PokedayApp from "./ui/PokedayApp";

const theme = createTheme();

createRoot(document.getElementById("root") as HTMLElement).render(
	<React.StrictMode>
		<ThemeProvider theme={theme}>
			<CssBaseline />
			<PokedayApp />
		</ThemeProvider>
	</React.StrictMode>,
);
