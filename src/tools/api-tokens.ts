import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { RemnawaveClient } from '../client/index.js';
import { toolResult, toolError } from './helpers.js';

export function registerApiTokenTools(server: McpServer, client: RemnawaveClient, readonly: boolean) {
    server.registerTool('api_tokens_list', { description: 'List all API tokens', inputSchema: z.object({}) }, async () => {
        try { return toolResult(await client.getApiTokens()); } catch (e) { return toolError(e); }
    });

    server.registerTool('api_tokens_scopes_list', { description: 'List API token scopes: resources, their read/write scopes and the endpoints each one opens — use before api_tokens_create to grant less than "*"', inputSchema: z.object({}) }, async () => {
        try { return toolResult(await client.getApiTokenScopes()); } catch (e) { return toolError(e); }
    });

    if (readonly) return;

    // ⚠️ Поля названы ровно как в контракте (`CreateApiTokenCommand`). Раньше тул принимал
    // `tokenName` и не имел `expiresInDays`, обязательного по контракту, — панель отвечала на
    // такой вызов `Validation failed` без указания поля, то есть тул не работал вообще.
    server.registerTool('api_tokens_create', { description: 'Create a new API token', inputSchema: z.object({
        name: z.string().describe('Token name, 2-30 chars'),
        expiresInDays: z.number().describe('Lifetime in days, minimum 1 (required by contract)'),
        scopes: z
            .array(z.string())
            .optional()
            .describe('Permission scopes (see api_tokens_scopes_list), defaults to ["*"] — full access'),
    }) }, async (params) => {
        try { return toolResult(await client.createApiToken(params)); } catch (e) { return toolError(e); }
    });

    server.registerTool('api_tokens_delete', { description: 'Delete an API token', inputSchema: z.object({
        uuid: z.string().uuid().describe('Token UUID to delete'),
    }) }, async ({ uuid }) => {
        try { await client.deleteApiToken(uuid); return toolResult({ success: true, message: `Token ${uuid} deleted` }); } catch (e) { return toolError(e); }
    });
}
