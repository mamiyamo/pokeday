import * as React from "react";
import {
	Box,
	Dialog,
	DialogContent,
	DialogTitle,
	IconButton,
	Typography,
} from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";

/**
 * 計算方法の解説ダイアログ。
 *
 * 構成は3層（前提条件／上流の計算で出る数値／pokeday側の当てはめ）＋
 * 参考枠の計算＋読み方の注意。文面は src/calc の実装と一致させること
 * （数値・規則を変えたらここも直す）。
 */
export default function CalculationGuideDialog(props: {
	open: boolean;
	onClose: () => void;
}): React.JSX.Element {
	const { open, onClose } = props;
	return (
		<Dialog open={open} onClose={onClose} fullWidth maxWidth="md">
			<DialogTitle sx={{ pr: 6 }}>
				計算方法
				<IconButton
					aria-label="閉じる"
					onClick={onClose}
					sx={{ position: "absolute", right: 8, top: 8 }}
				>
					<CloseIcon />
				</IconButton>
			</DialogTitle>
			<DialogContent dividers>
				<Typography variant="body2" sx={{ mb: 2 }}>
					表示される数字は、大きく3つの層で決まります。① pokeday
					側で決めている前提条件、②
					ポケモンの強さ計算（上流 nitoyon/pokesleep-tool
					の計算）から得る数値、③ その数値を pokeday
					が料理の効率に当てはめる方法、です。このページでは ①
					と ③ を説明します。② の内部の計算方法は上流の仕様のため、
					ここでは「何を渡して何が返ってくるか」だけを示します。
				</Typography>

				<Section title="1. 前提条件（pokeday 側で決めていること）">
					<Item term="レシピレベル">
						既定は 70 です（ステップ1で変更できます）。料理の
						Lv1 エナジーにレシピレベルのボーナス率を足したものが
						表示エナジーになります。レシピごとのレシピボーナスは
						Lv1 エナジーに最初から含まれているので、二重には
						足しません。
					</Item>
					<Item term="フィールドボーナス">
						既定は 95% です（ステップ1で変更できます）。最終
						エナジーは「表示エナジー ×（1 ＋ フィールド
						ボーナス%）× イベント倍率」で、四捨五入します。
					</Item>
					<Item term="睡眠スコア">
						内部で常に 100 に固定しています。このため1日は
						「起きている時間 15.5時間 ＋ 寝ている時間 8.5時間」
						として扱います。
					</Item>
					<Item term="元気">
						「元気は常時満タン」が既定で ON です（ステップ1の
						おてつだいの条件で変更できます）。元気 81%
						以上はおてつだいが最速の帯域なので、満タンを保つ
						前提の数字がそのまま最速の数字になります。
					</Item>
					<Item term="タップ頻度">
						既定では起きている間・寝ている間とも「常時タップ」
						です（ステップ1で変更できます）。タップ間隔が
						空くほど、時間あたりに集まる量は減ります。
					</Item>
					<Item term="元気回復の想定">
						上流の既定の想定として、仲間からの元気回復
						（げんきオールS相当・1回18を1日3回）が計算に
						入っています。元気維持の参考枠（シナリオA）では、
						二重に数えないようこの想定だけ 0 にしています。
					</Item>
					<Item term="おてつだいボーナス">
						自分の編成については、チーム内でサブスキル
						「おてつだいボーナス」を持つ人数（最大4人）ぶんを
						全員に適用して計算し直します。基準側は常に 0 です。
					</Item>
					<Item term="食数と必要食材">
						既定は1日3食です（1食にも切り替えられます）。
						必要食材の数は「レシピの必要数 × 食数」です。
						食材ごとに「集める」を OFF にした食材は
						持ち越し（最初から持っている前提）として必要数から
						外します。
					</Item>
				</Section>

				<Section title="2. 上流の計算から得る数値">
					<Typography variant="body2" sx={{ mb: 1 }}>
						ポケモン1匹ごとに、そのポケモンの情報（レベル・
						食材構成・サブスキル・性格・スキルレベル。ミュウは
						セットしたスキルも）を上流の計算に渡し、24時間
						あたりの次の数値を受け取ります。おてつだい間隔の
						決まり方など、計算の内側は上流の仕様どおりで、
						pokeday 側では変更していません。
					</Typography>
					<Bullet>
						通常のおてつだいで集める食材の数（食材ごと）
					</Bullet>
					<Bullet>スキルで得られる食材の総量</Bullet>
					<Bullet>通常のおてつだい回数と、スキル発動回数（期待値）</Bullet>
					<Bullet>きのみエナジーとスキルエナジー</Bullet>
					<Bullet>1日の元気の推移（最低値など）</Bullet>
					<Typography variant="body2" sx={{ mt: 1 }}>
						起きている時間帯だけの供給量が要るときは、計算する
						時間を 15.5時間に区切って同じ計算を行い、寝ている
						時間帯ぶんは「24時間の量 − 起きている時間帯の量」で
						求めます。
					</Typography>
				</Section>

				<Section title="3. pokeday 側の当てはめ">
					<SubTitle>必要食材とチームボーナス</SubTitle>
					<Typography variant="body2" sx={{ mb: 1 }}>
						チームが決まったら、チーム全体で効くスキル
						（後述のチームボーナス）の食材ぶんを必要数から
						差し引いて、残りを集める稼働時間を計算します。
						ただしボーナスの大きさは「どれだけ働くか」で
						変わるため、この計算は最大5回繰り返します。
					</Typography>
					<Bullet>
						1回目は、全員が24時間働く前提でボーナスを
						計算し、差し引いて稼働時間を求めます。
					</Bullet>
					<Bullet>
						2回目以降は、前回の稼働時間に応じて各メンバー
						のスキル発動を按分し、働いていないメンバーは
						ボーナスの受け手に数えないようにして、ボーナス
						を計算し直します。数字が振れやすい編成でも
						安定するよう、今回と前回のボーナスの平均を
						使います。
					</Bullet>
					<Bullet>
						稼働時間とボーナスの変化がどちらも 0.1%
						未満になったら、そこで打ち切ります。
					</Bullet>
					<Typography variant="body2" sx={{ mt: 1, mb: 1 }}>
						このため、少ししか働かないポケモンのスキルは、
						その分だけ小さく数えられます。
					</Typography>
					<SubTitle>自分の編成の稼働日数</SubTitle>
					<Bullet>
						まず「1日働いたらどれだけ集まるか」を使って、
						メンバーごとの担当量を決めます（担当の合計時間が
						最も短くなる配分を選びます）。
					</Bullet>
					<Bullet>
						担当量を時間に換算します。集める速さは起きている
						時間帯と寝ている時間帯で違うため、起きている
						時間帯の速さで集め、足りなければ寝ている時間帯の
						速さで集めます。食材は同時に集まるので、その
						ポケモンの時間は一番遅い食材に合わせます。
					</Bullet>
					<Bullet>
						1匹の上限は24時間です。上限に達して担当を
						集め切れない分は、まだ時間に余裕のあるメンバーが
						肩代わりします。それでも集め切れない分は
						「不足」として表示し、その料理の効率は出しません。
					</Bullet>
					<Bullet>
						合計稼働日数 ＝ 全員の稼働時間の合計 ÷ 24時間 です。
					</Bullet>
					<SubTitle>基準の稼働日数</SubTitle>
					<Typography variant="body2" sx={{ mb: 1 }}>
						基準は、食材ごとに決まった基準ポケモン（例：ネギは
						カモネギ）を1匹ずつ並べた編成です。既定では
						レベル60・性格は無補正・スキルレベル1・サブスキル
						なしで、ステップ1でレベル（30/60）とサブスキルを
						変えられます。基準側は24時間の上限を付けずに
						担当量の配分だけを解くため、1匹が1日を超えて働く
						前提の数字になり、効率は常に出ます。自分の編成と
						基準で上限の扱いが違うのは、このためです。
					</Typography>
					<SubTitle>稼働効率</SubTitle>
					<Typography
						variant="body2"
						sx={{
							mb: 1,
							fontWeight: 700,
							textAlign: "center",
						}}
					>
						稼働効率 ＝ 料理の最終エナジー × 食数 ÷ 合計稼働日数
					</Typography>
					<Typography variant="body2" sx={{ mb: 1 }}>
						表の「大成功の期待値」は、この効率とは別の参考表示で、
						大成功の確率ぶんを最終エナジーに上乗せした値です。
					</Typography>
					<SubTitle>スキルで得る食材の振り分け</SubTitle>
					<Typography variant="body2" sx={{ mb: 1 }}>
						上流からは「スキルで得られる食材の総量」だけが
						返ってくるため、種類への振り分けは pokeday
						側の規則で行います。
					</Typography>
					<Bullet>
						食材ゲットS（マグネット系）とビルドアップ：
						全20種類に均等に配ります。
					</Bullet>
					<Bullet>
						食材セレクトS：そのポケモン固有の決まった食材
						セットの中で均等に配ります。かいりきバサミは
						ポテト・オイル・トマト・コーンの4種類が固定です。
					</Bullet>
					<Bullet>
						プラス：通常分は全種類に均等、追加分は1枠目の
						食材にまとめて計上します（相方のポケモンが
						チームにいる前提で計算します）。
					</Bullet>
					<Bullet>
						ゆびをふる等のランダム系スキルは、食材は 0 として
						扱います。
					</Bullet>
					<SubTitle>チームボーナス（チーム全体で効くスキル）</SubTitle>
					<Bullet>
						おてつだいサポートS：発動回数 × 1回で付与する
						おてつだい回数 ×「チーム全員の、おてつだい1回
						あたりの食材の平均」が、追加の食材になります。
						平均は、各メンバーが働いている時間で重み付け
						します。
					</Bullet>
					<Bullet>
						おてつだいブースト：付与する回数は、所持者と
						同じタイプのポケモンの種類数で決まります。
						1回あたりの量は全員の合計（働いている時間で
						重み付け）を使います。
					</Bullet>
					<Bullet>
						スキルコピー（バリヤード系統・メタモン）：仲間の
						スキル発動1回ぶんの平均 × 自分の発動回数です。
						平均は、コピー先が働いている時間で重み付け
						します。発動するスキルの強さは、コピーする側の
						スキルレベルで評価します。コピーできないスキル
						（あくむ・ヒールパルス・りゅうせいぐん・
						サイコブレイク）は対象外で、サポートS・ブースト・
						コピー自体をコピーしても 0 です。
					</Bullet>
					<Bullet>
						ほっぺすりすり（トゲデマル）：仲間のスキルが
						追加で発動する期待値を加えます。追加発動の確率は
						「1 −（1 − 仲間のスキル発動率）^（トゲデマルの
						スキルレベル ＋ 1）」で、追加ぶんの強さは発動する
						ポケモン自身のレベルで評価します。期待値は、
						対象が働いている時間で重み付けします。
					</Bullet>
					<Bullet>
						付与されたおてつだいではスキルは発動しない前提で、
						素の食材ときのみだけを数えます。
					</Bullet>
					<SubTitle>参考エナジー</SubTitle>
					<Typography variant="body2" sx={{ mb: 1 }}>
						自分の編成の「参考エナジー」は、きのみエナジーと
						スキルエナジーを、実際に働いた時間（起きている
						時間帯 → 寝ている時間帯の順）で按分した合計です。
						食材に換算されるスキル（食材ゲットSなど）や鍋の
						拡張などは、料理のエナジーと二重に数えないよう
						0 にしています。効率の計算には含めない参考表示です。
					</Typography>
					<SubTitle>自動編成の選び方</SubTitle>
					<Typography variant="body2">
						自動編成は、必要食材をカバーできる顔ぶれを優先し、
						不足が少なく・合計稼働日数が小さくなるように
						入れ替えを繰り返して選びます。編成はボタンを
						押した時点の内容で固定され、食材の ON/OFF
						を変えても、次にボタンを押すまで編成と数字は
						変わりません。
					</Typography>
				</Section>

				<Section title="参考枠の計算（効率には含めません）">
					<SubTitle>鍋要員</SubTitle>
					<Bullet>
						1食分の食材の合計が鍋の容量を超える分が、1食
						あたりの不足です（容量はステップ1の設定・既定81。
						キャンプチケット使用時は容量 × 1.5 の切り捨て）。
						不足 × 食数が、1日に必要な拡張量です。
					</Bullet>
					<Bullet>
						本隊の鍋スキル持ちが、割り当てられた稼働時間の
						あいだに発動する拡張ぶん（クレジット）を先に
						差し引きます。クレジットは期待値なので小数です。
					</Bullet>
					<Bullet>
						要員がまかなう分は「発動回数」で数えます。食ごとに、
						要員のうち最小の「1回の拡張量」で割って切り上げ、
						食数を掛けたものが必要発動回数（整数）です。
					</Bullet>
					<Bullet>
						要員は全員が0時間目から同時に働き、合計の発動
						回数がその回数に届く時間 T が答えになります。
						24時間働いても届かなければ、不足を表示します。
					</Bullet>
					<SubTitle>料理チャンス要員</SubTitle>
					<Bullet>
						平日のモデルで計算します。大成功はエナジー2倍、
						素の確率は10%です。食事のタイミングは起床から
						2・8・14時間後とします。
					</Bullet>
					<Bullet>
						要員の発動で大成功確率が%ポイントずつ貯まり、
						大成功するとリセットされます。確率は最大80%
						までです。夕食の後に貯まった分は、翌朝の開始
						確率に持ち越します。
					</Bullet>
					<Bullet>
						「増加期待値」は、要員がいる場合と いない場合の
						大成功エナジーの期待値の差です。稼働効率は
						「増加期待値 ÷（要員の合計稼働時間 ÷ 24）」です。
						日曜日の3倍ルールは対象外にしています。
					</Bullet>
					<SubTitle>元気維持</SubTitle>
					<Bullet>
						シナリオA（元気が自然に下がる。回復は料理と
						睡眠だけとし、元気回復の想定は 0）と、シナリオB
						（常時満タン）を比べます。どちらの日数も
						24時間の上限なしで計算します。見出しの数字は
						シナリオB前提です。
					</Bullet>
					<Bullet>
						必要回復量は、メンバーごとに「81 −
						起きている間の最低元気」（マイナスなら 0）を
						合計したものです。自分の元気を回復するスキル
						（げんきチャージSなど）でまかなえる分は、その
						メンバー自身の必要量から先に差し引きます。
					</Bullet>
					<Bullet>
						本隊の回復スキルが出す回復量（げんきオールSは
						全員分、げんきエールSは1匹分、つきのひかりは
						確率ぶんを割り引く、などスキルごとの数え方）を
						引いた残りを、回復要員がまかないます。
					</Bullet>
					<Bullet>
						「貢献」は、（満タンで浮く日数 − 要員の稼働
						日数）× シナリオBの効率 です。要員を入れる
						コストのほうが大きいとマイナスになり、その場合は
						そのままマイナスで表示します。
					</Bullet>
				</Section>

				<Section title="数字の読み方">
					<Bullet>
						自分の編成で効率が「—」のときは、24時間以内に
						必要食材を集め切れていません。あわせて表示される
						不足分が、24時間働いても足りない量です。
					</Bullet>
					<Bullet>
						発動回数や供給量は期待値（平均）で計算しているため、
						実際の1日では前後します。
					</Bullet>
					<Bullet>
						このページの説明と実際の計算が食い違う場合は、
						実際の計算（プログラム側）が正です。
					</Bullet>
				</Section>
			</DialogContent>
		</Dialog>
	);
}

function Section(props: {
	title: string;
	children: React.ReactNode;
}): React.JSX.Element {
	return (
		<Box sx={{ mb: 3 }}>
			<Typography variant="h6" sx={{ fontWeight: 700, mb: 1 }}>
				{props.title}
			</Typography>
			{props.children}
		</Box>
	);
}

function SubTitle(props: { children: React.ReactNode }): React.JSX.Element {
	return (
		<Typography variant="subtitle1" sx={{ fontWeight: 700, mt: 1.5, mb: 0.5 }}>
			{props.children}
		</Typography>
	);
}

function Item(props: {
	term: string;
	children: React.ReactNode;
}): React.JSX.Element {
	return (
		<Typography variant="body2" sx={{ mb: 0.75 }}>
			<Box component="span" sx={{ fontWeight: 700 }}>
				{props.term}：
			</Box>
			{props.children}
		</Typography>
	);
}

function Bullet(props: { children: React.ReactNode }): React.JSX.Element {
	return (
		<Typography variant="body2" sx={{ mb: 0.5, pl: 2, textIndent: -1 }}>
			・{props.children}
		</Typography>
	);
}
