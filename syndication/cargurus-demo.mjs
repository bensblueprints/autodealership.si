// Prepare a format sample from named vehicles in the shared demo; this command never opens SFTP.
import pg from "pg";
import {carGurusDemo,carGurusCsv,carGurusColumns,readCarGurusInventory} from "../showroom/worker/cargurus-feed.mjs";
import {photoQueue,prepareCarGurusPhotos} from "./cargurus-images.mjs";
import {loadGallery} from "./cargurus.mjs";
const vins=new Set(process.argv.slice(2));
if(!vins.size || vins.size>10 || [...vins].some(v=>!/^[A-HJ-NPR-Z0-9]{17}$/.test(v))) throw Error("Supply one to ten demo VINs.");
const db=new pg.Client();
await db.connect();
try {
  if((await db.query("SELECT current_database() AS name")).rows[0].name!=="showroom") throw Error("Select the shared showroom demo database.");
  const params={...carGurusDemo,origin:"https://demo.autodealership.si",useDealerCash:true,gallery:loadGallery};
  const queue=photoQueue(vins);
  await readCarGurusInventory(db,{...params,collectPhotos:queue.collect});
  await prepareCarGurusPhotos(db,"demo",queue.batch(3*vins.size));
  const result=await readCarGurusInventory(db,params);
  const rows=result.rows.filter(r=>vins.has(r[carGurusColumns.indexOf("VIN")]));
  if(rows.length!==vins.size) throw Error("Check demo eligibility: "+[...result.blockers,...result.excluded.filter(r=>vins.has(r.vin)).map(r=>r.vin+" "+r.issues.join(", "))].join(" / "));
  process.stdout.write(carGurusCsv(rows));
} finally {await db.end();}
