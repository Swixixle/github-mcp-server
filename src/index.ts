import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import * as path from 'node:path';
import * as os from 'node:os';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { GitHubClient } from './github/client.js';
import { AuditLogger } from './audit/logger.js';
import { AuditSigner } from './audit/signer.js';
import { ConfirmationManager, type PendingWrite } from './confirmation/manager.js';
import { requiresConfirmation, WRITE_MODE } from './confirmation/allowlist.js';
import {
  readFileToolDefinition,
  listRepoTreeToolDefinition,
  searchCodeToolDefinition,
  getPRToolDefinition,
  listIssuesToolDefinition,
} from './tools/read.js';
import { getAuditPublicKeyToolDefinition, getRateLimitsToolDefinition } from './tools/audit.js';
import {
  createIssueToolDefinition,
  commentOnIssueToolDefinition,
  commentOnPRToolDefinition,
  createBranchToolDefinition,
  updateFileToolDefinition,
} from './tools/write.js';
import { confirmWriteToolDefinition, listPendingToolDefinition } from './tools/confirm.js';
import type { AuditEntry, RateLimitSnapshot } from './types.js';

const RATE_LIMIT_WARN_THRESHOLD = 100;

function attachRateLimitWarning<T>(
  result: T,
  snapshot: RateLimitSnapshot | null | undefined
): T | Record<string, unknown> {
  if (!snapshot || snapshot.remaining >= RATE_LIMIT_WARN_THRESHOLD) {
    return result as T;
  }
  const warning = `Low GitHub API quota: ${snapshot.remaining}/${snapshot.limit} remaining for ${snapshot.resource}; reset at Unix ${snapshot.reset}`;
  if (Array.isArray(result)) {
    return { _rateLimitWarning: warning, items: result };
  }
  if (result !== null && typeof result === 'object') {
    return { ...(result as Record<string, unknown>), _rateLimitWarning: warning };
  }
  return { _rateLimitWarning: warning, result };
}

function wrapAutoApprovedWrite(data: unknown): unknown {
  if (data !== null && typeof data === 'object' && !Array.isArray(data)) {
    return { ...data, _autoApproved: true, _writeMode: WRITE_MODE };
  }
  return { result: data, _autoApproved: true, _writeMode: WRITE_MODE };
}

async function runWriteWithPolicy(
  toolName: string,
  args: Record<string, unknown>,
  confirmationManager: ConfirmationManager,
  run: () => Promise<unknown>
): Promise<unknown> {
  if (requiresConfirmation(toolName)) {
    const confirmationId = confirmationManager.createPending(toolName, args);
    return {
      pending: true,
      confirmation_id: confirmationId,
      message: `This write requires confirmation. Call github_confirm_write with confirmation_id "${confirmationId}".`,
      tool: toolName,
      params: args,
      write_mode: WRITE_MODE,
      expires_in: '5 minutes',
    };
  }
  return wrapAutoApprovedWrite(await run());
}

async function executePendingWrite(
  github: GitHubClient,
  pending: PendingWrite
): Promise<unknown> {
  const raw = pending.params;
  switch (pending.tool) {
    case 'github_create_issue': {
      const { owner, repo, title, body, labels, assignees } = raw as {
        owner: string;
        repo: string;
        title: string;
        body?: string;
        labels?: string[];
        assignees?: string[];
      };
      return github.createIssue(owner, repo, title, body, labels, assignees);
    }
    case 'github_comment_on_issue': {
      const { owner, repo, issue_number, body } = raw as {
        owner: string;
        repo: string;
        issue_number: number;
        body: string;
      };
      return github.commentOnIssue(owner, repo, issue_number, body);
    }
    case 'github_comment_on_pr': {
      const { owner, repo, pull_number, body } = raw as {
        owner: string;
        repo: string;
        pull_number: number;
        body: string;
      };
      return github.commentOnPR(owner, repo, pull_number, body);
    }
    case 'github_create_branch': {
      const { owner, repo, branch, from_branch } = raw as {
        owner: string;
        repo: string;
        branch: string;
        from_branch?: string;
      };
      return github.createBranch(owner, repo, branch, from_branch);
    }
    case 'github_update_file': {
      const { owner, repo, path, content, message, branch, sha } = raw as {
        owner: string;
        repo: string;
        path: string;
        content: string;
        message: string;
        branch: string;
        sha?: string;
      };
      return github.updateFile(owner, repo, path, content, message, branch, sha);
    }
    default:
      throw new Error(`Unknown pending tool: ${pending.tool}`);
  }
}

function resolveLogDir(): string {
  if (process.env.GITHUB_MCP_LOG_DIR) return process.env.GITHUB_MCP_LOG_DIR;
  const xdg = process.env.XDG_STATE_HOME;
  const base = xdg && path.isAbsolute(xdg)
    ? xdg
    : path.join(os.homedir(), '.local', 'state');
  return path.join(base, 'github-mcp-server', 'logs');
}

async function main() {
  const signer = await AuditSigner.fromEnv();
  const audit = new AuditLogger(resolveLogDir(), signer);
  const github = new GitHubClient();
  const confirmationManager = new ConfirmationManager();

  console.error(`[github-mcp] GITHUB_WRITE_MODE=${WRITE_MODE}`);

  const instructions = [
    signer
      ? 'Audit log lines in logs/audit.jsonl are signed with Ed25519. Tool: github_get_audit_public_key.'
      : 'Audit signing optional; set AUDIT_ED25519_PRIVATE_KEY_PATH.',
    'Rate limits: github_get_rate_limits.',
    `Write tools use GITHUB_WRITE_MODE (${WRITE_MODE}). Pending writes expire in 5 minutes; confirm with github_confirm_write.`,
  ].join(' ');

  const server = new Server(
    {
      name: 'github-mcp-server',
      version: '1.0.0',
    },
    {
      capabilities: {
        tools: {},
      },
      instructions,
    }
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: [
      readFileToolDefinition,
      listRepoTreeToolDefinition,
      searchCodeToolDefinition,
      getPRToolDefinition,
      listIssuesToolDefinition,
      getAuditPublicKeyToolDefinition,
      getRateLimitsToolDefinition,
      createIssueToolDefinition,
      commentOnIssueToolDefinition,
      commentOnPRToolDefinition,
      createBranchToolDefinition,
      updateFileToolDefinition,
      confirmWriteToolDefinition,
      listPendingToolDefinition,
    ],
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    github.resetLastRateLimit();

    const auditEntry: AuditEntry = {
      timestamp: Date.now(),
      tool: name,
      params: (args ?? {}) as Record<string, unknown>,
      success: false,
    };

    const rawArgs = (args ?? {}) as Record<string, unknown>;

    try {
      let result: unknown;

      switch (name) {
        case 'github_get_audit_public_key': {
          if (!signer) {
            throw new Error(
              'Audit signing is not configured (set AUDIT_ED25519_PRIVATE_KEY_PATH or AUDIT_ED25519_PRIVATE_KEY)'
            );
          }
          result = {
            algorithm: 'Ed25519',
            publicKeyPem: signer.publicKeyPem.trimEnd(),
            publicKeySpkiDerBase64: signer.publicSpkiDerBase64,
          };
          break;
        }

        case 'github_get_rate_limits': {
          result = await github.getRateLimits();
          break;
        }

        case 'github_read_file': {
          const { owner, repo, path, ref } = rawArgs as {
            owner: string;
            repo: string;
            path: string;
            ref?: string;
          };
          result = await github.readFile(owner, repo, path, ref);
          break;
        }

        case 'github_list_tree': {
          const { owner, repo, path } = rawArgs as {
            owner: string;
            repo: string;
            path?: string;
          };
          result = await github.listRepoTree(owner, repo, path ?? '');
          break;
        }

        case 'github_search_code': {
          const { query, org, repo } = rawArgs as {
            query: string;
            org?: string;
            repo?: string;
          };
          result = await github.searchCode(query, { org, repo });
          break;
        }

        case 'github_get_pr': {
          const { owner, repo, pull_number } = rawArgs as {
            owner: string;
            repo: string;
            pull_number: number;
          };
          result = await github.getPullRequest(owner, repo, pull_number);
          break;
        }

        case 'github_list_issues': {
          const { owner, repo, state } = rawArgs as {
            owner: string;
            repo: string;
            state?: 'open' | 'closed' | 'all';
          };
          result = await github.listIssues(owner, repo, { state });
          break;
        }

        case 'github_create_issue': {
          const { owner, repo, title, body, labels, assignees } = rawArgs as {
            owner: string;
            repo: string;
            title: string;
            body?: string;
            labels?: string[];
            assignees?: string[];
          };
          result = await runWriteWithPolicy(name, rawArgs, confirmationManager, () =>
            github.createIssue(owner, repo, title, body, labels, assignees)
          );
          break;
        }

        case 'github_comment_on_issue': {
          const { owner, repo, issue_number, body } = rawArgs as {
            owner: string;
            repo: string;
            issue_number: number;
            body: string;
          };
          result = await runWriteWithPolicy(name, rawArgs, confirmationManager, () =>
            github.commentOnIssue(owner, repo, issue_number, body)
          );
          break;
        }

        case 'github_comment_on_pr': {
          const { owner, repo, pull_number, body } = rawArgs as {
            owner: string;
            repo: string;
            pull_number: number;
            body: string;
          };
          result = await runWriteWithPolicy(name, rawArgs, confirmationManager, () =>
            github.commentOnPR(owner, repo, pull_number, body)
          );
          break;
        }

        case 'github_create_branch': {
          const { owner, repo, branch, from_branch } = rawArgs as {
            owner: string;
            repo: string;
            branch: string;
            from_branch?: string;
          };
          result = await runWriteWithPolicy(name, rawArgs, confirmationManager, () =>
            github.createBranch(owner, repo, branch, from_branch)
          );
          break;
        }

        case 'github_update_file': {
          const { owner, repo, path, content, message, branch, sha } = rawArgs as {
            owner: string;
            repo: string;
            path: string;
            content: string;
            message: string;
            branch: string;
            sha?: string;
          };
          result = await runWriteWithPolicy(name, rawArgs, confirmationManager, () =>
            github.updateFile(owner, repo, path, content, message, branch, sha)
          );
          break;
        }

        case 'github_confirm_write': {
          const { confirmation_id } = rawArgs as { confirmation_id: string };
          const pending = confirmationManager.confirm(confirmation_id);
          if (!pending) {
            throw new Error('Invalid or expired confirmation_id');
          }
          const out = await executePendingWrite(github, pending);
          result =
            out !== null && typeof out === 'object' && !Array.isArray(out)
              ? { ...out, _confirmed: true, _originalTool: pending.tool }
              : { result: out, _confirmed: true, _originalTool: pending.tool };
          break;
        }

        case 'github_list_pending': {
          const pending = confirmationManager.listPending();
          result = {
            pending_operations: pending.map((p) => ({
              confirmation_id: p.id,
              tool: p.tool,
              params: p.params,
              created_at: new Date(p.timestamp).toISOString(),
              expires_at: new Date(p.expiresAt).toISOString(),
            })),
            count: pending.length,
          };
          break;
        }

        default:
          throw new Error(`Unknown tool: ${name}`);
      }

      auditEntry.success = true;
      auditEntry.rate_limit = github.getLastRateLimit() ?? undefined;
      await audit.append(auditEntry);

      const snapshot = auditEntry.rate_limit;
      const skipRateHint = name === 'github_get_audit_public_key';
      const forClient = skipRateHint ? result : attachRateLimitWarning(result, snapshot);

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(forClient, null, 2),
          },
        ],
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      auditEntry.error = message;
      auditEntry.rate_limit = github.getLastRateLimit() ?? undefined;
      await audit.append(auditEntry);

      const snapshot = auditEntry.rate_limit;
      const lowQuota =
        snapshot && snapshot.remaining < RATE_LIMIT_WARN_THRESHOLD
          ? ` (GitHub ${snapshot.resource}: ${snapshot.remaining}/${snapshot.limit} left, reset ${snapshot.reset})`
          : '';

      return {
        content: [
          {
            type: 'text',
            text: `Error: ${message}${lowQuota}`,
          },
        ],
        isError: true,
      };
    }
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('GitHub MCP Server running on stdio');
}

main().catch((error) => {
  console.error('Server error:', error);
  process.exit(1);
});
