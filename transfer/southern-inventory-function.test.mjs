import test from 'node:test';import assert from 'node:assert/strict';
import handler,{validateSouthernURI} from './southern-inventory-function.mjs';
const user='ads_southern_ohio_auto_sales_inventory_readonly',host='public-copy--autodealership-si-southern-ohio-auto-sales.netlify.app';
test('connection URI accepts only exact target, role and verified native TLS',()=>{
 const uri=`postgresql://${user}:synthetic@example.neon.tech/ads_southern_ohio_auto_sales?sslmode=verify-full`;
 assert.equal(validateSouthernURI(uri),uri);
 for(const invalid of [uri.replace('ads_southern_ohio_auto_sales?','ads_mikes_used_cars?'),uri.replace(user,'ads_southern_ohio_auto_sales_app'),uri.replace('verify-full','require'),uri.replace('example.neon.tech','localhost'),uri+'&sslrootcert=C:/private.pem'])assert.throws(()=>validateSouthernURI(invalid));
});
test('Southern wrapper disabled by default, even on trusted canonical alias',async()=>{
  delete process.env.SOUTHERN_INVENTORY_READONLY_ENABLED;
 assert.equal((await handler(new Request('https://'+host+'/api/showroom-inventory'))).status,503);
});
test('immutable URL and cross-tenant host rejected rather than inferred as Southern',async()=>{
 for(const hostname of ['123--autodealership-si-southern-ohio-auto-sales.netlify.app','public-copy--autodealership-si-mikes-used-cars.netlify.app'])assert.equal((await handler(new Request('https://'+hostname+'/api/showroom-inventory',{headers:{'X-Forwarded-Host':host}}))).status,421);
});
