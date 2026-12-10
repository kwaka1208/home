// @ts-check
/**
 * yamato.js — ヤマト運輸の送り状（伝票）番号から、荷物状況お問い合わせの URL を作る
 *
 * 「リンク集」ウィジェットの中に置く「荷物の追跡（ヤマト運輸）」パーツ（js/plugins/standard-parts.js）が使う。
 * 画面に関わらない関数だけを置いているので、tests/ から直接テストできる。
 */

export const YAMATO_URL = "https://jizen.kuronekoyamato.co.jp/jizen/servlet/crjz.b.NQ0010?id=";
/** 1 回に調べられる件数 */
export const YAMATO_MAX = 10;
/** 「最近調べた番号」に残す件数 */
export const YAMATO_RECENT = 10;

/**
 * 入力から送り状番号を取り出す（全角数字も半角にし、数字だけにする。10〜12 桁のもの）。
 * @param {string} text
 * @returns {{ valid: string[], invalid: string[] }}
 */
export function parseTrackingNumbers(text) {
  const numbers = String(text).split(/[\s,、，]+/)
    .map((part) => part.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[^0-9]/g, ""))
    .filter(Boolean);
  const valid = numbers.filter((n) => n.length >= 10 && n.length <= 12);
  const invalid = numbers.filter((n) => n.length < 10 || n.length > 12);
  return { valid: [...new Set(valid)].slice(0, YAMATO_MAX), invalid };
}

/**
 * 12 桁の番号は、最後の 1 桁が「前の 11 桁を 7 で割った余り」になっている（打ち間違いの目安）。
 * @param {string} n
 */
export function trackingCheckDigitOk(n) {
  if (n.length !== 12) return true;
  return Number(BigInt(n.slice(0, 11)) % 7n) === Number(n[11]);
}

/**
 * 1234-5678-9012 のように 4 桁ずつ区切る。
 * @param {string} n
 */
export function formatTrackingNumber(n) {
  return n.replace(/(\d{4})(?=\d)/g, "$1-");
}

/**
 * 送り状番号の追跡 URL。
 * @param {string} number
 */
export function yamatoUrl(number) {
  return YAMATO_URL + encodeURIComponent(number);
}

/**
 * 「最近調べた番号」をそろえる。
 * @param {unknown} recent
 * @returns {Array<{ number: string, at: number }>}
 */
export function normalizeRecent(recent) {
  return (Array.isArray(recent) ? recent : [])
    .filter((r) => r && /^\d{10,12}$/.test(String(r.number)))
    .map((r) => ({ number: String(r.number), at: Number(r.at) || 0 }))
    .slice(0, YAMATO_RECENT);
}

/**
 * 調べた番号を「最近調べた番号」の先頭に入れる（同じ番号は 1 つにまとめる）。
 * @param {Array<{ number: string, at: number }>} recent
 * @param {string[]} numbers
 * @param {number} [now]
 */
export function rememberNumbers(recent, numbers, now = Date.now()) {
  const rest = (recent || []).filter((r) => !numbers.includes(r.number));
  return [...numbers.map((number) => ({ number, at: now })), ...rest].slice(0, YAMATO_RECENT);
}
