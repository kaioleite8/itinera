export const BROWSER_SECURITY_HEADERS={
 'X-Content-Type-Options':'nosniff',
 'X-Frame-Options':'DENY',
 'Referrer-Policy':'no-referrer',
 'Permissions-Policy':'camera=(), microphone=(), geolocation=(self), payment=(), usb=()',
 'Content-Security-Policy':"object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
 'X-Robots-Tag':'noindex, nofollow, noarchive',
} as const;

// Keep responses streaming, including large installers. Never read or buffer a
// response body to add headers, and preserve cookies/content length/status.
export function secureResponse(response:Response,request:Request):Response{
 const result=new Response(response.body,response);
 for(const[name,value]of Object.entries(BROWSER_SECURITY_HEADERS))result.headers.set(name,value);
 const url=new URL(request.url);
 if(url.protocol==='https:')result.headers.set('Strict-Transport-Security','max-age=31536000');
 if(url.pathname==='/'||url.pathname.startsWith('/api/')){
  result.headers.set('Cache-Control','private, no-store, max-age=0');
  result.headers.set('Pragma','no-cache');
 }
 return result;
}
