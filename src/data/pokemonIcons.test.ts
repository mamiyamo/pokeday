// @vitest-environment node
// ポケモン顔アイコンの対応完全性テスト：
// 上流データの全ポケモン（idForm）について、同梱画像への対応が
// POKEMON_ICON_FILES にあってファイルが実在するか、
// POKEMON_ICON_FALLBACK_IDFORMS に明示されているかのどちらかであること。
// 対応表は tools/fetch-pokemon-icons.py が生成する。
import { existsSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { pokemonsData, PokemonIv } from "../calc/upstream";
import {
	POKEMON_ICON_FALLBACK_IDFORMS,
	POKEMON_ICON_FILES,
} from "./pokemonIcons";

const pokemonDir = fileURLToPath(
	new URL("../../public/pokemon", import.meta.url),
);

function allEntries(): { idForm: number; name: string }[] {
	return pokemonsData.map((p) => ({
		idForm: new PokemonIv({
			pokemonName: p.name,
			level: 1,
			skillLevel: 1,
			ingredient: "AAA",
		}).idForm,
		name: p.name,
	}));
}

describe("ポケモン顔アイコンの対応", () => {
	test("全ポケモンに画像かフォールバックの明示がある", () => {
		const fallback = new Set(POKEMON_ICON_FALLBACK_IDFORMS);
		for (const { idForm, name } of allEntries()) {
			const file = POKEMON_ICON_FILES[idForm];
			if (file === undefined) {
				expect(
					fallback.has(idForm),
					`${name} (idForm=${idForm}) に対応もフォールバックもない`,
				).toBe(true);
			} else {
				expect(
					fallback.has(idForm),
					`${name} (idForm=${idForm}) が画像とフォールバックの両方にある`,
				).toBe(false);
				const path = join(pokemonDir, file);
				expect(existsSync(path), `${name}: ${file} がない`).toBe(true);
				expect(statSync(path).size).toBeGreaterThan(0);
			}
		}
	});

	test("対応表のファイルが全て実在し、余分な画像ファイルがない", () => {
		const referenced = new Set(Object.values(POKEMON_ICON_FILES));
		for (const file of referenced) {
			expect(existsSync(join(pokemonDir, file)), `${file} がない`).toBe(
				true,
			);
		}
		const onDisk = readdirSync(pokemonDir).filter((f) =>
			f.endsWith(".webp"),
		);
		expect(onDisk.sort()).toEqual([...referenced].sort());
	});

	test("フォールバックは Wiki にアイコンがない行のみ", () => {
		// 24601 = Pikachu (Low Key)。上流データ内のダミー行で、
		// Wiki の「ポケモンの一覧」にも載っていない。
		// 8639 = Riolu (Holiday) / 872 = Snom / 873 = Frosmoth。
		// 上流 placeholder で顔アイコンがない。
		expect(POKEMON_ICON_FALLBACK_IDFORMS).toEqual([24601, 8639, 872, 873]);
	});
});
