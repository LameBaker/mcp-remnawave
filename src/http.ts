import { createHash, timingSafeEqual } from 'node:crypto';
import { createServer as createHttp, type Server } from 'node:http';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { Config, loadConfig } from './config.js';
import { createRemoteServer } from './remote.js';

/**
 * HTTP-вход (Streamable HTTP, без сессий) для работы за MCP-гейтвеем. Сотрудников и права проверяет
 * гейтвей, здесь — только его сервисный токен. Наружу не публиковать.
 * Состав инструментов — `remote.ts`; `REMNAWAVE_READONLY` на него не влияет: записи здесь нет вовсе.
 */
const MIN_TOKEN_LENGTH = 32;
const MAX_BODY = 1024 * 1024;

const digest = (value: string) => createHash('sha256').update(value).digest();

export function createHttpServer(config: Config, token: string): Server {
    if (token.length < MIN_TOKEN_LENGTH) {
        throw new Error(`MCP_HTTP_TOKEN must be at least ${MIN_TOKEN_LENGTH} characters`);
    }
    const expected = digest(`Bearer ${token}`);
    const handler = createMcpHandler(() => createRemoteServer(config), {
        maxRequestBodySize: MAX_BODY,
        onerror: (error) => console.error(`remnawave-mcp: ${error.message}`),
    });

    const server = createHttp(async (req, res) => {
        const path = (req.url ?? '/').split('?')[0];
        const reply = (status: number, text: string) => res.writeHead(status, { 'content-type': 'text/plain' }).end(text);
        if (path === '/healthz') return reply(200, 'ok');
        if (path !== '/mcp') return reply(404, 'not found');
        if (!timingSafeEqual(digest(req.headers.authorization ?? ''), expected)) return reply(401, 'unauthorized');

        const abort = new AbortController();
        res.on('close', () => abort.abort());
        try {
            const chunks: Buffer[] = [];
            let size = 0;
            for await (const chunk of req) {
                size += chunk.length;
                if (size > MAX_BODY) return reply(413, 'payload too large');
                chunks.push(chunk);
            }
            const body = Buffer.concat(chunks);
            // Пакеты JSON-RPC убраны из протокола в 2025-06-18; отмена внутри пакета подвешивает ответ SDK.
            if (/^\s*\[/.test(body.toString())) return reply(400, 'batches are not supported');
            const headers = new Headers();
            for (const [key, value] of Object.entries(req.headers)) {
                // Токен гейтвея дальше этой проверки не нужен.
                if (key !== 'authorization' && value !== undefined) headers.set(key, String(value));
            }
            const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
            const response = await handler.fetch(new Request('http://localhost/mcp', {
                method: req.method,
                headers,
                body: hasBody ? body : undefined,
                signal: abort.signal,
            }));
            res.writeHead(response.status, Object.fromEntries(response.headers));
            if (response.body) for await (const chunk of response.body) res.write(chunk);
            res.end();
        } catch (error) {
            if (abort.signal.aborted) return;
            console.error(`remnawave-mcp: ${(error as Error).message}`);
            if (res.headersSent) res.destroy();
            else reply(500, 'internal error');
        }
    });
    server.on('close', () => void handler.close());
    return server;
}

export function startHttp(): void {
    const port = Number(process.env.PORT ?? 3100);
    const server = createHttpServer(loadConfig(), process.env.MCP_HTTP_TOKEN ?? '');
    server.listen(port, () => console.error(`remnawave-mcp: HTTP on :${port}`));
    for (const signal of ['SIGTERM', 'SIGINT'] as const) {
        process.on(signal, () => server.close(() => process.exit(0)));
    }
}
