// @ts-check
/**
 * palette.js — すべてを探す（Ctrl / ⌘ + K）の検索
 *
 * リンク・Claude のセッション・メモ・ToDo・ウィジェット・タブ・操作をまとめて探す。
 * 画面に関わらない関数だけを置いているので、tests/ から直接テストできる。
 */

/** 種類ごとの並び順（同じくらい当てはまるときは、上のものを先に出す） */
export const KIND_ORDER = ["action", "tab", "link", "session", "widget", "note", "todo"];

/** 空白で区切った語に分ける（大文字・小文字は区別しない） */
function words(query) {
  return String(query || "").toLowerCase().split(/\s+/).filter(Boolean);
}

/**
 * 当てはまる候補を、当てはまり方のよい順に返す。
 * - すべての語が「名前・補足・本文」のどこかに含まれるものだけ
 * - 名前が語で始まる → 名前に含まれる → それ以外 の順。同じなら KIND_ORDER の順、元の順
 * - 何も入れていないときは、emptyKinds の種類だけを元の順で返す
 * @param {Array<{ kind: string, title: string, detail?: string, text?: string }>} entries
 * @param {string} query
 * @param {{ limit?: number, emptyKinds?: string[] }} [options]
 */
export function searchEntries(entries, query, { limit = 50, emptyKinds = ["action", "tab"] } = {}) {
  const list = words(query);
  if (!list.length) return entries.filter((e) => emptyKinds.includes(e.kind)).slice(0, limit);
  const first = list[0];
  const scored = [];
  entries.forEach((entry, index) => {
    const title = String(entry.title || "").toLowerCase();
    const all = `${title} ${String(entry.detail || "").toLowerCase()} ${String(entry.text || "").toLowerCase()}`;
    if (!list.every((w) => all.includes(w))) return;
    const score = title.startsWith(first) ? 0 : list.every((w) => title.includes(w)) ? 1 : 2;
    const kind = KIND_ORDER.indexOf(entry.kind);
    scored.push({ entry, score, kind: kind < 0 ? KIND_ORDER.length : kind, index });
  });
  scored.sort((a, b) => (a.score - b.score) || (a.kind - b.kind) || (a.index - b.index));
  return scored.slice(0, limit).map((s) => s.entry);
}

/**
 * 本文（メモなど）の中で語が出てくるあたりを、前後を少し付けて切り出す（候補の補足に出す）。
 * 見つからなければ先頭から。
 */
export function snippet(text, query, length = 60) {
  const source = String(text || "").replace(/\s+/g, " ").trim();
  const word = words(query)[0];
  const at = word ? source.toLowerCase().indexOf(word) : -1;
  if (at <= 0 || source.length <= length) return source.length > length ? `${source.slice(0, length)}…` : source;
  const start = Math.max(0, at - Math.floor(length / 3));
  const part = source.slice(start, start + length);
  return `${start > 0 ? "…" : ""}${part}${start + length < source.length ? "…" : ""}`;
}
