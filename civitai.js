/* Civitai: ШІ-відео 18+ через відкритий API. */
Park.register({
  apiVersion: 2,
  key: 'civitai', name: 'Civitai Videos', version: '0.0.5', minAppVersion: '0.14.0',
  type: 'video', category: 'adult', language: 'en', color: '#b03030',
  homepage: 'https://civitai.red/videos', domains: ['civitai.red', 'civitai.com'],
  network: {mode: 'native', vpnHint: true},
  media: {mode: 'native', scope: 'session', origin: 'https://civitai.red'},
  imageHeaders: {Referer: 'https://civitai.red/'},
  idPattern: '^(\\d+~.+)$',
  defaultFeed: 'top', feeds: [{key: 'top', label: 'Топ тижня'}, {key: 'new', label: 'Нове'}, {key: 'month', label: 'Топ місяця'}, {key: 'all', label: 'Топ за весь час'},
    {key: 'q_realistic', label: 'Реалістичні'}, {key: 'q_anime', label: 'Аніме'}, {key: 'q_blonde', label: 'Блондинки'},
    {key: 'q_redhead', label: 'Руді'}, {key: 'q_milf', label: 'MILF'}, {key: 'q_lingerie', label: 'Білизна'}],


  // Text screening only. This cannot verify age from pixels.
  blocked(value) {
    const s = String(value || '').normalize('NFKC').replace(/[\u200B-\u200D\uFEFF]/g,'').replace(/[_-]+/g,' ');
    return /loli|shota|child|\bkids?\b|teen|young|school|under\s*age|under\s*18|toddler|infant|\bminor[s]?\b|flat.?chest|prepub|jailbait|leak|hidden cam|revenge porn|неповноліт|несовершеннолет|підліт|подрост|школяр|школьни|малоліт|малолет|未成年|幼女|小学生|\b(?:[1-9]|1[0-7])\s*(?:yo\b|y\.o|yrs?\b|years?|рік|рок|лет|год|歳)|\bage\s*[:=]?\s*(?:[1-9]|1[0-7])\b/i.test(s);
  },
  words: {q_realistic: 'realistic|photo', q_anime: 'anime', q_blonde: 'blonde', q_redhead: 'redhead|red hair', q_milf: 'milf|mature', q_lingerie: 'lingerie'},

  mediaURL(value) {
    try {
      const u = new URL(value);
      if (u.protocol === 'https:' && !u.username && !u.password && !u.port &&
          /(^|\.)civitai\.(com|red)$/i.test(u.hostname)) return u.href;
    } catch (_) {}
    return '';
  },
  decode(id) {
    const match = /^(\d+)~(.+)$/.exec(String(id));
    if (match) {
      try {
        const url = this.mediaURL(decodeURIComponent(match[2]));
        if (url) return [match[1], url];
      } catch (_) {}
    }
    throw Park.error('NOT_FOUND', 'Civitai: некоректна адреса матеріалу');
  },
  async feed(key, req = {}) {
    if (!this.feeds.some(f => f.key === key)) throw Park.error('NOT_FOUND', 'Невідома вкладка');
    return this.list(key, req, '');
  },
  // Local keyword matching on the same API feed. No invented search endpoint.
  async search(req = {}) {
    const term = String(req.keyword || '').trim().toLowerCase();
    if (!term || this.blocked(term)) return {items: [], page: req.page || 1, hasNext: false};
    return this.list('new', req, term);
  },
  async list(key, {page = 1, cursor}, term) {
    const params = {type: 'video', limit: 60, browsingLevel: 28, withMeta: true,
      sort: key === 'new' ? 'Newest' : 'Most Reactions', period: {top: 'Week', month: 'Month'}[key] || (key.startsWith('q_') ? 'Month' : 'AllTime')};
    const want = key.startsWith('q_') ? new RegExp(this.words[key], 'i') : null;
    const items = [], seen = new Set(), cursors = new Set();
    const words = term.split(/\s+/).filter(Boolean);
    let next = cursor;
    for (let i = 0; i < 3; i++) {
      if (next != null && next !== '') {
        params.cursor = String(next);
        cursors.add(params.cursor);
      }
      const r = await this.http.get('https://civitai.red/api/v1/images', {params: {...params}, timeout: 20000});
      if (!r.ok) throw Park.error('HTTP', 'Civitai: помилка API', {status: r.status});
      const data = await r.json();
      if (!Array.isArray(data?.items)) throw Park.error('PARSE', 'Civitai: очікувався список');
      for (const v of data.items) {
        const prompt = v?.meta?.prompt || v?.meta?.meta?.prompt;
        if (typeof prompt !== 'string' || !prompt.trim() || v.type !== params.type ||
            !/^\d+$/.test(String(v.id)) || seen.has(String(v.id)) ||
            !v.nsfwLevel || ['None', 'Soft'].includes(v.nsfwLevel)) continue;
        const text = [prompt, v.username, v.id, ...(Array.isArray(v.tags) ? v.tags.map(t => t?.name || t) : [])].join(' ').toLowerCase();
        if (this.blocked(text) || (want && !want.test(prompt)) || !words.every(w => text.includes(w))) continue;
        const url = this.mediaURL(v.url);
        if (!url) continue;
        seen.add(String(v.id));
        items.push(this.item(v.id + '~' + encodeURIComponent(url), v.username));
      }
      next = data.metadata?.nextCursor;
      if (next == null || next === '' || cursors.has(String(next))) { next = undefined; break; }
      next = String(next);
      if (items.length) break;
    }
    return {items, page, hasNext: next !== undefined, cursor: next};
  },
  item(id, author) {
    const [num, url] = this.decode(id);
    return {id, title: (author || 'Відео') + ' #' + num, coverAspect: 3 / 4,
      cover: url.replace(/\/(original=true|width=\d+)[^/]*\//, '/anim=false,transcode=true,width=450/').replace(/\.(mp4|webm)$/i, '.jpeg'),
      url: 'https://civitai.red/images/' + num};
  },
  async detail(id) { return {...this.item(id), chapters: null, authors: [], tags: [], description: 'Згенеровано ШІ'}; },
  async videos(id) {
    const [, url] = this.decode(id);
    return [{url, quality: 0, label: 'Оригінал', format: 'mp4', preferred: true, headers: {Referer: 'https://civitai.red/'}}];
  },
});
