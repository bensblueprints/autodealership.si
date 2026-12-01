// Disposable PostgreSQL fixture with two dealers, the same VIN and separate stock numbers.
import assert from "node:assert/strict";
import http from "node:http";
import {writeFileSync} from "node:fs";
const vin="1C4PJXDGXSW632189";
function call(slug,path,{method="GET",auth=true,origin,body}={}) {
  const host=slug+".autodealership.si";
  return new Promise((resolve,reject)=>{
    const r=http.request({hostname:"127.0.0.1",port:8184,path,method,headers:{Host:host,Origin:origin||"http://"+host,
      ...(auth?{Authorization:"Basic "+Buffer.from("dealer:qa").toString("base64")} : {}),"Content-Type":"application/json"}},res=>{
      let text="";res.setEncoding("utf8");res.on("data",v=>text+=v);res.on("end",()=>resolve({status:res.statusCode,text}));
    });r.on("error",reject);r.end(body && JSON.stringify(body));
  });
}
const api="/api/syndication/cargurus", csv=api+".csv";
const conf={requested:true,crmEmail:"leads-a@example.invalid",crmFormat:"ADF"};
assert.equal((await call("qa-a",csv,{auth:false})).status,403);
assert.equal((await call("qa-a",csv)).status,409);
assert.equal((await call("qa-a",api,{method:"PUT",origin:"https://external.example",body:conf})).status,403);
assert.equal((await call("qa-a",api,{method:"PUT",body:{...conf,crmFormat:"invalid"}})).status,422);
assert.equal((await call("qa-a",api,{method:"PUT",body:conf})).status,204);
const status=JSON.parse((await call("qa-a",api)).text);
assert.equal(status.requested,true);assert.equal(status.eligible,1);
assert.equal(JSON.parse((await call("qa-b",api)).text).requested,false);
assert.equal((await call("qa-b",api,{method:"PUT",body:{requested:false,crmEmail:"leads-b@example.invalid",crmFormat:"Human-readable"}})).status,204);
let a=await call("qa-a",csv),b=await call("qa-b",csv);
assert.equal(a.status,200);assert.match(a.text,/"11111111-1111-4111-8111-111111111111"/);assert.match(a.text,/"STOCK-A"/);
assert.match(a.text,/"18000.50"/);assert.match(a.text,/leads-a@example.invalid/);assert.doesNotMatch(a.text,/STOCK-B|leads-b/);
assert.match(b.text,/"STOCK-B"/);assert.doesNotMatch(b.text,/leads-a|STOCK-A/);
for(const state of ["sold","available","deleted"]){
  assert.equal((await call("qa-a","/api/inventory-status",{method:"PUT",body:{vin,status:state}})).status,200);
  a=await call("qa-a",csv);assert.equal(a.text.includes(vin),state==="available");
}
assert.equal((await call("qa-b",csv)).text.includes(vin),true);
const demo=await call("demo",csv);
assert.equal(demo.status,200);assert.ok(demo.text.includes('"DealerCRMEmail"'));
if(process.env.CARGURUS_TEST_SAMPLE) writeFileSync(process.env.CARGURUS_TEST_SAMPLE,demo.text);
console.log("Dealer permissions, settings, cash price, separate inventories, sold/deleted filtering, and demo export passed.");
