# Gelbien

A personal-finance web app that grew out of a spreadsheet: log expenses in seconds (or snap/paste a receipt and let AI fill it in), set monthly budgets, and get a dashboard that tells you where your money goes and how much you can save.

- **Your data lives in your own Google Drive** — the app creates one Google Sheet per user and uses it as the database.
- **One deployment** — a single Next.js app (UI + API routes). No Firebase, no separate database.
- **Fast** — data is cached in the browser, edits are optimistic, the sheet syncs in the background.
- **Works without a signal** — it opens offline, and what you save there is kept on the device and sent to the sheet when the signal is back.
- **Opens itself when you pay** — a phone automation (Apple Pay, a bank text, an NFC sticker…) can open the expense form already filled in; **Guide → Automations** has the steps and what does and doesn't work.
- **Portuguese, English and French** — switch in Profile; the choice syncs across devices.
- **Dark & gold**, mobile-first, animated, installable as an app on your phone (PWA manifest).

## Pages

| Page | What it does |
| --- | --- |
| **Dashboard** | Three parts. **This month**: spent vs. budget, a coin with what's left to spend today that empties as the day's expenses are logged, 8 KPIs (saved, daily average, superfluous %, runway…), the month day by day with the bills to come (a line on computers, a calendar on phones), spending pace with a forecast and its likely range, category donut, the budgets that need a look, money-flow Sankey, biggest merchants and expenses. **What's ahead**: goals on one road, installments and loans as steps. **Over time**: income vs. spending over 3, 6 or 12 months, net worth with where it's heading and why, priority split, weekday pattern, and the year-at-a-glance matrix (the old *Resumo Anual*). Every chart has a table view. |
| **Budget** | Net & gross income (effective tax rate), a limit per category with live progress, planned savings, "this month only" vs "every month", suggest-from-history, copy last month, and subscriptions/recurring charges (the old *Assinaturas*). Bills that are never the same ask how much they were when you log them, and a price that went up is pointed out. |
| **Goals** | Savings goals (a car, a down payment, a trip) with progress, the month you'll reach them, whether you're on track for the deadline and what you'd need per month. Turn a goal's ticket over to simulate: the monthly contribution (with what gets you there on time, or what cutting superfluous spending would add) and a one-time deposit, against the plan you have. Also: your accounts, net worth over time and the monthly check-in. |
| **Expenses** | Grouped by day, search, filters (month/year/all time, category, priority, payment), sort, CSV export. Tap any row to edit. |
| **Chat** | Ask questions about your money; answers are streamed and grounded in your own data. |
| **Categories** | Rename (renames every expense/budget that uses it), recolor, pick icons, reorder, hide, edit subcategories and payment methods. |
| **Profile** | Language (also the flag in the top bar, and in the account menu on phones), currency, warning threshold, AI provider + key, Google Sheet link, sync, `.xlsx` import, JSON/CSV backup & restore, cache. |

`/add#amount=12.50&merchant=Tim%20Hortons` opens the expense form with that filled in (also `card`, `date`, `text` and `in=1`). It never saves by itself, and what's after the `#` isn't sent to the server.

The **+** button (bottom bar on phones, sidebar/corner on desktop, or press **N**) adds an expense from anywhere. You can also **paste or drop a receipt image/PDF anywhere in the app** to start a new expense from it.

## Quick start

```bash
npm install
npm run dev
```

Open http://localhost:3000 and click **Explore the demo** — it runs entirely in your browser with generated sample data, no setup needed.

To use your own data you need a Google OAuth client (below). Then sign in, go to **Profile → Your data → Import spreadsheet (.xlsx)** and pick your existing *Money Sheet* workbook: expenses, categories, budget, income, reserve and subscriptions come across.

## Setting up Google sign-in (≈10 minutes)

1. Go to <https://console.cloud.google.com>, create a project (e.g. "Gelbien").
2. **APIs & Services → Library**: enable **Google Sheets API** and **Google Drive API**.
3. **Google Auth Platform** (a.k.a. OAuth consent screen):
   - *Branding*: app name "Gelbien", your support email.
   - *Audience*: **External**. While the app is in *Testing*, add your Gmail under *Test users*.
   - *Data access*: add the scopes `openid`, `email`, `profile` and `https://www.googleapis.com/auth/drive.file`.
4. **Clients → Create client → Web application**. Authorized redirect URIs:
   - `http://localhost:3000/api/auth/callback`
   - `https://YOUR-DOMAIN/api/auth/callback` (once deployed)
5. Copy `.env.example` to `.env.local` and fill in the client ID, client secret and an `AUTH_SECRET` (`openssl rand -base64 32`).

Why `drive.file`? It only grants access to files **this app creates** (or you open with it). It is a *non-sensitive* scope, so Google does not require an app review. Gelbien cannot see anything else in your Drive.

> **Testing vs. production:** Google expires refresh tokens after 7 days for apps left in *Testing*, so you'd have to sign in weekly. When you're happy, click **Publish app** on the Audience page — with only non-sensitive scopes no verification is needed.

## Accounts, check-ins and why there's no automatic bank sync

Goals are funded by real accounts (Neo, Scotiabank, Wealthsimple…) or tracked by hand. Account balances come from a **monthly check-in**: on the check-in day (default the 1st) Gelbien shows a reminder, you open your bank apps and type in each balance — about 2 minutes. That history gives you:

- goal progress that follows your actual savings account balance,
- how fast each account really grows (suggested as the goal's monthly contribution),
- a net-worth chart (credit cards count as debt).

"Add reminder to calendar" downloads an `.ics` file with a monthly event, so the reminder also works outside the app — no extra Google permission needed.

Automatic sync was considered and left out on purpose: aggregators such as Plaid or Flinks require a business agreement, compliance review and per-connection fees; Canada's consumer-driven banking framework isn't something an individual app can plug into; and asking for bank passwords would be unsafe and against the banks' terms. If you later want transactions imported automatically, the next step would be CSV/OFX statement import (most Canadian banks export these), not credentials.

## AI (optional, bring your own key)

Chat, receipt scanning and translating your own category names run **directly from your browser to the provider**; the key is stored only in your browser's local storage, until you sign out, and never reaches Gelbien's server.

| Provider | Cost | Where to get a key |
| --- | --- | --- |
| **Claude** (Anthropic) | Pay-as-you-go on your API account — a receipt is typically a cent or two. Opus 5.6 by default; Sonnet 5.6 / Haiku 5.5 are cheaper. (Opus 5.6 isn't available to an API account set to zero data retention: pick Sonnet there.) | <https://console.anthropic.com/settings/keys> |
| **Gemini** (Google) | **Free tier**, no card, rate-limited. ⚠️ On the free tier Google may use prompts (i.e. your spending data) to improve its products. | <https://aistudio.google.com/apikey> |

A Claude Pro/Max or ChatGPT Plus subscription can't be used here: Anthropic prohibits using subscription logins in third-party apps, and "Sign in with ChatGPT" only provides identity, not model access. API keys are the supported path.

## Deploying (Vercel)

1. Push this repo to GitHub and import it at <https://vercel.com/new>.
2. Add environment variables `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `AUTH_SECRET`, and `APP_URL=https://your-app.vercel.app`.
3. Add `https://your-app.vercel.app/api/auth/callback` to the OAuth client's redirect URIs.

If signing in ends with "took too long, or this browser isn't keeping cookies" every time, the app was opened at another address than `APP_URL` (`127.0.0.1` instead of `localhost`, say): the sign-in's cookie belongs to the address it started from. "Gelbien's own Google key isn't working" means `GOOGLE_CLIENT_ID` or `GOOGLE_CLIENT_SECRET` is wrong, or the client was deleted.

Any Node host works (`npm run build && npm start`).

### Keeping bots and strangers out

The app already turns away whoever isn't signed in before reading what they sent, and `robots.txt` keeps search engines to the sign-in page and the guide. How often someone can ask is for Vercel to limit, before a request reaches the app. In the project's **Firewall** (all of this is in the free plan):

1. **Configure → New Rule**: if the *Request Path* starts with `/api/`, then *Rate Limit*, 100 requests in 60 seconds, counted by *IP*, answering *Too Many Requests (429)*. The app waits and tries again when it gets one.
2. **Rules → Bot Management → Bot Protection**: start with *Log*, look at what it catches under *Traffic* for a few days, and change it to *Challenge* if none of it is you.
3. **Review Changes → Publish**.

Changing `AUTH_SECRET` signs everyone out, everywhere, at once: that's what to do if it's ever seen by someone else (and make a new client secret in Google Cloud too).

## How it works

```
Browser ──(React Query cache, optimistic updates, outbox)──▶ /api/data ──▶ Google Sheets API ──▶ your "Gelbien — <name>" sheet
   │                                                  /api/receipts ──▶ Drive "Gelbien Receipts" folder
   └──(your own key, direct)──▶ Anthropic / Gemini
```

- **Auth** (`src/server/*`, `src/app/api/auth/*`): Google OAuth code flow with PKCE. The session (including the Google refresh token) lives in an **encrypted** (JWE, A256GCM) httpOnly cookie, so no database is needed. Access tokens refresh automatically. Signing out drops the cookie and nothing else (without a signal, as soon as there is one): revoking the token at Google would sign out the user's other devices too. For a lost device that's the way, from the Google Account's page.
- **Storage** (`src/lib/sheet-schema.ts`, `src/server/sheets.ts`): tabs `Transactions`, `Categories`, `Subcategories`, `Budgets`, `Income`, `Subscriptions`, `Settings`, `Accounts`, `Balances`, `Goals` (tabs added in newer versions are created automatically in existing sheets). Values are written RAW (a description starting with `=` stays text). The sheet stays human-readable — you can edit it in Google Sheets and Gelbien picks it up on the next sync. Dates typed as text (`31/12/2026`) are read too, and rows with one that can't be are pointed out.
- **Analytics** (`src/lib/finance.ts`): pure, unit-tested functions reproducing the spreadsheet's formulas (budget status at 85%, runway = reserve ÷ net burn, monthly average over months with spending) plus the new charts.
- **Demo mode** (`src/lib/demo.ts`): deterministic synthetic data; nothing personal is shipped in the code.

### Fixes over the original spreadsheet

- Amounts typed as text with a comma (e.g. `"12,50"`) were silently excluded from every total; the importer parses them.
- *TOTAL NO ANO* showed `#VALUE!`; the year total is computed correctly.
- *Resumo Anual* listed categories (Pets, Imigração) that didn't exist in *Config*; categories now come from one list everywhere.

## Scripts

```bash
npm run dev     # dev server
npm run build   # production build
npm test        # unit tests (vitest)
npm run lint
```
