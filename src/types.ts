export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: {
    type: string;
    properties: Record<string, unknown>;
    required?: string[];
  };
}

export interface RateLimitSnapshot {
  remaining: number;
  limit: number;
  /** Unix timestamp (seconds) when the current window resets */
  reset: number;
  /** GitHub bucket, e.g. core, search, code_search, graphql */
  resource: string;
  used?: number;
}

export interface AuditEntry {
  timestamp: number;
  tool: string;
  params: Record<string, unknown>;
  success: boolean;
  error?: string;
  /** Rate limit state after the GitHub request (if any) */
  rate_limit?: RateLimitSnapshot;
  signature?: string;
}
