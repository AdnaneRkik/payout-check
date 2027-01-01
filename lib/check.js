// Compares three sources for one month: what Stripe paid out, what arrived at the bank, what is in the books.
// Fixed rules only, no AI. All amounts are whole cents. Runs in Node and in the browser.
export const ACCOUNTS = { sales: "Sales", fees: "Stripe fees", refunds: "Refunds", chargebacks: "Chargebacks" };
export const usd = (c) => `${c < 0 ? "-" : ""}$${(Math.abs(c) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const KNOWN = ["charge", "fee", "refund", "refund_failure", "dispute", "dispute_reversal"];
const DAY = 864e5, days = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / DAY), near = (a, b) => Math.abs(days(a, b)), sum = (rows, f) => rows.reduce((n, r) => n + f(r), 0), month = (d) => d.slice(0, 7);
export const total = (e) => sum(e.lines, (l) => l.amount), line = (e, account) => sum(e.lines.filter((l) => l.account === account), (l) => l.amount);
// Two neighbouring digits changed places: 1284 and 1248
export function swapped(a, b) { const x = String(Math.abs(a)), y = String(Math.abs(b)); if (a === b || x.length !== y.length) return false; const d = [...x].map((c, i) => c !== y[i] ? i : -1).filter((i) => i >= 0); return d.length === 2 && d[1] === d[0] + 1 && x[d[0]] === y[d[1]] && x[d[1]] === y[d[0]]; }

// One payout is a group of rows in Stripe's payout reconciliation report. What the books should say about it:
export function payouts(rows) {
  const by = new Map(); for (const r of rows) { if (!by.has(r.automatic_payout_id)) by.set(r.automatic_payout_id, []); by.get(r.automatic_payout_id).push(r); }
  return [...by].map(([id, list]) => {
    const of = (...kinds) => sum(list.filter((r) => kinds.includes(r.reporting_category)), (r) => r.gross);
    const p = { id, arrives: list[0].automatic_payout_effective_at, net: sum(list, (r) => r.net), rows: list };
    p.sales = of("charge");
    p.fees = of("fee") - sum(list, (r) => r.fee); // the fee of each sale, and Stripe's own bills (Radar, Billing)
    p.refunds = of("refund", "refund_failure");
    p.chargebacks = of("dispute", "dispute_reversal");
    p.other = p.net - p.sales - p.fees - p.refunds - p.chargebacks; // rows this program has no rule for
    return p;
  }).sort((a, b) => a.arrives.localeCompare(b.arrives) || a.id.localeCompare(b.id));
}
export const lines = (p) => Object.entries(ACCOUNTS).map(([k, account]) => ({ account, amount: p[k] })).filter((l) => l.amount);
// Pairs two lists one to one. The closest dates go first.
function pair(left, right, fits, distance) { const all = left.flatMap((l) => right.filter((r) => fits(l, r)).map((r) => ({ l, r, d: distance(l, r) }))).sort((a, b) => a.d - b.d), L = new Map(), R = new Map(); for (const { l, r } of all) if (!L.has(l) && !R.has(r)) { L.set(l, r); R.set(r, l); } return { get: (l) => L.get(l), left: left.filter((l) => !L.has(l)), right: right.filter((r) => !R.has(r)), pairs: [...L] }; }
const word = (t) => t.toUpperCase().replace(/[^A-Z ]/g, " ").split(/\s+/).filter((w) => w.length > 3), alike = (a, b) => { const y = word(b); return word(a).some((w) => y.includes(w)); };

export function check({ stripe, bank, books, from, to, opening }) {
  const P = payouts(stripe), found = [], timing = [], add = (kind, title, why, more) => found.push({ id: `${kind}:${more.about}`, kind, title, why, ...more });
  const isStripe = (b) => b.amount > 0 && /stripe/i.test(b.text), deposits = books.filter((e) => e.type === "Deposit" && !e.other), spent = books.filter((e) => e.type === "Expense");
  // 1. Stripe and the bank: same amount, and the bank is at most 5 days later
  const atBank = pair(P, bank.filter(isStripe), (p, b) => p.net === b.amount && days(b.date, p.arrives) >= 0 && days(b.date, p.arrives) <= 5, (p, b) => days(b.date, p.arrives)), late = new Set();
  for (const p of atBank.left) if (p.arrives > to || days(to, p.arrives) <= 3) { late.add(p); timing.push({ what: `Payout of ${usd(p.net)}, on its way`, amount: p.net, payout: p.id, date: p.arrives }); } else add("never-arrived", `A payout of ${usd(p.net)} never reached the bank`, `Stripe sent it for ${p.arrives}, and there is no such line on the bank statement. The bank details in Stripe may be wrong.`, { about: p.id, payout: p, person: true, amount: p.net });
  for (const b of atBank.right) add("unknown-money", `${usd(b.amount)} from Stripe without a payout`, `The bank shows it on ${b.date}, and Stripe's report has no payout with this amount.`, { about: b.id, bank: b, person: true, amount: b.amount });
  // 2. Stripe and the books: first the same total, then a deposit that shares a part with the payout
  const date = (p) => atBank.get(p)?.date || p.arrives, same = pair(P, deposits, (p, d) => total(d) === p.net && near(d.date, date(p)) <= 5, (p, d) => near(d.date, date(p)));
  const moved = pair(same.left, same.right, (p, d) => total(d) === p.net && near(d.date, date(p)) <= 40 && !same.pairs.some(([, m]) => total(m) === total(d)), (p, d) => near(d.date, date(p)));
  const parts = (p, d) => { const s = line(d, ACCOUNTS.sales), f = line(d, ACCOUNTS.fees); return s === p.sales || (f && f === p.fees) || swapped(s, p.sales) || swapped(s, p.net); };
  const partly = pair(moved.left, moved.right, (p, d) => near(d.date, date(p)) <= 5 && parts(p, d), (p, d) => near(d.date, date(p)));
  for (const [p, d] of [...same.pairs, ...moved.pairs, ...partly.pairs]) {
    if (p.other) { add("other", `A payout has ${usd(p.other)} this program has no rule for`, `Stripe calls it: ${[...new Set(p.rows.map((r) => r.reporting_category))].filter((c) => !KNOWN.includes(c)).join(", ")}. A person has to say where it belongs.`, { about: d.id, entry: d, payout: p, amount: p.other, person: true }); continue; }
    const off = Object.entries(ACCOUNTS).filter(([k, a]) => line(d, a) !== p[k]).map(([k]) => k), diff = total(d) - p.net, s = line(d, ACCOUNTS.sales), about = { about: d.id, entry: d, payout: p, amount: diff, fix: { do: "change", entry: d.id, date: d.date, lines: lines(p) } };
    const split = d.lines.some((l) => !Object.values(ACCOUNTS).includes(l.account));
    if (month(d.date) !== month(date(p)) && !late.has(p)) add("wrong-month", `A payout of ${usd(p.net)} is booked in the wrong month`, `It reached the bank on ${date(p)}, and the books say ${d.date}. The balance at the end of the month is the same, but on cash basis the sales of both months are wrong.`, { ...about, amount: p.net, fix: { do: "change", entry: d.id, date: date(p), lines: split ? d.lines : lines(p) } });
    if (!off.length) continue;
    // Lines for other accounts, such as shipping income: somebody split it on purpose. Changing it would destroy that, so there is no ready fix
    if (d.lines.some((l) => !Object.values(ACCOUNTS).includes(l.account))) add("differs", diff ? `A deposit differs from its payout by ${usd(diff)} and uses other accounts` : `A deposit of ${usd(total(d))} is split in another way than usual`, `${diff ? "" : "The total is right. "}In the books: ${d.lines.map((l) => `${l.account} ${usd(l.amount)}`).join(", ")}. A person has to say if that is meant.`, { ...about, fix: undefined, person: true });
    else if (diff === 0 && s === p.net) add("net-as-sales", `Stripe fees of ${usd(-p.fees)} are hidden in the sales`, `The books show the ${usd(p.net)} that arrived as sales. Real sales were ${usd(p.sales)}${p.refunds ? `, refunds ${usd(-p.refunds)}` : ""}${p.chargebacks ? `, chargebacks ${usd(-p.chargebacks)}` : ""}. The bank balance is still right, so this is easy to miss.`, about);
    else if (off.length === 1 && off[0] === "refunds") add("refund", `A refund of ${usd(diff)} is not in the books`, `Stripe took it out of the payout of ${p.arrives}. The books still show the full sales.`, about);
    else if (off.includes("chargebacks") && off.every((k) => k === "chargebacks" || k === "fees")) add("chargeback", `A chargeback is not in the books, ${usd(diff)} with the fee`, `A customer's bank took ${usd(-p.chargebacks)} back, and Stripe charged a fee for it.`, about);
    else if (off.length === 1 && off[0] === "fees") add("fees", `Stripe fees of ${usd(diff)} are missing`, "The deposit in the books is higher than the money that arrived.", about);
    else if (off.length === 1 && off[0] === "sales" && swapped(s, p.sales)) add("typo", `Two digits are swapped: ${usd(s)} instead of ${usd(p.sales)}`, `Stripe and the bank agree with each other. The books differ by ${usd(Math.abs(diff))}.`, about);
    else add("differs", `A deposit differs from its payout by ${usd(diff)}`, `Different: ${off.map((k) => `${ACCOUNTS[k].toLowerCase()} ${usd(line(d, ACCOUNTS[k]))} instead of ${usd(p[k])}`).join(", ")}.`, { ...about, person: true });
  }
  const paired = [...same.pairs, ...moved.pairs, ...partly.pairs], twice = (e, others, alsoSame) => others.find((o) => o !== e && total(o) === total(e) && near(o.date, e.date) <= 14 && alsoSame(o)), twin = (d) => twice(d, paired.map(([, x]) => x), () => true) || paired.find(([p, x]) => near(x.date, d.date) <= 14 && parts(p, d))?.[1];
  for (const p of partly.left) if (!late.has(p) && atBank.get(p)) {
    // A deposit without a payout near that date may be this payout with several mistakes in it. Adding a second one would make the books worse
    const maybe = partly.right.find((d) => near(d.date, date(p)) <= 5 && !twin(d));
    if (maybe) add("missing", `A payout of ${usd(p.net)} is not in the books, or entered with several mistakes`, `It reached the bank on ${date(p)}. The books have a deposit of ${usd(total(maybe))} on ${maybe.date} that fits no payout. Please look at both.`, { about: p.id, payout: p, amount: -p.net, person: true });
    else if (p.other) add("missing", `A payout of ${usd(p.net)} is not in the books`, `It reached the bank on ${date(p)}. It also has ${usd(p.other)} this program has no rule for, so a person has to enter it.`, { about: p.id, payout: p, amount: -p.net, person: true });
    else add("missing", `A payout of ${usd(p.net)} is not in the books`, `It reached the bank on ${date(p)}.`, { about: p.id, payout: p, amount: -p.net, fix: { do: "add", type: "Deposit", date: date(p), text: `Stripe payout ${p.id}`, lines: lines(p) } });
  }
  for (const d of partly.right) { const o = twin(d); if (o) add("twice", `A payout of ${usd(total(d))} is in the books twice`, `Entered on ${o.date}${total(o) === total(d) ? "" : ` with ${usd(total(o))}`} and on ${d.date}. Stripe paid it once.`, { about: d.id, entry: d, other: o, amount: total(d), fix: { do: "delete", entry: d.id } }); else add("no-source", `A deposit of ${usd(total(d))} has no payout`, `The books show it on ${d.date}. Neither Stripe nor the bank knows it.`, { about: d.id, entry: d, amount: total(d), person: true }); }
  // 3. Money out: the bank and the books
  const out = pair(bank.filter((b) => b.amount < 0), spent, (b, e) => total(e) === -b.amount && days(b.date, e.date) >= -3 && days(b.date, e.date) <= 30 && (near(b.date, e.date) <= 5 || alike(b.text, e.text)), (b, e) => near(b.date, e.date) + (alike(b.text, e.text) ? 0 : 50));
  for (const b of out.left) add("not-booked", `${usd(-b.amount)} was paid and is not in the books`, `Bank text of ${b.date}: ${b.text}`, { about: b.id, bank: b, amount: -b.amount, needsAccount: true, fix: { do: "add", type: "Expense", date: b.date, text: b.text, lines: [{ account: null, amount: -b.amount }] } });
  for (const e of out.right) { const o = twice(e, out.pairs.map(([, x]) => x), (o) => o.text === e.text); if (o) add("twice", `${e.text}: ${usd(total(e))} is in the books twice`, `Entered on ${o.date} and on ${e.date}. The bank paid it once.`, { about: e.id, entry: e, other: o, amount: -total(e), fix: { do: "delete", entry: e.id } }); else if (e.date <= to && days(to, e.date) <= 15) timing.push({ what: `${e.text}, not at the bank yet`, amount: -total(e), entry: e.id, date: e.date }); else if (e.date >= from && e.date <= to) add("not-paid", `${e.text}: ${usd(total(e))} never left the bank`, `In the books since ${e.date}.`, { about: e.id, entry: e, amount: -total(e), person: true }); }
  // 4. The proof: both balances, and what is only a matter of days. A payout dated in the month before is already in the balance of the books, so it counts too
  const inBooks = opening + sum(books.filter((e) => e.date <= to), (e) => (e.type === "Deposit" ? 1 : -1) * total(e)), atTheBank = opening + sum(bank.filter((b) => b.date >= from && b.date <= to), (b) => b.amount), open = sum(timing.filter((t) => !t.payout ? true : books.some((e) => e.type === "Deposit" && e.date <= to && paired.some(([p, d]) => p.id === t.payout && d === e))), (t) => t.amount);
  return { found, timing, payouts: P, balance: { books: inBooks, bank: atTheBank, timing: open, unexplained: inBooks - atTheBank - open }, sales: { books: sum(books.filter((e) => month(e.date) === month(to)), (e) => line(e, ACCOUNTS.sales)), stripe: sum(P.filter((p) => month(date(p)) === month(to)), (p) => p.sales) } };
}
// Carries out an approved fix on a copy of the books. The same fix a second time changes nothing.
export function apply(books, f, account) {
  const x = f.fix; if (!x) return books; if (x.do === "delete") return books.filter((e) => e.id !== x.entry);
  if (x.do === "change") return books.map((e) => (e.id === x.entry ? { ...e, date: x.date, lines: x.lines } : e));
  const id = `fix-${f.about}`; if (books.some((e) => e.id === id)) return books; const list = x.lines.map((l) => ({ ...l, account: l.account || account })); if (list.some((l) => !l.account)) throw new Error("Choose an account first"); return [...books, { id, type: x.type, date: x.date, text: x.text, lines: list }];
}
