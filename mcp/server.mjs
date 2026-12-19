#!/usr/bin/env node
// DeepView MCP server: exposes the browser tools to any MCP client over stdio,
// with no dependencies. The tools' definitions are imported from the extension
// itself, so both sides always agree.
//
// It also runs a small localhost bridge (127.0.0.1) that the DeepView side
// panel connects to. Tool calls are executed by the panel through the same
// tool runner as the voice assistant: the action mode, approvals, risky-action
// rule and blocked-sites list apply unchanged. Keep the side panel open.
//
// Usage (in an MCP client's config):
//   command: node
//   args: ["/path/to/DeepView/mcp/server.mjs"]
//   env: { "DEEPVIEW_TOKEN": "<pairing token from DeepView Settings>", "DEEPVIEW_PORT": "17373" }
//
// Logs go to stderr only; stdout is the MCP JSON-RPC stream.

import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { TOOL_DECLARATIONS } from '../lib/tools.js';

const VERSION = '1.0.0';
const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const token = process.env.DEEPVIEW_TOKEN || arg('token') || '';
const port = Number(process.env.DEEPVIEW_PORT || arg('port') || 17373);

if (!token) {
  console.error('DeepView MCP: set DEEPVIEW_TOKEN to the pairing token from DeepView Settings → MCP bridge.');
  process.exit(2);
}
if (!Number.isInteger(port) || port < 1024 || port > 65535) {
  console.error(`DeepView MCP: invalid DEEPVIEW_PORT "${port}".`);
  process.exit(2);
}

// ---- tool schemas ---------------------------------------------------------
// The extension describes tool parameters in the Gemini schema (types in
// capitals; OBJECT, STRING, ...). MCP takes JSON Schema, which is the same
// shape in lower case.
const TYPES = { OBJECT: 'object', STRING: 'string', INTEGER: 'integer', NUMBER: 'number', BOOLEAN: 'boolean', ARRAY: 'array' };

function toJsonSchema(node) {
  if (Array.isArray(node)) return node.map(toJsonSchema);
  if (!node || typeof node !== 'object') return node;
  const out = {};
  for (const [key, value] of Object.entries(node)) {
    if (key === 'type' && typeof value === 'string') out.type = TYPES[value] || value.toLowerCase();
    else if (key === 'properties' && value && typeof value === 'object') {
      out.properties = Object.fromEntries(Object.entries(value).map(([name, schema]) => [name, toJsonSchema(schema)]));
    } else if (key === 'items') out.items = toJsonSchema(value);
    else out[key] = value;
  }
  return out;
}

const TOOLS = TOOL_DECLARATIONS.map((tool) => ({
  name: tool.name,
  description: tool.description,
  inputSchema: toJsonSchema(tool.parameters) || { type: 'object', properties: {} },
}));

// ---- bridge to the extension ----------------------------------------------
const waiters = [];
const queue = [];
const inflight = new Map();
let lastPoll = 0;
let busy = false; // the extension is running a tool call (possibly waiting for an approval click)

function json(res, status, body) {
  if (res.writableEnded) return;
  const text = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text) });
  res.end(text);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) reject(new Error('Request body is too large.'));
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (error) {
        reject(error);
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const given = req.headers['x-deepview-token'] || url.searchParams.get('token') || '';
  if (given !== token) {
    res.writeHead(403);
    res.end('forbidden');
    return;
  }

  // The panel long-polls for the next tool call.
  if (req.method === 'GET' && url.pathname === '/poll') {
    lastPoll = Date.now();
    const command = queue.shift();
    if (command) {
      json(res, 200, command);
      return;
    }
    let waiter;
    const cleanup = () => {
      const index = waiters.indexOf(waiter);
      if (index >= 0) waiters.splice(index, 1);
      clearTimeout(waiter.timer);
    };
    waiter = {
      res,
      cleanup,
      timer: setTimeout(() => {
        cleanup();
        if (!res.writableEnded) {
          res.writeHead(204);
          res.end();
        }
      }, 20000),
    };
    waiters.push(waiter);
    req.on('close', cleanup);
    return;
  }

  // The panel reports the result of a tool call.
  if (req.method === 'POST' && url.pathname === '/result') {
    lastPoll = Date.now();
    busy = false;
    readBody(req)
      .then((body) => {
        const entry = inflight.get(body.id);
        if (entry) {
          inflight.delete(body.id);
          entry.resolve(body);
        }
        json(res, 200, { ok: true });
      })
      .catch(() => {
        res.writeHead(400);
        res.end('bad request');
      });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/health') {
    json(res, 200, { ok: true, connected: busy || Date.now() - lastPoll < 45000 });
    return;
  }

  res.writeHead(404);
  res.end();
});

server.on('error', (error) => {
  console.error(`DeepView MCP: could not listen on 127.0.0.1:${port}: ${error.message}`);
  process.exit(1);
});

function deliver(command) {
  busy = true;
  const index = waiters.findIndex((waiter) => !waiter.res.writableEnded);
  if (index < 0) {
    queue.push(command);
    return;
  }
  const [waiter] = waiters.splice(index, 1);
  waiter.cleanup();
  json(waiter.res, 200, command);
}

function runTool(name, args, timeoutMs = 180000) {
  return new Promise((resolve, reject) => {
    if (!busy && Date.now() - lastPoll > 45000) {
      reject(new Error('DeepView is not connected. Open the side panel and turn on Settings → MCP bridge with the same port and pairing token.'));
      return;
    }
    const id = randomUUID();
    const timer = setTimeout(() => {
      inflight.delete(id);
      busy = false;
      const index = queue.findIndex((command) => command.id === id);
      if (index >= 0) queue.splice(index, 1);
      reject(new Error(`DeepView did not answer within ${Math.round(timeoutMs / 1000)} seconds.`));
    }, timeoutMs);
    inflight.set(id, {
      resolve: (message) => {
        clearTimeout(timer);
        resolve(message);
      },
    });
    deliver({ id, tool: name, args: args || {} });
  });
}

// ---- MCP over stdio --------------------------------------------------------
function send(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

async function handleMessage(message) {
  const { id, method, params } = message;
  const notification = id === undefined || id === null;

  if (method === 'initialize') {
    send({
      jsonrpc: '2.0',
      id,
      result: {
        // Echo the client's protocol version; MCP clients tolerate any known date.
        protocolVersion: typeof params?.protocolVersion === 'string' ? params.protocolVersion : '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'deepview', version: VERSION },
      },
    });
    return;
  }
  if (method === 'notifications/initialized' || method === 'notifications/cancelled') return;
  if (method === 'ping') {
    if (!notification) send({ jsonrpc: '2.0', id, result: {} });
    return;
  }
  if (method === 'tools/list') {
    send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
    return;
  }
  if (method === 'tools/call') {
    const name = params?.name;
    const args = params?.arguments || {};
    if (!TOOLS.some((tool) => tool.name === name)) {
      send({
        jsonrpc: '2.0',
        id,
        result: { content: [{ type: 'text', text: `Unknown tool "${name}". Call tools/list to see the tools.` }], isError: true },
      });
      return;
    }
    try {
      const answer = await runTool(name, args);
      if (!answer.ok) {
        send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: String(answer.error || 'Cancelled.') }], isError: true } });
        return;
      }
      const response = answer.response || {};
      if (response.error) {
        send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: String(response.error) }], isError: true } });
        return;
      }
      send({
        jsonrpc: '2.0',
        id,
        result: { content: [{ type: 'text', text: JSON.stringify(response.result ?? {}) }], isError: false },
      });
    } catch (error) {
      send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: String(error.message || error) }], isError: true } });
    }
    return;
  }
  if (!notification) {
    send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } });
  }
}

let buffer = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buffer += chunk;
  let index;
  while ((index = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, index).trim();
    buffer = buffer.slice(index + 1);
    if (!line) continue;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
      continue;
    }
    handleMessage(message).catch((error) => {
      console.error('DeepView MCP:', error);
      if (message.id !== undefined && message.id !== null) {
        send({ jsonrpc: '2.0', id: message.id, error: { code: -32603, message: String(error.message || error) } });
      }
    });
  }
});

process.stdin.on('end', () => process.exit(0));

server.listen(port, '127.0.0.1', () => {
  console.error(`DeepView MCP: ${TOOLS.length} tools; bridge on 127.0.0.1:${port}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close();
    process.exit(0);
  });
}
