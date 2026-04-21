import { createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import * as fs from 'fs/promises';
import type { AuditEntry } from '../types.js';

/** Deterministic JSON for signing (sorted object keys at every depth). */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return '[' + value.map((v) => stableStringify(v)).join(',') + ']';
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  const pairs = keys.map((k) => JSON.stringify(k) + ':' + stableStringify(obj[k]));
  return '{' + pairs.join(',') + '}';
}

export function auditPayloadForSigning(entry: Omit<AuditEntry, 'signature'>): string {
  const payload = {
    timestamp: entry.timestamp,
    tool: entry.tool,
    params: entry.params,
    success: entry.success,
    error: entry.error ?? null,
    rate_limit: entry.rate_limit ?? null,
  };
  return stableStringify(payload);
}

/** Pre–Phase C entries were signed without a `rate_limit` field in the payload. */
function legacyAuditPayloadForSigning(entry: Omit<AuditEntry, 'signature'>): string {
  const payload = {
    timestamp: entry.timestamp,
    tool: entry.tool,
    params: entry.params,
    success: entry.success,
    error: entry.error ?? null,
  };
  return stableStringify(payload);
}

export class AuditSigner {
  private readonly privateKeyPem: string;
  private _publicKeyPem: string | null = null;
  private _publicSpkiDerB64: string | null = null;

  constructor(privateKeyPem: string) {
    this.privateKeyPem = privateKeyPem;
  }

  static async fromEnv(): Promise<AuditSigner | null> {
    const path = process.env.AUDIT_ED25519_PRIVATE_KEY_PATH?.trim();
    if (path) {
      const pem = await fs.readFile(path, 'utf-8');
      return new AuditSigner(pem.trim());
    }
    const inline = process.env.AUDIT_ED25519_PRIVATE_KEY?.trim();
    if (inline) {
      const pem = inline.includes('BEGIN') ? inline.replace(/\\n/g, '\n') : inline;
      return new AuditSigner(pem.trim());
    }
    return null;
  }

  get publicKeyPem(): string {
    if (!this._publicKeyPem) {
      const privateKey = createPrivateKey(this.privateKeyPem);
      const publicKey = createPublicKey(privateKey);
      this._publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
    }
    return this._publicKeyPem;
  }

  /** SPKI DER, base64 (no PEM headers). */
  get publicSpkiDerBase64(): string {
    if (!this._publicSpkiDerB64) {
      const privateKey = createPrivateKey(this.privateKeyPem);
      const publicKey = createPublicKey(privateKey);
      const der = publicKey.export({ type: 'spki', format: 'der' }) as Buffer;
      this._publicSpkiDerB64 = der.toString('base64');
    }
    return this._publicSpkiDerB64;
  }

  signEntry(entry: Omit<AuditEntry, 'signature'>): string {
    const message = auditPayloadForSigning(entry);
    const privateKey = createPrivateKey(this.privateKeyPem);
    const sig = sign(null, Buffer.from(message, 'utf8'), privateKey);
    return sig.toString('base64');
  }

  static verify(
    entry: AuditEntry,
    publicKeyPem: string
  ): { ok: boolean; reason?: string } {
    const { signature, ...rest } = entry;
    if (!signature) {
      return { ok: false, reason: 'missing signature' };
    }
    let sigBuf: Buffer;
    try {
      sigBuf = Buffer.from(signature, 'base64');
    } catch {
      return { ok: false, reason: 'invalid signature encoding' };
    }
    const publicKey = createPublicKey(publicKeyPem);
    let message = auditPayloadForSigning(rest);
    let ok = verify(null, Buffer.from(message, 'utf8'), publicKey, sigBuf);
    if (!ok && rest.rate_limit === undefined) {
      message = legacyAuditPayloadForSigning(rest);
      ok = verify(null, Buffer.from(message, 'utf8'), publicKey, sigBuf);
    }
    return ok ? { ok: true } : { ok: false, reason: 'signature mismatch' };
  }
}
