# WatsTheSplit

Split trip expenses with friends. No sign-in required to join — a shareable link (or QR) gets everyone in; email sign-in (4-letter code, no password) is optional and locks your name to your account. Each expense locks the exchange rate at the moment it is created (daily snapshot; hourly if OXR_APP_ID is set).

## Run locally

```sh
bun install
bun run build        # builds client into dist/
OXR_APP_ID=<key> bun run start   # http://localhost:3000
```

Dev mode (hot reload, API proxied to :3000):

```sh
bun run dev:server   # terminal 1
bun run dev:client   # terminal 2 → http://localhost:5173
```

Demo trip: a seeded trip with token `demo` and password `demo` (THB, settles in USD) — open `http://localhost:5173/#/t/demo?pw=demo`, or `https://watsthesplit.jiathe.dev/#/t/demo?pw=demo` on the public URL.

## Environment variables

| Var              | Purpose                                                                                                                               |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `OXR_APP_ID`     | Open Exchange Rates App ID (free tier: hourly, USD base, 1,000 req/mo). Without it, rates stay `unavailable` and expenses still work. |
| `RESEND_API_KEY` | Resend API key for sign-in emails. Without it, codes are printed to the server log (dev mode) — sign-in still works locally.          |
| `EMAIL_FROM`     | Sender for sign-in emails (default `WatsTheSplit <onboarding@resend.dev>`; use a verified domain in production).                      |
| `BASE_URL`       | Public origin used in invite links (default `http://localhost:PORT`).                                                                 |
| `PORT`           | Listen port (default 3000).                                                                                                           |
| `DB_PATH`        | SQLite file (default `data.db`).                                                                                                      |

## Deploying on your server

1. Point a domain you own at a Cloudflare Tunnel targeting `http://localhost:8081`.
2. Sign up at resend.com; add your domain via Cloudflare Domain Connect (it writes MX/SPF/DKIM for you), get an API key, set `RESEND_API_KEY` and `EMAIL_FROM`.
3. Set `BASE_URL=https://<domain>`.
4. Backup = copy `data.db`.

Email deliverability notes: `docs/research/email-sign-in.md`.

## How it works

- **Trip** — name, date range, trip currency (default for new expenses), settlement currency (locked once the first expense exists).
- **Members** — placeholders anyone can claim, claimed members (device-only, anyone can re-pick), linked members (signed-in email account).
- **Expense** — one payer, participants, total. Everyone in the trip is a participant by default; a participant with no typed share takes an equal share of whatever is left after fixed shares and items. Typing an amount fixes it. Under **Add an item**, enter the item name and price, check the names under **Split this item with**, then select **Add item**. Each item is split equally among the people checked. When part of the total is unassigned, "Split equally" and "Split proportionally" distribute it. If every participant has a fixed share and they don't add up, the gap/over shows as a badge.
- **Journey expenses** — If you can open the Journey but haven't unlocked a Trip, choose **Open expense read-only** from the expense page. This opens the Journey Link for your session; it doesn't grant edit access.
- **Locked rate** — stored per expense at creation (rate, provider timestamp); re-fetched only if the currency changes.
- **Balances** — pairwise nets in settlement currency; settlements recorded in settlement currency.
- **Live updates** — Server-Sent Events per trip.
- **Wrapped** — After a Trip or Journey ends, its Wrapped tab shows spending highlights, awards, and a detailed breakdown. In **Details**, choose **Group** or **Just you** to switch between everyone's numbers and the viewer's own shares, categories, and daily spending (shown when the viewer matches one Member or Person). **Spending by category** is an interactive donut: tap a slice or a legend row to see that category’s amount and share. **Play recap** opens a tap-through reel with personal highlights and up to three earned awards, or group highlights when personal ones aren't available. Tap the card to advance or its left edge to go back. The **Award privacy** panel lets you opt out of awards or dismiss the panel without opting out.
- **History** — The History tab shows Expense and Settlement changes for a Trip, or changes to the Journey itself. It loads when opened and shows new changes without a refresh.
- **Trip password** — required at creation. The invite link carries it in the URL fragment (`#/t/<token>?pw=…`), so the link unlocks the trip seamlessly; a bare link (no `?pw=`) still prompts. Changing it re-prompts every device except signed-in members. Stored in plaintext alongside the hash so the invite URL can embed it — consistent with link = access.

Design rationale: `docs/adr/`. Vocabulary: `GLOSSARY.md`.

## Tests

```sh
bun run smoke   # spawns server on :3999 with seeded FX rates, runs full API flow
bun test/tripEvents.ts   # checks that readers sharing a trip stream each see its changes
```

## Deploy (jia-server)

Deployed as Docker on `jia-server`, managed by `/usr/local/bin/server`:

```sh
server wts status    # app/version/CPU + public URL health
server wts update    # pull + build + apply (backs up data.db first)
server wts backup    # VACUUM INTO snapshot into ~/wts/data/backups/
server wts public on # start cloudflared (needs TUNNEL_TOKEN in ~/wts/.env)
```

Layout: repo at `~/wts`, SQLite at `~/wts/data/data.db` (bind-mounted into the container), backups in `~/wts/data/backups/` (keeps 10). Ports: `127.0.0.1`, tailnet `100.127.5.96`, LAN `192.168.8.208` — all on `:8081`.

Going public needs one-time Cloudflare steps: create a tunnel, add a public hostname pointing at `http://wts-server:8081`, add a Workers-route bypass (`<hostname>/*`, script = None) so the zone's catch-all `*.jiathe.dev/*` Worker route doesn't swallow it, paste `TUNNEL_TOKEN` into `~/wts/.env`, set `BASE_URL=https://<hostname>` in the same file, then `server wts public on`.

Public URL: `https://watsthesplit.jiathe.dev` — client built at root (`VITE_BASE=/`, the Dockerfile default), server serves at root. The old URL `https://jiathe.dev/watsthesplit` is a permanent redirect surface: the server answers anything under `/watsthesplit` with a JS page that forwards to `BASE_URL` keeping the hash (deep links with `?pw=` survive). Tunnel: both hostnames point at `http://wts-server:8081`.
