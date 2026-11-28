import{cookies}from'next/headers';
import TripBootstrap from'./trip-bootstrap';
import LoginScreen from'./login-screen';
import{validSession,SESSION_COOKIE}from'../lib/trip-auth';
export const dynamic='force-dynamic';
export default async function Home(){
 const jar=await cookies();const allowed=await validSession(jar.get(SESSION_COOKIE)?.value||'');
 return allowed?<TripBootstrap/>:<LoginScreen/>;
}
