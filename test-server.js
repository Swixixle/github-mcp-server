/**
 * Smoke test: spawn the MCP server and list tools over stdio (JSON-RPC per line).
 * Requires GITHUB_TOKEN in the environment (see .env or export before running).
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

let requestId = 0;
function nextId() {
  return ++requestId;
}

function send(message) {
  server.stdin.write(JSON.stringify(message) + '\n');
}

const pending = new Map();

const rl = createInterface({ input: server.stdout });
rl.on('line', (line) => {
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    console.error('Non-JSON stdout line:', line);
    return;
  }
  if (msg.id !== undefined && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  } else {
    console.log('STDOUT (untracked):', line);
  }
});

server.stderr.on('data', (data) => {
  process.stderr.write(data);
});

function request(method, params = {}) {
  const id = nextId();
  const payload = { jsonrpc: '2.0', id, method, params };
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`Timeout waiting for response to ${method} (id=${id})`));
    }, 5000);
    pending.set(id, (response) => {
      clearTimeout(t);
      if (response.error) {
        reject(new Error(response.error.message || JSON.stringify(response.error)));
      } else {
        resolve(response.result);
      }
    });
    send(payload);
  });
}

function notify(method, params) {
  send({ jsonrpc: '2.0', method, params });
}

async function main() {
  await request('initialize', {
    protocolVersion: '2024-11-05',
    capabilities: {},
    clientInfo: { name: 'test-server', version: '1.0.0' },
  });
  notify('notifications/initialized');
  const list = await request('tools/list', {});
  const names = (list.tools || []).map((t) => t.name);
  console.log('\n--- tools/list OK ---');
  console.log('Tool count:', names.length);
  console.log('Tools:', names.join(', '));
  if (names.length !== 14) {
    console.error('Expected 14 tools, got', names.length);
    process.exitCode = 1;
  }

  if (process.env.AUDIT_ED25519_PRIVATE_KEY_PATH || process.env.AUDIT_ED25519_PRIVATE_KEY) {
    const callResult = await request('tools/call', {
      name: 'github_get_audit_public_key',
      arguments: {},
    });
    const text = callResult?.content?.[0]?.text;
    if (!text || !text.includes('publicKeyPem')) {
      console.error('tools/call github_get_audit_public_key: unexpected result', callResult);
      process.exitCode = 1;
    } else {
      console.log('\n--- github_get_audit_public_key OK (audit line should exist) ---');
    }
  }
}

let shuttingDown = false;
server.on('exit', (code, signal) => {
  if (shuttingDown) return;
  if (signal) process.exitCode = 1;
  else if (code !== 0 && code !== null) process.exitCode = code;
});

main()
  .catch((err) => {
    console.error('Smoke test failed:', err);
    process.exitCode = 1;
  })
  .finally(() => {
    shuttingDown = true;
    server.kill();
  });
