// @vitest-environment node
// きのみアイコンの対応完全性テスト：
// 全18タイプについて、同梱画像への対応が BERRY_ICON_FILES に
// あってファイルが実在すること。対応表は
// tools/fetch-berry-icons.py が生成する（Wiki「きのみ」の一覧と
// 上流の基礎エナジーで検証済み）。
import { existsSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { PokemonTypes } from "../calc/upstream";
import { BERRY_ICON_FILES, BERRY_NAME_JA } from "./berryIcons";

const berryDir = fileURLToPath(new URL("../../public/berries", import.meta.url));

describe("きのみアイコンの対応", () => {
	test("全タイプに画像と日本語名があり、ファイルが実在する", () => {
		expect(PokemonTypes).toHaveLength(18);
		for (const type of PokemonTypes) {
			const file = BERRY_ICON_FILES[type];
			expect(file, `${type} に対応がない`).toBeDefined();
			expect(BERRY_NAME_JA[type], `${type} の日本語名がない`).toBeTruthy();
			const path = join(berryDir, file);
			expect(existsSync(path), `${type}: ${file} がない`).toBe(true);
			expect(statSync(path).size).toBeGreaterThan(0);
		}
	});

	test("対応表のファイルが全て実在し、余分な画像ファイルがない", () => {
		const referenced = new Set(Object.values(BERRY_ICON_FILES));
		expect(referenced.size).toBe(18);
		const onDisk = readdirSync(berryDir).filter((f) => f.endsWith(".webp"));
		expect(onDisk.sort()).toEqual([...referenced].sort());
	});
});
