import{env}from'cloudflare:workers';
import{authenticated,configuredPin,cookie,digest,requestSession,SESSION_LIFETIME}from'../../../lib/trip-auth';
import{sameOriginMutation,readBoundedText}from'../../../lib/request-security';
import{reserveLoginAttempt,LOGIN_WINDOW}from'../../../lib/login-throttle';
export const dynamic='force-dynamic';
const reply=(body:unknown,status=200,headers:Record<string,string>={})=>Response.json(body,{status,headers:{'Cache-Control':'no-store',...headers}});
const WINDOW=LOGIN_WINDOW;
export async function GET(request:Request){try{return reply({authenticated:await authenticated(request)});}catch{return reply({authenticated:false});}}
export async function POST(request:Request){
 try{
  const db=env.DB;if(!db)return reply({error:'Entrada temporariamente indisponível.'},503);
  if(!sameOriginMutation(request))return reply({error:'Origem inválida.'},403);
  const body=await readBoundedText(request,1024);if(body===null)return reply({error:'Pedido inválido.'},400);let payload:any;try{payload=JSON.parse(body);}catch{return reply({error:'Informe o PIN de quatro dígitos.'},400);}
  const pin=typeof payload?.pin==='string'?payload.pin:'';if(!/^\d{4}$/.test(pin))return reply({error:'Informe o PIN de quatro dígitos.'},400);
  const expected=configuredPin();if(!expected)return reply({error:'A entrada está sendo configurada. Tente novamente em instantes.'},503);
  const now=Date.now(),key=await digest(request.headers.get('cf-connecting-ip')||'local-preview');
  const attempt=await reserveLoginAttempt(db,key,now);
  if(!attempt.allowed){const retry=attempt.retryAfter;return reply({error:'Muitas tentativas. Aguarde um pouco para tentar novamente.',retryAfter:retry},429,{'Retry-After':String(retry)});}
  const a=await digest(pin),b=await digest(expected);let mismatch=0;for(let i=0;i<a.length;i++)mismatch|=a.charCodeAt(i)^b.charCodeAt(i);
  if(mismatch!==0)return reply({error:'PIN incorreto. Tente novamente.'},401);
  const token=Array.from(crypto.getRandomValues(new Uint8Array(32))).map(v=>v.toString(16).padStart(2,'0')).join('');
  await db.batch([db.prepare('INSERT INTO trip_sessions(token_hash,expires_at,created_at) VALUES(?,?,?)').bind(await digest(token),now+SESSION_LIFETIME*1000,now),db.prepare('DELETE FROM trip_sessions WHERE expires_at<?').bind(now),db.prepare('DELETE FROM trip_login_attempts WHERE key=? OR window_start<?').bind(key,now-WINDOW)]);
  return reply({ok:true},200,{'Set-Cookie':cookie(token,request)});
 }catch{return reply({error:'Não foi possível entrar agora. Tente novamente.'},503);}
}
export async function DELETE(request:Request){try{const db=env.DB;if(!db)return reply({error:'Entrada temporariamente indisponível.'},503);if(!sameOriginMutation(request))return reply({error:'Origem inválida.'},403);const token=requestSession(request);if(token)await db.prepare('DELETE FROM trip_sessions WHERE token_hash=?').bind(await digest(token)).run();return reply({ok:true},200,{'Set-Cookie':cookie('',request,0)});}catch{return reply({error:'Não foi possível sair. Tente novamente.'},503);}}
