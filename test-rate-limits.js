/**
 * Exercise github_get_rate_limits and github_read_file over MCP stdio (needs GITHUB_TOKEN).
 */
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const entry = join(__dirname, 'dist', 'index.js');

const server = spawn('node', [entry], {
  stdio: ['pipe', 'pipe', 'pipe'],
  env: { ...process.env },
});

let buf = '';
server.stdout.on('data', (chunk) => {
  buf += chunk.toString();
  const lines = buf.split('\n');
  buf = lines.pop() ?? '';
  for (const line of lines) {
    if (!line.trim()) continue;
    try {
      const msg = JSON.parse(line);
      const text = msg.result?.content?.[0]?.text;
      if (text) {
        console.log('Response:', JSON.stringify(JSON.parse(text), null, 2));
      }
    } catch {
      /* ignore non-matching lines */
    }
  }
});

server.stderr.on('data', (d) => process.stderr.write(d));

function send(obj) {
  server.stdin.write(JSON.stringify(obj) + '\n');
}

send({
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2024-11-05',
    capabilities: {},
    clientInfo: { name: 'test-rate-limits', version: '1.0.0' },
  },
});

setTimeout(() => {
  send({ jsonrpc: '2.0', method: 'notifications/initialized' });
}, 50);

setTimeout(() => {
  send({
    jsonrpc: '2.0',
    id: 2,
    method: 'tools/call',
    params: { name: 'github_get_rate_limits', arguments: {} },
  });
}, 100);

setTimeout(() => {
  send({
    jsonrpc: '2.0',
    id: 3,
    method: 'tools/call',
    params: {
      name: 'github_read_file',
      arguments: {
        owner: 'anthropics',
        repo: 'anthropic-sdk-typescript',
        path: 'package.json',
      },
    },
  });
}, 200);

setTimeout(() => {
  server.kill();
}, 4000);
