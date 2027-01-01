Connection Scan Algorithm
=========================

Implementation of the [Connection Scan Algorithm](https://arxiv.org/pdf/1703.05997) in
[Lin](https://github.com/Lin-Language/Lin), a port of
[connection-scan-algorithm](https://github.com/planarnetwork/connection-scan-algorithm) 3.1.0.

Additional features not in the paper implementation:
 - Various [fixes](https://ljn.io/posts/CSA-workarounds) in order to improve the quality of results.
 - Calendars are checked to ensure services are running on the specified day
 - The origin and destination may be a set of stations, searched as one query for the best journey between them
 - Interchange time at each station is applied
 - Pickup / set down marker of stop times are obeyed
 - Multi-criteria journey filtering
 - Footpaths from `transfers.txt` can be used
 - Journeys are planned between stations, and the platforms are retained for display
 - A vehicle that carries on as another service is planned as one trip rather than a change

## Usage

Needs Lin 2.1.0 or later. It will work with any well formed GTFS data set.

Reading the feed is [gtfs-lin](https://github.com/planarnetwork/gtfs-lin)'s job, and it is the only
dependency. Name this package in the `dependencies` of your `lin-package.json` and run
`scripts/packages.sh install`.

### Depart After Query

Find the first results that depart after a specific time

```lin
import { print } from "std/io"
import { connectionScanAlgorithm } from "./lin_modules/connection-scan-algorithm-lin/src/csa/connection-scan-algorithm"
import { scanResultsFactory } from "./lin_modules/connection-scan-algorithm-lin/src/csa/scan-results-factory"
import { loadGtfs } from "./lin_modules/connection-scan-algorithm-lin/src/gtfs/gtfs-loader"
import { journeyFactory } from "./lin_modules/connection-scan-algorithm-lin/src/journey/journey-factory"
import { departAfterQuery, plan } from "./lin_modules/connection-scan-algorithm-lin/src/query/depart-after-query"
import { multipleCriteriaFilter } from "./lin_modules/connection-scan-algorithm-lin/src/query/multiple-criteria-filter"

val gtfs = loadGtfs("gtfs.zip")
// or toGtfsData(feed) if you already have a feed from gtfs-lin

match gtfs
  is Error => print(gtfs["message"])
  else =>
    val csa = connectionScanAlgorithm(gtfs, scanResultsFactory(gtfs))
    val query = departAfterQuery(csa, journeyFactory(gtfs), [multipleCriteriaFilter()])
    val results = query.plan(["TBW"], ["NRW"], { "year": 2027, "month": 1, "day": 12 }, 9 * 3600)
```

`src/index.lin` exports the same names from one place, apart from `loadGtfs` and
`scanResultsFactory`, which are overloaded and cannot be re-exported.

### Group stations

`plan` takes a list of origins and a list of destinations and returns one journey: of those from any
origin to any destination, the one arriving soonest, in the fewest legs.

This differs from [raptor-lin](https://github.com/planarnetwork/raptor-lin), which returns a list
for a group: as well as the soonest arrival it keeps each journey of fewer legs that arrives later.
To have a journey to each destination, plan once per destination and join the results.

- A journey does not walk from one origin to start at another, or finish by walking from one
  destination to another. It may walk to or from a station in neither list.
- A train that calls at several origins is boarded at the last of them, and a journey ends at the
  first destination it reaches.
- Of journeys arriving together in as many legs, the one departing later is returned where the scan
  found both, then the one walking least. The order of the lists makes no difference.
- A station in both lists is not a destination. With no origins or destinations left there is no
  journey.

A journey that ends on foot is compared with the interchange time of the station it walks from
added to it, so a train arriving later can be preferred to it: usually by a few minutes, by 20 or so where
several footpaths follow each other.

### How a scan reads the timetable

The algorithm is the paper's: connections sorted by arrival, read in order, each one taken if it can
be reached and gets somewhere sooner. What makes it quick is what it reads.

`toGtfsData` numbers the stations, and holds the connections as parallel arrays of those numbers and
times rather than as a record each. `ScanResults` keeps a label for each station and number of legs:
the soonest the station is reached in at most that many legs, and the connection achieving it. They
are held in arrays indexed by station and legs, and a connection or footpath is its index, so every
question the scan asks is a few array reads. A scan starts at the first connection arriving after the
departure time and stops once a destination has been reached before the connection it is on
arrives, and whether each trip runs is worked out once per date rather than asked of every connection.

A label per number of legs is what finds the journey with the fewest changes. An arrival a few minutes
later in fewer legs can still make the same onward train, so a station keeps it alongside the sooner
arrival, and a train is boarded from the fewest legs that are in time for it. The journey factory
returns a destination's earliest arrival, in the fewest legs that arrive then. The labels go up to
`maxLegs`, 8 unless `scanResultsFactory` is given another. The last holds that many legs or more and
keeps how many, so a longer journey is still found in the fewest legs that arrive as soon, but past
`maxLegs` a later arrival in fewer legs is not kept.

### Stations and platforms

A connection runs between stations, because that is where interchange time and footpaths are
defined and the only place a change of train is possible. A stop that gives a `parent_station` is
read as belonging to it, and a station is named by its `stop_code` where it has one, so that is what
queries are made with and journeys are returned in. `gtfs["stations"]` maps every feed stop id to the
station it belongs to, and `gtfs["stopTable"]` numbers the stations.

The stop times of a leg are the feed's own, so a leg between two stations still says which platform
it uses at each end. A call the vehicle only passes through is not somewhere a journey can start or
end, and is left out of the leg.

Footpaths and interchange times come from `transfers.txt`: a row from a stop back to itself is the
interchange time at that station, and a row between two stations is a footpath. A station with no
interchange time is one a change takes no time at.

A footpath may be limited to a first date, a last date and days of the week, and a query takes only
those open on the date it searches. After midnight of that search a footpath must be open on the next
date too, and is otherwise shut from 24:00. One open on the next date but not on the date searched is
not used. Past 48:00 every footpath is shut.

A footpath with a `start_time` and `end_time` can be set off on from the one to the other, both
included. A passenger there while it is closed waits for it to next open, that day or the next, and
sets off then. The hours repeat daily, so 24:10 is read as 00:10. One open by 00:01 until 23:58 or
later has no hours. A journey of only walks has no times of its own, unless one of them has hours,
when it sets off at the time asked for and arrives after any waiting.

The times listed for a journey leave out interchange time: they are those of walking straight on
from one leg to the next.

A footpath is charged the interchange time at both ends: at the station it starts from, and again at
the station it reaches before a train can be boarded there.

### Joins and splits

A row of `transfer_type` 4 in `transfers.txt` says a vehicle carries on as another trip. The trip a
passenger stays on across that coupling is planned as one trip alongside the two portions, which
still run alone on the days the other does not. A portion that leaves after midnight is moved onto
the day of the trip it continues, so a through journey on a sleeper is planned on the day it departs.

When the through trip and a portion arrive at the same time, the one the passenger is already on is
kept, so a journey never changes trains at a station where the train they are on carries on to the
same place.

## Differences from the original

- A class is a record and functions that take it first: `csa.scan(...)`, `results.isReachable(c)`.
- The date of a query is a `std/datetime` date.
- `toGtfsData` and `loadGtfs` return an `Error` for a feed gtfs-lin cannot normalise, and
  `scanResultsFactory` with `maxLegs` below one returns an `Error`.
- `loadGtfs` takes a path, the bytes of a zip or a stream of them.
- There is no CommonJS or ES module build, and nothing that is specific to Node.

## Performance

Version 0.3.0 against [connection-scan-algorithm](https://github.com/planarnetwork/connection-scan-algorithm)
at commit 8974e77, on the GB rail feed built on 30 December 2026, planning 12 January 2027: the 24 queries
of `test/performance.lin` run three times. Both return 72 journeys. Median of seven runs of each, taken in
turn on 31 December 2026 on an AMD Ryzen Threadripper 9980X (64 cores) with Linux 7.0, at a load below 6.
Each time covers only its own step, the query time includes printing one line per query, and the data is
still held when the time is taken, so releasing it is not counted.

| | Lin 2.3.1 | TypeScript (Node 26.15.1) |
|---|---|---|
| Load the feed | 989 ms | 3,477 ms |
| `toGtfsData` | 178 ms | 423 ms |
| 72 queries | 129 ms | 213 ms |
| Peak memory | 642 MB | 911 MB |

The Lin program was linked with the system linker (`LIN_LINKER=system`).

## Contributing

Issues and PRs are very welcome. To get the project set up run:

```
git clone git@github.com:planarnetwork/connection-scan-algorithm-lin
scripts/packages.sh install
lin test src
```

`lin build test/performance.lin -o performance && ./performance gtfs.zip` times the queries, and
`test/compare/` compares every journey with the original's.

## License

This software is licensed under [GNU GPLv3](https://www.gnu.org/licenses/gpl-3.0.en.html).
