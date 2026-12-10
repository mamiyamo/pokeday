import { describe, expect, test } from "vitest";
import { boxItemLabel, pokemonLabel } from "./names";

describe("boxItemLabel", () => {
	test("ニックネームがあれば種族名より優先する", () => {
		expect(
			boxItemLabel({
				nickname: "サブナ60",
				iv: { pokemonName: "Gardevoir" },
			}),
		).toBe("サブナ60");
	});

	test("ニックネームが無ければ種族名（日本語）になる", () => {
		expect(
			boxItemLabel({ nickname: "", iv: { pokemonName: "Gardevoir" } }),
		).toBe(pokemonLabel("Gardevoir"));
		expect(
			boxItemLabel({ nickname: "", iv: { pokemonName: "Gardevoir" } }),
		).toBe("サーナイト");
	});
});
