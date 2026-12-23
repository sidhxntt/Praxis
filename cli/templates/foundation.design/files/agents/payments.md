<!-- construct-placeholder: temporary content, replace before release -->

# Take Payments in an Afternoon

How to set up Stripe payments on your own site so a checkout charges once, delivers every time, and comes with a list that proves it.

Charging is the easy part. What bites is the order that got paid and never delivered. This is the setup to use today.

You need: a site that deploys (Next.js on Vercel), a Stripe account in a sandbox, Claude Code, and the Stripe CLI.

## The flow in one picture

1. Buy button on your site (for example "buy · €29").
2. Your server creates the Checkout Session.
3. Stripe Checkout: they pay there.
4. Stripe sends `checkout.session.completed` to your webhook.
5. Your webhook verifies the signature, answers 2xx fast, and calls `fulfil()`, which runs once even if called twice.
6. The success page might never load.

The success page is for the human. The webhook is for the money.

## 01 Start with the smallest thing that takes money

Two ways to get paid today. Both land on the same Stripe-hosted page. The difference is who decides what happens after.

| | Payment link (zero code) | Checkout Session (one route + one webhook) |
| --- | --- | --- |
| What it is | You make it in the dashboard and paste a link, a QR code or a buy button. | Your server creates the session, then sends the buyer to `session.url`. |
| Use it when | You sell one thing to anyone with the link. Nobody needs access switched on in an app. You want money this hour, not this week. | A logged-in user must get access in your app. The price depends on what they picked. You need to know who paid: `client_reference_id`. |
| Good to know | Does subscriptions too. Runs on Checkout, so the webhook in section 02 works the same. | The price comes from your server, never the browser. This is what the prompt in section 05 builds. |

The mistake: building a custom card form on day one. You don't need it. The hosted page already handles cards, 3D Secure and 40+ payment methods. Ship that. Change it later if the numbers say so.

### Products and prices, the four rules

1. A product is a row on your pricing page. Starter and Pro are two products.
2. Monthly and yearly are two prices on one product. Same for currencies.
3. Amounts are in the smallest unit. `unit_amount: 1500` is 15 USD.
4. You never edit a price. Make a new one, archive the old. Old orders keep their record.

Example:

| Product | Price |
| --- | --- |
| pro | `price_<id>` €12 / month |
| pro | `price_<id>` €120 / year |
| starter | `price_<id>` €5 / month |

Products are what you sell. Prices are how much and how often.

Do this now: make your products in the sandbox, and put each price ID in an env var (`STRIPE_PRICE_ID`), not in code. Live mode gives you new IDs later, and you'll only change env vars.

## 02 The order of events

People close tabs. Wifi dies on a train. The redirect never lands. Stripe's docs say it plainly: "you can't rely on triggering fulfillment only from your checkout landing page, because it's not guaranteed customers visit that page." So the webhook delivers, and the success page just shows it.

| Step | Between | What happens |
| --- | --- | --- |
| 1 | Browser → your server | `POST /api/checkout` (they click buy) |
| 2 | Your server → Stripe | `checkout.sessions.create` |
| 3 | Your server → browser | 303 redirect to `session.url` |
| 4 | Browser → Stripe | They pay there |
| 5 | Stripe → your server | `checkout.session.completed` |
| 6 | Your server | Verify signature → `fulfil(id)` → 200 |
| 7 | Browser → your server | `/thanks?session_id={CHECKOUT_SESSION_ID}` (if it loads). The page calls `fulfil(id)` again: already done → show what they bought. |

```ts
// app/api/stripe/webhook/route.ts
export async function POST(req: Request) {
  const body = await req.text() // the raw body. never req.json()
  const sig = req.headers.get("stripe-signature")!
  let event
  try {
    event = stripe.webhooks.constructEvent(body, sig, process.env.STRIPE_WEBHOOK_SECRET!)
  } catch {
    return new Response("bad signature", { status: 400 })
  }

  if (event.type === "checkout.session.completed" ||
      event.type === "checkout.session.async_payment_succeeded") {
    await fulfil(event.data.object.id) // safe to run twice
  }
  return new Response("ok")
}
```

With a webhook endpoint and a `success_url` set, Checkout waits up to 10 seconds for your webhook to answer before it redirects the buyer (with the CLI it redirects at once). So answer fast: send the email and build the PDF after the 200, or in a queue.

Keep one `fulfil()`, called from both places. It's the only thing that hands out what they paid for.

## 03 Break it before a customer does

The sandbox is a full copy of Stripe where no money moves. Keys start with `pk_test_` and `sk_test_`. Test it like it's live: same flow, same webhook, fake cards.

```sh
# once
stripe login

# forward events to your dev server
stripe listen --forward-to \
  localhost:3000/api/stripe/webhook
# it prints whsec_<redacted> → put it in .env.local as
# STRIPE_WEBHOOK_SECRET (its own secret)

# fire one without clicking through
stripe trigger checkout.session.completed
```

Test cards (any future date such as 12/34, any CVC):

| Card | Result |
| --- | --- |
| 4242 4242 4242 4242 | Pays, no questions |
| 4000 0025 0000 3155 | Asks for 3D Secure first |
| 4000 0000 0000 9995 | Declined, insufficient funds |
| 4000 0000 0000 0002 | Declined, generic |

Never test with a real card in live mode. Stripe's terms prohibit it.

### 7 ways orders get lost or charged twice

| # | What happens | The fix |
| --- | --- | --- |
| 1 | Fulfilment lives on the success page | Paid, tab closed, nothing sent. Fulfil from the webhook, show it on the page. |
| 2 | The same event arrives twice | Stripe says it can happen. Save each `event.id` you've handled and skip repeats. |
| 3 | Webhook and success page race | `fulfil()` can run twice at the same moment. A unique constraint on the session ID means the second one does nothing. |
| 4 | The framework parses the body | Every signature check fails, every event bounces. Read the raw text. |
| 5 | Bank debits "complete" unpaid | Check `payment_status`. Deliver on `async_payment_succeeded`. |
| 6 | A retried POST makes a second object | Send an `Idempotency-Key` (a V4 UUID) on writes you might retry. |
| 7 | The webhook URL redirects | A 3xx counts as a failure. Register the final URL, www or not. |

Both the webhook retry and the success page check "seen it?" against `unique(id)`, so you get exactly one order.

Stripe keeps retrying a failed webhook for up to 3 days in live mode. In a sandbox it's three tries over a few hours.

## 04 After the first sale

Subscriptions are the same flow with `mode: "subscription"`. The difference is that it keeps going every month, so access follows the invoices, not the first payment.

| When | Event | What you do |
| --- | --- | --- |
| Day 1 | `checkout.session.completed` | Access on. Save the customer ID. |
| Every period | `invoice.paid` | Keep access on. |
| Card fails | `invoice.payment_failed` | Email them a portal link. |
| It ends | `customer.subscription.deleted` | Access off. |

Stripe's minimum list is the first three. Add the fourth so cancelled people actually lose access.

### The customer portal

A Stripe page where they update their card, cancel, and download invoices. You build none of it.

1. Switch it on in the dashboard. At least: let them update payment methods.
2. One route, on click. Unused sessions expire after 5 minutes, so don't pre-make them.

```ts
// app/api/billing/route.ts
const portal = await stripe.billingPortal.sessions.create({
  customer: user.stripeCustomerId,
  return_url: `${origin}/account`,
})
return Response.redirect(portal.url, 303)
```

### Refunds, receipts, tax

- Refunds: Payments → ⋯ → Refund payment. Partial is fine. Stripe's fee on the original charge isn't returned. It goes back to the original card only, and shows up in about 5 to 10 business days.
- Receipts: Settings → Business → Customer emails → turn on successful payments and refunds. Sandbox payments don't email, so don't panic when nothing arrives.
- Tax: `automatic_tax: { enabled: true }` on the session, after you set up Stripe Tax. It only charges tax where you're registered. Where to register is your accountant's call, not Claude's.

```sh
# test the whole month without waiting a month
stripe trigger invoice.paid
stripe trigger invoice.payment_failed
stripe trigger customer.subscription.deleted
```

These fire with a made-up customer, so they prove your handler doesn't crash. For the real test, subscribe with 4242 4242 4242 4242, cancel in the portal, and check the access goes off.

## 05 The prompt

Fill the [brackets], paste it, and don't touch the "it's done when" list. That list is the whole point. The order is: role → achieve → feel → vision → don't → how → goal → review.

```text
You are a senior payments engineer who has shipped stripe on [Next.js + Vercel + Supabase] many times and is paranoid about lost orders.

What I want to achieve: people can buy [product] for [price, one-time or per month] from [page], and the moment stripe says they paid, they get [access / the file / an email]. Sandbox first, live later.

How it should feel: for the buyer, one click to a stripe page they trust, then straight into what they bought. No "we'll email you soon". For me, boring. I never wonder if someone paid and got nothing.

The vision:
1. a buy button calls a server route that creates a checkout session (mode [payment / subscription], price from env, client_reference_id = the user's id, success_url with ?session_id={CHECKOUT_SESSION_ID})
2. a webhook route reads the raw body, verifies the stripe-signature header, answers 2xx fast
3. on checkout.session.completed and checkout.session.async_payment_succeeded it calls one fulfil(sessionId)
4. the success page calls the same fulfil(sessionId), then shows what they got
5. [subscriptions: invoice.paid keeps access, customer.subscription.deleted removes it, a "manage billing" button opens the customer portal]

What I don't want: fulfilment only on the success page. Keys or price ids in code. Trusting a webhook without the signature. Fulfilling a session twice. New packages beyond the official stripe one. Changes to [what to leave alone].

How: fulfil() retrieves the session with line_items expanded, skips it if payment_status is unpaid, and writes to [orders table] with a unique constraint on the session id. Store handled event ids. Env: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_PRICE_ID. Tell me exactly what to set in vercel and in the stripe dashboard.

The goal. It's done when:
- with stripe listen forwarding to the webhook, paying with 4242 4242 4242 4242 creates exactly one order and [access]
- sending the same event again changes nothing (still one order)
- a request with a wrong signature gets a 400
- closing the tab on the stripe page after paying still fulfils
- 4000 0000 0000 9995 fulfils nothing
- the build passes

Review: before you say done, go through it as the buyer, then read the diff as the engineer (keys in code, parsed body, double fulfilment), then tick the list with proof for each line: the command, the output, the row count. If you couldn't test something, say so. Then have a fresh subagent review the diff against this prompt.
```

## Before you flip to live

Switching is mostly swapping keys. Mostly. This is the rest.

| | Sandbox | Live |
| --- | --- | --- |
| Secret key | `sk_test_<redacted>` / `rk_test_<redacted>` | `sk_live_<redacted>` / `rk_live_<redacted>` |
| Price | `price_<id>` (sandbox) | `price_<id>` (new ID) |
| Webhook secret | `whsec_<redacted>` (CLI) | `whsec_<redacted>` (live endpoint) |

Three env vars change. The code doesn't. If it has to, something's hardcoded.

- [ ] Live keys in production only: `pk_live_` plus `sk_live_`, or a restricted `rk_live_`, which Stripe now recommends. Sandbox keys stay in preview and dev.
- [ ] Products copied to live (the "copy to live mode" button), and the new live price IDs in your env.
- [ ] A live webhook endpoint on the final URL, with the same events as in the sandbox.
- [ ] Its own `whsec_` in `STRIPE_WEBHOOK_SECRET`. Every endpoint, and test vs live, has a different one.
- [ ] Receipts on, and the customer portal set up in live if you sell subscriptions.
- [ ] No keys in the repo. Rotate any key that ever sat in a commit, a chat or a screenshot.
- [ ] Someone else buys in the sandbox before you switch. Stripe suggests someone who isn't a developer.
- [ ] After the first live order, open the webhook's event deliveries in the dashboard. It should say delivered.

## What to bring with you

- The webhook is the receipt that counts. The success page is a thank-you note.
- One `fulfil()`, safe to run twice, called from both places.
- Verify the signature on the raw body, then answer fast.

One tiny experiment: install the Stripe CLI, run `stripe listen` against your dev server and pay once with 4242 4242 4242 4242. Then close the tab before the success page loads, on purpose. If you still get one order, you're past the part that loses money.

Charge on Stripe. Trust the webhook. Fulfil once.

Sources (docs.stripe.com): /payment-links, /products-prices/how-products-and-prices-work, /checkout/fulfillment, /webhooks, /testing, /keys, /api/idempotent_requests, /cli/trigger, /billing/subscriptions/build-subscriptions, /customer-management, /refunds, /receipts, /tax/checkout, /get-started/checklist/go-live.
