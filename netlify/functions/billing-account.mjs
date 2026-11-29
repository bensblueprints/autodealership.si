import pg from 'pg';
import {createAccountHandler} from '../../billing/account-readonly.mjs';

let pool;
export default async request => {
  const hosts=(process.env.BILLING_TRANSFER_ALLOWED_HOSTS || '').split(',').map(s=>s.trim()).filter(Boolean);
  // Netlify's immutable deploy URL is trusted platform configuration, not a header.
  if (process.env.DEPLOY_URL) hosts.push(new URL(process.env.DEPLOY_URL).host);
  const connect=async()=>{
    // Central Neon owner supplies this dedicated SELECT-only credential securely.
    const value=process.env.BILLING_TRANSFER_READONLY_DATABASE_URL;
    if (!value || process.env.BILLING_TRANSFER_READONLY_ENABLED!=='true') throw new Error('Not configured');
    const url=new URL(value);
    if (!url.hostname.endsWith('.neon.tech') || url.protocol!=='postgresql:' || url.searchParams.get('sslmode')!=='verify-full') throw new Error('Unsupported target');
    pool ||= new pg.Pool({connectionString:value,max:2,connectionTimeoutMillis:4000,idleTimeoutMillis:10000,application_name:'autodealership-billing-readonly-transfer'});
    const client=await pool.connect();
    try {
      const identity=(await client.query("SELECT current_database() AS database,current_user AS role,current_setting('default_transaction_read_only') AS readonly")).rows[0];
      if(identity.database!=='ads_dealership_billing' || identity.role!=='ads_dealership_billing_readonly' || identity.readonly!=='on')throw new Error('Unexpected billing target role');
      return client;
    } catch(error) {client.release();throw error;}
  };
  return createAccountHandler({connect,allowedHosts:hosts})(request);
};
export const config={path:['/billing/account','/billing/*']};
