# Adding payments

The rules here hold for any provider. Stripe is the worked example, checked against [docs.stripe.com](https://docs.stripe.com) in December 2026. Before you write code, open the provider's current guide: event names and library calls change.

## Decide first

A person answers these; the agent does not guess.

- What is sold: one payment, a subscription, or both? Which prices and currencies?
- What exactly does a paying customer get, and when does it end?
- Who handles sales tax or VAT: you, the provider's tax feature, or a provider that acts as the seller (a merchant of record)? This can decide the choice of provider.
- What happens after a failed renewal, a cancellation, a refund and a dispute?

## The shape

```text
browser   → your server     "I want plan pro"
server    → provider        create a checkout with the server's own price
browser   → provider's page the customer pays there
provider  → your webhook    "checkout 123 is complete", signed
webhook   → your database   record the payment, grant access
app       → your database   may this user do this?
```

Two rules follow from it. The browser never says what something costs or that it was paid. The app never asks the payment provider whether to show a page; it asks its own database.

**Use the provider's hosted page first.** Card data then never reaches your server, and the provider maintains wallets, bank authentication and local payment methods. Move to an embedded form only for a reason you can name. ([Stripe's options compared](https://docs.stripe.com/payments/checkout))

## Where the code goes

| Backend | Checkout | Webhook |
| --- | --- | --- |
| Express, Django, Gin | `praxiflow add endpoint orders POST /orders/checkout` | `praxiflow add endpoint orders POST /orders/payment-webhook`, changed to receive the raw body |
| Supabase | `praxiflow add function create_checkout --auth user` | `praxiflow add function payment_webhook --auth webhook`, then replace the verifier |
| Convex | `praxiflow add function orders checkout --auth user --kind action` | A route in `convex/http.ts` that passes raw body and signature to an internal action |

The examples assume an `orders` module, which `praxiflow add resource orders --fields "…"` creates.

The webhook that Praxis generates for Supabase and Convex checks a shared secret in a header. Stripe signs the body instead, so the check has to be replaced:

- **Supabase:** export a `verifyStripe…` function from `_shared/auth.ts` and call it first. `doctor` accepts a verifier from that file. Edge Functions need the asynchronous verification shown in [Supabase's Stripe example](https://supabase.com/docs/guides/functions/examples/stripe-webhooks).
- **Convex:** mark the route `// @praxis:auth public Stripe signs the body; the internal action verifies it first`, keep the rate limit, and write to the database only through an internal mutation after the check.

Secrets: the API key and the webhook signing secret, both server-only, both in the config module and in `.env.example` by name. Use a key limited to the permissions you need. ([Stripe keys](https://docs.stripe.com/keys))

## Your tables

| Table | Holds | Unique |
| --- | --- | --- |
| Customer link | your user id, the provider's customer id | both |
| Order or subscription | user, product, status, amount, currency, period end, the provider's id | the provider's id |
| Events | the provider's event id, type, received or done | the event id |
| Entitlements | user, feature, valid until, which purchase gave it | user and feature and purchase |

Store money as an integer in the smallest unit, with its currency. Not every currency has two decimals.

## Create the checkout

```ts
const order = await orders.createPending({ userId: principal.id, plan: input.plan });

const session = await stripe.checkout.sessions.create(
  {
    mode: "payment", // "subscription" for a recurring price
    line_items: [{ price: PRICE_IDS[input.plan], quantity: 1 }],
    client_reference_id: order.id,
    success_url: `${appUrl}/orders/${order.id}?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${appUrl}/pricing`,
  },
  { idempotencyKey: `checkout-${order.id}-${order.attempt}` },
);
```

- The client sends a plan name from a fixed list. The server turns it into a price id. An amount in the request body is ignored.
- The idempotency key makes a retry return the first result instead of creating a second checkout. Build it from your own record, not from the clock, and change it only when the customer really starts again. Stripe forgets keys after about a day. ([Idempotent requests](https://docs.stripe.com/api/idempotent_requests))
- Require a session and limit how often one user can create a checkout. Open checkout endpoints are used to test stolen cards.
- Disable the button while the request runs, and still assume it was clicked twice.

## Receive the webhook

The signature covers the exact bytes that were sent. Any parser that runs first breaks it.

| Backend | Raw body |
| --- | --- |
| Express | A raw parser on that path, before the JSON parser (below) |
| Django | `request.body`, read before `request.data`; exempt the route from CSRF |
| Gin | `c.GetRawData()`, before any `ShouldBind…` |
| Next.js route handler, Supabase, Convex | `await request.text()` |

The generated Express app parses JSON for every route. In `src/app.ts`, add this line above `app.use(jsonBody(…))`:

```ts
app.use(`${API_PREFIX}/orders/payment-webhook`, express.raw({ type: "application/json", limit: config.http.bodyLimitBytes }));
```

Then, in the handler:

```ts
// request.body is a Buffer here. This throws when the signature is wrong: answer 400.
const event = stripe.parseEventNotification(request.body, request.headers["stripe-signature"], webhookSecret);

await events.recordIfNew({ id: event.id, type: event.type }); // unique id, status "received"
await jobs.enqueue("billing-event", { id: event.id });
response.json({ received: true });
```

`events` and `jobs` stand for this project's own data access and job queue. The job locks the event's row, stops if the row is already "done", and otherwise makes the change and marks it done in one transaction.

- This uses Stripe's *thin* events, which its documentation recommends for new work: the event names what changed, and you fetch the current object. The older *snapshot* events carry a copy of the object and are verified with `stripe.webhooks.constructEvent`. An endpoint receives one kind. ([Set up events](https://docs.stripe.com/events/set-up-events.md))
- Mark an event done only together with its effect. If you mark it first and then crash, the retry is skipped and the customer has paid for nothing.
- Answer within a few seconds and do slow work in the job. Without a queue, make the small database change and the "done" mark in one transaction in the handler, and nothing more.
- Any answer other than 2xx makes the provider send it again, for days in live mode. Use that for real failures. For event types you do not handle, answer 200.
- Events arrive twice and out of order. Fetch the current state from the provider and store that, rather than adding up events. ([Delivery behaviour](https://docs.stripe.com/webhooks))

## Which events

Subscribe only to those you handle. Thin event names begin with `v1.`; snapshot names do not.

| Event | Do |
| --- | --- |
| `checkout.session.completed` | Fetch the session. If `payment_status` is not `unpaid`, grant what was bought. Otherwise wait |
| `checkout.session.async_payment_succeeded`, `…_failed` | Grant, or tell the customer. Bank payments finish later |
| `invoice.paid` | Fetch the subscription. If it is active, extend access to the end of the period |
| `invoice.payment_failed` | Tell the customer and link to the page where they can change the card |
| `customer.subscription.updated`, `…deleted` | Copy status, plan and period end; remove access when it has ended |
| `refund.created`, `refund.failed` | Update the order; see below |
| `charge.dispute.created` | Tell a person. There is a deadline to answer |

**Grant once.** The same purchase can reach your code from the webhook, from a retry and from the success page at the same moment. Put it in one function that takes the provider's id, and let a unique constraint decide which call wins. ([Fulfilment](https://docs.stripe.com/checkout/fulfillment.md?ui=full-page), [subscription events](https://docs.stripe.com/billing/subscriptions/webhooks))

**The success page is not proof of payment.** Anyone can open it, and some who paid never do. It may call the same grant function with the session id, after checking that the session belongs to the signed-in user. If the payment is not confirmed yet, say so and check again; do not show an error.

## Entitlements

Ask "may this user export?", not "is this user on plan pro?". Plans get renamed, split and given away.

- Keep one function, such as `can(user, feature)`, that reads your entitlements table. Call it on the server for every paid action.
- Map plans to features in one place.
- Decide what a late payment means. A few days of access after a failed renewal is common. Write the number down.
- Stripe can keep this mapping for subscriptions and send an event when it changes. Still store the result. ([Stripe entitlements](https://docs.stripe.com/billing/entitlements))

## Cancelling and refunding

They are two separate actions.

- **Cancel** stops future charges. Usually let access run to the end of the paid period (`cancel_at_period_end` at Stripe), show that date, and offer to undo it until then. Ending at once does not return money by itself. ([Cancelling](https://docs.stripe.com/billing/subscriptions/cancel))
- **Refund** returns money. It does not end a subscription. Decide whether access ends too. Refunds can be partial, there can be several for one payment, and they can fail later. ([Refunds](https://docs.stripe.com/refunds))
- Start refunds on the server, for a role you check, with an idempotency key and a record of who did it. Change your own status when the event arrives, not when you send the request.
- Make cancelling as easy to find as buying. The provider's [customer portal](https://docs.stripe.com/customer-management) covers cards, invoices and cancelling with little code. Create the portal link on the server for the signed-in user's own customer id.
- Deleting an account must also cancel its subscription.

## Test

Use the provider's test environment and test cards, never a real card. Stripe's CLI sends events to a local server and prints a signing secret of its own, different from the one in the dashboard. ([Testing](https://docs.stripe.com/testing), [local events](https://docs.stripe.com/webhooks#local-listener))

- [ ] A successful payment grants access once, also when the success page is never opened
- [ ] A declined card and an abandoned bank authentication leave a clear page and no access
- [ ] The same event sent twice changes nothing the second time
- [ ] Events in the wrong order end in the right state
- [ ] A wrong signature gets 400 and changes nothing
- [ ] A changed price or another user's order id in the request has no effect
- [ ] Renewal, failed renewal, plan change and cancellation, with simulated time ([test clocks](https://docs.stripe.com/billing/testing))
- [ ] A full and a partial refund

## Go live

- [ ] The account is verified, and products and prices exist in live mode with their live ids in the config
- [ ] A new live key with limited permissions is in the production secret store, and no test key is
- [ ] A live webhook endpoint exists with its own signing secret and only the events above
- [ ] Production refuses to start with test keys, and development with live ones
- [ ] An alert fires on webhook failures and on payments with no matching order
- [ ] A daily job compares recent payments at the provider with your orders and reports differences
- [ ] Prices, tax, renewal terms, cancellation and refund rules are shown before the customer pays
- [ ] Someone follows the first real purchase through to the database. Do not test live mode with your own card; Stripe's terms forbid it

Then work through [Stripe's own list](https://docs.stripe.com/get-started/checklist/go-live). An agent should prepare all of this and leave the live keys and the final switch to a person.
