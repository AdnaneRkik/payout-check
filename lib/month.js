// Makes a month of sample data for a candle shop: Stripe rows, bank lines and correct books. Same seed, same month.
export function random(seed) { let s = seed >>> 0; const f = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; return { f, int: (a, b) => a + Math.floor(f() * (b - a + 1)), of: (l) => l[Math.floor(f() * l.length)] }; }
const iso = (d) => new Date(d).toISOString().slice(0, 10), DAY = 864e5, weekday = (d) => new Date(d).getUTCDay(), nextWork = (d) => { while ([0, 6].includes(weekday(d))) d += DAY; return d; }, last = (y, m) => Date.UTC(y, m, 0);
const PRICES = [1400, 1800, 2200, 2400, 2600, 3200, 3800, 4500, 5200, 6400, 7800];
// Text on the statement, text in the books, account, day, amount or [from, to]
const COSTS = [["HOLLIN YARD PROPERTIES RENT", "Hollin Yard Properties", "Rent", 2, 185000], ["WAXMERE SUPPLY CO 4471", "Waxmere Supply", "Materials", 4, [42000, 78000]], ["PARCELWAY SHIPPING", "Parcelway", "Shipping", 6, [21000, 39000]], ["GLASSFORD JARS INV 2093", "Glassford Jars", "Materials", 9, [31000, 52000]], ["MAILFERN MONTHLY PLAN", "Mailfern", "Software", 10, 4900], ["NORTHLIGHT ENERGY", "Northlight Energy", "Utilities", 12, [11000, 19000]], ["PARCELWAY SHIPPING", "Parcelway", "Shipping", 16, [21000, 39000]], ["BOXWREN PACKAGING", "Boxwren Packaging", "Packaging", 17, [14000, 26000]], ["CEDAR MUTUAL INSURANCE", "Cedar Mutual", "Insurance", 20, 12650], ["WAXMERE SUPPLY CO 4538", "Waxmere Supply", "Materials", 23, [38000, 69000]], ["LEDGERFORD ACCOUNTING LLC", "Ledgerford Accounting", "Accounting fees", 24, 27500]];
export function make(seed = 1, y = 2026, m = 11) {
  const R = random(seed), first = Date.UTC(y, m - 1, 1), end = last(y, m), from = iso(first), to = iso(end), stripe = [], bank = [], books = []; let n = 0; const id = (p) => `${p}_${(++n).toString(36).padStart(3, "0")}${Math.floor(R.f() * 1e9).toString(36)}`, fee = (c) => Math.round(c * 0.029) + 30;
  // Sales of a day are paid out two working days later
  const groups = new Map(); for (let d = first - 4 * DAY; d <= end; d += DAY) { let p = nextWork(d); p = nextWork(p + DAY); p = nextWork(p + DAY); if (p < first) continue; if (!groups.has(p)) groups.set(p, []); groups.get(p).push(d); }
  for (const [p, sold] of groups) {
    const po = id("po"), row = (cat, day, gross, f, text) => stripe.push({ automatic_payout_id: po, automatic_payout_effective_at: iso(p), balance_transaction_id: id("txn"), created: iso(day), currency: "usd", gross, fee: f, net: gross - f, reporting_category: cat, description: text });
    for (const d of sold) for (let k = R.int(5, 12); k > 0; k--) { const c = R.of(PRICES) + (R.f() < 0.4 ? R.of(PRICES) : 0) + (R.f() < 0.6 ? 695 : 0); row("charge", d, c, fee(c), `Order ${3000 + n}`); }
    if (R.f() < 0.35) { const c = R.of(PRICES); row("refund", sold.at(-1), -c, 0, `Refund for order ${2900 + n}`); }
    if (R.f() < 0.1) { const c = R.of(PRICES) + 695; row("dispute", sold.at(-1), -c, 1500, `Chargeback for order ${2800 + n}`); }
    const mine = stripe.filter((r) => r.automatic_payout_id === po), of = (c) => mine.filter((r) => r.reporting_category === c).reduce((a, r) => a + r.gross, 0), net = mine.reduce((a, r) => a + r.net, 0), lines = [["Sales", of("charge")], ["Stripe fees", -mine.reduce((a, r) => a + r.fee, 0)], ["Refunds", of("refund")], ["Chargebacks", of("dispute")]].filter((l) => l[1]).map(([account, amount]) => ({ account, amount }));
    if (p > end) continue; const arrives = nextWork(p + (R.f() < 0.2 ? DAY : 0));
    if (arrives <= end) bank.push({ id: id("b"), date: iso(arrives), text: "STRIPE TRANSFER", amount: net }); books.push({ id: id("e"), type: "Deposit", date: iso(Math.min(arrives, end)), text: "Stripe payout", lines });
  }
  for (const [text, name, account, day, amount] of COSTS) { const c = Array.isArray(amount) ? R.int(...amount) : amount, d = nextWork(first + (day - 1) * DAY); bank.push({ id: id("b"), date: iso(d), text, amount: -c }); books.push({ id: id("e"), type: "Expense", date: iso(d - (R.f() < 0.3 ? DAY : 0)), text: name, lines: [{ account, amount: c }] }); }
  books.push({ id: id("e"), type: "Expense", date: iso(end - 3 * DAY), text: "Check 1042, Fenby Print Shop", lines: [{ account: "Advertising", amount: R.int(9000, 24000) }] }); // on its way, not an error
  const date = (a, b) => a.date.localeCompare(b.date); return { stripe, bank: bank.sort(date), books: books.sort(date), from, to, opening: 1248050 };
}
// Mistakes a bookkeeper can make. Each one changes the books only and says what has to be found.
const payoutOf = (d) => { const net = d.lines.reduce((a, l) => a + l.amount, 0); return net; };
export const MISTAKES = {
  "net-as-sales": (d) => [{ ...d, lines: [{ account: "Sales", amount: payoutOf(d) }] }], "fees": (d) => [{ ...d, lines: d.lines.filter((l) => l.account !== "Stripe fees") }],
  "refund": (d) => d.lines.some((l) => l.account === "Refunds") && [{ ...d, lines: d.lines.filter((l) => l.account !== "Refunds") }],
  "chargeback": (d) => d.lines.some((l) => l.account === "Chargebacks") && [{ ...d, lines: d.lines.filter((l) => l.account !== "Chargebacks").map((l) => (l.account === "Stripe fees" ? { ...l, amount: l.amount + 1500 } : l)) }],
  "typo": (d) => { const s = String(d.lines[0].amount), i = [...s].findIndex((c, k) => k < s.length - 1 && k > 0 && c !== s[k + 1]); return i > 0 && [{ ...d, lines: [{ ...d.lines[0], amount: Number(s.slice(0, i) + s[i + 1] + s[i] + s.slice(i + 2)) }, ...d.lines.slice(1)] }]; },
  "missing": () => [], "twice": (d, R, to) => { const later = iso(Date.parse(d.date) + R.int(1, 5) * DAY); return [d, { ...d, id: `${d.id}x`, date: later > to ? d.date : later }]; },
  "wrong-month": (d) => d.date.endsWith("-02") || d.date.endsWith("-03") ? [{ ...d, date: iso(Date.UTC(+d.date.slice(0, 4), +d.date.slice(5, 7) - 1, 0)) }] : false,
};
export function plant(data, kind, entryId, R = random(7)) { const d = data.books.find((e) => e.id === entryId), onItsWay = d && kind === "missing" && !data.bank.some((b) => b.amount === payoutOf(d)), r = d && !onItsWay && MISTAKES[kind](d, R, data.to); if (!r) return null; // a payout that is still on its way may be booked next month
  return { ...data, books: data.books.flatMap((e) => (e.id === entryId ? r : [e])) }; }
