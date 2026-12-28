/**
 * 使い方ガイド画面（操作方法・バックアップ 2タブ構成）
 */

import { renderCategoryIcon, renderUiIcon } from '../icons.js';
import { prefersReducedMotion } from '../core/page-transition.js';
import { navigateTo } from '../core/router.js';
import { dom, state } from '../core/state.js';

let activeGuideScrollCleanup = null;

export function cleanupGuideScrollSpy() {
  if (activeGuideScrollCleanup) {
    activeGuideScrollCleanup();
    activeGuideScrollCleanup = null;
  }
}

export function renderGuideView() {
  cleanupGuideScrollSpy();
  const activeTab = state.guideTab === 'backup' ? 'backup' : 'usage';

  dom.header.innerHTML = `
    <div class="header-bar header-bar--sub">
      <button type="button" class="back-btn" id="guide-back-btn">
        ${renderUiIcon('chevronLeft', 'back-btn__svg')}
        <span>設定</span>
      </button>
      <h1 class="header-title">使い方ガイド</h1>
      <span class="header-spacer" aria-hidden="true"></span>
    </div>
  `;

  document.getElementById('guide-back-btn').addEventListener('click', () => {
    navigateTo('#/settings');
  });

  const navItems =
    activeTab === 'backup'
      ? [
          { id: 'guide-bk-overview', label: '保存・比較' },
          { id: 'guide-bk-github', label: 'GitHub仕組み' },
          { id: 'guide-bk-gh-setup', label: 'GitHub設定' },
          { id: 'guide-bk-gh-multi', label: '複数端末共有' },
          { id: 'guide-bk-json-csv', label: 'JSON・CSV' },
        ]
      : [
          { id: 'guide-add', label: '記録する' },
          { id: 'guide-receipt', label: '写真' },
          { id: 'guide-shortcuts', label: '定型・履歴・固定費' },
          { id: 'guide-list', label: '検索・絞り込み' },
          { id: 'guide-charts', label: 'カレンダー・年間' },
          { id: 'guide-category', label: 'カテゴリ' },
          { id: 'guide-trash', label: 'ゴミ箱' },
          { id: 'guide-nav', label: '画面・詳細設定' },
          { id: 'guide-home', label: 'ホーム画面' },
        ];

  const usageBodyHtml = `
    <!-- 1. 記録をつける -->
    <article class="card guide-card" id="guide-add">
      <h2 class="guide-card__title">記録をつける（電卓・連続入力・同時定型登録）</h2>
      <figure class="guide-figure">
        <img
          src="./guide/step-add.png"
          alt="収支を追加する画面の操作手順"
          class="guide-figure__img"
          width="720"
          height="598"
        >
      </figure>
      <p class="guide-card__text">
        右下の <strong>＋</strong> ボタン（またはカレンダーの日付を <strong>長押し</strong>）から金額とカテゴリを選んで保存します。入力中の金額は <strong>3桁コンマ</strong> 付きで表示され、入力欄の右端にある <strong>×</strong> で一括消去できます。
      </p>
      <div class="guide-feature-grid">
        <div class="guide-feature-pill">
          <span class="guide-feature-pill__icon">${renderUiIcon('calculator', 'guide-feature-pill__svg')}</span>
          <div class="guide-feature-pill__body">
            <strong>簡易電卓</strong>
            <span>金額欄右の電卓ボタンで <code>＋ − × ÷</code> をその場で計算して保存できます。</span>
          </div>
        </div>
        <div class="guide-feature-pill">
          <span class="guide-feature-pill__icon">${renderUiIcon('edit', 'guide-feature-pill__svg')}</span>
          <div class="guide-feature-pill__body">
            <strong>名前＋メモ</strong>
            <span>名前を入れると一覧で「カテゴリ-名前」（例：食費-くら寿司）と表示されます。</span>
          </div>
        </div>
        <div class="guide-feature-pill">
          <span class="guide-feature-pill__icon">${renderUiIcon('continuous', 'guide-feature-pill__svg')}</span>
          <div class="guide-feature-pill__body">
            <strong>連続入力モード</strong>
            <span>タイトル横の <strong>連続</strong> トグルを ON にすると保存後も画面が閉じずに続けて入力できます。「設定 → 詳細設定」で前回のカテゴリ引き継ぎも選べます。</span>
          </div>
        </div>
        <div class="guide-feature-pill">
          <span class="guide-feature-pill__icon">${renderUiIcon('bookmarkPlus', 'guide-feature-pill__svg')}</span>
          <div class="guide-feature-pill__body">
            <strong>定型へ同時追加</strong>
            <span>「今回の入力を定型にも追加」を ON にすると保存と同時に定型登録されます。</span>
          </div>
        </div>
      </div>
      <p class="guide-card__text">
        画面下部の共通バーでは日付欄の <strong>左右矢印</strong> で日付を1日ずつ前後でき、その横で <strong>フラグ</strong>・<strong>固定費マーク</strong> の設定ができます。別の月の日付を選ぶと、その月に自動で振り分けられます。登録済み明細の編集画面も同じレイアウトで操作できます。
      </p>
    </article>

    <!-- 2. レシート・切符写真 -->
    <article class="card guide-card" id="guide-receipt">
      <h2 class="guide-card__title">レシート・切符写真の登録と閲覧</h2>
      <figure class="guide-figure">
        <img
          src="./guide/step-receipt.png"
          alt="レシート写真の四隅調整と画質補正の手順"
          class="guide-figure__img"
          width="720"
          height="643"
          loading="lazy"
        >
      </figure>
      <ul class="info-list">
        <li><strong>撮影と複数枚選択:</strong> 入力・編集画面の「カメラで撮影」（標準カメラ）または「写真・ファイル」（ライブラリやファイルから<strong>複数枚まとめて選択可</strong>）で、1明細につき <strong>最大5枚</strong> まで紐づけできます。複数枚の取り込み中は、1枚ずつ <strong>「スキップ」</strong> や <strong>「取り込み終了」</strong> も選べます。</li>
        <li><strong>四隅自動認識と微調整:</strong> 書類の四隅を自動検出し、<strong>角の丸ハンドル</strong>（拡大ルーペ付き）や <strong>辺の中点ハンドル</strong>（辺ごとの平行移動）で微調整できます。下部のツールから <strong>90°回転</strong>（枠の位置を維持）・<strong>自動認識</strong>・<strong>全体</strong> も切り替えられます。</li>
        <li><strong>台形補正と 3 つの画質モード:</strong> 斜めに撮影した写真も本来の縦横比に補正し、影や照明ムラを自動で整えます。仕上がり確認画面では <strong>くっきり</strong>（影を抑えて文字を強調）／<strong>カラー</strong>（元色を保持）／<strong>白黒</strong>（モノクロ強調）を切り替えられ、選んだ画質は次回も記憶されます。プレビューでの 90° 回転も可能です。</li>
        <li><strong>順番変更と全画面ビューア:</strong> 添付済みサムネイル下の <strong>＜ ＞</strong> ボタンで写真の並び順を変更できます。明細一覧の <strong>写真アイコン</strong> をタップすると全画面ビューアが開き、複数枚ある場合は <strong>左右スワイプ</strong> や矢印ボタンで切り替えられるほか、拡大表示・端末への画像保存・削除ができます。</li>
      </ul>
    </article>

    <!-- 3. 定型・履歴・固定費で時短入力 -->
    <article class="card guide-card" id="guide-shortcuts">
      <h2 class="guide-card__title">定型・履歴・固定費で時短入力</h2>
      <div class="guide-diagram" aria-label="3つの時短入力方法の図解">
        <div class="guide-flow guide-flow--triple">
          <div class="guide-flow__step">
            <span class="guide-flow__icon" aria-hidden="true">${renderUiIcon('bookmark', 'guide-flow__svg')}</span>
            <span class="guide-flow__label">定型タブ</span>
            <span class="guide-flow__sub">よく使う収支</span>
          </div>
          <div class="guide-flow__step">
            <span class="guide-flow__icon guide-flow__icon--amber" aria-hidden="true">${renderUiIcon('history', 'guide-flow__svg')}</span>
            <span class="guide-flow__label">履歴タブ</span>
            <span class="guide-flow__sub">過去から参照</span>
          </div>
          <div class="guide-flow__step">
            <span class="guide-flow__icon guide-flow__icon--teal" aria-hidden="true">${renderUiIcon('repeat', 'guide-flow__svg')}</span>
            <span class="guide-flow__label">固定費管理</span>
            <span class="guide-flow__sub">毎月自動登録</span>
          </div>
        </div>
      </div>
      <ul class="info-list">
        <li><strong>入力／定型／履歴の切替:</strong> 収支追加シート上部のタブ、または左右スワイプで切り替えられます。</li>
        <li><strong>定型タブ:</strong> タップするとタブ移動せずその場で金額やメモ、写真を調整して保存できます。<strong>金額を空欄のまま登録</strong>したり、<strong>フラグ・固定費タグ</strong>をあらかじめ設定したりすることも可能です。右端の <strong>三本線長押し</strong> で並び替え、<strong>手動／登録／金額</strong> の昇順・降順切替に対応しています。</li>
        <li><strong>履歴タブ:</strong> 過去の明細をタップして再利用できます。<strong>日付順</strong> に加え、日付によらず端末に保存した順の <strong>記録順</strong> でも並べ替えられます。左スワイプで定型登録・履歴削除ができます。</li>
        <li><strong>固定費の毎月自動登録:</strong> 「設定 → 固定費・定型管理」で家賃・サブスク・給与などを毎月 1〜30 日・末日指定で登録すると、指定日以降の起動時に自動で明細へ追加されます（初期設定で <strong>固定費タグ</strong> が付き、フラグも設定可能）。一時停止・当月一括登録に加え、一時停止から再開する際は未反映の過去分を登録するか選択できます。</li>
      </ul>
    </article>

    <!-- 4. 明細の検索・絞り込み・編集モード -->
    <article class="card guide-card" id="guide-list">
      <h2 class="guide-card__title">明細の検索・絞り込み・編集モード</h2>
      <figure class="guide-figure">
        <img
          src="./guide/step-filter.png"
          alt="絞り込みポップアップと編集モードの操作イメージ"
          class="guide-figure__img"
          width="720"
          height="627"
          loading="lazy"
        >
      </figure>
      <ul class="info-list">
        <li><strong>名前検索:</strong> 明細一覧の検索ボックスで名前・カテゴリ名・メモをリアルタイム検索できます。右のタブで <strong>「この月」／「全期間」</strong> を切り替えられます（全期間で件数が多いときは「さらに表示」で段階的に読み込めます）。</li>
        <li><strong>並び替え・絞り込み:</strong> 日付順／金額順（昇順・降順）の切替に加え、<strong>「絞り込み」ボタン</strong>から開くポップアップで収支（支出・収入）、<strong>フラグ・固定費・写真あり</strong>、アイコン一覧からの複数カテゴリを選んで絞り込めます。</li>
        <li><strong>編集モード:</strong> 絞り込み行の右端にある <strong>「編集」</strong> ボタンを ON にすると明細枠が強調表示され、同じ日付内の明細を右端の <strong>三本線ドラッグ</strong> で並び替えたり、1回の左スワイプで手軽にゴミ箱へ移動したりできます。</li>
      </ul>
      <figure class="guide-figure">
        <img
          src="./guide/step-edit.png"
          alt="一覧から記録をタップして編集・削除・写真確認する手順"
          class="guide-figure__img"
          width="720"
          height="615"
          loading="lazy"
        >
      </figure>
      <p class="guide-card__text">
        明細をタップすると入力画面と同じレイアウトの編集画面が開き、内容の修正・写真管理・削除ができます。写真付きの明細は一覧上の <strong>写真アイコン</strong> をタップするだけで直接全画面表示できます。通常時は明細を左へスワイプすると <strong>フラグ・ゴミ箱</strong> が表示され（振り切ると即削除）、削除後は <strong>3秒間の「元に戻す」トースト</strong> を下へフリックしてすぐ消すこともできます。
      </p>
    </article>

    <!-- 5. カレンダー・グラフ・年度まとめ -->
    <article class="card guide-card" id="guide-charts">
      <h2 class="guide-card__title">カレンダー・グラフ・年度まとめ</h2>
      <ul class="info-list">
        <li><strong>カレンダー／グラフ切替:</strong> 月別ページ上部で「カレンダー」と「グラフ（円グラフ・カテゴリ別内訳）」を切り替えられます。初期表示は「設定 → 詳細設定」で変更できます。</li>
        <li><strong>日付タップ・祝日表示:</strong> カレンダーは <strong>日曜・祝日を赤色、土曜を青色</strong> で表示します。日付をタップすると下の明細一覧がその日だけに絞り込まれ、そのまま右下の <strong>＋</strong> からその日付の明細を追加できます。フラグ付きや固定費の明細がある日には小さなドットが表示されます。</li>
        <li><strong>日付長押しですぐ記録:</strong> カレンダーの日付を長押しすると、その日付が自動で入力された記録画面が直接開きます。</li>
      </ul>
      <figure class="guide-figure">
        <img
          src="./guide/step-month.png"
          alt="月別ページのカレンダー表示とグラフ表示"
          class="guide-figure__img"
          width="720"
          height="608"
          loading="lazy"
        >
      </figure>
      <p class="guide-card__text">
        画面を左右にスワイプするか、上の <strong>＜ ＞</strong> で前後の月へ移動できます。円グラフやカテゴリ行をタップすると、そのカテゴリの金額と割合が強調表示されます。
      </p>
      <figure class="guide-figure">
        <img
          src="./guide/step-annual.png"
          alt="年度まとめ画面の見方"
          class="guide-figure__img"
          width="720"
          height="628"
          loading="lazy"
        >
      </figure>
      <p class="guide-card__text">
        「フォルダ」や「年度まとめ」は <strong>4月〜翌年3月</strong> の 1 年度単位で集計されます。フォルダ画面では任意年度の追加・削除ができ、棒グラフをタップすると各月の収入・支出・収支を確認できます。
      </p>
    </article>

    <!-- 6. カテゴリのカスタマイズ -->
    <article class="card guide-card" id="guide-category">
      <h2 class="guide-card__title">カテゴリのカスタマイズ・長押し編集</h2>
      <figure class="guide-figure">
        <img
          src="./guide/step-category.png"
          alt="カテゴリの色やアイコンを変更する画面"
          class="guide-figure__img"
          width="720"
          height="641"
          loading="lazy"
        >
      </figure>
      <div class="guide-diagram" aria-label="入力画面からのカテゴリ長押し編集フロー">
        <div class="guide-flow guide-flow--triple">
          <div class="guide-flow__step">
            <span class="guide-flow__icon" aria-hidden="true">${renderCategoryIcon('tag', 'guide-flow__svg')}</span>
            <span class="guide-flow__label">カテゴリ長押し</span>
            <span class="guide-flow__sub">入力画面のまま</span>
          </div>
          <span class="guide-flow__arrow" aria-hidden="true">→</span>
          <div class="guide-flow__step">
            <span class="guide-flow__icon guide-flow__icon--purple" aria-hidden="true">${renderUiIcon('edit', 'guide-flow__svg')}</span>
            <span class="guide-flow__label">色・名前を編集</span>
            <span class="guide-flow__sub">保存ですぐ反映</span>
          </div>
          <span class="guide-flow__arrow" aria-hidden="true">→</span>
          <div class="guide-flow__step">
            <span class="guide-flow__icon guide-flow__icon--green" aria-hidden="true">${renderUiIcon('check', 'guide-flow__svg')}</span>
            <span class="guide-flow__label">入力へ戻る</span>
            <span class="guide-flow__sub">入力内容を保持</span>
          </div>
        </div>
      </div>
      <ul class="info-list">
        <li><strong>入力画面から長押し編集:</strong> 明細作成・編集画面でカテゴリアイコンを長押しすると、入力中の金額やメモを消さずにそのままカテゴリを編集できます。</li>
        <li><strong>カテゴリ管理（160種のアイコン）:</strong> 「設定 → カテゴリ管理」では <strong>160種類のアイコン</strong> とカラーから自由にカスタマイズできます。左スワイプで <strong>★お気に入り</strong>・<strong>ゴミ箱</strong> が表示され、右端の <strong>三本線長押し</strong> で並び替えできます。</li>
        <li><strong>お気に入り活用:</strong> ★を付けたカテゴリは入力時の <strong>「★先頭」「★のみ」</strong> ボタンで素早く呼び出せます。</li>
      </ul>
    </article>

    <!-- 7. ゴミ箱と 30 日自動削除 -->
    <article class="card guide-card" id="guide-trash">
      <h2 class="guide-card__title">ゴミ箱と 30 日後の自動削除</h2>
      <div class="guide-diagram" aria-label="ゴミ箱の保管と30日後の自動削除フロー">
        <div class="guide-flow guide-flow--triple">
          <div class="guide-flow__step">
            <span class="guide-flow__icon guide-flow__icon--rose" aria-hidden="true">${renderUiIcon('trash', 'guide-flow__svg')}</span>
            <span class="guide-flow__label">ゴミ箱へ移動</span>
            <span class="guide-flow__sub">明細・カテゴリ・定型</span>
          </div>
          <span class="guide-flow__arrow" aria-hidden="true">→</span>
          <div class="guide-flow__step">
            <span class="guide-flow__icon guide-flow__icon--green" aria-hidden="true">${renderUiIcon('refresh', 'guide-flow__svg')}</span>
            <span class="guide-flow__label">いつでも復元</span>
            <span class="guide-flow__sub">30日間は保管</span>
          </div>
          <span class="guide-flow__arrow" aria-hidden="true">→</span>
          <div class="guide-flow__step">
            <span class="guide-flow__icon guide-flow__icon--amber" aria-hidden="true">${renderUiIcon('history', 'guide-flow__svg')}</span>
            <span class="guide-flow__label">30日後に自動削除</span>
            <span class="guide-flow__sub">残り日数を表示</span>
          </div>
        </div>
      </div>
      <p class="guide-card__text">
        削除した明細・カテゴリ・定型は「設定 → ゴミ箱」に一時保管されます。明細に紐づくレシート写真も保管期間中は保持され、復元すれば写真ごと元に戻ります。カテゴリを復元すると「未分類」へ移っていた記録も元のカテゴリへ戻ります。ゴミ箱へ移動してから <strong>30日経過</strong> したアイテム（または手動で完全削除した明細）は紐づく写真も含めて完全削除されます。
      </p>
    </article>

    <!-- 8. 画面操作・詳細設定・更新通知 -->
    <article class="card guide-card" id="guide-nav">
      <h2 class="guide-card__title">画面操作・詳細設定・アプリ更新</h2>
      <ul class="info-list">
        <li><strong>詳細設定:</strong> 「設定 → 詳細設定」から <strong>今月画面の初期表示</strong>（カレンダー／グラフ）、<strong>外観テーマ</strong>（ライト／ダーク／端末に合わせる）、<strong>連続入力でカテゴリを引き継ぐ</strong> を切り替えられます。</li>
        <li><strong>右スライドで前の画面へ戻る:</strong> フォルダの年度別画面や設定のサブ画面では、左上の戻るボタンだけでなく <strong>画面を右へスライド</strong> してもアプリ内で前の画面に戻れます。</li>
        <li><strong>バージョン更新通知:</strong> 新しい更新データが届くと設定タブと「バージョン履歴」に <strong>赤い通知マーク</strong> が点灯し、データを保持したまま最新版へ更新できます（設定右上の更新ボタンから手動確認も可能です）。</li>
        <li><strong>データ容量の確認:</strong> 設定画面の「この端末のデータ」およびバックアップ画面で、保存済み明細数・<strong>レシート写真の枚数と容量</strong>・合計データ容量を確認できます。</li>
      </ul>
    </article>

    <!-- 9. ホーム画面追加とアプリURL共有 -->
    <article class="card guide-card" id="guide-home">
      <h2 class="guide-card__title">ホーム画面に追加・アプリ URL 共有</h2>
      <div class="guide-diagram" aria-label="iPhoneとAndroidでのホーム画面追加手順">
        <div class="guide-diagram__block">
          <span class="guide-diagram__os">iPhone（Safari）</span>
          <div class="guide-flow">
            <div class="guide-flow__step">
              <span class="guide-flow__icon" aria-hidden="true">${renderUiIcon('share', 'guide-flow__svg')}</span>
              <span class="guide-flow__label">下の共有ボタン</span>
            </div>
            <span class="guide-flow__arrow" aria-hidden="true">→</span>
            <div class="guide-flow__step">
              <span class="guide-flow__icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                  <rect x="4" y="4" width="16" height="16" rx="3.5"/><path d="M12 8.5v7"/><path d="M8.5 12h7"/>
                </svg>
              </span>
              <span class="guide-flow__label">ホーム画面に追加</span>
            </div>
          </div>
        </div>
        <div class="guide-diagram__divider" aria-hidden="true"></div>
        <div class="guide-diagram__block">
          <span class="guide-diagram__os">Android（Chrome）</span>
          <div class="guide-flow">
            <div class="guide-flow__step">
              <span class="guide-flow__icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                  <circle cx="12" cy="5.5" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><circle cx="12" cy="18.5" r="1.2" fill="currentColor"/>
                </svg>
              </span>
              <span class="guide-flow__label">右上のメニュー</span>
            </div>
            <span class="guide-flow__arrow" aria-hidden="true">→</span>
            <div class="guide-flow__step">
              <span class="guide-flow__icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                  <rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M12 8v5"/><path d="M9.5 11l2.5 2.5L14.5 11"/>
                </svg>
              </span>
              <span class="guide-flow__label">アプリをインストール</span>
            </div>
          </div>
        </div>
      </div>
      <p class="guide-card__text">
        ホーム画面に追加すると通常のアプリのように素早く起動でき、オフラインでも利用できます。「設定 → アプリのURL」からいつでも URL を確認・コピー・共有できます。
      </p>
    </article>
  `;

  const githubOctoSvg = `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class="guide-flow__svg" aria-hidden="true">
      <path d="M9 19c-4.3 1.4-4.3-2.5-6-3m12 5v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12.3 12.3 0 0 0-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21"/>
    </svg>
  `;

  const backupBodyHtml = `
    <!-- 1. 保存の仕組みと 3 方式の比較 -->
    <article class="card guide-card" id="guide-bk-overview">
      <h2 class="guide-card__title">データの保存先と 3 つのバックアップ方法</h2>
      <p class="guide-card__text">
        このアプリのデータは通常 <strong>お使いの端末内（IndexedDB）だけ</strong> に保存されます。端末の故障・機種変更・ブラウザ履歴消去に備えて、用途に合わせて次の 3 つの方法を使えます。
      </p>
      <div class="guide-compare-table" role="table" aria-label="バックアップ方法の比較">
        <div class="guide-compare-row guide-compare-row--head" role="row">
          <span role="columnheader">方法</span>
          <span role="columnheader">自動化</span>
          <span role="columnheader">復元</span>
          <span role="columnheader">向いている用途</span>
        </div>
        <div class="guide-compare-row" role="row">
          <span role="cell"><strong>GitHub連携</strong></span>
          <span role="cell"><span class="badge-pill badge-pill--success">自動</span></span>
          <span role="cell">○</span>
          <span role="cell">日々の自動保管・写真同期・別端末共有</span>
        </div>
        <div class="guide-compare-row" role="row">
          <span role="cell"><strong>JSON出力</strong></span>
          <span role="cell"><span class="badge-pill badge-pill--muted">手動</span></span>
          <span role="cell">○</span>
          <span role="cell">端末内保管・移行（※写真本体は除く）</span>
        </div>
        <div class="guide-compare-row" role="row">
          <span role="cell"><strong>CSV出力</strong></span>
          <span role="cell"><span class="badge-pill badge-pill--muted">手動</span></span>
          <span role="cell">×</span>
          <span role="cell">Excel・スプレッドシート集計</span>
        </div>
      </div>
      <p class="guide-card__text">
        レシート写真も含めてバックアップ・移行したい場合は <strong>GitHub 自動バックアップ</strong> をご利用ください（手動 JSON は容量を抑えるため写真本体を含みません）。
      </p>
    </article>

    <!-- 2. GitHub 自動バックアップの仕組み -->
    <article class="card guide-card" id="guide-bk-github">
      <h2 class="guide-card__title">GitHub 自動バックアップの仕組み</h2>
      <div class="guide-diagram guide-diagram--arch" aria-label="スマホとGitHub非公開リポジトリの自動同期図解">
        <div class="guide-arch-row">
          <div class="guide-arch-node">
            <span class="guide-flow__icon" aria-hidden="true">${renderCategoryIcon('smartphone', 'guide-flow__svg')}</span>
            <strong class="guide-arch-node__title">この端末</strong>
            <span class="guide-arch-node__sub">IndexedDB</span>
          </div>
          <div class="guide-arch-bridge">
            <div class="guide-arch-arrow is-up">
              <span>変更後 自動上書き</span>
              <span class="guide-arch-arrow__line" aria-hidden="true">───▶</span>
            </div>
            <div class="guide-arch-arrow is-down">
              <span class="guide-arch-arrow__line" aria-hidden="true">◀───</span>
              <span>通知・復元取得</span>
            </div>
          </div>
          <div class="guide-arch-node guide-arch-node--gh">
            <span class="guide-flow__icon guide-flow__icon--dark" aria-hidden="true">${githubOctoSvg}</span>
            <strong class="guide-arch-node__title">GitHub（非公開）</strong>
            <span class="guide-arch-node__sub">backup.json / receipts</span>
          </div>
        </div>
        <div class="guide-security-chips">
          <span class="guide-sec-chip">${renderUiIcon('lock', 'guide-sec-chip__svg')}<span>Public（公開）リポジトリは自動拒否</span></span>
          <span class="guide-sec-chip">${renderUiIcon('check', 'guide-sec-chip__svg')}<span>トークンは端末内のみ保存</span></span>
        </div>
      </div>
      <ul class="info-list">
        <li><strong>自動で同じファイルへ上書き＆写真差分同期:</strong> 明細・カテゴリ・定型・固定費を変更すると約 2.5 秒後に <code>backup.json</code> へ自動で上書き保存します。レシート写真は同リポジトリ内の <code>receipts/</code> フォルダへ未送信分だけ差分同期され、同期中は進捗（枚数）も表示されます。完全削除した写真も自動整理されます。</li>
        <li><strong>オフライン耐性・大容量対応:</strong> 電波がない場所での入力も「未同期」として記憶し、オンライン復帰時やアプリ再表示時に自動で送信します。ファイルサイズが大きい場合や写真が増えた場合も自動で大容量取得に切り替えて同期を継続します。</li>
        <li><strong>安全設計・競合保護:</strong> 送信前に非公開リポジトリか再検証し、トークンはバックアップ JSON には一切含まれません。別端末から先に更新されていた場合は競合を検知して自動上書きを停止・通知するため誤上書きを防ぎます。同期中は初期化や手動復元が一時ロックされ、家計簿初期化時は自動同期が自動で OFF になります。</li>
      </ul>
    </article>

    <!-- 3. GitHub 連携の初回セットアップ手順 -->
    <article class="card guide-card" id="guide-bk-gh-setup">
      <h2 class="guide-card__title">GitHub 連携の初回セットアップ手順</h2>
      <div class="guide-steps" aria-label="GitHub連携の4ステップ手順">
        <div class="guide-step-item">
          <span class="guide-step-num">1</span>
          <div class="guide-step-body">
            <strong class="guide-step-title">バックアップ専用の非公開リポジトリを作成</strong>
            <p class="guide-step-desc">
              GitHub で新規リポジトリを作成します（例：<code>kakeibo-backup</code>）。必ず <strong>Private（非公開）</strong> を選び、<strong>Add a README file</strong> を <strong>ON</strong> にして作成してください。
            </p>
          </div>
        </div>

        <div class="guide-step-item">
          <span class="guide-step-num">2</span>
          <div class="guide-step-body">
            <strong class="guide-step-title">Fine-grained トークン発行画面を開く</strong>
            <p class="guide-step-desc">
              GitHub 右上アイコン → <strong>Settings</strong> → 左下の <strong>Developer settings</strong> → <strong>Personal access tokens</strong> → <strong>Fine-grained tokens</strong> → <strong>Generate new token</strong> を開きます。
            </p>
          </div>
        </div>

        <div class="guide-step-item">
          <span class="guide-step-num">3</span>
          <div class="guide-step-body">
            <strong class="guide-step-title">対象リポジトリと権限を設定してトークン生成</strong>
            <div class="guide-mock-box" aria-label="GitHubトークン設定項目の目安">
              <div class="guide-mock-row">
                <span class="guide-mock-key">Expiration（有効期限）</span>
                <span class="guide-mock-val">任意（期限切れ時は再発行して更新）</span>
              </div>
              <div class="guide-mock-row">
                <span class="guide-mock-key">Repository access</span>
                <span class="guide-mock-val is-accent">Only select repositories → STEP 1 のみ</span>
              </div>
              <div class="guide-mock-row">
                <span class="guide-mock-key">Permissions → Contents</span>
                <span class="guide-mock-val is-accent">Read and write</span>
              </div>
            </div>
            <p class="guide-step-desc">
              最後に <strong>Generate token</strong> を押し、表示された <code>github_pat_...</code> をコピーします（画面を閉じると再表示できません）。
            </p>
          </div>
        </div>

        <div class="guide-step-item">
          <span class="guide-step-num">4</span>
          <div class="guide-step-body">
            <strong class="guide-step-title">アプリに入力して「接続テストして保存」</strong>
            <p class="guide-step-desc">
              アプリの「設定 → バックアップ・出力」で <code>ユーザー名/リポジトリ名</code>・ブランチ（通常 <code>main</code>）・ファイル名（通常 <code>backup.json</code>）・トークンを入力し、<strong>接続テストして保存</strong> をタップすれば完了です。
            </p>
          </div>
        </div>
      </div>

      <button type="button" class="btn btn--primary btn--full" id="guide-open-backup-settings-btn">
        ${renderUiIcon('cloudUpload', 'btn__svg')}
        <span>バックアップ・GitHub設定画面を開く</span>
      </button>
    </article>

    <!-- 4. 複数端末での共有と起動時通知 -->
    <article class="card guide-card" id="guide-bk-gh-multi">
      <h2 class="guide-card__title">別デバイスでの共有と起動時ダウンロード通知</h2>
      <div class="guide-diagram" aria-label="メイン端末とサブ端末のGitHub経由共有図解">
        <div class="guide-flow guide-flow--triple">
          <div class="guide-flow__step">
            <span class="guide-flow__icon" aria-hidden="true">${renderCategoryIcon('smartphone', 'guide-flow__svg')}</span>
            <span class="guide-flow__label">メイン端末</span>
            <span class="guide-flow__sub">自動同期 ON</span>
          </div>
          <span class="guide-flow__arrow" aria-hidden="true">→</span>
          <div class="guide-flow__step">
            <span class="guide-flow__icon guide-flow__icon--dark" aria-hidden="true">${githubOctoSvg}</span>
            <span class="guide-flow__label">GitHub</span>
            <span class="guide-flow__sub">最新を保管</span>
          </div>
          <span class="guide-flow__arrow" aria-hidden="true">→</span>
          <div class="guide-flow__step">
            <span class="guide-flow__icon guide-flow__icon--green" aria-hidden="true">${renderCategoryIcon('laptop', 'guide-flow__svg')}</span>
            <span class="guide-flow__label">別端末を開く</span>
            <span class="guide-flow__sub">通知から復元</span>
          </div>
        </div>
        <div class="guide-notify-preview" aria-label="起動時ダウンロード通知のイメージ">
          <span class="guide-notify-preview__badge">起動時に自動検知</span>
          <span class="guide-notify-preview__text">「GitHub に新しいデータがあります」→ <strong>ダウンロードする</strong> で最新を反映</span>
        </div>
      </div>
      <ul class="info-list">
        <li><strong>起動時・復帰時の自動チェック:</strong> 別端末でも同じリポジトリ・トークンを設定しておくと、アプリを開いたときに未ダウンロードの更新を自動検知して通知します。</li>
        <li><strong>写真の復元とオンデマンド取得:</strong> 復元時は明細データとあわせて <code>receipts/</code> 内の写真も取り込みます。万が一未取得の写真が残っていても、一覧の写真アイコンや編集画面で開いた際に GitHub から自動で取得されます。</li>
        <li><strong>「あとで」を選んだ場合:</strong> 設定タブとバックアップ画面に「更新あり」マークが残り、好きなタイミングでワンタップ取得できます。</li>
      </ul>
      <div class="guide-callout guide-callout--warn">
        <strong>複数端末で使うときのポイント</strong>
        <p>別端末で先に更新があった場合は競合を検知して自動上書きを止める保護機能がありますが、差分マージではないため同時編集は避けるのが安全です。メイン端末のみ <strong>自動同期 ON</strong> にし、サブ端末は <strong>自動同期 OFF</strong> にして起動時通知から取り込む運用をおすすめします。</p>
      </div>
    </article>

    <!-- 5. 手動バックアップ（JSON）と CSV 出力 -->
    <article class="card guide-card" id="guide-bk-json-csv">
      <h2 class="guide-card__title">手動バックアップ（JSON）と表計算出力（CSV）</h2>
      <div class="guide-diagram" aria-label="JSONバックアップと復元の流れ">
        <div class="guide-diagram__block">
          <span class="guide-diagram__os">JSON 完全バックアップ＆復元</span>
          <div class="guide-flow guide-flow--triple">
            <div class="guide-flow__step">
              <span class="guide-flow__icon" aria-hidden="true">${renderCategoryIcon('smartphone', 'guide-flow__svg')}</span>
              <span class="guide-flow__label">全データ</span>
              <span class="guide-flow__sub">明細・設定・ゴミ箱</span>
            </div>
            <span class="guide-flow__arrow" aria-hidden="true">→</span>
            <div class="guide-flow__step">
              <span class="guide-flow__icon guide-flow__icon--green" aria-hidden="true">${renderUiIcon('download', 'guide-flow__svg')}</span>
              <span class="guide-flow__label">JSON保存</span>
              <span class="guide-flow__sub">ファイルに保管</span>
            </div>
            <span class="guide-flow__arrow" aria-hidden="true">→</span>
            <div class="guide-flow__step">
              <span class="guide-flow__icon" aria-hidden="true">${renderUiIcon('upload', 'guide-flow__svg')}</span>
              <span class="guide-flow__label">安全に復元</span>
              <span class="guide-flow__sub">検証後に一括反映</span>
            </div>
          </div>
        </div>
        <div class="guide-diagram__divider" aria-hidden="true"></div>
        <div class="guide-diagram__block">
          <span class="guide-diagram__os">CSV 出力（Excel・Googleスプレッドシート用）</span>
          <div class="guide-flow guide-flow--triple">
            <div class="guide-flow__step">
              <span class="guide-flow__icon guide-flow__icon--amber" aria-hidden="true">${renderUiIcon('calendar', 'guide-flow__svg')}</span>
              <span class="guide-flow__label">範囲を選択</span>
              <span class="guide-flow__sub">全期間 / 年度別</span>
            </div>
            <span class="guide-flow__arrow" aria-hidden="true">→</span>
            <div class="guide-flow__step">
              <span class="guide-flow__icon guide-flow__icon--teal" aria-hidden="true">${renderUiIcon('table', 'guide-flow__svg')}</span>
              <span class="guide-flow__label">CSV書き出し</span>
              <span class="guide-flow__sub">UTF-8 BOM付き</span>
            </div>
            <span class="guide-flow__arrow" aria-hidden="true">→</span>
            <div class="guide-flow__step">
              <span class="guide-flow__icon" aria-hidden="true">${renderCategoryIcon('laptop', 'guide-flow__svg')}</span>
              <span class="guide-flow__label">表計算で分析</span>
              <span class="guide-flow__sub">文字化けなし</span>
            </div>
          </div>
        </div>
      </div>
      <ul class="info-list">
        <li><strong>JSON（復元用）:</strong> 全期間の明細・カテゴリ（色・アイコン・お気に入り・並び順）・定型明細・固定費ルール・ゴミ箱を含みます。復元時は事前検証を行い、破損ファイルの場合は既存データを一切変更せず停止します。※容量節約のため<strong>レシート写真本体は含まれません</strong>（写真ごとバックアップ・移行したい場合は GitHub 連携をご利用ください）。</li>
        <li><strong>CSV（閲覧・集計用）:</strong> <code>日付, 年度, 月, 種別, カテゴリ名, 名前, 金額, メモ</code> の 8 列で出力されます。Excel でも文字化けせず開けます（※CSV からのアプリ復元には非対応です）。</li>
      </ul>
    </article>
  `;

  dom.main.innerHTML = `
    <!-- スクロール時も上部に固定されるタブ＆もくじバー -->
    <nav class="guide-toc-sticky" id="guide-sticky-nav" aria-label="使い方ガイドの切替ともくじ">
      <div class="guide-toc-sticky__inner">
        <div class="segmented segmented--full guide-main-tabs" role="tablist" aria-label="ガイドのカテゴリ切替">
          <button
            type="button"
            role="tab"
            aria-selected="${activeTab === 'usage'}"
            class="segmented__btn ${activeTab === 'usage' ? 'is-active' : ''}"
            data-guide-tab="usage"
          >操作方法</button>
          <button
            type="button"
            role="tab"
            aria-selected="${activeTab === 'backup'}"
            class="segmented__btn ${activeTab === 'backup' ? 'is-active' : ''}"
            data-guide-tab="backup"
          >バックアップ</button>
        </div>
        <div class="filter-chip-row guide-toc">
          ${navItems
            .map(
              (item, idx) => `
              <button type="button" class="filter-chip guide-toc__chip ${idx === 0 ? 'is-active' : ''}" data-guide-jump="${item.id}" ${idx === 0 ? 'aria-current="location"' : ''}>
                ${item.label}
              </button>
            `
            )
            .join('')}
        </div>
      </div>
    </nav>

    <div class="page-container">
      ${activeTab === 'backup' ? backupBodyHtml : usageBodyHtml}
    </div>
  `;

  dom.main.querySelectorAll('[data-guide-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.getAttribute('data-guide-tab');
      if (next !== state.guideTab) {
        state.guideTab = next;
        renderGuideView();
        window.scrollTo(0, 0);
      }
    });
  });

  const openBackupSettingsBtn = document.getElementById('guide-open-backup-settings-btn');
  if (openBackupSettingsBtn) {
    openBackupSettingsBtn.addEventListener('click', () => {
      navigateTo('#/settings/backup');
    });
  }

  const stickyEl = document.getElementById('guide-sticky-nav');
  const tocRowEl = stickyEl?.querySelector('.guide-toc') || null;
  const jumpChips = [...dom.main.querySelectorAll('[data-guide-jump]')];
  const chipMap = new Map(
    jumpChips.map((chip) => [chip.getAttribute('data-guide-jump'), chip])
  );
  const sections = navItems
    .map((item) => document.getElementById(item.id))
    .filter(Boolean);

  let currentActiveId = sections[0]?.id || null;
  let lockedJumpId = null;
  let jumpLockTimer = null;
  let scrollRafId = null;

  const getStickyJumpOffset = () =>
    (dom.header ? dom.header.offsetHeight : 56) +
    (stickyEl ? stickyEl.offsetHeight : 92) +
    12;

  const scrollChipIntoView = (chip) => {
    if (!tocRowEl || !chip) return;
    const rowRect = tocRowEl.getBoundingClientRect();
    const chipRect = chip.getBoundingClientRect();
    const pad = 16;
    if (chipRect.left >= rowRect.left + pad && chipRect.right <= rowRect.right - pad) {
      return;
    }
    const chipCenter =
      chipRect.left - rowRect.left + tocRowEl.scrollLeft + chipRect.width / 2;
    const targetLeft = Math.max(0, chipCenter - tocRowEl.clientWidth / 2);
    tocRowEl.scrollTo({
      left: targetLeft,
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    });
  };

  const setActiveJumpChip = (targetId, { autoScrollChip = true } = {}) => {
    if (!targetId || targetId === currentActiveId) return;
    currentActiveId = targetId;
    jumpChips.forEach((chip) => {
      const isActive = chip.getAttribute('data-guide-jump') === targetId;
      chip.classList.toggle('is-active', isActive);
      if (isActive) chip.setAttribute('aria-current', 'location');
      else chip.removeAttribute('aria-current');
    });
    if (autoScrollChip) {
      scrollChipIntoView(chipMap.get(targetId));
    }
  };

  const clearJumpLock = () => {
    lockedJumpId = null;
    if (jumpLockTimer) {
      clearTimeout(jumpLockTimer);
      jumpLockTimer = null;
    }
  };

  const updateActiveSectionFromScroll = () => {
    scrollRafId = null;
    if (!stickyEl || !stickyEl.isConnected) {
      cleanupGuideScrollSpy();
      return;
    }
    if (lockedJumpId || sections.length === 0) return;

    if (window.scrollY <= 4) {
      setActiveJumpChip(sections[0].id);
      return;
    }

    const docEl = document.documentElement;
    const maxScroll = Math.max(0, docEl.scrollHeight - window.innerHeight);
    if (maxScroll > 0 && window.scrollY >= maxScroll - 24) {
      setActiveJumpChip(sections[sections.length - 1].id);
      return;
    }

    const activationLine = getStickyJumpOffset() + 20;
    let nextId = sections[0].id;
    for (const sec of sections) {
      if (sec.getBoundingClientRect().top <= activationLine) {
        nextId = sec.id;
      } else {
        break;
      }
    }
    setActiveJumpChip(nextId);
  };

  const scheduleScrollSync = () => {
    if (scrollRafId !== null) return;
    scrollRafId = requestAnimationFrame(updateActiveSectionFromScroll);
  };

  const onUserManualScrollIntent = () => {
    if (!lockedJumpId) return;
    clearJumpLock();
    scheduleScrollSync();
  };

  window.addEventListener('scroll', scheduleScrollSync, { passive: true });
  window.addEventListener('resize', scheduleScrollSync, { passive: true });
  window.addEventListener('wheel', onUserManualScrollIntent, { passive: true });
  window.addEventListener('touchmove', onUserManualScrollIntent, { passive: true });

  activeGuideScrollCleanup = () => {
    clearJumpLock();
    if (scrollRafId !== null) {
      cancelAnimationFrame(scrollRafId);
      scrollRafId = null;
    }
    window.removeEventListener('scroll', scheduleScrollSync);
    window.removeEventListener('resize', scheduleScrollSync);
    window.removeEventListener('wheel', onUserManualScrollIntent);
    window.removeEventListener('touchmove', onUserManualScrollIntent);
  };

  jumpChips.forEach((chip) => {
    chip.addEventListener('click', () => {
      const targetId = chip.getAttribute('data-guide-jump');
      const targetEl = document.getElementById(targetId);
      clearJumpLock();
      setActiveJumpChip(targetId, { autoScrollChip: true });
      if (targetEl) {
        lockedJumpId = targetId;
        jumpLockTimer = window.setTimeout(
          clearJumpLock,
          prefersReducedMotion() ? 100 : 750
        );
        const offset = getStickyJumpOffset();
        const y = targetEl.getBoundingClientRect().top + window.scrollY - offset;
        window.scrollTo({
          top: Math.max(0, y),
          behavior: prefersReducedMotion() ? 'auto' : 'smooth',
        });
      }
    });
  });
}
