# Voltra — a phone shop that runs itself

A complete storefront and a complete back office for a phone, laptop and gadget shop in Bangladesh. One Cloudflare deployment holds the whole thing: React storefront, a Hono API on Workers, D1 for data, R2 for images and Brevo for email. There is no separate admin app, no external CMS and no second database to keep in sync.

The shop can sell new and certified pre-owned devices, take bKash, Nagad, Rocket, bank and cash-on-delivery orders, verify advance payments by hand, ship by courier across all 64 districts, and take returns and warranty claims with their full history.

---

## What is in the box

**Storefront**

- Homepage assembled from real sections — hero, categories, featured, new arrivals, used devices, best sellers, offers, recommended, brands, benefits, reviews, newsletter. Sections with nothing to show hide themselves.
- Faceted shop and category pages: brand, condition, price, stock, sale, plus the category's own specification filters. Sorting, pagination and a URL that can be shared.
- Product pages with variants, an honest used-device panel (battery health, repairs, condition notes), specs, reviews with a rating spread, related products and structured data for search engines.
- Cart, checkout with a real quote (delivery zone, coupon, tax, advance), order tracking with or without an account, cancellation, returns and payment proof upload.
- Accounts: profile, orders, saved addresses, reviews, notifications, password change, account closure.
- Wishlist and comparison, both working for guests and moving into the account on sign-in.
- Contact form, FAQs, policy pages, delivery page — all editable from the console.
- Installable as an app: manifest, icons and a service worker that caches the shell and photos but never prices, stock or account data. The installed name, colours and icon follow Site Settings.
- Light, dark and system themes, remembered per browser and applied before the first paint, in the shop and the console alike.
- The name, logo, favicon and page title saved in Site Settings are embedded in the HTML shell, so a custom brand never flashes the built-in default on refresh.
- Server-rendered `<head>` for every public route, canonical URLs, Open Graph, JSON-LD, a sitemap index and honest 404/503 pages.

**Console**

- Dashboard and analytics from real rows: revenue, average order, best sellers, category mix, payment mix, low stock, and everything waiting on a human.
- Orders: status transitions that only allow what is legal, courier details, packing slip, internal notes, payment verification with proof previews, refunds, returns.
- Catalogue: products with variants and per-variant stock, spec fields per category, brands, inventory movements with a reason for every change, review moderation.
- Growth: coupons with limits and windows, banners by placement, homepage section order and wording, the announcement bar.
- People: customers and their full history, staff roles, permissions, audit log.
- The shop: all site and shop settings, delivery zones, email sender and test sends, system health, migrations that still need running.

---

## Running it locally

Requirements: Node 20.19 or newer, npm, and a Cloudflare account for anything beyond local development.

```bash
npm install
cp .dev.vars.example .dev.vars     # then edit the two secrets
npm run db:migrate:local           # creates the local D1 database
npm run dev                        # builds the front end, applies migrations, starts wrangler on :8788
```

`npm run dev` serves the built app on <http://localhost:8788>. For front-end work with hot reloading, run `npm run dev:web` in a second terminal: Vite serves on <http://localhost:5173> and proxies `/api` and `/media` to wrangler.

### The first five minutes

1. Open `http://localhost:8788/setup`. It reports which bindings and secrets are missing, and refuses to create an administrator until the required ones are present.
2. Create the owner account with the `ADMIN_SETUP_TOKEN` from `.dev.vars`. You are signed in and taken to the console.
3. In **Settings → Business details** put the shop's real name, phone, address and service hours. These appear on invoices and the contact page.
4. In **Settings → Payments** and **Settings → Delivery zones**, enable the methods you accept and set the fee per district.
5. Add a category, a brand and one product with a variant, then publish it.

The setup page closes itself permanently once an owner exists. Remove `ADMIN_SETUP_TOKEN` in Cloudflare afterwards.

With `BREVO_API_KEY` empty, verification codes are printed in the terminal running wrangler instead of being emailed, so registration and password recovery still work offline.

---

## Deploying

1. Push this repository to GitHub.
2. In Cloudflare, create a D1 database and an R2 bucket.
3. Create a Pages project from the repository. Build command `npm run build`, output directory `dist`, Node 20 or newer.
4. Add the bindings in **Settings → Bindings**: D1 as `DB`, R2 as `STORAGE`.
5. Add the variables and secrets in **Settings → Variables**:
   - `SESSION_SECRET` — at least 32 random characters. Never change it later: it signs sessions, one-time codes and payment proofs.
   - `BREVO_API_KEY` — the Brevo API key.
   - `ADMIN_SETUP_TOKEN` — at least 16 random characters, needed once.
   - `APP_ENVIRONMENT` — `development` to show development messages, omit it in production.
   - `PASSWORD_HASH_PROFILE` — leave empty on the Workers Free plan; set `standard` on a paid plan to use Argon2id with 19 MiB.
6. Apply migrations to the remote database:

   ```bash
   npx wrangler d1 migrations apply DB --remote
   ```

7. Open `https://your-site.pages.dev/setup` and create the owner.
8. In **Settings → Email** set the sender name and address, then send a test email. The address must be verified in Brevo.
9. In **Settings → Search & SEO** set the default title and description, and optionally the Google verification code. Add the domain in Cloudflare and enable indexing when the shop is ready to be found.

`wrangler.toml` deliberately has no `pages_build_output_dir`, so the live Pages project keeps its own bindings and this file never overrides them.

---

## Configuration

Two setting groups, split by who owns them. The API rejects a write that touches a section belonging to the other page.

| Page | Sections |
| --- | --- |
| Site Settings | identity, appearance, navigation, seo, email, general |
| Shop Settings | business, pricing, payments, delivery, inventory, orders, afterSales, policyNotes |

Colours, radius and layout are stored as tokens and applied to the live site on every request. Money is stored as integer poisha; the shop decides its symbol and whether to show decimals.

### Roles

| Role | What it can do |
| --- | --- |
| Owner | everything, always |
| Manager | catalogue, orders, customers, content, shop settings, audit — short of staff management and site settings |
| Orders | orders, payments, deliveries, stock, messages |
| Support | orders (read), refunds and returns, customers, reviews, messages |

Roles are editable and new ones can be created with any combination of the 25 permissions. Staff are added by email: the person registers normally, then the owner gives their account a role. No password is ever shared.

### Email

Brevo sends verification codes, password resets, order confirmations, payment decisions, delivery updates, cancellations, returns and contact receipts. Wording for most templates is editable in Site Settings; the sign-in and password templates are locked, because a changed wording there can lock somebody out. Every send is logged with its result on the Email tab.

---

## Testing

```bash
npm run typecheck        # both tsconfigs, app and server
npm test                 # 63 tests across 6 suites
npm run check:migrations # every migration applies cleanly to an empty database
```

The suites run the real Hono app against a real D1-compatible database, not mocks: authentication and rate limits, catalogue and filters, checkout with stock reservation and coupons, console permissions and audit, SEO and sitemaps, uploads and media privacy.

---

## Project layout

```
src/            React storefront and console
  lib/          API client, hooks, session/wishlist/toast providers, formatting
  components/   UI kit, header/footer chrome, product cards
  pages/        Storefront routes
  console/      Console shell and screens
server/         Hono app for Workers
  routes/       Public API and /admin endpoints
  services/     Orders, cart, statistics, maintenance
  lib/          Database, settings, email, media, limits, validation
shared/         Domain rules, settings schema, specs, locations, email templates
migrations/     D1 schema, four migrations
tests/          Suites against the real app
```

Front-end and server share `shared/` — the order status machine, permission list, settings shape and location list exist once.

---

## Notes for whoever runs this next

- **Stock is never guessed.** Orders reserve stock in the same batch that creates them; cancelling or refunding releases it; every manual change records a reason in `inventory_movements`.
- **Money is integers.** Prices live in poisha. Formatting happens at the edge of the UI.
- **Payments are verified by a person.** A screenshot or reference is not proof; staff see the proof, match it against the account, then verify. The order moves on only afterwards.
- **Nothing is hard-deleted if money touched it.** Products on past orders are archived. Used coupons are switched off. Users close their account instead of vanishing.
- **Every consequential action is in the audit log** with the actor, the target and a summary.
- **Maintenance mode is honest.** The storefront returns 503 with `Retry-After`; the console keeps working so the shop can be fixed.
- **Search engines are told the truth.** `robots.txt` allows the shop, closes the console, and points at the sitemap. A maintenance-mode storefront is not indexed.

## Documentation

- [`docs/OPERATIONS.md`](docs/OPERATIONS.md) — the runbook: routine tasks, incident playbooks, backups, migration and recovery.
- [`docs/DESIGN.md`](docs/DESIGN.md) — the visual system, the wording rules and why the interface looks the way it does.

## Licence

Private. Built for one shop.
