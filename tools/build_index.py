"""raw/ の IGDB データ → ../data/ の検索用ファイル（静的JSON）

  python build_index.py          # 本番データ（raw/games.jsonl）
  python build_index.py sample   # fetch_igdb.py sample で取った3000本
  python build_index.py fixture  # IGDBなしで画面を試すための架空データ（make_fixture.py）

作るもの（my9games と同じ考え方）
  data/manifest.json     … 目次（件数・分割数・作った日時）
  data/head.json         … 人気上位 HEAD_N 本。最初に丸ごと読み、ほとんどの検索はこれだけで済む
  data/index/{xxx}.json  … 文字の断片（トークン）→ ゲームID（人気順・上限CAP件）。ハッシュで分割
  data/exact/{xx}.json   … 名前まるごと → ゲームID。人気が低くても名前を正確に打てば必ず出る
  data/docs/{xxx}.json   … ゲームID → 表示用データ。ID で分割
トークンの作り方と正規化は search.js と同じにしてある（片方を変えたらもう片方も）。
"""
import json, re, shutil, sys, time, unicodedata
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).parent
RAW = HERE / "raw"
OUT = HERE.parent / "data"
MODE = sys.argv[1] if len(sys.argv) > 1 else "full"

HEAD_N = 15000      # 先読みする人気上位の本数
CAP = 300           # 1トークンあたりに残すゲーム数（人気順）
N_INDEX = 1024      # 分割数（2のべき乗でなくてもよい）
N_EXACT = 256
N_DOCS = 1024
EPOCH = datetime(1970, 1, 1, tzinfo=timezone.utc)
OK_TYPES = {0, 4, 8, 9, 10, 11}  # 本編・単独拡張・リメイク・リマスター・完全版・移植（DLCやバンドルは除く）

# ---------- 正規化とトークン（search.js と同じ） ----------
_LATIN = re.compile(r"[À-ɏ]")


def norm(s):
    s = unicodedata.normalize("NFKC", s).lower()
    s = _LATIN.sub(lambda m: "".join(c for c in unicodedata.normalize("NFD", m.group()) if not unicodedata.combining(c)), s)
    s = "".join(chr(ord(c) - 0x60) if "ァ" <= c <= "ヶ" else c for c in s)  # カタカナ→ひらがな
    return "".join(c for c in s if c.isalnum())


def tokens(c):
    out = set()
    for i, ch in enumerate(c):
        n = 3 if ch < "\x80" else 2   # 英数字は3文字、日本語などは2文字ずつ
        if i + n <= len(c):
            out.add(c[i:i + n])
    return out


def fnv1a(s):
    h = 0x811C9DC5
    for b in s.encode("utf-8"):
        h = ((h ^ b) * 0x01000193) & 0xFFFFFFFF
    return h


def shard(key, n):
    return format(fnv1a(key) % n, "x")


# ---------- 機種の短い名前 ----------
PLAT_JA = {18: "FC", 51: "FDS", 19: "SFC", 4: "N64", 21: "GC", 5: "Wii", 41: "WiiU", 130: "Switch",
           33: "GB", 22: "GBC", 24: "GBA", 20: "DS", 37: "3DS", 7: "PS", 8: "PS2", 9: "PS3", 48: "PS4",
           167: "PS5", 38: "PSP", 46: "Vita", 11: "Xbox", 12: "X360", 49: "XOne", 169: "XSX",
           6: "PC", 14: "PC", 3: "PC", 29: "MD", 32: "SS", 23: "DC", 86: "PCE", 52: "AC",
           39: "iOS", 34: "Android", 64: "SMS", 35: "GG", 30: "32X", 78: "MCD", 80: "NG", 59: "2600",
           99: "FC", 58: "SFC", 508: "Switch 2", 57: "WS", 123: "WSC", 87: "VB", 121: "X68000", 149: "PC-98",
           27: "MSX", 53: "MSX2", 150: "PCE CD", 128: "SG", 119: "NGP", 120: "NGPC", 118: "FM TOWNS", 50: "3DO"}


def load_jsonl(p):
    with p.open(encoding="utf-8") as f:
        return [json.loads(line) for line in f if line.strip()]


def kana(s):
    """ひらがな・カタカナを含む＝日本語（漢字だけだと中国語の題名と区別できないので）"""
    return bool(re.search(r"[぀-ヿ]", s or ""))


# 機種の表示順（よく知られているものを先に、最大3つ）
PLAT_ORDER = ["Switch 2", "Switch", "PS5", "PS4", "PC", "XSX", "XOne", "PS3", "X360", "WiiU", "Wii", "3DS", "DS",
              "PS2", "GC", "Xbox", "PSP", "Vita", "GBA", "N64", "PS", "SS", "DC", "SFC", "MD", "GB", "GBC",
              "FC", "FDS", "PCE", "AC", "iOS", "Android"]
plat_rank = lambda a: PLAT_ORDER.index(a) if a in PLAT_ORDER else len(PLAT_ORDER)


def main():
    suffix = {"full": "", "sample": "_sample", "fixture": "_fixture"}[MODE]
    games = load_jsonl(RAW / f"games{suffix}.jsonl")
    plats = {p["id"]: p for p in json.loads((RAW / "platforms.json").read_text(encoding="utf-8"))} if (RAW / "platforms.json").exists() else {}
    # 日本版のパッケージ画像（fetch_igdb.py が取ったもの）。あればこちらを優先する
    jp_file = RAW / f"jp_covers{suffix}.jsonl"
    jp_cover = {}
    if jp_file.exists():
        for r in load_jsonl(jp_file):
            img = (r.get("cover") or {}).get("image_id")
            if img and r.get("game"):
                jp_cover.setdefault(r["game"], img)
    print(f"日本版の画像: {len(jp_cover)}本")
    regions = json.loads((RAW / "regions.json").read_text(encoding="utf-8")) if (RAW / "regions.json").exists() else []
    ja_regions = {r["id"] for r in regions if r.get("identifier") == "ja-JP" or r.get("name", "").lower() == "japan"} or {3}

    # 人気度：指標ごとに順位を0〜1にして、重みをつけて平均する（その指標にないゲームは0）。
    # 「訪問数」だけ急に多いゲームが上に来ないように、遊んだ・遊びたい・評価数も同じくらい効かせる。
    WEIGHT = {"visits": .15, "want_to_play": .25, "playing": .15, "played": .25, "rating": .20}
    pct = defaultdict(dict)
    for p in sorted(RAW.glob(f"pop_*{suffix}.jsonl")) if suffix else [p for p in sorted(RAW.glob("pop_*.jsonl")) if "_sample" not in p.name and "_fixture" not in p.name]:
        src = p.stem.removeprefix("pop_").removesuffix(suffix) if suffix else p.stem.removeprefix("pop_")
        rows = sorted(load_jsonl(p), key=lambda r: r.get("value", 0))
        n = len(rows)
        for k, r in enumerate(rows):
            pct[r["game_id"]][src] = (k + 1) / n
        print(f"人気度 {p.name}: {n}件")
    rated = sorted((g.get("total_rating_count", 0), g["id"]) for g in games if g.get("total_rating_count"))
    for k, (_, gid) in enumerate(rated):
        pct[gid]["rating"] = (k + 1) / len(rated)

    docs = []
    skipped = defaultdict(int)
    for g in games:
        gt = g.get("game_type", g.get("category"))
        if gt is not None and gt not in OK_TYPES:
            skipped["種類(DLC等)"] += 1; continue
        if g.get("version_parent"):
            skipped["版違い(限定版等)"] += 1; continue
        name = (g.get("name") or "").strip()
        if not name:
            continue
        ps = pct.get(g["id"], {})
        pop = round(1000 * sum(WEIGHT.get(k, 0) * v for k, v in ps.items()))
        cover = jp_cover.get(g["id"]) or (g.get("cover") or {}).get("image_id")
        year = (EPOCH + timedelta(seconds=g["first_release_date"])).year if g.get("first_release_date") is not None else None  # 1970年より前もOK
        if not cover and not pop and not year:
            skipped["情報が少なすぎる"] += 1; continue
        ja = next((l["name"] for l in g.get("game_localizations") or [] if l.get("region") in ja_regions and l.get("name")), None)
        alts = [a["name"] for a in g.get("alternative_names") or [] if a.get("name")]
        if not ja:
            ja = next((a for a in alts if kana(a)), None)
        # 別名は日本語→英数字だけのもの（略称など）を優先。ロシア語などは検索に使われにくいので外す
        alts = [a for a in dict.fromkeys(alts) if a not in (name, ja) and len(a) <= 60 and not a.lower().endswith(".exe")]
        alts = ([a for a in alts if kana(a)] + [a for a in alts if a.isascii()])[:4]
        pl = []
        for pid in g.get("platforms") or []:
            ab = PLAT_JA.get(pid) or (plats.get(pid) or {}).get("abbreviation") or (plats.get(pid) or {}).get("name")
            if ab and ab not in pl:
                pl.append(ab)
        docs.append({"id": g["id"], "name": name, "ja": ja, "year": year, "cover": cover,
                     "plat": "/".join(sorted(pl, key=plat_rank)[:3]) + ("ほか" if len(pl) > 3 else ""), "pop": pop, "alts": alts})
    docs.sort(key=lambda d: (-d["pop"], d["id"]))
    print(f"ゲーム {len(docs)}本（除外: {dict(skipped)}）")

    def row(d):  # [id, 名前, 日本語名, 年, カバー, 機種, 人気, 別名]
        return [d["id"], d["name"], d["ja"] or 0, d["year"] or 0, d["cover"] or 0, d["plat"], d["pop"], d["alts"]]

    # トークン → ID（docs は人気順なので、先に入ったものほど人気が高い）
    post = defaultdict(list)
    exact = defaultdict(list)
    for d in docs:
        names = [d["name"]] + ([d["ja"]] if d["ja"] else []) + d["alts"]
        toks = set()
        for nm in names:
            c = norm(nm)
            if not c:
                continue
            toks |= tokens(c)
            if len(exact[c]) < 20 and d["id"] not in exact[c]:
                exact[c].append(d["id"])
        for t in toks:
            if len(post[t]) < CAP:
                post[t].append(d["id"])

    if OUT.exists():
        shutil.rmtree(OUT)
    for sub in ("index", "exact", "docs"):
        (OUT / sub).mkdir(parents=True)

    def dump(path, obj):
        path.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    buckets = defaultdict(dict)
    for t, ids in post.items():
        buckets[shard(t, N_INDEX)][t] = ids
    for n in range(N_INDEX):  # 空の分割も書く（404を出さないため）
        dump(OUT / "index" / f"{n:x}.json", buckets.get(f"{n:x}", {}))
    buckets = defaultdict(dict)
    for c, ids in exact.items():
        buckets[shard(c, N_EXACT)][c] = ids
    for n in range(N_EXACT):
        dump(OUT / "exact" / f"{n:x}.json", buckets.get(f"{n:x}", {}))
    buckets = defaultdict(dict)
    for d in docs:
        buckets[format(d["id"] % N_DOCS, "x")][d["id"]] = row(d)
    for n in range(N_DOCS):
        dump(OUT / "docs" / f"{n:x}.json", buckets.get(f"{n:x}", {}))
    dump(OUT / "head.json", [row(d) for d in docs[:HEAD_N]])
    built = time.strftime("%Y%m%d%H%M%S")
    dump(OUT / "manifest.json", {"version": 1, "built": built, "games": len(docs), "head": min(HEAD_N, len(docs)),
                                 "index": N_INDEX, "exact": N_EXACT, "docs": N_DOCS, "mode": MODE})

    size = lambda p: sum(f.stat().st_size for f in p.rglob("*.json"))
    print(f"トークン {len(post)}種 / 出力 data/: 合計 {size(OUT)/1e6:.1f}MB "
          f"(head {(OUT/'head.json').stat().st_size/1e6:.1f}MB, index {size(OUT/'index')/1e6:.1f}MB, "
          f"exact {size(OUT/'exact')/1e6:.1f}MB, docs {size(OUT/'docs')/1e6:.1f}MB)")
    # index.html の ?v= を更新して、古い検索データがキャッシュで残らないようにする
    p = HERE.parent / "index.html"
    if p.exists():
        s = p.read_text(encoding="utf-8")
        s = re.sub(r"(data-build=\")\w*(\")", rf"\g<1>{built}\g<2>", s)
        s = re.sub(r"(\.(?:js|css)\?v=)\w+", rf"\g<1>{built}", s)   # 画面のファイルも新しいものを読ませる
        p.write_text(s, encoding="utf-8")


if __name__ == "__main__":
    main()
