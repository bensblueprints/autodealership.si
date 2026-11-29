import worker from '../../showroom/dist/server/index.js';

// No source DB credentials or provider credentials are configured on this target.
// This intentionally cannot exercise tenant/customer or outbound workflows yet.
export default async function handler(request) {
  const url = new URL(request.url);
  if (url.pathname === '/transfer-status') {
    return Response.json({mode:'guarded-transfer',database:'not-connected',tenants:'disabled',outbound:'disabled',jobs:'disabled'}, {headers:{'Cache-Control':'no-store'}});
  }
  if (!['GET','HEAD'].includes(request.method) || !url.pathname.startsWith('/demo/')) {
    return Response.json({error:'Transfer target: backend and tenant operations are disabled pending isolated database restoration.'}, {status:503,headers:{'Cache-Control':'no-store'}});
  }
  url.pathname = url.pathname.slice('/demo'.length);
  // Allow only packaged assets. Never invoke APIs or upstream sticker/provider fetches.
  if (url.pathname.startsWith('/api/') || url.pathname.includes('..')) return new Response('Disabled on transfer target', {status:503});
  const response = await worker.fetch(new Request(url, {method:request.method}), {});
  const headers = new Headers(response.headers);
  headers.set('Content-Security-Policy', "default-src 'self' data: blob:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; form-action 'none'; frame-src 'none'");
  headers.set('X-Robots-Tag','noindex, nofollow');
  return new Response(response.body,{status:response.status,headers});
}

export const config = {path:['/transfer-status','/demo/*','/api/*','/billing/*','/onboarding/*','/clients/*','/admin','/admin/']};
