// @ts-check
/**
 * plugins/announcement.js — お知らせ・掲示板（標準プラグイン）
 *
 * チームへの共有事項を、Markdown で書いて掲示するウィジェット（グループウェアの「お知らせ」「掲示板」）。
 * - 重要度（お知らせ / 重要 / 緊急）、掲載日、投稿者、掲載期限、上に固定
 * - 掲載期限を過ぎたものは、薄く表示するか隠す（設定）
 * - 固定（ロック）されたウィジェットは、管理者だけが投稿・編集できる
 *
 * プラグインの書き方の見本にもなるよう、app.js の内部には触れず、api だけを使っています（WIDGET.md）。
 */
import { registerWidgetPlugin } from "../widgets/registry.js";
import { t } from "../i18n.js";

const LEVELS = ["info", "important", "urgent"];

/** 今日の日付（YYYY-MM-DD・この端末の時刻） */
function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** 投稿をそろえる */
export function normalizePosts(posts, uid) {
  return (Array.isArray(posts) ? posts : [])
    .filter((p) => p && (typeof p.title === "string" || typeof p.body === "string"))
    .map((p) => ({
      id: p.id ? String(p.id) : uid(),
      title: String(p.title || "").trim(),
      body: String(p.body || ""),
      level: LEVELS.includes(p.level) ? p.level : "info",
      author: String(p.author || "").trim(),
      postedAt: /^\d{4}-\d{2}-\d{2}$/.test(p.postedAt) ? p.postedAt : "",
      expiresAt: /^\d{4}-\d{2}-\d{2}$/.test(p.expiresAt) ? p.expiresAt : "",
      pinned: Boolean(p.pinned),
    }));
}

/** 並べる順：固定したもの → 重要度の高いもの → 新しいもの */
export function sortPosts(posts) {
  return [...posts].sort((a, b) => (Number(b.pinned) - Number(a.pinned))
    || (LEVELS.indexOf(b.level) - LEVELS.indexOf(a.level))
    || String(b.postedAt).localeCompare(String(a.postedAt)));
}

/** 掲載期限を過ぎたか（期限の日の終わりまでは掲載中） */
export function isExpired(post, on = today()) {
  return Boolean(post.expiresAt) && post.expiresAt < on;
}

const POST_FIELDS = () => [
  { name: "title", type: "text", required: true, label: t("notice.field.title") },
  { name: "body", type: "textarea", rows: 6, label: t("notice.field.body"), hint: t("notice.field.bodyHint") },
  {
    name: "level", type: "select", default: "info", label: t("notice.field.level"),
    options: LEVELS.map((value) => ({ value, label: t(`notice.level.${value}`) })),
  },
  { name: "author", type: "text", label: t("notice.field.author") },
  { name: "postedAt", type: "date", label: t("notice.field.postedAt") },
  { name: "expiresAt", type: "date", label: t("notice.field.expiresAt"), hint: t("notice.field.expiresHint") },
  { name: "pinned", type: "checkbox", label: t("notice.field.pinned") },
];

async function editPost(widget, api, post) {
  const result = await api.editForm({
    title: post ? t("notice.edit") : t("notice.add"),
    fields: POST_FIELDS(),
    values: post || { level: "info", postedAt: today(), author: api.user.name || api.user.email || "" },
    deletable: Boolean(post),
  });
  if (!result) return;
  if (result.action === "delete") {
    const index = widget.posts.indexOf(post);
    widget.posts = widget.posts.filter((p) => p !== post);
    api.save();
    api.undo(t("notice.deleted", { name: post.title }), () => {
      widget.posts.splice(Math.min(index, widget.posts.length), 0, post);
      api.save();
    });
    return;
  }
  const values = normalizePosts([{ ...(post || {}), ...result.values, id: post?.id }], api.uid)[0];
  if (post) Object.assign(post, values);
  else widget.posts.unshift(values);
  api.save();
}

registerWidgetPlugin({
  id: "announcement",
  name: () => t("widget.announcement"),
  description: () => t("picker.desc.announcement"),
  icon: "📢",
  category: "team",
  defaultSize: { size: "m", rows: 3 },
  supportedSizes: { sizes: ["m", "l", "xl"], rows: [2, 3, 4] },
  defaultConfig: { posts: [] },
  configSchema: [
    { name: "showExpired", type: "checkbox", default: false, label: () => t("notice.showExpired") },
    { name: "maxItems", type: "number", default: 10, min: 1, max: 50, label: () => t("notice.maxItems") },
  ],
  normalize: (widget) => { widget.posts = normalizePosts(widget.posts, () => Math.random().toString(36).slice(2, 10)); },
  searchText: (widget) => widget.posts.map((p) => `${p.title} ${p.body}`).join(" "),
  actions: (widget, api) => (api.canEdit ? [{ label: t("notice.add"), icon: "＋", run: () => editPost(widget, api, null) }] : []),
  render: (widget, api) => {
    const { h } = api;
    const now = today();
    const posts = sortPosts(widget.posts).filter((p) => widget.showExpired || !isExpired(p, now)).slice(0, widget.maxItems || 10);
    if (!posts.length) {
      return h("div", { class: "widget__empty" },
        h("p", {}, t("notice.empty")),
        api.canEdit ? h("button", { type: "button", class: "button button--small", onclick: () => editPost(widget, api, null) }, `＋ ${t("notice.add")}`) : null);
    }
    return h("ul", { class: "notice-list" }, ...posts.map((post) => {
      const expired = isExpired(post, now);
      return h("li", { class: `notice notice--${post.level}${expired ? " notice--expired" : ""}` },
        h("div", { class: "notice__head" },
          post.level !== "info" || post.pinned || expired
            ? h("span", { class: "notice__badges" },
              post.pinned ? h("span", { class: "badge badge--neutral" }, `📌 ${t("notice.pinned")}`) : null,
              post.level !== "info" ? h("span", { class: `badge badge--${post.level === "urgent" ? "danger" : "warning"}` }, t(`notice.level.${post.level}`)) : null,
              expired ? h("span", { class: "badge badge--neutral" }, t("notice.expired")) : null)
            : null,
          h("h3", { class: "notice__title" }, post.title || t("notice.untitled")),
          api.canEdit ? h("button", {
            type: "button", class: "button button--small button--ghost notice__edit",
            title: t("notice.edit"), "aria-label": t("notice.editAria", { name: post.title }),
            onclick: () => editPost(widget, api, post),
          }, "✎") : null),
        post.body ? h("div", { class: "notice__body markdown" }, api.markdown(post.body)) : null,
        h("p", { class: "notice__meta" },
          [post.postedAt ? api.formatDate(post.postedAt) : "", post.author,
            post.expiresAt ? t("notice.until", { date: api.formatDate(post.expiresAt) }) : ""].filter(Boolean).join(" ・ ")));
    }));
  },
});
