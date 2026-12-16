// @ts-check
/**
 * リンクに名前がないときに見せる、短いサイト名をつくる。
 * 例：https://www.chatgpt.com/ → "chatgpt"、https://gemini.google.com/ → "gemini.google"、
 *     https://www.amazon.co.jp/ → "amazon"。IP アドレスや localhost はそのまま返す。
 */

/** 国別のドメイン（.jp など）の手前に付く「co」「ne」などの区分 */
const SECOND_LEVEL = new Set(["co", "ne", "or", "ac", "go", "ed", "lg", "gr", "com", "net", "org", "gov", "edu"]);

/**
 * @param {string} url
 * @returns {string} 短いサイト名。URL として読めないときは ""
 */
export function siteName(url) {
  let host;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
  host = host.replace(/^www\d*\./, "");
  if (!host.includes(".") || /^[\d.]+$/.test(host) || host.startsWith("[")) return host;
  const labels = host.split(".");
  labels.pop(); // .com や .jp
  const tld = host.slice(host.lastIndexOf(".") + 1);
  if (labels.length > 1 && tld.length === 2 && SECOND_LEVEL.has(labels[labels.length - 1])) labels.pop(); // .co.jp など
  return labels.join(".") || host;
}

/** ひらがなだけの短い語（「の」「と」「を」など）。前の語にくっつけて、行の頭に来ないようにする */
const PARTICLE = /^[぀-ゟ]{1,2}$/;

/**
 * 辞書にないカタカナ語は「ポー|タル」のように細かく切れるので、2 文字以下の切れ端はつなぐ。
 * 「スキャン|データ」のように両方が 3 文字以上なら、別の語として区切ったままにする。
 * @param {string} prev
 * @param {string} segment
 */
function katakanaFragment(prev, segment) {
  const tail = prev.match(/[\u30a0-\u30ff]+$/)?.[0] || "";
  const head = segment.match(/^[\u30a0-\u30ff]+/)?.[0] || "";
  return Boolean(tail && head) && (tail.length <= 2 || head.length <= 2);
}

/**
 * 名前を、折り返してよい位置で区切る。日本語は語のまとまり（「勤怠管理」「システム」）、
 * ドットでつながった名前（gemini.google）はドットの前で区切る。
 * 返した配列の要素のあいだで折り返してよい（画面では <wbr> を挟む）。
 * @param {string} text
 * @returns {string[]}
 */
export function breakPoints(text) {
  if (/[぀-ヿ㐀-鿿]/.test(text)) {
    const Segmenter = /** @type {any} */ (Intl).Segmenter;
    if (!Segmenter) return [text];
    /** @type {string[]} */
    const parts = [];
    for (const { segment } of new Segmenter("ja", { granularity: "word" }).segment(text)) {
      const prev = parts[parts.length - 1];
      const join = prev !== undefined && (
        PARTICLE.test(segment) ||                                 // 助詞は前の語に
        /^[\s)）」』】〕、。，．・ー]/.test(segment) ||            // 閉じかっこ・句読点・空白は前の語に
        /[(（「『【〔]$/.test(prev) ||                               // 開きかっこは次の語に
        katakanaFragment(prev, segment) ||                          // 「ポー」「タル」のような切れ端はつなぐ
        (/^[\u3400-\u9fff]$/.test(segment) && /[\u3400-\u9fff]$/.test(prev))   // 「集」「用」など 1 文字の漢字は前の語に
      );
      if (join) parts[parts.length - 1] += segment;
      else parts.push(segment);
    }
    return parts;
  }
  if (/\S\.\S/.test(text) && !/\s/.test(text)) {
    return text.split(".").map((part, i) => (i === 0 ? part : "." + part));
  }
  return [text];
}
