// @ts-check
/**
 * config.js — テンプレートから作った人が自由に変えてよい設定
 */

/**
 * カラーセット（設定画面の「見た目」と、ヘッダーの 🎨 で選ぶ）。
 * id は css/themes.css の [data-preset="…"] と対応（"" は標準のデジタル庁ブルー）。
 * どれもデジタル庁デザインシステムのカラーパレットを元にし、文字と背景のコントラスト比は WCAG AA（4.5:1）以上。
 * swatch は選択肢の見本の色、dark: true は「ダークを基本にするセット」（ライト / ダークの「自動」でダークになる）。
 *
 * カラーセットを増やすには：
 *   1. css/themes.css に [data-preset="好きな名前"] { ... } を追加（色の変数を上書きするだけ）
 *   2. ここに { id, label, swatch } を追加し、locales/*.js に label の文言を足す
 */
export const COLOR_SETS = [
  { id: "", label: "colorSet.default", swatch: "#0017c1" },
  { id: "forest", label: "colorSet.forest", swatch: "#197a4b" },
  { id: "indigo", label: "colorSet.indigo", swatch: "#5c10be" },
  { id: "amber", label: "colorSet.amber", swatch: "#a33f00" },
  { id: "slate", label: "colorSet.slate", swatch: "#2b3a4f", dark: true },
];

/** 以前のテーマの名前（glass・brutal など）は、近いカラーセットに置き換える */
const LEGACY_PRESETS = {
  glass: "indigo", midnight: "slate", terminal: "slate", brutal: "", editorial: "", washi: "amber", mono: "slate", compact: "",
};

/** 保存されていたテーマの名前を、今のカラーセットの id にする */
export function migrateColorSet(id) {
  const value = typeof id === "string" ? id : "";
  if (COLOR_SETS.some((c) => c.id === value)) return value;
  return LEGACY_PRESETS[value] ?? "";
}

/** 初めて開いたとき（保存データがないとき）に読み込むレイアウト */
export const DEFAULT_DASHBOARD_URL = "default-dashboard.json";

/**
 * アイコン未設定のリンクに使うファビコン取得サービス（Chrome などが使っている Google のサービス）。
 * {url} は「ドメイン＋最初の階層」（例：https://docs.google.com/document/）に置き換わるので、
 * Google ドキュメント・スプレッドシートのように同じドメインでもページごとのアイコンが出る。
 * 文書の ID や検索条件など、それより後ろの部分は送らない。
 * ここで見つからなければ、サイト自身の /favicon.ico、それもなければ頭文字を表示する。
 */
export const FAVICON_URL =
  "https://t3.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&size=64&url={url}";

/** 編集してから保存するまでの待ち時間（ミリ秒） */
export const SAVE_DELAY_MS = 800;
