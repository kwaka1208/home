/**
 * storage.js — ログインとダッシュボードの読み書き（Firebase）
 *
 * - ログイン：Firebase Authentication（Google）
 * - チームで使うとき（firebase-config.js の TEAM_MODE = true。初期値）：
 *     dashboards/shared   … チームのダッシュボード（中身は JSON 文字列）
 *     teamConfig/main     … チーム設定（許可するドメイン・メンバー・管理者・グループの対応表）
 *     tabs/{タブの ID}     … 見られる人を指定したタブの中身と、見られる人の一覧（readers）
 *   見られる人を指定したタブは、dashboards/shared には ID だけの印（stub）を残し、中身を tabs/ に分けて保存する。
 *   firestore.rules が readers に入っていない人の読み書きを断るので、画面で隠すだけでなくデータとしても守られる。
 * - 1 人で使うとき（TEAM_MODE = false）：dashboards/{ユーザーID} を本人だけが読み書きする
 *
 * firebase-config.js が未設定のときは「ローカルモード」になり、
 * ブラウザの localStorage にだけ保存します。
 */
import { t } from "./i18n.js";
// firebase-config.js は利用者ごとのファイルなので、新しい設定（SHARED_DASHBOARD）が
// 書かれていない古いファイルでも動くよう、まとめて読み込んで無ければ初期値を使う
import * as userConfig from "./firebase-config.js";
import { DEFAULT_DASHBOARD_URL } from "./config.js";
import { combineFromStorage, expandReaders, normalizeAccess, splitForStorage } from "./access.js";

const { firebaseConfig, FIREBASE_SDK_VERSION, USE_EMULATORS_ON_LOCALHOST } = userConfig;

const COLLECTION = "dashboards";
/** 共有するときのドキュメントの名前（firestore.rules と合わせる） */
const SHARED_DOC_ID = "shared";
/** チーム設定のドキュメント（firestore.rules と合わせる） */
const TEAM_CONFIG_PATH = ["teamConfig", "main"];
/** 管理者だけが読める場所（checkAdmin で使う。ドキュメントは作らなくてよい） */
const ADMIN_CHECK_PATH = ["adminCheck", "probe"];
/** 見られる人を指定したタブの中身を置くコレクション（firestore.rules と合わせる） */
const TABS_COLLECTION = "tabs";

/**
 * チームで 1 つのダッシュボードを使うか（firebase-config.js の TEAM_MODE）。
 * 以前の設定（SHARED_DASHBOARD）しか書いていない firebase-config.js では、そちらを使う。
 */
export const isShared = typeof userConfig.TEAM_MODE === "boolean" ? userConfig.TEAM_MODE : userConfig.SHARED_DASHBOARD === true;
/**
 * 画面で管理者として扱うアカウント（任意。以前の firebase-config.js の TEAM_ADMINS）。
 * ふつうは書かなくてよい：管理者かどうかは、ログインしたときに firestore.rules に確かめる（checkAdmin）
 */
export const TEAM_ADMINS = Array.isArray(userConfig.TEAM_ADMINS) ? userConfig.TEAM_ADMINS.map((e) => String(e).toLowerCase()) : [];
const LOCAL_PREFIX = "team-dashboard:";
/** 以前の名前（personal-dashboard）で、この端末に保存していたもの */
const OLD_PREFIX = "personal-dashboard:";

/* 名前を変えたので、以前の名前で保存した控え・設定を一度だけ引き継ぐ */
(function migrateLocalKeys() {
  try {
    for (let i = localStorage.length - 1; i >= 0; i -= 1) {
      const key = localStorage.key(i);
      if (!key?.startsWith(OLD_PREFIX)) continue;
      const next = LOCAL_PREFIX + key.slice(OLD_PREFIX.length);
      if (localStorage.getItem(next) == null) localStorage.setItem(next, localStorage.getItem(key));
      localStorage.removeItem(key);
    }
  } catch {
    /* 使えない環境 */
  }
}());

export class StorageError extends Error {}

/**
 * 保存できる JSON の長さの上限（firestore.rules の json.size() < 500000 と合わせる）。
 * これを超えると Firestore は「権限がない」と返すので、保存する前にこちらで確かめる。
 */
export const MAX_JSON_LENGTH = 500000;

/** firebase-config.js に値が入っているか */
export const isConfigured = Boolean(
  firebaseConfig.apiKey && !String(firebaseConfig.apiKey).startsWith("YOUR_"),
);

let fb = null; // { auth, db, authMod, storeMod }
let currentUser = null;

/* ------------------------------------------------------------------ */
/* localStorage（控えと、ログイン前に使う見た目の設定）                   */
/* ------------------------------------------------------------------ */

function localKey(name) {
  return LOCAL_PREFIX + name;
}

function readLocal(name) {
  try {
    const raw = localStorage.getItem(localKey(name));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeLocal(name, value) {
  try {
    if (value == null) localStorage.removeItem(localKey(name));
    else localStorage.setItem(localKey(name), JSON.stringify(value));
  } catch {
    /* プライベートブラウズなどで使えない場合は無視 */
  }
}

/** ログイン画面でも前回のカラーセットで表示するために、見た目の設定だけ別に覚えておく */
export function readAppearance() {
  return readLocal("appearance");
}

function rememberAppearance(data) {
  // 共有中は、ライト / ダークと言語は共有のものではなく、この人の設定を覚えておく
  writeAppearance({ ...data?.settings, ...(isShared ? readPersonal() : {}) });
}

/*
 * 人ごとの設定（共有中だけ使う）：ライト / ダークと言語は、共有のダッシュボードに入れず、
 * この端末にアカウントごとに覚えておく（同じ端末を家族で使っても、人ごとに分かれる）。
 */
export const PERSONAL_KEYS = ["mode", "language", "preset", "autoRenewGoogle"]; // カラーセットと連携の自動延長も人ごと

export function readPersonal() {
  if (!currentUser) return {};
  return readLocal(`personal:${currentUser.uid}`) || {};
}

export function writePersonal(settings) {
  if (!currentUser) return;
  const values = Object.fromEntries(PERSONAL_KEYS.map((k) => [k, settings?.[k]]).filter(([, v]) => v != null));
  writeLocal(`personal:${currentUser.uid}`, values);
  writeAppearance({ ...(readAppearance() || {}), ...values });
}

/** 見た目と言語の設定だけを、この端末に覚えておく（ログイン前の画面や、ライト / ダークの切り替えで使う） */
export function writeAppearance(settings) {
  const { language, mode, preset, density } = settings || {};
  writeLocal("appearance", { language, mode, preset, density });
}

/* ------------------------------------------------------------------ */
/* Firebase の初期化とログイン                                           */
/* ------------------------------------------------------------------ */

function sdkUrl(name) {
  return `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}/firebase-${name}.js`;
}

export async function initFirebase() {
  if (fb) return fb;
  let appMod, authMod, storeMod;
  try {
    [appMod, authMod, storeMod] = await Promise.all([
      import(sdkUrl("app")),
      import(sdkUrl("auth")),
      import(sdkUrl("firestore")),
    ]);
  } catch {
    throw new StorageError(t("error.sdk"));
  }
  const app = appMod.initializeApp(firebaseConfig);
  const auth = authMod.getAuth(app);
  const db = storeMod.getFirestore(app);

  const isLocalhost = ["localhost", "127.0.0.1"].includes(location.hostname);
  if (USE_EMULATORS_ON_LOCALHOST && isLocalhost) {
    authMod.connectAuthEmulator(auth, `http://${location.hostname}:9099`, { disableWarnings: true });
    storeMod.connectFirestoreEmulator(db, location.hostname, 8080);
  }

  fb = { auth, db, authMod, storeMod };
  return fb;
}

/** ログイン状態が変わるたびに callback({ uid, email } | null) を呼ぶ */
export function watchUser(callback) {
  fb.authMod.onAuthStateChanged(fb.auth, (user) => {
    currentUser = user;
    callback(user ? { uid: user.uid, email: user.email, displayName: user.displayName || "" } : null);
  });
}

export async function signIn() {
  const provider = new fb.authMod.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  try {
    await fb.authMod.signInWithPopup(fb.auth, provider);
  } catch (err) {
    if (err?.code === "auth/popup-closed-by-user" || err?.code === "auth/cancelled-popup-request") return;
    throw new StorageError(describeError(err));
  }
}

export async function signOut() {
  stopWatching();
  if (currentUser) writeLocal(`data:${currentUser.uid}`, null); // この端末に残した控えも消す
  writeLocal("google-token", null);
  writeLocal("github-token", null);
  await fb.authMod.signOut(fb.auth);
}

/* ------------------------------------------------------------------ */
/* Google の API（カレンダー・Gmail）を使うためのアクセストークン        */
/* ------------------------------------------------------------------ */

/*
 * ログイン中の Google アカウントに、追加の権限（スコープ）をもらってアクセストークンを得る。
 * トークンの有効期限は Google 側で 1 時間と決まっていて、サーバーを持たないこの仕組みでは延ばせない。
 * そのため、この端末の localStorage に有効期限つきで控えるだけにし（Firestore には保存しない）、
 * 期限が近づいたら、画面を操作したときに取り直す（app.js の autoRenewGoogle）。
 */
const FALLBACK_LIFETIME_MS = 55 * 60 * 1000; // 残り時間を問い合わせられなかったとき
const EXPIRY_MARGIN_MS = 60 * 1000; // 期限ぴったりで失敗しないよう、1 分早めに切れたことにする

/** Google の API が使える状態か（Firebase を設定してログインしているか） */
export function canUseGoogleApi() {
  return isConfigured && Boolean(currentUser);
}

function readConnection() {
  const saved = readLocal("google-token");
  return saved && currentUser && saved.uid === currentUser.uid ? saved : null;
}

/** 有効なトークンがあれば返す（必要なスコープがすべて含まれていること） */
export function getGoogleToken(scopes) {
  const saved = readConnection();
  if (!saved?.token || Date.now() > saved.expiresAt) return null;
  if (!scopes.every((s) => saved.scopes.includes(s))) return null;
  return saved.token;
}

/**
 * 一度でも連携したことがあれば、そのときのスコープと期限を返す（期限切れでも返す）。
 * 期限が近い・切れたときに、同じスコープで取り直すために使う。
 */
export function getGoogleConnection() {
  const saved = readConnection();
  return saved ? { scopes: saved.scopes, expiresAt: saved.expiresAt || 0 } : null;
}

/** トークンを使えなくする（API が「期限切れ」と返したときなど）。取り直せるよう、スコープは残す */
export function forgetGoogleToken() {
  const saved = readConnection();
  if (saved) writeLocal("google-token", { ...saved, token: null, expiresAt: 0 });
}

/** Google に問い合わせて、トークンの本当の残り時間（ミリ秒）を調べる */
async function tokenLifetime(token) {
  try {
    const res = await fetch(`https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(token)}`);
    if (!res.ok) return FALLBACK_LIFETIME_MS;
    const seconds = Number((await res.json()).expires_in);
    return Number.isFinite(seconds) && seconds > 120 ? seconds * 1000 - EXPIRY_MARGIN_MS : FALLBACK_LIFETIME_MS;
  } catch {
    return FALLBACK_LIFETIME_MS;
  }
}

/**
 * ポップアップで権限を確認してトークンを得る。ボタンのクリックから呼ぶこと
 * （ブラウザはクリック以外で開いたポップアップをブロックする）。
 */
export async function connectGoogle(scopes) {
  if (!canUseGoogleApi()) throw new StorageError(t("error.notSignedIn"));
  const previous = readLocal("google-token");
  const all = [...new Set([...(previous?.uid === currentUser.uid ? previous.scopes : []), ...scopes])];
  const provider = new fb.authMod.GoogleAuthProvider();
  for (const scope of all) provider.addScope(scope);
  provider.setCustomParameters({ login_hint: currentUser.email || "" });
  let result;
  try {
    result = await fb.authMod.reauthenticateWithPopup(currentUser, provider);
  } catch (err) {
    if (err?.code === "auth/popup-closed-by-user" || err?.code === "auth/cancelled-popup-request") return null;
    if (err?.code === "auth/user-mismatch") {
      throw new StorageError(t("error.sameAccount"));
    }
    throw new StorageError(describeError(err));
  }
  const token = fb.authMod.GoogleAuthProvider.credentialFromResult(result)?.accessToken;
  if (!token) throw new StorageError(t("error.noGoogleToken"));
  const startedAt = Date.now();
  const lifetime = await tokenLifetime(token);
  writeLocal("google-token", { token, scopes: all, uid: currentUser.uid, expiresAt: startedAt + lifetime });
  return token;
}

/* ------------------------------------------------------------------ */
/* チーム設定（許可するドメイン・メンバー・管理者・グループの対応表）           */
/* ------------------------------------------------------------------ */

let teamContext = { config: null, isAdmin: false };

/** 画面から、今のチーム設定と、管理者かを知らせてもらう（タブの見られる人を計算するのに使う） */
export function setTeamContext({ config, isAdmin }) {
  teamContext = { config, isAdmin: Boolean(isAdmin) };
}

/** チーム設定を読む（まだ作っていなければ null） */
export async function loadTeamConfig() {
  if (!isConfigured) return readLocal("team-config");
  if (!isShared || !currentUser) return null;
  try {
    const snap = await fb.storeMod.getDoc(fb.storeMod.doc(fb.db, ...TEAM_CONFIG_PATH));
    return snap.exists() ? snap.data() : null;
  } catch (err) {
    // 以前の firestore.rules のまま（teamConfig を読む許可がない）でも、ダッシュボードは開けるようにする。
    // チームの設定はないものとして扱う（権限はサーバーのルールが守っている）
    if (err?.code === "permission-denied") {
      console.warn("teamConfig/main を読めませんでした。最新の firestore.rules を公開してください。", err);
      return null;
    }
    throw new StorageError(describeError(err));
  }
}

/** チーム設定を保存する（管理者だけ。firestore.rules が管理者以外の書き込みを断る） */
export async function saveTeamConfig(config) {
  if (!isConfigured) {
    writeLocal("team-config", config);
    return;
  }
  if (!isShared || !currentUser) return;
  const { allowedDomains, members, admins, groups, editPolicy, groupsSyncedAt } = config;
  try {
    await fb.storeMod.setDoc(fb.storeMod.doc(fb.db, ...TEAM_CONFIG_PATH), {
      allowedDomains, members, admins, groups, editPolicy, groupsSyncedAt: groupsSyncedAt || 0,
      updatedAt: fb.storeMod.serverTimestamp(),
    });
  } catch (err) {
    throw new StorageError(describeError(err));
  }
}

/**
 * ログインしている人が管理者かを、firestore.rules に確かめる。
 * adminCheck/probe は管理者だけが読める場所（ドキュメントはなくてよい）。読めたら管理者、断られたら管理者ではない。
 * こうすると、管理者のメールアドレスを firebase-config.js（公開されるファイル）に書かなくて済む。
 * 以前のルール（adminCheck がない）では、いつも false。
 * @returns {Promise<boolean>}
 */
export async function checkAdmin() {
  if (!isConfigured || !isShared || !currentUser) return false;
  try {
    await fb.storeMod.getDoc(fb.storeMod.doc(fb.db, ...ADMIN_CHECK_PATH));
    return true;
  } catch (err) {
    if (err?.code !== "permission-denied") console.warn("管理者かを確かめられませんでした", err);
    return false;
  }
}

/** ローカルモードで「このアカウントとして見る」（権限のプレビュー） */
export function readPreviewEmail() {
  return readLocal("preview-email") || "";
}

export function writePreviewEmail(email) {
  writeLocal("preview-email", email || null);
}

/* ------------------------------------------------------------------ */
/* 読み込みと保存                                                        */
/* ------------------------------------------------------------------ */

export async function loadDefault() {
  const res = await fetch(DEFAULT_DASHBOARD_URL, { cache: "no-store" });
  if (!res.ok) throw new Error(`default-dashboard.json: ${res.status}`);
  return res.json();
}

/** 読み書きするドキュメント（共有なら dashboards/shared、そうでなければ本人の dashboards/{uid}） */
function dashboardRef() {
  return fb.storeMod.doc(fb.db, COLLECTION, isShared ? SHARED_DOC_ID : currentUser.uid);
}

function tabRef(id) {
  return fb.storeMod.doc(fb.db, TABS_COLLECTION, id);
}

/** 共有のダッシュボードの中で、中身を tabs/ に分けたタブの ID */
function stubIds(shared) {
  return (shared?.pages || []).filter((p) => p?.restricted === true && !Array.isArray(p.widgets)).map((p) => String(p.id));
}

/** tabs/{ID} を読む（読めない・ないときは null） */
async function readTab(id) {
  try {
    const snap = await fb.storeMod.getDoc(tabRef(id));
    return snap.exists() ? JSON.parse(snap.data().json) : null;
  } catch {
    return null; // 見られる人に入っていない
  }
}

/** 共有のダッシュボードに、読めるタブの中身を入れる */
async function withTabs(shared) {
  const ids = stubIds(shared);
  const tabs = new Map();
  await Promise.all(ids.map(async (id) => {
    const page = await readTab(id);
    if (page) tabs.set(id, page);
  }));
  knownTabs = new Set(tabs.keys());
  return combineFromStorage(shared, tabs);
}

/** 読めた（＝書いてよい）tabs/ の ID。保存するときに、ここにあるものだけ読み直す */
let knownTabs = new Set();

/** 最後に読み込んだ・保存した内容（自分の保存が通知で戻ってきたときに、描き直さないため） */
let lastJson = null;
/**
 * 今の画面のもとになっている内容。保存するときに、これと Firestore の今の内容が違えば
 * 「ほかの人（端末）が先に保存した」とわかるので、両方の変更をまとめてから保存する。
 */
let baseJson = null;

/** 画面をこの内容（JSON 文字列）にそろえた、と知らせる（ほかの人の変更を反映したとき） */
export function setBase(json) {
  baseJson = json;
}

/** 「もと」の内容があるか（まだ一度も保存していないときや、共有を始めたばかりのときはない） */
export function hasBase() {
  return baseJson != null;
}

/** 最後に保存した内容の長さ（上限に近づいたら知らせるのに使う） */
export function lastSavedLength() {
  return lastJson ? lastJson.length : 0;
}

function parseDashboard(snap) {
  try {
    return JSON.parse(snap.data().json);
  } catch {
    throw new StorageError(t("error.unreadableData"));
  }
}

/**
 * @returns {Promise<{ data: object, mode: "remote" | "local" }>}
 */
export async function load() {
  if (!isConfigured) {
    return { data: readLocal("data:local") || (await loadDefault()), mode: "local" };
  }
  if (!currentUser) throw new StorageError(t("error.notSignedIn"));

  const { doc, getDoc } = fb.storeMod;
  let snap;
  try {
    snap = await getDoc(dashboardRef());
    // 共有を始めたばかりで共有のデータがまだないときは、今までの自分のダッシュボードを引き継ぐ
    if (!snap.exists() && isShared) {
      const own = await getDoc(doc(fb.db, COLLECTION, currentUser.uid)).catch(() => null);
      if (own?.exists()) snap = own;
    }
  } catch (err) {
    throw new StorageError(describeError(err));
  }
  if (!snap.exists()) {
    // まだ一度も保存していない：初期レイアウトから始める
    lastJson = baseJson = null;
    return { data: await loadDefault(), mode: "remote" };
  }
  let data = parseDashboard(snap);
  const fromShared = snap.ref.id === dashboardRef().id;
  if (isShared && fromShared) data = await withTabs(data);
  lastJson = baseJson = fromShared ? JSON.stringify(data) : null;
  if (!isShared && fromShared) lastJson = baseJson = snap.data().json;
  writeLocal(`data:${currentUser.uid}`, data);
  rememberAppearance(data);
  return { data, mode: "remote" };
}

/**
 * 保存する。ほかの人（端末）が先に保存していたら、merge(もと, 自分, ほかの人) でまとめた内容を保存する。
 * @returns {Promise<{ merged: object, json: string } | null>} まとめた内容（まとめなかったときは null）。
 *   まとめた内容を画面に反映したら setBase(json) を呼ぶこと
 */
export async function save(data, mode, merge) {
  rememberAppearance(data);
  if (mode !== "remote") {
    writeLocal("data:local", data);
    return null;
  }
  if (!currentUser) throw new StorageError(t("error.sessionExpired"));
  if (isShared) return saveTeam(data, merge);

  const { runTransaction, serverTimestamp } = fb.storeMod;
  const ref = dashboardRef();
  const base = baseJson; // 保存を始めた時点の「もと」（保存中に変わっても、これでまとめる）
  let result = null;
  try {
    await runTransaction(fb.db, async (tx) => {
      const snap = await tx.get(ref);
      const remoteJson = snap.exists() ? snap.data().json : null;
      let toWrite = data;
      result = null;
      if (merge && remoteJson && base && remoteJson !== base) {
        try {
          toWrite = merge(JSON.parse(base), data, JSON.parse(remoteJson));
          result = { merged: toWrite };
        } catch { /* まとめられないときは、自分の内容で保存する */ }
      }
      const json = JSON.stringify(toWrite);
      if (json.length >= MAX_JSON_LENGTH) {
        throw new StorageError(t("error.tooLarge", { size: Math.ceil(json.length / 1000), max: MAX_JSON_LENGTH / 1000 }));
      }
      if (result) result.json = json;
      lastJson = json;
      tx.set(ref, { json, updatedAt: serverTimestamp() });
    });
  } catch (err) {
    if (err instanceof StorageError) throw err;
    throw new StorageError(describeError(err));
  }
  if (!result) baseJson = lastJson;
  writeLocal(`data:${currentUser.uid}`, result ? result.merged : data);
  return result;
}

/**
 * チームのダッシュボードを保存する。見られる人を指定したタブは tabs/{ID} に分ける（1 つのトランザクションで）。
 * - タブの見られる人（readers）は、管理者だけが決める（アカウント ＋ グループのメンバー）。
 *   管理者でない人は、今の readers をそのまま書き戻す（firestore.rules が変更を断るため）
 * - 指定を外したタブ・消したタブの tabs/{ID} は、管理者が消す
 */
async function saveTeam(data, merge) {
  const { runTransaction, serverTimestamp } = fb.storeMod;
  const sharedRef = dashboardRef();
  const base = baseJson;
  const admin = teamContext.isAdmin;
  const groups = teamContext.config?.groups || {};
  let result = null;
  let written = null;
  try {
    await runTransaction(fb.db, async (tx) => {
      result = null;
      const sharedSnap = await tx.get(sharedRef);
      const localSplit = splitForStorage(data);
      // 読み直すタブ：管理者は、今の画面で中身があるタブと前に読めたタブのすべて。
      // 管理者でない人は、読めると分かっているタブだけ（読めないものを読むとトランザクションごと失敗するため）
      const localIds = localSplit.tabs.map((p) => String(p.id));
      const ids = admin ? new Set([...localIds, ...knownTabs]) : new Set(localIds.filter((id) => knownTabs.has(id)));
      const tabSnaps = new Map();
      for (const id of ids) tabSnaps.set(id, await tx.get(tabRef(id)));
      const remoteTabs = new Map();
      for (const [id, snap] of tabSnaps) {
        if (!snap.exists()) continue;
        try { remoteTabs.set(id, JSON.parse(snap.data().json)); } catch { /* 読めない中身は使わない */ }
      }
      const remoteShared = sharedSnap.exists() ? JSON.parse(sharedSnap.data().json) : null;
      const remote = remoteShared ? combineFromStorage(remoteShared, remoteTabs) : null;
      const remoteJson = remote ? JSON.stringify(remote) : null;

      let toWrite = data;
      if (merge && remote && base && remoteJson !== base) {
        try {
          toWrite = merge(JSON.parse(base), data, remote);
          result = { merged: toWrite };
        } catch { /* まとめられないときは、自分の内容で保存する */ }
      }
      const split = splitForStorage(toWrite);
      const sharedJson = JSON.stringify(split.shared);
      checkSize(sharedJson);

      for (const page of split.tabs) {
        const id = String(page.id);
        const json = JSON.stringify(page);
        checkSize(json);
        const snap = tabSnaps.get(id);
        if (!snap && !admin) continue; // 読めなかったタブは書かない
        const current = snap?.exists() ? snap.data() : null;
        const readers = admin ? expandReaders(normalizeAccess(page.access), groups) : current?.readers;
        if (!Array.isArray(readers)) continue; // 管理者でない人は、新しく指定したタブを作れない
        const sameReaders = Array.isArray(current?.readers) && current.readers.join("\n") === readers.join("\n");
        if (current && current.json === json && sameReaders) continue;
        tx.set(tabRef(id), { json, readers, updatedAt: serverTimestamp() });
      }
      // 指定を外した・消したタブ（管理者だけ）
      if (admin) {
        const keep = new Set(split.shared.pages.filter((p) => p.restricted === true).map((p) => String(p.id)));
        for (const [id, snap] of tabSnaps) if (snap.exists() && !keep.has(id)) tx.delete(tabRef(id));
      }
      if (!sharedSnap.exists() || sharedSnap.data().json !== sharedJson) {
        tx.set(sharedRef, { json: sharedJson, updatedAt: serverTimestamp() });
      }
      written = { json: JSON.stringify(toWrite), tabs: split.tabs.map((p) => String(p.id)) };
      if (result) result.json = written.json;
    });
  } catch (err) {
    if (err instanceof StorageError) throw err;
    throw new StorageError(describeError(err));
  }
  lastJson = written.json;
  knownTabs = new Set(written.tabs);
  if (!result) baseJson = lastJson;
  writeLocal(`data:${currentUser.uid}`, result ? result.merged : data);
  return result;
}

function checkSize(json) {
  if (json.length >= MAX_JSON_LENGTH) {
    throw new StorageError(t("error.tooLarge", { size: Math.ceil(json.length / 1000), max: MAX_JSON_LENGTH / 1000 }));
  }
}

/* ------------------------------------------------------------------ */
/* ほかの人（ほかの端末）の変更を受け取る                                   */
/* ------------------------------------------------------------------ */

let unsubscribers = [];

/**
 * ダッシュボードが Firestore で変わったら callback(data, json) を呼ぶ。
 * 自分の保存が戻ってきたもの・今の内容と同じものは呼ばない。
 * 画面に反映したら setBase(json) を呼ぶこと。
 */
export function watch(callback) {
  stopWatching();
  if (!isConfigured || !currentUser) return;
  if (isShared) {
    watchTeam(callback);
    return;
  }
  const off = fb.storeMod.onSnapshot(dashboardRef(), (snap) => {
    if (snap.metadata.hasPendingWrites || !snap.exists()) return;
    const json = snap.data().json;
    if (json === lastJson) return;
    let data;
    try { data = parseDashboard(snap); } catch { return; }
    lastJson = json;
    writeLocal(`data:${currentUser.uid}`, data);
    callback(data, json);
  }, () => { /* 通信が切れたなど。つながり直すと自動で再開する */ });
  unsubscribers.push(off);
}

/**
 * チーム：共有のダッシュボードと、読めるタブ（tabs/{ID}）の両方を見て、どれかが変わったら知らせる。
 * 共有のダッシュボードで新しく指定されたタブは、見始める（読めなければ、印のまま）。
 */
function watchTeam(callback) {
  let shared = null;
  const tabs = new Map(); // ID → 中身（読めないときは null）
  const tabOff = new Map();

  const emit = () => {
    if (!shared) return;
    const ids = stubIds(shared);
    if (ids.some((id) => !tabs.has(id))) return; // まだ届いていないタブがある
    const available = new Map([...tabs].filter(([, page]) => page));
    const data = combineFromStorage(shared, available);
    const json = JSON.stringify(data);
    if (json === lastJson) return;
    lastJson = json;
    knownTabs = new Set(available.keys());
    writeLocal(`data:${currentUser.uid}`, data);
    callback(data, json);
  };

  const syncTabs = () => {
    const ids = new Set(stubIds(shared));
    for (const [id, off] of tabOff) {
      if (ids.has(id)) continue;
      off();
      tabOff.delete(id);
      tabs.delete(id);
    }
    for (const id of ids) {
      if (tabOff.has(id)) continue;
      tabOff.set(id, fb.storeMod.onSnapshot(tabRef(id), (snap) => {
        if (snap.metadata.hasPendingWrites) return;
        let page = null;
        try { page = snap.exists() ? JSON.parse(snap.data().json) : null; } catch { /* 読めない */ }
        tabs.set(id, page);
        emit();
      }, () => {
        // 見られる人に入っていない
        tabs.set(id, null);
        emit();
      }));
    }
  };

  const off = fb.storeMod.onSnapshot(dashboardRef(), (snap) => {
    if (snap.metadata.hasPendingWrites || !snap.exists()) return;
    try { shared = parseDashboard(snap); } catch { return; }
    syncTabs();
    emit();
  }, () => { /* 通信が切れたなど。つながり直すと自動で再開する */ });
  unsubscribers.push(off, () => { for (const o of tabOff.values()) o(); tabOff.clear(); });
}

/** Firestore の今の内容を読み直す。画面の内容と同じなら null */
export async function fetchLatest() {
  if (!isConfigured || !currentUser) return null;
  const snap = await fb.storeMod.getDoc(dashboardRef());
  if (!snap.exists()) return null;
  if (isShared) {
    const data = await withTabs(parseDashboard(snap));
    const json = JSON.stringify(data);
    if (json === lastJson) return null;
    lastJson = json;
    return { data, json };
  }
  if (snap.data().json === lastJson) return null;
  const json = snap.data().json;
  lastJson = json;
  return { data: parseDashboard(snap), json };
}

export function stopWatching() {
  for (const off of unsubscribers) off();
  unsubscribers = [];
}

/* ------------------------------------------------------------------ */
/* エラーメッセージ                                                      */
/* ------------------------------------------------------------------ */

function describeError(err) {
  const code = err?.code || "";
  const email = currentUser?.email || t("error.thisAccount");
  switch (code) {
    case "permission-denied":
      return t("error.permissionDenied", { email });
    case "unavailable":
      return t("error.unavailable");
    case "not-found":
    case "failed-precondition":
      return t("error.noDatabase");
    case "auth/unauthorized-domain":
      return t("error.unauthorizedDomain", { host: location.hostname });
    case "auth/popup-blocked":
      return t("error.popupBlocked");
    case "auth/operation-not-allowed":
      return t("error.googleDisabled");
    case "auth/configuration-not-found":
      return t("error.authNotStarted");
    case "auth/invalid-api-key":
    case "auth/api-key-not-valid.-please-pass-a-valid-api-key.":
      return t("error.invalidApiKey");
    case "auth/network-request-failed":
      return t("error.network");
    default:
      return t("error.unknown", { detail: code || err?.message || t("error.unknownDetail") });
  }
}
