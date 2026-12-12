// Pixel Hoops — 将逐人独立原画的五官参数画回现有头部投影。选择只影响外观。
(function(){
 const PH=window.PH=window.PH||{}, {round,floor,max,min,abs}=Math,cl=(x,a,b)=>max(a,min(b,x)),colors=new Map(),choices=new Map();
 function color(base,to,u){
   const k=base+to+u;if(colors.has(k))return colors.get(k);
   let c='#';for(const i of [1,3,5]){const a=parseInt(base.slice(i,i+2),16),b=parseInt(to.slice(i,i+2),16);c+=round(a+(b-a)*u).toString(16).padStart(2,'0')}colors.set(k,c);return c;
 }
 const marks={"erving":{"beard":"goatee","stache":"joined","pick":"A"},"jordan":{"stache":"light","pick":"C"},"kareem":{"beard":"goatee","stache":"joined","goggles":true,"pick":"C"},"hakeem":{"stache":"joined","pick":"A"},"magicjohnson":{"beard":"goatee","stache":"joined","pick":"A"},"bird":{"stache":"gold","hair":"#c59b3e","noBeard":true,"pick":"A"},"duncan":{"beard":"stubble","pick":"A"},"garnett":{"beard":"goatee","pick":"C"},"kobe":{"beard":"stubble","pick":"A"},"wade":{"beard":"boxed","stache":"light","pick":"A"},"dirk":{"beard":"boxed","beardColor":"#ab783c","hair":"#c49949","pick":"C"},"shaq":{"beard":"goatee","stache":"joined","pick":"A"},"payton":{"beard":"goatee","stache":"joined","pick":"A"},"iverson":{"band":"#20263b","beard":"goatee","stache":"light","pick":"A"},"carter":{"beard":"goatee","stache":"joined","pick":"C"},"stockton":{"hair":"#79593b","pick":"A"},"nash":{"hair":"#5a412f","noBeard":true,"pick":"A"},"rallen":{"band":"#007342","beard":"goatee","stache":"joined","pick":"A"},"ginobili":{"beard":"stubble","pick":"A"},"rodman":{"dyed":["#d6cb4a","#d34e48","#5d9d55","#3c7caa"],"beard":"stubble","pick":"A"},"bwallace":{"band":"#283948","beard":"boxed","stache":"joined","pick":"C"},"rip":{"beard":"goatee","stache":"light","pick":"A"}};
 function details(C){const m=marks[C.inkKey];return m&&of(C)?.[23]===1&&m.pick===(choices.get(C.inkKey)||PH.boundRoster?.defaults[C.inkKey])?m:null}
 function of(C){const key=C.inkKey,v=choices.get(key)||PH.boundRoster?.defaults[key];return v?PH.boundRoster?.variants[key]?.[v]:null}
 function use(key,slot){if(!slot){choices.delete(key);return true}if(!PH.boundRoster?.variants[key]?.[slot])return false;choices.set(key,slot);return true}
 const skinShadow = base => color(base,'#231b19',.18);
 const noseInk = skin => color(skin,'#291323',.43);
 // 未选稿的球员只从名单取特征，不替他在 A/B/C 中选稿。
 const neutral = [.49, .475, .218, .55, .65, .79, .76, 0, 0, 0, 0, 0];
 function profile(C) {
   return of(C) || (C.inkKey ? neutral : null);
 }
 // 用一条完整的背光面刻下颌。像素不足时，胡茬和胡须只留轮廓。
 function surface(c, C, p, x, y, w, h, f) {
   const skin = C.skin[1], mark = details(C);
   const side = Math.cos(f), back = Math.sin(f);
   c.fillStyle = skin;
   c.fillRect(x, y, w, h);
   c.fillStyle = skinShadow(skin);
   for (let j = 0; j < h; j++) {
     const t = (j + .5) / h;
     const width = round(w * (.06 + .22 * max(0, t - .22) + .13 * max(0, t - .66)) * (1 + .24 * side));
     if (width) c.fillRect(x + w - width, y + j, width, 1);
   }
   if (back > .35 || mark?.noBeard) return;
   const beard = mark?.beard || (C.beard === true ? 'full' : C.beard);
   if (!beard && p[10] < .44) return;
   const light = C.beardFit === 'light';
   c.fillStyle = mark?.beardColor || (light ? PH.shade(skin,.46) :
     color(skin, C.dyed ? '#241921' : C.hair, beard === 'stubble' ? .25 : beard === 'trimmed' ? .5 : .76));
   if (beard === 'goatee' || (!beard && p[10] < .68)) {
     const width = max(1, round(w * (light ? .28 : .24) * (1 - .38 * abs(side))));
     const center = w * (.5 + .32 * side);
     const depth = max(1, round(h * (light ? .124 : .129)));
     const left = x + round(center - width / 2);
     c.fillRect(left, y + h - depth, width, max(1,depth-1));
     if (depth >= 2) c.fillRect(left+1, y+h-1, max(1,width-2), 1);
     return;
   }
   const start = ({long:.58, full:.61, boxed:.65, trimmed:.74, stubble:.86})[beard] ?? .73;
   const jaw = beard === 'long' || beard === 'full' ? .82 : .91;
   for (let j = round(h * start); j < h; j++) {
     const t = (j + .5) / h;
     const edge = round(w * (.09 + .3 * (t - start) / (1 - start)));
     if (t >= jaw) c.fillRect(x, y + j, w, 1);
     else {
       c.fillRect(x, y + j, edge, 1);
       c.fillRect(x + w - edge, y + j, edge, 1);
     }
   }
 }
 // 眼型来自脸谱和本人特征。左右眼共用一条视线，远眼按头部转角收短。
 // 每种眼型的可见开口只占一至三行。眉压、上睑和眼距比加大眼白更有效。
 const eyeShape = {
   tmac:'hooded', kobe:'focus', jordan:'focus', shaq:'focus', yao:'narrow',
   garnett:'focus', iverson:'focus', nash:'narrow', luka:'soft', curry:'open',
   kawhi:'hooded', durant:'hooded', lebron:'focus', duncan:'soft', harden:'soft',
 };
 function features(c, C, p, x, y, w, h, f) {
   const back = Math.sin(f);
   if (back > .35) return;
   const mark = details(C), skin = C.skin[1], side = Math.cos(f), front = max(0,-back);
   const shape = C.eyes || eyeShape[C.inkKey] || (C.brow === 'heavy' ? 'focus' : 'normal');
   const low = shape === 'hooded', narrow = shape === 'narrow', focus = shape === 'focus';
   const small = h < 13 || w < 10, tiny = h < 8 || w < 7;
   const [off,eyfrac,ewfrac,brow,nose,mo,mw,teeth,op] = p;
   const shade = noseInk(skin);
   const lit = color(skin, '#ffd3a5', .30), white = color('#fdf1df',skin,.27);
   const rect = (a,b,W,H,col) => {
     const xx = cl(round(a),0,w-1), yy = cl(round(b),0,h-1);
     c.fillStyle = col;
     c.fillRect(x+xx,y+yy,min(w-xx,max(1,round(W))),min(h-yy,max(1,round(H))));
   };
   const ey = cl(round((h-1) * (eyfrac + (low ? .021 : 0))), 2, h-3);
   const eh = cl(round(h * (narrow ? .045 : low ? .052 : shape === 'open' ? .087 : .068)), 1, 3);
   const scale = min(w, h * .96);
   const ew = cl(round(scale * (ewfrac + (low || narrow ? .015 : -.014))), tiny ? 1 : w>=11 ? 3 : 2, max(2,floor(w*.275)));
   const dist = max((ew+1)/2, round(w * .45 * Math.sin(off)));
   const mid = w * (.5 + .395 * side);
   const browInk = color(skin,'#180e17',cl(.54 + .34 * (p[21] ?? brow),.57,.87));
   const lid = low ? PH.shade(skin,.57) : shade;
   const high = h >= 19 && w >= 14;
   const rise = cl(round(h * (focus ? .10 : low ? .119 : .134)), 2, 5);
   const by = ey - rise, bh = min(rise-1,max(1,round(h * (focus ? .062 : .044))));
   const half = front > .86 ? dist : dist * front;
   // 头转向侧面时，下巴、鼻尖、眼眶沿不同半径转动，避免远眼贴在近眼上。
   for (const s of [-1,1]) {
     const far = s*side > 0, vis = front*Math.cos(off) - s*side*Math.sin(off);
     if (far && (vis < .13 || 2*half < ew+.45)) continue;
     const W = far && front < .86 ? max(1,round(ew * cl(vis*1.8,0,1))) : ew;
     const center = mid + s * half - side * w * max(0,.86-front)*.12;
     const ex = cl(round(center-W*.5), 0, w-W);
     const pw = max(1, W===3 ? 1 : round(W*.48));
     const px = cl(round((W-pw)*(.5+.32*side) - (W===2 && front>.85 ? s*.25 : 0)),0,W-pw);
     if (!tiny && !C.mask) {
       const extra = high && (brow > .65 || focus || low) ? 1 : 0;
       rect(ex-(s<0?extra:0),by,W+extra,bh,browInk);
       if (high && W >= 3) {
         // 内眉略压低，外端错一格，避免方块眉和方块眼叠成两条横杠。
         const inner = s<0 ? ex + W - 2 : ex;
         if (focus) rect(inner,by+bh,2,1,browInk);
         else rect(s<0 ? ex-1 : ex+W-1,by+1,2,1,browInk);
       }
     }
     if (W >= 3 && (high || low && h>=14)) rect(ex,ey-1,W,1,lid);
     if (W > 1) rect(ex,ey,W,eh,W===2 ? color(white,skin,.10) : white);
     rect(ex+px,ey,pw,eh,'#21151a');
     if (W >= 4 && eh >= 2) {
       rect(s<0 ? ex : ex+W-1, ey+eh-1, 1,1,skin);
       if (low) rect(ex,ey+eh,W-1,1,shade);
       if (pw >= 3 && high) rect(ex+px,ey,1,1,color(skin,white,.4));
     }
   }
   if (C.brow === 'joined' && front > .66 && !small) rect(mid-dist,by,dist*2,1,browInk);
   const nx = cl(round((w-1)*(.5+.45*side)),1,w-2);
   const ny = cl(round((h-1) * nose),ey+eh+(tiny?0:1),h-2);
   const nw = tiny ? 1 : cl(round(scale * (.14 + .04 * abs(p[11]))),2,5);
   const nl = cl(nx-floor(nw/2),0,w-nw);
   if (!tiny && ny>ey+eh) {
     const height = min(ny-ey-eh, max(1,round(h*.096)));
     rect(cl(nx-(side>.3?1:0),0,w-1),ny-height,1,height,lit);
     if (high && front > .58 && height>1) rect(nx+1,ny-height+1,1,height-1,skinShadow(skin));
   }
   rect(nl,ny,nw,1,shade);
   const mx = w*(.5+.37*side);
   const my = cl(round((h-1)*mo),ny+(h>=10?2:1),h-1);
   const smile = C.smile || (teeth>.14 && op>.31);
   const width = cl(round(w * (.34*mw + (smile ? .06 : 0))*(.54+.46*front)),2,w-1);
   const ml = cl(round(mx-width/2),0,w-width);
   const lip = color(skin,'#29131d',.60+.29*(p[22]??.54));
   const stache = mark?.stache || (C.beardFit==='light' ? 'light' : '');
   if (stache && width>=4 && my-ny>=3) {
     const moustache = C.beardFit === 'light' ? PH.shade(skin,.57) :
       stache === 'gold' ? '#aa7436' : color(skin,'#21141a',stache==='light'?.48:.72);
     rect(ml,my-1,width,1,moustache);
     if (high && width>5) rect(mx-.5,my-1,1,1,skin);
   }
   rect(ml,my,width,1,lip);
   if (!small && width>=4 && my+1<h) {
     if (smile) {
       rect(ml+1,my+1,width-2,1,white);
       if (high) rect(ml+1,my+2,width-2,1,lip);
     } else if (high) rect(ml+1,my+1,width-2,1,color(skin,'#f6a089',.38));
     if ((smile || p[20]>.018) && my-ny>=2) {
       rect(ml,my-1,1,1,lip); rect(ml+width-1,my-1,1,1,lip);
     }
   }
   if (C.mouthguard && width>=3) rect(ml+width-2,my,2,1,white);
   if ((C.mask || mark?.goggles) && w>=9 && front>.20) {
     const rim = C.mask ? '#d4e3e3' : color(skin,'#dfcfab',.64);
     const a = cl(round(mid-w*.41),0,w-2), b = cl(round(mid+w*.41)-1,a+1,w-1);
     const top = max(0,by-1), bottom = min(my-1, C.mask ? ny+1 : ey+eh+1);
     rect(a,top,b-a+1,1,rim);
     rect(a,top,1,ey-top,rim); rect(b,top,1,ey-top,rim);
     if (high && front>.83) {
       rect(a,ey,1,eh,rim); rect(b,ey,1,eh,rim);
     }
     if (bottom>ey+eh && front>.7) {
       rect(a,ey+eh,1,bottom-ey-eh,rim); rect(b,ey+eh,1,bottom-ey-eh,rim);
     }
     if (C.mask && bottom>ny) rect(a,bottom,b-a+1,1,rim);
     if (mark?.goggles && high && front>.75) {
       rect(a,ey+eh,dist,1,rim); rect(b-dist+1,ey+eh,dist,1,rim);
       rect(round(mid)-1,by+1,2,1,rim);
     }
   }
 }
 const seam=base=>color(base,'#000000',.095);
 function hairline(p,u){if(p.length<23)return 0;const loc=cl(u,0,1)*6,i=min(5,floor(loc));return p[12+i]+(p[13+i]-p[12+i])*(loc-i)}
 PH.boundInk={of,profile,use,surface,features,seam,skinShadow,noseInk,hairline,details,slot:key=>PH.boundRoster&&(choices.get(key)||PH.boundRoster.defaults[key])};
})();