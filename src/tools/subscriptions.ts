import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { RemnawaveClient } from '../client/index.js';
import { toolResult, toolError, listQueryParams } from './helpers.js';

export function registerSubscriptionTools(
    server: McpServer,
    client: RemnawaveClient,
) {
    server.registerTool('subscriptions_list', { description: 'List all subscriptions with pagination', inputSchema: z.object({
        start: z.number().default(0).describe('Offset for pagination'),
        size: z.number().default(25).describe('Number of subscriptions'),
    }) }, async ({ start, size }) => {
        try {
            const result = await client.getSubscriptions(start, size);
            return toolResult(result);
        } catch (e) {
            return toolError(e);
        }
    });

    server.registerTool('subscriptions_get_by_id', { description: 'Get subscription details by numeric user ID', inputSchema: z.object({
        userId: z.string().regex(/^\d+$/).describe('Numeric user ID (API 3.x replaced by-uuid with by-id)'),
    }) }, async ({ userId }) => {
        try {
            const result = await client.getSubscriptionByUserId(userId);
            return toolResult(result);
        } catch (e) {
            return toolError(e);
        }
    });

    server.registerTool('subscriptions_get_by_username', { description: 'Get subscription details by username', inputSchema: z.object({
        username: z.string().regex(/^[^/\\?#%]+$/).describe('Username'),
    }) }, async ({ username }) => {
        try {
            const result =
                await client.getSubscriptionByUsername(username);
            return toolResult(result);
        } catch (e) {
            return toolError(e);
        }
    });

    server.registerTool('subscriptions_get_by_short_uuid', { description: 'Get subscription details by short UUID', inputSchema: z.object({
        shortUuid: z.string().describe('Short UUID'),
    }) }, async ({ shortUuid }) => {
        try {
            const result =
                await client.getSubscriptionByShortUuid(shortUuid);
            return toolResult(result);
        } catch (e) {
            return toolError(e);
        }
    });

    server.registerTool('subscription_info', { description: 'Get subscription info by short UUID (public endpoint)', inputSchema: z.object({
        shortUuid: z.string().describe('Short UUID'),
    }) }, async ({ shortUuid }) => {
        try {
            const result =
                await client.getSubscriptionInfo(shortUuid);
            return toolResult(result);
        } catch (e) {
            return toolError(e);
        }
    });

    server.registerTool('subscriptions_get_raw_by_short_uuid', { description: 'Get raw subscription config by short UUID', inputSchema: z.object({
        shortUuid: z.string().describe('Short UUID'),
        withDisabledHosts: z
            .boolean()
            .optional()
            .describe('Include hosts that are disabled — useful when a location is missing for the user'),
    }) }, async ({ shortUuid, ...params }) => {
        try { return toolResult(await client.getSubscriptionByShortUuidRaw(shortUuid, params)); } catch (e) { return toolError(e); }
    });

    server.registerTool('subscriptions_get_subpage_config', { description: 'Get subscription page configuration as it would be served to a client presenting the given headers (the panel runs them through the subscription-response-rules matcher)', inputSchema: z.object({
        shortUuid: z.string().describe('Short UUID'),
        requestHeaders: z
            .record(z.string(), z.string())
            .optional()
            .describe(
                'Headers to match subscription response rules against, e.g. ' +
                    '{"user-agent": "FlClash X/v0.4.2 core/v1.19.28 Platform/macos"}. ' +
                    'The panel requires this field to be present; omit it to see what an ' +
                    'unidentified client gets.',
            ),
    }) }, async ({ shortUuid, requestHeaders }) => {
        try { return toolResult(await client.getSubscriptionSubpageConfig(shortUuid, requestHeaders ?? {})); } catch (e) { return toolError(e); }
    });

    server.registerTool('subscriptions_get_connection_keys', { description: 'Get connection keys for a subscription', inputSchema: z.object({ userId: z.string().regex(/^\d+$/).describe('Numeric user ID') }) }, async ({ userId }) => {
        try { return toolResult(await client.getConnectionKeysByUserId(userId)); } catch (e) { return toolError(e); }
    });

    server.registerTool('subscription_request_history_list', { description: 'List subscription request history (paginated; filter by userId to see one user)', inputSchema: z.object(listQueryParams) }, async (params) => {
        try { return toolResult(await client.getSubscriptionRequestHistory(params)); } catch (e) { return toolError(e); }
    });

    server.registerTool('subscription_request_history_stats', { description: 'Get subscription request history statistics', inputSchema: z.object({}) }, async () => {
        try { return toolResult(await client.getSubscriptionRequestHistoryStats()); } catch (e) { return toolError(e); }
    });
}
