#!/usr/bin/env python3
"""PWA アイコン（public/icons/）を生成する。

デザイン: 夜空（インディゴのグラデーション）に三日月ときのみ。
ポケモンスリープの「夜＋きのみ」を、小さいサイズでも判別できる
単純な図形で表す。既存の料理画像は 256px が上限で 512 へ拡大
するとぼやけるため、図形生成で作る。

出力:
- icon-192.png / icon-512.png … manifest 用（purpose: any）
- icon-maskable-512.png … maskable 用（安全圏 80% 内に図形を収める）
- apple-touch-icon.png … iOS 用 180px（透過なし・全面塗り）

4倍の解像度で描いてから縮小し、縁を滑らかにする。
使い方: python3 tools/make-pwa-icons.py
"""

from pathlib import Path

from PIL import Image, ImageDraw

OUT_DIR = Path(__file__).resolve().parent.parent / "public" / "icons"

# 色: 夜空のインディゴ → 月明かりのクリーム → きのみのオレンジ。
BG_TOP = (27, 35, 80)  # #1b2350
BG_BOTTOM = (40, 53, 147)  # #283593
MOON = (255, 236, 179)  # #ffecb3
BERRY = (255, 112, 67)  # #ff7043
BERRY_HIGHLIGHT = (255, 204, 188)  # #ffccbc
LEAF = (102, 187, 106)  # #66bb6a
STAR = (255, 249, 196)  # #fff9c4

SS = 4  # スーパーサンプリング倍率


def draw_icon(size: int, content_scale: float = 1.0) -> Image.Image:
    """size×size のアイコンを描く。content_scale は図形の占有率
    （maskable 用に小さくする）。背景は全面塗り（透過なし）。"""
    canvas = size * SS
    img = Image.new("RGB", (canvas, canvas), BG_TOP)
    draw = ImageDraw.Draw(img)

    # 背景グラデーション（上→下）。
    for y in range(canvas):
        t = y / max(canvas - 1, 1)
        color = tuple(
            round(BG_TOP[i] + (BG_BOTTOM[i] - BG_TOP[i]) * t) for i in range(3)
        )
        draw.line([(0, y), (canvas, y)], fill=color)

    # 図形の配置は中心基準の相対座標で決める。
    cx = cy = canvas / 2
    unit = canvas * content_scale

    # 星（小さな点）。
    stars = [
        (-0.34, -0.30, 0.016),
        (0.30, -0.36, 0.013),
        (0.38, -0.12, 0.010),
        (-0.38, 0.02, 0.011),
        (0.12, -0.40, 0.009),
    ]
    for dx, dy, r in stars:
        x, y, rr = cx + dx * unit, cy + dy * unit, r * unit
        draw.ellipse([x - rr, y - rr, x + rr, y + rr], fill=STAR)

    # 三日月: 円のマスクからずらした円を引く。
    moon_r = 0.30 * unit
    moon_cx = cx - 0.06 * unit
    moon_cy = cy - 0.04 * unit
    mask = Image.new("L", (canvas, canvas), 0)
    mask_draw = ImageDraw.Draw(mask)
    mask_draw.ellipse(
        [moon_cx - moon_r, moon_cy - moon_r, moon_cx + moon_r, moon_cy + moon_r],
        fill=255,
    )
    cut_r = 0.26 * unit
    cut_cx = moon_cx + 0.16 * unit
    cut_cy = moon_cy - 0.10 * unit
    mask_draw.ellipse(
        [cut_cx - cut_r, cut_cy - cut_r, cut_cx + cut_r, cut_cy + cut_r],
        fill=0,
    )
    img.paste(Image.new("RGB", (canvas, canvas), MOON), (0, 0), mask)
    draw = ImageDraw.Draw(img)

    # きのみ: 三日月の右下に重ねる丸＋葉＋ハイライト。
    berry_r = 0.17 * unit
    berry_cx = cx + 0.17 * unit
    berry_cy = cy + 0.20 * unit
    # 葉（回転した楕円を別レイヤーで描いて貼る）。
    leaf_layer = Image.new("RGBA", (canvas, canvas), (0, 0, 0, 0))
    leaf_draw = ImageDraw.Draw(leaf_layer)
    leaf_w, leaf_h = 0.16 * unit, 0.07 * unit
    leaf_cx = berry_cx + 0.02 * unit
    leaf_cy = berry_cy - berry_r - 0.015 * unit
    leaf_draw.ellipse(
        [
            leaf_cx - leaf_w / 2,
            leaf_cy - leaf_h / 2,
            leaf_cx + leaf_w / 2,
            leaf_cy + leaf_h / 2,
        ],
        fill=LEAF + (255,),
    )
    leaf_layer = leaf_layer.rotate(
        -25, resample=Image.BICUBIC, center=(leaf_cx, leaf_cy)
    )
    img.paste(leaf_layer, (0, 0), leaf_layer)
    draw = ImageDraw.Draw(img)
    draw.ellipse(
        [
            berry_cx - berry_r,
            berry_cy - berry_r,
            berry_cx + berry_r,
            berry_cy + berry_r,
        ],
        fill=BERRY,
    )
    hl_r = 0.045 * unit
    hl_cx = berry_cx - 0.06 * unit
    hl_cy = berry_cy - 0.06 * unit
    draw.ellipse(
        [hl_cx - hl_r, hl_cy - hl_r, hl_cx + hl_r, hl_cy + hl_r],
        fill=BERRY_HIGHLIGHT,
    )

    return img.resize((size, size), Image.LANCZOS)


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    outputs = [
        ("icon-512.png", draw_icon(512)),
        ("icon-192.png", draw_icon(192)),
        # maskable: 図形を安全圏（中央 80% の円）に収める。
        ("icon-maskable-512.png", draw_icon(512, content_scale=0.78)),
        ("apple-touch-icon.png", draw_icon(180)),
    ]
    for name, img in outputs:
        path = OUT_DIR / name
        img.save(path, format="PNG", optimize=True)
        print(f"{path}: {img.size[0]}x{img.size[1]}, {path.stat().st_size} bytes")


if __name__ == "__main__":
    main()
