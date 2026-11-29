import test from 'node:test';
import assert from 'node:assert/strict';
import {createPublicCopyHandler} from './public-copy-handler.mjs';
for(const tenant of ['demo','boyce-auto','mikes-used-cars','southern-ohio-auto-sales']) {
 test(tenant+' fixed identity, unknown/cross-tenant host denied and backend blocked',async()=>{
  const host=tenant+'.netlify.app',handler=createPublicCopyHandler({tenant,allowedHosts:[host],files:{'/index.html':{type:'text/html',body:Buffer.from(tenant).toString('base64')}}});
  let r=await handler(new Request('https://'+host+'/'));assert.equal(r.status,200);assert.equal(await r.text(),tenant);
  r=await handler(new Request('https://unknown.netlify.app/',{headers:{'X-Forwarded-Host':host}}));assert.equal(r.status,421);
  for(const path of ['/api/inventory','/dealer-login'])assert.equal((await handler(new Request('https://'+host+path))).status,503);
  assert.equal((await handler(new Request('https://'+host+'/missing.css'))).status,404);
  assert.equal((await handler(new Request('https://'+host+'/',{method:'POST'}))).status,503);
 });
}
