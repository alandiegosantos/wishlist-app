import { api } from './api.ts';
export default {
  async fetch(r: Request, e: any) {
    let client: any;
    try {
      let store;
      if (e.HYPERDRIVE && new URL(r.url).pathname.startsWith('/api/')) {
        const {
          Client
        } = await import('pg');
        client = new Client({
          connectionString: e.HYPERDRIVE.connectionString
        });
        await client.connect();
        const query = async (sql: string, ...args: any[]) => {
          let i = 0;
          return (await client.query(sql.replace(/\?/g, () => '$' + ++i), args)).rows;
        };
        store = {
          query,
          async batch(rows: any[][]) {
            await query('BEGIN');
            try {
              for (const [sql, ...args] of rows) await query(sql, ...args);
              await query('COMMIT');
            } catch (err) {
              await query('ROLLBACK');
              throw err;
            }
          }
        };
      } else {
        const statement = (s: string, ...a: any[]) => a.length ? e.DB.prepare(s).bind(...a) : e.DB.prepare(s);
        store = {
          query: async (s: string, ...a: any[]) => (await statement(s, ...a).all()).results,
          batch: (rows: any[][]) => e.DB.batch(rows.map(([s, ...a]) => statement(s, ...a)))
        };
      }
      return await api(r, e, store, () => e.ASSETS.fetch(r));
    } finally {
      await client?.end();
    }
  }
};
