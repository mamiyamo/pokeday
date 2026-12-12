import { beforeEach, describe, expect, test, vi } from "vitest";
import { PokemonBoxItem, PokemonIv } from "./upstream";
import {
	POKEDAY_FILLER_TEAMS_STORAGE_KEY,
	loadBoxEntries,
	loadFillerTeams,
	loadManualTeams,
	loadNightTeam,
	saveBoxEntries,
	saveManualTeams,
	saveNightTeam,
	type BoxEntry,
	type ManualTeams,
	type NightTeam,
} from "./box";
import {
	POKEDAY_PROFILE_DATA_KEY_PREFIX,
	POKEDAY_PROFILES_STORAGE_KEY,
	activeProfile,
	addBoxProfile,
	deleteBoxProfile,
	duplicateBoxProfile,
	loadBoxProfiles,
	renameBoxProfile,
	switchBoxProfile,
} from "./profiles";

function makeEntry(pokemonName: string, level = 60): BoxEntry {
	return {
		item: new PokemonBoxItem(
			new PokemonIv({
				pokemonName,
				level,
				skillLevel: 1,
				ingredient: "AAA",
			}),
		),
		enabled: true,
	};
}

function boxNames(entries: BoxEntry[]): string[] {
	return entries.map((entry) => entry.item.iv.pokemonName);
}

describe("ボックスのプロファイル", () => {
	beforeEach(() => {
		let store: Record<string, string> = {};
		vi.stubGlobal("localStorage", {
			getItem: (key: string) => store[key] ?? null,
			setItem: (key: string, value: string) => {
				store[key] = value;
			},
			removeItem: (key: string) => {
				delete store[key];
			},
			clear: () => {
				store = {};
			},
		});
	});

	test("マイグレーション：既存のフラットキーがプロファイル1件目としてそのまま使える", () => {
		// プロファイル導入前の保存データを用意する。
		const entries = [makeEntry("Venusaur"), makeEntry("Absol")];
		saveBoxEntries(entries);
		const teams: ManualTeams = {
			みつあつめチョコワッフル: [entries[0]!.item.serialize(), null, null, null, null],
		};
		saveManualTeams(teams);
		expect(globalThis.localStorage.getItem(POKEDAY_PROFILES_STORAGE_KEY)).toBeNull();

		// 初回読み込みでプロファイル1件が作られ、データは消えない。
		const state = loadBoxProfiles();
		expect(state.profiles).toHaveLength(1);
		expect(state.profiles[0]!.name).toBe("ボックス1");
		expect(state.activeId).toBe(state.profiles[0]!.id);
		expect(boxNames(loadBoxEntries())).toEqual(["Venusaur", "Absol"]);
		expect(loadManualTeams()).toEqual(teams);
		// フラットキーはアクティブプロファイルの置き場として残る。
		expect(globalThis.localStorage.getItem("PokedayBox")).not.toBeNull();
	});

	test("壊れたプロファイル保存は初期化し直し、ボックスデータには触れない", () => {
		saveBoxEntries([makeEntry("Venusaur")]);
		globalThis.localStorage.setItem(POKEDAY_PROFILES_STORAGE_KEY, "not json");
		const state = loadBoxProfiles();
		expect(state.profiles).toHaveLength(1);
		expect(boxNames(loadBoxEntries())).toEqual(["Venusaur"]);
	});

	test("切り替えでボックスとチームがプロファイルごとに分かれる", () => {
		let state = loadBoxProfiles();
		const firstId = state.activeId;
		saveBoxEntries([makeEntry("Venusaur")]);
		saveManualTeams({
			みつあつめチョコワッフル: [
				makeEntry("Venusaur").item.serialize(),
				null,
				null,
				null,
				null,
			],
		});

		// 2件目を作ると空のボックスに切り替わる。
		state = addBoxProfile(state);
		expect(state.profiles).toHaveLength(2);
		expect(state.activeId).not.toBe(firstId);
		expect(loadBoxEntries()).toEqual([]);
		expect(loadManualTeams()).toEqual({});

		saveBoxEntries([makeEntry("Pikachu")]);
		const secondId = state.activeId;

		// 1件目に戻ると元のボックスとチームが戻る。
		state = switchBoxProfile(state, firstId);
		expect(state.activeId).toBe(firstId);
		expect(boxNames(loadBoxEntries())).toEqual(["Venusaur"]);
		expect(Object.keys(loadManualTeams())).toEqual([
			"みつあつめチョコワッフル",
		]);

		// 2件目に戻るとそちらのボックスが見える。
		state = switchBoxProfile(state, secondId);
		expect(boxNames(loadBoxEntries())).toEqual(["Pikachu"]);
		expect(loadManualTeams()).toEqual({});

		// 同じプロファイルへの切り替え・存在しない ID は何もしない。
		expect(switchBoxProfile(state, secondId)).toBe(state);
		expect(switchBoxProfile(state, "no-such-id")).toBe(state);
	});

	test("複製：アクティブなプロファイルをコピーし、独立して編集できる", () => {
		let state = loadBoxProfiles();
		const originalId = state.activeId;
		saveBoxEntries([makeEntry("Venusaur"), makeEntry("Absol")]);

		state = duplicateBoxProfile(state, originalId);
		expect(state.profiles).toHaveLength(2);
		expect(activeProfile(state).name).toBe("ボックス1 のコピー");
		// 複製側がアクティブになり、中身は同じ。
		expect(boxNames(loadBoxEntries())).toEqual(["Venusaur", "Absol"]);

		// 複製側を編集しても元のボックスは変わらない。
		saveBoxEntries([makeEntry("Venusaur", 65), makeEntry("Absol", 65)]);
		state = switchBoxProfile(state, originalId);
		expect(
			loadBoxEntries().map((entry) => entry.item.iv.level),
		).toEqual([60, 60]);
	});

	test("複製：非アクティブなプロファイルも複製できる", () => {
		let state = loadBoxProfiles();
		const firstId = state.activeId;
		saveBoxEntries([makeEntry("Venusaur")]);
		state = addBoxProfile(state);
		saveBoxEntries([makeEntry("Pikachu")]);

		state = duplicateBoxProfile(state, firstId);
		expect(state.profiles).toHaveLength(3);
		expect(activeProfile(state).name).toBe("ボックス1 のコピー");
		expect(boxNames(loadBoxEntries())).toEqual(["Venusaur"]);

		// 元の1件目も無事。
		state = switchBoxProfile(state, firstId);
		expect(boxNames(loadBoxEntries())).toEqual(["Venusaur"]);
	});

	test("名前変更：前後の空白は取り除かれ、空名は無視される", () => {
		let state = loadBoxProfiles();
		const id = state.activeId;
		state = renameBoxProfile(state, id, "  理想ボックス  ");
		expect(activeProfile(state).name).toBe("理想ボックス");
		expect(renameBoxProfile(state, id, "   ")).toBe(state);
		expect(renameBoxProfile(state, "no-such-id", "x")).toBe(state);
		// 保存し直しても名前が残る。
		expect(activeProfile(loadBoxProfiles()).name).toBe("理想ボックス");
	});

	test("削除ガード：最後の1件は削除できない", () => {
		const state = loadBoxProfiles();
		expect(deleteBoxProfile(state, state.activeId)).toBe(state);
		expect(loadBoxProfiles().profiles).toHaveLength(1);
	});

	test("削除：非アクティブなプロファイルとその退避データが消える", () => {
		let state = loadBoxProfiles();
		const firstId = state.activeId;
		saveBoxEntries([makeEntry("Venusaur")]);
		state = addBoxProfile(state);
		const secondId = state.activeId;
		saveBoxEntries([makeEntry("Pikachu")]);

		state = deleteBoxProfile(state, firstId);
		expect(state.profiles.map((profile) => profile.id)).toEqual([secondId]);
		expect(state.activeId).toBe(secondId);
		expect(
			globalThis.localStorage.getItem(
				`${POKEDAY_PROFILE_DATA_KEY_PREFIX}${firstId}`,
			),
		).toBeNull();
		expect(boxNames(loadBoxEntries())).toEqual(["Pikachu"]);
	});

	test("削除：アクティブなプロファイルを消すと残りの先頭に切り替わる", () => {
		let state = loadBoxProfiles();
		const firstId = state.activeId;
		saveBoxEntries([makeEntry("Venusaur")]);
		state = addBoxProfile(state);
		const secondId = state.activeId;
		saveBoxEntries([makeEntry("Pikachu")]);

		state = deleteBoxProfile(state, secondId);
		expect(state.profiles.map((profile) => profile.id)).toEqual([firstId]);
		expect(state.activeId).toBe(firstId);
		expect(boxNames(loadBoxEntries())).toEqual(["Venusaur"]);
	});
	test("スタッシュ内の旧すきま隊形式も、切り替え後に両枠自動で読める", () => {
		let state = loadBoxProfiles();
		const firstId = state.activeId;
		const venusaur = makeEntry("Venusaur");
		// 旧形式（隊全体の mode）をフラットキーに置き、別プロファイルへ
		// 切り替えてスタッシュへ退避させる。
		globalThis.localStorage.setItem(
			POKEDAY_FILLER_TEAMS_STORAGE_KEY,
			JSON.stringify({
				みつあつめチョコワッフル: {
					slots: [venusaur.item.serialize(), null],
					mode: "draw",
				},
			}),
		);
		state = addBoxProfile(state);
		expect(loadFillerTeams()).toEqual({});
		// 元のプロファイルへ戻すと、旧 mode は読まず両枠自動になる。
		state = switchBoxProfile(state, firstId);
		expect(loadFillerTeams()).toEqual({
			みつあつめチョコワッフル: {
				slots: [venusaur.item.serialize(), null],
				modes: ["auto", "auto"],
			},
		});
	});


	test("夜間編成はプロファイルとセットで切り替わり、複製にも付いてくる", () => {
		let state = loadBoxProfiles();
		const firstId = state.activeId;
		const venusaur = makeEntry("Venusaur");
		const nightTeam: NightTeam = [
			venusaur.item.serialize(),
			null,
			null,
			null,
			null,
		];
		saveNightTeam(nightTeam);
		// 新しいプロファイルでは夜間編成は空。
		state = addBoxProfile(state);
		expect(loadNightTeam()).toEqual([null, null, null, null, null]);
		// 元へ戻すと復元される。
		state = switchBoxProfile(state, firstId);
		expect(loadNightTeam()).toEqual(nightTeam);
		// 複製したプロファイルにも夜間編成が付いてくる。
		state = duplicateBoxProfile(state, firstId);
		expect(loadNightTeam()).toEqual(nightTeam);
	});
});
