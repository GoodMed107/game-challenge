// ゲーム検索（サーバーなし）。data/ の静的JSONだけで動く。
// 正規化・トークン・ハッシュは tools/build_index.py と同じにしてある（片方を変えたらもう片方も）。
const GameSearch = (() => {
  const BASE = "data/";
  const V = document.documentElement.dataset.build || "0";   // ビルドごとにキャッシュを切り替える
  const files = new Map();                                    // 取りに行ったファイル（Promise）
  let manifest = null, head = null;

  // ---------- 正規化とトークン ----------
  const LATIN = /[À-ɏ]/g;
  function norm(s) {
    s = String(s || "").normalize("NFKC").toLowerCase()
      .replace(LATIN, c => c.normalize("NFD").replace(/[̀-ͯ]/g, ""))
      .replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60)); // カタカナ→ひらがな
    return s.replace(/[^\p{L}\p{N}]/gu, "");
  }
  function tokens(c) {
    const a = Array.from(c), out = new Set();
    a.forEach((ch, i) => {
      const n = ch < "\x80" ? 3 : 2;
      if (i + n <= a.length) out.add(a.slice(i, i + n).join(""));
    });
    return [...out];
  }
  const enc = new TextEncoder();
  function fnv1a(s) {
    let h = 0x811c9dc5;
    for (const b of enc.encode(s)) h = Math.imul(h ^ b, 0x01000193) >>> 0;
    return h;
  }
  const shardOf = (key, n) => (fnv1a(key) % n).toString(16);

  function get(path) {
    if (!files.has(path)) {
      files.set(path, fetch(BASE + path + "?v=" + V).then(r => r.ok ? r.json() : null).catch(() => { files.delete(path); return null; }));
    }
    return files.get(path);
  }

  // ---------- ゲームのデータ ----------
  function fromRow(r) {
    const [id, name, ja, year, cover, plat, pop, alts] = r;
    return {id, name, ja: ja || null, year: year || null, cover: cover || null, plat: plat || "", pop: pop || 0, alts: alts || []};
  }
  const prepared = new WeakMap();
  function prep(g) {
    let p = prepared.get(g);
    if (!p) {
      p = {main: [norm(g.name), norm(g.ja)].filter(Boolean), alts: g.alts.map(norm).filter(Boolean)};
      prepared.set(g, p);
    }
    return p;
  }

  // ---------- 略称・数字のゆれ ----------
  const ROMAN = ["", "i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "xi", "xii", "xiii", "xiv", "xv", "xvi"];
  const ALIAS = [
    ["ff", "final fantasy"], ["ff", "ファイナルファンタジー"], ["dq", "dragon quest"], ["dq", "ドラゴンクエスト"],
    ["gta", "grand theft auto"], ["mgs", "metal gear solid"], ["cod", "call of duty"], ["botw", "breath of the wild"],
    ["totk", "tears of the kingdom"], ["tlou", "the last of us"], ["rdr", "red dead redemption"], ["mh", "monster hunter"],
    ["smb", "super mario bros"], ["ssb", "super smash bros"], ["ドラクエ", "ドラゴンクエスト"], ["モンハン", "モンスターハンター"],
    ["スマブラ", "大乱闘スマッシュブラザーズ"], ["どう森", "どうぶつの森"], ["あつ森", "あつまれ どうぶつの森"],
    ["ゼノブレ", "ゼノブレイド"], ["マイクラ", "マインクラフト"], ["minecraft", "マインクラフト"], ["スカイリム", "skyrim"], ["ウィッチャー", "witcher"], ["ポケモン", "ポケットモンスター"], ["スプラ", "スプラトゥーン"], ["マリカ", "マリオカート"],
    ["バイオ", "バイオハザード"], ["メタルギア", "metal gear"], ["原神", "genshin impact"],
  ].map(([k, v]) => [norm(k), norm(v)]);

  function variants(q) {
    const out = new Set([q]);
    for (const [k, v] of ALIAS) {
      const rest = q.slice(k.length);
      // 英字の略称は「ff」「ff7」「ffvii」のように後ろが数字だけのときだけ（「red…」が re… にならないように）
      if (q.startsWith(k) && (!/^[a-z]/.test(k) || /^(\d{0,2}|[ivx]{1,4})$/.test(rest))) out.add(v + rest);
    }
    for (const s of [...out]) {
      out.add(s.replace(/(\d{1,2})$/, (m, d) => ROMAN[+d] || m));                         // ff7 → ffvii
      const m = s.match(/^(.*?)(x?(?:ix|iv|v?i{0,3}))$/);                                  // ffvii → ff7
      if (m && m[2] && ROMAN.indexOf(m[2]) > 1 && m[1].length >= 2) out.add(m[1] + ROMAN.indexOf(m[2]));
    }
    return [...out].slice(0, 8);
  }

  // ---------- 点数 ----------
  function match(v, q, qt) {
    if (v === q) return 1000;
    if (v.startsWith(q)) return 600;
    if (v.includes(q)) return 320;
    if (qt.length >= 4) {                         // 語順がちがう・少しまちがえている（短い語では使わない）
      const hit = qt.filter(t => v.includes(t)).length / qt.length;
      if (hit >= .75) return Math.round(200 * hit);
    }
    return 0;
  }
  function textScore(g, qs) {
    const p = prep(g);
    let best = 0;
    for (const {q, qt} of qs) {
      for (const v of p.main) best = Math.max(best, match(v, q, qt));
      for (const v of p.alts) best = Math.max(best, Math.round(.85 * match(v, q, qt)));
      if (best >= 1000) break;
    }
    return best;
  }
  const total = (g, t) => t + Math.round(.35 * g.pop);   // 人気は最大+350

  // ---------- 読み込み ----------
  async function init() {
    if (head) return;
    manifest = await get("manifest.json");
    if (!manifest) throw new Error("data/manifest.json が読めません（python -m http.server で開いていますか？）");
    head = (await get("head.json") || []).map(fromRow);
  }
  async function getGames(ids) {                // id → ゲーム（共有URLの表示などに使う）
    await init();
    const want = [...new Set(ids.filter(Boolean))];
    const shards = [...new Set(want.map(id => (id % manifest.docs).toString(16)))];
    const got = await Promise.all(shards.map(s => get(`docs/${s}.json`)));
    const map = new Map();
    for (const doc of got) if (doc) for (const id of want) if (doc[id]) map.set(id, fromRow(doc[id]));
    return map;
  }

  // ---------- 検索 ----------
  // onUpdate(結果) は2回呼ばれることがある：先読み分だけの結果 → 分割ファイルも見た結果
  async function search(raw, onUpdate, max = 30) {
    await init();
    const q = norm(raw);
    if (!q) return onUpdate([], true);
    const qs = variants(q).map(v => ({q: v, qt: tokens(v)}));
    const scored = new Map();
    const add = g => {
      if (scored.has(g.id)) return;
      const t = textScore(g, qs);
      if (t > 0) scored.set(g.id, {g, t, s: total(g, t)});
    };
    const result = () => [...scored.values()].sort((a, b) => b.s - a.s).slice(0, max).map(x => x.g);

    for (const g of head) add(g);
    const headIds = new Set(scored.keys());
    onUpdate(result(), false);
    if (Array.from(q).length < 2) return onUpdate(result(), true);

    // 1) 名前まるごと一致（人気がなくても正確に打てば出る）
    const exactIds = (await Promise.all(qs.map(({q}) => get(`exact/${shardOf(q, manifest.exact)}.json`))))
      .flatMap((sh, k) => (sh && sh[qs[k].q]) || []);
    // 2) トークンを数えて候補を出す
    const count = new Map();
    let need = 1;
    for (const {qt} of qs) {
      if (!qt.length) continue;
      need = Math.max(1, Math.ceil(qt.length * .6));
      const lists = await Promise.all(qt.map(t => get(`index/${shardOf(t, manifest.index)}.json`).then(sh => (sh && sh[t]) || [])));
      const local = new Map();
      lists.forEach(ids => ids.forEach(id => local.set(id, (local.get(id) || 0) + 1)));
      for (const [id, c] of local) if (c >= need) count.set(id, Math.max(count.get(id) || 0, c));
    }
    const headSet = new Set(head.map(g => g.id));
    const cand = [...count].filter(([id]) => !headSet.has(id)).sort((a, b) => b[1] - a[1]).slice(0, 40).map(([id]) => id);
    const more = [...exactIds.filter(id => !headIds.has(id)), ...cand];
    if (more.length) {
      const map = await getGames(more);
      for (const id of more) if (map.has(id)) add(map.get(id));
      for (const id of exactIds) if (scored.has(id)) scored.get(id).s += 200;  // 完全一致は上に
    }
    onUpdate(result(), true);
  }

  return {init, search, getGames, norm, tokens, fnv1a, get manifest() { return manifest; }};
})();
