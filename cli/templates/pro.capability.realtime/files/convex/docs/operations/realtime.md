# Realtime on Convex

Convex queries are live: a client that subscribes to a query receives a new
result whenever data the query read changes, over the Convex client's
WebSocket. There is no separate realtime server, channel or Redis to run, so
the `realtime` capability on Convex is the platform's own mechanism plus the
rules below.

## How to use it

- React (Next.js, Vite): `useQuery(api.notes.queries.list, { paginationOpts })`
  re-renders when the result changes; `usePaginatedQuery` for long lists.
- Vue, Astro, Angular: `client.onUpdate(api.notes.queries.list, args, (result) => ...)`
  on the `convex/browser` client the frontend already creates.
- From a terminal, to see it work:
  `npx convex run --watch notes/queries:list '{"paginationOpts":{"numItems":10,"cursor":null}}'`
  prints a new result each time a note changes.

## Rules

1. **Queries are the freshness channel, not the source of truth.** A client
   that reconnects gets the current result of its subscriptions; never rely
   on having seen every intermediate change.
2. **Authorization is the query's.** A subscription runs the same query, as
   the same user, so a caller only ever receives what `requireUser` and the
   handler let them read. Never subscribe to an unfiltered table.
3. **Derived rows are written by the same mutation** as the change they
   describe (spec rule 1.1.1), so subscribers see both together.
4. **Keep subscribed queries small and indexed.** Every change to the rows a
   query read re-runs it: read through an index with `.take(n)` or
   `.paginate()` (ESLint refuses unbounded reads).

The capability spec proves a subscription receives a change: it watches
`notes/queries:list`, creates a note, and expects the update
(`cli/scripts/runtime/capabilities/platforms/convex/realtime.json` in Praxis).
