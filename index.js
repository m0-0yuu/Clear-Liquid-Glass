/* Clear Liquid Glass 3.1.1 · integrated appearance and manual-save runtime.
 * Build: 2026-12-07. Existing A/B theme JSON are retained.
 */
/* MODULE: glass-refraction.js
 * Distances are CSS pixels. The accepted 512 px demo uses an outward
 * displacement of 11 px at the lip, falling quadratically across 19 px.
 */
function createCLGGlassRenderer() {
    const BAND = 19, TRAVEL = 11;
    const glassSelector = [
        '#send_form', '#options .options-content', '#extensionsMenu',
        '#clg-toolbar > .clg-icon-button', '#top-settings-holder > .drawer > .drawer-toggle',
        '#clg-menu[open]', '#clg-appearance-dialog[open]', '#clg-unsaved-dialog[open]',
        '#clg-refresh-dialog[open]', '.drawer-content', '.popup:not(.transparent_dialogue_popup)',
        '.clg-home-action-menu', '.welcomeRecent .recentChatList .recentChat',
        '.clr-material-tile', '.clr-confirm-sheet', '#dialogue_del_mes'
    ].join(',');
    const svgNS = 'http://www.w3.org/2000/svg';
    // Safari can parse a URL-valued backdrop filter without painting it.
    // On portable engines the live backdrop remains native. Its only added
    // layer is a transparent bitmap of the color change at the lip.
    const nativeBackdrop = /(?:Chrome|Chromium)\//.test(navigator.userAgent) &&
        !/iPhone|iPad|iPod/.test(navigator.userAgent) &&
        !(navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform)) &&
        globalThis.CSS?.supports('backdrop-filter', 'url("#clg-test")');
    const surfaces = new Map(), maps = new Map(), textCache = new Map();
    let candidates = [], dirtyList = true, strength = 0, frame = 0, nextId = 0;
    let defs, changes, resize, revision = 0, chatPlane, strip;
    const imageCache=new Map(), wallCache=new Map(), baseCache=new Map(), alphaCache=new Map();
    let colorBuffer;
    let wallRevision=0,rasterSerial=0;
    let running = false, generation = 0, panelRevision = 0;
    const panelCache = new Map();
    const viewport = () => ({left:0, top:0, right:innerWidth, bottom:innerHeight});
    const intersects = (a,b) => a.right>b.left && a.left<b.right && a.bottom>b.top && a.top<b.bottom;
    const box = (x,y,w,h) => ({left:x,top:y,right:x+w,bottom:y+h,width:w,height:h});
    const round = n => Math.round(n * 100) / 100;
    const px = n => round(n) + 'px';
    const owned = e => e?.closest?.('[data-clg-optical-paint]');

    function svg(tag, attrs, parent) {
        const el = document.createElementNS(svgNS, tag);
        for (const [name,value] of Object.entries(attrs)) el.setAttribute(name, value);
        parent.appendChild(el);
        return el;
    }
    function style(el,name,value) {
        if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name,value);
    }
    function fit(el,x,y,w,h) {
        style(el,'left',px(x)); style(el,'top',px(y));
        style(el,'width',px(w)); style(el,'height',px(h));
    }
    function getRadii(s,w,h) {
        const size = (v,max) => parseFloat(v) * (v.endsWith('%') ? max / 100 : 1) || 0;
        const radii = ['borderTopLeftRadius','borderTopRightRadius','borderBottomRightRadius','borderBottomLeftRadius']
            .map(key => {
                const [x,y=x] = s[key].trim().split(/\s+/);
                return Math.min(size(x,w),size(y,h),w/2,h/2);
            });
        return radii.map(round);
    }

    function makeMap(w,h,radii) {
        const key = [w,h,...radii].join('/');
        if (maps.has(key)) {
            const entry = maps.get(key);
            maps.delete(key); maps.set(key,entry);
            return entry;
        }
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 1280/w, 1440/h);
        canvas.width = Math.max(1,Math.round(w*scale));
        canvas.height = Math.max(1,Math.round(h*scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;
        const image = ctx.createImageData(canvas.width,canvas.height), data = image.data;
        const band = Math.min(BAND,w/2,h/2);
        const maxEdge = Math.max(band,...radii) + 2;
        for (let iy=0;iy<canvas.height;iy++) {
            const y = (iy+.5)*h/canvas.height;
            for (let ix=0;ix<canvas.width;ix++) {
                const x = (ix+.5)*w/canvas.width;
                if (x>maxEdge && x<w-maxEdge && y>maxEdge && y<h-maxEdge) {
                    ix = Math.ceil((w-maxEdge)*canvas.width/w)-1;
                    continue;
                }
                const v=edgeVector(x,y,w,h,radii);
                if(!v) continue;
                const i=(iy*canvas.width+ix)*4;
                data[i]=Math.round(127.5+127.5*v[0]); data[i+1]=Math.round(127.5+127.5*v[1]);
                data[i+3]=Math.round(255*v[2]);
            }
        }
        ctx.putImageData(image,0,0);
        const url = canvas.toDataURL('image/png');
        maps.set(key,url);
        if (maps.size>18) maps.delete(maps.keys().next().value);
        return url;
    }

    // Coordinates and displacements are in CSS pixels on both rendering paths.
    function edgeVector(x,y,w,h,radii) {
        const band=Math.min(BAND,w/2,h/2);
        const left=x<w/2, top=y<h/2;
        const r=radii[top?(left?0:1):(left?3:2)];
        const dx=r-Math.min(x,w-x), dy=r-Math.min(y,h-y);
        const cx=Math.max(dx,0), cy=Math.max(dy,0), len=Math.hypot(cx,cy);
        const depth=r-len-Math.min(Math.max(dx,dy),0);
        if(depth<0 || depth>=band) return null;
        const curve=(1-depth/band)**2;
        return [(left?-1:1)*(len?cx/len:Number(dx>=dy))*curve,
            (top?-1:1)*(len?cy/len:Number(dy>dx))*curve, Math.min(1,(band-depth)/3)];
    }
    function hasMotion(el) {
        for(let n=el;n && n!==document.body;n=n.parentElement) {
            if(n.getAnimations?.().some(a=>a.playState==='running' && Number.isFinite(a.effect?.getComputedTiming?.().endTime))) return true;
        }
        return false;
    }
    function createLocal(host) {
        const edge=document.createElement('canvas');
        edge.className='clg-optical-edge';
        edge.hidden=true;
        edge.setAttribute('aria-hidden','true');
        edge.setAttribute('inert','');
        edge.setAttribute('data-clg-optical-paint','');
        const positioned=getComputedStyle(host).position==='static';
        if(positioned) host.classList.add('clg-optical-position');
        host.classList.add('clg-optical-local');
        host.appendChild(edge);
        const layer={host,edge,positioned,ctx:edge.getContext('2d'),key:''};
        surfaces.set(host,layer); resize?.observe(host);
        return layer;
    }
    function createLayer(host) {
        if (!defs) {
            defs = svg('svg', {width:0,height:0,class:'clg-optical-defs','aria-hidden':'true',
                'data-clg-optical-paint':'',focusable:'false'},document.body);
        }
        const id = 'clg-optical-' + (++nextId);
        const filter = svg('filter',{id,x:'0%',y:'0%',width:'100%',height:'100%',
            primitiveUnits:'userSpaceOnUse','color-interpolation-filters':'sRGB'},defs);
        const map = svg('feImage',{preserveAspectRatio:'none',result:'map'},filter);
        const bend = svg('feDisplacementMap',{in:'SourceGraphic',in2:'map',xChannelSelector:'R',yChannelSelector:'G',result:'bent'},filter);
        // The mask mixes two samples of one already blurred image. In the
        // flat interior its alpha is zero and the original pixel passes through.
        svg('feComposite',{in:'bent',in2:'map',operator:'in',result:'edge'},filter);
        svg('feComposite',{in:'SourceGraphic',in2:'map',operator:'out',result:'flat'},filter);
        svg('feComposite',{in:'edge',in2:'flat',operator:'arithmetic',k2:1,k3:1},filter);
        const layer={host,filter,map,bend,id,geometry:'',amount:-1};
        host.classList.add('clg-optical-native');
        host.style.setProperty('--clg-optical-filter','url("#'+id+'")');
        surfaces.set(host,layer); resize?.observe(host);
        return layer;
    }
    function drop(host,layer) {
        resize?.unobserve(host);
        if(layer.edge) {
            layer.edge.remove();
            host.classList.remove('clg-optical-local');
            if(layer.positioned) host.classList.remove('clg-optical-position');
        } else {
            layer.filter.remove();
            host.classList.remove('clg-optical-native');
            host.style.removeProperty('--clg-optical-filter');
        }
        surfaces.delete(host);
    }

    // Find only the messages painted in the current scrollport. The original
    // elements keep their IDs, events, focus, selection, and scrolling layer.
    function visibleMessages(chat,bounds,reverse) {
        const nodes = chat.children, result = [];
        const row = i => nodes[reverse ? nodes.length-1-i : i];
        let lo=0, hi=nodes.length;
        // Native ST message rows are in document order, with possible non-row
        // placeholders. The hot path stays logarithmic even in a long chat.
        while (lo<hi) {
            const mid=(lo+hi)>>>1, rect=row(mid).getBoundingClientRect();
            if (!rect.height) { // A hidden non-message has no ordered position.
                let probe=mid+1;
                while (probe<hi && !row(probe).getClientRects().length) probe++;
                if (probe===hi) { hi=mid; continue; }
                if (row(probe).getBoundingClientRect().bottom<bounds.top) lo=probe+1;
                else hi=mid;
            } else if (rect.bottom<bounds.top) lo=mid+1;
            else hi=mid;
        }
        for (let i=lo;i<nodes.length;i++) {
            const el=row(i), rect=el.getBoundingClientRect();
            if (!rect.height) continue;
            if (rect.top>bounds.bottom) break;
            if ((el.matches('.mes') || el.matches('.welcomePanel')) && intersects(rect,bounds)) result.push([el,rect]);
        }
        return result;
    }
    function textRuns(msg,bounds,omit=null) {
        const cached=!omit && textCache.get(msg);
        if (cached && cached.revision===revision && Math.abs(cached.width-bounds.width)<.1 && Math.abs(cached.height-bounds.height)<.1) return cached;
        const runs=[], images=[], glyphs=[], vectors=[], range=document.createRange();
        const embedded=[...msg.querySelectorAll(glassSelector)];
        const skip=el=>omit?.contains(el) || owned(el) || embedded.some(pane=>pane.contains(el));
        const opacities=new Map([[msg,1]]);
        function opacityOf(el) {
            if(!el) return 1;
            if(!opacities.has(el)) opacities.set(el,Number(getComputedStyle(el).opacity)*opacityOf(el.parentElement));
            return opacities.get(el);
        }
        const walker=document.createTreeWalker(msg,NodeFilter.SHOW_TEXT);
        function appendRun(content,rect,s,opacity,shadow) {
            if (!rect.width || !rect.height || !content.trim()) return;
            runs.push({text:content,x:rect.left-bounds.left,y:(rect.top+rect.bottom)/2-bounds.top,
                w:rect.width,font:[s.fontStyle,s.fontWeight,s.fontSize,s.fontFamily].join(' '),
                color:s.color,opacity,shadow,letter:s.letterSpacing,dir:s.direction,size:parseFloat(s.fontSize),underline:s.textDecorationLine.includes('underline')});
        }
        function offset(node,lineTop) {
            let lo=0,hi=node.length;
            while(lo<hi) {
                const mid=(lo+hi)>>>1;
                range.setStart(node,mid); range.setEnd(node,mid+1);
                if(range.getBoundingClientRect().top<lineTop-.6) lo=mid+1;
                else hi=mid;
            }
            return lo;
        }
        for (let node; (node=walker.nextNode());) {
            if (!node.data.trim() || skip(node.parentElement) || node.parentElement.closest('script,style,textarea,select,svg,button[hidden]')) continue;
            range.selectNodeContents(node);
            const lines=[...range.getClientRects()].filter(b=>b.width && b.height);
            if (!lines.length) continue;
            const s=getComputedStyle(node.parentElement);
            if (s.visibility!=='visible') continue;
            const opacity=opacityOf(node.parentElement);
            if(!opacity) continue;
            // A computed shadow has an absolute color followed by its offsets
            // and blur. The theme's primary text shadow also belongs in glass.
            const shadow=/^(.*?)\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+([\d.]+)px(?:,|$)/.exec(s.textShadow||'');
            for (let i=0;i<lines.length;i++) {
                const start=i ? offset(node,lines[i].top) : 0;
                const end=i+1<lines.length ? offset(node,lines[i+1].top) : node.length;
                let content=node.data.slice(start,end);
                if (!s.whiteSpace.startsWith('pre')) content=content.replace(/\s+/g,' ');
                appendRun(content,lines[i],s,opacity,shadow);
            }
        }
        for (const img of msg.querySelectorAll('img')) {
            if (skip(img)) continue;
            const b=img.getBoundingClientRect();
            if (!b.width || !b.height) continue;
            const s=getComputedStyle(img);
            if (s.visibility==='visible' && safeAsset(img.currentSrc||img.src)) images.push({img,x:b.left-bounds.left,y:b.top-bounds.top,
                w:b.width,h:b.height,r:getRadii(s,b.width,b.height)[0],fit:s.objectFit});
        }
        // Font icons have no text nodes. Paint their visible glyph, including
        // the native message actions, into the same background as the message.
        for(const el of msg.querySelectorAll('[class*="fa-"], .mes_button, .menu_button')) {
            if(skip(el)) continue;
            const b=el.getBoundingClientRect();
            if(!b.width || !b.height || !intersects(b,bounds)) continue;
            const p=getComputedStyle(el,'::before');
            const match=/^(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)')(?:\s*\/.*)?$/.exec(p.content);
            const content=match?.[1]??match?.[2];
            if(!content || p.visibility!=='visible' || p.display==='none') continue;
            const opacity=opacityOf(el)*Number(p.opacity);
            if(!opacity) continue;
            const text=content.replace(/\\([\da-f]{1,6})\s?/gi,(_,hex)=>String.fromCodePoint(Math.min(parseInt(hex,16),0x10ffff)));
            glyphs.push({text,x:(b.left+b.right)/2-bounds.left,y:(b.top+b.bottom)/2-bounds.top,
                w:b.width,font:[p.fontStyle,p.fontWeight,p.fontSize,p.fontFamily].join(' '),color:p.color,opacity});
        }
        if(typeof Path2D==='function') {
            for(const el of msg.querySelectorAll('svg :is(path,circle,ellipse,line,polyline,polygon,rect)')) {
                if(skip(el) || el.closest('defs,mask,clipPath,symbol')) continue;
                const matrix=el.getScreenCTM(), s=getComputedStyle(el);
                if(!matrix || s.visibility!=='visible' || !intersects(el.ownerSVGElement.getBoundingClientRect(),bounds)) continue;
                const path=vectorPath(el);
                if(!path) continue;
                vectors.push({path,matrix:[matrix.a,matrix.b,matrix.c,matrix.d,matrix.e-bounds.left,matrix.f-bounds.top],
                    fill:s.fill,rule:s.fillRule,stroke:s.stroke,width:parseFloat(s.strokeWidth)||1,cap:s.strokeLinecap,
                    join:s.strokeLinejoin,opacity:opacityOf(el),fillAlpha:Number(s.fillOpacity),strokeAlpha:Number(s.strokeOpacity)});
            }
        }
        const result={runs,images,glyphs,vectors,width:bounds.width,height:bounds.height,revision};
        if (!omit) {
            textCache.delete(msg); textCache.set(msg,result);
            if(textCache.size>48) textCache.delete(textCache.keys().next().value);
        }
        return result;
    }
    function vectorPath(el) {
        const n=key=>parseFloat(el.getAttribute(key))||0;
        if(el.localName==='path') return new Path2D(el.getAttribute('d')||'');
        const path=new Path2D();
        switch(el.localName) {
            case 'circle': path.arc(n('cx'),n('cy'),Math.max(0,n('r')),0,Math.PI*2); break;
            case 'ellipse': path.ellipse(n('cx'),n('cy'),Math.max(0,n('rx')),Math.max(0,n('ry')),0,0,Math.PI*2); break;
            case 'line': path.moveTo(n('x1'),n('y1')); path.lineTo(n('x2'),n('y2')); break;
            case 'rect': path.roundRect(n('x'),n('y'),n('width'),n('height'),Math.max(0,n('rx')||n('ry'))); break;
            case 'polyline': case 'polygon':
                for(let i=0;i<el.points.numberOfItems;i++) {
                    const pt=el.points.getItem(i);
                    if(i) path.lineTo(pt.x,pt.y); else path.moveTo(pt.x,pt.y);
                }
                if(el.localName==='polygon') path.closePath();
                break;
            default: return null;
        }
        return path;
    }
    function drawImageBox(c,item,x,y) {
        const {img,w,h,r,fit}=item, sw=img.naturalWidth, sh=img.naturalHeight;
        if (!img.complete || !sw || !sh) return;
        c.save(); c.beginPath(); c.roundRect(x,y,w,h,r); c.clip();
        if (fit==='cover' || fit==='contain') {
            const s=(fit==='cover'?Math.max:Math.min)(w/sw,h/sh);
            c.drawImage(img,x+(w-sw*s)/2,y+(h-sh*s)/2,sw*s,sh*s);
        } else c.drawImage(img,x,y,w,h);
        c.restore();
    }
    function drawContent(c,{runs,images,glyphs,vectors},x,y,baselines) {
        c.save();
        c.textBaseline='alphabetic';
        for (const item of images) drawImageBox(c,item,x+item.x,y+item.y);
        for (const run of runs) {
            c.font=run.font; c.fillStyle=run.color; c.direction=run.dir;
            c.globalAlpha=run.opacity;
            c.shadowColor=run.shadow ? run.shadow[1] : 'transparent';
            if(run.shadow) {
                c.shadowOffsetX=Number(run.shadow[2]); c.shadowOffsetY=Number(run.shadow[3]); c.shadowBlur=Number(run.shadow[4]);
            }
            c.textAlign='left';
            if ('letterSpacing' in c) c.letterSpacing=run.letter==='normal'?'0px':run.letter;
            if(!baselines.has(run.font)) {
                const m=c.measureText('Mg');
                const offset=Number.isFinite(m.fontBoundingBoxAscent) ?
                    (m.fontBoundingBoxAscent-m.fontBoundingBoxDescent)/2 : run.size*.34;
                baselines.set(run.font,offset);
            }
            const baseline=y+run.y+baselines.get(run.font);
            c.fillText(run.text,x+run.x,baseline,run.w);
            if (run.underline) c.fillRect(x+run.x,baseline+run.size*.08,run.w,1);
        }
        c.restore();
        c.save(); c.textAlign='center'; c.textBaseline='middle';
        if('letterSpacing' in c) c.letterSpacing='0px';
        for(const item of glyphs) {
            c.globalAlpha=item.opacity; c.font=item.font; c.fillStyle=item.color;
            c.fillText(item.text,x+item.x,y+item.y,item.w);
        }
        c.restore();
        for(const v of vectors) {
            c.save(); c.translate(x,y); c.transform(...v.matrix);
            if(v.fill && v.fill!=='none') {
                c.globalAlpha=v.opacity*v.fillAlpha; c.fillStyle=v.fill; c.fill(v.path,v.rule);
            }
            if(v.stroke && v.stroke!=='none') {
                c.globalAlpha=v.opacity*v.strokeAlpha; c.strokeStyle=v.stroke;
                c.lineWidth=v.width; c.lineCap=v.cap; c.lineJoin=v.join; c.stroke(v.path);
            }
            c.restore();
        }
    }
    // Keep a bounded strip on either side of the viewport. Between refills
    // scrolling reuses this offscreen bitmap when sampling the visible rim.
    function chatSnapshot() {
        const chat=document.getElementById('chat');
        if(!chat || !chat.getClientRects().length) {strip=null; return null;}
        const r=chat.getBoundingClientRect();
        const x=Math.max(r.left,0), y=Math.max(r.top,0);
        const view=box(x,y,Math.min(r.right,innerWidth)-x,Math.min(r.bottom,innerHeight)-y);
        if(view.width<1 || view.height<1) {strip=null; return null;}
        const offset=chat.scrollTop;
        const extent=Math.max(0,chat.scrollHeight-chat.clientHeight);
        const guard=extent ? Math.ceil(Math.min(384,Math.max(144,view.height*.48))) : 0;
        const area=box(view.left,view.top-guard,view.width,view.height+guard*2);
        const scale=Math.min(devicePixelRatio||1,1.25,1280/area.width,2000/area.height);
        const key=[revision,chat.scrollLeft,extent,r.left,r.top,r.width,r.height,view.width,view.height,scale].join('/');
        if(strip?.source===chat && key===strip.key && Math.abs(offset-strip.anchor)<=guard*.5) return strip;
        const reverse=getComputedStyle(chat).flexDirection==='column-reverse';
        if(!chatPlane) chatPlane=document.createElement('canvas');
        const w=Math.ceil(area.width*scale), h=Math.ceil(area.height*scale);
        // Resizing also restores the origin-clean state after a redirected image.
        chatPlane.width=w;
        if(chatPlane.height!==h) chatPlane.height=h;
        const c=chatPlane.getContext('2d');
        if(!c) {strip=null; return null;}
        c.setTransform(w/area.width,0,0,h/area.height,0,0);
        c.clearRect(0,0,area.width,area.height);
        const baselines=new Map(), live=[];
        for(const [msg,m] of visibleMessages(chat,area,reverse)) {
            const mx=m.left-area.left, my=m.top-area.top;
            c.fillStyle=getComputedStyle(msg).backgroundColor;
            c.fillRect(mx,my,m.width,m.height);
            drawContent(c,textRuns(msg,m),mx,my,baselines);
            for(const widget of msg.querySelectorAll('iframe,video,canvas,textarea,img')) {
                if(owned(widget) || (widget.matches('img') && safeAsset(widget.currentSrc||widget.src))) continue;
                const b=widget.getBoundingClientRect();
                if(b.width && b.height && intersects(b,area)) live.push(b);
            }
        }
        strip={key,source:chat,image:chatPlane,view,area,guard,anchor:offset,scrollLeft:chat.scrollLeft,extent,reverse,
            generation:++generation,live,tint:getComputedStyle(chat).backgroundColor};
        return strip;
    }

    function captureBox(el) {
        if (!el) return null;
        const s=getComputedStyle(el), rect=el.getBoundingClientRect();
        if (!rect.width || !rect.height || s.visibility!=='visible' || Number(s.opacity)===0) return null;
        return {rect,image:s.backgroundImage,color:s.backgroundColor,size:s.backgroundSize,
            position:s.backgroundPosition,repeat:s.backgroundRepeat,blend:s.backgroundBlendMode,
            opacity:s.opacity,radius:s.borderRadius,filter:s.filter};
    }
    function wallpaperScene() {
        const items=[];
        const add=el=>{const item=captureBox(el); if (item) items.push(item);};
        const walls=[document.getElementById('bg1'),document.getElementById('bg2')].filter(Boolean);
        walls.sort((a,b)=>(parseInt(getComputedStyle(a).zIndex)||0)-(parseInt(getComputedStyle(b).zIndex)||0));
        for (const el of walls) {
            add(el);
            for (const child of el.querySelectorAll(':scope > .clg-wallpaper-crossfade, :scope > .clg-wallpaper-veil')) add(child);
        }
        return items;
    }
    function makeBuffer(w,h) {
        const canvas=document.createElement('canvas');
        canvas.width=w; canvas.height=h;
        const ctx=canvas.getContext('2d',{willReadFrequently:true});
        return ctx?{canvas,ctx}:null;
    }
    function safeAsset(src) {
        if(!src) return false;
        try {
            const u=new URL(src,document.baseURI);
            return /^data:image\//i.test(u.href) ||
                (['http:','https:','blob:'].includes(u.protocol) && u.origin===location.origin);
        } catch {return false;}
    }
    function wallpaperImage(src) {
        if(!safeAsset(src)) return null;
        let entry=imageCache.get(src);
        if(!entry) {
            const img=new Image();
            entry={img,ready:false};
            imageCache.set(src,entry);
            if(imageCache.size>6) imageCache.delete(imageCache.keys().next().value);
            img.onload=()=>{entry.ready=true; wallRevision++; schedule();};
            img.onerror=()=>{entry.ready=false; wallRevision++; schedule();};
            img.src=src;
        }
        return entry.ready?entry.img:null;
    }
    function drawWallpaper(ctx,item) {
        const b=item.rect, w=b.width, h=b.height;
        ctx.save();
        try {
            ctx.beginPath(); ctx.rect(b.left,b.top,w,h); ctx.clip();
            ctx.globalAlpha=Number(item.opacity);
            ctx.fillStyle=item.color; ctx.fillRect(b.left,b.top,w,h);
            if(item.image==='none') return true;
            const match=/^url\((?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'|([^)]*))\)$/.exec(item.image);
            if(!match) return splitPaint(item.image).reverse().every(value=>paintGradient(ctx,value,b));
            const img=wallpaperImage((match[1]??match[2]??match[3]).replace(/\\(["'\\])/g,'$1'));
            if(!img) return false;
            let iw=img.naturalWidth, ih=img.naturalHeight;
            if(item.size==='cover' || item.size==='contain') {
                const k=(item.size==='cover'?Math.max:Math.min)(w/iw,h/ih); iw*=k; ih*=k;
            } else if(item.size==='100% 100%') {iw=w; ih=h;}
            else if(item.size!=='auto' && item.size!=='auto auto') return false;
            const pos=item.position.split(/\s+/);
            const offset=(v,delta)=>v==='center'?delta*.5:v==='right'||v==='bottom'?delta:
                v?.endsWith('%')?parseFloat(v)*delta/100:parseFloat(v)||0;
            ctx.drawImage(img,b.left+offset(pos[0],w-iw),b.top+offset(pos[1]||'center',h-ih),iw,ih);
            return true;
        } finally {ctx.restore();}
    }
    function wallpaperBuffer(scene,scale) {
        const width=Math.max(1,Math.ceil(innerWidth*scale)), height=Math.max(1,Math.ceil(innerHeight*scale));
        const key=JSON.stringify([width,height,scene.clear,wallRevision,...scene.walls.map(a=>
            [a.image,a.color,a.size,a.position,a.opacity,a.filter,a.rect.left,a.rect.top,a.rect.width,a.rect.height])]);
        const old=wallCache.get(scale);
        if(old?.key===key) return old.usable?old:null;
        const wall=makeBuffer(width,height);
        if(!wall) return null;
        const {ctx}=wall;
        ctx.setTransform(scale,0,0,scale,0,0);
        ctx.fillStyle=scene.clear; ctx.fillRect(0,0,width/scale,height/scale);
        wall.usable=scene.walls.every(item=>(!item.filter || item.filter==='none' || item.filter==='blur(0px)') && drawWallpaper(ctx,item));
        wall.key=key; wall.serial=++rasterSerial;
        wallCache.set(scale,wall);
        if(wallCache.size>3) wallCache.delete(wallCache.keys().next().value);
        return wall.usable?wall:null;
    }
    // The chat image is for optical measurements only. Its pixels never
    // become a DOM child of the composer, menu, or dialog.
    function sceneBuffer(scene,scale) {
        if(scene.buffers.has(scale)) return scene.buffers.get(scale);
        const wall=wallpaperBuffer(scene,scale);
        if(!wall) {scene.buffers.set(scale,null); return null;}
        const chat=scene.chat, scroll=chat?.source.scrollTop||0;
        const key=[wall.serial,chat?.generation||0,scroll,scale].join('/');
        let buffer=baseCache.get(scale);
        if(buffer?.key!==key) {
            if(!buffer || buffer.unreadable || buffer.canvas.width!==wall.canvas.width || buffer.canvas.height!==wall.canvas.height)
                buffer=makeBuffer(wall.canvas.width,wall.canvas.height);
            if(!buffer) return null;
            const {ctx}=buffer;
            ctx.setTransform(1,0,0,1,0,0);
            ctx.drawImage(wall.canvas,0,0);
            if(chat) {
                ctx.save(); ctx.setTransform(scale,0,0,scale,0,0);
                const v=chat.view, a=chat.area;
                ctx.beginPath(); ctx.rect(v.left,v.top,v.width,v.height); ctx.clip();
                ctx.fillStyle=chat.tint; ctx.fillRect(v.left,v.top,v.width,v.height);
                ctx.drawImage(chat.image,a.left,a.top+chat.anchor-scroll,a.width,a.height);
                ctx.restore();
            }
            buffer.key=key; buffer.soft=new Map();
            baseCache.set(scale,buffer);
            if(baseCache.size>3) baseCache.delete(baseCache.keys().next().value);
        }
        scene.buffers.set(scale,buffer);
        return buffer;
    }
    // An opaque, reduced-resolution source is blurred before either sample
    // is taken. Three separable box filters approximate the requested Gaussian.
    // This also works on engines with no Canvas 2D filter support.
    function boxPass(src,dst,w,h,r,vertical) {
        const length=vertical?h:w, rows=vertical?w:h, step=vertical?w*4:4, divisor=2*r+1;
        for(let line=0;line<rows;line++) {
            const base=vertical?line*4:line*w*4, last=length-1;
            let red=0,green=0,blue=0;
            for(let k=-r;k<=r;k++) {
                const n=base+Math.max(0,Math.min(last,k))*step;
                red+=src[n]; green+=src[n+1]; blue+=src[n+2];
            }
            for(let k=0,p=base;k<length;k++,p+=step) {
                dst[p]=red/divisor; dst[p+1]=green/divisor; dst[p+2]=blue/divisor; dst[p+3]=255;
                const a=base+Math.max(0,k-r)*step, b=base+Math.min(last,k+r+1)*step;
                red+=src[b]-src[a]; green+=src[b+1]-src[a+1]; blue+=src[b+2]-src[a+2];
            }
        }
    }
    function blurredPixels(buffer,blur,scale) {
        const width=buffer.canvas.width,height=buffer.canvas.height;
        let pixels;
        try {pixels=buffer.ctx.getImageData(0,0,width,height).data;}
        catch {buffer.unreadable=true; return null;}
        const sigma=blur*scale;
        if(sigma>.35) {
            let low=Math.floor(Math.sqrt(4*sigma*sigma+1));
            if(low%2===0) low--;
            const small=Math.round((3*(low+2)**2-12*sigma*sigma-3)/(4*low+4));
            const temp=new Uint8ClampedArray(pixels.length);
            for(let i=0;i<3;i++) {
                const r=(low-1)/2+(i<small?0:1);
                if(r>0) {boxPass(pixels,temp,width,height,r,false); boxPass(temp,pixels,width,height,r,true);}
            }
        }
        for(let i=0;i<pixels.length;i+=4) {
            const l=.213*pixels[i]+.715*pixels[i+1]+.072*pixels[i+2];
            pixels[i]=1.35*pixels[i]-.35*l; pixels[i+1]=1.35*pixels[i+1]-.35*l; pixels[i+2]=1.35*pixels[i+2]-.35*l;
        }
        return {pixels,width,height,scale};
    }
    function readPixel(source,x,y,out) {
        const {pixels,width,height,scale}=source;
        x=Math.max(0,Math.min(width-1,x*scale-.5)); y=Math.max(0,Math.min(height-1,y*scale-.5));
        const x0=Math.floor(x), y0=Math.floor(y), fx=x-x0, fy=y-y0;
        const a=(y0*width+x0)*4, b=x0+1<width?a+4:a, c=y0+1<height?a+width*4:a, d=c+b-a;
        for(let k=0;k<3;k++) out[k]=(pixels[a+k]+(pixels[b+k]-pixels[a+k])*fx)*(1-fy)+
            (pixels[c+k]+(pixels[d+k]-pixels[c+k])*fx)*fy;
    }
    function rimStencil(ctx,w,h,radii,resolution) {
        const width=Math.max(1,Math.round(w*resolution)),height=Math.max(1,Math.round(h*resolution));
        const xs=[],ys=[],dx=[],dy=[],weights=[],offsets=[];
        const margin=Math.max(BAND,...radii)+1;
        for(let iy=0;iy<height;iy++) {
            const y=(iy+.5)*h/height;
            for(let ix=0;ix<width;ix++) {
                const x=(ix+.5)*w/width;
                if(y>margin && y<h-margin && x>margin && x<w-margin) {ix=Math.ceil((w-margin)*width/w)-1;continue;}
                const v=edgeVector(x,y,w,h,radii);
                if(!v) continue;
                xs.push(x); ys.push(y); dx.push(v[0]); dy.push(v[1]); weights.push(v[2]); offsets.push(4*(iy*width+ix));
            }
        }
        return {image:ctx.createImageData(width,height),x:Float32Array.from(xs),y:Float32Array.from(ys),
            dx:Float32Array.from(dx),dy:Float32Array.from(dy),weight:Float32Array.from(weights),offset:Uint32Array.from(offsets)};
    }
    // Store only the color correction induced by refraction. For each channel,
    // flat*(1-a) + overlay*a = bent. No optical displacement means zero alpha.
    function renderRim(stencil,source,g,amount,transmission) {
        const out=stencil.image.data, flat=[0,0,0], bent=[0,0,0];
        for(let n=0;n<stencil.offset.length;n++) {
            const p=stencil.offset[n], x=g.left+stencil.x[n]*g.sx, y=g.top+stencil.y[n]*g.sy;
            readPixel(source,x,y,flat);
            readPixel(source,x+amount*TRAVEL*stencil.dx[n]*g.sx,y+amount*TRAVEL*stencil.dy[n]*g.sy,bent);
            let alpha=0, change=0;
            for(let k=0;k<3;k++) {
                const d=bent[k]-flat[k];
                change=Math.max(change,Math.abs(d));
                if(d>0) alpha=Math.max(alpha,d/Math.max(1,255-flat[k]));
                if(d<0) alpha=Math.max(alpha,-d/Math.max(1,flat[k]));
            }
            if(change<.65 || !alpha) {out[p+3]=0; continue;}
            for(let k=0;k<3;k++) out[p+k]=flat[k]+(bent[k]-flat[k])/alpha;
            out[p+3]=255*Math.min(alpha,change/12)*stencil.weight[n]*transmission;
        }
    }
    function setGeometry(layer,w,h,radii) {
        const key=[w,h,...radii].join('/');
        if(layer.geometry!==key) {
            const url=makeMap(w,h,radii);
            if(!url) return;
            const margin=TRAVEL+2;
            layer.filter.setAttribute('filterUnits','userSpaceOnUse');
            for(const [k,v] of Object.entries({x:-margin,y:-margin,width:w+2*margin,height:h+2*margin})) layer.filter.setAttribute(k,v);
            layer.map.setAttribute('x',0); layer.map.setAttribute('y',0);
            layer.map.setAttribute('width',w); layer.map.setAttribute('height',h);
            layer.map.setAttribute('href',url);
            layer.map.setAttributeNS('http://www.w3.org/1999/xlink','xlink:href',url);
            layer.geometry=key;
        }
        if(layer.amount!==strength) {layer.bend.setAttribute('scale',2*TRAVEL*strength);layer.amount=strength;}
    }
    function previewScene(host) {
        const sample=host.closest('.clr-material-sample');
        if (!sample) return [];
        const scene=sample.querySelector('.clg-sample-scene'),orb=scene?.querySelector('.clr-material-orb');
        const items=[captureBox(sample),captureBox(scene)].filter(Boolean);
        if (orb && scene) {
            const item=captureBox(orb);
            if (item) {
                const base=scene.getBoundingClientRect();
                const sx=base.width/scene.offsetWidth||1, sy=base.height/scene.offsetHeight||1;
                item.rect=box(base.left+orb.offsetLeft*sx,base.top+orb.offsetTop*sy,orb.offsetWidth*sx,orb.offsetHeight*sy);
                item.transform=getComputedStyle(orb).transform;
                items.push(item);
            }
        }
        return items;
    }

    // Offscreen sampling of an underlying field never inserts its value into the UI.
    function fieldSnapshot(el,rect) {
        const b=el.getBoundingClientRect(), s=getComputedStyle(el);
        if(!b.width || !b.height || !intersects(b,rect) || s.visibility!=='visible') return null;
        const type=el.type, multiline=el.localName==='textarea';
        let text=el.value || el.placeholder || '';
        if(el.localName==='select') text=el.selectedOptions[0]?.label||'';
        if(type==='checkbox' || type==='radio') text=el.checked?'✓':'';
        const pl=parseFloat(s.paddingLeft)||0, pt=parseFloat(s.paddingTop)||0;
        const pr=parseFloat(s.paddingRight)||0;
        const color=el.value || !el.placeholder ? s.color : getComputedStyle(el,'::placeholder').color;
        return {text,x:b.left-rect.left,y:b.top-rect.top,w:b.width,h:b.height,
            width:Math.max(0,el.clientWidth-pl-pr),left:el.clientLeft+pl-el.scrollLeft,top:el.clientTop+pt-el.scrollTop,
            style:{fontFamily:s.fontFamily,fontSize:s.fontSize,fontStyle:s.fontStyle,fontWeight:s.fontWeight,
                letterSpacing:s.letterSpacing,lineHeight:s.lineHeight,textAlign:s.textAlign,direction:s.direction,
                color,whiteSpace:multiline?s.whiteSpace:'pre',overflowWrap:s.overflowWrap,wordBreak:s.wordBreak}};
    }
    // Reconstruct a lower pane once, including the native message controls
    // and draft. Live third-party pixels request the native material as a unit.
    function panelSnapshot(panel,omit) {
        const {el,rect,s}=panel, skip=el.contains(omit)?omit:null;
        const key=[revision,panelRevision,el.scrollTop,el.scrollLeft,rect.width,rect.height].join('/');
        const old=panelCache.get(el);
        if(old?.key===key && old.skip===skip) return old;
        const bitmap=document.createElement('canvas');
        const scale=Math.min(devicePixelRatio||1,1.5,1280/rect.width,1600/rect.height);
        bitmap.width=Math.max(1,Math.ceil(rect.width*scale)); bitmap.height=Math.max(1,Math.ceil(rect.height*scale));
        const c=bitmap.getContext('2d'), live=[];
        if(!c) return null;
        c.scale(scale,scale);
        for(const child of el.querySelectorAll('button, .menu_button, .clr-group, .clr-preview-card, .clg-menu-native-group, .clg-menu-appearance-group')) {
            if(skip?.contains(child) || owned(child)) continue;
            const b=child.getBoundingClientRect();
            if(!b.width || !b.height || !intersects(b,rect)) continue;
            const cs=getComputedStyle(child);
            if(cs.visibility!=='visible' || cs.backgroundColor==='rgba(0, 0, 0, 0)') continue;
            c.fillStyle=cs.backgroundColor;
            c.beginPath(); c.roundRect(b.left-rect.left,b.top-rect.top,b.width,b.height,getRadii(cs,b.width,b.height)); c.fill();
        }
        drawContent(c,textRuns(el,rect,skip||omit),0,0,new Map());
        for(const child of el.querySelectorAll('textarea,select,input:not([type="password"]):not([type="hidden"])')) {
            if(skip?.contains(child) || owned(child)) continue;
            const field=fieldSnapshot(child,rect);
            if(field) paintField(c,field);
        }
        for(const child of el.querySelectorAll('iframe,video,canvas,input[type="password"]')) {
            if(skip?.contains(child) || owned(child)) continue;
            const b=child.getBoundingClientRect();
            if(b.width && b.height && intersects(b,rect) && getComputedStyle(child).visibility==='visible')
                live.push(box(b.left-rect.left,b.top-rect.top,b.width,b.height));
        }
        const result={key,skip,bitmap,live,serial:++rasterSerial};
        panelCache.delete(el); panelCache.set(el,result);
        if(panelCache.size>4) panelCache.delete(panelCache.keys().next().value);
        return result;
    }
    function isModal(dialog) {
        return dialog && (globalThis.CSS?.supports('selector(:modal)') ? dialog.matches(':modal') : dialog.open);
    }
    function behind(lower,upper,g) {
        if(lower.el.contains(upper)) return true;
        if(upper.contains(lower.el)) return false;
        const rect=lower.rect;
        if(intersects(rect,g.surface)) {
            const x=(Math.max(rect.left,g.surface.left)+Math.min(rect.right,g.surface.right))/2;
            const y=(Math.max(rect.top,g.surface.top)+Math.min(rect.bottom,g.surface.bottom))/2;
            const hits=document.elementsFromPoint(x,y);
            const a=hits.findIndex(e=>upper===e || upper.contains(e));
            const b=hits.findIndex(e=>lower.el===e || lower.el.contains(e));
            if(a>=0 || b>=0) return a>=0 && (b<0 || a<b);
        }
        // A nearby pane can contribute to a blur kernel without overlapping
        // the final clip. Hit-testing cannot compare the two at such a point.
        const upperDialog=upper.closest('dialog[open]'), lowerDialog=lower.el.closest('dialog[open]');
        if(upperDialog!==lowerDialog) {
            if(isModal(upperDialog) && !isModal(lowerDialog)) return true;
            if(isModal(lowerDialog) && !isModal(upperDialog)) return false;
        }
        let common=upper.parentElement;
        while(common && !common.contains(lower.el)) common=common.parentElement;
        const level=el=>{
            let z=0;
            for(let n=el;n && n!==common;n=n.parentElement) {
                const s=getComputedStyle(n);
                if(s.zIndex!=='auto') z=parseInt(s.zIndex)||0;
                else if(s.isolation==='isolate' || Number(s.opacity)<1 || (s.transform && s.transform!=='none') || s.position==='fixed') z=0;
            }
            return z;
        };
        const ordering=level(upper)-level(lower.el);
        return ordering ? ordering>0 : Boolean(lower.el.compareDocumentPosition?.(upper)&4);
    }
    function splitPaint(value) {
        const parts=[]; let start=0,depth=0;
        for(let i=0;i<value.length;i++) {
            if(value[i]==='(') depth++;
            else if(value[i]===')') depth--;
            else if(!depth && value[i]===',') {parts.push(value.slice(start,i).trim()); start=i+1;}
        }
        parts.push(value.slice(start).trim()); return parts;
    }
    // Computed gradients used by the material preview and by both bundled themes.
    function paintGradient(ctx,value,b) {
        const match=/^(repeating-)?linear-gradient\((.*)\)$/.exec(value);
        if(!match) return false;
        const parts=splitPaint(match[2]);
        const deg=/^[-.\d]+deg$/.test(parts[0])?parseFloat(parts.shift()):180;
        const angle=deg*Math.PI/180, vx=Math.sin(angle),vy=-Math.cos(angle);
        const length=Math.max(1,Math.abs(b.width*vx)+Math.abs(b.height*vy));
        const cx=b.left+b.width/2,cy=b.top+b.height/2;
        const gradient=ctx.createLinearGradient(cx-vx*length/2,cy-vy*length/2,cx+vx*length/2,cy+vy*length/2);
        const stops=[];
        for(const part of parts) {
            const m=/^(.*?)(?:\s+(-?[.\d]+(?:%|px)?))?(?:\s+(-?[.\d]+(?:%|px)?))?$/.exec(part);
            if(!m) return false;
            const position=v=>v?.endsWith('%')?parseFloat(v)/100:parseFloat(v)/length;
            stops.push({color:m[1],at:m[2]?position(m[2]):null});
            if(m[3]) stops.push({color:m[1],at:position(m[3])});
        }
        if(stops.length<2) return false;
        stops[0].at??=0; stops[stops.length-1].at??=1;
        let previous=0;
        for(let i=1;i<stops.length;i++) {
            if(stops[i].at===null) continue;
            stops[i].at=Math.max(stops[previous].at,stops[i].at);
            for(let j=previous+1;j<i;j++) stops[j].at=stops[previous].at+(stops[i].at-stops[previous].at)*(j-previous)/(i-previous);
            previous=i;
        }
        const period=stops[stops.length-1].at-stops[0].at;
        if(match[1] && period<1/256) return false;
        const start=match[1]?Math.floor(-stops[0].at/period):0;
        const end=match[1]?Math.ceil((1-stops[0].at)/period):0;
        try {
            for(let i=start;i<=end;i++) for(const stop of stops) {
                const at=stop.at+(match[1]?i*period:0);
                gradient.addColorStop(Math.max(0,Math.min(1,at)),stop.color);
            }
        } catch {return false;}
        ctx.fillStyle=gradient; ctx.fillRect(b.left,b.top,b.width,b.height);
        return true;
    }
    function fillMaterial(ctx,item) {
        const b=item.rect;
        ctx.fillStyle=item.color; ctx.fillRect(b.left,b.top,b.width,b.height);
        if(item.image==='none') return true;
        for(const layer of splitPaint(item.image).reverse()) if(!paintGradient(ctx,layer,b)) return false;
        return true;
    }
    function paintField(ctx,field) {
        const s=field.style;
        if(!field.text || field.width<=0) return;
        ctx.save();
        ctx.beginPath(); ctx.rect(field.x,field.y,field.w,field.h); ctx.clip();
        ctx.font=[s.fontStyle,s.fontWeight,s.fontSize,s.fontFamily].join(' ');
        ctx.fillStyle=s.color;ctx.direction=s.direction;ctx.textBaseline='middle';
        const lh=parseFloat(s.lineHeight)||parseFloat(s.fontSize)*1.25;
        let y=field.y+field.top+lh/2;
        const x=field.x+field.left;
        ctx.textAlign='left';
        if('letterSpacing' in ctx) ctx.letterSpacing=s.letterSpacing==='normal'?'0px':s.letterSpacing;
        const multiline=s.whiteSpace!=='pre';
        for(const line of field.text.split(/\r?\n/)) {
            let current='';
            for(const word of line.match(/[\u3400-\u9fff]|[^\u3400-\u9fff\s]+|\s+/gu)||[]) {
                if(multiline && current && ctx.measureText(current+word).width>field.width) {
                    ctx.fillText(current,x,y); y+=lh; current='';
                    if(y-lh>field.y+field.h) break;
                }
                current+=word;
            }
            ctx.fillText(current,x,y); y+=lh;
            if(y-lh>field.y+field.h) break;
        }
        ctx.restore();
    }
    function softBase(base,blur,scale) {
        if(!base.soft.has(blur)) base.soft.set(blur,blurredPixels(base,blur,scale));
        return base.soft.get(blur);
    }
    function softCanvas(soft) {
        if(!soft) return null;
        if(!soft.canvas) {
            const tmp=makeBuffer(soft.width,soft.height);
            if(!tmp) return null;
            const data=tmp.ctx.createImageData(soft.width,soft.height);
            data.data.set(soft.pixels); tmp.ctx.putImageData(data,0,0); soft.canvas=tmp.canvas;
        }
        return soft.canvas;
    }
    function sourceFor(base,blur,scale,donors,shade,sample) {
        if(!donors.length && !shade && !sample.length) return softBase(base,blur,scale);
        const work=makeBuffer(base.canvas.width,base.canvas.height);
        if(!work) return null;
        const ctx=work.ctx; ctx.drawImage(base.canvas,0,0);
        ctx.setTransform(scale,0,0,scale,0,0);
        const paintDonor=d=>{
            const b=d.item.rect;
            const back=softCanvas(softBase(base,d.blur,scale));
            if(!back) return false;
            ctx.save();
            try {
                ctx.beginPath(); ctx.roundRect(b.left,b.top,b.width,b.height,d.radii); ctx.clip();
                ctx.save(); ctx.setTransform(1,0,0,1,0,0); ctx.drawImage(back,0,0); ctx.restore();
                if(!fillMaterial(ctx,d.item)) return false;
                ctx.drawImage(d.snapshot.bitmap,b.left,b.top,b.width,b.height);
                return true;
            } finally {ctx.restore();}
        };
        for(const d of donors) if(!d.inside && !paintDonor(d)) return null;
        if(shade) {ctx.fillStyle=shade;ctx.fillRect(0,0,work.canvas.width/scale,work.canvas.height/scale);}
        for(const d of donors) if(d.inside && !paintDonor(d)) return null;
        for(const item of sample) {
            if(!item) continue;
            const b=item.rect;
            ctx.save();
            try {
                if(item.transform && item.transform!=='none') {
                    const m=new DOMMatrix(item.transform), x=b.left+b.width/2, y=b.top+b.height/2;
                    ctx.translate(x,y);ctx.transform(m.a,m.b,m.c,m.d,m.e,m.f);ctx.translate(-x,-y);
                }
                ctx.beginPath();
                if(item.radius.includes('%')) ctx.ellipse(b.left+b.width/2,b.top+b.height/2,b.width/2,b.height/2,0,0,Math.PI*2);
                else ctx.roundRect(b.left,b.top,b.width,b.height,parseFloat(item.radius)||0);
                ctx.clip(); if(!fillMaterial(ctx,item)) return null;
            } finally {ctx.restore();}
        }
        return blurredPixels(work,blur,scale);
    }
    function currentDonors(host,geometry,others,dialog) {
        const donors=[];
        for(const donor of others) {
            if(donor.el===host || !intersects(donor.rect,geometry) || !behind(donor,host,geometry)) continue;
            const item=captureBox(donor.el), snapshot=item && panelSnapshot(donor,host);
            if(!snapshot || snapshot.live.some(r=>intersects(geometry,box(donor.rect.left+r.left,donor.rect.top+r.top,r.width,r.height)))) return null;
            const n=parseFloat(donor.s.getPropertyValue('--SmartThemeBlurStrength'));
            donors.push({item,snapshot,blur:Number.isFinite(n)?Math.max(0,Math.min(30,n)):10,
                inside:dialog && donor.el.closest('dialog[open]')===dialog,
                radii:getRadii(donor.s,item.rect.width,item.rect.height)});
        }
        return donors;
    }
    function hideEdge(layer) {
        if(layer.edge && !layer.edge.hidden) layer.edge.hidden=true;
        layer.key='';
    }
    function fillAlpha(color) {
        color=color?.trim();
        if(!color || color==='transparent') return 0;
        if(alphaCache.has(color)) return alphaCache.get(color);
        colorBuffer??=makeBuffer(1,1);
        if(!colorBuffer) return 0;
        const ctx=colorBuffer.ctx;
        ctx.clearRect(0,0,1,1); ctx.fillStyle='transparent'; ctx.fillStyle=color;
        ctx.fillRect(0,0,1,1);
        const alpha=ctx.getImageData(0,0,1,1).data[3]/255;
        if(alphaCache.size>=24) alphaCache.clear();
        alphaCache.set(color,alpha);
        return alpha;
    }
    function paintSurface(entry,scene,others) {
        const {el:host,rect,s}=entry;
        let layer=surfaces.get(host);
        if(layer?.edge && layer.edge.parentNode!==host) {drop(host,layer);layer=null;}
        if(!layer) layer=nativeBackdrop?createLayer(host):createLocal(host);
        const w=nativeBackdrop?host.offsetWidth:host.clientWidth, h=nativeBackdrop?host.offsetHeight:host.clientHeight;
        if(w<2 || h<2) {hideEdge(layer);return;}
        const radii=getRadii(s,w,h);
        if(nativeBackdrop) {setGeometry(layer,w,h,radii);return;}
        if(!layer.ctx || entry.moving || scene.transition) {hideEdge(layer);return;}
        const n=parseFloat(s.getPropertyValue('--SmartThemeBlurStrength'));
        const blur=Number.isFinite(n)?Math.max(0,Math.min(30,n)):10;
        const sx=rect.width/(host.offsetWidth||w),sy=rect.height/(host.offsetHeight||h);
        const surface=box(rect.left+host.clientLeft*sx,rect.top+host.clientTop*sy,w*sx,h*sy);
        const pad=3*blur+TRAVEL+2;
        const g={surface,left:surface.left-pad*sx,top:surface.top-pad*sy,right:surface.right+pad*sx,bottom:surface.bottom+pad*sy};
        const chat=scene.chat;
        if(scene.unavailableChat && intersects(g,scene.unavailableChat)) {hideEdge(layer);return;}
        if(chat?.live.some(r=>{
            const current=box(r.left,r.top+chat.anchor-chat.source.scrollTop,r.width,r.height);
            return intersects(g,current) && intersects(chat.view,current);
        })) {hideEdge(layer);return;}
        const scale=Math.min(1.25,devicePixelRatio||1,3.6/Math.max(blur,1),1024/innerWidth,1600/innerHeight);
        const base=sceneBuffer(scene,scale);
        if(!base) {hideEdge(layer);return;}
        const dialog=host.closest('dialog[open]'), donors=currentDonors(host,g,others,dialog);
        if(!donors) {hideEdge(layer);return;}
        const shade=isModal(dialog)?getComputedStyle(dialog,'::backdrop').backgroundColor:'';
        const sample=host.matches('.clr-material-tile')?previewScene(host):[];
        const resolution=Math.max(.65,Math.min(1.25,scale*1.6));
        const shape=[w,h,...radii,resolution].join('/');
        const key=JSON.stringify([base.key,shape,surface.left,surface.top,sx,sy,strength,blur,shade,
            s.backgroundColor,s.getPropertyValue('--SmartThemeBlurTintColor'),
            ...donors.map(d=>[d.snapshot.serial,d.item.rect.left,d.item.rect.top,d.item.color,d.item.image,d.blur]),
            ...sample.map(a=>[a.rect.left,a.rect.top,a.rect.width,a.rect.height,a.image,a.color,a.transform])]);
        const maxX=Math.max(0,host.scrollWidth-w),maxY=Math.max(0,host.scrollHeight-h);
        const left=s.direction==='rtl'?Math.max(-maxX,Math.min(0,host.scrollLeft)):Math.max(0,Math.min(maxX,host.scrollLeft));
        fit(layer.edge,left,Math.max(0,Math.min(maxY,host.scrollTop)),w,h);
        if(layer.key===key && !layer.edge.hidden) return;
        if(layer.shape!==shape) {
            layer.stencil=rimStencil(layer.ctx,w,h,radii,resolution);
            layer.edge.width=layer.stencil.image.width; layer.edge.height=layer.stencil.image.height;
            layer.shape=shape;
        }
        const src=sourceFor(base,blur,scale,donors,shade,sample);
        if(!src) {hideEdge(layer);return;}
        // Tint and inset lighting are owned by the original host. Its fill
        // attenuates the correction just as it attenuates the native backdrop.
        const transmission=1-Math.max(fillAlpha(s.backgroundColor),fillAlpha(s.getPropertyValue('--SmartThemeBlurTintColor')));
        renderRim(layer.stencil,src,{left:surface.left,top:surface.top,sx,sy},strength,transmission);
        layer.ctx.putImageData(layer.stencil.image,0,0);
        layer.key=key;
        if(layer.edge.hidden) layer.edge.hidden=false;
    }

    function schedule() {
        if(running && !document.hidden && !frame) frame=requestAnimationFrame(paint);
    }
    function paint() {
        frame=0;
        if(!running || document.hidden) return;
        if(dirtyList) { candidates=[...document.querySelectorAll(glassSelector)]; dirtyList=false; }
        const visible=[],view=viewport();
        for(const el of candidates) {
            if(!el.isConnected || !el.getClientRects().length) continue;
            const rect=el.getBoundingClientRect();
            if(rect.width<6 || rect.height<6 || !intersects(rect,view)) continue;
            const s=getComputedStyle(el);
            if(s.visibility!=='visible' || Number(s.opacity)===0) continue;
            visible.push({el,rect,s,moving:!nativeBackdrop && hasMotion(el)});
        }
        const active=new Set(visible.map(e=>e.el));
        for(const [host,layer] of surfaces) if(!active.has(host)) drop(host,layer);
        let scene;
        if(!nativeBackdrop && visible.length) {
            scene={transition:visible.some(v=>v.moving && v.el.closest('dialog[open]'))};
            if(!scene.transition && visible.some(v=>!v.moving)) {
                const body=getComputedStyle(document.body), root=getComputedStyle(document.documentElement);
                const transparent=c=>!c || c==='transparent' || c==='rgba(0, 0, 0, 0)';
                scene.clear=!transparent(body.backgroundColor)?body.backgroundColor:
                    !transparent(root.backgroundColor)?root.backgroundColor:body.getPropertyValue('--clg-mode').trim()==='light'?'#fff':'#101114';
                scene.buffers=new Map();
                scene.walls=wallpaperScene();
                scene.chat=chatSnapshot();
                if(!scene.chat) {
                    const b=document.getElementById('chat')?.getBoundingClientRect();
                    if(b?.width && b.height) scene.unavailableChat=b;
                }
            }
        }
        for(const entry of visible) paintSurface(entry,scene,visible);
        if(visible.some(entry=>entry.moving)) schedule();
        if(!nativeBackdrop && document.querySelector('.clg-wallpaper-crossfade')?.getAnimations?.().some(a=>a.playState==='running')) schedule();
    }
    function invalidate() {revision++; strip=null; schedule();}
    function onScroll(event) {
        if(!strip || event.target!==strip.source) {
            const msg=event.target?.closest?.('#chat > .mes') || event.target?.closest?.('#chat > .welcomePanel');
            if(msg && !owned(event.target)) {textCache.delete(msg); strip=null;}
            panelRevision++;
        }
        schedule();
    }
    function onField(event) {
        if(!nativeBackdrop && !owned(event.target) && event.target?.closest?.(glassSelector)) {
            panelRevision++; schedule();
        }
    }
    function onAsset(event) {
        if(!owned(event.target) && event.target?.matches?.('img')) {
            if(event.target.closest('#chat')) invalidate(); else onField(event);
        }
    }
    function onMutations(records) {
        let dirty=false, panelsChanged=false;
        for(const rec of records) {
            if(owned(rec.target)) continue;
            if(rec.type==='childList' && [...rec.addedNodes,...rec.removedNodes].every(n=>n.nodeType===1 && n.hasAttribute('data-clg-optical-paint'))) continue;
            const el=rec.target.nodeType===1?rec.target:rec.target.parentElement;
            if(!el) continue;
            const msg=el.closest('#chat > .mes') || el.closest('#chat > .welcomePanel');
            if(rec.type==='childList' && (msg || el.id==='chat') &&
                [...rec.addedNodes,...rec.removedNodes].some(n=>n.nodeType===1 && (n.matches(glassSelector) || n.querySelector(glassSelector)))) dirtyList=true;
            if(msg && rec.type==='attributes' && (surfaces.has(el) || el.matches(glassSelector))) dirtyList=true;
            if(msg) {textCache.delete(msg); strip=null; dirty=true; continue;}
            if(el.id==='chat') {strip=null; dirty=true; continue;}
            if(rec.type==='childList' || rec.attributeName==='open' || rec.attributeName==='class') dirtyList=true;
            dirty=true; panelsChanged=true;
        }
        if(panelsChanged) panelRevision++;
        if(dirty) schedule();
    }
    function stop() {
        running=false;
        changes?.disconnect(); resize?.disconnect(); changes=resize=null;
        cancelAnimationFrame(frame); frame=0;
        document.removeEventListener('scroll',onScroll,true);
        document.removeEventListener('load',onAsset,true);
        document.removeEventListener('input',onField,true);
        document.removeEventListener('change',onField,true);
        document.removeEventListener('visibilitychange',schedule);
        document.fonts?.removeEventListener('loadingdone',invalidate);
        for(const [host,layer] of surfaces) drop(host,layer);
        defs?.remove(); defs=null;
        for(const item of imageCache.values()) item.img.onload=item.img.onerror=null;
        imageCache.clear(); wallCache.clear(); baseCache.clear(); alphaCache.clear();
        colorBuffer=chatPlane=strip=null; candidates=[]; maps.clear(); textCache.clear(); panelCache.clear(); dirtyList=true;
    }
    function update(value) {
        strength=Math.max(0,Math.min(1,Number(value)||0));
        if(!strength) {if(running) stop(); return;}
        if(!running) {
            running=true; dirtyList=true; revision++;
            changes=new MutationObserver(onMutations);
            changes.observe(document.body,{subtree:true,childList:true,characterData:!nativeBackdrop,
                attributes:true,attributeFilter:['class','style','open','hidden','src']});
            if(window.ResizeObserver) resize=new ResizeObserver(schedule);
            document.addEventListener('scroll',onScroll,{capture:true,passive:true});
            document.addEventListener('visibilitychange',schedule);
            document.addEventListener('load',onAsset,true);
            if(!nativeBackdrop) {
                document.addEventListener('input',onField,{capture:true,passive:true});
                document.addEventListener('change',onField,{capture:true,passive:true});
            }
            document.fonts?.addEventListener('loadingdone',invalidate);
        }
        schedule();
    }
    return {update,stop,invalidate};
}

/* MODULE: platform-controller.js */
const createPlatformController = (() => {
/*
 * Clear Liquid Glass 1.2 — reversible browser geometry integration.
 * Native menu display and click handlers remain owned by SillyTavern / Popper.
 * CSS consumes our anchor coordinates; no native element is moved or replaced.
 */

const ROOT_PROPERTIES = [
    '--clg-composer-overlap',
    '--clg-viewport-height', '--clg-viewport-width', '--clg-viewport-top', '--clg-viewport-left',
    '--clg-keyboard-inset', '--clg-bottom-safe',
    '--clg-safe-top', '--clg-safe-right', '--clg-safe-bottom', '--clg-safe-left',
    ...['options', 'extensions'].flatMap(name => ['left', 'anchor-y', 'max-height', 'width']
        .map(property => `--clg-menu-${name}-${property}`)),
];

const MENU_DEFINITIONS = [
    { name: 'options', menu: 'options', button: 'options_button' },
    { name: 'extensions', menu: 'extensionsMenu', button: 'extensionsMenuButton' },
];

const CHROME_COLORS = { light: '#252832', dark: '#252832' };
const validNumber = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const clamp = (value, min, max) => Math.min(Math.max(value, min), Math.max(min, max));
const pixels = value => `${Math.round(Math.max(0, value) * 100) / 100}px`;

/**
 * The visual viewport is used at normal page scale only. Pinch zoom must not
 * repeatedly resize the app beneath the user's fingers. The keyboard inset is
 * informative; the usable height is the measured viewport, not screen.height.
 */
function viewportGeometry() {
    const root = document.documentElement;
    const layoutHeight = Math.max(validNumber(window.innerHeight), validNumber(root.clientHeight), 1);
    const layoutWidth = Math.max(validNumber(root.clientWidth), validNumber(window.innerWidth), 1);
    const viewport = window.visualViewport;
    const normalScale = viewport && Math.abs(validNumber(viewport.scale, 1) - 1) < 0.02;
    const height = normalScale ? validNumber(viewport.height, layoutHeight) : layoutHeight;
    const width = normalScale ? validNumber(viewport.width, layoutWidth) : layoutWidth;
    const top = normalScale ? Math.max(0, validNumber(viewport.offsetTop)) : 0;
    const left = normalScale ? Math.max(0, validNumber(viewport.offsetLeft)) : 0;
    const inset = normalScale ? Math.max(0, layoutHeight - height - top) : 0;
    return { height, width, top, left, inset };
}

function isEditable(element) {
    if (!(element instanceof Element)) return false;
    if (element.isContentEditable) return true;
    if (element.matches('textarea:not([readonly]):not([disabled])')) return true;
    return element.matches('input:not([readonly]):not([disabled])')
        && !['button', 'checkbox', 'color', 'file', 'hidden', 'radio', 'range', 'reset', 'submit'].includes(element.type);
}

function createPlatformController() {
    let active = false;
    let mode = 'light';
    let frame = 0;
    let probe;
    let observer;
    let resizeObserver;
    let nativeMeta;
    let createdMeta = false;
    let originalMetaContent = null;
    let originalMetaMedia = null;
    let lastMetaContent = null;
    let menuPaintObserver;
    const observedPanels = new Set();
    function trackMenuPanels() {
        if (!menuPaintObserver) return;
        const panels = new Set([document.querySelector('#options .options-content'),
            document.getElementById('extensionsMenu')].filter(Boolean));
        for (const panel of observedPanels) {
            if (panels.has(panel)) continue;
            menuPaintObserver.unobserve(panel);
            panel.removeAttribute('data-clg-menu-content-ready');
            observedPanels.delete(panel);
        }
        for (const panel of panels) {
            if (observedPanels.has(panel)) continue;
            observedPanels.add(panel);
            menuPaintObserver.observe(panel);
        }
    }
    let knownComposer = null;
    let knownToolbar = null;
    let knownFormShell = null;
    let rimStrength = 0;
    const glassRenderer = createCLGGlassRenderer();
    let standaloneQuery;
    let lastUnfocusedHeight = 0;
    let lastWidth = 0;
    const menus = new Map();
    const rootValuesBefore = new Map();
    const lastRootValues = new Map();
    const bodyClassesBefore = new Map();

    let pendingMenu = null;

    function releaseMenu() {
        if (!pendingMenu) return;
        setClass('clg-wait-' + pendingMenu.name, false);
        pendingMenu = null;
    }

    function onMenuPress(event) {
        if (!(event.target instanceof Element)) return;
        const definition = MENU_DEFINITIONS.find(item => event.target.closest('#' + item.button));
        if (!definition) {
            releaseMenu();
            return;
        }
        const viewport = viewportGeometry();
        if (!knownComposer?.contains(document.activeElement) || !isEditable(document.activeElement)
            || Math.max(viewport.inset, lastUnfocusedHeight - viewport.height) <= 80) return;
        releaseMenu();
        const now = performance.now();
        pendingMenu = {
            name: definition.name,
            fullHeight: Math.max(lastUnfocusedHeight, viewport.height + viewport.top + viewport.inset),
            deadline: now + 700,
            previous: null,
            stableSince: now,
        };
        setClass('clg-wait-' + definition.name, true);
        schedule();
    }

    function updateMenuReveal(viewport, anchorY, maxHeight) {
        if (!pendingMenu) return;
        const now = performance.now();
        const geometry = [viewport.height, viewport.top, anchorY, maxHeight];
        if (!pendingMenu.previous || geometry.some((v, i) => Math.abs(v - pendingMenu.previous[i]) > 0.5)) {
            pendingMenu.previous = geometry;
            pendingMenu.stableSince = now;
        }
        const recovered = viewport.height >= pendingMenu.fullHeight - 4;
        if ((recovered && now - pendingMenu.stableSince >= 32) || now >= pendingMenu.deadline) {
            releaseMenu();
        } else {
            schedule();
        }
    }

    function setProperty(name, value) {
        const style = document.documentElement.style;
        if (style.getPropertyValue(name) !== value) style.setProperty(name, value);
        lastRootValues.set(name, value);
    }

    function setClass(name, enabled) {
        if (!bodyClassesBefore.has(name)) bodyClassesBefore.set(name, document.body.classList.contains(name));
        document.body.classList.toggle(name, enabled);
    }

    function writeViewport(viewport) {
        setProperty('--clg-viewport-height', pixels(viewport.height));
        setProperty('--clg-viewport-width', pixels(viewport.width));
        setProperty('--clg-viewport-top', pixels(viewport.top));
        setProperty('--clg-viewport-left', pixels(viewport.left));
    }

    function onVisualViewportChange() {
        // Update the chat bounds in this event, before the deferred layout pass.
        if (!active) return;
        writeViewport(viewportGeometry());
        schedule();
    }

    function schedule() {
        if (!active || frame) return;
        frame = window.requestAnimationFrame(() => {
            frame = 0;
            if (active) measure();
        });
    }

    function observeNativeElements() {
        const composer = document.getElementById('send_form');
        const shell = document.getElementById('form_sheld');
        if (knownFormShell !== shell) {
            if (knownFormShell) resizeObserver?.unobserve(knownFormShell);
            knownFormShell = shell;
            if (shell) resizeObserver?.observe(shell, { box: 'border-box' });
        }
        const toolbar = document.getElementById('clg-toolbar');
        if (knownComposer !== composer) {
            if (knownComposer) resizeObserver?.unobserve(knownComposer);
            knownComposer = composer;
            if (composer) resizeObserver?.observe(composer);
        }
        if (knownToolbar !== toolbar) {
            if (knownToolbar) resizeObserver?.unobserve(knownToolbar);
            knownToolbar = toolbar;
            if (toolbar) resizeObserver?.observe(toolbar);
        }
        for (const definition of MENU_DEFINITIONS) {
            const menu = document.getElementById(definition.menu);
            const previous = menus.get(definition.name);
            if (previous === menu) continue;
            if (previous) resizeObserver?.unobserve(previous);
            menus.set(definition.name, menu);
            if (menu) {
                resizeObserver?.observe(menu);
                // Popper writes style; jQuery changes display. Observe those
                // changes without replacing either native handler.
                observer?.observe(menu, { attributes: true, attributeFilter: ['style', 'class', 'hidden'], childList: true, subtree: true });
            }
        }
    }

    function measure() {
        if (!active || !probe?.isConnected) return;
        observeNativeElements();
        trackMenuPanels();
        const viewport = viewportGeometry();
        const safeStyle = getComputedStyle(probe);
        const safe = {
            top: parseFloat(safeStyle.paddingTop) || 0,
            right: parseFloat(safeStyle.paddingRight) || 0,
            bottom: parseFloat(safeStyle.paddingBottom) || 0,
            left: parseFloat(safeStyle.paddingLeft) || 0,
        };
        const editing = isEditable(document.activeElement);
        // A width change usually means rotation; do not treat the old portrait
        // height as a keyboard measurement after rotating into landscape.
        if (Math.abs(lastWidth - viewport.width) > 40) lastUnfocusedHeight = 0;
        lastWidth = viewport.width;
        if (!editing) lastUnfocusedHeight = viewport.height;
        const heightReduction = Math.max(0, lastUnfocusedHeight - viewport.height);
        const keyboardOpen = editing && Math.max(viewport.inset, heightReduction) > 80;

        writeViewport(viewport);
        // Only the actual layout-to-visual viewport gap belongs in a fixed
        // dialog's bottom offset. heightReduction detects a keyboard even when
        // the browser resizes both viewports, but adding it there would move
        // that dialog upward a second time.
        setProperty('--clg-keyboard-inset', pixels(keyboardOpen ? viewport.inset : 0));
        for (const side of ['top', 'right', 'bottom', 'left']) setProperty(`--clg-safe-${side}`, pixels(safe[side]));
        setProperty('--clg-bottom-safe', pixels(keyboardOpen ? 0 : safe.bottom));
        setClass('clg-keyboard-open', keyboardOpen);
        setClass('clg-standalone', window.navigator.standalone === true || Boolean(standaloneQuery?.matches));

        // Layout-affecting variables above are deliberately written before
        // measuring. getBoundingClientRect now reflects the resized composer.
        // The shell includes accessory rows and the bottom safe-area padding.
        setProperty('--clg-composer-overlap', pixels(knownFormShell?.offsetHeight || 0));
        const composerRect = knownComposer?.getBoundingClientRect();
        const toolbarRect = knownToolbar?.getBoundingClientRect();
        const viewportBottom = viewport.top + viewport.height;
        const topLimit = Math.max(viewport.top + safe.top + 8, toolbarRect?.bottom + 8 || 0);
        const anchorY = clamp((composerRect?.top ?? viewportBottom - safe.bottom - 54) - 8,
            viewport.top + 8, viewportBottom - 8);
        const maxHeight = Math.max(0, anchorY - topLimit);
        setClass('clg-menu-no-room', maxHeight < 32);
        const minLeft = viewport.left + safe.left + 10;
        const rightEdge = viewport.left + viewport.width - safe.right - 10;
        const width = Math.max(0, Math.min(230, rightEdge - minLeft));

        for (const definition of MENU_DEFINITIONS) {
            const button = document.getElementById(definition.button);
            const rect = button?.getBoundingClientRect();
            const left = clamp(rect?.left ?? composerRect?.left ?? minLeft, minLeft, rightEdge - width);
            const prefix = `--clg-menu-${definition.name}`;
            setProperty(`${prefix}-left`, pixels(left));
            setProperty(`${prefix}-anchor-y`, pixels(anchorY));
            setProperty(`${prefix}-max-height`, pixels(maxHeight));
            setProperty(`${prefix}-width`, pixels(width));
        }
        glassRenderer.update(rimStrength);
        updateMenuReveal(viewport, anchorY, maxHeight);
    }

    function syncChromeColor() {
        if (!active || !nativeMeta?.isConnected) return;
        const color = CHROME_COLORS[mode];
        // theme-color is a browser hint, not a way to make an iOS system status
        // bar transparent. Use an opaque valid color rather than the native
        // translucent blur tint; installed web-app chrome remains OS-controlled.
        if (nativeMeta.getAttribute('content') !== color) nativeMeta.setAttribute('content', color);
        if (nativeMeta.hasAttribute('media')) nativeMeta.removeAttribute('media');
        lastMetaContent = color;
    }

    function updateMode(nextMode) {
        mode = nextMode === 'dark' ? 'dark' : 'light';
        syncChromeColor();
        schedule();
    }

    function start(nextMode = 'light') {
        if (active) { updateMode(nextMode); return; }
        active = true;
        mode = nextMode === 'dark' ? 'dark' : 'light';
        const rootStyle = document.documentElement.style;
        for (const property of ROOT_PROPERTIES) {
            rootValuesBefore.set(property, { value: rootStyle.getPropertyValue(property), priority: rootStyle.getPropertyPriority(property) });
        }
        setClass('clg-platform-active', true);

        probe = document.createElement('div');
        probe.id = 'clg-safe-area-probe';
        probe.setAttribute('aria-hidden', 'true');
        probe.style.cssText = 'position:fixed;inset:0 auto auto 0;width:0;height:0;visibility:hidden;pointer-events:none;box-sizing:content-box;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px);';
        document.body.append(probe);

        nativeMeta = document.head.querySelector('meta[name="theme-color"]');
        createdMeta = !nativeMeta;
        if (!nativeMeta) {
            nativeMeta = document.createElement('meta');
            nativeMeta.name = 'theme-color';
            document.head.append(nativeMeta);
        }
        originalMetaContent = nativeMeta.getAttribute('content');
        originalMetaMedia = nativeMeta.getAttribute('media');
        syncChromeColor();

        observer = new MutationObserver(records => {
            // New native menus may be inserted after APP_READY. The child-list
            // observer is shallow on body; menu observers stay tightly scoped.
            if (records.some(r => !r.target.closest?.('[data-clg-optical-paint]'))) schedule();
        });
        observer.observe(document.body, { childList: true });
        if (window.ResizeObserver) resizeObserver = new ResizeObserver(schedule);
        if (window.ResizeObserver) {
            menuPaintObserver = new ResizeObserver(entries => {
                for (const entry of entries) {
                    if (observedPanels.has(entry.target))
                        entry.target.toggleAttribute('data-clg-menu-content-ready', entry.contentRect.height >= 18);
                }
            });
            setClass('clg-measure-menu-content', true);
        }
        standaloneQuery = window.matchMedia?.('(display-mode: standalone)');
        standaloneQuery?.addEventListener?.('change', schedule);
        window.addEventListener('resize', schedule, { passive: true });
        window.addEventListener('orientationchange', schedule, { passive: true });
        window.visualViewport?.addEventListener('resize', onVisualViewportChange, { passive: true });
        window.visualViewport?.addEventListener('scroll', onVisualViewportChange, { passive: true });
        document.addEventListener('pointerdown', onMenuPress, true);
        document.addEventListener('focusin', schedule);
        document.addEventListener('focusout', schedule);
        document.addEventListener('click', schedule, true);
        document.addEventListener('visibilitychange', schedule);
        measure();
    }

    function stop() {
        if (!active) return;
        active = false;
        if (frame) window.cancelAnimationFrame(frame);
        frame = 0;
        observer?.disconnect();
        resizeObserver?.disconnect();
        menuPaintObserver?.disconnect();
        menuPaintObserver = null;
        for (const panel of observedPanels) panel.removeAttribute('data-clg-menu-content-ready');
        observedPanels.clear();
        observer = resizeObserver = null;
        standaloneQuery?.removeEventListener?.('change', schedule);
        window.removeEventListener('resize', schedule);
        window.removeEventListener('orientationchange', schedule);
        window.visualViewport?.removeEventListener('resize', onVisualViewportChange);
        window.visualViewport?.removeEventListener('scroll', onVisualViewportChange);
        document.removeEventListener('pointerdown', onMenuPress, true);
        releaseMenu();
        document.removeEventListener('focusin', schedule);
        document.removeEventListener('focusout', schedule);
        document.removeEventListener('click', schedule, true);
        document.removeEventListener('visibilitychange', schedule);
        probe?.remove();
        probe = null;
        glassRenderer.stop();
        knownComposer = knownToolbar = knownFormShell = null;
        menus.clear();
        for (const [name, wasPresent] of bodyClassesBefore) document.body.classList.toggle(name, wasPresent);
        bodyClassesBefore.clear();

        const rootStyle = document.documentElement.style;
        for (const [property, previous] of rootValuesBefore) {
            // Leave a value alone if another feature replaced ours meanwhile.
            if (rootStyle.getPropertyValue(property) !== lastRootValues.get(property)) continue;
            if (previous.value) rootStyle.setProperty(property, previous.value, previous.priority);
            else rootStyle.removeProperty(property);
        }
        rootValuesBefore.clear();
        lastRootValues.clear();

        if (nativeMeta?.isConnected && nativeMeta.getAttribute('content') === lastMetaContent) {
            if (createdMeta) nativeMeta.remove();
            else {
                if (originalMetaContent === null) nativeMeta.removeAttribute('content');
                else nativeMeta.setAttribute('content', originalMetaContent);
                if (originalMetaMedia === null) nativeMeta.removeAttribute('media');
                else nativeMeta.setAttribute('media', originalMetaMedia);
            }
        }
        nativeMeta = null;
        lastMetaContent = null;
        lastUnfocusedHeight = lastWidth = 0;
    }

    return Object.freeze({ start, updateMode, stop, refresh: schedule, setRimStrength(value) { rimStrength = value; glassRenderer.invalidate(); schedule(); } });
}

    return createPlatformController;
})();



/* MODULE: theme-icons.js */
/* Inline monochrome drawings: no remote requests, emoji fonts, or image assets. */
const CLGThemeIcons = (() => {
    const paths = {
        "sun": '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
        "moon": '<path d="M20.3 14.4A8.6 8.6 0 0 1 9.6 3.7a8.6 8.6 0 1 0 10.7 10.7Z"/>',
        "sparkle": '<path d="m12 2.7 2.7 6.6 6.6 2.7-6.6 2.7-2.7 6.6-2.7-6.6L2.7 12l6.6-2.7L12 2.7Z"/>',
        "sparkles": '<path d="m9 3 1.8 5.2L16 10l-5.2 1.8L9 17l-1.8-5.2L2 10l5.2-1.8Z M18 12l1.2 3.8L23 17l-3.8 1.2L18 22l-1.2-3.8L13 17l3.8-1.2Z M19 2v5m-2.5-2.5h5"/>',
        "orbit": '<g transform="rotate(-27 12 12)"><circle cx="12" cy="12" r="6.5"/><path d="M6.1 9.3C3.8 9.8 2 10.7 2 12c0 4 20 4 20 0 0-1.3-1.8-2.2-4.1-2.7"/></g>',
        "cloud": '<path d="M5.5 18a4.5 4.5 0 0 1-.6-9 6.8 6.8 0 0 1 13-1.3A5.2 5.2 0 0 1 18.5 18Z"/>',
        "snowflake": '<path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9 4l3 3 3-3m-6 16 3-3 3 3M4.3 10.5l4.2-1.1-1.1-4.2m12.3 8.3-4.2 1.1 1.1 4.2M4.3 13.5l4.2 1.1-1.1 4.2m12.3-8.3-4.2-1.1 1.1-4.2"/>',
        "droplet": '<path d="M11.45 3.55Q12 2.73 12.55 3.55C15 7.2 19.4 11.3 19.4 14.7a7.4 7.4 0 0 1-14.8 0c0-3.4 4.4-7.5 6.85-11.15Z"/>',
        "zap": '<path d="m13 2-9 12h7l-1 8 10-12h-8Z"/>',
        "flame": '<path d="M12 2c1 5 6 6 7 11a7 7 0 0 1-14 1c0-3 2-5 4-7 0 3 1 4 2 4 2-3 1-6 1-9Z"/><path d="M12 13c-4 4-3 8 0 8s4-4 0-8Z"/>',
        "leaf": '<path d="M20 3C9 2 3 7 5 15s16 6 15-12ZM3 21 16 8"/>',
        "flower": '<path d="M8.6 7.2C6 3.1 12.1.4 14 4.7c.4.8.4 1.6.2 2.5 4.2-2.1 7.4 3.8 3.3 6l-1 .3c3.2 3.3-1 7.8-4.2 4.6l-.3-.4c-2.6 3.9-7.9.4-5.4-3.4l.6-.7C2.5 13 3.2 6.9 7.7 7.1l.9.1Z"/><circle cx="11.7" cy="11.6" r="1.5"/>',
        "cat": '<path d="M3.5 11.5 3 3.8q0-1 1-.5l5.3 3.3q2.7-.7 5.4 0L20 3.3q1-.5 1 .5l-.5 7.7c3 6.8-2.4 9.5-8.5 9.5s-11.5-2.7-8.5-9.5Z"/><path d="m5.8 7 .3 2m12.1-2-.3 2M2 14l4 1m-3.4 2.6 3.5-.7M22 14l-4 1m3.4 2.6-3.5-.7"/><g fill="currentColor" stroke="none"><ellipse cx="8" cy="12.3" rx="1.15" ry="1.45"/><ellipse cx="16" cy="12.3" rx="1.15" ry="1.45"/><path d="M10.4 14.9q1.6-.7 3.2 0Q13 16.4 12 16.6q-1-.2-1.6-1.7Z"/></g><path d="M12 16.5q-.9 2-2.4 1m2.4-1q.9 2 2.4 1"/>',
        "dog": '<path d="M6.1 7.7C7.2 5 9.9 4.5 12 4.6c3.3 0 5.3 1.1 6.1 3.1m-13 5.1C4 17 7 19.9 10.3 20m3.4 0c3.3-.1 6.3-3 5.2-7.2"/><path d="M7.2 6.1C4.8 3.7 1.2 7.4 1.7 12.3c.3 2.6 2.4 3.3 4 1.2C7.6 11 8.2 7.4 7.2 6.1Zm9.6 0c2.4-2.4 6 1.3 5.5 6.2-.3 2.6-2.4 3.3-4 1.2-1.9-2.5-2.5-6.1-1.5-7.4Z"/><g fill="currentColor" stroke="none"><circle cx="8.9" cy="12.2" r="1.35"/><circle cx="15.1" cy="12.2" r="1.35"/><path d="M10.4 14.8q1.6-.9 3.2 0-.2 1.5-1.6 1.8-1.4-.3-1.6-1.8Z"/></g><path d="M9.3 17q1.3 1.2 2.7-.5 1.4 1.7 2.7.5m-4 .7v1.2c0 2.5 3.2 2.5 3.2-.1v-1"/>',
        "wolf": '<g stroke-width="1.35"><path d="M8.2 18.4 3 17.4l2.6-1.7L1.8 13.5l3.3-.9.2-9.7 4.8 5.4q1.9-.3 3.8 0l4.8-5.4.2 9.7 3.3.9-3.8 2.2 2.6 1.7-5.2 1"/><path d="M7.4 12.3h3.3m-1.1 0v1.4M16.6 12.3h-3.3m1.1 0v1.4M8.6 15.2q-.8 3.6.1 4.8c1.3 1.7 5.3 1.7 6.6 0q.9-1.2.1-4.8"/></g><ellipse cx="12" cy="18.6" rx="2" ry="1.3" fill="currentColor" stroke="none"/>',
        "rabbit": '<path d="M8 12C4 1 9 0 11 11h2c2-11 7-10 3 1 6 5 2 9-4 9s-10-4-4-9Z"/><path d="M9 16h.1m5.8 0h.1m-3.5 2h1"/>',
        "bird": '<path d="M16 7a3 3 0 0 1 5-1l2 2-3 1v3c0 5-4 8-9 8H3l5-5-5-2c5 0 7-3 10-4Z"/><path d="M10 16c3 0 5-2 6-4"/><circle cx="18" cy="7" r=".7" fill="currentColor"/>',
        "squirrel": '<g stroke-width="1.55"><path d="M10.2 19.6C5 20.5 1.5 16.7 1.7 11.2c.1-3.9 2.3-7.4 5.6-7.5 2.8-.1 4.4 2.1 3.5 4.2-.7 1.5-2.4 1.8-3.5.8.3 2.7 2.8 3.4 4 5"/><path d="M16.7 20.6H11c-2.5-.4-3.2-2.6-2.3-4.8.7-1.9 2.2-3.4 4-4.7l.5-4.8 2.6 1.9q2.8-.3 4.4 2.7l-2 1.5-2.5.1m-2.3 2.7 2.4 1.1 1.6-.8m-5.6 1.3c2.1-.4 3.6.9 3 2.7l2 .6Z"/><path d="m17.7 14.8 3.9.7q.1 2.8-2.5 3.4-1.8-1.2-1.4-4.1Z"/></g><circle cx="16.8" cy="10.3" r=".72" fill="currentColor" stroke="none"/>',
        "butterfly": '<g transform="translate(1.8 1.8) scale(.85)"><path d="M12 13C10.5 7 4.4 2.6 2.5 4.5c-2 2 2.4 8.3 7.2 9.4C4.1 13.4 3 18.4 6.2 20c3 1.5 5-1.8 5.8-6.3.8 4.5 2.8 7.8 5.8 6.3 3.2-1.6 2.1-6.6-3.5-6.1 4.8-1.1 9.2-7.4 7.2-9.4C19.6 2.6 13.5 7 12 13Z"/><path d="M12 13v4"/></g>',
        "ghost": '<path d="M4 21V10a8 8 0 0 1 16 0v11l-4-3-4 3-4-3Z"/><path d="M9 11h.1m5.9 0h.1" stroke-width="2.8"/>',
        "paw-print": '<ellipse cx="5" cy="10" rx="1.8" ry="2.4"/><ellipse cx="9.5" cy="6.5" rx="1.8" ry="2.5"/><ellipse cx="14.5" cy="6.5" rx="1.8" ry="2.5"/><ellipse cx="19" cy="10" rx="1.8" ry="2.4"/><path d="M12 12c-2 0-3 2-5 4-3 4 0 5 3 4 1-.5 3-.5 4 0 3 1 6 0 3-4-2-2-3-4-5-4Z"/>',
        "paw-pair": '<g fill="currentColor" stroke="none"><g transform="translate(7 15) rotate(-19)"><ellipse cx="0" cy="1.7" rx="2.35" ry="1.95"/><circle cx="-2.9" cy="-.8" r="1"/><circle cx="-1.2" cy="-3" r="1.05"/><circle cx="1.2" cy="-3" r="1.05"/><circle cx="2.9" cy="-.8" r="1"/></g><g transform="translate(16.7 8.7) rotate(13)"><ellipse cx="0" cy="1.7" rx="2.35" ry="1.95"/><circle cx="-2.9" cy="-.8" r="1"/><circle cx="-1.2" cy="-3" r="1.05"/><circle cx="1.2" cy="-3" r="1.05"/><circle cx="2.9" cy="-.8" r="1"/></g></g>',
        "apple": '<path d="M12 7C5 2 1 9 5 17c2 5 5 4 7 3 2 1 5 2 7-3 4-8 0-15-7-10Zm0 0c0-3 2-5 5-5"/>',
        "citrus": '<g transform="rotate(-15 12 12)"><path d="M2.5 8.5h19a9.5 9.5 0 0 1-19 0Z"/><path d="M5.5 10.8a7 7 0 0 0 13 0M11 9l-3.4 5M13 9l3.4 5" stroke-width="1.35"/></g>',
        "pizza": '<path d="M12 2 2 20q10 5 20 0Z M4.5 16.5q7.5 3.5 15 0"/><circle cx="12" cy="10" r="1.4"/><circle cx="9" cy="15" r="1.2"/><circle cx="16" cy="15" r="1.2"/>',
        "cake-slice": '<path d="M3 11.4 15.7 5q3.3 1.1 5.3 4.4v8.8l-18 2Zm0 0 18-2M3 16l18-2"/><circle cx="14.3" cy="5.5" r="2.1" fill="currentColor" stroke="none"/>',
        "lollipop": '<circle cx="10" cy="9" r="7"/><path d="m15 14 7 7M6 6c5-5 10 4 4 6-4 1-4-5-1-4"/>',
        "candy": '<g transform="rotate(-22 12 12)"><rect x="7" y="7.6" width="10" height="8.8" rx="3.8"/><path d="M7 11 2.2 8.4l.8 3.6-.8 3.6L7 13m10-2 4.8-2.6-.8 3.6.8 3.6L17 13"/></g>',
        "send": '<path d="m22 2-7 20-4-9-9-4 20-7ZM22 2 11 13"/>',
        "compass": '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5Z"/>',
        "headphones": '<path d="M3 13v-2a9 9 0 0 1 18 0v2M3 13h3v7H5a2 2 0 0 1-2-2Zm18 0h-3v7h1a2 2 0 0 0 2-2Z"/>',
        "palette": '<path d="M12 3a9 9 0 1 0 0 18c2 0 3-1 2-3s1-3 3-2c6 1 6-13-5-13Z"/><circle cx="7" cy="9" r="1"/><circle cx="12" cy="7" r="1"/><circle cx="17" cy="10" r="1"/><circle cx="7" cy="14" r="1"/>',
        "camera": '<path d="M3 7h4l2-3h6l2 3h4v13H3Z"/><circle cx="12" cy="13" r="4"/>',
        "aperture": '<circle cx="12" cy="12" r="9.5"/><g stroke-width="1.45"><path transform="rotate(0 12 12)" d="M2.96 9.1h10.71"/><path transform="rotate(60 12 12)" d="M2.96 9.1h10.71"/><path transform="rotate(120 12 12)" d="M2.96 9.1h10.71"/><path transform="rotate(180 12 12)" d="M2.96 9.1h10.71"/><path transform="rotate(240 12 12)" d="M2.96 9.1h10.71"/><path transform="rotate(300 12 12)" d="M2.96 9.1h10.71"/></g>',
        "infinity": '<path d="M12 12C8 6 3 5 3 12s5 6 9 0 9-6 9 0-5 6-9 0Z"/>',
        "star": '<path d="m12 2 3.1 6.4 7 .9-5.1 5 1.2 7L12 18l-6.2 3.3 1.2-7-5.1-5 7-.9Z"/>',
        "diamond": '<path d="m12 2 9 10-9 10L3 12Z"/>',
        "club": '<path d="M12 3a4 4 0 0 1 3 6.6 4 4 0 1 1-2 6.4l2 5H9l2-5a4 4 0 1 1-2-6.4A4 4 0 0 1 12 3Z"/>',
        "heart": '<path d="M20.4 4.9a5.1 5.1 0 0 0-7.2 0L12 6.1l-1.2-1.2a5.1 5.1 0 0 0-7.2 7.2L12 20.5l8.4-8.4a5.1 5.1 0 0 0 0-7.2Z"/>',
        "spade": '<path d="M12 2C9 6 3 9 3 14a4 4 0 0 0 8 1l-2 6h6l-2-6a4 4 0 0 0 8-1c0-5-6-8-9-12Z"/>',
    };
    const labels = {"sun": "太阳", "moon": "月牙", "sparkle": "星芒", "sparkles": "星簇", "orbit": "星环", "cloud": "云朵", "snowflake": "雪花", "droplet": "水滴", "zap": "闪电", "flame": "火焰", "leaf": "叶子", "flower": "花朵", "cat": "猫咪", "dog": "狗头", "wolf": "狼头", "rabbit": "兔子", "bird": "飞鸟", "squirrel": "松鼠", "butterfly": "蝴蝶", "ghost": "幽灵", "paw-print": "爪印", "paw-pair": "双爪印", "apple": "苹果", "citrus": "柑橘", "pizza": "披萨", "cake-slice": "切片蛋糕", "lollipop": "棒棒糖", "candy": "糖果", "send": "纸飞机", "compass": "指南针", "headphones": "耳机", "palette": "调色盘", "camera": "相机", "aperture": "光圈", "infinity": "无限", "star": "五角星", "diamond": "菱形", "club": "梅花", "heart": "爱心", "spade": "黑桃"};
    return Object.freeze({keys:Object.keys(paths),labels:Object.freeze(labels),svg(id){
        return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(paths[id]||paths.moon)+'</svg>';
    }});
})();


/* MODULE: navigation-icons.js */
const CLG_NAV_PATHS = {
    grid: '<rect x="3" y="3" width="6" height="6" rx="1.5"/><rect x="15" y="3" width="6" height="6" rx="1.5"/><rect x="3" y="15" width="6" height="6" rx="1.5"/><rect x="15" y="15" width="6" height="6" rx="1.5"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
    moon: '<path d="M20.5 14A9 9 0 0 1 10 3.5 9 9 0 1 0 20.5 14Z"/>',
    refresh: '<path d="M20 5v5h-5M20 10a8 8 0 1 0 0 5"/>',
    sliders: '<path d="M3 6h18M3 12h18M3 18h18"/><circle cx="8" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="9" cy="18" r="2"/>',
    plug: '<path d="M8 3v6m8-6v6M6 9h12v3a6 6 0 0 1-12 0V9Zm6 9v3"/>',
    type: '<path d="M3 6h12M9 6v14m-4 0h8m2-10h7m-3.5 0v10m-2.5 0h5"/>',
    book: '<path d="M12 5v16M3 4c4-1 6 0 9 2 3-2 5-3 9-2v15c-4-1-6 0-9 2-3-2-5-3-9-2V4Z"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="m9 3 6 0 1 3 3 1 2 5-2 5-3 1-1 3H9l-1-3-3-1-2-5 2-5 3-1Z"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="8" cy="8" r="1.5"/><path d="m3 18 6-6 4 4 3-6 5 8"/>',
    puzzle: '<path d="M3 3h7v3a2 2 0 1 0 4 0V3h7v7h-3a2 2 0 1 0 0 4h3v7h-7v-3a2 2 0 1 0-4 0v3H3Z"/>',
    person: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="2.5"/><path d="M5 17c0-5 8-5 8 0m3-7h2m-2 4h2"/>',
    people: '<circle cx="9" cy="7" r="3"/><path d="M2 20v-2a7 7 0 0 1 14 0v2m1-16a3 3 0 0 1 0 6m2 4a5 5 0 0 1 3 6"/>',
    close: '<path d="m6 6 12 12M6 18 18 6"/>',
    back: '<path d="m14 5-7 7 7 7"/>',
};


/* MODULE: font-controller.js */
/* No bundled system fonts. Custom font bytes live only in this browser's IndexedDB.
 * Remote presets are requested only when chosen; no chat text is sent. */
const CLGFonts = (() => {
    const choices = Object.freeze({
        zh: [['system','跟随系统'],['pingfang','苹方（苹果）'],['serif-sc','思源宋体'],['wenkai','霞鹜文楷']],
        en: [['system','跟随系统'],['sf','San Francisco（苹果）'],['lora','Lora'],['georgia','Georgia']],
    });
    const ranges = {
        zh:'U+2E80-2FFF,U+3000-303F,U+3100-312F,U+31A0-31BF,U+31C0-31EF,U+3400-4DBF,U+4E00-9FFF,U+F900-FAFF,U+FE10-FE1F,U+FE30-FE4F,U+FF00-FFEF,U+20000-323AF',
        en:'U+0000-024F,U+1D00-1DBF,U+1E00-1EFF,U+2000-206F,U+20A0-20CF,U+2100-214F,U+2C60-2C7F,U+A720-A7FF,U+AB30-AB6F',
    };
    const sources = {
        'serif-sc':'https://fonts.googleapis.com/css2?family=Noto+Serif+SC:wght@200..900&display=swap',
        wenkai:['light','regular','bold'].map(weight=>'https://cdn.jsdelivr.net/npm/lxgw-wenkai-webfont@1.7.0/lxgwwenkai-'+weight+'.css'),
        lora:'https://fonts.googleapis.com/css2?family=Lora:ital,wght@0,400..700;1,400..700&display=swap',
    };
    const alias = (lang,id) => 'CLG23_' + lang + '_' + id.replace(/[^a-z0-9]/gi,'_');
    const normalize = (lang,id) => choices[lang]?.some(([k])=>k===id) || (typeof id==='string' && /^local:[a-f0-9]{32}$/.test(id)) ? id : 'system';
    const normalizePair = raw=>({zh:normalize('zh',raw?.zh),en:normalize('en',raw?.en)});
    const base = '-apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", "Microsoft YaHei", sans-serif';
    function family(raw){
        const {zh,en}=normalizePair(raw);
        if(zh==='system'&&en==='system')return 'initial';
        const list=[];
        if(zh!=='system')list.push('"'+alias('zh',zh)+'"');
        if(en==='sf')list.push('system-ui');
        else if(en!=='system')list.push('"'+alias('en',en)+'"');
        // Language aliases have disjoint unicode ranges. The ordinary system
        // stack is only the final fallback, not an earlier all-script face.
        if(en==='georgia')list.push('Georgia');
        list.push(base);
        return list.join(', ');
    }
    const dbName='clear-liquid-glass-fonts-v1';
    let dbPromise=null;
    function database(){
        if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{
            if(!globalThis.indexedDB){reject(new Error('当前浏览器不支持本地字体存储。'));return;}
            const r=indexedDB.open(dbName,1);
            r.onupgradeneeded=()=>{
                if(!r.result.objectStoreNames.contains('fonts'))r.result.createObjectStore('fonts',{keyPath:'id'});
                if(!r.result.objectStoreNames.contains('catalog'))r.result.createObjectStore('catalog',{keyPath:'id'});
            };
            r.onsuccess=()=>{r.result.onversionchange=()=>{r.result.close();dbPromise=null;};resolve(r.result);};
            r.onerror=()=>reject(r.error||new Error('无法打开字体库。'));
            r.onblocked=()=>reject(new Error('字体库正被其他页面占用。'));
        }).catch(e=>{dbPromise=null;throw e;});
        return dbPromise;
    }
    async function request(mode,action,store='fonts'){
        const db=await database();
        return new Promise((resolve,reject)=>{
            const tx=db.transaction(store,mode);let result;
            const r=action(tx.objectStore(store));
            r.onsuccess=()=>{result=r.result;};
            tx.oncomplete=()=>resolve(result);
            tx.onerror=tx.onabort=()=>reject(tx.error||r.error||new Error('字体库操作失败。'));
        });
    }
    let catalog=[];
    async function list(){
        const rows=await request('readonly',s=>s.getAll(),'catalog');
        catalog=rows.map(({id,name})=>({id,name}));
        return catalog.slice();
    }
    function weightRange(bytes){
        try{
            const d=new DataView(bytes),n=d.getUint16(4);
            if(![0x00010000,0x4f54544f].includes(d.getUint32(0)))return '400';
            for(let i=0;i<n;i++){
                const p=12+16*i;if(d.getUint32(p)!==0x66766172)continue;
                const offset=d.getUint32(p+8),a=offset+d.getUint16(offset+4),count=d.getUint16(offset+8),size=d.getUint16(offset+10);
                for(let j=0;j<count;j++){
                    const b=a+j*size;if(d.getUint32(b)!==0x77676874)continue;
                    const min=Math.max(1,d.getInt32(b+4)/65536),max=Math.min(1000,d.getInt32(b+12)/65536);
                    if(Number.isFinite(min)&&Number.isFinite(max)&&min<max)return min+' '+max;
                }
            }
        }catch{}
        return '400';
    }
    async function importFile(file){
        if(!file || !/\.(ttf|otf|woff2)$/i.test(file.name))throw new Error('请选择 .ttf、.otf 或 .woff2 字体文件。');
        if(file.size>32*1024*1024)throw new Error('单个字体文件不能超过 32 MB。');
        if(typeof FontFace!=='function')throw new Error('当前浏览器不支持导入字体。');
        const bytes=await file.arrayBuffer();
        const sig=new DataView(bytes);
        if(bytes.byteLength<12||![0x00010000,0x4f54544f,0x774f4632].includes(sig.getUint32(0)))throw new Error('文件不是受支持的字体格式。');
        // FontFace.load validates real font data before persisting any bytes.
        await new FontFace('CLG23_Validate',bytes).load();
        const records=await request('readonly',s=>s.getAll(),'catalog');
        const input=new Uint8Array(bytes);
        for(const candidate of records.filter(r=>r.size===bytes.byteLength)){
            const row=await request('readonly',s=>s.get(candidate.id));
            if(row?.bytes?.byteLength===bytes.byteLength&&new Uint8Array(row.bytes).every((v,i)=>v===input[i])){
                if(!catalog.some(x=>x.id===row.id))catalog.push({id:row.id,name:row.name});return {id:row.id,name:row.name};
            }
        }
        const id='local:'+Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
        const record={id,name:file.name.slice(0,180),bytes};
        const db=await database();
        await new Promise((resolve,reject)=>{
            const tx=db.transaction(['fonts','catalog'],'readwrite');
            tx.objectStore('fonts').put(record);
            tx.objectStore('catalog').put({id,name:record.name,size:bytes.byteLength});
            tx.oncomplete=()=>resolve();tx.onabort=tx.onerror=()=>reject(tx.error||new Error('无法保存字体文件，可能是存储空间不足。'));
        });
        catalog.push({id,name:record.name});
        return {id,name:record.name};
    }
    function items(lang,current){
        const all=[...choices[lang],...catalog.map(({id,name})=>[id,name])];
        if(current?.startsWith('local:')&&!all.some(([id])=>id===current))all.push([current,'自定义字体（本机未找到）']);
        return [...all,['import','从文件导入…']];
    }
    function intervals(value){
        return String(value).split(',').map(s=>s.trim().match(/^U\+([0-9a-f?]{1,6})(?:-([0-9a-f]{1,6}))?$/i)).filter(Boolean).map(([,a,b])=>[parseInt(a.replace(/\?/g,'0'),16),parseInt(b||a.replace(/\?/g,'F'),16)]);
    }
    function intersect(a,b){
        const result=[];
        for(const [lo,hi] of intervals(a))for(const [x,y] of intervals(b))if(Math.max(lo,x)<=Math.min(hi,y))result.push('U+'+Math.max(lo,x).toString(16)+'-'+Math.min(hi,y).toString(16));
        return result.join(',');
    }
    function remoteRules(css,url,lang,id){
        // Only allow font-face declarations, not remote arbitrary styles or imports.
        const rules=[];
        for(const m of String(css).replace(/\/\*[\s\S]*?\*\//g,'').matchAll(/@font-face\s*\{([^{}]*)\}/gi)){
            const field=key=>m[1].match(new RegExp('(?:^|;)\\s*'+key+'\\s*:\\s*([^;]+)','i'))?.[1]?.trim();
            const range=intersect(field('unicode-range')||'U+0-10FFFF',ranges[lang]);
            if(!range)continue;
            const src=[];
            for(const u of (field('src')||'').matchAll(/url\(\s*['"]?([^'"\s)]+)['"]?\s*\)/gi)){
                const resolved=new URL(u[1],url);
                if(resolved.protocol==='https:'&&['fonts.gstatic.com','cdn.jsdelivr.net'].includes(resolved.hostname))src.push('url('+JSON.stringify(resolved.href)+')');
            }
            if(!src.length)continue;
            const weight=field('font-weight')||'400',style=field('font-style')||'normal';
            if(!/^(normal|bold|[1-9]00(?:\s+[1-9]00)?)$/.test(weight)||! /^(normal|italic|oblique)$/.test(style))continue;
            rules.push('@font-face{font-family:'+JSON.stringify(alias(lang,id))+';src:'+src.join(',')+';font-weight:'+weight+';font-style:'+style+';font-display:swap;unicode-range:'+range+';}');
        }
        if(!rules.length)throw new Error('远程字体暂时无法载入。');
        return rules.join('\n');
    }
    const installed=new Map(),pending=new Map(),problems=new Map();
    let active=false,epoch=0,lastSignature='';
    let onStatus=()=>{};
    function localRules(lang,id){
        const f=alias(lang,id);
        const names=id==='pingfang'?[[200,'Ultralight'],[300,'Light'],[400,'Regular'],[500,'Medium'],[600,'Semibold']].map(([w,n])=>[w,'normal','PingFangSC-'+n]):[[400,'normal','Georgia'],[700,'normal','Georgia Bold'],[400,'italic','Georgia Italic'],[700,'italic','Georgia Bold Italic']];
        return names.map(([w,style,name])=>'@font-face{font-family:'+JSON.stringify(f)+';src:local('+JSON.stringify(name)+');font-weight:'+w+';font-style:'+style+';unicode-range:'+ranges[lang]+';}').join('\n');
    }
    async function ensure(lang,id){
        if(id==='system'||id==='sf')return;
        const key=lang+':'+id;
        if(installed.has(key)||pending.has(key))return pending.get(key);
        problems.delete(key);
        const generation=epoch;
        const job=(async()=>{
            try{
                let obj;
                if(id.startsWith('local:')){
                    const row=await request('readonly',s=>s.get(id));
                    if(!row)throw new Error('当前设备没有这款自定义字体，请重新导入。');
                    const face=new FontFace(alias(lang,id),row.bytes,{unicodeRange:ranges[lang],weight:weightRange(row.bytes)});
                    await face.load();
                    if(!active||generation!==epoch)return;
                    document.fonts.add(face);obj={face};
                }else{
                    let css;
                    if(sources[id]){
                        const urls=Array.isArray(sources[id])?sources[id]:[sources[id]];
                        css=(await Promise.all(urls.map(async url=>{
                            const res=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer'});
                            if(!res.ok)throw new Error('字体服务暂时不可用，已使用系统备用字体。');
                            return remoteRules(await res.text(),res.url||url,lang,id);
                        }))).join('\n');
                    }else css=localRules(lang,id);
                    if(!active||generation!==epoch)return;
                    const node=document.createElement('style');node.dataset.clgFont=key;node.textContent=css;document.head.append(node);obj={node};
                }
                installed.set(key,obj);problems.delete(key);
                if(document.fonts?.load){
                    try{const faces=await document.fonts.load('400 16px "'+alias(lang,id)+'"',lang==='zh'?'正文预览':'Good evening.');
                        if(!faces.length)throw new Error('字体没有对应字形。');
                    }catch{if(active&&generation===epoch)problems.set(key,'字体不可用，已使用系统备用字体。');}
                }
            }catch(e){if(active&&generation===epoch)problems.set(key,id.startsWith('local:')?'本机字体不可用，请重新导入；已使用备用字体。':'字体暂时无法载入，已使用备用字体。');}
            finally{if(generation===epoch){pending.delete(key);onStatus();}}
        })();
        pending.set(key,job);return job;
    }
    function apply(raw){
        active=true;const selected=normalizePair(raw);
        const signature=JSON.stringify(selected);
        if(signature===lastSignature)return;
        lastSignature=signature;
        for(const lang of ['zh','en'])void ensure(lang,selected[lang]);
    }
    function status(raw){
        const p=normalizePair(raw),out=[];
        for(const lang of ['zh','en']){const k=lang+':'+p[lang];if(pending.has(k))out.push((lang==='zh'?'中文':'英文')+'字体加载中…');else if(problems.has(k))out.push(problems.get(k));}
        return [...new Set(out)].join(' ');
    }
    function release(){
        active=false;epoch++;lastSignature='';
        for(const {node,face} of installed.values()){node?.remove();if(face)document.fonts.delete(face);}
        installed.clear();pending.clear();problems.clear();
    }
    return Object.freeze({choices,normalize,normalizePair,family,list,items,importFile,apply,status,release,remoteRules,intersect,setStatusHandler:fn=>{onStatus=fn;}});
})();

/* MODULE: profile-model.js */
/* Pure profile and draft model. No DOM, native controls, storage, or network writes. */
const CLGProfileModel = (() => {
    const MODES = ['light', 'dark'];
    const TYPE_KEYS = ['quote', 'em', 'strong', 'underline'];
    const THEME_ICON_KEYS = Object.freeze([...CLGThemeIcons.keys]);
    const WALLPAPER_FITTINGS = ['cover', 'contain', 'stretch', 'center'];
    const PALETTE_DEFAULT = {
        main:'#F5F5F7', strong:null, em:'#858D99', quote:'#C0C8D4', underline:'#C0C8D4',
        glass:'#252832', border:'#C0C8D4', reading:'#252832', name:'#F5F5F7',
        userName:'#F5F5F7', floor:'#858D99', icon:'#C0C8D4', veil:'#252832', surface:'#252832',
        opacity:.18, borderOpacity:.23, readingOpacity:0, surfaceOpacity:0,
        nameOpacity:1, userNameOpacity:1, floorOpacity:1, iconOpacity:1,
        veilOpacity:0, blur:9, mainOpacity:1, strongOpacity:1, emOpacity:1, quoteOpacity:1, underlineOpacity:1,
    };
    const SPECS = {
        bodySize:[16,12,28,.5,'px','--clg-body-size'],
        bodyWeight:[400,300,900,50,'','--clg-body-weight'],
        nameSize:[15,10,22,.5,'px','--clg-name-size'],
        nameWeight:[600,300,900,50,'','--clg-name-weight'],
        floorSize:[13,9,18,.5,'px','--clg-floor-size'],
        floorWeight:[400,300,900,50,'','--clg-floor-weight'],
        lineHeight:[1.5,1.2,2.5,.05,'','--clg-line-height'],
        messageGap:[20,0,60,1,'px','--clg-message-gap'],
        paragraphGap:[8,0,30,1,'px','--clg-paragraph-gap'],
        letterSpacing:[0,-.5,2,.1,'px','--clg-letter-spacing'],
        sidePadding:[12,8,40,1,'px','--clg-side-padding'],
        nameFloorGap:[10,2,24,1,'px','--clg-name-floor-gap'],
        contentWidth:[960,480,1440,20,'px','--clg-content-width'],
    };
    const ALPHAS = ['nameOpacity','userNameOpacity','floorOpacity','iconOpacity','opacity','borderOpacity','readingOpacity','surfaceOpacity','veilOpacity',
        'mainOpacity','strongOpacity','emOpacity','quoteOpacity','underlineOpacity'];
    const clone = value => JSON.parse(JSON.stringify(value));
    const finite = value => typeof value === 'number' && Number.isFinite(value);
    const bounded = (value, min, max) => Math.max(min, Math.min(max, value));
    function defaultTypography() {
        return {...Object.fromEntries(Object.entries(SPECS).map(([k,s])=>[k,s[0]])),textAlign:'left',textStart:'name'};
    }
    function normalizeShadow(raw = {}) {
        return {
            enabled:raw?.enabled === true,
            color:typeof raw?.color === 'string' && /^#[\da-f]{6}$/i.test(raw.color) ? raw.color.toUpperCase() : '#000000',
            strength:finite(raw?.strength) ? bounded(raw.strength,0,1) : .35,
            blur:finite(raw?.blur) ? bounded(raw.blur,0,12) : 2,
        };
    }
    function normalizeWallpaper(raw = {}) {
        const file=raw?.file;
        // Store only a native global-background filename, never a URL or path.
        // A literal percent sign is allowed: the controller encodes the filename
        // once when forming its same-origin asset URL.
        const valid=typeof file==='string' && file.length>0 && file.length<=255 &&
            file!=='.' && file!=='..' && !/[\/\\\u0000-\u001f\u007f]/.test(file);
        return {file:valid?file:null,fitting:WALLPAPER_FITTINGS.includes(raw?.fitting)?raw.fitting:'cover'};
    }
    function normalizeProfile(raw = {}, mode = 'light') {
        const palette = {...PALETTE_DEFAULT};
        for (const [key, value] of Object.entries(raw.palette || {})) {
            if (!(key in palette)) continue;
            if ((key === 'strong' || typeof PALETTE_DEFAULT[key] === 'string') && /^#[\da-f]{6}$/i.test(value)) palette[key] = value.toUpperCase();
            else if (key === 'blur' && finite(value)) palette.blur = bounded(value,0,30);
            else if (ALPHAS.includes(key) && finite(value)) palette[key] = bounded(value,0,key==='veilOpacity'?.8:['readingOpacity','surfaceOpacity'].includes(key)?.95:1);
        }
        if (!/^#[\da-f]{6}$/i.test(raw.palette?.userName || '')) palette.userName=palette.name;
        if (!palette.strong) palette.strongOpacity = palette.mainOpacity;
        const typography = defaultTypography();
        for (const [key, spec] of Object.entries(SPECS)) {
            const value = raw.typography?.[key];
            if (finite(value)) typography[key] = bounded(value,spec[1],spec[2]);
        }
        typography.textAlign = raw.typography?.textAlign === 'justify' ? 'justify' : 'left';
        typography.textStart = raw.typography?.textStart === 'edge' ? 'edge' : 'name';
        const types = {};
        for (const key of TYPE_KEYS) {
            const source = raw.types?.[key] || {};
            types[key] = {
                size: source.size === 'body' ? 'body' : finite(source.size) ? bounded(source.size,10,36) : null,
                weight: source.weight === 'body' ? 'body' : finite(source.weight) && source.weight>=300 && source.weight<=900 ? source.weight : null,
            };
        }
        return {
            id: mode === 'dark' ? 'clg_b' : 'clg_a',
            name: typeof raw.name === 'string' ? raw.name : (mode==='dark'?'配色 B':'配色 A'),
            themeIcon: THEME_ICON_KEYS.includes(raw.themeIcon) ? raw.themeIcon : (mode==='dark'?'sparkle':'moon'),
            palette, typography, types, fonts:CLGFonts.normalizePair(raw.fonts), floors:raw.floors !== false,
            optics:{
                enabled:raw.optics?.enabled !== false,
                refraction:finite(raw.optics?.refraction)?bounded(raw.optics.refraction,0,1):.55,
                soft:finite(raw.optics?.soft)?bounded(raw.optics.soft,0,1):.12,
                depth:finite(raw.optics?.depth)?bounded(raw.optics.depth,0,1):.18,
            },
            // New controls are opt-in. Importing 1.2.2 must not introduce a
            // text shadow or replace the user's existing native background.
            shadow:normalizeShadow(raw.shadow),
            wallpaper:normalizeWallpaper(raw.wallpaper),
        };
    }
    function normalizePair(raw) {
        return Object.fromEntries(MODES.map(mode=>[mode,normalizeProfile(raw?.[mode],mode)]));
    }
    function create({profiles,mode='light',onPreview=()=>{},onCommit=async()=>{}}) {
        let saved = normalizePair(profiles);
        let selected = MODES.includes(mode)?mode:'light';
        let draft = null;
        let entryMode = selected;
        let saving = false;
        let error = '';
        let status = '';
        const pair = () => draft || saved;
        const dirty = () => !!draft && JSON.stringify(draft)!==JSON.stringify(saved);
        const notify = () => onPreview(clone(pair()[selected]),selected);
        function state() {
            return {mode:selected,profiles:clone(pair()),dirty:dirty(),modeDirty:!!draft && selected!==entryMode,saving,error,status,editing:!!draft};
        }
        function assertEditable() {
            if (!draft || saving) return false;
            error=''; status='';
            return true;
        }
        function begin() {
            if (saving) return;
            if (!draft) { draft=clone(saved);entryMode=selected;error='';status=''; }
            return state();
        }
        function change(section,key,value) {
            if (!assertEditable() || !['palette','typography','optics','shadow','fonts'].includes(section)) return;
            if (!Object.hasOwn(draft[selected][section],key)) return;
            const candidate=clone(draft[selected]);
            candidate[section][key]=value;
            if (section === 'palette' && key === 'strongOpacity' && !candidate.palette.strong) {
                candidate.palette.strong = candidate.palette.main;
                draft[selected].palette.strong = candidate.palette.main;
            }
            const normalized=normalizeProfile(candidate,selected);
            draft[selected][section][key]=normalized[section][key];
            if (section === 'palette' && !normalized.palette.strong) draft[selected].palette.strongOpacity = normalized.palette.mainOpacity;
            notify();
        }
        function changeType(type,field,value) {
            if (!assertEditable() || !TYPE_KEYS.includes(type) || !['size','weight'].includes(field)) return;
            const candidate=clone(draft[selected]);
            candidate.types[type][field]=value;
            draft[selected].types[type][field]=normalizeProfile(candidate,selected).types[type][field];
            notify();
        }
        function adoptTypeDefaults(effectiveTypes,mode=selected) {
            if (saving || !MODES.includes(mode) || !effectiveTypes || typeof effectiveTypes!=='object') return false;
            // This is a compatibility import, not a user edit. Only measure a
            // pristine profile; another mode may still contain a real draft.
            if (draft && JSON.stringify(draft[mode])!==JSON.stringify(saved[mode])) return false;
            const candidate=clone(saved[mode]);
            let changed=false;
            for (const key of TYPE_KEYS) {
                for (const field of ['size','weight']) {
                    if (candidate.types[key][field]!==null) continue;
                    const value=effectiveTypes[key]?.[field];
                    if (value!=='body' && !finite(value)) continue;
                    const trial=clone(candidate);
                    trial.types[key][field]=value;
                    const normalized=normalizeProfile(trial,mode).types[key][field];
                    if (normalized===null) continue;
                    candidate.types[key][field]=normalized;
                    changed=true;
                }
            }
            if (!changed) return false;
            saved[mode].types=clone(candidate.types);
            if (draft) draft[mode].types=clone(candidate.types);
            // The caller can refresh its renderer once, after DOM measurement.
            // Avoid recursive preview -> measurement -> preview notification.
            return true;
        }
        function rename(name) {
            if (!assertEditable() || typeof name!=='string') return;
            draft[selected].name=name;
        }
        function setFloors(value) {
            if (!assertEditable()) return;
            draft[selected].floors=!!value;
            notify();
        }
        function setIcon(value) {
            if (!assertEditable() || !THEME_ICON_KEYS.includes(value)) return;
            draft[selected].themeIcon=value;
            notify();
        }
        function setWallpaper(value) {
            if (!assertEditable()) return;
            const prior=draft[selected].wallpaper;
            draft[selected].wallpaper=normalizeWallpaper(value==null?{file:null,fitting:prior.fitting}:{...prior,...value});
            notify();
        }
        function selectMode(mode) {
            if (!MODES.includes(mode)||saving) return;
            selected=mode;
            notify();
        }
        function cancel() {
            if (!draft || saving) return false;
            selected=entryMode;draft=null;error='';status='';
            notify();
            return true;
        }
        function reset(section) {
            if (!assertEditable()) return;
            const clean=normalizeProfile({},selected);
            if (section==='typography') {draft[selected].typography=clean.typography;draft[selected].floors=clean.floors;}
            else if(section==='types')draft[selected].types=clean.types;
            else if(section==='shadow')draft[selected].shadow=clean.shadow;
            else if(section==='material'){
                // Material reset excludes every text color and typography field.
                for(const key of ['glass','border','reading','veil','surface','opacity','borderOpacity','readingOpacity','surfaceOpacity','veilOpacity','blur'])
                    draft[selected].palette[key]=clean.palette[key];
                draft[selected].optics=clean.optics;
            } else return;
            notify();
        }
        async function save() {
            if (!draft || saving) return false;
            saving=true;error='';status='正在保存…';
            const candidate=normalizePair(draft);
            try {
                const result=await onCommit(clone(candidate),selected,clone(saved));
                saved=normalizePair(result?.profiles || candidate);
                draft=null;status=result?.status || '已保存';error='';
                try { notify(); } catch (renderError) {
                    status='已保存，但页面显示未能刷新。请重新加载酒馆。';
                    return {...(result && typeof result==='object'?result:{}),status,renderWarning:String(renderError)};
                }
                return result || true;
            } catch(e) {
                error=e?.message || '保存失败，修改仍保留在当前草稿中。';
                status='';
                return false;
            } finally {saving=false;}
        }
        function replaceSaved(profiles,mode=selected) {
            if (draft||saving) return false;
            saved=normalizePair(profiles);selected=MODES.includes(mode)?mode:selected;
            notify();
            return true;
        }
        return Object.freeze({state,begin,change,changeType,adoptTypeDefaults,rename,setFloors,setIcon,setWallpaper,selectMode,cancel,reset,save,replaceSaved,
            saved:()=>clone(saved), isEditing:()=>!!draft, setError:msg=>{error=String(msg||'');}});
    }
    return Object.freeze({MODES,TYPE_KEYS,THEME_ICON_KEYS,WALLPAPER_FITTINGS,PALETTE_DEFAULT,SPECS,normalizeProfile,normalizePair,normalizeShadow,normalizeWallpaper,defaultTypography,create,clone});
})();


/* MODULE: profile-codec.js */
/* Preserve original JSON and user CSS; own metadata lives in one replaceable CSS block. */
const CLGAppearanceCodec = (() => {
    const START='/* CLG122 MANAGED BEGIN */';
    const END='/* CLG122 MANAGED END */';
    const FIELDS=[
        ['main','main_text_color','--SmartThemeBodyColor','main-text-color-picker'],
        ['em','italics_text_color','--SmartThemeEmColor','italics-color-picker'],
        ['quote','quote_text_color','--SmartThemeQuoteColor','quote-color-picker'],
        ['underline','underline_text_color','--SmartThemeUnderlineColor','underline-color-picker'],
        ['glass','blur_tint_color','--SmartThemeBlurTintColor','blur-tint-color-picker'],
        ['border','border_color','--SmartThemeBorderColor','border-color-picker'],
        ['reading','chat_tint_color','--SmartThemeChatTintColor','chat-tint-color-picker'],
    ];
    const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
    function parseColor(value) {
        if(typeof value!=='string')return null;
        if(/^#[\da-f]{6}$/i.test(value))return {hex:value.toUpperCase(),alpha:1};
        if(/^#[\da-f]{8}$/i.test(value))return {hex:value.slice(0,7).toUpperCase(),alpha:parseInt(value.slice(7),16)/255};
        const m=value.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*(\d*\.?\d+(?:e[+-]?\d+)?))?\s*\)$/i);
        if(!m)return null;
        return {hex:'#'+m.slice(1,4).map(n=>Math.round(clamp(Number(n),0,255)).toString(16).padStart(2,'0')).join('').toUpperCase(),
            alpha:m[4]===undefined?1:clamp(Number(m[4]),0,1)};
    }
    function rgba(hex,alpha=1) {
        return 'rgba('+[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)).join(', ')+', '+alpha+')';
    }
    function alphaKey(key) {
        return key==='glass'?'opacity':key==='border'?'borderOpacity':key==='reading'?'readingOpacity':key+'Opacity';
    }
    function stripManaged(css='') {
        return String(css).replace(/\/\* CLG122 MANAGED BEGIN \*\/[\s\S]*?\/\* CLG122 MANAGED END \*\//g,'').trimEnd();
    }
    function readMetadata(theme) {
        const match=String(theme?.custom_css||'').match(/\/\* CLG122 PROFILE:([^\r\n]*?) \*\//);
        if(!match)return null;
        try{
            const data=JSON.parse(decodeURIComponent(match[1]));
            return data?.version===122 && ['clg_a','clg_b'].includes(data.profile?.id)?data.profile:null;
        }catch{return null;}
    }
    function cssValue(css,key) {
        const plain=String(css||'').replace(/\/\*[\s\S]*?\*\//g,'');
        const safe=key.replace(/[^a-zA-Z0-9_-]/g,'');
        const matches=[...plain.matchAll(new RegExp(safe+'\\s*:\\s*([^;}]+)','g'))];
        return matches.length?matches[matches.length-1][1].replace(/\s*!important\s*$/,'').trim():'';
    }
    function fromTheme(theme,mode,legacy={},liveNative=null,oldTypeControls=null) {
        const meta=readMetadata(theme);
        const stored=meta || legacy.refined?.profiles?.[mode];
        let raw;
        if(stored)raw=CLGProfileModel.clone(stored);
        else{
            raw={
                palette:{...(legacy.palettes?.[mode]||{})},
                typography:{...(legacy.typography||{})},
                floors:legacy.floors ?? theme.mesIDDisplay_enabled ?? true,
                types:oldTypeControls?.types || {},
                optics:{enabled:true,soft:.12,depth:.18},
            };
            for(const [oldKey,key] of [['fontSize','bodySize'],['lineHeight','lineHeight']]){
                if(raw.typography[key]===undefined && legacy[oldKey]!=null && Number.isFinite(Number(legacy[oldKey])))
                    raw.typography[key]=Number(legacy[oldKey]);
            }
            for(const [key,spec] of Object.entries(CLGProfileModel.SPECS)){
                if(raw.typography[key]!==undefined)continue;
                const value=parseFloat(cssValue(theme.custom_css,spec[5]));
                if(Number.isFinite(value))raw.typography[key]=value;
            }
            if(raw.typography.textAlign===undefined)raw.typography.textAlign=cssValue(theme.custom_css,'--clg-text-align')==='justify'?'justify':'left';
            if(raw.typography.textStart===undefined)raw.typography.textStart=/^1\s*\/\s*-1$/.test(cssValue(theme.custom_css,'--clg-message-content-column'))?'edge':'name';
            for(const key of ['name','floor','icon','veil']){
                if(raw.palette[key]!==undefined)continue;
                const color=parseColor(cssValue(theme.custom_css,'--clg-'+key+'-color'));
                if(color)raw.palette[key]=color.hex;
            }
            if(raw.palette.veilOpacity===undefined){
                const alpha=parseFloat(cssValue(theme.custom_css,'--clg-veil-opacity'));
                if(Number.isFinite(alpha))raw.palette.veilOpacity=alpha;
            }
            const surface=parseColor(cssValue(theme.custom_css,'--clg-surface-floor'));
            if(surface && raw.palette.surface===undefined)raw.palette.surface=surface.hex;
            if(surface && raw.palette.surfaceOpacity===undefined)raw.palette.surfaceOpacity=surface.alpha;
        }
        raw.palette = raw.palette || {};
        // Encoded themes own their native colors; old extension palettes may
        // contain edits never explicitly written to the theme JSON.
        for(const [key,nativeKey] of FIELDS){
            const live=liveNative?parseColor(liveNative[nativeKey]):null;
            const color=live||parseColor(theme[nativeKey]);
            if(color && (stored || live || raw.palette[key]===undefined)){
                raw.palette[key]=color.hex;
                raw.palette[alphaKey(key)]=color.alpha;
            }
        }
        if(Number.isFinite(liveNative?.blur_strength))raw.palette.blur=liveNative.blur_strength;
        else if(stored || raw.palette.blur===undefined)raw.palette.blur=theme.blur_strength ?? 9;
        if(typeof liveNative?.mesIDDisplay_enabled==='boolean')raw.floors=liveNative.mesIDDisplay_enabled;
        else if(stored && typeof theme.mesIDDisplay_enabled==='boolean')raw.floors=theme.mesIDDisplay_enabled;
        raw.name=theme.name;
        return CLGProfileModel.normalizeProfile(raw,mode);
    }
    function variables(profile,mode) {
        const p=profile.palette,t=profile.typography;
        const values={
            '--clg-profile-id':profile.id,'--clg-mode':mode,
            '--clg-text-align':t.textAlign,'--clg-message-content-column':t.textStart==='edge'?'1 / -1':'2',
            '--clg-veil-opacity':String(p.veilOpacity),'--clg-surface-floor':rgba(p.surface,p.surfaceOpacity),
            '--SmartThemeBlurStrength':p.blur+'px','--blurStrength':String(p.blur),
            '--clg-optic-rim':String(Math.min(1,p.borderOpacity*1.8)),
            '--clg-optic-soft':String(profile.optics.soft*Math.min(1,p.borderOpacity*1.8)),
            '--clg-optic-depth':String(profile.optics.depth),
            '--clg-text-shadow':shadowValue(profile),
            '--clg-user-name-color':rgba(p.userName,p.userNameOpacity),
            '--clg-button-icon-color':rgba(p.icon,p.iconOpacity),
            '--clg-font-stack':CLGFonts.family(profile.fonts),
        };
        for(const [key,spec] of Object.entries(CLGProfileModel.SPECS))values[spec[5]]=t[key]+spec[4];
        for(const key of ['name','floor'])values['--clg-'+key+'-color']=rgba(p[key],p[key+'Opacity']);
        for(const key of ['icon','veil'])values['--clg-'+key+'-color']=p[key];
        for(const [key,,variable]of FIELDS)values[variable]=rgba(p[key],p[alphaKey(key)]??1);
        return values;
    }
    function shadowValue(profile) {
        const shadow=CLGProfileModel.normalizeShadow(profile?.shadow);
        return shadow.enabled && shadow.strength>0 ?
            '0 1px '+shadow.blur+'px '+rgba(shadow.color,shadow.strength) : 'none';
    }
    function shadowCSS() {
        // Keep message readability separate from control/glass shadows. A
        // native global noShadows rule may still be enabled; only these reading
        // surfaces receive the explicit per-profile text-shadow override.
        const scope='body :is(#chat .mes_text, #clg-appearance-dialog .clr-preview-body, #clg-appearance-dialog .clg-preview-body)';
        const protectedArea=':is(pre,code,kbd,samp,svg,button,input,textarea,select,option,[role="button"],[contenteditable]:not([contenteditable="false"]),.menu_button,.mes_button,.fa,.fas,.far,.fab,.fal,.fad,.fat,[class*="fa-"],[data-fa-i2svg])';
        const excluded=':not(:where('+protectedArea+','+protectedArea+' *))';
        const reading=':where(p,q,em,i,strong,b,u,span,a,li,blockquote,h1,h2,h3,h4,h5,h6,dd,dt,figcaption,mark,small,sub,sup,s,del,ins,abbr,time,td,th)';
        const rule='{text-shadow:var(--clg-text-shadow,none)!important}';
        // text-shadow is inherited: an exclusion alone would still leak the
        // parent's shadow into code and controls, so reset those subtrees.
        return scope+rule+'\n'+scope+' '+reading+excluded+rule+'\n'+
            scope+' '+protectedArea+','+scope+' '+protectedArea+' *{text-shadow:none!important}';
    }
    function typeCSS(profile) {
        const selectors={quote:'q',em:'em, i',strong:'strong, b',underline:'u'};
        const exclude=':not(:where(pre,pre *,code,code *,svg,svg *,.fa,.fas,.far,.fab,.fal,.fad,.fat,[class*="fa-"],[data-fa-i2svg],[contenteditable="true"],[contenteditable="true"] *))';
        return Object.entries(profile.types).map(([key,item])=>{
            const rules=[];
            if (key === 'strong' && profile.palette.strong) rules.push('color:'+rgba(profile.palette.strong,profile.palette.strongOpacity)+'!important');
            if(item.size!==null)rules.push('font-size:'+(item.size==='body'?'var(--clg-body-size)':item.size+'px')+'!important');
            if(item.weight!==null)rules.push('font-weight:'+(item.weight==='body'?'var(--clg-body-weight)':item.weight)+'!important');
            return rules.length?'body :is(#chat .mes_text, #clg-appearance-dialog .clr-preview-body, #clg-appearance-dialog .clg-preview-body) :is('+selectors[key]+')'+exclude+'{'+rules.join(';')+'}':'';
        }).filter(Boolean).join('\n');
    }
    function profileCSS(profile,mode) {
        return ':root{'+Object.entries(variables(profile,mode)).map(([k,v])=>k+':'+v+';').join('')+'}\n'+typeCSS(profile)+'\n'+shadowCSS()+
            '\nbody #chat .mes[is_user="true"] .name_text{color:var(--clg-user-name-color,var(--clg-name-color))!important}'+
            (CLGFonts.family(profile.fonts)==='initial'?'':'\n:root{--mainFontFamily:var(--clg-font-stack)!important}');
    }
    function toTheme(original,profile,mode) {
        const result=CLGProfileModel.clone(original);
        result.name=profile.name;
        for(const [key,nativeKey]of FIELDS)result[nativeKey]=rgba(profile.palette[key],profile.palette[alphaKey(key)]??1);
        result.blur_strength=profile.palette.blur;
        result.mesIDDisplay_enabled=profile.floors;
        const metadata=encodeURIComponent(JSON.stringify({version:122,profile}));
        result.custom_css=stripManaged(result.custom_css)+'\n\n'+START+'\n/* CLG122 PROFILE:'+metadata+' */\n'+profileCSS(profile,mode)+'\n'+END;
        return result;
    }
    return Object.freeze({FIELDS,parseColor,rgba,alphaKey,stripManaged,readMetadata,cssValue,fromTheme,variables,typeCSS,shadowValue,shadowCSS,profileCSS,toTheme});
})();


/* MODULE: theme-adapter.js */
/*
 * CLG 1.2.2 native-theme bridge.
 * Verified against SillyTavern release themes/settings endpoints.
 * No writes occur until save() or persistSettings() is explicitly called.
 * The server has per-file atomic writes, not a cross-file transaction.
 */
function createThemeAdapter({ context, report = () => {}, fetchImpl = globalThis.fetch.bind(globalThis) }) {
    const MODES = ['light', 'dark'];
    const PROFILE_IDS = { light: 'clg_a', dark: 'clg_b' };
    let catalog = [];
    let busy = false;
    const copy = value => JSON.parse(JSON.stringify(value));
    const error = (message, code = 'CLG_THEME_ERROR') => Object.assign(new Error(message), { code });

    function stable(value) {
        if (Array.isArray(value)) return value.map(stable);
        if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])]));
        return value;
    }
    function equivalent(a, b) {
        return JSON.stringify(stable(a)) === JSON.stringify(stable(b));
    }
    function cssProperty(css, name) {
        const clean = String(css || '').replace(/\/\*[\s\S]*?\*\//g, '');
        const pattern = new RegExp('(?:^|[;{\\s])' + name + '\\s*:\\s*([^;}]+)', 'g');
        let match;
        let last = '';
        while ((match = pattern.exec(clean))) last = match[1].replace(/\s*!important\s*$/, '').trim().replace(/^(['"])(.*)\1$/, '$2');
        return last;
    }
    function readMarker(theme) {
        const css = theme?.custom_css;
        if (typeof css !== 'string') return null;
        const explicit = cssProperty(css, '--clg-profile-id');
        if (explicit === 'clg_a') return 'light';
        if (explicit === 'clg_b') return 'dark';
        if (cssProperty(css, '--clg-theme-id') !== 'clear-liquid-glass') return null;
        const legacy = cssProperty(css, '--clg-mode');
        return MODES.includes(legacy) ? legacy : null;
    }
    function isStable(theme, mode) {
        return cssProperty(theme?.custom_css, '--clg-profile-id') === PROFILE_IDS[mode];
    }
    function normalizeName(name) {
        if (typeof name !== 'string') throw error('主题名称必须是文字。', 'CLG_INVALID_NAME');
        const result = name.trim();
        if (!result || /^[. ]+$/.test(result)) throw error('请填写主题名称。', 'CLG_INVALID_NAME');
        if (/[<>:"/\\|?*\u0000-\u001f\u0080-\u009f]/.test(result) || /[. ]$/.test(result)) {
            throw error('主题名称不能含有 / \\ : * ? " < > | 或控制字符，也不能以句点结尾。', 'CLG_INVALID_NAME');
        }
        if (/^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\..*)?$/i.test(result)) {
            throw error('这个名称被操作系统保留，请换一个名称。', 'CLG_INVALID_NAME');
        }
        if (new TextEncoder().encode(result + '.json').length > 240) {
            throw error('主题名称过长，请缩短后再保存。', 'CLG_INVALID_NAME');
        }
        return result;
    }
    function fileKey(name) {
        // Conservative cross-platform collision check, including legacy unsafe names.
        return String(name).replace(/[<>:"/\\|?*\u0000-\u001f\u0080-\u009f]/g, '')
            .replace(/[. ]+$/g, '').normalize('NFC').toLocaleLowerCase('en-US');
    }
    function headers() {
        const fn = context()?.getRequestHeaders;
        if (typeof fn !== 'function') throw error('酒馆请求接口尚未就绪，请稍后重试。', 'CLG_CONTEXT_UNAVAILABLE');
        return fn();
    }
    async function request(path, body, { timeout = 15000, json = false } = {}) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), Math.max(1, timeout));
        try {
            const response = await fetchImpl(path, {
                method: 'POST', headers: headers(), body: JSON.stringify(body),
                cache: 'no-store', credentials: 'same-origin', signal: controller.signal,
            });
            if (!response.ok) throw Object.assign(error('酒馆返回 HTTP ' + response.status + '。', 'CLG_HTTP_ERROR'), { status: response.status });
            return json ? await response.json() : true;
        } catch (cause) {
            if (cause?.name === 'AbortError') throw error('酒馆请求超时；请检查连接后重试。', 'CLG_TIMEOUT');
            throw cause;
        } finally { clearTimeout(timer); }
    }
    async function readServer(options) {
        const response = await request('/api/settings/get', {}, { ...options, json: true });
        if (!Array.isArray(response.themes)) throw error('当前酒馆没有返回可识别的主题列表。', 'CLG_THEME_LIST_UNAVAILABLE');
        const themes = response.themes.filter(item => item && typeof item === 'object' && typeof item.name === 'string');
        let settings = response.settings;
        if (typeof settings === 'string') {
            try { settings = JSON.parse(settings); } catch { throw error('酒馆设置数据无法解析。', 'CLG_SETTINGS_INVALID'); }
        }
        return { themes, settings: settings && typeof settings === 'object' ? settings : {} };
    }
    async function refresh() {
        catalog = copy((await readServer()).themes);
        return list();
    }
    function list() { return copy(catalog); }
    function uniqueByName(themes, name) {
        const matches = themes.filter(theme => theme.name === name);
        if (matches.length > 1) throw error('发现多个同名主题“' + name + '”，请先在原生主题列表中整理重复项。', 'CLG_AMBIGUOUS_THEME');
        return matches[0] || null;
    }
    function resolve({ bindings = {}, activeName = context()?.powerUserSettings?.theme } = {}) {
        const found = { light: null, dark: null };
        const active = activeName ? uniqueByName(catalog, activeName) : null;
        const activeUsesDual = cssProperty(active?.custom_css, '--clg-dual-profile') === '1';
        const ambiguous = (mode, candidates) => error(
            '配色 ' + (mode === 'light' ? 'A' : 'B') + ' 存在多个候选主题：' +
            candidates.map(theme => '“' + theme.name + '”').join('、') +
            '。请在原生主题列表选择要使用的主题，或先移出重复副本，再重新打开外观设置。',
            'CLG_AMBIGUOUS_THEME',
        );
        for (const mode of MODES) {
            const candidates = catalog.filter(theme => readMarker(theme) === mode);
            const selected = candidates.filter(theme => theme.name === activeName);
            const binding = typeof bindings[mode] === 'string' ? bindings[mode] : bindings[mode]?.themeName || bindings[mode]?.name;
            const bound = candidates.filter(theme => theme.name === binding);
            const stableCandidates = candidates.filter(theme => isStable(theme, mode));
            const explicit = selected.length ? selected : bound.length ? bound : stableCandidates.length ? stableCandidates : [];
            if (explicit.length === 1) { found[mode] = copy(explicit[0]); continue; }
            if (explicit.length > 1) throw ambiguous(mode, explicit);
            // The active Dual generation excludes older Light/Dark imports.
            // Never choose a familiar filename over another current-generation copy.
            const compatible = activeUsesDual ? candidates.filter(theme => cssProperty(theme.custom_css, '--clg-dual-profile') === '1') : candidates;
            if (compatible.length > 1) throw ambiguous(mode, compatible);
            if (compatible.length === 1) found[mode] = copy(compatible[0]);
        }
        return found;
    }
    function resolveByName(name) {
        const theme = uniqueByName(catalog, name);
        const mode = readMarker(theme);
        return theme && mode ? { mode, theme: copy(theme) } : null;
    }
    function validateNames(themes, previous = {}, serverThemes = catalog) {
        const nextNames = MODES.map(mode => normalizeName(themes?.[mode]?.name));
        if (fileKey(nextNames[0]) === fileKey(nextNames[1])) {
            throw error('两个主题需要不同的名称；仅大小写或 Unicode 编码不同也会产生冲突。', 'CLG_NAME_COLLISION');
        }
        const owned = new Set(MODES.map(mode => previous?.[mode]?.name).filter(Boolean));
        for (const mode of MODES) {
            const next = themes[mode];
            const name = normalizeName(next.name);
            if (name !== next.name) throw error('请去掉主题名称前后的空格。', 'CLG_INVALID_NAME');
            if (readMarker(next) !== mode) throw error('主题内部标记与当前配色不一致，已停止保存。', 'CLG_PROFILE_ID_MISMATCH');
            for (const other of serverThemes) {
                if (!owned.has(other.name) && fileKey(other.name) === fileKey(name)) {
                    throw error('名称“' + name + '”已被其他主题使用，请换一个名称。', 'CLG_NAME_COLLISION');
                }
            }
        }
    }
    function syncOptions({ themes, removeNames = [], selectedName }) {
        const select = document.getElementById('themes');
        if (!select) return;
        const records = MODES.map(mode => themes?.[mode]).filter(Boolean);
        const keep = new Set(records.map(theme => theme.name));
        for (const option of Array.from(select.options)) {
            if (removeNames.includes(option.value) && !keep.has(option.value)) option.remove();
        }
        for (const theme of records) {
            const matches = Array.from(select.options).filter(option => option.value === theme.name);
            let option = matches.shift();
            matches.forEach(duplicate => duplicate.remove());
            if (!option) {
                option = document.createElement('option');
                option.value = theme.name;
                select.append(option);
            }
            option.textContent = theme.name;
            option.dataset.clgProfileId = PROFILE_IDS[readMarker(theme)];
        }
        if (typeof selectedName === 'string') select.value = selectedName;
        // Never trigger native change: it saves and consults a private stale registry.
    }
    async function persistSettings(verifyExpected, { timeout = 15000 } = {}) {
        if (typeof verifyExpected !== 'function') throw error('缺少保存校验函数。', 'CLG_VERIFY_REQUIRED');
        const ctx = context();
        if (typeof ctx?.saveSettingsDebounced !== 'function') throw error('酒馆保存接口尚未就绪。', 'CLG_CONTEXT_UNAVAILABLE');
        const source = ctx.eventSource;
        const event = (ctx.eventTypes || ctx.event_types)?.SETTINGS_UPDATED;
        let wake;
        let lastError;
        const handler = () => wake?.();
        if (source?.on && event) source.on(event, handler);
        const deadline = Date.now() + timeout;
        try {
            ctx.saveSettingsDebounced();
            while (Date.now() < deadline) {
                await new Promise(resolve => {
                    const timer = setTimeout(done, Math.min(900, Math.max(1, deadline - Date.now())));
                    function done() { clearTimeout(timer); wake = undefined; resolve(); }
                    wake = done;
                });
                if (Date.now() >= deadline) break;
                try {
                    const result = await readServer({ timeout: Math.min(8000, deadline - Date.now()) });
                    if (verifyExpected(result.settings) === true) return result.settings;
                } catch (cause) { lastError = cause; }
            }
            throw Object.assign(error('尚未确认设置已写入服务器。请保持页面打开并检查连接后重试。', 'CLG_SETTINGS_NOT_CONFIRMED'), { cause: lastError });
        } finally {
            if (source && event) {
                if (typeof source.removeListener === 'function') source.removeListener(event, handler);
                else if (typeof source.off === 'function') source.off(event, handler);
            }
            wake = undefined;
        }
    }
    async function rollbackThemes(before, attempted) {
        const failures = [];
        const touchedKeys = new Set(attempted.map(theme => fileKey(theme.name)));
        const oldTargets = before.filter(theme => touchedKeys.has(fileKey(theme.name)));
        for (const old of oldTargets) {
            try {
                const current = (await readServer()).themes;
                const exact = uniqueByName(current, old.name);
                if (exact && equivalent(exact, old)) continue;
                const aliases = current.filter(theme => fileKey(theme.name) === fileKey(old.name));
                if (aliases.some(theme => !attempted.some(next => equivalent(theme, next)) && !equivalent(theme, old))) {
                    throw error('主题在保存期间被其他操作改动，未覆盖“' + old.name + '”。');
                }
                await request('/api/themes/save', old);
            } catch (cause) { failures.push('恢复“' + old.name + '”失败：' + cause.message); }
        }
        const originalNames = new Set(before.map(theme => theme.name));
        for (const next of attempted) {
            if (originalNames.has(next.name)) continue;
            try {
                const current = (await readServer()).themes;
                const exact = uniqueByName(current, next.name);
                if (!exact) continue;
                if (!equivalent(exact, next)) throw error('新名称已被其他操作修改，未删除。');
                await request('/api/themes/delete', { name: next.name });
            } catch (cause) { failures.push('清理“' + next.name + '”失败：' + cause.message); }
        }
        try {
            const current = (await readServer()).themes;
            for (const old of oldTargets) {
                const exact = uniqueByName(current, old.name);
                if (!exact || !equivalent(exact, old)) failures.push('未能确认“' + old.name + '”已经恢复。');
            }
            catalog = copy(current);
        } catch (cause) { failures.push('未能重新核验主题恢复结果：' + cause.message); }
        return [...new Set(failures)];
    }
    async function save({ themes, previous, persist, rollbackSettings }) {
        if (busy) throw error('上一项保存仍在进行，请稍候。', 'CLG_SAVE_BUSY');
        if (typeof persist !== 'function') throw error('缺少手动保存回调，已停止写入。', 'CLG_PERSIST_REQUIRED');
        const next = copy(themes);
        const prior = copy(previous);
        busy = true;
        let before;
        const attempted = [];
        let persistAttempted = false;
        try {
            report('正在核对主题与名称…', { stage: 'preflight' });
            before = (await readServer()).themes;
            for (const mode of MODES) {
                const old = prior?.[mode];
                if (!old || readMarker(old) !== mode) throw error('缺少原主题快照，已停止保存以保护现有主题。', 'CLG_MISSING_SNAPSHOT');
                const current = uniqueByName(before, old.name);
                if (!current || !equivalent(current, old)) {
                    throw error('主题“' + old.name + '”已在其他位置更改。请取消本次编辑并重新打开外观设置。', 'CLG_THEME_CONFLICT');
                }
            }
            validateNames(next, prior, before);
            for (const mode of MODES) {
                const theme = next[mode];
                if (equivalent(uniqueByName(before, theme.name), theme)) continue;
                report('正在保存“' + theme.name + '”…', { stage: 'theme-save', mode });
                attempted.push(copy(theme));
                await request('/api/themes/save', theme);
            }
            const checked = (await readServer()).themes;
            for (const mode of MODES) {
                const readback = uniqueByName(checked, next[mode].name);
                if (!readback || !equivalent(readback, next[mode])) {
                    throw error('主题“' + next[mode].name + '”的保存结果不一致。', 'CLG_THEME_VERIFY_FAILED');
                }
            }
            report('正在确认外观设置已保存…', { stage: 'settings-save' });
            persistAttempted = true;
            await persist();
        } catch (cause) {
            let rollbackErrors = [];
            if (attempted.length || persistAttempted) report('保存未完成，正在核对并恢复原设置…', { stage: 'rollback' });
            if (attempted.length && before) rollbackErrors = await rollbackThemes(before, attempted);
            if (persistAttempted) {
                if (typeof rollbackSettings === 'function') {
                    try { await rollbackSettings(); } catch (rollbackError) { rollbackErrors.push('恢复原设置未确认：' + rollbackError.message); }
                } else rollbackErrors.push('保存回调可能已写入设置，调用方需要恢复原设置。');
            }
            busy = false;
            if (!attempted.length && !persistAttempted) throw cause;
            throw Object.assign(error(
                rollbackErrors.length ? '保存未完整完成，部分恢复操作尚未确认。请保留页面并检查连接。' : '保存失败，已恢复本次写入前的主题与设置。',
                'CLG_SAVE_FAILED',
            ), { cause, partial: rollbackErrors.length > 0, rollbackErrors, persistAttempted });
        }
        const warnings = [];
        const cleanupPending = [];
        const newNames = new Set(MODES.map(mode => next[mode].name));
        for (const old of MODES.map(mode => prior[mode])) {
            if (newNames.has(old.name)) continue;
            try {
                const current = (await readServer()).themes;
                const oldRecord = uniqueByName(current, old.name);
                if (!oldRecord) continue; // Case-only rename on a case-insensitive filesystem.
                if (!equivalent(oldRecord, old)) throw error('旧名称在保存期间被其他操作修改，已保留。');
                for (const mode of MODES) {
                    const saved = uniqueByName(current, next[mode].name);
                    if (!saved || !equivalent(saved, next[mode])) throw error('无法再次确认新主题完整，已保留旧名称。');
                }
                await request('/api/themes/delete', { name: old.name });
            } catch (cause) {
                cleanupPending.push(old.name);
                warnings.push('新外观已保存；旧名称“' + old.name + '”尚未清理：' + cause.message);
            }
        }
        try {
            catalog = copy((await readServer()).themes);
            for (const mode of MODES) {
                if (!equivalent(uniqueByName(catalog, next[mode].name), next[mode])) warnings.push('保存后的主题“' + next[mode].name + '”可能又被其他操作修改，请重新打开设置核对。');
            }
        } catch (cause) {
            warnings.push('新外观已保存，但最后一次列表核验未完成：' + cause.message);
            catalog = before.filter(item => !MODES.some(mode => prior[mode].name === item.name)).concat(MODES.map(mode => copy(next[mode])));
        }
        busy = false;
        return {
            themes: copy(next), warnings, cleanupPending,
            renamed: MODES.some(mode => next[mode].name !== prior[mode].name),
        };
    }
    return { refresh, list, resolve, resolveByName, validateNames, normalizeName, syncOptions, save, persistSettings, readMarker, equivalent };
}


/* MODULE: settings-transaction.js */
/* Explicit-save bridge: preview never calls this module. */
function createCLGSettingsTransaction({context, adapter, key = 'clear_liquid_glass'}) {
    const clone = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
    const nativeKeys = ['theme','custom_css','blur_strength','mesIDDisplay_enabled', ...CLGAppearanceCodec.FIELDS.map(row => row[1])];
    function prepare({theme, profile, mode, profiles, bindings, revision}) {
        const ctx = context();
        if (!ctx?.powerUserSettings || !ctx?.extensionSettings) throw new Error('酒馆设置尚未就绪。');
        const power = ctx.powerUserSettings;
        const extension = ctx.extensionSettings;
        const before = Object.fromEntries(nativeKeys.map(name => [name, {has:Object.hasOwn(power,name),value:clone(power[name])}]));
        const hadExtension = Object.hasOwn(extension,key);
        const previousExtension = clone(extension[key]);
        const nextExtension = clone(extension[key] || {});
        if (!nextExtension.beforeRefined122) {
            const backup = clone(nextExtension);
            delete backup.beforeRefined122;
            nextExtension.beforeRefined122 = backup;
        }
        nextExtension.schema = 2;
        nextExtension.enabled = nextExtension.enabled !== false;
        nextExtension.palettes = Object.fromEntries(['light','dark'].map(slot => [slot,clone(profiles[slot].palette)]));
        nextExtension.typography = clone(profile.typography);
        nextExtension.floors = profile.floors;
        nextExtension.refined = {version:122,revision,active:mode,bindings:clone(bindings),profiles:clone(profiles)};
        const assigned = Object.fromEntries(nativeKeys.map(name => [name,name==='theme'?theme.name:clone(theme[name])]));
        let applied = false;
        const equal = (a,b) => a === undefined || b === undefined ? a === b : adapter.equivalent(a,b);
        function expected(settings) {
            const p = settings?.power_user;
            return !!p && equal(settings?.extension_settings?.[key],nextExtension) &&
                nativeKeys.every(name => equal(p[name],assigned[name]));
        }
        async function commit() {
            // Reject a local concurrent edit even before the adapter's HTTP readback.
            if (nativeKeys.some(name => !equal(power[name],before[name].value)) || !equal(extension[key],previousExtension)) {
                throw new Error('保存期间酒馆设置在其他位置发生了变化。请保留草稿，重新打开外观设置后再保存。');
            }
            for (const name of nativeKeys) {
                if (assigned[name] === undefined) delete power[name];
                else power[name] = clone(assigned[name]);
            }
            extension[key] = clone(nextExtension);
            applied = true;
            await adapter.persistSettings(expected);
        }
        async function rollback() {
            if (!applied) return;
            const concurrent = [];
            for (const name of nativeKeys) {
                if (!equal(power[name],assigned[name])) { concurrent.push(name); continue; }
                if (before[name].has) power[name] = clone(before[name].value);
                else delete power[name];
            }
            if (equal(extension[key],nextExtension)) {
                if (hadExtension) extension[key] = clone(previousExtension);
                else delete extension[key];
            } else concurrent.push('外观设置');
            const restoredPower = Object.fromEntries(nativeKeys.map(name => [name,clone(power[name])]));
            const restoredExtension = clone(extension[key]);
            await adapter.persistSettings(settings => !!settings?.power_user &&
                nativeKeys.every(name => equal(settings.power_user[name],restoredPower[name])) &&
                equal(settings?.extension_settings?.[key],restoredExtension));
            if (concurrent.length) throw new Error('保留了保存期间的外部修改：' + concurrent.join('、') + '。');
        }
        return {commit,rollback,expected,assigned:clone(assigned),nextExtension:clone(nextExtension)};
    }
    return {prepare,nativeKeys:[...nativeKeys]};
}


/* MODULE: runtime-renderer.js */
/* DOM-only draft rendering. Native settings and their editor remain untouched. */
function createCLGRenderer({
    context,
    onExternalChange = () => {},
    document: doc = globalThis.document,
    MutationObserver: Observer = globalThis.MutationObserver,
    codec = CLGAppearanceCodec,
} = {}) {
    if (!doc?.documentElement || !doc.body || !doc.head) throw new Error('页面尚未就绪，无法预览外观。');
    if (!codec?.variables || !codec?.profileCSS || !codec?.stripManaged) throw new Error('外观渲染模块尚未就绪。');
    // `context` is intentionally not read: preview must not mutate shared settings.
    const nativeId = 'custom-style';
    const profileId = 'clg-profile-style';
    const nativeProperties = new Map((codec.FIELDS || []).map(([, key, variable]) => [variable, key]));
    nativeProperties.set('--SmartThemeBlurStrength', 'blur_strength');
    nativeProperties.set('--blurStrength', 'blur_strength');
    const roots = new Map();
    const classes = new Map();
    const attributes = new Map();
    const veils = new Map();
    let active = false;
    let nativeStyle = null;
    let profileStyle = null;
    let nativeObserver = null;
    let wallpaperObserver = null;
    let conflict = null;
    let lastMode = null;
    let lastProfileId = null;
    let legacyBackgrounds = new Set();

    function property(style, key) {
        const value = style.getPropertyValue(key);
        let present = value !== '';
        for (let i = 0; !present && i < style.length; i++) present = style.item(i) === key;
        return { value, priority: style.getPropertyPriority(key), present };
    }
    function sameProperty(a, b) {
        return a.value === b.value && a.priority === b.priority && a.present === b.present;
    }
    function setRootProperty(key, value) {
        const element = doc.documentElement;
        if (!roots.has(element)) roots.set(element, new Map());
        const records = roots.get(element);
        if (!records.has(key)) records.set(key, { before: property(element.style, key), last: null });
        const record = records.get(key);
        const current = property(element.style, key);
        // Native color pickers can change inline variables without changing
        // custom CSS. A later authorized render adopts that newer baseline.
        if (record.last && !sameProperty(current, record.last)) record.before = current;
        if (element.style.getPropertyValue(key) !== value || element.style.getPropertyPriority(key) !== 'important') {
            element.style.setProperty(key, value, 'important');
        }
        record.last = property(element.style, key);
    }
    function setBodyClass(key, enabled) {
        const element = doc.body;
        if (!classes.has(element)) classes.set(element, new Map());
        const records = classes.get(element);
        if (!records.has(key)) records.set(key, { before: element.classList.contains(key), last: null });
        const record = records.get(key);
        const current = element.classList.contains(key);
        if (record.last !== null && current !== record.last) record.before = current;
        if (element.classList.contains(key) !== enabled) element.classList.toggle(key, enabled);
        record.last = enabled;
    }
    function attribute(element, key) {
        return { present: element.hasAttribute(key), value: element.getAttribute(key) };
    }
    function sameAttribute(a, b) { return a.present === b.present && a.value === b.value; }
    function setAttribute(element, key, value) {
        if (!attributes.has(element)) attributes.set(element, new Map());
        const records = attributes.get(element);
        if (!records.has(key)) records.set(key, { before: attribute(element, key), last: null });
        const record = records.get(key);
        const current = attribute(element, key);
        if (record.last && !sameAttribute(current, record.last)) record.before = current;
        if (value === null) element.removeAttribute(key);
        else if (element.getAttribute(key) !== value) element.setAttribute(key, value);
        record.last = attribute(element, key);
    }
    function claimStyle(id) {
        let node = doc.getElementById(id);
        if (node && String(node.tagName).toLowerCase() !== 'style') throw new Error('样式节点“' + id + '”被其他内容占用。');
        const exists = !!node;
        if (!node) {
            node = doc.createElement('style');
            node.id = id;
            doc.head.appendChild(node);
        }
        return { node, parent: node.parentNode, before: { exists, text: node.textContent || '' }, last: node.textContent || '' };
    }
    function writeStyle(record, text) {
        // Set the marker before the DOM write. MutationObserver callbacks see
        // the final text, even when several preview renders share one task.
        record.last = text;
        if (record.node.textContent !== text) record.node.textContent = text;
    }
    function notifyConflict(kind) {
        if (conflict) return conflict;
        const cause = Object.assign(new Error('原生主题样式已被其他操作修改。已停止外观预览，请重新打开外观设置。'), {
            name: 'CLGRenderConflict', code: 'CLG_RENDER_CONFLICT', kind,
        });
        conflict = cause;
        try { onExternalChange(cause); } catch { /* A notification cannot reclaim external CSS. */ }
        return cause;
    }
    function checkNative() {
        if (conflict) return conflict;
        if (!active || !nativeStyle) return null;
        const current = doc.getElementById(nativeId);
        if (current !== nativeStyle.node) return notifyConflict('native-style-replaced');
        if ((current.textContent || '') !== nativeStyle.last) return notifyConflict('native-style-content');
        return null;
    }
    function observeNative() {
        if (typeof Observer !== 'function') return;
        nativeObserver = new Observer(() => { if (active) checkNative(); });
        nativeObserver.observe(nativeStyle.node, { childList: true, characterData: true, subtree: true });
        const parents = new Set([nativeStyle.node.parentNode, doc.head, doc.documentElement]);
        for (const parent of parents) if (parent) nativeObserver.observe(parent, { childList: true });
    }
    function detectLegacyVeils(css) {
        const found = new Set();
        const plain = String(css || '').replace(/\/\*[\s\S]*?\*\//g, '');
        // These two CLG variable names form the known old veil signature.
        // Merely mentioning #bg1::after is never enough to suppress it.
        for (const match of plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
            const declarations = match[2];
            if (!/(?:^|;)\s*background(?:-color)?\s*:\s*var\(\s*--clg-veil-color(?:\s*[,)]|\s+$)/i.test(declarations)
                || !/(?:^|;)\s*opacity\s*:\s*var\(\s*--clg-veil-opacity(?:\s*[,)]|\s+$)/i.test(declarations)) continue;
            for (const id of ['bg1', 'bg2']) {
                if (new RegExp('#' + id + '\\s*::?after\\b', 'i').test(match[1])) found.add(id);
            }
        }
        return found;
    }
    function isVeil(node) { return node?.classList?.contains('clg-wallpaper-veil'); }
    function syncWallpapers() {
        if (!active || conflict) return;
        const backgrounds = ['bg1', 'bg2'].map(id => doc.getElementById(id)).filter(Boolean);
        for (const background of backgrounds) {
            let node = veils.get(background);
            if (node && node.parentNode !== background) veils.delete(background);
            node = veils.get(background);
            const existing = Array.from(background.children || []).find(isVeil);
            if (!node && !existing) {
                node = doc.createElement('div');
                node.classList.add('clg-wallpaper-veil');
                node.setAttribute('aria-hidden', 'true');
                background.appendChild(node);
                veils.set(background, node);
            }
            // An existing veil owned by another instance is left untouched.
            const marker = 'data-clg-legacy-veil';
            if (legacyBackgrounds.has(background.id)) setAttribute(background, marker, '');
            else if (attributes.get(background)?.has(marker)) setAttribute(background, marker, null);
        }
        if (typeof Observer !== 'function') return;
        if (!wallpaperObserver) wallpaperObserver = new Observer(() => {
            if (!active) return;
            if (!checkNative()) syncWallpapers();
        });
        wallpaperObserver.disconnect();
        // Wallpaper replacement is shallow; chat mutations are never observed.
        const parents = new Set([doc.documentElement, doc.body, ...backgrounds, ...backgrounds.map(node => node.parentNode)]);
        for (const parent of parents) if (parent) wallpaperObserver.observe(parent, { childList: true });
    }
    function prepare({ profile, mode, theme } = {}) {
        if (!profile || !theme || !['light', 'dark'].includes(mode)) throw new Error('当前主题数据不完整，无法预览。');
        const values = codec.variables(profile, mode);
        return {
            profile, mode, theme, values,
            nativeCSS: codec.stripManaged(theme.custom_css || ''),
            profileCSS: codec.profileCSS(profile, mode),
        };
    }
    function render(input) {
        const pending = checkNative();
        if (pending) throw pending;
        const next = prepare(input);
        if (!active) {
            conflict = null;
            try {
                nativeStyle = claimStyle(nativeId);
                profileStyle = claimStyle(profileId);
                active = true;
                observeNative();
            } catch (cause) {
                release();
                throw cause;
            }
        }
        writeStyle(nativeStyle, next.nativeCSS);
        writeStyle(profileStyle, next.profileCSS);
        for (const [key, value] of Object.entries(next.values)) setRootProperty(key, String(value));
        setBodyClass('no-mesIDDisplay', !next.profile.floors);
        setBodyClass('clg-refined-runtime', true);
        setBodyClass('clg-optics-enabled', !!next.profile.optics?.enabled);
        legacyBackgrounds = detectLegacyVeils(next.nativeCSS);
        setBodyClass('clg-legacy-bg-veil', legacyBackgrounds.size > 0);
        lastMode = next.mode;
        lastProfileId = next.profile.id;
        syncWallpapers();
        return state();
    }
    function commitBaseline(input) {
        const pending = checkNative();
        if (pending) throw pending;
        if (!active) throw new Error('外观预览尚未开始，无法更新保存基线。');
        const next = prepare(input);
        // Full saved CSS must survive disabling the extension. The separate
        // runtime profile style and its important inline variables do not.
        nativeStyle.before = { exists: true, text: String(next.theme.custom_css || '') };
        for (const records of roots.values()) {
            for (const [key, nativeKey] of nativeProperties) {
                const record = records.get(key);
                if (!record) continue;
                const themeValue = next.theme[nativeKey];
                const value = nativeKey === 'blur_strength' && Number.isFinite(Number(themeValue))
                    ? String(Number(themeValue)) + (key === '--blurStrength' ? '' : 'px')
                    : typeof themeValue === 'string' && themeValue ? themeValue : next.values[key];
                if (value !== undefined) record.before = { ...record.before, value: String(value), present: true };
            }
        }
        for (const records of classes.values()) {
            const floor = records.get('no-mesIDDisplay');
            if (floor) floor.before = !next.profile.floors;
        }
        return state();
    }
    function releaseStyle(record, id) {
        if (!record || doc.getElementById(id) !== record.node || (record.node.textContent || '') !== record.last) return;
        if (record.before.exists) {
            if (record.node.textContent !== record.before.text) record.node.textContent = record.before.text;
        } else {
            const onlyId = Array.from(record.node.attributes || []).every(item => item.name === 'id');
            if (onlyId && record.node.parentNode === record.parent) record.parent.removeChild(record.node);
            else record.node.textContent = '';
        }
    }
    function release() {
        active = false;
        nativeObserver?.disconnect();
        wallpaperObserver?.disconnect();
        nativeObserver = null;
        wallpaperObserver = null;
        releaseStyle(profileStyle, profileId);
        releaseStyle(nativeStyle, nativeId);
        for (const [element, records] of roots) for (const [key, record] of records) {
            if (!record.last || !sameProperty(property(element.style, key), record.last)) continue;
            if (record.before.present) element.style.setProperty(key, record.before.value, record.before.priority);
            else element.style.removeProperty(key);
        }
        for (const [element, records] of classes) for (const [key, record] of records) {
            if (element.classList.contains(key) === record.last) element.classList.toggle(key, record.before);
        }
        for (const [element, records] of attributes) for (const [key, record] of records) {
            if (!record.last || !sameAttribute(attribute(element, key), record.last)) continue;
            if (record.before.present) element.setAttribute(key, record.before.value);
            else element.removeAttribute(key);
        }
        for (const [parent, node] of veils) {
            if (node.parentNode !== parent) continue;
            const ownedAttributes = node.getAttribute('class') === 'clg-wallpaper-veil'
                && node.getAttribute('aria-hidden') === 'true'
                && Array.from(node.attributes || []).every(item =>
                    (item.name === 'class' && item.value === 'clg-wallpaper-veil') || (item.name === 'aria-hidden' && item.value === 'true'));
            if (ownedAttributes && !node.childNodes.length) parent.removeChild(node);
        }
        roots.clear(); classes.clear(); attributes.clear(); veils.clear();
        nativeStyle = null;
        profileStyle = null;
        conflict = null;
        lastMode = null;
        lastProfileId = null;
        legacyBackgrounds = new Set();
        return state();
    }
    function state() {
        return Object.freeze({
            active, conflict: !!conflict, conflicted: !!conflict,
            error: conflict?.message || '', mode: lastMode, profileId: lastProfileId,
            nativeStyleOwned: !!nativeStyle && doc.getElementById(nativeId) === nativeStyle.node && (nativeStyle.node.textContent || '') === nativeStyle.last,
            veilCount: Array.from(veils, ([parent, node]) => node.parentNode === parent).filter(Boolean).length,
        });
    }
    return Object.freeze({ render, release, commitBaseline, state });
}


/* MODULE: motion-controller.js */
/* Clear 2.0 · presentation-only, interruptible motion. No settings are written here. */
const createCLGMotionController = (() => {
    const EASE = 'cubic-bezier(.22,1,.36,1)';
    const EXIT = 'cubic-bezier(.4,0,.8,.6)';
    const contains = (root, node) => root === node || !!root?.contains?.(node);
    const numeric = value => Number.parseFloat(value) || 0;

    return function createCLGMotionController(options = {}) {
        const view = options.view || globalThis.window || globalThis;
        const media = view.matchMedia?.('(prefers-reduced-motion: reduce)');
        const active = new Map();
        const scopes = new Map();
        const bindings = new Map();
        let destroyed = false;

        function reduced() {
            let preference = false;
            try { preference = !!options.reducedMotion?.(); } catch { preference = true; }
            return preference || !!media?.matches;
        }
        function scope(node) {
            if (!node?.setAttribute) return;
            if (!scopes.has(node)) scopes.set(node, {
                scope: node.getAttribute('data-clg-motion-scope'),
                motion: node.getAttribute('data-clg-motion'),
                input: node.getAttribute('data-clg-input'),
            });
            node.setAttribute('data-clg-motion-scope', '');
            node.setAttribute('data-clg-motion', reduced() ? 'reduced' : 'full');
        }
        function computed(node, property, fallback) {
            try {
                const value = view.getComputedStyle?.(node)?.[property];
                return value && value !== 'none' ? value : fallback;
            } catch { return fallback; }
        }
        function settle(record, completed) {
            if (!record || record.done) return;
            record.done = true;
            if (active.get(record.key) === record) active.delete(record.key);
            clearTimeout(record.timer);
            for (const remove of record.observers) {
                try { remove(); } catch { /* A detached animation target may be gone. */ }
            }
            for (const animation of record.animations) {
                try { animation.cancel(); } catch { /* Already detached. */ }
            }
            try {
                record.cleanup?.();
                if (completed && !destroyed) record.commit?.();
                record.resolve(completed && !destroyed);
            } catch (error) { record.reject(error); }
        }
        function completion(animation, record) {
            let finished;
            try { finished = animation?.finished; } catch { /* Partial WAAPI getter. */ }
            if (finished && typeof finished.then === 'function') {
                const promise = Promise.resolve(finished);
                // Another element in this transition may reject creation later.
                promise.catch(() => {});
                return promise;
            }
            // Some engines expose Element.animate() before Animation.finished.
            // An undefined/non-Promise property is not a completion signal.
            if (typeof animation?.addEventListener !== 'function' || typeof animation?.removeEventListener !== 'function') return null;
            let resolve;
            const promise = new Promise(done => { resolve = done; });
            const ended = () => resolve();
            const remove = () => {
                animation.removeEventListener('finish', ended);
                animation.removeEventListener('cancel', ended);
            };
            try {
                animation.addEventListener('finish', ended);
                animation.addEventListener('cancel', ended);
                record.observers.push(remove);
                return promise;
            } catch {
                try { remove(); } catch { /* Timer remains the fallback. */ }
                return null;
            }
        }
        function run(key, specs, settings = {}) {
            settle(active.get(key), false);
            if (destroyed) {
                settings.cleanup?.();
                return Promise.resolve(false);
            }
            const record = { key, animations: [], observers: [], cleanup: settings.cleanup, commit: settings.commit, intent: settings.intent, done: false };
            record.promise = new Promise((resolve, reject) => { record.resolve = resolve; record.reject = reject; });
            active.set(key, record);
            const duration = reduced() ? 0 : settings.duration || 0;
            if (!duration || !specs.length || specs.some(spec => typeof spec.node?.animate !== 'function')) {
                settle(record, true);
                return record.promise;
            }
            try {
                const completions = [];
                for (const spec of specs) {
                    const animation = spec.node.animate(spec.frames, {
                        duration, easing: settings.easing || EASE, fill: 'both',
                    });
                    record.animations.push(animation);
                    completions.push(completion(animation, record));
                }
                // A fallback prevents an interrupted document/browser lifecycle from
                // leaving a dialog open or a page snapshot retained indefinitely.
                record.timer = setTimeout(() => settle(record, active.get(key) === record), duration + 100);
                // Every animation must be observable; otherwise the existing
                // duration watchdog completes the group without cutting it short.
                if (completions.every(Boolean)) Promise.all(completions).then(
                        () => settle(record, active.get(key) === record),
                        () => { if (!record.done) settle(record, active.get(key) === record); },
                    );
            } catch {
                // Unsupported WAAPI or a detached node still completes the intent.
                settle(record, true);
            }
            return record.promise;
        }
        function panelFrames(node, entering, kind, interrupted) {
            const rest = computed(node, 'transform', 'translate3d(0,0,0) scale(1)');
            if (kind === 'prompt') {
                const distant = rest + ' translate3d(0,14px,0) scale(.98)';
                return [interrupted || { transform: entering ? distant : rest, opacity: entering ? 0 : 1 },
                    { transform: entering ? rest : distant, opacity: entering ? 1 : 0 }];
            }
            // Leave the glass opacity/blur alone. Move the panel completely past
            // its entry edge, including sheets anchored away from a viewport edge.
            const rect = node.getBoundingClientRect();
            const shift = kind === 'page'
                ? 'translate3d(' + Math.ceil(Math.max(rect.width, view.innerWidth - rect.left)) + 'px,0,0)'
                : 'translate3d(0,' + Math.ceil(Math.max(rect.height, view.innerHeight - rect.top)) + 'px,0)';
            const distant = shift + ' ' + rest;
            return [{ transform: interrupted?.transform || (entering ? distant : rest) }, { transform: entering ? rest : distant }];
        }
        function show(node, settings = {}) {
            if (destroyed || !node) return Promise.resolve(false);
            const previous = active.get(node);
            if (previous?.intent === 'show') return previous.promise;
            const interrupted = previous ? { transform: computed(node, 'transform', 'none'), opacity: computed(node, 'opacity', '1') } : null;
            settle(previous, false);
            scope(node);
            try {
                if (settings.show) settings.show();
                else if (typeof node.showModal === 'function') { if (!node.open) node.showModal(); }
                else node.hidden = false;
            } catch (error) { return Promise.reject(error); }
            const specs = settings.immediate ? [] : [{ node, frames: panelFrames(node, true, settings.kind, interrupted) }];
            return run(node, specs, {
                intent: 'show', duration: settings.kind === 'prompt' ? 210 : settings.kind === 'page' ? 280 : 310,
                commit: settings.onFinish,
            });
        }
        function hide(node, settings = {}) {
            if (destroyed || !node) return Promise.resolve(false);
            const previous = active.get(node);
            if (previous?.intent === 'hide') return previous.promise;
            const interrupted = previous ? { transform: computed(node, 'transform', 'none'), opacity: computed(node, 'opacity', '1') } : null;
            settle(previous, false);
            scope(node);
            const frames = panelFrames(node, false, settings.kind, interrupted);
            return run(node, [{ node, frames }], {
                intent: 'hide', duration: settings.kind === 'page' ? 280 : settings.kind === 'prompt' ? 150 : 200,
                easing: settings.kind === 'page' ? EASE : EXIT,
                commit: () => {
                    if (settings.hide) settings.hide();
                    else if (typeof node.close === 'function') { if (node.open) node.close(); }
                    else node.hidden = true;
                    settings.onFinish?.();
                },
            });
        }
        function pages(host, { outgoing, incoming, direction = 'forward', cleanup } = {}) {
            if (!incoming) return Promise.resolve(false);
            const forward = direction !== 'back';
            // Both viewports have the same width. Equal travel keeps their
            // painted rectangles side by side throughout push and pop.
            const center = { transform: 'translate3d(0,0,0)' };
            const left = { transform: 'translate3d(-100%,0,0)' };
            const right = { transform: 'translate3d(100%,0,0)' };
            const specs = [{ node: incoming, frames: [forward ? right : left, center] }];
            if (outgoing) specs.push({ node: outgoing, frames: [
                center, forward ? left : right,
            ] });
            return run(host, specs, { intent: 'pages', duration: 280, cleanup });
        }
        function returnToMenu(menu, child, retire, focus, listScroll) {
            const doc = menu.ownerDocument;
            const appearance = child.tagName === 'DIALOG';
            const sourceRect = child.getBoundingClientRect();
            const menuList = menu.querySelector('#clg-menu-list');
            function focusMenu(node) {
                menuList.scrollTop = listScroll;
                if (node && menuList.contains(node)) {
                    const item = node.getBoundingClientRect(), list = menuList.getBoundingClientRect();
                    // WebKit can scroll to an offscreen focused row on the next
                    // frame despite preventScroll. The header is always visible.
                    if (item.top < list.top - 1 || item.bottom > list.bottom + 1) node = menu.querySelector('.clg-menu-done');
                }
                node?.focus({ preventScroll: true });
                menuList.scrollTop = listScroll;
            }
            const immediate = () => {
                retire();
                if (!menu.open) menu.showModal();
                focusMenu(focus);
                return Promise.resolve(true);
            };
            if (reduced() || !sourceRect.width || !sourceRect.height ||
                !menu.animate || !child.showPopover || !child.hidePopover || child.hasAttribute('popover')) return immediate();

            // Keep every native descendant in its original DOM/scroll container.
            // Temporarily promote the real surface to a paint-only top-layer
            // item over the single modal glass sheet. Only our menu rows move.
            const childState = view.getComputedStyle(child);
            const sourceDisplay = childState.display;
            const sourceFlexDirection = childState.flexDirection;
            const sourceColor = childState.color;
            const sourceOverflowX = childState.overflowX;
            const sourceOverflowY = childState.overflowY;
            const material = style => ({
                backgroundImage: style.backgroundImage, backgroundColor: style.backgroundColor,
                borderColor: style.borderColor, borderRadius: style.borderRadius,
                backdropFilter: style.backdropFilter || style.webkitBackdropFilter || 'none',
            });
            const startMaterial = material(childState);
            const sourceRadius = childState.borderTopLeftRadius;
            const scrollNode = appearance ? child.querySelector('#clg-settings-scroll') : child;
            const scrollTop = scrollNode?.scrollTop || 0;
            const scrollLeft = scrollNode?.scrollLeft || 0;
            const oldInert = child.inert;
            const saved = [];
            let focusAfterReturn;
            function temporary(el, properties) {
                // A plain inline "top" or "background-color" may have no
                // serializable shorthand. Record the actual changed longhands.
                const before = doc.createElement('div').style;
                before.cssText = el.style.cssText;
                for (const [name, value] of Object.entries(properties)) el.style.setProperty(name, value, 'important');
                for (const name of new Set([...before, ...el.style])) {
                    const value = before.getPropertyValue(name), priority = before.getPropertyPriority(name);
                    const applied = el.style.getPropertyValue(name), appliedPriority = el.style.getPropertyPriority(name);
                    if (applied !== value || appliedPriority !== priority) saved.push([el, name, value, priority, applied, appliedPriority]);
                }
            }
            const page = doc.createElement('div');
            const header = menu.querySelector('.clg-settings-header');
            const resize = () => settle(active.get(menu), true);
            const restore = () => {
                const currentFocus = doc.activeElement;
                focusAfterReturn = page.contains(currentFocus) ? currentFocus :
                    currentFocus === doc.body || currentFocus === menu ? focus : null;
                view.removeEventListener('resize', resize);
                view.visualViewport?.removeEventListener('resize', resize);
                if (child.matches(':popover-open')) child.hidePopover();
                child.removeAttribute('popover');
                child.removeAttribute('data-clg-return-page');
                child.inert = oldInert;
                menu.removeAttribute('data-clg-returning');
                if (page.parentNode) {
                    menu.insertBefore(header, page);
                    menu.insertBefore(menuList, page);
                    page.remove();
                }
                for (const [el, name, value, priority, applied, appliedPriority] of saved.reverse()) {
                    if (el.style.getPropertyValue(name) !== applied || el.style.getPropertyPriority(name) !== appliedPriority) continue;
                    if (value) el.style.setProperty(name, value, priority);
                    else el.style.removeProperty(name);
                }
                if (scrollNode) { scrollNode.scrollTop = scrollTop; scrollNode.scrollLeft = scrollLeft; }
                retire();
                menuList.scrollTop = listScroll;
            };
            try {
                cancel(child);
                // Keep the child laid out while its modal flag is cleared.
                temporary(child, { display: sourceDisplay, 'flex-direction': sourceFlexDirection });
                if (appearance && child.open) child.close();
                if (!menu.open) menu.showModal();
                const goal = menu.getBoundingClientRect();
                const menuState = view.getComputedStyle(menu);
                const endMaterial = material(menuState);
                const goalRadius = menuState.borderTopLeftRadius;
                const borders = ['Top','Right','Bottom','Left'].map(side => menuState['border' + side + 'Width']);
                const px = value => value + 'px';
                const move = (x, y) => 'translate3d(' + px(x) + ',' + px(y) + ',0)';
                const clip = (right, bottom, left, radius) => 'inset(0px ' + px(right) + ' ' + px(bottom) + ' ' + px(left) + ' round ' + radius + ')';

                menu.setAttribute('data-clg-returning', appearance ? 'appearance' : 'native');
                page.setAttribute('data-clg-return-page', 'menu');
                page.style.cssText = 'left:-' + borders[3] + ';top:-' + borders[0] +
                    ';width:' + px(goal.width) + ';height:' + px(goal.height) + ';padding:' + borders.join(' ');
                menu.insertBefore(page, header);
                page.append(header, menuList);
                menuList.scrollTop = listScroll;
                temporary(menu, { inset: '0 auto auto 0', margin: '0', 'min-width': '0', 'min-height': '0',
                    'max-width': 'none', 'max-height': 'none', 'box-sizing': 'border-box' });
                temporary(child, { position: 'fixed', inset: '0 auto auto 0', margin: '0',
                    width: px(sourceRect.width), height: px(sourceRect.height), 'box-sizing': 'border-box',
                    'min-width': '0', 'min-height': '0', 'max-width': 'none', 'max-height': 'none',
                    color: sourceColor, background: 'transparent', 'border-color': 'transparent',
                    'border-radius': '0', 'box-shadow': 'none', 'backdrop-filter': 'none', '-webkit-backdrop-filter': 'none',
                    'overflow-x': sourceOverflowX, 'overflow-y': sourceOverflowY, 'pointer-events': 'none', transition: 'none' });
                child.setAttribute('data-clg-return-page', 'child');
                child.inert = true;
                child.setAttribute('popover', 'manual');
                child.showPopover();
                if (scrollNode) { scrollNode.scrollTop = scrollTop; scrollNode.scrollLeft = scrollLeft; }
                focusMenu(focus);
                view.addEventListener('resize', resize);
                view.visualViewport?.addEventListener('resize', resize);
                return run(menu, [
                    { node: menu, frames: [
                        { width: px(sourceRect.width), height: px(sourceRect.height), transform: move(sourceRect.left, sourceRect.top), ...startMaterial },
                        { width: px(goal.width), height: px(goal.height), transform: move(goal.left, goal.top), ...endMaterial },
                    ] },
                    { node: page, frames: [{ transform: move(-goal.width, 0) }, { transform: move(0, 0) }] },
                    { node: child, frames: [
                        { transform: move(sourceRect.left, sourceRect.top), clipPath: clip(0, 0, 0, sourceRadius) },
                        { transform: move(goal.right, goal.top), clipPath: clip(sourceRect.width, sourceRect.height - goal.height, -goal.width, goalRadius) },
                    ] },
                ], { intent: 'return', duration: 280, cleanup: restore, commit: () => {
                    if (!menu.open) return;
                    focusMenu(focusAfterReturn);
                } });
            } catch {
                restore();
                if (!menu.open) menu.showModal();
                focusMenu(focus);
                return Promise.resolve(true);
            }
        }
        function feedback(node, { kind = 'theme' } = {}) {
            if (destroyed || !node) return Promise.resolve(false);
            const frames = kind === 'saved' ? [
                { transform: 'scale(1)', opacity: 1 },
                { transform: 'scale(1.035)', opacity: 1, offset: .38 },
                { transform: 'scale(1)', opacity: 1 },
            ] : [
                { transform: 'scale(.91)', opacity: .55 },
                { transform: 'scale(1)', opacity: 1 },
            ];
            return run(node, [{ node, frames }], { intent: 'feedback', duration: kind === 'saved' ? 320 : 210 });
        }
        function details(node, open) {
            if (destroyed || !node) return Promise.resolve(false);
            const previous = active.get(node);
            const start = node.getBoundingClientRect().height;
            settle(previous, false);
            const originalOverflow = node.style.overflow;
            node.setAttribute('data-clg-details-target', String(!!open));
            node.open = true;
            const style = view.getComputedStyle?.(node) || {};
            const borders = numeric(style.borderTopWidth) + numeric(style.borderBottomWidth);
            const summary = node.querySelector('summary');
            const collapsed = (summary?.getBoundingClientRect().height || 44) + numeric(style.paddingTop) + numeric(style.paddingBottom) + borders;
            const expanded = Math.max(node.getBoundingClientRect().height, node.scrollHeight + borders);
            node.style.overflow = 'hidden';
            return run(node, [{ node, frames: [{ height: start + 'px' }, { height: (open ? expanded : collapsed) + 'px' }] }], {
                intent: open ? 'expand' : 'collapse', duration: open ? 250 : 210,
                cleanup: () => { node.style.overflow = originalOverflow; node.open = !!open; },
            });
        }
        function refresh(root) {
            if (!root) return;
            for (const input of root.querySelectorAll?.('input[type="range"]') || []) {
                const min = Number(input.min || 0), max = Number(input.max || 100), value = Number(input.value);
                const progress = max > min && Number.isFinite(value) ? Math.max(0, Math.min(100, (value - min) / (max - min) * 100)) : 0;
                input.style.setProperty('--clg-range-progress', progress + '%');
            }
        }
        function bind(root) {
            if (!root || destroyed) return () => {};
            const existing = bindings.get(root);
            if (existing) {
                existing.references++;
                let released = false;
                return () => { if (!released) { released = true; unbind(root); } };
            }
            scope(root);
            const listeners = [];
            let pressed;
            let point;
            const add = (target, type, handler, capture = false) => {
                if (!target?.addEventListener) return;
                target.addEventListener(type, handler, capture);
                listeners.push(() => target.removeEventListener(type, handler, capture));
            };
            const clear = () => { pressed?.classList.remove('clg-pressed'); pressed = undefined; point = undefined; };
            const isRange = node => node?.matches?.('input[type="range"]');
            add(root, 'pointerdown', event => {
                if (event.button != null && event.button !== 0) return;
                clear();
                root.setAttribute('data-clg-input', 'pointer');
                const target = event.target?.closest?.('button, summary, input[type="range"], input.clr-switch');
                if (!target || !contains(root, target) || target.disabled || target.closest('[inert], [aria-hidden="true"]')) return;
                pressed = target;
                point = { x: event.clientX, y: event.clientY, id: event.pointerId };
                target.classList.add('clg-pressed');
            }, true);
            add(root, 'pointermove', event => {
                if (pressed && point && !isRange(pressed) && Math.hypot(event.clientX - point.x, event.clientY - point.y) > 9) clear();
            }, true);
            add(root, 'scroll', () => { if (!isRange(pressed)) clear(); }, true);
            add(root, 'keydown', event => {
                if (['Tab', 'Enter', ' ', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) {
                    clear(); root.setAttribute('data-clg-input', 'keyboard');
                }
            }, true);
            add(root, 'input', event => { if (isRange(event.target)) refresh(event.target.parentElement || root); }, true);
            const release = event => { if (!point || event.pointerId == null || point.id === event.pointerId) clear(); };
            add(root.ownerDocument || view, 'pointerup', release, true);
            add(root.ownerDocument || view, 'pointercancel', release, true);
            add(view, 'blur', clear);
            bindings.set(root, { references: 1, clear, release: () => { clear(); listeners.forEach(remove => remove()); } });
            refresh(root);
            let released = false;
            return () => { if (!released) { released = true; unbind(root); } };
        }
        function unbind(root) {
            const binding = bindings.get(root);
            if (!binding || --binding.references > 0) return;
            binding.release(); bindings.delete(root);
        }
        function cancel(root) {
            for (const [key, record] of Array.from(active)) if (!root || contains(root, key)) settle(record, false);
            for (const [key, binding] of bindings) if (!root || contains(root, key)) binding.clear();
        }
        function sync() {
            if (destroyed) return;
            const limited = reduced();
            for (const node of scopes.keys()) node.setAttribute('data-clg-motion', limited ? 'reduced' : 'full');
            if (limited) for (const record of Array.from(active.values())) settle(record, true);
        }
        function destroy() {
            if (destroyed) return;
            destroyed = true;
            cancel();
            for (const binding of bindings.values()) binding.release();
            bindings.clear();
            if (media?.removeEventListener) media.removeEventListener('change', sync);
            else media?.removeListener?.(sync);
            for (const [node, saved] of scopes) for (const [key, value] of Object.entries(saved)) {
                const attr = key === 'scope' ? 'data-clg-motion-scope' : 'data-clg-' + key;
                if (value == null) node.removeAttribute(attr); else node.setAttribute(attr, value);
            }
            scopes.clear();
        }
        if (media?.addEventListener) media.addEventListener('change', sync);
        else media?.addListener?.(sync);
        return { show, hide, pages, returnToMenu, details, feedback, bind, refresh, reduced, sync, cancel, destroy };
    };
})();


/* MODULE: refined-ui.js */
/* Clear 2.0 · iOS-style settings navigation. Presentation only; api owns drafts and persistence. */
const createRefinedUI = (() => {
    const html = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const number = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
    const hex = value => /^#[0-9a-f]{6}$/i.test(value || '') ? value.toUpperCase() : '#808080';
    const round = value => String(Math.round(number(value) * 100) / 100);
    const COLORS = {
        main: { title: '正文', alpha: 'mainOpacity' },
        quote: { title: '引号内文字', alpha: 'quoteOpacity' },
        strong: { title: '正文加粗', alpha: 'strongOpacity' },
        em: { title: '正文斜体', alpha: 'emOpacity' },
        underline: { title: '下划线文字', alpha: 'underlineOpacity' },
        name: { title: '角色名', alpha: 'nameOpacity' }, userName: { title: '用户名', alpha: 'userNameOpacity' }, floor: { title: '楼层编号', alpha: 'floorOpacity' }, icon: { title: '按钮图标', alpha: 'iconOpacity' },
        glass: { title: '玻璃基色', alpha: 'opacity' }, border: { title: '玻璃边缘', alpha: 'borderOpacity' },
        reading: { title: '阅读底色', alpha: 'readingOpacity' }, surface: { title: '面板底色', alpha: 'surfaceOpacity' },
        veil: { title: '背景遮罩颜色', alpha: 'veilOpacity' },
        shadow: { title: '阴影颜色' },
    };
    const TYPES = { quote: '引号内文字', strong: '正文加粗', em: '正文斜体', underline: '下划线文字' };
    const TYPO_LABELS = {
        bodySize: '正文字号', bodyWeight: '正文粗细', nameSize: '名称字号', nameWeight: '名称粗细',
        floorSize: '编号字号', floorWeight: '编号粗细', lineHeight: '行间距', messageGap: '消息间距',
        paragraphGap: '段落间距', letterSpacing: '字间距', sidePadding: '左右留白',
        nameFloorGap: '名称与编号间距', contentWidth: '桌面内容宽度',
    };
    const ICONS = {
        back: '<path d="m15 5-7 7 7 7"/>', chevron: '<path d="m9 5 7 7-7 7"/>',
        type: '<path d="M5 5h14M12 5v15M8 20h8"/><path d="M4 5v3m16-3v3"/>',
        color: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17M3.5 12h17"/><path d="M6 6l12 12M6 18 18 6"/>',
        glass: '<rect x="4" y="4" width="16" height="16" rx="5"/><path d="M8 7h5M7 8v4M17 13v3"/>',
        check: '<path d="m5 12 4 4L19 6"/>', close: '<path d="m6 6 12 12M6 18 18 6"/>',
        pencil: '<path d="m5 16-1 4 4-1L20 7l-3-3L5 16Z"/><path d="m14 7 3 3"/>',
        theme: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17"/>',
        quote: '<path d="M9 6H5v6h4v6H3m18-12h-4v6h4v6h-6"/>',
        em: '<path d="M10 4h9M5 20h9M15 4 9 20"/>',
        strong: '<path d="M7 4h6a4 4 0 0 1 0 8H7m0 0h7a4 4 0 0 1 0 8H7V4"/>',
        underline: '<path d="M6 4v7a6 6 0 0 0 12 0V4M4 21h16"/>',
        wallpaper: '<rect x="3" y="4" width="18" height="16" rx="4"/><circle cx="8" cy="9" r="1.5"/><path d="m4 17 5-5 4 4 3-3 4 4"/>',
    };
    const svg = key => '<svg viewBox="0 0 24 24" aria-hidden="true">' + (ICONS[key] || ICONS.chevron) + '</svg>';
    function colorRgba(color, alpha = 1) {
        const v = hex(color).slice(1);
        return 'rgba(' + parseInt(v.slice(0, 2), 16) + ',' + parseInt(v.slice(2, 4), 16) + ',' + parseInt(v.slice(4, 6), 16) + ',' + Math.max(0, Math.min(1, number(alpha, 1))) + ')';
    }
    function parseHex(color) {
        const v = hex(color).slice(1);
        return [0, 2, 4].map(index => parseInt(v.slice(index, index + 2), 16));
    }
    function options(items, value) {
        return items.map(([id, label]) => '<option value="' + html(id) + '"' + (String(value) === String(id) ? ' selected' : '') + '>' + html(label) + '</option>').join('');
    }
    function createRefinedUI(dialog, api) {
        let stack = [{ route: 'home', scroll: 0 }];
        let abort;
        let previewOpen = true;
        let releaseMotion;
        let activePage;
        let scrollFrame;
        let renderRevision = 0;
        let pageTransition;
        let refreshPending = false;
        let confirmClosing = false;
        let confirmResolve;
        let confirmReturnFocus;
        let localError = '';
        let destroyed = false;
        let renderInProgress = false;
        let savePending = false;
        let adoptingTypes = false;
        let adoptionRenderPending = false;
        let wallpaperItems = [];
        let wallpaperLoadState = 'idle';
        let wallpaperLoadError = '';
        let wallpaperRequest = 0;
        let fontImportPending=false;
        let fontTarget=null;
        const view = dialog.ownerDocument?.defaultView || globalThis;
        const ownsMotion = !api.motion;
        let motion = api.motion || (typeof createCLGMotionController === 'function' ? createCLGMotionController({ reducedMotion: () => !!api.reducedMotion?.(), view }) : null);
        const route = () => stack[stack.length - 1].route;
        const state = () => api.getState();
        const profile = () => state().profiles[state().mode];
        const profileName = mode => state().profiles[mode]?.name || (mode === 'light' ? '配色 A' : '配色 B');
        const get = id => id ? activePage?.querySelector('#' + id) || dialog.querySelector('#' + id) : null;
        const liveAll = selector => Array.from(dialog.querySelectorAll(selector)).filter(node => !node.closest('.clr-outgoing-layer'));
        const busy = () => !!state().saving || savePending || fontImportPending;
        const chosenIcon = () => CLGThemeIcons.keys.includes(profile().themeIcon) ? profile().themeIcon : state().mode === 'dark' ? 'sparkle' : 'moon';
        const title = key => ({
            home: '外观设置', colors: '文字配色', typography: '文字与排版',
            names: '名称与楼层', spacing: '间距与对齐', glass: '玻璃材质',
            optics: '光学效果', layers: '背景与底层', rename: '主题名称', icons: '主题图标',
            shadow: '文字阴影', wallpaper: '壁纸', 'wallpaper-picker': '选择壁纸',
        }[key] || (key.startsWith('type:') ? TYPES[key.slice(5)] : key.startsWith('color:') ? COLORS[key.slice(6)]?.title : '外观设置'));

        function group(body, heading = '') {
            return (heading ? '<h3 class="clr-section-title">' + html(heading) + '</h3>' : '') + '<div class="clr-group">' + body + '</div>';
        }
        function help(text) { return '<p class="clr-help">' + html(text) + '</p>'; }
        const shadowSettings = () => profile().shadow || { enabled: false, color: '#000000', strength: .35, blur: 2 };
        const colorValue = key => key === 'shadow' ? shadowSettings().color : (profile().palette[key] ?? profile().palette.main);
        const setColor = (key, value) => api.change(key === 'shadow' ? 'shadow' : 'palette', key === 'shadow' ? 'color' : key, value);
        const wallpaperSettings = () => profile().wallpaper || { file: null, fitting: 'cover' };
        const validWallpaperFile = file => typeof file === 'string' && file.length > 0 && !/[\\/\u0000-\u001f\u007f]/.test(file) && file !== '.' && file !== '..';
        const currentWallpaper = () => {
            try { return api.currentWallpaper?.() || { file: null, fitting: 'cover', locked: false }; }
            catch { return { file: null, fitting: 'cover', locked: false }; }
        };
        function wallpaperURL(file) {
            if (!validWallpaperFile(file)) return '';
            return wallpaperItems.find(item => item.file === file)?.url || api.wallpaperUrl?.(file) || 'backgrounds/' + encodeURIComponent(file);
        }
        function actionRow(label, action, disabled = false) {
            return '<button type="button" class="clr-link-row" data-clr-wallpaper-action="' + action + '"' + (disabled ? ' data-clr-unavailable="true" disabled' : '') + '><span class="clr-row-copy"><span class="clr-row-label">' + html(label) + '</span></span></button>';
        }
        function rowLink(label, destination, description = '', glyph = '', value = '') {
            return '<button type="button" class="clr-link-row' + (glyph ? ' clr-has-icon' : '') + '" data-clr-route="' + html(destination) + '">' +
                (glyph ? '<span class="clr-row-icon">' + svg(glyph) + '</span>' : '') +
                '<span class="clr-row-copy"><span class="clr-row-label">' + html(label) + '</span>' +
                (description ? '<small>' + html(description) + '</small>' : '') + '</span>' +
                (value ? '<span class="clr-row-value">' + html(value) + '</span>' : '') +
                '<span class="clr-chevron">' + svg('chevron') + '</span></button>';
        }
        function range(section, key, label, min, max, step, unit = '', scale = 1, disabled = false) {
            const fallback = section === 'palette' && ['mainOpacity', 'strongOpacity', 'emOpacity', 'quoteOpacity', 'underlineOpacity'].includes(key) ? 1 : min / scale;
            const value = number(profile()[section]?.[key] ?? fallback, fallback);
            return numberRow({ id: 'clr-' + section + '-' + key, label, min, max, step, unit, disabled,
                value: scale === 1 ? value : Number((value * scale).toPrecision(15)),
                binding: `data-clr-section="${section}" data-clr-key="${key}" data-clr-scale="${scale}"` });
        }
        function tickValue(value, min, step) {
            return Number((min + Math.round((value - min) / step) * step).toFixed(8));
        }
        function rangeStep(value, min, step) {
            // A stepped native range immediately rounds any assigned value.
            // Keep an exact manual value until the next slider interaction.
            return value === tickValue(value, min, step) ? String(step) : 'any';
        }
        function numberRow({ id, label, min, max, step, value, unit = '', binding, hidden = false, disabled = false, integer = false }) {
            const attributes = `min="${min}" max="${max}" value="${value}" ${binding}${disabled ? ' disabled' : ''}`;
            // The decimal iPhone keyboard has no minus key.
            const keyboard = min < 0 ? 'text' : integer ? 'numeric' : 'decimal';
            const accessible = html(label + (unit ? ' (' + unit + ')' : ''));
            return `<div id="${id}-row" class="clr-range-row${disabled ? ' clr-is-disabled' : ''}"${hidden ? ' hidden' : ''}>
                <label for="${id}">${html(label)}</label>
                <span class="clr-number-value"><input id="${id}-number" class="clr-number-input" type="number" step="${integer ? '1' : 'any'}"
                    inputmode="${keyboard}" aria-label="${accessible}，手动输入" ${attributes}>${unit ? '<span aria-hidden="true">' + html(unit) + '</span>' : ''}</span>
                <input id="${id}" type="range" step="${rangeStep(value, min, step)}" data-clr-step="${step}" aria-label="${accessible}" ${attributes}>
            </div>`;
        }
        function typeRange(key) {
            const [, min, max, step, unit] = CLGProfileModel.SPECS[key];
            return range('typography', key, TYPO_LABELS[key], min, max, step, unit);
        }
        function select(section, key, label, items) {
            const id = 'clr-' + section + '-' + key;
            return '<div class="clr-control-row"><label for="' + id + '">' + html(label) + '</label>' +
                '<select id="' + id + '" data-clr-section="' + section + '" data-clr-key="' + key + '">' + options(items, profile()[section]?.[key]) + '</select></div>';
        }
        function switchRow(section, key, label, checked, explanation = '') {
            const id = 'clr-' + section + '-' + key;
            return '<div class="clr-control-row"><label for="' + id + '">' + html(label) +
                (explanation ? '<small>' + html(explanation) + '</small>' : '') + '</label>' +
                '<input type="checkbox" role="switch" class="clr-switch" id="' + id + '" data-clr-section="' + section + '" data-clr-key="' + key + '"' + (checked ? ' checked' : '') + '></div>';
        }
        function colorRow(key) {
            const c = COLORS[key];
            return '<button type="button" class="clr-link-row" data-clr-route="color:' + key + '"' + (key === 'shadow' ? ' data-clr-shadow-control="true"' : '') + '>' +
                '<span class="clr-row-copy"><span class="clr-row-label">' + html(c.title) + '</span></span>' +
                '<span class="clr-swatch" data-clr-swatch="' + key + '" style="background-color:' + hex(colorValue(key)) + '"></span>' +
                '<span class="clr-chevron">' + svg('chevron') + '</span></button>';
        }
        function resetButton(section, label) {
            return '<button type="button" class="clr-reset" data-clr-reset="' + section + '">' + html(label) + '</button>';
        }
        function preview() {
            const floor = (number, name, body) => '<div class="clr-sample" data-clr-sample-role="'+(number===13?'user':'character')+'"><div class="clr-sample-meta"><span class="clr-sample-floor">#' + number + '</span><span class="clr-sample-name">' + name + '</span></div><div class="clr-sample-body clr-preview-body">' + body + '</div></div>';
            return '<details class="clr-preview-card"' + (previewOpen ? ' open' : '') + '><summary><span>预览</span><span class="clr-preview-chevron">' + svg('chevron') + '</span></summary>' +
                floor(12, 'Character', '<p>正文，<q>“引号内文字”</q></p><p><strong>正文加粗</strong></p>') +
                floor(13, 'User', '<p><em>正文斜体</em>，<u>下划线文字</u></p>') + '</details>';
        }
        function typeSummary(key) {
            const t = profile().types[key] || {};
            if (t.size == null || t.weight == null) return '正在读取样式';
            if (t.size === 'body' && t.weight === 'body') return '跟随正文';
            const size = t.size === 'body' ? '正文' : t.size + ' px';
            const weight = t.weight === 'body' ? '正文' : t.weight;
            return size + ' · ' + weight;
        }
        function home() {
            const p = profile();
            const iconRow = '<button type="button" class="clr-link-row clr-has-icon" data-clr-route="icons"><span class="clr-row-icon">' + svg('theme') +
                '</span><span class="clr-row-copy"><span class="clr-row-label">主题图标</span></span><span class="clr-trailing-icon" data-clr-icon-preview aria-hidden="true">' +
                CLGThemeIcons.svg(chosenIcon()) + '</span><span class="clr-chevron">' + svg('chevron') + '</span></button>';
            return group(rowLink('主题名称', 'rename', '', 'pencil', profileName(state().mode)) + iconRow) + preview() +
                group(rowLink('文字配色', 'colors', '正文、对白与界面颜色', 'color') +
                    rowLink('文字与排版', 'typography', round(p.typography.bodySize) + ' px · 字重 ' + p.typography.bodyWeight, 'type') +
                    rowLink('玻璃材质', 'glass', '通透、光影与底层', 'glass') +
                    rowLink('壁纸', 'wallpaper', wallpaperSettings().file || '使用酒馆背景', 'wallpaper'));
        }
        function icons() {
            return '<div class="clr-icon-preview-row"><span class="clr-theme-icon-preview" data-clr-icon-preview role="img" aria-label="当前主题按钮图标">' +
                CLGThemeIcons.svg(chosenIcon()) + '</span></div><div class="clr-icon-grid" role="group" aria-label="主题图标">' +
                CLGThemeIcons.keys.map(key => '<button type="button" class="clr-icon-choice" data-clr-theme-icon="' + html(key) + '" aria-label="' + html(CLGThemeIcons.labels[key]) + '" aria-pressed="' + (key === chosenIcon()) + '">' +
                    '<span class="clr-icon-choice-glyph" aria-hidden="true">' + CLGThemeIcons.svg(key) + '</span><span class="clr-icon-check" aria-hidden="true">' + svg('check') + '</span></button>').join('') + '</div>';
        }
        function colors() {
            return preview() + group(['main', 'quote', 'strong', 'em', 'underline'].map(colorRow).join(''), '聊天文字') +
                group(['name', 'userName', 'floor', 'icon'].map(colorRow).join(''), '名称与界面') +
                group(rowLink('文字阴影', 'shadow', '', '', shadowSettings().enabled ? '开启' : '关闭')); 
        }
        function fontRows() {
            const rows=['zh','en'].map(lang=>{
                const value=profile().fonts[lang], id='clr-font-'+lang;
                return '<div class="clr-control-row"><label for="'+id+'">'+(lang==='zh'?'中文字体':'英文字体')+'</label><select id="'+id+'" data-clr-font="'+lang+'">'+options(CLGFonts.items(lang,value),value)+'</select></div>';
            }).join('');
            return group(rows,'字体')+help('预设字体按需加载；导入的字体仅存于当前浏览器。')+'<input id="clr-font-file" type="file" hidden accept=".ttf,.otf,.woff2"><p class="clr-help" id="clr-font-status" role="status" hidden></p>';
        }
        function refreshFontOptions(){
            if(destroyed)return;
            for(const lang of ['zh','en']){
                const el=get('clr-font-'+lang);if(!el)continue;
                const value=profile().fonts[lang];el.innerHTML=options(CLGFonts.items(lang,value),value);
            }
            updateFontStatus();
        }
        function updateFontStatus(){
            const el=get('clr-font-status');if(!el)return;
            const message=fontImportPending?'正在读取字体…':CLGFonts.status(profile().fonts);
            el.textContent=message;el.hidden=!message;
        }
        async function importSelectedFont(el){
            const target=fontTarget,file=el.files?.[0];fontTarget=null;el.value='';
            if(!target||!file||fontImportPending)return;
            fontImportPending=true;localError='';updateLive();
            try{
                const result=await CLGFonts.importFile(file);
                if(!destroyed&&dialog.open&&state().editing&&state().mode===target.mode){
                    await api.change('fonts',target.lang,result.id);
                    refreshFontOptions();
                }
            }catch(e){notifyError(e);}
            finally{fontImportPending=false;if(!destroyed)updateLive();}
        }
        function typography() {
            return preview() + fontRows() + group(typeRange('bodySize') + typeRange('bodyWeight'), '基础排版') +
                group(Object.keys(TYPES).map(key => rowLink(TYPES[key], 'type:' + key, '', '', typeSummary(key))).join(''), '分类文字') +
                group(rowLink('名称与楼层', 'names', profile().floors ? '显示楼层编号' : '隐藏楼层编号') +
                    rowLink('间距与对齐', 'spacing', '行间距、段落、消息与左右留白'), '更多排版') +
                resetButton('typography', '恢复基础排版');
        }
        function names() {
            return preview() + group(typeRange('nameSize') + typeRange('nameWeight'), '角色名称') +
                group(switchRow('profile', 'floors', '显示楼层编号', profile().floors) +
                    typeRange('floorSize') + typeRange('floorWeight') + typeRange('nameFloorGap'), '楼层编号');
        }
        function spacing() {
            return preview() + group(typeRange('lineHeight') + typeRange('paragraphGap') + typeRange('messageGap') + typeRange('letterSpacing'), '间距') +
                group(typeRange('sidePadding') + select('typography', 'textStart', '正文起点', [['name', '与角色名对齐'], ['edge', '靠左通栏']]) +
                    select('typography', 'textAlign', '正文对齐', [['left', '左对齐'], ['justify', '两端对齐']]), '留白与对齐') +
                group(typeRange('contentWidth'), '大屏幕') + help('桌面内容宽度用于宽屏；手机上会以可用屏幕宽度为上限。');
        }
        function typePage(key) {
            const t = profile().types[key] || { size: null, weight: null };
            const pending = t.size == null || t.weight == null;
            const sizeMode = t.size == null ? '' : t.size === 'body' ? 'body' : 'custom';
            const size = typeof t.size === 'number' ? t.size : profile().typography.bodySize;
            const weightMode = t.weight == null ? '' : t.weight === 'body' ? 'body' : 'custom';
            const weight = typeof t.weight === 'number' ? t.weight : profile().typography.bodyWeight;
            return preview() + group(
                '<div class="clr-control-row"><label for="clr-type-size-mode">字号</label><select id="clr-type-size-mode" data-clr-type="' + key + '" data-clr-field="sizeMode">' +
                (t.size == null ? '<option value="" disabled selected>选择方式</option>' : '') +
                options([['body', '跟随正文'], ['custom', '单独调整']], sizeMode) + '</select></div>' +
                numberRow({ id: 'clr-type-size', label: '自定义字号', min: 10, max: 36, step: .5, unit: 'px', value: size,
                    hidden: sizeMode !== 'custom', binding: `data-clr-type="${key}" data-clr-field="size"` }) +
                '<div class="clr-control-row"><label for="clr-type-weight-mode">粗细</label><select id="clr-type-weight-mode" data-clr-type="' + key + '" data-clr-field="weightMode">' +
                (t.weight == null ? '<option value="" disabled selected>选择方式</option>' : '') +
                options([['body', '跟随正文'], ['custom', '单独调整']], weightMode) + '</select></div>' +
                numberRow({ id: 'clr-type-weight', label: '自定义粗细', min: 300, max: 900, step: 50, value: weight,
                    hidden: weightMode !== 'custom', binding: `data-clr-type="${key}" data-clr-field="weight"` }), TYPES[key]) +
                (pending ? help('当前显示效果已保留，可选择跟随正文或单独调整。') : '') +
                '<button type="button" class="clr-reset" data-clr-reset-type="' + key + '">恢复默认设置</button>';
        }
        function shadow() {
            const s = shadowSettings();
            return preview() + group(switchRow('shadow', 'enabled', '文字阴影', s.enabled)) +
                group(colorRow('shadow') + range('shadow', 'strength', '阴影强度', 0, 100, 1, '%', 100, !s.enabled) +
                    range('shadow', 'blur', '柔化程度', 0, 12, .5, 'px', 1, !s.enabled));
        }
        function wallpaper() {
            const value = wallpaperSettings();
            const current = currentWallpaper();
            const url = wallpaperURL(value.file);
            const fitting = ['cover', 'contain', 'stretch', 'center'].includes(value.fitting) ? value.fitting : 'cover';
            return '<figure class="clr-wallpaper-preview" data-clr-wallpaper-fit="' + fitting + '">' +
                (url ? '<img src="' + html(url) + '" alt="当前主题的壁纸预览" decoding="async">' : '<div class="clr-wallpaper-empty">' + svg('wallpaper') + '<span>使用酒馆背景</span></div>') +
                (value.file ? '<figcaption>' + html(value.file) + '</figcaption>' : '') + '</figure>' +
                (current.locked && value.file ? help('当前聊天已锁定背景；这张壁纸会在未锁定背景的聊天中显示。') : '') +
                group(rowLink('选择壁纸', 'wallpaper-picker') + actionRow('使用当前背景', 'current', !validWallpaperFile(current.file)) +
                    (value.file ? select('wallpaper', 'fitting', '显示方式', [['cover', '铺满'], ['contain', '完整显示'], ['stretch', '拉伸'], ['center', '居中']]) : '')) +
                (value.file ? '<button type="button" class="clr-reset" data-clr-wallpaper-action="clear">取消绑定</button>' : '') +
                help('选择后先预览，点击“保存”后绑定到当前主题。');
        }
        function wallpaperPicker() {
            if (wallpaperLoadState === 'idle' || wallpaperLoadState === 'loading')
                return '<div class="clr-wallpaper-state" role="status">正在载入壁纸…</div>';
            if (wallpaperLoadState === 'error')
                return '<div class="clr-wallpaper-state"><p role="alert">' + html(wallpaperLoadError) + '</p><button type="button" class="clr-wallpaper-retry" data-clr-wallpaper-action="reload">重新载入</button></div>';
            if (!wallpaperItems.length)
                return '<div class="clr-wallpaper-state">' + svg('wallpaper') + '<p>还没有可选壁纸</p><p class="clr-help">先在背景管理上传图片，再回到这里选择。</p><button type="button" class="clr-wallpaper-retry" data-clr-wallpaper-action="reload">刷新列表</button></div>';
            return '<div class="clr-wallpaper-grid" role="group" aria-label="选择当前主题壁纸">' + wallpaperItems.map(item =>
                '<button type="button" class="clr-wallpaper-choice" data-clr-wallpaper-file="' + html(item.file) + '" aria-label="' + html(item.file) + '" aria-pressed="' + String(item.file === wallpaperSettings().file) + '">' +
                '<img src="' + html(item.thumbnail || item.url) + '" alt="" loading="lazy" decoding="async"><span class="clr-wallpaper-name">' + html(item.file) + '</span>' +
                '<span class="clr-wallpaper-check" aria-hidden="true">' + svg('check') + '</span></button>').join('') + '</div>' +
                '<button type="button" class="clr-reset" data-clr-wallpaper-action="reload">刷新列表</button>';
        }
        async function loadWallpapers(force = false) {
            if (wallpaperLoadState === 'loading' || (!force && wallpaperLoadState === 'loaded')) return;
            const request = ++wallpaperRequest;
            wallpaperLoadState = 'loading';
            wallpaperLoadError = '';
            if (route() === 'wallpaper-picker' && !get('clg-settings-scroll')?.querySelector('.clr-wallpaper-state')) refresh();
            try {
                if (typeof api.listWallpapers !== 'function') throw new Error('背景列表暂时不可用，请稍后重试。');
                const items = await api.listWallpapers();
                if (destroyed || request !== wallpaperRequest) return;
                wallpaperItems = Array.isArray(items) ? items.filter(item => validWallpaperFile(item?.file) && typeof item.url === 'string') : [];
                wallpaperLoadState = 'loaded';
            } catch (error) {
                if (destroyed || request !== wallpaperRequest) return;
                wallpaperLoadState = 'error';
                wallpaperLoadError = error?.message || '壁纸载入失败，请重试。';
            }
            if (route() === 'wallpaper-picker' || route() === 'wallpaper') refresh();
        }
        function materialSample() {
            return '<div class="clr-material-sample" aria-label="当前玻璃材质预览"><div class="clg-sample-scene" aria-hidden="true"><div class="clr-material-orb"></div></div><div class="clr-material-tile"><span>Clear</span></div></div>';
        }
        function glass() {
            return materialSample() +
                group(colorRow('glass') + range('palette', 'opacity', '玻璃填充', 0, 100, 1, '%', 100) + range('palette', 'blur', '玻璃模糊', 0, 30, 1, 'px'), '基础玻璃') +
                group(rowLink('光学效果', 'optics', profile().optics.enabled ? '边缘折射、柔光与阴影' : '边缘亮度与增强效果') +
                    rowLink('背景与底层', 'layers', '背景遮罩、阅读底层、面板底层'), '材质细节') +
                resetButton('material', '恢复当前主题的材质参数');
        }
        function optics() {
            const enabled = !!profile().optics.enabled;
            return materialSample() + group(switchRow('optics', 'enabled', '增强玻璃效果', enabled), '光学效果') +
                group(colorRow('border') + range('palette', 'borderOpacity', '边缘亮度', 0, 100, 1, '%', 100), '边缘') +
                group(range('optics', 'refraction', '边缘折射', 0, 100, 1, '%', 100, !enabled) +
                    range('optics', 'soft', '曲面柔光', 0, 100, 1, '%', 100, !enabled) +
                    range('optics', 'depth', '悬浮阴影', 0, 100, 1, '%', 100, !enabled), '高级材质') +
                help(enabled ? '100% 对应演示中的折射幅度。滑过玻璃边缘时，壁纸和正文会一起弯曲。' : '打开「增强玻璃效果」后可调节折射、柔光和阴影。');
        }
        function layers() {
            return group(colorRow('veil') + range('palette', 'veilOpacity', '背景遮罩', 0, 80, 1, '%', 100), '整张壁纸') +
                help('背景遮罩覆盖壁纸，聊天区以外也会受到影响。') +
                group(colorRow('reading') + range('palette', 'readingOpacity', '阅读底层', 0, 95, 1, '%', 100), '聊天区域') +
                help('阅读底层只衬在聊天区域下方。') +
                group(colorRow('surface') + range('palette', 'surfaceOpacity', '面板底层', 0, 95, 1, '%', 100), '面板与工具栏') +
                help('底层不透明度越高，背景越不易穿透；可以与玻璃填充分开调节。');
        }
        function rename() {
            return group('<div class="clr-name-editor"><label for="clr-theme-name">主题名称</label>' +
                '<input id="clr-theme-name" type="text" value="' + html(profile().name ?? profileName(state().mode)) + '" maxlength="80" autocomplete="off" spellcheck="false" autocapitalize="off"' + (!(profile().name || '').trim() ? ' aria-invalid="true"' : '') + '>' +
                '</div>', '自定义名称') +
                help('保存后同步到酒馆的 UI 主题列表。完成重命名后，可手动刷新以更新原生主题缓存。') +
                help('名称不能为空或与其他主题重复。');
        }
        function colorEditor(key) {
            const c = COLORS[key];
            const rgb = parseHex(colorValue(key));
            return '<div class="clr-color-hero" style="--clr-editor-color:' + hex(colorValue(key)) + '">' +
                '<label class="clr-color-picker-label" for="clr-color-picker"><span class="clr-color-preview"></span><span>轻点选择颜色</span></label>' +
                '<input type="color" id="clr-color-picker" value="' + hex(colorValue(key)) + '" aria-label="' + html(c.title) + '色盘" data-clr-color="' + key + '"></div>' +
                group('<div class="clr-control-row"><label for="clr-color-hex">HEX</label><input id="clr-color-hex" class="clr-hex-input" type="text" maxlength="7" value="' + hex(colorValue(key)) + '" inputmode="text" autocomplete="off" autocapitalize="characters" spellcheck="false" data-clr-hex="' + key + '"></div>' +
                    '<div class="clr-rgb-row">' + ['R', 'G', 'B'].map((channel, index) => numberRow({ id: 'clr-rgb-' + index,
                        label: channel, min: 0, max: 255, step: 1, integer: true, value: rgb[index], binding: `data-clr-rgb="${index}"` })).join('') + '</div>', '颜色数值') +
                (c.alpha ? group(range('palette', c.alpha, '不透明度', 0, key === 'veil' ? 80 : ['reading', 'surface'].includes(key) ? 95 : 100, 1, '%', 100), '透明度') : '');
        }
        function pageContent() {
            const r = route();
            if (r.startsWith('type:')) return typePage(r.slice(5));
            if (r.startsWith('color:')) return colorEditor(r.slice(6));
            return ({ home, colors, typography, names, spacing, glass, optics, layers, rename, icons, shadow, wallpaper, 'wallpaper-picker': wallpaperPicker }[r] || home)();
        }
        function captureScroll() {
            const scroll = get('clg-settings-scroll');
            if (scroll) stack[stack.length - 1].scroll = scroll.scrollTop;
        }
        function navigate(next, backwards = false) {
            if (busy() || confirmResolve) return;
            if (backwards ? stack.length < 2 : !next || next === route()) return;
            captureScroll();
            if (backwards) {
                if (stack.length > 1) stack.pop();
            } else if (next && next !== route()) stack.push({ route: next, scroll: 0 });
            render(backwards ? 'back' : 'forward');
            get('clr-page-title')?.focus({ preventScroll: true });
            if (route() === 'wallpaper-picker') void loadWallpapers(true);
        }
        function buildShell() {
            motion?.cancel(dialog);
            releaseMotion?.();
            activePage = undefined;
            dialog.classList.add('clg-refined');
            dialog.setAttribute('aria-labelledby', 'clr-page-title');
            dialog.innerHTML = '<div class="clr-sheet-handle" aria-hidden="true"></div>' +
                '<header class="clr-nav"><button type="button" id="clr-back" class="clr-nav-action"></button>' +
                '<div class="clr-nav-caption" aria-hidden="true"></div><button type="button" id="clr-save" class="clr-nav-action clr-save">保存</button></header>' +
                '<div class="clr-page-viewport"><div id="clg-settings-scroll" class="clr-scroll" tabindex="-1"></div><div class="clr-outgoing-layer" aria-hidden="true" inert></div></div>' +
                '<footer class="clr-footer" hidden><p id="clr-status" role="status" hidden></p><p id="clr-error" role="alert" hidden></p></footer>' +
                '<div id="clr-confirm-layer" class="clr-confirm-layer" hidden><section class="clr-confirm-sheet" role="alertdialog" aria-modal="true" aria-labelledby="clr-confirm-title" aria-describedby="clr-confirm-message"><h3 id="clr-confirm-title"></h3><p id="clr-confirm-message"></p><button type="button" id="clr-confirm-yes"></button><button type="button" id="clr-confirm-no">继续编辑</button></section></div>';
            abort?.abort();
            abort = new AbortController();
            const listener = { signal: abort.signal };
            dialog.addEventListener('click', handleClick, listener);
            dialog.addEventListener('input', handleInput, listener);
            dialog.addEventListener('change', handleInput, listener);
            dialog.addEventListener('focusout', event => {
                if (!restoreInvalidNumber(event.target)) return;
                localError = '';
                updateLive();
            }, listener);
            dialog.addEventListener('toggle', event => {
                if (event.target instanceof HTMLDetailsElement && event.target.classList.contains('clr-preview-card') && !event.target.closest('.clr-outgoing-layer')) {
                    previewOpen = event.target.hasAttribute('data-clg-details-target') ? event.target.getAttribute('data-clg-details-target') === 'true' : event.target.open;
                }
            }, { ...listener, capture: true });
            dialog.addEventListener('keydown', handleKey, listener);
            get('clg-settings-scroll').addEventListener('scroll', onScroll, { ...listener, passive: true });
            decorateIDs(dialog);
            releaseMotion = motion?.bind(dialog);
        }
        function decorateIDs(root) {
            // Classes preserve appearance when an inert outgoing snapshot has its
            // IDs removed. There are never two live elements with the same ID.
            for (const node of root.querySelectorAll('[id^="clr-"]')) node.classList.add(node.id);
        }
        function snapshotPage(page) {
            if (!page?.cloneNode) return null;
            const clone = page.cloneNode(true);
            const sourceControls = page.querySelectorAll('input, select, textarea');
            const clonedControls = clone.querySelectorAll('input, select, textarea');
            clonedControls.forEach((node, index) => {
                if (!sourceControls[index]) return;
                node.value = sourceControls[index].value;
                if ('checked' in node) node.checked = sourceControls[index].checked;
            });
            clone.removeAttribute('id');
            clone.setAttribute('aria-hidden', 'true');
            clone.setAttribute('inert', '');
            for (const node of clone.querySelectorAll('[id]')) node.removeAttribute('id');
            for (const node of clone.querySelectorAll('[aria-invalid], .clg-pressed')) {
                node.removeAttribute('aria-invalid'); node.classList.remove('clg-pressed');
            }
            return clone;
        }
        function render(direction = '') {
            if (destroyed || renderInProgress) return;
            renderInProgress = true;
            try {
                if (!get('clg-settings-scroll')) buildShell();
                const scroll = get('clg-settings-scroll');
                const viewport = dialog.querySelector('.clr-page-viewport');
                const outgoing = dialog.querySelector('.clr-outgoing-layer');
                const previousScroll = scroll.scrollTop;
                const previousFocus = dialog.ownerDocument?.activeElement;
                const focusWasInPage = activePage?.contains(previousFocus);
                const previousID = previousFocus?.id;
                motion?.cancel(viewport);
                const snapshot = direction ? snapshotPage(activePage) : null;
                const revision = ++renderRevision;
                const previousProgress = dialog.style.getPropertyValue('--clr-title-progress');
                const profiles = ['home','colors','typography','glass'].includes(route()) ? '<div class="clr-profiles" role="group" aria-label="选择外观主题"><button type="button" data-clr-mode="light"></button><button type="button" data-clr-mode="dark"></button></div>' : '';
                const context = '<div class="clr-context">' + (route() === 'home' ? '<span>正在编辑 ·</span>' : '') + '<strong id="clr-current-name"'+(profiles&&route()!=='home'?' hidden':'')+'></strong><span id="clr-dirty"></span></div>';
                activePage = undefined;
                scroll.innerHTML = '<main class="clr-page"><h2 id="clr-page-title" tabindex="-1">' + html(title(route())) + '</h2>' + profiles + context + pageContent() + '</main>';
                activePage = scroll.querySelector('.clr-page');
                decorateIDs(activePage);
                const parentLabel = stack.length === 1 ? '设置' : stack.length === 2 ? '外观' : '返回';
                get('clr-back').innerHTML = svg('back') + '<span>' + parentLabel + '</span>';
                get('clr-back').setAttribute('aria-label', stack.length === 1 ? '返回设置' : '返回' + title(stack[stack.length - 2].route));
                dialog.querySelector('.clr-nav-caption').textContent = title(route());
                scroll.scrollTop = stack[stack.length - 1].scroll;
                updateLive();
                updateScrollTitle();
                motion?.refresh(dialog);
                if (snapshot && outgoing && motion?.pages) {
                    outgoing.replaceChildren(snapshot);
                    outgoing.style.setProperty('--clr-title-progress', previousProgress || '0');
                    snapshot.style.marginTop = -previousScroll + 'px';
                    outgoing.hidden = false;
                    const transition = motion.pages(viewport, { outgoing, incoming: scroll, direction, cleanup: () => {
                        outgoing.replaceChildren(); outgoing.hidden = true;
                    } });
                    pageTransition = transition;
                    void transition.catch(error => { if (!destroyed && revision === renderRevision) notifyError(error); }).finally(() => {
                        if (pageTransition !== transition) return;
                        pageTransition = undefined;
                        if (refreshPending && !destroyed) { refreshPending = false; refresh(); }
                    });
                }
                if (focusWasInPage && !direction && dialog.open) (get(previousID) || get('clr-page-title'))?.focus({ preventScroll: true });
            } finally { renderInProgress = false; }
        }
        function updateLive() {
            if (destroyed || !get('clr-current-name')) return;
            const s = state();
            const dirty = !!(s.dirty || s.modeDirty);
            const saving = !!s.saving || savePending;
            updateFontStatus();
            get('clr-current-name').textContent = profileName(s.mode);
            get('clr-current-name').title = profileName(s.mode);
            get('clr-dirty').textContent = saving ? '保存中…' : dirty ? '未保存' : '';
            get('clr-dirty').classList.toggle('clr-dirty-active', dirty);
            for (const button of liveAll('[data-clr-mode]')) {
                button.textContent = profileName(button.dataset.clrMode);
                button.title = profileName(button.dataset.clrMode);
                button.setAttribute('aria-pressed', String(button.dataset.clrMode === s.mode));
            }
            get('clr-save').textContent = saving ? '保存中…' : '保存';
            get('clr-status').textContent = s.status || '';
            get('clr-status').hidden = !s.status;
            const error = localError || s.error || '';
            get('clr-error').hidden = !error;
            get('clr-error').textContent = error;
            dialog.querySelector('.clr-footer').hidden = !s.status && !error;
            const current = s.profiles[s.mode];
            for (const el of liveAll('button, input, select')) {
                if (el.closest('#clr-confirm-layer')) continue;
                const gated = (el.dataset.clrSection === 'optics' && el.dataset.clrKey !== 'enabled' && !current.optics.enabled) ||
                    ((el.dataset.clrSection === 'shadow' && el.dataset.clrKey !== 'enabled' || el.dataset.clrShadowControl) && !current.shadow?.enabled) ||
                    el.dataset.clrUnavailable === 'true';
                if (gated) restoreInvalidNumber(el);
                el.disabled = saving || fontImportPending || gated;
                if (gated) el.closest('.clr-range-row')?.classList.add('clr-is-disabled');
                else el.closest('.clr-range-row')?.classList.remove('clr-is-disabled');
            }
            get('clr-save').disabled = saving || fontImportPending || !dirty || !!dialog.querySelector('[aria-invalid="true"]');
            for (const el of liveAll('[data-clr-theme-icon]')) el.setAttribute('aria-pressed', String(el.dataset.clrThemeIcon === chosenIcon()));
            for (const el of liveAll('[data-clr-icon-preview]')) el.innerHTML = CLGThemeIcons.svg(chosenIcon());
            updatePreview();
            updateMaterialPreview();
            adoptTypeDefaults();
            motion?.refresh(dialog);
        }
        function updatePreview() {
            const p = profile();
            const t = p.typography;
            for (const sample of liveAll('.clr-sample')) {
                sample.style.setProperty('--clr-preview-name-size', t.nameSize + 'px');
                sample.style.setProperty('--clr-preview-message-gap', t.messageGap + 'px');
                sample.style.setProperty('--clr-preview-body-size', t.bodySize + 'px');
                sample.style.setProperty('--clr-preview-weight', t.bodyWeight);
                sample.style.setProperty('--clr-preview-line', t.lineHeight);
                sample.style.setProperty('--clr-preview-paragraph', t.paragraphGap + 'px');
                sample.style.setProperty('--clr-preview-letter', t.letterSpacing + 'px');
                sample.style.setProperty('--clr-preview-padding', t.sidePadding + 'px');
                sample.style.setProperty('--clr-preview-name-gap', t.nameFloorGap + 'px');
                sample.style.setProperty('--clr-preview-floor-size', t.floorSize + 'px');
                sample.classList.toggle('clr-no-floors', !p.floors);
                sample.style.color = colorRgba(p.palette.main, p.palette.mainOpacity ?? 1);
                sample.querySelector('.clr-sample-floor').style.cssText = 'font-size:' + t.floorSize + 'px;font-weight:' + t.floorWeight + ';color:' + colorRgba(p.palette.floor,p.palette.floorOpacity);
                const nameKey = sample.dataset.clrSampleRole === 'user' ? 'userName' : 'name';
                sample.querySelector('.clr-sample-name').style.cssText = 'font-size:' + t.nameSize + 'px;font-weight:' + t.nameWeight + ';color:' + colorRgba(p.palette[nameKey],p.palette[nameKey+'Opacity']);
                const body = sample.querySelector('.clr-sample-body');
                body.style.gridColumn = t.textStart === 'edge' || !p.floors ? '1 / -1' : '2';
                body.style.textAlign = t.textAlign === 'justify' ? 'justify' : 'left';
                body.style.textShadow = CLGAppearanceCodec.shadowValue(p);
                for (const [key, selector] of Object.entries({ quote: 'q', em: 'em', strong: 'strong', underline: 'u' })) {
                    const node = sample.querySelector(selector);
                    if (!node) continue;
                    const style = p.types[key] || {};
                    node.style.fontSize = style.size == null ? '' : (style.size === 'body' ? t.bodySize : style.size) + 'px';
                    node.style.fontWeight = style.weight == null ? '' : style.weight === 'body' ? String(t.bodyWeight) : String(style.weight);
                    node.style.color = p.palette[key] ? colorRgba(p.palette[key], p.palette[key + 'Opacity'] ?? 1) : '';
                }
            }
        }
        function readTypeDefaults() {
            const sample = liveAll('.clr-preview-card')[0];
            const view = dialog.ownerDocument?.defaultView || globalThis;
            if (!sample || typeof view.getComputedStyle !== 'function') return null;
            const t = profile().typography;
            const values = {};
            for (const [key, selector] of Object.entries({ quote: 'q', em: 'em', strong: 'strong', underline: 'u' })) {
                const node = sample.querySelector(selector);
                if (!node) continue;
                const computed = view.getComputedStyle(node);
                const size = parseFloat(computed.fontSize);
                const weight = computed.fontWeight === 'normal' ? 400 : computed.fontWeight === 'bold' ? 700 :
                    computed.fontWeight === 'bolder' ? (t.bodyWeight < 350 ? 400 : t.bodyWeight < 550 ? 700 : 900) : parseFloat(computed.fontWeight);
                const value = {};
                if (Number.isFinite(size) && size >= 10 && size <= 36)
                    value.size = Math.abs(size - t.bodySize) < .01 ? 'body' : size;
                if (Number.isFinite(weight) && weight >= 300 && weight <= 900)
                    value.weight = Math.abs(weight - t.bodyWeight) < .01 ? 'body' : weight;
                if (Object.keys(value).length) values[key] = value;
            }
            return Object.keys(values).length ? values : null;
        }
        function adoptTypeDefaults() {
            if (adoptingTypes || busy() || typeof api.adoptTypeDefaults !== 'function') return;
            if (!Object.values(profile().types).some(value => value?.size == null || value?.weight == null)) return;
            const effectiveTypes = readTypeDefaults();
            if (!effectiveTypes) return;
            adoptingTypes = true;
            try {
                if (!api.adoptTypeDefaults(effectiveTypes) || adoptionRenderPending) return;
                // Adoption updates the clean model baseline. Refresh once outside
                // the current render so controls never claim an inherited null is fixed.
                adoptionRenderPending = true;
                queueMicrotask(() => {
                    adoptionRenderPending = false;
                    if (!destroyed) refresh();
                });
            } finally { adoptingTypes = false; }
        }
        function updateMaterialPreview() {
            const tile = dialog.querySelector('#clg-settings-scroll .clr-material-tile');
            if (!tile) return;
            const p = profile();
            clgPlatform.refresh();
            tile.style.backgroundColor = colorRgba(p.palette.glass, p.palette.opacity);
            tile.style.borderColor = colorRgba(p.palette.border, p.palette.borderOpacity);
            tile.style.backdropFilter = 'blur(' + p.palette.blur + 'px) saturate(135%)';
            tile.style.webkitBackdropFilter = 'blur(' + p.palette.blur + 'px) saturate(135%)';
            const rim = number(p.palette.borderOpacity);
            const soft = number(p.optics.soft) * Math.min(1, rim * 1.8);
            tile.style.backgroundImage = p.optics.enabled ?
                'linear-gradient(145deg,rgba(255,255,255,' + soft * .32 + '),transparent 30%,transparent 72%,rgba(255,255,255,' + soft * .14 + '))' : '';
            tile.style.boxShadow = p.optics.enabled ?
                'inset 0 1px 1px rgba(255,255,255,' + rim + '),inset 0 -1px 2px rgba(255,255,255,' + rim * .45 + '),0 2px 4px rgba(0,0,0,' + number(p.optics.depth) * .18 + '),0 8px 22px rgba(0,0,0,' + number(p.optics.depth) * .35 + ')' : '';
        }
        function onScroll() {
            if (scrollFrame != null) return;
            if (typeof view.requestAnimationFrame !== 'function') { updateScrollTitle(); return; }
            scrollFrame = view.requestAnimationFrame(() => { scrollFrame = undefined; if (!destroyed) updateScrollTitle(); });
        }
        function updateScrollTitle() {
            const scroll = get('clg-settings-scroll');
            if (!scroll) return;
            const progress = Math.max(0, Math.min(1, (scroll.scrollTop - 8) / 46));
            dialog.style.setProperty('--clr-title-progress', String(progress));
            dialog.classList.toggle('clr-scrolled', progress > .5);
        }
        function notifyError(error) {
            localError = error?.message || String(error || '操作未完成，请重试。');
            updateLive();
        }
        function invoke(callback) {
            try {
                const result = callback();
                if (result && typeof result.then === 'function') result.catch(notifyError);
                return result;
            } catch (error) { notifyError(error); return undefined; }
        }
        async function handleClick(event) {
            const summary = event.target.closest('summary');
            if (summary?.parentElement?.classList.contains('clr-preview-card')) {
                if (summary.closest('.clr-outgoing-layer')) return;
                event.preventDefault();
                if (busy() || confirmResolve) return;
                previewOpen = !previewOpen;
                if (motion?.details) void motion.details(summary.parentElement, previewOpen).catch(notifyError);
                else summary.parentElement.open = previewOpen;
                return;
            }
            const el = event.target.closest('button');
            if (!el || !dialog.contains(el) || el.disabled || el.closest('.clr-outgoing-layer')) return;
            if (el.id === 'clr-confirm-no' || el.id === 'clr-confirm-yes') {
                settleConfirm(el.id === 'clr-confirm-yes'); return;
            }
            if (confirmResolve) return;
            if (busy()) return;
            if (el.id === 'clr-back') {
                if (stack.length > 1) navigate(null, true);
                else invoke(() => api.backToSettings());
                return;
            }
            if (el.id === 'clr-save') {
                if (dialog.querySelector('[aria-invalid="true"]')) return;
                localError = '';
                savePending = true;
                updateLive();
                try {
                    const result = invoke(() => api.save());
                    if (result?.then) await result.catch(() => {});
                    if (!state().dirty && !state().modeDirty && !state().error && !localError && motion?.feedback) void motion.feedback(get('clr-save'), { kind: 'saved' }).catch(notifyError);
                } finally {
                    savePending = false;
                    if (!destroyed) updateLive();
                }
                return;
            }
            if (el.dataset.clrThemeIcon) {
                if (CLGThemeIcons.keys.includes(el.dataset.clrThemeIcon)) invoke(() => api.setIcon(el.dataset.clrThemeIcon));
                updateLive();
                return;
            }
            if (el.dataset.clrWallpaperFile) {
                const file = el.dataset.clrWallpaperFile;
                if (!wallpaperItems.some(item => item.file === file)) return;
                try {
                    await api.setWallpaper({ file, fitting: wallpaperSettings().fitting || 'cover' });
                    localError = '';
                    navigate(null, true);
                } catch (error) { notifyError(error); }
                return;
            }
            if (el.dataset.clrWallpaperAction) {
                const action = el.dataset.clrWallpaperAction;
                if (action === 'reload') { void loadWallpapers(true); return; }
                const current = currentWallpaper();
                if (action === 'current' && !validWallpaperFile(current.file)) {
                    notifyError('请先在背景管理中选择一张已上传的壁纸。'); return;
                }
                try {
                    if (typeof api.setWallpaper !== 'function') throw new Error('壁纸设置尚未就绪。');
                    await api.setWallpaper(action === 'clear' ? { file: null, fitting: wallpaperSettings().fitting } :
                        { file: current.file, fitting: current.fitting || 'cover' });
                    localError = '';
                    refresh();
                } catch (error) { notifyError(error); }
                return;
            }
            if (el.dataset.clrRoute) { navigate(el.dataset.clrRoute); return; }
            if (el.dataset.clrMode) {
                localError = '';
                captureScroll();
                const result = invoke(() => api.selectMode(el.dataset.clrMode));
                if (result?.then) await result.catch(() => {});
                render();
                return;
            }
            if (el.dataset.clrReset) {
                const which = el.dataset.clrReset;
                const accepted = await confirm({
                    title: '恢复当前主题的默认值？',
                    message: '只修改当前主题的' + (which === 'material' ? '材质参数' : '基础排版') + '。需要点击“保存”才会写入存档。',
                    confirmLabel: '恢复默认',
                });
                if (accepted) { invoke(() => api.reset(which)); refresh(); }
                return;
            }
            if (el.dataset.clrResetType) {
                const type = el.dataset.clrResetType;
                const accepted = await confirm({ title: '恢复默认设置？', message: type === 'strong' ? '字号跟随正文，粗细恢复为当前正文对应的粗体。' : '这类文字的字号与粗细将跟随正文。', confirmLabel: '恢复默认' });
                if (accepted) {
                    const bodyWeight = profile().typography.bodyWeight;
                    const weight = type === 'strong' ? (bodyWeight < 350 ? 400 : bodyWeight < 550 ? 700 : 900) : 'body';
                    invoke(() => { api.changeType(type, 'size', 'body'); api.changeType(type, 'weight', weight); });
                    refresh();
                }
            }
        }
        function syncNumberRow(row, value, source) {
            const slider = row.querySelector('input[type="range"]');
            const field = row.querySelector('.clr-number-input');
            slider.step = rangeStep(value, Number(slider.min), Number(slider.dataset.clrStep));
            slider.value = String(value);
            if (field !== source) field.value = String(value);
            field.removeAttribute('aria-invalid');
        }
        function restoreInvalidNumber(field) {
            if (!field.matches?.('.clr-number-input[aria-invalid="true"]')) return false;
            const row = field.closest('.clr-range-row');
            syncNumberRow(row, row.querySelector('input[type="range"]').valueAsNumber);
            return true;
        }
        function handleNumberInput(el) {
            const row = el.closest('.clr-range-row');
            const { clrType, clrField, clrSection, clrKey, clrScale, clrRgb } = el.dataset;
            let value = el.valueAsNumber;
            if (!Number.isFinite(value) || !el.validity.valid) {
                el.setAttribute('aria-invalid', 'true');
                localError = `请输入 ${el.min} 至 ${el.max} 的${clrRgb === undefined ? '数值' : '整数'}。`;
                updateLive();
                return;
            }
            if (el.type === 'range' && el.step === 'any') value = tickValue(value, Number(el.min), Number(el.dataset.clrStep));
            if (clrRgb !== undefined) {
                const key = route().slice(6);
                const channels = parseHex(colorValue(key));
                channels[Number(clrRgb)] = value;
                const color = '#' + channels.map(n => n.toString(16).padStart(2, '0')).join('').toUpperCase();
                invoke(() => setColor(key, color));
                syncColorEditor(key, el);
            } else {
                if (clrType) invoke(() => api.changeType(clrType, clrField, value));
                else invoke(() => api.change(clrSection, clrKey, value / number(clrScale, 1)));
                syncNumberRow(row, value, el);
            }
            updateLive();
        }
        function handleInput(event) {
            const el = event.target;
            if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement) || busy() || confirmResolve) return;
            if(event.type==='change'&&el.id==='clr-font-file'){void importSelectedFont(el);return;}
            if(event.type==='change'&&el.dataset.clrFont){
                const lang=el.dataset.clrFont;
                if(el.value==='import'){
                    fontTarget={lang,mode:state().mode};el.value=profile().fonts[lang];get('clr-font-file')?.click();return;
                }
                localError='';invoke(()=>api.change('fonts',lang,el.value));updateLive();return;
            }
            const immediate = el instanceof HTMLInputElement && ['range', 'text', 'number', 'color'].includes(el.type);
            if (event.type !== (immediate ? 'input' : 'change')) return;
            localError = '';
            if (el.matches('.clr-number-input, input[data-clr-step]')) { handleNumberInput(el); return; }
            if (el.id === 'clr-theme-name') {
                invoke(() => api.rename(el.value));
                el.setAttribute('aria-invalid', String(!el.value.trim()));
                updateLive(); return;
            }
            if (el.dataset.clrColor || el.dataset.clrHex) {
                const key = el.dataset.clrColor || el.dataset.clrHex;
                const value = el.value.startsWith('#') ? el.value : '#' + el.value;
                const valid = /^#[0-9a-f]{6}$/i.test(value);
                el.setAttribute('aria-invalid', String(!valid));
                if (valid) {
                    invoke(() => setColor(key, value.toUpperCase()));
                    syncColorEditor(key, el);
                } else localError = '请输入六位 HEX 色值，例如 #AABBCC。';
                updateLive(); return;
            }
            if (el.dataset.clrType) {
                const type = el.dataset.clrType;
                const field = el.dataset.clrField;
                const target = field === 'sizeMode' ? 'size' : 'weight';
                const previous = profile().types[type]?.[target];
                const typography = profile().typography;
                const measured = readTypeDefaults()?.[type]?.[target];
                const base = target === 'size' ? typography.bodySize : typography.bodyWeight;
                const fallback = typeof measured === 'number' ? measured : measured === 'body' ? base :
                    target === 'weight' && type === 'strong' && previous == null ?
                        (typography.bodyWeight < 350 ? 400 : typography.bodyWeight < 550 ? 700 : 900) : base;
                const value = el.value === 'body' ? 'body' : typeof previous === 'number' ? previous : fallback;
                invoke(() => api.changeType(type, target, value));
                const row = get('clr-type-' + target + '-row');
                row.hidden = el.value !== 'custom';
                const normalized = profile().types[type]?.[target];
                syncNumberRow(row, typeof normalized === 'number' ? normalized : base);
                updateLive(); return;
            }
            if (el.dataset.clrSection) {
                const section = el.dataset.clrSection;
                const key = el.dataset.clrKey;
                const value = el.type === 'checkbox' ? el.checked : el.value;
                if (section === 'profile' && key === 'floors') invoke(() => api.setFloors(value));
                else if (section === 'wallpaper' && key === 'fitting') {
                    invoke(() => api.setWallpaper({ ...wallpaperSettings(), fitting: value }));
                    const preview = dialog.querySelector('.clr-wallpaper-preview');
                    if (preview) preview.dataset.clrWallpaperFit = wallpaperSettings().fitting;
                }
                else invoke(() => api.change(section, key, value));
                updateLive();
            }
        }
        function syncColorEditor(key, source) {
            const value = hex(colorValue(key));
            const rgb = parseHex(value);
            const input = get('clr-color-picker');
            const hexInput = get('clr-color-hex');
            if (input && input !== source) input.value = value;
            if (hexInput && hexInput !== source) { hexInput.value = value; hexInput.removeAttribute('aria-invalid'); }
            rgb.forEach((channel, index) => syncNumberRow(get('clr-rgb-' + index + '-row'), channel, source));
            dialog.querySelector('.clr-color-hero')?.style.setProperty('--clr-editor-color', value);
        }
        function confirm({ title: caption, message, confirmLabel = '放弃修改' }) {
            if (confirmResolve) settleConfirm(false, true);
            confirmReturnFocus = document.activeElement;
            get('clr-confirm-title').textContent = caption;
            get('clr-confirm-message').textContent = message;
            get('clr-confirm-yes').textContent = confirmLabel;
            get('clr-confirm-layer').hidden = false;
            confirmClosing = false;
            const result = new Promise(resolve => { confirmResolve = resolve; });
            if (motion) void motion.show(dialog.querySelector('.clr-confirm-sheet'), { kind: 'prompt' }).catch(notifyError);
            get('clr-confirm-no').focus({ preventScroll: true });
            return result;
        }
        function settleConfirm(accepted, immediate = false) {
            if (confirmClosing && !immediate) return;
            const resolve = confirmResolve;
            const returnFocus = confirmReturnFocus;
            const sheet = dialog.querySelector('.clr-confirm-sheet');
            const finish = () => {
                get('clr-confirm-layer').hidden = true;
                if (confirmResolve === resolve) { confirmResolve = undefined; confirmReturnFocus = undefined; confirmClosing = false; }
                resolve?.(accepted);
                if (!destroyed && returnFocus?.isConnected && !returnFocus.closest('[inert], [hidden], dialog:not([open])')) returnFocus.focus({ preventScroll: true });
            };
            confirmClosing = true;
            if (!motion || immediate) { motion?.cancel(sheet); finish(); }
            else void motion.hide(sheet, { kind: 'prompt', hide: finish }).catch(error => { finish(); notifyError(error); });
        }
        function handleKey(event) {
            const slider = event.target;
            if (slider.matches?.('input[type="range"][step="any"]') && !busy() && !confirmResolve) {
                const rtl = view.getComputedStyle(slider).direction === 'rtl';
                const direction = { ArrowUp: 1, ArrowDown: -1, ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 }[event.key];
                if (direction) {
                    event.preventDefault();
                    const min = Number(slider.min), step = Number(slider.dataset.clrStep);
                    const index = (slider.valueAsNumber - min) / step;
                    const next = direction > 0 ? Math.floor(index) + 1 : Math.ceil(index) - 1;
                    slider.step = String(step);
                    slider.value = String(min + next * step);
                    slider.dispatchEvent(new Event('input', { bubbles: true }));
                    return;
                }
            }
            if (confirmResolve) {
                if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); settleConfirm(false); }
                if (event.key === 'Tab') {
                    const yes = get('clr-confirm-yes');
                    const no = get('clr-confirm-no');
                    if (event.shiftKey && document.activeElement === yes) { event.preventDefault(); no.focus(); }
                    if (!event.shiftKey && document.activeElement === no) { event.preventDefault(); yes.focus(); }
                }
            }
        }
        function refresh() {
            if (pageTransition) { refreshPending = true; return; }
            captureScroll(); render();
        }
        function open() {
            if (destroyed && ownsMotion && typeof createCLGMotionController === 'function') motion = createCLGMotionController({ reducedMotion: () => !!api.reducedMotion?.(), view });
            destroyed = false;
            if (confirmResolve) settleConfirm(false, true);
            localError = '';
            motion?.sync();
            motion?.cancel(dialog);
            pageTransition = undefined;
            refreshPending = false;
            stack = [{ route: 'home', scroll: 0 }];
            void CLGFonts.list().then(refreshFontOptions).catch(()=>{});
            if (!get('clr-save') || abort?.signal.aborted) buildShell();
            render();
            // The host opens the dialog immediately after this method returns.
            // Re-read computed defaults once it is visible, if necessary.
            queueMicrotask(() => { if (!destroyed) updateLive(); });
        }
        function destroy() {
            destroyed = true;
            if (confirmResolve) settleConfirm(false, true);
            wallpaperRequest++;
            if (wallpaperLoadState === 'loading') wallpaperLoadState = 'idle';
            abort?.abort();
            releaseMotion?.(); releaseMotion = undefined;
            motion?.cancel(dialog);
            if (ownsMotion) motion?.destroy();
            if (scrollFrame != null) view.cancelAnimationFrame?.(scrollFrame);
            scrollFrame = undefined;
            activePage = undefined;
            pageTransition = undefined;
            refreshPending = false;
            dialog.classList.remove('clg-refined', 'clr-scrolled');
        }
        buildShell();
        return { open, refresh, destroy, confirm, showError: notifyError, updateLive, readTypeDefaults, updateFontStatus };
    }
    return createRefinedUI;
})();


/* MODULE: home-controller.js */
/* Clear Refined · progressive enhancement of the native welcome screen.
 * Verified against SillyTavern release public/scripts/welcome-screen.js and
 * public/scripts/templates/welcomePanel.html. Native action nodes stay put;
 * their own click handlers retain pin, rename, delete and confirmation logic.
 */
function createCLGHomeController({ context }) {
    const doc = document;
    const win = doc.defaultView || window;
    const records = new Map();
    const actionKinds = ['pinChat', 'renameChat', 'deleteChat'];
    const fallbackLabels = { pinChat: '置顶聊天', renameChat: '重命名聊天', deleteChat: '删除聊天' };
    let running = false;
    let generation = 0;
    let scheduled = false;
    let chat = null;
    let panel = null;
    let handoffPanel = null;
    let chatObserver = null;
    let panelObserver = null;
    let open = null;
    let menuSequence = 0;
    let hadHomeClass = false;

    function getContext() {
        try { return typeof context === 'function' ? context() : context; }
        catch { return null; }
    }
    function hasId(value) { return value !== undefined && value !== null && value !== '' && value !== false; }
    function noActiveChat() {
        const current = getContext();
        if (!current || hasId(current.characterId) || hasId(current.groupId)) return false;
        try {
            if (typeof current.getCurrentChatId === 'function' && hasId(current.getCurrentChatId())) return false;
        } catch { return false; }
        return true;
    }
    function isVisible(node) {
        if (!node?.isConnected || node.hidden || node.closest('[hidden], [inert]')) return false;
        const style = win.getComputedStyle(node);
        return style.display !== 'none' && style.visibility !== 'hidden' && node.getClientRects().length > 0;
    }
    function focus(node) {
        if (!node?.isConnected || node.disabled) return;
        try { node.focus({ preventScroll: true }); } catch { node.focus(); }
    }
    function scheduleRefresh() {
        if (!running || scheduled) return;
        scheduled = true;
        const stamp = generation;
        Promise.resolve().then(() => {
            if (!running || stamp !== generation) return;
            scheduled = false;
            refresh();
        });
    }
    function kindFor(button) { return actionKinds.find(kind => button.classList.contains(kind)); }
    function nativeButtons(container) {
        return Array.from(container.querySelectorAll('button')).filter(button =>
            kindFor(button) && !button.hidden && button.getAttribute('aria-hidden') !== 'true' && button.style.display !== 'none');
    }
    function labelFor(button) {
        return button.getAttribute('aria-label')?.trim() || button.getAttribute('title')?.trim()
            || button.textContent.trim() || fallbackLabels[kindFor(button)];
    }
    function disabled(button) { return button.disabled || button.getAttribute('aria-disabled') === 'true'; }
    function addIcon(parent, kind) {
        const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('focusable', 'false');
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', '1.65');
        svg.setAttribute('stroke-linecap', 'round');
        svg.setAttribute('stroke-linejoin', 'round');
        const shapes = {
            pinChat: '<path d="m15 3 6 6-3 1-4 4v4l-3-3-6 6 6-6-3-3h4l4-4z"/>',
            renameChat: '<path d="M14 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-9M16 3l5 5-9 9-5 1 1-5zM14 5l5 5"/>',
            deleteChat: '<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/>',
            more: '<circle cx="5" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.5" fill="currentColor" stroke="none"/>',
        };
        svg.innerHTML = shapes[kind] || shapes.more; // Constant paths, never native/user HTML.
        parent.append(svg);
    }

    function closeMenu({ restoreFocus = false } = {}) {
        if (!open) return;
        const previous = open;
        open = null;
        previous.record.more.setAttribute('aria-expanded', 'false');
        previous.record.more.removeAttribute('aria-controls');
        previous.menu.remove();
        if (restoreFocus && isVisible(previous.record.more)) focus(previous.record.more);
    }
    function positionMenu() {
        if (!open) return;
        if (!isVisible(open.record.more)) { closeMenu(); return; }
        const viewport = win.visualViewport;
        const viewLeft = viewport?.offsetLeft || 0;
        const viewTop = viewport?.offsetTop || 0;
        const viewWidth = viewport?.width || doc.documentElement.clientWidth;
        const viewHeight = viewport?.height || doc.documentElement.clientHeight;
        const anchor = open.record.more.getBoundingClientRect();
        const menu = open.menu;
        menu.style.maxHeight = Math.max(44, viewHeight - 24) + 'px';
        const bounds = menu.getBoundingClientRect();
        const left = Math.min(Math.max(viewLeft + 12, anchor.right - bounds.width), Math.max(viewLeft + 12, viewLeft + viewWidth - bounds.width - 12));
        let top = anchor.bottom + 8;
        if (top + bounds.height > viewTop + viewHeight - 12) top = anchor.top - bounds.height - 8;
        top = Math.max(viewTop + 12, Math.min(top, viewTop + viewHeight - bounds.height - 12));
        menu.style.left = Math.round(left) + 'px';
        menu.style.top = Math.round(top) + 'px';
    }
    function openMenu(record, last = false) {
        if (!running || !record.more.isConnected) return;
        if (open?.record === record) { closeMenu({ restoreFocus: true }); return; }
        closeMenu();
        const buttons = nativeButtons(record.container);
        if (!buttons.length) { disposeRecord(record); return; }
        const menu = doc.createElement('div');
        menu.className = 'clg-home-action-menu clg-ui clg-glass';
        menu.id = 'clg-home-action-menu-' + (++menuSequence);
        menu.setAttribute('role', 'menu');
        menu.setAttribute('aria-label', '聊天操作');
        menu.style.visibility = 'hidden';
        const entries = [];
        for (const original of buttons) {
            const kind = kindFor(original);
            const item = doc.createElement('button');
            item.type = 'button';
            item.className = 'clg-home-action';
            item.setAttribute('role', kind === 'pinChat' ? 'menuitemcheckbox' : 'menuitem');
            if (kind === 'pinChat') item.setAttribute('aria-checked', String(original.classList.contains('active')));
            item.tabIndex = -1;
            item.disabled = disabled(original);
            addIcon(item, kind);
            const label = doc.createElement('span');
            label.className = 'clg-home-action-label';
            label.textContent = labelFor(original);
            item.append(label);
            if (kind === 'pinChat' && original.classList.contains('active')) {
                const check = doc.createElement('span');
                check.className = 'clg-home-action-check';
                check.setAttribute('aria-hidden', 'true');
                check.textContent = '✓';
                item.append(check);
            }
            item.addEventListener('click', event => {
                event.preventDefault();
                event.stopPropagation();
                if (!running || !original.isConnected || !record.row.contains(original) || disabled(original)) {
                    closeMenu({ restoreFocus: true });
                    scheduleRefresh();
                    return;
                }
                // Restore the trigger before native code opens a popup, so its
                // own focus return target is a live control, not this removed item.
                closeMenu({ restoreFocus: true });
                original.click();
            });
            menu.append(item);
            entries.push(item);
        }
        menu.addEventListener('click', event => event.stopPropagation());
        menu.addEventListener('keydown', event => {
            if (!open || open.menu !== menu) return;
            const enabled = entries.filter(item => !item.disabled);
            let next = enabled.indexOf(doc.activeElement);
            if (event.key === 'ArrowDown') next = (next + 1) % enabled.length;
            else if (event.key === 'ArrowUp') next = (next - 1 + enabled.length) % enabled.length;
            else if (event.key === 'Home') next = 0;
            else if (event.key === 'End') next = enabled.length - 1;
            else if (event.key === 'Tab') { closeMenu({ restoreFocus: true }); return; }
            else return;
            event.preventDefault();
            event.stopPropagation();
            if (enabled[next]) focus(enabled[next]);
        });
        doc.body.append(menu);
        open = { menu, record, entries, originals: buttons };
        record.more.setAttribute('aria-expanded', 'true');
        record.more.setAttribute('aria-controls', menu.id);
        positionMenu();
        if (!open) return;
        menu.style.removeProperty('visibility');
        const enabled = entries.filter(item => !item.disabled);
        const first = last ? enabled[enabled.length - 1] : enabled[0];
        if (first) { first.tabIndex = 0; focus(first); }
    }
    function disposeRecord(record) {
        if (open?.record === record) closeMenu();
        record.more.remove();
        if (!record.hadReadyClass) record.container.classList.remove('clg-home-actions-ready');
        for (const [button, hadClass] of record.originals) {
            if (!hadClass) button.classList.remove('clg-home-action-proxied');
        }
        records.delete(record.row);
    }
    function enhance(row) {
        const container = row.querySelector('.chatActions');
        if (!container) return;
        const originals = nativeButtons(container);
        const old = records.get(row);
        if (old) {
            const unchanged = old.container === container && old.more.isConnected && old.originals.size === originals.length
                && originals.every(button => old.originals.has(button));
            if (unchanged) return;
            disposeRecord(old);
        }
        if (!originals.length) return;
        const more = doc.createElement('button');
        more.type = 'button';
        more.className = 'menu_button menu_button_icon clg-home-more';
        more.setAttribute('aria-label', '更多聊天操作');
        more.setAttribute('title', '更多聊天操作');
        more.setAttribute('aria-haspopup', 'menu');
        more.setAttribute('aria-expanded', 'false');
        addIcon(more, 'more');
        const record = { row, container, more, originals: new Map(originals.map(button => [button, button.classList.contains('clg-home-action-proxied')])), hadReadyClass: container.classList.contains('clg-home-actions-ready') };
        more.addEventListener('pointerdown', event => event.stopPropagation());
        more.addEventListener('click', event => { event.preventDefault(); event.stopPropagation(); openMenu(record); });
        more.addEventListener('keydown', event => {
            if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
            event.preventDefault();
            event.stopPropagation();
            openMenu(record, event.key === 'ArrowUp');
        });
        // Hide nothing until the replacement control and its handlers exist.
        container.append(more);
        if (!more.isConnected) return;
        records.set(row, record);
        for (const button of originals) button.classList.add('clg-home-action-proxied');
        container.classList.add('clg-home-actions-ready');
    }

    function onPanelClick(event) {
        const target = event.target instanceof Element ? event.target : event.target?.parentElement;
        if (!target || !panel) return;
        const temporary = target.closest('button.openTemporaryChat');
        const openingRow = target.closest('.recentChat') && !target.closest('button, a, input, select, textarea');
        if ((temporary && panel.contains(temporary)) || openingRow) {
            // A native temporary chat is asynchronous. Make its composer
            // available immediately, without guessing metadata field names.
            handoffPanel = panel;
            doc.body.classList.remove('clg-home-screen');
            closeMenu();
        }
    }
    function bindPanel(next) {
        if (next === panel) return;
        panelObserver?.disconnect();
        panel?.removeEventListener('click', onPanelClick, true);
        for (const record of Array.from(records.values())) disposeRecord(record);
        panel = next;
        handoffPanel = null;
        if (panel) {
            panel.addEventListener('click', onPanelClick, true);
            panelObserver.observe(panel, {
                childList: true, subtree: true, attributes: true,
                attributeFilter: ['class', 'hidden', 'aria-hidden', 'disabled', 'aria-disabled', 'title', 'aria-label', 'style'],
            });
        }
    }
    function refresh() {
        if (!running) return;
        const nextChat = doc.getElementById('chat');
        if (nextChat !== chat) {
            chatObserver.disconnect();
            bindPanel(null);
            chat = nextChat;
            // Deliberately shallow: no token-stream/message subtree observer.
            if (chat) chatObserver.observe(chat, { childList: true });
        }
        const nextPanel = chat ? Array.from(chat.querySelectorAll('.welcomePanel')).find(isVisible) || null : null;
        bindPanel(nextPanel);
        const home = !!panel && noActiveChat() && panel !== handoffPanel;
        doc.body.classList.toggle('clg-home-screen', home);
        if (!home) {
            closeMenu();
            for (const record of Array.from(records.values())) disposeRecord(record);
            return;
        }
        for (const record of Array.from(records.values())) {
            if (!record.row.isConnected || !panel.contains(record.row)) disposeRecord(record);
        }
        panel.querySelectorAll('.welcomeRecent .recentChatList .recentChat').forEach(enhance);
        if (open) {
            if (!isVisible(open.record.more)) closeMenu();
            else {
                // Native pin state, translations and disabled states may update.
                for (let i = 0; i < open.entries.length; i++) {
                    const item = open.entries[i], original = open.originals[i];
                    if (!original) continue;
                    item.disabled = disabled(original);
                    item.querySelector('.clg-home-action-label').textContent = labelFor(original);
                    if (kindFor(original) === 'pinChat') {
                        const pinned = original.classList.contains('active');
                        item.setAttribute('aria-checked', String(pinned));
                        const check = item.querySelector('.clg-home-action-check');
                        if (!pinned) check?.remove();
                        else if (!check) {
                            const mark = doc.createElement('span');
                            mark.className = 'clg-home-action-check';
                            mark.setAttribute('aria-hidden', 'true');
                            mark.textContent = '✓';
                            item.append(mark);
                        }
                    }
                }
                positionMenu();
            }
        }
    }
    function onPointerDown(event) {
        if (open && !open.menu.contains(event.target) && !open.record.more.contains(event.target)) closeMenu();
    }
    function onFocus(event) {
        if (open && !open.menu.contains(event.target) && !open.record.more.contains(event.target)) closeMenu();
    }
    function onKey(event) {
        if (open && event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            closeMenu({ restoreFocus: true });
        }
    }
    function onScroll(event) {
        if (open && !open.menu.contains(event.target)) closeMenu();
    }
    function onResize() { scheduleRefresh(); if (open) positionMenu(); }
    function start() {
        if (running) { refresh(); return; }
        running = true;
        generation++;
        hadHomeClass = doc.body.classList.contains('clg-home-screen');
        chatObserver = new MutationObserver(scheduleRefresh);
        panelObserver = new MutationObserver(scheduleRefresh);
        doc.addEventListener('pointerdown', onPointerDown, true);
        doc.addEventListener('focusin', onFocus, true);
        doc.addEventListener('keydown', onKey, true);
        doc.addEventListener('scroll', onScroll, true);
        doc.addEventListener('visibilitychange', scheduleRefresh);
        win.addEventListener('resize', onResize);
        win.visualViewport?.addEventListener('resize', onResize);
        refresh();
    }
    function stop() {
        if (!running) return;
        running = false;
        generation++;
        scheduled = false;
        chatObserver?.disconnect();
        panelObserver?.disconnect();
        const focused = doc.activeElement;
        const focusedRecord = open?.menu.contains(focused) ? open.record
            : Array.from(records.values()).find(record => record.more === focused);
        const returnTarget = focusedRecord ? Array.from(focusedRecord.originals.keys()).find(button => !disabled(button)) : null;
        closeMenu();
        panel?.removeEventListener('click', onPanelClick, true);
        for (const record of Array.from(records.values())) disposeRecord(record);
        doc.removeEventListener('pointerdown', onPointerDown, true);
        doc.removeEventListener('focusin', onFocus, true);
        doc.removeEventListener('keydown', onKey, true);
        doc.removeEventListener('scroll', onScroll, true);
        doc.removeEventListener('visibilitychange', scheduleRefresh);
        win.removeEventListener('resize', onResize);
        win.visualViewport?.removeEventListener('resize', onResize);
        doc.body.classList.toggle('clg-home-screen', hadHomeClass);
        chat = panel = handoffPanel = null;
        chatObserver = panelObserver = null;
        focus(returnTarget);
    }
    return { start, stop, refresh };
}


/* MODULE: wallpaper-controller.js */
/* Per-profile wallpaper references. Preview owns its stylesheet and a temporary
 * crossfade child inside #bg1. Native background settings, locks and image files
 * are never mutated; the native image remains the reversible fallback. */
function createCLGWallpaperController({context, document:doc=globalThis.document,
    MutationObserver:Observer=globalThis.MutationObserver, fetchImpl=globalThis.fetch,
    Image:ImageClass=globalThis.Image, loadImage, onStatus=()=>{}, reducedMotion=()=>false,
    transitionDuration=240, requestAnimationFrame:requestFrame,
    cancelAnimationFrame:cancelFrame}={}) {
    const FIT={cover:'cover',contain:'contain',stretch:'100% 100%',center:'auto'};
    const STYLE_ID='clg-wallpaper-style';
    let active=false, mode=null, desired={file:null,fitting:'cover'}, readyFile=null;
    let node=null,lastCSS='',painted=null,observer=null,watched=null,request=0,status='idle',error='';
    let catalogPromise=null, loadPromise=null;
    let fade=null,fadeSequence=0;
    const frame=typeof requestFrame==='function'?requestFrame:
        typeof globalThis.requestAnimationFrame==='function'?globalThis.requestAnimationFrame.bind(globalThis):null;
    const cancel=typeof cancelFrame==='function'?cancelFrame:
        typeof globalThis.cancelAnimationFrame==='function'?globalThis.cancelAnimationFrame.bind(globalThis):()=>{};
    const duration=Number.isFinite(transitionDuration)?Math.min(1000,Math.max(0,transitionDuration)):240;
    const loaded=new Set();
    const validFile=file=>typeof file==='string'&&file.length>0&&file.length<=255&&
        !/[\/\\\u0000-\u001f\u007f]/.test(file)&&file!=='.'&&file!=='..'&&
        /\.(?:png|jpe?g|webp|gif|apng|avif|bmp|svg)$/i.test(file);
    const normalize=value=>({file:validFile(value?.file)?value.file:null,
        fitting:Object.hasOwn(FIT,value?.fitting)?value.fitting:'cover'});
    const asset=file=>'/backgrounds/'+encodeURIComponent(file);
    const locked=()=>!!context?.()?.chatMetadata?.custom_background;
    function report() {try{onStatus(state());}catch{}}
    function state(){return{active,mode,file:desired.file,fitting:desired.fitting,status,error,locked:locked(),transitioning:!!fade};}
    function motionReduced(){
        try{
            const view=doc.defaultView||globalThis;
            return !!reducedMotion() || !!view.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        }catch{return true;}
    }
    function clearFade(){
        ++fadeSequence;
        if(!fade)return;
        for(const id of fade.frames)cancel(id);
        clearTimeout(fade.timer);
        fade.overlay.removeEventListener('transitionend',fade.end);
        // This is a node created by this controller, never a native veil/image.
        fade.overlay.remove();fade=null;
    }
    function removeStyle(){
        clearFade();
        if(node?.isConnected&&node.textContent===lastCSS)node.remove();
        node=null;lastCSS='';painted=null;
    }
    function visibleImage(bg){
        if(painted&&node?.isConnected&&node.textContent===lastCSS)return{
            image:'url("'+asset(painted.file)+'")',size:FIT[painted.fitting],position:'center center',repeat:'no-repeat'};
        let computed;
        try{computed=(doc.defaultView||globalThis).getComputedStyle?.(bg);}catch{}
        const read=key=>computed?.getPropertyValue?.(key)||bg?.style?.getPropertyValue?.(key)||'';
        const image=read('background-image');
        if(!image||image==='none')return null;
        const nativeFit=Object.keys(FIT).find(key=>bg?.classList?.contains(key))||'cover';
        return{image,size:read('background-size')||FIT[nativeFit],position:read('background-position')||'center center',repeat:read('background-repeat')||'no-repeat'};
    }
    function startFade(bg,oldImage){
        if(!oldImage||!bg?.isConnected||!frame||duration===0||motionReduced())return;
        const overlay=doc.createElement('div');
        overlay.className='clg-wallpaper-crossfade';overlay.setAttribute('aria-hidden','true');
        const styles={position:'absolute',inset:'0',width:'100%',height:'100%',margin:'0',padding:'0',border:'0',
            'pointer-events':'none','z-index':'0','background-color':'transparent',
            'background-image':oldImage.image,'background-size':oldImage.size,
            'background-position':oldImage.position,'background-repeat':oldImage.repeat,
            opacity:'1',transition:'opacity '+duration+'ms ease','will-change':'opacity'};
        for(const[key,value]of Object.entries(styles))overlay.style.setProperty(key,value,'important');
        // Prepending keeps the existing reading veil after/above the image.
        // No image layer is ever appended to body or placed over the chat UI.
        bg.prepend(overlay);
        const sequence=++fadeSequence,token=request;
        const end=event=>{
            if(event&&(event.target!==overlay||event.propertyName!=='opacity'))return;
            if(fade?.sequence!==sequence)return;
            clearFade();report();
        };
        fade={overlay,frames:[],timer:null,end,sequence};
        overlay.addEventListener('transitionend',end);
        const valid=()=>{
            if(fade?.sequence!==sequence)return false;
            if(locked()){removeStyle();report();return false;}
            if(!active||request!==token||!bg.isConnected){clearFade();return false;}
            return true;
        };
        fade.frames.push(frame(()=>{
            if(!valid())return;
            fade.frames.push(frame(()=>{
                if(!valid())return;
                if(motionReduced()){clearFade();report();return;}
                overlay.style.setProperty('opacity','0','important');
            }));
        }));
        // transitionend may be omitted when the browser suspends the tab.
        fade.timer=setTimeout(()=>end(),duration+120);
    }
    function paint(){
        if(!active||!desired.file||locked()) {removeStyle();return;}
        if(status==='loading')return;
        if(readyFile!==desired.file){removeStyle();return;}
        const css='body.clg-enhanced #bg1{background-image:url("'+asset(desired.file)+'")!important;'+
            'background-size:'+FIT[desired.fitting]+'!important;background-position:center center!important;background-repeat:no-repeat!important;'+
            // The verified native #bg1 transition also targets background-image.
            // While owned, suppress that second fade; release restores it with
            // the rest of the native stylesheet, including reduced-motion mode.
            'transition:none!important;}';
        if(node&&(!node.isConnected||node.textContent!==lastCSS)){
            clearFade();node=null;lastCSS='';painted=null;status='external';error='壁纸预览样式已在其他位置修改。';report();return;
        }
        const changed=!painted||painted.file!==desired.file||painted.fitting!==desired.fitting;
        const bg=doc.getElementById('bg1');
        const oldImage=changed?visibleImage(bg):null;
        if(!node){
            if(doc.getElementById(STYLE_ID)){status='external';error='壁纸预览样式已存在。';report();return;}
            node=doc.createElement('style');node.id=STYLE_ID;(doc.head||doc.documentElement).append(node);
        }
        if(changed){clearFade();startFade(bg,oldImage);}
        else if(fade&&motionReduced())clearFade();
        if(node.textContent!==css)node.textContent=css;
        lastCSS=css;painted={...desired};
    }
    function observe(){
        const bg=doc.getElementById('bg1');
        if(bg===watched)return;
        observer?.disconnect();watched=bg;
        if(bg&&typeof Observer==='function'){
            observer=new Observer(()=>{if(active){paint();report();}});
            observer.observe(bg,{attributes:true,attributeFilter:['style','class']});
        }
    }
    function refresh(){if(!active)return;observe();paint();report();}
    async function preload(file,{fresh=false}={}){
        if(!validFile(file))return false;
        if(!fresh&&loaded.has(file))return true;
        try{
            if(typeof loadImage==='function'){
                const result=await loadImage(asset(file));
                if(result===false)throw new Error('Image unavailable');
            }else{
                if(typeof ImageClass!=='function')throw new Error('Image loader unavailable');
                await new Promise((resolve,reject)=>{
                    const image=new ImageClass();
                    const timer=setTimeout(()=>{image.onload=null;image.onerror=null;reject(new Error('Image load timed out'));},12000);
                    image.onload=()=>{clearTimeout(timer);image.onload=null;image.onerror=null;resolve();};
                    image.onerror=()=>{clearTimeout(timer);image.onload=null;image.onerror=null;reject(new Error('Image unavailable'));};
                    image.src=asset(file);
                });
            }
            loaded.add(file);return true;
        }catch{loaded.delete(file);return false;}
    }
    function render({profile,mode:nextMode,force=false}){
        const value=normalize(profile?.wallpaper);
        const same=active&&mode===nextMode&&value.file===desired.file;
        active=true;mode=nextMode;desired=value;observe();
        if(!value.file){++request;readyFile=null;status='native';error='';removeStyle();report();return Promise.resolve(true);}
        if(same&&!force&&(status==='ready'||status==='loading')){paint();return loadPromise||Promise.resolve(status==='ready');}
        // The last completed image is already beneath any old crossfade.
        // Stop only that temporary layer while the next asset is loading.
        clearFade();
        const token=++request;readyFile=null;status='loading';error='';if(locked())removeStyle();report();
        loadPromise=preload(value.file,{fresh:force}).then(ok=>{
            if(!active||request!==token)return false;
            if(ok){readyFile=value.file;status='ready';error='';paint();}
            else{readyFile=null;status='missing';error='壁纸无法加载，暂时显示酒馆原背景。';removeStyle();}
            report();return ok;
        });
        return loadPromise;
    }
    function release(){++request;active=false;mode=null;readyFile=null;desired={file:null,fitting:'cover'};
        observer?.disconnect();observer=null;watched=null;removeStyle();status='idle';error='';loadPromise=null;}
    async function list(){
        if(catalogPromise)return catalogPromise;
        catalogPromise=(async()=>{
            const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),12000);
            try{
                const response=await fetchImpl('/api/backgrounds/all',{method:'POST',headers:context?.()?.getRequestHeaders?.()||{'Content-Type':'application/json'},body:'{}',signal:controller.signal});
                if(!response.ok)throw new Error('背景列表读取失败，请重试。');
                const data=await response.json();const rows=Array.isArray(data)?data:data?.images;
                if(!Array.isArray(rows))throw new Error('背景列表格式暂不支持。');
                const unique=[...new Set(rows.map(item=>typeof item==='string'?item:item?.filename).filter(validFile))];
                return unique.sort((a,b)=>a.localeCompare(b)).map(file=>({file,url:asset(file),
                    thumbnail:context?.()?.getThumbnailUrl?.('bg',file)||'/thumbnail?type=bg&file='+encodeURIComponent(file)}));
            }finally{clearTimeout(timer);}
        })();
        try{return await catalogPromise;}finally{catalogPromise=null;}
    }
    function current(){
        if(active&&!locked()&&painted&&node?.isConnected&&node.textContent===lastCSS)return{...painted,locked:false};
        const bg=doc.getElementById('bg1');
        let css=bg?.style?.getPropertyValue?.('background-image')||bg?.style?.backgroundImage||'';
        const match=css.match(/^url\(["']?([\s\S]*?)["']?\)$/i);let file=null;
        if(match){try{
            const url=new URL(match[1],doc.baseURI||globalThis.location?.href||'https://localhost/');
            const origin=new URL(doc.baseURI||globalThis.location?.href||'https://localhost/').origin;
            if(url.origin===origin&&url.pathname.startsWith('/backgrounds/'))file=decodeURIComponent(url.pathname.slice('/backgrounds/'.length));
            else if(url.origin===origin&&url.pathname==='/thumbnail'&&url.searchParams.get('type')==='bg')file=url.searchParams.get('file');
        }catch{}}
        const fitting=doc.getElementById('background_fitting')?.value||Object.keys(FIT).find(key=>bg?.classList?.contains(key))||'cover';
        return{file:validFile(file)?file:null,fitting:Object.hasOwn(FIT,fitting)?fitting:'cover',locked:locked()};
    }
    async function validate(profile){const value=normalize(profile?.wallpaper||profile);return !value.file||preload(value.file,{fresh:true});}
    return{render,release,refresh,list,current,state,validate};
}


/* MODULE: core.js */
/* Clear Liquid Glass 3.1.1 · integrated runtime. */
const CLG_KEY = 'clear_liquid_glass';
const CLG_NATIVE = [
    ['ai-config-button','生成设置','sliders'],
    ['sys-settings-button','API 连接','plug'],
    ['advanced-formatting-button','高级格式','type'],
    ['WI-SP-button','世界书','book'],
    ['rightNavHolder','角色管理','people'],
    ['persona-management-button','用户身份','person'],
    ['user-settings-button','用户设置','settings'],
    ['backgrounds-button','背景管理','image'],
    ['extensions-settings-button','扩展管理','puzzle'],
];
const clgContext = () => window.SillyTavern?.getContext?.();
const clgId = id => document.getElementById(id);
const clgCopy = value => CLGProfileModel.clone(value);
const clgNavIcon = key => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (CLG_NAV_PATHS[key] || CLG_NAV_PATHS.grid) + '</svg>';
const clgChevron = '<svg viewBox="0 0 12 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 4 6 6-6 6"/></svg>';
const clgPlatform = createPlatformController();
const clgAdapter = createThemeAdapter({context:clgContext,report:message=>clgReport(message)});
const clgTransactions = createCLGSettingsTransaction({context:clgContext,adapter:clgAdapter,key:CLG_KEY});
const clgHome = createCLGHomeController({context:clgContext});
// Old Clear theme files deliberately disabled the host's animation setting.
// Clear 2.0 owns only its own motion, preserving those files and always
// respecting the operating system's reduced-motion preference.
const clgMotion = createCLGMotionController({reducedMotion:()=>clgContext()?.extensionSettings?.[CLG_KEY]?.motionEnabled===false});
const clgMotionMedia = window.matchMedia?.('(prefers-reduced-motion: reduce)');
const clgWallpaper = createCLGWallpaperController({context:clgContext,reducedMotion:()=>clgMotion.reduced(),transitionDuration:240,onStatus:state=>{
    if(state.status==='missing')clgNotice(state.error);
}});
let clgModel, clgRenderer, clgUI, clgViews;
let clgThemes, clgRenderThemes;
let clgActive = false, clgEnabled = true, clgBooting, clgSwitching = false;
let clgLifecycleEpoch=0,clgBootGeneration=-1;
let clgConflict = '', clgStatus = '', clgNoticeTimer, clgRefreshTimer;
let clgBooted = false, clgCommittedRevision, clgNativeSync = false;
let clgNeedsReload = false;
let clgPromptPromise, clgPromptResolve, clgPromptFocus, clgReturnFocus;
let clgNavigationEpoch=0,clgPromptEpoch=0,clgPromptSettling=false,clgAppearanceOpening;
let clgRequestedView='closed';
let clgMenuScroll=0;
let clgLastIcon,clgLastIconMode;
const clgNativeMotionBindings=new Map();
let clgNativeThemeValue = '';
let clgPendingNativeCSS;
// Match the native getThemeObject() UI whitelist, never copy account/API data.
const CLG_NATIVE_THEME_KEYS = ['blur_strength','main_text_color','italics_text_color','underline_text_color',
    'quote_text_color','blur_tint_color','chat_tint_color','user_mes_blur_tint_color','bot_mes_blur_tint_color',
    'shadow_color','shadow_width','border_color','font_scale','fast_ui_mode','waifuMode','avatar_style',
    'chat_display','toastr_position','noShadows','chat_width','timer_enabled','timestamps_enabled',
    'timestamp_model_icon','mesIDDisplay_enabled','hideChatAvatars_enabled','message_token_count_enabled',
    'expand_message_actions','enableZenSliders','enableLabMode','hotswap_enabled','custom_css','bogus_folders',
    'zoomed_avatar_magnification','reduced_motion','compact_input_area','show_swipe_num_all_messages',
    'click_to_edit','media_display'];
const clgNativeBaselines = new Map();
const clgNativeEdits = new Map();
let clgEditNativeBaseline,clgNativeTimer,clgNativeNeedsRefresh=false;
const clgNativeListeners = new WeakSet();
const clgClassBefore = new Map();

function clgNativeSnapshot() {
    const power=clgContext()?.powerUserSettings||{};
    const values=Object.fromEntries(CLG_NATIVE_THEME_KEYS.filter(key=>Object.hasOwn(power,key)).map(key=>[key,clgCopy(power[key])]));
    if(clgPendingNativeCSS?.name===power.theme)values.custom_css=clgPendingNativeCSS.css;
    return {name:power.theme,values};
}
function clgRecordNativeChanges() {
    const snapshot=clgNativeSnapshot();
    const before=clgNativeBaselines.get(snapshot.name);
    if(before){
        const edits={...(clgNativeEdits.get(snapshot.name)||{})};
        for(const[key,value]of Object.entries(snapshot.values))if(!clgAdapter.equivalent(value,before[key])){
            edits[key]=clgCopy(value);clgNativeNeedsRefresh=true;
        }
        clgNativeEdits.set(snapshot.name,edits);
    }
    clgNativeBaselines.set(snapshot.name,clgCopy(snapshot.values));
    return {snapshot,first:!before};
}
function clgHasDraftChanges(){const s=clgModel?.state();return !!(s?.dirty||s?.modeDirty||s?.saving);}
function clgBeginDraft(){clgModel.begin();clgEditNativeBaseline=clgNativeSnapshot();}
function clgNativeDraftConflict() {
    if(!clgModel?.isEditing()||!clgHasDraftChanges()||!clgEditNativeBaseline)return '';
    const current=clgNativeSnapshot();
    if(current.name!==clgEditNativeBaseline.name)return '编辑期间，原生 UI 主题已切换。请保留草稿，放弃后重新打开外观设置。';
    const keys=clgTransactions.nativeKeys.filter(key=>key!=='theme');
    return keys.some(key=>!clgAdapter.equivalent(current.values[key],clgEditNativeBaseline.values[key]))
        ?'编辑期间，原生用户设置中的外观值发生了变化。草稿仍保留；请放弃本次草稿并重新打开，读取最新设置。':'';
}
function clgOnNativeInput() {
    if(clgNativeSync||!clgActive||clgSwitching)return;
    clearTimeout(clgNativeTimer);
    clgNativeTimer=setTimeout(()=>{
        if(!clgActive||clgNativeSync||clgSwitching)return;
        const conflict=clgNativeDraftConflict();
        clgRecordNativeChanges();
        if(conflict){clgConflict=conflict;clgUI?.showError(conflict);return;}
        if(!clgHasDraftChanges()&&clgNativeNeedsRefresh)clgQueueRefresh();
    },0);
}

function clgSetBodyClass(name,value) {
    if (!clgClassBefore.has(name)) clgClassBefore.set(name,document.body.classList.contains(name));
    document.body.classList.toggle(name,value);
}
function clgSyncMotionState() {
    clgMotion.sync();
    if(!clgActive)return;
    const reduced=clgMotion.reduced();
    clgSetBodyClass('clg-motion-enabled',!reduced);
    clgSetBodyClass('clg-motion-reduced',reduced);
    clgWallpaper.refresh();
}
if(clgMotionMedia?.addEventListener)clgMotionMedia.addEventListener('change',clgSyncMotionState);
else clgMotionMedia?.addListener?.(clgSyncMotionState);
function clgNotice(message) {
    if (!clgViews?.notice) { console.warn('[Clear Liquid Glass]',message); return; }
    clgViews.notice.textContent = String(message);
    clgViews.notice.hidden = false;
    clearTimeout(clgNoticeTimer);
    clgNoticeTimer = setTimeout(() => { if(clgViews) clgViews.notice.hidden=true; },7000);
}
function clgReport(message) {
    clgStatus = String(message || '');
    clgUI?.updateLive();
}
function clgState() {
    const state = clgModel?.state();
    if (!state) return {mode:'light',profiles:CLGProfileModel.normalizePair({}),saving:false,dirty:false,modeDirty:false,error:'主题尚未加载。'};
    return {...state,status:state.error?'':clgStatus||state.status,error:clgConflict || state.error};
}
function clgButton(id,label,glyph) {
    const button=document.createElement('button');
    button.type='button';button.id=id;button.className='clg-icon-button';
    button.setAttribute('aria-label',label);button.title=label;button.innerHTML=clgNavIcon(glyph);
    return button;
}
function clgListRow(id,label,glyph) {
    const button=clgButton(id,label,glyph);
    button.className='clg-menu-item';
    button.innerHTML='<span class="clg-menu-icon">'+clgNavIcon(glyph)+'</span><span class="clg-menu-label"></span><span class="clg-menu-chevron">'+clgChevron+'</span>';
    button.querySelector('.clg-menu-label').textContent=label;
    return button;
}
function clgCloseSheet(sheet,{immediate=false,kind='sheet'}={}) {
    if(!sheet)return Promise.resolve(true);
    if(sheet===clgViews?.menu&&sheet.open&&!sheet.hasAttribute('data-clg-returning'))clgMenuScroll=sheet.querySelector('#clg-menu-list').scrollTop;
    if(immediate||!sheet.open){
        clgMotion.cancel(sheet);
        if(sheet.open)sheet.close();
        return Promise.resolve(true);
    }
    return clgMotion.hide(sheet,{kind,hide:()=>{if(sheet.open)sheet.close();}});
}
function clgCloseMenu(options) {
    clgViews?.menuButton.setAttribute('aria-expanded','false');
    return clgCloseSheet(clgViews?.menu,options);
}
function clgToggleDrawer(panel,toggle) {
    // 1.18.0 toggles openDrawer/closedDrawer on the native click. Flush that
    // layout before releasing its height/display transitions to SillyTavern.
    panel.setAttribute('data-clg-drawer-handoff','');
    try {
        toggle.click();
        panel.getBoundingClientRect();
    } finally { panel.removeAttribute('data-clg-drawer-handoff'); }
}
function clgCloseNative(id,{immediate=false,kind='page'}={}) {
    const drawer=clgId(id),panel=drawer?.querySelector(':scope > .drawer-content');
    if(!panel?.classList.contains('openDrawer')){if(panel)clgMotion.cancel(panel);return Promise.resolve(true);}
    const toggle=drawer.querySelector(':scope > .drawer-toggle');
    const hide=()=>{if(toggle&&panel.classList.contains('openDrawer'))clgToggleDrawer(panel,toggle);};
    if(immediate){clgMotion.cancel(panel);hide();return Promise.resolve(true);}
    return clgMotion.hide(panel,{kind,hide});
}
function clgCloseUnpinned(except,options) {
    const tasks=[];
    for(const[id]of CLG_NATIVE) {
        const panel=clgId(id)?.querySelector(':scope > .drawer-content');
        if(id!==except&&panel?.classList.contains('openDrawer')&&!panel.classList.contains('pinnedOpen'))tasks.push(clgCloseNative(id,options));
    }
    return tasks;
}
function clgNativePanelTools() {
    for(const[id,label]of CLG_NATIVE) {
        const drawer=clgId(id),panel=drawer?.querySelector(':scope > .drawer-content');
        const toggle=drawer?.querySelector(':scope > .drawer-toggle');
        if(toggle) toggle.classList.add('clg-native-proxy');
        const entry=clgId('clg-open-'+id);if(entry)entry.disabled=!toggle;
        if(!panel)continue;
        if(!clgNativeMotionBindings.has(panel))clgNativeMotionBindings.set(panel,clgMotion.bind(panel));
        if(panel.querySelector('.clg-panel-toolbar'))continue;
        const header=document.createElement('div');header.className='clg-panel-toolbar clg-ui';
        const back=clgButton('clg-back-'+id,'返回设置','back');
        const title=document.createElement('span');title.textContent=label;
        const close=clgButton('clg-close-'+id,'关闭'+label,'close');
        back.addEventListener('click',()=>clgShowMenu(id).catch(error=>clgNotice(error.message)));
        close.addEventListener('click',async()=>{
            const intent=++clgNavigationEpoch;
            await clgCloseNative(id,{kind:'sheet'});
            if(intent===clgNavigationEpoch&&clgActive&&!clgViews?.menu.open&&!clgViews?.appearance.open)
                clgViews?.menuButton.focus({preventScroll:true});
        });
        header.append(back,title,close);
        const host=id==='backgrounds-button'?panel.querySelector('#bg-header-fixed')||panel:panel;
        host.prepend(header);
    }
}
async function clgOpenNative(id) {
    if(!await clgResolveDraft())return;
    if(!clgActive||!clgEnabled)return;
    const drawer=clgId(id),toggle=drawer?.querySelector(':scope > .drawer-toggle'),panel=drawer?.querySelector(':scope > .drawer-content');
    if(!toggle||!panel){clgNotice('没有找到此原生入口。可在扩展设置中恢复原版导航。');return;}
    clgRequestedView='native:'+id;
    const intent=++clgNavigationEpoch;
    const immediate={immediate:true};
    await Promise.all([clgCloseSheet(clgViews.appearance,immediate),clgCloseMenu(immediate),...clgCloseUnpinned(id,immediate)]);
    if(intent!==clgNavigationEpoch||!clgActive)return;
    const opened=clgMotion.show(panel,{kind:'page',show:()=>{if(!panel.classList.contains('openDrawer'))clgToggleDrawer(panel,toggle);}});
    clgPlatform.refresh();
    await opened;
    if(intent===clgNavigationEpoch&&clgActive&&panel?.classList.contains('openDrawer'))
        clgId('clg-back-'+id)?.focus({preventScroll:true});
}
function clgRefreshChatAppearance() {
    if(!clgViews)return;
    clgHome.refresh();
    clgWallpaper.refresh();
}
function clgUpdateThemeIcon(profile,mode) {
    if(!clgViews)return;
    if(clgLastIcon!==profile.themeIcon||clgLastIconMode!==mode){
        const animate=clgLastIcon!==undefined;
        clgViews.themeButton.innerHTML=CLGThemeIcons.svg(profile.themeIcon);
        clgLastIcon=profile.themeIcon;clgLastIconMode=mode;
        if(animate)clgMotion.feedback?.(clgViews.themeButton.querySelector('svg'),{kind:'theme'});
    }
    const next=mode==='light'?'dark':'light';
    const name=clgModel?.state().profiles[next]?.name || (next==='light'?'配色 A':'配色 B');
    const label='当前主题：'+profile.name+'。切换到'+name;
    clgViews.themeButton.setAttribute('aria-label',label);clgViews.themeButton.title=label;
}
function clgRender(profile,mode) {
    if(!clgActive||!clgRenderer||!clgRenderThemes?.[mode])return;
    clgRenderer.render({profile,mode,theme:clgRenderThemes[mode]});
    CLGFonts.apply(profile.fonts);
    clgWallpaper.render({profile,mode});
    clgPlatform.setRimStrength(profile.optics.enabled ? profile.optics.refraction : 0);
    clgPlatform.updateMode(mode);clgUpdateThemeIcon(profile,mode);
}
function clgExternalChange() {
    if(!clgActive||clgNativeSync)return;
    clgPendingNativeCSS={name:clgContext()?.powerUserSettings?.theme,css:clgId('custom-style')?.textContent||''};
    if(clgHasDraftChanges()) {
        clgConflict='主题样式在其他位置发生了变化。草稿仍在；请先放弃本次草稿并重新打开外观设置，避免覆盖外部修改。';
        clgUI?.showError(clgConflict);
        return;
    }
    clgQueueRefresh();
}
function clgQueueRefresh() {
    clearTimeout(clgRefreshTimer);
    clgRefreshTimer=setTimeout(()=>clgInitialize().catch(error=>clgFail(error)),80);
}
function clgDeactivate({invalidate=true}={}) {
    if(invalidate)++clgLifecycleEpoch;
    ++clgNavigationEpoch;
    clgActive=false;
    if(clgPromptResolve)clgSettlePrompt('stay',{immediate:true});
    clgMotion.cancel();
    clgCloseSheet(clgViews?.appearance,{immediate:true});clgCloseMenu({immediate:true});
    for(const unbind of clgNativeMotionBindings.values())unbind();
    clgNativeMotionBindings.clear();
    clgPlatform.stop();clgHome.stop();
    clgWallpaper.release();
    clgRenderer?.release();clgRenderer=null;
    CLGFonts.release();
    if(clgViews)clgViews.toolbar.hidden=true;
    document.querySelectorAll('.clg-panel-toolbar').forEach(el=>el.remove());
    document.querySelectorAll('.clg-native-proxy').forEach(el=>el.classList.remove('clg-native-proxy'));
    for(const[name,before]of clgClassBefore)document.body.classList.toggle(name,before);
    clgClassBefore.clear();
}
function clgFail(error) {
    clgDeactivate();
    console.error('[Clear Liquid Glass] 已恢复原生导航。',error);
    clgNotice(error?.message||'外观面板未能加载，原生导航仍可使用。');
    if(clgViews?.status)clgViews.status.textContent=error?.message||'加载失败';
}

async function clgInitialize({forceEnable=false}={}) {
    if(clgBooting){
        if(clgBootGeneration===clgLifecycleEpoch)return clgBooting;
        // Serialize refreshes: an obsolete response must not replace the
        // adapter's newer catalog when navigation was disabled/re-enabled.
        try{await clgBooting;}catch{}
        return clgInitialize({forceEnable});
    }
    const generation=clgLifecycleEpoch;
    clgBootGeneration=generation;
    const task=(async()=>{
        if(!clgEnabled)return;
        const ctx=clgContext();
        if(!ctx?.powerUserSettings||!ctx?.extensionSettings||!clgId('themes'))return;
        if(!clgViews)clgMakeUI();
        // A clean editor is only a view. It must not block native UI updates.
        if(clgHasDraftChanges())return;
        // Restore a settings dialog only if it is still the requested view.
        const reopenAppearance=clgRequestedView==='appearance'&&!!clgViews.appearance.open;
        const reopenMenu=clgRequestedView==='menu'&&!!clgViews.menu.open;
        const wasEditing=!!clgModel?.isEditing();
        const {snapshot:native,first:firstNative}=clgRecordNativeChanges();
        clgDeactivate({invalidate:false});
        if(wasEditing)clgModel.cancel();
        await clgAdapter.refresh();
        if(!clgEnabled||generation!==clgLifecycleEpoch)return;
        clgAttachNativeListeners();
        const legacy=ctx.extensionSettings[CLG_KEY]||{};
        const activeName=ctx.powerUserSettings.theme||clgId('themes').value;
        clgNativeThemeValue=activeName;
        const activeRecord=clgAdapter.resolveByName(activeName);
        if(!activeRecord) {
            clgViews.status.textContent='选择你的 Clear A 或 B 主题后即可启用。';
            clgSetEntries(false);return;
        }
        const pair=clgAdapter.resolve({bindings:legacy.refined?.bindings,activeName});
        if(!pair.light||!pair.dark)throw new Error('尚未找到完整的两套 Clear 主题。请保留并选择你原来的 A、B JSON；此升级包不会重置配色。');
        const mode=activeRecord.mode;
        const changedFiles={};const merged=clgCopy(pair);
        for(const slot of ['light','dark']) {
            const theme=pair[slot],prior=clgThemes?.[slot],effective=clgRenderThemes?.[slot];
            changedFiles[slot]=!!prior&&!clgAdapter.equivalent(theme,prior);
            if(prior?.name===theme.name&&effective){
                for(const key of CLG_NATIVE_THEME_KEYS){
                    if(Object.hasOwn(effective,key)&&clgAdapter.equivalent(theme[key],prior[key]))
                        merged[slot][key]=clgCopy(effective[key]);
                }
            }
            const edits=clgNativeEdits.get(theme.name)||{};
            for(const[key,value]of Object.entries(edits))merged[slot][key]=clgCopy(value);
            if(slot===mode&&firstNative)Object.assign(merged[slot],native.values);
            // A later native selection may come from the host's old theme cache.
            if(!clgNativeBaselines.has(theme.name))clgNativeBaselines.set(theme.name,
                clgCopy(Object.fromEntries(CLG_NATIVE_THEME_KEYS.filter(key=>Object.hasOwn(theme,key)).map(key=>[key,theme[key]]))));
        }
        clgThemes=clgCopy(pair);clgRenderThemes=merged;
        const liveCss=merged[mode].custom_css;
        clgPendingNativeCSS=undefined;
        if(typeof liveCss==='string') {
            if(clgAdapter.readMarker({custom_css:liveCss})!==mode) {
                clgViews.status.textContent='当前自定义 CSS 未启用 Clear 样式。';clgSetEntries(false);return;
            }
            clgRenderThemes[mode].custom_css=liveCss;
        }
        const oldTypeControls=ctx.extensionSettings.clear_type_controls_v1;
        const profiles=Object.fromEntries(['light','dark'].map(slot=>[slot,CLGAppearanceCodec.fromTheme(
            clgRenderThemes[slot],slot,changedFiles[slot]?{}:legacy,
            slot===mode?clgRenderThemes[slot]:null,changedFiles[slot]?null:oldTypeControls)]));
        clgModel=CLGProfileModel.create({profiles,mode,onPreview:clgRender,onCommit:clgCommitProfiles});
        clgNativeNeedsRefresh=false;
        clgConflict='';clgStatus='';clgCommittedRevision=legacy.refined?.revision;
        clgViews.status.textContent='Clear Liquid Glass 3.1.1';clgSetEntries(true);
        clgAttachNativeListeners();
        if(legacy.enabled===false&&!forceEnable)return;
        clgRenderer=createCLGRenderer({context:clgContext,onExternalChange:clgExternalChange});
        clgSetBodyClass('clg-enhanced',true);clgSetBodyClass('clg-navigation',true);clgSetBodyClass('clg-runtime-ready',true);
        clgActive=true;
        clgSyncMotionState();
        try {
            clgRender(profiles[mode],mode);
            clgNativePanelTools();clgViews.toolbar.hidden=false;
            clgPlatform.start(mode);clgHome.start();clgRefreshChatAppearance();
            if(wasEditing)clgBeginDraft();
            if(reopenAppearance&&clgRequestedView==='appearance'){clgUI.refresh();clgViews.appearance.showModal();}
            else if(reopenMenu&&clgRequestedView==='menu'){clgViews.menu.showModal();clgViews.menuButton.setAttribute('aria-expanded','true');}
        }catch(error){clgDeactivate();throw error;}
    })();
    clgBooting=task;
    try{return await task;}
    catch(error){if(generation===clgLifecycleEpoch)throw error;}
    finally{if(clgBooting===task)clgBooting=undefined;}
}
function clgSetEntries(available) {
    if(!clgViews)return;
    clgViews.settingsEntry.disabled=!available||!clgEnabled;
    if(clgViews.fallbackEntry)clgViews.fallbackEntry.disabled=!available||!clgEnabled;
}
function clgSyncNativeControls(theme) {
    clgNativeSync=true;
    try {
        const css=clgId('customCSS');if(css)css.value=theme.custom_css;
        for(const[,key,,id]of CLGAppearanceCodec.FIELDS) {
            const picker=clgId(id);if(!picker)continue;
            // Attribute update only: never emit native input/change from a preview.
            picker.setAttribute('color',theme[key]);
        }
        for(const id of ['blur_strength','blur_strength_counter'])if(clgId(id))clgId(id).value=String(theme.blur_strength);
        if(clgId('mesIDDisplayEnabled'))clgId('mesIDDisplayEnabled').checked=theme.mesIDDisplay_enabled;
        if(clgId('themes'))clgId('themes').value=theme.name;
        clgNativeThemeValue=theme.name;
    } finally {clgNativeSync=false;}
}
function clgAssertNoConflict() {
    if(clgConflict)throw new Error(clgConflict);
    const nativeConflict=clgNativeDraftConflict();
    if(nativeConflict){clgConflict=nativeConflict;throw new Error(nativeConflict);}
    if(!clgActive||!clgThemes)throw new Error('当前 Clear 主题已退出，请重新打开外观设置。');
    if(clgContext()?.extensionSettings?.[CLG_KEY]?.refined?.revision!==clgCommittedRevision)
        throw new Error('外观设置已被其他操作更改。请取消当前草稿并重新打开。');
    const liveCss=clgId('custom-style')?.textContent;
    const state=clgRenderer?.state();
    if(state?.conflict||state?.nativeStyleOwned===false)throw new Error('自定义样式已被其他操作更改，请先重新打开外观设置。');
    return liveCss;
}
async function clgCommitProfiles(candidate,mode) {
    clgAssertNoConflict();
    const savedProfiles=clgModel.saved();
    for(const slot of ['light','dark'])if(candidate[slot].wallpaper?.file&&candidate[slot].wallpaper.file!==savedProfiles[slot].wallpaper?.file){
        if(!await clgWallpaper.validate(candidate[slot]))throw new Error('所选壁纸无法加载。请重新选择图片后保存；当前草稿仍保留。');
    }
    clgAssertNoConflict();clgRecordNativeChanges();
    const previousNames=Object.values(clgThemes).map(theme=>theme.name);
    for(const slot of ['light','dark'])candidate[slot].name=clgAdapter.normalizeName(candidate[slot].name);
    const next=Object.fromEntries(['light','dark'].map(slot=>{
        const base={...clgRenderThemes[slot],...(clgNativeEdits.get(clgThemes[slot].name)||{})};
        return [slot,CLGAppearanceCodec.toTheme(base,candidate[slot],slot)];
    }));
    const bindings=Object.fromEntries(['light','dark'].map(slot=>[slot,next[slot].name]));
    const revision='clg122-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10);
    const transaction=clgTransactions.prepare({theme:next[mode],profile:candidate[mode],profiles:candidate,mode,bindings,revision});
    let result;
    try{
        result=await clgAdapter.save({themes:next,previous:clgThemes,
            persist:async()=>{clgAssertNoConflict();await transaction.commit();},
            rollbackSettings:transaction.rollback});
    }catch(error){
        clgStatus='';
        // Keep the draft; only an explicit discard may adopt a newer theme.
        // Marking the conflict also makes the advertised reopen path refresh.
        if(error.code==='CLG_THEME_CONFLICT')clgConflict=error.message;
        if(error.partial)console.error('[Clear Liquid Glass] 保存未完整恢复：',error.rollbackErrors);
        throw error;
    }
    clgThemes=clgCopy(result.themes);clgRenderThemes=clgCopy(result.themes);clgCommittedRevision=revision;
    for(const name of [...previousNames,...Object.values(result.themes).map(theme=>theme.name)])clgNativeEdits.delete(name);
    clgNeedsReload = clgNeedsReload || result.renamed;
    try {
        clgAdapter.syncOptions({themes:next,removeNames:previousNames.filter(name=>!result.cleanupPending.includes(name)),selectedName:next[mode].name});
        clgRenderer.commitBaseline({profile:candidate[mode],mode,theme:next[mode]});
        clgSyncNativeControls(next[mode]);
        clgNativeBaselines.set(next[mode].name,clgNativeSnapshot().values);clgNativeNeedsRefresh=false;
    }catch(error){
        clgNeedsReload=true;
        result.warnings.push('外观已保存，但页面同步未完成。请刷新页面。');
        console.warn('[Clear Liquid Glass] 已保存后的界面刷新失败：',error);
    }
    clgViews.refreshButton.hidden=!clgNeedsReload;
    const status=result.warnings.length?result.warnings.join(' '):clgNeedsReload?'已保存。可点击「刷新页面」更新原生主题缓存。':'已保存';
    return {profiles:candidate,status,...result};
}
async function clgSaveFromUI() {
    if(!clgModel)return false;
    clgStatus='';
    const result=await clgModel.save();
    if(result&&clgActive) {
        clgBeginDraft();clgStatus=result.status||'已保存';
        clgUI.refresh();
    }
    return result;
}
async function clgSwitchSaved(mode) {
    if(clgSwitching||!clgModel||!clgActive)return;
    if(!await clgResolveDraft())return;
    clgRecordNativeChanges();
    if(clgNativeNeedsRefresh)await clgInitialize({forceEnable:true});
    const prior=clgModel.state().mode;
    if(prior===mode)return;
    clgSwitching=true;clgViews.themeButton.disabled=true;
    let transaction, persisted=false;
    try {
        // The main icon changes the saved selection only; it does not write or
        // rename either theme file and cannot silently commit an editor draft.
        clgAssertNoConflict();
        const profiles=clgModel.saved();
        const theme=CLGAppearanceCodec.toTheme(clgRenderThemes[mode],profiles[mode],mode);
        const revision='clg122-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10);
        const bindings=Object.fromEntries(['light','dark'].map(slot=>[slot,clgThemes[slot].name]));
        transaction=clgTransactions.prepare({theme,profile:profiles[mode],mode,profiles,bindings,revision});
        clgModel.replaceSaved(profiles,mode);
        await transaction.commit();
        persisted=true;
        clgCommittedRevision=revision;
        clgRenderer.commitBaseline({profile:profiles[mode],mode,theme});
        clgSyncNativeControls(theme);clgNativeBaselines.set(theme.name,clgNativeSnapshot().values);clgNativeNeedsRefresh=false;clgStatus='';
    }catch(error){
        if(persisted) {
            clgNeedsReload=true;clgViews.refreshButton.hidden=false;
            clgStatus='已切换主题，但页面同步未完成。请刷新页面。';clgNotice(clgStatus);
            console.warn('[Clear Liquid Glass] 已保存的切换需刷新：',error);
        } else {
            let message=error.message;
            try{await transaction?.rollback();}catch(rollbackError){console.error('[Clear Liquid Glass] 切换恢复未确认：',rollbackError);message+=' '+rollbackError.message;}
            try{clgModel.replaceSaved(clgModel.saved(),prior);}catch(renderError){console.warn('[Clear Liquid Glass] 已恢复选择，显示待刷新：',renderError);}
            clgNotice(message);
            if(clgId('themes'))clgId('themes').value=clgNativeThemeValue;
        }
    }
    finally{clgSwitching=false;clgViews.themeButton.disabled=false;}
}

async function clgPresentSettings(target,focus,{direction='forward',sourceDrawer}={}) {
    if(!clgActive||!clgViews)return false;
    const menu=clgViews.menu;
    if(menu.hasAttribute('data-clg-returning')) {
        if(target===menu&&direction==='back')return true;
        clgMotion.cancel(menu);
    }
    const intent=++clgNavigationEpoch;
    const from=target===clgViews.menu?clgViews.appearance:clgViews.menu;
    const returning=direction==='back';
    if(target===menu&&returning) {
        const drawerId=sourceDrawer||(!from.open&&CLG_NATIVE.find(([id])=>
            clgId(id)?.querySelector(':scope > .drawer-content.openDrawer:not(.pinnedOpen)'))?.[0]);
        const child=drawerId?clgId(drawerId)?.querySelector(':scope > .drawer-content.openDrawer'):from.open?from:null;
        if(child) {
            clgRequestedView='menu';
            clgViews.menuButton.setAttribute('aria-expanded','true');
            clgCloseUnpinned(drawerId,{immediate:true});
            const retire=()=>drawerId?clgCloseNative(drawerId,{immediate:true}):clgCloseSheet(child,{immediate:true});
            const launcher=drawerId?clgId('clg-open-'+drawerId):focus;
            const shown=await clgMotion.returnToMenu(menu,child,retire,launcher,clgMenuScroll);
            return !!shown&&intent===clgNavigationEpoch;
        }
    }
    const otherDrawers=clgCloseUnpinned(sourceDrawer,{immediate:!returning});
    const betweenPages=from.open||!!sourceDrawer||otherDrawers.length>0;
    if(sourceDrawer)otherDrawers.push(clgCloseNative(sourceDrawer,{immediate:!returning}));
    clgRequestedView=target===clgViews.menu?'menu':'appearance';
    clgViews.menuButton.setAttribute('aria-expanded',String(target===clgViews.menu));
    // Only one settings surface can paint its backdrop. A push retires the
    // parent before sliding in the child. A pop slides out the child first.
    await Promise.all([clgCloseSheet(from,{kind:'page',immediate:!returning}),...otherDrawers]);
    if(intent!==clgNavigationEpoch||!clgActive)return false;
    const kind=betweenPages?'page':'sheet';
    if(target===clgViews.appearance)clgViews.appearanceEntryKind=kind;
    const entering=clgMotion.show(target,{kind,immediate:betweenPages&&returning,show:()=>{
        if(!target.open)target.showModal();
    }});
    focus?.focus({preventScroll:true});
    const shown=await entering;
    return !!shown&&intent===clgNavigationEpoch;
}
function clgShowMenu(sourceDrawer) {
    if(!clgActive||!clgViews||clgPromptPromise)return Promise.resolve(false);
    if(clgViews.menu.hasAttribute('data-clg-returning'))return Promise.resolve(true);
    clgRequestedView='menu';
    if(!clgViews.appearance.open&&!sourceDrawer)clgReturnFocus=document.activeElement;
    clgNativePanelTools();
    return clgPresentSettings(clgViews.menu,clgViews.menu.querySelector('#clg-appearance-button'),{direction:'back',sourceDrawer});
}
async function clgShowAppearance() {
    clgRequestedView='appearance';
    try {
        if(clgActive&&!clgHasDraftChanges())clgRecordNativeChanges();
        if(!clgActive||(!clgHasDraftChanges()&&clgNativeNeedsRefresh)){
            if(!clgAppearanceOpening){
                clgAppearanceOpening=clgInitialize({forceEnable:true});
                const loading=clgAppearanceOpening;
                const clearOpening=()=>{if(clgAppearanceOpening===loading)clgAppearanceOpening=undefined;};
                loading.then(clearOpening,clearOpening);
            }
            await clgAppearanceOpening;
        }
        if(!clgActive||!clgModel||clgRequestedView!=='appearance')return false;
        if(!document.activeElement?.closest?.('#clg-menu, #clg-appearance-dialog'))clgReturnFocus=document.activeElement;
        if(!clgModel.isEditing())clgBeginDraft();
        clgUI.open();
        return await clgPresentSettings(clgViews.appearance,clgId('clr-page-title'),{direction:'forward'});
    }catch(error){clgFail(error);return false;}
}
function clgAskUnsaved() {
    if(clgPromptPromise)return clgPromptPromise;
    clgPromptFocus=document.activeElement;
    clgPromptPromise=new Promise(resolve=>clgPromptResolve=resolve);
    clgPromptSettling=false;
    for(const button of clgViews.prompt.querySelectorAll('[data-clg-choice]'))button.disabled=false;
    clgMotion.show(clgViews.prompt,{kind:'prompt',show:()=>{if(!clgViews.prompt.open)clgViews.prompt.showModal();}})
        .catch(error=>{clgNotice(error.message);clgSettlePrompt('stay',{immediate:true});});
    clgViews.prompt.querySelector('[data-clg-choice="stay"]')?.focus({preventScroll:true});
    return clgPromptPromise;
}
function clgSettlePrompt(choice,{immediate=false}={}) {
    if(!clgPromptResolve||(clgPromptSettling&&!immediate))return Promise.resolve(false);
    const intent=++clgPromptEpoch,resolve=clgPromptResolve;
    clgPromptSettling=true;
    for(const button of clgViews.prompt.querySelectorAll('[data-clg-choice]'))button.disabled=true;
    return clgCloseSheet(clgViews.prompt,{kind:'prompt',immediate}).then(completed=>{
        if(intent!==clgPromptEpoch)return false;
        clgPromptResolve=null;clgPromptPromise=null;clgPromptSettling=false;
        if(clgActive&&clgPromptFocus?.isConnected&&!clgPromptFocus.closest('dialog:not([open]), [hidden], [inert]'))
            clgPromptFocus.focus({preventScroll:true});
        resolve(completed?choice:'stay');
        return completed;
    });
}
async function clgDiscard() {
    const conflicted=!!clgConflict;
    if(conflicted){clgRenderer?.release();clgRenderer=null;clgActive=false;}
    try{clgModel?.cancel();}catch(error){console.warn('[Clear Liquid Glass] 放弃预览：',error);}
    clgStatus='';
    if(conflicted){clgConflict='';await clgInitialize();}
}
async function clgResolveDraft() {
    if(!clgModel?.isEditing())return true;
    const state=clgModel.state();
    if(state.saving)return false;
    if(!state.dirty&&!state.modeDirty){await clgDiscard();return true;}
    const choice=await clgAskUnsaved();
    if(!clgActive||!clgEnabled)return false;
    if(choice==='stay'){
        if(clgViews.menu.open){clgUI.refresh();await clgPresentSettings(clgViews.appearance,clgId('clr-page-title'),{direction:'forward'});}
        return false;
    }
    if(choice==='discard'){await clgDiscard();return true;}
    const result=await clgModel.save();
    if(!result){clgUI.refresh();await clgPresentSettings(clgViews.appearance,clgId('clr-page-title'),{direction:'forward'});return false;}
    clgStatus=result.status||'已保存';return true;
}
async function clgExitSettings() {
    if(!await clgResolveDraft())return;
    if(!clgActive)return;
    clgRequestedView='closed';
    const intent=++clgNavigationEpoch;
    await Promise.all([clgCloseSheet(clgViews.appearance,{kind:'sheet'}),clgCloseMenu()]);
    if(intent!==clgNavigationEpoch||!clgActive)return;
    (clgReturnFocus?.isConnected&&!clgReturnFocus.closest('dialog:not([open]), [hidden], [inert]')&&!clgViews.appearance.contains(clgReturnFocus)?clgReturnFocus:clgViews.menuButton)?.focus({preventScroll:true});
}
async function clgSetNavigation(enabled) {
    if(!await clgResolveDraft())return;
    const ctx=clgContext();if(!ctx?.extensionSettings)return;
    ++clgLifecycleEpoch;
    if(!enabled)clgRequestedView='closed';
    const previous=clgCopy(ctx.extensionSettings[CLG_KEY]||{});
    const next={...previous,enabled};
    ctx.extensionSettings[CLG_KEY]=next;
    try {
        await clgAdapter.persistSettings(settings=>settings?.extension_settings?.[CLG_KEY]?.enabled===enabled);
        if(enabled)await clgInitialize({forceEnable:true});else clgDeactivate();
    }catch(error){
        if(clgAdapter.equivalent(ctx.extensionSettings[CLG_KEY],next))ctx.extensionSettings[CLG_KEY]=previous;
        clgNotice(error.message);
    }
}
function clgBackdrop(event,sheet) {
    if(event.target!==sheet)return false;
    const r=sheet.getBoundingClientRect();
    return event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom;
}
function clgMakeUI() {
    const toolbar=document.createElement('div');toolbar.id='clg-toolbar';toolbar.className='clg-ui';toolbar.hidden=true;
    const menuButton=clgButton('clg-menu-button','打开设置','grid');
    menuButton.setAttribute('aria-haspopup','dialog');menuButton.setAttribute('aria-controls','clg-menu');menuButton.setAttribute('aria-expanded','false');
    const themeButton=clgButton('clg-theme-button','切换主题','moon');toolbar.append(menuButton,themeButton);
    const menu=document.createElement('dialog');menu.id='clg-menu';menu.className='clg-ui clg-glass clg-settings-menu';menu.setAttribute('aria-labelledby','clg-menu-title');
    menu.innerHTML='<header class="clg-settings-header"><h2 id="clg-menu-title">设置</h2><button type="button" class="clg-menu-done">完成</button></header><div id="clg-menu-list"><div class="clg-menu-appearance-group"></div><div class="clg-menu-native-group"></div></div>';
    const appearanceButton=clgListRow('clg-appearance-button','外观设置','sliders');
    const menuReloadButton=clgListRow('clg-refresh-button','刷新酒馆','refresh');
    menuReloadButton.querySelector('.clg-menu-chevron').remove();
    menuReloadButton.addEventListener('click',()=>{
        const confirm=document.createElement('dialog');
        confirm.id='clg-refresh-dialog';
        confirm.className='clg-ui clg-glass';
        confirm.setAttribute('aria-labelledby','clg-refresh-title');
        confirm.innerHTML='<h2 id="clg-refresh-title">刷新酒馆？</h2><p>页面将重新加载。</p><button type="button" autofocus>取消</button> <button type="button" data-reload>刷新</button>';
        menu.append(confirm);
        confirm.addEventListener('close',()=>confirm.remove(),{once:true});
        confirm.addEventListener('click',event=>{
            event.stopPropagation();
            if(event.target.closest('[data-reload]'))window.location.reload();
            else if(event.target.closest('button')||clgBackdrop(event,confirm))confirm.close();
        });
        confirm.addEventListener('cancel',event=>event.stopPropagation());
        confirm.showModal();
    });
    menu.querySelector('.clg-menu-appearance-group').append(appearanceButton,menuReloadButton);
    for(const[id,label,glyph]of CLG_NATIVE){const row=clgListRow('clg-open-'+id,label,glyph);row.addEventListener('click',()=>clgOpenNative(id).catch(error=>clgNotice(error.message)));menu.querySelector('.clg-menu-native-group').append(row);}
    const appearance=document.createElement('dialog');appearance.id='clg-appearance-dialog';appearance.className='clg-ui clg-glass';
    const prompt=document.createElement('dialog');prompt.id='clg-unsaved-dialog';prompt.className='clg-ui clg-glass';prompt.setAttribute('aria-labelledby','clg-unsaved-title');
    prompt.innerHTML='<h2 id="clg-unsaved-title">保存外观修改？</h2><p>本次修改尚未保存。</p><button type="button" data-clg-choice="save">保存修改</button><button type="button" data-clg-choice="discard">放弃修改</button><button type="button" data-clg-choice="stay">继续编辑</button>';
    const notice=document.createElement('div');notice.id='clg-notice';notice.className='clg-ui';notice.setAttribute('role','status');notice.hidden=true;
    const entry=document.createElement('div');entry.id='clg-extension-settings';entry.className='clg-extension-entry';
    entry.innerHTML='<b>Clear Liquid Glass 3.1.1</b><p id="clg-runtime-status"></p><button type="button" class="menu_button" id="clg-settings-entry">打开外观设置</button><button type="button" class="menu_button" id="clg-enable-nav">启用 Clear 导航</button><button type="button" class="menu_button" id="clg-native-nav">恢复原版导航</button>';
    const host=clgId('extensions_settings2')||clgId('extensions_settings')||clgId('rm_extensions_block');
    if(!host)throw new Error('没有找到扩展设置容器。');
    host.append(entry);
    const fallback=document.createElement('div');fallback.className='clg-user-appearance-entry';
    fallback.innerHTML='<button type="button" id="clg-user-appearance-button" class="menu_button">Clear 外观设置</button>';
    clgId('user-settings-block')?.prepend(fallback);
    document.body.append(toolbar,menu,appearance,prompt,notice);
    clgViews={toolbar,menuButton,themeButton,menu,appearance,prompt,notice,entry,fallback,
        status:clgId('clg-runtime-status'),settingsEntry:clgId('clg-settings-entry'),fallbackEntry:clgId('clg-user-appearance-button')};
    const editingAction=fn=>(...args)=>{clgStatus='';if(clgConflict)throw new Error(clgConflict);return fn(...args);};
    CLGFonts.setStatusHandler(()=>clgUI?.updateFontStatus());
    clgUI=createRefinedUI(appearance,{motion:clgMotion,getState:clgState,change:editingAction((...a)=>clgModel.change(...a)),
        changeType:editingAction((...a)=>clgModel.changeType(...a)),rename:editingAction(name=>clgModel.rename(name)),
        setFloors:editingAction(value=>clgModel.setFloors(value)),setIcon:editingAction(value=>clgModel.setIcon(value)),
        selectMode:editingAction(mode=>clgModel.selectMode(mode)),reset:editingAction(section=>clgModel.reset(section)),
        setWallpaper:editingAction(value=>clgModel.setWallpaper(value)),
        listWallpapers:()=>clgWallpaper.list(),currentWallpaper:()=>clgWallpaper.current(),
        wallpaperUrl:file=>'/backgrounds/'+encodeURIComponent(file),
        adoptTypeDefaults:values=>{
            const mode=clgModel.state().mode;
            const changed=clgModel.adoptTypeDefaults(values,mode);
            if(changed)clgRender(clgModel.state().profiles[mode],mode);
            return changed;
        },
        save:clgSaveFromUI,backToSettings:clgShowMenu});
    for(const root of [toolbar,menu,prompt])clgMotion.bind(root);
    const refreshButton=document.createElement('button');refreshButton.type='button';refreshButton.id='clg-refresh-after-rename';refreshButton.textContent='刷新页面';refreshButton.hidden=true;
    refreshButton.addEventListener('click',async()=>{
        if(!await clgResolveDraft())return;
        if(clgId('send_textarea')?.value?.trim()){clgNotice('输入框还有未发送的文字。请先发送或复制，再刷新页面。');return;}
        window.location.reload();
    });
    appearance.querySelector('.clr-footer').append(refreshButton);clgViews.refreshButton=refreshButton;
    menuButton.addEventListener('click',()=>clgShowMenu().catch(error=>clgNotice(error.message)));
    themeButton.addEventListener('click',()=>clgSwitchSaved(clgModel.state().mode==='light'?'dark':'light'));
    appearanceButton.addEventListener('click',clgShowAppearance);
    clgViews.settingsEntry.addEventListener('click',clgShowAppearance);clgViews.fallbackEntry?.addEventListener('click',clgShowAppearance);
    clgId('clg-enable-nav').addEventListener('click',()=>clgSetNavigation(true));clgId('clg-native-nav').addEventListener('click',()=>clgSetNavigation(false));
    menu.querySelector('.clg-menu-done').addEventListener('click',clgExitSettings);
    for(const sheet of [menu,appearance]) {
        sheet.addEventListener('cancel',event=>{event.preventDefault();clgExitSettings();});
        sheet.addEventListener('click',event=>{if(clgBackdrop(event,sheet))clgExitSettings();});
        for(const name of ['mousedown','touchstart'])sheet.addEventListener(name,event=>event.stopPropagation());
    }
    function nativeOutside(event) {
        if(!clgActive||!clgEnabled||!clgRequestedView.startsWith('native:'))return;
        const target=event.target;
        if(!(target instanceof Element)||document.querySelector('dialog[open]')||
            target.closest('.drawer-content,.drawer-toggle,.clg-ui,button,a,input,textarea,select,[role="dialog"],[role="button"],.popup,.ui-widget,.select2-container,.select2-dropdown,.popper'))return;
        const id=clgRequestedView.slice(7);
        const panel=clgId(id)?.querySelector(':scope > .drawer-content.openDrawer:not(.pinnedOpen)');
        if(!panel)return;
        event.stopImmediatePropagation();
        if(event.type==='click'){
            event.preventDefault();
            clgRequestedView='closed';
            clgCloseNative(id,{kind:'sheet'});
        }
    }
    for(const type of ['pointerdown','mousedown','touchstart','touchend','mouseup','click'])
        window.addEventListener(type,nativeOutside,true);
    for(const name of ['mousedown','touchstart'])toolbar.addEventListener(name,event=>event.stopPropagation());
    prompt.addEventListener('cancel',event=>{event.preventDefault();clgSettlePrompt('stay');});
    prompt.addEventListener('click',event=>{const choice=event.target.closest('[data-clg-choice]');if(choice)clgSettlePrompt(choice.dataset.clgChoice);});
    window.addEventListener('beforeunload',event=>{const state=clgModel?.state();if(state?.editing&&(state.dirty||state.modeDirty)){event.preventDefault();event.returnValue='';}});
}
function clgAttachNativeListeners() {
    const select=clgId('themes');
    if(select&&!clgNativeListeners.has(select)) {
        clgNativeListeners.add(select);
        // Capture runs before the native direct change listener. Managed themes
        // use fresh server-backed records instead of the native private cache.
        select.addEventListener('change',event=>{
            if(clgNativeSync||!clgEnabled)return;
            const destination=clgAdapter.resolveByName(select.value);
            if(destination&&clgActive&&clgThemes?.[destination.mode]?.name===select.value) {
                event.stopImmediatePropagation();event.preventDefault();
                const name=clgNativeThemeValue;
                select.value=name;
                clgSwitchSaved(destination.mode).finally(()=>{select.value=clgContext()?.powerUserSettings?.theme||name;});
            }else{
                clgDeactivate();
                setTimeout(()=>clgQueueRefresh(),0);
            }
        },true);
    }
    const nativeIds=[...CLGAppearanceCodec.FIELDS.map(row=>row[3]),'blur_strength','blur_strength_counter','mesIDDisplayEnabled',
        'font_scale','font_scale_counter','chat_width_slider','chat_width_counter','sheld_width','avatar_style','chat_display',
        'shadow-color-picker','shadow_width','shadow_width_counter','noShadowsmode','customCSS','media_display',
        'compact_input_area','reduced_motion','user-mes-blur-tint-color-picker','bot-mes-blur-tint-color-picker'];
    for(const id of nativeIds) {
        const element=clgId(id);if(!element||clgNativeListeners.has(element))continue;
        clgNativeListeners.add(element);
        // Picker changes do not bubble. Input also covers native range sliders.
        element.addEventListener('change',clgOnNativeInput);element.addEventListener('input',clgOnNativeInput);
    }
    const settings=clgId('user-settings-block');
    if(settings&&!clgNativeListeners.has(settings)){
        clgNativeListeners.add(settings);
        settings.addEventListener('input',clgOnNativeInput);settings.addEventListener('change',clgOnNativeInput);
    }
}
async function clgBoot() {
    if(!clgEnabled)return;
    try {
        if(!clgBooted) {
            const ctx=clgContext(),events=ctx?.eventTypes||ctx?.event_types;
            if(events?.CHAT_CHANGED)ctx.eventSource.on(events.CHAT_CHANGED,clgRefreshChatAppearance);
            if(events?.FORCE_SET_BACKGROUND)ctx.eventSource.on(events.FORCE_SET_BACKGROUND,()=>setTimeout(()=>clgWallpaper.refresh(),0));
            if(events?.SETTINGS_UPDATED)ctx.eventSource.on(events.SETTINGS_UPDATED,()=>{
                if(!clgModel?.state().saving&&!clgSwitching&&!clgNativeSync)clgOnNativeInput();
            });
            clgBooted=true;
        }
        await clgInitialize();
    }catch(error){clgFail(error);}
}
export function onDisable() {
    clgRequestedView='closed';
    clgEnabled=false;clearTimeout(clgRefreshTimer);clearTimeout(clgNativeTimer);
    if(clgPromptResolve)clgSettlePrompt('stay',{immediate:true});
    clgDeactivate();clgModel?.cancel();clgConflict='';clgSetEntries(false);
}
export function onEnable() {clgEnabled=true;return clgBoot();}
const clgInitialContext=clgContext();
const clgAppReady=(clgInitialContext?.eventTypes||clgInitialContext?.event_types)?.APP_READY;
if(clgAppReady)clgInitialContext.eventSource.on(clgAppReady,clgBoot);
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>{if(clgId('themes'))clgBoot();},{once:true});
else if(clgId('themes')&&clgInitialContext?.powerUserSettings)queueMicrotask(clgBoot);
