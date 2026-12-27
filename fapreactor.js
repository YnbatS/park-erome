/* Fapreactor для HentaiPark: стрічка, теги, фото та GIF. 18+ */
Park.register({
  key: 'fapreactor', name: 'Fapreactor', version: '0.0.3', minAppVersion: '0.14.0',
  type: 'article', category: 'feed', color: '#d9822b',
  homepage: 'https://fapreactor.com/', domains: ['fapreactor.com', 'reactor.cc', 'joyreactor.cc', 'joyreactor.com', 'pornreactor.cc', 'thatpervert.com'],
  network: {mode: 'browser', vpnHint: true},
  imageHeaders: {Referer: 'https://fapreactor.com/'},
  linkPatterns: ['fapreactor\\.com/post/(\\d+)'], idPattern: '^(\\d+)$',
  searchHint: 'Введіть назву тегу',
  defaultFeed: 'good', feeds: [{key: 'good', label: 'Хороше'}, {key: 'new', label: 'Нове'}],

  // Дописи з тегами, що сексуалізують неповнолітніх, не показуються
  banned: /loli|shota|лоли|лолі|шота|сёта|child|teen|школьн|дет[иея]|подрост/i,

  async doc(url) {
    const r = await this.http.get(url, {timeout: 30000});
    if (!r.ok) throw Park.error('HTTP', 'Fapreactor: помилка завантаження', {status: r.status});
    return Park.html.parse(r.body);
  },
  abs(u) {
    if (!u) return '';
    try { return new URL(u, 'https://fapreactor.com/').href; } catch (_) { return ''; }
  },
  post(el) {
    const id = /(\d+)$/.exec(el.id || '')?.[1];
    const tags = [...el.querySelectorAll('.taglist a')].map((a) => Park.html.text(a).trim()).filter(Boolean);
    if (!id || tags.some((t) => this.banned.test(t))) return null;
    const urls = [];
    for (const box of el.querySelectorAll('.post_content .image')) {
      const full = box.querySelector('a.prettyPhotoLink, a.video_gif_source');
      const url = this.abs(full?.getAttribute('href') || box.querySelector('img')?.getAttribute('src'));
      if (url && !urls.includes(url)) urls.push(url);
    }
    if (!urls.length) return null;
    return {id, mediaKind: 'article', title: tags.slice(0, 3).join(', ') || 'Допис ' + id,
      cover: urls[0], urls, tagNames: tags, url: 'https://fapreactor.com/post/' + id};
  },
  async list(start, page, cursor) {
    const url = cursor || start;
    const doc = await this.doc(url);
    const items = [...doc.querySelectorAll('.postContainer')].map((el) => this.post(el)).filter(Boolean)
      .map(({urls, tagNames, ...item}) => item);
    const next = this.abs(doc.querySelector('a.next')?.getAttribute('href'));
    return {items, page, hasNext: !!next, cursor: next || undefined};
  },
  async feed(key, {page = 1, cursor} = {}) {
    return this.list(key === 'new' ? 'https://fapreactor.com/new' : 'https://fapreactor.com/', page, cursor);
  },
  async search({keyword, page = 1, cursor} = {}) {
    const q = String(keyword || '').trim();
    if (!q || this.banned.test(q)) return {items: [], page: 1, hasNext: false};
    return this.list('https://fapreactor.com/tag/' + encodeURIComponent(q), page, cursor);
  },
  async detail(id) {
    const doc = await this.doc('https://fapreactor.com/post/' + id);
    const el = doc.querySelector('#postContainer' + id) || doc.querySelector('.postContainer');
    const post = el && this.post(el);
    if (!post) throw Park.error('NOT_FOUND', 'Fapreactor: допис недоступний');
    const {urls, tagNames, ...item} = post;
    return {...item, chapters: null, authors: [], description: '',
      tags: tagNames.map((name) => ({name, keyword: name})),
      blocks: urls.map((url) => ({type: 'image', url}))};
  },
});
