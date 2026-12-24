// Times the original as ../performance.lin times the port.
//
//   node performance.mjs <node_modules> <gtfs.zip> [yyyymmdd]
import { createReadStream } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { QUERIES } from "./queries.mjs";

const [modules, feed, given = "20270112"] = process.argv.slice(2);
const load = name => import(pathToFileURL(resolve(modules, name)).href);
const { loadGTFS } = await load("@gb-transit/gtfs-loader/dist/esm/index.js");
const { toGtfsData, ConnectionScanAlgorithm, ScanResultsFactory, JourneyFactory, DepartAfterQuery } =
  await load("connection-scan-algorithm/dist/esm/index.js");

let start = performance.now();
const read = await loadGTFS(createReadStream(feed));
console.log(`initial load: ${Math.round(performance.now() - start)}ms`);

start = performance.now();
const gtfs = toGtfsData(read);
console.log(`pre-processing: ${Math.round(performance.now() - start)}ms`);

const query = new DepartAfterQuery(
  new ConnectionScanAlgorithm(gtfs, new ScanResultsFactory(gtfs)),
  new JourneyFactory(gtfs)
);
const date = new Date(Math.floor(given / 10000), Math.floor(given / 100) % 100 - 1, given % 100);
let numResults = 0;

const planning = performance.now();

for (let i = 0; i < 3; i++) {
  for (const [origins, destinations] of QUERIES) {
    const key = `${origins.join()}:${destinations.join()}`;

    start = performance.now();
    const results = query.plan(origins, destinations, date, 36000);
    console.log(`${key}: ${(performance.now() - start).toFixed(1)}ms`);

    numResults += results.length;
  }
}

console.log(`planning: ${Math.round(performance.now() - planning)}ms`);
console.log(`Num journeys: ${numResults}`);
console.log(`Memory usage: ${Math.round(process.resourceUsage().maxRSS / 1024)} MB`);
