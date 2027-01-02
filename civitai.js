/* Civitai: ШІ-відео 18+ через відкритий API. */
Park.register({
  key: 'civitai', name: 'Civitai Videos', version: '0.0.4', minAppVersion: '0.14.0',
  type: 'video', category: 'adult', language: 'en', color: '#b03030',
  homepage: 'https://civitai.red/videos', domains: ['civitai.red', 'civitai.com'],
  network: {mode: 'native', vpnHint: true},
  media: {mode: 'native', scope: 'session', origin: 'https://civitai.red'},
  imageHeaders: {Referer: 'https://civitai.red/'},
  idPattern: '^(\\d+~.+)$',
  defaultFeed: 'top', feeds: [{key: 'top', label: 'Топ тижня'}, {key: 'new', label: 'Нове'}, {key: 'month', label: 'Топ місяця'}, {key: 'all', label: 'Топ за весь час'},
    {key: 'q_realistic', label: 'Реалістичні'}, {key: 'q_anime', label: 'Аніме'}, {key: 'q_blonde', label: 'Блондинки'},
    {key: 'q_redhead', label: 'Руді'}, {key: 'q_milf', label: 'MILF'}, {key: 'q_lingerie', label: 'Білизна'}],

  // Без опису генерації або з ознаками неповнолітніх відео не показується
  banned: /loli|shota|child|\bkids?\b|\bteen|young|school|underage|toddler|infant|preteen|flat.?chest|\b([1-9]|1[0-7])[ -]?(yo\b|y\.o|year)/i,

  words: {q_realistic: 'realistic|photo', q_anime: 'anime', q_blonde: 'blonde', q_redhead: 'redhead|red hair', q_milf: 'milf|mature', q_lingerie: 'lingerie'},

  async feed(key, {page = 1, cursor} = {}) {
    const params = {type: 'video', limit: 60, browsingLevel: 28, withMeta: true,
      sort: key === 'new' ? 'Newest' : 'Most Reactions', period: {top: 'Week', month: 'Month'}[key] || (key.startsWith('q_') ? 'Month' : 'AllTime')};
    const want = key.startsWith('q_') ? new RegExp(this.words[key], 'i') : null;
    if (cursor) params.cursor = cursor;
    const r = await this.http.get('https://civitai.red/api/v1/images', {params, timeout: 60000});
    if (!r.ok) throw Park.error('HTTP', 'Civitai: помилка API', {status: r.status});
    const data = r.json();
    const items = (data.items || []).filter((v) => {
      const prompt = v.meta?.prompt || v.meta?.meta?.prompt;
      return v.type === 'video' && v.url && !['None', 'Soft'].includes(v.nsfwLevel) && prompt && !this.banned.test(prompt) && (!want || want.test(prompt));
    }).map((v) => this.item(v.id + '~' + encodeURIComponent(v.url), v.username));
    const next = data.metadata?.nextCursor;
    return {items, page, hasNext: !!next, cursor: next ? String(next) : undefined};
  },
  item(id, author) {
    const [num, url] = [id.split('~')[0], decodeURIComponent(id.slice(id.indexOf('~') + 1))];
    return {id, title: (author || 'Відео') + ' #' + num, coverAspect: 3 / 4,
      cover: url.replace(/\/(original=true|width=\d+)[^/]*\//, '/anim=false,transcode=true,width=450/').replace(/\.(mp4|webm)$/i, '.jpeg'),
      url: 'https://civitai.red/images/' + num};
  },
  async search() { return {items: [], page: 1, hasNext: false}; },
  async detail(id) { return {...this.item(id), chapters: null, authors: [], tags: [], description: 'Згенеровано ШІ'}; },
  async videos(id) {
    const url = decodeURIComponent(id.slice(id.indexOf('~') + 1));
    if (!/^https:\/\/[\w.-]*civitai\.(com|red)\//.test(url)) throw Park.error('UNSUPPORTED', 'Civitai: невідома адреса');
    return [{url, quality: 0, label: 'Оригінал', format: 'mp4', preferred: true}];
  },
});
