// @ts-check
/**
 * widgets/registry.js — ウィジェットのプラグインを登録・一覧・取得する仕組み（Widget Plugin Registry）
 *
 * 組み込みのウィジェットも、public/js/plugins/ の標準プラグインも、public/addons/ のアドオンも、
 * すべてここに「マニフェスト」を登録します。画面（app.js）は種類ごとの処理を直接知らず、
 * ここから取り出したマニフェストの render / settingsComponent などを呼ぶだけです。
 * 新しいウィジェットは、コアのコードを変えずにマニフェストを 1 つ登録するだけで追加できます（WIDGET.md）。
 *
 * 画面に関わらない関数だけを置いているので、tests/ から直接テストできます。
 */

/** ウィジェットの幅。xl は「全幅」（その画面の列をすべて使う） */
export const SIZES = /** @type {const} */ (["s", "m", "l", "xl"]);
/** ウィジェットの高さ（段数） */
export const ROWS = /** @type {const} */ ([1, 2, 3, 4]);
/** 設定欄（configSchema）で使える欄の種類 */
export const FIELD_TYPES = ["text", "textarea", "number", "url", "email", "date", "time", "color", "select", "checkbox"];

const ID_PATTERN = /^[a-z][a-z0-9-]{1,30}$/;
const FIELD_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9_]*$/;

/**
 * 言語ごとの文字。文字列 / { ja: "…", en: "…" } / 今の言語の文字を返す関数 のどれか。
 * @typedef {string | Record<string, string> | (() => string)} Text
 */

/**
 * 設定欄 1 つ（configSchema の要素）。
 * @typedef {object} FieldSchema
 * @property {string} name                       保存するときのキー
 * @property {string} [type]                     FIELD_TYPES のどれか（省略時 text）
 * @property {Text} [label]
 * @property {Text} [hint]
 * @property {Text} [placeholder]
 * @property {unknown} [default]
 * @property {number} [min]
 * @property {number} [max]
 * @property {number} [step]
 * @property {number} [rows]                     textarea の行数
 * @property {boolean} [required]
 * @property {Array<string | { value: string, label?: Text }>} [options]  select の選択肢
 */

/**
 * 設定画面（settingsComponent）が返すもの。element を編集ダイアログに差し込み、保存のときに read() の値を設定に書き込む。
 * @typedef {{ element: Node, read: () => Record<string, unknown>, validate?: () => string | null }} SettingsView
 */

/**
 * ウィジェットのプラグイン（マニフェスト）。
 * @typedef {object} WidgetPlugin
 * @property {string} id                         一意な識別子（保存データの "type"）。英小文字・数字・ハイフン 2〜31 文字
 * @property {Text} name                         一覧・追加カタログに出す名前
 * @property {Text} [description]                追加カタログに出す短い説明
 * @property {string} [icon]                     追加カタログに出すアイコン（絵文字 1 文字など）
 * @property {string} [category]                 追加カタログの分類（basic / time / work / team / media / life）
 * @property {string} [needs]                    使う前に必要なもの（google / token）。追加カタログに注記を出す
 * @property {Record<string, unknown>} [defaultConfig]  新しく作るときの設定の初期値
 * @property {FieldSchema[]} [configSchema]      設定欄。settingsComponent がなければ、これから編集画面を自動で作る
 * @property {(widget: any, api: any) => Node | null} render  ダッシュボードに表示する中身
 * @property {(widget: any, api: any) => SettingsView} [settingsComponent]  設定を編集する画面（自分で作るとき）
 * @property {{ size?: string, rows?: number }} [defaultSize]  新しく作るときの幅と高さ
 * @property {{ sizes?: string[], rows?: number[] }} [supportedSizes]  選べる幅と高さ（省略時はすべて）
 * @property {(widget: any) => void} [init]      新しく作るときに呼ぶ（defaultConfig で足りないとき）
 * @property {(widget: any) => void} [normalize] 読み込んだデータの補正（設定欄の値は自動で補正済み）
 * @property {(widget: any, api: any) => void} [refresh]  メニューの再読み込みで呼ぶ（省略時は中身を描き直すだけ）
 * @property {(widget: any) => string} [searchText]  すべてを探す（Ctrl / ⌘ + K）で探す文字
 * @property {(widget: any, api: any) => Array<{ label: Text, icon?: string, run: (button: HTMLElement) => void }>} [actions]
 *   見出しの右に出すボタン（リンク集の「＋」など）。編集モードでなくても出る
 * @property {string} [css]                      このウィジェット用の CSS
 * @property {"builtin" | "plugin" | "addon"} [source]  どこで登録したか（自動で入る）
 */

/** @type {Map<string, WidgetPlugin>} */
const plugins = new Map();
/** @type {Set<(plugin: WidgetPlugin) => void>} */
const listeners = new Set();

/**
 * マニフェストを確かめて、問題があれば理由の一覧を返す（なければ空）。
 * @param {any} manifest
 * @returns {string[]}
 */
export function validateManifest(manifest) {
  const errors = [];
  if (!manifest || typeof manifest !== "object") return ["マニフェスト（オブジェクト）を渡してください"];
  const id = String(manifest.id ?? "");
  if (!ID_PATTERN.test(id)) errors.push(`id「${id}」は英小文字で始まる英小文字・数字・ハイフンで 2〜31 文字にしてください`);
  if (!isText(manifest.name)) errors.push("name を指定してください（文字列か { ja: \"…\", en: \"…\" }）");
  if (typeof manifest.render !== "function") errors.push("render 関数を指定してください");
  if (manifest.settingsComponent != null && typeof manifest.settingsComponent !== "function") {
    errors.push("settingsComponent は関数にしてください");
  }
  if (manifest.defaultConfig != null && (typeof manifest.defaultConfig !== "object" || Array.isArray(manifest.defaultConfig))) {
    errors.push("defaultConfig はオブジェクトにしてください");
  }
  const schema = manifest.configSchema ?? [];
  if (!Array.isArray(schema)) errors.push("configSchema は配列にしてください");
  else {
    const names = new Set();
    for (const field of schema) {
      if (!field || !FIELD_NAME_PATTERN.test(String(field.name))) {
        errors.push("configSchema の name は英字で始まる英数字にしてください");
        continue;
      }
      if (names.has(field.name)) errors.push(`configSchema の name「${field.name}」が重なっています`);
      names.add(field.name);
      if (field.type && !FIELD_TYPES.includes(field.type)) {
        errors.push(`configSchema の type「${field.type}」は使えません（${FIELD_TYPES.join(" / ")}）`);
      }
    }
  }
  const sizes = manifest.supportedSizes?.sizes;
  if (sizes != null && (!Array.isArray(sizes) || !sizes.length || sizes.some((s) => !SIZES.includes(s)))) {
    errors.push(`supportedSizes.sizes は ${SIZES.join(" / ")} の中から選んでください`);
  }
  const rows = manifest.supportedSizes?.rows;
  if (rows != null && (!Array.isArray(rows) || !rows.length || rows.some((r) => !ROWS.includes(r)))) {
    errors.push(`supportedSizes.rows は ${ROWS.join(" / ")} の中から選んでください`);
  }
  if (manifest.defaultSize?.size != null && !SIZES.includes(manifest.defaultSize.size)) errors.push("defaultSize.size が正しくありません");
  if (manifest.defaultSize?.rows != null && !ROWS.includes(manifest.defaultSize.rows)) errors.push("defaultSize.rows が正しくありません");
  return errors;
}

/** @param {unknown} value */
function isText(value) {
  if (typeof value === "function") return true;
  if (typeof value === "string") return Boolean(value.trim());
  return Boolean(value && typeof value === "object"
    && Object.values(value).some((v) => typeof v === "string" && v.trim()));
}

/**
 * ウィジェットのプラグインを登録する。
 * @param {WidgetPlugin} manifest
 * @param {{ source?: "builtin" | "plugin" | "addon" }} [options]
 * @returns {WidgetPlugin}
 */
export function registerWidgetPlugin(manifest, { source = "plugin" } = {}) {
  const errors = validateManifest(manifest);
  if (errors.length) throw new Error(`registerWidgetPlugin（${manifest?.id ?? "?"}）：${errors.join(" / ")}`);
  if (plugins.has(manifest.id)) throw new Error(`registerWidgetPlugin：「${manifest.id}」はすでに登録されています`);
  /** @type {WidgetPlugin} */
  const plugin = Object.freeze({ ...manifest, configSchema: [...(manifest.configSchema || [])], source });
  plugins.set(plugin.id, plugin);
  for (const listener of listeners) listener(plugin);
  return plugin;
}

/** @param {string} id */
export function getWidgetPlugin(id) {
  return plugins.get(id) || null;
}

/** @param {string} id */
export function hasWidgetPlugin(id) {
  return plugins.has(id);
}

/** 登録した順に、すべてのプラグインを返す */
export function listWidgetPlugins() {
  return [...plugins.values()];
}

/**
 * 登録されたときに知らせてもらう（あとから読み込んだアドオンを、編集画面などに反映するため）。
 * @param {(plugin: WidgetPlugin) => void} listener
 */
export function onWidgetPluginRegistered(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** テスト用：登録をすべて消す */
export function clearWidgetPlugins() {
  plugins.clear();
}

/* ------------------------------------------------------------------ */
/* 大きさ                                                              */
/* ------------------------------------------------------------------ */

/**
 * 選べる幅と高さ。
 * @param {WidgetPlugin | null} plugin
 * @returns {{ sizes: string[], rows: number[] }}
 */
export function supportedSizesOf(plugin) {
  return {
    sizes: plugin?.supportedSizes?.sizes?.length ? [...plugin.supportedSizes.sizes] : [...SIZES],
    rows: plugin?.supportedSizes?.rows?.length ? [...plugin.supportedSizes.rows] : [...ROWS],
  };
}

/**
 * 新しく作るときの幅と高さ（選べる中で）。
 * @param {WidgetPlugin | null} plugin
 */
export function defaultSizeOf(plugin) {
  const { sizes, rows } = supportedSizesOf(plugin);
  const size = plugin?.defaultSize?.size && sizes.includes(plugin.defaultSize.size) ? plugin.defaultSize.size
    : sizes.includes("m") ? "m" : sizes[0];
  const row = plugin?.defaultSize?.rows && rows.includes(plugin.defaultSize.rows) ? plugin.defaultSize.rows
    : rows.includes(2) ? 2 : rows[0];
  return { size, rows: row };
}

/**
 * 幅を選べるものにそろえる（選べないときは、いちばん近い選べる幅）。
 * @param {unknown} size
 * @param {WidgetPlugin | null} plugin
 */
export function clampSize(size, plugin) {
  const { sizes } = supportedSizesOf(plugin);
  const want = SIZES.indexOf(/** @type {any} */ (size));
  if (want < 0) return defaultSizeOf(plugin).size;
  if (sizes.includes(/** @type {string} */ (size))) return /** @type {string} */ (size);
  return sizes.reduce((best, s) => (Math.abs(SIZES.indexOf(/** @type {any} */ (s)) - want)
    < Math.abs(SIZES.indexOf(/** @type {any} */ (best)) - want) ? s : best), sizes[0]);
}

/**
 * 高さを選べるものにそろえる。
 * @param {unknown} value
 * @param {WidgetPlugin | null} plugin
 */
export function clampRows(value, plugin) {
  const { rows } = supportedSizesOf(plugin);
  const n = Number(value);
  if (!ROWS.includes(/** @type {any} */ (n))) return defaultSizeOf(plugin).rows;
  if (rows.includes(n)) return n;
  return rows.reduce((best, r) => (Math.abs(r - n) < Math.abs(best - n) ? r : best), rows[0]);
}

/* ------------------------------------------------------------------ */
/* 設定欄の値                                                          */
/* ------------------------------------------------------------------ */

/**
 * 設定欄の値を、欄の種類に合わせてそろえる。
 * @param {FieldSchema} field
 * @param {unknown} value
 * @returns {unknown}
 */
export function fieldValue(field, value) {
  switch (field.type) {
    case "checkbox":
      return value === undefined ? Boolean(field.default) : Boolean(value);
    case "number": {
      const fallback = typeof field.default === "number" ? field.default : null;
      if (value === "" || value == null) return fallback;
      let n = Number(value);
      if (!Number.isFinite(n)) return fallback;
      if (typeof field.min === "number") n = Math.max(field.min, n);
      if (typeof field.max === "number") n = Math.min(field.max, n);
      return n;
    }
    case "select": {
      const values = (field.options || []).map((o) => String(typeof o === "object" ? o.value : o));
      const v = value == null ? "" : String(value);
      if (values.includes(v)) return v;
      return field.default != null && values.includes(String(field.default)) ? String(field.default) : values[0] ?? "";
    }
    default: {
      const v = typeof value === "string" ? value : value == null ? (typeof field.default === "string" ? field.default : "") : String(value);
      return field.type === "textarea" ? v : v.trim();
    }
  }
}

/**
 * 新しいウィジェットの設定の初期値（configSchema の default → defaultConfig の順に上書き）。
 * @param {WidgetPlugin} plugin
 * @returns {Record<string, unknown>}
 */
export function initialConfig(plugin) {
  /** @type {Record<string, unknown>} */
  const config = {};
  for (const field of plugin.configSchema || []) config[field.name] = fieldValue(field, field.default);
  return { ...config, ...structuredCloneSafe(plugin.defaultConfig || {}) };
}

/**
 * 読み込んだウィジェットの、設定欄の値をそろえる（ほかのキーはそのまま）。
 * @param {WidgetPlugin} plugin
 * @param {Record<string, unknown>} widget
 */
export function normalizeConfig(plugin, widget) {
  for (const field of plugin.configSchema || []) {
    widget[field.name] = fieldValue(field, widget[field.name] === undefined ? field.default : widget[field.name]);
  }
  return widget;
}

/** @param {Record<string, unknown>} value */
function structuredCloneSafe(value) {
  return JSON.parse(JSON.stringify(value));
}

/* ------------------------------------------------------------------ */
/* 追加カタログ                                                         */
/* ------------------------------------------------------------------ */

/** 追加カタログの分類の並び順。知らない分類やアドオンは最後の「その他」 */
export const CATEGORY_ORDER = ["basic", "team", "time", "work", "media", "life"];
export const OTHER_CATEGORY = "addon";

/**
 * プラグインを分類ごとにまとめる（並びは CATEGORY_ORDER、分類の中は登録順）。
 * @param {WidgetPlugin[]} list
 * @returns {Array<{ id: string, types: string[] }>}
 */
export function buildCatalog(list) {
  /** @type {Map<string, string[]>} */
  const groups = new Map([...CATEGORY_ORDER, OTHER_CATEGORY].map((id) => [id, []]));
  for (const plugin of list) {
    const category = plugin.category && CATEGORY_ORDER.includes(plugin.category) ? plugin.category : OTHER_CATEGORY;
    groups.get(category)?.push(plugin.id);
  }
  return [...groups].filter(([, types]) => types.length).map(([id, types]) => ({ id, types }));
}

/**
 * 名前・説明で絞り込む（大文字・小文字は区別しない。空白で区切った語はすべて含むもの）。
 * @param {string[]} types
 * @param {string} query
 * @param {(type: string) => string} textOf
 */
export function filterTypes(types, query, textOf) {
  const words = String(query || "").toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return types;
  return types.filter((type) => {
    const text = textOf(type).toLowerCase();
    return words.every((w) => text.includes(w));
  });
}
