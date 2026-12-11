// @ts-check
/**
 * access.js — 階層型のアクセス権限（チーム全体 → タブごと）
 *
 * 第 1 階層（チーム全体）：だれがこのダッシュボードを使えるか
 *   - 管理者（admins）と、メンバーとして書いたアカウント（members）はいつも使える
 *   - 許可するドメイン（allowedDomains）を書くと、そのドメインのメールアドレスの人も使える
 *   - ドメインが空のときは、ドメインでは許可しない（管理者とメンバーに書いた人だけ）。
 *     Google のアカウントを持つ誰もが入れる状態にはしない（いちばん安全な初期値）
 *
 * 第 2 階層（タブごと）：そのタブを見られる人
 *   - タブの access.emails（アカウント）と access.groups（Google グループ）のどちらかに入っている人だけ
 *   - 何も書いていないタブは、第 1 階層で許可された全員が見られる
 *   - 管理者はすべてのタブを見られる（権限を設定するため）
 *   - Google グループのメンバーは、チーム設定の groups（グループ → メンバー）で判定する。
 *     管理者は Google Workspace の Directory API から、この対応表を取り込める（js/google.js）
 *
 * Firebase で使うときは、firestore.rules が同じ判定をサーバー側で行う（画面で隠すだけではない）。
 * 画面に関わらない関数だけを置いているので、tests/ から直接テストできる。
 */

export const EDIT_POLICIES = /** @type {const} */ (["members", "admins"]);

/**
 * @typedef {object} TeamConfig
 * @property {string[]} allowedDomains   使ってよいメールアドレスのドメイン（例：example.com）
 * @property {string[]} members          個別に許可するアカウント
 * @property {string[]} admins           管理者（設定・権限・固定したウィジェットを変えられる）
 * @property {Record<string, string[]>} groups  Google グループ → メンバーのメールアドレス
 * @property {"members" | "admins"} editPolicy  共有のダッシュボードを編集できる人
 * @property {number} [groupsSyncedAt]   Directory API から取り込んだ時刻
 */

/** @typedef {{ emails: string[], groups: string[] }} TabAccess */

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DOMAIN_PATTERN = /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/** @param {unknown} value */
export function normalizeEmail(value) {
  const email = String(value ?? "").trim().toLowerCase();
  return EMAIL_PATTERN.test(email) ? email : "";
}

/**
 * 空白・カンマ・読点・改行で区切ったメールアドレスを、小文字・重複なしの一覧にする（正しくないものは捨てる）。
 * @param {unknown} value  文字列か配列
 */
export function parseEmailList(value) {
  const list = Array.isArray(value) ? value : String(value ?? "").split(/[\s,、，;]+/);
  return [...new Set(list.map(normalizeEmail).filter(Boolean))];
}

/**
 * ドメインの一覧にする（先頭の @ や * . は取る。example.com の形でないものは捨てる）。
 * @param {unknown} value  文字列か配列
 */
export function parseDomainList(value) {
  const list = Array.isArray(value) ? value : String(value ?? "").split(/[\s,、，;]+/);
  return [...new Set(list
    .map((d) => String(d ?? "").trim().toLowerCase().replace(/^\*?\.?@?/, "").replace(/\.$/, ""))
    .filter((d) => DOMAIN_PATTERN.test(d)))];
}

/** @param {string} email */
export function emailDomain(email) {
  const at = String(email || "").lastIndexOf("@");
  return at < 0 ? "" : String(email).slice(at + 1).toLowerCase();
}

/**
 * グループの対応表の書き方（1 行に 1 グループ）を読む：
 *   dev@example.com: a@example.com, b@example.com
 * @param {string} text
 * @returns {Record<string, string[]>}
 */
export function parseGroupMap(text) {
  /** @type {Record<string, string[]>} */
  const map = {};
  for (const line of String(text ?? "").split(/\r?\n/)) {
    const m = line.match(/^\s*([^:：\s]+)\s*[:：]\s*(.*)$/);
    if (!m) continue;
    const group = normalizeEmail(m[1]);
    if (!group) continue;
    map[group] = [...new Set([...(map[group] || []), ...parseEmailList(m[2])])];
  }
  return map;
}

/** @param {Record<string, string[]>} map */
export function formatGroupMap(map) {
  return Object.entries(map || {}).map(([group, members]) => `${group}: ${members.join(", ")}`).join("\n");
}

/**
 * チーム設定をそろえる（手で書いたデータや古いデータへの備え）。
 * @param {any} raw
 * @returns {TeamConfig}
 */
export function normalizeTeamConfig(raw) {
  /** @type {Record<string, string[]>} */
  const groups = {};
  if (raw?.groups && typeof raw.groups === "object" && !Array.isArray(raw.groups)) {
    for (const [group, members] of Object.entries(raw.groups)) {
      const key = normalizeEmail(group);
      if (key) groups[key] = parseEmailList(members);
    }
  }
  /** @type {TeamConfig} */
  const config = {
    allowedDomains: parseDomainList(raw?.allowedDomains),
    members: parseEmailList(raw?.members),
    admins: parseEmailList(raw?.admins),
    groups,
    editPolicy: raw?.editPolicy === "admins" ? "admins" : "members",
  };
  if (Number(raw?.groupsSyncedAt) > 0) config.groupsSyncedAt = Number(raw.groupsSyncedAt);
  return config;
}

/**
 * 管理者か（チーム設定の admins か、owners に渡した人）。画面では、これに加えて firestore.rules にも確かめる（storage.checkAdmin）。
 * @param {TeamConfig} config
 * @param {string} email
 * @param {string[]} [owners]
 */
export function isAdminEmail(config, email, owners = []) {
  const e = normalizeEmail(email);
  return Boolean(e) && (config.admins.includes(e) || parseEmailList(owners).includes(e));
}

/**
 * 第 1 階層：このダッシュボードを使えるか。
 * @param {TeamConfig} config
 * @param {string} email
 * @param {string[]} [owners]
 */
export function isMemberEmail(config, email, owners = []) {
  const e = normalizeEmail(email);
  if (!e) return false;
  if (isAdminEmail(config, e, owners) || config.members.includes(e)) return true;
  return config.allowedDomains.length > 0 && config.allowedDomains.includes(emailDomain(e));
}

/**
 * タブの許可をそろえる。
 * @param {any} access
 * @returns {TabAccess}
 */
export function normalizeAccess(access) {
  return { emails: parseEmailList(access?.emails), groups: parseEmailList(access?.groups) };
}

/**
 * タブに見られる人の指定があるか（stub は「指定があり、中身はここにない」タブ）。
 * @param {any} page
 */
export function isRestricted(page) {
  if (!page) return false;
  if (page.restricted === true) return true;
  return Boolean(page.access && (page.access.emails?.length || page.access.groups?.length));
}

/**
 * タブを見られる人のメールアドレス（アカウント ＋ グループのメンバー）。
 * @param {TabAccess} access
 * @param {Record<string, string[]>} groups
 */
export function expandReaders(access, groups) {
  const set = new Set(parseEmailList(access?.emails));
  for (const group of parseEmailList(access?.groups)) for (const email of groups?.[group] || []) set.add(email);
  return [...set].sort();
}

/**
 * 第 2 階層：このタブを見られるか。
 * @param {any} page
 * @param {{ email: string, isAdmin: boolean, groups: Record<string, string[]> }} who
 */
export function canAccessPage(page, { email, isAdmin, groups }) {
  if (!isRestricted(page)) return true;
  if (page.inaccessible) return false;
  if (isAdmin) return true;
  if (page.restricted === true && !page.access) return false; // 中身を読めなかったタブ
  return expandReaders(normalizeAccess(page.access), groups).includes(normalizeEmail(email));
}

/**
 * 見られるタブと、見られないタブ（保存するときに元の位置へ戻すため、直前のタブの ID を覚える）に分ける。
 * @template T
 * @param {T[]} pages
 * @param {(page: T) => boolean} canSee
 * @returns {{ visible: T[], hidden: Array<{ page: T, after: string | null }> }}
 */
export function splitVisiblePages(pages, canSee) {
  /** @type {T[]} */
  const visible = [];
  /** @type {Array<{ page: T, after: string | null }>} */
  const hidden = [];
  /** @type {string | null} */
  let previous = null;
  for (const page of pages) {
    if (canSee(page)) visible.push(page);
    else hidden.push({ page, after: previous });
    previous = /** @type {any} */ (page).id;
  }
  return { visible, hidden };
}

/**
 * 見られないタブを、元の位置（直前のタブのすぐ後ろ）に戻す。直前のタブがなくなっていれば、その前の位置 → 先頭。
 * @template T
 * @param {T[]} visible
 * @param {Array<{ page: T, after: string | null }>} hidden
 * @returns {T[]}
 */
export function restoreHiddenPages(visible, hidden) {
  const out = [...visible];
  for (const { page, after } of hidden) {
    if (out.some((p) => /** @type {any} */ (p).id === /** @type {any} */ (page).id)) continue;
    const index = after == null ? -1 : out.findIndex((p) => /** @type {any} */ (p).id === after);
    if (after == null) out.unshift(page);
    else if (index < 0) out.push(page);
    else out.splice(index + 1, 0, page);
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Firestore に分けて保存する（タブごとの権限をサーバー側で守るため）         */
/* ------------------------------------------------------------------ */

/**
 * 見られる人を指定したタブは、中身を tabs/{タブの ID} に分けて保存し、
 * 共有のダッシュボード（dashboards/shared）には ID だけの印（stub）を残す。
 * @param {any} data  ダッシュボード全体
 * @returns {{ shared: any, tabs: any[] }}
 */
export function splitForStorage(data) {
  const tabs = [];
  const pages = [];
  for (const page of data.pages || []) {
    if (isRestricted(page)) {
      pages.push({ id: page.id, restricted: true });
      if (Array.isArray(page.widgets) && !page.inaccessible) tabs.push(page);
    } else {
      pages.push(page);
    }
  }
  return { shared: { ...data, pages }, tabs };
}

/**
 * 共有のダッシュボードの印（stub）を、読めたタブの中身に置き換える。読めなかったタブは印のまま残す。
 * @param {any} shared
 * @param {Map<string, any>} tabs  タブの ID → 中身
 */
export function combineFromStorage(shared, tabs) {
  return {
    ...shared,
    pages: (shared.pages || []).map((/** @type {any} */ page) => {
      if (page?.restricted !== true || Array.isArray(page.widgets)) return page;
      const full = tabs.get(page.id);
      return full ? { ...full, id: page.id } : { id: page.id, restricted: true, inaccessible: true };
    }),
  };
}
