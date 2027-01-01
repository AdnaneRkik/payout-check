// The month on the page: correct books of the example company Ottermere Candles, then the mistakes a busy bookkeeper made.
import { make, plant, random } from "../lib/month.js"; import { total, line, check } from "../lib/check.js";
const good = make(20), R = random(4), deposits = good.books.filter((e) => e.type === "Deposit"), has = (a) => deposits.filter((e) => line(e, a)), used = new Set(); let d = good;
const hit = (kind, list, i = 0) => { const e = list.filter((x) => !used.has(x.id))[i], next = plant(d, kind, e.id, R); if (!next) throw new Error(`${kind} cannot be planted there`); d = next; used.add(e.id); };
hit("wrong-month", deposits.filter((e) => /-0[23]$/.test(e.date))); hit("chargeback", has("Chargebacks")); hit("refund", has("Refunds")); const plain = deposits.filter((e) => !line(e, "Refunds") && !line(e, "Chargebacks") && !/-(0[23]|30)$/.test(e.date));
hit("net-as-sales", plain, 1); hit("net-as-sales", plain, 4); hit("typo", plain, 3); hit("missing", plain, 5); hit("twice", plain, 2);
const twice = d.books.find((e) => e.text === "Glassford Jars"); d.books = [...d.books, { ...twice, id: `${twice.id}x`, date: "2026-11-12" }];
// Payments nobody entered. The last two do not say what they were for.
[["2026-11-05", "HEARTHLINE BROADBAND 0098", 6499], ["2026-11-11", "PARCELWAY SHIPPING", 24118], ["2026-11-13", "TALLOWBY WAX & WICK TRADE", 31240], ["2026-11-19", "BRIARMOOR WINTER FAIR STALL 14", 18000], ["2026-11-20", "ORLEY BISTRO CARD 5521", 8630], ["2026-11-25", "ATM WITHDRAWAL 0412", 20000]].forEach(([date, text, c], i) => d.bank.push({ id: `b_x${i + 1}`, date, text, amount: -c }));
const date = (a, b) => a.date.localeCompare(b.date); export const NOVEMBER = { ...d, bank: d.bank.sort(date), books: d.books.sort(date) };
if (process.argv[1]?.endsWith("november.mjs")) { const r = check(NOVEMBER); console.log(r.found.map((f) => `${f.kind.padEnd(13)} ${f.title}. ${f.why}`).join("\n")); console.log(r.balance, r.sales, r.timing.map((t) => t.what)); }
