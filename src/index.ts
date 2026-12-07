#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { RedditClient, configFromEnv } from "./reddit.js";
import { buildServer } from "./server.js";

const reddit = new RedditClient(configFromEnv());
await buildServer(reddit).connect(new StdioServerTransport());
console.error(`reddit-mcp ready (${reddit.authenticated ? "OAuth API" : "public JSON, unauthenticated"})`);
