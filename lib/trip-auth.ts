import{env}from'cloudflare:workers';
export const SESSION_COOKIE='itinera_session';
export const SESSION_LIFETIME=30*86400;
export async function digest(value:string){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))).map(v=>v.toString(16).padStart(2,'0')).join('');}
export function requestSession(request:Request){const m=(request.headers.get('cookie')||'').match(/(?:^|;\s*)itinera_session=([a-f0-9]{64})(?:;|$)/);return m?.[1]||'';}
export async function validSession(token:string){if(!env.DB||!/^[a-f0-9]{64}$/.test(token))return false;const row=await env.DB.prepare('SELECT expires_at FROM trip_sessions WHERE token_hash=? AND expires_at>?').bind(await digest(token),Date.now()).first();return!!row;}
export async function authenticated(request:Request){return validSession(requestSession(request));}
export function denied(){return Response.json({error:'Entre com o PIN para acessar a viagem.'},{status:401,headers:{'Cache-Control':'no-store'}});}
export function configuredPin(){return(env as unknown as{TRIP_ACCESS_PIN?:string}).TRIP_ACCESS_PIN||'';}
export function cookie(value:string,request:Request,maxAge=SESSION_LIFETIME){return`${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${new URL(request.url).protocol==='https:'?'; Secure':''}`;}
