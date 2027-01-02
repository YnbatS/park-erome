/* Oglaf: дорослий вебкомікс. 18+ */
Park.register({
  key: 'oglaf', name: 'Oglaf', version: '0.0.2', minAppVersion: '0.14.0',
  type: 'article', category: 'feed', color: '#555555',
  homepage: 'https://www.oglaf.com/', domains: ['oglaf.com'],
  network: {mode: 'native'},
  imageHeaders: {Referer: 'https://www.oglaf.com/', Cookie: 'AGE_CONFIRMED=yes'},
  defaultFeed: 'all', feeds: [{key: 'all', label: 'Архів'}],
  async doc(path) {
    const r = await this.http.get('https://www.oglaf.com' + path, {headers: {Cookie: 'AGE_CONFIRMED=yes'}, timeout: 30000});
    if (!r.ok) throw Park.error('HTTP', 'Oglaf: помилка завантаження', {status: r.status});
    return Park.html.parse(r.body);
  },
  // Архів гортається кнопкою «назад»: по 8 випусків на сторінку
  async feed(key, {page = 1, cursor} = {}) {
    let path = cursor || '/';
    const items = [];
    while (path && items.length < 8) {
      const doc = await this.doc(path);
      const id = path === '/' ? 'latest' : path.replace(/\//g, '');
      const src = doc.querySelector('#strip')?.getAttribute('src');
      if (src) items.push({id, mediaKind: 'article', title: id.replace(/-/g, ' '),
        cover: new URL(src, 'https://www.oglaf.com/').href, url: 'https://www.oglaf.com' + path});
      const prev = doc.querySelector('[rel="prev"]')?.getAttribute('href');
      path = prev ? new URL(prev, 'https://www.oglaf.com/').pathname : '';
    }
    return {items, page, hasNext: !!path, cursor: path || undefined};
  },
  async search({keyword} = {}) {
    const q = String(keyword || '').toLowerCase();
    const all = await this.feed('all');
    return {...all, items: all.items.filter((i) => i.title.includes(q))};
  },
  async detail(id) {
    const blocks = [];
    for (let n = 1; n <= 10; n++) {
      const doc = await this.doc(id === 'latest' ? '/' : '/' + id + '/' + (n > 1 ? n + '/' : ''));
      const src = doc.querySelector('#strip')?.getAttribute('src');
      if (src) blocks.push({type: 'image', url: new URL(src, 'https://www.oglaf.com/').href});
      if (!doc.querySelector('a[href="/' + id + '/' + (n + 1) + '/"]')) break;
    }
    if (!blocks.length) throw Park.error('PARSE', 'Oglaf: зображення не знайдено');
    return {id, mediaKind: 'article', blocks, chapters: null, authors: [], tags: [], description: '',
      title: id.replace(/-/g, ' '), cover: blocks[0].url, url: 'https://www.oglaf.com/' + id + '/'};
  },
});
