/** The subset of the GitHub pull request payload this tool reads. */
export interface PullRequestLike {
  number: number;
  user: { login: string; type?: string } | null;
  author_association: string;
  created_at: string;
  updated_at?: string;
  closed_at: string | null;
  merged_at: string | null;
}

const INSIDERS = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export function isBot(pr: PullRequestLike): boolean {
  const login = pr.user?.login ?? "";
  return pr.user?.type === "Bot" || login.endsWith("[bot]") || /^(dependabot|renovate|github-actions)/i.test(login);
}

/** Outside contributor: not a bot, not an owner/member/collaborator of the repo. */
export function isOutside(pr: PullRequestLike): boolean {
  return !isBot(pr) && !INSIDERS.has(pr.author_association);
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

export interface ClosedStats {
  windowDays: number;
  /** All human merges in the window (insiders included). */
  mergedTotal: number;
  outsideMerged: number;
  outsideClosedUnmerged: number;
  /** outsideMerged / (outsideMerged + outsideClosedUnmerged), null if nothing decided. */
  outsideAcceptance: number | null;
  outsideAuthors: number;
  /** Median hours from opening to merge, outside PRs only. */
  medianHoursToMerge: number | null;
  /** True when the sample ran out before the window did, so the counts are lower bounds. */
  truncated: boolean;
}

/** `prs` are closed pull requests sorted by updated_at, newest first (one API page is usually enough). */
export function closedStats(prs: PullRequestLike[], now: Date, windowDays: number, pageSize = 100): ClosedStats {
  const since = now.getTime() - windowDays * DAY;
  let mergedTotal = 0;
  let outsideMerged = 0;
  let outsideClosedUnmerged = 0;
  const authors = new Set<string>();
  const hours: number[] = [];

  for (const pr of prs) {
    const closed = pr.closed_at ? Date.parse(pr.closed_at) : NaN;
    if (!(closed >= since) || isBot(pr)) continue;
    if (pr.merged_at) mergedTotal++;
    if (!isOutside(pr)) continue;
    if (pr.merged_at) {
      outsideMerged++;
      authors.add(pr.user?.login ?? "?");
      hours.push((Date.parse(pr.merged_at) - Date.parse(pr.created_at)) / HOUR);
    } else {
      outsideClosedUnmerged++;
    }
  }

  const last = prs[prs.length - 1];
  // Sorted by updated_at, and updated_at >= closed_at, so once an item was updated before the
  // window starts nothing later in the list can have closed inside it.
  const lastTouched = last?.updated_at ?? last?.closed_at;
  const truncated = prs.length >= pageSize && !!lastTouched && Date.parse(lastTouched) >= since;
  const decided = outsideMerged + outsideClosedUnmerged;
  return {
    windowDays,
    mergedTotal,
    outsideMerged,
    outsideClosedUnmerged,
    outsideAcceptance: decided ? outsideMerged / decided : null,
    outsideAuthors: authors.size,
    medianHoursToMerge: median(hours),
    truncated,
  };
}

export interface OpenStats {
  outsideOpen: number;
  /** Median age in days of open outside PRs: a proxy for review backlog. */
  medianOpenAgeDays: number | null;
  truncated: boolean;
}

export function openStats(prs: PullRequestLike[], now: Date, pageSize = 100): OpenStats {
  const ages = prs.filter(isOutside).map((pr) => (now.getTime() - Date.parse(pr.created_at)) / DAY);
  return { outsideOpen: ages.length, medianOpenAgeDays: median(ages), truncated: prs.length >= pageSize };
}
