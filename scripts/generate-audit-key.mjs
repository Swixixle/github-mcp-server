#!/usr/bin/env node
/**
 * Generate Ed25519 keypair for audit signing (writes PEM files under ./logs).
 *
 *   node scripts/generate-audit-key.mjs
 *
 * Then set in .env:
 *   AUDIT_ED25519_PRIVATE_KEY_PATH=logs/audit-ed25519-private.pem
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateKeyPairSync } from 'node:crypto';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const logDir = join(root, 'logs');

await mkdir(logDir, { recursive: true });

const { privateKey, publicKey } = generateKeyPairSync('ed25519');

const privPem = privateKey.export({ type: 'pkcs8', format: 'pem' });
const pubPem = publicKey.export({ type: 'spki', format: 'pem' });

const privPath = join(logDir, 'audit-ed25519-private.pem');
const pubPath = join(logDir, 'audit-ed25519-public.pem');

await writeFile(privPath, privPem, { mode: 0o600 });
await writeFile(pubPath, pubPem, { mode: 0o644 });

console.error('Wrote private key:', privPath);
console.error('Wrote public key: ', pubPath);
console.error('');
console.error('Add to .env:');
console.error(`AUDIT_ED25519_PRIVATE_KEY_PATH=${privPath}`);
