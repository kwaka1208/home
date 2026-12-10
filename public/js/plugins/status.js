// @ts-check
/**
 * plugins/status.js — ステータス一覧（標準プラグイン）
 *
 * システム・サービス・拠点・案件などの状態を一覧で見せるウィジェット（グループウェアの「稼働状況」「ステータスボード」）。
 * 状態は色だけでなく、記号と文字でも表す（色の見分けにくい人にも伝わるように）。
 * 編集できる人は、一覧の中のプルダウンでその場で状態を変えられる。
 */
import { registerWidgetPlugin } from "../widgets/registry.js";
import { t } from "../i18n.js";

export const STATUSES = ["ok", "warn", "down", "maintenance", "unknown"];
const MARKS = { ok: "●", warn: "▲", down: "✕", maintenance: "◆", unknown: "？" };

export function normalizeItems(items, uid) {
  return (Array.isArray(items) ? items : [])
    .filter((i) => i && typeof i.name === "string" && i.name.trim())
    .map((i) => ({
      id: i.id ? String(i.id) : uid(),
      name: i.name.trim(),
      status: STATUSES.includes(i.status) ? i.status : "unknown",
      note: String(i.note || "").trim(),
      url: typeof i.url === "string" ? i.url.trim() : "",
      updatedAt: Number(i.updatedAt) || 0,
    }));
}

/** 状態ごとの件数（見出しの要約に使う） */
export function countByStatus(items) {
  const counts = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  for (const item of items) counts[item.status] += 1;
  return counts;
}

const ITEM_FIELDS = () => [
  { name: "name", type: "text", required: true, label: t("status.field.name") },
  {
    name: "status", type: "select", default: "ok", label: t("status.field.status"),
    options: STATUSES.map((value) => ({ value, label: () => t(`status.state.${value}`) })),
  },
  { name: "note", type: "text", label: t("status.field.note") },
  { name: "url", type: "url", label: t("status.field.url") },
];

async function editItem(widget, api, item) {
  const result = await api.editForm({
    title: item ? t("status.edit") : t("status.add"),
    fields: ITEM_FIELDS(),
    values: item || { status: "ok" },
    deletable: Boolean(item),
  });
  if (!result) return;
  if (result.action === "delete") {
    widget.items = widget.items.filter((i) => i !== item);
    api.save();
    return;
  }
  const next = normalizeItems([{ ...(item || {}), ...result.values, id: item?.id }], api.uid)[0];
  if (!next) return;
  if (!item || item.status !== next.status) next.updatedAt = Date.now();
  if (item) Object.assign(item, next);
  else widget.items.push(next);
  api.save();
}

registerWidgetPlugin({
  id: "status",
  name: () => t("widget.status"),
  description: () => t("picker.desc.status"),
  icon: "🚦",
  category: "team",
  defaultSize: { size: "m", rows: 2 },
  defaultConfig: { items: [] },
  configSchema: [
    { name: "showSummary", type: "checkbox", default: true, label: () => t("status.showSummary") },
  ],
  normalize: (widget) => { widget.items = normalizeItems(widget.items, () => Math.random().toString(36).slice(2, 10)); },
  searchText: (widget) => widget.items.map((i) => `${i.name} ${i.note} ${t(`status.state.${i.status}`)}`).join(" "),
  actions: (widget, api) => (api.canEdit ? [{ label: t("status.add"), icon: "＋", run: () => editItem(widget, api, null) }] : []),
  render: (widget, api) => {
    const { h } = api;
    if (!widget.items.length) {
      return h("div", { class: "widget__empty" },
        h("p", {}, t("status.empty")),
        api.canEdit ? h("button", { type: "button", class: "button button--small", onclick: () => editItem(widget, api, null) }, `＋ ${t("status.add")}`) : null);
    }
    const counts = countByStatus(widget.items);
    const summary = widget.showSummary
      ? h("p", { class: "status-summary" }, ...STATUSES.filter((s) => counts[s]).map((s) =>
        h("span", { class: `status-chip status-chip--${s}` }, `${MARKS[s]} ${t(`status.state.${s}`)} ${counts[s]}`)))
      : null;
    const list = h("ul", { class: "status-list" }, ...widget.items.map((item) => {
      const url = api.safeUrl(item.url);
      const name = url
        ? h("a", { href: url, target: api.settings.openInNewTab ? "_blank" : null, rel: "noopener noreferrer", class: "status-item__name" }, item.name)
        : h("span", { class: "status-item__name" }, item.name);
      const state = api.canEdit
        ? h("select", {
          class: `input input--small status-select status-select--${item.status}`,
          "aria-label": t("status.changeAria", { name: item.name }),
          onchange: (event) => {
            item.status = event.target.value;
            item.updatedAt = Date.now();
            api.save();
          },
        }, ...STATUSES.map((s) => h("option", { value: s, selected: s === item.status }, `${MARKS[s]} ${t(`status.state.${s}`)}`)))
        : h("span", { class: `status-chip status-chip--${item.status}` }, `${MARKS[item.status]} ${t(`status.state.${item.status}`)}`);
      return h("li", { class: "status-item" },
        h("span", { class: "status-item__main" },
          name,
          item.note ? h("span", { class: "status-item__note" }, item.note) : null,
          item.updatedAt ? h("span", { class: "status-item__time" }, t("status.updated", { time: api.relativeTime(item.updatedAt) })) : null),
        state,
        api.canEdit ? h("button", {
          type: "button", class: "button button--small button--ghost", title: t("status.edit"),
          "aria-label": t("status.editAria", { name: item.name }), onclick: () => editItem(widget, api, item),
        }, "✎") : null);
    }));
    return h("div", { class: "status-board" }, summary, list);
  },
});
