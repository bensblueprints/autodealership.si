import pg from 'pg';
import {createInventoryHandler,tenants} from './tenant-inventory-readonly.mjs';

const binding=tenants['southern-ohio-auto-sales'];
let pool;
export function validateSouthernURI(value) {
 const url=new URL(value);
 if(url.protocol!=='postgresql:' || !url.hostname.endsWith('.neon.tech') ||
    decodeURIComponent(url.pathname.slice(1))!==binding.database ||
    decodeURIComponent(url.username)!==binding.role || url.searchParams.get('sslmode')!=='verify-full' ||
    url.searchParams.has('sslrootcert') || url.searchParams.has('sslcert') || url.searchParams.has('sslkey'))throw Error('Unexpected inventory connection');
 return value;
}
export default async request=>createInventoryHandler({
 tenant:'southern-ohio-auto-sales',
 enabled:process.env.SOUTHERN_INVENTORY_READONLY_ENABLED==='true',
 connect:async()=>{
  const uri=validateSouthernURI(process.env.SOUTHERN_INVENTORY_READONLY_DATABASE_URL || '');
  pool ||= new pg.Pool({connectionString:uri,max:2,connectionTimeoutMillis:4000,idleTimeoutMillis:10000,application_name:'autodealership-southern-public-inventory-readonly'});
  return pool.connect();
 }
})(request);

// Exact endpoint only. Public-copy catchall still rejects other APIs/login/writes.
export const config={path:'/api/showroom-inventory'};
