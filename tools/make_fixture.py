"""IGDBのキーがなくても画面を試せるように、架空のデータを raw/*_fixture.jsonl に作る。
実在タイトル数十本＋ランダムな名前4万本（分割ファイルの検索経路も試せるように）。
  python make_fixture.py && python build_index.py fixture
"""
import json, random
from pathlib import Path

RAW = Path(__file__).parent / "raw"
RAW.mkdir(exist_ok=True)
random.seed(7)

# (IGDB id, 英題, 日本語名, 発売年, カバーimage_id, 機種id, 人気)
REAL = [
    (7346, "The Legend of Zelda: Breath of the Wild", "ゼルダの伝説 ブレス オブ ザ ワイルド", 2017, "co5wrq", [130], 99),
    (121, "Minecraft: Java Edition", "マインクラフト", 2011, "coa77e", [6], 98),
    (119277, "Genshin Impact", "原神", 2020, "co59wv", [6, 48, 39, 34], 97),
    (114795, "Apex Legends", "エーペックスレジェンズ", 2019, "codd3d", [6, 48, 49, 130], 96),
    (20427, "Monster Hunter Freedom Unite", "モンスターハンターポータブル 2nd G", 2008, "cocph5", [38], 90),
    (1020, "Grand Theft Auto V", "グランド セフト オートV", 2013, None, [6, 9, 48], 95),
    (1074, "Super Mario 64", "スーパーマリオ64", 1996, None, [4], 94),
    (1068, "Super Mario Bros.", "スーパーマリオブラザーズ", 1985, None, [18], 93),
    (1103, "Super Metroid", "スーパーメトロイド", 1994, None, [19], 80),
    (427, "Final Fantasy VII", "ファイナルファンタジーVII", 1997, None, [7], 92),
    (385, "Final Fantasy VI", "ファイナルファンタジーVI", 1994, None, [19], 85),
    (1026, "The Legend of Zelda: Ocarina of Time", "ゼルダの伝説 時のオカリナ", 1998, None, [4], 91),
    (2155, "Dark Souls", "ダークソウル", 2011, None, [9, 12], 88),
    (119133, "Elden Ring", "エルデンリング", 2022, None, [6, 48, 167], 97),
    (1942, "The Witcher 3: Wild Hunt", "ウィッチャー3 ワイルドハント", 2015, None, [6, 48], 94),
    (1877, "Cyberpunk 2077", "サイバーパンク2077", 2020, None, [6, 48], 90),
    (19560, "Dragon Quest", "ドラゴンクエスト", 1986, None, [18], 82),
    (2994, "Dragon Quest III: The Seeds of Salvation", "ドラゴンクエストIII そして伝説へ…", 1988, None, [18], 84),
    (1638, "Pokémon Red", "ポケットモンスター 赤", 1996, None, [33], 89),
    (11208, "Undertale", "アンダーテイル", 2015, None, [6], 92),
    (26758, "Super Mario Odyssey", "スーパーマリオ オデッセイ", 2017, None, [130], 91),
    (7342, "Splatoon", "スプラトゥーン", 2015, None, [41], 86),
    (119388, "Animal Crossing: New Horizons", "あつまれ どうぶつの森", 2020, None, [130], 93),
    (2350, "MOTHER 2", "MOTHER2 ギーグの逆襲", 1994, None, [19], 83),
    (1009, "Chrono Trigger", "クロノ・トリガー", 1995, None, [19], 87),
    (3025, "Hoshi wo Miru Hito", "星をみるひと", 1987, None, [18], 20),
    (472, "The Elder Scrolls V: Skyrim", "スカイリム", 2011, None, [6, 9, 12], 93),
    (1905, "Fortnite", "フォートナイト", 2017, None, [6, 48, 130], 95),
    (25076, "Red Dead Redemption 2", "レッド・デッド・リデンプション2", 2018, None, [6, 48], 94),
    (3277, "Tetris", "テトリス", 1984, None, [18, 33], 85),
]
PLAT = [130, 48, 6, 19, 18, 7, 8, 33, 24, 20, 37, 4, 32]
SYL = ["ka", "ri", "zo", "mel", "dra", "gon", "star", "fall", "nova", "ter", "ra", "quest", "blade", "shadow", "pix", "el"]
KANA = list("アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワン")

games, pops = [], []
for gid, en, ja, y, cov, pl, pop in REAL:
    games.append({"id": gid, "name": en, "first_release_date": (y - 1970) * 31_557_600, "game_type": 0,
                  "cover": {"image_id": cov} if cov else None, "platforms": pl,
                  "game_localizations": [{"name": ja, "region": 3}], "total_rating_count": pop * 10})
    pops.append({"game_id": gid, "value": pop, "popularity_type": 1})
for k in range(40000):
    gid = 500000 + k
    en = " ".join("".join(random.choice(SYL) for _ in range(random.randint(1, 3))).title() for _ in range(random.randint(1, 3)))
    g = {"id": gid, "name": en, "first_release_date": random.randint(10, 55) * 31_557_600, "game_type": random.choice([0, 0, 0, 1, 8]),
         "platforms": random.sample(PLAT, random.randint(1, 3))}
    if random.random() < .3:
        g["game_localizations"] = [{"name": "".join(random.choices(KANA, k=random.randint(3, 8))), "region": 3}]
    games.append(g)
    if random.random() < .5:
        pops.append({"game_id": gid, "value": random.random() * 30, "popularity_type": 1})

with (RAW / "games_fixture.jsonl").open("w", encoding="utf-8") as f:
    for g in games:
        f.write(json.dumps(g, ensure_ascii=False) + "\n")
with (RAW / "pop_visits_fixture.jsonl").open("w", encoding="utf-8") as f:
    for p in pops:
        f.write(json.dumps(p) + "\n")
print(len(games), "本の架空データを作りました")
