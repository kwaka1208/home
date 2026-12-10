// @ts-check
/**
 * merge.js — 2 つの変更をまとめる（3 方向のまとめ）
 *
 * ほかの人（ほかの端末）が先に保存していたとき、storage.save() から呼ばれる。
 * 画面や Firebase に関わらない関数だけを置いているので、tests/ から直接テストできる。
 */

/**
 * 3 方向のまとめ：もと（base）から自分（local）とほかの人（remote）がそれぞれ変えた内容を 1 つにする。
 * ウィジェット・タブ・設定の項目ごとに、自分が変えたものは自分の内容、変えていないものはほかの人の内容を使う。
 * 追加はどちらのものも残し、削除は相手がその間に変えていなければ消す。
 */
export function mergeDashboards(base, local, remote) {
  const key = (v) => JSON.stringify(v ?? null);
  const pick = (b, l, r) => (key(l) === key(b) ? r : l);
  const byId = (list) => new Map((Array.isArray(list) ? list : []).map((x) => [x.id, x]));

  /** id を持つものの一覧をまとめる（並び順は、自分が並べ替えていれば自分、そうでなければほかの人） */
  function mergeList(bList, lList, rList, mergeItem) {
    const b = byId(bList), l = byId(lList), r = byId(rList);
    const ids = (a) => (Array.isArray(a) ? a.map((x) => x.id) : []);
    const order = key(ids(lList)) !== key(ids(bList)) ? ids(lList) : ids(rList);
    for (const id of [...ids(lList), ...ids(rList)]) if (!order.includes(id)) order.push(id);
    const out = [];
    for (const id of order) {
      const bi = b.get(id), li = l.get(id), ri = r.get(id);
      if (li && ri) out.push(mergeItem ? mergeItem(bi, li, ri) : pick(bi, li, ri));
      else if (li) { if (!bi || key(li) !== key(bi)) out.push(li); } // ほかの人が消した：自分が変えていなければ消す
      else if (ri) { if (!bi || key(ri) !== key(bi)) out.push(ri); } // 自分が消した：ほかの人が変えていなければ消す
    }
    return out;
  }

  const settings = { ...remote.settings };
  for (const k of new Set([...Object.keys(local.settings || {}), ...Object.keys(remote.settings || {})])) {
    settings[k] = pick(base.settings?.[k], local.settings?.[k], remote.settings?.[k]);
  }
  return {
    ...remote,
    title: pick(base.title, local.title, remote.title),
    settings,
    pages: mergeList(base.pages, local.pages, remote.pages, (b, l, r) => {
      // 中身を読めないタブ（見られる人を指定したタブの印）は、項目ごとにまとめず、どちらか一方を使う
      if (!Array.isArray(l.widgets) || !Array.isArray(r.widgets)) return pick(b, l, r);
      const out = { ...r };
      // 名前・列数・見られる人など、ウィジェット以外の項目は 1 つずつ
      for (const k of new Set([...Object.keys(l), ...Object.keys(r)])) {
        if (k === "widgets" || k === "id") continue;
        const v = pick(b?.[k], l[k], r[k]);
        if (v === undefined) delete out[k];
        else out[k] = v;
      }
      out.widgets = mergeList(b?.widgets, l.widgets, r.widgets);
      return out;
    }),
  };
}
