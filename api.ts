import { clean, preview, search, buy, check, bounded } from './shop.ts';
const hex = (b: ArrayBuffer | Uint8Array) => Array.from(new Uint8Array(b), v => v.toString(16).padStart(2, '0')).join('');
const random = () => hex(crypto.getRandomValues(new Uint8Array(24)));
const digest = async (s: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const valid = (s: any) => typeof s === 'string' && /^[a-f0-9]{48}$/.test(s);
function field(v: any, n = 120, optional = false) {
  check(typeof v === 'string' && !v.includes('\0') && v.trim().length <= n && (optional || v.trim()), 'Enter ' + (optional ? 'up to ' : '1–') + n + ' characters');
  return v.trim();
}
function gift(b: any) {
  const {
    url,
    allow
  } = clean(b.url);
  return {
    name: field(b.name),
    note: field(b.note ?? '', 1000, true),
    url,
    allowAffiliate: allow && b.allowAffiliate !== false,
    archived: b.archived === true,
    bought: b.bought === true
  };
}
function backup(b: any) {
  const exact = (x: any, s: string) => check(x && Object.keys(x).sort().join() == s, 'Invalid backup fields');
  exact(b, 'lists,version');
  check(b.version === 1 && Array.isArray(b.lists) && b.lists.length && b.lists.length <= 30, 'Choose a v1 backup with 1–30 lists');
  let count = 0;
  return b.lists.map((l: any) => {
    exact(l, 'gifts,title');
    check(Array.isArray(l.gifts) && (count += l.gifts.length) <= 200, 'Maximum 200 gifts');
    return {
      title: field(l.title),
      gifts: l.gifts.map((g: any) => {
        exact(g, 'allowAffiliate,archived,bought,name,note,url');
        check(typeof g.note === 'string' && [g.allowAffiliate, g.archived, g.bought].every(x => typeof x === 'boolean'), 'Invalid gift types');
        return gift(g);
      })
    };
  });
}
export async function api(r: Request, e: any, db: any, assets?: any) {
  const u = new URL(r.url),
    path = u.pathname,
    secure = u.protocol === 'https:',
    post = r.method === 'POST';
  const h = new Headers({
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Robots-Tag': 'noindex,nofollow,noarchive',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Content-Security-Policy': "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; connect-src 'self' https://media.s-bol.com https://m.media-amazon.com https://images-eu.ssl-images-amazon.com https://images-na.ssl-images-amazon.com; img-src 'self' data: blob: https://media.s-bol.com https://m.media-amazon.com https://images-eu.ssl-images-amazon.com https://images-na.ssl-images-amazon.com; frame-ancestors 'none'; base-uri 'self'; object-src 'none'"
  });
  if (secure) h.set('Strict-Transport-Security', 'max-age=31536000');
  const json = (data: any, status = 200) => Response.json(data, {
    headers: h,
    status
  });
  try {
    if (!path.startsWith('/api/')) {
      const a = await assets(),
        out = new Response(a.body, a);
      h.forEach((v, k) => out.headers.set(k, v));
      if (/\.(js|wasm|png|json|ttf)$/.test(path)) out.headers.set('Cache-Control', 'no-cache');
      return out;
    }
    check(e.RATE_SECRET && /^https:\/\/[^/]+$/.test(e.PUBLIC_ORIGIN), 'Configure service', 503);
    const [,, area, id, op, gid] = path.split('/');
    check(['lists','shared','backup','account','recovery','transfer','search','import'].includes(area) && !path.endsWith('/') && path.split('/').length <= (area === 'lists' ? 6 : 4 + (area === 'shared' ? 1 : 0)), 'Missing', 404);
    let b: any = {};
    const q = db.query,
      one = async (...a: any[]) => (await q(...a))[0];
    if (post) {
      check([e.PUBLIC_ORIGIN, e.LOCAL_ORIGIN].includes(u.origin) && r.headers.get('origin') === u.origin, 'Wrong origin', 403);
      check(/^application\/json(?:;|$)/i.test(r.headers.get('content-type') || ''), 'Send JSON');
      const raw = await bounded(r, area === 'backup' ? 2097152 : 12288);
      try {
        b = JSON.parse(raw);
      } catch {
        check(false, 'Invalid JSON');
      }
      check(b && typeof b === 'object' && !Array.isArray(b), 'Expected object');
      const key = await digest(e.RATE_SECRET + '|' + area + '|' + (r.headers.get('cf-connecting-ip') || 'local')),
        t = Date.now();
      await q("DELETE FROM rate_limits WHERE expires>0 AND expires<=?", t);
      const rate = await one('INSERT INTO rate_limits VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET hits=rate_limits.hits+1 RETURNING hits', key, t + 60000);
      check(rate.hits <= (['transfer', 'recovery', 'search', 'import'].includes(area) ? 12 : 300), 'Try again in a minute', 429);
    } else check(r.method === 'GET', 'Method', 405);
    const ownerName = secure ? '__Host-owner' : 'owner',
      guestPath = '/api/shared/' + id;
    const cookie = async (name: string) => {
      const v = r.headers.get('cookie')?.split(/; */).find(x => x.startsWith(name + '='))?.slice(name.length + 1);
      return valid(v) ? digest(v!) : '';
    };
    const set = (name: string, value: string, days: number, p = '/') => h.set('Set-Cookie', name + '=' + value + '; Path=' + p + '; HttpOnly; SameSite=Lax; Max-Age=' + days * 86400 + (secure ? '; Secure' : ''));
    const session = await cookie(ownerName),
      guest = await cookie('guest');
    for (let attempt = 0; attempt < 5; attempt++) {
      h.delete('Set-Cookie');
      // Every batch first compares the revision. A stale snapshot violates NOT NULL, rolling back the whole batch.
      const rev = (await one("SELECT hits FROM rate_limits WHERE key='revision'")).hits;
      const now = Date.now(),
        writes: any[][] = [],
        add = (...args: any[]) => writes.push(args);
      let owner = (await one('SELECT o.* FROM owners o JOIN sessions s ON s.owner=o.id WHERE s.hash=? AND s.epoch=o.epoch AND s.expires>?', session, now))?.id;
      const login = async (o: string) => {
        const token = random();
        add('INSERT INTO sessions SELECT ?,id,epoch,? FROM owners WHERE id=?', await digest(token), now + 180 * 86400000, o);
        set(ownerName, token, 180);
      };
      const status = (g: any) => g.bought ? 'Bought' : Number(g.expires) > now ? 'Reserved' : 'Available';
      const publicGift = (g: any) => ({
        name: g.name,
        note: g.note,
        url: g.url,
        archived: !!g.archived,
        allowAffiliate: !!g.allow
      });
      async function run(): Promise<any> {
        const a = b.action;
        if (post && path === '/api/import/review') {
          const c = clean(b.url);
          return {
            ...c,
            ...(await preview(c.url))
          };
        }
        if (post && path === '/api/search') return search(e, b.provider, field(b.query, 100), r.headers.has('x-native'), q);
        if (post && path === '/api/backup/preview') return {
          lists: backup(b).map((l: any) => ({
            title: l.title,
            count: l.gifts.length
          }))
        };
        if (area === 'shared' && valid(id)) {
          const l = await one('SELECT * FROM lists WHERE share=?', id);
          check(l, 'Link unavailable', 404);
          const gifts = await q('SELECT * FROM gifts WHERE list=? AND archived=0 ORDER BY pos,id', l.id);
          const mine = (g: any) => status(g) === 'Reserved' && guest === g.holder;
          if (!post && !op) return {
            title: l.title,
            gifts: gifts.map((g: any) => ({
              id: g.id,
              name: g.name,
              note: g.note,
              status: mine(g) ? 'Reserved by you' : status(g),
              expires: status(g) === 'Reserved' ? Number(g.expires) : null,
              ...(mine(g) || status(g) === 'Available' ? buy(e, g) : {})
            }))
          };
          const g = gifts.find((x: any) => x.id === op);
          check(post && g, 'Gift unavailable', 404);
          check(['reserve', 'release', 'bought'].includes(a), 'Unknown action');
          check(status(g) === 'Available' && a !== 'release' || mine(g) && a !== 'reserve', 'Status changed. Refresh the list.', 409);
          let holder = guest;
          if (a === 'reserve' && !holder) {
            const token = random();
            holder = await digest(token);
            set('guest', token, 2, guestPath);
          }
          add('UPDATE gifts SET holder=?,expires=?,bought=? WHERE id=? AND bought=0 AND archived=0 AND (holder IS NULL OR expires<=? OR holder=?)', a === 'reserve' ? holder : null, a === 'reserve' ? now + 86400000 : null, +(a === 'bought'), g.id, now, guest);
          return {};
        }
        const recover = path === '/api/recovery/use';
        if (post && (recover || path === '/api/transfer/claim')) {
          check(valid(b.code), 'Enter a valid code');
          const hash = await digest(b.code);
          const o = (recover ? await one('SELECT id FROM owners WHERE recovery=?', hash) : await one('SELECT owner AS id FROM transfers WHERE hash=? AND expires>?', hash, now))?.id;
          check(o, 'Invalid or expired code', 401);
          check(!owner || owner === o, 'Use another browser profile', 409);
          add('DELETE FROM transfers WHERE owner=?', o);
          const code = random();
          if (recover) {
            add('DELETE FROM sessions WHERE owner=?', o);
            add('UPDATE owners SET epoch=epoch+1,recovery=? WHERE id=?', await digest(code), o);
          }
          await login(o);
          return recover ? {
            code
          } : {};
        }
        const lists = owner ? await q('SELECT id,title,share,used FROM lists WHERE owner=? ORDER BY created,id', owner) : [];
        if (!post && path === '/api/lists') return {
          authorized: !!owner,
          lists: lists.map((l: any) => ({
            id: l.id,
            title: l.title,
            active: !!l.share,
            used: Number(l.used)
          }))
        };
        const count = async () => Number((await one('SELECT count(*) AS n FROM gifts JOIN lists ON lists.id=gifts.list WHERE owner=?', owner)).n);
        function insert(l: string, g: any, i: number) {
          add('INSERT INTO gifts(id,list,name,note,url,pos,archived,bought,allow) VALUES(?,?,?,?,?,?,?,?,?)', random(), l, g.name, g.note, g.url, i, +g.archived, +g.bought, +g.allowAffiliate);
        }
        if (post && (path === '/api/lists' || path === '/api/backup/restore')) {
          const items = area === 'backup' ? backup(b) : [{
            title: field(b.title),
            gifts: b.gift ? [gift({
              ...b.gift,
              bought: false,
              archived: false
            })] : []
          }];
          check(lists.length + items.length <= 30 && (await countIfOwner()) + items.reduce((n: number, l: any) => n + l.gifts.length, 0) <= 200, 'Limit of 30 lists and 200 gifts', 409);
          async function countIfOwner() {
            return owner ? count() : 0;
          }
          if (!owner) {
            owner = random();
            add('INSERT INTO owners(id) VALUES(?)', owner);
            await login(owner);
          }
          let dest;
          for (const [i, l] of items.entries()) {
            dest = random();
            add('INSERT INTO lists VALUES(?,?,?,?,?,?)', dest, owner, l.title, random(), now * 100 + i, b.gift ? now : 0);
            l.gifts.forEach((g: any, j: number) => insert(dest, g, j));
          }
          return {
            id: dest
          };
        }
        check(owner, 'Owner access required', 401);
        if (post && path === '/api/account/delete') {
          add('DELETE FROM owners WHERE id=?', owner);
          set(ownerName, '', 0);
          return {};
        }
        if (post && path === '/api/recovery/new') {
          const code = random();
          add('UPDATE owners SET recovery=? WHERE id=?', await digest(code), owner);
          return {
            code
          };
        }
        if (post && ['/api/transfer/new', '/api/transfer/cancel'].includes(path)) {
          add('DELETE FROM transfers WHERE owner=?', owner);
          if (id === 'cancel') return {};
          const token = random();
          add('INSERT INTO transfers VALUES(?,?,?)', owner, await digest(token), now + 300000);
          return {
            url: e.PUBLIC_ORIGIN + '/transfer#' + token
          };
        }
        const read = (l: string) => q('SELECT * FROM gifts WHERE list=? ORDER BY pos,id', l);
        if (!post && path === '/api/backup') {
          const out = [];
          for (const l of lists) if (!u.searchParams.has('list') || l.id === u.searchParams.get('list')) out.push({
            title: l.title,
            gifts: (await read(l.id)).map((g: any) => ({
              ...publicGift(g),
              bought: !!g.bought
            }))
          });
          check(out.length, 'No lists', 404);
          return {
            version: 1,
            lists: out
          };
        }
        const l = lists.find((x: any) => x.id === id);
        check(area === 'lists' && l && (!gid || op === 'gifts'), 'List unavailable', 404);
        if (op === 'share') {
          if (post) {
            check(['rotate', 'revoke'].includes(a), 'Invalid action');
            l.share = a === 'rotate' ? random() : null;
            add('UPDATE lists SET share=? WHERE id=?', l.share, id);
            add('UPDATE gifts SET holder=NULL,expires=NULL WHERE list=?', id);
          }
          return {
            url: l.share ? e.PUBLIC_ORIGIN + '/s/' + l.share : null
          };
        }
        const gifts = await read(id);
        if (!post && !op) return {
          title: l.title,
          gifts: gifts.map((g: any) => ({
            ...publicGift(g),
            id: g.id,
            ...(u.searchParams.get('reveal') === '1' ? {
              status: status(g)
            } : {})
          }))
        };
        check(post, 'Unavailable', 404);
        if (!op) add('UPDATE lists SET title=? WHERE id=?', field(b.title), id);else if (op === 'delete') add('DELETE FROM lists WHERE id=?', id);else if (op === 'gifts' && !gid) {
          check((await count()) < 200, 'Maximum 200 gifts', 409);
          insert(id, {
            ...gift(b),
            archived: false,
            bought: false
          }, (gifts.at(-1)?.pos ?? -1) + 1);
          add('UPDATE lists SET used=? WHERE id=?', now, id);
        } else {
          const i = gifts.findIndex((g: any) => g.id === gid),
            g = gifts[i];
          check(g, 'Gift unavailable', 404);
          if (a === 'remove') add('DELETE FROM gifts WHERE id=?', gid);else if (a === 'edit') {
            const x = gift(b);
            add('UPDATE gifts SET name=?,note=?,url=?,allow=? WHERE id=?', x.name, x.note, x.url, +(x.allowAffiliate && (x.url !== g.url || !!g.allow)), gid);
          } else if (a === 'up' || a === 'down') {
            const other = gifts[i + (a === 'up' ? -1 : 1)];
            check(other, 'Already at edge', 409);
            add('UPDATE gifts SET pos=CASE WHEN id=? THEN ? ELSE ? END WHERE id IN (?,?)', gid, other.pos, g.pos, gid, other.id);
          } else {
            check(['archive', 'activate', 'reset', 'bought'].includes(a), 'Unknown action');
            add('UPDATE gifts SET archived=?,bought=?,holder=NULL,expires=NULL WHERE id=?', a === 'archive' ? 1 : a === 'activate' ? 0 : g.archived, a === 'reset' ? 0 : a === 'bought' ? 1 : g.bought, gid);
          }
        }
        return {};
      }
      const result = await run();
      if (writes.length) {
        try {
          await db.batch([["UPDATE rate_limits SET hits=CASE WHEN hits=? THEN hits+1 ELSE NULL END WHERE key='revision'", rev], ...writes]);
        } catch (error) {
          if ((await one("SELECT hits FROM rate_limits WHERE key='revision'")).hits !== rev) continue;
          throw error;
        }
      }
      return json(result);
    }
    return json({
      error: 'Busy. Retry.'
    }, 409);
  } catch (err: any) {
    return json({
      error: err.status ? err.message : 'Temporarily unavailable. Retry.'
    }, err.status || 503);
  }
}
