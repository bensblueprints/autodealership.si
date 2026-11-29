import test from 'node:test';import assert from 'node:assert/strict';
import handler,{validateBoyceURI} from './boyce-inventory-function.mjs';
const user='ads_boyce_auto_inventory_readonly',host='public-copy--autodealership-si-boyce-auto.netlify.app';
test('connection URI accepts only exact target, role and verified native TLS',()=>{
 const uri=`postgresql://${user}:synthetic@example.neon.tech/ads_boyce_auto?sslmode=verify-full`;
 assert.equal(validateBoyceURI(uri),uri);
 for(const invalid of [uri.replace('ads_boyce_auto?','ads_mikes_used_cars?'),uri.replace(user,'ads_boyce_auto_app'),uri.replace('verify-full','require'),uri.replace('example.neon.tech','localhost'),uri+'&sslrootcert=C:/private.pem'])assert.throws(()=>validateBoyceURI(invalid));
});
test('Boyce wrapper disabled by default, even on trusted canonical alias',async()=>{
 delete process.env.BOYCE_INVENTORY_READONLY_ENABLED;
 assert.equal((await handler(new Request('https://'+host+'/api/showroom-inventory'))).status,503);
});
test('immutable URL and cross-tenant host rejected rather than inferred as Boyce',async()=>{
 for(const hostname of ['123--autodealership-si-boyce-auto.netlify.app','public-copy--autodealership-si-mikes-used-cars.netlify.app'])assert.equal((await handler(new Request('https://'+hostname+'/api/showroom-inventory',{headers:{'X-Forwarded-Host':host}}))).status,421);
});
