import {createHash} from 'node:crypto';

// Port of billing/server.py Handler.do_GET, without transaction()'s cycle UPDATE.
const plans = {phone_widget:750,chat:0,web_voice:150,phone_only:500,omnichannel:750,website:0,starter:150,concierge:750,phone:2000};
const dealerSQL = `SELECT d.id,d.name,d.email,d.plan,d.term,d.marketing,d.status,d.cycle,d.used,
  d.balance,d.refill,d.cap,d.auto,(d.method IS NOT NULL AND d.method <> '') AS card_saved
  FROM public.dealers d JOIN public.sessions s ON s.dealer=d.id
  WHERE s.token=$1 AND s.expires>$2 LIMIT 1`;
const json = (status,body) => Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow','Vary':'Cookie'}});
function sessionHash(header) {
  const cookies = header.split(';').map(x=>x.trim()).filter(x=>x.startsWith('dealer_billing='));
  if (cookies.length !== 1) return null;
  const token = cookies[0].slice('dealer_billing='.length);
  // Existing Python secrets.token_urlsafe(32) sessions are exactly 43 characters.
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? createHash('sha256').update(token).digest('hex') : null;
}
function integer(value) {
  const n=Number(value);
  if (!Number.isSafeInteger(n)) throw new Error('Unsupported numeric range');
  return n;
}
export function createAccountHandler({connect,allowedHosts,clock=()=>Math.floor(Date.now()/1000)}) {
  return async request => {
    const url=new URL(request.url);
    // Never trust X-Forwarded-Host or accept a tenant/storefront host as billing apex.
    if (url.protocol!=='https:' || !allowedHosts.includes(url.host)) return json(421,{error:'Unexpected billing host.'});
    if (url.pathname!=='/billing/account') return json(404,{error:'Unknown billing route.'});
    if (request.method!=='GET') return json(405,{error:'Billing writes are disabled on the transfer target.'});
    const hash=sessionHash(request.headers.get('cookie') || '');
    if (!hash) return json(200,{signedIn:false,checkoutAvailable:false});
    let db;
    try {
      db=await connect();
      // No startup DDL, advisory lock, provider call or mutation. Defense in depth
      // alongside the central owner's restricted SELECT-only application role.
      await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      await db.query("SET LOCAL statement_timeout = '4000ms'");
      const now=clock();
      const d=(await db.query(dealerSQL,[hash,now])).rows[0];
      if (!d) {await db.query('COMMIT');return json(200,{signedIn:false,checkoutAvailable:false});}
      if (!Object.hasOwn(plans,d.plan)) throw new Error('Unsupported billing plan');
      if (d.term==='annual_bf26' && d.status==='active') {
        const c=(await db.query('SELECT start,used FROM public.cycles WHERE dealer=$1 AND start>$2 AND start<=$3 ORDER BY start DESC LIMIT 1',[d.id,d.cycle,now])).rows[0];
        if (c) {d.cycle=c.start;d.used=c.used;}
      }
      const notices=(await db.query('SELECT subject,created FROM public.notices WHERE dealer=$1 ORDER BY created DESC LIMIT 5',[d.id])).rows.map(n=>({...n,created:integer(n.created)}));
      const receipts=(await db.query('SELECT kind,amount,received,id FROM public.payments WHERE dealer=$1 ORDER BY received DESC LIMIT 25',[d.id])).rows.map(p=>({...p,amount:integer(p.amount),received:integer(p.received)}));
      const body={};
      for (const k of ['name','email','plan','term','status']) body[k]=d[k];
      for (const k of ['marketing','cycle','used','balance','refill','cap','auto']) body[k]=integer(d[k]);
      Object.assign(body,{signedIn:true,cardSaved:d.card_saved,checkoutAvailable:false,included:plans[d.plan],notices,receipts});
      await db.query('COMMIT');
      return json(200,body);
    } catch {
      if (db) {try {await db.query('ROLLBACK');} catch { /* no sensitive logs */ }}
      return json(503,{error:'Billing account data is unavailable on this transfer target.'});
    } finally {db?.release();}
  };
}
