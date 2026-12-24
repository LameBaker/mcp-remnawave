import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { RemnawaveClient } from '../client/index.js';
import { toolResult, toolError, listQueryParams, tagList } from './helpers.js';

export function registerNodePluginTools(server: McpServer, client: RemnawaveClient, readonly: boolean) {
    server.registerTool('node_plugins_list', { description: 'List all node plugins', inputSchema: z.object({}) }, async () => {
        try { return toolResult(await client.getNodePlugins()); } catch (e) { return toolError(e); }
    });

    server.registerTool('node_plugins_get', { description: 'Get a node plugin by UUID', inputSchema: z.object({
        uuid: z.string().uuid().describe('Plugin UUID'),
    }) }, async ({ uuid }) => {
        try { return toolResult(await client.getNodePlugin(uuid)); } catch (e) { return toolError(e); }
    });

    // ⚠️ Пагинация обязательна к передаче осознанно: без неё панель отдаёт первые 25 отчётов,
    // и «торрентов почти нет» может означать «мы смотрим верхушку списка».
    server.registerTool('node_plugins_torrent_reports', { description: 'Get torrent blocker reports (paginated: pass size to get more than the default 25)', inputSchema: z.object(listQueryParams) }, async (params) => {
        try { return toolResult(await client.getTorrentBlockerReports(params)); } catch (e) { return toolError(e); }
    });

    server.registerTool('node_plugins_torrent_stats', { description: 'Get torrent blocker statistics', inputSchema: z.object({}) }, async () => {
        try { return toolResult(await client.getTorrentBlockerStats()); } catch (e) { return toolError(e); }
    });

    server.registerTool('node_plugins_tags_list', { description: 'List all tags used by node plugins', inputSchema: z.object({}) }, async () => {
        try { return toolResult(await client.getNodePluginTags()); } catch (e) { return toolError(e); }
    });

    // Shared lists (3.3+) — именованные списки (IP, домены…), на которые ссылаются конфиги
    // плагинов. Адресуются по имени.
    server.registerTool('shared_lists_list', { description: 'List node-plugin shared lists (name, type, item count)', inputSchema: z.object({}) }, async () => {
        try { return toolResult(await client.getSharedLists()); } catch (e) { return toolError(e); }
    });

    server.registerTool('shared_lists_get', { description: 'Get one shared list with its config, by name', inputSchema: z.object({
        name: z.string().min(2).max(255).describe('Shared list name'),
    }) }, async ({ name }) => {
        try { return toolResult(await client.getSharedList(name)); } catch (e) { return toolError(e); }
    });

    if (readonly) return;

    server.registerTool('node_plugins_create', { description: 'Create a new node plugin', inputSchema: z.object({
        name: z.string().describe('Plugin name'),
    }) }, async (params) => {
        try { return toolResult(await client.createNodePlugin(params)); } catch (e) { return toolError(e); }
    });

    server.registerTool('node_plugins_update', { description: 'Update a node plugin (name and/or pluginConfig)', inputSchema: z.object({
        uuid: z.string().uuid().describe('Plugin UUID'),
        name: z.string().optional().describe('New name'),
        pluginConfig: z
            .record(z.string(), z.unknown())
            .optional()
            .describe('Plugin config object: torrentBlocker, ingressFilter, egressFilter, connectionDrop, sharedLists'),
    }) }, async ({ uuid, name, pluginConfig }) => {
        try {
            // Как и у хостов, PATCH здесь полнотельный: передать один pluginConfig
            // значит стереть name, и наоборот. Читаем текущий плагин и мёржим.
            const current = (await client.getNodePlugin(uuid)) as {
                response?: Record<string, unknown>;
            };
            const plugin = current?.response;
            if (!plugin) {
                throw new Error(`Node plugin ${uuid} not found, refusing to update blindly`);
            }

            const body: Record<string, unknown> = {
                uuid,
                name: name ?? plugin.name,
                pluginConfig: pluginConfig ?? plugin.pluginConfig,
            };
            return toolResult(await client.updateNodePlugin(body));
        } catch (e) { return toolError(e); }
    });

    server.registerTool('node_plugins_delete', { description: 'Delete a node plugin', inputSchema: z.object({
        uuid: z.string().uuid().describe('Plugin UUID'),
    }) }, async ({ uuid }) => {
        try { await client.deleteNodePlugin(uuid); return toolResult({ success: true, message: `Plugin ${uuid} deleted` }); } catch (e) { return toolError(e); }
    });

    server.registerTool('node_plugins_reorder', { description: 'Reorder node plugins', inputSchema: z.object({
        items: z.array(z.object({
            viewPosition: z.number().describe('Sort position (0-based)'),
            uuid: z.string().uuid().describe('Plugin UUID'),
        })).describe('Ordered array of { viewPosition, uuid } objects'),
    }) }, async (params) => {
        try { return toolResult(await client.reorderNodePlugins(params)); } catch (e) { return toolError(e); }
    });

    server.registerTool('node_plugins_clone', { description: 'Clone a node plugin', inputSchema: z.object({
        cloneFromUuid: z.string().uuid().describe('Plugin UUID to clone'),
    }) }, async (params) => {
        try { return toolResult(await client.cloneNodePlugin(params)); } catch (e) { return toolError(e); }
    });

    server.registerTool('node_plugins_execute', { description: 'Execute a node plugin with a command on target nodes', inputSchema: z.object({
        command: z.union([
            z.object({
                command: z.literal('blockIps'),
                ips: z.array(z.object({
                    ip: z.string().describe('IP address to block'),
                    timeout: z.number().describe('Block timeout in seconds'),
                })).min(1).describe('Array of IP addresses with timeouts'),
            }),
            z.object({
                command: z.literal('unblockIps'),
                ips: z.array(z.string()).min(1).describe('Array of IP addresses to unblock'),
            }),
            z.object({
                command: z.literal('recreateTables'),
            }),
        ]).describe('Command to execute'),
        targetNodes: z.union([
            z.object({
                target: z.literal('allNodes'),
            }),
            z.object({
                target: z.literal('specificNodes'),
                nodeUuids: z.array(z.string()).min(1).describe('Array of node UUIDs'),
            }),
        ]).describe('Which nodes to target'),
    }) }, async (params) => {
        try { return toolResult(await client.executeNodePlugin(params)); } catch (e) { return toolError(e); }
    });

    server.registerTool('node_plugins_torrent_truncate', { description: 'Truncate all torrent blocker reports', inputSchema: z.object({}) }, async () => {
        try { return toolResult(await client.truncateTorrentBlockerReports()); } catch (e) { return toolError(e); }
    });

    server.registerTool('node_plugins_set_tags', { description: 'Set tags of one node plugin — REPLACES its whole tag set', inputSchema: z.object({
        uuid: z.string().uuid().describe('UUID'),
        tags: tagList.describe('Tags, up to 10: A-Z, 0-9, _ and : only, each up to 36 chars; [] clears'),
    }) }, async (params) => {
        try { return toolResult(await client.setNodePluginTags(params)); } catch (e) { return toolError(e); }
    });

    server.registerTool('node_plugins_sync', { description: 'Push a node plugin config to the nodes that use it now', inputSchema: z.object({
        uuid: z.string().uuid().describe('Plugin UUID'),
    }) }, async (params) => {
        try { return toolResult(await client.syncNodePlugin(params)); } catch (e) { return toolError(e); }
    });

    server.registerTool('shared_lists_create', { description: 'Create a shared list', inputSchema: z.object({
        name: z.string().min(2).max(255).describe('Shared list name'),
        config: z.record(z.string(), z.unknown()).describe('List config object (type and items)'),
    }) }, async (params) => {
        try { return toolResult(await client.createSharedList(params)); } catch (e) { return toolError(e); }
    });

    // Контракт требует config целиком: правка списка — это его полная замена.
    server.registerTool('shared_lists_update', { description: 'Replace a shared list config (the whole config, not a patch)', inputSchema: z.object({
        name: z.string().min(2).max(255).describe('Shared list name'),
        config: z.record(z.string(), z.unknown()).describe('New full list config object'),
    }) }, async (params) => {
        try { return toolResult(await client.updateSharedList(params)); } catch (e) { return toolError(e); }
    });

    server.registerTool('shared_lists_delete', { description: 'Delete a shared list by name', inputSchema: z.object({
        name: z.string().min(2).max(255).describe('Shared list name'),
    }) }, async (params) => {
        try { return toolResult(await client.deleteSharedList(params)); } catch (e) { return toolError(e); }
    });

    server.registerTool('shared_lists_sync', { description: 'Push a shared list to the nodes that use it now', inputSchema: z.object({
        name: z.string().min(2).max(255).describe('Shared list name'),
    }) }, async (params) => {
        try { return toolResult(await client.syncSharedList(params)); } catch (e) { return toolError(e); }
    });
}
