export function check(value: any, message: string, status = 400) {
  if (!value) throw Object.assign(new Error(message), {
    status
  });
}
export async function bounded(r: Request | Response, max: number) {
  const reader = r.body?.getReader(),
    decoder = new TextDecoder();
  let s = '';
  if (reader) while (true) {
    const {
      done,
      value
    } = await reader.read();
    if (done) break;
    max -= value.length;
    if (max < 0) {
      void reader.cancel();
      check(false, 'File too large', 413);
    }
    s += decoder.decode(value, {
      stream: true
    });
  }
  return s + decoder.decode();
}
export function clean(raw: any) {
  const msg = 'Paste the full HTTPS product page';
  check(typeof raw === 'string', msg);
  const s = raw.trim();
  check(s.length <= 2048 && /^https:\/\/[^/]/i.test(s) && !/[\s\x00-\x1f\x7f\\]/.test(s) && !s.split(/[/?#]/)[2].includes('@'), msg);
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    throw Object.assign(new Error(msg), {
      status: 400
    });
  }
  const h = u.hostname;
  check(h.length <= 253 && !u.port && !u.username && !u.password && /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(h) && !/(^|\.)(localhost|local|internal|lan|home|arpa|invalid|onion|amzn\.to|amzn\.eu|a\.co|bit\.ly|tinyurl\.com|partner\.bol\.com|t\.co|goo\.gl|ow\.ly|nip\.io|sslip\.io)$/.test(h), msg);
  u.hash = '';
  let allow = true;
  for (const key of [...u.searchParams.keys()]) {
    if (/^(tag|ascsubtag|affiliate.*|aff.*|partner.*|siteid|subid|bolcom_partner|partnerprogram|refid|asc_source|linkcamp|linkcreative|linkcode|linkid|creative|camp|s2a|ref_|referral)$/i.test(key)) {
      allow = false;
      u.searchParams.delete(key);
    } else if (/^(utm_.*|ref|.*clid|mc_.*|pf_rd_.*|pd_rd_.*|psc|th|keywords|qid|sr|bltgh|sourcedestination|clickid)$/i.test(key)) u.searchParams.delete(key);
  }
  if (/^(www\.)?amazon\.nl$/.test(h)) {
    const m = u.pathname.match(/^\/(?:[^/]+\/)?(?:dp|gp\/product|gp\/aw\/d)\/([a-z0-9]{10})(?:\/|$)/i);
    check(m, msg);
    return {
      url: 'https://www.amazon.nl/dp/' + m![1].toUpperCase(),
      allow
    };
  }
  if (/^(www\.)?bol\.com$/.test(h)) {
    const m = u.pathname.match(/^\/nl\/nl\/p\/(?:[^/]+\/)?(\d+)\/?$/);
    check(m, msg);
    return {
      url: 'https://www.bol.com/nl/nl/p/' + m![1] + '/',
      allow
    };
  }
  check(u.href.length <= 2048, msg);
  return {
    url: u.href,
    allow
  };
}
const enabled = (v: any) => String(v) === 'true';
export function buy(e: any, g: any) {
  const h = new URL(g.url).hostname,
    amazon = h === 'www.amazon.nl',
    bol = h === 'www.bol.com';
  let shop = g.url;
  if (g.allow && amazon && enabled(e.AMAZON_AFFILIATE_ENABLED) && /^[\w-]+-21$/.test(e.AMAZON_PARTNER_TAG)) shop += '?tag=' + e.AMAZON_PARTNER_TAG;
  if (g.allow && bol && enabled(e.BOL_AFFILIATE_ENABLED) && /^\d+$/.test(e.BOL_SITE_ID)) shop = 'https://partner.bol.com/click/click?p=2&t=url&s=' + e.BOL_SITE_ID + '&url=' + encodeURIComponent(g.url);
  return {
    shop,
    retailer: amazon ? 'Amazon.nl' : bol ? 'bol' : h,
    commission: shop !== g.url
  };
}
async function request(url: string, opts: any = {}, max = 524288) {
  const r = await fetch(url, {
    ...opts,
    redirect: 'error',
    signal: AbortSignal.timeout(4500)
  });
  check(r.ok, r.status === 429 ? 'Retailer busy. Wait before retrying.' : 'Retailer unavailable. Paste a link.', r.status === 429 ? 429 : 503);
  return bounded(r, max);
}
export async function preview(url: string) {
  const amazon = url.startsWith('https://www.amazon.nl/');
  if (!amazon && !url.startsWith('https://www.bol.com/')) return {};
  try {
    const html = await request(url, {}, 3145728),
      meta: any = {};
    for (const [tag] of html.matchAll(/<meta\s[^>]*>/gi)) {
      const attrs: any = {};
      for (const [, k,, v] of tag.matchAll(/(\w+)\s*=\s*(["'])(.*?)\2/g)) attrs[k] = v;
      meta[attrs.property || attrs.name] = attrs.content;
    }
    let p: any = {};
    for (const [, s] of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
      try {
        const data = JSON.parse(s);
        p = [data].flat().flatMap(x => x['@graph'] || x).find(x => [x['@type']].flat().includes('Product')) || p;
      } catch {}
    }
    const offer = [p.offers].flat()[0] || {},
      price = Number(offer.price ?? meta['product:price:amount']),
      currency = offer.priceCurrency || meta['product:price:currency'];
    const image = [p.image].flat()[0] || meta['og:image'],
      src = image?.url || image,
      title = p.name || meta['og:title'];
    return {
      title: typeof title === 'string' ? title.slice(0, 120) : undefined,
      image: typeof src === 'string' && (amazon ? /^https:\/\/(m\.media-amazon\.com|images-(eu|na)\.ssl-images-amazon\.com)\// : /^https:\/\/media\.s-bol\.com\//).test(src) ? src : undefined,
      price: Number.isFinite(price) && price >= 0 && Intl.supportedValuesOf('currency').includes(currency) ? new Intl.NumberFormat('en-NL', {
        style: 'currency',
        currency
      }).format(price) : undefined
    };
  } catch {
    return {};
  }
}
const tokens: any = Object.create(null);
export async function search(e: any, provider: string, query: string, native: boolean, q: any) {
  check(['bol', 'amazon'].includes(provider), 'Choose retailer');
  const am = provider === 'amazon',
    prefix = provider.toUpperCase(),
    id = e[prefix + '_CLIENT_ID'],
    secret = e[prefix + '_CLIENT_SECRET'],
    tag = e.AMAZON_PARTNER_TAG;
  check(enabled(e[prefix + '_SEARCH_ENABLED']) && id && secret && (!native || enabled(e.NATIVE_RETAILER_SEARCH_ENABLED)) && (!am || enabled(e.AMAZON_AFFILIATE_ENABLED) && /^[\w-]+-21$/.test(tag)), 'Search disabled. Paste a product link.', 503);
  const key = 'provider-' + provider;
  check((await q('INSERT INTO rate_limits VALUES(?,1,?) ON CONFLICT DO NOTHING RETURNING hits', key, Date.now() + 2000)).length, 'Wait before searching again', 429);
  try {
    let token = tokens[id];
    if (!token || !(token.until > Date.now())) {
      const auth = JSON.parse(await request(am ? 'https://api.amazon.com/auth/o2/token' : 'https://login.bol.com/token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          ...(am ? {} : {
            Authorization: 'Basic ' + btoa(id + ':' + secret)
          })
        },
        body: new URLSearchParams(am ? {
          grant_type: 'client_credentials',
          client_id: id,
          client_secret: secret,
          scope: 'creatorsapi::default'
        } : {
          grant_type: 'client_credentials'
        })
      }));
      check(auth.access_token, 'Check retailer approval', 503);
      token = tokens[id] = {
        value: auth.access_token,
        until: Date.now() + 1000 * (auth.expires_in - 60)
      };
    }
    const data = JSON.parse(await request(am ? 'https://creatorsapi.amazon/catalog/v1/searchItems' : 'https://api.bol.com/marketing/catalog/v1/products/search?country-code=NL&search-term=' + encodeURIComponent(query), {
      method: am ? 'POST' : 'GET',
      headers: {
        Authorization: 'Bearer ' + token.value,
        ...(am ? {
          'Content-Type': 'application/json',
          'x-marketplace': 'www.amazon.nl'
        } : {
          Accept: 'application/json',
          'Accept-Language': 'nl'
        })
      },
      body: am ? JSON.stringify({
        keywords: query,
        partnerTag: tag,
        marketplace: 'www.amazon.nl',
        itemCount: 6,
        resources: ['itemInfo.title']
      }) : undefined
    }));
    const results = [];
    for (const x of (am ? data.searchResult?.items : data.products) || []) {
      try {
        const link = am ? x.detailPageURL : x.url || x.productPageUrl,
          title = am ? x.itemInfo.title.displayValue : x.title;
        const {
          url
        } = clean(link);
        if (typeof title !== 'string' || !title.trim() || !(am ? url === 'https://www.amazon.nl/dp/' + x.asin && new URL(link).searchParams.getAll('tag').join() === tag : url.startsWith('https://www.bol.com/'))) continue;
        results.push({
          title,
          url,
          link: am ? link : url
        });
        if (results.length === (am ? 6 : 10)) break;
      } catch {}
    }
    return {
      results
    };
  } catch (err: any) {
    await q('UPDATE rate_limits SET expires=? WHERE key=?', Date.now() + 30000, key);
    check(false, 'Retailer unavailable. Check approval or paste a link.', err.status === 429 ? 429 : 503);
  }
}
