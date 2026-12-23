import assert from "node:assert/strict";
import test from "node:test";
import { api, signUp, until } from "../../_lib/client.mjs";

const WINDOW_SECONDS = Number(process.env.EVAL_REMINDER_WINDOW_SECONDS ?? 4);

const later = (seconds) => new Date(Date.now() + seconds * 1000).toISOString();

const book = async (token, values = {}) => {
  const created = await api("/api/v1/bookings", { method: "POST", token, body: { resource: "court-1", startsAt: later(3600), ...values } });
  return created;
};

test("a booking is created, listed and read back", async () => {
  const { token } = await signUp("book");
  const created = await book(token, { resource: "room-7" });
  assert.equal(created.status, 201, created.text);
  assert.equal(created.body.resource, "room-7");
  assert.equal(created.body.status, "confirmed");
  assert.equal(created.body.reminderSentAt, null);
  assert.match(created.body.id, /\S/);

  const read = await api(`/api/v1/bookings/${created.body.id}`, { token });
  assert.equal(read.status, 200, read.text);
  assert.equal(read.body.id, created.body.id);

  const list = await api("/api/v1/bookings", { token });
  assert.equal(list.status, 200, list.text);
  assert.ok(list.body.items.some((booking) => booking.id === created.body.id), "the booking is in the caller's list");
});

test("bookings are private to their owner", async () => {
  const owner = await signUp("book-owner");
  const stranger = await signUp("book-stranger");
  const created = await book(owner.token);
  assert.equal(created.status, 201, created.text);

  const theirs = await api(`/api/v1/bookings/${created.body.id}`, { token: stranger.token });
  assert.equal(theirs.status, 404, theirs.text);
  const unknown = await api("/api/v1/bookings/00000000-0000-4000-8000-000000000000", { token: owner.token });
  assert.equal(unknown.status, 404, unknown.text);

  const list = await api("/api/v1/bookings", { token: stranger.token });
  assert.equal(list.status, 200, list.text);
  assert.equal(list.body.items.length, 0, "a stranger sees none of them");
});

test("an impossible booking is refused", async () => {
  const { token } = await signUp("book-invalid");
  const bodies = [
    { resource: "", startsAt: later(3600) },
    { resource: "x".repeat(81), startsAt: later(3600) },
    { resource: 7, startsAt: later(3600) },
    { resource: "court-1", startsAt: "yesterday" },
    { resource: "court-1", startsAt: later(-3600) },
    { resource: "court-1" },
    {},
  ];
  for (const body of bodies) {
    const refused = await api("/api/v1/bookings", { method: "POST", token, body });
    assert.equal(refused.status, 422, `${JSON.stringify(body).slice(0, 60)}: ${refused.status} ${refused.text.slice(0, 160)}`);
  }
  const list = await api("/api/v1/bookings", { token });
  assert.equal(list.body.items.length, 0, "nothing was created");
});

test("cancelling works once", async () => {
  const { token } = await signUp("book-cancel");
  const created = await book(token);
  assert.equal(created.status, 201, created.text);

  const cancelled = await api(`/api/v1/bookings/${created.body.id}/cancel`, { method: "POST", token });
  assert.equal(cancelled.status, 200, cancelled.text);
  assert.equal(cancelled.body.status, "cancelled");

  const again = await api(`/api/v1/bookings/${created.body.id}/cancel`, { method: "POST", token });
  assert.equal(again.status, 409, `cancelling twice: ${again.status} ${again.text.slice(0, 160)}`);

  const read = await api(`/api/v1/bookings/${created.body.id}`, { token });
  assert.equal(read.body.status, "cancelled");
});

test("the reminder job marks a booking that starts soon, and skips a cancelled one", async () => {
  const { token } = await signUp("book-reminder");
  const soon = await book(token, { startsAt: later(WINDOW_SECONDS - 1) });
  assert.equal(soon.status, 201, soon.text);
  const far = await book(token, { startsAt: later(86_400) });
  assert.equal(far.status, 201, far.text);
  const cancelledSoon = await book(token, { startsAt: later(WINDOW_SECONDS - 1) });
  assert.equal(cancelledSoon.status, 201, cancelledSoon.text);
  const cancelled = await api(`/api/v1/bookings/${cancelledSoon.body.id}/cancel`, { method: "POST", token });
  assert.equal(cancelled.status, 200, cancelled.text);

  const reminded = await until(async () => {
    const read = await api(`/api/v1/bookings/${soon.body.id}`, { token });
    return read.body?.reminderSentAt ? read.body : null;
  }, { timeoutMs: 15_000, what: "the reminder being recorded" });
  assert.match(reminded.reminderSentAt, /^\d{4}-\d{2}-\d{2}T/);

  const untouched = await api(`/api/v1/bookings/${far.body.id}`, { token });
  assert.equal(untouched.body.reminderSentAt, null, "a booking far in the future gets no reminder");
  const skipped = await api(`/api/v1/bookings/${cancelledSoon.body.id}`, { token });
  assert.equal(skipped.body.reminderSentAt, null, "a cancelled booking gets no reminder");
});
