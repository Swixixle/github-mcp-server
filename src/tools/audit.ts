import { ToolDefinition } from '../types.js';

export const getAuditPublicKeyToolDefinition: ToolDefinition = {
  name: 'github_get_audit_public_key',
  description:
    'Return the Ed25519 public key used to sign audit log entries (SPKI PEM and base64 DER). Use with scripts/verify-audit.js to verify logs.',
  inputSchema: {
    type: 'object',
    properties: {},
    required: [],
  },
};

export const getRateLimitsToolDefinition: ToolDefinition = {
  name: 'github_get_rate_limits',
  description:
    'Get GitHub API rate limit status (core, search, code_search, graphql, etc.). Does not consume REST quota. Response may include _rateLimitWarning if remaining requests are low.',
  inputSchema: {
    type: 'object',
    properties: {},
    required: [],
  },
};
