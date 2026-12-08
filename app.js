import { createClient } from "@supabase/supabase-js";

const KEY = "bns-inventory-v1";
const IMPORTED = "bns-imported-v1";
const FUNDS_KEY = "bns-funds-adjustment";
const TABLES = ["items", "movements", "expenses", "upcoming", "investors"];
const SALE_TYPES = ["Game", "Hardware", "Accessory"];
const ORDERS_PER_PAGE = 20;
const CODE_LABELS = new Map([["none", "No code"], ["unused", "Unused code"], ["used", "Used code"]]);
const SALE_TYPE_MARK = "\u241e";

function splitSaleName(stored) {
  const raw = String(stored || "");
  const mark = raw.lastIndexOf(SALE_TYPE_MARK);
  if (mark <= 0) return { name: raw, category: "" };
  const name = raw.slice(0, mark);
  const category = raw.slice(mark + SALE_TYPE_MARK.length).trim();
  if (!name || !SALE_TYPES.includes(category)) return { name: raw, category: "" };
  return { name, category };
}

function packSaleName(name, category) {
  const clean = splitSaleName(name).name;
  if (!SALE_TYPES.includes(category)) return clean;
  return `${clean}${SALE_TYPE_MARK}${category}`;
}

const REMEMBER = "bns-remember";

const supabaseKey = String(import.meta.env.VITE_SUPABASE_ANON_KEY || "").trim();
const supabaseUrl = String(import.meta.env.VITE_SUPABASE_URL || "").trim().replace(/\/rest\/v1\/?$/, "").replace(/\/$/, "");
const secretKey = supabaseKey.startsWith("sb_secret_");

function remembered() {
  return localStorage.getItem(REMEMBER) !== "0";
}

const authStorage = {
  getItem(key) {
    return (remembered() ? localStorage : sessionStorage).getItem(key);
  },
  setItem(key, value) {
    const keep = remembered() ? localStorage : sessionStorage;
    const drop = remembered() ? sessionStorage : localStorage;
    drop.removeItem(key);
    keep.setItem(key, value);
  },
  removeItem(key) {
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
  },
};

const supabase = supabaseUrl && supabaseKey && !secretKey
  ? createClient(supabaseUrl, supabaseKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storage: authStorage,
    },
  })
  : null;

const $ = (sel) => document.querySelector(sel);

const moneyFmt = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });
const dateFmt = new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric" });

const pesos = (amount) => Math.round(amount * 100);

function money(cents) {
  return moneyFmt.format((Number(cents) || 0) / 100);
}

function cents(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100);
}

function int(value) {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) ? n : 0;
}

function uid() {
  return crypto.randomUUID();
}

function esc(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function marginPct(cost, price) {
  if (!price) return null;
  return Math.round(((price - cost) / price) * 100);
}

function statusOf(item) {
  if (item.quantity <= 0) return "out";
  if (item.reorderAt > 0 && item.quantity <= item.reorderAt) return "low";
  return "ok";
}

function formatWhen(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return dateFmt.format(date);
}

function formatDay(day) {
  if (!day) return "";
  return formatWhen(`${day}T12:00:00.000Z`);
}

function dayKey(date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function todayKey() {
  return dayKey(new Date());
}

let dueCuts = [];

function daysUntil(day) {
  if (!day) return Number.NaN;
  const due = new Date(`${day}T12:00:00`);
  const now = new Date();
  now.setHours(12, 0, 0, 0);
  return Math.round((due - now) / 86400000);
}

function dueFlag(day) {
  const days = daysUntil(day);
  if (!Number.isFinite(days)) return "";
  if (days < 0) return "Overdue";
  if (days === 0) return "Today";
  if (days <= 14) return "Soon";
  return "";
}

function inThisMonth(day) {
  if (!day) return false;
  const now = new Date();
  const [year, month] = day.split("-").map(Number);
  return year === now.getFullYear() && month === now.getMonth() + 1;
}

function monthKeyFromDate(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function monthKey(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return monthKeyFromDate(date);
}

function shiftMonth(key, delta) {
  const [year, month] = key.split("-").map(Number);
  return monthKeyFromDate(new Date(year, month - 1 + delta, 1));
}

const monthLabelFmt = new Intl.DateTimeFormat("en-PH", { month: "short", year: "numeric" });

function monthLabel(key) {
  const [year, month] = key.split("-").map(Number);
  return monthLabelFmt.format(new Date(year, month - 1, 1));
}

function calendarDaysBetween(earlierIso, laterIso) {
  const earlier = new Date(earlierIso);
  const later = new Date(laterIso);
  if (Number.isNaN(earlier.getTime()) || Number.isNaN(later.getTime())) return null;
  const start = new Date(earlier.getFullYear(), earlier.getMonth(), earlier.getDate());
  const end = new Date(later.getFullYear(), later.getMonth(), later.getDate());
  return Math.round((end - start) / 86400000);
}

function formatDays(value) {
  if (value == null) return "—";
  const rounded = Math.round(value * 10) / 10;
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  return `${text} ${rounded === 1 ? "day" : "days"}`;
}

function sumAmount(rows) {
  return rows.reduce((sum, row) => sum + (row.amount || 0), 0);
}

function textMatch(query, ...parts) {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return parts.join(" ").toLowerCase().includes(needle);
}

const TABS = ["dashboard", "inventory", "caption", "sales", "expenses", "upcoming", "investors", "history"];

const TAB_TITLES = {
  dashboard: "Dashboard",
  inventory: "Inventory",
  caption: "Caption",
  sales: "Sell log",
  expenses: "Expenses",
  upcoming: "Upcoming expenses",
  investors: "Investors",
  history: "Transactions",
};

const TAB_ACTIONS = {
  inventory: "Add item",
  caption: "Copy caption",
  sales: "New order",
  expenses: "Add expense",
  upcoming: "Add upcoming",
  investors: "Add investor",
};

const RECORD = {
  expense: {
    eyebrow: "Expense",
    create: "New expense",
    edit: "Edit expense",
    amount: "Amount",
    date: "Paid on",
    category: true,
    share: false,
    save: "Save expense",
    list: "expenses",
  },
  upcoming: {
    eyebrow: "Upcoming",
    create: "New upcoming expense",
    edit: "Edit upcoming expense",
    amount: "Amount",
    date: "Due on",
    category: true,
    share: false,
    save: "Save upcoming",
    list: "upcoming",
  },
  investor: {
    eyebrow: "Investor",
    create: "New investor",
    edit: "Edit investor",
    amount: "Invested",
    date: "Since",
    category: false,
    share: true,
    save: "Save investor",
    list: "investors",
  },
};

function seed() {
  const items = [
    { id: "desk", name: "Oak writing desk", category: "Furniture", quantity: 2, cost: pesos(180), price: pesos(340), reorderAt: 1, notes: "Refinished top. Left drawer sticks." },
    { id: "candles", name: "Brass candlesticks, pair", category: "Home", quantity: 3, cost: pesos(22), price: pesos(58), reorderAt: 1, notes: "" },
    { id: "coat", name: "Wool overcoat, charcoal", category: "Apparel", quantity: 4, cost: pesos(45), price: pesos(120), reorderAt: 2, notes: "" },
    { id: "lamp", name: "Ceramic table lamp", category: "Home", quantity: 0, cost: pesos(28), price: pesos(75), reorderAt: 1, notes: "Last one sold. Buy again if the glaze matches." },
    { id: "throw", name: "Linen throw, oat", category: "Textiles", quantity: 5, cost: pesos(18), price: pesos(42), reorderAt: 6, notes: "" },
    { id: "sideboard", name: "Mid-century sideboard", category: "Furniture", quantity: 1, cost: pesos(310), price: pesos(540), reorderAt: 0, notes: "" },
    { id: "binoculars", name: "Field binoculars", category: "Sporting", quantity: 2, cost: pesos(60), price: pesos(115), reorderAt: 2, notes: "" },
  ];

  const buy = (id, itemId, itemName, quantity, unitCost, at) => ({
    id, type: "buy", itemId, itemName, quantity, unitCost, unitPrice: null, profit: null, at,
  });
  const sell = (id, itemId, itemName, quantity, unitCost, unitPrice, at, terms) => ({
    id, type: "sell", itemId, itemName, quantity, unitCost, unitPrice, profit: (unitPrice - unitCost) * quantity, at,
    ...(terms ? { terms } : {}),
  });

  const movements = [
    buy("m1", "desk", "Oak writing desk", 3, pesos(180), "2026-10-12T12:00:00.000Z"),
    buy("m2", "binoculars", "Field binoculars", 3, pesos(60), "2026-10-14T12:00:00.000Z"),
    buy("m3", "lamp", "Ceramic table lamp", 1, pesos(28), "2026-10-16T12:00:00.000Z"),
    buy("m4", "coat", "Wool overcoat, charcoal", 5, pesos(45), "2026-10-18T12:00:00.000Z"),
    buy("m5", "throw", "Linen throw, oat", 5, pesos(18), "2026-10-20T12:00:00.000Z"),
    buy("m6", "candles", "Brass candlesticks, pair", 3, pesos(22), "2026-10-22T12:00:00.000Z"),
    buy("m7", "sideboard", "Mid-century sideboard", 1, pesos(310), "2026-10-24T12:00:00.000Z"),
    sell("m8", "coat", "Wool overcoat, charcoal", 1, pesos(45), pesos(120), "2026-10-28T12:00:00.000Z"),
    sell("m9", "desk", "Oak writing desk", 1, pesos(180), pesos(340), "2026-10-30T12:00:00.000Z"),
    sell("m10", "lamp", "Ceramic table lamp", 1, pesos(28), pesos(75), "2026-11-02T12:00:00.000Z"),
    sell("m11", "binoculars", "Field binoculars", 1, pesos(60), pesos(115), "2026-11-05T12:00:00.000Z", "cod"),
  ];

  const expenses = [
    { id: "e1", name: "Market booth", category: "Selling", amount: pesos(45), date: "2026-10-18", notes: "Sunday square." },
    { id: "e2", name: "Shipping labels", category: "Fulfillment", amount: pesos(22.4), date: "2026-10-26", notes: "" },
    { id: "e3", name: "Packing paper", category: "Supplies", amount: pesos(16), date: "2026-11-01", notes: "" },
  ];

  const upcoming = [
    { id: "u1", name: "Storage unit", category: "Rent", amount: pesos(120), date: "2026-11-15", notes: "Month to month." },
    { id: "u2", name: "Liability insurance", category: "Insurance", amount: pesos(86), date: "2026-12-01", notes: "" },
    { id: "u3", name: "Domain renewal", category: "Admin", amount: pesos(18), date: "2027-01-12", notes: "" },
  ];

  const investors = [
    { id: "i1", name: "Mara Ellison", amount: pesos(2000), share: 40, date: "2026-06-01", notes: "Silent partner." },
    { id: "i2", name: "Jonah Peck", amount: pesos(1500), share: 25, date: "2026-08-12", notes: "" },
  ];

  return { items, movements, expenses, upcoming, investors };
}

const INSTALLMENT_TERMS = [1, 3, 6, 12];

function installmentOf(row) {
  if (!row || row.plan !== "installment") return null;
  const term = INSTALLMENT_TERMS.includes(row.term) ? row.term : null;
  if (!term) return null;
  const month = Math.min(term, Math.max(1, int(row.month) || 1));
  return { term, month };
}

function nextDeadline(date) {
  const [year, month, day] = date.split("-").map(Number);
  const lastDay = new Date(year, month, 0).getDate();
  const nextLastDay = new Date(year, month + 1, 0).getDate();
  return dayKey(new Date(year, month, day === lastDay ? nextLastDay : Math.min(day, nextLastDay)));
}

// Older payments advanced the installment number but kept the original due date.
function repairedDeadline(bill, ledger) {
  const plan = installmentOf(bill);
  if (!plan || plan.month < 2 || !bill.date) return bill.date;
  if (ledger.expenses.some((row) => row.id.startsWith(`installment:${bill.id}:`))) return bill.date;
  const sameBill = (row) => row.name === bill.name && row.amount === bill.amount && row.category === bill.category;
  if (ledger.upcoming.some((row) => row.id !== bill.id && sameBill(row))) return bill.date;
  const payments = ledger.expenses.filter((row) => sameBill(row) && !row.id.startsWith("installment:"));
  let date = bill.date;
  for (let paid = 1; paid < plan.month; paid++) {
    const suffix = `Month ${paid} of ${plan.term}`;
    const matches = payments.filter((row) => row.notes.split(" · ").pop() === suffix);
    if (matches.length === 1 && matches[0].date.slice(0, 7) === date.slice(0, 7)) {
      date = nextDeadline(date);
    } else if (date !== bill.date) {
      return bill.date;
    }
  }
  return date;
}

async function repairUpcomingDeadlines(ledger, owner) {
  for (const bill of ledger.upcoming) {
    const date = repairedDeadline(bill, ledger);
    if (date === bill.date) continue;
    const result = await supabase.from("upcoming").update({ date })
      .eq("user_id", owner).eq("id", bill.id).eq("date", bill.date)
      .eq("plan", bill.plan).eq("term", bill.term).eq("month", bill.month).select("date");
    if (result.error) throw new Error(result.error.message);
    if (result.data.length) bill.date = date;
    else {
      // Another admin may have paid or edited the bill during this read.
      const current = await supabase.from("upcoming").select("*").eq("user_id", owner);
      if (current.error) throw new Error(current.error.message);
      ledger.upcoming = current.data.map(mapExpense);
      return;
    }
  }
}

function mapExpense(raw) {
  if (!raw || raw.id == null || !raw.name) return null;
  const term = INSTALLMENT_TERMS.includes(int(raw.term)) ? int(raw.term) : null;
  let month = int(raw.month);
  const installment = raw.plan === "installment" && term;
  if (!installment) month = null;
  else if (month < 1) month = 1;
  else if (month > term) month = term;
  return {
    id: String(raw.id),
    name: String(raw.name),
    category: String(raw.category || "General"),
    amount: Math.max(0, Math.round(Number(raw.amount) || 0)),
    date: String(raw.date || "").slice(0, 10),
    notes: String(raw.notes || ""),
    plan: installment ? "installment" : "straight",
    term: installment ? term : null,
    month,
  };
}

function mapInvestor(raw) {
  if (!raw || raw.id == null || !raw.name) return null;
  let share = null;
  if (raw.share != null && raw.share !== "") {
    const parsed = Number(raw.share);
    if (Number.isFinite(parsed)) share = Math.min(100, Math.max(0, Math.round(parsed * 10) / 10));
  }
  return {
    id: String(raw.id),
    name: String(raw.name),
    amount: Math.max(0, Math.round(Number(raw.amount) || 0)),
    share,
    date: String(raw.date || "").slice(0, 10),
    notes: String(raw.notes || ""),
  };
}

function normalize(data) {
  if (!data || !Array.isArray(data.items) || !Array.isArray(data.movements)) return null;

  const items = [];
  for (const raw of data.items) {
    if (!raw || raw.id == null || !raw.name) continue;
    const unpacked = unpackCategory(raw.category);
    const held = unpackNotes(raw.notes);
    const fulfillOn = /^\d{4}-\d{2}-\d{2}$/.test(raw.fulfillOn || "") ? raw.fulfillOn : held.fulfillOn;
    const reserved = raw.reserved === true || held.reserved || Boolean(fulfillOn);
    const rawReprice = raw.repricedAt || held.repricedAt || "";
    const repricedAt = REPRICE_AT.test(rawReprice) ? rawReprice : "";
    items.push({
      id: String(raw.id),
      name: String(raw.name),
      category: String(raw.series ? raw.category : unpacked.category),
      series: String(raw.series || unpacked.series || "").trim(),
      platform: raw.platform === "NS1" || raw.platform === "NS2" ? raw.platform : unpacked.platform || "",
      condition: String(raw.condition || ""),
      codeStatus: CODE_LABELS.has(raw.codeStatus) ? raw.codeStatus : "",
      quantity: Math.max(0, int(raw.quantity)),
      cost: Math.max(0, Math.round(Number(raw.cost) || 0)),
      price: Math.max(0, Math.round(Number(raw.price) || 0)),
      reorderAt: Math.max(0, int(raw.reorderAt)),
      notes: held.notes,
      reserved,
      reservePurpose: reserved && (raw.reservePurpose || held.reservePurpose) === "trade" ? "trade" : "sale",
      fulfillOn: reserved ? fulfillOn : "",
      ...(repricedAt ? { repricedAt } : {}),
    });
  }

  const movements = [];
  for (const raw of data.movements) {
    if (!raw || !raw.itemName) continue;
    if (raw.type !== "buy" && raw.type !== "sell" && raw.type !== "recount") continue;
    const named = splitSaleName(raw.itemName);
    const category = SALE_TYPES.includes(raw.category) ? raw.category : named.category;
    movements.push({
      id: String(raw.id || uid()),
      type: raw.type,
      itemId: String(raw.itemId || ""),
      itemName: named.name,
      quantity: Math.max(0, int(raw.quantity)),
      unitCost: raw.unitCost == null ? null : Math.round(Number(raw.unitCost) || 0),
      unitPrice: raw.unitPrice == null ? null : Math.round(Number(raw.unitPrice) || 0),
      profit: raw.profit == null ? null : Math.round(Number(raw.profit) || 0),
      at: String(raw.at || ""),
      ...(raw.type === "sell" && category ? { category } : {}),
      ...(raw.type === "sell" && (raw.terms === "cop" || raw.terms === "cod") ? { terms: raw.terms } : {}),
    });
  }

  return {
    items,
    movements,
    expenses: Array.isArray(data.expenses) ? data.expenses.map(mapExpense).filter(Boolean) : null,
    upcoming: Array.isArray(data.upcoming) ? data.upcoming.map(mapExpense).filter(Boolean) : null,
    investors: Array.isArray(data.investors) ? data.investors.map(mapInvestor).filter(Boolean) : null,
    fundsAdjustment: Math.round(Number(data.fundsAdjustment) || 0),
  };
}

function emptyLedger() {
  return { items: [], movements: [], expenses: [], upcoming: [], investors: [], fundsAdjustment: 0 };
}

function ledgerSignature(ledger) {
  return JSON.stringify({
    items: ledger.items,
    movements: ledger.movements,
    expenses: ledger.expenses || [],
    upcoming: ledger.upcoming || [],
    investors: ledger.investors || [],
    fundsAdjustment: ledger.fundsAdjustment || 0,
  });
}

function readLocalLedger() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const normalized = normalize(JSON.parse(raw));
    if (!normalized) return null;
    for (const key of ["expenses", "upcoming", "investors"]) {
      if (normalized[key] == null) normalized[key] = [];
    }
    return normalized;
  } catch (_) {
    return null;
  }
}

function ledgerIsEmpty(ledger) {
  return TABLES.every((table) => ledger[table].length === 0);
}

const RESERVE_MARK = "\u241e";
const REPRICE_MARK = "\u241f";
const REPRICE_AT = /^\d{4}-\d{2}-\d{2}(?:T[\d:.+-]+Z?)?$/;

function unpackNotes(stored) {
  const raw = String(stored || "");
  let body = raw;
  let repricedAt = "";
  const reprice = body.lastIndexOf(REPRICE_MARK);
  if (reprice >= 0) {
    const stamp = body.slice(reprice + REPRICE_MARK.length);
    if (REPRICE_AT.test(stamp)) {
      repricedAt = stamp;
      body = body.slice(0, reprice);
    }
  }
  const mark = body.lastIndexOf(RESERVE_MARK);
  if (mark < 0) return { notes: body, reserved: false, fulfillOn: "", repricedAt };
  const notes = body.slice(0, mark);
  const [flag, date, purpose] = body.slice(mark + RESERVE_MARK.length).split("|");
  const fulfillOn = /^\d{4}-\d{2}-\d{2}$/.test(date || "") ? date : "";
  if (flag !== "0" && flag !== "1") return { notes: body, reserved: false, fulfillOn: "", repricedAt };
  return { notes, reserved: flag === "1" || Boolean(fulfillOn), fulfillOn, reservePurpose: purpose === "trade" ? "trade" : "sale", repricedAt };
}

function packNotes(item) {
  let notes = unpackNotes(item?.notes).notes;
  const fulfillOn = /^\d{4}-\d{2}-\d{2}$/.test(item?.fulfillOn || "") ? item.fulfillOn : "";
  if (item?.reserved || fulfillOn) {
    notes = `${notes}${RESERVE_MARK}${item?.reserved ? "1" : "0"}|${fulfillOn}${item.reservePurpose === "trade" ? "|trade" : ""}`;
  }
  if (item?.repricedAt && REPRICE_AT.test(item.repricedAt)) {
    notes = `${notes}${REPRICE_MARK}${item.repricedAt}`;
  }
  return notes;
}

function itemRow(item, userId) {
  return {
    user_id: userId,
    id: item.id,
    name: item.name,
    category: packCategory(item),
    condition: item.condition || "",
    code_status: item.codeStatus || null,
    quantity: item.quantity,
    cost: item.cost,
    price: item.price,
    reorder_at: item.reorderAt,
    notes: packNotes(item),
  };
}

function movementRow(movement, userId) {
  return {
    user_id: userId,
    id: movement.id,
    type: movement.type,
    item_id: movement.itemId || "",
    item_name: packSaleName(movement.itemName, movement.type === "sell" ? movement.category : ""),
    quantity: movement.quantity,
    unit_cost: movement.unitCost,
    unit_price: movement.unitPrice,
    profit: movement.profit,
    terms: movement.terms === "cop" || movement.terms === "cod" ? movement.terms : null,
    at: movement.at || new Date().toISOString(),
  };
}

function storedExpense(row, userId) {
  return {
    user_id: userId,
    id: row.id,
    name: row.name,
    category: row.category,
    amount: row.amount,
    date: row.date || null,
    notes: row.notes,
  };
}

function investorRow(row, userId) {
  return {
    user_id: userId,
    id: row.id,
    name: row.name,
    amount: row.amount,
    share: row.share,
    date: row.date || null,
    notes: row.notes,
  };
}

function upcomingRow(row, userId) {
  const plan = installmentOf(row);
  return {
    ...storedExpense(row, userId),
    plan: plan ? "installment" : "straight",
    term: plan ? plan.term : null,
    month: plan ? plan.month : null,
  };
}

function rowsFor(table, ledger, userId) {
  if (table === "items") return ledger.items.map((item) => itemRow(item, userId));
  if (table === "movements") return ledger.movements.map((movement) => movementRow(movement, userId));
  if (table === "investors") return ledger.investors.map((row) => investorRow(row, userId));
  if (table === "upcoming") return ledger.upcoming.map((row) => upcomingRow(row, userId));
  return ledger[table].map((row) => storedExpense(row, userId));
}

function fromRemote(table, rows) {
  if (table === "items") {
    return rows.map((row) => {
      const unpacked = unpackCategory(row.category);
      return {
      id: row.id,
      name: row.name,
      category: unpacked.category,
      series: unpacked.series,
      platform: unpacked.platform || "",
      condition: row.condition || "",
      codeStatus: row.code_status || "",
      quantity: row.quantity,
      cost: row.cost,
      price: row.price,
      reorderAt: row.reorder_at,
      notes: row.notes,
      };
    });
  }
  if (table === "movements") {
    return rows.map((row) => {
      const named = splitSaleName(row.item_name);
      return {
      id: row.id,
      type: row.type,
      itemId: row.item_id,
      itemName: named.name,
      ...(row.type === "sell" && named.category ? { category: named.category } : {}),
      quantity: row.quantity,
      unitCost: row.unit_cost,
      unitPrice: row.unit_price,
      profit: row.profit,
      terms: row.terms,
      at: row.at,
      };
    });
  }
  if (table === "investors") {
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      amount: row.amount,
      share: row.share,
      date: row.date || "",
      notes: row.notes,
    }));
  }
  if (table === "upcoming") return rows.map(mapExpense).filter(Boolean);
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    category: row.category,
    amount: row.amount,
    date: row.date || "",
    notes: row.notes,
  }));
}

function currentTab() {
  const id = location.hash.slice(1);
  return TABS.includes(id) ? id : "dashboard";
}

let state = emptyLedger();
let userId = null;
let accountId = null;
let loadToken = 0;
let authMode = "sign-in";
let saving = false;
let dirty = false;
let saveDone = Promise.resolve();
const ui = { query: "", sort: "name", dir: "asc", flashId: null, tab: currentTab() };
let editingId = null;
let tradeId = null;
let orderDraft = null;
let saleDeleteArmedId = null;
let salePage = 1;
let removeArmed = false;
let deleteArmedId = null;
let movementDeleteArmedId = null;
const openCategories = new Set();
let recordKind = "expense";
let recordId = null;
let recordRemoveArmed = false;
let toastTimer = 0;
let flashTimer = 0;
let lastFocus = null;

const loadedIds = Object.fromEntries(TABLES.map((table) => [table, new Set()]));

function rememberLoaded(ledger) {
  for (const table of TABLES) {
    loadedIds[table] = new Set((ledger[table] || []).map((row) => row.id));
  }
}

async function replaceTable(id, table, rows) {
  const existing = await supabase.from(table).select("id").eq("user_id", id);
  if (existing.error) return existing.error;
  if (rows.length) {
    const written = await supabase.from(table).upsert(rows, { onConflict: "user_id,id" });
    if (written.error) return written.error;
  }
  const remote = new Set((existing.data || []).map((row) => row.id));
  const known = loadedIds[table] || new Set();
  const present = new Set(rows.map((row) => row.id));
  const stale = [...known].filter((rowId) => !present.has(rowId) && remote.has(rowId));
  if (stale.length) {
    const removed = await supabase.from(table).delete().eq("user_id", id).in("id", stale);
    if (removed.error) return removed.error;
  }
  loadedIds[table] = present;
  return null;
}

async function writeLedger(id, ledger) {
  const errors = await Promise.all(TABLES.map((table) => replaceTable(id, table, rowsFor(table, ledger, id))));
  return errors.find(Boolean) || null;
}

function fundsStorageKey(id) {
  return `${FUNDS_KEY}:${id}`;
}

function readStoredAdjustment(id) {
  const value = Number(localStorage.getItem(fundsStorageKey(id)));
  return Number.isFinite(value) ? Math.round(value) : 0;
}

async function loadFundsAdjustment(id) {
  const stored = readStoredAdjustment(id);
  const result = await supabase.from("settings").select("funds_adjustment").eq("user_id", id).maybeSingle();
  if (result.error || !result.data) return stored;
  return Math.round(Number(result.data.funds_adjustment) || 0);
}

let fundsRemoteWarned = false;

async function writeFundsAdjustment(id, amount) {
  const value = Math.round(Number(amount) || 0);
  localStorage.setItem(fundsStorageKey(id), String(value));
  const result = await supabase.from("settings").upsert(
    { user_id: id, funds_adjustment: value },
    { onConflict: "user_id" },
  );
  if (result.error && value !== 0 && !fundsRemoteWarned) {
    fundsRemoteWarned = true;
    notify("Total funds are kept in this browser. Run the settings table in supabase/schema.sql to save them with the account.");
  }
}

function save() {
  if (!userId) return false;
  dirty = true;
  if (!saving) {
    saving = true;
    saveDone = flush();
  }
  return true;
}

async function flush() {
  try {
    while (dirty && userId) {
      dirty = false;
      const id = userId;
      const snapshot = structuredClone(state);
      const error = await writeLedger(id, snapshot);
      if (error) {
        notify(`Could not save. ${error.message}`);
        break;
      }
      await writeFundsAdjustment(id, snapshot.fundsAdjustment || 0);
    }
  } finally {
    saving = false;
    if (dirty && userId) {
      saving = true;
      saveDone = flush();
    }
  }
}

async function fetchLedger(id) {
  const results = await Promise.all(TABLES.map((table) => {
    let query = supabase.from(table).select("*").eq("user_id", id);
    if (table === "movements") query = query.order("at", { ascending: true });
    return query;
  }));
  const failed = results.find((result) => result.error);
  if (failed) throw new Error(failed.error.message);
  const data = {};
  TABLES.forEach((table, index) => {
    data[table] = fromRemote(table, results[index].data || []);
  });
  const normalized = normalize(data);
  if (!normalized) throw new Error("Could not read the ledger.");
  for (const key of ["expenses", "upcoming", "investors"]) {
    if (normalized[key] == null) normalized[key] = [];
  }
  await repairUpcomingDeadlines(normalized, id);
  return normalized;
}

async function maybeImportLocal(id, remote) {
  if (localStorage.getItem(IMPORTED)) return remote;
  if (!ledgerIsEmpty(remote)) {
    localStorage.setItem(IMPORTED, "1");
    return remote;
  }
  const local = readLocalLedger();
  const sample = normalize(seed());
  for (const key of ["expenses", "upcoming", "investors"]) {
    if (sample[key] == null) sample[key] = [];
  }
  if (!local || ledgerSignature(local) === ledgerSignature(sample)) {
    localStorage.setItem(IMPORTED, "1");
    return remote;
  }
  const error = await writeLedger(id, local);
  if (error) throw new Error(error.message);
  localStorage.setItem(IMPORTED, "1");
  localStorage.removeItem(KEY);
  return local;
}

function showSetup() {
  $("#boot").hidden = true;
  $("#auth").hidden = false;
  $("#authForm").hidden = true;
  $("#authSwitch").hidden = true;
  $("#authExtra").hidden = true;
  $("#authHeading").textContent = "Connect Supabase";
  $("#authMessage").textContent = secretKey
    ? "Use the publishable key from Supabase, not the secret key. Put it in VITE_SUPABASE_ANON_KEY on Vercel, then redeploy."
    : "Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY on Vercel, then redeploy. Locally, put them in .env and restart.";
}

function showAuth() {
  loadToken += 1;
  userId = null;
  accountId = null;
  $("#boot").hidden = true;
  $("#auth").hidden = false;
  $("#app").hidden = true;
  $("#authForm").hidden = false;
  $("#authSwitch").hidden = false;
  $("#authExtra").hidden = true;
  $("#authForm").remember.checked = remembered();
  setAuthMode(authMode);
}

function showWaiting(message) {
  $("#boot").hidden = true;
  $("#auth").hidden = false;
  $("#app").hidden = true;
  $("#authForm").hidden = true;
  $("#authSwitch").hidden = true;
  $("#authExtra").hidden = false;
  $("#authHeading").textContent = "Admin access";
  $("#authMessage").textContent = message;
}

async function ensureShop() {
  const current = await supabase.rpc("shop_context");
  if (current.error) throw current.error;
  if (current.data?.is_admin && current.data.owner_id) return current.data;

  const claim = await supabase.rpc("claim_shop");
  if (!claim.error) {
    const again = await supabase.rpc("shop_context");
    if (again.error) throw again.error;
    if (again.data?.is_admin && again.data.owner_id) return again.data;
  }
  showWaiting(claim.error?.message || "An admin needs to add this email before this account can open the ledger.");
  return null;
}

function setAuthMode(mode) {
  authMode = mode;
  const signIn = mode === "sign-in";
  $("#authHeading").textContent = signIn ? "Sign in" : "Create an account";
  $("#authSubmit").textContent = signIn ? "Sign in" : "Create account";
  $("#authSwitch").textContent = signIn ? "Create an account" : "Already have an account? Sign in";
  $("#authMessage").textContent = "";
  $("#authForm").password.autocomplete = signIn ? "current-password" : "new-password";
}

function showApp() {
  $("#boot").hidden = true;
  $("#auth").hidden = true;
  $("#app").hidden = false;
}

async function openLedger(session) {
  const token = ++loadToken;
  const account = session.user.id;
  if (account === accountId && userId) {
    showApp();
    return;
  }
  $("#boot").hidden = false;
  $("#auth").hidden = true;
  $("#app").hidden = true;
  try {
    const shop = await ensureShop();
    if (!shop || token !== loadToken) return;
    let ledger = await fetchLedger(shop.owner_id);
    if (token !== loadToken) return;
    ledger = await maybeImportLocal(shop.owner_id, ledger);
    if (token !== loadToken) return;
    ledger.fundsAdjustment = await loadFundsAdjustment(shop.owner_id);
    accountId = account;
    userId = shop.owner_id;
    state = ledger;
    rememberLoaded(ledger);
    showApp();
    render();
  } catch (error) {
    if (token !== loadToken) return;
    showAuth();
    $("#authMessage").textContent = error.message || "Could not load the ledger.";
  }
}

function boot() {
  if (!supabase) {
    showSetup();
    return;
  }
  showAuth();
  supabase.auth.onAuthStateChange((_event, session) => {
    if (session) openLedger(session);
    else showAuth();
  });
}

function itemById(id) {
  return state.items.find((item) => item.id === id) || null;
}

function pushMovement(movement) {
  state.movements.push({ id: uid(), at: new Date().toISOString(), ...movement });
}

function notify(message) {
  const toast = $("#toast");
  toast.textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.textContent = "";
  }, 3600);
}

function flash(id) {
  ui.flashId = id;
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => {
    ui.flashId = null;
    const row = document.querySelector(`tr[data-id="${CSS.escape(id)}"]`);
    if (row) row.classList.remove("flash");
  }, 1200);
}

function rememberFocus() {
  lastFocus = document.activeElement;
}

function restoreFocus() {
  if (lastFocus && lastFocus.isConnected) lastFocus.focus();
}

function stats() {
  let quantity = 0;
  let cost = 0;
  let list = 0;
  for (const item of state.items) {
    quantity += item.quantity;
    cost += item.quantity * item.cost;
    list += item.quantity * item.price;
  }
  const profit = state.movements.reduce((sum, movement) => {
    return sum + (movement.type === "sell" ? movement.profit || 0 : 0);
  }, 0);
  return { quantity, cost, list, profit };
}

function matchesQuery(item) {
  const query = ui.query.trim().toLowerCase();
  if (!query) return true;
  return `${item.name} ${item.category} ${item.series || ""} ${item.platform || ""} ${switchVersion(item)} ${item.condition || ""} ${item.notes} ${item.reserved ? "reserved" : ""} ${item.fulfillOn || ""}`.toLowerCase().includes(query);
}

function inventoryGroup(item) {
  if (typeBucket(item.category) !== "Game") return 3;
  const version = switchVersion(item);
  return version === "NS2" ? 0 : version === "NS1" ? 1 : 2;
}

function visibleItems() {
  const month = $("#inventoryMonth").value;
  const buys = month ? state.movements.filter((entry) => entry.type === "buy" && monthKey(entry.at) === month) : [];
  const ids = new Set(buys.map((entry) => entry.itemId));
  const names = new Set(buys.filter((entry) => !entry.itemId).map((entry) => entry.itemName));
  const items = state.items.filter((item) => matchesQuery(item) && (!month || ids.has(item.id) || names.has(item.name)));

  const dir = ui.dir === "asc" ? 1 : -1;
  items.sort((a, b) => {
    const first = inventoryGroup(a);
    const second = inventoryGroup(b);
    if (first !== second) return first - second;
    if (first < 3) return gameLabel(a.name, switchVersion(a)).localeCompare(gameLabel(b.name, switchVersion(b)), "en", { sensitivity: "base", numeric: true });
    let cmp = 0;
    if (ui.sort === "name") cmp = a.name.localeCompare(b.name);
    else if (ui.sort === "type") cmp = a.category.localeCompare(b.category);
    else if (ui.sort === "condition") cmp = (a.condition || "").localeCompare(b.condition || "");
    else if (ui.sort === "reprice") {
      const left = repriceWait(a);
      const right = repriceWait(b);
      if (left == null && right == null) cmp = 0;
      else if (left == null) return 1;
      else if (right == null) return -1;
      else cmp = left - right;
    }
    else if (ui.sort === "cost") cmp = a.cost - b.cost;
    else if (ui.sort === "price") cmp = a.price - b.price;
    else if (ui.sort === "profit") cmp = (a.price - a.cost) - (b.price - b.cost);
    if (cmp === 0) cmp = a.name.localeCompare(b.name);
    return cmp * dir;
  });
  return items;
}

const ICON_PENCIL = `<svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M9.2 3.3 12.7 6.8 5.5 14H2v-3.5L9.2 3.3Z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><path d="m7.8 4.7 3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>`;
const ICON_TRASH = `<svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.2 4.5h9.6M6.2 4.5V3h3.6v1.5M4.4 4.5l.6 8.3h6l.6-8.3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

function rowHTML(item) {
  const status = statusOf(item);
  const profit = item.price - item.cost;
  const classes = [
    status === "ok" ? "" : `is-${status}`,
    ui.flashId === item.id ? "flash" : "",
  ].filter(Boolean).join(" ");
  const id = esc(item.id);
  const version = switchVersion(item);
  const name = esc(gameLabel(item.name, version));
  const armed = deleteArmedId === item.id;
  const waitingSales = pendingOrderSales(item);
  const waiting = waitingSales.reduce((sum, sale) => sum + saleTotal(sale), 0);
  const credit = waiting > 0
    ? `<button type="button" class="credit-act" data-action="credit" data-id="${id}" aria-label="Credit ${money(waiting)} for ${esc(orderTitle(waitingSales))}">Credit ${money(waiting)}</button>`
    : "";
  const reserved = `<select class="reserve-tag${item.reserved ? " on" : ""}" data-reservation="${id}" aria-label="Reservation for ${name}">
    <option value="">Reserve</option>
    <option value="sale"${item.reserved && item.reservePurpose !== "trade" ? " selected" : ""}>For sale</option>
    <option value="trade"${item.reserved && item.reservePurpose === "trade" ? " selected" : ""}>For trade</option>
  </select>`;
  const ship = item.reserved
    ? `<label class="reserve-when"><span>Handoff</span><input type="date" data-fulfill="${id}" value="${esc(item.fulfillOn || "")}" aria-label="Handoff date for ${name}"></label>`
    : "";
  const wait = repriceWait(item);
  const age = repriceAge(item);
  const stockAge = stockAgeById.get(item.id);
  const repriceTitle = wait == null
    ? "No stock to reprice."
    : wait === 0
      ? `Price cut is due. In stock ${stockAge} days.`
      : `${wait} ${wait === 1 ? "day" : "days"} until the weekly price cut. In stock ${stockAge} days${item.repricedAt ? ` · last cut ${age} days ago` : ""}.`;
  const reprice = wait == null ? "—" : wait === 0 ? "Due" : String(wait);

  return `<tr data-id="${id}" class="${classes}">
    <td class="item" data-label="">
      <span class="item-title">
        ${switchTag(item)}
        <button type="button" class="item-name" data-action="edit" data-id="${id}">${name}</button>
      </span>
    </td>
    <td data-label="Reservation"><div class="reservation-controls">${reserved}${ship}</div></td>
    <td data-label="Type">${esc(item.category)}</td>
    <td data-label="Condition">${[item.condition, typeBucket(item.category) === "Game" && CODE_LABELS.get(item.codeStatus)].filter(Boolean).map(esc).join(" · ") || "-"}</td>
    <td class="num${wait === 0 ? " reprice-due" : ""}" data-label="Days to reprice" title="${esc(repriceTitle)}">${reprice}</td>
    <td class="num" data-label="Buy">${money(item.cost)}</td>
    <td class="num" data-label="Sell">${money(item.price)}</td>
    <td class="num${profit < 0 ? " neg" : ""}" data-label="Profit">${money(profit)}</td>
    <td class="actions" data-label="">
      <div class="row-actions">
        ${credit}
        <button type="button" class="icon-act" data-action="edit" data-id="${id}" aria-label="Edit ${name}">${ICON_PENCIL}</button>
        <button type="button" class="icon-act${armed ? " armed" : ""}" data-action="delete" data-id="${id}" aria-label="${armed ? `Confirm delete ${name}` : `Delete ${name}`}">${ICON_TRASH}</button>
      </div>
    </td>
  </tr>`;
}

function renderStats() {
  const summary = stats();
  const projected = summary.list - summary.cost;
  $("#stat-qty").textContent = String(summary.quantity);
  $("#stat-cost").textContent = money(summary.cost);
  const profitEl = $("#stat-profit");
  profitEl.textContent = money(projected);
  profitEl.classList.toggle("neg", projected < 0);
  $("#stat-reprice").textContent = String(dueCuts.length);
}

function renderSort() {
  document.querySelectorAll("thead th").forEach((th) => {
    const key = th.querySelector("[data-sort]")?.dataset.sort;
    if (!key) return;
    const active = key === ui.sort;
    th.setAttribute("aria-sort", active ? (ui.dir === "asc" ? "ascending" : "descending") : "none");
  });
}

function renderRows() {
  const items = visibleItems();
  const tbody = $("#rows");
  if (items.length === 0) {
    const message = state.items.length === 0
      ? "No items yet. Add the first piece you buy."
      : "Nothing in this view.";
    tbody.innerHTML = `<tr><td class="empty" colspan="9">${message}</td></tr>`;
    return;
  }
  tbody.innerHTML = items.map(rowHTML).join("");
}

function movementText(movement) {
  const each = movement.quantity > 1 ? " each" : "";
  if (movement.type === "sell") {
    const pending = isPending(movement) ? " · COP/COD pending" : "";
    return `Sold ${movement.quantity} × ${movement.itemName} at ${money(movement.unitPrice)} · profit ${money(movement.profit)}${pending}`;
  }
  if (movement.type === "buy") {
    return `Bought ${movement.quantity} × ${movement.itemName} at ${money(movement.unitCost)}${each}`;
  }
  return `Recounted ${movement.itemName} to ${movement.quantity}`;
}

function movementItem(movement) {
  return itemById(movement.itemId) || state.items.find((item) => item.name === movement.itemName) || null;
}

function movementActions(item) {
  const waitingSales = pendingOrderSales(item);
  const waiting = waitingSales.reduce((sum, sale) => sum + saleTotal(sale), 0);
  if (waiting <= 0) return null;
  const wrap = document.createElement("div");
  wrap.className = "row-actions";
  const credit = document.createElement("button");
  credit.type = "button";
  credit.className = "credit-act";
  credit.dataset.action = "credit";
  credit.dataset.id = item.id;
  credit.textContent = `Credit ${money(waiting)}`;
  credit.setAttribute("aria-label", `Credit ${money(waiting)} for ${orderTitle(waitingSales)}`);
  wrap.append(credit);
  return wrap;
}

function undoBuy(item, movement) {
  const nextQty = item.quantity - movement.quantity;
  if (nextQty >= 0) {
    if (nextQty > 0) {
      const total = item.cost * item.quantity - (movement.unitCost || 0) * movement.quantity;
      if (total >= 0) item.cost = Math.round(total / nextQty);
    }
    item.quantity = nextQty;
    return 0;
  }
  item.quantity = 0;
  return -nextQty;
}

function undoRecount(item, movement) {
  if (movement.unitCost == null) return;
  const delta = movement.quantity - movement.unitCost;
  item.quantity = Math.max(0, item.quantity - delta);
}

function deleteStockChange(id) {
  if (movementDeleteArmedId !== id) {
    movementDeleteArmedId = id;
    render();
    return;
  }
  const movement = state.movements.find((entry) => entry.id === id && entry.type !== "sell");
  movementDeleteArmedId = null;
  if (!movement) {
    render();
    return;
  }
  const before = totalFunds();
  const item = movementItem(movement);
  let extra = "";
  if (item && movement.type === "buy") {
    const sold = undoBuy(item, movement);
    if (sold > 0) {
      const was = sold === 1 ? "was" : "were";
      const left = item.quantity === 0 ? "none remain" : `${item.quantity} remain`;
      extra = ` ${sold} ${was} already sold, so ${left} on hand.`;
    }
  } else if (item && movement.type === "recount") {
    undoRecount(item, movement);
  }
  state.movements = state.movements.filter((entry) => entry.id !== id);
  const label = movement.type === "buy"
    ? `Removed the purchase of ${movement.quantity} × ${movement.itemName}.`
    : `Removed the recount of ${movement.itemName}.`;
  notify(`${label}${extra}${fundsChangeNote(before)}`);
  save();
  render();
}

function renderMovements() {
  const changes = state.movements.filter((movement) => movement.type !== "sell");
  const latest = changes.slice(-8).reverse();
  $("#moveHeading").textContent = changes.length > 8 ? "Latest stock changes" : "Stock changes";
  const list = $("#movementList");
  list.replaceChildren();

  if (latest.length === 0) {
    const item = document.createElement("li");
    item.className = "empty";
    item.textContent = "Purchases and recounts will be listed here.";
    list.append(item);
    return;
  }

  for (const movement of latest) {
    const item = document.createElement("li");
    const text = document.createElement("p");
    text.textContent = movementText(movement);
    const side = document.createElement("div");
    side.className = "change-side";
    const stock = movementItem(movement);
    const actions = stock ? movementActions(stock) : null;
    if (actions) side.append(actions);
    const armed = movementDeleteArmedId === movement.id;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = `icon-act${armed ? " armed" : ""}`;
    remove.dataset.movement = movement.id;
    remove.innerHTML = ICON_TRASH;
    remove.setAttribute("aria-label", armed
      ? `Confirm remove this stock change for ${movement.itemName}`
      : `Remove this stock change for ${movement.itemName}`);
    side.append(remove);
    const time = document.createElement("time");
    time.dateTime = movement.at;
    time.textContent = formatWhen(movement.at);
    side.append(time);
    item.append(text, side);
    list.append(item);
  }
}

function placeTabIndicator() {
  const nav = $("#tabs");
  const indicator = $("#tabIndicator");
  const current = nav.querySelector('.tab[aria-selected="true"]');
  if (!indicator || !current) return;
  indicator.style.width = `${current.offsetWidth}px`;
  indicator.style.height = `${current.offsetHeight}px`;
  indicator.style.transform = `translate(${current.offsetLeft}px, ${current.offsetTop}px)`;
}

function renderChrome() {
  const title = TAB_TITLES[ui.tab] || "Dashboard";
  const heading = $("#pageTitle");
  if (heading.textContent !== title) {
    heading.textContent = title;
    heading.classList.remove("title-in");
    void heading.offsetWidth;
    heading.classList.add("title-in");
  }
  document.title = "Pixel Bros BNS";
  const action = TAB_ACTIONS[ui.tab];
  const button = $("#addBtn");
  button.hidden = !action;
  if (action) button.textContent = action;
  button.disabled = false;

  for (const id of TABS) {
    $(`#panel-${id}`).hidden = id !== ui.tab;
    $(`#tab-${id}`).setAttribute("aria-selected", String(id === ui.tab));
  }
  requestAnimationFrame(placeTabIndicator);
}

function salesList() {
  return state.movements.filter((movement) => movement.type === "sell");
}

function isPending(sale) {
  return sale.terms === "cop" || sale.terms === "cod";
}

// Lines of one order share an id prefix: `${orderId}~${lineId}`.
// Older sales have no "~", so each one stays its own row.
function orderKey(sale) {
  const id = String(sale.id || "");
  const mark = id.indexOf("~");
  return mark === -1 ? id : id.slice(0, mark);
}

function orderGroups(sales) {
  const groups = new Map();
  for (const sale of sales) {
    const id = orderKey(sale);
    let order = groups.get(id);
    if (!order) {
      order = { id, at: sale.at, lines: [] };
      groups.set(id, order);
    }
    if (String(sale.at) < String(order.at)) order.at = sale.at;
    order.lines.push(sale);
  }
  return [...groups.values()].sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

function saleTitle(sale) {
  const item = itemById(sale.itemId) || saleItem(sale);
  const name = sale.itemName || item?.name || "Item";
  return item?.condition ? `${name} · ${item.condition}` : name;
}

function orderTitle(lines) {
  return lines.map(saleTitle).join(", ");
}

function pendingOrderSales(item) {
  const keys = new Set(pendingSales(item).map(orderKey));
  if (!keys.size) return [];
  return salesList().filter((sale) => keys.has(orderKey(sale)) && isPending(sale));
}

function saleMatchesItem(sale, item) {
  if (sale.itemId) return sale.itemId === item.id;
  return sale.itemName === item.name;
}

function pendingSales(item) {
  return salesList().filter((sale) => isPending(sale) && saleMatchesItem(sale, item));
}

function saleTotal(sale) {
  return (sale.unitPrice || 0) * sale.quantity;
}

function salesTotals(list) {
  return list.reduce((totals, sale) => {
    totals.revenue += saleTotal(sale);
    totals.profit += sale.profit || 0;
    totals.count += 1;
    return totals;
  }, { revenue: 0, profit: 0, count: 0 });
}

function purchaseSpend() {
  return state.movements.reduce((sum, movement) => {
    if (movement.type !== "buy") return sum;
    return sum + (movement.unitCost || 0) * movement.quantity;
  }, 0);
}

function computedFunds() {
  const collected = salesTotals(salesList().filter((sale) => !isPending(sale)));
  return sumAmount(state.investors) + collected.revenue - purchaseSpend() - sumAmount(state.expenses);
}

function totalFunds() {
  return computedFunds() + (state.fundsAdjustment || 0);
}

function fundsChangeNote(before) {
  const delta = totalFunds() - before;
  if (!delta) return "";
  const sign = delta > 0 ? "+" : "−";
  return ` Total funds ${sign}${money(Math.abs(delta))}.`;
}

function fillTable(tbody, rows, colspan, message, renderRow) {
  if (rows.length === 0) {
    tbody.innerHTML = `<tr><td class="empty" colspan="${colspan}">${message}</td></tr>`;
    return;
  }
  tbody.innerHTML = rows.map(renderRow).join("");
}

function saleItem(sale) {
  if (sale.itemId) return itemById(sale.itemId);
  return state.items.find((item) => item.name === sale.itemName) || null;
}

function monthBucket(key) {
  const sales = salesList().filter((sale) => monthKey(sale.at) === key);
  const totals = salesTotals(sales);
  const units = sales.reduce((sum, sale) => sum + sale.quantity, 0);
  return { units, revenue: totals.revenue, profit: totals.profit };
}

function monthKeys() {
  const current = monthKeyFromDate(new Date());
  const keys = new Set([current, shiftMonth(current, -1)]);
  for (const sale of salesList()) {
    const key = monthKey(sale.at);
    if (key) keys.add(key);
  }
  return [...keys].sort((a, b) => b.localeCompare(a)).slice(0, 12);
}

function monthSeries() {
  const current = monthKeyFromDate(new Date());
  let oldest = current;
  for (const key of monthKeys()) if (key < oldest) oldest = key;
  const rows = [];
  let cursor = oldest < shiftMonth(current, -11) ? shiftMonth(current, -11) : oldest;
  while (cursor <= current) {
    rows.push({ key: cursor, ...monthBucket(cursor) });
    cursor = shiftMonth(cursor, 1);
  }
  return rows.slice(-12);
}

function renderMonthLine() {
  const host = $("#dashMonths");
  host.replaceChildren();
  const nowKey = monthKeyFromDate(new Date());
  const rows = monthSeries();
  const profits = rows.map((row) => row.profit);
  const min = Math.min(0, ...profits);
  const max = Math.max(0, ...profits);
  const yOf = (profit) => 14 + (max === min ? 0 : (profit - min) / (max - min)) * 52;
  host.style.setProperty("--months", String(rows.length));
  host.setAttribute("role", "img");
  host.setAttribute("aria-label", rows.map((row) => {
    const now = row.key === nowKey ? ", now" : "";
    return `${monthLabel(row.key)}${now}, ${row.units} sold, ${money(row.profit)} profit`;
  }).join(". "));

  const plot = document.createElement("div");
  plot.className = "month-plot";
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", `0 0 ${Math.max(rows.length, 1)} 100`);
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("aria-hidden", "true");
  const coords = rows.map((row, index) => ({ x: index + 0.5, y: 100 - yOf(row.profit) }));
  const baseline = 100 - yOf(0);
  const base = document.createElementNS("http://www.w3.org/2000/svg", "line");
  base.setAttribute("x1", "0");
  base.setAttribute("y1", String(baseline));
  base.setAttribute("x2", String(Math.max(rows.length, 1)));
  base.setAttribute("y2", String(baseline));
  base.setAttribute("class", "month-base");
  svg.append(base);
  if (coords.length > 1) {
    const stroke = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
    stroke.setAttribute("points", coords.map((point) => `${point.x},${point.y}`).join(" "));
    stroke.setAttribute("class", "month-stroke");
    svg.append(stroke);
  }
  plot.append(svg);

  const points = document.createElement("ol");
  points.className = "month-points";
  const axis = document.createElement("ol");
  axis.className = "month-axis";
  for (const row of rows) {
    const point = document.createElement("li");
    point.style.setProperty("--y", `${yOf(row.profit)}%`);
    const profit = document.createElement("span");
    profit.className = row.profit < 0 ? "month-profit neg" : "month-profit";
    profit.textContent = money(row.profit);
    const dot = document.createElement("span");
    dot.className = "month-dot";
    point.append(profit, dot);
    points.append(point);

    const tick = document.createElement("li");
    const name = document.createElement("span");
    name.className = "month-name";
    name.textContent = monthLabel(row.key);
    if (row.key === nowKey) {
      const flag = document.createElement("span");
      flag.className = "flag";
      flag.textContent = "Now";
      name.append(flag);
    }
    const count = document.createElement("span");
    count.className = "month-count";
    count.textContent = `${row.units} sold`;
    tick.append(name, count);
    axis.append(tick);
  }
  plot.append(points);
  host.append(plot, axis);
}

function rankGroups(keyOf, labelOf) {
  const groups = new Map();
  for (const sale of salesList()) {
    const key = keyOf(sale);
    let row = groups.get(key);
    if (!row) {
      row = { label: labelOf(sale), units: 0, revenue: 0, profit: 0 };
      groups.set(key, row);
    }
    row.label = labelOf(sale);
    row.units += sale.quantity;
    row.revenue += saleTotal(sale);
    row.profit += sale.profit || 0;
  }
  return [...groups.values()]
    .sort((a, b) => b.units - a.units || b.revenue - a.revenue || a.label.localeCompare(b.label))
    .slice(0, 5);
}

function renderBars(list, rows) {
  list.replaceChildren();
  if (rows.length === 0) {
    const item = document.createElement("li");
    item.className = "empty";
    item.textContent = "No sales yet.";
    list.append(item);
    return;
  }
  const max = Math.max(...rows.map((row) => row.units), 1);
  for (const row of rows) {
    const item = document.createElement("li");
    const text = document.createElement("p");
    text.textContent = row.label;
    const meta = document.createElement("span");
    meta.className = "category";
    meta.textContent = `${money(row.revenue)} · ${money(row.profit)} profit`;
    text.append(meta);
    const aside = document.createElement("span");
    aside.className = "aside";
    aside.textContent = `${row.units} sold`;
    const track = document.createElement("div");
    track.className = "bar-track";
    track.setAttribute("aria-hidden", "true");
    const fill = document.createElement("div");
    fill.className = "bar-fill";
    fill.style.width = `${(row.units / max) * 100}%`;
    track.append(fill);
    item.append(text, aside, track);
    list.append(item);
  }
}

function eachHoldTake(onTake, onLeft, onRemain) {
  const groups = new Map();
  const movements = state.movements
    .filter((movement) => movement.type === "buy" || movement.type === "sell")
    .slice()
    .sort((a, b) => String(a.at).localeCompare(String(b.at)) || String(a.id).localeCompare(String(b.id)));
  for (const movement of movements) {
    const key = movement.itemId || movement.itemName;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(movement);
  }
  for (const list of groups.values()) {
    const lots = [];
    for (const movement of list) {
      if (movement.type === "buy") {
        if (movement.quantity > 0) {
          lots.push({
            at: movement.at,
            left: movement.quantity,
            itemId: movement.itemId,
            itemName: movement.itemName,
          });
        }
        continue;
      }
      let need = movement.quantity;
      while (need > 0 && lots.length > 0) {
        const lot = lots[0];
        const days = calendarDaysBetween(lot.at, movement.at);
        if (days == null || days < 0) break;
        const take = Math.min(need, lot.left);
        onTake(movement, days, take);
        need -= take;
        lot.left -= take;
        if (lot.left <= 0) lots.shift();
      }
      if (need > 0) onLeft(movement, need);
    }
    if (onRemain) {
      for (const lot of lots) if (lot.left > 0) onRemain(lot);
    }
  }
}

let stockAgeById = new Map();

function stockAges() {
  const oldest = new Map();
  eachHoldTake(() => {}, () => {}, (lot) => {
    const key = lot.itemId || lot.itemName;
    const current = oldest.get(key);
    if (!current || String(lot.at) < String(current.at)) oldest.set(key, lot);
  });
  const now = new Date().toISOString();
  const ages = new Map();
  for (const lot of oldest.values()) {
    const item = (lot.itemId && itemById(lot.itemId))
      || state.items.find((entry) => entry.name === lot.itemName);
    if (!item) continue;
    const days = calendarDaysBetween(lot.at, now);
    if (days == null || days < 0) continue;
    const known = ages.get(item.id);
    if (known == null || days > known) ages.set(item.id, days);
  }
  return ages;
}

function daysUntilReprice(daysInStock) {
  const intoWeek = daysInStock % 7;
  if (daysInStock > 0 && intoWeek === 0) return 0;
  return 7 - intoWeek;
}

function repriceAge(item) {
  if (!item || item.quantity <= 0) return null;
  const stockDays = stockAgeById.get(item.id);
  if (stockDays == null) return null;
  if (!item.repricedAt || !REPRICE_AT.test(item.repricedAt)) return stockDays;
  const since = calendarDaysBetween(item.repricedAt, new Date().toISOString());
  if (since == null || since < 0) return stockDays;
  return Math.min(stockDays, since);
}

function repriceWait(item) {
  const days = repriceAge(item);
  if (days == null) return null;
  return daysUntilReprice(days);
}

function priceCuts() {
  const due = [];
  for (const item of state.items) {
    const days = repriceAge(item);
    if (days == null || days < 7) continue;
    due.push({ item, days, weeks: Math.floor(days / 7) });
  }
  due.sort((a, b) => b.days - a.days || a.item.name.localeCompare(b.item.name));
  return due;
}

function renderPriceCuts() {
  const list = $("#dashReprice");
  list.replaceChildren();
  if (dueCuts.length === 0) {
    const item = document.createElement("li");
    item.className = "empty";
    item.textContent = "Nothing has been in stock for a full week.";
    list.append(item);
    return;
  }
  for (const row of dueCuts) {
    const item = document.createElement("li");
    const text = document.createElement("p");
    const name = document.createElement("button");
    name.type = "button";
    name.className = "line-btn";
    name.dataset.reprice = row.item.id;
    name.textContent = row.item.name;
    const meta = document.createElement("span");
    meta.className = "category";
    meta.textContent = row.item.repricedAt
      ? `${row.days} days since last cut`
      : `${row.days} days in stock`;
    text.append(name, meta);
    const aside = document.createElement("span");
    aside.className = "aside";
    aside.textContent = row.weeks === 1
      ? "Cut the price · 1 week"
      : `Cut the price · ${row.weeks} weeks`;
    item.append(text, aside);
    list.append(item);
  }
}

function averageHold(includeSale = () => true) {
  let weighted = 0;
  let units = 0;
  let unmatched = 0;
  const bins = HOLD_BINS.map((bin) => ({ ...bin, units: 0 }));
  eachHoldTake((sale, days, take) => {
    if (!includeSale(sale)) return;
    weighted += days * take;
    units += take;
    const bin = bins.find((row) => days >= row.min && days <= row.max);
    if (bin) bin.units += take;
  }, (sale, left) => {
    if (includeSale(sale)) unmatched += left;
  });
  return { days: units > 0 ? weighted / units : null, units, unmatched, bins };
}

function holdDaysBySale() {
  const weighted = new Map();
  const units = new Map();
  eachHoldTake((sale, days, take) => {
    weighted.set(sale.id, (weighted.get(sale.id) || 0) + days * take);
    units.set(sale.id, (units.get(sale.id) || 0) + take);
  }, () => {});
  const days = new Map();
  for (const [id, count] of units) days.set(id, count > 0 ? weighted.get(id) / count : null);
  return days;
}

const HOLD_BINS = [
  { label: "Same day", min: 0, max: 0, tone: "hold-same" },
  { label: "1–3 days", min: 1, max: 3, tone: "hold-soon" },
  { label: "4–7 days", min: 4, max: 7, tone: "hold-week" },
  { label: "8–14 days", min: 8, max: 14, tone: "hold-slow" },
  { label: "More than 14 days", min: 15, max: Infinity, tone: "hold-long" },
];

function holdText(days) {
  if (days == null) return "—";
  if (Math.round(days * 10) / 10 === 0) return "Same day";
  return formatDays(days);
}

function holdTone(days) {
  if (days == null || !Number.isFinite(Number(days))) return "";
  const rounded = Math.round(Number(days) * 10) / 10;
  const bin = HOLD_BINS.find((row) => rounded >= row.min && rounded <= row.max);
  return bin ? bin.tone : "";
}

function renderHoldBars(bins) {
  const list = $("#dashHold");
  list.replaceChildren();
  const max = Math.max(...bins.map((bin) => bin.units), 0);
  for (const bin of bins) {
    const item = document.createElement("li");
    const text = document.createElement("p");
    text.textContent = bin.label;
    const aside = document.createElement("span");
    aside.className = "aside";
    aside.textContent = `${bin.units} ${bin.units === 1 ? "unit" : "units"}`;
    const track = document.createElement("div");
    track.className = "bar-track";
    track.setAttribute("aria-hidden", "true");
    const fill = document.createElement("div");
    fill.className = "bar-fill";
    fill.style.width = max > 0 ? `${(bin.units / max) * 100}%` : "0%";
    if (bin.units === 0) fill.style.minWidth = "0";
    track.append(fill);
    item.append(text, aside, track);
    list.append(item);
  }
}

function holdNote(hold) {
  if (hold.days == null) return "No sale has an earlier purchase to measure.";
  const measured = `${hold.units} ${hold.units === 1 ? "unit" : "units"} measured from the oldest purchase still unsold.`;
  if (!hold.unmatched) return measured;
  const skipped = `${hold.unmatched} ${hold.unmatched === 1 ? "unit" : "units"} had no earlier purchase.`;
  return `${measured} ${skipped}`;
}

const SHOP_TYPES = ["Game", "Hardware", "Accessory"];
const SERIES_MARK = " · ";
const PLATFORM_MARK = "\u241f";

function versionFromName(name) {
  const text = String(name || "");
  if (/\b(?:ns\s*2|switch\s*2)\b/i.test(text)) return "NS2";
  if (/\bns\s*1\b/i.test(text)) return "NS1";
  return "";
}

function switchVersion(item) {
  if (typeBucket(item?.category) !== "Game") return "";
  if (item.platform === "NS1" || item.platform === "NS2") return item.platform;
  return versionFromName(item.name);
}

function gameLabel(name, version) {
  const pattern = version === "NS2"
    ? /\s*(?:[\[(]\s*)?(?:ns\s*2|switch\s*2)(?:\s*[\])])?\s*$/i
    : version === "NS1"
      ? /\s*(?:[\[(]\s*)?ns\s*1(?:\s*[\])])?\s*$/i
      : null;
  if (!pattern) return String(name || "");
  const stripped = String(name || "").replace(pattern, "").trim();
  return stripped || String(name || "");
}

function switchTag(item) {
  const version = switchVersion(item);
  if (!version) return "";
  const tone = version === "NS2" ? "ns2" : "ns1";
  return `<span class="switch-tag ${tone}">${version}</span>`;
}

function packCategory(item) {
  const category = String(item?.category || "General").trim() || "General";
  const series = String(item?.series || "").trim();
  let stored = !series || !SHOP_TYPES.includes(typeBucket(category))
    ? category
    : `${category}${SERIES_MARK}${series}`;
  const platform = item?.platform === "NS1" || item?.platform === "NS2" ? item.platform : "";
  if (platform && typeBucket(category) === "Game") stored += `${PLATFORM_MARK}${platform}`;
  return stored;
}

function unpackCategory(stored) {
  const rawAll = String(stored || "").trim() || "General";
  let platform = "";
  let raw = rawAll;
  const platformAt = rawAll.lastIndexOf(PLATFORM_MARK);
  if (platformAt > 0) {
    const maybe = rawAll.slice(platformAt + PLATFORM_MARK.length).trim();
    if (maybe === "NS1" || maybe === "NS2") {
      platform = maybe;
      raw = rawAll.slice(0, platformAt).trim() || "General";
    }
  }
  const mark = raw.indexOf(SERIES_MARK);
  if (mark > 0) {
    const category = typeBucket(raw.slice(0, mark));
    const series = raw.slice(mark + SERIES_MARK.length).trim();
    if (series && SHOP_TYPES.includes(category)) return { category, series, platform };
  }
  return { category: raw, series: "", platform };
}

function shownCategory(item) {
  const current = String(item?.category || "General").trim() || "General";
  const bucket = typeBucket(current);
  return SHOP_TYPES.includes(bucket) ? bucket : current;
}

function typeChoice(record) {
  const item = saleItem(record);
  if (item) return shownCategory(item);
  return shownCategory({ category: record?.category || "General" });
}

function typeOptionsHTML(selected) {
  const values = ITEM_TYPES.includes(selected) ? ITEM_TYPES : [selected, ...ITEM_TYPES];
  return values.map((value) => {
    const on = value === selected ? " selected" : "";
    return `<option value="${esc(value)}"${on}>${esc(value)}</option>`;
  }).join("");
}

function typeSelectHTML(record, title) {
  const item = saleItem(record);
  const selected = typeChoice(record);
  const target = item
    ? `data-type-item="${esc(item.id)}"`
    : record?.lineId
      ? `data-type-line="${esc(record.lineId)}"`
      : `data-type-sale="${esc(record.id)}"`;
  return `<select class="cat-select" ${target} aria-label="Type of ${esc(title)}">${typeOptionsHTML(selected)}</select>`;
}

function typeMenu(record, title) {
  return `<label class="order-category"><span>Type</span>${typeSelectHTML(record, title)}</label>`;
}

function applyShopType(item, value) {
  const next = ITEM_TYPES.find((type) => type.toLowerCase() === String(value || "").trim().toLowerCase());
  if (!next) return false;
  if (item.category === next && !String(item.series || "").trim()) return false;
  item.category = next;
  item.series = "";
  return true;
}

function assignSaleType(name, category) {
  for (const sale of salesList()) {
    if (saleItem(sale) || sale.itemName !== name) continue;
    sale.category = category;
  }
  if (!orderDraft) return;
  for (const line of orderDraft.lines) {
    if (saleItem(line) || line.itemName !== name) continue;
    line.category = category;
  }
}

function refreshTypeSelects() {
  for (const select of document.querySelectorAll("[data-type-item], [data-type-sale], [data-type-line]")) {
    if (select.dataset.typeItem) {
      const item = itemById(select.dataset.typeItem);
      if (item) select.value = shownCategory(item);
      continue;
    }
    if (select.dataset.typeSale) {
      const sale = state.movements.find((row) => row.id === select.dataset.typeSale);
      if (sale) select.value = typeChoice(sale);
      continue;
    }
    const line = orderDraft?.lines.find((row) => row.lineId === select.dataset.typeLine);
    if (line) select.value = typeChoice(line);
  }
}

function commitCategory(field) {
  const next = ITEM_TYPES.find((type) => type.toLowerCase() === String(field.value || "").trim().toLowerCase());
  if (!next) {
    refreshTypeSelects();
    return;
  }
  const item = itemById(field.dataset.typeItem);
  if (item) {
    if (!applyShopType(item, next)) {
      refreshTypeSelects();
      return;
    }
    refreshTypeSelects();
    notify(`Type of ${item.name} is now ${item.category}.`);
    save();
    render();
    return;
  }
  const line = orderDraft?.lines.find((row) => row.lineId === field.dataset.typeLine);
  const sale = state.movements.find((row) => row.id === field.dataset.typeSale);
  const source = line || sale;
  if (!source || typeChoice(source) === next) {
    refreshTypeSelects();
    return;
  }
  assignSaleType(source.itemName, next);
  refreshTypeSelects();
  notify(`Type of ${source.itemName} is now ${next}.`);
  save();
  render();
}

// Longer keys win. A group is the series title, so Breath of the Wild and Tears of the Kingdom share The Legend of Zelda.
const SERIES = [
  ["the legend of zelda", "The Legend of Zelda", "Game"],
  ["animal crossing", "Animal Crossing", "Game"],
  ["pokemon", "Pokemon", "Game"],
  ["super smash bros", "Super Smash Bros", "Game"],
  ["super mario party", "Super Mario Party", "Game"],
  ["super mario bros", "Super Mario Bros", "Game"],
  ["super mario", "Super Mario", "Game"],
  ["mario kart", "Mario Kart", "Game"],
  ["xenoblade chronicles", "Xenoblade Chronicles", "Game"],
  ["marvel ultimate alliance", "Marvel Ultimate Alliance", "Game"],
  ["red dead redemption", "Red Dead Redemption", "Game"],
  ["resident evil", "Resident Evil", "Game"],
  ["monster hunter", "Monster Hunter", "Game"],
  ["final fantasy", "Final Fantasy", "Game"],
  ["story of seasons", "Story of Seasons", "Game"],
  ["luigis mansion", "Luigi's Mansion", "Game"],
  ["dragons dogma", "Dragon's Dogma", "Game"],
  ["bravely default", "Bravely Default", "Game"],
  ["granblue fantasy", "Granblue Fantasy", "Game"],
  ["nier automata", "Nier Automata", "Game"],
  ["dark souls", "Dark Souls", "Game"],
  ["the witcher", "The Witcher", "Game"],
  ["overcooked", "Overcooked", "Game"],
  ["octopath", "Octopath Traveler", "Game"],
  ["bayonetta", "Bayonetta", "Game"],
  ["digimon", "Digimon", "Game"],
  ["persona", "Persona", "Game"],
  ["yakuza", "Yakuza", "Game"],
  ["raidou", "Raidou", "Game"],
  ["nba 2k", "NBA 2K", "Game"],
  ["nintendo switch oled", "Nintendo Switch OLED", "Hardware"],
  ["nintendo switch lite", "Nintendo Switch Lite", "Hardware"],
  ["nintendo switch pro controller", "Nintendo Switch Pro Controller", "Hardware"],
  ["nintendo switch sports", "Nintendo Switch Sports", "Hardware"],
  ["nintendo switch", "Nintendo Switch", "Hardware"],
  ["pro controller", "Nintendo Switch Pro Controller", "Accessory"],
  ["joycon", "Joy-Con", "Accessory"],
  ["sd card", "SD Card", "Accessory"],
];

function normalizeTitle(name) {
  return String(name || "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/['’]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function fallbackTitle(name) {
  let text = String(name || "Item")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\([^)]*\)/g, " ")
    .replace(/\s+\+.*$/i, "")
    .replace(/\s+w\/.*$/i, "")
    .replace(/\b(cart|used code|ns2)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  const parts = text.split(":");
  if (parts.length > 1 && /edition|remaster|complete|definitive|\bhd\b|deluxe/i.test(parts.slice(1).join(":"))) {
    text = parts[0].trim();
  }
  return text || "Item";
}

function seriesTitle(name, bucket) {
  const norm = normalizeTitle(name);
  let best = null;
  for (const [key, label, type] of SERIES) {
    if (type !== bucket || !norm.includes(key)) continue;
    if (!best || key.length > best[0].length) best = [key, label];
  }
  return best ? best[1] : fallbackTitle(name);
}

function typeBucket(category) {
  const value = String(category || "").trim().toLowerCase();
  if (/^games?$/.test(value)) return "Game";
  if (/^(hardware|consoles?)$/.test(value)) return "Hardware";
  if (/^accessor(?:y|ies)$/.test(value)) return "Accessory";
  return String(category || "Other").trim() || "Other";
}

function categoryBoards() {
  const boards = new Map(SHOP_TYPES.map((type) => [type, new Map()]));
  for (const sale of salesList()) {
    const bucket = typeBucket(saleCategory(sale));
    if (!boards.has(bucket)) boards.set(bucket, new Map());
    const groups = boards.get(bucket);
    const item = saleItem(sale);
    const custom = String(item?.series || "").trim();
    const label = custom || seriesTitle(item?.name || sale.itemName, bucket);
    let row = groups.get(label);
    if (!row) {
      row = { label, units: 0, revenue: 0, profit: 0 };
      groups.set(label, row);
    }
    row.units += sale.quantity;
    row.revenue += saleTotal(sale);
    row.profit += sale.profit || 0;
  }
  const extras = [...boards.keys()].filter((key) => !SHOP_TYPES.includes(key) && boards.get(key).size > 0);
  return [...SHOP_TYPES, ...extras].map((type) => {
    const groups = [...boards.get(type).values()]
      .sort((a, b) => b.units - a.units || b.revenue - a.revenue || a.label.localeCompare(b.label));
    return {
      type,
      groups,
      units: groups.reduce((sum, group) => sum + group.units, 0),
      revenue: groups.reduce((sum, group) => sum + group.revenue, 0),
      profit: groups.reduce((sum, group) => sum + group.profit, 0),
    };
  });
}

function renderCategoryBoards() {
  const root = $("#dashCategories");
  for (const details of root.querySelectorAll("details")) {
    if (details.open) openCategories.add(details.dataset.cat);
    else openCategories.delete(details.dataset.cat);
  }
  root.replaceChildren();
  for (const board of categoryBoards()) {
    const details = document.createElement("details");
    details.className = "cat-block";
    details.dataset.cat = board.type;
    details.open = openCategories.has(board.type);
    const summary = document.createElement("summary");
    const text = document.createElement("p");
    text.textContent = board.type;
    const meta = document.createElement("span");
    meta.className = "category";
    meta.textContent = board.units
      ? `${board.units} sold`
      : "No sales yet";
    text.append(meta);
    const aside = document.createElement("span");
    aside.className = "aside";
    aside.textContent = board.units ? `${money(board.profit)} profit` : "—";
    summary.append(text, aside);
    details.append(summary);
    if (board.groups.length === 0) {
      const empty = document.createElement("p");
      empty.className = "empty";
      empty.textContent = "No sales in this category yet.";
      details.append(empty);
    } else {
      const list = document.createElement("ul");
      for (const group of board.groups) {
        const item = document.createElement("li");
        const label = document.createElement("p");
        label.textContent = group.label;
        const groupMeta = document.createElement("span");
        groupMeta.className = "category";
        groupMeta.textContent = `${group.units} sold`;
        label.append(groupMeta);
        const groupAside = document.createElement("span");
        groupAside.className = "aside";
        groupAside.textContent = `${money(group.profit)} profit`;
        item.append(label, groupAside);
        list.append(item);
      }
      details.append(list);
    }
    root.append(details);
  }
}

function renderDashboard() {
  const summary = stats();
  const sales = salesList();
  const waiting = sales.filter(isPending);
  const pending = waiting.reduce((sum, sale) => sum + saleTotal(sale), 0);
  const funds = totalFunds();

  const fundsEl = $("#dash-funds");
  fundsEl.textContent = money(funds);
  fundsEl.classList.toggle("neg", funds < 0);
  $("#dash-pending").textContent = money(pending);
  $("#dash-credit").hidden = waiting.length === 0;
  $("#dash-upcoming").textContent = money(sumAmount(state.upcoming));
  $("#dash-reprice").textContent = String(dueCuts.length);
  $("#dashStock").textContent = `${summary.quantity} on hand · ${money(summary.cost)} total cost`;

  renderPriceCuts();
  renderMonthLine();

  renderCategoryBoards();
  renderBars($("#dashItems"), rankGroups(
    (sale) => sale.itemId || sale.itemName,
    (sale) => saleItem(sale)?.name || sale.itemName,
  ));

  const hold = averageHold();
  $("#dashDelta").textContent = formatDays(hold.days);
  $("#dashDeltaNote").textContent = holdNote(hold);
  renderHoldBars(hold.bins);
}

function profitTone(amount) {
  const cents = Math.round(Number(amount) || 0);
  if (cents < 9900) return "profit-low";
  if (cents <= 14900) return "profit-mid";
  if (cents <= 24900) return "profit-good";
  return "profit-great";
}

function paintProfit(el, amount) {
  el.classList.remove("neg", "profit-low", "profit-mid", "profit-good", "profit-great");
  el.classList.add(profitTone(amount));
}

function saleCategory(sale) {
  const item = saleItem(sale);
  if (item) return item.category || "General";
  return sale.category || "General";
}

function renderSales() {
  const query = $("#saleSearch").value;
  const date = $("#saleDate").value;
  const orders = orderGroups(salesList());
  const matched = orders.filter((order) => (!date || monthKey(order.at) === date) && textMatch(
    query,
    ...order.lines.flatMap((sale) => {
      const item = saleItem(sale);
      return [sale.itemName, item?.condition || "", item?.category || sale.category || "", item?.series || ""];
    }),
  ));
  const pages = Math.max(1, Math.ceil(matched.length / ORDERS_PER_PAGE));
  salePage = Math.min(pages, Math.max(1, salePage));
  const start = (salePage - 1) * ORDERS_PER_PAGE;
  const shown = matched.slice(start, start + ORDERS_PER_PAGE);
  $("#salePager").hidden = pages === 1;
  $("#salePageLabel").textContent = `Page ${salePage} of ${pages}`;
  $("#salePrev").disabled = salePage === 1;
  $("#saleNext").disabled = salePage === pages;
  const monthSales = salesList().filter((sale) => monthKey(sale.at) === monthKeyFromDate(new Date()));
  const sold = monthSales.reduce((sum, sale) => sum + sale.quantity, 0);
  const profit = monthSales.reduce((sum, sale) => sum + (sale.profit || 0), 0);
  const waiting = salesList().filter(isPending);
  const pending = waiting.reduce((sum, sale) => sum + saleTotal(sale), 0);
  $("#sale-sold").textContent = String(sold);
  const profitEl = $("#sale-profit");
  profitEl.textContent = money(profit);
  paintProfit(profitEl, profit);
  const month = monthKeyFromDate(new Date());
  const hold = averageHold((sale) => monthKey(sale.at) === month);
  $("#sale-delta").textContent = formatDays(hold.days);
  $("#sale-pending").textContent = money(pending);
  $("#sale-credit").hidden = waiting.length === 0;
  const holds = holdDaysBySale();
  const message = salesList().length === 0
    ? "No orders yet."
    : "Nothing in this view.";
  fillTable($("#saleRows"), shown, 9, message, (order) => {
    const quantity = order.lines.reduce((sum, sale) => sum + sale.quantity, 0);
    const total = order.lines.reduce((sum, sale) => sum + saleTotal(sale), 0);
    const profit = order.lines.reduce((sum, sale) => sum + (sale.profit || 0), 0);
    const pending = order.lines.some(isPending);
    const payment = pending
      ? `<span class="pay pay-credit">COP/COD</span>`
      : `<span class="pay pay-cash">Cash/Bank Transfer</span>`;
    const names = order.lines.map((sale) => {
      const qty = order.lines.length > 1 ? ` × ${sale.quantity}` : "";
      return `<span class="order-line">${esc(saleTitle(sale))}${qty}</span>`;
    }).join("");
    const categories = order.lines.map((sale) => typeSelectHTML(sale, saleTitle(sale))).join("");
    const deltas = order.lines.map((sale) => {
      const days = holds.get(sale.id);
      return `<span class="delta ${holdTone(days)}">${esc(holdText(days))}</span>`;
    }).join("");
    const label = esc(orderTitle(order.lines));
    const armed = saleDeleteArmedId === order.id;
    return `<tr>
      <td data-label="Date"><span><time datetime="${esc(order.at)}">${esc(formatWhen(order.at))}</time></span></td>
      <td class="order-names" data-label="">${names}</td>
      <td class="order-cats" data-label="Type">${categories}</td>
      <td class="order-deltas" data-label="Delta">${deltas}</td>
      <td class="num" data-label="Qty">${quantity}</td>
      <td class="num" data-label="Total">${money(total)}</td>
      <td class="num ${profitTone(profit)}" data-label="Profit">${money(profit)}</td>
      <td data-label="Payment">${payment}</td>
      <td class="actions" data-label="">
        <div class="row-actions">
          <button type="button" class="icon-act" data-sale="edit" data-id="${esc(order.id)}" aria-label="Edit order of ${label}">${ICON_PENCIL}</button>
          <button type="button" class="icon-act${armed ? " armed" : ""}" data-sale="delete" data-id="${esc(order.id)}" aria-label="${armed ? `Confirm remove order of ${label}` : `Remove order of ${label}`}">${ICON_TRASH}</button>
        </div>
      </td>
    </tr>`;
  });
}

function expenseRow(row, kind) {
  const flag = kind === "upcoming" ? dueFlag(row.date) : "";
  const overdue = flag === "Overdue";
  const flagHtml = flag ? `<span class="flag">${esc(flag)}</span>` : "";
  const plan = kind === "upcoming" ? installmentOf(row) : null;
  const detail = plan
    ? `${row.category} · Installment · month ${plan.month} of ${plan.term}`
    : kind === "upcoming"
      ? `${row.category} · Straight`
      : row.category;
  const paid = kind === "upcoming"
    ? `<button type="button" class="texty" data-paid="${esc(row.id)}">${plan ? `Pay month ${plan.month}` : "Pay"}</button><span class="dot" aria-hidden="true">·</span>`
    : "";
  return `<tr class="${overdue ? "is-low" : ""}">
    <td class="item" data-label="">
      <button type="button" class="item-name" data-record="${kind}" data-id="${esc(row.id)}">${esc(row.name)}</button>
      <span class="category">${esc(detail)}</span>
    </td>
    <td data-label="${kind === "upcoming" ? "Deadline" : "Paid"}"><span>${esc(formatDay(row.date))} ${flagHtml}</span></td>
    <td class="num" data-label="Amount">${money(row.amount)}</td>
    <td class="actions" data-label="">
      ${paid}
      <button type="button" class="texty" data-record="${kind}" data-id="${esc(row.id)}">Edit</button>
    </td>
  </tr>`;
}

function renderExpenses() {
  const query = $("#expenseSearch").value;
  const month = $("#expenseMonth").value;
  const matched = state.expenses
    .filter((row) => !month || row.date.slice(0, 7) === month)
    .filter((row) => textMatch(query, row.name, row.category, row.notes))
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name));
  const source = matched;
  $("#expense-total").textContent = money(sumAmount(source));
  $("#expense-month").textContent = money(sumAmount(source.filter((row) => inThisMonth(row.date))));
  $("#expense-count").textContent = String(source.length);
  const message = state.expenses.length === 0 ? "No expenses yet." : "Nothing in this view.";
  fillTable($("#expenseRows"), matched, 4, message, (row) => expenseRow(row, "expense"));
}

function renderUpcoming() {
  const query = $("#upcomingSearch").value;
  const matched = state.upcoming
    .filter((row) => textMatch(query, row.name, row.category, row.notes, row.plan))
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
  const source = query.trim() ? matched : state.upcoming;
  const soon = source.filter((row) => {
    const days = daysUntil(row.date);
    return Number.isFinite(days) && days <= 30;
  });
  const next = [...source].sort((a, b) => a.date.localeCompare(b.date))[0];
  $("#upcoming-total").textContent = money(sumAmount(source));
  $("#upcoming-soon").textContent = money(sumAmount(soon));
  $("#upcoming-next").textContent = next ? formatDay(next.date) : "—";
  const message = state.upcoming.length === 0 ? "Nothing scheduled." : "Nothing in this view.";
  fillTable($("#upcomingRows"), matched, 4, message, (row) => expenseRow(row, "upcoming"));
}

function renderInvestors() {
  const query = $("#investorSearch").value;
  const matched = state.investors
    .filter((row) => textMatch(query, row.name, row.notes))
    .slice()
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
  const source = query.trim() ? matched : state.investors;
  const largest = source.reduce((max, row) => Math.max(max, row.amount), 0);
  $("#investor-capital").textContent = money(sumAmount(source));
  $("#investor-count").textContent = String(source.length);
  $("#investor-largest").textContent = money(largest);
  const message = state.investors.length === 0 ? "No investors yet." : "Nothing in this view.";
  fillTable($("#investorRows"), matched, 5, message, (row) => {
    const share = row.share == null ? "—" : `${row.share}%`;
    const notes = row.notes ? `<span class="category">${esc(row.notes)}</span>` : "";
    return `<tr>
      <td class="item" data-label="">
        <button type="button" class="item-name" data-record="investor" data-id="${esc(row.id)}">${esc(row.name)}</button>
        ${notes}
      </td>
      <td class="num" data-label="Invested">${money(row.amount)}</td>
      <td class="num" data-label="Share">${share}</td>
      <td data-label="Since"><span>${esc(formatDay(row.date))}</span></td>
      <td class="actions" data-label="">
        <button type="button" class="texty" data-record="investor" data-id="${esc(row.id)}">Edit</button>
      </td>
    </tr>`;
  });
}

function historyStamp(date) {
  const day = String(date || "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? `${day}T12:00:00.000Z` : "";
}

function historyEvents() {
  const events = [];
  for (const investor of state.investors) {
    events.push({
      at: historyStamp(investor.date),
      kind: "Capital",
      flow: "in",
      name: investor.name,
      detail: "Investor capital",
      amount: investor.amount || 0,
    });
  }
  for (const order of orderGroups(salesList())) {
    const collected = order.lines.filter((sale) => !isPending(sale));
    const waiting = order.lines.filter(isPending);
    if (collected.length) {
      events.push({
        at: order.at,
        kind: "Sale",
        flow: "in",
        name: orderTitle(collected),
        detail: "Collected sale",
        amount: collected.reduce((sum, sale) => sum + saleTotal(sale), 0),
      });
    }
    if (waiting.length) {
      events.push({
        at: order.at,
        kind: "Pending",
        flow: "pending",
        name: orderTitle(waiting),
        detail: "COP/COD not credited yet",
        amount: waiting.reduce((sum, sale) => sum + saleTotal(sale), 0),
      });
    }
  }
  for (const movement of state.movements) {
    if (movement.type !== "buy") continue;
    events.push({
      at: movement.at,
      kind: "Purchase",
      flow: "out",
      name: movement.quantity > 1 ? `${movement.quantity} × ${movement.itemName}` : movement.itemName,
      detail: "Stock purchase",
      amount: (movement.unitCost || 0) * movement.quantity,
    });
  }
  for (const expense of state.expenses) {
    events.push({
      at: historyStamp(expense.date),
      kind: "Expense",
      flow: "out",
      name: expense.name,
      detail: expense.category || "Expense",
      amount: expense.amount || 0,
    });
  }
  if (state.fundsAdjustment) {
    const amount = state.fundsAdjustment;
    events.push({
      at: "",
      undated: true,
      kind: "Correction",
      flow: amount > 0 ? "in" : "out",
      name: "Manual total funds",
      detail: "Current correction from the dashboard",
      amount: Math.abs(amount),
    });
  }
  const ordered = events.slice().sort((a, b) => {
    if (Boolean(a.undated) !== Boolean(b.undated)) return a.undated ? 1 : -1;
    return String(a.at).localeCompare(String(b.at)) || a.name.localeCompare(b.name);
  });
  let balance = 0;
  for (const event of ordered) {
    if (event.flow === "in") balance += event.amount;
    else if (event.flow === "out") balance -= event.amount;
    event.balance = event.flow === "pending" ? null : balance;
  }
  return ordered.reverse();
}

function renderHistory() {
  const events = historyEvents();
  const inflow = events.filter((event) => event.flow === "in").reduce((sum, event) => sum + event.amount, 0);
  const outflow = events.filter((event) => event.flow === "out").reduce((sum, event) => sum + event.amount, 0);
  const pending = events.filter((event) => event.flow === "pending").reduce((sum, event) => sum + event.amount, 0);
  const balance = inflow - outflow;
  $("#history-in").textContent = money(inflow);
  $("#history-out").textContent = money(outflow);
  const balanceEl = $("#history-balance");
  balanceEl.textContent = money(balance);
  balanceEl.classList.toggle("neg", balance < 0);
  $("#history-pending").textContent = money(pending);
  const query = $("#historySearch").value;
  const shown = events.filter((event) => textMatch(query, event.name, event.kind, event.detail));
  const tone = { Sale: "pay-cash", Capital: "pay-cash", Purchase: "pay-out", Expense: "pay-out", Pending: "pay-credit", Correction: "pay-out" };
  fillTable($("#historyRows"), shown, 6, events.length ? "Nothing in this view." : "No transactions yet.", (event) => {
    const when = event.at ? (String(event.at).includes("T") ? formatWhen(event.at) : formatDay(event.at)) : "—";
    const inward = event.flow === "in" ? money(event.amount) : "—";
    const outward = event.flow === "out" ? money(event.amount) : "—";
    const after = event.balance == null ? "—" : money(event.balance);
    return `<tr>
      <td data-label="Date"><span>${esc(when)}</span></td>
      <td class="item" data-label="">
        <span class="item-name">${esc(event.name)}</span>
        <span class="category">${esc(event.detail)}</span>
      </td>
      <td data-label="Kind"><span class="pay ${event.kind === "Correction" && event.flow === "in" ? "pay-cash" : tone[event.kind] || "pay-cash"}">${esc(event.kind)}</span></td>
      <td class="num" data-label="In">${inward}</td>
      <td class="num${event.flow === "out" ? " neg" : ""}" data-label="Out">${outward}</td>
      <td class="num${event.balance < 0 ? " neg" : ""}" data-label="Balance">${after}</td>
    </tr>`;
  });
}

const captionDate = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Manila", month: "long", day: "numeric", year: "numeric",
});
const captionTime = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Manila", hour: "numeric", minute: "2-digit", hour12: true,
});
const wholePesoPrice = new Intl.NumberFormat("en-PH", {
  style: "currency", currency: "PHP", maximumFractionDigits: 0, minimumFractionDigits: 0,
});

function captionStock(items, platform) {
  const games = items.filter((item) => switchVersion(item) === platform);
  if (!games.length) return "";
  const withCase = games.filter((item) => item.condition === "Complete w/ Case");
  const cartOnly = games.filter((item) => item.condition === "Cartridge Only");
  const split = withCase.length > 0 && cartOnly.length > 0;
  function listings(rows) {
    const lines = rows.map((item) => {
      const title = gameLabel(item.name, platform);
      const details = [];
      if (item.condition === "Cartridge Only" && !split) details.push("Cart Only");
      if (item.codeStatus === "unused") details.push("Unused Code");
      if (item.codeStatus === "used") details.push("Used Code");
      const label = details.length ? ` (${details.join(", ")})` : "";
      const price = item.price % 100 ? money(item.price) : wholePesoPrice.format(item.price / 100);
      return { title, line: `• ${esc(title)}${label}: <strong>${price}</strong>` };
    });
    lines.sort((a, b) => a.title.localeCompare(b.title, "en", { sensitivity: "base", numeric: true }) || a.line.localeCompare(b.line));
    return [...new Set(lines.map((entry) => entry.line))].join("\n");
  }
  const heading = `<strong>NINTENDO SWITCH ${platform === "NS2" ? "2" : "1"} GAMES</strong>`;
  const blocks = [];
  if (split) {
    blocks.push(`<strong>WITH CASE</strong>\n${listings(withCase)}`, `<strong>CART ONLY</strong>\n${listings(cartOnly)}`);
    const other = games.filter((item) => !withCase.includes(item) && !cartOnly.includes(item));
    if (other.length) blocks.push(`<strong>OTHER CONDITION</strong>\n${listings(other)}`);
  } else {
    blocks.push(listings(games));
  }
  return `${heading}\n${blocks.join("\n\n")}`;
}

function renderCaption() {
  const games = state.items.filter((item) => item.quantity > 0 && !item.reserved && typeBucket(item.category) === "Game");
  const sections = ["NS2", "NS1"].map((platform) => captionStock(games, platform)).filter(Boolean);
  const missing = games.filter((item) => !switchVersion(item)).length;
  const warnings = [];
  if (!sections.length) warnings.push("No available Switch games to post.");
  if (missing) warnings.push(`Set the Switch version in Inventory to include ${missing} more ${missing === 1 ? "listing" : "listings"}.`);
  const notice = $("#captionNotice");
  notice.textContent = warnings.join(" ");
  notice.hidden = !warnings.length;
  $("#addBtn").disabled = !sections.length;
  const preview = $("#stockCaption");
  preview.hidden = !sections.length;
  if (!sections.length) {
    preview.replaceChildren();
    return;
  }
  const now = new Date();
  const stamp = `${captionDate.format(now)} • ${captionTime.format(now).replace(":00", "")}`;
  const caption = `<strong>FOR SALE @ Pixel Bros!</strong>
💰 Need cash? We're always buying games! PM us your offers.
🔄 Trades accepted! Trade values are higher than listed prices.
ㅤ
💚 <strong>BUNDLE DEALS</strong> 💛
• 2 games: <strong>₱100 OFF</strong>
• 3 games: <strong>₱100 OFF + FREE LBC/J&amp;T shipping</strong>
ㅤ
<strong>AVAILABLE STOCK | ${stamp}</strong>
ㅤ
${sections.join("\nㅤ\n")}
ㅤ
📍 <strong>PICKUP / DELIVERY (PREFERRED)</strong>
• Maypajo, South Caloocan
• Lalamove / GrabExpress / J&amp;T / LBC / Courier of your choice

<em>Shipping fee is shouldered by the buyer unless eligible for free shipping.</em>

🤝 <strong>MEETUPS</strong>
• Maypajo, Caloocan
• SM Center Sangandaan
• SM City Grand Central
• LRT Stations

<em>Nearby meetups or by schedule. Mall and LRT meetups: Tues/Thurs, 10 AM.</em>

💳 <strong>PAYMENT:</strong> Cash / GCash / Bank Transfer

📩 PM us for reservations, inquiries, or offers!`;
  preview.innerHTML = caption.replaceAll("\n", "<br>");
}

async function copyCaption() {
  renderCaption();
  const preview = $("#stockCaption");
  if (preview.hidden) return;
  const plain = preview.innerText;
  if (navigator.clipboard?.write && typeof ClipboardItem !== "undefined") {
    try {
      await navigator.clipboard.write([new ClipboardItem({
        "text/html": new Blob([preview.innerHTML], { type: "text/html" }),
        "text/plain": new Blob([plain], { type: "text/plain" }),
      })]);
      notify("Caption copied.");
      return;
    } catch { /* Try plain text when formatted copying is unavailable. */ }
  }
  try {
    await navigator.clipboard.writeText(plain);
    notify("Caption copied.");
  } catch {
    const range = document.createRange();
    range.selectNodeContents(preview);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    notify("Caption selected. Use Copy to copy it.");
  }
}

function render() {
  stockAgeById = stockAges();
  dueCuts = priceCuts();
  renderChrome();
  if (ui.tab === "caption") renderCaption();
  renderDashboard();
  renderStats();
  renderSort();
  renderRows();
  renderMovements();
  renderSales();
  renderExpenses();
  renderUpcoming();
  renderInvestors();
  renderHistory();
}

const ITEM_TYPES = SALE_TYPES;

const ITEM_CONDITIONS = {
  Game: ["Complete w/ Case", "Cartridge Only"],
  Hardware: ["Complete w/ Box & Charger", "Complete Accessories", "Charger Only", "Unit Only", "Others"],
  Accessory: [],
};

function fillTypes(selected) {
  const select = $("#itemForm").category;
  const values = !selected || ITEM_TYPES.includes(selected) ? ITEM_TYPES : [selected, ...ITEM_TYPES];
  select.innerHTML = values.map((value) => `<option value="${esc(value)}">${esc(value)}</option>`).join("");
  select.value = selected && values.includes(selected) ? selected : ITEM_TYPES[0];
}

function fillConditions(type, selected) {
  const field = $("#field-condition");
  const select = $("#itemForm").condition;
  const options = ITEM_CONDITIONS[type] || [];
  $("#field-type").classList.toggle("wide", options.length === 0);
  if (options.length === 0) {
    field.hidden = true;
    select.required = false;
    select.innerHTML = "";
    select.setCustomValidity("");
    return;
  }
  field.hidden = false;
  select.required = true;
  const values = selected && !options.includes(selected) ? [selected, ...options] : options;
  select.innerHTML = values.map((value) => `<option value="${esc(value)}">${esc(value)}</option>`).join("");
  select.value = selected && values.includes(selected) ? selected : options[0];
}

function fillVersion(type, selected) {
  const field = $("#field-version");
  const select = $("#itemForm").platform;
  const game = typeBucket(type) === "Game";
  $("#field-code").hidden = !game;
  $("#itemForm").codeStatus.disabled = !game;
  field.hidden = !game;
  select.disabled = !game;
  if (!game) return;
  select.value = selected === "NS1" || selected === "NS2" ? selected : "";
}

function setRemoveArmed(armed) {
  removeArmed = armed;
  const button = $("#removeBtn");
  button.textContent = armed ? "Confirm remove" : "Remove item";
  button.classList.toggle("armed", armed);
}

function updateItemPreview() {
  const form = $("#itemForm");
  const preview = $("#itemPreview");
  if (form.cost.value === "" || form.price.value === "") {
    preview.textContent = "Profit appears once buy and sell prices are set.";
    preview.classList.remove("neg");
    return;
  }
  const profit = Math.max(0, cents(form.price.value || 0)) - Math.max(0, cents(form.cost.value || 0));
  const quantity = $("#field-quantity").hidden ? 1 : Math.max(0, int(form.quantity.value));
  preview.textContent = quantity > 1
    ? `${money(profit)} profit each · ${money(profit * quantity)} for ${quantity}`
    : `${money(profit)} profit`;
  preview.classList.toggle("neg", profit < 0);
}

function setItemQuantityField(adding) {
  const field = $("#field-quantity");
  const input = $("#itemForm").quantity;
  field.hidden = false;
  input.disabled = false;
  input.required = true;
  input.min = adding ? "1" : "0";
}

function openItemDialog(id, focusPrice = false) {
  const form = $("#itemForm");
  const item = id ? itemById(id) : null;
  editingId = item ? item.id : null;
  setRemoveArmed(false);
  form.reset();
  $("#itemHeading").textContent = item ? "Edit item" : "New item";
  $("#removeBtn").hidden = !item;
  setItemQuantityField(!item);

  if (item) {
    form.name.value = item.name;
    form.quantity.value = String(item.quantity);
    fillTypes(item.category);
    fillConditions(form.category.value, item.condition || "");
    fillVersion(form.category.value, item.platform || versionFromName(item.name));
    form.codeStatus.value = item.codeStatus || "";
    form.cost.value = (item.cost / 100).toFixed(2);
    form.price.value = (item.price / 100).toFixed(2);
    form.notes.value = item.notes;
    setReserveFields(item);
  } else {
    fillTypes("Game");
    fillConditions("Game", "");
    fillVersion("Game", "NS1");
    setReserveFields(null);
  }

  updateItemPreview();
  rememberFocus();
  $("#itemDialog").showModal();
  if (focusPrice && item) {
    form.price.focus();
    form.price.select();
  } else {
    form.name.focus();
  }
}

function requireText(input, message) {
  if (input.value.trim()) {
    input.setCustomValidity("");
    return true;
  }
  input.setCustomValidity(message);
  return false;
}

function readItemForm(form) {
  const existing = editingId ? itemById(editingId) : null;
  const type = form.category.value;
  const hasCondition = (ITEM_CONDITIONS[type] || []).length > 0;
  return {
    name: form.name.value.trim(),
    category: type,
    series: existing && existing.category === type ? String(existing.series || "").trim() : "",
    condition: hasCondition ? form.condition.value : "",
    codeStatus: typeBucket(type) === "Game" ? form.codeStatus.value : "",
    platform: typeBucket(type) === "Game" && (form.platform.value === "NS1" || form.platform.value === "NS2") ? form.platform.value : "",
    quantity: existing ? Math.max(0, int(form.quantity.value)) : Math.max(1, int(form.quantity.value)),
    cost: Math.max(0, cents(form.cost.value)),
    price: Math.max(0, cents(form.price.value)),
    reorderAt: existing ? existing.reorderAt : 0,
    notes: form.notes.value.trim(),
    reserved: form.reserved.checked,
    reservePurpose: form.reserved.checked ? form.reservePurpose.value : "sale",
    fulfillOn: form.reserved.checked && /^\d{4}-\d{2}-\d{2}$/.test(form.fulfillOn.value) ? form.fulfillOn.value : "",
  };
}

function setReserveFields(item) {
  const form = $("#itemForm");
  form.reserved.checked = Boolean(item?.reserved);
  form.reservePurpose.value = item?.reservePurpose || "sale";
  $("#field-purpose").hidden = !form.reserved.checked;
  form.fulfillOn.value = item?.fulfillOn || "";
  $("#field-fulfill").hidden = !form.reserved.checked;
}

function onItemSubmit(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const nameOk = requireText(form.name, "Enter a name.");
  const typeOk = requireText(form.category, "Choose a type.");
  const needsCondition = (ITEM_CONDITIONS[form.category.value] || []).length > 0;
  const conditionOk = needsCondition ? requireText(form.condition, "Choose a condition.") : true;
  if (!editingId) {
    const quantity = int(form.quantity.value);
    form.quantity.setCustomValidity(quantity < 1 ? "Add at least 1." : "");
  }
  if (!nameOk || !typeOk || !conditionOk || !form.reportValidity()) return;

  const draft = readItemForm(form);
  if (editingId) {
    const item = itemById(editingId);
    if (!item) return;
    const previousQty = item.quantity;
    const previousPrice = item.price;
    const fundsBefore = totalFunds();
    state.fundsAdjustment += (item.cost - draft.cost) * draft.quantity;
    Object.assign(item, draft);
    if (draft.price !== previousPrice) item.repricedAt = new Date().toISOString();
    if (draft.quantity !== previousQty) {
      pushMovement({
        type: "recount",
        itemId: item.id,
        itemName: item.name,
        quantity: item.quantity,
        unitCost: previousQty,
      });
      notify(`Recounted ${item.name} to ${item.quantity}.${fundsChangeNote(fundsBefore)}`);
    } else if (draft.price !== previousPrice) {
      notify(`Repriced ${item.name}. Next cut in 7 days.${fundsChangeNote(fundsBefore)}`);
    } else {
      notify(`Updated ${item.name}.${fundsChangeNote(fundsBefore)}`);
    }
    flash(item.id);
  } else {
    const item = { id: uid(), ...draft };
    state.items.push(item);
    if (item.quantity > 0) {
      pushMovement({
        type: "buy",
        itemId: item.id,
        itemName: item.name,
        quantity: item.quantity,
        unitCost: item.cost,
      });
    }
    ui.query = "";
    $("#search").value = "";
    flash(item.id);
    notify(item.quantity > 1 ? `Added ${item.quantity} × ${item.name}.` : `Added ${item.name}.`);
  }

  save();
  render();
  $("#itemDialog").close();
}

function removeInventoryItem(item) {
  for (const sale of salesList()) {
    if (saleItem(sale) === item) sale.category = shownCategory(item);
  }
  state.items = state.items.filter((entry) => entry.id !== item.id);
  const refund = typeBucket(item.category) === "Game" ? item.cost * item.quantity : 0;
  state.fundsAdjustment += refund;
  notify(`Removed ${item.name}.${refund ? ` Returned ${money(refund)} to total funds.` : ""}`);
}

function deleteItem(id) {
  if (deleteArmedId !== id) {
    deleteArmedId = id;
    render();
    return;
  }
  const item = itemById(id);
  if (!item) return;
  removeInventoryItem(item);
  deleteArmedId = null;
  save();
  render();
}

function removeItem() {
  if (!editingId) return;
  if (!removeArmed) {
    setRemoveArmed(true);
    return;
  }
  const item = itemById(editingId);
  if (!item) return;
  removeInventoryItem(item);
  save();
  render();
  $("#itemDialog").close();
}

function releasedQty(itemId) {
  if (!orderDraft) return 0;
  const previous = salesList()
    .filter((sale) => orderKey(sale) === orderDraft.id && sale.itemId === itemId)
    .reduce((sum, sale) => sum + sale.quantity, 0);
  const stillHeld = orderDraft.lines
    .filter((line) => line.itemId === itemId)
    .reduce((sum, line) => sum + (line.held || 0), 0);
  return Math.max(0, previous - stillHeld);
}

function lineAvailable(line) {
  const item = itemById(line.itemId);
  return (item ? item.quantity : 0) + (line.held || 0);
}

function freshLine(item, held = 0) {
  return {
    lineId: uid(),
    itemId: item.id,
    itemName: item.name,
    category: shownCategory(item),
    quantity: 1,
    unitPrice: item.price,
    unitCost: item.cost,
    held,
  };
}

function lineFromSale(sale) {
  return {
    lineId: uid(),
    itemId: sale.itemId,
    itemName: sale.itemName,
    quantity: sale.quantity,
    unitPrice: sale.unitPrice || 0,
    unitCost: sale.unitCost || 0,
    held: sale.quantity,
    category: sale.category || "",
  };
}

function orderGameChoices() {
  const taken = new Set(orderDraft.lines.map((line) => line.itemId));
  return state.items
    .filter((item) => !taken.has(item.id) && item.quantity + releasedQty(item.id) > 0)
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name));
}

function readOrderLines() {
  if (!orderDraft) return;
  for (const line of orderDraft.lines) {
    const row = document.querySelector(`#orderLines [data-line="${CSS.escape(line.lineId)}"]`);
    if (!row) continue;
    line.quantity = Math.max(0, int(row.querySelector("[data-field=qty]").value));
    line.unitPrice = Math.max(0, cents(row.querySelector("[data-field=price]").value || 0));
  }
}

function updateOrderPreview() {
  const preview = $("#sellPreview");
  const lines = orderDraft ? orderDraft.lines : [];
  if (!lines.length) {
    preview.textContent = "Add a game to this order.";
    preview.classList.remove("neg");
    return;
  }
  const revenue = lines.reduce((sum, line) => sum + (line.unitPrice || 0) * line.quantity, 0);
  const profit = lines.reduce((sum, line) => sum + ((line.unitPrice || 0) - (line.unitCost || 0)) * line.quantity, 0);
  const games = `${lines.length} ${lines.length === 1 ? "game" : "games"}`;
  const waiting = $("#sellForm").terms.value === "cop" ? " · COP/COD pending" : "";
  preview.textContent = `${games} · ${money(revenue)} · ${money(profit)} profit${waiting}`;
  preview.classList.toggle("neg", profit < 0);
}

function renderOrderEditor() {
  const list = $("#orderLines");
  if (!orderDraft.lines.length) {
    list.innerHTML = `<li class="empty">Add a game to this order.</li>`;
  } else {
    list.innerHTML = orderDraft.lines.map((line) => {
      const available = lineAvailable(line);
      const item = saleItem(line);
      const meta = item
        ? `${available} available · cost ${money(line.unitCost || 0)}`
        : `Recorded cost ${money(line.unitCost || 0)}`;
      return `<li data-line="${esc(line.lineId)}">
        <div class="order-about">
          <p class="order-title">${esc(saleTitle(line))}</p>
          <p class="order-meta">${esc(meta)}</p>
        </div>
        ${typeMenu(line, saleTitle(line))}
        <label>
          <span>Qty</span>
          <input data-field="qty" type="number" min="1" max="${available}" step="1" inputmode="numeric" value="${line.quantity}" aria-label="Quantity of ${esc(saleTitle(line))}">
        </label>
        <label>
          <span>Price</span>
          <input data-field="price" type="number" min="0" step="0.01" inputmode="decimal" value="${((line.unitPrice || 0) / 100).toFixed(2)}" aria-label="Sale price of ${esc(saleTitle(line))}">
        </label>
        <button type="button" class="quiet" data-remove-line="${esc(line.lineId)}">Remove</button>
      </li>`;
    }).join("");
  }

  const choices = orderGameChoices();
  const select = $("#orderItem");
  select.replaceChildren();
  if (!choices.length) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = "No games in stock";
    select.append(option);
    select.disabled = true;
    $("#orderAdd").disabled = true;
  } else {
    select.disabled = false;
    $("#orderAdd").disabled = false;
    for (const item of choices) {
      const option = document.createElement("option");
      option.value = item.id;
      const condition = item.condition ? ` · ${item.condition}` : "";
      const available = item.quantity + releasedQty(item.id);
      option.textContent = `${item.name}${condition} · ${available} available`;
      select.append(option);
    }
  }
  updateOrderPreview();
}

function showOrderDialog() {
  renderOrderEditor();
  rememberFocus();
  $("#sellDialog").showModal();
  const qty = $("#orderLines [data-field=qty]");
  if (qty) {
    qty.focus();
    qty.select();
  } else if (!$("#orderItem").disabled) {
    $("#orderItem").focus();
  }
}

function openOrder(lines, existing) {
  orderDraft = {
    id: existing ? existing.id : uid(),
    at: existing ? existing.at : "",
    lines,
  };
  const form = $("#sellForm");
  form.reset();
  form.terms.value = existing?.pending ? "cop" : "paid";
  $("#sellHeading").textContent = existing ? "Edit order" : "New order";
  $("#sellSubmit").textContent = existing ? "Save order" : "Record order";
  showOrderDialog();
}

function openNewOrder() {
  openOrder([]);
}

function openSaleEdit(id) {
  const lines = salesList().filter((sale) => orderKey(sale) === id);
  if (!lines.length) return;
  const at = lines.reduce((earliest, sale) => String(sale.at) < String(earliest) ? sale.at : earliest, lines[0].at);
  openOrder(lines.map(lineFromSale), { id, at, pending: lines.some(isPending) });
}

function addOrderGame() {
  if (!orderDraft) return;
  readOrderLines();
  const item = itemById($("#orderItem").value);
  if (!item || item.quantity < 1) return;
  orderDraft.lines.push(freshLine(item, releasedQty(item.id)));
  renderOrderEditor();
  const added = [...$("#orderLines").querySelectorAll("[data-field=qty]")].at(-1);
  if (added) {
    added.focus();
    added.select();
  }
}

function deleteSale(id) {
  if (saleDeleteArmedId !== id) {
    saleDeleteArmedId = id;
    render();
    return;
  }
  const lines = salesList().filter((sale) => orderKey(sale) === id);
  if (!lines.length) return;
  const before = totalFunds();
  for (const sale of lines) {
    const item = saleItem(sale);
    if (item) item.quantity += sale.quantity;
  }
  state.movements = state.movements.filter((movement) => !(movement.type === "sell" && orderKey(movement) === id));
  saleDeleteArmedId = null;
  notify(`Removed order of ${orderTitle(lines)}.${fundsChangeNote(before)}`);
  save();
  render();
}

function openFundsDialog() {
  const form = $("#fundsForm");
  form.amount.value = (totalFunds() / 100).toFixed(2);
  rememberFocus();
  $("#fundsDialog").showModal();
  form.amount.focus();
  form.amount.select();
}

function onFundsSubmit(event) {
  event.preventDefault();
  const next = cents(event.currentTarget.amount.value);
  state.fundsAdjustment = next - computedFunds();
  notify(`Total funds set to ${money(next)}.`);
  save();
  render();
  $("#fundsDialog").close();
}

function onSellSubmit(event) {
  event.preventDefault();
  if (!orderDraft) return;
  readOrderLines();
  const lines = orderDraft.lines;
  if (!lines.length) {
    notify("Add a game to the order.");
    return;
  }
  for (const line of lines) {
    const available = lineAvailable(line);
    if (line.quantity < 1) {
      notify(`Enter a quantity for ${line.itemName}.`);
      return;
    }
    if (line.quantity > available) {
      notify(`Only ${available} ${line.itemName} available.`);
      return;
    }
  }

  const before = totalFunds();
  const pending = event.currentTarget.terms.value === "cop";
  const previous = salesList().filter((sale) => orderKey(sale) === orderDraft.id);
  for (const sale of previous) {
    const item = saleItem(sale);
    if (item) item.quantity += sale.quantity;
  }
  state.movements = state.movements.filter((movement) => !(movement.type === "sell" && orderKey(movement) === orderDraft.id));
  const priorTerms = previous.map((sale) => sale.terms).filter(Boolean);
  const terms = pending
    ? (priorTerms.length && priorTerms.every((term) => term === priorTerms[0]) ? priorTerms[0] : "cop")
    : null;
  const at = orderDraft.at || new Date().toISOString();
  for (const line of lines) {
    const item = saleItem(line);
    if (item) {
      item.quantity = Math.max(0, item.quantity - line.quantity);
      if (item.quantity === 0) {
        item.reserved = false;
        item.fulfillOn = "";
      }
    }
    pushMovement({
      id: `${orderDraft.id}~${uid()}`,
      type: "sell",
      itemId: item?.id || line.itemId,
      itemName: line.itemName,
      quantity: line.quantity,
      unitCost: line.unitCost || 0,
      unitPrice: line.unitPrice,
      profit: ((line.unitPrice || 0) - (line.unitCost || 0)) * line.quantity,
      at,
      category: item ? shownCategory(item) : line.category,
      ...(terms ? { terms } : {}),
    });
    if (item) flash(item.id);
  }
  const title = orderTitle(lines);
  const count = `${lines.length} ${lines.length === 1 ? "game" : "games"}`;
  notify(previous.length
    ? `Updated order of ${title}.${fundsChangeNote(before)}`
    : pending
      ? `Recorded ${count}: ${title} · COP/COD pending.`
      : `Recorded ${count}: ${title}.${fundsChangeNote(before)}`);
  orderDraft = null;
  save();
  render();
  $("#sellDialog").close();
}

function updateRestockPreview() {
  const item = itemById(tradeId);
  const preview = $("#restockPreview");
  if (!item) return;
  const form = $("#restockForm");
  const quantity = Math.max(0, int(form.quantity.value));
  const unitCost = Math.max(0, cents(form.cost.value || 0));
  if (quantity < 1) {
    preview.textContent = "Enter a quantity.";
    return;
  }
  const nextQty = item.quantity + quantity;
  const average = Math.round((item.cost * item.quantity + unitCost * quantity) / nextQty);
  preview.textContent = `${nextQty} on hand · average cost ${money(average)}`;
}

function openRestock(id) {
  const item = itemById(id);
  if (!item) return;
  tradeId = item.id;
  const form = $("#restockForm");
  form.reset();
  form.quantity.value = "1";
  form.cost.value = (item.cost / 100).toFixed(2);
  $("#restockHeading").textContent = item.name;
  $("#restockMeta").textContent = `${item.quantity} on hand · cost ${money(item.cost)}`;
  updateRestockPreview();
  rememberFocus();
  $("#restockDialog").showModal();
  form.quantity.focus();
  form.quantity.select();
}

function onRestockSubmit(event) {
  event.preventDefault();
  const item = itemById(tradeId);
  if (!item) return;
  const form = event.currentTarget;
  if (int(form.quantity.value) < 1) form.quantity.setCustomValidity("Add at least 1.");
  else form.quantity.setCustomValidity("");
  if (!form.reportValidity()) return;

  const quantity = int(form.quantity.value);
  const unitCost = Math.max(0, cents(form.cost.value));
  const nextQty = item.quantity + quantity;
  item.cost = Math.round((item.cost * item.quantity + unitCost * quantity) / nextQty);
  item.quantity = nextQty;
  pushMovement({
    type: "buy",
    itemId: item.id,
    itemName: item.name,
    quantity,
    unitCost,
  });
  flash(item.id);
  notify(`Restocked ${quantity} × ${item.name}.`);
  save();
  render();
  $("#restockDialog").close();
}

function readShare(value) {
  if (value === "" || value == null) return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return null;
  return Math.min(100, Math.max(0, Math.round(parsed * 10) / 10));
}

const UPCOMING_CATEGORIES = ["Business expense", "Personal expense"];

function fillUpcomingCategories(selected) {
  const select = $("#recordForm").upcomingCategory;
  const values = !selected || UPCOMING_CATEGORIES.includes(selected)
    ? UPCOMING_CATEGORIES
    : [selected, ...UPCOMING_CATEGORIES];
  select.innerHTML = values.map((value) => `<option value="${esc(value)}">${esc(value)}</option>`).join("");
  select.value = selected && values.includes(selected) ? selected : UPCOMING_CATEGORIES[0];
}

function fillRecordCategories() {
  const names = new Set();
  for (const row of [...state.expenses, ...state.upcoming]) {
    if (row.category) names.add(row.category);
  }
  const categories = [...names].sort((a, b) => a.localeCompare(b));
  $("#recordCategories").innerHTML = categories.map((category) => `<option value="${esc(category)}"></option>`).join("");
}

function setRecordRemoveArmed(armed) {
  recordRemoveArmed = armed;
  const button = $("#recordRemove");
  button.textContent = armed ? "Confirm remove" : "Remove";
  button.classList.toggle("armed", armed);
}

function updateRecordPreview() {
  const form = $("#recordForm");
  const preview = $("#recordPreview");
  const amount = Math.max(0, cents(form.amount.value || 0));
  if (form.amount.value === "") {
    preview.textContent = "";
    return;
  }
  if (recordKind === "investor") {
    const share = readShare(form.share.value);
    preview.textContent = share == null ? money(amount) : `${money(amount)} · ${share}% share`;
    return;
  }
  if (recordKind === "upcoming" && form.plan.value === "installment") {
    const term = INSTALLMENT_TERMS.includes(int(form.term.value)) ? int(form.term.value) : 1;
    const month = Math.min(term, Math.max(1, int(form.month.value) || 1));
    const left = amount * (term - month + 1);
    const day = form.date.value ? formatDay(form.date.value) : "";
    const due = day ? ` · due ${day}` : "";
    preview.textContent = `${money(amount)} / month · month ${month} of ${term} · ${money(left)} left${due}`;
    return;
  }
  const day = form.date.value ? formatDay(form.date.value) : "";
  preview.textContent = day ? `${money(amount)} · ${day}` : money(amount);
}

function syncPlanFields() {
  const form = $("#recordForm");
  const upcoming = recordKind === "upcoming";
  $("#field-plan").hidden = !upcoming;
  const installment = upcoming && form.plan.value === "installment";
  $("#field-term").hidden = !installment;
  $("#field-month").hidden = !installment;
  $("#amountLabel").textContent = installment ? "Monthly payment" : RECORD[recordKind].amount;
  $("#dateLabel").textContent = upcoming ? "Deadline" : RECORD[recordKind].date;
  if (!installment) return;
  const term = INSTALLMENT_TERMS.includes(int(form.term.value)) ? int(form.term.value) : 3;
  form.term.value = String(term);
  form.month.max = String(term);
  const month = int(form.month.value);
  if (month > term) form.month.value = String(term);
  if (month < 1) form.month.value = "1";
}

function openRecord(kind, id) {
  const meta = RECORD[kind];
  const list = state[meta.list];
  const existing = id ? list.find((row) => row.id === id) : null;
  recordKind = kind;
  recordId = existing ? existing.id : null;
  const form = $("#recordForm");
  form.reset();
  form.name.setCustomValidity("");
  form.category.setCustomValidity("");
  form.amount.setCustomValidity("");
  setRecordRemoveArmed(false);
  $("#recordEyebrow").textContent = meta.eyebrow;
  $("#recordHeading").textContent = existing ? meta.edit : meta.create;
  $("#recordSave").textContent = meta.save;
  $("#recordRemove").hidden = !existing;
  const upcoming = kind === "upcoming";
  $("#field-category").hidden = !meta.category || upcoming;
  form.category.required = meta.category && !upcoming;
  $("#field-upcoming-category").hidden = !upcoming;
  form.upcomingCategory.required = upcoming;
  $("#field-share").hidden = !meta.share;
  $("#amountLabel").textContent = meta.amount;
  $("#dateLabel").textContent = meta.date;
  form.plan.value = "straight";
  form.term.value = "3";
  form.month.value = "1";
  if (existing) {
    form.name.value = existing.name;
    form.amount.value = (existing.amount / 100).toFixed(2);
    form.date.value = existing.date;
    form.notes.value = existing.notes || "";
    if (meta.category && !upcoming) form.category.value = existing.category || "";
    if (upcoming) fillUpcomingCategories(existing.category || "");
    if (meta.share && existing.share != null) form.share.value = String(existing.share);
    if (kind === "upcoming" && installmentOf(existing)) {
      form.plan.value = "installment";
      form.term.value = String(existing.term);
      form.month.value = String(existing.month);
    }
  } else {
    form.date.value = todayKey();
    if (upcoming) fillUpcomingCategories("");
  }
  fillRecordCategories();
  syncPlanFields();
  updateRecordPreview();
  rememberFocus();
  $("#recordDialog").showModal();
  form.name.focus();
}

function onRecordSubmit(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const meta = RECORD[recordKind];
  const nameOk = requireText(form.name, "Enter a name.");
  const categoryOk = meta.category && recordKind !== "upcoming"
    ? requireText(form.category, "Enter a category.")
    : true;
  if (cents(form.amount.value) <= 0) form.amount.setCustomValidity("Enter an amount greater than zero.");
  else form.amount.setCustomValidity("");
  if (!nameOk || !categoryOk || !form.reportValidity()) return;

  const draft = {
    name: form.name.value.trim(),
    amount: cents(form.amount.value),
    date: form.date.value,
    notes: form.notes.value.trim(),
  };
  if (meta.category) {
    draft.category = recordKind === "upcoming"
      ? form.upcomingCategory.value
      : form.category.value.trim();
  }
  if (meta.share) draft.share = readShare(form.share.value);
  if (recordKind === "upcoming") {
    const installment = form.plan.value === "installment";
    const term = int(form.term.value);
    const month = int(form.month.value);
    if (installment && !INSTALLMENT_TERMS.includes(term)) {
      form.term.setCustomValidity("Choose a term.");
    } else form.term.setCustomValidity("");
    if (installment && (month < 1 || month > term)) {
      form.month.setCustomValidity(`Enter a month from 1 to ${term}.`);
    } else form.month.setCustomValidity("");
    if (!form.reportValidity()) return;
    draft.plan = installment ? "installment" : "straight";
    draft.term = installment ? term : null;
    draft.month = installment ? month : null;
  }

  const list = state[meta.list];
  if (recordId) {
    const row = list.find((entry) => entry.id === recordId);
    if (!row) return;
    Object.assign(row, draft);
    notify(`Updated ${draft.name}.`);
  } else {
    list.push({ id: uid(), ...draft });
    notify(`Added ${draft.name}.`);
  }
  save();
  render();
  $("#recordDialog").close();
}

function removeRecord() {
  if (!recordId) return;
  if (!recordRemoveArmed) {
    setRecordRemoveArmed(true);
    return;
  }
  const meta = RECORD[recordKind];
  const row = state[meta.list].find((entry) => entry.id === recordId);
  state[meta.list] = state[meta.list].filter((entry) => entry.id !== recordId);
  notify(`Removed ${row ? row.name : "record"}.`);
  save();
  render();
  $("#recordDialog").close();
}

function creditSales(sales, label) {
  const pending = sales.filter(isPending);
  if (pending.length === 0) return;
  const amount = pending.reduce((sum, sale) => sum + saleTotal(sale), 0);
  for (const sale of pending) delete sale.terms;
  notify(`Credited ${money(amount)} for ${label}.`);
  save();
  render();
}

function creditItem(id) {
  const item = itemById(id);
  if (!item) return;
  const lines = pendingOrderSales(item);
  creditSales(lines, orderTitle(lines) || item.name);
}

function pendingGames() {
  return salesList()
    .filter(isPending)
    .slice()
    .sort((a, b) => String(b.at).localeCompare(String(a.at)) || saleTitle(a).localeCompare(saleTitle(b)));
}

function syncCreditSelection() {
  const boxes = [...$("#creditList").querySelectorAll('input[name="sale"]')];
  const checked = boxes.filter((box) => box.checked);
  const all = $("#creditAll");
  all.checked = boxes.length > 0 && checked.length === boxes.length;
  all.indeterminate = checked.length > 0 && checked.length < boxes.length;
  $("#creditSubmit").disabled = checked.length === 0;
  const amount = pendingGames()
    .filter((sale) => checked.some((box) => box.value === sale.id))
    .reduce((sum, sale) => sum + saleTotal(sale), 0);
  $("#creditTotal").textContent = checked.length ? `${money(amount)} selected` : "";
}

function openCreditDialog() {
  const games = pendingGames();
  const list = $("#creditList");
  list.replaceChildren();
  for (const sale of games) {
    const item = document.createElement("li");
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.name = "sale";
    input.value = sale.id;
    const text = document.createElement("span");
    const name = document.createElement("span");
    name.className = "credit-name";
    name.textContent = saleTitle(sale);
    const meta = document.createElement("span");
    meta.className = "credit-meta";
    const qty = sale.quantity > 1 ? ` × ${sale.quantity}` : "";
    meta.textContent = `${formatWhen(sale.at)}${qty} · ${money(saleTotal(sale))}`;
    text.append(name, meta);
    label.append(input, text);
    item.append(label);
    list.append(item);
  }
  $("#creditAllLabel").hidden = games.length === 0;
  $("#creditEmpty").hidden = games.length > 0;
  $("#creditAll").checked = false;
  $("#creditAll").indeterminate = false;
  syncCreditSelection();
  rememberFocus();
  $("#creditDialog").showModal();
}

function onCreditSubmit(event) {
  event.preventDefault();
  const ids = new Set([...$("#creditList").querySelectorAll('input[name="sale"]:checked')].map((box) => box.value));
  const sales = pendingGames().filter((sale) => ids.has(sale.id));
  if (!sales.length) return;
  const label = sales.length === 1 ? saleTitle(sales[0]) : `${sales.length} games`;
  creditSales(sales, label);
  $("#creditDialog").close();
}

function markPaid(id) {
  const bill = state.upcoming.find((row) => row.id === id);
  if (!bill) return;
  const plan = installmentOf(bill);
  const note = plan
    ? [bill.notes, `Month ${plan.month} of ${plan.term}`].filter(Boolean).join(" · ")
    : bill.notes;
  state.expenses.push({
    id: plan ? `installment:${bill.id}:${uid()}` : uid(),
    name: bill.name,
    category: bill.category,
    amount: bill.amount,
    date: todayKey(),
    notes: note,
  });
  if (!plan || plan.month >= plan.term) {
    state.upcoming = state.upcoming.filter((row) => row.id !== id);
    notify(plan ? `Paid off ${bill.name}.` : `Paid ${bill.name}.`);
  } else {
    bill.month = plan.month + 1;
    bill.date = nextDeadline(bill.date || todayKey());
    notify(`Paid month ${plan.month} of ${plan.term} for ${bill.name}.`);
  }
  save();
  render();
}

function renderAdminList(admins) {
  const list = $("#adminList");
  list.replaceChildren();
  if (!admins.length) {
    const item = document.createElement("li");
    item.textContent = "No admins yet.";
    list.append(item);
    return;
  }
  for (const admin of admins) {
    const item = document.createElement("li");
    item.textContent = admin.email;
    list.append(item);
  }
}

async function openAdmins() {
  if (!supabase || !userId) return;
  const result = await supabase.rpc("shop_context");
  if (result.error) {
    notify(result.error.message);
    return;
  }
  renderAdminList(result.data?.admins || []);
  const form = $("#adminsForm");
  form.email.value = "";
  rememberFocus();
  $("#adminsDialog").showModal();
  form.email.focus();
}

async function onAdminSubmit(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const email = form.email.value.trim();
  const result = await supabase.rpc("add_admin", { admin_email: email });
  if (result.error) {
    notify(result.error.message);
    return;
  }
  form.email.value = "";
  const current = await supabase.rpc("shop_context");
  if (!current.error) renderAdminList(current.data?.admins || []);
  notify(`Added ${email}.`);
}

async function reloadSharedLedger() {
  if (!userId || dirty || saving) return;
  try {
    const ledger = await fetchLedger(userId);
    if (dirty || saving) return;
    ledger.fundsAdjustment = await loadFundsAdjustment(userId);
    state = ledger;
    rememberLoaded(ledger);
    render();
  } catch (error) {
    notify(error.message || "Could not refresh the ledger.");
  }
}

async function onAuthSubmit(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const email = form.email.value.trim();
  const password = form.password.value;
  localStorage.setItem(REMEMBER, form.remember.checked ? "1" : "0");
  $("#authSubmit").disabled = true;
  $("#authMessage").textContent = "";
  const result = authMode === "sign-in"
    ? await supabase.auth.signInWithPassword({ email, password })
    : await supabase.auth.signUp({ email, password });
  $("#authSubmit").disabled = false;
  if (result.error) {
    $("#authMessage").textContent = result.error.message;
    return;
  }
  if (authMode === "sign-up" && !result.data.session) {
    setAuthMode("sign-in");
    form.email.value = email;
    $("#authMessage").textContent = "Check your email to confirm the account, then sign in.";
  }
}

async function signOut() {
  while (dirty || saving) await saveDone;
  const { error } = await supabase.auth.signOut();
  if (error) notify(error.message);
}

function bind() {
  $("#authForm").addEventListener("submit", onAuthSubmit);
  $("#peekPassword").addEventListener("click", () => {
    const input = $("#authForm").password;
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    const button = $("#peekPassword");
    button.textContent = show ? "Hide" : "Show";
    button.setAttribute("aria-label", show ? "Hide password" : "Show password");
    button.setAttribute("aria-pressed", show ? "true" : "false");
  });
  $("#authSwitch").addEventListener("click", () => {
    setAuthMode(authMode === "sign-in" ? "sign-up" : "sign-in");
  });
  $("#authRetry").addEventListener("click", async () => {
    const { data } = await supabase.auth.getSession();
    if (data.session) openLedger(data.session);
  });
  $("#authLeave").addEventListener("click", signOut);
  $("#signOutBtn").addEventListener("click", signOut);
  $("#adminsBtn").addEventListener("click", openAdmins);
  $("#adminsForm").addEventListener("submit", onAdminSubmit);
  window.addEventListener("focus", reloadSharedLedger);

  $("#addBtn").addEventListener("click", () => {
    if (ui.tab === "inventory") openItemDialog(null);
    else if (ui.tab === "caption") copyCaption();
    else if (ui.tab === "sales") openNewOrder();
    else if (ui.tab === "expenses") openRecord("expense");
    else if (ui.tab === "upcoming") openRecord("upcoming");
    else if (ui.tab === "investors") openRecord("investor");
  });

  $("#tabs").addEventListener("click", (event) => {
    const button = event.target.closest("[data-tab]");
    if (!button) return;
    const id = button.dataset.tab;
    if (location.hash === `#${id}`) return;
    location.hash = id;
  });

  window.addEventListener("hashchange", () => {
    ui.tab = currentTab();
    render();
  });
  window.addEventListener("resize", placeTabIndicator);
  document.fonts?.ready.then(placeTabIndicator);

  $("#search").addEventListener("input", (event) => {
    ui.query = event.target.value;
    render();
  });

  $("#inventoryMonth").addEventListener("input", renderRows);
  $("#expenseMonth").addEventListener("input", renderExpenses);
  for (const id of ["saleSearch", "saleDate"]) {
    $(`#${id}`).addEventListener("input", () => {
      salePage = 1;
      renderSales();
    });
  }
  $("#salePrev").addEventListener("click", () => {
    salePage--;
    renderSales();
  });
  $("#saleNext").addEventListener("click", () => {
    salePage++;
    renderSales();
  });
  for (const id of ["expenseSearch", "upcomingSearch", "investorSearch", "historySearch"]) {
    $(`#${id}`).addEventListener("input", () => render());
  }

  $("#inventoryTable thead").addEventListener("click", (event) => {
    const button = event.target.closest("[data-sort]");
    if (!button) return;
    const key = button.dataset.sort;
    if (ui.sort === key) ui.dir = ui.dir === "asc" ? "desc" : "asc";
    else {
      ui.sort = key;
      ui.dir = key === "name" || key === "reprice" ? "asc" : "desc";
    }
    render();
  });

  $("#dashReprice").addEventListener("click", (event) => {
    const button = event.target.closest("[data-reprice]");
    if (!button) return;
    openItemDialog(button.dataset.reprice, true);
  });
  $("#dash-funds").addEventListener("click", openFundsDialog);
  $("#dash-credit").addEventListener("click", openCreditDialog);
  $("#sale-credit").addEventListener("click", openCreditDialog);
  $("#creditAll").addEventListener("change", () => {
    const checked = $("#creditAll").checked;
    for (const box of $("#creditList").querySelectorAll('input[name="sale"]')) box.checked = checked;
    syncCreditSelection();
  });
  $("#creditList").addEventListener("change", syncCreditSelection);
  $("#creditForm").addEventListener("submit", onCreditSubmit);
  $("#fundsForm").addEventListener("submit", onFundsSubmit);

  $("#rows").addEventListener("change", (event) => {
    const choice = event.target.closest("[data-reservation]");
    if (choice) {
      const item = itemById(choice.dataset.reservation);
      if (!item) return;
      item.reserved = Boolean(choice.value);
      item.reservePurpose = choice.value || "sale";
      if (!item.reserved) item.fulfillOn = "";
      save();
      render();
      return;
    }
    const input = event.target.closest("[data-fulfill]");
    if (!input) return;
    const item = itemById(input.dataset.fulfill);
    if (!item) return;
    item.reserved = true;
    item.fulfillOn = /^\d{4}-\d{2}-\d{2}$/.test(input.value) ? input.value : "";
    notify(item.fulfillOn ? `${item.name} is reserved for ${formatDay(item.fulfillOn)}.` : `${item.name} is reserved.`);
    save();
    render();
  });

  $("#panel-inventory").addEventListener("click", (event) => {
    const button = event.target.closest("[data-action]");
    if (!button || button.disabled) return;
    const { id, action } = button.dataset;
    if (action === "delete") {
      movementDeleteArmedId = null;
      deleteItem(id);
      return;
    }
    if (action === "credit") {
      deleteArmedId = null;
      movementDeleteArmedId = null;
      creditItem(id);
      return;
    }
    const wasArmed = deleteArmedId != null || movementDeleteArmedId != null;
    deleteArmedId = null;
    movementDeleteArmedId = null;
    if (wasArmed) render();
    if (action === "edit") openItemDialog(id);
  });

  $("#movementList").addEventListener("click", (event) => {
    const button = event.target.closest("[data-movement]");
    if (!button) return;
    event.stopPropagation();
    deleteStockChange(button.dataset.movement);
  });

  $("#itemForm").addEventListener("submit", onItemSubmit);
  $("#itemForm").addEventListener("input", (event) => {
    if (event.target.name === "name" || event.target.name === "category" || event.target.name === "condition" || event.target.name === "quantity") {
      event.target.setCustomValidity("");
    }
    if (event.target.name === "category") {
      fillConditions(event.target.value, "");
      const form = event.currentTarget;
      const detected = versionFromName(form.elements.name.value);
      const chosen = form.elements.platform.value;
      fillVersion(event.target.value, chosen === "NS1" || chosen === "NS2" ? chosen : detected);
    }
    if (event.target.name === "name") {
      const detected = versionFromName(event.target.value);
      if (detected && !$("#field-version").hidden) event.currentTarget.elements.platform.value = detected;
    }
    if (event.target.name === "reserved") {
      $("#field-fulfill").hidden = !event.target.checked;
      $("#field-purpose").hidden = !event.target.checked;
    }
    setRemoveArmed(false);
    updateItemPreview();
  });
  $("#removeBtn").addEventListener("click", removeItem);

  function onCategoryField(event) {
    const field = event.target.closest("[data-type-item], [data-type-sale], [data-type-line]");
    if (!field || (field.tagName !== "INPUT" && field.tagName !== "SELECT")) return;
    if (field.tagName === "SELECT" && event.type !== "change") return;
    commitCategory(field);
  }
  $("#saleRows").addEventListener("change", onCategoryField);
  $("#saleRows").addEventListener("focusout", onCategoryField);
  $("#sellForm").addEventListener("change", onCategoryField);
  $("#sellForm").addEventListener("focusout", onCategoryField);

  $("#saleRows").addEventListener("click", (event) => {
    const button = event.target.closest("[data-sale]");
    if (!button) return;
    const { id, sale } = button.dataset;
    if (sale === "delete") {
      deleteSale(id);
      return;
    }
    const wasArmed = saleDeleteArmedId != null;
    saleDeleteArmedId = null;
    if (wasArmed) render();
    if (sale === "edit") openSaleEdit(id);
  });

  $("#sellForm").addEventListener("submit", onSellSubmit);
  $("#sellForm").addEventListener("input", () => {
    readOrderLines();
    updateOrderPreview();
  });
  $("#sellForm").addEventListener("change", (event) => {
    if (event.target.name === "terms") updateOrderPreview();
  });
  $("#orderAdd").addEventListener("click", addOrderGame);
  $("#orderItem").addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    addOrderGame();
  });
  $("#orderLines").addEventListener("click", (event) => {
    const button = event.target.closest("[data-remove-line]");
    if (!button || !orderDraft) return;
    readOrderLines();
    orderDraft.lines = orderDraft.lines.filter((line) => line.lineId !== button.dataset.removeLine);
    renderOrderEditor();
  });
  $("#orderLines").addEventListener("wheel", (event) => {
    const input = event.target.closest("input");
    if (input && document.activeElement === input) event.preventDefault();
  }, { passive: false });

  $("#restockForm").addEventListener("submit", onRestockSubmit);
  $("#restockForm").addEventListener("input", (event) => {
    if (event.target.name === "quantity") event.target.setCustomValidity("");
    updateRestockPreview();
  });

  $("#recordForm").addEventListener("submit", onRecordSubmit);
  $("#recordForm").addEventListener("input", (event) => {
    if (event.target.name === "name" || event.target.name === "category" || event.target.name === "amount" || event.target.name === "month") {
      event.target.setCustomValidity("");
    }
    setRecordRemoveArmed(false);
    if (event.target.name === "month") syncPlanFields();
    updateRecordPreview();
  });
  $("#recordForm").addEventListener("change", (event) => {
    if (event.target.name !== "plan" && event.target.name !== "term") return;
    event.target.setCustomValidity("");
    syncPlanFields();
    updateRecordPreview();
  });
  $("#recordRemove").addEventListener("click", removeRecord);

  document.body.addEventListener("click", (event) => {
    const paid = event.target.closest("[data-paid]");
    if (paid) {
      markPaid(paid.dataset.paid);
      return;
    }
    const record = event.target.closest("[data-record]");
    if (record) openRecord(record.dataset.record, record.dataset.id);
  });

  document.querySelectorAll("dialog").forEach((dialog) => {
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close();
    });
    dialog.addEventListener("close", restoreFocus);
  });

  document.querySelectorAll("[data-close]").forEach((button) => {
    button.addEventListener("click", () => button.closest("dialog").close());
  });

  document.querySelectorAll('input[type="number"]').forEach((input) => {
    input.addEventListener("wheel", (event) => {
      if (document.activeElement === input) event.preventDefault();
    }, { passive: false });
  });
}

bind();
boot();
