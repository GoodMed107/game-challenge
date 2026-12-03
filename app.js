// 12 GAME CHALLENGE 本体（お題の盤面・ゲームを選ぶ画面・画像づくり・共有）
const PROMPTS = [
  "はじめて遊んだゲーム", "いちばん長く遊んでいるゲーム", "BGMが忘れられないゲーム", "一番感動したゲーム",
  "トラウマになったゲーム", "友だちとやるならこのゲーム", 
 "難しすぎて投げたゲーム",
  "もっと評価されてほしいゲーム", "記憶を消してもう一度遊びたいゲーム", 
  "買って後悔したゲーム", "死ぬまでにやりたい未プレイゲーム",
  "実況動画を見漁ったゲーム",
];
const N = PROMPTS.length;               // お題の数（12）
const NAME = `${N} GAME CHALLENGE`;
const KEY = "game30-v1";
const IMG = (id, size = "t_cover_big") => `https://images.igdb.com/igdb/image/upload/${size}/${id}.jpg`;
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const title = g => g.ja || g.name;
const mini = g => ({id: g.id, name: g.name, ja: g.ja, year: g.year, cover: g.cover, plat: g.plat});

let S = load();
let view = null;          // 他の人の共有リンクを見ているとき {who, picks}
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && Array.isArray(s.picks)) return {who: s.who || "", picks: PROMPTS.map((_, i) => s.picks[i] || null)};
  } catch {}
  return {who: "", picks: PROMPTS.map(() => null)};
}
const save = () => localStorage.setItem(KEY, JSON.stringify(S));
const cur = () => view || S;

// ---------- 盤面 ----------
function render() {
  const st = cur();
  document.body.classList.toggle("viewing-mode", !!view);
  $("#viewing").hidden = !view;
  $("#toolbar").hidden = $("#actions").hidden = !!view;
  if (view) $("#viewing-text").textContent = `${view.who ? view.who + "さん" : "だれか"}の ${NAME}`;
  $("#board").innerHTML = PROMPTS.map((p, i) => {
    const g = st.picks[i];
    const cov = !g ? `<span class="plus">＋</span>`
      : g.cover ? `<img src="${IMG(g.cover)}" alt="" loading="lazy">` : `<span class="nocover">${esc(title(g))}</span>`;
    return `<li><button class="slot${g ? "" : " empty"}" data-i="${i}" ${view ? "tabindex=-1" : ""}>
      <span class="q"><i>${String(i + 1).padStart(2, "0")}</i><b>${esc(p)}</b></span>
      <span class="cov">${cov}</span>
      <span class="t">${g ? esc(title(g)) : view ? "―" : "えらぶ"}</span></button></li>`;
  }).join("");
  $("#filled").textContent = S.picks.filter(Boolean).length;
  $("#who").value = S.who;
}
$("#board").addEventListener("click", e => {
  const b = e.target.closest(".slot");
  if (b && !view) openPick(+b.dataset.i);
});
$("#who").addEventListener("input", e => { S.who = e.target.value.trim(); save(); });
$("#reset").onclick = () => {
  if (!confirm(`選んだ${N}本と名前をぜんぶ消します。よろしいですか？`)) return;
  S = {who: "", picks: PROMPTS.map(() => null)}; save(); render();
};

// ---------- ゲームを選ぶ ----------
let slot = -1, sel = 0, shown = [], seq = 0, timer = 0;
function openPick(i) {
  slot = i;
  $("#pick-no").textContent = `お題 ${String(i + 1).padStart(2, "0")} / ${N}`;
  $("#pick-title").textContent = PROMPTS[i];
  $("#clear-slot").hidden = !S.picks[i];
  $("#q").value = "";
  showResults([], "タイトルの一部を入れると候補が出ます");
  $("#pick").hidden = false;
  $("#q").focus();
  GameSearch.init().catch(err => showResults([], err.message));
}
function closeModals() { document.querySelectorAll(".modal").forEach(m => m.hidden = true); }
document.querySelectorAll(".modal").forEach(m => m.addEventListener("click", e => {
  if (e.target === m || e.target.closest("[data-close]")) closeModals();
}));
document.addEventListener("keydown", e => { if (e.key === "Escape") closeModals(); });

function showResults(list, msg) {
  shown = list; sel = 0;
  $("#status").textContent = msg ?? (list.length ? `${list.length}件の候補（↑↓で選んでEnter）` : "見つかりませんでした。別の書き方（英語名・略さない名前）も試してください");
  $("#results").innerHTML = list.map((g, k) => `<li role="option" data-k="${k}" aria-selected="${k === 0}">
      ${g.cover ? `<img src="${IMG(g.cover, "t_cover_small")}" alt="" loading="lazy">` : `<span class="ph"></span>`}
      <span><span class="nm">${esc(title(g))}</span><br>
      <span class="sub">${[g.ja ? g.name : "", g.year, g.plat].filter(Boolean).map(esc).join(" ・ ")}</span></span></li>`).join("");
}
function moveSel(d) {
  if (!shown.length) return;
  sel = (sel + d + shown.length) % shown.length;
  document.querySelectorAll("#results li").forEach((li, k) => li.setAttribute("aria-selected", k === sel));
  document.querySelector(`#results li[data-k="${sel}"]`)?.scrollIntoView({block: "nearest"});
}
function choose(k) {
  const g = shown[k]; if (!g || slot < 0) return;
  S.picks[slot] = mini(g); save(); closeModals(); render();
  document.querySelector(`.slot[data-i="${slot}"]`)?.focus();
}
$("#q").addEventListener("input", () => {
  clearTimeout(timer);
  const q = $("#q").value, my = ++seq;
  if (!q.trim()) return showResults([], "タイトルの一部を入れると候補が出ます");
  timer = setTimeout(() => {
    GameSearch.search(q, (list, done) => {
      if (my !== seq) return;               // もっと新しい入力があれば捨てる
      showResults(list, !done && !list.length ? "さがしています…" : undefined);
    }).catch(err => my === seq && showResults([], err.message));
  }, 90);
});
$("#q").addEventListener("keydown", e => {
  if (e.isComposing) return;               // 日本語変換中のEnterは無視
  if (e.key === "ArrowDown") { e.preventDefault(); moveSel(1); }
  if (e.key === "ArrowUp") { e.preventDefault(); moveSel(-1); }
  if (e.key === "Enter") { e.preventDefault(); choose(sel); }
});
$("#results").addEventListener("click", e => { const li = e.target.closest("li"); if (li) choose(+li.dataset.k); });
$("#clear-slot").onclick = () => { S.picks[slot] = null; save(); closeModals(); render(); };

// ---------- 共有リンク（#g=ID.ID...&n=名前） ----------
function shareURL() {
  const ids = S.picks.map(g => g ? g.id : "").join(".");
  const base = location.href.split("#")[0];
  return `${base}#g=${ids}` + (S.who ? `&n=${encodeURIComponent(S.who)}` : "");
}
function tweet() {
  const n = S.picks.filter(Boolean).length;
  const top = S.picks.map((g, i) => g && i < 3 ? `${PROMPTS[i]}：${title(g)}` : null).filter(Boolean);
  const text = `${NAME}（${n}/${N}）\n` + top.join("\n") + (top.length ? "\n…\n" : "") + `#${N}GameChallenge`;
  const u = new URL("https://twitter.com/intent/tweet");
  u.searchParams.set("text", text);
  if (location.protocol.startsWith("http")) u.searchParams.set("url", shareURL());
  window.open(u, "_blank", "noopener");
}
$("#share").onclick = $("#share2").onclick = tweet;
$("#copy-link").onclick = async () => {
  try { await navigator.clipboard.writeText(shareURL()); $("#copy-link").textContent = "コピーしました"; }
  catch { prompt("このリンクをコピーしてください", shareURL()); }
  setTimeout(() => $("#copy-link").textContent = "リンクをコピー", 1600);
};
async function openShared() {
  const h = new URLSearchParams(location.hash.slice(1));
  if (!h.has("g")) { view = null; return render(); }
  const ids = h.get("g").split(".").slice(0, N).map(x => parseInt(x, 10) || 0);
  view = {who: (h.get("n") || "").slice(0, 24), picks: PROMPTS.map(() => null)};
  render();
  try {
    const map = await GameSearch.getGames(ids);
    view.picks = PROMPTS.map((_, i) => map.has(ids[i]) ? mini(map.get(ids[i])) : null);
  } catch (err) { console.warn(err); }
  render();
}
$("#make-own").onclick = () => { history.replaceState(null, "", location.pathname + location.search); view = null; render(); };
window.addEventListener("hashchange", openShared);

// ---------- 1枚の画像にする ----------
const loadImg = src => new Promise(res => {
  const im = new Image();
  im.crossOrigin = "anonymous";
  im.onload = () => res(im); im.onerror = () => res(null);
  im.src = src;
});
function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function wrap(ctx, text, maxW, lines) {          // 1文字ずつ折り返す（日本語は空白がないので）
  const out = []; let line = "";
  for (const ch of Array.from(text)) {
    if (ctx.measureText(line + ch).width > maxW && line) { out.push(line); line = ch; } else line += ch;
  }
  if (line) out.push(line);
  if (out.length > lines) { out.length = lines; out[lines - 1] = out[lines - 1].slice(0, -1) + "…"; }
  return out;
}
async function makeImage() {
  $("#image").hidden = false;
  $("#image-status").textContent = "画像を作っています…";
  $("#image-out").removeAttribute("src");
  const C = 4, R = Math.ceil(N / C), CW = 260, GAP = 16, M = 40, PH = 56, CH = 346, TH = 46;   // 4列×3段
  const W = M * 2 + C * CW + (C - 1) * GAP, HEAD = 150, CELL = PH + CH + TH, H = HEAD + R * CELL + (R - 1) * GAP + 80;
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d");
  const F = '"Noto Sans JP","Hiragino Sans","Yu Gothic UI",sans-serif';
  await Promise.all(["400", "700", "900"].map(w => document.fonts.load(`${w} 20px "Noto Sans JP"`).catch(() => {})));
  const [imgs, logo] = await Promise.all([
    Promise.all(S.picks.map(g => g && g.cover ? loadImg(IMG(g.cover)) : null)),
    loadImg("img/controller.png")]);

  ctx.fillStyle = "#0f1420"; ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = "alphabetic";
  let tx = M;
  if (logo) {                                   // ドット絵はぼかさずに拡大（元は28×21ドット）
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(logo, M, 30, 28 * 3, 21 * 3);
    ctx.imageSmoothingEnabled = true;
    tx += 28 * 3 + 18;
  }
  ctx.fillStyle = "#ffcf3f"; ctx.font = `900 64px ${F}`; ctx.fillText(String(N), tx, 92);
  const w30 = ctx.measureText(N + " ").width;
  ctx.fillStyle = "#eef1f7"; ctx.font = `900 46px ${F}`; ctx.fillText("GAME CHALLENGE", tx + w30, 92);
  const titleEnd = tx + w30 + ctx.measureText("GAME CHALLENGE").width;
  const whoText = S.who ? `${S.who} の${N}本` : `わたしの${N}本`;
  ctx.font = `700 24px ${F}`; ctx.fillStyle = "#93a0b8";
  if (W - M - ctx.measureText(whoText).width > titleEnd + 24) {   // 右に置けるなら右へ
    ctx.textAlign = "right"; ctx.fillText(whoText, W - M, 92); ctx.textAlign = "left";
  } else {                                                          // 名前が長いときはタイトルの下へ
    ctx.font = `700 20px ${F}`; ctx.fillText(whoText, tx, 126);
  }

  PROMPTS.forEach((p, i) => {
    const x = M + (i % C) * (CW + GAP), y = HEAD + Math.floor(i / C) * (CELL + GAP), g = S.picks[i], im = imgs[i];
    ctx.fillStyle = "#181f2f"; rr(ctx, x, y, CW, CELL, 10); ctx.fill();
    ctx.font = `900 17px ${F}`; ctx.fillStyle = "#ffcf3f"; ctx.fillText(String(i + 1).padStart(2, "0"), x + 10, y + 24);
    ctx.font = `700 16px ${F}`; ctx.fillStyle = "#eef1f7";
    wrap(ctx, p, CW - 50, 2).forEach((l, k) => ctx.fillText(l, x + 40, y + 24 + k * 21));
    const cy = y + PH;
    ctx.save(); ctx.beginPath(); ctx.rect(x, cy, CW, CH); ctx.clip();
    ctx.fillStyle = "#202a3e"; ctx.fillRect(x, cy, CW, CH);
    if (im) {                                     // 枠いっぱいに（はみ出しは切る）
      const k = Math.max(CW / im.width, CH / im.height), dw = im.width * k, dh = im.height * k;
      ctx.drawImage(im, x + (CW - dw) / 2, cy + (CH - dh) / 2, dw, dh);
    } else if (g) {
      ctx.font = `700 18px ${F}`; ctx.fillStyle = "#93a0b8"; ctx.textAlign = "center";
      wrap(ctx, title(g), CW - 24, 5).forEach((l, k, a) => ctx.fillText(l, x + CW / 2, cy + CH / 2 - (a.length - 1) * 12 + k * 24));
      ctx.textAlign = "left";
    } else {
      ctx.font = `300 48px ${F}`; ctx.fillStyle = "#2d3850"; ctx.textAlign = "center"; ctx.fillText("＋", x + CW / 2, cy + CH / 2 + 16); ctx.textAlign = "left";
    }
    ctx.restore();
    ctx.font = `700 13px ${F}`; ctx.fillStyle = g ? "#eef1f7" : "#93a0b8";
    wrap(ctx, g ? title(g) : "―", CW - 18, 2).forEach((l, k) => ctx.fillText(l, x + 9, cy + CH + 19 + k * 17));
  });
  ctx.font = `400 15px ${F}`; ctx.fillStyle = "#93a0b8";
  ctx.fillText(`#${N}GameChallenge`, M, H - 34);
  ctx.textAlign = "right"; ctx.fillText("Game data: IGDB.com", W - M, H - 34);

  try {
    const blob = await new Promise(r => cv.toBlob(r, "image/png"));
    const url = URL.createObjectURL(blob);
    $("#image-out").src = url; $("#download").href = url;
    const miss = S.picks.filter((g, i) => g && g.cover && !imgs[i]).length;
    $("#image-status").textContent = miss ? `${miss}本の画像が読み込めませんでした（通信を確認して作り直してください）` : "";
  } catch (err) {
    $("#image-status").textContent = "画像を作れませんでした：" + err.message;
  }
}
$("#make-image").onclick = makeImage;

openShared();
