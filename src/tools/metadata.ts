import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { RemnawaveClient } from '../client/index.js';
import { toolResult, toolError } from './helpers.js';

export function registerMetadataTools(server: McpServer, client: RemnawaveClient, readonly: boolean) {
    server.registerTool('metadata_node_get', { description: 'Get metadata for a specific node', inputSchema: z.object({
        uuid: z.string().uuid().describe('Node UUID'),
    }) }, async ({ uuid }) => {
        try { return toolResult(await client.getNodeMetadata(uuid)); } catch (e) { return toolError(e); }
    });

    server.registerTool('metadata_user_get', { description: 'Get metadata for a specific user', inputSchema: z.object({
        userId: z.string().regex(/^\d+$/).describe('Numeric user ID (API 3.x has no user uuid)'),
    }) }, async ({ userId }) => {
        try { return toolResult(await client.getUserMetadata(userId)); } catch (e) { return toolError(e); }
    });

    if (readonly) return;

    // Тело — `{ metadata: {...} }`, а не сама карта: прежний вызов слал карту голой, и панель
    // отвечала «metadata: expected object» (найдено check:requests).
    server.registerTool('metadata_node_upsert', { description: 'Create or update metadata for a node', inputSchema: z.object({
        uuid: z.string().uuid().describe('Node UUID'),
        metadata: z.record(z.string(), z.unknown()).describe('Metadata key-value pairs'),
    }) }, async ({ uuid, metadata }) => {
        try { return toolResult(await client.upsertNodeMetadata(uuid, { metadata })); } catch (e) { return toolError(e); }
    });

    server.registerTool('metadata_user_upsert', { description: 'Create or update metadata for a user', inputSchema: z.object({
        userId: z.string().regex(/^\d+$/).describe('Numeric user ID (API 3.x has no user uuid)'),
        metadata: z.record(z.string(), z.unknown()).describe('Metadata key-value pairs'),
    }) }, async ({ userId, metadata }) => {
        try { return toolResult(await client.upsertUserMetadata(userId, { metadata })); } catch (e) { return toolError(e); }
    });
}
