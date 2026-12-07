# Reddit MCP

An MCP server that gives AI agents (Claude Code, Claude Desktop, custom bots) a fast, structured way to read Reddit: search, subreddit feeds, full posts with comment trees, subreddit discovery and user profiles. Output is compacted into LLM-friendly text instead of raw Reddit JSON, so research agents burn far fewer tokens than with generic web search.

## Tools

| Tool | What it does |
|---|---|
| `search_reddit` | Search all of Reddit or one subreddit (sort, time window, pagination) |
| `get_subreddit_posts` | hot / new / top / rising / controversial feed |
| `get_post` | One post plus its comment tree. Accepts an id or a full URL; limits on depth, count and length |
| `get_subreddit_info` | Description and subscriber count |
| `search_subreddits` | Find communities by topic |
| `get_user` | Profile, optionally recent posts or comments |

Read-only. Nothing is ever posted to Reddit.

## Install

```bash
git clone https://github.com/sky2464/Reddit-MCP.git
cd Reddit-MCP
npm install      # also builds to dist/
npm test
```

## Authentication (recommended)

Reddit frequently blocks anonymous requests (HTTP 403), especially from cloud or datacenter IPs. The reliable path is a free Reddit "script" app using the official API (app-only, no Reddit login needed):

1. Go to https://www.reddit.com/prefs/apps and click **create another app**.
2. Choose type **script**, any name, redirect URI `http://localhost`.
3. Copy the client id (under the app name) and the secret.
4. Pass them as `REDDIT_CLIENT_ID` and `REDDIT_CLIENT_SECRET` (examples below).

Without them the server falls back to Reddit's public `.json` endpoints and may get 403s. It prints which mode it is in to stderr on start.

Optional: `REDDIT_USER_AGENT` to set your own descriptive User-Agent (Reddit asks for one that identifies your app).

## Add to an MCP client

**Claude Code**

```bash
claude mcp add reddit \
  -e REDDIT_CLIENT_ID=your_id -e REDDIT_CLIENT_SECRET=your_secret \
  -- node /absolute/path/to/Reddit-MCP/dist/src/index.js
```

**Claude Desktop / any JSON-config client** (`claude_desktop_config.json`, `.mcp.json`, etc.)

```json
{
  "mcpServers": {
    "reddit": {
      "command": "node",
      "args": ["/absolute/path/to/Reddit-MCP/dist/src/index.js"],
      "env": {
        "REDDIT_CLIENT_ID": "your_id",
        "REDDIT_CLIENT_SECRET": "your_secret"
      }
    }
  }
}
```

**A custom researcher bot**: any MCP SDK works with a stdio transport; spawn `node dist/src/index.js` with the env vars above and call the tools by name.

## Example prompts

- "Search r/ClaudeCode for MCP server recommendations from the last month and summarize the consensus."
- "Read this thread and list the top objections in the comments: <reddit url>"
- "Find subreddits about home espresso, then show the top posts this year in the biggest one."

## Development

```bash
npm run build   # compile TypeScript
npm test        # build + run tests (uses a local mock Reddit server, no network)
```

Environment overrides for testing: `REDDIT_PUBLIC_BASE`, `REDDIT_OAUTH_BASE`, `REDDIT_TOKEN_URL`.

## Notes

Respect Reddit's API terms and rate limits. The client retries briefly on HTTP 429.

MIT licensed.
