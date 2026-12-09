// ビルド識別子を生成する。
// 同じ識別子を2か所に書き出す：
// - public/version.json … サーバー側の「最新バージョン」。アプリが
//   起動時とフォアグラウンド復帰時にキャッシュなしで取得して比較する。
// - src/buildVersion.ts … JS バンドルに埋め込まれる「実行中バージョン」。
//   起動時に取得した version.json の値を実行中バージョンにしてしまうと、
//   index.html がキャッシュから返された冷起動では「古い JS が動いて
//   いるのに version.json は新しい」という状態を新版と誤記録して
//   更新を検出できない。そのため実行中バージョンはバンドル埋め込みを
//   正とする（src/ui/updateCheck.ts）。
// 生成物はどちらも .gitignore 済みでコミットしない。package.json の
// prebuild / predev / pretest から実行され、本番ビルド（GitHub
// Actions の `npm run build`）やテストでも自動で走る。
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// git が使える環境では短いコミット SHA を含めて確実に一意にする。
// 使えない環境（CI の特殊なチェックアウト等）でも時刻だけで一意になる。
let commit = "";
try {
	commit = execFileSync("git", ["rev-parse", "--short", "HEAD"], {
		cwd: root,
		encoding: "utf8",
		stdio: ["ignore", "pipe", "ignore"],
	}).trim();
} catch {
	commit = "";
}

const version = commit
	? `${new Date().toISOString()}-${commit}`
	: new Date().toISOString();
writeFileSync(
	join(root, "public", "version.json"),
	`${JSON.stringify({ version })}\n`,
);
writeFileSync(
	join(root, "src", "buildVersion.ts"),
	"// ビルド識別子（scripts/write-version.mjs が生成。コミットしない）。\n" +
		`export const BUILD_VERSION = ${JSON.stringify(version)};\n`,
);
console.log(`version: ${version}`);
