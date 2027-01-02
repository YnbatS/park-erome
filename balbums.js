// HentaiPark API v2. Text catalogue. Reviewed playback only. Never load third-party covers.
// Add a record only after independently verifying all participants were
// adults at recording time and consented to distribution. Match exact IDs,
// album title and filename. Never auto-populate this list from the site.
// Schema: {album: "...", title: "...", file: "...", filename: "..."}
(() => {
  const reviewed = [];
  const home = 'https://balbums.st/';
  const host = 'https://bunkr.cr';
  const feeds = [
    {key:'latest', label:'Нові'},
    {key:'live',label:'Live · альбоми'},
    {key:'topalbums',label:'Топ альбомів · 24 год'},
    {key:'topvideos',label:'Топ відео · 24 год'},
    {key:'topfiles',label:'Топ файлів · весь час'},
    {key:'topimages',label:'Топ фото · весь час'},
    {key:'oldest', label:'Старі'},
    {key:'files', label:'За кількістю файлів'}
  ];
  const clean = el => (el?.textContent || '').trim().replace(/\s+/g,' ');
  const valid = id => typeof id === 'string' && /^[A-Za-z0-9_-]+$/.test(id);
  // Titles are screened separately from media. No unreviewed thumbnails.
  function excluded(value) {
    const t = String(value || '').normalize('NFKC').replace(/[\u200B-\u200D\uFEFF]/g,'').replace(/[_-]+/g,' ');
    return !t.trim() || /underage|under\s*18|minor|child|\bkids?\b|teen|young|loli|shota|school|leak|hidden cam|revenge porn|неповноліт|несовершеннолет|підліт|подрост|школяр|школьни|малолет|малоліт|злив|слив|未成年|幼女|\b(?:[1-9]|1[0-7])\s*(?:yo\b|y\.o|yrs?\b|years?|рок|лет|год|歳)/i.test(t);
  }
  function metadata(album,title) {
    return {id:'album:'+album,title:'[Опис] '+title,cover:'',tags:[]};
  }
  const allowed = reviewed.filter(r => valid(r.album) && valid(r.file) &&
    r.title && /\.mp4$/i.test(r.filename) &&
    !excluded(r.title+' '+r.filename));
  const idOf = r => r.album + '.' + r.file;
  const item = r => ({
    id:idOf(r), title:r.title+' · '+r.file, cover:'', tags:[],
    url:host+'/f/'+r.file
  });
  function fileId(a) {
    const u = new URL(a.getAttribute('href'), host);
    return u.origin === host && !u.username && !u.password &&
      /^\/f\/([A-Za-z0-9_-]+)$/.exec(u.pathname)?.[1];
  }
  function albumFiles(doc) {
    const files = new Map();
    for (const box of doc.querySelectorAll('.theItem')) {
      const a = box.querySelector('a[aria-label="download"][href]');
      if (!a || !box.querySelector('.type-Video')) continue;
      const filename = clean(box.querySelector('.theName'));
      if (!/\.mp4$/i.test(filename)) continue;
      try {
        const key = fileId(a);
        if (key) files.set(key, filename);
      } catch { /* skip malformed links */ }
    }
    return files;
  }
  const ranks = {
    topalbums:['a','24h','Альбом'], topvideos:['v','24h','Відео'],
    topfiles:['f','all','Файл'], topimages:['i','all','Фото']
  };
  function cards(doc, kind='a') {
    const rows = new Map();
    for (const a of doc.querySelectorAll('a.card-hover[href]')) {
      const match = /^https:\/\/bunkr\.cr\/([avfi])\/([A-Za-z0-9_-]+)$/.exec(a.getAttribute('href'));
      const title = clean(a.querySelector('h3'));
      if (match && match[1]===kind && title) rows.set(match[2],title);
    }
    return rows;
  }
  function formatRows(rows, sort, page) {
    const items = [], rank = ranks[sort];
    for (const [key,title] of rows) {
      if (excluded(title)) continue;
      if (rank && rank[0]!=='a') {
        items.push({id:[sort,page,key].join(':'),title:'['+rank[2]+'] '+title,cover:'',tags:[]});
        continue;
      }
      const matches = allowed.filter(r=>r.album===key && r.title===title);
      if (matches.length) items.push(...matches.map(item));
      else items.push(metadata(key,title));
    }
    return items;
  }
  async function live(ctx,page) {
    if (page!==1) return {items:[],page,hasNext:false};
    const data = JSON.parse(await ctx.http.text(home+'api/live?type=album'));
    if (!Array.isArray(data?.albums)) throw Park.error('PARSE','Невідомий формат Live');
    const rows = new Map();
    for (const row of data.albums) {
      if (valid(row?.identifier) && typeof row.name==='string') rows.set(row.identifier,row.name.trim());
    }
    return {items:formatRows(rows,'live',page),page,hasNext:false};
  }
  async function listing(ctx, sort, req) {
    const page = Number(req.page ?? 1);
    if (!Number.isSafeInteger(page) || page < 1 || !feeds.some(f=>f.key===sort))
      throw Park.error('PARSE','Некоректна вкладка або сторінка');
    if (req.keyword && excluded(req.keyword)) return {items:[],page,hasNext:false};
    if (sort==='live') return live(ctx,page);
    const rank=ranks[sort];
    const url = new URL(rank ? home+sort : home);
    const params = rank ? {lapse:rank[1],page:String(page)} : {search:String(req.keyword || '').trim(), mode:'broad', per:'20', sort, page:String(page)};
    for (const [k,v] of Object.entries(params)) url.searchParams.set(k,v);
    const html = await ctx.http.text(url.href);
    const doc = Park.html.parse(html);
    if (!rank && !doc.querySelector('form#searchForm')) throw Park.error('PARSE','Не знайдено форму каталогу');
    const rows=cards(doc,rank ? rank[0] : 'a');
    if (rank && !rows.size && !html.includes('NO_DATA')) throw Park.error('PARSE','Не знайдено картки рейтингу');
    const items=formatRows(rows,sort,page);
    const hasNext = [...doc.querySelectorAll('a[href]')].some(a=>{
      try {
        const next = new URL(a.getAttribute('href'),url.href);
        return next.origin===url.origin && next.pathname===url.pathname && (!rank || next.searchParams.get('lapse')===rank[1]) &&
          next.searchParams.get('page')===String(page+1);
      } catch { return false; }
    });
    return {items,page,hasNext};
  }
  async function resolve(ctx,id) {
    const r = allowed.find(x=>idOf(x)===id);
    if (!r) throw Park.error('NOT_FOUND','Відео не перевірене');
    const doc = Park.html.parse(await ctx.http.text(host+'/a/'+r.album));
    if (clean(doc.querySelector('h1'))!==r.title || albumFiles(doc).get(r.file)!==r.filename)
      throw Park.error('NOT_FOUND','Альбом або файл змінився');
    return r;
  }
  Park.register({
    key:'balbums', name:'BAlbums · каталог', apiVersion:2, version:'0.1.3',
    minAppVersion:'0.14.0', type:'video', category:'adult', homepage:home,
    network:{mode:'native'},
    imageHeaders:{Referer:home},
    domains:['balbums.st','bunkr.cr'], defaultFeed:'latest', feeds,
    async feed(key,req={}) { return listing(this,key,{page:req.page}); },
    async search(req={}) { return listing(this,'latest',req); },
    async detail(id) {
      const ranked = /^(topvideos|topfiles|topimages):([1-9]\d*):([A-Za-z0-9_-]+)$/.exec(String(id));
      if (ranked) {
        const result = await listing(this,ranked[1],{page:Number(ranked[2])});
        const entry = result.items.find(it=>it.id===id);
        if (!entry) throw Park.error('NOT_FOUND','Рейтинг змінився. Оновіть вкладку.');
        return {...entry,chapters:null,description:(ranked[1]==='topvideos'?'Рейтинг за 24 години.':'Рейтинг за весь час.')+' Лише опис.'};
      }
      const match = /^album:([A-Za-z0-9_-]+)$/.exec(String(id));
      if (match) {
        const doc = Park.html.parse(await this.http.text(host+'/a/'+match[1]));
        const title = clean(doc.querySelector('h1'));
        if (excluded(title)) throw Park.error('NOT_FOUND','Недоступний альбом');
        const count = albumFiles(doc).size;
        return {...metadata(match[1],title),chapters:null,
          description:'MP4 у розмітці альбому: '+count+'. Доступний лише опис. Відео не перевірені.'};
      }
      const r = await resolve(this,id);
      return {...item(r),description:r.filename,chapters:null};
    },
    // The fixture contains file pages only. Do not treat them as streams.
    async webVideo(id,episodeId='_') {
      if (String(id).includes(':')) throw Park.error('UNSUPPORTED','Доступний лише опис');
      if (episodeId!=='_') throw Park.error('NOT_FOUND','Невідомий епізод');
      return {url:item(await resolve(this,id)).url,navigationDomains:['bunkr.cr'],frameDomains:['bunkr.cr']};
    }
  });
})();
