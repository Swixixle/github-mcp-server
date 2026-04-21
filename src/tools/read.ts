import { ToolDefinition } from '../types.js';

export const readFileToolDefinition: ToolDefinition = {
  name: 'github_read_file',
  description: 'Read a file from a GitHub repository. Returns the file content with SHA verification.',
  inputSchema: {
    type: 'object',
    properties: {
      owner: {
        type: 'string',
        description: 'Repository owner (user or organization)',
      },
      repo: {
        type: 'string',
        description: 'Repository name',
      },
      path: {
        type: 'string',
        description: 'Path to the file within the repository',
      },
      ref: {
        type: 'string',
        description: 'Optional: branch, tag, or commit SHA (defaults to default branch)',
      },
    },
    required: ['owner', 'repo', 'path'],
  },
};

export const listRepoTreeToolDefinition: ToolDefinition = {
  name: 'github_list_tree',
  description: 'List contents of a directory in a GitHub repository',
  inputSchema: {
    type: 'object',
    properties: {
      owner: { type: 'string', description: 'Repository owner' },
      repo: { type: 'string', description: 'Repository name' },
      path: { type: 'string', description: 'Directory path (empty for root)' },
    },
    required: ['owner', 'repo'],
  },
};

export const searchCodeToolDefinition: ToolDefinition = {
  name: 'github_search_code',
  description: 'Search for code across GitHub repositories',
  inputSchema: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'Search query' },
      org: { type: 'string', description: 'Optional: limit to organization' },
      repo: { type: 'string', description: 'Optional: limit to specific repo (format: owner/repo)' },
    },
    required: ['query'],
  },
};

export const getPRToolDefinition: ToolDefinition = {
  name: 'github_get_pr',
  description: 'Get details of a pull request including files changed',
  inputSchema: {
    type: 'object',
    properties: {
      owner: { type: 'string' },
      repo: { type: 'string' },
      pull_number: { type: 'number', description: 'PR number' },
    },
    required: ['owner', 'repo', 'pull_number'],
  },
};

export const listIssuesToolDefinition: ToolDefinition = {
  name: 'github_list_issues',
  description: 'List issues in a repository',
  inputSchema: {
    type: 'object',
    properties: {
      owner: { type: 'string' },
      repo: { type: 'string' },
      state: {
        type: 'string',
        enum: ['open', 'closed', 'all'],
        description: 'Issue state filter',
      },
    },
    required: ['owner', 'repo'],
  },
};
