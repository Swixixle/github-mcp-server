import { Octokit } from '@octokit/rest';
import * as dotenv from 'dotenv';
import type { RateLimitSnapshot } from '../types.js';

dotenv.config();

const RATE_LIMIT_WARN_THRESHOLD = 100;

function normalizeHeaders(headers: Record<string, unknown>): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(headers)) {
    if (v === undefined || v === null) {
      out[k.toLowerCase()] = undefined;
    } else {
      out[k.toLowerCase()] = String(v);
    }
  }
  return out;
}

function snapshotFromHeaders(h: Record<string, string | undefined>): RateLimitSnapshot | null {
  const remaining = h['x-ratelimit-remaining'];
  const limit = h['x-ratelimit-limit'];
  const reset = h['x-ratelimit-reset'];
  if (remaining === undefined || limit === undefined || reset === undefined) {
    return null;
  }
  const resource = h['x-ratelimit-resource'] ?? 'core';
  const used = h['x-ratelimit-used'];
  return {
    remaining: parseInt(remaining, 10),
    limit: parseInt(limit, 10),
    reset: parseInt(reset, 10),
    resource,
    ...(used !== undefined ? { used: parseInt(used, 10) } : {}),
  };
}

export class GitHubClient {
  private octokit: Octokit;
  private lastRateLimit: RateLimitSnapshot | null = null;

  constructor() {
    const token = process.env.GITHUB_TOKEN;
    if (!token) {
      throw new Error('GITHUB_TOKEN not found in environment');
    }

    this.octokit = new Octokit({ auth: token });
  }

  /** Snapshot from the most recent GitHub REST response (this request). */
  getLastRateLimit(): RateLimitSnapshot | null {
    return this.lastRateLimit;
  }

  /** Call at the start of each tool invocation so snapshots are not reused across tools. */
  resetLastRateLimit() {
    this.lastRateLimit = null;
  }

  private captureFromResponse(response: { headers?: Record<string, unknown> }) {
    if (!response.headers) return;
    const snap = snapshotFromHeaders(normalizeHeaders(response.headers as Record<string, unknown>));
    if (snap) {
      this.lastRateLimit = snap;
      if (snap.remaining < RATE_LIMIT_WARN_THRESHOLD) {
        console.error(
          `[github-mcp] Rate limit low for ${snap.resource}: ${snap.remaining}/${snap.limit} remaining (reset unix ${snap.reset})`
        );
      }
    }
  }

  private captureFromError(error: unknown) {
    if (typeof error !== 'object' || error === null || !('response' in error)) {
      return;
    }
    const response = (error as { response?: { headers?: Record<string, unknown> } }).response;
    if (response?.headers) {
      this.captureFromResponse({ headers: response.headers });
    }
  }

  async getRateLimits() {
    try {
      const response = await this.octokit.rest.rateLimit.get();
      this.captureFromResponse(response);
      return response.data;
    } catch (error: unknown) {
      this.captureFromError(error);
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Failed to get rate limits: ${message}`);
    }
  }

  async readFile(owner: string, repo: string, path: string, ref?: string) {
    try {
      const response = await this.octokit.repos.getContent({
        owner,
        repo,
        path,
        ref,
      });
      this.captureFromResponse(response);

      if (!('content' in response.data)) {
        throw new Error('Path is not a file');
      }

      const content = Buffer.from(response.data.content, 'base64').toString('utf-8');

      return {
        content,
        sha: response.data.sha,
        size: response.data.size,
        url: response.data.html_url,
      };
    } catch (error: unknown) {
      this.captureFromError(error);
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Failed to read file: ${message}`);
    }
  }

  async listRepoTree(owner: string, repo: string, path: string = '') {
    try {
      const response = await this.octokit.repos.getContent({
        owner,
        repo,
        path: path || '',
      });
      this.captureFromResponse(response);

      if (!Array.isArray(response.data)) {
        return [response.data];
      }

      return response.data.map((item) => ({
        name: item.name,
        path: item.path,
        type: item.type,
        size: item.size,
        sha: item.sha,
      }));
    } catch (error: unknown) {
      this.captureFromError(error);
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Failed to list directory: ${message}`);
    }
  }

  async searchCode(query: string, options?: { org?: string; repo?: string }) {
    try {
      let searchQuery = query;
      if (options?.org) searchQuery += ` org:${options.org}`;
      if (options?.repo) searchQuery += ` repo:${options.repo}`;

      const response = await this.octokit.search.code({
        q: searchQuery,
        per_page: 10,
      });
      this.captureFromResponse(response);

      return response.data.items.map((item) => ({
        name: item.name,
        path: item.path,
        repository: item.repository.full_name,
        url: item.html_url,
        score: item.score,
      }));
    } catch (error: unknown) {
      this.captureFromError(error);
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Failed to search code: ${message}`);
    }
  }

  async getPullRequest(owner: string, repo: string, pull_number: number) {
    try {
      const pr = await this.octokit.pulls.get({ owner, repo, pull_number });
      this.captureFromResponse(pr);
      const files = await this.octokit.pulls.listFiles({ owner, repo, pull_number });
      this.captureFromResponse(files);

      return {
        title: pr.data.title,
        body: pr.data.body,
        state: pr.data.state,
        author: pr.data.user?.login,
        created_at: pr.data.created_at,
        updated_at: pr.data.updated_at,
        url: pr.data.html_url,
        files: files.data.map((f) => ({
          filename: f.filename,
          status: f.status,
          additions: f.additions,
          deletions: f.deletions,
          patch: f.patch,
        })),
      };
    } catch (error: unknown) {
      this.captureFromError(error);
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Failed to get PR: ${message}`);
    }
  }

  async listIssues(
    owner: string,
    repo: string,
    options?: { state?: 'open' | 'closed' | 'all' }
  ) {
    try {
      const response = await this.octokit.issues.listForRepo({
        owner,
        repo,
        state: options?.state || 'open',
        per_page: 30,
      });
      this.captureFromResponse(response);

      return response.data.map((issue) => ({
        number: issue.number,
        title: issue.title,
        body: issue.body,
        state: issue.state,
        author: issue.user?.login,
        labels: issue.labels.map((l) => (typeof l === 'string' ? l : l.name)),
        created_at: issue.created_at,
        url: issue.html_url,
      }));
    } catch (error: unknown) {
      this.captureFromError(error);
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Failed to list issues: ${message}`);
    }
  }

  private async getDefaultBranch(owner: string, repo: string): Promise<string> {
    const response = await this.octokit.repos.get({ owner, repo });
    this.captureFromResponse(response);
    return response.data.default_branch;
  }

  async createIssue(
    owner: string,
    repo: string,
    title: string,
    body?: string,
    labels?: string[],
    assignees?: string[]
  ) {
    try {
      const response = await this.octokit.issues.create({
        owner,
        repo,
        title,
        ...(body !== undefined ? { body } : {}),
        ...(labels !== undefined && labels.length > 0 ? { labels } : {}),
        ...(assignees !== undefined && assignees.length > 0 ? { assignees } : {}),
      });
      this.captureFromResponse(response);
      return {
        number: response.data.number,
        url: response.data.html_url,
        title: response.data.title,
        state: response.data.state,
        created_at: response.data.created_at,
      };
    } catch (error: unknown) {
      this.captureFromError(error);
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Failed to create issue: ${message}`);
    }
  }

  async commentOnIssue(owner: string, repo: string, issue_number: number, body: string) {
    try {
      const response = await this.octokit.issues.createComment({
        owner,
        repo,
        issue_number,
        body,
      });
      this.captureFromResponse(response);
      return {
        id: response.data.id,
        url: response.data.html_url,
        created_at: response.data.created_at,
      };
    } catch (error: unknown) {
      this.captureFromError(error);
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Failed to comment on issue: ${message}`);
    }
  }

  async commentOnPR(owner: string, repo: string, pull_number: number, body: string) {
    return this.commentOnIssue(owner, repo, pull_number, body);
  }

  async createBranch(owner: string, repo: string, branch: string, from_branch?: string) {
    try {
      const sourceBranch = from_branch?.trim() || (await this.getDefaultBranch(owner, repo));
      const refResponse = await this.octokit.git.getRef({
        owner,
        repo,
        ref: `heads/${sourceBranch}`,
      });
      this.captureFromResponse(refResponse);

      const response = await this.octokit.git.createRef({
        owner,
        repo,
        ref: `refs/heads/${branch}`,
        sha: refResponse.data.object.sha,
      });
      this.captureFromResponse(response);

      return {
        ref: response.data.ref,
        sha: response.data.object.sha,
        url: `https://github.com/${owner}/${repo}/tree/${branch}`,
      };
    } catch (error: unknown) {
      this.captureFromError(error);
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Failed to create branch: ${message}`);
    }
  }

  async updateFile(
    owner: string,
    repo: string,
    path: string,
    content: string,
    message: string,
    branch: string,
    sha?: string
  ) {
    try {
      let fileSha = sha;
      if (!fileSha) {
        const current = await this.readFile(owner, repo, path, branch);
        fileSha = current.sha;
      }

      const response = await this.octokit.repos.createOrUpdateFileContents({
        owner,
        repo,
        path,
        message,
        content: Buffer.from(content, 'utf8').toString('base64'),
        branch,
        sha: fileSha,
      });
      this.captureFromResponse(response);

      return {
        commit: {
          sha: response.data.commit.sha,
          url: response.data.commit.html_url,
        },
        content: {
          sha: response.data.content?.sha,
          url: response.data.content?.html_url,
        },
      };
    } catch (error: unknown) {
      this.captureFromError(error);
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Failed to update file: ${message}`);
    }
  }
}
