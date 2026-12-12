import { DatabaseSync } from 'node:sqlite';
import { readFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { resolve, extname } from 'node:path';
import { api } from './api.ts';
export function sqlite(file = 'wishlist.sqlite') {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;' + readFileSync('migrations/001.sql', 'utf8'));
  function query(sql: string, ...args: any[]) {
    return db.prepare(sql).all(...args);
  }
  return {
    db,
    query,
    batch(rows: any[][]) {
      db.exec('BEGIN IMMEDIATE');
      try {
        for (const [sql, ...args] of rows) query(sql, ...args);
        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    }
  };
}
if (import.meta.main) {
  const origin = process.env.LOCAL_ORIGIN || 'http://localhost:8787',
    store = sqlite();
  createServer(async (req, res) => {
    try {
      const url = new URL(req.url!, origin);
      const r = await api(new Request(url, ({
        headers: (req.headers as any),
        method: req.method,
        ...(req.method === 'POST' ? {
          body: req,
          duplex: 'half'
        } : {})
      } as any)), {
        PUBLIC_ORIGIN: 'https://wishlist.example',
        RATE_SECRET: 'local-only',
        ...process.env,
        LOCAL_ORIGIN: origin
      }, store, () => {
        const root = resolve('build/web'),
          path = resolve(root, '.' + url.pathname);
        const file = path.startsWith(root + '/') && extname(path) && existsSync(path) ? path : root + '/index.html';
        return new Response(readFileSync(file), {
          headers: {
            'Content-Type': ({
              '.js': 'application/javascript',
              '.html': 'text/html',
              '.json': 'application/json',
              '.wasm': 'application/wasm',
              '.png': 'image/png',
              '.svg': 'image/svg+xml'
            } as any)[extname(file)] || 'application/octet-stream'
          }
        });
      });
      res.writeHead(r.status, Object.fromEntries(r.headers));
      res.end(Buffer.from(await r.arrayBuffer()));
    } catch {
      res.writeHead(503);
      res.end('Build web assets first');
    }
  }).listen(Number(new URL(origin).port) || 80, '127.0.0.1');
}
