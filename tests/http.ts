/**
 * HTTP-вход настоящим клиентом по обоим протоколам: токен, состав инструментов, отсутствие секретов
 * и ссылок доступа. Панель — локальная подделка. Запуск: npm run check:http.
 */
import { createServer as createHttp, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { createHttpServer } from '../src/http.js';
import { REMOTE_TOOLS } from '../src/remote.js';

const SECRET = 'СЕКРЕТ-С-ПРОВОДА';
const TOKEN = 'x'.repeat(40);
let failed = 0;
function check(name: string, ok: boolean, detail = '') {
    console.log(`${ok ? '✓' : '✗'} ${name}${ok || !detail ? '' : ` — ${detail}`}`);
    if (!ok) failed++;
}
const listen = async (server: Server) => {
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
};

const data = {
    uuid: '00000000-0000-4000-8000-000000000001', name: 'ru1',
    privateKey: SECRET, vlessUuid: SECRET, trojanPassword: SECRET,
    rawInbound: `{"settings":{"decryption":"${SECRET}"}}`, mapper: { xrayJson: [{ op: 'set', to: 'x', value: SECRET }] },
    finalMask: { any: SECRET }, muxParams: SECRET, sockoptParams: SECRET, xhttpExtraParams: SECRET,
    subscriptionUrl: `https://sub.example/${SECRET}`, shortUuid: SECRET, links: [SECRET], ssConfLinks: { a: SECRET },
};
/** Панель принимает эти выборки телом POST: данных они не меняют. */
const READS_BY_POST = new Set(['POST /api/bandwidth-stats/nodes/usage', 'POST /api/bandwidth-stats/nodes/users']);
const writes = new Set<string>();
const paths: string[] = [];
let failure: unknown;
const panel = createHttp((req, res) => {
    paths.push(req.url ?? '');
    if (req.method !== 'GET') writes.add(`${req.method} ${req.url?.split('?')[0]}`);
    req.resume();
    if (failure) {
        res.writeHead(500, { 'content-type': 'application/json' });
        return res.end(JSON.stringify(failure));
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ response: { ...data, nested: [{ deep: data }] } }));
});
const config = { baseUrl: await listen(panel), apiToken: 'panel-token', readonly: false };
const server = createHttpServer(config, TOKEN);
const base = await listen(server);

let refused = false;
try { createHttpServer(config, 'short'); } catch { refused = true; }
check('короткий или пустой токен — сервер не стартует', refused);
check('/healthz отвечает без токена', (await fetch(`${base}/healthz`)).status === 200);
check('другой путь — 404', (await fetch(`${base}/`)).status === 404);
for (const [label, headers] of [['без токена', {}], ['с чужим токеном', { authorization: `Bearer ${'y'.repeat(40)}` }]] as const) {
    check(`${label} — 401`, (await fetch(`${base}/mcp`, { method: 'POST', headers, body: '{}' })).status === 401);
}
const auth = { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' };
const big = await fetch(`${base}/mcp`, { method: 'POST', headers: auth, body: 'x'.repeat(1024 * 1024 + 1) })
    .then((r) => r.status, () => 413);
check('тело больше 1 МиБ — отказ', big === 413, String(big));

check('пакет JSON-RPC — 400', (await fetch(`${base}/mcp`, { method: 'POST', headers: auth, body: `${' '.repeat(2000)}[{}]` })).status === 400);

function sample(schema: any): any {
    if (schema.const !== undefined) return schema.const;
    if (schema.enum) return schema.enum[0];
    const union = schema.anyOf ?? schema.oneOf;
    if (union) return sample(union[0]);
    switch (Array.isArray(schema.type) ? schema.type[0] : schema.type) {
        case 'object': return Object.fromEntries((schema.required ?? []).map((k: string) => [k, sample(schema.properties[k])]));
        case 'array': return schema.minItems ? [sample(schema.items)] : [];
        case 'integer': case 'number': return Math.max(1, schema.minimum ?? 1);
        case 'boolean': return true;
        case 'string':
            if (schema.format === 'uuid') return data.uuid;
            if (schema.format === 'date-time') return '2026-01-01T00:00:00.000Z';
            return '1'.padEnd(schema.minLength ?? 1, '1');
        default: return {};
    }
}

for (const [label, mode] of [['2025', 'legacy'], ['2026', { pin: '2026-07-28' }]] as const) {
    const client = new Client({ name: 'http-test', version: '1' }, { versionNegotiation: { mode } } as any);
    await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
        requestInit: { headers: { authorization: `Bearer ${TOKEN}` } },
    }));
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name);
    check(`${label}: состав ровно REMOTE_TOOLS (${names.length})`,
        names.length === REMOTE_TOOLS.size && names.every((n) => REMOTE_TOOLS.has(n)),
        [...REMOTE_TOOLS].filter((n) => !names.includes(n)).join(', '));
    check(`${label}: у всех readOnlyHint`, tools.every((t) => t.annotations?.readOnlyHint));
    const leaks: string[] = [];
    let answered = 0;
    for (const tool of tools) {
        const text = await client.callTool({ name: tool.name, arguments: sample(tool.inputSchema) })
            .then((r) => JSON.stringify(r), (e) => String(e));
        if (text.includes('ru1')) answered++;
        if (text.includes(SECRET)) leaks.push(tool.name);
    }
    check(`${label}: секретов и ссылок доступа нет`, leaks.length === 0, leaks.join(', '));
    check(`${label}: данные вернули ${answered} из ${tools.length} (нужно ≥ 40)`, answered >= 40);
    const denied = await client.callTool({ name: 'users_delete', arguments: { uuid: data.uuid } })
        .then((r) => r.isError === true, () => true);
    check(`${label}: users_delete недоступен`, denied);
    // Аргумент не должен уводить запрос на другой путь панели.
    const before = paths.length;
    const escapes = ['../../keygen', '..', '.\t./.\t./keygen', '%2e%2e/%2e%2e/keygen', '..\\..\\keygen', 'a/../../../keygen', 'a?b', 'a#b'];
    let blocked = 0;
    for (const value of escapes) {
        for (const [name, args] of [['users_get_by_username', { username: value }], ['users_get', { userId: value }],
            ['hwid_devices_list', { userId: value }]] as const) {
            blocked += await client.callTool({ name, arguments: args }).then((r) => (r.isError ? 1 : 0), () => 1);
        }
    }
    check(`${label}: подстановка в путь отклонена до сети`, blocked === escapes.length * 3 && paths.length === before,
        paths.slice(before).join(', '));
    for (const body of [{ detail: SECRET }, { message: `see https://sub.example/${SECRET}` }]) {
        failure = body;
        const text = JSON.stringify(await client.callTool({ name: 'nodes_list', arguments: {} }));
        check(`${label}: текст ошибки панели без её тела и адресов`, !text.includes(SECRET) && text.includes('Remnawave API error'), text);
    }
    failure = { message: 'Validation failed', errors: [{ path: ['tz'], message: 'must match /^[A-Z]+$/' }, { path: ['size'], message: 'Too big' }] };
    const detail = JSON.stringify(await client.callTool({ name: 'nodes_list', arguments: {} }));
    check(`${label}: разбор ошибок валидации не обрезан`, detail.includes('Too big'), detail);
    failure = undefined;
    await client.close();
}
check('к панели уходили только GET и известные чтения через POST', [...writes].every((w) => READS_BY_POST.has(w)), [...writes].join(', '));

server.close(); panel.close();
console.log(failed === 0 ? '\nВСЕ ПРОВЕРКИ ПРОЙДЕНЫ' : `\nПРОВАЛОВ: ${failed}`);
process.exit(failed === 0 ? 0 : 1);
