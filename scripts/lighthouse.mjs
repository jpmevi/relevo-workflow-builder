// Usage: node scripts/lighthouse.mjs http://localhost:3000/en
// Runs Lighthouse three times per device and prints the median of each score.
import { execFileSync } from "node:child_process";
import { appendFileSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const url = process.argv[2] ?? "http://localhost:3000/en";
const out = mkdtempSync(join(tmpdir(), "lh-"));
const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
const lines = [`Lighthouse, median of 3 runs of ${url}`, "", "| Device | Performance | Accessibility | Best practices | SEO | LCP | Blocking time | Layout shift |", "| --- | --- | --- | --- | --- | --- | --- | --- |"];
let power = 0;
for (const device of ["phone", "computer"]) {
  const runs = [];
  for (let i = 0; i < 3; i++) {
    const file = join(out, `${device}-${i}.json`);
    execFileSync("npx", ["lighthouse", url, "--quiet", "--output=json", `--output-path=${file}`, "--chrome-flags=--headless=new --no-sandbox", ...(device === "computer" ? ["--preset=desktop"] : [])], { stdio: ["ignore", "ignore", "inherit"] });
    runs.push(JSON.parse(readFileSync(file, "utf8")));
  }
  power = median(runs.map((r) => r.environment.benchmarkIndex));
  const score = (id) => Math.round(median(runs.map((r) => r.categories[id].score)) * 100);
  const value = (id) => median(runs.map((r) => r.audits[id].numericValue));
  lines.push(`| ${device} | ${score("performance")} | ${score("accessibility")} | ${score("best-practices")} | ${score("seo")} | ${(value("largest-contentful-paint") / 1000).toFixed(2)} s | ${Math.round(value("total-blocking-time"))} ms | ${value("cumulative-layout-shift").toFixed(3)} |`);
}
lines.push("", `Processor index of this machine: ${Math.round(power)}`);
console.log(lines.join("\n"));
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n");
