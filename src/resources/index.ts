import { McpServer, ResourceTemplate } from '@modelcontextprotocol/server';
import { RemnawaveClient } from '../client/index.js';

export function registerAllResources(
    server: McpServer,
    client: RemnawaveClient,
) {
    server.registerResource(
        'panel-stats',
        'remnawave://stats',
        {
            description:
                'Current Remnawave panel statistics (users, nodes, traffic, system)',
            mimeType: 'application/json',
        },
        async () => {
            const stats = await client.getStats();
            return {
                contents: [
                    {
                        uri: 'remnawave://stats',
                        mimeType: 'application/json',
                        text: JSON.stringify(stats, null, 2),
                    },
                ],
            };
        },
    );

    server.registerResource(
        'panel-nodes',
        'remnawave://nodes',
        {
            description: 'Status of all Remnawave nodes (online/offline, traffic)',
            mimeType: 'application/json',
        },
        async () => {
            const nodes = await client.getNodes();
            return {
                contents: [
                    {
                        uri: 'remnawave://nodes',
                        mimeType: 'application/json',
                        text: JSON.stringify(nodes, null, 2),
                    },
                ],
            };
        },
    );

    server.registerResource(
        'panel-health',
        'remnawave://health',
        {
            description: 'Remnawave panel health check',
            mimeType: 'application/json',
        },
        async () => {
            const health = await client.getHealth();
            return {
                contents: [
                    {
                        uri: 'remnawave://health',
                        mimeType: 'application/json',
                        text: JSON.stringify(health, null, 2),
                    },
                ],
            };
        },
    );

    server.registerResource(
        'user-details',
        new ResourceTemplate('remnawave://users/{userId}', {
            list: undefined,
        }),
        {
            description: 'Detailed information about a specific Remnawave user',
            mimeType: 'application/json',
        },
        async (uri, params) => {
            // В 3.x у пользователя нет uuid — только числовой id, поэтому и параметр шаблона
            // `{userId}`. Имя в шаблоне и в params должно совпадать: при расхождении в запрос
            // уходил undefined (разбор Codex 13.09.2026).
            const user = await client.getUserById(params.userId as string);
            return {
                contents: [
                    {
                        uri: uri.href,
                        mimeType: 'application/json',
                        text: JSON.stringify(user, null, 2),
                    },
                ],
            };
        },
    );
}
