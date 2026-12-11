import type { GitHubClient } from "./github.js";
import { closedStats, openStats, type ClosedStats, type OpenStats, type PullRequestLike } from "./prs.js";
import { detectPolicies, POLICY_FILE, type Policies, type PolicyDoc } from "./policy.js";
import { score, type Verdict } from "./score.js";

export interface RepoReport {
  repo: string;
  url: string;
  stars: number;
  archived: boolean;
  pushedAt: string;
  closed: ClosedStats;
  open: OpenStats;
  goodFirstIssues: number;
  helpWanted: number;
  policies: Policies | null;
  score: number;
  verdict: Verdict;
}

export interface AnalyzeOptions {
  client: GitHubClient;
  days?: number;
  now?: Date;
  /** Read CONTRIBUTING / AGENTS / PR template files. Default true. */
  docs?: boolean;
}

/** Accepts owner/repo, a github.com URL, or a git remote. */
export function parseRepo(input: string): string {
  const s = input.trim().replace(/\.git$/, "").replace(/\/+$/, "");
  const m = s.match(/github\.com[/:]([^/\s]+)\/([^/\s#?]+)/i) ?? s.match(/^([\w.-]+)\/([\w.-]+)$/);
  if (!m) throw new Error(`Not a GitHub repository: ${input}`);
  return `${m[1]}/${m[2]}`;
}

interface ContentEntry {
  name: string;
  path: string;
  type: string;
  size: number;
}

async function readPolicyDocs(client: GitHubClient, repo: string): Promise<PolicyDoc[]> {
  const root = (await client.jsonOrNull<ContentEntry[]>(`/repos/${repo}/contents/`)) ?? [];
  const entries = [...root];
  for (const dir of [".github", "docs"]) {
    if (root.some((e) => e.type === "dir" && e.name.toLowerCase() === dir)) {
      entries.push(...((await client.jsonOrNull<ContentEntry[]>(`/repos/${repo}/contents/${dir}`)) ?? []));
    }
  }
  const wanted = entries.filter((e) => e.type === "file" && POLICY_FILE.test(e.name) && e.size < 400_000).slice(0, 8);
  const docs: PolicyDoc[] = [];
  for (const e of wanted) {
    const text = await client.raw(`/repos/${repo}/contents/${e.path.split("/").map(encodeURIComponent).join("/")}`);
    if (text) docs.push({ path: e.path, text });
  }
  return docs;
}

async function countIssues(client: GitHubClient, repo: string, label: string): Promise<number> {
  const items = await client.json<Array<{ pull_request?: unknown }>>(
    `/repos/${repo}/issues?state=open&per_page=100&labels=${encodeURIComponent(label)}`,
  );
  return items.filter((i) => !i.pull_request).length;
}

export async function analyze(input: string, opts: AnalyzeOptions): Promise<RepoReport> {
  const { client } = opts;
  const days = opts.days ?? 30;
  const now = opts.now ?? new Date();
  const repo = parseRepo(input);

  const meta = await client.json<{ full_name: string; html_url: string; stargazers_count: number; archived: boolean; pushed_at: string }>(
    `/repos/${repo}`,
  );
  const full = meta.full_name;
  const [closedPrs, openPrs, goodFirstIssues, helpWanted, docs] = await Promise.all([
    client.json<PullRequestLike[]>(`/repos/${full}/pulls?state=closed&sort=updated&direction=desc&per_page=100`),
    client.json<PullRequestLike[]>(`/repos/${full}/pulls?state=open&per_page=100`),
    countIssues(client, full, "good first issue"),
    countIssues(client, full, "help wanted"),
    opts.docs === false ? Promise.resolve(null) : readPolicyDocs(client, full),
  ]);

  const closed = closedStats(closedPrs, now, days);
  const policies = docs ? detectPolicies(docs) : null;
  return {
    repo: full,
    url: meta.html_url,
    stars: meta.stargazers_count,
    archived: meta.archived,
    pushedAt: meta.pushed_at,
    closed,
    open: openStats(openPrs, now),
    goodFirstIssues,
    helpWanted,
    policies,
    ...score(closed, policies, meta.archived),
  };
}
