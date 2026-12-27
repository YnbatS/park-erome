/* NovelKlo: українська еротична проза, лише оригінальні книги (без фанфіків). */
Park.register({
  key: 'novelklo', name: 'NovelKlo', version: '0.0.1', minAppVersion: '0.14.0',
  type: 'novel', category: 'novel', color: '#7a4b8f',
  homepage: 'https://novelklo.com/', domains: ['novelklo.com'],
  network: {mode: 'native'},
  linkPatterns: ['novelklo\\.com/book/(\\d+)'],
  defaultFeed: 'erotica',
  feeds: [{key: 'erotica', label: 'Еротика'}],

  async doc(path) {
    const r = await this.http.get('https://novelklo.com' + path, {timeout: 30000});
    if (!r.ok) throw Park.error('HTTP', 'NovelKlo: помилка завантаження', {status: r.status});
    return Park.html.parse(r.body);
  },
  meta(doc, name) {
    return doc.querySelector('meta[property="' + name + '"]')?.getAttribute('content') || '';
  },
  async feed(key, {page = 1} = {}) {
    const doc = await this.doc('/catalog/novel/erotica?page=' + page);
    const found = new Map();
    for (const a of doc.querySelectorAll('a[href]')) {
      const id = /^(?:https:\/\/novelklo\.com)?\/book\/(\d+)$/.exec(a.getAttribute('href'))?.[1];
      if (!id) continue;
      const img = a.querySelector('img');
      const item = found.get(id) || {id, title: '', cover: '', mediaKind: 'novel', authors: [], tags: []};
      const title = img?.getAttribute('alt') || Park.html.text(a);
      if (!item.title && title) item.title = title.trim();
      if (!item.cover && img) {
        try { item.cover = new URL(img.getAttribute('src'), 'https://novelklo.com/').href; } catch (_) {}
      }
      found.set(id, item);
    }
    const items = [...found.values()].map((i) => ({...i, title: i.title || 'Книга ' + i.id}));
    return {items, page, hasNext: !!doc.querySelector('a[href*="page=' + (page + 1) + '"]')};
  },
  async detail(id) {
    const chapters = [], seen = new Set();
    let first;
    // Сторінка показує розділи порціями (?ch=2, ?ch=3 ...)
    for (let part = 1; part <= 30; part++) {
      const doc = await this.doc('/book/' + id + (part > 1 ? '?ch=' + part : ''));
      first = first || doc;
      let added = 0;
      for (const a of doc.querySelectorAll('a[href*="/read/' + id + '/"]')) {
        const n = /\/read\/\d+\/(\d+)/.exec(a.getAttribute('href'))?.[1];
        if (!n || seen.has(n)) continue;
        seen.add(n); added++;
        chapters.push({id: n, title: 'Розділ ' + n});
      }
      if (!added) break;
    }
    if (!chapters.length) throw Park.error('PARSE', 'NovelKlo: розділи не знайдено');
    chapters.sort((a, b) => a.id - b.id);
    return {
      id, mediaKind: 'novel', authors: [], tags: [], chapters,
      title: this.meta(first, 'og:title') || Park.html.text(first.querySelector('h1')),
      cover: this.meta(first, 'og:image'),
      description: this.meta(first, 'og:description'),
      url: 'https://novelklo.com/book/' + id,
    };
  },
  async textChapter(id, chapterId) {
    const doc = await this.doc('/read/' + id + '/' + chapterId);
    // Текст розділу: блок із найбільшим обсягом абзаців
    const blocks = new Map();
    for (const p of doc.querySelectorAll('p')) {
      const list = blocks.get(p.parentElement) || [];
      const text = Park.html.text(p).trim();
      if (text) list.push(text);
      blocks.set(p.parentElement, list);
    }
    const size = (list) => list.join('').length;
    const paragraphs = [...blocks.values()].sort((a, b) => size(b) - size(a))[0] || [];
    if (!paragraphs.length) throw Park.error('PARSE', 'NovelKlo: текст не знайдено (можливо, потрібне підтвердження віку на сайті)');
    return {title: 'Розділ ' + chapterId, paragraphs};
  },
});
