 # 家計簿アプリ（Pocket Budget）

起動・入力が高速な個人用オフライン家計簿 PWA アプリです。  
ビルドツールや外部ライブラリを使わず、HTML / CSS / Vanilla JavaScript（ES Modules）のみで構成されており、データは端末内の IndexedDB に保存されます。

---

## ローカルテスト方法

このアプリは ES Modules（`<script type="module">`）と Service Worker を使用しているため、`index.html` を直接開く（`file://`）とブラウザのセキュリティ制約により正常に動作しません。  
以下のいずれかの方法でローカル Web サーバーを起動してテストしてください。

### 方法 1：Python を使う（おすすめ）

リポジトリのルートディレクトリで以下を実行します。

```powershell
python -m http.server 8000 --bind 127.0.0.1
```

ブラウザで以下の URL を開きます。

- http://127.0.0.1:8000/ （または http://localhost:8000/）

終了するときはターミナルで `Ctrl + C` を押してください。

### 方法 2：VS Code の Live Server を使う

1. VS Code で拡張機能 **Live Server** をインストールします。
2. `index.html` を右クリックし、**Open with Live Server** を選択します。

### 方法 3：Node.js を使う

```powershell
npx serve .
```

表示された `http://localhost:...` の URL をブラウザで開きます。

---

## テスト時の便利な確認ポイント

### スマホサイズでの表示・操作テスト（Chrome / Edge）
1. ページを開いた状態で `F12` キーを押し、開発者ツールを開きます。
2. `Ctrl + Shift + M`（デバイスツールバー切替）を押し、画面サイズを iPhone 相当（例：`390 × 844`）に設定します。
3. 月別ページのスワイプ切替、明細・カテゴリ・固定費の左スワイプ、ボトムシートの下スワイプ閉じなどを確認できます。

### コード変更がすぐ反映されないとき（Service Worker キャッシュ対策）
オフライン対応のため Service Worker がファイルをキャッシュしています。ローカル開発中に最新の変更をすぐ反映したい場合は、以下のいずれかを行ってください。

- 開発者ツール → **Application** → **Service Workers** を開き、**Bypass for network**（または **Update on reload**）にチェックを入れる
- アプリ内の **設定 → 右上の更新ボタン** を押してキャッシュを再取得する

### テスト用データの初期化
- アプリ内の **設定 → 家計簿を初期化する** から初期化できます。
- ブラウザ側で完全に消去したい場合は、開発者ツール → **Application** → **Storage** → **Clear site data** を実行してください。

### 同じ Wi-Fi 上のスマホ実機から確認したい場合
```powershell
python -m http.server 8000 --bind 0.0.0.0
```
PC のローカル IP アドレスを `ipconfig` で確認し、スマホのブラウザで `http://<PCのIPアドレス>:8000/` を開きます。  
※ Service Worker（オフラインキャッシュ）や PWA インストール機能は、`localhost` または HTTPS（GitHub Pages 等）環境でのみ有効になります。

---

## ファイル構成

```text
/
├── index.html          # アプリ本体（App Shell）
├── manifest.json       # PWA マニフェスト
├── sw.js               # Service Worker（オフラインキャッシュ・更新制御）
├── specification.md    # 実装仕様書
├── css/
│   └── style.css       # スタイルシート
├── js/
│   ├── app.js          # エントリーポイント（初期化・イベント結線・起動）
│   ├── db.js           # IndexedDB 互換バレル
│   ├── db/             # IndexedDB 層（connection / records / receipts / trash）
│   ├── core/           # アプリ基盤（constants / state / router / page-transition / swipe-row / bottom-sheet / pwa / ui-feedback / github-sync-controller / recurring-engine）
│   ├── views/          # 各画面ビュー（month / folders / annual / settings / backup / guide / changelog / trash / categories / recurring）
│   ├── sheets/         # 入力・編集ボトムシート・ポップアップ（tx-form-helpers / tx-add-panes / tx-add-sheet / tx-edit-sheet / tx-filter-sheet / receipt-modal / category-sheet / recurring-sheet）
│   ├── charts.js       # 自前 SVG グラフ（円グラフ・棒グラフ）
│   ├── export.js       # JSON バックアップ/復元・BOM 付き CSV 出力
│   ├── github-sync.js  # GitHub 非公開リポジトリ通信（Contents/Blob API・receipts 差分同期）
│   ├── receipt-scanner.js # レシート四隅自動認識・台形補正・画質補正＆圧縮
│   ├── icons.js        # 内蔵 SVG アイコン定義
│   └── utils.js        # 日付・年度計算・電卓式評価・バリデーション
├── icons/              # PWA アプリアイコン
└── guide/              # 使い方ガイド用画像
```
