// @ts-check
/**
 * claude.js — 「Claude のセッション」ウィジェットで使う、URL の読み取りなど
 *
 * claude.ai のチャットや Claude Code のセッションは、ブラウザから一覧を読める公開の API がないので、
 * URL を登録して、自分で状態（進行中・確認待ち・完了）を付けて整理する。
 * 画面に関わらない関数だけを置いているので、tests/ から直接テストできる。
 */

/** 新しく始めるときに開くページ */
export const CLAUDE_NEW_CHAT_URL = "https://claude.ai/new";
export const CLAUDE_NEW_CODE_URL = "https://claude.ai/code";

/** セッションの状態（この順に切り替わる） */
export const SESSION_STATUSES = ["active", "review", "done"];

const CLAUDE_HOSTS = new Set(["claude.ai", "claude.com"]);

/**
 * URL から、どの種類のページかを読み取る。
 * - https://claude.ai/code/session_… → code（Claude Code のセッション）
 * - https://claude.ai/chat/…         → chat
 * - https://claude.ai/project/…      → project
 * - https://claude.ai/artifact/… など → artifact
 * - それ以外の claude.ai のページ     → claude
 * - Claude 以外の http(s) の URL      → other（メモ代わりに登録できるようにする）
 * http(s) でなければ null。
 * @returns {{ url: string, kind: string, id: string } | null}
 */
export function parseClaudeUrl(raw) {
  let url;
  try {
    url = new URL(String(raw).trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  if (!CLAUDE_HOSTS.has(host)) return { url: url.href, kind: "other", id: "" };

  const [first = "", second = ""] = url.pathname.split("/").filter(Boolean);
  const kinds = { code: "code", chat: "chat", project: "project", artifact: "artifact", artifacts: "artifact", public: "artifact" };
  const kind = kinds[first] || "claude";
  // Code の一覧（/code）や新しいチャット（/new）のように、id がないページもある
  const id = kind === "artifact" && first === "public" ? (url.pathname.split("/").filter(Boolean)[2] || "") : second;
  return { url: url.href, kind, id: /^[\w-]+$/.test(id) ? id : "" };
}

/** 同じセッションか（末尾の / やクエリ・# の違いは同じとみなす） */
export function sameSession(a, b) {
  const key = (raw) => {
    try {
      const u = new URL(String(raw).trim());
      return `${u.hostname.toLowerCase().replace(/^www\./, "")}${u.pathname.replace(/\/+$/, "")}`;
    } catch {
      return String(raw);
    }
  };
  return key(a) === key(b);
}

/**
 * ページのタイトルから、末尾の「 - Claude」「 | Claude」などを取り除く
 * （アドレスバーからドラッグしたときに、ページのタイトルが付いてくるため）
 */
export function cleanSessionTitle(title) {
  const text = String(title || "").trim().replace(/\s*[-–—|｜]\s*Claude(?:\s+Code)?\s*$/i, "").trim();
  return /^Claude(?:\s+Code)?$/i.test(text) ? "" : text.slice(0, 120);
}

/** 次の状態（完了の次は進行中に戻る） */
export function nextStatus(status) {
  const i = SESSION_STATUSES.indexOf(status);
  return SESSION_STATUSES[(i + 1) % SESSION_STATUSES.length];
}

/** 進行中 → 確認待ち → 完了の順に、同じ状態の中では新しく更新したものを上に並べる */
export function sortSessions(sessions) {
  return [...sessions].sort((a, b) =>
    (SESSION_STATUSES.indexOf(a.status) - SESSION_STATUSES.indexOf(b.status))
    || ((b.updated || 0) - (a.updated || 0)));
}

/** 保存データの補正（壊れたものは除く） */
export function normalizeSessions(list) {
  return (Array.isArray(list) ? list : [])
    .map((s) => {
      const parsed = s && parseClaudeUrl(s.url);
      if (!parsed) return null;
      return {
        id: s.id ? String(s.id) : "",
        url: parsed.url,
        title: typeof s.title === "string" ? s.title.slice(0, 120) : "",
        status: SESSION_STATUSES.includes(s.status) ? s.status : "active",
        note: typeof s.note === "string" ? s.note.slice(0, 500) : "",
        updated: Number(s.updated) || 0,
      };
    })
    .filter(Boolean);
}
