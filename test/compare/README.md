Comparison with connection-scan-algorithm
=========================================

`dump.lin` and `dump.mjs` plan the same queries over the same feed, with the port and with the
original, and write what they find in one form: a summary of the timetable (the stations in order and
a hash of each column of connections and footpaths), then every journey, leg, stop and time.

The queries are the 24 of `test/performance.ts` in raptor and connection-scan-algorithm, and from
each of NRW, EDB, PNZ and BHM to every station in the feed. Each is asked on 12, 16 and 17 January
2027 at 05:00, 10:00, 17:30 and 23:00, with and without the multiple criteria filter.

The original has to find the best journeys to any station of a group. 3.1.0 does not, so use a
build of its repository that does.

```
node dump.mjs ../../../connection-scan-algorithm/dist/esm/index.js gtfs.zip > original.txt
lin build dump.lin -o dump && ./dump gtfs.zip > port.txt
cmp original.txt port.txt
```

`performance.mjs` times the original as `../performance.lin` times the port.

Result over the GB rail feed: the two files are identical, 2,409 lines holding 336 queries and 552 journeys with 990 train legs and 182 footpaths.

Before a release
----------------

`query-times.lin` runs the queries of `../queries.lin` with the multiple criteria filter and writes
only their time. Run it on the last release and on the change, and compare both the times and the
instructions. Anything over 2% up needs a reason.

```
lin build query-times.lin -o query-times
./query-times gtfs.zip
LIN_NO_AVX512=1 lin build query-times.lin -o query-counts
valgrind --tool=callgrind ./query-counts gtfs.zip
```
