# Design and voice

## The idea

A phone shop is a place where people spend real money on something they will hold all day. The interface should feel like a well-kept shop counter: bright, orderly, and specific. Not a marketplace, not a landing page — a shelf you can trust.

## Visual system

- **Palette.** Ink `#0d1014`, paper `#f7f7f4`, brand `#1f3cff`, accent `#c9f24d`. The brand carries actions and links; the accent is a highlighter used sparingly (badges, a single sale mark). Everything else is neutral.
- **Type.** Sora for display, Manrope for body, JetBrains Mono for SKUs, order numbers and money in tables. Numbers are tabular so columns line up.
- **Shape.** One radius token (`--radius`, 14px by default) with a couple of derived steps. Cards are white on paper, separated by a hairline (`--line`), not by shadows. Shadows appear only for things that float: modals, menus, the notification panel.
- **Layout.** A wide page gutters to a `wrap` container. Product grids are 2 / 3 / 4 columns depending on width. Tables scroll horizontally instead of squeezing columns to unreadable widths.
- **Motion.** Small and functional: a `rise` on cards, a hover underline on links, a spinner where a button is working. Nothing bounces.
- **Density.** The storefront breathes; the console is denser, because staff scan tables rather than browse. Both use the same tokens.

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

## Accessibility

- Every form control has a label, every icon-only button has an `aria-label`, and colour is never the only signal.
- Contrast is checked against the paper background for both body and muted text.
- Dialogs close on Escape and on backdrop click; the mobile menu traps attention with a scrim.
- Tables have a real `<thead>`; money and quantities use tabular figures so scanning does not flicker.
- The service worker never serves stale prices or stock; offline shows one honest page and keeps the cart.
