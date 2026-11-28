// Browsers cannot forge Fetch Metadata. Origin remains the primary check;
// metadata and Referer cover requests whose Origin was omitted.
export function sameOriginMutation(request:Request):boolean {
 const target=new URL(request.url).origin,origin=request.headers.get('origin');
 if(origin&&origin!==target)return false;
 const site=request.headers.get('sec-fetch-site');
 if(site==='cross-site'||site==='same-site')return false;
 if(!origin){
  const referer=request.headers.get('referer');
  if(referer){try{if(new URL(referer).origin!==target)return false;}catch{return false;}}
 }
 return true;
}

/** Small authentication payloads must also be bounded without Content-Length. */
export async function readBoundedText(request:Request,limit:number):Promise<string|null>{
 const length=Number(request.headers.get('content-length'));
 if(Number.isFinite(length)&&length>limit)return null;
 const reader=request.body?.getReader();
 if(!reader)return '';
 let bytes=0,text='';const decoder=new TextDecoder();
 try{
  while(true){
   const next=await reader.read();if(next.done)break;
   bytes+=next.value.byteLength;
   if(bytes>limit){await reader.cancel();return null;}
   text+=decoder.decode(next.value,{stream:true});
  }
  return text+decoder.decode();
 }finally{reader.releaseLock();}
}
