// @vitest-environment node
// レシピの料理画像マッピングのテスト：image を持つ品は
// 対応するファイルが public/dishes/ に存在すること。
// 画像のない品（新レシピ2品）は image 未設定でよい。
import { existsSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import {
	getRecipesByIngredient,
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
	test("レシピは全22品で、image を持つ品はファイルが public/dishes/ に存在する", () => {
		const recipes = allRecipes();
		expect(recipes).toHaveLength(22);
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

	test("新レシピ2品は画像なし（image 未設定）", () => {
		const recipes = allRecipes();
		for (const title of ["ワカクサカレーパン", "タネばくだんナンカレー"]) {
			const recipe = recipes.find((r) => r.title === title);
			expect(recipe).toBeDefined();
			expect(recipe?.image).toBeUndefined();
		}
		// 画像があるのは従来の20品だけ。
		expect(recipes.filter((r) => r.image !== undefined)).toHaveLength(20);
	});

	test("image の重複がない", () => {
		const images = allRecipes()
			.map((recipe) => recipe.image)
			.filter((image) => image !== undefined);
		expect(new Set(images).size).toBe(images.length);
	});

	test("public/dishes/ に余分なファイルがなく、合計サイズが1MB未満", () => {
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
		expect(total).toBeLessThan(1024 * 1024);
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
			// 目安テーブルとも一致する（39個→25% など境界を含む）。
			const totalCount = recipe.ingredients.reduce(
				(sum, ing) => sum + ing.count,
				0,
			);
			expect(
				recipeBonusForIngredientCount(totalCount),
				`${recipe.name}: ${totalCount}個`,
			).toBe(recipe.recipeBonus);
		}
	});
});

describe("食材→レシピ逆引き", () => {
	test("食材ごとに使うレシピが Lv1 エナジー降順で返る", () => {
		const entries = getRecipesByIngredient();
		const byIngredient = new Map(
			entries.map((entry) => [entry.ingredient, entry.recipes]),
		);
		// ハチミツを使うのは5品。先頭は Lv1 が最大のみつあつめチョコワッフル。
		const honey = byIngredient.get("honey");
		expect(honey).toHaveLength(5);
		expect(honey?.[0]?.title).toBe("みつあつめチョコワッフル");
		const energies = (honey ?? []).map((r) => r.baseEnergy);
		expect(energies).toEqual([...energies].sort((a, b) => b - a));
		// ナッツを使うのは3品（新レシピのタネばくだんナンカレーを含む）。
		expect(byIngredient.get("nuts")?.map((r) => r.title)).toEqual([
			"くさむすびサラダラップ",
			"おいしいシッポロールケーキ",
			"タネばくだんナンカレー",
		]);
		// シッポを使うのはロールケーキだけ。
		expect(byIngredient.get("tail")).toHaveLength(1);
		// 逆引きの合計は全レシピの食材数の合計と一致する。
		const total = entries.reduce((sum, e) => sum + e.recipes.length, 0);
		const expected = allRecipes().reduce(
			(sum, r) => sum + r.ingredients.length,
			0,
		);
		expect(total).toBe(expected);
	});
});
