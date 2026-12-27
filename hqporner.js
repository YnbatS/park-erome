/* HQporner для HentaiPark. 18+ */
Park.register({
  key: 'hqporner', name: 'HQporner', version: '0.0.1', minAppVersion: '0.14.0',
  type: 'video', category: 'adult', language: 'en', color: '#8a3b5c',
  homepage: 'https://hqporner.com/', domains: ['hqporner.com', 'mydaddy.cc', 'bigcdn.cc'],
  network: {mode: 'native', vpnHint: true},
  media: {mode: 'native', scope: 'session', origin: 'https://hqporner.com'},
  imageHeaders: {Referer: 'https://hqporner.com/'},
  defaultFeed: 'main', feeds: [{key: 'main', label: 'Головна'}],

  abs(u, base = 'https://hqporner.com/') { try { return u ? new URL(u, base).href : ''; } catch (_) { return ''; } },
  async page(path) {
    const r = await this.http.get(this.abs(path), {headers: {Cookie: 'age_verified=1'}, timeout: 30000});
    if (!r.ok) throw Park.error('HTTP', 'HQporner: помилка завантаження', {status: r.status});
    return {html: r.body, doc: Park.html.parse(r.body)};
  },
  async list(path, page) {
    const {doc} = await this.page(path);
    const items = [], seen = new Set();
    for (const a of doc.querySelectorAll('a[href]')) {
      const url = this.abs(a.getAttribute('href')), img = a.querySelector('img');
      if (!img || !/\/hdporn\/\d+/.test(url) || seen.has(url)) continue;
      seen.add(url);
      items.push({id: url.replace('https://hqporner.com/', ''), url, coverAspect: 16 / 9,
        title: img.getAttribute('alt') || a.getAttribute('title') || 'Відео',
        cover: this.abs(img.getAttribute('data-src') || img.getAttribute('data-original') || img.getAttribute('src'))});
    }
    return {items, page, hasNext: items.length >= 20};
  },
  async feed(key, {page = 1} = {}) { return this.list('/hdporn/' + page, page); },
  async search({keyword, page = 1} = {}) {
    const q = encodeURIComponent(String(keyword || '').trim());
    return q ? this.list('/?q=' + q + '&p=' + page, page) : {items: [], page: 1, hasNext: false};
  },
  async detail(id) {
    const {doc} = await this.page(id);
    const meta = (n) => doc.querySelector('meta[property="og:' + n + '"]')?.getAttribute('content') || '';
    return {id, title: meta('title') || id, cover: meta('image'), coverAspect: 16 / 9, url: this.abs(id),
      chapters: null, authors: [], tags: [], description: ''};
  },
  async videos(id) {
    const {doc} = await this.page(id);
    const embed = this.abs(doc.querySelector('iframe[src*="mydaddy"]')?.getAttribute('src'));
    if (!embed) throw Park.error('UNSUPPORTED', 'HQporner: плеєр не знайдено');
    const r = await this.http.get(embed, {headers: {Referer: this.abs(id)}, timeout: 30000});
    const out = [...r.body.matchAll(/<source src=\\?["']([^"'\\]+)\\?["'] title=\\?["']([^"'\\]+)/g)].map((m) => {
      const quality = /4k/i.test(m[2]) ? 2160 : parseInt(m[2], 10) || 0;
      return {url: this.abs(m[1], embed), quality, label: m[2], format: 'mp4', headers: {Referer: 'https://mydaddy.cc/'}};
    }).sort((a, b) => b.quality - a.quality);
    if (!out.length) throw Park.error('UNSUPPORTED', 'HQporner: відео не знайдено');
    out[0].preferred = true;
    return out;
  },
});
