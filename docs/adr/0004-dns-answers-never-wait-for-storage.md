# DNS answers never wait for storage

The `dns` module does not call `db`. It sends events to a bounded queue, which `workers` writes in batches. When the database cannot keep up, we drop log rows and warn with their number, because a missing log line matters less than a slow or lost DNS answer.

## Consequences

- The query log can have gaps under heavy load, and a crash loses the rows not yet written. A normal shutdown writes them.
- Settings, upstreams, rules and the domain index are swapped in with `arc-swap`, so queries never wait for a lock on them.
