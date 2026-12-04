import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { configDefaults } from "vitest/config";

export default defineConfig({
	base: "/pokeday/",
	plugins: [react()],
	test: {
		globals: true,
		environment: "node",
		// 上流（upstream/）のテストは対象外。自リポジトリのテストのみ実行する。
		include: ["src/**/*.test.{ts,tsx}"],
		exclude: [...configDefaults.exclude],
	},
});
