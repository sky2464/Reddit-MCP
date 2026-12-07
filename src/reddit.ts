// Minimal Reddit client. Uses Reddit's official OAuth API when REDDIT_CLIENT_ID /
// REDDIT_CLIENT_SECRET are set (recommended, reliable), otherwise falls back to
// Reddit's public .json endpoints, which Reddit may block for some IPs.

export interface RedditConfig {
  clientId?: string;
  clientSecret?: string;
  userAgent: string;
  publicBase: string; // e.g. https://www.reddit.com
  oauthBase: string; // e.g. https://oauth.reddit.com
  tokenUrl: string; // e.g. https://www.reddit.com/api/v1/access_token
}

export function configFromEnv(env = process.env): RedditConfig {
  return {
    clientId: env.REDDIT_CLIENT_ID || undefined,
    clientSecret: env.REDDIT_CLIENT_SECRET || undefined,
    userAgent: env.REDDIT_USER_AGENT || "reddit-mcp/0.1.0 (MCP server for research)",
    publicBase: env.REDDIT_PUBLIC_BASE || "https://www.reddit.com",
    oauthBase: env.REDDIT_OAUTH_BASE || "https://oauth.reddit.com",
    tokenUrl: env.REDDIT_TOKEN_URL || "https://www.reddit.com/api/v1/access_token",
  };
}

export class RedditError extends Error {}

export class RedditClient {
  private token?: { value: string; expiresAt: number };

  constructor(private cfg: RedditConfig) {}

  get authenticated(): boolean {
    return !!(this.cfg.clientId && this.cfg.clientSecret);
  }

  private async getToken(): Promise<string> {
    if (this.token && this.token.expiresAt > Date.now() + 30_000) return this.token.value;
    const basic = Buffer.from(`${this.cfg.clientId}:${this.cfg.clientSecret}`).toString("base64");
    const res = await fetch(this.cfg.tokenUrl, {
      method: "POST",
      headers: {
        Authorization: `Basic ${basic}`,
        "User-Agent": this.cfg.userAgent,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: "grant_type=client_credentials",
    });
    if (!res.ok) throw new RedditError(`Reddit auth failed (${res.status}). Check REDDIT_CLIENT_ID / REDDIT_CLIENT_SECRET.`);
    const json = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!json.access_token) throw new RedditError("Reddit auth response had no access_token.");
    this.token = { value: json.access_token, expiresAt: Date.now() + (json.expires_in ?? 3600) * 1000 };
    return json.access_token;
  }

  /** GET a Reddit listing/thing. `path` like "/r/foo/hot" (no .json). */
  async get(path: string, params: Record<string, string | number | undefined> = {}): Promise<any> {
    const qs = new URLSearchParams({ raw_json: "1" });
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") qs.set(k, String(v));
    const headers: Record<string, string> = { "User-Agent": this.cfg.userAgent, Accept: "application/json" };
    let url: string;
    if (this.authenticated) {
      headers.Authorization = `Bearer ${await this.getToken()}`;
      url = `${this.cfg.oauthBase}${path}?${qs}`;
    } else {
      url = `${this.cfg.publicBase}${path}.json?${qs}`;
    }
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(url, { headers });
      if (res.status === 429 && attempt < 2) {
        const wait = Math.min(Number(res.headers.get("retry-after")) || 2, 10);
        await new Promise((r) => setTimeout(r, wait * 1000));
        continue;
      }
      if (res.status === 403 || res.status === 401) {
        throw new RedditError(
          `Reddit returned ${res.status}. ` +
            (this.authenticated
              ? "The subreddit/user may be private or banned."
              : "Reddit often blocks unauthenticated requests. Set REDDIT_CLIENT_ID and REDDIT_CLIENT_SECRET (free 'script' app at https://www.reddit.com/prefs/apps) to use the official API."),
        );
      }
      if (res.status === 404) throw new RedditError("Not found (404). Check the subreddit, user or post id.");
      if (!res.ok) throw new RedditError(`Reddit returned HTTP ${res.status}.`);
      return res.json();
    }
  }
}
