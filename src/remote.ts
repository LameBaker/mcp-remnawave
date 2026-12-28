import { McpServer } from '@modelcontextprotocol/server';
import { RemnawaveClient } from './client/index.js';
import { Config } from './config.js';
import { registerAllTools } from './tools/index.js';
import { withAnnotations } from './tools/annotate.js';

/**
 * Состав сервера для HTTP-входа: только чтение и только перечисленное ниже.
 *
 * Список разрешающий, а не запрещающий: новый инструмент после обновления контракта сам наружу
 * не выйдет. Нет и не должно быть здесь:
 *  - выдающих ключи и ссылки подключения (`keygen_get`, `system_generate_x25519`, `subscriptions_*`);
 *  - пишущих в файл на машине сервера (`subscription_templates_get`, `ip_control_get_geocheck_result`);
 *  - отдающих конфигурацию целиком (профили, сниппеты, настройки, интеграции);
 *  - ресурсов: у них нет разрешающего списка, а те же данные отдают инструменты.
 */
export const REMOTE_TOOLS = new Set([
    'users_list', 'users_get', 'users_get_by_username', 'users_get_by_email', 'users_get_by_tag',
    'users_tags_list', 'users_accessible_nodes', 'users_subscription_request_history',
    'nodes_list', 'nodes_get', 'nodes_tags_list',
    'hosts_list', 'hosts_get', 'hosts_tags_list',
    'inbounds_list', 'config_profiles_get_inbounds',
    'squads_list', 'squads_get', 'squads_accessible_nodes',
    'external_squads_list', 'external_squads_get',
    'hwid_devices_list', 'hwid_devices_list_all', 'hwid_stats', 'hwid_top_users',
    'subscription_request_history_list', 'subscription_request_history_stats',
    'system_stats', 'system_bandwidth_stats', 'system_stats_http', 'system_nodes_metrics',
    'system_nodes_statistics', 'system_health', 'system_metadata', 'system_stats_recap', 'system_stats_digest',
    'bandwidth_nodes_usage', 'bandwidth_nodes_top_users', 'bandwidth_user_usage', 'bandwidth_squad_usage',
    'bandwidth_squad_user_usage', 'bandwidth_nodes_users_usage', 'bandwidth_nodes_group_top_users',
    'billing_providers_list', 'billing_provider_get', 'billing_nodes_list', 'billing_history_list',
]);

/** По этим полям подключаются к VPN от имени человека: `shortUuid` — это хвост адреса подписки. */
const ACCESS_KEYS = /^(subscriptionUrl|shortUuid|links|ssConfLinks)$/i;

/**
 * Куски конфигурации Xray произвольного вида. Вычистка по именам полей на них не рассчитана: ключ лежит
 * в `decryption` или в значении правила `mapper`, а весь инбаунд бывает строкой.
 */
const RAW_CONFIG = /^(rawInbound|mapper|xhttpExtraParams|muxParams|sockoptParams|finalMask)$/i;

/** Текст ошибки панели — чужой: тело ответа и адреса из него наружу не идут. */
const cleanError = (text: string) => text
    .replace(/[{[]\s*[{["][\s\S]*$/, '…')
    .replace(/[a-z][a-z0-9+.-]*:\/\/\S+/gi, '<url>')
    .slice(0, 500);

function dropAccess(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(dropAccess);
    if (value && typeof value === 'object') {
        return Object.fromEntries(Object.entries(value)
            .filter(([key]) => !ACCESS_KEYS.test(key) && !RAW_CONFIG.test(key))
            .map(([key, v]) => [key, dropAccess(v)]));
    }
    return value;
}

type ToolResult = { content?: Array<{ text?: unknown }>; structuredContent?: unknown };

function clean(result: ToolResult): ToolResult {
    for (const part of result?.content ?? []) {
        if (typeof part.text !== 'string') continue;
        let parsed: unknown;
        try {
            parsed = JSON.parse(part.text);
        } catch {
            part.text = cleanError(part.text); // не JSON — текст ошибки
            continue;
        }
        part.text = JSON.stringify(dropAccess(parsed), null, 2);
    }
    if (result?.structuredContent) result.structuredContent = dropAccess(result.structuredContent);
    return result;
}

/** Пропускает к серверу только `REMOTE_TOOLS` и убирает из ответов ссылки доступа. */
function restrict(server: McpServer): McpServer {
    return new Proxy(server, {
        get(target, prop, receiver) {
            const value = Reflect.get(target, prop, receiver);
            if (prop !== 'registerTool') return typeof value === 'function' ? value.bind(target) : value;
            return (name: string, config: unknown, cb: (...a: unknown[]) => Promise<ToolResult>) => {
                if (!REMOTE_TOOLS.has(name)) return undefined;
                return value(name, config, async (...args: unknown[]) => clean(await cb(...args)));
            };
        },
    });
}

export function createRemoteServer(config: Config): McpServer {
    const server = new McpServer({ name: 'remnawave-mcp', version: '1.4.1' });
    registerAllTools(restrict(withAnnotations(server)), new RemnawaveClient(config), true);
    return server;
}
