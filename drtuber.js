/* DrTuber для HentaiPark. 18+ */
Park.register({
  key: 'drtuber', name: 'DrTuber', version: '0.0.1', minAppVersion: '0.14.0',
  type: 'video', category: 'adult', language: 'en', color: '#8a3b5c',
  homepage: 'https://www.drtuber.com/', domains: ['drtuber.com'],
  network: {mode: 'native', vpnHint: true},
  media: {mode: 'native', scope: 'session', origin: 'https://www.drtuber.com'},
  imageHeaders: {Referer: 'https://www.drtuber.com/'},
  defaultFeed: 'main', feeds: [{key: 'main', label: 'Головна'}],

  abs(u, base = 'https://www.drtuber.com/') { try { return u ? new URL(u, base).href : ''; } catch (_) { return ''; } },
  async page(path) {
    const r = await this.http.get(this.abs(path), {headers: {Cookie: 'age_verified=1'}, timeout: 30000});
    if (!r.ok) throw Park.error('HTTP', 'DrTuber: помилка завантаження', {status: r.status});
    return {html: r.body, doc: Park.html.parse(r.body)};
  },
  async list(path, page) {
    const {doc} = await this.page(path);
    const items = [], seen = new Set();
    for (const a of doc.querySelectorAll('a[href]')) {
      const url = this.abs(a.getAttribute('href')), img = a.querySelector('img');
      if (!img || !/\/video\/\d+/.test(url) || seen.has(url)) continue;
      seen.add(url);
      items.push({id: url.replace('https://www.drtuber.com/', ''), url, coverAspect: 16 / 9,
        title: img.getAttribute('alt') || a.getAttribute('title') || 'Відео',
        cover: this.abs(img.getAttribute('data-src') || img.getAttribute('data-original') || img.getAttribute('src'))});
    }
    return {items, page, hasNext: items.length >= 20};
  },
  async feed(key, {page = 1} = {}) { return this.list('/' + (page > 1 ? page : ''), page); },
  async search({keyword, page = 1} = {}) {
    const q = encodeURIComponent(String(keyword || '').trim());
    return q ? this.list('/search/videos/' + q + '/' + page, page) : {items: [], page: 1, hasNext: false};
  },
  async detail(id) {
    const {doc} = await this.page(id);
    const meta = (n) => doc.querySelector('meta[property="og:' + n + '"]')?.getAttribute('content') || '';
    return {id, title: meta('title') || id, cover: meta('image'), coverAspect: 16 / 9, url: this.abs(id),
      chapters: null, authors: [], tags: [], description: ''};
  },
  async videos(id) {
    const {html, doc} = await this.page(id);
    const referer = this.abs(id), headers = {Referer: referer, Cookie: 'age_verified=1'};
    let entries = [...doc.querySelectorAll('video source[src]')].map((s) => ({
      videoUrl: s.getAttribute('src'), quality: parseInt(s.getAttribute('size') || s.getAttribute('label'), 10) || 0}));
    const match = /"?mediaDefinitions?"?\s*:\s*(\[[\s\S]*?\])\s*,\s*["\w]+\s*:/.exec(html);
    if (match) {
      try {
        entries = JSON.parse(match[1]);
        const remote = entries.find((e) => e.format === 'mp4' && e.videoUrl);
        if (remote) entries = (await this.http.get(this.abs(remote.videoUrl, referer), {headers})).json();
      } catch (_) { throw Park.error('PARSE', 'DrTuber: не вдалося прочитати відео'); }
    }
    const out = entries.filter((e) => typeof e.videoUrl === 'string' && e.videoUrl).map((e) => {
      const quality = Number(e.quality) || 0;
      return {url: this.abs(e.videoUrl, referer), quality, label: quality ? quality + 'P' : 'Оригінал',
        format: e.format === 'hls' || e.videoUrl.includes('.m3u8') ? 'hls' : 'mp4', headers: {Referer: referer}};
    }).sort((a, b) => b.quality - a.quality);
    if (!out.length) throw Park.error('UNSUPPORTED', 'DrTuber: відео не знайдено');
    out[0].preferred = true;
    return out;
  },
});
