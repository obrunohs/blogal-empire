'use strict';
const http=require('node:http');
const {initializeApp,applicationDefault,cert}=require('firebase-admin/app');
const {getAuth}=require('firebase-admin/auth');
const {getFirestore}=require('firebase-admin/firestore');
const {fresh,execute}=require('./engine.cjs');
const projectId='blogal-empire';
const credential=process.env.FIREBASE_SERVICE_ACCOUNT?cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)):applicationDefault();
initializeApp({credential,projectId});
const db=getFirestore(),ref=db.collection('gameWorlds').doc('global-v04');
const origins=new Set((process.env.ALLOWED_ORIGINS||'https://obrunohs.github.io').split(',').map(x=>x.trim()).filter(Boolean));
function answer(res,status,obj){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(obj))}
const rate=new Map();
function allowed(uid){let now=Date.now(),x=rate.get(uid);if(!x||now-x.start>60000){rate.set(uid,{start:now,count:1});return true}return ++x.count<=30}
setInterval(()=>{let now=Date.now();for(let [uid,x] of rate)if(now-x.start>120000)rate.delete(uid)},60000).unref();
http.createServer(async(req,res)=>{
 let origin=req.headers.origin;if(origin&&origins.has(origin))res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type');res.setHeader('Access-Control-Allow-Methods','POST, GET, OPTIONS');
 if(origin&&!origins.has(origin))return answer(res,403,{error:'Domínio não autorizado.'});
 if(req.method==='OPTIONS'){res.writeHead(204);return res.end()}
 if(req.method==='GET'&&req.url==='/health')return answer(res,200,{ok:true,version:'0.4'});
 if(req.method!=='POST'||req.url!=='/action')return answer(res,404,{error:'Rota inexistente.'});
 let user;try{let token=(req.headers.authorization||'').match(/^Bearer (.+)$/)?.[1];if(!token)throw Error();user=await getAuth().verifyIdToken(token,true);if(!user.email_verified)throw Error()}catch{return answer(res,401,{error:'Entre com uma conta de e-mail verificado.'})}
 if(!allowed(user.uid))return answer(res,429,{error:'Muitas ações. Aguarde um minuto.'});
 let raw='';try{for await(let chunk of req){raw+=chunk;if(raw.length>8192){answer(res,413,{error:'Comando grande demais.'});return}}}catch{return answer(res,400,{error:'Comando inválido.'})}
 let action;try{action=JSON.parse(raw)}catch{return answer(res,400,{error:'JSON inválido.'})}
 if(!action||typeof action!=='object'||Array.isArray(action))return answer(res,400,{error:'Comando inválido.'});
 try{
  const result=await db.runTransaction(async tx=>{
   let snap=await tx.get(ref),w=snap.exists?snap.data():fresh(Date.now()),nick='';
   if(!Object.hasOwn(w.players,user.uid)){if(action.type!=='join')throw new Error('Entre no mundo primeiro.');let p=await tx.get(db.collection('profiles').doc(user.uid));if(!p.exists)throw new Error('Complete seu perfil.');nick=p.data().nickname}
   let outcome=execute(w,user.uid,nick,action,Date.now());
   if(!outcome.duplicate){if(Buffer.byteLength(JSON.stringify(w))>700000)throw Error('Mundo atingiu limite de tamanho.');tx.set(ref,w)}
   return outcome.result
  });
  return answer(res,200,{ok:true,result});
 }catch(e){if(typeof e.code==='number'||e.code==='ABORTED'){console.error('Firestore transaction failed',e.code);return answer(res,503,{error:'Servidor ocupado ou banco indisponível. Tente novamente.'})}return answer(res,400,{error:e.message||'Ação recusada.'})}
}).listen(Number(process.env.PORT)||10000,'0.0.0.0',()=>console.log('Blogal Empire API pronta'));
