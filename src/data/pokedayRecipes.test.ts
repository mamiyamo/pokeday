// @vitest-environment node
// レシピの料理画像マッピングのテスト：全20品に画像があり、
// 対応するファイルが public/dishes/ に存在すること。
import { existsSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { pokedayRecipeGroups } from "./pokedayRecipes";

const dishesDir = fileURLToPath(
	new URL("../../public/dishes", import.meta.url),
);

function allRecipes() {
	return pokedayRecipeGroups.flatMap((group) => group.recipes);
}

describe("料理画像", () => {
	test("全20品に image があり、ファイルが public/dishes/ に存在する", () => {
		const recipes = allRecipes();
		expect(recipes).toHaveLength(20);
		for (const recipe of recipes) {
			expect(recipe.image, `${recipe.name} の image`).toMatch(
				/\.(png|webp)$/,
			);
			const file = join(dishesDir, recipe.image);
			expect(existsSync(file), `${recipe.name}: ${recipe.image}`).toBe(true);
			expect(statSync(file).size).toBeGreaterThan(0);
		}
	});

	test("image の重複がない", () => {
		const images = allRecipes().map((recipe) => recipe.image);
		expect(new Set(images).size).toBe(images.length);
	});

	test("public/dishes/ に余分なファイルがなく、合計サイズが1MB未満", () => {
		const files = readdirSync(dishesDir);
		const images = new Set(allRecipes().map((recipe) => recipe.image));
		expect(files.sort()).toEqual([...images].sort());
		const total = files.reduce(
			(sum, file) => sum + statSync(join(dishesDir, file)).size,
			0,
		);
		expect(total).toBeLessThan(1024 * 1024);
	});
});
