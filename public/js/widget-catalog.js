/**
 * widget-catalog.js — 「ウィジェットを追加」で選ぶ種類の分類と、見本のアイコン
 *
 * 種類が増えても選びやすいよう、分類ごとに並べる（追加の画面と、編集画面の「種類」のどちらも）。
 * 名前と説明の文言は locales/*.js の widget.<種類>・picker.desc.<種類>・category.<分類> にある。
 * アドオンは registerWidget() に category（下の id）を渡すとその分類に、渡さなければ「アドオン」に並ぶ。
 * 画面に関わらないので、tests/ から直接テストできる。
 */

export const WIDGET_CATEGORIES = [
  { id: "basic", types: ["links", "note", "todo", "search"] },
  { id: "time", types: ["clock", "worldclock", "calendar", "timer"] },
  { id: "work", types: ["mail", "github", "claude"] },
  { id: "media", types: ["weather", "photo", "embed"] },
  { id: "life", types: ["habit", "yamato"] },
];

/** アドオンを入れる分類（category を指定しなかったもの） */
export const ADDON_CATEGORY = "addon";

/** 種類ごとのアイコン（絵文字） */
export const WIDGET_ICONS = {
  links: "🔗", note: "📝", todo: "✅", search: "🔍",
  clock: "🕐", worldclock: "🌐", calendar: "📅", timer: "⏱️",
  mail: "✉️", github: "🐙", claude: "✳️",
  weather: "⛅", photo: "🖼️", embed: "▶️",
  habit: "📈", yamato: "📦",
};

/** 使うのに準備が要るもの（文言のキー：picker.needs.<値>） */
export const WIDGET_NEEDS = {
  calendar: "google",
  mail: "google",
  github: "token",
};

/**
 * 分類ごとの種類の一覧を作る。
 * @param {Array<{ type: string, category?: string }>} addonDefs  登録されたアドオン
 * @returns {Array<{ id: string, types: string[] }>} 種類が 1 つもない分類は入れない
 */
export function catalogWithAddons(addonDefs = []) {
  const groups = WIDGET_CATEGORIES.map((c) => ({ id: c.id, types: [...c.types] }));
  const extra = { id: ADDON_CATEGORY, types: [] };
  for (const def of addonDefs) {
    const target = groups.find((g) => g.id === def.category) || extra;
    target.types.push(def.type);
  }
  return [...groups, extra].filter((g) => g.types.length);
}

/**
 * 検索の文字で種類を絞り込む（名前・説明・種類の名前のどれかに含まれるもの）。
 * @param {string[]} types
 * @param {string} query
 * @param {(type: string) => string} textOf  種類ごとの検索対象の文字（名前と説明など）
 */
export function filterTypes(types, query, textOf) {
  const words = String(query || "").toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return types;
  return types.filter((type) => {
    const text = `${type} ${textOf(type)}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}
