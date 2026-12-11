import { execFileSync } from "node:child_process";

export interface GitHubClientOptions {
  token?: string;
  /** Override for tests. */
  fetch?: typeof fetch;
  apiBase?: string;
}

export class GitHubError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/** Token from the environment, then from the GitHub CLI if it is installed and logged in. */
export function resolveToken(): string | undefined {
  const env = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (env) return env;
  try {
    const out = execFileSync("gh", ["auth", "token"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    return out || undefined;
  } catch {
    return undefined;
  }
}

export function createClient(opts: GitHubClientOptions = {}) {
  const f = opts.fetch ?? fetch;
  const base = opts.apiBase ?? "https://api.github.com";
  const headers: Record<string, string> = {
    accept: "application/vnd.github+json",
    "x-github-api-version": "2022-11-28",
    "user-agent": "contrib-radar",
  };
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;

  async function request(path: string, accept?: string): Promise<Response> {
    const res = await f(`${base}${path}`, { headers: accept ? { ...headers, accept } : headers });
    if (res.status === 403 || res.status === 429) {
      const remaining = res.headers.get("x-ratelimit-remaining");
      if (remaining === "0") {
        const reset = Number(res.headers.get("x-ratelimit-reset")) * 1000;
        const when = Number.isFinite(reset) ? new Date(reset).toLocaleTimeString() : "later";
        throw new GitHubError(
          `GitHub rate limit reached (resets at ${when}).${opts.token ? "" : " Set GITHUB_TOKEN or log in with `gh auth login` for 5000 requests/hour."}`,
          res.status,
        );
      }
    }
    return res;
  }

  return {
    async json<T>(path: string): Promise<T> {
      const res = await request(path);
      if (!res.ok) throw new GitHubError(`GET ${path} -> ${res.status}`, res.status);
      return (await res.json()) as T;
    },
    /** Returns null on 404. */
    async jsonOrNull<T>(path: string): Promise<T | null> {
      const res = await request(path);
      if (res.status === 404) return null;
      if (!res.ok) throw new GitHubError(`GET ${path} -> ${res.status}`, res.status);
      return (await res.json()) as T;
    },
    async raw(path: string): Promise<string | null> {
      const res = await request(path, "application/vnd.github.raw+json");
      if (res.status === 404) return null;
      if (!res.ok) throw new GitHubError(`GET ${path} -> ${res.status}`, res.status);
      return await res.text();
    },
  };
}

export type GitHubClient = ReturnType<typeof createClient>;
