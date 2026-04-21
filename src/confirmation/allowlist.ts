import * as dotenv from 'dotenv';

dotenv.config();

export type WriteMode = 'allowlist' | 'confirm_all' | 'auto_all';

const MODES: WriteMode[] = ['allowlist', 'confirm_all', 'auto_all'];

function parseWriteMode(raw: string | undefined): WriteMode {
  if (!raw) return 'allowlist';
  const v = raw.trim() as WriteMode;
  return MODES.includes(v) ? v : 'allowlist';
}

export const WRITE_MODE: WriteMode = parseWriteMode(process.env.GITHUB_WRITE_MODE);

export const AUTO_APPROVE_LIST = new Set(
  (process.env.GITHUB_AUTO_APPROVE ||
    'github_create_issue,github_comment_on_issue,github_comment_on_pr,github_create_branch')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
);

export function requiresConfirmation(tool: string): boolean {
  switch (WRITE_MODE) {
    case 'auto_all':
      return false;
    case 'confirm_all':
      return true;
    case 'allowlist':
      return !AUTO_APPROVE_LIST.has(tool);
    default:
      return !AUTO_APPROVE_LIST.has(tool);
  }
}
