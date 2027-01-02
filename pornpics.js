/* PornPics для HentaiPark: фотогалереї. 18+ */
Park.register({
  key: 'pornpics', name: 'PornPics', version: '0.0.2', minAppVersion: '0.14.0',
  type: 'article', category: 'feed', color: '#2b7a78',
  homepage: 'https://www.pornpics.com/', domains: ['pornpics.com'],
  network: {mode: 'native', vpnHint: true},
  imageHeaders: {Referer: 'https://www.pornpics.com/'},
  defaultFeed: 'recent', feeds: [{key: 'recent', label: 'Нове'}, {key: 'popular', label: 'Популярне'},
    {key: 'milf', label: 'MILF'}, {key: 'amateur', label: 'Аматорське'}, {key: 'lingerie', label: 'Білизна'}, {key: 'blonde', label: 'Блондинки'},
    {key: 'redhead', label: 'Руді'}, {key: 'brunette', label: 'Брюнетки'}, {key: 'big-tits', label: 'Великі груди'}, {key: 'ass', label: 'Сідниці'},
    {key: 'stockings', label: 'Панчохи'}, {key: 'ukrainian', label: 'Українки'}, {key: 'russian', label: 'Росіянки'}],

  async doc(path) {
    const r = await this.http.get('https://www.pornpics.com' + path, {timeout: 30000});
    if (!r.ok) throw Park.error('HTTP', 'PornPics: помилка завантаження', {status: r.status});
    return Park.html.parse(r.body);
  },
  async list(path, page) {
    const doc = await this.doc(path);
    const items = [];
    for (const a of doc.querySelectorAll('a.rel-link[href*="/galleries/"]')) {
      const id = /\/galleries\/([\w-]+)/.exec(a.getAttribute('href'))?.[1];
      const img = a.querySelector('img');
      if (id) items.push({id, mediaKind: 'article', title: img?.getAttribute('alt') || id,
        cover: img?.getAttribute('data-src') || img?.getAttribute('src') || '',
        url: 'https://www.pornpics.com/galleries/' + id + '/'});
    }
    return {items, page, hasNext: false};
  },
  // Наступні сторінки сайт віддає списком JSON
  async feed(key, {page = 1} = {}) {
    const path = '/' + key + '/';
    if (page === 1) { const first = await this.list(path, 1); return {...first, hasNext: first.items.length > 0}; }
    const r = await this.http.get('https://www.pornpics.com' + path, {params: {limit: 20, offset: (page - 1) * 20}, timeout: 30000});
    let rows;
    try { rows = r.json(); } catch (_) { return {items: [], page, hasNext: false}; }
    const items = rows.map((g) => {
      const id = /\/galleries\/([\w-]+)/.exec(g.g_url || '')?.[1];
      return id && {id, mediaKind: 'article', title: g.desc || id, cover: g.t_url_460 || g.t_url, url: g.g_url};
    }).filter(Boolean);
    return {items, page, hasNext: items.length > 0};
  },
  async search({keyword} = {}) {
    const q = String(keyword || '').trim();
    return q ? this.list('/?q=' + encodeURIComponent(q), 1) : {items: [], page: 1, hasNext: false};
  },
  async detail(id) {
    const doc = await this.doc('/galleries/' + id + '/');
    const blocks = [...doc.querySelectorAll('a.rel-link[href*=".jpg"]')].map((a) => ({type: 'image', url: a.getAttribute('href')}));
    if (!blocks.length) throw Park.error('PARSE', 'PornPics: фото не знайдено');
    return {id, mediaKind: 'article', blocks, chapters: null, authors: [], tags: [], description: '',
      title: Park.html.text(doc.querySelector('h1')) || id, cover: blocks[0].url,
      url: 'https://www.pornpics.com/galleries/' + id + '/'};
  },
});
