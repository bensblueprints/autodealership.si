import test from 'node:test';import assert from 'node:assert/strict';
import {tenants,createInventoryHandler} from './tenant-inventory-readonly.mjs';
const tenant='southern-ohio-auto-sales',binding=tenants[tenant];
function fixture({wrong=false,rows=[],fail=false,enabled=true}={}){
 const queries=[];let connected=0,released=0;
 const handler=createInventoryHandler({tenant,enabled,connect:async b=>{connected++;assert.equal(b,binding);return {query:async(sql)=>{queries.push(sql);if(fail)throw Error('SECRET');if(sql.includes('current_database'))return {rows:[{database:wrong?'ads_boyce_auto':b.database,role:b.role,readonly:'on'}]};return {rows};},release(){released++;}};}});
 return {handler,queries,stats:()=>({connected,released}),request:(path='/api/showroom-inventory',opts={})=>handler(new Request('https://'+binding.host+path,opts))};
}
test('public allowlist strips internal,nested,URL,private fields with real tenant query',async()=>{const f=fixture({rows:[{body:{vin:'SYNTHETIC',make:'Fixture',price:1200,email:'private',password:'secret',photos:['private'],vinReviewDecision:'internal',features:{secret:true}}}]}),r=await f.request();assert.equal(r.status,200);assert.deepEqual(await r.json(),[{vin:'SYNTHETIC',make:'Fixture',price:1200}]);assert.match(f.queries.find(q=>q.includes('c.body')),/NOT EXISTS.*public.inventory_status/s);assert.ok(f.queries.some(q=>q.endsWith('READ ONLY')));assert.equal(f.stats().released,1);});
test('empty catalog returns actual stable empty array',async()=>{const f=fixture();assert.deepEqual(await(await f.request()).json(),[]);});
test('query injection/customer selector rejected without connection',async()=>{const f=fixture();assert.equal((await f.request('/api/showroom-inventory?tenant=boyce-auto%27%3BDROP')).status,400);assert.equal(f.stats().connected,0);});
test('unknown/cross-tenant host and forged forwarding cannot select database',async()=>{const f=fixture();for(const host of ['unknown.invalid',tenants['boyce-auto'].host])assert.equal((await f.handler(new Request('https://'+host+'/api/showroom-inventory',{headers:{'X-Forwarded-Host':binding.host}}))).status,421);assert.equal(f.stats().connected,0);});
test('target identity mismatch fails closed before inventory SQL',async()=>{const f=fixture({wrong:true});assert.equal((await f.request()).status,503);assert.ok(!f.queries.some(q=>q.includes('c.body')));});
test('disabled adapter,unsupported route and POST never connect',async()=>{const f=fixture({enabled:false});assert.equal((await f.request()).status,503);assert.equal((await f.request('/api/private')).status,404);assert.equal((await f.request('/api/showroom-inventory',{method:'POST'})).status,405);assert.equal(f.stats().connected,0);});
test('database failures return stable sanitized error',async()=>{const f=fixture({fail:true}),r=await f.request();assert.equal(r.status,503);assert.doesNotMatch(await r.text(),/SECRET/);assert.equal(f.stats().released,1);});
