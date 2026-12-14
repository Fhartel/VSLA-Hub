# VSLA Hub

Village savings and loan groups for Android, iOS and web.

- `server/` Node.js + Express + SQLite API
- `app/` Expo SDK 58 (React Native) app, one codebase for Android, iOS and web

New in this version: **multiple groups**, **savings cycles with share-out tools in the ledger**, and MTN MoMo + Airtel Money collection support next to the offline mock.

## Run it

Node.js 20+ and VS Code. Install the recommended extensions when offered (Prettier, ES7+ React/Redux/React-Native snippets, Expo Tools).

```bash
npm run install:all
npm run server     # terminal 1: API on http://localhost:4000
npm start          # terminal 2: scan the QR with Expo Go (offline LAN mode avoids Expo account mismatches)
```

The API connects to MariaDB `vsla_db` by default. Import the schema from `vsla_db.sql` into that database if it has not already been imported, and set `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, and `DB_PASSWORD` in `server/.env` if your MariaDB credentials differ from the local XAMPP defaults. See [server/.env.example](./server/.env.example). Keep these database credentials on the server; the frontend talks to the API, not directly to MariaDB. If you want to carry over the existing SQLite records, run `npm --prefix server run migrate:mariadb` once while the target MariaDB tables are empty. The migration checks this before copying and leaves the SQLite database unchanged.

For a real phone, install an Expo Go version that supports SDK 58 and connect the phone and computer to the same Wi-Fi. The app finds the computer's LAN address for the API automatically. If that does not work on your network, set `EXPO_PUBLIC_API_URL=http://<computer-LAN-IP>:4000/api` in `app/.env`, then restart Expo.

**Upgrading from v1?** The database layout changed. Delete `server/data/vsla.db` before starting.

## First use

1. Register two or three accounts. Choose **Admin login** for the person creating the group and **Member login** for people who will join it.
2. Account A: **Create a group** and note the join code (shown again in the Account tab, admins only).
3. Accounts B and C: **Join a group** with the code.
4. Everyone deposits. A member requests a loan. An admin approves it (not their own: make a second admin from Account, Members).
5. Open **Ledger** to see everyone's savings and the share-out preview. The admin can start the share-out and press "Pay members now"; the next cycle opens automatically.

## Admin and member logins

Choose **Admin login** or **Member login** on the sign-in screen. Both use the same registered accounts; each option only opens groups where that account has the selected role. Admin login can create a group, while Member login can join one with an admin's code. A person who is an admin in one group and a member in another can choose either login option to access the matching groups. Server-side group permissions still control protected actions.

## Groups and cycles

- A person can belong to many groups. Roles (admin, member) belong to the group.
- Each group sets its own monthly interest and loan limit when it is created.
- Groups are isolated: you cannot see another group's members, loans or ledger.
- A **cycle** is one savings season. Savings, the loan limit and the dashboard are per cycle. A share-out closes the cycle and opens the next.

## How the share-out works

For each member in the cycle:

1. **Savings** = deposits minus withdrawals.
2. **Interest share** = all interest of the cycle's loans, split in proportion to savings.
3. **Loan deduction** = any loan still owed is taken from the payout.
4. **Payout** = savings + interest share - deduction.

Amounts are whole shillings. Leftover shillings go to the largest remainders, so the payouts always add up to exactly the cash in the box. If a borrower's payout cannot cover their loan, the shortfall is shown as written off and shared by the other members. Starting the share-out freezes the plan and pauses deposits and loans. Direct savings withdrawals are disabled; members can request a loan for admin approval and disbursement. Payouts go out by mobile money, and "Pay members now" can be pressed again for anyone who failed. For a member whose phone cannot receive money, the admin can record "Paid in cash". Not modelled yet: the VSLA social fund and fines.

## Mobile money

Mobile money is asynchronous: the member approves a prompt with their PIN. A payment starts as **pending** and the ledger entry is written only when the provider confirms it, exactly once. Every payment is tagged to its group and member. Deposits can use MTN or Airtel; in `multi` mode choose the network in the app. The shared merchant collection account configured for each provider receives funds, and the ledger allocates each confirmed deposit to the correct group/member. Admins can inspect deposit status, payer/member numbers, timestamps and provider references; members see their own deposit details and group totals. Outgoing payments use MTN.

### Mock (default)

`MOMO_PROVIDER=mock`. Phone numbers ending in `8888` stay pending for two checks, and numbers ending in `9999` are declined.

### MTN MoMo sandbox

1. Create an account at https://momodeveloper.mtn.com and subscribe to **Collections** and **Disbursements**. Each gives a subscription key.
2. Create sandbox credentials:
   ```bash
   cd server
   MTN_COLLECTION_SUBSCRIPTION_KEY=xxxx MTN_DISBURSEMENT_SUBSCRIPTION_KEY=yyyy npm run momo:sandbox
   ```
   Paste the printed lines into `server/.env` (they include `MOMO_PROVIDER=mtn`).
3. Restart the server. Sandbox amounts are in EUR and no real money moves.

### Airtel Money sandbox and dual-provider mode

1. Create a sandbox app at https://developers.airtel.africa and obtain its client ID and secret.
2. Set `AIRTEL_ENV=sandbox`, `AIRTEL_CLIENT_ID`, and `AIRTEL_CLIENT_SECRET` in `server/.env`.
3. Configure MTN sandbox credentials as above and set `MOMO_PROVIDER=multi`. Restart the server; the deposit screen will let members select MTN or Airtel. Loan disbursements and share-outs continue to use MTN.
4. Sandbox credentials and test prompts are required to verify requests. The app does not collect funds until the member approves the provider prompt.

### Going live with MTN (Uganda)

1. Complete MTN's go-live process for Collections and Disbursements. MTN issues production keys and API users.
2. In `server/.env`: `MTN_ENV=production`, the six production values, and optionally `MTN_CALLBACK_URL=https://your-domain/api/momo/callback`. Defaults for production are target environment `mtnuganda`, currency `UGX` and base URL `https://proxy.momoapi.mtn.com`. Confirm all three against your MTN portal and override with `MTN_TARGET_ENV`, `MTN_CURRENCY` and `MTN_BASE_URL` if they differ.
3. Set a strong `JWT_SECRET`, `NODE_ENV=production`, and serve over HTTPS.
4. Fund the Disbursements account. Loan disbursements and share-outs are paid from it, so keep its balance in step with the group's cash.
5. Do a full test with small real amounts before inviting members.

Sandbox requests are covered by local provider simulations; they do not replace testing with provider-issued sandbox credentials. Before live use, complete each provider's go-live process and configure production credentials locally. Never put merchant credentials in the mobile app or source control. Airtel collection support is for deposits; MTN handles disbursements.

## Debugging

- **API breakpoints:** F5 in VS Code, "Debug API (Node)".
- **Tests:** `npm test` runs the mock-provider suite (groups, loans, pending payments, two share-outs) and the MTN client suite. Run it after every change.
- **Request log:** every request is printed with status and time. Mobile money calls are logged as `[MOCK MoMo]` or `[payments]`.
- **Database:** `server/data/vsla.db`. Open it with the "SQLite Viewer" extension. The `payments` table shows every mobile money request and why one failed.
- **App:** press `j` in the Expo terminal, or use browser DevTools on web. Network errors show the exact API URL that failed.

## Before real money moves

- Send password reset codes by email or SMS (`server/src/routes/auth.js`).
- SQLite suits a pilot. Move to PostgreSQL or MySQL for many groups.
- Add backups, rate limiting on money endpoints, and an admin audit view.
- Check Bank of Uganda and Data Protection and Privacy Act requirements before handling members' money and personal data.

## API (all group routes need `Authorization: Bearer <token>` and group membership)

| Method    | Path                                                          | Notes                                                         |
| --------- | ------------------------------------------------------------- | ------------------------------------------------------------- |
| POST      | /api/auth/register, /login, /forgot-password, /reset-password |                                                               |
| GET       | /api/auth/me                                                  |                                                               |
| GET, POST | /api/groups                                                   | List my groups, create one                                    |
| POST      | /api/groups/join                                              | `{ code }`                                                    |
| GET       | /api/groups/:id, /members                                     | Admin also sees the join code                                 |
| POST      | /api/groups/:id/members/:userId/role                          | Admin, `{ role }`                                             |
| GET       | /api/groups/:id/dashboard, /ledger, /ledger/verify            |                                                               |
| GET       | /api/groups/:id/money/providers, /deposits                    | Available providers and admin/member-scoped deposit details   |
| POST      | /api/groups/:id/money/deposit                                 | Returns a payment, which may be pending                       |
| POST      | /api/groups/:id/money/withdraw                                | Disabled; returns 403                                         |
| GET       | /api/groups/:id/money/payments/:paymentId                     | Poll while the member approves                                |
| GET, POST | /api/groups/:id/loans                                         |                                                               |
| POST      | /api/groups/:id/loans/:loanId/approve, /reject, /repay        |                                                               |
| GET       | /api/groups/:id/shareout                                      | Preview, or progress while closing                            |
| POST      | /api/groups/:id/shareout/start, /process                      | Admin                                                         |
| POST      | /api/groups/:id/shareout/payouts/:payoutId/paid-in-cash       | Admin                                                         |
| GET, POST | /api/groups/:id/feedback                                      |                                                               |
| ANY       | /api/momo/callback                                            | Called by MTN. Never trusted, it only triggers a status check |
