/* Oglaf: дорослий вебкомікс. 18+ */
Park.register({
  key: 'oglaf', name: 'Oglaf', version: '0.0.1', minAppVersion: '0.14.0',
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
  async feed() {
    const doc = await this.doc('/archive/'), items = [];
    for (const a of doc.querySelectorAll('a[href]')) {
      const id = /^\/([\w-]+)\/$/.exec(a.getAttribute('href'))?.[1];
      const img = a.querySelector('img');
      if (id && img) items.push({id, mediaKind: 'article', title: id.replace(/-/g, ' '),
        cover: new URL(img.getAttribute('src'), 'https://www.oglaf.com/').href, url: 'https://www.oglaf.com/' + id + '/'});
    }
    return {items, page: 1, hasNext: false};
  },
  async search({keyword} = {}) {
    const q = String(keyword || '').toLowerCase();
    const all = await this.feed();
    return {...all, items: all.items.filter((i) => i.title.includes(q))};
  },
  async detail(id) {
    const blocks = [];
    for (let n = 1; n <= 10; n++) {
      const doc = await this.doc('/' + id + '/' + (n > 1 ? n + '/' : ''));
      const src = doc.querySelector('#strip')?.getAttribute('src');
      if (src) blocks.push({type: 'image', url: new URL(src, 'https://www.oglaf.com/').href});
      if (!doc.querySelector('a[href="/' + id + '/' + (n + 1) + '/"]')) break;
    }
    if (!blocks.length) throw Park.error('PARSE', 'Oglaf: зображення не знайдено');
    return {id, mediaKind: 'article', blocks, chapters: null, authors: [], tags: [], description: '',
      title: id.replace(/-/g, ' '), cover: blocks[0].url, url: 'https://www.oglaf.com/' + id + '/'};
  },
});
