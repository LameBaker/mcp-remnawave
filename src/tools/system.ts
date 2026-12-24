import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { RemnawaveClient } from '../client/index.js';
import { toolResult, toolError } from './helpers.js';

export function registerSystemTools(
    server: McpServer,
    client: RemnawaveClient,
) {
    server.registerTool('system_stats', { description: 'Get overall Remnawave panel statistics (users, nodes, traffic, memory, CPU)', inputSchema: z.object({
        tz: z.string().optional().describe('IANA timezone for day boundaries, e.g. Europe/Moscow'),
    }) }, async (params) => {
        try {
            const result = await client.getStats(params);
            return toolResult(result);
        } catch (e) {
            return toolError(e);
        }
    });

    server.registerTool('system_bandwidth_stats', { description: 'Get bandwidth statistics (last 24h / 7d / 30d buckets)', inputSchema: z.object({
        // Панель считает границы суток по этой зоне; без неё «за сутки» посчитано по UTC.
        tz: z.string().optional().describe('IANA timezone, e.g. Europe/Moscow'),
    }) }, async (params) => {
        try {
            const result = await client.getBandwidthStats(params);
            return toolResult(result);
        } catch (e) {
            return toolError(e);
        }
    });

    server.registerTool('system_stats_http', { description: 'Get HTTP request counts per route and method — what actually hits the panel API', inputSchema: z.object({}) }, async () => {
        try {
            const result = await client.getHttpStats();
            return toolResult(result);
        } catch (e) {
            return toolError(e);
        }
    });

    server.registerTool('system_nodes_metrics', { description: 'Get detailed node metrics', inputSchema: z.object({}) }, async () => {
        try {
            const result = await client.getNodesMetrics();
            return toolResult(result);
        } catch (e) {
            return toolError(e);
        }
    });

    server.registerTool('system_nodes_statistics', { description: 'Get node statistics', inputSchema: z.object({
        tz: z.string().optional().describe('IANA timezone for day boundaries, e.g. Europe/Moscow'),
    }) }, async (params) => {
        try {
            const result = await client.getNodesStatistics(params);
            return toolResult(result);
        } catch (e) {
            return toolError(e);
        }
    });

    server.registerTool('system_health', { description: 'Check Remnawave panel health status', inputSchema: z.object({}) }, async () => {
        try {
            const result = await client.getHealth();
            return toolResult(result);
        } catch (e) {
            return toolError(e);
        }
    });

    server.registerTool('system_metadata', { description: 'Get Remnawave panel metadata and version information', inputSchema: z.object({}) }, async () => {
        try {
            const result = await client.getSystemMetadata();
            return toolResult(result);
        } catch (e) {
            return toolError(e);
        }
    });

    server.registerTool('system_generate_x25519', { description: 'Generate X25519 key pair for VLESS Reality', inputSchema: z.object({}) }, async () => {
        try {
            const result = await client.generateX25519();
            return toolResult(result);
        } catch (e) {
            return toolError(e);
        }
    });

    server.registerTool('auth_status', { description: 'Check current authentication status with Remnawave panel', inputSchema: z.object({}) }, async () => {
        try {
            const result = await client.getAuthStatus();
            return toolResult(result);
        } catch (e) {
            return toolError(e);
        }
    });

    server.registerTool('system_stats_recap', { description: 'Get system statistics recap', inputSchema: z.object({}) }, async () => {
        try {
            const result = await client.getStatsRecap();
            return toolResult(result);
        } catch (e) {
            return toolError(e);
        }
    });

    server.registerTool('system_configuration', { description: 'Panel configuration from its environment: which notifications, webhooks and integrations are enabled and their thresholds', inputSchema: z.object({}) }, async () => {
        try {
            const result = await client.getSystemConfiguration();
            return toolResult(result);
        } catch (e) {
            return toolError(e);
        }
    });

    server.registerTool('system_stats_digest', { description: 'Digest for a time range: users created and expired, traffic total and by new users, and more', inputSchema: z.object({
        start: z.string().datetime({ offset: true }).describe('Range start, ISO 8601 with timezone, inclusive (e.g. 2026-10-01T00:00:00+03:00)'),
        end: z.string().datetime({ offset: true }).describe('Range end, ISO 8601 with timezone, exclusive'),
    }) }, async (params) => {
        try {
            const result = await client.getStatsDigest(params);
            return toolResult(result);
        } catch (e) {
            return toolError(e);
        }
    });

    server.registerTool('system_srr_matcher', { description: 'Test subscription request routing rules', inputSchema: z.object({
        responseRules: z.record(z.string(), z.unknown()).describe('Response rules configuration object with version and rules array'),
    }) }, async (params) => {
        try {
            const result = await client.testSrrMatcher(params);
            return toolResult(result);
        } catch (e) {
            return toolError(e);
        }
    });
}
