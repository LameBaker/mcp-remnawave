import { McpServer } from '@modelcontextprotocol/server';

/**
 * Две вещи, которые дешевле сделать в ОДНОМ месте, чем в сотнях вызовов регистрации.
 *
 * 1. АННОТАЦИИ. Без `annotations.readOnlyHint` клиент обязан считать инструмент разрушительным:
 *    в Codex `requires_mcp_tool_approval` берёт `destructive_hint.unwrap_or(true)`, поэтому
 *    подтверждения требовало ВСЁ, включая чтение, а в `codex exec` (политика `never`) чтение
 *    панели просто падало. Помечаем читающие инструменты; мутации намеренно остаются без
 *    аннотаций, то есть продолжают спрашивать.
 *    ⚠️ Аннотации — это ПОДСКАЗКИ, а не enforcement (спецификация MCP). Ручные списки
 *    подтверждений в конфигах обоих агентов снимать можно только после прогона, который
 *    покажет, что одиночная мутация всё ещё спрашивается, а новый инструмент не разрешается сам.
 *    ⚠️ И `isReadOnly` — РЕГУЛЯРКА ПО ИМЕНИ, а не разбор того, что инструмент делает: инструмент,
 *    названный не по конвенции, будет размечен неверно. Поэтому списки подтверждений в конфигах
 *    остаются независимой защитой, а не дублем.
 *
 * 2. ВЫЧИСТКА СЕКРЕТОВ ИЗ ОТВЕТА. Панель отдаёт приватные ключи Reality прямо в теле ответа
 *    `nodes_list`, `nodes_get`, конфиг-профилей И ресурса `remnawave://nodes`, а `JSON.stringify`
 *    клал их в расшифровку сессии целиком. Запрет «не звать сырые инструменты» держался только
 *    на тексте инструкции и обходился предодобрением. Чистим в коде — тогда обходить нечего.
 *
 * ⛔ ГРАНИЦЫ ВЫЧИСТКИ — заявлять шире, чем сделано, нельзя (разбор Codex 13.09.2026).
 * Чистятся: `content[].text`, `contents[].text` (ресурсы) и `structuredContent` — первые два
 * только если текст разбирается как JSON. НЕ чистятся: текст, который JSON'ом не является
 * (секрет в прозе останется), содержимое НЕ текстовых частей (image/audio/blob), и текст
 * исключения — если обработчик бросил, ответ формирует SDK мимо этой обёртки.
 */

/**
 * Ключи, значение которых не должно попадать в вывод ни при каких условиях.
 * `vlessUuid`, `trojanPassword`, `ssPassword` — учётные данные подключения человека из объекта
 * пользователя: точное `password` их не ловит, и `users_get*` отдавал их открытым текстом (25.09.2026).
 * С 3.4 совпадение по ОКОНЧАНИЮ имени, а не по имени целиком: в конфигах интеграций нод и в
 * настройках OAuth2 ключи называются как угодно (`clientSecret`, `botToken`, `cloudApiKey`).
 * `pass` — только целиком: так Xray называет пароль исходящих `http` и `socks`, а он лежит в сниппетах
 * и в собранном конфиге. По окончанию оно задело бы `bypass`.
 */
const SECRET_KEYS = /(privateKey|private_key|password|secret|secretKey|apiKey|api_key|token|accessToken|refreshToken|vlessUuid|trojanPassword|ssPassword)$|^pass$/i;

/**
 * Инструменты, чей СМЫСЛ — выдать секрет. Для них вычистка отключена: иначе генератор ключей
 * возвращал бы «***» и становился бесполезным.
 */
const SECRET_PRODUCERS = new Set([
    'system_generate_x25519',
    'keygen_get',
    'api_tokens_create',
]);

const READ_ONLY = [
    /_list$/, /_get$/, /_get_.+$/, /^system_/, /_stats$/, /_stats_.+$/,
    /^auth_status$/, /^inbounds_list$/, /_usage$/, /_top_users$/,
    /^subscription_info$/, /^subscriptions_get_.+$/, /_resolve$/,
    /_accessible_nodes$/, /_metadata$/, /_history_list$/, /_reports$/,
    /^bandwidth_/, /_request_history$/, /_list_all$/,
];

function isReadOnly(name: string): boolean {
    if (/(create|update|delete|enable|disable|restart|reset|revoke|bulk|add|remove|upsert|truncate|execute|reorder|clone|drop)/i.test(name)) {
        return false;
    }
    return READ_ONLY.some((re) => re.test(name));
}

const REDACTED = '«вычищено сервером MCP»';

/** `socks5://user:pass@host:port` — пароль внутри URL ключом не назовёшь (`proxyUrl` нод). Бывает и `socks5://TOKEN@host`. */
const URL_CREDENTIALS = /^([a-z][a-z0-9+.-]*:\/\/(?:[^:@/\s]+:(?=[^@/\s]))?)[^@/\s]+@/i;

function redact(value: unknown): unknown {
    if (typeof value === 'string' && URL_CREDENTIALS.test(value)) {
        return value.replace(URL_CREDENTIALS, `$1${REDACTED}@`);
    }
    if (Array.isArray(value)) return value.map(redact);
    if (value && typeof value === 'object') {
        const out: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
            out[k] = SECRET_KEYS.test(k) && typeof v === 'string' && v.length > 0
                ? REDACTED
                : redact(v);
        }
        return out;
    }
    return value;
}

/** Чистит JSON внутри `text`. Не JSON — оставляет как есть: ломать чужой формат хуже. */
function redactTextParts(parts: unknown): void {
    if (!Array.isArray(parts)) return;
    for (const part of parts as Array<{ text?: unknown }>) {
        if (!part || typeof part.text !== 'string') continue;
        try {
            part.text = JSON.stringify(redact(JSON.parse(part.text)), null, 2);
        } catch {
            // не JSON — трогать нечего
        }
    }
}

/** Ответ инструмента (`content`, `structuredContent`) и ответ ресурса (`contents`). */
function redactResult(result: unknown): unknown {
    const r = result as { content?: unknown; contents?: unknown; structuredContent?: unknown };
    if (!r || typeof r !== 'object') return result;
    redactTextParts(r.content);
    redactTextParts(r.contents);
    if (r.structuredContent && typeof r.structuredContent === 'object') {
        r.structuredContent = redact(r.structuredContent);
    }
    return result;
}

/** Путь к первой строке с заглушкой вычистки во входе инструмента, или null. */
function findRedacted(value: unknown, path: string): string | null {
    if (typeof value === 'string') return value.includes(REDACTED) ? path : null;
    if (value && typeof value === 'object') {
        for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
            const hit = findRedacted(v, Array.isArray(value) ? `${path}[${k}]` : `${path}.${k}`);
            if (hit) return hit;
        }
    }
    return null;
}

/**
 * 🔴 Заглушку вычистки нельзя записать в панель ни одним инструментом. Модель видит секреты
 * только заглушкой и правит «прочитал → поменял → залил»: так `clientSecret` OAuth2 или ключ
 * в конфиге интеграции нод заменились бы строкой «вычищено» — вход и интеграция ломаются
 * молча. Раньше отказ стоял в одном `config_profiles_update`; с суффиксной вычисткой (3.4)
 * заглушка доезжает до многих тулов, поэтому отказ — здесь, для всех мутирующих сразу.
 */
function wrapCallback(name: string, cb: unknown, hasInput: boolean): unknown {
    if (typeof cb !== 'function') return cb;
    const fn = cb as (...a: unknown[]) => unknown;
    // Без inputSchema SDK v2 первым аргументом даёт не вход, а контекст запроса — обходить его незачем.
    const guard = hasInput && !isReadOnly(name);
    const run = async (...args: unknown[]) => {
        const hit = guard ? findRedacted(args[0], 'arguments') : null;
        if (hit) {
            return {
                content: [{
                    type: 'text' as const,
                    text: `Error: отказ: в ${hit} лежит заглушка вычистки секрета вместо настоящего значения. ` +
                        'Не передавай поле с секретом вовсе (или передай настоящее значение) — иначе панель сохранит заглушку.',
                }],
                isError: true,
            };
        }
        return fn(...args);
    };
    if (SECRET_PRODUCERS.has(name)) return run;
    return async (...args: unknown[]) => redactResult(await run(...args));
}

/**
 * Обёртка над сервером: каждый обработчик проходит вычистку, читающие инструменты получают
 * аннотацию. Регистрирующий код при этом не меняется ни на строку.
 *
 * 🔑 Обёрнуты оба способа регистрации, которые отдают данные панели в SDK v2, — `registerTool`
 * и `registerResource`; `registerPrompt` панель не читает. Прежняя версия знала один `tool`, и
 * `registerAllResources` ходил мимо: ресурс `remnawave://nodes` отдавал приватные ключи Reality
 * в обход вычистки (разбор Codex 13.09.2026). Появится в SDK новый `register*` — упадёт
 * `tests/protocol.ts`: решить, оборачивать ли его. ⚠️ Вне обёртки остаётся правка уже
 * зарегистрированного инструмента через `RegisteredTool.update({ callback })` — так у нас никто
 * не делает, и если понадобится, вычистку придётся навесить на новый обработчик руками.
 */
export const WRAPPED = new Set(['registerTool', 'registerResource']);

export function withAnnotations(server: McpServer): McpServer {
    return new Proxy(server, {
        get(target, prop, receiver) {
            const value = Reflect.get(target, prop, receiver);
            // Остальные методы отдаём привязанными к настоящему серверу: вызванные на прокси,
            // они получили бы `this` = прокси, и любое обращение к внутреннему состоянию SDK
            // пошло бы через эти же ловушки.
            if (typeof prop !== 'string' || !WRAPPED.has(prop)) {
                return typeof value === 'function' ? value.bind(target) : value;
            }
            const original = value as (...a: unknown[]) => unknown;
            return (name: string, ...rest: unknown[]) => {
                const args = [...rest];
                const last = args.length - 1;
                if (prop === 'registerTool') {
                    // registerTool(name, config, cb)
                    const config = args[0] as { inputSchema?: unknown; annotations?: object };
                    args[last] = wrapCallback(name, args[last], config.inputSchema !== undefined);
                    if (isReadOnly(name)) {
                        // Свои аннотации вызывающего дополняем, а не затираем.
                        args[0] = { ...config, annotations: { ...config.annotations, readOnlyHint: true } };
                    }
                } else {
                    // registerResource(name, uri | template, metadata, cb): первый аргумент — URI, не вход.
                    args[last] = wrapCallback(name, args[last], false);
                }
                return original.apply(target, [name, ...args]);
            };
        },
    });
}
