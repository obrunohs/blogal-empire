'use strict';
const catalog=require('./countries.json');
const U={soldiers:[.1,10,.0005],tanks:[2,150,.015],helicopters:[5,350,.035],planes:[10,800,.07],ships:[20,1500,.12]};
const J={workers:[.02,.004,.001],engineers:[.08,.012,.004],doctors:[.1,.009,.003],scientists:[.12,.016,.005],farmers:[.015,.003,.0007]};
const G=[[5,.05],[15,.1],[35,.2],[75,.35],[150,.5]];
const DAY=15000, SALE=7, PEACE=30, COST=500, MAX=10000000;
const has=(o,k)=>typeof k==='string'&&Object.hasOwn(o,k);
const day=(w,t)=>1+Math.floor(Math.max(0,t-w.epoch)/DAY);
const zero=o=>Object.fromEntries(Object.keys(o).map(k=>[k,0]));
function initial(id){let p=catalog[id].price,r={units:zero(U),workers:zero(J),generals:[0,0,0,0,0],owner:null,saleUntil:0};if(p){let u=r.units;u.soldiers=Math.max(15,Math.round(Math.sqrt(p)*5));u.tanks=Math.floor(p/210);u.helicopters=Math.floor(p/600);u.planes=Math.floor(p/1500);u.ships=Math.floor(p/2500);if(p>200)r.generals[Math.min(4,Math.floor(Math.log10(p))-2)]=1;r.workers.workers=Math.min(1000,Math.round(p/10));}return r}
function fresh(t){return {schema:1,epoch:t,settledAt:t,rev:0,players:{},countries:Object.fromEntries(Object.keys(catalog).map(id=>[id,initial(id)])),offers:[],pacts:{},news:[],lastBattle:null}}
const key=(a,b)=>[a,b].sort().join('|');
const sum=o=>Object.values(o).reduce((a,b)=>a+b,0);
const best=r=>r.generals.findLastIndex(v=>v>0)+1;
function strength(u,g){return Math.round(Object.keys(U).reduce((s,k)=>s+u[k]*U[k][1],0)*(1+(g?G[g-1][1]:0)))}
function net(id,r){let v=catalog[id].price*.065;for(let k in J)v+=r.workers[k]*(J[k][1]-J[k][2]);for(let k in U)v-=r.units[k]*U[k][2];v-=r.generals.reduce((s,n,i)=>s+n*(i+1)*.01,0);return v}
function settle(w,t){let dt=Math.max(0,t-w.settledAt)/60000;let income={};for(let [id,r] of Object.entries(w.countries))if(r.owner&&has(w.players,r.owner))income[r.owner]=(income[r.owner]||0)+net(id,r);for(let [uid,p] of Object.entries(w.players))p.cash=Math.max(0,Math.min(1e12,p.cash+(income[uid]||0)*dt));w.settledAt=Math.max(w.settledAt,t)}
function fail(m){throw new Error(m)}
function country(w,id){if(!has(catalog,id)||!catalog[id].price)fail('Território inválido ou protegido.');return w.countries[id]}
function owned(w,id,uid){let r=country(w,id);if(r.owner!==uid)fail('Você não controla este país.');return r}
function quantities(a,keys,limit=100000){if(!a||typeof a!=='object'||Array.isArray(a)||Object.keys(a).length!==keys.length||keys.some(k=>!Number.isSafeInteger(a[k])||a[k]<0||a[k]>limit))fail('Quantidades inválidas.');return a}
function combatUnits(a,r){let q=quantities(a,Object.keys(U),MAX);if(Object.keys(U).some(k=>q[k]>r.units[k]))fail('Tropas indisponíveis.');return q}
function general(g,r){if(!Number.isInteger(g)||g<0||g>5||(g&&!r.generals[g-1]))fail('General indisponível.');return g}
function spend(p,v){if(!Number.isFinite(v)||v<0||p.cash+1e-8<v)fail('Saldo insuficiente.');p.cash=Math.max(0,p.cash-v)}
function news(w,t,text){w.news.unshift({day:day(w,t),text});w.news=w.news.slice(0,70)}
function refund(w,o){if(has(w.players,o.sender))w.players[o.sender].cash+=COST}
function clean(w,d){w.offers=w.offers.filter(o=>{if(o.expires>d)return true;refund(w,o);return false});for(let k of Object.keys(w.pacts))if(w.pacts[k]<=d)delete w.pacts[k]}
function changeOwner(w,id,uid){let r=w.countries[id];r.owner=uid;r.saleUntil=0;for(let k of Object.keys(w.pacts))if(k.split('|').includes(id))delete w.pacts[k];w.offers=w.offers.filter(o=>{if(o.from!==id&&o.to!==id)return true;refund(w,o);return false})}
const label=id=>catalog[id].name;
function execute(w,uid,nick,a,t){
 if(!a||typeof a!=='object'||typeof a.type!=='string'||!/^[-\w]{8,80}$/.test(a.id||''))fail('Comando inválido.');
 let p=w.players[uid];if(p?.lastId===a.id)return {duplicate:true,result:p.lastResult};
 // Use server time only; every valid command atomically settles previous earnings.
 t=Math.max(t,w.settledAt);let d=day(w,t);settle(w,t);clean(w,d);
 if(!p){if(a.type!=='join')fail('Entre no mundo antes de jogar.');if(Object.keys(w.players).length>=150)fail('Mundo de teste lotado.');if(typeof nick!=='string'||!/^[-a-z0-9_]{3,24}$/.test(nick))fail('Complete seu perfil.');p=w.players[uid]={nickname:nick,cash:500};news(w,t,nick+' entrou no mundo.')}
 let result={message:'Ação concluída.'};
 switch(a.type){
 case 'join':result.message='Conectado ao mundo.';break;
 case 'buy':{let r=country(w,a.country);if(r.owner===uid||r.owner&&r.saleUntil<=d)fail('Território já pertence a outro jogador.');let price=catalog[a.country].price*(r.saleUntil>d?.5:1);spend(p,price);changeOwner(w,a.country,uid);news(w,t,p.nickname+' comprou '+label(a.country)+'.');result.message='Território adquirido.';break;}
 case 'shop':{let r=owned(w,a.country,uid),type=a.shop,items=type==='troops'?U:type==='workers'?J:type==='generals'?Object.fromEntries(G.map((g,i)=>['g'+i,g])):null;if(!items)fail('Loja inválida.');let q=quantities(a.q,Object.keys(items));if(!sum(q))fail('Escolha uma quantidade.');let cost=Object.keys(items).reduce((s,k)=>s+q[k]*items[k][0],0);for(let k of Object.keys(items)){let current=type==='troops'?r.units[k]:type==='workers'?r.workers[k]:r.generals[Number(k[1])];if(current+q[k]>MAX)fail('Capacidade excedida.')}spend(p,cost);for(let k of Object.keys(items)){if(type==='troops')r.units[k]+=q[k];else if(type==='workers')r.workers[k]+=q[k];else r.generals[Number(k[1])]+=q[k]}news(w,t,p.nickname+' reforçou '+label(a.country)+'.');break;}
 case 'transfer':{let r=owned(w,a.from,uid),b=owned(w,a.to,uid);if(a.from===a.to)fail('Destino inválido.');let q=combatUnits(a.q,r),g=general(a.gen,r);if(!sum(q)&&!g)fail('Selecione tropas ou general.');for(let k in U)if(b.units[k]+q[k]>MAX)fail('Capacidade excedida.');if(g&&b.generals[g-1]>=MAX)fail('Capacidade excedida.');for(let k in U){r.units[k]-=q[k];b.units[k]+=q[k]}if(g){r.generals[g-1]--;b.generals[g-1]++}news(w,t,'Transferência: '+label(a.from)+' → '+label(a.to)+'.');break;}
 case 'attack':{let r=owned(w,a.from,uid),b=country(w,a.to);if(a.from===a.to||b.owner===uid||w.pacts[key(a.from,a.to)]>d)fail('Ataque bloqueado por propriedade ou tratado.');let q=combatUnits(a.q,r),g=general(a.gen,r);if(!sum(q))fail('Selecione tropas.');let ap=strength(q,g),bp=strength(b.units,best(b)),win=ap>bp,tie=ap===bp;let targetOwner=b.owner;
 if(win){for(let k in U){r.units[k]-=q[k];b.units[k]=Math.floor(q[k]*.85)}b.generals=[0,0,0,0,0];if(g){r.generals[g-1]--;b.generals[g-1]++}changeOwner(w,a.to,uid)}else{for(let k in U){r.units[k]-=Math.min(q[k],Math.ceil(q[k]*(tie?.25:.6)));b.units[k]=Math.floor(b.units[k]*(tie?.75:.85))}if(!tie)r.saleUntil=d+SALE}
 let event={id:uid+'~'+a.id,from:a.from,to:a.to,units:q,ap,bp,win,tie,at:t,attacker:uid,defender:targetOwner};w.lastBattle=event;news(w,t,label(a.from)+' atacou '+label(a.to)+': '+(win?'vitória e anexação':tie?'empate':'derrota; atacante em oferta −50%')+'.');result={message:'Operação concluída.',battle:event};break;}
 case 'peace':{let r=owned(w,a.from,uid),b=country(w,a.to);if(!b.owner||b.owner===uid||a.from===a.to||w.pacts[key(a.from,a.to)]>d)fail('Acordos apenas entre jogadores sem tratado ativo.');if(w.offers.length>=100||w.offers.some(o=>key(o.from,o.to)===key(a.from,a.to)))fail('Proposta já existente ou limite alcançado.');spend(p,COST);w.offers.push({id:uid+'~'+a.id,from:a.from,to:a.to,sender:uid,receiver:b.owner,expires:d+7});news(w,t,label(a.from)+' propôs paz a '+label(a.to)+'.');result.message='Proposta enviada; $500 mi reservados.';break;}
 case 'accept':case 'reject':{let i=w.offers.findIndex(o=>o.id===a.offer&&o.receiver===uid);if(i<0)fail('Proposta indisponível.');let o=w.offers[i];if(w.countries[o.from].owner!==o.sender||w.countries[o.to].owner!==uid)fail('Proposta desatualizada.');if(a.type==='accept'&&Object.keys(w.pacts).length>=300)fail('Limite de tratados ativos.');w.offers.splice(i,1);if(a.type==='accept'){p.cash+=COST;w.pacts[key(o.from,o.to)]=d+PEACE;news(w,t,label(o.from)+' e '+label(o.to)+' firmaram paz por 30 dias de jogo.');result.message='Acordo aceito. $500 mi recebidos.'}else{refund(w,o);news(w,t,label(o.to)+' recusou a proposta de '+label(o.from)+'.');result.message='Proposta recusada.'}break;}
 default:fail('Comando desconhecido.');
 }
 w.rev++;p.lastId=a.id;p.lastResult=result;return {duplicate:false,result}
}
module.exports={fresh,execute,initial,net,day,catalog,U,J,G,strength};
