#!/usr/bin/env node
// A stand-in for osv-scanner, which the server the browser tests start runs in its place, so
// that a check finds the same vulnerabilities each time and reaches no network.  It reads the
// SBOM the server wrote in the directory it is run in and gives each npm component with a
// purl four vulnerabilities, one at each level, as osv-scanner's JSON does.
import {readdirSync, readFileSync} from "node:fs";
import {join} from "node:path";

const args = process.argv.slice(2);
if (args[0] === "--version") {
  console.log("osv-scanner version: 2.5.1");
  process.exit(0);
}

const dir = process.cwd();
const name = readdirSync(dir).find((f) => f.endsWith(".cdx.json"));
if (!name) {
  console.error("No package sources found");
  process.exit(128);
}
const path = join(dir, name);
const bom = JSON.parse(readFileSync(path, "utf8"));

// The levels as GitHub's advisories name them, each with a CVSS vector of its level.
const LEVELS = [
  ["CRITICAL", "9.8", "CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H"],
  ["HIGH", "7.5", "CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:N/I:N/A:H"],
  ["MODERATE", "5.3", "CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:N/I:N/A:L"],
  ["LOW", "3.1", "CVSS:3.1/AV:N/AC:H/PR:N/UI:R/S:U/C:L/I:N/A:N"],
];

const packages = (bom.components ?? [])
  .filter((c) => c.purl?.startsWith("pkg:npm/"))
  .map((c, i) => {
    const vulnerabilities = LEVELS.map(([level, score, vector], j) => {
      const id = `GHSA-e2e${String(i).padStart(3, "0")}-${j}`;
      return {
        id, aliases: [], schema_version: "1.7.3",
        published: "2026-01-01T00:00:00Z", modified: "2026-01-01T00:00:00Z",
        summary: `A ${level.toLowerCase()} flaw in ${c.name}`,
        severity: [{type: "CVSS_V3", score: vector}],
        database_specific: {severity: level},
        affected: [{package: {ecosystem: "npm", name: c.name, purl: `pkg:npm/${c.name}`},
          ranges: [{type: "SEMVER", events: [{introduced: "0"}, {fixed: "99.0.0"}]}]}],
        _score: score,
      };
    });
    return {
      package: {name: c.name, version: c.version, ecosystem: "npm"},
      groups: vulnerabilities.map((v) => ({ids: [v.id], aliases: [v.id], max_severity: v._score})),
      vulnerabilities: vulnerabilities.map(({_score, ...v}) => v),
    };
  });

console.log(JSON.stringify({results: [{source: {path, type: "sbom"}, packages}]}));
// osv-scanner leaves with 1 when it found vulnerabilities.  Set rather than exiting, which
// would cut short what a pipe has not yet taken of the output.
process.exitCode = packages.length ? 1 : 0;
