# Design and voice

## The idea

A phone shop is a place where people spend real money on something they will hold all day. The interface should feel like a well-kept shop counter: bright, orderly, and specific. Not a marketplace, not a landing page — a shelf you can trust.

## Visual system

- **Palette.** Ink `#0d1014`, paper `#f7f7f4`, brand `#1f3cff`, accent `#c9f24d`. The brand carries actions and links; the accent is a highlighter used sparingly (badges, a single sale mark). Everything else is neutral.
- **Type.** Sora for display, Manrope for body, JetBrains Mono for SKUs, order numbers and money in tables. Numbers are tabular so columns line up.
- **Shape.** One radius token (`--radius`, 14px by default) with a couple of derived steps. Cards are white on paper, separated by a hairline (`--line`), not by shadows. Shadows appear only for things that float: modals, menus, the notification panel.
- **Layout.** A wide page gutters to a `wrap` container. Product grids are 2 / 3 / 4 columns depending on width. Tables scroll horizontally instead of squeezing columns to unreadable widths.
- **Motion.** Small and functional: a `rise` on cards, a hover underline on links, a spinner where a button is working. Nothing bounces.
- **Density.** The storefront breathes; the console is denser, because staff scan tables rather than browse. Both use the same tokens and the same compact control scale: inputs, selects, textareas and buttons share one height, padding and font step, so a form never looks like a collection of unrelated parts. On phones those controls grow back to a 44px touch target and inputs use a 16px font, which stops iOS from zooming a field on focus.
- **The hero is a composition, not a picture.** One large carousel sits beside two stacked side cards on desktop and stacks cleanly below it on a phone. The carousel moves with the arrow keys or the visible arrows, shows dots and pauses on hover or focus. When there are no live banners the layout keeps its shape with quiet, text-only fallback cards rather than an empty hole.
- **Chat is a corner, not a page.** A floating bubble opens a panel that covers the phone screen and docks to the bottom-right on desktop. Messages use two bubble shapes, timestamps and a day divider; a closed thread says so instead of silently failing.

## Wording

- Plain English, short sentences, no exclamation marks, no "Oops!" and no exclamation-led support copy.
- Say what is true: "This device has a replaced screen" beats "Grade A". "Paid after the courier calls" beats "Cash on delivery available".
- Empty states explain what will appear and how to make it appear.
- Errors say what happened and what to do next. They never blame the customer.
- Buttons are verbs: Save address, Mark received, Send the reply.
- Money is written the way the shop talks: `৳12,499`, with an en dash for ranges.
- Dates are local and human (`12 Mar 2026`), never `2026-03-12T00:00:00Z`.

## Honesty as a feature

- A used device cannot be published without a condition grade and, for phones, laptops and gadgets, battery health.
- The used-device panel shows battery health, repair history, what is in the box and condition notes before the price is repeated.
- Reviews only come from delivered orders, and nothing appears until a person has read it.
- Payment proofs are private; they are visible only to staff who handle orders.
- A maintenance-mode storefront says so and gives a time to come back, and search engines are told to stay away rather than indexing an error page.

## Branding and theme

- **Branding arrives with the HTML.** The server writes the shop's public name, logo, colours and resolved page title into a JSON block (`#voltra-brand`) inside the shell, and sets the favicon, apple icon and application-name from the same settings. React reads that block synchronously, so the first paint already shows the administrator's branding. The built-in name and mark are fallbacks, not a stage the page passes through.
- **Titles follow the name.** A title typed in Site Settings wins. An untouched shipped title or suffix is treated as "use the shop name", so renaming the shop renames every tab and share card. Saving Site Settings refreshes the session immediately, so the console header and tab update without a reload.
- **Three themes, one token set.** `theme.js` (a static file, because the CSP forbids inline scripts) applies a saved `light`, `dark` or `system` choice before the stylesheets paint. The React provider keeps the choice in step with `prefers-color-scheme` and other tabs, and updates the browser theme colour. Brand colour and radius stay the shop's; neutrals come from the theme. Surfaces use `--card`, `--soft` and `--canvas` rather than literal white, and inverse surfaces (console sidebar, dark footer, ink buttons) use `--inverse-bg`/`--inverse-fg` so they stay legible in either theme.
- **Printing is light.** Print styles force light tokens and hide the console frame, so a packing slip is ink on paper in any theme.

## Accessibility

- Every form control has a label, every icon-only button has an `aria-label`, and colour is never the only signal.
- Contrast is checked against the paper background for both body and muted text.
- Dialogs close on Escape and on backdrop click; the mobile menu traps attention with a scrim.
- Tables have a real `<thead>`; money and quantities use tabular figures so scanning does not flicker.
- The service worker never serves stale prices or stock; offline shows one honest page and keeps the cart.
