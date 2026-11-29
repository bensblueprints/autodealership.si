export function createPublicCopyHandler({tenant,allowedHosts,files}) {
  return async request=>{
    const url=new URL(request.url);
    const reply=(status,body)=>new Response(body,{status,headers:{'Cache-Control':'no-store','Content-Type':'text/plain','X-Transfer-Tenant':tenant}});
    if(url.protocol!=='https:' || !allowedHosts.includes(url.host))return reply(421,'Unrecognized tenant host');
    if(!['GET','HEAD'].includes(request.method))return reply(503,'Public capture only: backend operations disabled');
    if(url.pathname.startsWith('/api/') || url.pathname.startsWith('/dealer') || url.pathname.startsWith('/billing') || url.pathname.startsWith('/onboarding'))return reply(503,'Public capture only: backend operations disabled');
    const path=url.pathname==='/'?'/index.html':url.pathname;
    if(!Object.hasOwn(files,path))return reply(404,'Not present in reviewed public capture');
    const f=files[path];
    return new Response(request.method==='HEAD'?null:Buffer.from(f.body,'base64'),{headers:{'Content-Type':f.type,'Cache-Control':'no-store','X-Transfer-Tenant':tenant,'X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; script-src 'none'; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'"}});
  };
}
