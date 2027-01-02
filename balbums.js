// HentaiPark API v2. Native MP4, with web fallback for other media.
(() => {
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
  // Screen explicit age indicators in metadata. No pixel-level age estimation.
  function excluded(value) {
    const t = String(value || '').normalize('NFKC').replace(/[\u200B-\u200D\uFEFF]/g,'').replace(/[_-]+/g,' ');
    return !t.trim() || /underage|under\s*18|\bminors?\b|child|\bkids?\b|preteen|loli|shota|неповноліт|несовершеннолет|підліт|подрост|школяр|школьни|малолет|малоліт|未成年|幼女|\b(?:[1-9]|1[0-7])\s*(?:yo\b|y\.o|yrs?\b|years?|рок|лет|год|歳)/i.test(t);
  }
  function image(value) {
    if (!value) return '';
    try {
      const u = new URL(value,host);
      if (u.protocol==='https:' && !u.username && !u.password && !u.port &&
          /(^|\.)(scdn\.st|bunkr\.ru|bunkr\.cr)$/.test(u.hostname)) return u.href;
    } catch (_) {}
    return '';
  }
  function source(value) {
    if (!value) return null;
    try {
      const u = new URL(value,host);
      if (u.origin!==host || u.username || u.password) return null;
      return /^\/([avfi])\/([A-Za-z0-9_-]+)\/?$/.exec(u.pathname);
    } catch (_) { return null; }
  }
  const ranks = {
    topalbums:['a','24h','Альбом'], topvideos:['v','24h','Відео'],
    topfiles:['f','all','Файл'], topimages:['i','all','Фото']
  };
  function cards(doc, kind='a') {
    const rows = new Map();
    for (const a of doc.querySelectorAll('a.card-hover[href]')) {
      const match = source(a.getAttribute('href'));
      const title = clean(a.querySelector('h3'));
      if (match && match[1]===kind && !excluded(title)) {
        rows.set(match[2],{title,cover:image(a.querySelector('img')?.getAttribute('src'))});
      }
    }
    return rows;
  }
  function formatRows(rows, sort, page) {
    const items = [], kind = ranks[sort]?.[0] || 'a';
    for (const [key,{title,cover}] of rows) {
      if (excluded(title)) continue;
      const id = kind==='a' ? 'album:'+key : [sort,page,key].join(':');
      items.push({id,title,cover,tags:[],url:host+'/'+kind+'/'+key});
    }
    return items;
  }
  async function live(ctx,page) {
    if (page!==1) return {items:[],page,hasNext:false};
    const data = JSON.parse(await ctx.http.text(home+'api/live?type=album'));
    if (!Array.isArray(data?.albums)) throw Park.error('PARSE','Невідомий формат Live');
    const rows = new Map();
    for (const row of data.albums) {
      if (valid(row?.identifier) && typeof row.name==='string') rows.set(row.identifier,{title:row.name.trim(),cover:image(row.thumbnail)});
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
  function locationOf(id) {
    const m = /^album:([A-Za-z0-9_-]+)$/.exec(String(id));
    if (m) return {album:true,url:host+'/a/'+m[1]};
    const direct=/^([fvi])\/([A-Za-z0-9_-]+)$/.exec(String(id));
    if (direct) return {album:false,url:host+'/'+id};
    const file = /^(topvideos|topimages|topfiles):[1-9]\d*:([A-Za-z0-9_-]+)$/.exec(String(id));
    if (!file) throw Park.error('NOT_FOUND','Невідомий формат ID');
    return {album:false,url:host+'/'+ranks[file[1]][0]+'/'+file[2]};
  }
  async function load(ctx,id) {
    const {url,album}=locationOf(id);
    const html=await ctx.http.text(url);
    const doc=Park.html.parse(html);
    const title=clean(doc.querySelector('h1'));
    if (!title) throw Park.error('PARSE','Не знайдено заголовок Bunkr');
    if (excluded(title)) throw Park.error('NOT_FOUND','Матеріал недоступний');
    let cover=image(doc.querySelector('meta[property="og:image"]')?.getAttribute('content'));
    const pages=new Map(), chapters=[];
    if (album) {
      cover='';
      for (const el of doc.querySelectorAll('.theItem')) {
        const a=el.querySelector('a[aria-label="download"][href]');
        const link=source(a?.getAttribute('href'));
        const name=clean(el.querySelector('.theName')) || el.getAttribute('title');
        if (!link || link[1]==='a' || excluded(name)) continue;
        const key=link[1]+'_'+link[2];
        if (pages.has(key)) continue;
        const kind=el.querySelector('.type-Video')?'Відео':el.querySelector('.type-Image')?'Фото':'Файл';
        pages.set(key,host+'/'+link[1]+'/'+link[2]);
        chapters.push({id:key,title:kind+' '+(chapters.length+1)+' · '+name});
        if (!cover) cover=image(el.querySelector('img.grid-images_box-img')?.getAttribute('src'));
      }
      if (!chapters.length) throw Park.error('PARSE','У розмітці альбому немає доступних файлів');
    }
    const detail={id,title,url,cover,tags:[],authors:[],chapters:album?chapters:null,
      description:album?'Файлів на сторінці: '+chapters.length:''};
    return {detail,pages,html};
  }
  // Read only the public player's three JSON string literals. Never execute page code.
  function field(html,name) {
    const m=new RegExp('\\bvar\\s+'+name+'\\s*=\\s*("(?:[^"\\\\]|\\\\.)*")\\s*;').exec(html);
    if (!m) return '';
    try {return JSON.parse(m[1]);} catch (_) {return '';}
  }
  function cdn(raw) {
    try {
      const u=new URL(raw);
      if (u.protocol==='https:' && !u.port && !u.username && !u.password &&
          /^[a-z0-9-]+\.cdn\.cr$/.test(u.hostname)) return u;
    } catch (_) {}
    return null;
  }
  async function video(ctx,id,episodeId) {
    let data=await load(ctx,id);
    const single=episodeId==null || episodeId==='' || episodeId==='_';
    if (data.pages.size) {
      const key=single ? data.detail.chapters.find(c=>c.title.startsWith('Відео '))?.id : episodeId;
      if (!key && single) throw Park.error('UNSUPPORTED','Альбом без відео');
      const target=data.pages.get(key);
      if (!target) throw Park.error('NOT_FOUND','Файл відсутній в альбомі');
      data=await load(ctx,target.slice(host.length+1));
    } else if (!single) throw Park.error('NOT_FOUND','Невідомий файл');
    const {html}=data;
    const media=cdn(field(html,'jsCDN')), sign=cdn(field(html,'signUrl'));
    if (field(html,'jsType')!=='video/mp4' || !media || !sign ||
        !/^\/storage\/media\/[\w.-]+\.mp4$/i.test(media.pathname) ||
        sign.pathname!=='/sign' || !sign.hostname.startsWith('sign-'))
      throw Park.error('UNSUPPORTED','Немає підтримуваного MP4');
    // The same public, anonymous request as Bunkr's player, renewed on each play.
    const endpoint=sign.origin+'/sign?path='+encodeURIComponent(decodeURIComponent(media.pathname));
    const reply=await ctx.http.get(endpoint,{headers:{Referer:host+'/'},timeout:20000});
    if (!reply.ok) throw Park.error('HTTP','Bunkr: помилка підготовки відео',{status:reply.status});
    const result=await reply.json();
    if (typeof result?.token!=='string' || !result.token || !/^\d+$/.test(String(result.ex)))
      throw Park.error('PARSE','Bunkr не повернув адресу відтворення');
    media.searchParams.set('token',result.token);
    media.searchParams.set('ex',String(result.ex));
    return [{url:media.href,format:'mp4',label:'Оригінал',quality:0,preferred:true,headers:{Referer:host+'/'}}];
  }
  Park.register({
    key:'balbums', name:'BAlbums · MP4', apiVersion:2, version:'0.2.1',
    minAppVersion:'0.14.0', type:'video', category:'adult', homepage:home,
    network:{mode:'native'},
    media:{mode:'native',scope:'session',origin:host},
    linkPatterns:['bunkr\\.cr/([fvi]/[A-Za-z0-9_-]+)'],
    imageHeaders:{Referer:host+'/'},
    domains:['balbums.st','bunkr.cr','scdn.st','bunkr.ru','cdn.cr'], defaultFeed:'latest', feeds,
    async feed(key,req={}) { return listing(this,key,{page:req.page}); },
    async search(req={}) {
      const q=String(req.keyword || '').trim();
      const link=q.startsWith(host+'/') && source(q);
      if (!link) return listing(this,'latest',req);
      const id=link[1]==='a'?'album:'+link[2]:link[1]+'/'+link[2];
      const {title,url,cover}=await this.detail(id);
      return {items:[{id,title,url,cover,tags:[]}],page:1,hasNext:false};
    },
    async detail(id) { return (await load(this,id)).detail; },
    async videos(id,episodeId='_') { return video(this,id,episodeId); },
    async webVideo(id,episodeId='_') {
      const {detail,pages}=await load(this,id);
      const single=episodeId==null || episodeId==='' || episodeId==='_';
      const url=pages.size ? (single ? detail.url : pages.get(episodeId))
                           : (single ? detail.url : null);
      if (!url) throw Park.error('NOT_FOUND','Файл відсутній на сторінці альбому');
      return {url,navigationDomains:['bunkr.cr'],frameDomains:['bunkr.cr']};
    }
  });
})();
