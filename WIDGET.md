# プラグイン：自作ウィジェットとリンクのパーツの作り方

team-dashboard のウィジェットは、組み込みのものも含めて、すべて **プラグイン** としてレジストリ（`public/js/widgets/registry.js`）に登録されています。
自分で作ったウィジェットも、**マニフェスト**（id・名前・説明・アイコン・設定欄・大きさ・`render` などをまとめたオブジェクト）を書いて登録するだけで、
「ウィジェットを追加」のカタログに並び、組み込みのものと同じ枠（見出し・アイコン・説明・折りたたみ・⋯ メニュー・固定・非表示）で動きます。
リンク集の中に置く **パーツ**（カード・見出しなど）も、同じように自作できます。

自作のものは `public/addons/` に置く JavaScript のファイル（アドオン）で、本体（`app.js` や `index.html`）は書き換えません。
そのため、本家の更新を取り込むときも衝突しにくくなっています。

使い方は [USAGE.md](USAGE.md)、見た目の変え方は [DESIGN.md](DESIGN.md)、セットアップは [README.md](README.md) を見てください。

---

## まず試す：見本のアドオンを有効にする

見本として、指定した日までの残り日数を表示する **カウントダウン**（`public/addons/countdown.js`）が入っています。

1. `public/addons/index.js` を開き、次の行の先頭の `//` を消します。

   ```js
   import "./countdown.js";
   ```

2. コミットして GitHub Pages に公開されたら（ローカルなら再読み込みすれば）、
   **編集** → **＋ ウィジェットを追加** の「種類」に **カウントダウン** が出てきます。

使うアドオンは、このように `public/addons/index.js` に 1 行ずつ `import` で書きます。
本家はこのファイルを今後も空のまま保つので、自分で書き足しても本家の更新と衝突しません。

---

## しくみ

```
public/js/widgets/registry.js … ウィジェットのレジストリ（マニフェストを検査して登録する）
public/js/widgets/link-parts.js … リンク集のパーツのレジストリ
public/js/plugins/            … 標準プラグイン（お知らせ・ステータス一覧・カレンダー・標準のリンクパーツ）
public/addons/index.js        … 使うアドオンを import するだけのファイル
  └ public/addons/○○.js      … アドオン本体。registerWidgetPlugin({...}) や registerLinkPart({...}) で登録する
        ↓ 起動時に読み込む
public/js/app.js              … レジストリにあるものを、すべて同じように扱う
```

- 本体は起動するときに `public/addons/index.js` を読み込み、そこで登録された種類を組み込みます。
- ウィジェットの外枠（見出し・アイコン・説明・▾ 折りたたみ・⋯ メニュー・🔒 固定・並べ替えのつまみ・大きさを変える角）や、
  編集画面の共通の項目（見出し・アイコン・説明・幅・高さ・色・タブ）は本体が用意します。
  **プラグインが作るのは、中身（本文）と、編集画面の種類ごとの設定欄だけ**です。
- 登録するときにマニフェストを検査し、足りない項目や使えない値があれば、理由を書いたエラーで知らせます（ブラウザのコンソールに出ます）。
- 値を変えると自動で保存されます（ほかのウィジェットと同じく Firestore に保存されます）。

---

## ウィジェットを作る（マニフェスト）

`public/addons/` に新しいファイル（例：`hello.js`）を作り、`registerWidgetPlugin()` にマニフェストを渡します。

```js
import { registerWidgetPlugin } from "../js/addon-api.js";

registerWidgetPlugin({
  id: "hello",                                   // 種類の名前（保存データの "type"）
  name: { ja: "あいさつ", en: "Hello" },          // カタログに出す名前
  description: { ja: "名前を入れてあいさつする", en: "Say hello" },
  icon: "👋",
  category: "team",                              // カタログの分類
  defaultConfig: { count: 0 },                   // 新しく作るときの初期値（設定欄にない値も入れられる）
  configSchema: [                                // 編集画面の設定欄（なくてもよい）
    { name: "who", type: "text", label: { ja: "名前", en: "Name" }, placeholder: "世界", required: true },
  ],
  defaultSize: { size: "s", rows: 1 },           // 新しく作るときの幅と高さ
  supportedSizes: { sizes: ["s", "m"], rows: [1, 2] },  // 選べる幅と高さ
  actions: (widget, api) => api.canEdit          // 見出しの右に出すボタン（なくてもよい）
    ? [{ label: "数を足す", icon: "＋", run: () => { widget.count += 1; api.save(); } }]
    : [],
  render(widget, api) {                          // 中身を作って返す
    return api.h("p", {}, `こんにちは、${widget.who || "世界"}！（${widget.count}）`);
  },
});
```

最後に `public/addons/index.js` に `import "./hello.js";` を足せば使えます。

### マニフェストの項目

| 項目 | 必須 | 意味 |
|---|---|---|
| `id` | ○ | 種類の名前。英小文字で始まり、英小文字・数字・ハイフンで 2〜31 文字。組み込みの種類（`links`・`note` など）とは別の名前にする。**一度使い始めたら変えない**（保存データとの対応が切れます） |
| `name` | ○ | カタログと編集画面に出す名前。文字列か `{ ja, en }`、または文字列を返す関数 |
| `render(widget, api)` | ○ | 中身を作って返す関数（後述） |
| `description` | | カタログで名前の下に出す短い説明 |
| `icon` | | カタログに出すアイコン（絵文字 1 文字など）。省略すると 🧩 |
| `category` | | カタログの分類：`basic`（基本）/ `team`（チーム）/ `time`（時間・予定）/ `work`（仕事・開発）/ `media`（情報・メディア）/ `life`（暮らし・習慣）。省略すると「アドオン」 |
| `defaultConfig` | | 新しく作るときの値（`configSchema` の `default` の後に上書き。複製して使うので、配列やオブジェクトも安全） |
| `configSchema` | | 編集画面の設定欄の一覧（下の「設定欄」）。値は読み込むたびに欄の種類に合わせてそろえます |
| `settingsComponent(widget, api)` | | 設定欄を自分で作るとき。`{ element, read(), validate?() }` を返す（後述）。`configSchema` と一緒に使えます |
| `defaultSize` | | 新しく作るときの `{ size, rows }`（`size` は `s` / `m` / `l` / `xl`（全幅）、`rows` は 1〜4） |
| `supportedSizes` | | 選べる `{ sizes, rows }`。これ以外の大きさは、いちばん近い選べる大きさに直します |
| `actions(widget, api)` | | 見出しの右に出すボタンの一覧 `{ label, icon, run(button) }`。編集モードでなくても出ます |
| `refresh(widget, api)` | | ⋯ →「再読み込み」で呼ばれる。省略すると中身を描き直すだけ |
| `searchText(widget)` | | すべてを探す（Ctrl / ⌘ + K）で探す文字 |
| `needs` | | 使う前に必要なもの（`google` / `token`）。カタログに注記を出します |
| `init(widget)` | | 新しく追加したとき、`defaultConfig` では足りない初期値を入れる |
| `normalize(widget)` | | 保存データを読み込むたびに呼ばれる。設定欄以外の値の補正に使う |
| `css` | | このウィジェット用の CSS（文字列）。そのまま読み込まれる |

1 段（タイル 1 つ分）の高さは約 150px で、見出しを除くと中身に使えるのは約 85px です（コンパクト表示ではもう少し狭くなります）。

### 設定画面を自分で作る（settingsComponent）

`configSchema` の欄では足りないとき（例：項目を並べ替える一覧）は、`settingsComponent` で設定画面の一部を自分で作れます。
編集画面の共通の項目の下に、返した `element` が入ります。

```js
settingsComponent(widget, api) {
  const input = api.h("input", { class: "input", value: widget.words?.join(", ") || "" });
  return {
    element: api.h("label", { class: "field" }, api.h("span", { class: "field__label" }, "単語（カンマ区切り）"), input),
    validate: () => (input.value.trim() ? null : "単語を 1 つ以上入れてください"),   // 問題があれば文を返す
    read: () => ({ words: input.value.split(",").map((w) => w.trim()).filter(Boolean) }),  // 保存する値
  };
},
```

`widget` は編集中の下書き（複製）なので、直接書き換えても保存されません。保存する値は `read()` で返します。

### 以前の書き方（registerWidget）

personal-dashboard のころの `registerWidget({ type, name, fields, defaultRows, minSize, fixedRows, render, ... })` も、そのまま使えます。
中でマニフェストに直して `registerWidgetPlugin()` に渡しています（`type` → `id`、`fields` → `configSchema`、`minSize` / `fixedRows` → `supportedSizes`）。
見本の `public/addons/countdown.js` はこの書き方です。

### 設定欄（configSchema）

`configSchema`（以前の書き方では `fields`）に書いた欄が、そのウィジェットの編集画面に出ます。入力した値は `widget.名前` に保存されます。

```js
configSchema: [
  { name: "date",  label: "日付", type: "date" },
  { name: "count", label: "表示する件数", type: "number", min: 1, max: 20, default: 5 },
  { name: "mode",  label: "表示の形", type: "select", default: "list",
    options: [{ value: "list", label: "一覧" }, { value: "grid", label: "タイル" }] },
  { name: "big",   label: "文字を大きくする", type: "checkbox" },
  { name: "note",  label: "メモ", type: "textarea", hint: "Markdown は使えません" },
],
```

| 項目 | 意味 |
|---|---|
| `name` | 保存するときの名前（英字で始まる英数字）。`widget.date` のように読める。`id`・`type`・`title`・`size`・`rows`・`accent`・`icon`・`description`・`locked` は使わない |
| `label` | 欄の見出し（文字列・`{ ja, en }`・関数） |
| `required` | `true` なら空では保存できない（見出しに「必須」と出る） |
| `type` | `text`（省略時）/ `textarea` / `number` / `url` / `date` / `time` / `color` / `select` / `checkbox` |
| `default` | 新しく追加したときの値 |
| `placeholder` | 空のときに薄く出す例 |
| `hint` | 欄の下に出す説明 |
| `min` / `max` / `step` | `number` の範囲（範囲外は保存できず、読み込むときも範囲内に直す） |
| `options` | `select` の選択肢。`{ value, label }` か、文字列の配列 |
| `rows` | `textarea` の行数 |

値は欄の種類に合わせて自動でそろえます（`number` は数、`checkbox` は `true` / `false`、`select` は選択肢のどれか、それ以外は文字列）。
入力欄で Enter を押すと保存されます（`textarea` では改行）。

### 中身を作る（render）

`render(widget, api)` は、ウィジェットの本文に入れる **要素を 1 つ返す**関数です（何も出さないなら `null`）。
値が変わるたびに呼び直されるので、そのときの `widget` の値から毎回作り直してください。

要素は `api.h(タグ名, 属性, ...中身)` で作ります。

```js
api.h("a", { class: "link", href: url, target: "_blank", rel: "noopener noreferrer" }, "表示する文字")
api.h("button", { type: "button", onclick: () => { /* 押したとき */ } }, "ボタン")
api.h("div", { class: "box", dataset: { id: "x" }, style: { color: "red" } }, 子要素1, 子要素2)
```

文字列の中身は**文字として**入るので、`<script>` などを書かれても実行されません。
外から来た文字列を `innerHTML` に入れるのはやめてください。

`render` の中でエラーが起きても、そのウィジェットにエラーの内容が出るだけで、ほかのウィジェットはそのまま動きます。

### api で使えるもの

| 名前 | 内容 |
|---|---|
| `h(タグ, 属性, ...中身)` | 要素を作る |
| `save()` | `widget` の値を変えたあとに呼ぶ。描き直して、少し後に保存する |
| `saveQuietly()` | 描き直さずに保存だけする（入力中の欄を描き直したくないとき） |
| `refresh()` | このウィジェットの中身だけを描き直す（保存はしない） |
| `every(ミリ秒, 関数)` | 一定時間ごとに関数を呼ぶ（時計のように表示を更新したいとき）。描き直されたりウィジェットが消えたりすると自動で止まる |
| `remote({ load, view, cacheKey, refreshMs })` | 外から読み込んで表示する（後述） |
| `openUrl(url)` | ⚙ の「リンクを新しいタブで開く」に合わせて URL を開く。危ない URL は開かない |
| `safeUrl(url)` | `http:` / `https:` などの安全な URL ならそのまま、`javascript:` などなら `null` を返す |
| `toast("メッセージ")` | 画面の下に短いお知らせを出す |
| `uid()` | 新しい id を作る（ウィジェットの中にリストを持つときなど） |
| `$(セレクター, 親)` / `$$(セレクター, 親)` | 要素を 1 つ / すべて探す |
| `settings` | 設定（カラーセット・密度・リンクを新しいタブで開くか など）。読むだけにする |
| `language` / `locale` | 今の言語（`"ja"` / `"en"` …）と、日付・時刻の表示に使うロケール（`"ja-JP"` / `"en-US"` …） |
| `t(キー, 値)` / `localized(値)` | 本体の文言を取り出す / `{ ja, en }` から今の言語のものを選ぶ（下の「言語に対応する」） |
| `editing` | 編集モード中なら `true` |

**値を変えて保存する例**（押すたびに数が増えるボタン）：

```js
render(widget, api) {
  return api.h("button", {
    type: "button",
    class: "button",
    onclick: () => { widget.count = (widget.count || 0) + 1; api.save(); },
  }, `押した回数：${widget.count || 0}`);
},
```

**表示を 1 秒ごとに変える例**（経過時間）：

```js
render(widget, api) {
  const span = api.h("span", {}, "");
  const start = Date.now();
  const update = () => { span.textContent = `${Math.floor((Date.now() - start) / 1000)} 秒`; };
  update();
  api.every(1000, update);
  return span;
},
```

- このほか、チーム向けに次のものも使えます。

| 名前 | 内容 |
|---|---|
| `canEdit` | このウィジェットを変えてよいか（閲覧のみの人や、管理者が固定したウィジェットでは `false`）。編集用のボタンは、これが `true` のときだけ出してください |
| `user` | 見ている人 `{ email, name, isAdmin }` |
| `markdown(text)` | Markdown を、安全にした HTML の要素にする |
| `editForm({ title, fields, values, deletable })` | 設定欄と同じ形の入力画面を開く。結果は `{ action: "save", values }` / `{ action: "delete" }` / `null`（やめた） |
| `undo(message, run)` | 消したことを知らせ、「元に戻す」が押されたら `run()` を呼ぶ |
| `formatDate("2026-04-01")` / `relativeTime(ms)` | 日付・経過時間を、今の言語で短く書く |

### 外から読み込んで表示する（remote）

天気や GitHub のウィジェットと同じく、読み込み中の表示・エラー表示・↻ ボタン・一定時間ごとの読み込み直しが付きます。

```js
render(widget, api) {
  return api.remote({
    cacheKey: widget.city,                 // これが変わったら読み込み直す
    refreshMs: 30 * 60 * 1000,             // 読み込み直す間隔（最短 1 分）
    load: async () => {                    // データを読み込んで返す（Promise）
      const res = await fetch(`https://example.com/api?city=${encodeURIComponent(widget.city)}`);
      if (!res.ok) throw new Error("読み込めませんでした");
      return res.json();
    },
    view: (data) => api.h("p", {}, data.text), // 読み込んだデータを表示する
  });
},
```

- ブラウザから直接呼ぶので、そのサービスが **CORS** に対応している（ブラウザからの呼び出しを許している）必要があります。
- `load` でエラーを投げると、そのメッセージがウィジェットに表示されます。
- 読み込んだデータは表示に使うだけで、保存データには入りません。

### 見た目（css）

ウィジェットの外枠には `widget--種類名` のクラスが付きます（例：`.widget--countdown`）。
`css` に書いた CSS は、カラーセットや `custom.css` で上書きできる順番（`components` レイヤー）で読み込まれます。
色や余白は、カラーセットやライト・ダークに合わせて変わるよう CSS 変数（[DESIGN.md](DESIGN.md) の「主な CSS 変数」）を使ってください。

```js
css: `
  .countdown__days { font-size: var(--font-size-clock); color: var(--widget-accent); }
  .countdown__label { color: var(--color-text-muted); font-size: var(--font-size-sm); }
`,
```

本体と同じ部品のクラスも使えます：`button`・`button--primary`・`button--small`・`input`・`widget__empty`（「まだ設定されていません」などの説明文）。

### 言語に対応する

画面は日本語と英語に対応しています（⚙ の「言語」）。アドオンも、名前や設定欄を言語ごとに書けます。
文字列を書くところに `{ ja: "…", en: "…" }` を渡すと、今の言語のものが表示されます（ない言語は英語、英語もなければ日本語）。

```js
registerWidgetPlugin({
  id: "countdown",
  name: { ja: "カウントダウン", en: "Countdown" },
  configSchema: [
    { name: "date", label: { ja: "日付", en: "Date" }, type: "date" },
    { name: "label", label: { ja: "何の日か", en: "What day" }, placeholder: { ja: "年末", en: "New Year" } },
  ],
  render(widget, { h, language, localized }) {
    const days = 10;
    return h("p", {}, localized({ ja: `あと ${days} 日`, en: `${days} days to go` }));
  },
});
```

- 言語ごとに書けるのは `name`・`description`、設定欄の `label`・`placeholder`・`hint`、`select` の選択肢の `label`、`actions` の `label` です。
  言語を切り替えたときに追従させたいときは、`() => t("…")` のように関数で渡すこともできます。
- `render` の中の文は、`api.language`（`"ja"` / `"en"`）で分けるか、`api.localized({ ja, en })` を使います。
- 日付や時刻は `date.toLocaleDateString(api.locale)` のように、`api.locale` を渡すと言語に合います。
- 言語を変えると、ウィジェットは描き直されます。

---

## リンクのパーツを作る

リンク集の中に並べる **パーツ** は、`registerLinkPart()` で登録します。標準のパーツ（`public/js/plugins/standard-parts.js`）も同じ書き方です。

```js
import { registerLinkPart } from "../js/addon-api.js";

registerLinkPart({
  id: "phone",                                    // 保存データの "part"（link 以外）
  name: { ja: "電話番号", en: "Phone" },
  description: { ja: "押すと電話をかける", en: "Tap to call" },
  icon: "📞",
  fullRow: false,                                 // true ならタイル表示でも 1 行を使う
  configSchema: [
    { name: "label", type: "text", label: "表示名" },
    { name: "number", type: "text", label: "電話番号", required: true },
  ],
  isValid: (part) => /^[0-9+\-() ]+$/.test(part.number),   // false なら読み込むときに捨てる
  title: (part) => part.label || part.number,               // すべてを探すに出す名前
  searchText: (part) => `${part.label} ${part.number}`,     // 絞り込み・すべてを探すで探す文字
  render: (part, ctx) => ctx.h("a", { class: "link", href: `tel:${part.number}` }, `📞 ${part.label || part.number}`),
});
```

- 保存データは、リンク集の `items` に `{ "id": "…", "part": "phone", "label": "…", "number": "…" }` の形で入ります（`part` のないものはふつうのリンク）。
- パーツを外して読み込めなくなっても、データは消さずに残します（「このパーツは読み込まれていません」と出ます）。
- `ctx` には `h`・`t`・`safeUrl`・`hostname`・`openUrl(url)`・`copyText(text)`・`toast(message)`・`save()`・`saveQuietly()`・`edit()`・`editing`・`canEdit`・`widget` が入っています。

---

## 保存されるデータ

アドオンのウィジェットも、ほかのウィジェットと同じ形の JSON で保存されます。

```json
{
  "id": "a1b2c3d4",
  "type": "countdown",
  "title": "締め切りまで",
  "size": "s",
  "rows": 1,
  "date": "2026-12-31",
  "label": "年末"
}
```

- `id`・`type`・`title`・`size`・`rows`・`accent` は本体が扱います。それ以外は、設定欄の値や、`render` の中で `widget` に足した値です。
- ダッシュボード全体で **500KB まで**（Firestore のルール）なので、大きなデータや画像そのものは入れないでください。
- **パスワードや API キーなどの秘密は入れないでください。** リポジトリを Public にしている場合、アドオンのファイルも誰でも見られるので、ファイルにも書かないでください。
- アドオンを `index.js` から外しても、そのウィジェットのデータは消えません。
  画面には「アドオンが見つかりません」と出て、大きさの変更や削除はできます。アドオンを戻すと元どおり表示されます。

---

## 試すときのポイント

- ブラウザの開発者ツールの Console に、赤いエラーが出ていないか見てください。
  アドオンのファイルが読み込めないとき（ファイル名の間違い・文法の誤りなど）は、画面の上にお知らせが出ます。
- ⚙ のカラーセット（スレートなどのダーク）や「コンパクト」、スマートフォンの幅でも崩れないか見ておくと安心です。
- ブラウザがファイルを覚えていて、書き換えが反映されないことがあります。そのときは強制再読み込み（Windows は Ctrl＋Shift＋R、Mac は Command＋Shift＋R）をしてください。

みんなに使ってもらえそうなアドオンができたら、本家の [Issues](https://github.com/kwaka1208/personal-dashboard/issues) で教えてください。

---

## 参考：本体のウィジェットの仕組み

組み込みのウィジェットは `public/js/app.js` にあります。アドオンもこれと同じ流れに乗っています。

```
保存データ（JSON）
  │  読み込み：normalize() → normalizeWidget()   … 足りない値を補い、おかしな値を直す
  ▼
state（画面の状態。1 つの JSON）
  │  描画：render() → renderWidget()（共通の枠）→ renderWidgetBody()   … レジストリにあるプラグインの render を呼ぶ
  ▼
画面
  │  操作：state を書き換えて commit()
  ▼
保存：scheduleSave() → 0.8 秒後に storage.save()   … Firestore（とブラウザの控え）へ
```

| ファイル | 役割 |
|---|---|
| `public/js/app.js` | 画面のほとんど。組み込みのウィジェット（`BUILTIN_WIDGETS` もプラグインとして登録）、共通の枠、設定画面 |
| `public/js/widgets/registry.js` | ウィジェットのレジストリ（マニフェストの検査・大きさ・設定欄の値・カタログ） |
| `public/js/widgets/link-parts.js` | リンク集のパーツのレジストリ |
| `public/js/plugins/` | 標準プラグイン（お知らせ・ステータス一覧・カレンダー・標準のリンクパーツ） |
| `public/js/addon-api.js` | アドオンの窓口（`registerWidgetPlugin()`・`registerLinkPart()`・以前の `registerWidget()`） |
| `public/addons/index.js` | 使うアドオンの一覧（本家では空） |
| `public/index.html` | 編集画面。アドオンの設定欄は `#addon-fields` に自動で入る |
| `public/css/components.css` | 組み込みのウィジェットの見た目 |
