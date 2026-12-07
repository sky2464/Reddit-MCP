// Turn Reddit's verbose JSON into compact, LLM-friendly text.

const iso = (utc: number) => new Date(utc * 1000).toISOString().slice(0, 16).replace("T", " ") + "Z";

export function truncate(s: string, max: number): string {
  return s.length > max ? s.slice(0, max) + `… [truncated ${s.length - max} chars]` : s;
}

export function formatPost(d: any, opts: { body?: boolean; maxBody?: number } = {}): string {
  const lines = [
    `# ${d.title}`,
    `r/${d.subreddit} · u/${d.author} · ${iso(d.created_utc)} · ${d.score} pts (${Math.round((d.upvote_ratio ?? 0) * 100)}% up) · ${d.num_comments} comments`,
    `id: ${d.id} · https://www.reddit.com${d.permalink}`,
  ];
  if (d.link_flair_text) lines.push(`flair: ${d.link_flair_text}`);
  if (!d.is_self && d.url) lines.push(`link: ${d.url}`);
  if (opts.body && d.selftext) lines.push("", truncate(d.selftext, opts.maxBody ?? 6000));
  return lines.join("\n");
}

export interface CommentOpts {
  maxDepth: number;
  maxComments: number;
  maxChars: number;
}

/** Flatten a comment tree into indented text, respecting limits. */
export function formatComments(children: any[], opts: CommentOpts): string {
  const out: string[] = [];
  let count = 0;
  let more = 0;
  const walk = (nodes: any[], depth: number) => {
    for (const n of nodes) {
      if (n.kind === "more") {
        more += n.data?.count ?? 0;
        continue;
      }
      if (n.kind !== "t1") continue;
      if (count >= opts.maxComments || depth > opts.maxDepth) {
        more += 1;
        continue;
      }
      count++;
      const d = n.data;
      const pad = "  ".repeat(depth);
      const body = truncate(String(d.body ?? "").replace(/\n+/g, "\n" + pad + "  "), opts.maxChars);
      out.push(`${pad}- u/${d.author} (${d.score} pts, ${iso(d.created_utc)}) [${d.id}]: ${body}`);
      if (d.replies && d.replies.data) walk(d.replies.data.children, depth + 1);
    }
  };
  walk(children, 0);
  if (more) out.push(`\n(${more} more comments not shown)`);
  return out.join("\n");
}

export function formatListing(listing: any, opts: { body?: boolean } = {}): string {
  const items = (listing?.data?.children ?? []).filter((c: any) => c.kind === "t3");
  if (!items.length) return "No posts found.";
  const text = items
    .map((c: any, i: number) => `${i + 1}. ` + formatPost(c.data, { body: opts.body, maxBody: 400 }).replace(/\n/g, "\n   "))
    .join("\n\n");
  const after = listing.data.after;
  return after ? `${text}\n\nnext page cursor (after): ${after}` : text;
}

export function formatSubreddit(d: any): string {
  return [
    `# r/${d.display_name} — ${d.title}`,
    `${d.subscribers?.toLocaleString?.() ?? d.subscribers} subscribers · created ${iso(d.created_utc)} · ${d.over18 ? "NSFW" : "SFW"}`,
    "",
    truncate(d.public_description || d.description || "", 1500),
  ].join("\n");
}

export function formatUser(d: any): string {
  return [
    `# u/${d.name}`,
    `link karma ${d.link_karma} · comment karma ${d.comment_karma} · account created ${iso(d.created_utc)}`,
    d.subreddit?.public_description ? `bio: ${d.subreddit.public_description}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}
