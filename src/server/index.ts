#!/usr/bin/env node
/**
 * Entry point. stdio MCP server + local viewer.
 * IMPORTANT: stdout belongs to the MCP protocol. Log with console.error only.
 */
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { buildMcpServer } from "./mcp.js";
import { startHttp } from "./http.js";

if (process.env.GLANCE_NO_HTTP !== "1") startHttp();
await buildMcpServer().connect(new StdioServerTransport());
