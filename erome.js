/* EroMe для HentaiPark (apiVersion 2). Фото та відео з публічних альбомів. */
Park.register({
  key: 'erome', name: 'EroMe', version: '0.0.5', minAppVersion: '0.14.0',
  type: 'article', category: 'feed', color: '#eb6395',
  homepage: 'https://www.erome.com/', domains: ['erome.com'],
  network: {mode: 'native', vpnHint: true},
  media: {mode: 'native', scope: 'session', origin: 'https://www.erome.com'},
  imageHeaders: {Referer: 'https://www.erome.com/'},
  linkPatterns: ['erome\\.com/a/([A-Za-z0-9]+)'],
  defaultFeed: 'hot',
  feeds: [{key: 'hot', label: 'Популярне'}, {key: 'new', label: 'Нове'},
    {key: 'q_ukrainian', label: 'Українське'},
    {key: 'q_russian', label: 'Російське'},
    {key: 'q_amateur', label: 'Аматорське'},
    {key: 'q_homemade', label: 'Домашнє'},
    {key: 'q_couple', label: 'Пари'},
    {key: 'q_milf', label: 'MILF'},
    {key: 'q_mature', label: 'Зрілі'},
    {key: 'q_wife', label: 'Дружини'},
    {key: 'q_hotwife', label: 'Hotwife'},
    {key: 'q_blonde', label: 'Блондинки'},
    {key: 'q_brunette', label: 'Брюнетки'},
    {key: 'q_redhead', label: 'Руді'},
    {key: 'q_big-tits', label: 'Великі груди'},
    {key: 'q_small-tits', label: 'Малі груди'},
    {key: 'q_big-ass', label: 'Великі сідниці'},
    {key: 'q_curvy', label: 'Пишні'},
    {key: 'q_fit', label: 'Спортивні'},
    {key: 'q_tattoo', label: 'Тату'},
    {key: 'q_lingerie', label: 'Білизна'},
    {key: 'q_stockings', label: 'Панчохи'},
    {key: 'q_latex', label: 'Латекс'},
    {key: 'q_cosplay', label: 'Косплей'},
    {key: 'q_pov', label: 'POV'},
    {key: 'q_blowjob', label: 'Мінет'},
    {key: 'q_anal', label: 'Анал'},
    {key: 'q_creampie', label: 'Кремпай'},
    {key: 'q_squirt', label: 'Сквірт'},
    {key: 'q_threesome', label: 'Утрьох'},
    {key: 'q_lesbian', label: 'Лесбійки'},
    {key: 'q_solo', label: 'Соло'},
    {key: 'q_masturbation', label: 'Мастурбація'},
    {key: 'q_toys', label: 'Іграшки'},
    {key: 'q_massage', label: 'Масаж'},
    {key: 'q_shower', label: 'Душ'},
    {key: 'q_public', label: 'Публічне'},
    {key: 'q_outdoor', label: 'На природі'},
    {key: 'q_car', label: 'В авто'},
    {key: 'q_rough', label: 'Жорстко'},
    {key: 'q_bdsm', label: 'BDSM'},
    {key: 'q_onlyfans', label: 'OnlyFans'},
  ],

  abs(value) {
    if (!value) return '';
    try { return new URL(value, 'https://www.erome.com/').href; } catch (_) { return ''; }
  },
  async page(path) {
    const r = await this.http.get('https://www.erome.com' + path, {timeout: 30000});
    if (!r.ok) throw Park.error('HTTP', 'EroMe: помилка завантаження', {status: r.status});
    return Park.html.parse(r.body);
  },
  async list(path, page) {
    const doc = await this.page(path + (path.includes('?') ? '&' : '?') + 'page=' + page);
    const items = [], seen = new Set();
    for (const card of doc.querySelectorAll('div.album')) {
      const link = card.querySelector('a[href*="/a/"]');
      const id = /\/a\/([A-Za-z0-9]+)/.exec(link?.getAttribute('href') || '')?.[1];
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const img = card.querySelector('img.album-thumbnail') || card.querySelector('img');
      items.push({
        id, mediaKind: 'article',
        title: Park.html.text(card.querySelector('.album-title')) || id,
        cover: this.abs(img?.getAttribute('data-src') || img?.getAttribute('src')),
        url: 'https://www.erome.com/a/' + id,
      });
    }
    return {items, page, hasNext: items.length > 0};
  },
  async feed(key, {page = 1} = {}) {
    if (key.startsWith('q_')) return this.search({keyword: key.slice(2).replace(/-/g, ' '), page});
    return this.list(key === 'new' ? '/explore/new' : '/explore', page);
  },
  async search({keyword, page = 1} = {}) {
    const q = String(keyword || '').trim();
    if (!q) return {items: [], page: 1, hasNext: false};
    return this.list('/search?q=' + encodeURIComponent(q), page);
  },

  // Фото та відео альбому в порядку, як на сайті
  async album(id) {
    if (!/^[A-Za-z0-9]+$/.test(String(id))) throw Park.error('NOT_FOUND', 'Неправильний ID');
    const doc = await this.page('/a/' + id), blocks = [], videos = {};
    for (const group of doc.querySelectorAll('.media-group')) {
      const video = group.querySelector('video');
      if (video) {
        const sources = [...video.querySelectorAll('source')].map((s) => {
          const quality = parseInt(s.getAttribute('res') || s.getAttribute('label'), 10) || 0;
          return {url: this.abs(s.getAttribute('src')), quality,
            label: quality ? quality + 'P' : 'Оригінал', format: 'mp4',
            headers: {Referer: 'https://www.erome.com/'}};
        }).filter((s) => s.url).sort((a, b) => b.quality - a.quality);
        if (!sources.length) continue;
        const vid = 'v' + Object.keys(videos).length;
        videos[vid] = sources;
        blocks.push({type: 'video', id: vid, preview: this.abs(video.getAttribute('poster'))});
        continue;
      }
      const img = group.querySelector('.img[data-src], img.img-front, img.img-back, img');
      const url = this.abs(img?.getAttribute('data-src') || img?.getAttribute('src'));
      if (url) blocks.push({type: 'image', url});
    }
    if (!blocks.length) throw Park.error('PARSE', 'EroMe: медіа не знайдено');
    return {doc, blocks, videos};
  },
  async detail(id) {
    const {doc, blocks} = await this.album(id);
    const first = blocks.find((b) => b.type === 'image' || b.preview);
    return {
      id, mediaKind: 'article', blocks, chapters: null, authors: [], tags: [], description: '',
      title: Park.html.text(doc.querySelector('h1')) || id,
      cover: first ? first.url || first.preview : '',
      url: 'https://www.erome.com/a/' + id,
    };
  },
  async videos(id, videoId) {
    const {videos} = await this.album(id);
    const list = videos[videoId] || videos.v0;
    if (!list) throw Park.error('NOT_FOUND', 'Відео не знайдено');
    return list;
  },
});
