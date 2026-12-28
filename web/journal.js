
{
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const E=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const RT=s=>E(s).replace(/&lt;br\s*\/?&gt;/g,'<br>').replace(/&lt;img src=(?:&#39;|&quot;)(\/_blob\/[0-9a-f]{32}(?:\.[a-z]{3,4})?)(?:&#39;|&quot;)\s*\/?&gt;/g,"<img src='$1' alt=''>");
const COLS=['journal','plans','accounts','mistakes','notes','news','pairs','perf'];
const D={},META={};COLS.forEach(c=>{D[c]=[];META[c]={}});
let DB=null,AS=null,RO=false,loaded=0,lastSync=null;
const UI={tab:'overview',per:30,acc:'',g:'',cm:null,cmode:'m',jf:'',jq:'',jn:20,rvn:4,pn:10,rv:'W',st:''};
try{const sv=JSON.parse(sessionStorage.getItem('tt_journal_ui')||'{}');delete sv.per;Object.assign(UI,sv)}catch(e){}
const saveUI=()=>{try{sessionStorage.setItem('tt_journal_ui',JSON.stringify({acc:UI.acc,g:UI.g,rv:UI.rv,inv:UI.inv,deal:UI.deal}))}catch(e){}};
const iso=d=>new Date(d.getTime()-d.getTimezoneOffset()*6e4).toISOString().slice(0,10);
const today=()=>iso(new Date());
const f=(v,d=1)=>(v>0?'+':'')+(+v||0).toFixed(d).replace('-','−');
const cls=v=>v>0?'p':v<0?'n':'';
const MON=['Січень','Лютий','Березень','Квітень','Травень','Червень','Липень','Серпень','Вересень','Жовтень','Листопад','Грудень'];
const WD=['Пн','Вт','Ср','Чт','Пт','Сб','Нд'];
const PAIRS=['GBPUSD','GER40','EURUSD','USDJPY','XAGUSD','NZDUSD','AUDUSD'],SESS=['Frankfurt','London','New York','Asia','Out of KZ'],NARR=['D','H4','H1','W'],PHASE=['Trend','Retracement','Reversal'],TYPES=['Intraday','Intraweek','Swing'];
const RULES=['Ризик більший за дозволений','Угода після стопа в той самий день','Денний ризик перевищено','Поза killzone (Asia / Out of KZ)','Угода у вихідний','Поза профілем стратегії','Сам позначив порушення'];
const CFG=window.JCFG,CK=CFG.ck;
const RES={W:'Win',L:'Lose',B:'BE',O:'Відкрита'};
const planOpts=()=>D.plans.filter(inG).sort((x,y)=>x.d<y.d?1:-1).map(p=>[p.id,'#'+p.id+' '+p.d+' '+p.p]);
const F={
 journal:{t:'Угода',F:[['d','Дата','date'],['p','Пара','dl',PAIRS],['x','Напрям','sel',[['L','Лонг'],['S','Шорт']]],['s','Результат','sel',[['W','Win'],['L','Lose'],['B','BE'],['O','Відкрита']]],['r','Результат, R','num'],['k','Ризик, %','num'],['tm','Час входу (Варшава)','time'],['se','Сесія','sel',SESS],['n','Нарратив ТФ','sel',NARR],['f','Фаза ідеї','sel',PHASE],['t','Тип позиції','sel',TYPES],['a','Акаунт','sel',()=>D.accounts.map(a=>a.n)],['u','Профіт, $','num'],['pl','План','sel',planOpts],['v','Порушив правила','sel',['Ні','Так']],['mi','Помилка','sel',()=>D.mistakes.map(m=>m.n)],['m','Нотатки','rich']]},
 plans:{t:'План',F:[['d','Дата','date'],['p','Пара','dl',PAIRS],['st','Статус','sel',['Planned','Taken','Correct','Incorrect','Not realized']],['rr','Плановий R:R','num'],['A','Point A','dl',['W Fractal','D Fractal','H4 SNR','H4 Discount Market','D FVG','H4 Fractal']],['B','Point B','dl',['D IRL','W FVG','W Fractal','H4 Fractal']],['dl','DR LONG'],['ds','DR SHORT'],['dv','Delivery or Reversal','sel',['Order Flow','Reversal','SOF']],['ex','Execution','dl',['SNR','Discount','Premium','FVG','RB']],['et','Entry TF','sel',['W','D','H4','H1','M15','M5']],['tp','Target for POI','dl',['D IRL','H4 IRL','W IRL']],['sl','Stop Loss Position','dl',['H4 ERL','H1 ERL','D ERL','H4 IRL']],['lp','From where local [POI]'],['n','Narrative','rich'],['nt','Notes','rich'],['iv','Invalidation plan','rich']]},
 accounts:{t:'Акаунт',F:[['n','Назва'],['f','Фірма','dl',['FTMO','Funding Pips','AlphaCapital','Особистий']],['t','Тип','sel',['Challenge фаза 1','Challenge фаза 2','Funded','Live','Demo']],['s','Розмір, $','num'],['d','Дата старту','date'],['pt','Ціль, %','num'],['dl','Денний ліміт, %','num'],['ml','Макс. просадка, %','num'],['dt','Розрахунок просадки','sel',[['Static','Static (від старту)'],['Trailing','Trailing (від максимуму)'],['EOD','EOD (по закриттю дня)']]],['ms','Статус','sel',['Active','Passed','Failed','Closed']],['fe','Свопи і комісії, $ (з MT5, мінус)','num']]},
 mistakes:{t:'Помилка',F:[['n','Назва'],['t','Тип','sel',['Психологічна','Технічна','Ризик','Дисципліна']],['ds','Опис і як уникнути','rich']]},
 notes:{t:'Нотатка',F:[['d','Дата','date'],['n','Заголовок'],['tg','Тег','sel',['Правило','Висновок','Ідея','Патерн','Інше']],['b','Текст','rich']]}
};
const TABS=[['overview','Огляд'],['journal','Журнал'],['calendar','Календар'],['stats','Статистика'],['investor','Інвестор'],['mistakes','Помилки'],['system','Система'],['plans','Плани'],['reviews','Рев’ю'],['accounts','Акаунти'],['notes','Нотатки'],['library','Новини і пари']];
const PERS=[[7,'Тиждень'],[30,'Місяць'],[90,'Квартал'],[365,'Рік'],[0,'Усе']];

/* ---------- розрахунки ---------- */
const inG=x=>UI.g=='*'||(UI.g=='Тест'?x.g=='Тест':x.g!='Тест');
const inP=x=>CFG.prf.length&&x.se&&x.n&&x.f?(CFG.kz.includes(x.se)&&CFG.nar.includes(x.n)&&(x.g=='Тест'?CFG.prfTest:CFG.prf).includes(x.p)&&CFG.ph.includes(x.f)):null;
const sortT=a=>a.slice().sort((x,y)=>x.d<y.d?-1:x.d>y.d?1:x.id-y.id);
let BASE={a:[],c:0,pr:false};
const RK=CFG.risk,RTOL=RK.tol; // правила ризику з налаштувань акаунта
function compute(){const a=sortT(D.journal.filter(x=>inG(x)&&(!UI.acc||x.a==UI.acc)).map(x=>({...x})));let c=0,pr=false,day='',dr=0,sl=false;
 a.forEach(x=>{if(x.d!=day){day=x.d;dr=0;sl=false}const k=+x.k||1;dr+=k;const v=[],g=new Date(x.d+'T12:00:00Z').getUTCDay();
  if(k>(pr?RK.idea2:RK.idea)+RTOL+1e-9)v.push(0);if(dr>(pr?RK.day2:RK.day)+RTOL+1e-9)v.push(2);if(CFG.kz.length&&x.se&&!CFG.kz.includes(x.se))v.push(3);if(g==0||g==6)v.push(4);if(inP(x)===false)v.push(5);if(x.v=='Так')v.push(6);
  x._v=v;x._P=x.s=='O'?0:(+x.r||0)*k;if(x.s=='L')sl=true;c+=x._P;if(c<=RK.guard)pr=true;if(c>=0)pr=false});
 BASE={a,c,pr}}
const per=a=>{if(!UI.per)return a;const t=new Date();t.setDate(t.getDate()-UI.per);const l=iso(t);return a.filter(x=>x.d>=l)};
const closed=a=>a.filter(x=>x.s!='O');
function st(a){a=closed(a);const W=a.filter(x=>x.s=='W'),L=a.filter(x=>x.s=='L'),B=a.filter(x=>x.s=='B');
 const R=a.reduce((s,x)=>s+(+x.r||0),0),P=a.reduce((s,x)=>s+x._P,0),gw=W.reduce((s,x)=>s+x.r,0),gl=-L.reduce((s,x)=>s+x.r,0);
 let c=0,pk=0,dd=0,sk=0,ms=0;a.forEach(x=>{c+=x._P;pk=Math.max(pk,c);dd=Math.min(dd,c-pk);sk=x.s=='L'?sk+1:0;ms=Math.max(ms,sk)});
 const off=a.filter(x=>x._v.length);
 return{n:a.length,W:W.length,L:L.length,B:B.length,wr:W.length+L.length?100*W.length/(W.length+L.length):0,R,P,aw:W.length?gw/W.length:0,al:L.length?-gl/L.length:0,pf:gl?gw/gl:0,ex:a.length?R/a.length:0,dd,ms,off:off.length,offP:off.reduce((s,x)=>s+x._P,0),offL:off.filter(x=>x._P<0).reduce((s,x)=>s+x._P,0),sys:a.length?100*(a.length-off.length)/a.length:0}}
function grp(a,fn){const m={};closed(a).forEach(x=>{const k=fn(x);if(k==null||k==='')return;(m[k]=m[k]||[]).push(x)});return Object.entries(m).map(([k,v])=>({k,...st(v)})).sort((x,y)=>y.P-x.P)}
const accObj=()=>D.accounts.find(a=>a.n==UI.acc);
const usd=p=>{const a=accObj();return a&&a.s?' · '+(p<0?'−':p>0?'+':'')+'$'+Math.abs(p*a.s/100).toLocaleString('uk-UA',{maximumFractionDigits:0}):''};
const pj=(x,k)=>{const p=D.plans.find(y=>y.id==x.pl);return p&&p[k]};
function wkKey(d){const t=new Date(d+'T00:00:00Z'),n=(t.getUTCDay()+6)%7;t.setUTCDate(t.getUTCDate()-n+3);const y=t.getUTCFullYear(),q=new Date(Date.UTC(y,0,4));return y+'-W'+String(1+Math.round(((t-q)/864e5-3+(q.getUTCDay()+6)%7)/7)).padStart(2,'0')}
function ddInfo(acc){const T=sortT(D.journal.filter(t=>t.a==acc.n&&t.s!='O'));if(!T.length)return null;const k=x=>(+x.r||0)*(+x.k||1);let c=0,pk=0,dd=0,eodPk=0,day='';const typ=acc.dt||'Static';
 T.forEach((x,i)=>{c+=k(x);if(typ=='Trailing')pk=Math.max(pk,c);if(typ=='EOD'){const nx=T[i+1];if(!nx||nx.d!=x.d)eodPk=Math.max(eodPk,c);pk=eodPk}dd=Math.min(dd,c-pk)});
 const S=+acc.s||0,fp=S?(+acc.fe||0)/S*100:0;c+=fp;dd=Math.min(dd,c-pk);const cur=c-pk,dayP=T.filter(x=>x.d==today()).reduce((s,x)=>s+k(x),0),U=T.reduce((s,x)=>s+(+x.u||0),0)+(+acc.fe||0);return{c,cur,maxdd:dd,dayP,typ,n:T.length,fp,bal:S?S+U:0,U}}

/* ---------- графіки (SVG за реальним розміром) ---------- */
let ROS=[];
function nice(mn,mx,n=4){const s=(mx-mn)/n||1,p=Math.pow(10,Math.floor(Math.log10(s))),st=[1,2,2.5,5,10].map(m=>m*p).find(m=>m>=s)||s;const out=[];for(let v=Math.ceil(mn/st)*st;v<=mx+1e-9;v+=st)out.push(+v.toFixed(6));return out}
function lineChart(id,S,lab,fmt=v=>f(v)+'%'){const box=$('#'+id);if(!box)return;const tip=document.createElement('div');tip.className='tip';
 const draw=()=>{const W=box.clientWidth,H=box.clientHeight;if(!W||!H)return;const small=W<520,pl=small?36:46,pr=10,pt=10,pb=24;const all=S.flatMap(s=>s.v);let mn=Math.min(0,...all),mx=Math.max(0,...all);if(mn==mx)mx=mn+1;const pad=(mx-mn)*.06;mn-=pad;mx+=pad;
  const n=Math.max(...S.map(s=>s.v.length)),X=i=>pl+(n<2?0:i*(W-pl-pr)/(n-1)),Y=v=>pt+(mx-v)*(H-pt-pb)/(mx-mn);
  let g=nice(mn,mx).map(v=>`<line x1="${pl}" x2="${W-pr}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--ln)"/><text x="${pl-6}" y="${Y(v)+4}" text-anchor="end" font-size="11" fill="var(--mu)">${v}</text>`).join('');
  g+=`<line x1="${pl}" x2="${W-pr}" y1="${Y(0)}" y2="${Y(0)}" stroke="var(--mu)" stroke-width="1"/>`;
  const xs=small?3:5;for(let j=0;j<xs&&n>1;j++){const i=Math.round(j*(n-1)/(xs-1));g+=`<text x="${X(i)}" y="${H-6}" text-anchor="${j==0?'start':j==xs-1?'end':'middle'}" font-size="11" fill="var(--mu)">${E(lab[i]||'')}</text>`}
  S.forEach(s=>{const d=s.v.map((v,i)=>(i?'L':'M')+X(i).toFixed(1)+' '+Y(v).toFixed(1)).join('');if(s.fill)g+=`<path d="${d}L${X(s.v.length-1)} ${Y(0)}L${X(0)} ${Y(0)}Z" fill="${s.c}" opacity=".1"/>`;g+=`<path d="${d}" fill="none" stroke="${s.c}" stroke-width="${s.w||2}" ${s.dash?'stroke-dasharray="5 4"':''} stroke-linejoin="round"/>`});
  g+=`<line id="${id}_cx" y1="${pt}" y2="${H-pb}" stroke="var(--mu)" stroke-dasharray="3 3" visibility="hidden"/><rect x="${pl}" y="0" width="${W-pl-pr}" height="${H}" fill="transparent"/>`;
  box.innerHTML=`<svg viewBox="0 0 ${W} ${H}">${g}</svg>`;box.appendChild(tip);const svg=box.firstChild,cx=svg.querySelector('#'+id+'_cx');
  svg.onmousemove=e=>{const r=svg.getBoundingClientRect(),i=Math.max(0,Math.min(n-1,Math.round((e.clientX-r.left-pl)/((W-pl-pr)/(n-1||1)))));cx.setAttribute('x1',X(i));cx.setAttribute('x2',X(i));cx.setAttribute('visibility','visible');tip.style.display='block';tip.style.left=X(i)+'px';tip.style.top=Y(S[0].v[i]??0)+'px';tip.textContent=(lab[i]||'')+' · '+S.map(s=>s.name+': '+fmt(s.v[i]??0)).join(' · ')};
  svg.onmouseleave=()=>{tip.style.display='none';cx.setAttribute('visibility','hidden')}};
 const ro=new ResizeObserver(draw);ro.observe(box);ROS.push(ro)}
function barChart(id,items,fmt=v=>f(v)+'%'){const box=$('#'+id);if(!box)return;const draw=()=>{const W=box.clientWidth,H=box.clientHeight;if(!W||!H||!items.length){box.innerHTML='';return}const small=W<520,pl=small?32:42,pb=22,pt=16;let mn=Math.min(0,...items.map(i=>i.v)),mx=Math.max(0,...items.map(i=>i.v));if(mn==mx)mx=1;const Y=v=>pt+(mx-v)*(H-pt-pb)/(mx-mn),bw=(W-pl-8)/items.length;
 let g=nice(mn,mx).map(v=>`<line x1="${pl}" x2="${W}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--ln)"/><text x="${pl-6}" y="${Y(v)+4}" text-anchor="end" font-size="11" fill="var(--mu)">${v}</text>`).join('');
 const every=Math.ceil(items.length/(small?5:12));items.forEach((it,i)=>{const x=pl+i*bw+bw*.15,y=Math.min(Y(0),Y(it.v)),h=Math.max(1,Math.abs(Y(it.v)-Y(0)));g+=`<rect x="${x}" y="${y}" width="${bw*.7}" height="${h}" rx="3" fill="${it.c||(it.v>=0?'var(--gr)':'var(--rd)')}"><title>${E(it.k)}: ${fmt(it.v)}</title></rect>`;if(i%every==0)g+=`<text x="${x+bw*.35}" y="${H-6}" text-anchor="middle" font-size="11" fill="var(--mu)">${E(it.l||it.k)}</text>`});
 box.innerHTML=`<svg viewBox="0 0 ${W} ${H}">${g}</svg>`};const ro=new ResizeObserver(draw);ro.observe(box);ROS.push(ro)}
const meter=(v,m,c)=>`<div class="meter"><i style="width:${Math.max(0,Math.min(100,m?100*v/m:0)).toFixed(1)}%;background:${c}"></i></div>`;

/* ---------- блоки ---------- */
function modeStrip(){const{c,pr,a}=BASE,T=a.filter(x=>x.d==today()),D_=T.reduce((s,x)=>s+x._P,0),ru=T.reduce((s,x)=>s+(+x.k||1),0),stp=T.some(x=>x.s=='L'),op=a.filter(x=>x.s=='O');
 const m=c<=RK.stop?['x',`Повна зупинка (≤ ${f(RK.stop,0)}%)`]:pr?['w',`Захисний режим: ${RK.idea2}% на ідею, ${RK.day2}% на день${RK.note?', '+E(RK.note):''}`]:['',`Звичайний режим: ${RK.idea}% на ідею, ${RK.day}% на день`];
 return`<div class="mode ${m[0]}"><b>${m[1]}</b><span class="mu">від старту <span class="${cls(c)}">${f(c)}%</span></span><span>Сьогодні: ${T.length} угод · <span class="${cls(D_)}">${f(D_)}%</span> · ризик ${ru.toFixed(1)}% / ${pr?1:2}%</span>${stp?`<span class="tag n">Був стоп — до ліміту дня лишилось ${Math.max(0,(pr?1:2)-ru).toFixed(1)}%</span>`:''}${op.length?`<span class="tag o">Відкритих: ${op.length}</span>`:''}${op.length&&new Date().getDay()==5?'<span class="tag n">П’ятниця: закрий відкриті позиції до вихідних</span>':''}</div>`}
function kpis(a,s){const op=a.filter(x=>x.s=='O').length;return`<div class="grid g5">
 <div class="c kpi"><span>Чистий результат</span><div class="big ${cls(s.P)}">${f(s.P)}%</div><em>${f(s.R)} R${usd(s.P)}</em></div>
 <div class="c kpi"><span>Ціна відхилень від системи</span><div class="big ${s.offL<0?'n':''}">${f(s.offL)}%</div><em>збитки ${s.off} угод поза системою · їх загальний підсумок ${f(s.offP)}%</em></div>
 <div class="c kpi"><span>Угод</span><div class="big">${s.n}</div><em>${s.W}W · ${s.L}L · ${s.B}BE${op?' · відкритих '+op:''}</em></div>
 <div class="c kpi"><span>На системі</span><div class="big">${s.sys.toFixed(0)}%</div><em>угод без жодного порушення</em></div>
 <div class="c kpi"><span>Win rate · Profit factor</span><div class="big">${s.wr.toFixed(0)}%</div><em>PF ${s.pf.toFixed(2)} · сер. ${f(s.aw,2)} / ${f(s.al,2)} R</em></div></div>`}
function equity(id,a){const C=closed(a);let c=0,cs=0;const ev=[],sv=[],lb=[];C.forEach(x=>{c+=x._P;if(!x._v.length)cs+=x._P;ev.push(+c.toFixed(2));sv.push(+cs.toFixed(2));lb.push(x.d)});
 if(C.length)setTimeout(()=>lineChart(id,[{name:'Факт',v:ev,c:'var(--ink)',fill:1,w:2.2},{name:'Лише система',v:sv,c:'var(--ac)',dash:1}],lb),0);
 return C.length?`<div class="fig" id="${id}"></div><div class="leg"><span><i style="background:var(--ink)"></i>Факт</span><span><i style="background:var(--ac)"></i>Якби лише угоди за системою</span></div>`:'<div class="empty">Немає закритих угод за період</div>'}
function ddCard(acc){if(!acc)return`<div class="c"><h2>Просадка</h2><p class="mu sm">Обери акаунт угорі, щоб бачити ліміти prop-фірми.</p>${D.accounts.length?'':'<button class="btn g s" data-a="new" data-c="accounts">＋ Акаунт</button>'}</div>`;
 const i=ddInfo(acc),ml=+acc.ml||10,dl=+acc.dl||5,pt=+acc.pt||10,S=+acc.s||0,$m=v=>S?' · $'+Math.round(v*S/100).toLocaleString('uk-UA'):'';
 if(!i)return`<div class="c"><h2>${E(acc.n)} <small>${E(acc.dt||'Static')}</small></h2><div class="big num mu" style="font-size:28px;font-weight:800">НЕ ПЕРЕВІРЕНО</div><p class="mu sm">Ще немає закритих угод на цьому акаунті. Ліміт: ${ml}%${$m(ml)}, денний ${dl}%${$m(dl)}.</p></div>`;
 const use=Math.max(0,-i.cur),du=Math.max(0,-i.dayP);
 return`<div class="c"><h2>${E(acc.n)} <small>${E(acc.f||'')} · ${E(acc.t||'')} · ${E(i.typ)}</small></h2>
 <div class="sm mu">Використано макс. просадки</div><div class="big num ${use/ml>.6?'n':''}" style="font-size:34px;font-weight:800">${(100*use/ml).toFixed(0)}%</div><div class="sm">${f(-use)}% з ${ml}%${$m(ml)}</div>${meter(use,ml,'var(--rd)')}
 <div class="sm mu">Денний ліміт сьогодні</div><div class="sm">${f(i.dayP)}% з −${dl}%</div>${meter(du,dl,'var(--rd)')}
 <div class="sm mu">До цілі ${pt}%</div><div class="sm">${f(i.c)}%${$m(i.c)}</div>${meter(Math.max(0,i.c),pt,'var(--gr)')}
 <div class="sm mu">Найглибша просадка: ${f(i.maxdd)}% · угод ${i.n}</div>${i.bal?`<div class="sm" style="margin-top:6px"><b>Баланс: $${i.bal.toLocaleString('uk-UA',{minimumFractionDigits:2,maximumFractionDigits:2})}</b> <span class="mu">(профіт угод ${i.U-(+acc.fe||0)>=0?'+':'−'}$${Math.abs(i.U-(+acc.fe||0)).toFixed(2)}, свопи/комісії ${f(+acc.fe||0,2)}$)</span></div>`:''}</div>`}
function costRows(a){const C=closed(a),out=[];RULES.forEach((r,i)=>{const t=C.filter(x=>x._v.includes(i));if(t.length)out.push({k:r,n:t.length,P:t.reduce((s,x)=>s+x._P,0)})});
 D.mistakes.forEach(m=>{const t=C.filter(x=>x.mi==m.n);if(t.length)out.push({k:'Помилка: '+m.n,n:t.length,P:t.reduce((s,x)=>s+x._P,0)})});return out.sort((x,y)=>x.P-y.P)}
function costList(a,lim=8){const r=costRows(a);if(!r.length)return'<p class="mu sm">Відхилень за період немає.</p>';const mx=Math.max(...r.map(x=>Math.abs(x.P)),1);
 return'<div class="rows">'+r.slice(0,lim).map(x=>`<div class="r"><span>${E(x.k)} <span class="mu sm">· ${x.n}</span></span>${meter(Math.abs(x.P),mx,x.P<0?'var(--rd)':'var(--gr)')}<b class="num ${cls(x.P)}">${f(x.P)}%</b></div>`).join('')+'</div>'}
function tradeTable(L,opt={}){if(!L.length)return'<div class="empty">Угод немає</div>';return`<div class="scroll"><table><thead><tr><th>#</th><th>Дата</th><th>Пара</th><th>Напрям</th><th>Сесія</th><th>ТФ · фаза</th><th class="r">Ризик</th><th class="r">R</th><th class="r">%</th>${opt.mini?'':'<th>Акаунт</th>'}<th>Відхилення</th></tr></thead><tbody>${L.map(x=>`<tr data-a="view" data-c="journal" data-id="${x.id}"><td class="mu">${x.id}</td><td>${E(x.d)}</td><td><b>${E(x.p)}</b></td><td>${x.x=='L'?'Лонг':'Шорт'}</td><td>${E(x.se||'—')}</td><td>${E([x.n,x.f].filter(Boolean).join(' · ')||'—')}</td><td class="r">${E(x.k||1)}%</td><td class="r num ${x.s=='O'?'':cls(x.r)}">${x.s=='O'?'<span class="tag o">відкрита</span>':f(+x.r,2)}</td><td class="r num ${cls(x._P)}">${x.s=='O'?'—':f(x._P,2)}</td>${opt.mini?'':`<td>${E(x.a||'—')}</td>`}<td>${x._v.length?`<span class="tag n" title="${E(x._v.map(i=>RULES[i]).join('; '))}">${x._v.length}</span>`:'<span class="tag p">✓</span>'}${x.mi?`<span class="tag">${E(x.mi)}</span>`:''}</td></tr>`).join('')}</tbody></table></div>`}
function calMonth(y,m,a,mini){const C=closed(a),byD={};C.forEach(x=>{(byD[x.d]=byD[x.d]||[]).push(x)});const opn={};a.filter(x=>x.s=='O').forEach(x=>opn[x.d]=1);
 let eq=0,pk=0;const hi={};sortT(C).forEach(x=>{eq+=x._P;if(eq>pk+1e-9){pk=eq;hi[x.d]=1}});
 const vals=Object.values(byD).map(t=>Math.abs(t.reduce((s,x)=>s+x._P,0))),mx=Math.max(1,...vals);
 const first=new Date(Date.UTC(y,m,1)),off=(first.getUTCDay()+6)%7,days=new Date(Date.UTC(y,m+1,0)).getUTCDate();let h=WD.map(w=>`<div class="h">${w}</div>`).join('')+(mini?'':'<div class="h w">Тиждень</div>');
 let cells=[];for(let i=0;i<off;i++)cells.push(null);for(let d=1;d<=days;d++)cells.push(d);while(cells.length%7)cells.push(null);let mt=0,mn=0;
 for(let w=0;w<cells.length/7;w++){let wP=0,wn=0;for(let j=0;j<7;j++){const d=cells[w*7+j];if(!d){h+='<div class="day o"></div>';continue}const ds=`${y}-${String(m+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`,t=byD[ds]||[],P=t.reduce((s,x)=>s+x._P,0),R=t.reduce((s,x)=>s+(+x.r||0),0),vio=t.some(x=>x._v.length);wP+=P;wn+=t.length;
  const al=t.length?.18+.62*Math.abs(P)/mx:0,bg=t.length?`background:color-mix(in srgb,${P>=0?'var(--gr)':'var(--rd)'} ${(al*100).toFixed(0)}%,var(--soft))`:'';
  const an=(hi[ds]?'★':'')+(vio?'⚑':'')+(opn[ds]?'●':'');
  h+=`<div class="day${t.length||opn[ds]?' t':''}${ds==today()?' today':''}" ${t.length||opn[ds]?`data-a="day" data-d="${ds}"`:''} style="${bg}" title="${t.length?`${t.length} угод · ${f(P)}% · ${f(R,2)} R`:''}${hi[ds]?' · новий максимум капіталу':''}${vio?' · є відхилення':''}"><span class="dn">${d}</span>${an?`<span class="an">${an}</span>`:''}${t.length?`<b style="color:${al>.55?'#fff':P>=0?'var(--gr)':'var(--rd)'}">${f(P)}%</b><span class="dx" style="${al>.55?'color:#fff':''}">${t.length} · ${f(R,1)} R</span>`:''}</div>`}
  mt+=wP;mn+=wn;h+=mini?'':`<div class="wk"><span class="mu">Тиждень ${w+1}</span>${wn?`<b class="${cls(wP)}">${f(wP)}%</b><span class="mu">${wn} угод</span>`:'<span class="mu">—</span>'}</div>`}
 return{html:`<div class="cal${mini?' mini':''}">${h}</div>`,P:mt,n:mn}}

const moreBtn=()=>{if(!UI.per)return'';const i=PERS.findIndex(x=>x[0]==UI.per),nx=PERS[i+1];const lab=PERS.find(x=>x[0]==UI.per)[1].toLowerCase();return`<div class="c" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:14px"><span class="mu sm">Показано: ${lab}. Старіші угоди не завантажуються, поки не попросиш.</span><span style="flex:1"></span>${nx?`<button class="btn g s" data-a="per" data-v="${nx[0]}">Більше: ${nx[1].toLowerCase()}</button>`:''}<button class="btn g s" data-a="per" data-v="0">Уся історія</button></div>`};
/* ---------- вкладки ---------- */
const V={};
V.overview=()=>moreBtn()+V_overview();const V_overview=()=>{const a=per(BASE.a),s=st(a),acc=accObj()||D.accounts.find(x=>x.ms=='Active');const now=new Date(),cm=calMonth(now.getFullYear(),now.getMonth(),BASE.a,1);
 const rec=a.slice().reverse().sort((x,y)=>(y.s=='O')-(x.s=='O')).slice(0,8);
 return modeStrip()+kpis(a,s)+`<div class="grid g2" style="margin-top:14px"><div class="c"><h2>Крива капіталу: факт проти системи <small>% від рахунку, без реінвестування</small></h2>${equity('eq',a)}</div>${ddCard(acc)}</div>
 <div class="grid g11" style="margin-top:14px"><div class="c"><h2>Що коштували відхилення <small>за період</small></h2>${costList(a)}<p class="sm mu" style="margin:10px 0 0">${s.off} угод поза системою (${(100-s.sys).toFixed(0)}%). <a href="#mistakes" style="color:var(--ac)">Деталі →</a></p></div>
 <div class="c"><h2>${MON[now.getMonth()]} ${now.getFullYear()} <small>${cm.n?`${cm.n} угод · <span class="${cls(cm.P)}">${f(cm.P)}%</span>`:'угод ще немає'}</small></h2>${cm.html}<p class="sm mu" style="margin:8px 0 0"><a href="#calendar" style="color:var(--ac)">Повний календар →</a></p></div></div>
 <div class="c" style="margin-top:14px"><h2>Останні угоди <small><a href="#journal" style="color:var(--ac)">усі →</a></small></h2>${tradeTable(rec,{mini:0})}</div>`};
V.journal=()=>moreBtn()+V_journal();const V_journal=()=>{let a=per(BASE.a);const s=st(a),op=a.filter(x=>x.s=='O');const q=UI.jq.toLowerCase();if(UI.jf)a=a.filter(x=>UI.jf=='V'?x._v.length:x.s==UI.jf);if(q)a=a.filter(x=>[x.p,x.se,x.n,x.f,x.a,x.mi,x.m,x.d].join(' ').toLowerCase().includes(q));
 const L=a.slice().sort((x,y)=>(y.s=='O')-(x.s=='O')||(x.d<y.d?1:x.d>y.d?-1:y.id-x.id));
 return`<div class="grid g5"><div class="c kpi"><span>Чистий результат</span><div class="big ${cls(s.P)}">${f(s.P)}%</div><em>${f(s.R)} R${usd(s.P)}</em></div><div class="c kpi"><span>Win rate</span><div class="big">${s.wr.toFixed(0)}%</div><em>без BE</em></div><div class="c kpi"><span>Середній виграш</span><div class="big p">${f(s.aw,2)} R</div><em>програш ${f(s.al,2)} R</em></div><div class="c kpi"><span>Угод</span><div class="big">${s.n}</div><em>очікування ${f(s.ex,2)} R</em></div><div class="c kpi"><span>Відкриті</span><div class="big">${op.length}</div><em>${op.map(x=>E(x.p)).join(', ')||'немає'}</em></div></div>
 <div class="bar" style="padding:0;margin:14px 0">${[['','Усі'],['W','Win'],['L','Lose'],['B','BE'],['O','Відкриті'],['V','З відхиленнями']].map(([k,l])=>`<button class="chip${UI.jf==k?' on':''}" data-a="jf" data-v="${k}">${l}</button>`).join('')}<input class="q" id="jq" placeholder="Пошук: пара, сесія, нотатки…" value="${E(UI.jq)}"></div>
 <div class="c">${tradeTable(L.slice(0,UI.jn))}${L.length>UI.jn?`<div class="acts"><button class="btn g" data-a="more">Показати ще (${L.length-UI.jn})</button></div>`:''}</div>`};
V.calendar=()=>{const now=new Date();if(!UI.cm){const last=closed(BASE.a).slice(-1)[0];const d=last?new Date(last.d+'T12:00:00'):now;UI.cm=[d.getFullYear(),d.getMonth()]}const[y,m]=UI.cm;
 const head=`<div class="bar" style="padding:0;margin:0 0 14px"><button class="btn g s" data-a="cal" data-v="-1" aria-label="Попередній">←</button><b style="font-size:20px;min-width:180px;text-align:center">${UI.cmode=='m'?MON[m]+' '+y:y}</b><button class="btn g s" data-a="cal" data-v="1" aria-label="Наступний">→</button><button class="btn g s" data-a="cal" data-v="0">Сьогодні</button><span style="flex:1"></span><div class="seg"><button class="${UI.cmode=='m'?'on':''}" data-a="cmode" data-v="m">Місяць</button><button class="${UI.cmode=='y'?'on':''}" data-a="cmode" data-v="y">Рік</button></div></div>`;
 if(UI.cmode=='y'){let tot=0,n=0;const ms=MON.map((nm,i)=>{const c=calMonth(y,i,BASE.a,1);tot+=c.P;n+=c.n;return`<div class="c" data-a="gomonth" data-v="${i}" style="cursor:pointer"><h2>${nm} <small class="${cls(c.P)}">${c.n?f(c.P)+'% · '+c.n:''}</small></h2>${c.html}</div>`}).join('');
  return head+`<div class="mu" style="margin-bottom:10px">За ${y} рік: <b class="${cls(tot)}">${f(tot)}%</b> · ${n} угод</div><div class="yr">${ms}</div>`}
 const c=calMonth(y,m,BASE.a,0),C=closed(BASE.a).filter(x=>x.d.startsWith(`${y}-${String(m+1).padStart(2,'0')}`)),s=st(C);const days=new Set(C.map(x=>x.d)),gd=[...days].filter(d=>C.filter(x=>x.d==d).reduce((q,x)=>q+x._P,0)>0).length;
 return head+`<div class="grid g5" style="margin-bottom:14px"><div class="c kpi"><span>Місяць</span><div class="big ${cls(s.P)}">${f(s.P)}%</div><em>${f(s.R)} R${usd(s.P)}</em></div><div class="c kpi"><span>Торгових днів</span><div class="big">${days.size}</div><em>у плюс ${gd} · у мінус ${days.size-gd}</em></div><div class="c kpi"><span>Угод</span><div class="big">${s.n}</div><em>WR ${s.wr.toFixed(0)}%</em></div><div class="c kpi"><span>Найкращий / найгірший день</span><div class="big" style="font-size:26px">${bestWorst(C)}</div><em>&nbsp;</em></div></div>
 <div class="c">${c.html}<p class="sm mu" style="margin:10px 0 0">★ новий максимум капіталу · ⚑ є відхилення від системи · ● відкрита угода. Натисни на день, щоб побачити угоди.</p></div>`};
function bestWorst(C){const m={};C.forEach(x=>m[x.d]=(m[x.d]||0)+x._P);const v=Object.values(m);if(!v.length)return'—';return`<b class="${cls(Math.max(...v))}">${f(Math.max(...v))}%</b> / <b class="${cls(Math.min(...v))}">${f(Math.min(...v))}%</b>`}
V.stats=()=>moreBtn()+V_stats();const V_stats=()=>{const a=per(BASE.a),s=st(a),wd=['Нд','Пн','Вт','Ср','Чт','Пт','Сб'];
 const tb=(t,g)=>{if(!g.length)return'';const mx=Math.max(...g.map(r=>Math.abs(r.P)),1);return`<div class="c"><h2>${t}</h2><div class="rows">${g.map(r=>`<div class="r ${r.n<5?'dim':''}" title="${r.n<5?'Мало угод (менше 5)':''}"><span><b>${E(r.k)}</b> <span class="mu sm">${r.n} · WR ${r.wr.toFixed(0)}% · ${f(r.R,1)} R</span></span>${meter(Math.abs(r.P),mx,r.P<0?'var(--rd)':'var(--gr)')}<b class="num ${cls(r.P)}">${f(r.P)}%</b></div>`).join('')}</div></div>`};
 const C=closed(a),mo={};C.forEach(x=>{const k=x.d.slice(0,7);mo[k]=(mo[k]||0)+x._P});const mk=Object.keys(mo).sort();
 const bins=[];for(let b=-2;b<4;b+=.5)bins.push({k:b,l:String(b),c:b<0?'var(--rd)':'var(--gr)',v:C.filter(x=>x.r>=b&&x.r<b+.5).length});
 let c=0,pk=0;const dd=[],lb=[];C.forEach(x=>{c+=x._P;pk=Math.max(pk,c);dd.push(+(c-pk).toFixed(2));lb.push(x.d)});
 setTimeout(()=>{barChart('mo',mk.map(k=>({k,l:k.slice(2).replace('-','.'),v:+mo[k].toFixed(2)})));barChart('hist',bins,v=>v+' угод');if(C.length)lineChart('dd',[{name:'Просадка',v:dd,c:'var(--rd)',fill:1,w:1.6}],lb)},0);
 return kpis(a,s)+`<div class="grid g11" style="margin-top:14px"><div class="c"><h2>Доходність по місяцях <small>%</small></h2><div class="fig s" id="mo"></div></div><div class="c"><h2>Просадка від максимуму <small>%</small></h2><div class="fig s" id="dd"></div></div></div>
 <div class="grid g11" style="margin-top:14px"><div class="c"><h2>Розподіл результатів <small>кількість угод за R</small></h2><div class="fig s" id="hist"></div></div><div class="c"><h2>Ключові числа</h2><div class="kv"><div><b>${s.ms}</b>макс. серія програшів</div><div><b>${f(s.dd)}%</b>макс. просадка</div><div><b>${f(s.ex,2)}</b>очікування, R</div><div><b>${s.pf.toFixed(2)}</b>profit factor</div><div><b>${s.B}</b>BE угод</div><div><b>${(C.reduce((q,x)=>q+(+x.k||1),0)/(C.length||1)).toFixed(2)}%</b>сер. ризик</div></div></div></div>
 <p class="sm mu">Вибірки менше 5 угод притемнені — висновки по них ненадійні.</p>
 <div class="grid g3">${tb('Інструмент',grp(a,x=>x.p))+tb('Сесія',grp(a,x=>x.se))+tb('Година входу',grp(a,x=>x.tm?x.tm.slice(0,2)+':00':null))+tb('День тижня',grp(a,x=>wd[new Date(x.d+'T12:00:00Z').getUTCDay()]))+tb('Нарратив ТФ',grp(a,x=>x.n))+tb('Фаза ідеї',grp(a,x=>x.f))+tb('Напрямок',grp(a,x=>x.x=='L'?'Лонг':'Шорт'))+tb('Вхід ТФ',grp(a,x=>pj(x,'et')))+tb('Point A',grp(a,x=>pj(x,'A')))+tb('Point B',grp(a,x=>pj(x,'B')))+tb('Тип позиції',grp(a,x=>x.t))+tb('Ризик на угоду',grp(a,x=>(+x.k||1)+'%'))+tb('Акаунт',grp(a,x=>x.a))+tb('Помилка',grp(a,x=>x.mi))+tb('Профіль стратегії',grp(a,x=>{const p=inP(x);return p===null?'Немає даних':p?'У профілі':'Поза профілем'}))}</div>`};
V.mistakes=()=>moreBtn()+V_mistakes();const V_mistakes=()=>{const a=per(BASE.a),C=closed(a),s=st(a),r=costRows(a);const lim=iso(new Date(Date.now()-30*864e5)),lim2=iso(new Date(Date.now()-60*864e5));
 const trend=fn=>{const all=closed(BASE.a),n1=all.filter(x=>x.d>=lim&&fn(x)).length,n0=all.filter(x=>x.d>=lim2&&x.d<lim&&fn(x)).length;return n1>n0?`<span class="n">↑ ${n1}</span>`:n1<n0?`<span class="p">↓ ${n1}</span>`:`<span class="mu">→ ${n1}</span>`};
 const row=(k,fn,ds,id)=>{const t=C.filter(fn),P=t.reduce((q,x)=>q+x._P,0),R=t.reduce((q,x)=>q+(+x.r||0),0);return`<tr${id?` data-a="edit" data-c="mistakes" data-id="${id}"`:''}><td><b>${E(k)}</b>${ds?`<div class="mu sm" style="white-space:normal;max-width:420px">${RT(ds)}</div>`:''}</td><td class="r">${t.length}</td><td class="r">${C.length?(100*t.length/C.length).toFixed(0):0}%</td><td class="r num ${cls(P)}">${f(P)}%</td><td class="r num ${cls(R)}">${f(R,1)} R</td><td class="r">${t.length?(100*t.filter(x=>x.s=='W').length/t.length).toFixed(0)+'%':'—'}</td><td class="r">${trend(fn)}</td></tr>`};
 const head='<thead><tr><th></th><th class="r">Угод</th><th class="r">Частота</th><th class="r">Ціна, %</th><th class="r">R</th><th class="r">WR</th><th class="r">30 дн. vs попер.</th></tr></thead>';
 const lost=r.filter(x=>x.P<0).reduce((q,x)=>q+x.P,0);
 return`<div class="grid g2"><div><div class="c"><h2>Порушення правил системи <small>рахуються автоматично з угод</small></h2><div class="scroll"><table>${head}<tbody>${RULES.map((k,i)=>row(k,x=>x._v.includes(i))).join('')}</tbody></table></div></div>
 <div class="c" style="margin-top:14px"><h2>Мої помилки <small><button class="btn g s" data-a="new" data-c="mistakes">＋ Помилка</button></small></h2><div class="scroll"><table>${head}<tbody>${D.mistakes.map(m=>row(m.n+(m.t?' · '+m.t:''),x=>x.mi==m.n,m.ds,m.id)).join('')||'<tr><td colspan=7 class="mu">Помилок ще немає</td></tr>'}</tbody></table></div><p class="sm mu">Натисни на помилку, щоб змінити. Помилку до угоди ставиш у формі угоди.</p></div></div>
 <div class="c"><h2>Чек відхилень</h2><div class="receipt">${r.filter(x=>x.P<0).map(x=>`<div class="ln"><span>${E(x.k)} ×${x.n}</span><span></span><b class="num n">${f(x.P)}%</b></div>`).join('')||'<div class="mu">Збитків від відхилень немає</div>'}<hr><div class="ln"><b>Разом</b><span></span><b class="num n" style="font-size:20px">${f(lost)}%</b></div><div class="ln sm mu"><span>Без відхилень результат був би</span><span></span><b class="num ${cls(s.P-s.offP)}">${f(s.P-s.offP)}%</b></div><div class="ln sm mu"><span>Фактичний результат</span><span></span><b class="num ${cls(s.P)}">${f(s.P)}%</b></div></div><p class="sm mu">Одна угода може мати кілька порушень, тому рядки не сумуються в підсумок.</p></div></div>`};
V.system=()=>moreBtn()+V_system();const V_system=()=>{const a=per(BASE.a),C=closed(a),s=st(a);const prof=grp(a,x=>{const p=inP(x);return p===null?'Немає даних (старі угоди)':p?'У профілі':'Поза профілем'});
 return modeStrip()+`<div class="grid g2"><div class="c"><h2>Дотримання правил <small>${C.length} закритих угод за період</small></h2><div class="scroll"><table><thead><tr><th>Правило</th><th class="r">Дотримано</th><th class="r">Порушено: угод</th><th class="r">Коли дотримано</th><th class="r">Коли порушено</th></tr></thead><tbody>${RULES.slice(0,6).map((k,i)=>{const bad=C.filter(x=>x._v.includes(i)),good=C.filter(x=>!x._v.includes(i)),P1=good.reduce((q,x)=>q+x._P,0),P2=bad.reduce((q,x)=>q+x._P,0);const ad=C.length?100*good.length/C.length:100;return`<tr><td style="white-space:normal">${E(k)}</td><td class="r"><b class="num">${ad.toFixed(0)}%</b>${meter(ad,100,ad>=90?'var(--gr)':ad>=70?'#ff9f0a':'var(--rd)')}</td><td class="r">${bad.length}</td><td class="r num ${cls(P1)}">${f(P1)}%</td><td class="r num ${cls(P2)}">${f(P2)}%</td></tr>`}).join('')}</tbody></table></div></div>
 <div class="c"><h2>Угоди за профілем стратегії</h2><div class="rows">${prof.map(r=>`<div class="r"><span><b>${E(r.k)}</b> <span class="mu sm">${r.n} · WR ${r.wr.toFixed(0)}%</span></span><span></span><b class="num ${cls(r.P)}">${f(r.P)}%</b></div>`).join('')}</div><p class="sm mu" style="margin-top:12px">У системі: ${s.sys.toFixed(0)}% угод · результат системних угод <b class="${cls(s.P-s.offP)}">${f(s.P-s.offP)}%</b></p></div></div>
 <div class="grid g11" style="margin-top:14px"><div class="c"><h2>Правила стратегії</h2><div class="txt">${CFG.strat.map(([a,b])=>`<p>${a?`<b>${E(a)}:</b> `:''}${E(b)}</p>`).join('')||'<p class="mu">Опишіть свою стратегію: Налаштування → Журнал.</p>'}</div></div>
 <div class="c"><h2>Чекліст перед угодою <small>${CK.length} пунктів</small></h2>${CK.map((t,i)=>`<div class="ck"><span class="tag">${i+1}</span><span>${E(t)}</span></div>`).join('')}</div></div>`};
V.plans=()=>{const P=D.plans.filter(inG).sort((x,y)=>x.d<y.d?1:x.d>y.d?-1:y.id-x.id);if(!P.length)return'<div class="c empty">Планів ще немає. <button class="btn" data-a="new" data-c="plans">＋ План</button></div>';
 return`<div class="grid g3">${P.slice(0,UI.pn).map(x=>{const ck=x.ck||[],done=ck.filter(Boolean).length,T=D.journal.filter(t=>t.pl==x.id);const stc={Taken:'o',Correct:'p',Incorrect:'n'}[x.st]||'';
 return`<div class="c plan"><div class="hd"><div><b style="font-size:18px">${E(x.p)}</b> <span class="mu">· ${E(x.d)}</span><div style="margin-top:4px"><span class="tag ${stc}">${E(x.st||'Planned')}</span>${x.ck?`<span class="tag ${done==CK.length?'p':'n'}">Чекліст ${done}/${CK.length}</span>`:''}${x.rr?`<span class="tag">R:R ${E(x.rr)}</span>`:''}</div></div><span class="mu">#${x.id}</span></div>
 <div class="sub">${[['A','A'],['B','B'],['sl','Стоп'],['tp','Тейк'],['et','Вхід ТФ'],['ex','Execution']].filter(([k])=>x[k]).map(([k,l])=>`<b>${l}:</b> ${E(x[k])}`).join(' · ')}</div>
 ${x.n?`<div class="txt" style="margin-top:8px">${RT(x.n).slice(0,600)}</div>`:''}${x.iv?`<div class="sub"><b>Інвалідація:</b> ${RT(x.iv)}</div>`:''}
 ${(x.sh||[]).length?`<div class="shots">${x.sh.map(id=>`<img src="/_blob/${E(id)}" alt="Скрін плану" data-a="zoom">`).join('')}</div>`:''}
 ${T.length?`<div class="sub">Угоди: ${T.map(t=>`<a href="#" data-a="view" data-c="journal" data-id="${t.id}" style="color:var(--ac)">#${t.id} ${t.s=='O'?'відкрита':f(+t.r,2)+' R'}</a>`).join(', ')}</div>`:''}
 <div class="acts"><button class="btn g s" data-a="edit" data-c="plans" data-id="${x.id}">Відкрити / змінити</button><button class="btn s" data-a="p2t" data-id="${x.id}">→ Угода</button></div></div>`}).join('')}</div>${P.length>UI.pn?`<div class="acts"><button class="btn g" data-a="morepl">Показати старіші плани (${P.length-UI.pn})</button></div>`:''}`};
const rvKey=(t,d)=>t=='W'?wkKey(d):t=='M'?d.slice(0,7):d.slice(0,4)+'-Q'+(Math.floor((+d.slice(5,7)-1)/3)+1);
V.reviews=()=>{const t=UI.rv,C=closed(BASE.a),m={};C.forEach(x=>{const k=rvKey(t,x.d);(m[k]=m[k]||[]).push(x)});const allk=Object.keys(m).sort().reverse(),keys=allk.slice(0,UI.rvn);
 const seg=`<div class="bar" style="padding:0;margin:0 0 14px"><div class="seg">${[['W','Тижні'],['M','Місяці'],['Q','Квартали']].map(([k,l])=>`<button class="${t==k?'on':''}" data-a="rv" data-v="${k}">${l}</button>`).join('')}</div><span class="mu sm">Числа рахуються самі. Пиши висновки; «Завершити» заморожує числа.</span></div>`;
 return seg+(keys.map(k=>{const id=t+k,r=D.perf.find(y=>y.id==id)||{},s=r.fin&&r.snap?r.snap:snapOf(m[k]);
  return`<div class="c" style="margin-bottom:14px"><h2>${t=='W'?'Тиждень '+k:t=='M'?MON[+k.slice(5)-1]+' '+k.slice(0,4):k.replace('-',' ')} <small>${r.fin?'<span class="tag o">Завершено</span> ':''}<button class="btn g s" data-a="rvfin" data-id="${id}" data-k="${k}">${r.fin?'Відкрити знову':'Завершити'}</button></small></h2>
  <div class="kv"><div><b>${s.n}</b>угод</div><div><b class="${cls(s.P)}">${f(s.P)}%</b>результат</div><div><b class="${cls(s.R)}">${f(s.R)}</b>R</div><div><b>${s.wr}%</b>win rate</div><div><b>${f(s.dd)}%</b>просадка</div><div><b>${s.sys}%</b>на системі</div><div><b style="font-size:14px;line-height:1.3">${E(s.top||'—')}</b>головне відхилення</div></div>
  <div class="rt rv" style="margin-top:10px" ${r.fin?'':'contenteditable="true"'} data-id="${id}" data-ph="Recap, висновки, що змінити наступного разу… (можна вставити скрін)">${RT(r.t||'')}</div></div>`}).join('')||'<div class="c empty">Угод ще немає</div>')+(allk.length>keys.length?`<div class="acts"><button class="btn g" data-a="morerv">Показати старіші (${allk.length-keys.length})</button></div>`:'')};
function snapOf(a){const s=st(a),r=costRows(a);return{n:s.n,P:+s.P.toFixed(2),R:+s.R.toFixed(2),wr:+s.wr.toFixed(0),dd:+s.dd.toFixed(2),sys:+s.sys.toFixed(0),top:r[0]&&r[0].P<0?r[0].k:''}}
V.accounts=()=>`<div class="acts" style="margin:0 0 14px"><button class="btn" data-a="new" data-c="accounts">＋ Акаунт</button></div><div class="grid g3">${D.accounts.map(a=>{const T=D.journal.filter(t=>t.a==a.n);return ddCard(a).replace('</div>',`</div>`)+''}).map((h,i)=>h.replace(/<\/div>$/,`<div class="acts"><span class="mu sm">${E(D.accounts[i].ms||'')} · старт ${E(D.accounts[i].d||'—')}${D.accounts[i].s?' · $'+(+D.accounts[i].s).toLocaleString('uk-UA'):''}</span><span style="flex:1"></span><button class="btn g s" data-a="acc" data-v="${E(D.accounts[i].n)}">Статистика</button><button class="btn g s" data-a="edit" data-c="accounts" data-id="${D.accounts[i].id}">Змінити</button></div></div>`)).join('')||'<div class="c empty">Акаунтів ще немає</div>'}</div>`;
V.notes=()=>{const N=D.notes.slice().sort((x,y)=>(y.d||'')<(x.d||'')?-1:1);return`<div class="acts" style="margin:0 0 14px"><button class="btn" data-a="new" data-c="notes">＋ Нотатка</button></div><div class="grid g3">${N.map(x=>`<div class="c" data-a="edit" data-c="notes" data-id="${x.id}" style="cursor:pointer"><h2>${E(x.n)} <small>${x.tg?`<span class="tag">${E(x.tg)}</span>`:''}${E(x.d||'')}</small></h2>${x.b?`<div class="txt">${RT(x.b)}</div>`:'<p class="mu sm">Без тексту — натисни, щоб дописати.</p>'}</div>`).join('')||'<div class="c empty">Нотаток ще немає</div>'}</div>`};
V.library=()=>{const q=(UI.nq||'').toLowerCase(),N=D.news.filter(x=>(x.n+x.g+x.p).toLowerCase().includes(q));const R=D.pairs;if(R.length&&!R.find(x=>x.p==UI.ph))UI.ph=R[0].p;const r=R.find(x=>x.p==UI.ph);
 const SE=[['As','Азія'],['Fr','Франкфурт'],['Lo','Лондон'],['Lu','Ланч'],['NY','Нью-Йорк']],row=(l,a,u)=>{const m=Math.max(...a.filter(v=>v!=null));return`<tr><td>${l}</td>${a.map(v=>v==null?'<td class="r">—</td>':`<td class="r ${v==m?'p':''}">${v}${u}</td>`).join('')}</tr>`};
 const pairs=r?`<div class="c"><h2>Пари <small>${R.map(x=>`<button class="chip${x.p==UI.ph?' on':''}" data-a="ph" data-v="${E(x.p)}">${E(x.p)}</button>`).join(' ')}</small></h2><div class="kv" style="margin-bottom:12px"><div><b>${r.adr}</b>ADR, пп</div><div><b>${r.pdh}%</b>PDH береться</div><div><b>${r.pdl}%</b>PDL береться</div><div><b>${r.both}%</b>обидва PD</div></div>
 <div class="scroll"><table><thead><tr><th>Сесії</th>${SE.map(s=>`<th class="r">${s[1]}</th>`).join('')}<th class="r">Поза</th></tr></thead><tbody>${row('Сер. діапазон, пп',[...SE.map(s=>r.sr[s[0]]),null],'')}${row('High дня',[...SE.map(s=>r.dh[s[0]]),r.dh.OS],'%')}${row('Low дня',[...SE.map(s=>r.dl[s[0]]),r.dl.OS],'%')}</tbody></table></div>
 <div class="scroll" style="margin-top:10px"><table><thead><tr><th>Дні</th>${WD.slice(0,5).map(d=>`<th class="r">${d}</th>`).join('')}</tr></thead><tbody>${row('Сер. діапазон, пп',r.wd,'')}${row('High тижня',r.wh,'%')}${row('Low тижня',r.wl,'%')}</tbody></table></div>
 <div class="scroll" style="margin-top:10px"><table><thead><tr><th>Взаємодія сесій</th><th class="r">High</th><th class="r">Low</th></tr></thead><tbody>${r.ix.map(x=>`<tr><td>${E(x[0])}</td><td class="r">${x[1]}%</td><td class="r">${x[2]}%</td></tr>`).join('')}</tbody></table></div></div>`:'';
 return`<div class="grid g11"><div class="c"><h2>Новини <small>${N.length} з ${D.news.length}</small></h2><input class="q" id="nq" placeholder="Пошук: CPI, NFP, EUR…" value="${E(UI.nq||'')}" style="margin-bottom:10px"><div class="rows" id="nwl">${N.map(x=>`<details style="border-bottom:1px solid var(--ln);padding:8px 0"><summary style="cursor:pointer"><b>${E(x.n)}</b> <span class="tag">${E(x.p)}</span><span class="mu sm"> сер. ${x.a} пп (${x.m}–${x.x}) · ${x.c}/10</span></summary><div class="mu sm">${E(x.g)}</div>${x.t?`<div class="txt" style="margin-top:6px">${E(x.t)}</div>`:''}</details>`).join('')}</div></div>${pairs}</div>`};


/* ---------- інвестор ---------- */
const INV0={cap:10000,split:80,mode:'prop',amt:100000,risk:1,tpm:0,hor:12,sims:1000,comp:0,fee:540,t1:10,t2:5,ml:10,dl:5,dt:'Static',refund:1,src:'all',retry:1};
const invGet=()=>({...INV0,...(UI.inv||{})});
const $$m=v=>(v<0?'−':'')+'$'+Math.round(Math.abs(v)).toLocaleString('uk-UA');
function monthlyRet(a){const C=closed(a);if(!C.length)return[];const m={};C.forEach(x=>{const k=x.d.slice(0,7);m[k]=(m[k]||0)+x._P});let[y,mo]=C[0].d.slice(0,7).split('-').map(Number);const end=C[C.length-1].d.slice(0,7),out=[];for(let i=0;i<600;i++){const k=`${y}-${String(mo).padStart(2,'0')}`;out.push({k,v:m[k]||0});if(k>=end)break;if(++mo>12){mo=1;y++}}return out}
const pctl=(arr,q)=>{if(!arr.length)return 0;const a=arr.slice().sort((x,y)=>x-y),i=(a.length-1)*q,l=Math.floor(i),h=Math.ceil(i);return a[l]+(a[h]-a[l])*(i-l)};
function rng(seed){return()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function invSample(I){let C=closed(BASE.a);if(I.src=='profile')C=C.filter(x=>inP(x)===true);if(I.src=='last12'){const l=iso(new Date(Date.now()-365*864e5));C=C.filter(x=>x.d>=l)}if(I.src=='system')C=C.filter(x=>!x._v.length);return C.map(x=>+x.r||0)}
function simulate(I,R,tpm){const rnd=rng(20261128),N=Math.min(5000,Math.max(100,+I.sims||1000)),H=Math.max(1,Math.min(60,+I.hor||12)),A=+I.amt||10000,risk=(+I.risk||1)/100,T=Math.max(1,Math.round(tpm));
 const paths=[],res=[];
 for(let n=0;n<N;n++){const path=[0];
  if(I.mode=='own'){let eq=A,pk=A,dd=0;for(let m=0;m<H;m++){for(let t=0;t<T;t++){eq+=(I.comp?eq:A)*R[Math.floor(rnd()*R.length)]*risk;if(eq<=0){eq=0;break}pk=Math.max(pk,eq);dd=Math.min(dd,(eq-pk)/pk)}path.push(eq-A)}res.push({fin:eq-A,dd:dd*100})}
  else{let phase=1,bal=A,pk=A,fees=+I.fee||0,pay=0,ch=1,funded=-1,firstPay=-1,lost=0,payN=0,refunded=false,dead=false;const tpd=Math.max(1,Math.round(T/20));
   for(let m=0;m<H;m++){let day=0,dayP=0;
    for(let t=0;t<T&&!dead;t++){if(t%tpd==0){dayP=0}const g=A*R[Math.floor(rnd()*R.length)]*risk;bal+=g;dayP+=g;pk=Math.max(pk,bal);
     const floor=I.dt=='Trailing'?Math.min(pk-A*I.ml/100,A):A*(1-I.ml/100),breach=bal<=floor||dayP<=-A*I.dl/100;
     if(breach){lost++;if(I.retry&&m<H-1){fees+=(+I.fee||0);ch++;phase=1;bal=A;pk=A}else{dead=true}continue}
     if(phase==1&&bal-A>=A*I.t1/100){if(+I.t2>0){phase=2}else{phase=3;if(funded<0)funded=m+1}bal=A;pk=A}
     else if(phase==2&&bal-A>=A*I.t2/100){phase=3;if(funded<0)funded=m+1;bal=A;pk=A}}
    if(phase==3&&bal>A&&!dead){pay+=(bal-A)*I.split/100;payN++;if(firstPay<0)firstPay=m+1;if(I.refund&&!refunded){pay+=(+I.fee||0);refunded=true}bal=A;pk=A}
    path.push(pay-fees)}
   res.push({fin:pay-fees,funded,firstPay,ch,lost,payN,pay,fees})}
  paths.push(path)}
 const band=q=>Array.from({length:H+1},(_,i)=>+pctl(paths.map(p=>p[i]),q).toFixed(0));
 return{N,H,T,res,bands:{p5:band(.05),p25:band(.25),p50:band(.5),p75:band(.75),p95:band(.95)},samples:paths.slice(0,3)}}
function invField(k,l,type,opts){const I=invGet(),v=I[k];if(type=='sel')return`<label class="fl"><span>${l}</span><select data-inv="${k}">${opts.map(([a,b])=>`<option value="${a}"${String(a)==String(v)?' selected':''}>${b}</option>`).join('')}</select></label>`;return`<label class="fl"><span>${l}</span><input data-inv="${k}" type="number" step="any" value="${E(v)}"></label>`}
V.investor=()=>{const I=invGet(),a=BASE.a,C=closed(a),s=st(a);if(C.length<10)return'<div class="c empty">Для розрахунків потрібно хоча б 10 закритих угод.</div>';
 const M=monthlyRet(a),mv=M.map(x=>x.v),n=mv.length,mean=mv.reduce((q,v)=>q+v,0)/n,sd=Math.sqrt(mv.reduce((q,v)=>q+(v-mean)**2,0)/Math.max(1,n-1)),neg=mv.filter(v=>v<0),dsd=Math.sqrt(neg.reduce((q,v)=>q+v*v,0)/Math.max(1,n-1));
 const comp=mv.reduce((q,v)=>q*(1+v/100),1),cagr=(Math.pow(comp,12/n)-1)*100,pos=100*mv.filter(v=>v>0).length/n,tpm=C.length/n,avgK=C.reduce((q,x)=>q+(+x.k||1),0)/C.length;
 let c=0,pk=0,ddStart=C[0].d,longest=0,inDD=null;C.forEach(x=>{c+=x._P;if(c>=pk-1e-9){if(inDD){longest=Math.max(longest,(new Date(x.d)-new Date(inDD))/864e5);inDD=null}pk=c}else if(!inDD)inDD=x.d});
 const R=invSample(I),tpmUse=+I.tpm||+tpm.toFixed(1),expR=R.reduce((q,v)=>q+v,0)/(R.length||1);
 const K=[['Середній місяць',f(mean,2)+'%','при ризику '+avgK.toFixed(2)+'% на угоду'],['Медіанний місяць',f(pctl(mv,.5),2)+'%',`${pos.toFixed(0)}% місяців у плюс`],['Найкращий / найгірший',`${f(Math.max(...mv),1)}% / ${f(Math.min(...mv),1)}%`,`за ${n} міс.`],['Річна дохідність (CAGR)',f(cagr,1)+'%','з реінвестуванням'],['Макс. просадка',f(s.dd,1)+'%',`найдовше відновлення ${Math.round(longest)} дн.`],['Recovery factor',(s.dd?(s.P/Math.abs(s.dd)):0).toFixed(2),'прибуток ÷ макс. просадка'],['Sharpe (міс.→рік)',(sd?mean/sd*Math.sqrt(12):0).toFixed(2),'> 1 — добре, > 2 — відмінно'],['Sortino',(dsd?mean/dsd*Math.sqrt(12):0).toFixed(2),'враховує лише спади'],['Угод на місяць',tpm.toFixed(1),`усього ${C.length}`],['Очікування',f(s.ex,2)+' R',`WR ${s.wr.toFixed(0)}% · PF ${s.pf.toFixed(2)}`],['Макс. серія програшів',s.ms,'поспіль'],['Частка в системі',s.sys.toFixed(0)+'%','угод без порушень']];
 const PC=[1,2,3,5,8,10],caps=[+I.cap||10000],cap=caps[0],realM=mean;
 const opp=`<div class="scroll"><table><thead><tr><th>% на місяць</th><th class="r">За місяць</th><th class="r">За рік (без реінвест.)</th><th class="r">За рік (реінвест.)</th><th class="r">Проп: виплата/міс. (${I.split}%)</th><th class="r">Ризик на угоду*</th></tr></thead><tbody>${[...PC.map(p=>[p,'']),[+realM.toFixed(2),'твій середній']].sort((x,y)=>x[0]-y[0]).map(([p,l])=>`<tr${l?' style="font-weight:700"':''}><td>${f(p,p%1?2:0)}% ${l?`<span class="tag o">${l}</span>`:''}</td><td class="r num">${$$m(cap*p/100)}</td><td class="r num">${$$m(cap*p/100*12)}</td><td class="r num">${$$m(cap*(Math.pow(1+p/100,12)-1))}</td><td class="r num">${$$m(cap*p/100*I.split/100)}</td><td class="r">${expR>0?(p/(expR*tpmUse)).toFixed(2)+'%':'—'}</td></tr>`).join('')}</tbody></table></div><p class="sm mu">* Який ризик на угоду потрібен, щоб вийти на цей % при твоєму очікуванні ${f(expR,2)} R і ${tpmUse} угодах на місяць. Що вищий ризик, то глибші просадки.</p>`;
 setTimeout(()=>{invRun();dealRun()},0);
 return`<div class="c" style="margin-bottom:14px"><h2>Профіль стратегії для інвестора <small>${C[0].d} — ${C[C.length-1].d} · ${S_G()}</small></h2><div class="kv">${K.map(([l,v,e])=>`<div><b>${v}</b>${l}<br><span style="font-size:11px">${e}</span></div>`).join('')}</div></div>
 <div class="grid g11"><div class="c"><h2>Доходність по місяцях <small>% від рахунку</small></h2><div class="fig s" id="invmo"></div></div><div class="c"><h2>Можливості при різному % на місяць <small>капітал ${$$m(cap)}</small></h2><div class="form" style="margin-bottom:10px">${invField('cap','Капітал, $')}${invField('split','Профіт-спліт пропу, %')}</div>${opp}</div></div>
 <div class="c" style="margin-top:14px"><h2>Симуляція кривих (Монте-Карло) <small>випадкові послідовності з твоїх реальних R</small></h2>
 <div class="form">${invField('mode','Режим','sel',[['prop','Проп-трейдинг'],['own','Власний капітал']])}${invField('amt','Сума рахунку, $')}${invField('risk','Ризик на угоду, %')}${invField('tpm',`Угод на місяць (0 = як у тебе: ${tpm.toFixed(1)})`)}${invField('hor','Горизонт, місяців')}${invField('sims','Кількість симуляцій')}${invField('src','Які угоди брати','sel',[['all','Усі закриті'],['system','Лише без порушень'],['profile','Лише у профілі'],['last12','Останні 12 місяців']])}
 ${I.mode=='own'?invField('comp','Реінвестування','sel',[[0,'Ні (ризик від початкової суми)'],[1,'Так (ризик від поточної)']]):`${invField('fee','Ціна челенджу, $')}${invField('t1','Ціль фази 1, %')}${invField('t2','Ціль фази 2, % (0 = одна фаза)')}${invField('ml','Макс. просадка, %')}${invField('dl','Денний ліміт, %')}${invField('dt','Тип просадки','sel',[['Static','Static'],['Trailing','Trailing']])}${invField('split','Профіт-спліт, %')}${invField('refund','Повернення ціни челенджу','sel',[[1,'Так, з першою виплатою'],[0,'Ні']])}${invField('retry','Після провалу','sel',[[1,'Купую новий челендж'],[0,'Зупиняюсь']])}`}</div>
 <div id="invres" style="margin-top:14px"><div class="mu">Рахую…</div></div></div>`+dealSection()};
const S_G=()=>({'':'Реальні','Тест':'Тест','*':'Усі групи'}[UI.g])+(UI.acc?' · '+E(UI.acc):'');
function invRun(){const box=$('#invres');if(!box)return;const I=invGet(),a=BASE.a,M=monthlyRet(a),C=closed(a),tpm=+I.tpm||C.length/Math.max(1,M.length),R=invSample(I);
 barChart('invmo',M.map(x=>({k:x.k,l:x.k.slice(2).replace('-','.'),v:+x.v.toFixed(2)})));
 if(R.length<10){box.innerHTML='<div class="mu">Замало угод у вибраній вибірці (потрібно ≥ 10).</div>';return}
 const sim=simulate(I,R,tpm),r=sim.res,fin=r.map(x=>x.fin),lab=Array.from({length:sim.H+1},(_,i)=>i?i+' міс.':'старт');let kp;
 if(I.mode=='own'){const dds=r.map(x=>x.dd);kp=[['Медіана через '+sim.H+' міс.',$$m(pctl(fin,.5)),f(100*pctl(fin,.5)/I.amt,1)+'%'],['Песимістично (5%)',$$m(pctl(fin,.05)),'1 з 20 сценаріїв гірше'],['Оптимістично (95%)',$$m(pctl(fin,.95)),'1 з 20 сценаріїв краще'],['Шанс бути в плюсі',(100*fin.filter(v=>v>0).length/r.length).toFixed(0)+'%',''],['Медіанна макс. просадка',f(pctl(dds,.5),1)+'%',''],['Шанс просадки > 20%',(100*dds.filter(v=>v<=-20).length/r.length).toFixed(0)+'%','']]}
 else{const fund=r.filter(x=>x.funded>0),payd=r.filter(x=>x.payN>0);kp=[['Шанс пройти челендж',(100*fund.length/r.length).toFixed(0)+'%',`за ${sim.H} міс.`],['Медіана до фінансування',fund.length?pctl(fund.map(x=>x.funded),.5).toFixed(0)+' міс.':'—',''],['Шанс отримати виплату',(100*payd.length/r.length).toFixed(0)+'%',''],['Медіанний чистий дохід',$$m(pctl(fin,.5)),'виплати мінус челенджі'],['Песимістично (5%) / оптимістично (95%)',`${$$m(pctl(fin,.05))} / ${$$m(pctl(fin,.95))}`,''],['Челенджів у середньому',(r.reduce((q,x)=>q+x.ch,0)/r.length).toFixed(1),`шанс бути в плюсі ${(100*fin.filter(v=>v>0).length/r.length).toFixed(0)}%`]]}
 box.innerHTML=`<div class="kv" style="margin-bottom:12px">${kp.map(([l,v,e])=>`<div><b>${v}</b>${l}${e?`<br><span style="font-size:11px">${e}</span>`:''}</div>`).join('')}</div><div class="fig" id="invsim"></div><div class="leg"><span><i style="background:var(--ac)"></i>Медіана</span><span><i style="background:var(--gr)"></i>75% / 95%</span><span><i style="background:var(--rd)"></i>25% / 5%</span><span><i style="background:var(--mu)"></i>3 випадкові сценарії</span></div><p class="sm mu">${I.mode=='own'?'Крива — прибуток у $ від стартової суми.':'Крива — накопичені виплати мінус куплені челенджі, $.'} ${sim.N} симуляцій, ${sim.T} угод на місяць, R береться випадково з ${R.length} твоїх угод. Це оцінка на основі минулих результатів, а не гарантія: ринок і твоя дисципліна можуть змінитися.</p>`;
 lineChart('invsim',[{name:'Медіана',v:sim.bands.p50,c:'var(--ac)',w:2.5},{name:'95%',v:sim.bands.p95,c:'var(--gr)',w:1.2,dash:1},{name:'75%',v:sim.bands.p75,c:'var(--gr)',w:1.6},{name:'25%',v:sim.bands.p25,c:'var(--rd)',w:1.6},{name:'5%',v:sim.bands.p5,c:'var(--rd)',w:1.2,dash:1},...sim.samples.map((p,i)=>({name:'Сценарій '+(i+1),v:p,c:'var(--mu)',w:.8}))],lab,v=>$$m(v))}
document.addEventListener('change',e=>{const k=e.target.dataset&&e.target.dataset.inv;if(!k)return;UI.inv={...invGet(),[k]:e.target.tagName=='SELECT'&&!/^\d/.test(e.target.value)?e.target.value:+e.target.value};saveUI();render()});


/* ---------- умови для інвестора ---------- */
const DEAL0={dmode:'prop',dsize:100000,dfee:540,dfirm:80,dsh1:30,dsh2:20,dn:3,dcon:12,dhor:24,drisk:1,dt1:10,dt2:5,dml:10,ddl:5,dretry:1,dsrc:'all',dre:1,dlim:400000,dlag:2};
const dealGet=()=>{const d={...DEAL0,...(UI.deal||{})};delete d.dshare;return d};
function dField(k,l,type,opts){const D=dealGet(),v=D[k];if(type=='sel')return`<label class="fl"><span>${l}</span><select data-deal="${k}">${opts.map(([a,b])=>`<option value="${a}"${String(a)==String(v)?' selected':''}>${b}</option>`).join('')}</select></label>`;return`<label class="fl"><span>${l}</span><input data-deal="${k}" type="number" step="any" value="${E(v)}"></label>`}
const pp=v=>(v>0?'+':'')+v.toFixed(0)+'%';
const shareOf=(D,n)=>(n<+D.dn?+D.dsh1:+D.dsh2)/100;
/* договір: 12 міс. від проходження челенджу; частка 30% перші N виплат, далі 20% */
function contractYear(D,p){const A=+D.dsize,firm=D.dfirm/100,out=[];for(let k=0;k<+D.dcon;k++)out.push(A*p/100*firm*shareOf(D,k));return out}
function propYear(D,p){const A=+D.dsize,fee=+D.dfee,lag=Math.max(0,Math.round(+D.dlag||2)),maxAcc=Math.max(1,Math.floor((+D.dlim||A)/A)),con=+D.dcon;
 let cash=0,accs=[{fund:1,n:0,ref:true}];const mon=contractYear(D,p),yr=mon.reduce((q,v)=>q+v,0);
 for(let m=1;m<=con;m++){for(const a of accs){if(m>=a.fund&&m<a.fund+con){cash+=A*p/100*D.dfirm/100*shareOf(D,a.n);a.n++;if(!a.ref){cash+=fee;a.ref=true}}}
  if(D.dre)while(cash>=fee&&accs.length<maxAcc){cash-=fee;accs.push({fund:m+lag+1,n:0,ref:false})}}
 return{first:mon[0],later:mon[Math.min(mon.length-1,+D.dn)],year:yr,roi:yr/fee*100,reRoi:(cash-fee)/fee*100,accs:accs.length}}
function simDeal(D,R,tpm){const rnd=rng(777),N=1000,H=Math.max(1,Math.min(60,+D.dhor||24)),A=+D.dsize||100000,risk=(+D.drisk||1)/100,T=Math.max(1,Math.round(tpm)),fee=+D.dfee||0,tpd=Math.max(1,Math.round(T/20)),maxAcc=Math.max(1,Math.floor((+D.dlim||A)/A)),con=+D.dcon||12;const paths=[],res=[];
 for(let n=0;n<N;n++){const path=[0];
  if(D.dmode=='own'){let eq=A,hwm=A,ip=0,k=0;for(let m=0;m<H;m++){if(m<con){for(let t=0;t<T;t++){eq+=(D.dre?eq:A)*R[Math.floor(rnd()*R.length)]*risk;if(eq<=0){eq=0;break}}if(eq>hwm){const pr=eq-hwm,sh=shareOf(D,k++);eq-=pr*(1-sh);if(!D.dre){eq-=pr*sh;ip+=pr*sh}hwm=eq}}path.push(ip+(eq-A))}const net=ip+(eq-A);res.push({inv:net,roi:net/A*100})}
  else{let cash=0,pocket=fee,accs=[{ph:1,bal:A,pk:A,ref:false,dead:false,fm:-1,np:0}],firstFund=-1;
   for(let m=0;m<H;m++){
    for(const a of accs){if(a.dead)continue;if(a.fm>=0&&m>=a.fm+con){a.done=true;continue}let dayP=0;
     for(let t=0;t<T;t++){if(t%tpd==0)dayP=0;const g=A*R[Math.floor(rnd()*R.length)]*risk;a.bal+=g;dayP+=g;a.pk=Math.max(a.pk,a.bal);
      if(a.bal<=A*(1-D.dml/100)||dayP<=-A*D.ddl/100){if(a.ph==3){a.dead=true;break}if(D.dretry&&m<H-1){if(D.dre&&cash>=fee)cash-=fee;else pocket+=fee;a.ph=1;a.bal=A;a.pk=A}else{a.dead=true;break}continue}
      if(a.ph==1&&a.bal-A>=A*D.dt1/100){a.ph=+D.dt2>0?2:3;a.bal=A;a.pk=A;if(a.ph==3){a.fm=m;if(firstFund<0)firstFund=m+1}}else if(a.ph==2&&a.bal-A>=A*D.dt2/100){a.ph=3;a.bal=A;a.pk=A;a.fm=m;if(firstFund<0)firstFund=m+1}}
     if(a.ph==3&&!a.dead&&a.bal>A){cash+=(a.bal-A)*D.dfirm/100*shareOf(D,a.np);a.np++;if(!a.ref){cash+=fee;a.ref=true}a.bal=A;a.pk=A}}
    if(D.dre)while(cash>=fee&&accs.filter(a=>!a.dead&&!a.done).length<maxAcc){cash-=fee;accs.push({ph:1,bal:A,pk:A,ref:false,dead:false,fm:-1,np:0})}
    path.push(cash+accs.filter(a=>!a.dead&&!a.ref).length*fee-pocket)}
   const inWork=accs.filter(a=>!a.dead&&!a.ref).length*fee,net=cash+inWork-pocket;res.push({inv:net,roi:net/pocket*100,pocket,accs:accs.filter(a=>!a.dead).length,cash,firstFund})}
  paths.push(path)}
 const band=q=>Array.from({length:H+1},(_,i)=>+pctl(paths.map(p=>p[i]),q).toFixed(0));
 return{N,H,T,res,bands:{p5:band(.05),p25:band(.25),p50:band(.5),p75:band(.75),p95:band(.95)}}}
function dealSection(){const D=dealGet(),C=closed(BASE.a),l12=iso(new Date(Date.now()-365*864e5)),Y=st(C.filter(x=>x.d>=l12)),wr=Y.wr,ok=wr>=55,A=+D.dsize,mM=monthlyRet(BASE.a),avgM=mM.reduce((q,x)=>q+x.v,0)/Math.max(1,mM.length),s1=+D.dsh1,s2=+D.dsh2,nn=+D.dn,con=+D.dcon;
 const PC=[1,2,3,5],withMe=[...PC.map(p=>[p,'']),[+avgM.toFixed(2),'мій середній']].sort((a,b)=>a[0]-b[0]);
 const propRows=withMe.map(([p,l])=>{const y=propYear(D,p);return`<tr${l?' style="font-weight:700"':''}><td>${f(p,p%1?2:0)}% ${l?`<span class="tag o">${l}</span>`:''}</td><td class="r num">${$$m(y.first)}</td><td class="r num">${$$m(y.later)}</td><td class="r num">${$$m(y.year)}</td><td class="r num">${pp(y.roi)}</td><td class="r num">${D.dre?pp(y.reRoi)+` <span class="mu sm">(${y.accs} рах.)</span>`:'—'}</td></tr>`}).join('');
 const ownRows=withMe.map(([p,l])=>{const m1=p*s1/100,m2=p*s2/100,yr=nn*m1+(con-nn)*m2;let c=1;for(let k=0;k<con;k++)c*=1+p*shareOf(D,k)/100;return`<tr${l?' style="font-weight:700"':''}><td>${f(p,p%1?2:0)}% ${l?`<span class="tag o">${l}</span>`:''}</td><td class="r num">${f(m1,2)}% → ${f(m2,2)}%</td><td class="r num">${pp(yr)}</td><td class="r num">${pp((c-1)*100)}</td></tr>`}).join('');
 return`<div class="c" style="margin-top:14px"><h2>Умови для інвестора <small>усі суми нижче — лише частка інвестора</small></h2>
 <div class="g11 grid"><div class="txt">
 <p><b>Зараз доступна модель «Проп-трейдинг».</b> Інвестор оплачує челенджі проп-фірми (рахунок на 100 000 або 200 000 $). Це ризикові гроші: <b>якщо челендж провалено, кошти не повертаються</b> — інвестор може втратити лише суму, витрачену на челенджі, і нічого більше.</p>
 <p><b>Частка інвестора:</b> <b>${s1}% з перших ${nn} виплат</b> проп-фірми, далі <b>${s2}% до кінця договору</b>. Повернення ціни челенджу від проп-фірми повністю йде інвестору.</p>
 <p><b>Строк договору — ${con} місяців, і відлік починається з дня, коли челендж пройдено</b> (рахунок отримав фінансування), а не з дня оплати. Кожен рахунок має свій договір. Результат по місяцях буде різним — один місяць +7%, інший +1% або −2%; цифри нижче — середні оцінки з моєї статистики, а розкид і ризик показує симуляція.</p>
 <p>Свою частку інвестор може <b>реінвестувати</b> в нові челенджі — на кожен новий рахунок діють ті самі умови.</p>
 <p><b>Модель «Власний капітал»</b> відкривається тільки після <b>win rate ≥ 55% за останні 12 місяців</b> при достатній кількості угод і контрольованій просадці.</p>
 <p class="mu sm">Це не інвестиційна порада і не гарантія доходу. Цифри — оцінки на основі моїх минулих угод. Умови фіксуються окремою письмовою домовленістю.</p></div>
 <div><div class="kv" style="margin-bottom:10px"><div><b class="${ok?'p':'n'}">${wr.toFixed(0)}%</b>Win rate за 12 міс. (ціль 55%)</div><div><b>${Y.n}</b>угод за 12 міс.</div><div><b>${f(Y.dd,1)}%</b>макс. просадка за 12 міс.</div><div><b class="${ok?'p':'n'}">${ok?'Відкрито':'Поки закрито'}</b>Модель «Власний капітал»</div></div>${meter(Math.min(wr,55),55,ok?'var(--gr)':'var(--ac)')}<p class="sm mu" style="margin-top:6px">${ok?'Ціль досягнута.':'До цілі бракує '+(55-wr).toFixed(0)+' п.п. win rate.'}</p></div></div>
 <h2 style="margin-top:16px">Калькулятор частки інвестора</h2><div class="form">${dField('dsize','Розмір проп-рахунку','sel',[[100000,'100 000 $'],[200000,'200 000 $'],[50000,'50 000 $'],[25000,'25 000 $']])}${dField('dsh1','Частка спочатку, %')}${dField('dn','Скільки виплат з першою часткою')}${dField('dsh2','Частка потім, %')}${dField('dcon','Строк договору від проходження, міс.')}${dField('dfee','Ціна челенджу, $')}${dField('dfirm','Спліт проп-фірми, %')}${dField('dre','Реінвестування','sel',[[1,'Так — купувати нові челенджі'],[0,'Ні — забирати гроші']])}${dField('dlim','Ліміт рахунків у фірмі, $')}${dField('dlag','Місяців на проходження нового челенджу')}</div>
 <h3 style="font-size:14px;margin:14px 0 6px">Проп-трейдинг · рахунок ${$$m(A)} · вкладено ${$$m(D.dfee)} · договір ${con} міс. після проходження</h3>
 <div class="scroll"><table><thead><tr><th>Результат рахунку за місяць</th><th class="r">Інвестору/міс. (перші ${nn}, ${s1}%)</th><th class="r">Інвестору/міс. (далі, ${s2}%)</th><th class="r">За договір (${con} міс.)</th><th class="r">На вкладене</th><th class="r">З реінвестуванням</th></tr></thead><tbody>${propRows}</tbody></table></div>
 <p class="sm mu">Таблиця — без провалів, з місяця, коли челендж пройдено. «Вкладене» — ціна першого челенджу. Реінвестування: з частки інвестора купуються нові челенджі; вони починають працювати через ${D.dlag} міс. і не більше ніж до ліміту фірми ${$$m(D.dlim)}.</p>
 <h3 style="font-size:14px;margin:14px 0 6px">Власний капітал (після 55% win rate) · капітал ${$$m(A)}</h3>
 <div class="scroll"><table><thead><tr><th>Результат рахунку за місяць</th><th class="r">Інвестору/міс. (${s1}% → ${s2}%)</th><th class="r">За договір без реінвестування</th><th class="r">З реінвестуванням</th></tr></thead><tbody>${ownRows}</tbody></table></div>
 <h2 style="margin-top:16px">Симуляція для інвестора</h2><div class="form">${dField('dmode','Модель','sel',[['prop','Проп-трейдинг (доступно зараз)'],['own','Власний капітал'+(ok?'':' (поки закрито)')]])}${dField('drisk','Ризик на угоду, %')}${dField('dhor','Горизонт, місяців (челендж + договір)')}${dField('dsrc','Які угоди брати','sel',[['all','Усі закриті'],['system','Лише без порушень'],['profile','Лише у профілі'],['last12','Останні 12 місяців']])}${D.dmode=='prop'?dField('dt1','Ціль фази 1, %')+dField('dt2','Ціль фази 2, %')+dField('dml','Макс. просадка, %')+dField('ddl','Денний ліміт, %')+dField('dretry','Після провалу челенджу','sel',[[1,'Купується новий челендж'],[0,'Зупиняємось']]):''}</div>
 <div id="dealres" style="margin-top:12px"><div class="mu">Рахую…</div></div></div>`}
function dealRun(){const box=$('#dealres');if(!box)return;const D=dealGet(),C=closed(BASE.a),M=monthlyRet(BASE.a),tpm=C.length/Math.max(1,M.length),R=invSample({src:D.dsrc});if(R.length<10){box.innerHTML='<div class="mu">Замало угод у вибірці.</div>';return}
 const sim=simDeal(D,R,tpm),inv=sim.res.map(x=>x.inv),roi=sim.res.map(x=>x.roi),lab=Array.from({length:sim.H+1},(_,i)=>i?i+' міс.':'старт');let kp;
 if(D.dmode=='prop'){const pk=sim.res.map(x=>x.pocket),ff=sim.res.filter(x=>x.firstFund>0).map(x=>x.firstFund);kp=[['Медіанний чистий дохід інвестора',$$m(pctl(inv,.5)),`за ${sim.H} міс.${D.dre?', з реінвестуванням':''}`],['Медіанна дохідність на вкладене',pp(pctl(roi,.5)),'чистий дохід ÷ власні витрати на челенджі'],['Песимістично (5%) / оптимістично (95%)',`${$$m(pctl(inv,.05))} / ${$$m(pctl(inv,.95))}`,''],['Шанс бути в плюсі',(100*inv.filter(v=>v>0).length/inv.length).toFixed(0)+'%',''],['Коли стартує договір (медіана)',ff.length?pctl(ff,.5).toFixed(0)+'-й міс.':'—',`челендж пройдено в ${(100*ff.length/sim.res.length).toFixed(0)}% сценаріїв`],['Найгірший сценарій: власних коштів на челенджі',$$m(-Math.max(...pk)),'більше інвестор не втрачає']]}
 else{kp=[['Медіанний дохід інвестора',$$m(pctl(inv,.5)),pp(pctl(roi,.5))+' на капітал'],['Песимістично (5%) / оптимістично (95%)',`${$$m(pctl(inv,.05))} / ${$$m(pctl(inv,.95))}`,''],['Шанс бути в плюсі',(100*inv.filter(v=>v>0).length/inv.length).toFixed(0)+'%','']]}
 box.innerHTML=`<div class="kv" style="margin-bottom:12px">${kp.map(([l,v,e])=>`<div><b>${v}</b>${l}${e?`<br><span style="font-size:11px">${e}</span>`:''}</div>`).join('')}</div><div class="fig" id="dealsim"></div><div class="leg"><span><i style="background:var(--ac)"></i>Медіана</span><span><i style="background:var(--gr)"></i>75% / 95%</span><span><i style="background:var(--rd)"></i>25% / 5%</span></div><p class="sm mu">Крива — чистий результат інвестора в $ по місяцях: частка ${D.dsh1}% з перших ${D.dn} виплат, далі ${D.dsh2}%, договір ${D.dcon} міс. від проходження, мінус власні витрати на челенджі. Рахунок ${$$m(D.dsize)}, ${sim.N} симуляцій на моїх реальних угодах. Оцінка, не гарантія.</p>`;
 lineChart('dealsim',[{name:'Медіана',v:sim.bands.p50,c:'var(--ac)',w:2.5},{name:'95%',v:sim.bands.p95,c:'var(--gr)',w:1.2,dash:1},{name:'75%',v:sim.bands.p75,c:'var(--gr)',w:1.6},{name:'25%',v:sim.bands.p25,c:'var(--rd)',w:1.6},{name:'5%',v:sim.bands.p5,c:'var(--rd)',w:1.2,dash:1}],lab,v=>$$m(v))}
document.addEventListener('change',e=>{const k=e.target.dataset&&e.target.dataset.deal;if(!k)return;let v=e.target.value;v=/^-?\d/.test(v)?+v:v;const d={...dealGet(),[k]:v};if(k=='dsize'){d.dfee={25000:250,50000:345,100000:540,200000:1080}[v]||d.dfee}UI.deal=d;saveUI();render()});

/* ---------- рендер ---------- */
function render(){ROS.forEach(r=>r.disconnect());ROS=[];try{compute()}catch(err){console.error(err)}UI.tab=(location.hash.slice(1)||'overview');if(!V[UI.tab])UI.tab='overview';
 $('#tabs').innerHTML=TABS.map(([k,l])=>`<a href="#${k}" class="${k==UI.tab?'on':''}">${l}</a>`).join('')+(document.querySelector('script[src="web/shim.js"]')?'<a href="replay">Тренажер ↗</a>':'');
 $('#per').innerHTML=PERS.map(([v,l])=>`<button class="${UI.per==v?'on':''}" data-a="per" data-v="${v}">${l}</button>`).join('');
 $('#per').classList.toggle('hidden',['calendar','reviews','accounts','notes','library','plans','investor'].includes(UI.tab));
 const as=$('#acc'),av=UI.acc;as.innerHTML='<option value="">Усі акаунти</option>'+D.accounts.map(a=>`<option${a.n==av?' selected':''}>${E(a.n)}</option>`).join('');$('#grp').value=UI.g;
 const ae=document.activeElement,keep=ae&&ae.id&&['jq','nq'].includes(ae.id)?[ae.id,ae.selectionStart]:null;
 const y=scrollY;try{$('#main').innerHTML=V[UI.tab]()}catch(err){console.error(err);$('#main').innerHTML='<div class="c empty">Помилка на вкладці: '+E(err&&err.message||err)+'</div>'}scrollTo(0,y);
 if(keep){const e=$('#'+keep[0]);if(e){e.focus();e.setSelectionRange(keep[1],keep[1])}}
 $$('.rv[contenteditable]').forEach(bindRich);
 const sy=$('#sync');sy.className='sync'+(RO?' off':'');sy.textContent=RO?'Лише перегляд':'Синхронізовано · '+(lastSync?lastSync.toLocaleTimeString('uk-UA',{hour:'2-digit',minute:'2-digit'}):'')}
let rq=0;const schedule=()=>{if(rq)return;rq=requestAnimationFrame(()=>{rq=0;if(!$('#md').hidden&&$('#mdc [contenteditable]:focus'))return;const ae=document.activeElement;if(ae&&ae.classList&&ae.classList.contains('rv'))return;render()})};

/* ---------- збереження ---------- */
async function put(col,rows){if(!DB||RO){toast('Зберігати тут не можна (лише перегляд)');return false}const d={...META[col],rows};if(col=='journal')d.updated=today();
 try{await DB.doc(col+'/main').set(d);D[col]=rows;META[col]=d;schedule();return true}catch(e){toast('Не вдалося зберегти: '+(e.code||e.message));return false}}
function toast(t){const m=$('#mdmsg');if(m&&!$('#md').hidden){m.textContent=t;return}const s=$('#sync');s.textContent=t}
const clean=r=>{const o={...r};delete o._v;delete o._P;return o};
async function upsert(col,x){const a=D[col].map(clean);if(x.id!=null&&a.some(y=>y.id==x.id))a[a.findIndex(y=>y.id==x.id)]=x;else{x.id=Math.max(0,...a.map(y=>+y.id||0))+1;a.push(x)}return put(col,a)}

/* ---------- форми ---------- */
function fld([k,l,t,o],v){const id='f_'+k;v=v??'';const op=typeof o=='function'?o():o||[];
 if(t=='sel')return`<label class="fl"><span>${l}</span><select id="${id}"><option value="">—</option>${op.map(x=>{const[val,lab]=Array.isArray(x)?x:[x,x];return`<option value="${E(val)}"${String(val)==String(v)?' selected':''}>${E(lab)}</option>`}).join('')}</select></label>`;
 if(t=='rich')return`<label class="fl wide"><span>${l}</span><div class="rt" id="${id}" contenteditable="true" data-ph="Текст… можна вставити скрін (Ctrl+V)">${RT(v)}</div></label>`;
 const dl=t=='dl'?`<datalist id="${id}_dl">${op.map(x=>`<option value="${E(x)}">`).join('')}</datalist>`:'';
 return`<label class="fl"><span>${l}</span><input id="${id}" ${t=='dl'?`list="${id}_dl"`:''} type="${t=='num'?'number':t=='date'?'date':t=='time'?'time':'text'}"${t=='num'?' step="any" inputmode="decimal"':''} value="${E(v)}">${dl}</label>`}
function ser(el){let o='';el.childNodes.forEach(n=>{if(n.nodeType==3)o+=E(n.textContent);else if(n.nodeName=='IMG'){const s=n.getAttribute('src')||'';if(/^\/_blob\/[0-9a-f]{32}(\.[a-z]{3,4})?$/.test(s))o+=`<img src='${s}'>`}else if(n.nodeName=='BR')o+='<br>';else o+=ser(n)+(/^(DIV|P)$/.test(n.nodeName)?'<br>':'')});return o}
function bindRich(d){if(d._b)return;d._b=1;d.addEventListener('paste',async e=>{const fs=[...e.clipboardData.files].filter(x=>x.type.startsWith('image/'));e.preventDefault();if(!fs.length){document.execCommand('insertText',false,e.clipboardData.getData('text/plain'));return}if(!AS){toast('Скріни тут не завантажуються');return}for(const x of fs){try{const r=await AS.upload(x);document.execCommand('insertHTML',false,`<img src='/_blob/${r.id}'><br>`)}catch(err){toast('Скрін не завантажився')}}});
 if(d.classList.contains('rv'))d.addEventListener('blur',()=>saveReview(d))}
function readF(Fs){const x={};Fs.forEach(([k,,t])=>{const e=$('#f_'+k);if(!e)return;let v=t=='rich'?ser(e).replace(/(<br>)+$/,''):e.value.trim();if(v==='')return;x[k]=t=='num'?+v:v});if(x.pl)x.pl=+x.pl;return x}
let PS={sh:[]};
function openForm(col,x,pre){const S=F[col],ed=!!x;x=x||{...(col=='journal'?{d:today(),k:1,a:UI.acc||undefined}:col=='plans'?{d:today(),st:'Planned'}:col=='accounts'?{d:today(),pt:10,dl:5,ml:10,ms:'Active',dt:'Static'}:col=='notes'?{d:today()}:{}),...(pre||{})};
 PS={col,id:ed?x.id:null,g:x.g,sh:(x.sh||[]).slice()};let h=`<h3>${ed?S.t+' #'+x.id:'Нов'+(col=='plans'||col=='journal'?'ий ':col=='notes'?'а ':'ий ')+S.t.toLowerCase()}</h3><div class="form">${S.F.map(s=>fld(s,x[s[0]])).join('')}</div>`;
 if(col=='plans')h+=`<h3 style="margin-top:18px;font-size:16px">Чекліст перед угодою</h3>${CK.map((t,i)=>`<label class="ck"><input type="checkbox" data-ck="${i}"${x.ck&&x.ck[i]?' checked':''}> ${E(t)}</label>`).join('')}<h3 style="margin-top:14px;font-size:16px">Скріни (до 4)</h3><div class="shots" id="shl"></div><label class="btn g s" style="display:inline-block;margin-top:8px">Додати скрін<input type="file" id="shf" accept="image/*" multiple hidden></label>`;
 h+=`<div class="acts"><button class="btn" data-a="save">Зберегти</button><button class="btn g" data-a="close">Скасувати</button>${ed?`<span style="flex:1"></span>${col=='plans'?`<button class="btn g" data-a="p2t" data-id="${x.id}">→ Угода за планом</button>`:''}<button class="btn g" data-a="del" data-c="${col}" data-id="${x.id}" style="color:var(--rd)">Видалити</button>`:''}<span class="msg" id="mdmsg"></span></div>`;
 modal(h);$$('#mdc .rt').forEach(bindRich);if(col=='plans'){drawSh();$('#shf').onchange=async e=>{if(!AS){toast('Завантаження скрінів тут недоступне');return}for(const fl of[...e.target.files]){if(PS.sh.length>=4)break;try{PS.sh.push((await AS.upload(fl)).id)}catch(er){toast('Скрін не завантажився')}}drawSh()};const rr=$('#f_rr');rr.oninput=()=>{const c=CFG.rrAt!=null&&$('[data-ck="'+CFG.rrAt+'"]');if(c&&rr.value!=='')c.checked=+rr.value>=(CFG.rrMin||1)}}}
const drawSh=()=>{$('#shl').innerHTML=PS.sh.map((id,i)=>`<span style="position:relative"><img src="/_blob/${E(id)}" alt=""><button class="btn g s" data-a="rmsh" data-i="${i}" style="position:absolute;top:4px;right:4px;min-height:26px;padding:2px 7px">×</button></span>`).join('')||'<span class="mu sm">Скрінів немає. Можна також вставити Ctrl+V у текстове поле.</span>'};
async function saveForm(){const col=PS.col,S=F[col],x=readF(S.F);if(PS.id!=null)x.id=PS.id;
 if(col=='journal'){if((x.s=='B'||x.s=='O')&&x.r==null)x.r=0;if(x.s=='L'&&x.r==null)x.r=-1;if(!x.d||!x.p||!x.x||!x.s||x.r==null)return toast('Заповни: дата, пара, напрям, результат');if((x.s=='L'&&x.r>0)||(x.s=='W'&&x.r<0))return toast('Результат не збігається зі знаком R');x.k=x.k||1;if(PS.g)x.g=PS.g;else if(PS.id==null&&UI.g=='Тест')x.g='Тест'}
 else if(col=='plans'){if(!x.d||!x.p)return toast('Заповни дату і пару');x.sh=PS.sh;x.ck=$$('[data-ck]').map(i=>+i.checked);if(PS.g)x.g=PS.g;else if(PS.id==null&&UI.g=='Тест')x.g='Тест'}
 else if(!x.n)return toast('Заповни назву');
 if(col=='accounts'&&PS.id!=null){const old=D.accounts.find(a=>a.id==PS.id);if(old&&old.n!=x.n){const j=D.journal.map(clean).map(t=>t.a==old.n?{...t,a:x.n}:t);await put('journal',j);if(UI.acc==old.n)UI.acc=x.n}}
 if(await upsert(col,x))closeM()}
function viewTrade(x){const p=D.plans.find(y=>y.id==x.pl);const rows=[['Дата',x.d+(x.tm?' '+x.tm:'')],['Пара',x.p],['Напрям',x.x=='L'?'Лонг':'Шорт'],['Результат',RES[x.s]],['R',x.s=='O'?'—':f(+x.r,2)],['Ризик',(x.k||1)+'%'],['Результат, %',x.s=='O'?'—':f(x._P,2)+'%'],['Сесія',x.se],['Нарратив ТФ',x.n],['Фаза',x.f],['Тип',x.t],['Акаунт',x.a],['Профіт, $',x.u],['Помилка',x.mi],['Порушив правила',x.v]].filter(r=>r[1]!=null&&r[1]!=='');
 modal(`<h3>${E(x.p)} · ${x.x=='L'?'Лонг':'Шорт'} · ${x.s=='O'?'<span class="tag o">відкрита</span>':`<span class="${cls(x.r)}">${f(+x.r,2)} R</span>`} <span class="mu" style="font-size:14px">#${x.id}</span></h3>
 <div class="kv">${rows.map(([l,v])=>`<div><b style="font-size:16px">${E(v)}</b>${l}</div>`).join('')}</div>
 ${x._v&&x._v.length?`<div style="margin-top:12px">${x._v.map(i=>`<span class="tag n">${E(RULES[i])}</span>`).join(' ')}</div>`:'<div style="margin-top:12px"><span class="tag p">✓ За системою</span></div>'}
 ${x.m?`<h3 style="font-size:16px;margin-top:16px">Нотатки</h3><div class="txt">${RT(x.m)}</div>`:''}
 ${p?`<h3 style="font-size:16px;margin-top:16px">План #${p.id} · ${E(p.d)} · ${E(p.st||'')}</h3><div class="sub mu sm">${['A','B','sl','tp','et'].filter(k=>p[k]).map(k=>`<b>${k}:</b> ${E(p[k])}`).join(' · ')}</div>${(p.sh||[]).length?`<div class="shots">${p.sh.map(id=>`<img src="/_blob/${E(id)}" alt="" data-a="zoom">`).join('')}</div>`:''}`:''}
 <div class="acts"><button class="btn" data-a="edit" data-c="journal" data-id="${x.id}">Змінити</button>${x.s=='O'?`<button class="btn g" data-a="close1" data-id="${x.id}" data-v="W">Закрити: Win</button><button class="btn g" data-a="close1" data-id="${x.id}" data-v="L">Lose</button><button class="btn g" data-a="close1" data-id="${x.id}" data-v="B">BE</button>`:''}${p?`<button class="btn g" data-a="edit" data-c="plans" data-id="${p.id}">План</button>`:''}<span class="msg" id="mdmsg"></span></div>`)}
function modal(h){$('#mdc').innerHTML=h;$('#md').hidden=false;document.body.style.overflow='hidden';const i=$('#mdc input,#mdc select');if(i&&matchMedia('(min-width:700px)').matches)i.focus()}
function closeM(){$('#md').hidden=true;document.body.style.overflow='';schedule()}
async function saveReview(d){const id=d.dataset.id,v=ser(d).replace(/(<br>)+$/,''),a=D.perf.map(clean),i=a.findIndex(y=>y.id==id);if(i<0?!v:a[i].t==v)return;i<0?a.push({id,t:v}):a[i]={...a[i],t:v};await put('perf',a)}

/* ---------- події ---------- */
document.addEventListener('click',async e=>{const b=e.target.closest('[data-a]');if(!b)return;const A=b.dataset.a,c=b.dataset.c,id=b.dataset.id;
 if(A=='close'){closeM();return}if(e.target==$('#md')){closeM();return}
 if(b.tagName=='A')e.preventDefault();
 if(A=='per'){UI.per=+b.dataset.v;saveUI();render()}
 else if(A=='new')openForm(c);
 else if(A=='edit'){const x=D[c].find(y=>y.id==id);if(x)openForm(c,clean(x))}
 else if(A=='view'){const x=BASE.a.find(y=>y.id==id)||D.journal.find(y=>y.id==id);if(x)viewTrade(x)}
 else if(A=='save')saveForm();
 else if(A=='del'){if(b.textContent!='Точно видалити?'){b.textContent='Точно видалити?';return}if(await put(c,D[c].map(clean).filter(y=>y.id!=id)))closeM()}
 else if(A=='p2t'){const p=D.plans.find(y=>y.id==id);if(p)openForm('journal',null,{pl:p.id,p:p.p,d:today()})}
 else if(A=='close1'){const x=clean(D.journal.find(y=>y.id==id)),v=b.dataset.v;x.s=v;openForm('journal',x);if(v=='B')$('#f_r').value=0;else{$('#f_r').value='';$('#f_r').focus()}}
 else if(A=='rmsh'){PS.sh.splice(+b.dataset.i,1);drawSh()}
 else if(A=='zoom')modal(`<img src="${E(b.getAttribute('src'))}" alt="" style="width:100%;border-radius:10px">`);
 else if(A=='jf'){UI.jf=b.dataset.v;UI.jn=20;render()}
 else if(A=='more'){UI.jn+=50;render()}
 else if(A=='morep'){const i=PERS.findIndex(x=>x[0]==UI.per);UI.per=UI.per==0?0:(PERS[i+1]||[0])[0];render()}
 else if(A=='morerv'){UI.rvn+=8;render()}
 else if(A=='morepl'){UI.pn+=20;render()}
 else if(A=='cal'){const v=+b.dataset.v;let[y,m]=UI.cm;if(!v){const n=new Date();y=n.getFullYear();m=n.getMonth()}else if(UI.cmode=='y')y+=v;else{m+=v;if(m<0){m=11;y--}if(m>11){m=0;y++}}UI.cm=[y,m];render()}
 else if(A=='cmode'){UI.cmode=b.dataset.v;render()}
 else if(A=='gomonth'){UI.cm=[UI.cm[0],+b.dataset.v];UI.cmode='m';render()}
 else if(A=='day'){const d=b.dataset.d,T=BASE.a.filter(x=>x.d==d),P=closed(T).reduce((s,x)=>s+x._P,0);modal(`<h3>${d} <span class="${cls(P)}">${f(P)}%</span></h3>${tradeTable(T)}`)}
 else if(A=='rv'){UI.rv=b.dataset.v;saveUI();render()}
 else if(A=='rvfin'){const a=D.perf.map(clean),i=a.findIndex(y=>y.id==id),C=closed(BASE.a).filter(x=>rvKey(UI.rv,x.d)==b.dataset.k);const cur=i<0?{id,t:''}:a[i];if(cur.fin){delete cur.fin;delete cur.snap}else{cur.fin=1;cur.snap=snapOf(C)}i<0?a.push(cur):a[i]=cur;put('perf',a)}
 else if(A=='acc'){UI.acc=b.dataset.v;saveUI();location.hash='overview';render()}
 else if(A=='ph'){UI.ph=b.dataset.v;render()}
});
document.addEventListener('keydown',e=>{if(e.key=='Escape'&&!$('#md').hidden)closeM()});
document.addEventListener('input',e=>{if(e.target.id=='jq'){UI.jq=e.target.value;UI.jn=20;render()}if(e.target.id=='nq'){UI.nq=e.target.value;render()}});
$('#acc').onchange=e=>{UI.acc=e.target.value;saveUI();render()};$('#grp').onchange=e=>{UI.g=e.target.value;saveUI();render()};
addEventListener('hashchange',render);

/* ---------- старт ---------- */
(async()=>{const t=setTimeout(()=>{$('#main').innerHTML='<div class="c empty">Немає зв’язку з базою. Спробуй оновити сторінку.</div>'},10000);
 try{const db=await(window.claude&&claude.use?claude.use('db'):null);if(!db){clearTimeout(t);$('#main').innerHTML='<div class="c empty">База недоступна в цьому перегляді.</div>';return}
  DB=db;RO=false;Promise.resolve(claude.use('assets')).then(a=>{AS=a;if(!a&&document.querySelector('script[src="web/shim.js"]')){RO=true;schedule()}}).catch(()=>{});
  COLS.forEach(c=>db.doc(c+'/main').onSnapshot(s=>{clearTimeout(t);let d={};try{d=s.exists?JSON.parse(JSON.stringify(s.data()||{})):{}}catch(er){d={}}D[c]=Array.isArray(d.rows)?d.rows:[];META[c]=d;lastSync=new Date();loaded++;schedule()},e=>{clearTimeout(t);$('#sync').textContent='Помилка бази: '+(e.code||'')}))}
 catch(e){clearTimeout(t);$('#main').innerHTML='<div class="c empty">Помилка: '+E(e.message)+'</div>'}})();
}
