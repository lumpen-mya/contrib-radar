import type { RepoReport } from "./analyze.js";
import type { Policies } from "./policy.js";

const useColor = () => !!process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code: number) => (s: string) => (useColor() ? `\x1b[${code}m${s}\x1b[0m` : s);
const green = paint(32), yellow = paint(33), red = paint(31), dim = paint(2), bold = paint(1);

const VERDICT_COLOR = { welcoming: green, possible: yellow, slow: yellow, closed: red, archived: red } as const;

function stars(n: number): string {
  return n >= 1000 ? `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}k` : String(n);
}

function duration(hours: number | null): string {
  if (hours === null) return "—";
  if (hours < 1) return `${Math.round(hours * 60)}m`;
  if (hours < 48) return `${hours.toFixed(hours < 10 ? 1 : 0)}h`;
  return `${(hours / 24).toFixed(0)}d`;
}

export function ruleSummary(p: Policies | null): string[] {
  if (!p) return [];
  const out: string[] = [];
  if (p.closed) out.push(red("says it does not accept outside PRs"));
  if (p.cla) out.push("CLA required");
  if (p.dco) out.push("DCO sign-off");
  if (p.ai === "ban") out.push(red("AI-generated contributions not accepted"));
  else if (p.ai === "disclose") out.push(yellow("AI use must be disclosed"));
  else if (p.ai === "policy") out.push(yellow("has an AI-use policy, read it"));
  else if (p.ai === "mentioned") out.push("mentions AI tools");
  if (p.assignment) out.push(yellow("get assigned before working"));
  if (p.issueFirst) out.push("open an issue first");
  return out;
}

export function formatReport(r: RepoReport): string {
  const c = r.closed;
  const atLeast = (n: number) => (c.truncated && n > 0 ? `≥${n}` : String(n));
  const acc = c.outsideAcceptance === null ? "—" : `${Math.round(c.outsideAcceptance * 100)}%`;
  const rules = ruleSummary(r.policies);
  const rows: Array<[string, string]> = [
    [`outside PRs, ${c.windowDays}d`, `merged ${atLeast(c.outsideMerged)} · closed unmerged ${atLeast(c.outsideClosedUnmerged)} · accepted ${acc} · ${c.outsideAuthors} authors`],
    ["median time to merge", duration(c.medianHoursToMerge)],
    ["open outside PRs", `${r.open.truncated ? "≥" : ""}${r.open.outsideOpen}${r.open.medianOpenAgeDays === null ? "" : ` · median age ${r.open.medianOpenAgeDays.toFixed(0)}d`}`],
    ["open issues", `good first issue ${r.goodFirstIssues} · help wanted ${r.helpWanted}`],
    ["rules", rules.length ? rules.join(" · ") : r.policies ? dim(`none found in ${r.policies.docs.join(", ") || "repo root"}`) : dim("not checked")],
  ];
  const p = r.policies;
  const evidence = p ? [p.closed, p.aiEvidence, p.assignment, p.issueFirst, p.cla].filter((e) => e) : [];
  for (const e of evidence) rows.push(["", dim(`${e!.path}:${e!.line} "${e!.text}"`)]);

  const head = `${bold(r.repo)}  ★ ${stars(r.stars)}  ${VERDICT_COLOR[r.verdict](`${r.score} ${r.verdict}`)}`;
  return [head, ...rows.map(([k, v]) => `  ${k.padEnd(22)}${v}`)].join("\n");
}
