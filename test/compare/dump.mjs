// Writes what the original plans over a feed, in the form dump.lin writes what the port plans.
//
//   node dump.mjs <path to connection-scan-algorithm/dist/esm/index.js> <gtfs.zip> > original.txt
import { createReadStream } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { QUERIES, DATES, TIMES, ALL_STATIONS_FROM } from "./queries.mjs";

const [library, feed] = process.argv.slice(2);
const {
  loadGtfs, ConnectionScanAlgorithm, ScanResultsFactory, JourneyFactory, DepartAfterQuery, MultipleCriteriaFilter
} = await import(pathToFileURL(resolve(library)).href);

const gtfs = await loadGtfs(createReadStream(feed));
const csa = new ConnectionScanAlgorithm(gtfs, new ScanResultsFactory(gtfs));
const unfiltered = new DepartAfterQuery(csa, new JourneyFactory(gtfs));
const filtered = new DepartAfterQuery(csa, new JourneyFactory(gtfs), [new MultipleCriteriaFilter()]);
const out = [];

const MODULUS = 1000000007n;
const hash = values => {
  let h = 0n;

  for (const value of values) {
    h = (h * 31n + BigInt(value) + 2n) % MODULUS;
  }

  return h;
};

const { connections, transfers, interchange, stopTable, trips } = gtfs;
const codes = Array.from({ length: stopTable.size }, (_, s) => stopTable.nameOf(s));

out.push(`stations ${stopTable.size} trips ${trips.length} connections ${connections.length}`);
out.push(`codes ${codes.join(",")}`);

for (const column of ["departureStation", "arrivalStation", "departureTime", "arrivalTime", "trip", "board", "alight"]) {
  out.push(`${column} ${hash(connections[column])}`);
}

out.push(`offsets ${hash(transfers.offsets)}`);
out.push(`destination ${hash(transfers.destination)}`);
out.push(`duration ${hash(transfers.duration)}`);
out.push(`interchange ${hash(interchange)}`);

const time = value => value >= 2147483647 ? "-" : String(value);

function write(journeys) {
  for (const j of journeys) {
    out.push(`J ${j.origin} ${j.destination} ${j.departureTime} ${j.arrivalTime}`);

    for (const leg of j.legs) {
      if (leg.trip === undefined) {
        out.push(`T ${leg.origin} ${leg.destination} ${leg.duration} ${time(leg.startTime)} ${time(leg.endTime)}`);
      }
      else {
        const stops = leg.stopTimes
          .map(s => `${s.stop}:${s.arrivalTime}:${s.departureTime}:${s.pickUp ? 1 : 0}${s.dropOff ? 1 : 0}`);

        out.push(`R ${leg.origin} ${leg.destination} ${leg.trip.tripId} ${stops.join(" ")}`);
      }
    }
  }
}

function run(origins, destinations, date, at, name) {
  const day = new Date(Math.floor(date / 10000), Math.floor(date / 100) % 100 - 1, date % 100);

  out.push(`Q ${date} ${at} ${origins.join()} ${name}`);
  write(unfiltered.plan(origins, destinations, day, at));
  out.push("F");
  write(filtered.plan(origins, destinations, day, at));
}

for (const date of DATES) {
  for (const at of TIMES) {
    for (const [origins, destinations] of QUERIES) {
      run(origins, destinations, date, at, destinations.join());
    }

    for (const origin of ALL_STATIONS_FROM) {
      run([origin], codes, date, at, "*");
    }
  }
}

console.log(out.join("\n"));
