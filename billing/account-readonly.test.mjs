import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createAccountHandler} from './account-readonly.mjs';

const token='A'.repeat(43), host='test.netlify.app';
const dealer={id:'synthetic-a',name:'Synthetic A',email:'a@example.invalid',plan:'starter',term:'monthly',marketing:'0',status:'active',cycle:'100',used:'20',balance:'6000',refill:'100',cap:'300',auto:'0',card_saved:false,password:'NEVER_RETURN',membership:'NEVER_RETURN'};
function fixture({rows=[dealer],fail=false}={}) {
  const queries=[];let connected=0,released=0;
  const connect=async()=>{connected++;return {query:async(sql,args)=>{
    queries.push({sql,args});
    if (fail) throw Error('postgresql://private:secret@not-logged');
    if (sql.includes('JOIN public.sessions'))return {rows:rows.map(r=>({...r}))};
    if (sql.includes('FROM public.cycles'))return {rows:[{start:'200',used:'4'}]};
    if (sql.includes('FROM public.notices'))return {rows:[{subject:'Synthetic notice',created:'10'}]};
    if (sql.includes('FROM public.payments'))return {rows:[{id:'synthetic-payment',kind:'manual',amount:'100',received:'11'}]};
    return {rows:[]};
  },release(){released++;}};};
  const handle=createAccountHandler({connect,allowedHosts:[host],clock:()=>1000});
  const request=(path='/billing/account',options={})=>handle(new Request('https://'+host+path,{headers:{cookie:'dealer_billing='+token},...options}));
  return {request,handle,queries,stats:()=>({connected,released})};
}
test('authenticated account uses hashed session and scoped SELECTs, never exposes private fields',async()=>{
  const f=fixture(),r=await f.request(),b=await r.json();
  assert.equal(r.status,200);assert.equal(b.signedIn,true);assert.equal(b.balance,6000);assert.equal(b.checkoutAvailable,false);
  assert.equal(b.password,undefined);assert.equal(b.id,undefined);assert.equal(b.membership,undefined);
  assert.equal(f.queries[2].args[0],createHash('sha256').update(token).digest('hex'));
  for(const q of f.queries.filter(q=>q.sql.includes('FROM public.notices')||q.sql.includes('FROM public.payments')))assert.deepEqual(q.args,['synthetic-a']);
  assert.ok(f.queries[0].sql.endsWith('READ ONLY'));assert.equal(f.queries.at(-1).sql,'COMMIT');assert.deepEqual(f.stats(),{connected:1,released:1});
  assert.equal(r.headers.get('cache-control'),'no-store');assert.equal(r.headers.get('set-cookie'),null);
});
test('missing and malformed cookies do not connect or claim authenticated',async()=>{
  for(const cookie of ['', 'dealer_billing=bad','dealer_billing='+token+'; dealer_billing='+token]){
    const f=fixture(),r=await f.request('/billing/account',{headers:{cookie}});
    assert.deepEqual(await r.json(),{signedIn:false,checkoutAvailable:false});assert.equal(f.stats().connected,0);
  }
});
test('expired/unknown session query is expiry-bounded and leaks no account',async()=>{
 const f=fixture({rows:[]}),r=await f.request();assert.equal((await r.json()).signedIn,false);
 assert.match(f.queries[2].sql,/s.expires>\$2/);assert.equal(f.queries[2].args[1],1000);
});
test('annual cycle rollover is computed without updating restored dealer records',async()=>{
 const f=fixture({rows:[{...dealer,term:'annual_bf26'}]}),r=await f.request(),b=await r.json();assert.equal(b.cycle,200);assert.equal(b.used,4);
 assert.ok(f.queries.every(q=>!/\b(UPDATE|INSERT|DELETE|CREATE|ALTER|TRUNCATE)\b/i.test(q.sql)));
});
test('tenant hosts and forged forwarded host cannot enter apex billing',async()=>{
 const f=fixture(),r=await f.handle(new Request('https://boyce-auto.autodealership.si/billing/account',{headers:{'X-Forwarded-Host':host}}));assert.equal(r.status,421);assert.equal(f.stats().connected,0);
});
test('POST/login/webhook paths cannot mutate or connect',async()=>{
 for(const path of ['/billing/login','/billing/whop-hook','/billing/checkout','/billing/account']){
  const f=fixture(),r=await f.request(path,{method:'POST'});assert.ok([404,405].includes(r.status));assert.equal(f.stats().connected,0);
 }
});
test('database errors fail closed without credentials and release connection',async()=>{
 const f=fixture({fail:true}),r=await f.request();assert.equal(r.status,503);assert.doesNotMatch(await r.text(),/private|secret|postgresql/);assert.equal(f.stats().released,1);
});
test('unsafe bigint ranges fail closed rather than silently corrupt billing amounts',async()=>{
 const f=fixture({rows:[{...dealer,balance:'9007199254740993'}]}),r=await f.request();assert.equal(r.status,503);assert.equal(f.queries.at(-1).sql,'ROLLBACK');
});
