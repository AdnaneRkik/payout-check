# Payout Check

[![Tests](https://github.com/AdnaneRkik/payout-check/actions/workflows/tests.yml/badge.svg)](https://github.com/AdnaneRkik/payout-check/actions/workflows/tests.yml)

Stripe pays out sales minus fees, refunds and chargebacks, so the money at the bank never equals the sales. This compares Stripe's payout report, the bank statement and the books in QuickBooks Online, says why they differ, and fixes the books after a person approves. Plain Node, no packages to install.

Ottermere Candles is an example company with sample data, and the books are in a QuickBooks test company. [Try it in the browser](https://adnaneautomations.com/demos/payout-check/).

![A corrected deposit in QuickBooks: sales, Stripe fees, and the amount the bank received](public/quickbooks-deposit.png)

## What it finds
- Payouts booked as sales, so the fees and part of the sales are missing. The bank balance is right in this case, and that is why it stays hidden
- Fees, refunds and chargebacks that nobody entered
- Payouts that are missing, entered twice, in the wrong month or with two digits swapped
- Payments at the bank that are not in the books, and payments in the books twice
- Payouts that never reached the bank

Payouts on their way and checks that are not cashed yet are listed separately. They are not mistakes.

## How it works
1. Fixed rules pair the three lists one to one: the same amount first, then the closest date, then parts of a payout ([lib/check.js](lib/check.js)). All amounts are whole cents.
2. Each difference gets a reason, the proof from all three sides and one exact fix.
3. For a payment nobody entered, a rule looks at earlier payments to the same payee. If there are none, AI suggests an account and says which words it relied on. Cash, transfers and amounts from $1,000 always go to a person.
4. A person approves. Only then something is written.
5. After writing, the books are read again from QuickBooks and the whole check runs once more.

AI never sees or changes an amount in the books. It reads one bank text at a time.

## Safe writing to QuickBooks
- The same fix sent twice counts once, because each write has a request id.
- An entry that somebody changed after the check is not overwritten. QuickBooks refuses the old version number of a change. It does accept an old one for a delete, so the entry is read once more right before.
- If the same write arrives while the first one is still running, QuickBooks answers with error 425. The code waits and asks again.
- `node quickbooks/safety.mjs` proves these rules in the test company with an entry of its own.
- The old state of each changed or deleted entry is kept in the log of the run.
- The connection is allowed to use accounting data only, and the code only knows the address for test companies.

## How it was tested
- `npm test`: 200 correct months without a single report, each kind of mistake alone, repeated fixes, and two payouts of the same amount. A deposit with several mistakes, or one that somebody split over other accounts, goes to a person and gets no automatic fix.
- `npm run stress`: 2,000 generated months with up to 8 mistakes each, at most one per entry, 7,567 in total. All found, no false alarm, and all balances agree after the fixes. The rules were written for these kinds of mistakes, so this shows that they do not get in each other's way. It does not show that they know every mistake.
<!-- ai -->
- AI suggestions, answers written down before: 40 of 40 right, 0 passed to a person without need, 0 with a wrong account. On texts kept aside until the end: 12 of 12 right, 0 passed to a person without need, 0 with a wrong account. The texts were written for this project ([eval/lines.mjs](eval/lines.mjs)), so real ones will score differently.
- In a QuickBooks test company: 15 differences found, the 13 clear ones fixed, the last two after a person chose the account. The difference went from $737.63 to $0.00 ([data/runs](data/runs)).
<!-- end -->

## Run it
The check and the tests need nothing but Node 22 or newer:
```
npm test
node data/november.mjs                 the sample month and everything found in it
```
For QuickBooks you need a free Intuit developer account. Put `client_id` and `client_secret` (development keys) into `~/.payout-check-quickbooks.json` and allow the redirect address `http://localhost:8799/callback`.
```
node quickbooks/connect.mjs            sign in once and choose the test company
node quickbooks/load.mjs               puts the books of November into it, mistakes included
node quickbooks/run.mjs                checks, changes nothing
node quickbooks/run.mjs approve all    carries out the clear fixes and checks again
```

## What I found on the way
- **The balance can agree while the books are wrong.** A payout booked as sales hides the fees and refunds, and the bank balance still fits. So sales are compared with Stripe too.
- **QuickBooks deletes with an outdated version number.** It refuses an outdated change, but not an outdated delete.
- **An entry in the wrong month does not change the balance at the end.** My first version left it out, and the total differed from the QuickBooks register by $544.94. Comparing with the register on the screen showed it.

## Limits
- Sales count on the day the payout reaches the bank (cash basis). Books on accrual need the date of the sale and a clearing account for Stripe.
- QuickBooks has its own Stripe connector that imports payouts. This is for books that were typed in by hand and do not match.
- One currency, one bank account, automatic daily payouts. Sales tax, several currencies and closed periods need their own rules.
- Stripe rows and bank lines come from files with sample data. The columns follow Stripe's [payout reconciliation report](https://docs.stripe.com/reports/payout-reconciliation).
- Rows that Stripe calls something this program has no rule for, for example an adjustment, go to a person without a ready fix.
- It prepares the work of a bookkeeper. It does not give tax advice.
