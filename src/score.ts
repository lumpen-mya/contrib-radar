import type { ClosedStats } from "./prs.js";
import type { Policies } from "./policy.js";

export type Verdict = "welcoming" | "possible" | "slow" | "closed" | "archived";

/**
 * 0-100. Volume of outside merges matters most, then speed, acceptance and how many
 * different outsiders get merged (one prolific contributor is not "welcoming").
 */
export function score(stats: ClosedStats, policies: Policies | null, archived: boolean): { score: number; verdict: Verdict } {
  if (archived) return { score: 0, verdict: "archived" };
  const volume = Math.min(stats.outsideMerged / 20, 1) * 40;
  const h = stats.medianHoursToMerge;
  const speed = h === null ? 0 : h <= 24 ? 25 : h <= 72 ? 18 : h <= 168 ? 10 : h <= 720 ? 4 : 0;
  const decided = stats.outsideMerged + stats.outsideClosedUnmerged;
  const acceptance = decided >= 3 && stats.outsideAcceptance !== null ? stats.outsideAcceptance * 20 : 0;
  const breadth = Math.min(stats.outsideAuthors / 10, 1) * 15;
  let s = Math.round(volume + speed + acceptance + breadth);
  if (policies?.closed && stats.outsideMerged < 3) s = Math.min(s, 5);
  const verdict: Verdict = s >= 60 ? "welcoming" : s >= 35 ? "possible" : s >= 10 ? "slow" : "closed";
  return { score: s, verdict };
}
