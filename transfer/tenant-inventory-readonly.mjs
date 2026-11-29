// Explicit public configuration only, verified against live client_sites registry.
export const tenants=Object.freeze({
 'boyce-auto':{sourceDatabase:'client_0e6cdf443b6f42398aaaa9842f9a95c5',database:'ads_boyce_auto',role:'ads_boyce_auto_inventory_readonly',host:'public-copy--autodealership-si-boyce-auto.netlify.app'},
 'mikes-used-cars':{sourceDatabase:'client_d724577a5fac4e429ce7f99b1b11b8bf',database:'ads_mikes_used_cars',role:'ads_mikes_used_cars_inventory_readonly',host:'public-copy--autodealership-si-mikes-used-cars.netlify.app'},
 'southern-ohio-auto-sales':{sourceDatabase:'client_298468557b0e42498894aecdaabe66ec',database:'ads_southern_ohio_auto_sales',role:'ads_southern_ohio_auto_sales_inventory_readonly',host:'public-copy--autodealership-si-southern-ohio-auto-sales.netlify.app'}
});
// Roles above are desired identities, NOT a claim that they exist/provisioned.
const fields=['id','vin','stock','year','make','model','trim','body','color','interior','condition','doors','drivetrain','engine','fuel','transmission','miles','price','msrp'];
const sql=`SELECT c.body FROM public.client_cars c
 WHERE NOT EXISTS(SELECT 1 FROM public.inventory_status s WHERE s.vin=c.vin)
 ORDER BY c.vin LIMIT 2001`;
function publicCar(body) {
 if(!body || typeof body!=='object' || Array.isArray(body))throw Error('Invalid catalog');
 const car={};
 for(const field of fields){
  const value=body[field];
  if(value===undefined || value===null)continue;
  if(typeof value==='string' && value.length<=500)car[field]=value;
  else if(typeof value==='number' && Number.isFinite(value))car[field]=value;
 }
 // No arbitrary nested JSON, photos/URLs, internal VIN review, financing settings,
 // private fields or source metadata are serialized, even if source publishes them.
 return car;
}
export function createInventoryHandler({tenant,connect,enabled=false}) {
 return async request=>{
  const url=new URL(request.url),binding=Object.hasOwn(tenants,tenant)?tenants[tenant]:null;
  const reply=(status,body)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff'}});
  if(!binding || url.protocol!=='https:' || url.host!==binding.host)return reply(421,{error:'Unrecognized inventory host.'});
  if(url.pathname!=='/api/showroom-inventory')return reply(404,{error:'Unknown inventory route.'});
  if(request.method!=='GET')return reply(405,{error:'Inventory writes disabled.'});
  if(url.search)return reply(400,{error:'Inventory selectors are not supported.'});
  if(!enabled)return reply(503,{error:'Tenant inventory transfer is not enabled.'});
  let db;
  try{
   db=await connect(binding);
   const identity=(await db.query("SELECT current_database() AS database,current_user AS role,current_setting('default_transaction_read_only') AS readonly")).rows[0];
   if(identity.database!==binding.database || identity.role!==binding.role || identity.readonly!=='on')throw Error('Wrong target');
   await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
   await db.query("SET LOCAL statement_timeout='4000ms'");
   const rows=(await db.query(sql)).rows;
   if(rows.length>2000)throw Error('Catalog exceeds transfer bound');
   const cars=rows.map(row=>publicCar(row.body));
   await db.query('COMMIT');return reply(200,cars);
  }catch{
   if(db){try{await db.query('ROLLBACK');}catch{}}
   return reply(503,{error:'Tenant inventory temporarily unavailable.'});
  }finally{db?.release();}
 };
}
