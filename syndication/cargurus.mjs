import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import pg from "pg";
import { carGurusCsv, readCarGurusInventory, ensureCarGurusSettings } from "../showroom/worker/cargurus-feed.mjs";
import { uploadCarGurus, validateCarGurusRoutes } from "./cargurus-sftp.mjs";

async function loadGallery(path) {
  return JSON.parse(await readFile(new URL("../showroom/web/" + path,import.meta.url),"utf8"));
}

async function tenantSnapshot(connectionString, store, dealerId) {
  const schema = "client_" + store.id.replaceAll("-","");
  if (!/^client_[a-f0-9]{32}$/.test(schema) || (store.database_name && store.database_name !== schema)) throw Error("Invalid tenant route");
  const url = new URL(connectionString);
  if (url.searchParams.has("dbname") || url.searchParams.has("database")) throw Error("Specify the control database in the URL path");
  if (store.database_name) url.pathname = "/" + schema;
  const tenant = new pg.Client({connectionString:url.href,connectionTimeoutMillis:10000,statement_timeout:30000});
  await tenant.connect();
  try {
    await tenant.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    if (!store.database_name) await tenant.query('SET LOCAL search_path TO "' + schema + '"');
    const origin = "https://" + (store.verified_domain || store.slug + ".autodealership.si");
    const result = await readCarGurusInventory(tenant,{origin,dealerId,useDealerCash:store.bhph,gallery:loadGallery});
    await tenant.query("COMMIT");
    return result;
  } finally { await tenant.end(); }
}

export async function deliverCarGurusRoute(control,connectionString,config,route,{snapshot=tenantSnapshot,upload=uploadCarGurus}={}) {
  await control.query("BEGIN");
  try {
    const {rows:[store]} = await control.query("SELECT s.id,s.slug,s.bhph,s.verified_domain,s.database_name,c.dealer_id FROM public.client_sites s JOIN public.cargurus_syndication c ON c.site_id=s.id WHERE s.id=$1 AND c.requested FOR UPDATE OF c SKIP LOCKED",[route.siteId]);
    if (!store) { await control.query("COMMIT"); return "skipped"; }
    let message, count = null;
    if (route.dealerId !== store.dealer_id) message = "Blocked: approved dealer ID does not match dealer settings.";
    else {
      try {
        const feed = await snapshot(connectionString,store,route.dealerId);
        if (feed.blockers.length) message = feed.blockers.join(" ");
        else if (feed.total > 0 && !feed.rows.length) message = "Blocked: review excluded inventory before replacing the feed.";
        else {
          await upload(config,route.file,Buffer.from(carGurusCsv(feed.rows),"utf8"));
          count = feed.rows.length;
          message = "SFTP file delivered. " + feed.excluded.length + " excluded.";
        }
      } catch {
        message = "Delivery failed. Check the tenant database, SFTP credentials, host key, and destination. The scheduler will retry.";
      }
    }
    await control.query("UPDATE public.cargurus_syndication SET last_attempt=now(),last_result=$2,last_sent=CASE WHEN $3::integer IS NULL THEN last_sent ELSE now() END,sent_rows=coalesce($3::integer,sent_rows) WHERE site_id=$1",[route.siteId,message,count]);
    await control.query("COMMIT");
    return count === null ? "failed" : "delivered";
  } catch (error) {
    await control.query("ROLLBACK");
    throw error;
  }
}

async function main() {
  const config = JSON.parse(await readFile(process.env.CARGURUS_CONFIG_FILE || "/run/cargurus/provider.json","utf8"));
  validateCarGurusRoutes(config);
  const url = process.env.CARGURUS_DATABASE_URL;
  if (!url) throw Error("Missing control database URL.");
  const control = new pg.Client({connectionString:url,connectionTimeoutMillis:10000});
  await control.connect();
  try {
    await ensureCarGurusSettings(control);
    for (const route of config.dealers) {
      let outcome;
      try { outcome = await deliverCarGurusRoute(control,url,config,route); }
      catch { outcome = "failed"; }
      console.log("CarGurus",route.siteId,outcome);
      if (outcome === "failed") process.exitCode = 1;
    }
  } finally { await control.end(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(() => { console.error("CarGurus job failed. Verify the provider configuration and database connection."); process.exitCode = 1; });
}
