# Runbook

For the person who looks after the shop. Everything here is done from the console or a terminal against the live Cloudflare project — there is no server to SSH into.

## Routine

### A new working day

1. Dashboard, "Waiting on you": payments to verify, returns, reviews, messages, out-of-stock items.
2. **Payments**: open each proof, match the sender number and reference against the account shown for that method in **Payment methods** — bKash/Nagad/Rocket statement, bank account or crypto wallet — then verify or reject with a reason.
3. **Orders**: move confirmed orders through processing → ready to ship, then add courier details and the consignment number so the customer's tracking page has something real on it.
4. **Chats**: answer anything unread, then set the thread to Replied; close it when the question is settled. A customer reply reopens a pending thread.
5. **Inventory**: after a delivery arrives, adjust stock with the reason "new delivery". Every change is a movement row, not an overwrite.

### Taking on a new staff member

1. Ask them to register on the shop like a customer, and verify their email.
2. **Staff → Add staff**, enter their email and choose a role. They do not need a new password, and you never see theirs.
3. If a custom split of duties is needed, **Staff → New role** with exactly the permissions they need.

Removing access does not delete their customer account or their orders.

### Adding or changing a payment method

1. **Payment methods → New method**. Give it the name customers see, the type, the account or public wallet address, the network where relevant, and the instructions.
2. Choose what the customer must send: a transaction/reference ID, the sender number, a receipt image, or any combination. The API enforces the same list the form promises. A method that requires a receipt is offered to signed-in customers only, because a guest cannot upload a private file.
3. Order and activate it. Only active methods appear at checkout. Cash on delivery is a separate switch in **Settings → Payments**.
4. To retire a method that has already handled money, turn it off instead of deleting it — old orders keep their label. Deleting a method with no payments is allowed.
5. Never ask a buyer for a PIN, private key or seed phrase, and never paste one into an instruction field.

### Turning email verification on or off

1. **Settings → General → Require email verification**. It is on by default. The change applies immediately to new registrations and to sign-in.
2. While off: a new account is signed in straight away, and an old unconfirmed account is accepted on its next sign-in.
3. While on: a new account must enter the six-digit code. A password sign-in for an unconfirmed address returns a specific error with the address, and the interface moves to the code step where a fresh code can be resent. Hiding the form is not what enforces this; the API checks it.
4. Turn it on before a launch or after a spam wave. Turning it off is useful while Brevo is being set up, but it means unconfirmed addresses can order and review.

### Running the chat inbox

1. **Chats** shows unread counts. Filter to *Needs a reply*; the panel polls for new messages while it is open.
2. Reply in the thread. The status becomes *Replied* and the buyer sees a badge on their chat bubble.
3. Close the thread when finished. A closed thread cannot be replied to by either side until staff reopen it.
4. Guest threads are tied to a device token, not an email. Never ask for or paste that token anywhere; it is not needed for support.
5. Chat is near-real-time polling, not a websocket. If a message feels delayed, refresh the inbox; nothing is lost.

### Changing prices or running an offer

Per-product prices and sales are on the product's variant rows (sale price with an optional window). Shop-wide discounts are coupons, with a minimum order, a total and per-customer limit, and an optional restriction to categories or products. A coupon is checked again on the server at checkout, so a stale browser tab cannot sneak an expired code through.

### Publishing a policy change

**Pages** holds the long text. **Settings → Short policy notes** holds the one or two lines shown on product pages and at checkout. Change both when the rule itself changes; the long page is what a customer is pointed to in a dispute.

## Incidents

### Email is not arriving

1. **Health** shows Brevo state and **Settings → Email** shows the provider check.
2. Send a test email from the same tab.
3. Common causes, in order: `BREVO_API_KEY` missing in Cloudflare, sender address not verified in Brevo, daily sending limit reached, the recipient's provider rejecting the mail.
4. Registration and password recovery stop working without email — that is by design. Sign-in with an existing password keeps working, and the setup path never depends on email.
5. Every attempt is in the email log with the provider's error.

### A payment was verified by mistake

1. Open the order.
2. If the money was never received, record a refund of zero is not allowed — cancel the order instead, so stock is released and the reason is recorded.
3. If money was received but the amount was wrong, record a refund for the difference and add an internal note.
4. The audit log keeps the original verification, who made it and when.

### The shop shows an old name, logo or page title

Site Settings saves branding immediately; the shell embeds the saved name and logo, so a refresh should show it. If it does not, check the Site Settings page for the field itself (name, logo, favicon, default title) and save that section again. The default title is intentionally blank until someone types one: an empty title means "use the shop name", so renaming the shop also renames the browser tab. Settings are cached for five seconds per worker, which is the longest a stale name can survive a refresh.

The shop name cannot be saved blank, and the server refuses it with a message on the field. During first-run setup the same name can be typed once, so a fresh install never introduces itself as "Voltra". The built-in name remains only as the fallback for the very first render before the session answers.

### The announcement bar has disappeared or shows old words

1. It has one editor: **Banners → Announcement bar**. Site Settings shows its state read-only and links to that screen, so saving Site Settings cannot overwrite the bar with stale text.
2. A bar switched on with no text is refused, because it would publish an invisible line. Either write the text or switch it off.
3. The link takes a shop path such as `/shop` or a full `https://` address. A blank link sends the whole bar to the shop.
4. Display order `0` shows the bar above the header on every storefront page (never in the console); `1` or more shows it after that many homepage sections.

### The site is down or misbehaving

1. **Health**: D1, R2, Brevo, migrations and administrator in one screen. It works even when the rest of the console does not.
2. If D1 is a problem, nothing else will work. Check the database in the Cloudflare dashboard.
3. For planned work, turn on **Settings → Opening hours & mode → Maintenance mode**. The storefront answers 503 with `Retry-After: 600` and a real message; the console keeps working, so you can fix things and turn it back off.
4. Migrations listed as pending mean the code is newer than the database. Run `npx wrangler d1 migrations apply DB --remote` and reload.

### A migration needs to be undone

Migrations are append-only. Never edit an applied migration. Write a new one that reverses the change, test it locally with `npm run check:migrations`, then apply it. Restoring a backup is the last resort, not the first.

### The homepage hero looks wrong

1. **Banners → Homepage carousel** controls the large slides; **Homepage side banners** controls the two smaller cards; **Offers strip** sits above the offers products. **Category pages** and **Checkout** each show their first active banner. Only active banners inside their date window appear.
2. Upload a desktop and a mobile crop. The mobile view falls back to the desktop image if there is no mobile crop.
3. Use **Preview** before publishing, and the up/down buttons to reorder. The order is saved in the database.
4. A blank hero usually means no active slide. The storefront shows its built-in fallback instead of an empty box.

### A customer's account is compromised

1. **Customers** → open them → set the status to `suspended`. Their sessions are revoked immediately.
2. Ask them to reset the password through the normal flow, then set them back to `active`.
3. If they were staff, remove their role first — a suspended staff member cannot use the console, but the role should not stay attached to a compromised account.

## Data

### Backups

- D1: use Cloudflare's D1 export (`npx wrangler d1 export DB --remote --output backup.sql`) on a schedule you will actually keep — weekly plus before any risky change.
- R2: product photos, proofs and evidence. Cloudflare's R2 bucket is the copy of record; enable object versioning if you want protection against a mistaken delete from the console.
- Settings: **no** separate export. They live in the database and are covered by the D1 export.

### Restoring

1. Put the site in maintenance mode.
2. Restore into a fresh D1 database, point the Pages binding at it, apply any newer migrations, then take the site out of maintenance.
3. Restore the R2 objects under the same keys if images are missing.

### What is kept and what is removed

- Orders, payments, invoices, returns and audit entries are kept: they are money and warranty records.
- Deleting a product that appears on an order archives it instead, so history stays readable.
- Deleting a used coupon switches it off instead of erasing the discount history.
- Closing an account anonymises the person and keeps the orders; the audit trail records who closed it and why.

## Performance and cost

- The storefront is a single static bundle plus API calls; images are served from R2 through `/media`.
- Use WebP whenever possible. The uploader accepts JPG, PNG and WebP and normalises sizes.
- Keep the homepage section limits modest (8–12 items). Every section is one list query, not one query per card.
- On the Workers Free plan the password hash profile is deliberately lighter (4 MiB). Set `PASSWORD_HASH_PROFILE=standard` on a paid plan for the stronger 19 MiB profile.

## Escalation checklist

Before asking anyone for help, collect: the order number or product slug, the exact time (Asia/Dhaka), what you expected, what happened, and the relevant **Health** and **Audit log** rows. Almost every support question is answerable from those three screens.
