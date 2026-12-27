/* RedTube для HentaiPark: списки через відкритий API, відео зі сторінки ролика. 18+ */
Park.register({
  key: 'redtube', name: 'RedTube', version: '0.0.1', minAppVersion: '0.14.0',
  type: 'video', category: 'adult', language: 'en', color: '#a41e22',
  homepage: 'https://www.redtube.com/', domains: ['redtube.com'],
  network: {mode: 'native', vpnHint: true},
  media: {mode: 'native', scope: 'session', origin: 'https://www.redtube.com'},
  imageHeaders: {Referer: 'https://www.redtube.com/'},
  linkPatterns: ['redtube\\.com/(\\d+)'], idPattern: '^(\\d+)$',
  defaultFeed: 'new',
  feeds: [{key: 'new', label: 'Нове'}, {key: 'weekly', label: 'Топ тижня'}, {key: 'top', label: 'Найпопулярніше'}],

  async api(method, params) {
    const r = await this.http.get('https://api.redtube.com/', {
      params: {data: 'redtube.Videos.' + method, output: 'json', thumbsize: 'big', ...params}, timeout: 30000});
    if (!r.ok) throw Park.error('HTTP', 'RedTube: помилка API', {status: r.status});
    try { return r.json(); } catch (_) { throw Park.error('PARSE', 'RedTube: неправильна відповідь'); }
  },
  item(v) {
    return {id: String(v.video_id), title: String(v.title), cover: v.default_thumb || v.thumb || '',
      coverAspect: 16 / 9, duration: String(v.duration || ''), url: 'https://www.redtube.com/' + v.video_id};
  },
  async list(params, page) {
    const data = await this.api('searchVideos', {...params, page});
    const items = (data.videos || []).map((row) => this.item(row.video || row));
    return {items, page, hasNext: items.length >= 20};
  },
  async feed(key, {page = 1} = {}) {
    const params = key === 'weekly' ? {ordering: 'mostviewed', period: 'weekly'}
      : key === 'top' ? {ordering: 'rating', period: 'alltime'} : {ordering: 'newest'};
    return this.list(params, page);
  },
  async search({keyword, page = 1} = {}) {
    const q = String(keyword || '').trim();
    return q ? this.list({search: q}, page) : {items: [], page: 1, hasNext: false};
  },
  async detail(id) {
    const data = await this.api('getVideoById', {video_id: id});
    if (!data.video) throw Park.error('NOT_FOUND', 'Відео не знайдено');
    const v = data.video;
    return {...this.item(v), chapters: null, authors: [], description: '',
      tags: (v.tags || []).map((t) => t.tag_name || t).map((name) => ({name, keyword: name}))};
  },
  async videos(id) {
    const referer = 'https://www.redtube.com/' + id;
    const headers = {Referer: referer, Cookie: 'age_verified=1'};
    const page = await this.http.get(referer, {headers, timeout: 30000});
    if (!page.ok) throw Park.error('HTTP', 'RedTube: сторінка не відкрилась', {status: page.status});
    const match = /"?mediaDefinitions?"?\s*:\s*(\[[\s\S]*?\])\s*,\s*["\w]+\s*:/.exec(page.body);
    let entries;
    try { entries = JSON.parse(match[1]); } catch (_) { throw Park.error('PARSE', 'RedTube: відео не знайдено на сторінці'); }
    const abs = (u) => new URL(u, referer).href;
    const mp4 = entries.find((e) => e.format === 'mp4' && e.videoUrl);
    if (mp4) {
      const r = await this.http.get(abs(mp4.videoUrl), {headers, timeout: 30000});
      try { entries = r.json(); } catch (_) { throw Park.error('PARSE', 'RedTube: список якостей не прочитано'); }
    }
    const out = entries.map((e) => {
      const quality = Number(e.quality) || 0;
      return e.videoUrl && quality ? {url: abs(e.videoUrl), quality, label: quality + 'P',
        format: e.format === 'hls' ? 'hls' : 'mp4', headers: {Referer: referer}} : null;
    }).filter(Boolean).sort((a, b) => b.quality - a.quality);
    if (!out.length) throw Park.error('UNSUPPORTED', 'RedTube: немає доступних якостей');
    out[0].preferred = true;
    return out;
  },
});
