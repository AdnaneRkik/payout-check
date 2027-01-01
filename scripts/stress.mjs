// Plants several mistakes at once in many generated months and counts what the check finds. Usage: node scripts/stress.mjs [months]
import { check, apply } from "../lib/check.js"; import { make, plant, MISTAKES, random } from "../lib/month.js";
const N = Number(process.argv[2] || 2000), kinds = Object.keys(MISTAKES), by = Object.fromEntries(kinds.map((k) => [k, { planted: 0, found: 0 }])); let extra = 0, clean = 0, balanced = 0; const odd = [];
for (let s = 1; s <= N; s++) {
  const start = make(10000 + s), R = random(s); let d = start; const planted = [], used = new Set();
  for (let k = R.int(3, 8); k > 0; k--) { const kind = R.of(kinds), e = R.of(d.books.filter((x) => x.type === "Deposit" && !used.has(x.id) && start.books.includes(x))); if (!e) continue; const next = plant(d, kind, e.id, R); if (!next) continue; d = next; used.add(e.id); planted.push({ kind, e }); }
  const r = check(d), left = [...r.found]; for (const { kind, e } of planted) { by[kind].planted++; const i = left.findIndex((f) => f.kind === kind && (f.entry ? f.entry.id === e.id || f.other?.id === e.id : f.payout && f.payout.net === e.lines.reduce((a, l) => a + l.amount, 0))); if (i >= 0) { by[kind].found++; left.splice(i, 1); } else odd.push(`month ${s}: ${kind} of ${e.date} not found as such`); }
  extra += left.length; if (left.length) odd.push(`month ${s}: also said ${left.map((f) => `${f.kind} ${f.title}`)}`); else clean++;
  let books = d.books; for (const f of r.found) books = apply(books, f); const z = check({ ...d, books }); if (!z.found.length && z.balance.unexplained === 0) balanced++;
}
const all = Object.values(by).reduce((a, b) => ({ planted: a.planted + b.planted, found: a.found + b.found }), { planted: 0, found: 0 });
console.log(JSON.stringify({ months: N, ...all, extra, balanced, by }, null, 1)); console.log(odd.slice(0, 12).join("\n"));
