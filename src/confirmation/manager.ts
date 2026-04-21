import * as crypto from 'node:crypto';

export interface PendingWrite {
  id: string;
  timestamp: number;
  tool: string;
  params: Record<string, unknown>;
  expiresAt: number;
}

export class ConfirmationManager {
  private pending = new Map<string, PendingWrite>();
  private readonly ttlMs = 5 * 60 * 1000;

  createPending(tool: string, params: Record<string, unknown>): string {
    this.cleanupExpired();
    const id = crypto.randomBytes(16).toString('hex');
    this.pending.set(id, {
      id,
      timestamp: Date.now(),
      tool,
      params,
      expiresAt: Date.now() + this.ttlMs,
    });
    return id;
  }

  confirm(id: string): PendingWrite | null {
    this.cleanupExpired();
    const pending = this.pending.get(id);
    if (!pending) {
      return null;
    }
    if (pending.expiresAt < Date.now()) {
      this.pending.delete(id);
      return null;
    }
    this.pending.delete(id);
    return pending;
  }

  listPending(): PendingWrite[] {
    this.cleanupExpired();
    return Array.from(this.pending.values());
  }

  private cleanupExpired(): void {
    const now = Date.now();
    for (const [id, p] of this.pending.entries()) {
      if (p.expiresAt < now) {
        this.pending.delete(id);
      }
    }
  }
}
