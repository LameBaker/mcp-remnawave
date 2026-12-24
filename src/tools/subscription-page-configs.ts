import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { RemnawaveClient } from '../client/index.js';
import { toolResult, toolError, tagList } from './helpers.js';

export function registerSubPageConfigTools(server: McpServer, client: RemnawaveClient, readonly: boolean) {
    server.registerTool('sub_page_configs_list', { description: 'List all subscription page configurations', inputSchema: z.object({}) }, async () => {
        try { return toolResult(await client.getSubscriptionPageConfigs()); } catch (e) { return toolError(e); }
    });

    server.registerTool('sub_page_configs_get', { description: 'Get a subscription page config by UUID', inputSchema: z.object({
        uuid: z.string().uuid().describe('Config UUID'),
    }) }, async ({ uuid }) => {
        try { return toolResult(await client.getSubscriptionPageConfig(uuid)); } catch (e) { return toolError(e); }
    });

    server.registerTool('sub_page_configs_tags_list', { description: 'List all tags used by subscription page configs', inputSchema: z.object({}) }, async () => {
        try { return toolResult(await client.getSubscriptionPageConfigTags()); } catch (e) { return toolError(e); }
    });

    if (readonly) return;

    server.registerTool('sub_page_configs_create', { description: 'Create a subscription page configuration', inputSchema: z.object({
        name: z.string().describe('Config name'),
    }) }, async (params) => {
        try { return toolResult(await client.createSubscriptionPageConfig(params)); } catch (e) { return toolError(e); }
    });

    server.registerTool('sub_page_configs_update', { description: 'Update a subscription page configuration', inputSchema: z.object({
        uuid: z.string().uuid().describe('Config UUID'),
        name: z.string().optional().describe('New name'),
        // Контракт объявляет config как unknown — панель хранит его без разбора структуры,
        // поэтому здесь тоже без схемы. ⚠️ Заменяет конфиг страницы целиком: перед правкой
        // снять текущий через sub_page_configs_get, иначе потеряется всё непереданное.
        config: z
            .unknown()
            .optional()
            .describe('Full subscription page config — replaces the stored one entirely'),
    }) }, async (params) => {
        try { return toolResult(await client.updateSubscriptionPageConfig(params)); } catch (e) { return toolError(e); }
    });

    server.registerTool('sub_page_configs_delete', { description: 'Delete a subscription page configuration', inputSchema: z.object({
        uuid: z.string().uuid().describe('Config UUID'),
    }) }, async ({ uuid }) => {
        try { await client.deleteSubscriptionPageConfig(uuid); return toolResult({ success: true, message: `Config ${uuid} deleted` }); } catch (e) { return toolError(e); }
    });

    server.registerTool('sub_page_configs_reorder', { description: 'Reorder subscription page configurations', inputSchema: z.object({
        items: z.array(z.object({
            viewPosition: z.number().describe('Sort position (0-based)'),
            uuid: z.string().uuid().describe('Config UUID'),
        })).describe('Ordered array of { viewPosition, uuid } objects'),
    }) }, async (params) => {
        try { return toolResult(await client.reorderSubscriptionPageConfigs(params)); } catch (e) { return toolError(e); }
    });

    server.registerTool('sub_page_configs_clone', { description: 'Clone a subscription page configuration', inputSchema: z.object({
        cloneFromUuid: z.string().uuid().describe('Config UUID to clone'),
    }) }, async (params) => {
        try { return toolResult(await client.cloneSubscriptionPageConfig(params)); } catch (e) { return toolError(e); }
    });

    server.registerTool('sub_page_configs_set_tags', { description: 'Set tags of one subscription page config — REPLACES its whole tag set', inputSchema: z.object({
        uuid: z.string().uuid().describe('UUID'),
        tags: tagList.describe('Tags, up to 10: A-Z, 0-9, _ and : only, each up to 36 chars; [] clears'),
    }) }, async (params) => {
        try { return toolResult(await client.setSubscriptionPageConfigTags(params)); } catch (e) { return toolError(e); }
    });
}
