# contrib-radar

**Will this repo merge my pull request?** Check before you spend an evening on it.

Many repositories look active but rarely merge outside work, take months to review it, or have rules
that close your PR on sight: a CLA you didn't sign, "wait to be assigned", "open an issue first",
or an AI-use policy. `contrib-radar` reads the last 30 days of closed pull requests and the
repository's contributing docs, and tells you in one screen.

```
$ npx contrib-radar meshery/meshery openai/codex astral-sh/uv

meshery/meshery  ★ 12k  96 welcoming
  outside PRs, 30d      merged ≥75 · closed unmerged ≥18 · accepted 81% · 42 authors
  median time to merge  5.0h
  open outside PRs      ≥82 · median age 2d
  open issues           good first issue 52 · help wanted 100
  rules                 DCO sign-off · mentions AI tools

astral-sh/uv  ★ 93k  87 welcoming
  outside PRs, 30d      merged ≥23 · closed unmerged ≥13 · accepted 64% · 6 authors
  median time to merge  2.1h
  open outside PRs      ≥41 · median age 8d
  rules                 has an AI-use policy, read it · open an issue first
                        CONTRIBUTING.md:29 "Use of AI"
                        CONTRIBUTING.md:24 "Please do not open pull requests for new features without prior discussion. …"

openai/codex  ★ 138k  0 closed
  outside PRs, 30d      merged 0 · closed unmerged 0 · accepted — · 0 authors
  open outside PRs      ≥97 · median age 162d
  rules                 says it does not accept outside PRs
                        docs/contributing.md:5 "We do not accept external code contributions or pull requests."
```

Every rule comes with the file and line it was read from, so you can check it yourself.

## Install

```sh
npx contrib-radar owner/repo          # one-off
npm i -g contrib-radar                # or keep it around
```

Node 20+. No runtime dependencies.

## Usage

```sh
contrib-radar <owner/repo | github URL>... [options]
contrib-radar --file repos.txt --min 60      # shortlist: only repos scoring 60+
contrib-radar vercel/next.js --json          # machine-readable
```

| Option | |
|---|---|
| `--days <n>` | Window for merge statistics (default 30) |
| `--json` | JSON output (array when several repos are given) |
| `--file <path>` | Repositories one per line, `#` comments allowed |
| `--min <score>` | Hide repos below this score |
| `--no-docs` | Skip reading contributing docs (fewer API calls) |

**Auth.** Uses `GITHUB_TOKEN`, `GH_TOKEN`, or your logged-in GitHub CLI (`gh auth token`). It only
reads public data; any token works, no scopes needed. Without a token GitHub allows 60 requests an
hour, about 6 repositories. A repository costs roughly 8–12 core API requests (not the search API,
so large lists don't hit the search rate limit).

## What it measures

**Outside PRs** are pull requests whose author is not the owner, a member or a collaborator of the
repository, and not a bot. Those are the numbers that tell you how *your* PR will be treated.

| Field | Meaning |
|---|---|
| merged / closed unmerged | Outside PRs closed in the window. `≥` means the 100-PR sample ran out first, so the real number is higher |
| accepted | merged ÷ (merged + closed unmerged) |
| authors | Distinct outside authors merged. One prolific outsider is not the same as an open door |
| median time to merge | Opened → merged, outside PRs only |
| open outside PRs, median age | The review backlog you would join |
| good first issue / help wanted | Open issues with those labels |

**Rules** are read from `CONTRIBUTING`, `AGENTS.md`, `AI_POLICY` and pull request templates in the
root, `.github/` and `docs/`:

- does not accept outside PRs
- CLA, DCO sign-off
- AI use: *not accepted* / *must be disclosed* / *has a policy* / *mentioned*
- get assigned before working on an issue
- open an issue or discussion before a PR

Detection is pattern-based and errs toward showing you the line. A CLA enforced only by a bot
(no mention in the docs) will not show up.

**Score** (0–100): outside merge volume (40), median time to merge (25), acceptance rate (20),
number of distinct outside authors (15). A repo that says it takes no outside PRs is capped at 5.
`welcoming` ≥ 60, `possible` ≥ 35, `slow` ≥ 10, else `closed`.

## Library

```ts
import { analyze, createClient, resolveToken, detectPolicies } from "contrib-radar";

const report = await analyze("astral-sh/uv", { client: createClient({ token: resolveToken() }) });
report.score;               // 87
report.closed.medianHoursToMerge;
report.policies?.ai;        // "policy"

detectPolicies([{ path: "CONTRIBUTING.md", text }]); // just the rules, no network
```

## License

MIT
