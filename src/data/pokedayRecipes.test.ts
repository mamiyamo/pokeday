// @vitest-environment node
// レシピの料理画像マッピングのテスト：全81品が image を持ち、
// 対応するファイルが public/dishes/ に存在すること。
// 画像は tools/fetch-dish-images.py で Wiki から取得・同梱する。
import { existsSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import {
	getRecipesByIngredient,
	pokedayRecipeBonusExceptions,
	pokedayRecipeGroups,
	recipeBonusForIngredientCount,
} from "./pokedayRecipes";
import { ingredientStrength } from "../calc/upstream";

const dishesDir = fileURLToPath(
	new URL("../../public/dishes", import.meta.url),
);

function allRecipes() {
	return pokedayRecipeGroups.flatMap((group) => group.recipes);
}

describe("料理画像", () => {
	test("レシピは全81品で、各 image のファイルが public/dishes/ に存在する", () => {
		const recipes = allRecipes();
		expect(recipes).toHaveLength(81);
		for (const recipe of recipes) {
			if (recipe.image === undefined) {
				continue;
			}
			expect(recipe.image, `${recipe.name} の image`).toMatch(
				/\.(png|webp)$/,
			);
			const file = join(dishesDir, recipe.image);
			expect(existsSync(file), `${recipe.name}: ${recipe.image}`).toBe(true);
			expect(statSync(file).size).toBeGreaterThan(0);
		}
	});

	test("全81品に画像がある", () => {
		const recipes = allRecipes();
		expect(recipes.filter((r) => r.image !== undefined)).toHaveLength(81);
		expect(recipes.filter((r) => r.image === undefined)).toHaveLength(0);
	});

	test("image の重複がない", () => {
		const images = allRecipes()
			.map((recipe) => recipe.image)
			.filter((image) => image !== undefined);
		expect(new Set(images).size).toBe(images.length);
	});

	test("public/dishes/ に余分なファイルがなく、合計サイズが2MB未満", () => {
		const files = readdirSync(dishesDir);
		const images = new Set(
			allRecipes()
				.map((recipe) => recipe.image)
				.filter((image) => image !== undefined),
		);
		expect(files.sort()).toEqual([...images].sort());
		const total = files.reduce(
			(sum, file) => sum + statSync(join(dishesDir, file)).size,
			0,
		);
		expect(total).toBeLessThan(2 * 1024 * 1024);
	});
});

describe("レシピボーナス", () => {
	test("全品で Σ(食材エナジー×必要数) × (1 + ボーナス) ≒ Lv1 エナジー", () => {
		// ゲームの定義: レシピ基本エナジー（Lv1）=
		// 食材の総エナジー × (1 + 食材の数ボーナス)。
		// つまり recipeBonus は baseEnergy に既に含まれている。
		// 最終エナジー計算で再び掛けると二重計算になるため、
		// ここでは「含まれている」こと自体を全品で担保する。
		for (const recipe of allRecipes()) {
			const ingredientEnergy = recipe.ingredients.reduce(
				(sum, ing) => sum + ingredientStrength[ing.name] * ing.count,
				0,
			);
			const expected = ingredientEnergy * (1 + recipe.recipeBonus / 100);
			const relError = Math.abs(expected - recipe.baseEnergy) / recipe.baseEnergy;
			expect(
				relError,
				`${recipe.name}: bonus=${recipe.recipeBonus}% expected≈${expected.toFixed(1)} base=${recipe.baseEnergy}`,
			).toBeLessThan(0.001);
			// 区分テーブルとも一致する（例外8品は1ランク上の固定値）。
			const totalCount = recipe.ingredients.reduce(
				(sum, ing) => sum + ing.count,
				0,
			);
			const exception = pokedayRecipeBonusExceptions[recipe.name];
			expect(
				recipe.recipeBonus,
				`${recipe.name}: ${totalCount}個`,
			).toBe(exception ?? recipeBonusForIngredientCount(totalCount));
		}
	});
});

describe("食材→レシピ逆引き", () => {
	test("食材ごとに使うレシピが Lv1 エナジー降順で返る", () => {
		const entries = getRecipesByIngredient();
		const byIngredient = new Map(
			entries.map((entry) => [entry.ingredient, entry.recipes]),
		);
		// ハチミツを使うのは16品。先頭は Lv1 が最大のみつあつめチョコワッフル。
		const honey = byIngredient.get("honey");
		expect(honey).toHaveLength(16);
		expect(honey?.[0]?.title).toBe("みつあつめチョコワッフル");
		expect(honey?.at(-1)?.title).toBe("ベイビィハニーカレー");
		const energies = (honey ?? []).map((r) => r.baseEnergy);
		expect(energies).toEqual([...energies].sort((a, b) => b - a));
		// ナッツを使うのは3品（タネばくだんナンカレーを含む）。
		expect(byIngredient.get("nuts")?.map((r) => r.title)).toEqual([
			"くさむすびサラダラップ",
			"おいしいシッポロールケーキ",
			"タネばくだんナンカレー",
		]);
		// シッポを使うのは3品。
		expect(byIngredient.get("tail")?.map((r) => r.title)).toEqual([
			"おいしいシッポロールケーキ",
			"ヤドンテールのペッパーサラダ",
			"あぶりテールカレー",
		]);
		// 逆引きの合計は全レシピの食材数の合計と一致する。
		const total = entries.reduce((sum, e) => sum + e.recipes.length, 0);
		const expected = allRecipes().reduce(
			(sum, r) => sum + r.ingredients.length,
			0,
		);
		expect(total).toBe(expected);
	});
});
