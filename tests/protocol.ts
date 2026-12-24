/**
 * Настоящий сервер настоящим клиентом, по обоим протоколам: `initialize` (2025) и `server/discover`
 * (2026-07-28). Панель — локальная подделка, которая в каждый ответ кладёт секреты.
 *
 * Зачем, если есть regression.ts. Там сервер подделан, и обёртка `withAnnotations` проверяется
 * на нашем же представлении об SDK. Сменился способ регистрации — подделка этого не заметит, а
 * приватные ключи Reality молча поедут в расшифровку сессии. Здесь ответ берётся с провода.
 *
 * Запуск: npm run check:protocol (собирает сервер в node_modules/.cache/server.mjs).
 */
import { createServer as createHttp } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { McpServer } from '@modelcontextprotocol/server';
import { WRAPPED } from '../src/tools/annotate.js';

const SERVER = fileURLToPath(new URL('./server.mjs', import.meta.url));
const SECRET = 'СЕКРЕТ-С-ПРОВОДА';
const MARK = '«вычищено сервером MCP»';
/** Их смысл — выдать секрет; список повторён нарочно: расширили в annotate.ts — подтвердить и здесь. */
const PRODUCERS = ['api_tokens_create', 'keygen_get', 'system_generate_x25519'];

let failed = 0;
function check(name: string, ok: boolean, detail = '') {
    console.log(`${ok ? '✓' : '✗'} ${name}${ok || !detail ? '' : ` — ${detail}`}`);
    if (!ok) failed++;
}

// Новый способ регистрации в SDK обязан быть либо обёрнут, либо осознанно исключён.
const registrars = Object.getOwnPropertyNames(McpServer.prototype).filter((name) => /^register/.test(name));
const known = [...WRAPPED, 'registerPrompt'];
check('все способы регистрации SDK известны обёртке',
    registrars.every((name) => known.includes(name)) && known.every((name) => registrars.includes(name)),
    `в SDK: ${registrars.join(', ')}`);

const secrets = {
    uuid: '00000000-0000-4000-8000-000000000001', name: 'ru1',
    privateKey: SECRET, vlessUuid: SECRET, trojanPassword: SECRET, ssPassword: SECRET, clientSecret: SECRET,
    botToken: SECRET, pass: SECRET, proxyUrl: `socks5://user:${SECRET}@10.0.0.1:1080`,
};
let hits = 0;
const panel = createHttp((req, res) => {
    req.resume();
    req.on('end', () => {
        hits++;
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ response: { ...secrets, nested: [{ deep: secrets }] } }));
    });
});
await new Promise<void>((resolve) => panel.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${(panel.address() as AddressInfo).port}`;

/** Обязательные аргументы по схеме. Необязательные не передаём: среди них пути для записи файлов. */
function sample(schema: any): any {
    if (schema.const !== undefined) return schema.const;
    if (schema.enum) return schema.enum[0];
    const union = schema.anyOf ?? schema.oneOf;
    if (union) return sample(union[0]);
    switch (Array.isArray(schema.type) ? schema.type[0] : schema.type) {
        case 'object': return Object.fromEntries((schema.required ?? []).map((key: string) => [key, sample(schema.properties[key])]));
        case 'array': return schema.minItems ? [sample(schema.items)] : [];
        case 'integer': case 'number': return Math.max(1, schema.minimum ?? 1);
        case 'boolean': return true;
        case 'string':
            if (schema.format === 'uuid') return secrets.uuid;
            if (schema.format === 'date-time') return '2026-01-01T00:00:00.000Z';
            if (schema.format === 'uri') return 'https://example.com';
            return '1'.padEnd(schema.minLength ?? 1, '1');
        default: return {};
    }
}

/** JSON с ключами по алфавиту: сравниваем содержание, а не порядок. */
function canonical(value: unknown): string {
    return JSON.stringify(value, (_key, v) => v && typeof v === 'object' && !Array.isArray(v)
        ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v);
}

const listings: string[] = [];
for (const [label, mode, era] of [
    ['2025', 'legacy', '2025-11-25'],
    ['2026', { pin: '2026-07-28' }, '2026-07-28'],
] as const) {
    const client = new Client({ name: 'protocol-test', version: '1' }, { versionNegotiation: { mode } } as any);
    await client.connect(new StdioClientTransport({
        command: process.execPath,
        args: [SERVER],
        env: { REMNAWAVE_BASE_URL: base, REMNAWAVE_API_TOKEN: 'test-token' },
    }));
    check(`${label}: согласован протокол ${era}`,
        client.getNegotiatedProtocolVersion() === era, String(client.getNegotiatedProtocolVersion()));

    const { tools } = await client.listTools();
    const { resources } = await client.listResources();
    const { prompts } = await client.listPrompts();
    // `$schema` SDK v2 ставит по-разному: старым клиентам — явно, порядок ключей тоже свой.
    listings.push(canonical([
        tools.map((tool) => ({ ...tool, inputSchema: { ...tool.inputSchema, $schema: undefined } })),
        resources, prompts,
    ]));

    const leaks: string[] = [];
    const producers: string[] = [];
    let answered = 0;
    for (const tool of tools) {
        const before = hits;
        const text = await client.callTool({ name: tool.name, arguments: sample(tool.inputSchema) })
            .then((r) => JSON.stringify(r), (e) => String(e));
        if (hits > before && text.includes('ru1')) answered++;
        if (text.includes(SECRET)) (PRODUCERS.includes(tool.name) ? producers : leaks).push(tool.name);
    }
    check(`${label}: секретов нет в ответах инструментов`, leaks.length === 0, leaks.join(', '));
    // Без этого порога проверка выше прошла бы и там, где до панели ничего не дошло.
    check(`${label}: данные панели вернули ${answered} из ${tools.length} инструментов (нужно ≥ 150)`, answered >= 150);
    check(`${label}: генераторы ключей отдают секрет`, producers.length === PRODUCERS.length, producers.join(', '));

    const uris = [...resources.map((r) => r.uri), 'remnawave://users/1'];
    for (const uri of uris) {
        const text = JSON.stringify(await client.readResource({ uri }));
        check(`${label}: ресурс ${uri} вычищен`, !text.includes(SECRET) && text.includes('ru1'), text.slice(0, 120));
    }

    const annotated = tools.filter((t) => t.annotations?.readOnlyHint).map((t) => t.name);
    check(`${label}: readOnlyHint у чтения есть, у мутаций нет`,
        annotated.includes('nodes_list') && !annotated.some((n) => /(create|update|delete|restart|reset)/.test(n)));

    const before = hits;
    const refused = await client.callTool({
        name: 'node_integrations_update',
        arguments: { uuid: secrets.uuid, config: { telegram: { botToken: MARK } } },
    });
    check(`${label}: заглушка на запись — отказ без запроса к панели`,
        refused.isError === true && JSON.stringify(refused).includes('заглушка вычистки') && hits === before,
        JSON.stringify(refused).slice(0, 160));
    await client.close();
}
check('оба протокола отдают один список инструментов, ресурсов и промптов', listings[0] === listings[1]);

panel.close();
console.log(failed === 0 ? '\nВСЕ ПРОВЕРКИ ПРОЙДЕНЫ' : `\nПРОВАЛОВ: ${failed}`);
process.exit(failed === 0 ? 0 : 1);
