import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { loadConfig } from './config.js';
import { createServer } from './server.js';

const config = loadConfig();

// serveStdio, а не connect(new StdioServerTransport()): второй обслуживает только протоколы
// 2025 года, первый — и их, и 2026-07-28, выбирая по первому сообщению клиента.
serveStdio(() => createServer(config), {
    onerror: (error) => console.error(`remnawave-mcp: ${error.message}`),
});
