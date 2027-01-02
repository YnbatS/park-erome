// HentaiPark API v2. Mixed image and video albums.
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
  const binary = /\.(?:zip|rar|7z|xz|gz|tar|apk|exe|msi|iso|dmg|bin|pdf|txt|docx?|xlsx?|torrent|m4a|mp3|wav|flac)$/i;
  function checkCancel(e) {
    if (e?.code==='CANCELLED' || e?.name==='AbortError') throw e;
  }
  async function retry(task) {
    try {return await task();} catch(e) {
      checkCancel(e);
      if (!['NETWORK','HTTP','TIMEOUT'].includes(e?.code) || [401,403,404,429].includes(e?.status || e?.params?.status)) throw e;
      return task();
    }
  }
  async function pool(rows,limit,task) {
    let i=0;
    async function worker() {while(i<rows.length) await task(rows[i++]);}
    await Promise.all(Array.from({length:Math.min(limit,rows.length)},worker));
  }
  // Probe only thumbnail headers. Keep the original on a transient network error.
  async function health(ctx,u) {
    if (!u) return false;
    if (typeof ctx.http.request!=='function') return null;
    try {
      const r=await ctx.http.request({url:u,method:'HEAD',headers:{Referer:host+'/'},timeout:3500});
      if ([404,410].includes(r.status)) return false;
      if (!r.ok) return null;
      return !/text\/html/i.test(r.headers?.['content-type']||'');
    } catch (e) {checkCancel(e);return null;}
  }
  async function covers(ctx,items) {
    const dead=new Set();
    await pool(items,5,async row=>{
      if (await health(ctx,row.cover)!==false) return;
      const old=row.cover;
      row.cover='';
      try {
        const current=await load(ctx,row.id);
        if (!current.album && !field(current.html,'jsCDN') && !current.parentId && /not found|404|deleted/i.test(current.detail.title)) {
          dead.add(row.id);
          return;
        }
        const candidates=new Set([current.detail.cover,...current.entries.map(e=>e.preview)]);
        candidates.delete(old);
        candidates.delete('');
        for(const u of [...candidates].slice(0,5)) {
          if (await health(ctx,u)===true) {row.cover=u;return;}
        }
        const entry=current.entries.find(e=>e.video) || current.entries[0];
        const file=entry ? await load(ctx,entry.file) : current;
        if (file.detail.cover && file.detail.cover!==old && await health(ctx,file.detail.cover)===true)
          row.cover=file.detail.cover;
        else if (/\.(?:jpe?g|png|webp|avif|gif)$/i.test(field(file.html,'jsCDN')))
          row.cover=await mediaUrl(ctx,file.html,true);
      } catch(e) {
        checkCancel(e);
        if ([404,410].includes(e?.status||e?.params?.status)) dead.add(row.id);
      }
    });
    return items.filter(row=>!dead.has(row.id));
  }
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
      if (excluded(title) || (kind==='f' && binary.test(title))) continue;
      const id = kind==='a' ? 'album:'+key : [sort,page,key].join(':');
      items.push({id,mediaKind:'article',title,cover,tags:[]});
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
    const items=formatRows(rows,'live',page);
    return {items:await covers(ctx,items),page,hasNext:false};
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
    const items=await covers(ctx,formatRows(rows,sort,page));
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
    const m = /^(?:album:|a\/)([A-Za-z0-9_-]+)$/.exec(String(id));
    if (m) return {album:true,url:host+'/a/'+m[1]};
    const direct=/^([fvi])\/([A-Za-z0-9_-]+)$/.exec(String(id));
    if (direct) return {album:false,url:host+'/'+id};
    const file = /^(topvideos|topimages|topfiles):[1-9]\d*:([A-Za-z0-9_-]+)$/.exec(String(id));
    if (!file) throw Park.error('NOT_FOUND','Невідомий формат ID');
    return {album:false,url:host+'/'+ranks[file[1]][0]+'/'+file[2]};
  }
  async function load(ctx,id,page=1) {
    const {url,album}=locationOf(id);
    const address=page===1 ? url : url+'?page='+page;
    const html=await retry(()=>ctx.http.text(address));
    const doc=Park.html.parse(html);
    const title=clean(doc.querySelector('h1'));
    if (!title) throw Park.error('PARSE','Не знайдено заголовок Bunkr');
    if (excluded(title)) throw Park.error('NOT_FOUND','Матеріал недоступний');
    let cover=image(doc.querySelector('meta[property="og:image"]')?.getAttribute('content'));
    const parent=album ? null : source(doc.querySelector('.files-album a[href]')?.getAttribute('href'));
    const parentId=parent?.[1]==='a'?'album:'+parent[2]:null;
    const entries=[];
    let more=false;
    if (album) {
      cover='';
      for (const el of doc.querySelectorAll('.theItem')) {
        const link=source(el.querySelector('a[aria-label="download"][href]')?.getAttribute('href'));
        const name=clean(el.querySelector('.theName')) || el.getAttribute('title');
        if (!link || link[1]==='a' || excluded(name) || binary.test(name)) continue;
        const video=!!el.querySelector('.type-Video') || /\.mp4$/i.test(name);
        if (!video && !el.querySelector('.type-Image') && !/\.(jpe?g|png|webp|gif|avif)$/i.test(name)) continue;
        const preview=image(el.querySelector('img.grid-images_box-img')?.getAttribute('src'));
        entries.push({file:link[1]+'/'+link[2],key:'p'+page+'_'+link[1]+'_'+link[2],video,preview});
        if (!cover) cover=preview;
      }
      more=[...doc.querySelectorAll('a[href]')].some(a=>{
        try {
          const next=new URL(a.getAttribute('href'),url);
          return next.origin===host && next.pathname===new URL(url).pathname && next.searchParams.get('page')===String(page+1);
        } catch (_) {return false;}
      });
    }
    return {detail:{id,title,cover,tags:[],authors:[],mediaKind:'article',chapters:null},
      album,entries,more,html,parentId};
  }
  // Read only the public player's three JSON string literals. Never execute page code.
  function field(html,name) {
    const m=new RegExp('\\b(?:var|let|const)\\s+'+name+'\\s*=\\s*("(?:[^"\\\\]|\\\\.)*")\\s*;?').exec(html);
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
  function isVideo(html) {
    return /^video\/mp4(?:;|$)/i.test(field(html,'jsType')) || /\.mp4(?:[?#]|$)/i.test(field(html,'jsCDN'));
  }
  async function mediaUrl(ctx,html,photo) {
    const media=cdn(field(html,'jsCDN')), sign=cdn(field(html,'signUrl'));
    const pattern=photo ? /^\/storage\/media\/[\w.-]+\.(?:jpe?g|png|webp|avif|gif)$/i : /^\/storage\/media\/[\w.-]+\.mp4$/i;
    if ((!photo && !isVideo(html)) || !media || !sign ||
        !pattern.test(media.pathname) ||
        sign.pathname!=='/sign' || !sign.hostname.startsWith('sign-'))
      throw Park.error('UNSUPPORTED','Формат медіа не підтримується');
    // The same public, anonymous request as Bunkr's player, renewed on each play.
    const endpoint=sign.origin+'/sign?path='+encodeURIComponent(decodeURIComponent(media.pathname));
    const reply=await retry(()=>ctx.http.get(endpoint,{headers:{Referer:host+'/'},timeout:15000}));
    if (!reply.ok) throw Park.error('HTTP','Bunkr: помилка підготовки медіа',{status:reply.status});
    const result=await reply.json();
    if (typeof result?.token!=='string' || !result.token || !/^\d+$/.test(String(result.ex)))
      throw Park.error('PARSE','Bunkr не повернув адресу відтворення');
    media.searchParams.set('token',result.token);
    media.searchParams.set('ex',String(result.ex));
    return media.href;
  }
  async function video(ctx,id,episode) {
    let data;
    if (locationOf(id).album || /^p[0-9]+_/.test(String(episode))) {
      const match=/^p([1-9]\d?)_[fvi]_[\w-]+$/.exec(String(episode));
      if (!match) throw Park.error('NOT_FOUND','Виберіть відео альбому');
      const albumId=locationOf(id).album?id:(await load(ctx,id)).parentId;
      if (!albumId) throw Park.error('NOT_FOUND','Альбом недоступний');
      const album=await load(ctx,albumId,Number(match[1]));
      const entry=album.entries.find(e=>e.video && e.key===episode);
      if (!entry) throw Park.error('NOT_FOUND','Відео не знайдено в альбомі');
      data=await load(ctx,entry.file);
    } else {
      if (episode!=='main' && episode!=='_') throw Park.error('NOT_FOUND','Невідомий файл');
      data=await load(ctx,id);
    }
    const url=await mediaUrl(ctx,data.html,false);
    return [{url,format:'mp4',label:'Оригінал',quality:0,preferred:true,headers:{Referer:host+'/'}}];
  }
  Park.register({
    key:'balbums', name:'BAlbums · Фото + відео', apiVersion:2, version:'0.3.1',
    minAppVersion:'0.14.0', type:'article', category:'feed', homepage:home,
    network:{mode:'native'},
    media:{mode:'native',scope:'session',origin:host},
    linkPatterns:['bunkr\\.cr/([afvi]/[A-Za-z0-9_-]+)'],
    imageHeaders:{Referer:host+'/'},
    domains:['balbums.st','bunkr.cr','scdn.st','bunkr.ru','cdn.cr'], defaultFeed:'latest', feeds,
    async feed(key,req={}) { return listing(this,key,{page:req.page}); },
    async search(req={}) {
      const q=String(req.keyword || '').trim();
      const link=q.startsWith(host+'/') && source(q);
      if (!link) return listing(this,'latest',req);
      const id=link[1]==='a'?'album:'+link[2]:link[1]+'/'+link[2];
      const {title,cover}=(await load(this,id)).detail;
      return {items:[{id,mediaKind:'article',title,cover,tags:[]}],page:1,hasNext:false};
    },
    async detail(id) {
      const original=await load(this,id);
      let first=original;
      const selected=original.album?null:source(locationOf(id).url)?.[2];
      if (original.parentId) {
        try {
          const parent=await load(this,original.parentId);
          if (parent.entries.length || parent.more) first=parent;
        } catch (e) {checkCancel(e);}
      }
      const {detail,html}=first;
      const blocks=[];
      let description='';
      if (!first.album) {
        if (isVideo(html)) {
          blocks.push({type:'video',id:'main',...(detail.cover?{preview:detail.cover}:{})});
        } else {
          if (binary.test(detail.title) || !field(html,'jsCDN')) {
            return {...detail,id,description:'Файл без медіаперегляду',blocks:[{type:'text',text:'Для цього формату немає вбудованого перегляду. Архіви та програми не запускаються.'}]};
          }
          const url=await mediaUrl(this,html,true);
          blocks.push({type:'image',url});
        }
      } else {
        const unique=new Map();
        let data=first, page=1, partial=false;
        for (;;) {
          for (const entry of data.entries) if (!unique.has(entry.file)) unique.set(entry.file,entry);
          if (!data.more) break;
          if (page>=99) {partial=true;break;}
          try {data=await load(this,first.detail.id,++page);} catch (e) {checkCancel(e);partial=true;break;}
        }
        const photos=[];
        const entries=[...unique.values()];
        const at=entries.findIndex(e=>e.file.slice(2)===selected);
        if (at>0) entries.unshift(entries.splice(at,1)[0]);
        if (selected && at<0 && (isVideo(original.html) || /\.(jpe?g|png|webp|gif|avif)$/i.test(field(original.html,'jsCDN')))) {
          entries.unshift({file:locationOf(id).url.slice(host.length+1),key:'main',video:isVideo(original.html),preview:original.detail.cover});
        }
        for (const e of entries) {
          if (e.video) blocks.push({type:'video',id:e.key,...(e.preview?{preview:e.preview}:{})});
          else {
            const block={type:'image',url:''};
            blocks.push(block);
            photos.push({file:e.file,block});
          }
        }
        // Resolve originals with bounded concurrency. Never present a thumbnail as a full photo.
        let cursor=0, full=0;
        async function worker(ctx) {
          while (cursor<photos.length) {
            const p=photos[cursor++];
            try {
              const file=p.file.slice(2)===selected ? original : await load(ctx,p.file);
              p.block.url=await mediaUrl(ctx,file.html,true);
              full++;
            } catch (error) {
              if (error?.code==='CANCELLED' || error?.name==='AbortError') throw error;
              delete p.block.url;
              p.block.type='text';
              p.block.text='Фото недоступне. Спробуйте оновити альбом.';
            }
          }
        }
        await Promise.all(Array.from({length:Math.min(4,photos.length)},()=>worker(this)));
        const videos=entries.filter(e=>e.video);
        if (videos.length<=30) await pool(videos,4,async e=>{
          const block=blocks.find(b=>b.id===e.key);
          if (await health(this,block.preview)!==false) return;
          delete block.preview;
          try {
            const candidate=(await load(this,e.file)).detail.cover;
            if (candidate && candidate!==e.preview && await health(this,candidate)===true) block.preview=candidate;
          } catch(err) {checkCancel(err);}
        });
        description='Відео: '+(entries.length-photos.length)+' · Фото: '+photos.length;
        if (photos.length>full) description+=' · Оригіналів фото: '+full;
        if (partial) description+=' · Альбом завантажено частково';
      }
      const visible=blocks.filter(b=>b.type==='video'||b.url||b.text);
      if (!visible.length) visible.push({type:'text',text:'У цьому альбомі немає доступних фото або відео.'});
      return {...detail,id,cover:original.detail.cover||detail.cover,description,blocks:visible};
    },
    async videos(id,videoId='main') { return video(this,id,videoId); }
  });
})();
