import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sqlite } from '../local.ts';
import { api } from '../api.ts';
import { clean, buy } from '../shop.ts';
import { mkdtempSync } from 'node:fs';
const file = mkdtempSync('/tmp/wishlist-') + '/db',
  origin = 'https://wishlist.example';
let store = sqlite(file);
const env: any = {
  PUBLIC_ORIGIN: origin,
  RATE_SECRET: 'fixture'
};
function browser() {
  let cookie = '';
  return async (path: string, data?: any, expected = 200) => {
    const response = await api(new Request(origin + '/api/' + path, {
      method: data ? 'POST' : 'GET',
      headers: {
        cookie,
        origin,
        'content-type': 'application/json'
      },
      body: JSON.stringify(data)
    }), env, store);
    const set = response.headers.get('set-cookie');
    if (set) {
      assert.match(set, /HttpOnly; SameSite=Lax; Max-Age=\d+; Secure/);
      cookie = set.split(';')[0];
    }
    const result: any = await response.json();
    if (expected) assert.equal(response.status, expected, path + ' ' + JSON.stringify(result));
    return {
      ...result,
      http: response.status
    };
  };
}
const gift = {
  name: 'Book',
  url: 'https://shop.example/item?utm_source=x&size=L#foo'
};
test('owner and guest lifecycle', async () => {
  const o = browser(),
    a = browser(),
    b = browser(),
    other = browser();
  assert.equal((await o('lists')).authorized, false);
  const {
      id
    } = await o('lists', {
      title: 'List',
      gift
    }),
    l = 'lists/' + id;
  store.db.close();
  store = sqlite(file);
  await other('lists', {
    title: 'Other'
  });
  await other(l, undefined, 404);
  await o(l, {
    title: 'New'
  });
  await o(l + '/gifts', {
    ...gift,
    name: 'Second'
  });
  const gifts = (await o(l)).gifts;
  assert.equal(gifts[0].status, undefined);
  assert.equal(gifts[0].url, 'https://shop.example/item?size=L');
  const g = l + '/gifts/' + gifts[0].id;
  await o(g, {
    action: 'down'
  });
  assert.equal((await o(l)).gifts[0].name, 'Second');
  const share = async () => 'shared/' + (await o(l + '/share')).url.split('/').pop();
  const s = await share(),
    p = s + '/' + gifts[0].id;
  assert.equal((await a(s)).gifts[1].shop, gifts[0].url);
  const results = await Promise.all([a, b].map(x => x(p, {
    action: 'reserve'
  }, 0)));
  assert.deepEqual(results.map(x => x.http).sort(), [200, 409]);
  const [holder, loser] = results[0].http === 200 ? [a, b] : [b, a];
  await loser(p, {
    action: 'release'
  }, 409);
  assert.equal((await loser(s)).gifts[1].shop, undefined);
  await holder(p, {
    action: 'release'
  });
  await holder(p, {
    action: 'reserve'
  });
  store.query('UPDATE gifts SET expires=1');
  await loser(p, {
    action: 'bought'
  });
  await o(g, {
    action: 'archive'
  });
  assert.equal((await a(s)).gifts.length, 1);
  await o(l + '/share', {
    action: 'rotate'
  });
  await a(s, undefined, 404);
  const next = await share();
  await o(l + '/share', {
    action: 'revoke'
  });
  await a(next, undefined, 404);
  await o(g, {
    action: 'activate'
  });
  assert.equal((await o(l + '?reveal=1')).gifts[1].status, 'Bought');
  const receiver = browser(),
    code = (await o('transfer/new', {})).url.split('#')[1];
  await other('transfer/claim', {
    code
  }, 409);
  await receiver('transfer/claim', {
    code
  });
  await a('transfer/claim', {
    code
  }, 401);
  const recovery = (await o('recovery/new', {})).code;
  assert.ok(!JSON.stringify(store.query('SELECT * FROM owners')).includes(recovery));
  const replacement = await a('recovery/use', {
    code: recovery
  });
  assert.notEqual(replacement.code, recovery);
  await o(l, undefined, 401);
  await receiver(l, undefined, 401);
  await b('recovery/use', {
    code: recovery
  }, 401);
  const {
      lists
    } = await a('backup'),
    backup = {
      version: 1,
      lists
    };
  await a('backup/preview', backup);
  await a('backup/restore', {
    ...backup,
    extra: true
  }, 400);
  await a('backup/restore', {
    version: 1,
    lists: Array(30).fill(lists[0])
  }, 409);
  assert.equal((await a('lists')).lists.length, 1);
  await a('backup/restore', backup);
  assert.equal((await a('lists')).lists.length, 2);
  await a(l + '/delete', {});
  await a('account/delete', {});
  await a(l, undefined, 401);
});
test('links and mocked retailers', async () => {
  for (const url of ['https://127.0.0.1', 'https://bit.ly/x', 'http://example.org', 'https://amazon.nl/search', 'https://x:y@shop.example']) assert.throws(() => clean(url));
  const c = clean('https://amazon.nl/gp/product/abcdefghij?tag=old');
  assert.equal(c.allow, false);
  env.AMAZON_AFFILIATE_ENABLED = true;
  env.AMAZON_PARTNER_TAG = 'shop-21';
  assert.equal(buy(env, c).shop, c.url);
  assert.ok(buy(env, {
    ...c,
    allow: true
  }).commission);
  const o = browser();
  globalThis.fetch = async () => new Response('<script type="application/ld+json">{"@graph":[{"@type":"Product","name":"Book"}]}</script>');
  assert.equal((await o('import/review', c)).title, 'Book');
  globalThis.fetch = async () => new Response('', {
    status: 403
  });
  assert.equal((await o('import/review', c)).title, undefined);
  const body = {
    provider: 'bol',
    query: 'test'
  };
  await o('search', body, 503);
  Object.assign(env, {
    BOL_SEARCH_ENABLED: true,
    BOL_CLIENT_ID: 'test',
    BOL_CLIENT_SECRET: 'fixture'
  });
  globalThis.fetch = async url => Response.json(String(url).includes('login') ? {
    access_token: 'abc',
    expires_in: 3600
  } : {
    products: [{
      title: 'Test',
      url: 'https://bol.com/nl/nl/p/book/123/'
    }]
  });
  assert.equal((await o('search', body)).results.length, 1);
  await o('search', body, 429);
});
import worker from '../worker.ts';
test('worker shell headers with fixture assets and request boundaries', async () => {
  for (const path of ['/', '/list/example', '/s/example', '/import', '/search', '/settings', '/recovery', '/transfer', '/privacy', '/main.dart.js']) {
    const r = await worker.fetch(new Request(origin + path), {
      ASSETS: {
        fetch: () => new Response('fixture')
      }
    });
    assert.equal(await r.text(), 'fixture');
    assert.equal(r.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(r.headers.get('cache-control'), path.endsWith('.js') ? 'no-cache' : 'no-store');
  }
  for (const [headers, body, status] of ([[{}, '{}', 403], [{
    origin
  }, '{}', 400], [{
    origin,
    'content-type': 'application/json'
  }, 'x'.repeat(12289), 413]] as const)) {
    const r = await api(new Request(origin + '/api/lists', {
      method: 'POST',
      headers: (headers as HeadersInit),
      body
    }), env, store);
    assert.equal(r.status, status);
  }
});
test('concurrent quotas and all-or-nothing imports', async () => {
  const b = browser();
  const tagged = {
    name: 'Gift',
    url: 'https://amazon.nl/dp/abcdefghij?tag=old',
    note: '',
    archived: true,
    bought: true,
    allowAffiliate: true
  };
  const list = {
    title: 'Gifts',
    gifts: Array(199).fill(tagged)
  };
  await b('backup/restore', {
    version: 1,
    lists: [list]
  });
  const id = (await b('lists')).lists[0].id;
  const statuses = await Promise.all([1, 2].map(() => b('lists/' + id + '/gifts', gift, 0)));
  assert.deepEqual(statuses.map(x => x.http).sort(), [200, 409]);
  const {
    lists
  } = await b('backup');
  assert.equal(lists[0].gifts[0].allowAffiliate, false);
  assert.equal(lists[0].gifts.length, 200);
  const copy = browser();
  await copy('backup/restore', {
    version: 1,
    lists
  });
  assert.deepEqual((await copy('backup')).lists, lists);
  for (const patch of [{
    allowAffiliate: 1
  }, {
    note: null
  }, {
    url: 'http://example.org'
  }, {
    id: 'invalid'
  }]) {
    await copy('backup/restore', {
      version: 1,
      lists: [{
        title: 'A',
        gifts: []
      }, {
        title: 'B',
        gifts: [{
          ...tagged,
          ...patch
        }]
      }]
    }, 400);
  }
  assert.equal((await copy('lists')).lists.length, 1);
});
test('Amazon special link validation, failure backoff and plain destinations', async () => {
  const b = browser(),
    url = 'https://www.amazon.nl/dp/ABCDEFGHIJ';
  Object.assign(env, {
    AMAZON_SEARCH_ENABLED: true,
    AMAZON_CLIENT_ID: 'amazon',
    AMAZON_CLIENT_SECRET: 'fixture'
  });
  const body = {
    provider: 'amazon',
    query: 'book'
  };
  globalThis.fetch = async input => Response.json(String(input).includes('auth') ? {
    access_token: 'token',
    expires_in: 3600
  } : {
    searchResult: {
      items: ['wrong', 'shop-21'].map(tag => ({
        asin: 'ABCDEFGHIJ',
        detailPageURL: url + '?tag=' + tag,
        itemInfo: {
          title: {
            displayValue: 'Book'
          }
        }
      }))
    }
  });
  const results = (await b('search', body)).results;
  assert.equal(results.length, 1);
  assert.equal(results[0].url, url);
  store.query("DELETE FROM rate_limits WHERE key='provider-amazon'");
  globalThis.fetch = async () => new Response('', {
    status: 429
  });
  await b('search', body, 429);
  assert.ok(Number(store.query("SELECT expires FROM rate_limits WHERE key='provider-amazon'")[0].expires) > Date.now() + 20000);
});
