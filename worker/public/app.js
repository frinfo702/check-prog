const ROWS = ["A", "B", "C", "D", "E"];
const COLS = Array.from({ length: 10 }, (_, i) => i + 1);
const STORAGE_KEY = "f1.seat.v1";
const LANG_KEY = "f1.lang.v1";
const LEGEND_KEY = "f1.legend.v1";
const LANGS = ["ja", "zh", "en"];

// Which TA covers which seats. A bare desk means both halves; "2D:r" is one half.
const TAS = [
  ["Li", "#80b1d3", ["1A", "1B", "1C", "2A"]],
  ["Zhang", "#fdb462", ["2B", "2C", "3C", "2D:r"]],
  ["Maeda", "#b3de69", ["1D", "1E", "2E", "2D:l"]],
  ["Furukawa", "#fccde5", ["3A", "3B", "4A", "4B"]],
  ["Yoshida", "#8dd3c7", ["4C", "5C", "5D", "4D:r"]],
  ["Okuyama", "#bebada", ["3D", "3E", "4E", "4D:l"]],
  ["Miyano", "#ffed6f", ["5A", "5B", "6A", "6B"]],
  ["Kawamoto", "#fb8072", ["6C", "6D", "7B", "7C"]],
  ["Arai", "#e5c494", ["5E", "6E", "7D", "7E"]],
  ["Ikegami", "#ccebc5", ["7A", "8A", "9A", "8B"]],
  ["Shiba", "#bc80bd", ["8C", "9B", "9C", "9D:r"]],
  ["Wakahara", "#9ecae1", ["8D", "8E", "9E", "9D:l"]],
];
const TA_OF = new Map(
  TAS.flatMap(([name, color, seats]) =>
    seats.flatMap((seat) =>
      (seat.includes(":") ? [seat] : [`${seat}:l`, `${seat}:r`]).map((key) => [
        key,
        { name, color },
      ]),
    ),
  ),
);

const I18N = {
  ja: {
    "app.code": "プログラミング演習1（F1）",
    "header.info": "学籍番号の扱いについて",
    "header.repo": "GitHub リポジトリ",
    "lang.label": "表示言語",
    "room.window": "窓側",
    "room.corridor": "廊下側",
    "map.label": "座席表",
    "flag.question": "質問",
    "flag.check": "チェック",
    "legend.toggle": "担当TA",
    "legend.label": "TA と色の対応",
    "form.id": "学籍番号",
    "form.show": "自分の席を表示",
    "form.reset": "学籍番号を入力し直す",
    "seat.label": "あなたの席",
    "ta.text": "あなたのチェック担当TAは {name} さんです",
    "side.left": "左",
    "side.right": "右",
    "action.question": "質問で呼ぶ",
    "action.check": "チェックで呼ぶ",
    "action.withdraw": "取り下げ",
    "status.question": "質問",
    "status.check": "チェック",
    "status.join": " と ",
    "status.text":
      "この席は {kinds} で呼び出し中です。あなたは {rank} 番目です。",
    "info.title": "学籍番号の扱い",
    "info.p1":
      "学籍番号は、あなたの席を照合するためだけに使います。サーバーには保存しません。",
    "info.p2": "他の学生に、あなたの学籍番号が見えることはありません。",
    "info.p3":
      "学籍番号はMoodleから取得したもので、この授業の運営以外には使用しません。",
    "info.p4":
      "入力した学籍番号は、このブラウザの中に暗号化して保存され、次回の入力が不要になります。",
    "info.close": "閉じる",
    "error.notFound":
      "学籍番号が見つかりません。入力した番号を確認してください。",
    "error.invalid": "学籍番号は数字で入力してください。",
  },
  zh: {
    "app.code": "程序设计实践1 (F1)",
    "header.info": "关于学号的使用",
    "header.repo": "GitHub 仓库",
    "lang.label": "显示语言",
    "room.window": "靠窗",
    "room.corridor": "靠走廊",
    "map.label": "座位表",
    "flag.question": "提问",
    "flag.check": "检查",
    "legend.toggle": "负责助教",
    "legend.label": "助教与颜色的对应",
    "form.id": "学号",
    "form.show": "显示我的座位",
    "form.reset": "重新输入学号",
    "seat.label": "你的座位",
    "ta.text": "你的检查负责助教是 {name}",
    "side.left": "左",
    "side.right": "右",
    "action.question": "呼叫助教提问",
    "action.check": "呼叫助教检查",
    "action.withdraw": "撤销呼叫",
    "status.question": "提问",
    "status.check": "检查",
    "status.join": "和",
    "status.text": "该座位正在呼叫助教，请求{kinds}。你在队列中排第 {rank} 位。",
    "info.title": "学号的使用",
    "info.p1": "学号仅用于查找你的座位，不会保存在服务器上。",
    "info.p2": "其他学生无法看到你的学号。",
    "info.p3": "学号来自 Moodle，仅用于本课程的运营。",
    "info.p4": "输入的学号会加密保存在此浏览器中，下次无需再次输入。",
    "info.close": "关闭",
    "error.notFound": "找不到该学号。请确认输入的号码。",
    "error.invalid": "学号请使用数字输入。",
  },
  en: {
    "app.code": "Programming Exercise 1 (F1)",
    "header.info": "How your student ID is used",
    "header.repo": "GitHub repository",
    "lang.label": "Display language",
    "room.window": "Window side",
    "room.corridor": "Corridor side",
    "map.label": "Seat map",
    "flag.question": "Question",
    "flag.check": "Review",
    "legend.toggle": "Assigned TA",
    "legend.label": "Which color belongs to which TA",
    "form.id": "Student ID",
    "form.show": "Show my seat",
    "form.reset": "Enter a different student ID",
    "seat.label": "Your seat",
    "ta.text": "Your review TA is {name}",
    "side.left": "Left",
    "side.right": "Right",
    "action.question": "Call for a question",
    "action.check": "Call for a review",
    "action.withdraw": "Withdraw",
    "status.question": "a question",
    "status.check": "a review",
    "status.join": " and ",
    "status.text":
      "This seat is calling for {kinds}. You are number {rank} in the queue.",
    "info.title": "How your student ID is used",
    "info.p1":
      "Your student ID is used only to find your seat. It is never stored on the server.",
    "info.p2": "Other students cannot see your student ID.",
    "info.p3":
      "Your student ID comes from Moodle and is used only to run this course.",
    "info.p4":
      "The ID you enter is stored encrypted in this browser, so you will not need to enter it next time.",
    "info.close": "Close",
    "error.notFound":
      "Student ID not found. Please verify the number you entered.",
    "error.invalid": "Please enter your student ID using digits.",
  },
};

const mapEl = document.getElementById("map");
const errEl = document.getElementById("err");
const idForm = document.getElementById("idForm");
const sidInput = document.getElementById("sid");
const meEl = document.getElementById("me");
const myDeskEl = document.getElementById("myDesk");
const mySideEl = document.getElementById("mySide");
const myTaEl = document.getElementById("myTa");
const statusEl = document.getElementById("status");
const taToggle = document.getElementById("taToggle");
const taLegend = document.getElementById("taLegend");
const taList = document.getElementById("taList");
const langSwitches = [...document.querySelectorAll(".lang")];
const langButtons = [...document.querySelectorAll("[data-lang]")];

const SIDES = [
  { key: "l", className: "left" },
  { key: "r", className: "right" },
];

let lang = "ja";
let errorKey = null;
let studentId = null;
let mySeat = null;
let raised = {};
let ws = null;

for (const row of ROWS) {
  for (const col of COLS) {
    const desk = `${col}${row}`;
    const el = document.createElement("div");
    el.className = "desk";
    if (col === 10) el.classList.add("ta-seat");
    el.dataset.desk = desk;
    // Each desk is split into a left and a right seat
    el.innerHTML = `<span class="half left" aria-hidden="true"><span class="order"></span></span><span class="half right" aria-hidden="true"><span class="order"></span></span>`;
    el.querySelectorAll(".half").forEach((half, i) => {
      const ta = TA_OF.get(`${desk}:${i ? "r" : "l"}`);
      if (ta) half.style.setProperty("--ta", ta.color);
    });
    mapEl.append(el);
  }
}

for (const [name, color] of TAS) {
  const item = document.createElement("li");
  const swatch = document.createElement("span");
  swatch.className = "ta-swatch";
  swatch.setAttribute("aria-hidden", "true");
  swatch.style.setProperty("--ta", color);
  const label = document.createElement("span");
  label.className = "ta-name";
  label.textContent = name;
  item.append(swatch, label);
  taList.append(item);
}

function showLegend(open) {
  taLegend.hidden = !open;
  taToggle.setAttribute("aria-expanded", String(open));
}

try {
  showLegend(localStorage.getItem(LEGEND_KEY) === "1");
} catch {
  showLegend(false);
}

taToggle.addEventListener("click", () => {
  const open = taLegend.hidden;
  showLegend(open);
  try {
    localStorage.setItem(LEGEND_KEY, open ? "1" : "0");
  } catch {
    // The legend still toggles for this page view without storage
  }
});

/** A missing translation falls back to Japanese, which is always complete. */
function t(key, vars) {
  const raw = I18N[lang]?.[key] ?? I18N.ja[key] ?? key;
  if (!vars) return raw;
  return raw.replace(/\{(\w+)\}/g, (_, name) => vars[name] ?? "");
}

/**
 * Call order within each TA's group: first call first; the seat key keeps
 * equal timestamps stable.
 */
function orderedCalls() {
  const counts = new Map();
  return Object.entries(raised)
    .sort(
      ([seatA, a], [seatB, b]) =>
        (a.raisedAt ?? 0) - (b.raisedAt ?? 0) || seatA.localeCompare(seatB),
    )
    .map(([seat, call]) => {
      const ta = TA_OF.get(seat)?.name;
      const rank = (counts.get(ta) ?? 0) + 1;
      counts.set(ta, rank);
      return { seat, call, rank };
    });
}

function sideLabel(side) {
  if (side === "l") return t("side.left");
  if (side === "r") return t("side.right");
  return "";
}

/** Words used inside the "calling for ..." sentence, where English needs articles. */
function statusKinds(state) {
  return [
    state.question && t("status.question"),
    state.check && t("status.check"),
  ]
    .filter(Boolean)
    .join(t("status.join"));
}

function storedLang() {
  try {
    return localStorage.getItem(LANG_KEY);
  } catch {
    return null;
  }
}

/** Saved choice first, then the browser's preferred language. */
function detectLang() {
  const saved = storedLang();
  if (LANGS.includes(saved)) return saved;
  for (const tag of navigator.languages ?? [navigator.language]) {
    const code = String(tag).toLowerCase();
    if (code.startsWith("zh")) return "zh";
    if (code.startsWith("ja")) return "ja";
    if (code.startsWith("en")) return "en";
  }
  return "ja";
}

/** Leave every unchanged text node alone. */
function setText(el, text) {
  if (el.textContent !== text) el.textContent = text;
}

function render() {
  const queue = orderedCalls();
  const rankOf = new Map(queue.map((item) => [item.seat, item.rank]));

  for (const el of mapEl.children) {
    for (const { key, className } of SIDES) {
      const half = el.querySelector(`.half.${className}`);
      const seat = `${el.dataset.desk}:${key}`;
      const state = raised[seat];
      half.classList.toggle("q", Boolean(state?.question));
      half.classList.toggle("c", Boolean(state?.check));
      half.classList.toggle("mine", seat === mySeat);
      // The call order is the only thing drawn on a called seat
      setText(
        half.querySelector(".order"),
        state ? String(rankOf.get(seat)) : "",
      );
    }
  }

  if (mySeat) {
    const [desk, side] = mySeat.split(":");
    setText(myDeskEl, desk);
    setText(mySideEl, sideLabel(side));
    const ta = TA_OF.get(mySeat);
    setText(myTaEl, ta ? t("ta.text", { name: ta.name }) : "");
  }

  const mine = mySeat ? queue.find((item) => item.seat === mySeat) : null;
  setText(
    statusEl,
    mine
      ? t("status.text", {
          kinds: statusKinds(mine.call),
          rank: mine.rank,
        })
      : "",
  );
}

/** Translates the static markup; render() covers text built at runtime. */
function applyI18n() {
  document.title = t("app.code");
  for (const el of document.querySelectorAll("[data-i18n]")) {
    el.textContent = t(el.dataset.i18n);
  }
  for (const el of document.querySelectorAll("[data-i18n-aria-label]")) {
    el.setAttribute("aria-label", t(el.dataset.i18nAriaLabel));
  }
  for (const el of document.querySelectorAll("[data-i18n-title]")) {
    el.title = t(el.dataset.i18nTitle);
  }
  if (errorKey) errEl.textContent = t(errorKey);
  render();
}

function setLang(next, { persist = true, animate = true } = {}) {
  if (!LANGS.includes(next)) return;
  lang = next;
  if (persist) {
    try {
      localStorage.setItem(LANG_KEY, next);
    } catch {
      // Language still works for this page view without storage
    }
  }
  document.documentElement.lang = next;
  // Skip the thumb slide on the first paint, when the default was guessed
  if (!animate) {
    for (const switcher of langSwitches) {
      switcher.classList.add("no-transition");
    }
  }
  for (const switcher of langSwitches) switcher.dataset.active = next;
  for (const button of langButtons) {
    button.setAttribute("aria-pressed", String(button.dataset.lang === next));
  }
  applyI18n();
  if (!animate) {
    void document.body.offsetWidth;
    for (const switcher of langSwitches) {
      switcher.classList.remove("no-transition");
    }
  }
}

function showError(key) {
  errorKey = key;
  errEl.textContent = key ? t(key) : "";
}

function connect() {
  const proto = location.protocol === "https:" ? "wss" : "ws";
  ws = new WebSocket(`${proto}://${location.host}/ws`);
  ws.addEventListener("message", (event) => {
    const msg = JSON.parse(event.data);
    if (msg.type === "state") {
      raised = msg.raised;
      render();
    } else if (msg.type === "error") {
      // The classroom only reports unknown student IDs over the socket
      showError("error.notFound");
    }
  });
  ws.addEventListener("close", () => {
    ws = null;
    setTimeout(connect, 2000);
  });
}

function send(msg) {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
}

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("f1", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("keys");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withStore(mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("keys", mode);
    const request = fn(tx.objectStore("keys"));
    tx.oncomplete = () => resolve(request?.result);
    tx.onerror = () => reject(tx.error);
  });
}

/** Keep the non-extractable key in IndexedDB and only the ciphertext in localStorage. */
async function getKey() {
  const key = await withStore("readonly", (store) => store.get("main"));
  if (key) return key;
  const created = await crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  await withStore("readwrite", (store) => store.put(created, "main"));
  return created;
}

const toBase64 = (bytes) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (text) =>
  Uint8Array.from(atob(text), (char) => char.charCodeAt(0));

async function saveId(id) {
  try {
    const key = await getKey();
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const cipher = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      key,
      new TextEncoder().encode(id),
    );
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ iv: toBase64(iv), ct: toBase64(new Uint8Array(cipher)) }),
    );
  } catch {
    // Failing to save does not affect lookup or raising a hand
  }
}

async function loadId() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return null;
  try {
    const { iv, ct } = JSON.parse(raw);
    const key = await getKey();
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromBase64(iv) },
      key,
      fromBase64(ct),
    );
    return new TextDecoder().decode(plain);
  } catch {
    return null;
  }
}

async function lookup(id) {
  showError(null);
  const res = await fetch("/api/lookup", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ student_id: id }),
  });
  if (!res.ok) {
    showError("error.notFound");
    return;
  }
  const { desk, side } = await res.json();
  studentId = id;
  mySeat = `${desk}:${side}`;
  myDeskEl.textContent = desk;
  mySideEl.textContent = sideLabel(side);
  idForm.hidden = true;
  meEl.hidden = false;
  saveId(id);
  render();
}

idForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const value = sidInput.value.trim();
  if (!/^\d{6,20}$/.test(value)) {
    showError("error.invalid");
    return;
  }
  lookup(value);
});

for (const button of langButtons) {
  button.addEventListener("click", () => setLang(button.dataset.lang));
}

document.getElementById("raiseQuestion").addEventListener("click", () =>
  send({ type: "raise", student_id: studentId, kind: "question" }),
);
document.getElementById("raiseCheck").addEventListener("click", () =>
  send({ type: "raise", student_id: studentId, kind: "check" }),
);
document.getElementById("withdraw").addEventListener("click", () =>
  send({ type: "withdraw", student_id: studentId }),
);

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Wait until a withdraw takes effect, before the user enters their ID again. */
async function withdrawMine() {
  if (!studentId || !mySeat || !raised[mySeat]) return;
  const deadline = Date.now() + 4000;
  // The socket may be reconnecting; give it a moment
  while ((!ws || ws.readyState !== WebSocket.OPEN) && Date.now() < deadline) {
    await wait(100);
  }
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  send({ type: "withdraw", student_id: studentId });
  while (raised[mySeat] && Date.now() < deadline) await wait(50);
}

document.getElementById("reset").addEventListener("click", async () => {
  await withdrawMine();
  localStorage.removeItem(STORAGE_KEY);
  location.reload();
});

const dialog = document.getElementById("infoDialog");
document
  .getElementById("infoButton")
  .addEventListener("click", () => dialog.showModal());
document
  .getElementById("infoClose")
  .addEventListener("click", () => dialog.close());

setLang(detectLang(), { persist: false, animate: false });
connect();

(async () => {
  const stored = await loadId();
  if (stored) await lookup(stored);
})();
