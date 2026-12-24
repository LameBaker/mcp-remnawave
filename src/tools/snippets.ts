import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { RemnawaveClient } from '../client/index.js';
import { toolResult, toolError } from './helpers.js';

export function registerSnippetTools(server: McpServer, client: RemnawaveClient, readonly: boolean) {
    server.registerTool('snippets_list', { description: 'List all configuration snippets', inputSchema: z.object({}) }, async () => {
        try { return toolResult(await client.getSnippets()); } catch (e) { return toolError(e); }
    });

    if (readonly) return;

    server.registerTool('snippets_create', { description: 'Create a new configuration snippet', inputSchema: z.object({
        name: z.string().describe('Snippet name'),
        snippet: z.array(z.record(z.string(), z.unknown())).describe('Snippet content as array of objects'),
    }) }, async (params) => {
        try { return toolResult(await client.createSnippet(params)); } catch (e) { return toolError(e); }
    });

    server.registerTool('snippets_update', { description: 'Update an existing snippet', inputSchema: z.object({
        name: z.string().describe('Snippet name (identifies the snippet to update)'),
        snippet: z.array(z.record(z.string(), z.unknown())).describe('New snippet content as array of objects (required: the panel replaces it whole)'),
    }) }, async (params) => {
        try { return toolResult(await client.updateSnippet(params)); } catch (e) { return toolError(e); }
    });

    server.registerTool('snippets_delete', { description: 'Delete a snippet by name', inputSchema: z.object({
        name: z.string().describe('Snippet name to delete'),
    }) }, async (params) => {
        try { return toolResult(await client.deleteSnippet(params)); } catch (e) { return toolError(e); }
    });

    server.registerTool('snippets_sync', { description: 'Push a snippet to the nodes whose configs use it now', inputSchema: z.object({
        name: z.string().min(2).max(255).describe('Snippet name'),
    }) }, async (params) => {
        try { return toolResult(await client.syncSnippet(params)); } catch (e) { return toolError(e); }
    });
}
