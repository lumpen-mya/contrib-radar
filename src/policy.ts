export interface PolicyDoc {
  path: string;
  text: string;
}

export interface Evidence {
  path: string;
  line: number;
  text: string;
}

/** ban > disclose > policy (an AI section with other rules) > mentioned > none */
export type AiPolicy = "ban" | "disclose" | "policy" | "mentioned" | "none";

export interface Policies {
  cla: Evidence | null;
  dco: Evidence | null;
  ai: AiPolicy;
  aiEvidence: Evidence | null;
  /** Must be assigned / claim the issue before working on it. */
  assignment: Evidence | null;
  /** Wants an issue or discussion before a pull request. */
  issueFirst: Evidence | null;
  /** Says it does not take outside pull requests at all. */
  closed: Evidence | null;
  docs: string[];
}

const CLA = /contributor license agreement|\bCLA\b|cla-assistant|easycla|cla\.developers\.google|cla\.opensource/i;
const DCO = /developer certificate of origin|\bDCO\b|signed-off-by|git commit -s\b|--signoff/i;
// "AI" only as an uppercase word so "maintain"/"email" never match.
const AI_TERM = /\bAI\b|\b(LLMs?|large language models?|generative|chatgpt|claude|copilot|coding agents?|ai[- ](generated|assisted|tools?))\b/i;
const AI_BAN =
  /\b(not accept(ed)?|won'?t accept|do not accept|don'?t accept|will be (closed|rejected)|prohibit(ed)?|forbid(den)?|banned|not (allowed|permitted|welcome)|no (AI|LLM)|refrain from|do not (use|submit))\b/i;
// "If your contribution does not follow the policy, it will be closed" is a rule, not a ban.
const CONDITIONAL = /\b(if|unless|when) (you|your|the|a|it|this|they)\b/i;
const ABOUT_CONTRIBUTIONS = /\b(pull requests?|PRs?|contributions?|code|patch(es)?|submissions?|commits?|changes)\b/i;
const AI_DISCLOSE = /\b(disclos\w*|must (state|mention|indicate|note|declare)|clearly (state|mark|label)|declare|label (it|your|the)|let (us|maintainers) know)\b/i;
const ASSIGN =
  /\b(wait (to be|until you are|until you're) assigned|ask (to be|for the issue to be) assigned|get (the issue )?assigned|be assigned (to )?(the |an )?issue|assigned to you before|assign (it to )?yourself|comment on the issue (first|before)|claim (the|an) issue|only work on (issues )?(assigned|that are assigned))\b/i;
const ISSUE_FIRST =
  /\b((open|file|create|raise) an issue (first|before)|discuss\w*.{0,60}before (opening|submitting|sending|starting|working on) (a |your )?(pull request|PR|change)|before (opening|submitting|sending) a (pull request|PR).{0,40}(open|file|create) an issue|(pull requests?|PRs?).{0,60}without (prior |previous |an? )?(discussion|issue|approval))\b/i;
const CLOSED =
  /\b((not|no longer) accept(ing)? (any )?(external |outside |third[- ]party |unsolicited |community )?(pull requests|PRs|contributions|code contributions)|do(es)? not accept (pull requests|PRs|external contributions)|pull requests (are|will be) (automatically )?closed)\b/i;

interface Line {
  path: string;
  line: number;
  text: string;
  /** Inside a section whose heading is about AI, so the line need not name AI itself. */
  aiSection: boolean;
  heading: boolean;
}

function lines(doc: PolicyDoc): Line[] {
  let aiSection = false;
  let level = 0;
  return doc.text.split(/\r?\n/).map((raw, i) => {
    const text = raw.trim();
    const h = text.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      const lv = h[1]!.length;
      if (AI_TERM.test(h[2]!) && AI_HEADING.test(h[2]!)) (aiSection = true), (level = lv);
      else if (aiSection && lv <= level) aiSection = false;
    }
    return { path: doc.path, line: i + 1, text, aiSection, heading: !!h };
  });
}

// "AI Policy", "Use of AI tools", "AI-assisted contributions" — not "Working with AI providers".
const AI_HEADING = /polic|\buse\b|usage|generated|assist|disclos|tools?\b|rules?\b|guideline/i;

// Table-of-contents entries like "- [AI policy](#ai-policy)" say nothing by themselves.
const TOC_LINK = /^[-*\d.\s]*\[[^\]]*\]\(#[^)]*\)\s*$/;

function clip(text: string, max = 160): string {
  const t = text.replace(/\*\*|__/g, "").replace(/\s+/g, " ").replace(/^[-*>#\s]+/, "");
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

function find(docs: PolicyDoc[], pick: (l: Line) => boolean): Evidence | null {
  for (const doc of docs)
    for (const l of lines(doc)) if (l.text && !TOC_LINK.test(l.text) && pick(l)) return { path: l.path, line: l.line, text: clip(l.text) };
  return null;
}

const first = (docs: PolicyDoc[], re: RegExp) => find(docs, (l) => re.test(l.text));
const aboutAi = (l: Line) => l.aiSection || AI_TERM.test(l.text);

/** Reads contributing-type documents and reports the rules that decide whether an outside PR can land. */
export function detectPolicies(docs: PolicyDoc[]): Policies {
  // A ban only counts when it is about contributions: "no AI-generated artwork" is not a PR rule.
  const aiBan = find(docs, (l) => !l.heading && aboutAi(l) && AI_BAN.test(l.text) && ABOUT_CONTRIBUTIONS.test(l.text) && !CONDITIONAL.test(l.text));
  const aiDisclose = aiBan ? null : find(docs, (l) => !l.heading && aboutAi(l) && AI_DISCLOSE.test(l.text));
  const aiSection = aiBan || aiDisclose ? null : find(docs, (l) => l.heading && l.aiSection);
  const aiAny = aiBan || aiDisclose || aiSection ? null : first(docs, AI_TERM);
  return {
    cla: first(docs, CLA),
    dco: first(docs, DCO),
    ai: aiBan ? "ban" : aiDisclose ? "disclose" : aiSection ? "policy" : aiAny ? "mentioned" : "none",
    aiEvidence: aiBan ?? aiDisclose ?? aiSection ?? aiAny,
    assignment: first(docs, ASSIGN),
    issueFirst: first(docs, ISSUE_FIRST),
    closed: first(docs, CLOSED),
    docs: docs.map((d) => d.path),
  };
}

/** File names worth reading, matched case-insensitively against root, .github/ and docs/. */
export const POLICY_FILE = /^(contributing|agents|ai[_-]?(policy|usage|contributions?)|pull_request_template)(\.(md|markdown|rst|txt|adoc))?$/i;
