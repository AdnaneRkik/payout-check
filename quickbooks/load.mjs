// Puts the books of November, mistakes included, into the test company. Running it again adds nothing.
import { NOVEMBER } from "../data/november.mjs"; import { CHART, BY_HAND } from "../lib/suggest.js"; import { accounts, add, read, BANK } from "./books.mjs"; import { query, write } from "./client.mjs";
const acc = await accounts([BANK, "Sales", "Stripe fees", "Refunds", "Chargebacks", ...Object.keys(CHART), ...BY_HAND]), have = await read("2026-10-25", "2026-12-05");
const start = { type: "Deposit", date: "2026-10-24", text: "Opening balance", lines: [{ account: "Opening Balance Equity", amount: NOVEMBER.opening }] }; if (!(await read(start.date, start.date)).length) await add(start, await accounts([BANK, "Opening Balance Equity"]), "opening balance"); if (have.length) { console.log(`${have.length} entries are already there. Nothing added.`); process.exit(0); }
const vendors = new Map((await query("Vendor")).map((v) => [v.DisplayName, v]));
const payee = (e) => e.type === "Expense" && e.text.replace(/^Check \d+, /, ""), four = async (list, f) => { const q = [...list]; await Promise.all([1, 2, 3, 4].map(async () => { while (q.length) await f(q.shift()); })); };
await four(new Set(NOVEMBER.books.map(payee).filter((n) => n && !vendors.has(n))), async (n) => vendors.set(n, await write("Vendor", { DisplayName: n }, `vendor ${n}`)));
await four(NOVEMBER.books, (e) => add(e, acc, `load ${e.id}`, vendors.get(payee(e))));
console.log(`${(await read("2026-10-25", "2026-12-05")).length} of ${NOVEMBER.books.length} entries are in "${BANK}".`);
