// Proves the safety rules in the real test company, with an entry of its own from 2025 that is deleted at the end.
import { accounts, add, change, read, remove, BANK } from "./books.mjs"; const day = "2025-01-15", now = () => read(day, day), acc = await accounts([BANK, "Travel"]), e = { type: "Expense", date: day, text: "Safety test", lines: [{ account: "Travel", amount: 1234 }] }, key = `safety ${Date.now()}`, ok = (t, x) => { console.log(`${x ? "ok   " : "WRONG"} ${t}`); if (!x) process.exitCode = 1; };
for (const old of await now()) await remove(old);
await Promise.all([add(e, acc, key), add(e, acc, key)]); await add(e, acc, key); const [one, ...more] = await now(); ok("the same write sent three times makes one entry", one && !more.length);
await change(one, { ...e, lines: [{ account: "Travel", amount: 2000 }] }, acc, `${key} a`); const refused = await change(one, { ...e, lines: [{ account: "Travel", amount: 3000 }] }, acc, `${key} b`).then(() => "", (x) => x.message); ok(`a change based on an old version is refused (${refused.slice(0, 60)})`, refused && (await now())[0].lines[0].amount === 2000);
const gone = await remove(one, `${key} c`).then(() => "", (x) => x.message); ok("a delete based on an old version is refused", gone && (await now()).length === 1);
await remove((await now())[0], `${key} d`); ok("the test entry is deleted", !(await now()).length);
