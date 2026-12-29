import type { Conflict, Missing, RecordTable } from "./account-sync";
import { dateLabel, fa } from "./format";
import { INVITE_MINUTES, NOTICES, type CodeKind, type CodeProblem } from "./sync-box";
import type { SyncProblem, SyncStatus } from "./sync-client";

/**
 * Every Persian word of the sync screens, for web and phone. "تو", short verbs, no terms of art: the learner reads about
 * a server, a code and devices, never about keys, tokens or packages. English words stay out of the sentences.
 */
export const SYNC_TEXT = {
  title: "همگام‌سازی دستگاه‌ها",
  /** In the list of settings. */
  about: "کارت‌ها و پاسخ‌هایت روی همهٔ دستگاه‌های خودت",
  intro: "کارت‌ها، مرورها، پاسخ‌ها، گفت‌وگوها، عکس‌ها و صداها بین دستگاه‌های خودت یکی می‌شوند. پیش از رفتن روی همین دستگاه قفل می‌شوند و سرور نمی‌تواند آن‌ها را بخواند.",
  /** What does not travel, and what the server can see. */
  limits: "کلید هوش مصنوعی همگام نمی‌شود. سرور فقط نام دستگاه‌ها، زمان اتصال و حجم داده را می‌بیند.",
  /** The first lines of the settings screen while this device is connected. */
  lead: "کارت‌ها، جواب‌ها و گفت‌وگوهایت روی دستگاه‌های خودت هستند و قفل‌شده روی سرور خودت. متن یا عکس فقط وقتی برای هوش مصنوعی می‌رود که خودت دکمه‌اش را بزنی.",
  open: "باز کردن همگام‌سازی",
  /** The web app that runs with its own server and admin has no sync. */
  notHere: "همگام‌سازی در این نشانی کار نمی‌کند. برنامه را از نشانی سرور همگام‌سازی خودت باز کن.",
  nothingYet: "تا وصل نکنی، چیزی از این دستگاه بیرون نمی‌رود.",

  connect: {
    title: "وصل کردن این دستگاه",
    deviceName: "نام این دستگاه",
    deviceNameHelp: "در فهرست دستگاه‌ها با این نام دیده می‌شود.",
    noName: "برای این دستگاه یک نام بنویس.",
    address: "نشانی سرور",
    addressHelp: "نشانی سرور خودت، مثل نمونهٔ داخل کادر.",
    /** Three ways, each with its own form. */
    withCode: "دستگاه دیگری دارم که وصل است",
    first: "این اولین دستگاه است",
    withRecovery: "فقط کد بازیابی را دارم",
    withCodeHelp: "در دستگاه دیگر، همین صفحه را باز کن و «وصل کردن دستگاه تازه» را بزن. بعد کد را اینجا وارد کن.",
    firstHelp: "کد راه‌اندازی را هنگام ساختن سرور ذخیره کرده‌ای.",
    recoveryHelp: "همان کدی که نوشتی و جای امنی گذاشتی.",
    code: "کد اتصال یا پیوند آن",
    setupCode: "کد راه‌اندازی",
    recoveryCode: "کد بازیابی",
    submit: "وصل کن",
    busy: "دارد وصل می‌شود…",
    /** Before anything is sent. The app shows the address between these two. */
    askTitle: "به این سرور وصل شوی؟",
    askText: "کارت‌ها، پاسخ‌ها، گفت‌وگوها، عکس‌ها و صداهای این دستگاه قفل می‌شوند و به این سرور می‌روند. داده‌های دستگاه‌های دیگرت هم به اینجا می‌آیند.",
    askYes: "وصل کن",
    done: "وصل شد.",
    /** From `look`, before anything else is sent. */
    noServer: "در این نشانی سرور همگام‌سازی پیدا نشد. اگر سرور را تازه ساخته‌ای، چند دقیقه بعد دوباره امتحان کن.",
    noSetupCode: "این سرور هنوز کد راه‌اندازی ندارد. اول آن را در تنظیمات سرور بگذار.",
    notSetUp: "این سرور هنوز راه نیفتاده است. اولین دستگاه را با کد راه‌اندازی وصل کن.",
    unfinished: "جواب سرور نرسید. همان نشانی و کد را دوباره بفرست تا کار تمام شود.",
    notOurCode: "این کد مال اتصال دستگاه نیست. در دستگاه دیگر «وصل کردن دستگاه تازه» را بزن.",
  },

  recovery: {
    title: "کد بازیابی",
    show: "این کد را همین حالا بنویس و جایی بیرون از این دستگاه نگه دار.",
    warning: "اگر همهٔ دستگاه‌هایت را از دست بدهی، فقط با این کد به داده‌هایت می‌رسی. ما این کد را نداریم. هر کس این کد و نشانی سرور را داشته باشد، می‌تواند داده‌هایت را بخواند.",
    copy: "کپی کد",
    copied: "کپی شد. آن را جای امنی بگذار.",
    notCopied: "کپی نشد. کد را با دست بنویس.",
    written: "نوشتم",
    /** Shown before it goes away for good. */
    writtenTitle: "کد را نوشتی؟",
    writtenText: "بعد از این، کد دیگر نشان داده نمی‌شود. اگر گمش کنی، می‌توانی کد تازه بسازی.",
    writtenYes: "بله، نوشتم",
    makeNew: "ساختن کد بازیابی تازه",
    makeNewTitle: "کد بازیابی تازه بسازی؟",
    makeNewText: "کد قبلی دیگر کار نمی‌کند. کد تازه را باید بنویسی.",
    makeNewYes: "بساز",
    /** `newCodeNeeded` */
    elsewhereTitle: "کد بازیابی عوض شده است",
    elsewhere: "کد بازیابی تازه‌ای ساخته شده و کد قبلی دیگر کار نمی‌کند. اگر خودت آن را در دستگاه دیگری ساخته‌ای، مشکلی نیست. اگر نه، فهرست دستگاه‌ها را ببین، هر کدام را که نمی‌شناسی حذف کن و کد تازه بساز.",
    mine: "خودم ساختم",
    notMine: "کار من نبود",
  },

  devices: {
    title: "دستگاه‌ها",
    current: "همین دستگاه",
    onlyWords: "فقط واژه می‌فرستد",
    add: "وصل کردن دستگاه تازه",
    addAgain: "ساختن کد دیگر",
    inviteHelp: "در دستگاه تازه، همین صفحه را باز کن و این کد را وارد کن.",
    /** The phone's own Camera app opens the link. There is no scanner in the app. */
    qrHelp: "اگر دستگاه تازه گوشی است و این برنامه را دارد، دوربین خود گوشی را روی این تصویر بگیر و پیوند را باز کن.",
    qrLabel: "کد تصویری برای وصل کردن دستگاه تازه",
    inviteWarning: `این کد ${fa(INVITE_MINUTES)} دقیقه کار می‌کند. آن را به کسی نشان نده. هر کس زودتر واردش کند، به همهٔ داده‌هایت می‌رسد.`,
    copyLink: "کپی پیوند اتصال",
    linkCopied: "پیوند کپی شد. فقط برای دستگاه خودت بفرستش.",
    linkNotCopied: "پیوند کپی نشد. کد را با دست وارد کن.",
    close: "بستن کد",
    inviteOver: "زمان این کد تمام شد. اگر لازم است، کد دیگری بساز.",
    /** With `new_code_needed`. */
    anywayTitle: "با وجود این، دستگاه تازه وصل کنی؟",
    anywayText: "کد بازیابی عوض شده است. اگر کار خودت نبوده، اول فهرست دستگاه‌ها را ببین.",
    anywayYes: "کد بساز",
    remove: "حذف",
    removeYes: "حذف کن",
    removeText: "این دستگاه دیگر همگام نمی‌شود. هر چه الان روی آن است همان‌جا می‌ماند.",
    /** For a stolen or unknown device: removes it and makes a new recovery code. */
    lockOut: "گم شده یا نمی‌شناسم",
    lockOutText: "این دستگاه حذف می‌شود و کد بازیابی تازه‌ای می‌گیری. بعد دوباره فهرست را نگاه کن.",
    lockOutYes: "حذف کن و کد تازه بساز",
    removed: "دستگاه حذف شد.",
    noList: "فهرست دستگاه‌ها نیامد.",
    again: "دوباره",
  },

  sync: {
    now: "همین حالا همگام کن",
    running: "دارد همگام می‌شود…",
    never: "هنوز همگام نشده است.",
    allSent: "همه‌چیز همگام است.",
    seen: "دیدم",
    restarting: "جواب سرور نرسید و معلوم نیست قفل داده‌ها عوض شد یا نه. همگام‌سازی بعدی این را روشن می‌کند. اگر عوض نشده بود، دوباره امتحان کن.",
  },

  disconnect: {
    button: "قطع همگام‌سازی این دستگاه",
    title: "همگام‌سازی این دستگاه قطع شود؟",
    text: "هر چه الان روی این دستگاه است می‌ماند. کار تازه‌اش دیگر به دستگاه‌های دیگر نمی‌رسد.",
    /** Added when this is the only device, or when changes still wait. */
    codeFirst: "کد بازیابی را هنوز ننوشته‌ای. اگر این تنها دستگاه وصل است، اول آن را بنویس.",
    yes: "قطع کن",
    done: "همگام‌سازی این دستگاه قطع شد. داده‌هایت سر جایشان هستند.",
    removedTitle: "این دستگاه دیگر وصل نیست",
    removed: "این دستگاه از فهرست حذف شده یا سرور خالی شده است. همهٔ داده‌هایت هنوز روی همین دستگاه است. می‌توانی دوباره وصلش کنی.",
  },

  /** After a stolen device: `lockOut`, the list once more, a new code on paper, a sync, and only then this. */
  restart: {
    title: "یک قدم دیگر برای دستگاه گم‌شده",
    steps: "فهرست دستگاه‌ها را دوباره ببین. اگر همه را می‌شناسی و کد تازه را نوشته‌ای، قفل داده‌ها را هم عوض کن.",
    help: "سرور خالی می‌شود و داده‌های این دستگاه با قفل تازه دوباره به آن می‌روند. دستگاه‌های دیگرت را باید دوباره وصل کنی. داده‌هایشان روی خودشان می‌ماند.",
    button: "عوض کردن قفل داده‌ها",
    askTitle: "قفل داده‌ها عوض شود؟",
    yes: "عوض کن",
    lostTitle: "این‌ها هنوز به این دستگاه نرسیده‌اند",
    lostText: "اگر ادامه بدهی، از سرور پاک می‌شوند. شاید فقط روی سرور مانده باشند.",
    lostYes: "با این حال عوض کن",
    syncFirst: "اول باید این دستگاه کامل همگام شود. بعد دوباره امتحان کن.",
    done: "قفل داده‌ها عوض شد. کد بازیابی تازه را بنویس و دستگاه‌های دیگرت را دوباره وصل کن.",
    later: "الان نه",
  },

  /** Things are gone here. Nothing travels until the learner has chosen. */
  question: {
    title: "این‌ها از این دستگاه حذف شده‌اند",
    text: "تا انتخاب نکنی، چیزی همگام نمی‌شود.",
    restore: "برگردان",
    restoreHelp: "از دستگاه‌های دیگرت به اینجا برمی‌گردند.",
    remove: "همه‌جا حذف کن",
    removeHelp: "از همهٔ دستگاه‌هایت حذف می‌شوند و برنمی‌گردند.",
    askTitle: "از همهٔ دستگاه‌ها حذف شود؟",
    askYes: "همه‌جا حذف کن",
  },

  conflicts: {
    title: "نوشته‌هایی که جایشان عوض شد",
    text: "یک چیز را در دو دستگاه تغییر داده‌ای. نوشتهٔ تازه‌تر ماند. اگر متن کنار رفته را می‌خواهی، از همین‌جا برش دار.",
    kept: "ماند",
    dropped: "کنار رفت",
    deleted: "در دستگاه دیگری حذف شده است",
    seen: "دیدم، پاکشان کن",
  },

  /** "Delete everything" and backup files while this device is connected. */
  wipe: {
    text: "اول همگام‌سازی این دستگاه قطع می‌شود. دستگاه‌های دیگر و سرور تغییر نمی‌کنند.",
  },
  backup: {
    title: "این فایل به داده‌هایت اضافه شود؟",
    text: "چون این دستگاه همگام می‌شود، چیزی پاک نمی‌شود. چیزهایی که در فایل هست اضافه می‌شود و به دستگاه‌های دیگرت هم می‌رسد.",
    yes: "اضافه کن",
    done: "فایل با داده‌های همهٔ دستگاه‌هایت یکی شد.",
    /** The sync stopped before the file was joined. Nothing of the learner's was replaced. */
    noNetwork: "فایل هنوز اضافه نشده است، چون به سرور نرسید. وقتی اینترنت وصل شد، همین فایل را دوباره انتخاب کن.",
    /** Things are gone here, so the file waits for an answer. Then come `question.askTitle` and `question.removeHelp` for "no". */
    askTitle: "اول این‌ها برگردند؟",
    askText: "این‌ها از این دستگاه حذف شده‌اند ولی روی دستگاه‌های دیگرت هستند:",
    askNo: "نه",
    cancelled: "فایل اضافه نشد و چیزی عوض نشد.",
    failed: "فایل اضافه نشد. دوباره امتحان کن.",
  },
} as const;

/** For an error that is not a `SyncError`. Never show or log the error itself: it could hold the learner's text. */
export const SYNC_FAILED = "همگام‌سازی انجام نشد. داده‌هایت روی همین دستگاه است. دوباره امتحان کن.";

/** Why a step or the last sync stopped. `by` is the device in `already_used`. */
export function syncProblem(code: SyncProblem, by?: string): string {
  switch (code) {
    case "no_network": return "به سرور نرسید. اینترنت و نشانی سرور را ببین. کار تازه‌ات روی همین دستگاه می‌ماند.";
    case "server_busy": return NOTICES.server_busy;
    case "daily_limit": return NOTICES.daily_limit;
    case "server_full": return NOTICES.full;
    case "too_large": return NOTICES.file_too_large;
    case "wrong_address": return "این نشانی درست نیست. باید با https شروع شود و چیزی بعد از نام سرور نداشته باشد.";
    case "wrong_code": return "این کد درست نیست. دوباره نگاهش کن.";
    case "not_allowed": return "سرور این کد را قبول نکرد. کد و نشانی را دوباره ببین.";
    case "missing": return "سرور این مورد را پیدا نکرد. اگر کد اتصال وارد کرده‌ای، در دستگاه دیگر کد تازه بساز.";
    case "expired": return "زمان این کد تمام شده است. در دستگاه دیگر کد تازه بساز.";
    case "already_used": return by
      ? `با این کد دستگاه «${by}» وصل شده است. اگر آن را نمی‌شناسی، همین حالا از فهرست دستگاه‌ها حذفش کن.`
      : "این کد قبلاً استفاده شده است. در دستگاه دیگر کد تازه بساز.";
    case "already_set_up": return "این سرور قبلاً راه افتاده است. از دستگاه دیگرت کد اتصال بگیر یا کد بازیابی را وارد کن.";
    case "already_connected": return "این دستگاه همین حالا وصل است.";
    case "too_many": return "جا برای مورد تازه نیست. دستگاهی را که دیگر لازم نداری از فهرست حذف کن یا چند دقیقه صبر کن.";
    case "not_connected": return SYNC_TEXT.disconnect.removed;
    case "vault_changed": return "چیزی همین حالا از دستگاه دیگری عوض شد. فهرست دستگاه‌ها را ببین و دوباره امتحان کن.";
    case "new_code_needed": return SYNC_TEXT.recovery.elsewhere;
    case "update_app": case "newer_box": return "یک دستگاه دیگر نسخهٔ تازه‌تری دارد. این برنامه را به‌روز کن تا همگام‌سازی ادامه پیدا کند.";
    case "no_crypto": return "این مرورگر یا دستگاه نمی‌تواند داده‌ها را قفل کند، پس همگام‌سازی در آن کار نمی‌کند.";
    case "cannot_open": case "damaged": return "بخشی از داده‌ها باز نشد. چیزی از این دستگاه پاک نشده است. دوباره همگام کن.";
    case "invalid": return "سرور این درخواست را نفهمید. برنامه و سرور را به‌روز کن و دوباره امتحان کن.";
  }
}

export const CODE_NAMES: Record<CodeKind, string> = {
  setup: SYNC_TEXT.connect.setupCode, recovery: SYNC_TEXT.recovery.title, connect_full: "کد اتصال", connect_words: "کد اتصال افزونه",
};
const list = (items: string[]) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join("، ")} و ${items.at(-1)}`);

/** What is wrong with a typed code or a pasted link, from `readCode` and `readLink`. Nothing has been sent yet. */
export function codeProblem(p: CodeProblem | { why: "not_a_link" | "address" }): string {
  switch (p.why) {
    case "empty": return "کد را وارد کن.";
    case "length": return `کد کامل نیست. باید ${fa(5)} گروه ${fa(6)} حرفی باشد.`;
    case "letters": case "typo": return `گروه ${list(p.groups.map(fa))} کد درست نیست. گروه‌ها را از چپ بشمار.`;
    case "other_kind": return `این ${CODE_NAMES[p.kind]} است و اینجا به کار نمی‌آید.`;
    case "not_a_link": return SYNC_TEXT.connect.notOurCode;
    case "address": return syncProblem("wrong_address");
  }
}

const THINGS: Record<RecordTable, string> = {
  decks: "دسته", cards: "کارت", reviews: "مرور", situations: "موقعیت", exercises: "پرسش", attempts: "پاسخ", errors: "خطا", occurrences: "نمونهٔ خطا",
  chats: "گفت‌وگو", messages: "پیام", words: "واژهٔ دیده‌شده", known: "واژهٔ بلد", hidden: "محتوای حذف‌شده", settings: "تنظیم",
};
/** "۱۲ کارت از ۴۰" for each kind of thing that is gone. */
export const missingLines = (q: Missing): string[] =>
  (Object.entries(q) as [RecordTable, { gone: number; of: number }][]).map(([t, x]) => `${fa(x.gone)} ${THINGS[t]} از ${fa(x.of)}`);

/** What `restart` found on the server and not here. */
export function lostLines(l: { readAgain: boolean; packages: unknown[]; files: unknown[]; words: { waiting: number; more: boolean } }): string[] {
  const out: string[] = [];
  if (l.packages.length || l.readAgain) out.push("تغییرهایی از دستگاه‌های دیگر");
  if (l.files.length) out.push(`${fa(l.files.length)} عکس یا صدا`);
  if (l.words.waiting || l.words.more) out.push(`${fa(l.words.waiting)} واژه${l.words.more ? " یا بیشتر" : ""} از افزونه`);
  return out;
}

/** "کارت", "پیام": where a text that lost belongs. */
export const conflictLabel = (c: Conflict) => THINGS[c.table];
/** Texts for reading, with the marks of card text in them. A card has all its sides, one under the other. */
export function conflictText(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number") return fa(value);
  if (value && typeof value === "object") return Object.values(value).map(conflictText).filter(Boolean).join("\n");
  return "";
}

/** In a browser the app can only use the server it was opened from. */
export const otherServer = (address: string) => `این کد مال سرور دیگری است. نشانی \u2068${address}\u2069 را در مرورگر باز کن و آنجا وصل شو.`;
export const askConnect = (address: string) => `نشانی سرور: \u2068${address}\u2069. ${SYNC_TEXT.connect.askText}`;
export const lastSyncedLine = (s: Pick<SyncStatus, "lastSynced">) => (s.lastSynced ? `آخرین همگام‌سازی: ${dateLabel(s.lastSynced)}` : SYNC_TEXT.sync.never);
export const lastSeenLine = (iso: string) => `آخرین اتصال: ${dateLabel(iso)}`;
export const removeTitle = (name: string) => `«${name}» حذف شود؟`;

/**
 * The quiet lines under "last synced". The question, a new recovery code, conflicts and `removed` are not here: they need
 * a button, so they have their own place.
 */
export function syncNotes(s: SyncStatus): string[] {
  const out: string[] = [];
  if (s.unfinished) out.push(s.unfinished === "claim" ? SYNC_TEXT.connect.unfinished : SYNC_TEXT.sync.restarting);
  if (s.problem && s.problem !== "server_full" && !(s.problem === "not_connected" && s.connection === "removed")) out.push(syncProblem(s.problem));
  if (s.storage !== "fine") out.push(NOTICES[s.storage]);
  if (s.connection !== "connected") return out;
  if (s.waiting) out.push(`${fa(s.waiting)} تغییر هنوز به سرور نرسیده است.`);
  if (s.filesOnlyHere) out.push(`${fa(s.filesOnlyHere)} عکس یا صدا برای همگام‌سازی مناسب نیست و فقط روی همین دستگاه است.`);
  if (s.unreadable) out.push(`${fa(s.unreadable)} بخش از داده‌ها در این نسخه باز نشد. برنامه را به‌روز کن.`);
  if (s.clockWarning) out.push("ساعت یکی از دستگاه‌هایت بیش از یک روز جلو یا عقب است. ساعت و تاریخشان را درست کن.");
  return out;
}
