import { ToolDefinition } from '../types.js';

export const confirmWriteToolDefinition: ToolDefinition = {
  name: 'github_confirm_write',
  description:
    'Execute a pending write that was held for confirmation. Pass confirmation_id from a prior pending tool response.',
  inputSchema: {
    type: 'object',
    properties: {
      confirmation_id: {
        type: 'string',
        description: 'Hex id returned in pending responses',
      },
    },
    required: ['confirmation_id'],
  },
};

export const listPendingToolDefinition: ToolDefinition = {
  name: 'github_list_pending',
  description: 'List write operations awaiting github_confirm_write (in-memory; lost on server restart).',
  inputSchema: {
    type: 'object',
    properties: {},
    required: [],
  },
};
