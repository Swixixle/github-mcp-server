import { ToolDefinition } from '../types.js';

export const createIssueToolDefinition: ToolDefinition = {
  name: 'github_create_issue',
  description:
    'Create a new issue in a GitHub repository. Whether this runs immediately or requires github_confirm_write depends on GITHUB_WRITE_MODE and GITHUB_AUTO_APPROVE.',
  inputSchema: {
    type: 'object',
    properties: {
      owner: { type: 'string', description: 'Repository owner' },
      repo: { type: 'string', description: 'Repository name' },
      title: { type: 'string', description: 'Issue title' },
      body: { type: 'string', description: 'Issue body/description' },
      labels: {
        type: 'array',
        items: { type: 'string' },
        description: 'Optional label names',
      },
      assignees: {
        type: 'array',
        items: { type: 'string' },
        description: 'Optional GitHub usernames',
      },
    },
    required: ['owner', 'repo', 'title'],
  },
};

export const commentOnIssueToolDefinition: ToolDefinition = {
  name: 'github_comment_on_issue',
  description:
    'Add a comment to an issue. Confirmation behavior is controlled by GITHUB_WRITE_MODE / GITHUB_AUTO_APPROVE.',
  inputSchema: {
    type: 'object',
    properties: {
      owner: { type: 'string', description: 'Repository owner' },
      repo: { type: 'string', description: 'Repository name' },
      issue_number: { type: 'number', description: 'Issue number' },
      body: { type: 'string', description: 'Comment text (Markdown)' },
    },
    required: ['owner', 'repo', 'issue_number', 'body'],
  },
};

export const commentOnPRToolDefinition: ToolDefinition = {
  name: 'github_comment_on_pr',
  description:
    'Add an issue comment on a pull request (same as commenting on the PR thread). Confirmation per GITHUB_WRITE_MODE.',
  inputSchema: {
    type: 'object',
    properties: {
      owner: { type: 'string', description: 'Repository owner' },
      repo: { type: 'string', description: 'Repository name' },
      pull_number: { type: 'number', description: 'Pull request number' },
      body: { type: 'string', description: 'Comment text (Markdown)' },
    },
    required: ['owner', 'repo', 'pull_number', 'body'],
  },
};

export const createBranchToolDefinition: ToolDefinition = {
  name: 'github_create_branch',
  description:
    'Create a new branch from a ref (default: repo default branch). Confirmation per GITHUB_WRITE_MODE.',
  inputSchema: {
    type: 'object',
    properties: {
      owner: { type: 'string', description: 'Repository owner' },
      repo: { type: 'string', description: 'Repository name' },
      branch: { type: 'string', description: 'New branch name' },
      from_branch: {
        type: 'string',
        description: 'Source branch name (e.g. main). Omit to use the repository default branch.',
      },
    },
    required: ['owner', 'repo', 'branch'],
  },
};

export const updateFileToolDefinition: ToolDefinition = {
  name: 'github_update_file',
  description:
    'Create or update a single file on a branch (one commit). Usually requires confirmation unless GITHUB_WRITE_MODE=auto_all or the tool is listed in GITHUB_AUTO_APPROVE.',
  inputSchema: {
    type: 'object',
    properties: {
      owner: { type: 'string' },
      repo: { type: 'string' },
      path: { type: 'string', description: 'File path in repo' },
      content: { type: 'string', description: 'Full new file contents' },
      message: { type: 'string', description: 'Commit message' },
      branch: { type: 'string', description: 'Branch to commit to' },
      sha: {
        type: 'string',
        description: 'Current blob SHA; omit to fetch from the API',
      },
    },
    required: ['owner', 'repo', 'path', 'content', 'message', 'branch'],
  },
};
