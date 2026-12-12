import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { isIP } from 'node:net';
import { extname, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import pg from 'pg';
import { api } from './api.ts';

const origin = new URL(process.env.PUBLIC_ORIGIN || process.env.RENDER_EXTERNAL_URL || '');
const connectionString = new URL(process.env.DATABASE_URL || '');
const rateSecret = process.env.RATE_SECRET;
if (origin.protocol !== 'https:' || !rateSecret || rateSecret.length < 32) {
  throw new Error('Configure an HTTPS public origin and a private RATE_SECRET');
}
for (const key of ['sslmode', 'sslcert', 'sslkey', 'sslrootcert']) {
  connectionString.searchParams.delete(key);
}
const pool = new pg.Pool({
  connectionString: connectionString.href,
  ssl: { rejectUnauthorized: true, ca: process.env.DATABASE_CA_CERT },
  max: 4,
  connectionTimeoutMillis: 5000
});
pool.on('error', () => console.error('Idle database connection failed'));

function statement(sql: string) {
  let parameter = 0;
  return sql.replace(/\?/g, () => '$' + ++parameter);
}
const store = {
  async query(sql: string, ...args: unknown[]) {
    return (await pool.query(statement(sql), args)).rows;
  },
  async batch(rows: [string, ...unknown[]][]) {
    const client = await pool.connect();
    let discard = false;
    try {
      await client.query('BEGIN');
      for (const [sql, ...args] of rows) await client.query(statement(sql), args);
      await client.query('COMMIT');
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch {
        discard = true;
      }
      throw error;
    } finally {
      client.release(discard);
    }
  }
};

const assetsRoot = resolve('build/web');
const contentTypes: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.wasm': 'application/wasm'
};
async function assets(pathname: string, method: string) {
  if (method !== 'GET' && method !== 'HEAD') return new Response(null, { status: 405 });
  const file = extname(pathname)
    ? resolve(assetsRoot, '.' + decodeURIComponent(pathname))
    : resolve(assetsRoot, 'index.html');
  if (!file.startsWith(assetsRoot + sep)) return new Response(null, { status: 404 });
  const info = await stat(file, { throwIfNoEntry: false });
  if (!info?.isFile()) return new Response(null, { status: 404 });
  const body = method === 'HEAD' ? null : Readable.toWeb(createReadStream(file));
  return new Response(body as ReadableStream | null, {
    headers: {
      'Content-Length': String(info.size),
      'Content-Type': contentTypes[extname(file)] || 'application/octet-stream'
    }
  });
}

await stat(resolve(assetsRoot, 'index.html'));
const env = { ...process.env, PUBLIC_ORIGIN: origin.origin, LOCAL_ORIGIN: undefined };
const server = createServer(async (req, res) => {
  try {
    const target = req.url || '/';
    const url = new URL(origin.origin + target);
    const headers = new Headers(req.headers as Record<string, string>);
    const forwarded = process.env.RENDER === 'true'
      ? headers.get('x-forwarded-for')?.split(',').at(-1)?.trim()
      : undefined;
    headers.set('cf-connecting-ip', forwarded && isIP(forwarded) ? forwarded : req.socket.remoteAddress || 'unknown');
    const method = req.method || 'GET';
    const options: RequestInit & { duplex?: 'half' } = { method, headers };
    if (method === 'POST') {
      options.body = Readable.toWeb(req) as ReadableStream;
      options.duplex = 'half';
    }
    const response = await api(new Request(url, options), env, store, () => assets(url.pathname, method));
    res.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) await pipeline(Readable.fromWeb(response.body as any), res);
    else res.end();
  } catch {
    if (res.headersSent) res.destroy();
    else res.writeHead(503, { 'Cache-Control': 'no-store' }).end('Service unavailable');
  }
});
server.listen(Number(process.env.PORT || 10000), '0.0.0.0');
process.once('SIGTERM', () => server.close(() => void pool.end()));
