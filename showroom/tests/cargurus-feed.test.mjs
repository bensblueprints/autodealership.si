import test from "node:test";
import assert from "node:assert/strict";
import {carGurusColumns,carGurusCsv,carGurusItem,readCarGurusInventory} from "../worker/cargurus-feed.mjs";
const origin="https://dealer.example",dealerId="11111111-1111-4111-8111-111111111111";
const config={origin,dealerId,dealerName:"Dealer A",crmEmail:"leads@dealer.example",crmFormat:"ADF",useDealerCash:true};
const car={vin:"1C4PJXDGXSW632189",stock:"A12",year:2025,make:"Jeep",model:"Wrangler",trim:'Sport, "S"',price:15500,msrp:19000,
  miles:0,condition:"Certified used",status:"Available",image:"assets/vehicle-photos/one.jpg",
  photos:["assets/vehicle-photos/one.jpg","https://images.example/b.PNG?size=2","https://images.example/b.webp"],color:"Black",
  transmission:"Automatic",description:"One owner.\nDealer inspected.",features:["Heated seats","Backup camera"],packages:["Winter Package"]};
const obj=row=>Object.fromEntries(carGurusColumns.map((c,i)=>[c,row[i]]));
test("combined CSV supplies all required dealer and vehicle values, first supported photo and Y/N flags",async()=>{
  const profile={country:"US",street:"10 Main St",city:"Dayton",region:"OH",postal:"45402"};
  const db={query:async sql=>sql.includes("FROM client_profile")?{rows:[{profile}]}:sql.includes("to_regclass")?{rows:[{}]}:{rows:[{vin:car.vin,body:car,cash_price:"10500.50"}],rowCount:1}};
  const feed=await readCarGurusInventory(db,config), v=obj(feed.rows[0]);
  for(const field of ["VIN","Make","Model","Year","Trim","Price","Mileage","ImageURLs","ExteriorColor","DealerComments","StockNumber","TransmissionType","InstalledOptions","DealerID","DealerName","DealerStreetAddress","DealerCity","DealerState","DealerZIP","DealerCRMEmail"]) assert.notEqual(String(v[field]??""),"",field);
  assert.equal(v.DealerID,dealerId);assert.equal(v.DealerZIP,"45402");assert.equal(v.DealerCRMEmailFormat,"ADF");assert.equal(v.Price,"10500.50");
  assert.equal(v.Certified,"Y");assert.equal(v.IsNew,"N");assert.equal(v.MSRP,"19000.00");assert.equal(v.MainImage,origin+"/assets/vehicle-photos/one.jpg");
  assert.equal(v.ImageURLs,v.MainImage+"|https://images.example/b.PNG?size=2");assert.match(v.InstalledOptions,/Heated seats.*Winter Package/);
  assert.match(carGurusCsv(feed.rows),/"Sport, ""S"""/);assert.ok(carGurusCsv([]).endsWith("\r\n"));
  assert.equal(obj(carGurusItem({...car,condition:"New"},{dealer:{},origin}).row).IsNew,"Y");
});
test("unsupported sources and empty required vehicle fields are reported; cached JPEGs keep gallery order",()=>{
  const webp="https://images.example/a.webp";
  const bad=carGurusItem({...car,image:webp,photos:[],trim:"",description:"",features:[],packages:[],transmission:"",color:""},{dealer:{},origin});
  assert.equal(bad.issues.length,6);
  const digest="a".repeat(64);
  const valid=carGurusItem({...car,image:webp},{dealer:{},origin,copies:new Map([[webp,digest]])});
  assert.equal(obj(valid.row).MainImage,origin+"/assets/vehicle-photos/"+digest+".jpg");
  assert.ok(carGurusItem({...car,imageType:"stock",photos:[car.image]},{dealer:{},origin}).issues.some(i=>i.includes("photo")));
});
test("address, CRM format, US market and visible pricing block incomplete dealership exports",async()=>{
  const db={query:async sql=>{assert.match(sql,/FROM client_profile/);return {rows:[{profile:{country:"Canada"},options:{cash:false}}]};}};
  const feed=await readCarGurusInventory(db,{...config,crmEmail:"",crmFormat:""});
  for(const field of ["U.S. inventory","pricing","street","city","state","ZIP","lead email","email format"])assert.ok(feed.blockers.some(b=>b.includes(field)),field);
});
