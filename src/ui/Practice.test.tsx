// @vitest-environment jsdom
// プラクティスダイアログのテスト：開いて「結果まで」で結果表示が出ること。
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { PokemonBoxItem, PokemonIv } from "../calc/upstream";
import { createPokedayHelpParameter } from "../calc/Pokeday";
import PracticeDialog from "./Practice";

function makeItem(pokemonName: string, level: number): PokemonBoxItem {
	return new PokemonBoxItem(
		new PokemonIv({ pokemonName, level, skillLevel: 3, ingredient: "AAA" }),
	);
}

describe("PracticeDialog", () => {
	it("開くと時計とコントロールが表示され、結果まで進めると結果が出る", () => {
		const team = [makeItem("Venusaur", 60), makeItem("Empoleon", 60)];
		render(
			<PracticeDialog
				open
				onClose={() => {}}
				recipeName="テスト料理"
				requirements={[{ name: "honey", count: 1 }]}
				dishEnergyTotal={1234}
				initialTeam={team}
				boxItems={team}
				helpParameter={createPokedayHelpParameter()}
				isGoodCampTicketSet={false}
			/>,
		);
		expect(screen.getByText(/プラクティス（テスト料理）/)).toBeTruthy();
		expect(screen.getByText(/1日目/)).toBeTruthy();
		expect(screen.getByRole("button", { name: "再生" })).toBeTruthy();

		fireEvent.click(screen.getByRole("button", { name: /結果まで/ }));
		// 集まれば完了表示、集まらなければ不足表示のどちらかが出る
		// （ログ行と区別するため、結果行のコロン付きで探す）。
		expect(screen.getByText(/集まりました：|不足：/)).toBeTruthy();
	});
});
