import test from "node:test"; import assert from "node:assert/strict";
import { check, apply, swapped, payouts } from "../lib/check.js"; import { make, plant, MISTAKES, random } from "../lib/month.js";
test("correct books: nothing to report, 200 months", () => { for (let s = 1; s <= 200; s++) { const r = check(make(s)); assert.deepEqual(r.found.map((f) => `${s} ${f.title} ${f.why}`), []); assert.equal(r.balance.unexplained, 0, `month ${s}`); } });
test("every kind of mistake is found, and only that", () => { for (const kind of Object.keys(MISTAKES)) { let tried = 0; for (let s = 1; s <= 60; s++) { const d = make(s), R = random(s), e = R.of(d.books.filter((x) => x.type === "Deposit" && MISTAKES[kind](x, random(1), d.to))); if (!e) continue; tried++; const r = check(plant(d, kind, e.id, R)); assert.deepEqual(r.found.map((f) => f.kind), [kind], `${kind} in month ${s}: ${r.found.map((f) => f.title)}`); } assert.ok(tried > 10, `${kind}: ${tried}`); } });
test("after the approved fixes the balances agree", () => { for (let s = 1; s <= 60; s++) { const d = make(s), R = random(s); let x = d; for (const kind of ["missing", "twice", "typo"]) { const list = x.books.filter((e) => e.type === "Deposit" && d.books.includes(e)); x = plant(x, kind, R.of(list).id, R) || x; } const r = check(x); let books = x.books; for (const f of r.found) books = apply(books, f); const z = check({ ...x, books }); assert.deepEqual(z.found.map((f) => f.title), [], `month ${s}`); assert.equal(z.balance.unexplained, 0); for (const f of r.found) assert.equal(apply(books, f).length, books.length); } });
test("a payment that is not in the books needs an account from a person", () => { const d = make(3), e = d.books.find((x) => x.text === "Boxwren Packaging"), r = check({ ...d, books: d.books.filter((x) => x !== e) }); assert.deepEqual(r.found.map((f) => f.kind), ["not-booked"]); assert.throws(() => apply(d.books, r.found[0])); });
test("swapped digits", () => { assert.ok(swapped(1284, 1248)); assert.ok(!swapped(1284, 1284)); assert.ok(!swapped(1284, 1483)); });
test("money that is only at one side", () => {
  const d = make(5), b = d.bank.find((x) => x.amount > 0), gone = check({ ...d, bank: d.bank.filter((x) => x !== b) }); assert.ok(gone.found.some((f) => f.kind === "never-arrived" && f.person && !f.fix));
  const more = check({ ...d, bank: [...d.bank, { id: "z", date: "2026-11-12", text: "STRIPE TRANSFER", amount: 123 }] }); assert.deepEqual(more.found.map((f) => f.kind), ["unknown-money"]);
  const e = d.books.find((x) => x.text === "Parcelway"), two = check({ ...d, books: [...d.books, { ...e, id: "copy" }] }); assert.deepEqual(two.found.map((f) => f.kind), ["twice"]);
});
test("two different payouts of the same amount are not a double entry", () => { const d = make(5), [a, b] = payouts(d.stripe).slice(3, 5), row = (p, net) => ({ ...p.rows[0], gross: net, fee: 0, net, balance_transaction_id: "same" + p.id }), swap = d.stripe.filter((r) => ![a.id, b.id].includes(r.automatic_payout_id)).concat(row(a, 50000), row(b, 50000)), to = (l) => l.map((x) => (x.amount === a.net || x.amount === b.net ? { ...x, amount: 50000 } : x)), books = d.books.map((e) => { const t = e.lines.reduce((n, l) => n + l.amount, 0); return e.type === "Deposit" && (t === a.net || t === b.net) ? { ...e, lines: [{ account: "Sales", amount: 50000 }] } : e; }); assert.deepEqual(check({ ...d, stripe: swap, bank: to(d.bank), books }).found.map((f) => f.title), []); });
test("a payout dated in the month before is still part of the balance, as in QuickBooks", () => { const d = make(20), e = d.books.find((x) => x.type === "Deposit" && /-0[23]$/.test(x.date)), x = plant(d, "wrong-month", e.id, random(1)), a = check(d), b = check(x); assert.ok(x.books.find((y) => y.id === e.id).date < d.from); assert.equal(b.balance.books, a.balance.books); assert.equal(b.balance.unexplained, 0); assert.notEqual(b.sales.books, b.sales.stripe); });
test("a deposit that somebody split over other accounts gets no fix", () => {
  const d = make(5), e = d.books.find((x) => x.type === "Deposit" && !x.other && x.lines.length === 2), cut = 1000, books = d.books.map((x) => (x === e ? { ...x, lines: x.lines.flatMap((l) => (l.account === "Sales" ? [{ ...l, amount: l.amount - cut }, { account: "Shipping income", amount: cut }] : [l])) } : x)), r = check({ ...d, books });
  assert.equal(r.found.length, 1); assert.ok(r.found[0].person); assert.equal(r.found[0].fix, undefined); assert.match(r.found[0].title, /split in another way/); assert.equal(apply(books, r.found[0]), books);
});
test("a deposit with two mistakes is not added a second time", () => {
  let tried = 0; for (let s = 1; s <= 40; s++) {
    const d = make(s), P = payouts(d.stripe), e = d.books.find((x) => x.type === "Deposit" && !x.other && x.lines.length === 2 && x.lines.some((l) => l.account === "Stripe fees") && P.some((p) => p.net === x.lines.reduce((n, l) => n + l.amount, 0))); if (!e) continue; tried++;
    const wrong = { ...e, lines: [{ account: "Sales", amount: e.lines.find((l) => l.account === "Sales").amount + 4321 }] }, books = d.books.map((x) => (x === e ? wrong : x)), r = check({ ...d, books });
    assert.ok(r.found.length > 0); let after = books; for (const f of r.found) if (!f.person) after = apply(after, f); assert.equal(after.length, books.length, `month ${s}: ${r.found.map((f) => f.title)}`);
  } assert.ok(tried > 10);
});
test("Stripe's own fees, won disputes and unknown rows do not break correct books", () => {
  const d = make(5), p = payouts(d.stripe)[3], e = d.books.find((x) => x.type === "Deposit" && x.lines.reduce((n, l) => n + l.amount, 0) === p.net), b = d.bank.find((x) => x.amount === p.net);
  const extra = (category, amount, account) => { const books = d.books.map((x) => { if (x !== e) return x; const same = x.lines.some((l) => l.account === account); return { ...x, lines: same ? x.lines.map((l) => (l.account === account ? { ...l, amount: l.amount + amount } : l)) : [...x.lines, { account, amount }] }; });
    return check({ ...d, books, bank: d.bank.map((x) => (x === b ? { ...x, amount: x.amount + amount } : x)), stripe: [...d.stripe, { ...p.rows[0], reporting_category: category, gross: amount, fee: 0, net: amount, balance_transaction_id: "extra" }] }); };
  assert.deepEqual(extra("fee", -600, "Stripe fees").found, []); assert.deepEqual(extra("dispute_reversal", 5200, "Chargebacks").found, []);
  const other = extra("other_adjustment", -700, "Other").found; assert.equal(other.length, 1); assert.ok(other[0].person); assert.equal(other[0].fix, undefined);
});
test("a small bill from Stripe in another account: a person decides, and a fix never removes the line", () => {
  let tried = 0; for (let s = 1; s <= 40; s++) {
    const d = make(s), e = d.books.find((x) => x.type === "Deposit" && !x.other && x.lines.some((l) => l.account === "Stripe fees" && l.amount < -700)); if (!e) continue; tried++;
    const lines = e.lines.flatMap((l) => (l.account === "Stripe fees" ? [{ ...l, amount: l.amount + 600 }, { account: "Software", amount: -600 }] : [l])), put = (date) => d.books.map((x) => (x === e ? { ...x, date, lines } : x));
    const r = check({ ...d, books: put(e.date) }), f = r.found.filter((x) => x.about === e.id); assert.equal(f.length, 1); assert.ok(f[0].person); assert.equal(f[0].fix, undefined);
    for (const x of check({ ...d, books: put("2026-10-30") }).found) if (x.fix?.entry === e.id) assert.ok(x.fix.lines.some((l) => l.account === "Software"), `month ${s}`);
  } assert.ok(tried > 10);
});
