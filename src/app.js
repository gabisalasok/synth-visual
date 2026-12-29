(()=>{'use strict';
const $=s=>document.querySelector(s);
const TAU=Math.PI*2, clamp=(v,a,b)=>v<a?a:v>b?b:v, lerp=(a,b,t)=>a+(b-a)*t;

/* ---------- modelo ---------- */
const PARAMS=[
  {id:'density',name:'DENS',full:'Densidad',min:5,max:100,def:50},
  {id:'speed',name:'SPEED',full:'Velocidad',min:0,max:100,def:35},
  {id:'distort',name:'DIST',full:'Distorsión',min:0,max:100,def:45},
  {id:'rotation',name:'ROT',full:'Rotación',min:-100,max:100,def:0},
  {id:'scale',name:'SIZE',full:'Tamaño',min:8,max:48,def:22},
  {id:'pulse',name:'PULSE',full:'Pulso',min:0,max:100,def:25},
  {id:'hue',name:'HUE',full:'Matiz',min:0,max:360,def:140},
  {id:'cycle',name:'CYCLE',full:'Ciclo de color',min:0,max:100,def:20},
  {id:'trail',name:'TRAIL',full:'Estela',min:0,max:92,def:55},
  {id:'chaos',name:'CHAOS',full:'Caos',min:0,max:100,def:0},
  {id:'opacity',name:'MIX',full:'Mezcla',min:0,max:100,def:100}
];
const PM=Object.fromEntries(PARAMS.map(p=>[p.id,p]));
const EFFECTS=['flow','tunnel','spiral','fractal','particle','wave','kaleido','grid','orbit','plasma','matrix','mandala','vortex','lissa','terrain','ripple'];
const FXNAME={flow:'FLOW',tunnel:'TUNNEL',spiral:'SPIRAL',fractal:'FRACTAL',particle:'PARTICLE',wave:'WAVE',kaleido:'KALEIDO',grid:'GRID',orbit:'ORBIT',plasma:'PLASMA',matrix:'MATRIX',mandala:'MANDALA',vortex:'VORTEX',lissa:'LISSAJOUS',terrain:'TERRAIN',ripple:'RIPPLE'};
const BLENDS=[['lighter','ADD'],['screen','SCREEN'],['source-over','NORMAL'],['difference','DIFF'],['exclusion','EXCL'],['overlay','OVERLAY']];
const SHAPES=['sine','tri','square','saw','rand'];
const COLORS=['#58ffb0','#ff5cf0','#5cd8ff','#ffc857'];
const CHARSETS={BLOQUES:'█▓▒░●○◆◇■□+x*·',BINARIO:'01',ASCII:'ASCII SYNTH 2026 ~#@&%+=/',SÍMBOLOS:'+-*/=<>{}[]()|\\^~#@&%$'};

let layers=[],lfos=[],sel=0,dur=30,mode='linear',snapOn=false;
let playing=false,rec=false,loop=false,time=0,fps=60;
const touch=new Set();
let GL=[],GN=1,dataStr='';

function defaults(){const o={};PARAMS.forEach(p=>o[p.id]=p.def);return o}
function mkLayer(i){return{i,color:COLORS[i],on:i<2,effect:EFFECTS[i*3%EFFECTS.length],blend:'lighter',params:defaults(),eff:defaults(),auto:{},fx:[],t:Math.random()*20,hp:0,rot:0,cv:null,cx:null}}
function mkLfo(){return{on:false,shape:'sine',rate:.2,depth:40,target:'0|distort',ph:0,sh:0,val:0}}

/* ---------- fuente de datos ---------- */
function parseData(str){
  dataStr=str;
  let g;
  const toks=str.trim().split(/[\s,;]+/).filter(Boolean);
  if(toks.length>=2&&toks.every(t=>/^\d{1,5}$/.test(t)))g=toks.map(n=>String.fromCodePoint(clamp(+n,33,65535)));
  else g=Array.from(str).filter(ch=>!/\s/.test(ch));
  GL=g.length?g:Array.from(CHARSETS.BLOQUES);GN=GL.length;
}

/* ---------- render ---------- */
const cv=$('#cv'),ctx=cv.getContext('2d');
let W=0,H=0;
function fit(){const r=$('#stage').getBoundingClientRect();W=Math.max(0,Math.floor(r.width));H=Math.max(0,Math.floor(r.height));if(W&&H&&(cv.width!==W||cv.height!==H)){cv.width=W;cv.height=H}}
new ResizeObserver(fit).observe($('#stage'));

let R,T,D,DI,PU,SZ,HB,CH,CX,CY,LROT,cL,curSize;
function pick(i){return GL[((i|0)%GN+GN)%GN]}
function put(i,x,y,s,h,l,a){
  if(CH>0){x+=(Math.random()-.5)*CH;y+=(Math.random()-.5)*CH}
  const sz=Math.max(5,Math.round(s));
  if(sz!==curSize){cL.font=sz+'px monospace';curSize=sz}
  const hh=(((HB+h)%360)+360)%360;
  cL.fillStyle='hsla('+(hh|0)+',88%,'+(clamp(l,18,92)|0)+'%,'+((clamp(a,0,1)*100|0)/100)+')';
  cL.fillText(pick(i),x,y);
}
function field(cell,fn){
  const rot=Math.abs(LROT)>.001, px=rot?(Math.hypot(W,H)-W)/2:0, py=rot?(Math.hypot(W,H)-H)/2:0;
  let c=cell;
  while(((W+2*px)/c)*((H+2*py)/c)>14000)c*=1.15;
  const i0=Math.floor(-px/c),i1=Math.ceil((W+px)/c),j0=Math.floor(-py/c),j1=Math.ceil((H+py)/c);
  for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++)fn(i,j,i*c,j*c);
}
const sp=v=>SZ*(1+Math.sin(v)*PU*.5);
const hash=n=>{const x=Math.sin(n*12.9898)*43758.5453;return x-Math.floor(x)};

const FX={
  flow(){field(lerp(76,20,D),(i,j,x,y)=>{
    put(i+j+(T*3|0),x+Math.sin(j*.35+T)*DI*.7,y+Math.cos(i*.3+T*1.1)*DI*.7,sp(T*2+i+j),i*4+j*4,52+Math.sin(T+i*.3)*18,1)})},
  tunnel(){const rings=16,n=Math.round(6+D*26),maxR=Math.hypot(W,H)*.5;
    for(let k=0;k<rings;k++){const z=(k/rings+T*.12)%1,r=z*z*maxR*.9+8;
      for(let j=0;j<n;j++){const a=j/n*TAU+k*.3+T*.2,w=Math.sin(a*3+T*2)*DI*.5*z;
        put(k+j,CX+Math.cos(a)*(r+w),CY+Math.sin(a)*(r+w),SZ*(.35+z*1.3)*(1+Math.sin(T*3+j)*PU*.4),z*200+k*5,38+z*32,clamp(z*1.6,0,1))}}},
  spiral(){const N=Math.round(120+D*900),R0=Math.min(W,H)*.5;
    for(let i=0;i<N;i++){const p=i/N,a=p*TAU*5+T,r=p*R0+Math.sin(T*2+p*9)*DI*.5;
      put(i+(T*4|0),CX+Math.cos(a)*r,CY+Math.sin(a)*r,SZ*(.4+p*.9)*(1+Math.sin(T*3-p*12)*PU*.5),p*300,50+p*20,1-p*.4)}},
  fractal(){const depth=D<.4?4:D<.8?5:6,spread=.45+DI/100*1.1,len0=Math.min(W,H)*.13;
    const rec_=(x,y,len,ang,dp)=>{if(dp===0)return;
      const ex=x+Math.cos(ang)*len,ey=y+Math.sin(ang)*len;
      put(dp+(T*4|0),ex,ey,SZ*(.4+dp*.12)*(1+Math.sin(T*2+dp)*PU*.4),dp*50+ang*20,45+dp*8,1);
      for(let k=-1;k<=1;k++)rec_(ex,ey,len*.56,ang+k*spread+Math.sin(T+dp)*.12,dp-1)};
    for(let a=0;a<6;a++)rec_(CX,CY,len0*(1+Math.sin(T)*.15),a/6*TAU+T*.15,depth)},
  particle(){const N=Math.round(100+D*800),R0=Math.min(W,H)*.62;
    for(let i=0;i<N;i++){const life=(T*.18+i*.61803)%1,a=i*2.39996+T*.15+Math.sin(T*.7+i)*DI*.004,r=life*R0;
      put(i,CX+Math.cos(a)*r,CY+Math.sin(a)*r,SZ*(.4+life*.9)*(1+Math.sin(T*3+i)*PU*.5),i*3+life*120,45+life*30,1-life)}},
  wave(){field(lerp(70,22,D),(i,j,x,y)=>{
    const w1=Math.sin(i*.35+T*2)*DI*.6,w2=Math.cos(j*.3+T*2.6)*DI*.4,w3=Math.sin((i+j)*.15+T)*DI*.3;
    put(i*j+(T*5|0),x+w3*.5,y+w1+w2,sp(T+i+j),(w1+w2)*2+i*2,50+(w1+w2)*.2,1)})},
  kaleido(){const segs=8,wedge=TAU/segs,n=Math.round(20+D*110),R0=Math.min(W,H)*.48;
    for(let i=0;i<n;i++){const p=i/n,th=p*TAU*1.5+T*.3,a=Math.abs(((th%wedge)+wedge)%wedge-wedge/2),r=R0*(.12+p*.88)+Math.sin(T*1.3+p*8)*DI*.6;
      for(let k=0;k<segs;k++)for(let s=-1;s<=1;s+=2){const an=k*wedge+a*s;
        put(i+k,CX+Math.cos(an)*r,CY+Math.sin(an)*r,sp(T*2+i*.4),k*45+p*90,52+p*14,1)}}},
  grid(){field(lerp(72,22,D),(i,j,x,y)=>{
    const dx=x-CX,dy=y-CY,d=Math.hypot(dx,dy)||1,push=Math.sin(d*.018-T*2)*DI*.55;
    put((d/22|0)+(T*3|0),x+dx/d*push,y+dy/d*push,SZ*(1+Math.sin(d*.02-T*2)*PU*.5),d*.35,50+Math.sin(d*.02-T*2)*16,1)})},
  orbit(){const base=Math.min(W,H)*.06;
    for(let o=0;o<7;o++){const n=Math.round(6+D*24)+o*2,r=base*(o+1.2)+Math.sin(T+o)*DI*.4,dir=o%2?1:-1;
      for(let i=0;i<n;i++){const a=i/n*TAU+T*dir*(.5+o*.12);
        put(i+o,CX+Math.cos(a)*r,CY+Math.sin(a)*r,SZ*(.7+Math.sin(T*2+o+i)*PU*.5),o*40,55,1)}}},
  plasma(){const cell=lerp(44,18,D);
    field(cell,(i,j,x,y)=>{const v=Math.sin(i*.18+T)+Math.sin(j*.16+T*.7)+Math.sin((i+j)*.12+T*1.3)+Math.sin(Math.hypot(i-CX/cell,j-CY/cell)*.22-T);
      put(Math.floor((v+4)*1.75),x+v*DI*.12,y+v*DI*.12,SZ*(1+v*.12*PU*2),(v+4)*45,35+(v+4)*7,1)})},
  matrix(){const cw=lerp(44,18,D),cols=Math.ceil(W/cw)+1,len=Math.round(8+D*12);
    for(let c=0;c<cols;c++){const h=hash(c+1),head=(T*(120+h*160)+h*H*5)%(H+len*cw),x=c*cw+Math.sin(T+c)*DI*.15;
      for(let k=0;k<len;k++){const y=head-k*cw*.9;if(y<-cw||y>H+cw)continue;
        put(c*7+k+(T*(5+h*8)|0),x,y,SZ*(.8+PU*.3*Math.sin(T*3+c)),c*2,k===0?92:48,1-k/len)}}},
  mandala(){const R0=Math.min(W,H)*.48;
    for(let k=0;k<9;k++){const n=Math.round((8+k*5)*(.5+D*.8)),r=R0*(k+1)/9+Math.sin(T*1.5+k)*DI*.2;
      for(let i=0;i<n;i++){const a=i/n*TAU+T*.25*(k%2?1:-1),w=Math.sin(T*2+k+i*.7)*DI*.18;
        put(k+i,CX+Math.cos(a)*(r+w),CY+Math.sin(a)*(r+w),SZ*(1-k*.04)*(1+Math.sin(T*3+i)*PU*.4),a*40+k*28,45+k*3,1)}}},
  vortex(){const n=Math.round(40+D*160),R0=Math.min(W,H)*.55;
    for(let s=0;s<5;s++)for(let i=0;i<n;i++){const p=i/n,a=p*TAU*1.4+s/5*TAU+T*(s%2?-.8:.8)+p*p*3,r=Math.pow(p,1.15)*R0+Math.sin(T*2+s+p*10)*DI*.3;
      put(i+s*9,CX+Math.cos(a)*r,CY+Math.sin(a)*r,SZ*(.4+p*.8)*(1+Math.sin(T*2+i*.1)*PU*.4),p*360+s*72,50+p*18,1-p*.5)}},
  lissa(){const n=Math.round(150+D*600),A=W*.42,B=H*.42;
    for(let c=0;c<3;c++)for(let i=0;i<n;i++){const u=i/n*TAU,x=CX+Math.sin(u*(3+c)+T*.6)*A,y=CY+Math.sin(u*(2+c+DI/100)+T*.4+c)*B;
      put(i+c,x,y,SZ*(.9+Math.sin(u*3+T*3)*PU*.4),u*50+c*100,55,.9)}},
  terrain(){const rows=22,cols=Math.round(14+D*22),hz=H*.32,sc=T*.35,idx=Math.floor(sc),fr=sc-idx;
    for(let j=0;j<rows;j++){const z=(j+fr)/rows,wid=j-idx,base=hz+z*z*(H-hz);
      for(let i=0;i<cols;i++){const hgt=Math.sin(i*.55+wid*.4+T*.3)*.6+Math.sin(i*.23-wid*.7)*.4;
        put(i+wid,CX+(i/(cols-1)-.5)*W*1.6*z,base-hgt*DI*.012*H*z,SZ*(.3+z*1.1),z*160+hgt*40,35+z*38+hgt*18,z)}}},
  ripple(){const R0=Math.hypot(W,H)*.5;
    for(let c=0;c<3;c++){const ox=CX+Math.sin(T*.4+c*2.1)*W*.25,oy=CY+Math.cos(T*.33+c*1.7)*H*.25;
      for(let k=0;k<9;k++){const life=(k/9+T*.12+c*.3)%1,r=life*R0*.6,n=clamp(Math.round(TAU*r/lerp(46,20,D)),8,120);
        for(let i=0;i<n;i++){const a=i/n*TAU+T*.2,rr=r+Math.sin(a*4+T*3)*DI*.15;
          put(k+i,ox+Math.cos(a)*rr,oy+Math.sin(a)*rr,SZ*(1+PU*.4*Math.sin(T*4+k)),c*110+life*90,50,1-life)}}}}
};

function layerCanvas(L){
  if(!L.cv||L.cv.width!==W||L.cv.height!==H){L.cv=document.createElement('canvas');L.cv.width=W;L.cv.height=H;L.cx=L.cv.getContext('2d')}
  return L.cx;
}
function renderLayer(L){
  R=L.eff;T=L.t;D=R.density/100;DI=R.distort;PU=R.pulse/100;SZ=R.scale;HB=R.hue+L.hp;CH=R.chaos*.6;CX=W/2;CY=H/2;LROT=L.rot;
  const c=layerCanvas(L);cL=c;
  c.globalCompositeOperation='destination-out';c.fillStyle='rgba(0,0,0,'+(1-R.trail/100)+')';c.fillRect(0,0,W,H);
  c.globalCompositeOperation='source-over';
  c.save();c.translate(CX,CY);c.rotate(L.rot);c.translate(-CX,-CY);
  c.textAlign='center';c.textBaseline='middle';curSize=0;
  FX[L.effect]();
  c.restore();
}

/* ---------- LFO + automatización ---------- */
function lfoVal(l){const p=l.ph;
  switch(l.shape){case'sine':return Math.sin(p*TAU);case'tri':return p<.5?p*4-1:3-p*4;case'square':return p<.5?1:-1;case'saw':return p*2-1;default:return l.sh}}
function evalNum(pts,t){
  const n=pts.length;if(!n)return null;
  if(t<=pts[0].t)return pts[0].v;if(t>=pts[n-1].t)return pts[n-1].v;
  let i=1;while(pts[i].t<t)i++;
  const a=pts[i-1],b=pts[i],u=(t-a.t)/((b.t-a.t)||1e-6);
  if(mode==='step')return a.v;
  if(mode==='smooth')return a.v+(b.v-a.v)*(u*u*(3-2*u));
  return a.v+(b.v-a.v)*u;
}
function evalFx(pts,t){let e=null;for(const p of pts){if(p.t<=t)e=p.e;else break}return e}
function applyAuto(t){
  layers.forEach(L=>{
    PARAMS.forEach(p=>{const pts=L.auto[p.id];if(pts&&pts.length&&!touch.has(L.i+p.id))L.params[p.id]=evalNum(pts,t)});
    if(L.fx.length){const e=evalFx(L.fx,t);if(e&&e!==L.effect){L.effect=e;if(L.i===sel)syncSelects();refreshChips()}}
  });
}
function computeEff(dt){
  layers.forEach(L=>PARAMS.forEach(p=>L.eff[p.id]=L.params[p.id]));
  lfos.forEach(l=>{
    if(!l.on)return;
    const ph=l.ph+dt*l.rate;l.ph=ph;if(l.ph>=1){l.ph-=Math.floor(l.ph);l.sh=Math.random()*2-1}
    l.val=lfoVal(l);
    const [li,pid]=l.target.split('|'),L=layers[+li],P=PM[pid];if(!L||!P)return;
    L.eff[pid]+=l.val*l.depth/100*(P.max-P.min)/2;
  });
  layers.forEach(L=>PARAMS.forEach(p=>{if(p.id!=='hue')L.eff[p.id]=clamp(L.eff[p.id],p.min,p.max)}));
}

/* ---------- UI: capas ---------- */
function refreshChips(){
  const box=$('#chips');
  if(!box.children.length){
    layers.forEach(L=>{
      const b=document.createElement('button');b.className='chip';b.style.setProperty('--c',L.color);b.setAttribute('role','tab');
      b.innerHTML='<i class="dot" title="Activar o silenciar"></i><span>L'+(L.i+1)+'</span><em></em>';
      b.addEventListener('click',e=>{if(e.target.classList.contains('dot')){L.on=!L.on;refreshChips()}else selectLayer(L.i)});
      box.appendChild(b);
    });
  }
  layers.forEach((L,i)=>{const b=box.children[i];b.classList.toggle('off',!L.on);b.classList.toggle('sel',i===sel);b.setAttribute('aria-selected',i===sel);b.querySelector('em').textContent=FXNAME[L.effect]});
}
function syncSelects(){const L=layers[sel];$('#effSel').value=L.effect;$('#blendSel').value=L.blend;$('#layerTitle').textContent='CAPA L'+(L.i+1);$('#tlLayer').textContent='L'+(L.i+1);$('#tlLayer').style.color=L.color}
function selectLayer(i){sel=i;refreshChips();syncSelects();faders.forEach(f=>f.el.style.setProperty('--lc',layers[sel].color));buildLanes()}

/* ---------- UI: faders ---------- */
let faders=[];
function recordPoint(L,pid,v){
  const pts=L.auto[pid]||(L.auto[pid]=[]);
  for(let i=pts.length-1;i>=0;i--)if(Math.abs(pts[i].t-time)<.1)pts.splice(i,1);
  pts.push({t:time,v});pts.sort((a,b)=>a.t-b.t);
  if(L.i===sel)markLane(pid);
}
function buildFaders(){
  const box=$('#faders');box.innerHTML='';faders=[];
  PARAMS.forEach(p=>{
    const el=document.createElement('div');el.className='fader';el.tabIndex=0;el.setAttribute('role','slider');
    el.setAttribute('aria-label',p.full);el.setAttribute('aria-valuemin',p.min);el.setAttribute('aria-valuemax',p.max);
    el.innerHTML='<div class="f-track"><i class="f-fill"></i><i class="f-mod"></i><i class="f-thumb"></i></div><b class="f-name">'+p.name+'</b><output class="f-val"></output>';
    const track=el.firstChild,val=el.lastChild;let grab=null;
    const commit=v=>{
      v=Math.round(clamp(v,p.min,p.max));const L=layers[sel];L.params[p.id]=v;
      if(rec&&playing)recordPoint(L,p.id,v);
    };
    const fromY=e=>{const r=track.getBoundingClientRect();commit(p.min+clamp(1-(e.clientY-r.top)/r.height,0,1)*(p.max-p.min))};
    el.addEventListener('pointerdown',e=>{if(e.button!==0)return;el.setPointerCapture(e.pointerId);grab=sel+p.id;touch.add(grab);fromY(e);el.focus()});
    el.addEventListener('pointermove',e=>{if(grab)fromY(e)});
    const end=()=>{if(grab){touch.delete(grab);grab=null}};
    el.addEventListener('pointerup',end);el.addEventListener('pointercancel',end);
    el.addEventListener('dblclick',()=>commit(p.def));
    el.addEventListener('wheel',e=>{e.preventDefault();commit(layers[sel].params[p.id]+(e.deltaY<0?1:-1)*(p.max-p.min)/50)},{passive:false});
    el.addEventListener('keydown',e=>{
      const st=(p.max-p.min)/50*(e.shiftKey?5:1),cur=layers[sel].params[p.id];
      if(e.key==='ArrowUp'||e.key==='ArrowRight'){commit(cur+st);e.preventDefault()}
      else if(e.key==='ArrowDown'||e.key==='ArrowLeft'){commit(cur-st);e.preventDefault()}
      else if(e.key==='Home'){commit(p.min);e.preventDefault()}else if(e.key==='End'){commit(p.max);e.preventDefault()}
    });
    box.appendChild(el);faders.push({p,el,val,last:''});
  });
}
function syncFaders(){
  const L=layers[sel];
  faders.forEach(f=>{
    const p=f.p,b=L.params[p.id],e=L.eff[p.id],key=b+'|'+(e|0);
    if(key===f.last)return;f.last=key;
    const span=p.max-p.min;
    f.el.style.setProperty('--p',(b-p.min)/span);f.el.style.setProperty('--m',clamp((e-p.min)/span,0,1));
    f.el.classList.toggle('modded',Math.abs(e-b)>.5);
    f.val.textContent=Math.round(b);f.el.setAttribute('aria-valuenow',Math.round(b));
  });
}

/* ---------- UI: LFOs ---------- */
let lfoEls=[];
function buildLfos(){
  const box=$('#lfos');box.innerHTML='';lfoEls=[];
  const opts=layers.map(L=>'<optgroup label="L'+(L.i+1)+'">'+PARAMS.map(p=>'<option value="'+L.i+'|'+p.id+'">L'+(L.i+1)+' · '+p.name+'</option>').join('')+'</optgroup>').join('');
  lfos.forEach((l,n)=>{
    const d=document.createElement('div');d.className='lfo';
    d.innerHTML='<div class="lfo-h"><b>LFO '+(n+1)+'</b><button class="tgl"></button></div><canvas></canvas>'+
      '<div class="lfo-r"><select class="sh">'+SHAPES.map(s=>'<option value="'+s+'">'+s+'</option>').join('')+'</select><select class="tg">'+opts+'</select></div>'+
      '<label>RATE<input type="range" class="rt" min="0.02" max="4" step="0.01"><output class="ro"></output></label>'+
      '<label>DEPTH<input type="range" class="dp" min="0" max="100" step="1"><output class="do"></output></label>';
    box.appendChild(d);
    const q=s=>d.querySelector(s),o={l,d,cv:q('canvas'),tgl:q('.tgl')};
    const ui=()=>{d.classList.toggle('off',!l.on);o.tgl.textContent=l.on?'ON':'OFF';o.tgl.classList.toggle('on',l.on);
      q('.sh').value=l.shape;q('.tg').value=l.target;q('.rt').value=l.rate;q('.dp').value=l.depth;q('.ro').textContent=l.rate.toFixed(2)+'Hz';q('.do').textContent=l.depth+'%'};
    o.tgl.addEventListener('click',()=>{l.on=!l.on;ui()});
    q('.sh').addEventListener('change',e=>{l.shape=e.target.value});
    q('.tg').addEventListener('change',e=>{l.target=e.target.value});
    q('.rt').addEventListener('input',e=>{l.rate=+e.target.value;q('.ro').textContent=l.rate.toFixed(2)+'Hz'});
    q('.dp').addEventListener('input',e=>{l.depth=+e.target.value;q('.do').textContent=l.depth+'%'});
    o.ui=ui;ui();lfoEls.push(o);
  });
}
function drawLfos(){
  lfoEls.forEach(o=>{
    const c=o.cv,w=c.clientWidth,h=c.clientHeight;if(!w||!h)return;
    const dpr=Math.min(devicePixelRatio||1,2);if(c.width!==w*dpr){c.width=w*dpr;c.height=h*dpr}
    const g=c.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,w,h);
    const l=o.l,save=l.ph;g.strokeStyle=l.on?'#ffb347':'#5d5775';g.lineWidth=1.5;g.beginPath();
    for(let x=0;x<=w;x+=2){l.ph=x/w;const v=lfoVal(l);const y=h/2-v*(h/2-4);x?g.lineTo(x,y):g.moveTo(x,y)}
    g.stroke();l.ph=save;
    if(l.on){const x=l.ph*w,y=h/2-lfoVal(l)*(h/2-4);g.fillStyle='#fff';g.beginPath();g.arc(x,y,3,0,TAU);g.fill()}
  });
}

/* ---------- UI: timeline ---------- */
let lanes=[];
const rulerCv=$('#ruler');
const fmt=t=>{const m=Math.floor(t/60),s=Math.floor(t%60),d=Math.floor(t*10%10);return String(m).padStart(2,'0')+':'+String(s).padStart(2,'0')+'.'+d};
function gridStep(){const w=rulerCv.clientWidth||600,pps=w/dur;for(const s of[.5,1,2,5,10,15,30,60,120])if(s*pps>=48)return s;return 120}
function getPts(ln){const L=layers[sel];return ln.def.kind==='fx'?L.fx:(L.auto[ln.def.id]||(L.auto[ln.def.id]=[]))}
function markLane(pid){const ln=lanes.find(l=>l.def.id===pid);if(ln)ln.dirty=true}
function sizeCanvas(c){const dpr=Math.min(devicePixelRatio||1,2),w=c.clientWidth,h=c.clientHeight;c._dpr=dpr;if(c.width!==Math.round(w*dpr)||c.height!==Math.round(h*dpr)){c.width=Math.round(w*dpr);c.height=Math.round(h*dpr)}}
function drawGrid(c,w,h,labels){
  const st=gridStep();c.lineWidth=1;
  for(let t=0;t<=dur+.001;t+=st){const x=Math.round(t/dur*w)+.5;c.strokeStyle=labels?'#3a3252':'#1b1626';c.beginPath();c.moveTo(x,labels?12:0);c.lineTo(x,h);c.stroke();
    if(labels){c.fillStyle='#9690b0';c.font='10px "IBM Plex Mono",monospace';c.textBaseline='top';c.fillText(st<1?t.toFixed(1):(t>=60?fmt(t).slice(0,5):t+'s'),x+4,2)}}
}
function drawRuler(){
  const c=rulerCv;sizeCanvas(c);const w=c.clientWidth,h=c.clientHeight;if(!w)return;
  const g=c.getContext('2d');g.setTransform(c._dpr,0,0,c._dpr,0,0);g.clearRect(0,0,w,h);drawGrid(g,w,h,true);
}
function drawLane(ln){
  const c=ln.cv;sizeCanvas(c);const w=c.clientWidth,h=c.clientHeight;if(!w||!h)return;
  const g=c.getContext('2d');g.setTransform(c._dpr,0,0,c._dpr,0,0);g.clearRect(0,0,w,h);
  drawGrid(g,w,h,false);
  const L=layers[sel],pts=getPts(ln),col=L.color;
  ln.label.classList.toggle('has',pts.length>0);
  if(ln.def.kind==='fx'){
    g.font='10px "IBM Plex Mono",monospace';g.textBaseline='middle';
    pts.forEach((p,i)=>{const x0=p.t/dur*w,x1=(i<pts.length-1?pts[i+1].t:dur)/dur*w;
      g.fillStyle=col+'22';g.fillRect(x0,6,Math.max(1,x1-x0),h-12);g.fillStyle=col;g.fillRect(x0,6,2,h-12);
      g.save();g.beginPath();g.rect(x0,0,Math.max(0,x1-x0-2),h);g.clip();g.fillText(FXNAME[p.e]||p.e,x0+7,h/2);g.restore()});
  }else{
    const P=ln.def,ny=v=>h-5-(v-P.min)/(P.max-P.min)*(h-10);
    if(!pts.length){g.fillStyle='#5d5775';g.font='10px "IBM Plex Mono",monospace';g.textBaseline='middle';g.fillText('libre · click para dibujar',8,h/2);return}
    g.beginPath();for(let x=0;x<=w;x+=2){const y=ny(evalNum(pts,x/w*dur));x?g.lineTo(x,y):g.moveTo(x,y)}
    g.strokeStyle=col;g.lineWidth=1.6;g.stroke();g.lineTo(w,h);g.lineTo(0,h);g.fillStyle=col+'1f';g.fill();
    pts.forEach(p=>{g.beginPath();g.arc(p.t/dur*w,ny(p.v),4,0,TAU);g.fillStyle=col;g.fill();g.strokeStyle='#06050a';g.lineWidth=1.5;g.stroke()});
  }
}
function buildLanes(){
  const box=$('#lanes');box.innerHTML='';lanes=[];
  const defs=[{id:'__fx',name:'EFFECT',kind:'fx'}].concat(PARAMS.map(p=>({id:p.id,name:p.name,min:p.min,max:p.max,kind:'num'})));
  defs.forEach(def=>{
    const row=document.createElement('div');row.className='lane';
    row.innerHTML='<div class="lane-label"><span>'+def.name+'</span><button class="x" aria-label="Borrar lane '+def.name+'" title="Borrar lane">×</button></div><div class="lane-cv"><canvas></canvas></div>';
    box.appendChild(row);
    const ln={def,row,cv:row.querySelector('canvas'),label:row.querySelector('.lane-label'),dirty:true};
    ln.label.style.setProperty('--lc',layers[sel].color);
    lanes.push(ln);
    row.querySelector('.x').addEventListener('click',()=>{getPts(ln).length=0;ln.dirty=true});
    wireLane(ln);
  });
}
function wireLane(ln){
  const cv=ln.cv,fx=ln.def.kind==='fx';let drag=null;
  const pos=e=>{const r=cv.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top,w:r.width,h:r.height}};
  const nodeXY=(p,P)=>fx?{x:p.t/dur*P.w,y:P.y}:{x:p.t/dur*P.w,y:P.h-5-(p.v-ln.def.min)/(ln.def.max-ln.def.min)*(P.h-10)};
  const snapT=t=>{t=clamp(t,0,dur);if(!snapOn)return t;const s=gridStep()/2;return clamp(Math.round(t/s)*s,0,dur)};
  const snapV=v=>{v=clamp(v,ln.def.min,ln.def.max);if(!snapOn)return v;const s=(ln.def.max-ln.def.min)/20;return clamp(ln.def.min+Math.round((v-ln.def.min)/s)*s,ln.def.min,ln.def.max)};
  const val=P=>ln.def.min+clamp(1-(P.y-5)/(P.h-10),0,1)*(ln.def.max-ln.def.min);
  cv.addEventListener('contextmenu',e=>e.preventDefault());
  cv.addEventListener('pointerdown',e=>{
    const P=pos(e),pts=getPts(ln);let hit=-1,best=11;
    pts.forEach((p,i)=>{const q=nodeXY(p,P),d=Math.hypot(q.x-P.x,fx?0:q.y-P.y);if(d<best){best=d;hit=i}});
    if(e.button===2||(e.button===0&&e.shiftKey)){if(hit>=0){pts.splice(hit,1);ln.dirty=true}return}
    if(e.button!==0)return;
    let created=false;
    if(hit<0){const t=snapT(P.x/P.w*dur),pt=fx?{t,e:layers[sel].effect}:{t,v:snapV(val(P))};pts.push(pt);pts.sort((a,b)=>a.t-b.t);hit=pts.indexOf(pt);created=true}
    drag={pt:pts[hit],pts,created,moved:false,x0:e.clientX};cv.setPointerCapture(e.pointerId);ln.dirty=true;
  });
  cv.addEventListener('pointermove',e=>{
    if(!drag)return;const P=pos(e);
    if(Math.abs(e.clientX-drag.x0)>3)drag.moved=true;
    drag.pt.t=snapT(P.x/P.w*dur);if(!fx)drag.pt.v=snapV(val(P));
    drag.pts.sort((a,b)=>a.t-b.t);ln.dirty=true;
  });
  const up=()=>{
    if(drag&&fx&&!drag.moved&&!drag.created){const i=EFFECTS.indexOf(drag.pt.e);drag.pt.e=EFFECTS[(i+1)%EFFECTS.length];ln.dirty=true}
    drag=null;
  };
  cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',up);
}
function redrawAll(){drawRuler();lanes.forEach(l=>l.dirty=true)}
new ResizeObserver(redrawAll).observe($('#lanes-inner'));
(()=>{let seeking=false;
  const seek=e=>{const r=rulerCv.getBoundingClientRect();time=clamp((e.clientX-r.left)/r.width,0,1)*dur;applyAuto(time)};
  rulerCv.addEventListener('pointerdown',e=>{seeking=true;rulerCv.setPointerCapture(e.pointerId);seek(e)});
  rulerCv.addEventListener('pointermove',e=>{if(seeking)seek(e)});
  rulerCv.addEventListener('pointerup',()=>seeking=false);
})();

/* ---------- transporte ---------- */
function setPlay(v){playing=v;$('#bPlay').classList.toggle('on',v);$('#bPlay').textContent=v?'❚❚ Pausa':'▶ Play';if(!v){setRec(false)}}
function setRec(v){rec=v;$('#bRec').classList.toggle('on',v)}
$('#bPlay').onclick=()=>{if(!playing&&time>=dur)time=0;setPlay(!playing)};
$('#bStop').onclick=()=>{setPlay(false);time=0;applyAuto(0)};
$('#bRec').onclick=()=>{if(rec){setRec(false);return}if(time>=dur)time=0;setPlay(true);setRec(true)};
$('#bLoop').onclick=e=>{loop=!loop;e.currentTarget.classList.toggle('on',loop)};
$('#bSnap').onclick=e=>{snapOn=!snapOn;e.currentTarget.classList.toggle('on',snapOn)};
function setMode(m){mode=m;[...$('#modeSeg').children].forEach(x=>x.classList.toggle('on',x.dataset.m===m));lanes.forEach(l=>l.dirty=true)}
$('#modeSeg').onclick=e=>{const b=e.target.closest('button');if(b)setMode(b.dataset.m)};
$('#dur').onchange=e=>{dur=clamp(Math.round(+e.target.value)||30,5,300);e.target.value=dur;time=Math.min(time,dur);redrawAll()};
$('#fpsSeg').onclick=e=>{const b=e.target.closest('button');if(!b)return;fps=+b.dataset.fps;[...$('#fpsSeg').children].forEach(x=>x.classList.toggle('on',x===b))};

/* ---------- presets / random / proyecto ---------- */
const PRESETS={
  'Respiración':{L:[{e:'flow',p:{density:45,speed:30,distort:45,hue:150,cycle:15,trail:62}},{e:'mandala',b:'screen',p:{density:40,speed:20,scale:18,hue:300,cycle:10,trail:78,opacity:70}}],
    F:[{on:1,shape:'sine',rate:.12,depth:40,target:'0|distort'},{on:1,shape:'tri',rate:.07,depth:55,target:'1|hue'}]},
  'Túnel ácido':{L:[{e:'tunnel',p:{density:60,speed:55,distort:35,hue:20,cycle:45,trail:70,scale:20}},{e:'vortex',b:'screen',p:{density:35,speed:40,hue:200,cycle:30,trail:80,opacity:60}}],
    F:[{on:1,shape:'sine',rate:.2,depth:35,target:'0|rotation'}]},
  'Terreno':{L:[{e:'terrain',p:{density:70,speed:45,distort:60,hue:170,cycle:8,trail:30,scale:26}},{e:'ripple',b:'screen',p:{density:40,speed:30,hue:320,cycle:12,trail:80,opacity:55}}],
    F:[{on:1,shape:'tri',rate:.05,depth:50,target:'0|distort'}]},
  'Lluvia sucia':{L:[{e:'matrix',p:{density:55,speed:60,hue:130,cycle:6,trail:50,scale:18,chaos:12}},{e:'plasma',b:'overlay',p:{density:30,speed:20,hue:280,cycle:20,trail:20,opacity:45}}],
    F:[{on:1,shape:'rand',rate:1.2,depth:30,target:'0|chaos'}]},
  'Lissajous':{L:[{e:'lissa',p:{density:75,speed:30,distort:50,hue:60,cycle:25,trail:85,scale:18}},{e:'kaleido',b:'screen',p:{density:40,speed:25,hue:260,cycle:20,trail:82,opacity:60}},{e:'orbit',b:'lighter',p:{speed:25,hue:180,trail:70,opacity:45}}],
    F:[{on:1,shape:'sine',rate:.09,depth:70,target:'0|distort'},{on:1,shape:'saw',rate:.03,depth:60,target:'1|rotation'}]}
};
function applyPreset(name){
  const P=PRESETS[name];if(!P)return;
  layers=[0,1,2,3].map(mkLayer);lfos=[0,1,2,3].map(mkLfo);
  P.L.forEach((c,i)=>{const L=layers[i];L.on=true;L.effect=c.e;L.blend=c.b||'lighter';Object.assign(L.params,c.p||{})});
  layers.forEach((L,i)=>{if(i>=P.L.length)L.on=false});
  P.F.forEach((f,i)=>Object.assign(lfos[i],{on:!!f.on,shape:f.shape,rate:f.rate,depth:f.depth,target:f.target}));
  layers.forEach(L=>PARAMS.forEach(p=>L.eff[p.id]=L.params[p.id]));
  buildLfos();selectLayer(Math.min(sel,P.L.length-1));msg('Preset: '+name);
}
let undoState=null;
function randomize(){
  undoState=serialize();$('#bUndo').disabled=false;
  const r=SynthRandom.scene({params:PARAMS,effects:EFFECTS,blends:BLENDS.map(b=>b[0]),shapes:SHAPES,charsets:Object.values(CHARSETS),
    layers:layers.map(L=>({auto:L.auto,fx:L.fx})),duration:dur});
  $('#data').value=r.data;parseData(r.data);
  setMode(r.mode);
  r.layers.forEach((s,i)=>{const L=layers[i];Object.assign(L,{on:s.on,effect:s.effect,blend:s.blend,auto:s.auto,fx:s.fx});Object.assign(L.params,s.params);Object.assign(L.eff,s.params)});
  r.lfos.forEach((s,i)=>Object.assign(lfos[i],s));
  lfoEls.forEach(o=>o.ui());selectLayer(layers[sel].on?sel:layers.findIndex(L=>L.on));msg('Combinación aleatoria');
}
function undoRandom(){
  if(!undoState)return;const s=sel;loadProject(undoState);selectLayer(s);undoState=null;$('#bUndo').disabled=true;msg('Random deshecho');
}
function serialize(){
  return JSON.stringify({v:2,duration:dur,mode,data:dataStr,
    layers:layers.map(L=>({on:L.on,effect:L.effect,blend:L.blend,params:L.params,auto:L.auto,fx:L.fx})),
    lfos:lfos.map(l=>({on:l.on,shape:l.shape,rate:l.rate,depth:l.depth,target:l.target}))},null,1);
}
function loadProject(txt){
  const d=JSON.parse(txt);if(!d||!Array.isArray(d.layers))throw new Error('Formato inválido');
  dur=clamp(Math.round(+d.duration)||30,5,300);$('#dur').value=dur;
  mode=['linear','smooth','step'].includes(d.mode)?d.mode:'linear';[...$('#modeSeg').children].forEach(b=>b.classList.toggle('on',b.dataset.m===mode));
  if(typeof d.data==='string'&&d.data){$('#data').value=d.data;parseData(d.data)}
  layers=[0,1,2,3].map(mkLayer);
  d.layers.slice(0,4).forEach((s,i)=>{const L=layers[i];L.on=!!s.on;L.effect=EFFECTS.includes(s.effect)?s.effect:'flow';L.blend=BLENDS.some(b=>b[0]===s.blend)?s.blend:'lighter';
    PARAMS.forEach(p=>{const v=s.params&&+s.params[p.id];if(isFinite(v)&&s.params[p.id]!=null)L.params[p.id]=clamp(v,p.min,p.max)});
    PARAMS.forEach(p=>{const a=s.auto&&s.auto[p.id];if(Array.isArray(a))L.auto[p.id]=a.map(q=>({t:clamp(+q.t||0,0,300),v:clamp(+q.v||0,p.min,p.max)})).sort((x,y)=>x.t-y.t)});
    if(Array.isArray(s.fx))L.fx=s.fx.filter(q=>EFFECTS.includes(q.e)).map(q=>({t:clamp(+q.t||0,0,300),e:q.e})).sort((x,y)=>x.t-y.t);
    PARAMS.forEach(p=>L.eff[p.id]=L.params[p.id]);
  });
  lfos=[0,1,2,3].map(mkLfo);
  (d.lfos||[]).slice(0,4).forEach((s,i)=>{const l=lfos[i];l.on=!!s.on;l.shape=SHAPES.includes(s.shape)?s.shape:'sine';l.rate=clamp(+s.rate||.2,.02,4);l.depth=clamp(+s.depth||0,0,100);
    const [a,b]=String(s.target).split('|');l.target=(layers[+a]&&PM[b])?s.target:'0|distort'});
  buildLfos();selectLayer(0);time=0;redrawAll();
}
const modal=$('#modal');
function openModal(kind){
  const act=$('#mAct');act.innerHTML='';modal.hidden=false;
  const mk=(txt,fn,cls)=>{const b=document.createElement('button');b.textContent=txt;if(cls)b.className=cls;b.onclick=fn;act.appendChild(b);return b};
  const ta=$('#mText'),img=$('#mImg');
  if(kind==='frame'){
    $('#mTitle').textContent='Frame capturado';$('#mHelp').textContent='Descargá el PNG o guardá la imagen desde acá.';
    ta.hidden=true;img.hidden=false;img.src=cv.toDataURL('image/png');
    mk('Descargar PNG',()=>{const a=document.createElement('a');a.href=img.src;a.download='synth-visual.png';a.click()},'on');
  }else{
    $('#mTitle').textContent='Proyecto';$('#mHelp').textContent='Copiá el JSON para guardarlo donde quieras. Para cargar uno, pegalo acá y presioná Cargar, o abrí un archivo .json.';
    ta.hidden=false;img.hidden=true;ta.value=serialize();
    mk('Copiar',()=>{ta.select();try{navigator.clipboard.writeText(ta.value).then(()=>msg('JSON copiado')).catch(()=>msg('Seleccionado: Ctrl+C'))}catch(e){msg('Seleccionado: Ctrl+C')}});
    mk('Abrir archivo',()=>$('#file').click());
    mk('Cargar',()=>{try{loadProject(ta.value);modal.hidden=true;msg('Proyecto cargado')}catch(e){msg('JSON inválido')}},'on');
  }
  mk('Cerrar',()=>{modal.hidden=true});
}
$('#file').onchange=e=>{const f=e.target.files[0];if(!f)return;const r=new FileReader();r.onload=()=>{$('#mText').value=r.result};r.readAsText(f);e.target.value=''};
modal.addEventListener('pointerdown',e=>{if(e.target===modal)modal.hidden=true});
$('#bProject').onclick=()=>openModal('project');
$('#bFrame').onclick=()=>openModal('frame');
$('#bRandom').onclick=randomize;
$('#bUndo').onclick=undoRandom;
let msgT;function msg(t){const m=$('#msg');m.textContent=t;clearTimeout(msgT);msgT=setTimeout(()=>m.textContent='',3200)}
window.addEventListener('keydown',e=>{
  if(e.key==='Escape')modal.hidden=true;
  const tag=(e.target.tagName||'').toLowerCase();if(['input','textarea','select'].includes(tag)||e.target.classList.contains('fader'))return;
  if(e.code==='Space'){e.preventDefault();$('#bPlay').click()}
  else if(e.key>='1'&&e.key<='4')selectLayer(+e.key-1);
});

/* ---------- boot ---------- */
EFFECTS.forEach(e=>$('#effSel').insertAdjacentHTML('beforeend','<option value="'+e+'">'+FXNAME[e]+'</option>'));
BLENDS.forEach(b=>$('#blendSel').insertAdjacentHTML('beforeend','<option value="'+b[0]+'">'+b[1]+'</option>'));
Object.keys(PRESETS).forEach(n=>$('#presetSel').insertAdjacentHTML('beforeend','<option>'+n+'</option>'));
$('#effSel').onchange=e=>{const L=layers[sel];L.effect=e.target.value;if(rec&&playing){L.fx=L.fx.filter(p=>Math.abs(p.t-time)>.1);L.fx.push({t:time,e:L.effect});L.fx.sort((a,b)=>a.t-b.t);markLane('__fx')}refreshChips()};
$('#blendSel').onchange=e=>{layers[sel].blend=e.target.value};
$('#presetSel').onchange=e=>{if(e.target.value){applyPreset(e.target.value);e.target.value=''}};
Object.keys(CHARSETS).forEach(k=>{const b=document.createElement('button');b.textContent=k;b.onclick=()=>{$('#data').value=CHARSETS[k];parseData(CHARSETS[k])};$('#charsets').appendChild(b)});
$('#data').addEventListener('input',e=>parseData(e.target.value));
parseData($('#data').value);
buildFaders();
sel=0;applyPreset('Respiración');
/* automatización de ejemplo en L1: distorsión, matiz y cambio de efecto */
layers[0].auto.distort=[{t:0,v:30},{t:8,v:85},{t:18,v:25},{t:30,v:60}];
layers[0].auto.hue=[{t:0,v:140},{t:15,v:300},{t:30,v:140}];
layers[0].fx=[{t:0,e:'flow'},{t:10,e:'wave'},{t:20,e:'plasma'}];
buildLanes();fit();redrawAll();

let last=0,ema=0,acc=0;
function frame(ts){
  requestAnimationFrame(frame);
  if(!W||!H)return;
  const iv=1000/fps,el=ts-last;
  if(el<iv-1)return;
  last=ts-(el%iv);const dt=Math.min(el/1000,.1);
  const t0=performance.now();
  if(playing){time+=dt;if(time>=dur){if(loop)time-=dur;else{time=dur;setPlay(false)}}applyAuto(time)}
  computeEff(dt);
  ctx.globalCompositeOperation='source-over';ctx.globalAlpha=1;ctx.fillStyle='#000';ctx.fillRect(0,0,W,H);
  layers.forEach(L=>{
    const R_=L.eff;
    L.t+=dt*R_.speed/100*2.5;L.hp+=dt*R_.cycle*2.4;L.rot+=dt*R_.rotation/100*1.5;
    if(!L.on)return;
    renderLayer(L);
    ctx.globalAlpha=R_.opacity/100;ctx.globalCompositeOperation=L.blend;ctx.drawImage(L.cv,0,0);
  });
  ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
  const cost=performance.now()-t0;ema=ema*.9+cost*.1;
  /* UI */
  syncFaders();
  $('#clock').textContent=fmt(time);$('#playhead').style.setProperty('--ph',time/dur);
  lanes.forEach(l=>{if(l.dirty){l.dirty=false;drawLane(l)}});
  drawLfos();
  if(ts-acc>120){acc=ts;document.documentElement.style.setProperty('--accent','hsl('+((ts/120)%360|0)+' 100% 68%)');
    const pct=Math.round(ema/iv*100),ld=$('#load');ld.textContent='LOAD '+pct+'%';ld.classList.toggle('hot',pct>90);
    $('#hud').textContent=layers.filter(L=>L.on).map(L=>'L'+(L.i+1)+' '+FXNAME[L.effect]).join(' + ')+'  ·  '+fps+'fps'+(playing?(rec?'  ·  REC':'  ·  PLAY'):'')}
}
requestAnimationFrame(frame);
})();
