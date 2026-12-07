import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { AddressInfo } from "node:net";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { RedditClient } from "../src/reddit.js";
import { buildServer, parsePostId } from "../src/server.js";

const post = { id: "abc", title: "Hello", subreddit: "test", author: "bob", created_utc: 1700000000, score: 5, upvote_ratio: 0.9, num_comments: 2, permalink: "/r/test/comments/abc/hello/", selftext: "body text", is_self: true };
const comment = (id: string, body: string, replies: any = "") => ({ kind: "t1", data: { id, author: "al", score: 3, created_utc: 1700000100, body, replies } });

async function setup() {
  const seen: string[] = [];
  const srv = http.createServer((req, res) => {
    seen.push(req.url!);
    res.setHeader("content-type", "application/json");
    if (req.url!.includes("/comments/abc")) {
      res.end(JSON.stringify([
        { data: { children: [{ kind: "t3", data: post }] } },
        { data: { children: [comment("c1", "top\nlevel", { data: { children: [comment("c2", "nested")] } })] } },
      ]));
    } else if (req.url!.includes("/search")) {
      res.end(JSON.stringify({ data: { after: "t3_zzz", children: [{ kind: "t3", data: post }] } }));
    } else { res.statusCode = 403; res.end("{}"); }
  });
  await new Promise<void>((r) => srv.listen(0, r));
  const base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  const reddit = new RedditClient({ userAgent: "t", publicBase: base, oauthBase: base, tokenUrl: base });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await buildServer(reddit).connect(a);
  const client = new Client({ name: "t", version: "0" });
  await client.connect(b);
  return { client, srv, seen };
}

test("parsePostId handles ids and urls", () => {
  assert.deepEqual(parsePostId("t3_abc"), { id: "abc" });
  assert.deepEqual(parsePostId("https://www.reddit.com/r/ClaudeCode/comments/1yb2j3z/x/"), { subreddit: "ClaudeCode", id: "1yb2j3z" });
});

test("tools are listed, search and get_post work", async () => {
  const { client, srv, seen } = await setup();
  const tools = (await client.listTools()).tools.map((t) => t.name);
  assert.ok(["search_reddit", "get_post", "get_subreddit_posts", "get_user"].every((n) => tools.includes(n)));

  const s: any = await client.callTool({ name: "search_reddit", arguments: { query: "x", subreddit: "test" } });
  assert.match(s.content[0].text, /Hello/);
  assert.match(s.content[0].text, /t3_zzz/);
  assert.ok(seen[0].includes("restrict_sr=on"));

  const g: any = await client.callTool({ name: "get_post", arguments: { post: "https://www.reddit.com/r/test/comments/abc/hello/" } });
  assert.match(g.content[0].text, /body text/);
  assert.match(g.content[0].text, /- u\/al .*top\n.*level/s);
  assert.match(g.content[0].text, /\n  - u\/al .*nested/);
  srv.close();
});

test("403 gives a helpful error", async () => {
  const { client, srv } = await setup();
  const r: any = await client.callTool({ name: "get_subreddit_info", arguments: { subreddit: "x" } });
  assert.equal(r.isError, true);
  assert.match(r.content[0].text, /REDDIT_CLIENT_ID/);
  srv.close();
});
