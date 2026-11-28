export const LOGIN_WINDOW=15*60*1000;
// A single SQL statement reserves an attempt before PIN verification. Parallel
// requests cannot all observe the same unused slot and bypass the five-attempt cap.
export const RESERVE_LOGIN_ATTEMPT=`INSERT INTO trip_login_attempts(key,failures,window_start) VALUES(?,1,?)
 ON CONFLICT(key) DO UPDATE SET
 failures=CASE WHEN window_start<=? THEN 1 ELSE failures+1 END,
 window_start=CASE WHEN window_start<=? THEN excluded.window_start ELSE window_start END
 WHERE window_start<=? OR failures<5
 RETURNING failures,window_start`;
export async function reserveLoginAttempt(db:D1Database,key:string,now:number){
 const cutoff=now-LOGIN_WINDOW;
 const reserved=await db.prepare(RESERVE_LOGIN_ATTEMPT).bind(key,now,cutoff,cutoff,cutoff).first<{failures:number;window_start:number}>();
 if(reserved)return {allowed:true as const};
 const blocked=await db.prepare('SELECT window_start FROM trip_login_attempts WHERE key=?').bind(key).first<{window_start:number}>();
 return {allowed:false as const,retryAfter:Math.max(1,Math.ceil(((blocked?.window_start??now)+LOGIN_WINDOW-now)/1000))};
}
