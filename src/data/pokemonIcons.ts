// ポケモンの顔アイコン対応表（idForm → public/pokemon/ のファイル名）。
// tools/fetch-pokemon-icons.py が生成する。手で編集しないこと。
// 出所: ポケモンスリープ攻略・検証Wiki*「ポケモンの一覧」の顔アイコン。

export const POKEMON_ICON_FILES: Readonly<Record<number, string>> = {
	1: "001.webp", // Bulbasaur
	2: "002.webp", // Ivysaur
	3: "003.webp", // Venusaur
	4: "004.webp", // Charmander
	5: "005.webp", // Charmeleon
	6: "006.webp", // Charizard
	7: "007.webp", // Squirtle
	8: "008.webp", // Wartortle
	9: "009.webp", // Blastoise
	10: "010.webp", // Caterpie
	11: "011.webp", // Metapod
	12: "012.webp", // Butterfree
	19: "019.webp", // Rattata
	20: "020.webp", // Raticate
	23: "023.webp", // Ekans
	24: "024.webp", // Arbok
	25: "025.webp", // Pikachu
	26: "026.webp", // Raichu
	27: "027.webp", // Sandshrew
	28: "028.webp", // Sandslash
	35: "035.webp", // Clefairy
	36: "036.webp", // Clefable
	37: "037.webp", // Vulpix
	38: "038.webp", // Ninetales
	39: "039.webp", // Jigglypuff
	40: "040.webp", // Wigglytuff
	50: "050.webp", // Diglett
	51: "051.webp", // Dugtrio
	52: "052.webp", // Meowth
	53: "053.webp", // Persian
	54: "054.webp", // Psyduck
	55: "055.webp", // Golduck
	56: "056.webp", // Mankey
	57: "057.webp", // Primeape
	58: "058.webp", // Growlithe
	59: "059.webp", // Arcanine
	69: "069.webp", // Bellsprout
	70: "070.webp", // Weepinbell
	71: "071.webp", // Victreebel
	74: "074.webp", // Geodude
	75: "075.webp", // Graveler
	76: "076.webp", // Golem
	79: "079.webp", // Slowpoke
	80: "080.webp", // Slowbro
	81: "081.webp", // Magnemite
	82: "082.webp", // Magneton
	83: "083.webp", // Farfetch'd
	84: "084.webp", // Doduo
	85: "085.webp", // Dodrio
	92: "092.webp", // Gastly
	93: "093.webp", // Haunter
	94: "094.webp", // Gengar
	95: "095.webp", // Onix
	104: "104.webp", // Cubone
	105: "105.webp", // Marowak
	113: "113.webp", // Chansey
	115: "115.webp", // Kangaskhan
	122: "122.webp", // Mr. Mime
	127: "127.webp", // Pinsir
	132: "132.webp", // Ditto
	133: "133.webp", // Eevee
	134: "134.webp", // Vaporeon
	135: "135.webp", // Jolteon
	136: "136.webp", // Flareon
	147: "147.webp", // Dratini
	148: "148.webp", // Dragonair
	149: "149.webp", // Dragonite
	150: "150.webp", // Mewtwo
	151: "151.webp", // Mew
	152: "152.webp", // Chikorita
	153: "153.webp", // Bayleef
	154: "154.webp", // Meganium
	155: "155.webp", // Cyndaquil
	156: "156.webp", // Quilava
	157: "157.webp", // Typhlosion
	158: "158.webp", // Totodile
	159: "159.webp", // Croconaw
	160: "160.webp", // Feraligatr
	172: "172.webp", // Pichu
	173: "173.webp", // Cleffa
	174: "174.webp", // Igglybuff
	175: "175.webp", // Togepi
	176: "176.webp", // Togetic
	177: "177.webp", // Natu
	178: "178.webp", // Xatu
	179: "179.webp", // Mareep
	180: "180.webp", // Flaaffy
	181: "181.webp", // Ampharos
	185: "185.webp", // Sudowoodo
	194: "194.webp", // Wooper
	195: "195.webp", // Quagsire
	196: "196.webp", // Espeon
	197: "197.webp", // Umbreon
	198: "198.webp", // Murkrow
	199: "199.webp", // Slowking
	200: "200.webp", // Misdreavus
	202: "202.webp", // Wobbuffet
	208: "208.webp", // Steelix
	213: "213.webp", // Shuckle
	214: "214.webp", // Heracross
	215: "215.webp", // Sneasel
	225: "225.webp", // Delibird
	228: "228.webp", // Houndour
	229: "229.webp", // Houndoom
	242: "242.webp", // Blissey
	243: "243.webp", // Raikou
	244: "244.webp", // Entei
	245: "245.webp", // Suicune
	246: "246.webp", // Larvitar
	247: "247.webp", // Pupitar
	248: "248.webp", // Tyranitar
	252: "252.webp", // Treecko
	253: "253.webp", // Grovyle
	254: "254.webp", // Sceptile
	255: "255.webp", // Torchic
	256: "256.webp", // Combusken
	257: "257.webp", // Blaziken
	258: "258.webp", // Mudkip
	259: "259.webp", // Marshtomp
	260: "260.webp", // Swampert
	280: "280.webp", // Ralts
	281: "281.webp", // Kirlia
	282: "282.webp", // Gardevoir
	287: "287.webp", // Slakoth
	288: "288.webp", // Vigoroth
	289: "289.webp", // Slaking
	302: "302.webp", // Sableye
	303: "303.webp", // Mawile
	304: "304.webp", // Aron
	305: "305.webp", // Lairon
	306: "306.webp", // Aggron
	311: "311.webp", // Plusle
	312: "312.webp", // Minun
	316: "316.webp", // Gulpin
	317: "317.webp", // Swalot
	328: "328.webp", // Trapinch
	329: "329.webp", // Vibrava
	330: "330.webp", // Flygon
	333: "333.webp", // Swablu
	334: "334.webp", // Altaria
	353: "353.webp", // Shuppet
	354: "354.webp", // Banette
	359: "359.webp", // Absol
	360: "360.webp", // Wynaut
	363: "363.webp", // Spheal
	364: "364.webp", // Sealeo
	365: "365.webp", // Walrein
	371: "371.webp", // Bagon
	372: "372.webp", // Shelgon
	373: "373.webp", // Salamence
	380: "380.webp", // Latias
	381: "381.webp", // Latios
	387: "387.webp", // Turtwig
	388: "388.webp", // Grotle
	389: "389.webp", // Torterra
	390: "390.webp", // Chimchar
	391: "391.webp", // Monferno
	392: "392.webp", // Infernape
	393: "393.webp", // Piplup
	394: "394.webp", // Prinplup
	395: "395.webp", // Empoleon
	403: "403.webp", // Shinx
	404: "404.webp", // Luxio
	405: "405.webp", // Luxray
	425: "425.webp", // Drifloon
	426: "426.webp", // Drifblim
	429: "429.webp", // Mismagius
	430: "430.webp", // Honchkrow
	438: "438.webp", // Bonsly
	439: "439.webp", // Mime Jr.
	440: "440.webp", // Happiny
	442: "442.webp", // Spiritomb
	447: "447.webp", // Riolu
	448: "448.webp", // Lucario
	453: "453.webp", // Croagunk
	454: "454.webp", // Toxicroak
	459: "459.webp", // Snover
	460: "460.webp", // Abomasnow
	461: "461.webp", // Weavile
	462: "462.webp", // Magnezone
	468: "468.webp", // Togekiss
	470: "470.webp", // Leafeon
	471: "471.webp", // Glaceon
	475: "475.webp", // Gallade
	488: "488.webp", // Cresselia
	491: "491.webp", // Darkrai
	517: "517.webp", // Munna
	518: "518.webp", // Musharna
	546: "546.webp", // Cottonee
	547: "547.webp", // Whimsicott
	557: "557.webp", // Dwebble
	558: "558.webp", // Crustle
	590: "590.webp", // Foongus
	591: "591.webp", // Amoonguss
	627: "627.webp", // Rufflet
	628: "628.webp", // Braviary
	696: "696.webp", // Tyrunt
	697: "697.webp", // Tyrantrum
	700: "700.webp", // Sylveon
	701: "701.webp", // Hawlucha
	702: "702.webp", // Dedenne
	714: "714.webp", // Noibat
	715: "715.webp", // Noivern
	736: "736.webp", // Grubbin
	737: "737.webp", // Charjabug
	738: "738.webp", // Vikavolt
	742: "742.webp", // Cutiefly
	743: "743.webp", // Ribombee
	759: "759.webp", // Stufful
	760: "760.webp", // Bewear
	764: "764.webp", // Comfey
	777: "777.webp", // Togedemaru
	778: "778.webp", // Mimikyu
	780: "780.webp", // Drampa
	845: "845.webp", // Cramorant
	848: "848.webp", // Toxel
	906: "906.webp", // Sprigatito
	907: "907.webp", // Floragato
	908: "908.webp", // Meowscarada
	909: "909.webp", // Fuecoco
	910: "910.webp", // Crocalor
	911: "911.webp", // Skeledirge
	912: "912.webp", // Quaxly
	913: "913.webp", // Quaxwell
	914: "914.webp", // Quaquaval
	921: "921.webp", // Pawmi
	922: "922.webp", // Pawmo
	923: "923.webp", // Pawmot
	957: "957.webp", // Tinkatink
	958: "958.webp", // Tinkatuff
	959: "959.webp", // Tinkaton
	974: "974.webp", // Cetoddle
	975: "975.webp", // Cetitan
	4121: "025-halloween.webp", // Pikachu (Halloween)
	4229: "133-halloween.webp", // Eevee (Halloween)
	8217: "025-holiday.webp", // Pikachu (Holiday)
	8325: "133-holiday.webp", // Eevee (Holiday)
	8555: "363-holiday.webp", // Spheal (Holiday)
	12325: "037-alola.webp", // Vulpix (Alola)
	12326: "038-alola.webp", // Ninetales (Alola)
	16578: "194-paldea.webp", // Wooper (Paldea)
	17364: "980.webp", // Clodsire
	21329: "849-amped.webp", // Toxtricity (Amped)
	25425: "849-lowkey.webp", // Toxtricity (Low Key)
	29382: "710.webp", // Pumpkaboo (Small)
	29383: "711.webp", // Gourgeist (Small)
	33478: "710.webp", // Pumpkaboo (Medium)
	33479: "711.webp", // Gourgeist (Medium)
	37574: "710.webp", // Pumpkaboo (Large)
	37575: "711.webp", // Gourgeist (Large)
	41670: "710.webp", // Pumpkaboo (Jumbo)
	41671: "711.webp", // Gourgeist (Jumbo)
	45081: "025-captain.webp", // Pikachu (Captain)
	49177: "025-halloween2.webp", // Pikachu (Halloween2)
	49285: "133-halloween2.webp", // Eevee (Halloween2)
	53306: "058-hisui.webp", // Growlithe (Hisui)
	53307: "059-hisui.webp", // Arcanine (Hisui)
};

/**
 * Wiki に顔アイコンがないため、上流 SVG にフォールバックする idForm。
 * 24601 = Pikachu (Low Key): 上流データ内のダミー行
 * （実在のポケモンではなく、Wiki の一覧にも載っていない）。
 * 8639 = Riolu (Holiday) / 872 = Snom / 873 = Frosmoth:
 * 上流 placeholder で Wiki に顔アイコンがない。
 */
export const POKEMON_ICON_FALLBACK_IDFORMS: readonly number[] = [
	24601, // Pikachu (Low Key)
	8639, // Riolu (Holiday)
	872, // Snom
	873, // Frosmoth
];
