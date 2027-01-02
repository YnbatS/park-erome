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
  function cards(doc) {
    const albums = new Map();
    for (const a of doc.querySelectorAll('a.card-hover[href]')) {
      const match = /^https:\/\/bunkr\.cr\/a\/([A-Za-z0-9_-]+)$/.exec(a.getAttribute('href'));
      const title = clean(a.querySelector('h3'));
      if (match && title) albums.set(match[1], title);
    }
    return albums;
  }
  async function listing(ctx, sort, req) {
    const page = Number(req.page ?? 1);
    if (!Number.isSafeInteger(page) || page < 1 || !feeds.some(f=>f.key===sort))
      throw Park.error('PARSE','Некоректна вкладка або сторінка');
    if (req.keyword && excluded(req.keyword)) return {items:[],page,hasNext:false};
    const url = new URL(home);
    const params = {search:String(req.keyword || '').trim(), mode:'broad', per:'20', sort, page:String(page)};
    for (const [k,v] of Object.entries(params)) url.searchParams.set(k,v);
    const doc = Park.html.parse(await ctx.http.text(url.href));
    if (!doc.querySelector('form#searchForm')) throw Park.error('PARSE','Не знайдено форму каталогу');
    const albums = cards(doc);
    const items = [];
    for (const [key,title] of albums) {
      if (excluded(title)) continue;
      const matches = allowed.filter(r=>r.album===key && r.title===title);
      if (matches.length) items.push(...matches.map(item));
      else items.push(metadata(key,title));
    }
    const hasNext = [...doc.querySelectorAll('a[href]')].some(a=>{
      try {
        const next = new URL(a.getAttribute('href'),url.href);
        return next.origin===url.origin && next.pathname==='/' &&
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
    key:'balbums', name:'BAlbums · каталог', apiVersion:2, version:'0.1.2',
    minAppVersion:'0.14.0', type:'video', category:'adult', homepage:home,
    network:{mode:'native'},
    imageHeaders:{Referer:home},
    domains:['balbums.st','bunkr.cr'], defaultFeed:'latest', feeds,
    async feed(key,req={}) { return listing(this,key,{page:req.page}); },
    async search(req={}) { return listing(this,'latest',req); },
    async detail(id) {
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
      if (String(id).startsWith('album:')) throw Park.error('UNSUPPORTED','Доступний лише опис');
      if (episodeId!=='_') throw Park.error('NOT_FOUND','Невідомий епізод');
      return {url:item(await resolve(this,id)).url,navigationDomains:['bunkr.cr'],frameDomains:['bunkr.cr']};
    }
  });
})();
