import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { RedditClient, RedditError } from "./reddit.js";
import { formatComments, formatListing, formatPost, formatSubreddit, formatUser } from "./format.js";

const text = (t: string) => ({ content: [{ type: "text" as const, text: t }] });
const fail = (e: unknown) => ({
  isError: true,
  content: [{ type: "text" as const, text: e instanceof RedditError ? e.message : `Error: ${(e as Error).message}` }],
});
const wrap = (fn: () => Promise<string>) => fn().then(text, fail);

/** Accepts a post id ("1yb2j3z"), "t3_1yb2j3z", or a full reddit URL. */
export function parsePostId(input: string): { id: string; subreddit?: string } {
  const m = input.match(/\/r\/([^/]+)\/comments\/([a-z0-9]+)/i);
  if (m) return { subreddit: m[1], id: m[2] };
  return { id: input.replace(/^t3_/, "").trim() };
}

export function buildServer(reddit: RedditClient): McpServer {
  const server = new McpServer({ name: "reddit-mcp", version: "0.1.0" });
  const sort = z.enum(["hot", "new", "top", "rising", "controversial"]).default("hot");
  const timeFilter = z.enum(["hour", "day", "week", "month", "year", "all"]).optional();
  const limit = z.number().int().min(1).max(100).default(10);

  server.tool(
    "search_reddit",
    "Search Reddit posts. Optionally restrict to one subreddit. Returns title, score, comment count, permalink and id for each hit.",
    {
      query: z.string().describe("Search query; supports Reddit operators like author:, flair:, selftext:"),
      subreddit: z.string().optional().describe("Limit to this subreddit (no r/ prefix)"),
      sort: z.enum(["relevance", "hot", "top", "new", "comments"]).default("relevance"),
      time: timeFilter.describe("Time window (applies to relevance/top/comments)"),
      limit,
      after: z.string().optional().describe("Pagination cursor from a previous result"),
    },
    ({ query, subreddit, sort, time, limit, after }) =>
      wrap(async () =>
        formatListing(
          await reddit.get(subreddit ? `/r/${subreddit}/search` : "/search", {
            q: query, sort, t: time, limit, after, restrict_sr: subreddit ? "on" : undefined,
          }),
          { body: true },
        ),
      ),
  );

  server.tool(
    "get_subreddit_posts",
    "List posts from a subreddit by hot/new/top/rising/controversial.",
    {
      subreddit: z.string().describe("Subreddit name without r/"),
      sort,
      time: timeFilter.describe("Time window for top/controversial"),
      limit,
      after: z.string().optional(),
    },
    ({ subreddit, sort, time, limit, after }) =>
      wrap(async () => formatListing(await reddit.get(`/r/${subreddit}/${sort}`, { t: time, limit, after }), { body: true })),
  );

  server.tool(
    "get_post",
    "Read a post in full with its comment tree. Accepts a post id or a full reddit.com URL.",
    {
      post: z.string().describe("Post id (e.g. 1yb2j3z) or full URL"),
      comment_sort: z.enum(["confidence", "top", "new", "controversial", "old", "qa"]).default("top"),
      max_comments: z.number().int().min(0).max(500).default(50),
      max_depth: z.number().int().min(0).max(10).default(3),
      max_comment_chars: z.number().int().min(100).max(10000).default(1200),
    },
    ({ post, comment_sort, max_comments, max_depth, max_comment_chars }) =>
      wrap(async () => {
        const { id, subreddit } = parsePostId(post);
        const path = subreddit ? `/r/${subreddit}/comments/${id}` : `/comments/${id}`;
        const [postListing, commentListing] = await reddit.get(path, {
          sort: comment_sort, limit: Math.max(max_comments, 1), depth: max_depth + 1,
        });
        const p = postListing.data.children[0].data;
        const comments = formatComments(commentListing.data.children, {
          maxDepth: max_depth, maxComments: max_comments, maxChars: max_comment_chars,
        });
        return `${formatPost(p, { body: true, maxBody: 12000 })}\n\n## Comments (sorted by ${comment_sort})\n${comments || "(none)"}`;
      }),
  );

  server.tool(
    "get_subreddit_info",
    "Get a subreddit's description and subscriber count.",
    { subreddit: z.string() },
    ({ subreddit }) => wrap(async () => formatSubreddit((await reddit.get(`/r/${subreddit}/about`)).data)),
  );

  server.tool(
    "search_subreddits",
    "Find subreddits by topic keyword.",
    { query: z.string(), limit: z.number().int().min(1).max(25).default(10) },
    ({ query, limit }) =>
      wrap(async () => {
        const r = await reddit.get("/subreddits/search", { q: query, limit });
        const items = r.data.children.map((c: any) => c.data);
        return items.length
          ? items.map((d: any) => `r/${d.display_name} (${d.subscribers?.toLocaleString?.()} subs) — ${d.public_description?.slice(0, 160) ?? ""}`).join("\n")
          : "No subreddits found.";
      }),
  );

  server.tool(
    "get_user",
    "Get a Reddit user's profile, plus optionally their recent posts or comments.",
    {
      username: z.string().describe("Username without u/"),
      include: z.enum(["none", "submitted", "comments"]).default("none"),
      limit: z.number().int().min(1).max(50).default(10),
    },
    ({ username, include, limit }) =>
      wrap(async () => {
        let out = formatUser((await reddit.get(`/user/${username}/about`)).data);
        if (include === "submitted") out += "\n\n## Recent posts\n" + formatListing(await reddit.get(`/user/${username}/submitted`, { limit }));
        if (include === "comments") {
          const r = await reddit.get(`/user/${username}/comments`, { limit });
          out += "\n\n## Recent comments\n" + formatComments(r.data.children, { maxDepth: 0, maxComments: limit, maxChars: 600 });
        }
        return out;
      }),
  );

  return server;
}
