import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { RemnawaveClient } from '../client/index.js';
import { toolResult, toolError, listQueryParams } from './helpers.js';

export function registerHwidTools(
    server: McpServer,
    client: RemnawaveClient,
    readonly: boolean,
) {
    server.registerTool('hwid_devices_list', { description: 'List HWID devices for a specific user', inputSchema: z.object({
        userId: z.string().regex(/^\d+$/).describe('Numeric user ID (API 3.x has no user uuid)'),
    }) }, async ({ userId }) => {
        try {
            const result = await client.getUserHwidDevices(userId);
            return toolResult(result);
        } catch (e) {
            return toolError(e);
        }
    });

    server.registerTool('hwid_devices_list_all', { description: 'List all HWID devices across all users (paginated: pass size to get more than the default 25)', inputSchema: z.object(listQueryParams) }, async (params) => {
        try {
            const result = await client.getAllHwidDevices(params);
            return toolResult(result);
        } catch (e) {
            return toolError(e);
        }
    });

    server.registerTool('hwid_stats', { description: 'Get HWID device statistics', inputSchema: z.object({}) }, async () => {
        try {
            const result = await client.getHwidStats();
            return toolResult(result);
        } catch (e) {
            return toolError(e);
        }
    });

    // ⚠️ Схема тут ОБЯЗАТЕЛЬНА, и это не косметика: с пустой схемой панель молча отдавала
    // первые 5 записей при `total = 50`, а ответ выглядел полным.
    server.registerTool('hwid_top_users', { description: 'Get users with most HWID devices (paginated: pass size, default is only 5)', inputSchema: z.object({
        start: z.number().optional().describe('Offset, default 0'),
        size: z
            .number()
            .optional()
            .describe('How many users to return, default 5, max 100'),
    }) }, async (params) => {
        try {
            const result = await client.getHwidTopUsers(params);
            return toolResult(result);
        } catch (e) {
            return toolError(e);
        }
    });

    if (readonly) return;

    server.registerTool('hwid_device_create', { description: 'Create a HWID device entry for a user', inputSchema: z.object({
        userId: z.number().describe('Numeric user ID (API 3.x create-user-hwid-device.command requires numeric userId in body)'),
        hwid: z.string().describe('Hardware ID'),
        platform: z.string().optional().describe('Device platform'),
        osVersion: z.string().optional().describe('OS version'),
        deviceModel: z.string().optional().describe('Device model'),
        userAgent: z.string().optional().describe('User agent string'),
        requestIp: z.string().optional().describe('IP the device was seen from'),
    }) }, async (params) => {
        try {
            const result = await client.createUserHwidDevice(params);
            return toolResult(result);
        } catch (e) {
            return toolError(e);
        }
    });

    server.registerTool('hwid_device_delete', { description: 'Delete a specific HWID device', inputSchema: z.object({
        userId: z.number().describe('Numeric user ID (API 3.x delete-user-hwid-device.command requires numeric userId in body)'),
        hwid: z.string().describe('HWID of the device to delete'),
    }) }, async ({ userId, hwid }) => {
        try {
            const result = await client.deleteHwidDevice(userId, hwid);
            return toolResult(result);
        } catch (e) {
            return toolError(e);
        }
    });

    server.registerTool('hwid_devices_delete_all', { description: 'Delete all HWID devices for a user', inputSchema: z.object({
        userId: z.number().describe('Numeric user ID (API 3.x delete-all-user-hwid-devices.command requires numeric userId in body)'),
    }) }, async ({ userId }) => {
        try {
            const result =
                await client.deleteAllUserHwidDevices(userId);
            return toolResult(result);
        } catch (e) {
            return toolError(e);
        }
    });
}
