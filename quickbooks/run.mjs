// Checks the books in QuickBooks against Stripe and the bank. Without arguments it only reads.
// node quickbooks/run.mjs approve all            carries out every clear fix, not the ones a person has to look at
// node quickbooks/run.mjs approve 1 4 12=Travel  carries out these, with the account you chose for number 12
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs"; import { NOVEMBER as N } from "../data/november.mjs"; import { check, usd } from "../lib/check.js"; import { byRule, PERSON } from "../lib/suggest.js"; import { accounts, add, change, read, remove, same, BANK } from "./books.mjs";
const [cmd, ...want] = process.argv.slice(2), range = ["2026-10-25", "2026-12-05"], books = await read(...range), r = check({ ...N, books }), asked = existsSync("eval/runs/november.json") ? JSON.parse(readFileSync("eval/runs/november.json", "utf8")) : [];
const picked = new Map(want.map((w) => w.split("=")).map(([n, a]) => [n, a])), show = (b) => `Books ${usd(b.books)}, bank ${usd(b.bank)}, unexplained ${usd(b.unexplained)}`;
const account = (f, i) => { if (!f.needsAccount) return null; if (picked.get(String(i))) return picked.get(String(i)); const s = byRule({ text: f.bank.text, amount: f.amount }, books) || asked.find((x) => x.text === f.bank.text); const a = s?.account || s?.said; return a && a !== PERSON && a !== "ask" ? a : null; };
console.log(show(r.balance)); r.found.forEach((f, k) => console.log(`${String(k + 1).padStart(2)}. ${f.title}. ${f.why}${f.needsAccount ? ` Account: ${account(f, k + 1) || "a person decides"}` : ""}`));
if (cmd === "approve") {
  const todo = r.found.map((f, k) => ({ f, n: k + 1, a: account(f, k + 1) })).filter(({ f, n, a }) => f.fix && ((want.includes("all") && !f.person) || picked.has(String(n))) && (!f.needsAccount || a)), acc = await accounts([...new Set([BANK, "Sales", "Stripe fees", "Refunds", "Chargebacks", ...todo.map((t) => t.a).filter(Boolean)])]), log = [];
  for (const { f, a } of todo) {
    const x = f.fix, key = `fix ${JSON.stringify([f.kind, f.about, f.entry?.raw.SyncToken, x, a])}`, before = f.entry && (({ raw, ...e }) => e)(f.entry), next = x.do !== "delete" && { type: x.type || f.entry.type, date: x.date, text: x.text || f.entry.text, lines: x.lines.map((l) => ({ ...l, account: l.account || a })) };
    try { if (x.do === "delete") await remove(f.entry, key); else if (x.do === "change") await change(f.entry, next, acc, key); else await add(next, acc, key); log.push({ title: f.title, did: x.do, before, after: next || null, ok: true }); } catch (e) { log.push({ title: f.title, did: x.do, before, ok: false, why: e.message }); }
  }
  // Read everything again. What QuickBooks says now is what counts, not that it accepted the write
  const now = await read(...range), z = check({ ...N, books: now }); for (const l of log) if (l.ok) l.seen = l.did === "delete" ? !now.some((e) => e.id === l.before.id) : now.some((e) => same(e, l.after));
  mkdirSync("data/runs", { recursive: true }); writeFileSync(`data/runs/${Date.now()}.json`, JSON.stringify({ before: r.balance, after: z.balance, left: z.found.map((f) => f.title), log }, null, 1));
  console.log(`\n${log.filter((l) => l.ok && l.seen).length} of ${log.length} fixes are in QuickBooks. ${show(z.balance)}`); for (const l of log.filter((l) => !l.ok || !l.seen)) console.log(`Not done: ${l.title}. ${l.why || "QuickBooks does not show it"}`); z.found.forEach((f) => console.log(`Still open: ${f.title}`));
}
