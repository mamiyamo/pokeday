# 食材シミュ (Pokeday) for ポケモンスリープ

料理の最終エナジーと、必要な食材を集めるのにかかる稼働時間から、
料理ごとの稼働効率（エナジー ÷ 稼働日数）を見比べるツールです。

公開先（予定）: https://mamiyamo.github.io/pokeday/

## 効率の考え方

```
稼働効率 = 最終エナジー × 食数 ÷ 合計稼働日数
```

- 大きいほど効率がよい。
- 合計稼働日数はチーム合計の稼働日数（並行稼働の合計）で、カレンダー日数ではない。
- 最終エナジー = (baseEnergy + レシピレベルボーナス) × (1 + フィールドボーナス/100) × イベントの料理倍率（四捨五入）。
- おてつだいの前提は24時間・常時タップ・元気は常時満タン・睡眠スコア100・好物のきのみなし。
- 大成功の期待値は別表示で、効率式には入っていない。

## 構成

- `upstream/` — [nitoyon/pokesleep-tool](https://github.com/nitoyon/pokesleep-tool) の
  git submodule（ローカル開発用）。計算部品（ポケモンごとの食材供給量など）とデータ（ポケモン・イベント・
  フィールド）をここから参照する。ピン留めコミットは `git ls-files -s upstream` で確認できる。
  GitHub 上のリポジトリには submodule の gitlink を置かず、CI（`.github/workflows/deploy.yml`）
  では同じピン留めコミットを直接 clone して使う。
- `src/calc/Pokeday.ts` — 食材シミュの計算本体。稼働日数の最小化は線形計画法
  （ガウス・ジョルダン＋組み合わせ列挙）で行う。
- `src/calc/upstream.ts` — 上流への依存はこのアダプタ経由でのみ行う。
  上流のリネーム・移動はここで吸収する。
- `src/data/pokedayRecipes.ts` — レシピ定義（17品）。
  上流にはレシピ一覧がないため、ここで管理する。
  各レシピに必要なのは baseEnergy（Lv1 のエナジー）と食材4種までの必要数。
  全レシピ対応するには、ここに行を追加するだけ。
- `src/ui/PokedayApp.tsx` — 最小 UI（設定フォーム＋レシピ別テーブル）。

## 上流の更新方法

上流にポケモン／イベントの更新があれば、submodule のコミットを上げるだけ。
UI の更新を追う必要はない。

```sh
cd upstream
git fetch origin
git checkout <新しいコミット>
cd ..
git add upstream
npm test   # Pokeday.test.ts が回帰ゲート
npm run build
```

新しいピン留めコミットは `.github/workflows/deploy.yml` の clone ステップにも
同じ SHA で反映する（CI は submodule ではなく直接 clone する）。

## 開発

```sh
npm ci
npm test
npm run build
npm run dev
```

## 現状と今後

- MVP: 基準比較のみ。基準は食材ごとに固定の AAA ポケモン（Lv30/60、性格 Hardy、スキル Lv1）。
- ボックス入力は後のフェーズで追加する。計算層はすでにボックスを受け取れる形になっており、
  取り込み方法は既存ツールのボックス JSON の貼り付けを予定している。
- レシピは17品のみ。全レシピ対応には残り64品分のデータ収集が必要。

## Credits

- 計算部品とデータは [nitoyon/pokesleep-tool](https://github.com/nitoyon/pokesleep-tool)
  （MIT License）によるものです。
- このツールには広告枠・アナリティクスは意図的に含めていません。

## License

MIT License（LICENSE ファイル参照）。
