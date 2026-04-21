import { AuditEntry } from '../types.js';
import * as fs from 'fs/promises';
import * as path from 'path';
import type { AuditSigner } from './signer.js';

export class AuditLogger {
  private logPath: string;
  private signer: AuditSigner | null;
  private warnedUnsigned = false;

  constructor(logDir: string = './logs', signer: AuditSigner | null = null) {
    this.logPath = path.join(logDir, 'audit.jsonl');
    this.signer = signer;
  }

  async initialize() {
    const dir = path.dirname(this.logPath);
    await fs.mkdir(dir, { recursive: true });
  }

  async append(entry: AuditEntry) {
    await this.initialize();
    if (this.signer) {
      const { signature: _, ...rest } = entry;
      entry.signature = this.signer.signEntry(rest);
    } else if (!this.warnedUnsigned) {
      this.warnedUnsigned = true;
      console.error(
        '[audit] Ed25519 signing disabled; set AUDIT_ED25519_PRIVATE_KEY_PATH or AUDIT_ED25519_PRIVATE_KEY'
      );
    }
    const line = JSON.stringify(entry) + '\n';
    await fs.appendFile(this.logPath, line, 'utf-8');
  }

  async getRecent(limit: number = 100): Promise<AuditEntry[]> {
    try {
      const content = await fs.readFile(this.logPath, 'utf-8');
      const lines = content.trim().split('\n');
      return lines.slice(-limit).map((line) => JSON.parse(line) as AuditEntry);
    } catch {
      return [];
    }
  }
}
