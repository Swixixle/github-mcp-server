#!/usr/bin/env node
/**
 * Verify Ed25519 signatures on audit.jsonl entries.
 *
 * Usage:
 *   npm run verify-audit -- --public-key logs/audit-ed25519-public.pem logs/audit.jsonl
 *
 * Or pass PEM via env:
 *   AUDIT_PUBLIC_KEY_PEM="$(cat logs/audit-ed25519-public.pem)" npm run verify-audit -- logs/audit.jsonl
 */
import { readFile, stat } from 'node:fs/promises';
import { AuditSigner } from '../dist/audit/signer.js';

function parseArgs(argv) {
  const out = { publicKeyPath: null, publicKeyPem: process.env.AUDIT_PUBLIC_KEY_PEM || null, files: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--public-key' || a === '--public-key-path') {
      out.publicKeyPath = argv[++i];
    } else if (!a.startsWith('-')) {
      out.files.push(a);
    } else {
      console.error('Unknown flag:', a);
      process.exit(2);
    }
  }
  return out;
}

async function main() {
  const { publicKeyPath, publicKeyPem: envPem, files } = parseArgs(process.argv.slice(2));
  let publicKeyPem = envPem;
  if (publicKeyPath) {
    publicKeyPem = await readFile(publicKeyPath, 'utf-8');
  }
  if (!publicKeyPem?.trim()) {
    console.error(
      'Provide --public-key path/to/public.pem or set AUDIT_PUBLIC_KEY_PEM (SPKI PEM from github_get_audit_public_key or generate-audit-key output).'
    );
    process.exit(2);
  }
  const pem = publicKeyPem.includes('BEGIN') ? publicKeyPem.trim() : publicKeyPem.replace(/\\n/g, '\n').trim();

  if (files.length === 0) {
    console.error('Usage: verify-audit.js --public-key <public.pem> <audit.jsonl> [...]');
    process.exit(2);
  }

  let total = 0;
  let failed = 0;

  for (const file of files) {
    try {
      await stat(file);
    } catch {
      console.error(`Skip (not found): ${file}`);
      continue;
    }
    const raw = await readFile(file, 'utf-8');
    const lines = raw.trim() ? raw.trim().split('\n') : [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      let entry;
      try {
        entry = JSON.parse(line);
      } catch (e) {
        console.error(`${file}:${i + 1}: invalid JSON`);
        failed++;
        total++;
        continue;
      }
      total++;
      const v = AuditSigner.verify(entry, pem);
      if (!v.ok) {
        console.error(`${file}:${i + 1}: FAIL ${v.reason || 'verify'}`);
        failed++;
      }
    }
  }

  console.error(`Verified ${total} entries, ${failed} failed.`);
  if (failed > 0) process.exit(1);
  console.error('All signatures OK.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
