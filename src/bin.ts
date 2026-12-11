#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { analyze, type RepoReport } from "./analyze.js";
import { createClient, resolveToken } from "./github.js";
import { formatReport } from "./format.js";

const HELP = `contrib-radar — will this repo merge my pull request?

Usage
  contrib-radar <owner/repo | github URL>... [options]
  contrib-radar --file repos.txt

Options
  --days <n>      Window for merge statistics (default 30)
  --json          Print JSON instead of the report
  --file <path>   Read repositories from a file, one per line (# comments ok)
  --no-docs       Skip reading CONTRIBUTING / AGENTS / PR template files
  --min <score>   Only print repos scoring at least this much
  -h, --help

Auth: GITHUB_TOKEN, GH_TOKEN, or a logged-in GitHub CLI (gh). Without one GitHub allows 60 requests/hour (~6 repos).`;

async function main(argv: string[]) {
  const repos: string[] = [];
  let days = 30, json = false, docs = true, min = 0;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === "-h" || a === "--help") return void console.log(HELP);
    else if (a === "--json") json = true;
    else if (a === "--no-docs") docs = false;
    else if (a === "--days") days = Number(argv[++i]);
    else if (a === "--min") min = Number(argv[++i]);
    else if (a === "--file")
      repos.push(...readFileSync(argv[++i]!, "utf8").split(/\r?\n/).map((l) => l.replace(/#.*/, "").trim()).filter(Boolean));
    else if (a.startsWith("-")) throw new Error(`Unknown option ${a}\n\n${HELP}`);
    else repos.push(a);
  }
  if (!repos.length) return void console.log(HELP);
  if (!(days > 0)) throw new Error("--days must be a positive number");

  const token = resolveToken();
  if (!token) console.error("No GitHub token found: limited to 60 requests/hour. Set GITHUB_TOKEN or run `gh auth login`.");
  const client = createClient({ token });

  const reports: RepoReport[] = [];
  let failed = 0;
  for (const repo of repos) {
    try {
      const r = await analyze(repo, { client, days, docs });
      reports.push(r);
      if (!json && repos.length === 1 && r.score >= min) console.log(formatReport(r));
    } catch (e) {
      failed++;
      console.error(`${repo}: ${(e as Error).message}`);
      if ((e as { status?: number }).status === 403) break;
    }
  }
  const shown = reports.filter((r) => r.score >= min).sort((a, b) => b.score - a.score);
  if (json) console.log(JSON.stringify(repos.length === 1 ? shown[0] ?? null : shown, null, 2));
  else if (repos.length > 1) console.log(shown.map(formatReport).join("\n\n"));
  process.exitCode = failed ? 1 : 0;
}

main(process.argv.slice(2)).catch((e) => {
  console.error((e as Error).message);
  process.exitCode = 1;
});
