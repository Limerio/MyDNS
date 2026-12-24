# Node and Rust compared

Measured with `pnpm bench` on 2026-12-23: an Apple M5 running Docker 29.8 (OrbStack, arm64). The server had 4 cores and 1 GB of memory, the load generator 4 other cores. **Nothing here was measured on a Raspberry Pi.** Expect a Pi 3B to be many times slower in absolute terms. RDNS-8 measures that.

Both backends used the same lists, the same local upstream and no rate limit. Node used MongoDB 4.4, Rust its built-in SQLite.

The Node backend has since been removed, so its columns are a historical record: `pnpm bench` now measures only Rust.

## Results

"Default lists" are Steven Black and OISD Big, 309,000 entries. "Without wildcards" is Steven Black alone.

|                                         | Node, default lists |           Rust, default lists | Node, without wildcards |       Rust, without wildcards |
| --------------------------------------- | ------------------: | ----------------------------: | ----------------------: | ----------------------------: |
| Memory, idle                            |              107 MB |                         16 MB |                   89 MB |                         11 MB |
| Memory, 1,000 queries/s for a minute    |              130 MB |                         25 MB |                   96 MB |                         16 MB |
| Memory, highest of the whole run        |              190 MB |                         28 MB |                  134 MB |                         23 MB |
| MongoDB on top, at the end              |              512 MB |                          none |                  672 MB |                          none |
| CPU at 1,000 queries/s, share of a core |  106%, 35% answered |                            5% |                     34% |                            5% |
| Restart to first blocked answer         |              878 ms |                        102 ms |                  395 ms |                         79 ms |
| Cached, flat out                        |               257/s |                     524,325/s |                18,728/s |                     526,468/s |
| Blocked, flat out                       |            18,056/s |                     536,049/s |                18,001/s |                     525,902/s |
| Forwarded, flat out                     |               221/s |                     180,503/s |                11,574/s |                     183,073/s |
| CPU per cached query                    |            4,347 µs |                        3.4 µs |                   57 µs |                        3.5 µs |
| p99 at 100 queries/s, cached            |             92.8 ms |                        0.4 ms |                  0.7 ms |                        0.6 ms |
| Highest rate with no loss               |               250/s | 200,000/s, the highest tested |                10,000/s | 200,000/s, the highest tested |

Rust with MongoDB instead of SQLite performs about the same: 16 MB idle, 23 MB at most, 469,089 cached queries per second.

## Logging every query

Measured on 2026-12-24 on the same laptop, one full run of each version on an idle machine. "Before" is commit ba12a56, "after" adds the journal of [ADR 4](adr/0004-every-answered-query-reaches-the-log.md). The table above predates it.

|                                             |                Before |                 After |
| ------------------------------------------- | --------------------: | --------------------: |
| Stored after flat-out load, of all answered |      18,363,491 (53%) |     34,865,660 (100%) |
| Cached / blocked / forwarded, 4 cores       |  533K / 534K / 315K/s |  550K / 556K / 323K/s |
| The same with the batched client            | 896K / 1.00M / 231K/s | 931K / 1.03M / 240K/s |
| The same on 1 core                          |  380K / 406K / 176K/s |  348K / 341K / 165K/s |
| p99 at 100 queries/s, cached / blocked      |       326 µs / 302 µs |       364 µs / 451 µs |
| Memory, idle / highest                      |            21 / 38 MB |            22 / 49 MB |
| Written to disk, 1,000 queries/s for 1 min  |                 35 MB |                 33 MB |
| Time to store the backlog afterwards        |                     - |                  22 s |
| Journal / all data on disk, highest         |          0 / 3,200 MB |        673 / 6,028 MB |

Two other runs of the new version, on a busy machine, also stored every query (32.2 and 32.0 million) but with lower and irregular speeds.

With batched cached queries for two minutes without a break, the 1 GB journal was full after about 45 seconds. DNS then slowed down to what SQLite stores, 140,000 to 410,000 queries per second, and all 63.4 million queries were stored 43 seconds after the end.

## What limits each number

- **Node with the default lists** compares every query that is not blocked with all 217,600 wildcard entries of OISD Big. That is a flaw of the algorithm, not of Node. The columns without wildcards show the difference that remains between the runtimes.
- **Node's cached answers carry the wrong transaction ID**: 2,694 of 2,697 in the flat-out test. DNS clients ignore such answers. The load generator counts them as answered, so these figures flatter Node.
- **Rust flat out on 4 cores** used about 2 of them. The load generator was the limit, so the real ceiling is higher. Limited to one core it still answered 360,000 to 390,000 cached queries per second.
- **SQLite cannot follow at these rates**, so the backlog waits in a journal on disk. Before that, Rust kept about half of the rows.

- **Runs vary with the machine.** The Rust columns come from a second run, after the memory fix below. One attempt with the default lists was 1.7 times slower on every workload (306,032 cached queries per second). Repeating it with the same binary gave the figures above, which match the first run.

## Budget from RDNS-1

| Target                                        | Measured here                           |
| --------------------------------------------- | --------------------------------------- |
| Under 80 MB resident with the default lists   | 16 MB idle, 28 MB at most               |
| p99 under 1 ms for cached and blocked answers | 0.4 ms and 0.2 ms, seen from the client |
| Under 5 s from start to first answer          | 102 ms                                  |
| Under 2% of a core when idle                  | 0.00%                                   |

The memory figure should carry over to a Pi. The others depend on its processor and SD card.

## Found by the benchmark

- The allocator of musl takes one global lock. `mimalloc` replaces it since 2026-12-24: with a load generator fast enough to saturate four cores, they answer about 1.4 times as many cached and blocked queries. `pnpm bench` shows less, because its generator is the limit. It peaked at 94 MB with its default settings, over the budget, so `deploy/` sets `MIMALLOC_PURGE_DELAY=0` and `MIMALLOC_ARENA_EAGER_COMMIT=0`: 22 MB idle and 36 MB at most, against 17 and 27 MB with musl. The table above predates the change.
- Two forwarded queries could share an ID in a rare race, and one was refused. Fixed, with a test.
- `temp_store = MEMORY`, which RDNS-2 asked for, let the hourly rollup hold every distinct domain in memory: 757 MB after 9.5 million logged queries. SQLite now uses a temporary file in `DATA_DIR`.

## Run it

```bash
pnpm bench                                    # about 1 h, needs Docker
pnpm bench --quick --only rust-sqlite:default
```

The lists are downloaded once into `bench/results/lists`. The run writes several GB of query logs in a Docker volume and removes them. It stops if less than 30 GB is free (`--min-free-gb`).
