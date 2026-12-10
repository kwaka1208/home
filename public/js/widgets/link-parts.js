// @ts-check
/**
 * widgets/link-parts.js — 「リンク集」ウィジェットの中に並べる部品（リンクパーツ）の仕組み
 *
 * リンク集（type: "links"）の items には、リンク 1 つずつのほかに、見出し・区切り線・カード・
 * 入力欄つきリンク・荷物の追跡（ヤマト運輸）などの「パーツ」を混ぜて並べられる。
 *
 *   { "id": "…", "url": "https://…", "title": "…" }               ← part を省略：アイコン付きクイックリンク
 *   { "id": "…", "part": "heading", "text": "社内システム" }      ← 見出し
 *   { "id": "…", "part": "yamato", "recent": [] }                  ← 荷物の追跡（ヤマト運輸）
 *
 * パーツもウィジェットと同じく、マニフェストを registerLinkPart() で登録するだけで増やせる（WIDGET.md）。
 * 画面に関わらない関数だけを置いているので、tests/ から直接テストできる。
 */
import { FIELD_TYPES, fieldValue } from "./registry.js";
import { normalizeRecent } from "../yamato.js";

/** part を省略したリンク（これまでのリンク集のリンク）の種類名 */
export const LINK_PART = "link";

const ID_PATTERN = /^[a-z][a-z0-9-]{1,30}$/;

/**
 * パーツのマニフェスト。
 * @typedef {object} LinkPart
 * @property {string} id                       種類（保存データの "part"）
 * @property {import("./registry.js").Text} name
 * @property {import("./registry.js").Text} [description]
 * @property {string} [icon]
 * @property {import("./registry.js").FieldSchema[]} [configSchema]  編集画面の設定欄
 * @property {Record<string, unknown>} [defaultConfig]
 * @property {(part: any, ctx: any) => Node | null} render   パーツの中身（li の中に入る）
 * @property {(part: any) => string | null} [url]           開く URL があれば（絞り込み・すべてを探すで使う）
 * @property {(part: any) => string} [title]                すべてを探すで出す名前
 * @property {(part: any) => string} [searchText]           絞り込み・すべてを探すで探す文字
 * @property {(part: any) => boolean} [isValid]             読み込むときに残すか（false なら捨てる）
 * @property {(part: any) => void} [normalize]
 * @property {boolean} [fullRow]                            タイル表示でも 1 行をまるごと使う
 */

/** @type {Map<string, LinkPart>} */
const parts = new Map();

/**
 * パーツを登録する。
 * @param {LinkPart} manifest
 */
export function registerLinkPart(manifest) {
  const errors = [];
  if (!manifest || typeof manifest !== "object") throw new Error("registerLinkPart：マニフェストを渡してください");
  if (!ID_PATTERN.test(String(manifest.id))) errors.push(`id「${manifest.id}」は英小文字・数字・ハイフンで 2〜31 文字にしてください`);
  if (manifest.id === LINK_PART) errors.push(`id「${LINK_PART}」は組み込みのリンクで使っています`);
  if (!manifest.name) errors.push("name を指定してください");
  if (typeof manifest.render !== "function") errors.push("render 関数を指定してください");
  for (const field of manifest.configSchema || []) {
    if (!field || !/^[A-Za-z][A-Za-z0-9_]*$/.test(String(field.name))) errors.push("configSchema の name は英字で始まる英数字にしてください");
    else if (["id", "part"].includes(field.name)) errors.push(`configSchema の name「${field.name}」は使えません`);
    if (field?.type && !FIELD_TYPES.includes(field.type)) errors.push(`configSchema の type「${field.type}」は使えません`);
  }
  if (parts.has(manifest.id)) errors.push(`「${manifest.id}」はすでに登録されています`);
  if (errors.length) throw new Error(`registerLinkPart（${manifest.id}）：${errors.join(" / ")}`);
  const part = Object.freeze({ ...manifest, configSchema: [...(manifest.configSchema || [])] });
  parts.set(part.id, part);
  return part;
}

/** @param {string} id */
export function getLinkPart(id) {
  return parts.get(id) || null;
}

/** 登録した順に、すべてのパーツ */
export function listLinkParts() {
  return [...parts.values()];
}

/** テスト用 */
export function clearLinkParts() {
  parts.clear();
}

/**
 * items の要素の種類（part を省略したものはリンク）。
 * @param {any} item
 */
export function partTypeOf(item) {
  return item && typeof item.part === "string" && item.part ? item.part : LINK_PART;
}

/**
 * 新しいパーツの初期値。
 * @param {LinkPart} part
 * @param {string} id
 */
export function createPart(part, id) {
  /** @type {Record<string, unknown>} */
  const config = { id, part: part.id };
  for (const field of part.configSchema || []) config[field.name] = fieldValue(field, field.default);
  return { ...config, ...JSON.parse(JSON.stringify(part.defaultConfig || {})) };
}

/**
 * items を読み込むときにそろえる。リンクは URL が正しいものだけ、パーツは設定欄の値をそろえる。
 * 知らない種類のパーツ（パーツを外したなど）は、データを消さずにそのまま残す。
 * @param {unknown} items
 * @param {{ safeUrl: (value: unknown) => string | null, uid: () => string }} helpers
 */
export function normalizeItems(items, { safeUrl, uid }) {
  /** @type {any[]} */
  const out = [];
  for (const item of Array.isArray(items) ? items : []) {
    if (!item || typeof item !== "object") continue;
    const type = partTypeOf(item);
    const id = item.id ? String(item.id) : uid();
    if (type === LINK_PART) {
      if (!safeUrl(item.url)) continue;
      const { part, ...rest } = item; // part: "link" と書いてあっても、省略した形にそろえる
      out.push({ ...rest, id });
      continue;
    }
    const part = getLinkPart(type);
    const next = { ...item, id, part: type };
    if (part) {
      for (const field of part.configSchema || []) {
        next[field.name] = fieldValue(field, next[field.name] === undefined ? field.default : next[field.name]);
      }
      part.normalize?.(next);
      if (part.isValid && !part.isValid(next)) continue;
    }
    out.push(next);
  }
  return out;
}

/**
 * 絞り込み・すべてを探すで使う文字（小文字）。
 * @param {any} item
 */
export function itemSearchText(item) {
  const type = partTypeOf(item);
  if (type === LINK_PART) return `${item.title || ""} ${item.url || ""} ${item.description || ""}`.toLowerCase();
  const part = getLinkPart(type);
  return String(part?.searchText?.(item) ?? "").toLowerCase();
}

/**
 * 開く URL（リンクと、URL を持つパーツ）。
 * @param {any} item
 * @param {(value: unknown) => string | null} safeUrl
 */
export function itemUrl(item, safeUrl) {
  const type = partTypeOf(item);
  if (type === LINK_PART) return safeUrl(item.url);
  const part = getLinkPart(type);
  return part?.url ? safeUrl(part.url(item)) : null;
}

/**
 * 古い「荷物の追跡（ヤマト運輸）」ウィジェット（type: "yamato"）を、
 * 「荷物の追跡」パーツを 1 つ入れた「リンク集」ウィジェットに置き換える。
 * 幅・高さ・色・見出し・最近調べた番号は引き継ぐ。
 * @param {any} widget
 * @param {{ title?: string }} [options]  見出しがないときに付ける名前
 */
export function migrateYamatoWidget(widget, { title = "" } = {}) {
  if (!widget || widget.type !== "yamato") return widget;
  const { recent, type, ...rest } = widget;
  return {
    ...rest,
    type: "links",
    title: typeof widget.title === "string" && widget.title.trim() ? widget.title : title,
    view: "list",
    items: [{ id: `${widget.id || "yamato"}-tracking`, part: "yamato", recent: normalizeRecent(recent) }],
  };
}
