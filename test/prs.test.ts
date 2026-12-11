import { describe, expect, it } from "vitest";
import { closedStats, isOutside, median, openStats, type PullRequestLike } from "../src/prs.js";
import { score } from "../src/score.js";

const now = new Date("2026-12-10T00:00:00Z");
const daysAgo = (d: number, h = 0) => new Date(now.getTime() - d * 86_400_000 + h * 3_600_000).toISOString();
let n = 0;
function pr(p: Partial<PullRequestLike> & { assoc?: string; login?: string }): PullRequestLike {
  return {
    number: ++n,
    user: { login: p.login ?? `user${n}`, type: p.user?.type ?? "User" },
    author_association: p.assoc ?? "CONTRIBUTOR",
    created_at: p.created_at ?? daysAgo(5),
    updated_at: p.updated_at ?? p.closed_at ?? daysAgo(1),
    closed_at: p.closed_at ?? daysAgo(1),
    merged_at: p.merged_at === undefined ? daysAgo(1) : p.merged_at,
  };
}

describe("isOutside", () => {
  it("excludes owners, members, collaborators and bots", () => {
    expect(isOutside(pr({ assoc: "MEMBER" }))).toBe(false);
    expect(isOutside(pr({ assoc: "COLLABORATOR" }))).toBe(false);
    expect(isOutside(pr({ login: "dependabot[bot]" }))).toBe(false);
    expect(isOutside(pr({ login: "renovate-bot" }))).toBe(false);
    expect(isOutside(pr({ assoc: "FIRST_TIME_CONTRIBUTOR" }))).toBe(true);
    expect(isOutside(pr({ assoc: "NONE" }))).toBe(true);
  });
});

describe("median", () => {
  it("handles empty, odd and even", () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
  });
});

describe("closedStats", () => {
  it("counts only outside PRs closed inside the window", () => {
    const prs = [
      pr({ created_at: daysAgo(2), merged_at: daysAgo(1), closed_at: daysAgo(1), login: "a" }),
      pr({ created_at: daysAgo(3), merged_at: daysAgo(2, 0), closed_at: daysAgo(2), login: "a" }),
      pr({ merged_at: null, closed_at: daysAgo(3), login: "b" }),
      pr({ assoc: "MEMBER", login: "m" }),
      pr({ login: "dependabot[bot]" }),
      pr({ created_at: daysAgo(60), merged_at: daysAgo(40), closed_at: daysAgo(40), updated_at: daysAgo(40) }),
    ];
    const s = closedStats(prs, now, 30);
    expect(s.outsideMerged).toBe(2);
    expect(s.outsideClosedUnmerged).toBe(1);
    expect(s.mergedTotal).toBe(3);
    expect(s.outsideAuthors).toBe(1);
    expect(s.outsideAcceptance).toBeCloseTo(2 / 3);
    expect(s.medianHoursToMerge).toBe(24);
    expect(s.truncated).toBe(false);
  });

  it("flags a full page that never left the window as a lower bound", () => {
    const prs = Array.from({ length: 100 }, () => pr({}));
    expect(closedStats(prs, now, 30).truncated).toBe(true);
    expect(closedStats(prs.slice(0, 99), now, 30).truncated).toBe(false);
  });

  it("is not truncated when the last item was updated before the window", () => {
    const prs = [...Array.from({ length: 99 }, () => pr({})), pr({ closed_at: daysAgo(50), updated_at: daysAgo(45) })];
    expect(closedStats(prs, now, 30).truncated).toBe(false);
  });
});

describe("openStats", () => {
  it("measures the outside backlog", () => {
    const s = openStats([pr({ created_at: daysAgo(10) }), pr({ created_at: daysAgo(20) }), pr({ assoc: "OWNER" })], now);
    expect(s.outsideOpen).toBe(2);
    expect(s.medianOpenAgeDays).toBe(15);
  });
});

describe("score", () => {
  const base = { windowDays: 30, mergedTotal: 0, outsideMerged: 0, outsideClosedUnmerged: 0, outsideAcceptance: null, outsideAuthors: 0, medianHoursToMerge: null, truncated: false };
  it("rates a busy, fast, accepting repo as welcoming", () => {
    const r = score({ ...base, outsideMerged: 25, outsideClosedUnmerged: 5, outsideAcceptance: 25 / 30, outsideAuthors: 12, medianHoursToMerge: 10 }, null, false);
    expect(r.verdict).toBe("welcoming");
    expect(r.score).toBeGreaterThanOrEqual(90);
  });
  it("rates a repo with no outside merges as closed", () => {
    expect(score(base, null, false)).toEqual({ score: 0, verdict: "closed" });
  });
  it("archived wins", () => {
    expect(score({ ...base, outsideMerged: 30 }, null, true).verdict).toBe("archived");
  });
});
