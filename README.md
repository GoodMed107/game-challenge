# 30 GAME CHALLENGE

30のお題に1本ずつゲームを選んで、1枚の画像にしてシェアするサイト（「30 MUSIC CHALLENGE」のゲーム版）。
ゲームはIGDBの全機種から検索できる。サーバーは不要で、静的ファイルだけで動く。

## 仕組み（my9games.com と同じ考え方）
- IGDBの全ゲームを、ビルドのときに静的JSON（`data/`）へ書き出す
- 人気上位の15,000本（`head.json`）は最初に読み込み、ほとんどの検索はブラウザの中だけで終わる
- それ以外のゲームは、文字の断片（英数字3文字・日本語2文字）ごとに分けた索引から、必要な分割ファイルだけを取りに行く
- 名前を正確に入力した場合は `exact/` で必ず見つかる（人気がないゲームでも）
- 並び順＝文字の一致度（完全一致 > 前方一致 > 部分一致 > あいまい一致）＋IGDBの人気度

## ローカルで試す
```
cd tools
python make_fixture.py
python build_index.py fixture     # IGDBなしの架空データ
cd ..
python -m http.server 8790
```
→ http://localhost:8790

## 本物のデータを作る
1. https://dev.twitch.tv/console/apps でアプリを登録（OAuthリダイレクトURLは `http://localhost`、カテゴリは Application Integration）
2. `tools/.env` に書く（このファイルは .gitignore 済み）
   ```
   IGDB_CLIENT_ID=...
   IGDB_CLIENT_SECRET=...
   ```
3. ```
   cd tools
   python fetch_igdb.py sample    # まず3000本で試す
   python build_index.py sample
   python fetch_igdb.py           # 全部（20〜30分。止めても続きから）
   python build_index.py
   ```

## 公開（GitHub Pages ＋ GitHub Actions）
`.github/workflows/deploy.yml` が、IGDBからの取得→検索用ファイル作成→Pagesへの公開を自動で行う。
`data/` はリポジトリに入れない（Actions が毎回作る）。

- 毎週月曜 朝6時（日本時間）：IGDBから全件取り直して公開
- main に push：前回のIGDBデータを使い回して画面だけ公開し直す（数分）
- 手動：Actions タブ → build and deploy → Run workflow（「IGDBから取り直す」を選べる）

最初に一度だけ GitHub で設定する：
1. Settings → Secrets and variables → Actions → New repository secret で `IGDB_CLIENT_ID` と `IGDB_CLIENT_SECRET`
2. Settings → Pages → Build and deployment の Source を「GitHub Actions」

## ファイル
- `index.html` / `style.css` / `app.js` … 画面（お題・選ぶ画面・画像づくり・共有リンク）
- `search.js` … 検索（正規化とトークンの作り方は `tools/build_index.py` と必ずそろえる）
- `tools/fetch_igdb.py` … IGDBから取得 → `tools/raw/`
- `tools/build_index.py` … `tools/raw/` → `data/`
- `tools/make_fixture.py` … テスト用の架空データ

## 注意
- IGDBのデータは非商用なら無料。表示には「powered by IGDB.com」の表記が必要（フッターと画像に入れてある）
- ゲーム画像・名称の権利は各社にある
