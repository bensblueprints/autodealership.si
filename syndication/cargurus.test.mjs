import assert from "node:assert/strict";
import test from "node:test";
import {gunzipSync} from "node:zlib";
import {deliverCarGurusRoute} from "./cargurus.mjs";
import {validateCarGurusRoutes} from "./cargurus-sftp.mjs";

const id="11111111-1111-4111-8111-111111111111",route={siteId:id,dealerId:id,file:"inbound/D001.csv"};
const config={providerApproved:true,host:"sftp.example",username:"demo",hostFingerprint:"SHA256:"+"A".repeat(43),privateKeyFile:"/key",dealers:[route]};
test("provider approval and unique immutable mappings required",()=>{
  validateCarGurusRoutes(config);
  validateCarGurusRoutes({...config,dealers:[{...route,file:"inbound/lot.csv.gz"}]});
  for(const bad of [{...config,providerApproved:false},{...config,dealers:[route,route]},
    {...config,dealers:[{...route,file:"../other.csv"}]}])assert.throws(()=>validateCarGurusRoutes(bad));
});
test("only the approved, opted-in dealer can send; sold-out sends header, invalid lots keep prior file",async()=>{
  let store={id,dealer_id:id}, feed={rows:[],excluded:[],total:0,blockers:[]},writes=0;
  const db={query:async sql=>sql.startsWith("SELECT")?{rows:store?[store]:[]}:{rows:[]}};
  const run=()=>deliverCarGurusRoute(db,"",config,route,{snapshot:async()=>feed,upload:async(c,f,bytes)=>{
    assert.equal(f,"inbound/D001.csv");assert.equal(bytes.toString().trim().split("\r\n").length,1);writes++;
  }});
  assert.equal(await run(),"delivered");
  feed={...feed,total:1,excluded:[{vin:"bad"}]};assert.equal(await run(),"failed");
  store.dealer_id="DIFFERENT";assert.equal(await run(),"failed");
  store=null;assert.equal(await run(),"skipped");assert.equal(writes,1);
});

test("provider can receive the same full CSV as a compressed file",async()=>{
  const store={id,dealer_id:id}, zipped={...route,file:"inbound/dealer.csv.gz"};
  const db={query:async sql=>sql.startsWith("SELECT")?{rows:[store]}:{rows:[]}};
  assert.equal(await deliverCarGurusRoute(db,"",config,zipped,{snapshot:async()=>({rows:[],total:0,blockers:[],excluded:[]}),
    upload:async(c,f,bytes)=>{assert.equal(f,zipped.file);assert.match(gunzipSync(bytes).toString(),/"DealerCRMEmail"/);}}),"delivered");
});
