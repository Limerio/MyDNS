# Rust backend architecture

The backend is `apps/backend-rs`, the React app `apps/frontend`. `packages/shared` holds the TypeScript types of the HTTP API and WebSocket messages.

This backend replaced an earlier one written in Node, since removed. The comparisons with Node below explain what changes for an installation that comes from it.

| Area                                         | Ticket |
| -------------------------------------------- | ------ |
| Storage operations, migrations, default data | RDNS-2 |
| DNS engine                                   | RDNS-3 |
| Blocklists and rules                         | RDNS-4 |
| Workers and live events                      | RDNS-5 |
| REST API, auth, WebSocket, static files      | RDNS-6 |
| Pi packaging and benchmarks                  | RDNS-7 |
| Validation on the Pi                         | RDNS-8 |

## Modules

```text
            UDP/TCP 53                         HTTP 3000
                |                                  |
              dns ----> filter                    api
                |         ^                      /   \
 bounded channel|         | swap new index      /     \
                v         |                    v       v
              workers ----+-----------------> db    live events
```

| Module       | Owns                                                                        | Must not                                           |
| ------------ | --------------------------------------------------------------------------- | -------------------------------------------------- |
| `config`     | Every environment variable except `RUST_LOG`, parsed once into typed values | Be bypassed by reading the environment elsewhere   |
| `db`         | The `Storage` trait and its three backends                                  | Leak driver types to other modules                 |
| `dns`        | Listeners, wire format, cache, upstreams, rate limiting                     | Call `db`, or wait for anything except an upstream |
| `filter`     | Blocklist parsing, domain index, rules                                      | Lock or do I/O during a lookup                     |
| `blocklists` | Downloads, copies on disk, sync schedule                                    | Replace the index before the new one is complete   |
| `workers`    | Log writer, retention, devices, rollups                                     | Use an unbounded queue                             |
| `api`        | HTTP and WebSocket                                                          | Contain SQL or DNS logic                           |

## Storage

`DB_BACKEND` selects one implementation of `db::Storage` at startup. The rest of the code holds an `Arc<dyn Storage>`. Dynamic dispatch costs nanoseconds against a database round trip, and it avoids a type parameter on every module.

| Backend            | Driver                     | Connection                    | Meant for                        |
| ------------------ | -------------------------- | ----------------------------- | -------------------------------- |
| `sqlite` (default) | `sqlx`, SQLite compiled in | `DATA_DIR/mydns.db`, WAL mode | A Pi 3B with nothing else to run |
| `postgres`         | `sqlx`                     | `DATABASE_URL`                | An existing PostgreSQL server    |
| `mongodb`          | `mongodb`                  | `MONGODB_URI`                 | Existing MyDNS data              |

Startup fails if the database does not answer. `connect` also applies the schema: SQL migrations from `apps/backend-rs/migrations` for SQLite and PostgreSQL, indexes for MongoDB. `db::seed` then adds the default settings, the default blocklists and the admin account when they are missing.

- Methods take and return the types in `model`, never rows or documents. `StorageError` hides the driver error for the same reason.
- SQLite and PostgreSQL share one implementation, the macro in `db/sql.rs`. Only the regular expression operator and the `MIN`/`MAX` functions differ.
- Writes on the query path are batched. Inserting one row per query would wear out an SD card.
- SQLite spills large sorts to a temporary file in `DATA_DIR`. In memory, grouping a busy log by domain took over 700 MB.
- SQL tables store times as milliseconds since 1970. MongoDB keeps the document shape and indexes of the Node backend, so both can read the same database.
- `prune_query_logs` applies the log retention. On MongoDB it also keeps the TTL index of the Node backend in step, otherwise an old index would keep deleting logs after the retention is raised.
- The domain filter is a case-insensitive regular expression on every backend, as in the Node backend.

`tests/storage.rs` runs the same contract tests on the three backends. `pnpm rust:test` covers SQLite, `pnpm rust:test:db` starts PostgreSQL and MongoDB in Docker and covers all three.

MongoDB 4.4.18 is the last release that runs on the Pi 3B's ARMv8.0 cores, so the driver must keep supporting MongoDB 4.4. PostgreSQL and MongoDB memory is not part of the budget below. On a Pi 3B, run them on another machine.

## DNS engine

`Engine::answer` is synchronous. It handles blocked, cached and refused queries inside the receive loop, without a task switch. Only a query that needs an upstream becomes a task.

- `dns/wire.rs` reads and writes packets directly. `hickory-proto` is a test dependency: it checks our packets with an independent implementation.
- On Linux there is one UDP socket per core, sharing the port with `SO_REUSEPORT`.
- Each upstream has 4 connected UDP sockets, opened on first use. Every forwarded query gets a random ID, and an answer counts only if its ID and question match. A socket whose query failed is replaced, so a change of network address does not leave a dead socket behind.
- The cache is an LRU split into 16 shards. The rate limiter keeps at most 4,096 clients. At most 4,096 queries wait for an upstream, and 256 TCP connections are open.

It differs from the Node backend where that one gives wrong answers:

| Case                                     | Node                                       | Rust                                                                                                       |
| ---------------------------------------- | ------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| Transaction ID of a cached answer        | The ID of the first query                  | The ID of the current query                                                                                |
| Types other than A, AAAA, CNAME, MX, TXT | Cached and logged as A                     | Kept apart, logged with their number                                                                       |
| TTL of a cached answer                   | Never decreases                            | Decreases with time                                                                                        |
| Cache duration                           | At most 300 s, `cacheMaxTtl` has no effect | Lowest answer TTL, or SOA minimum when there is no answer, clamped between `cacheMinTtl` and `cacheMaxTtl` |
| `SERVFAIL`, `REFUSED`, truncated answers | Cached up to 300 s                         | Not cached                                                                                                 |
| Truncated upstream answer                | Passed on                                  | Asked again over TCP                                                                                       |
| Malformed query                          | No answer                                  | `REFUSED`                                                                                                  |
| Domains in logs                          | Case of the query                          | Lower case                                                                                                 |

An upstream is an IP address, with an optional port: `1.1.1.1`, `1.1.1.1:5353` or `[2606:4700:4700::1111]:53`. Host names are ignored with a warning. If every upstream fails the answer is `REFUSED`, as in the Node backend.

Upstreams are asked in order. One that has not answered after 300 ms keeps its chance, but the next one is asked too and the first answer wins, so a lost packet costs 300 ms and not the full timeout of 3 seconds. A single upstream is asked a second time instead. An upstream that fails, or that a later one beats, 3 times in a row is asked last, so a dead or slow one does not delay every query. Every 30 seconds one query tries it first again, and an answer restores its place.

## Filtering

The domain index is one byte array holding every distinct domain once, plus an open-addressing table of offsets into it. A lookup hashes the queried name from its end and probes the table at each label, so its cost depends on the length of the name and not on the size of the lists. The Node backend compares each query with every wildcard entry, 217,600 of them in OISD Big.

Each source has a normalized copy in `DATA_DIR/blocklists/<id>.txt`, written while the list downloads. The index is built from these copies in a blocking task, then swapped in. This changes a few behaviours:

| Case                       | Node                          | Rust                                                                                                                        |
| -------------------------- | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Start                      | Waits for every download      | Uses the copies on disk, then downloads what is due                                                                         |
| Failed download            | The source stops blocking     | The previous copy stays in use                                                                                              |
| Source disabled or deleted | Applies at the next sync      | Applies at once                                                                                                             |
| Schedule                   | Every enabled source at 04:00 | `daily` and `weekly` sources at 04:00 local time, `manual` ones on request. New or failed ones are retried every 10 minutes |
| Sync of one source         | Syncs all of them             | Syncs that one                                                                                                              |

Rules are ordered by `priority`, highest first. At equal priority `allow` wins over `deny`. The UI always sends priority 0, so its rules behave as before. The Node backend stores the priority and ignores it. A regular expression that `regex` cannot compile, such as one with a lookahead, is skipped with a warning.

## Query log and statistics

`Recorder` empties the event queue. It counts devices, publishes live events and groups log rows, then writes from a separate task: every 2 seconds, or as soon as 500 rows wait. While a write runs, up to 4,096 rows accumulate. Beyond that new rows are dropped and a warning gives the number. A failed write is tried again, and shutdown writes everything that is queued.

`Maintenance` rolls up the current and the previous hour into `stats_hourly` every 5 minutes, and deletes expired logs every hour. The Node backend only rolls up the current hour, so it loses up to 5 minutes at the end of each one.

The 24 h overview, the timeline and the top lists still read the logs, which keeps them exact. The index on `(time, action, client_ip)` covers the overview and the timeline. The timeline counts one index range per hour: grouping by hour sorted every row and was 8 times slower on 3.5 million rows.

`LiveBus` sends at most 100 queries per second to WebSocket clients, like the Node backend. It does no work when nobody is connected.

## HTTP API

`api` serves the REST API, `/ws/live` and the React app from `FRONTEND_DIR`. Responses other than fonts and images are gzipped on the fly when the client accepts it. Validation errors have the text and shape that `zod` gives.

Where the Node backend answers 500, the Rust one gives a proper status:

| Case                                                 | Node          | Rust            |
| ---------------------------------------------------- | ------------- | --------------- |
| Body that is not JSON                                | 500           | 400             |
| Malformed ID                                         | 500           | 404             |
| Sync of an unknown source                            | 500           | 404             |
| Sync while another one runs                          | 500           | 409             |
| Domain filter that is not a valid regular expression | 500           | 400             |
| `limit` that is not a number on the top lists        | 500           | The default, 20 |
| Unknown `GET` route under `/api`                     | The React app | 404             |

- Sessions are standard HS256 JWTs. Node signs its own format, so users log in again once after the switch. Password hashes stay valid.
- The API allows 120 requests per minute and per client. Node puts every client without a proxy header in one shared bucket, Rust uses the address of the connection.
- `memoryUsage` keeps its three fields. Rust has no separate heap to report, so all three hold the resident memory.
- 64 live clients at most. A client that stops reading for 10 seconds is disconnected.

## Raspberry Pi 3B budget

The hardware is four Cortex-A53 cores at 1.2 GHz, 1 GB of RAM shared with the OS, 100 Mbit/s Ethernet and an SD card. These are targets. [benchmarks.md](benchmarks.md) has the measurements on another ARM machine, RDNS-8 covers the Pi itself.

### Memory: under 80 MB RSS

This applies to the SQLite backend with default settings and the default blocklists, Steven Black and OISD Big. They held 309,051 distinct entries on 2026-12-21.

| Part                         | Budget    | Bound                                                                                |
| ---------------------------- | --------- | ------------------------------------------------------------------------------------ |
| Runtime, code, TLS, drivers  | 15 MB     | Fixed                                                                                |
| Domain index                 | 24 MB     | 12 MB per index, and two exist during a reload. That leaves about 40 bytes per entry |
| DNS cache                    | 10 MB     | `cacheMaxEntries` (10,000), about 1 KB each                                          |
| SQLite page cache            | 8 MB      | 4 connections × 2 MB `cache_size`                                                    |
| Query log queue              | 2 MB      | 4,096 entries. When full, drop the log entry, never delay the DNS answer             |
| Rate limiter and device maps | 2 MB      | 4,096 clients each, idle ones evicted                                                |
| HTTP and WebSocket           | 4 MB      | Capped connections, a fixed-size broadcast buffer                                    |
| Headroom, fragmentation      | 14 MB     |                                                                                      |
| **Total**                    | **79 MB** |                                                                                      |

Blocklists are parsed as a stream. A downloaded list is never held in memory whole.

### Latency and CPU

| Metric                                                                           | Target                                               |
| -------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Cached or blocked answer, p99, from packet read to packet written                | < 1 ms                                               |
| Overhead added to a forwarded query, p99, same measure without the upstream wait | < 1 ms                                               |
| Start to first DNS answer, with a blocklist snapshot on disk                     | < 5 s                                                |
| CPU when idle                                                                    | < 2% of one core                                     |
| Blocklist rebuild                                                                | At most one core, with the latency targets still met |

These follow from the targets:

- Tokio runs one worker thread per core. Parsing, index builds and password hashing go to `spawn_blocking`.
- DNS starts from the copies on disk and does not wait for blocklist downloads.
- A reload builds a new index and swaps the pointer. Queries never wait for a lock.

## Crates

| Need                                              | Crate                     | Why                                                                                                                                     |
| ------------------------------------------------- | ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Async runtime                                     | `tokio`                   | `axum`, `sqlx` and `mongodb` all need it                                                                                                |
| HTTP                                              | `axum`                    | Small layer over `hyper`, with WebSocket support                                                                                        |
| SQLite and PostgreSQL                             | `sqlx`                    | One driver API and one migration tool for both, SQLite bundled. The `macros` feature is off, so builds need no live database            |
| MongoDB                                           | `mongodb`                 | Official driver                                                                                                                         |
| TLS                                               | `rustls` with `aws-lc-rs` | No OpenSSL to cross-compile. The MongoDB driver requires `aws-lc-rs`, so `sqlx` uses it too rather than linking a second crypto library |
| Logs                                              | `tracing`                 | Structured fields, filtered with `RUST_LOG`                                                                                             |
| Errors                                            | `thiserror`               | Typed errors per module                                                                                                                 |
| Settings, upstreams, index and rules swapped live | `arc-swap`                | Readers never lock                                                                                                                      |
| Cache eviction                                    | `lru`                     | Constant time, and the hot names stay                                                                                                   |
| Rule patterns                                     | `regex`                   | Linear time on any input. No lookaround or backreferences, unlike JavaScript                                                            |
| Downloads                                         | `reqwest`                 | Streams the body, same `rustls` as the drivers                                                                                          |
| Password hashes                                   | `bcrypt`                  | Existing hashes stay valid                                                                                                              |
| Sessions                                          | `jsonwebtoken`            | Standard HS256 tokens                                                                                                                   |
| Static files                                      | `tower-http`              | Types, ranges and path checks                                                                                                           |
| Local time of the schedule                        | `jiff`                    | Handles daylight saving time                                                                                                            |

## Configuration

Variables and defaults are listed in the [README](../README.md#configuration). Differences from the Node backend:

- `DNS_PORT` defaults to 53 and `DATA_DIR` to `/data`, the values Compose already sets. Node defaulted to 5353 and `./data`.
- An empty variable counts as unset. An invalid one stops startup with an error that names it.
- `DNS_BIND` must be an IP address.
- `DB_BACKEND` defaults to `sqlite`. An existing MongoDB deployment must set `DB_BACKEND=mongodb`. If only `MONGODB_URI` is set, the backend starts on SQLite and logs a warning.
- `NODE_ENV` is not read.

## Toolchain

pnpm manages both ecosystems, so contributors do not need `rustup`.

- `rust-toolchain.toml` pins the Rust version. `pnpm install` downloads it and links it into `.pnpm/rust`.
- `cargo.enabled` in `pnpm-workspace.yaml` makes `pnpm install` fetch the crates in `Cargo.lock`. pnpm marks this feature as experimental. A plain `cargo build` still works without it.
- `pnpm run` and `pnpm exec` use the pinned toolchain. Calling `cargo` directly uses whatever is on your `PATH`.
- To add a crate, run `pnpm add crate:<name>` in `apps/backend-rs`, with `--save-dev` if only the tests need it. Then run `pnpm exec cargo check` to put `Cargo.lock` back in cargo's order.
- After editing `Cargo.toml` by hand, `pnpm exec cargo check` updates `Cargo.lock`, but only if pnpm has already downloaded every crate the change needs. If it fails with `no matching package named ...`, for example after enabling a feature, run `pnpm add crate:<name>@<version>` for the crate you edited: it downloads what is missing and keeps your features. `pnpm install` does not pick up the edit, and the `rust:*` scripts refuse an outdated `Cargo.lock`.

### Linting and formatting

- `pnpm lint` runs Oxlint with type-aware rules and type checking, both backed by `tsrs`. Nothing else checks types: `packages/shared` is emitted with `tsrs --noCheck`. The script builds `packages/shared` first, because the frontend reads its types from `dist`.
- Oxlint has no built-in rule to ban comments, `switch` or non-arrow functions. `tools/oxlint/plugin.mjs` provides them. Class methods are allowed.
- `packages/shared` must not import Node modules.
- Warnings fail the lint. The `no-unsafe-*` rules are off in `.mjs` files, which have no types.
- `.github/workflows/ci.yml` runs lint, format, unit, Rust and e2e checks on pull requests and `main`.
- `react/incompatible-library` is off for `QueriesPage.tsx`. The query log must stay virtualized, and React Compiler cannot memoize a component that uses TanStack Virtual. The page opts out with `"use no memo"`.
- `pnpm format` runs oxfmt.

## React Compiler

React Compiler memoizes components at build time. `@vitejs/plugin-react` runs it through `oxc-transform-react`, the Rust port, without Babel. Its support is experimental. Set `compiler: { logDiagnostics: true }` in `vite.config.ts` to list the components it skips.

`lazyNamed` in `src/pages/lazy.ts` opts out with `"use no memo"`. The compiler moves its `useState` initializer to module level, where the variables of `lazyNamed` do not exist, and every lazy page then fails to render. Nothing reports this at build time, so avoid components that read variables of an enclosing function, and run `pnpm test:e2e` after upgrading the compiler.

## Web interface loading

- `src/pages/lazy.ts` replaces `React.lazy` for pages and charts. `React.lazy` always suspends the first time, and React then keeps the fallback on screen for about 300 ms. `lazyNamed` renders code that has already been fetched at once.
- Links fetch the code of their page when the user points at, focuses or touches them. A failed prefetch is not reported: rendering the page tries again, and `LoadErrorBoundary` shows the error, for example after a server upgrade.
- `src/fonts-extended.ts` holds every subset of the heading font. Its 240 or so `@font-face` rules weigh far more than the rest of the styles, and the interface itself only needs the Latin subset.

## Layout stability

`apps/e2e/tests/layout-shift.spec.ts` checks that late data moves nothing on any page.

- Skeleton rows must have the height of the real ones. In `QueriesPage.tsx`, `ROW_HEIGHT` and `ROW_CLASS` must match: two lines per query on a phone, one from the `md` breakpoint.
- `SwapText` reserves the width of its widest option, so switching text moves nothing around it.
- Live queries carry an `id`, so the feed keeps its scroll position as newer ones arrive.
