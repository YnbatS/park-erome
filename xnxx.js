/* XNXX для HentaiPark. Основа: плеєр такий самий, як у XVideos. 18+ */
Park.register({
  key: 'xnxx', name: 'XNXX', version: '0.0.1', minAppVersion: '0.14.0',
  type: 'video', category: 'adult', language: 'en', color: '#1a5fb4',
  homepage: 'https://www.xnxx.com/', domains: ['xnxx.com'],
  network: {mode: 'native', vpnHint: true},
  media: {mode: 'native', scope: 'session', origin: 'https://www.xnxx.com'},
  imageHeaders: {Referer: 'https://www.xnxx.com/'},
  linkPatterns: ['xnxx\\.com/(video-[a-z0-9]+/[^?#\\s]+)'],
  defaultFeed: 'today', feeds: [{key: 'today', label: 'Добірка дня'}, {key: 'hits', label: 'Популярне'}],

  async page(path) {
    const r = await this.http.get('https://www.xnxx.com/' + path, {timeout: 30000});
    if (!r.ok) throw Park.error('HTTP', 'XNXX: помилка завантаження', {status: r.status});
    return {html: r.body, doc: Park.html.parse(r.body)};
  },
  async list(path, page) {
    const {doc} = await this.page(path);
    const items = [];
    for (const card of doc.querySelectorAll('div.thumb-block')) {
      const a = card.querySelector('.thumb-under a[href*="/video-"]');
      const id = /\/(video-[a-z0-9]+\/[^?#]+)/.exec(a?.getAttribute('href') || '')?.[1];
      const img = card.querySelector('img');
      if (!id) continue;
      items.push({id, title: a.getAttribute('title') || Park.html.text(a), coverAspect: 16 / 9,
        cover: img?.getAttribute('data-src') || img?.getAttribute('src') || '',
        url: 'https://www.xnxx.com/' + id});
    }
    return {items, page, hasNext: items.length >= 20};
  },
  // Сторінки на сайті нумеруються з нуля: перша без номера, друга /1
  paged(base, page) { return page > 1 ? base + '/' + (page - 1) : base; },
  async feed(key, {page = 1} = {}) {
    return this.list(this.paged(key === 'hits' ? 'hits' : 'todays-selection', page), page);
  },
  async search({keyword, page = 1} = {}) {
    const q = String(keyword || '').trim();
    if (!q) return {items: [], page: 1, hasNext: false};
    return this.list(this.paged('search/' + encodeURIComponent(q), page), page);
  },
  async detail(id) {
    const {doc} = await this.page(id);
    const meta = (n) => doc.querySelector('meta[property="og:' + n + '"]')?.getAttribute('content') || '';
    return {id, title: meta('title') || id, cover: meta('image'), coverAspect: 16 / 9,
      url: 'https://www.xnxx.com/' + id, chapters: null, authors: [], tags: [], description: ''};
  },
  async videos(id) {
    const {html} = await this.page(id);
    const headers = {Referer: 'https://www.xnxx.com/' + id}, out = [];
    for (const [method, label, format] of [['setVideoHLS', 'Авто', 'hls'], ['setVideoUrlHigh', 'Висока', 'mp4'], ['setVideoUrlLow', 'Низька', 'mp4']]) {
      const url = new RegExp('html5player\\.' + method + '\\([\'"]([^\'"\\s]+)[\'"]\\)').exec(html)?.[1];
      if (url) out.push({quality: 0, label, format, url, headers, preferred: out.length === 0});
    }
    if (!out.length) throw Park.error('UNSUPPORTED', 'XNXX: відео не знайдено');
    return out;
  },
});
