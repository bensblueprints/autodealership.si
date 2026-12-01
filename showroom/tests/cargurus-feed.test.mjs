import test from "node:test";
import assert from "node:assert/strict";
import {carGurusCsv,carGurusItem,readCarGurusInventory} from "../worker/cargurus-feed.mjs";

const config={origin:"https://boyce.example",dealerId:"CG-001",useDealerCash:true};
const car={vin:"1C4PJXDGXSW632189",stock:"A12",year:2025,make:"Jeep",model:"Wrangler",trim:'Sport, "S"',price:15500,
  miles:0,condition:"Certified used",status:"Available",image:"assets/vehicle-photos/one.jpg",photos:["assets/vehicle-photos/one.jpg","https://photos.example/b.jpg"]};
test("dealer ID, cash price, ordered public photos and VDP use the selected rooftop",()=>{
  const {row}=carGurusItem(car,config);
  assert.equal(row[0],"CG-001"); assert.equal(row[8],"Yes"); assert.equal(row[9],"15500.00");
  assert.equal(row[18],"https://boyce.example/assets/vehicle-photos/one.jpg|https://photos.example/b.jpg");
  assert.equal(row[19],"https://boyce.example/vehicle.html?stock="+car.vin);
  assert.match(carGurusCsv([row]),/"Sport, ""S"""/); assert.ok(carGurusCsv([]).endsWith("\r\n"));
  assert.equal(carGurusItem({...car,imageType:"stock"},config).row[18],"");
});
test("in-transit, unsupported currency, missing mileage, price or stock are explained",()=>{
  const bad={...car,inTransit:"yes",miles:null,price:"",stock:"",priceCurrency:"CAD"};
  assert.equal(carGurusItem(bad,config).issues.length,5);
});
test("published inventory only, and country and public-pricing controls are enforced",async()=>{
  let profile={country:"USA"};
  const queries=[];
  const db={async query(sql){queries.push(sql);return sql.includes("FROM client_profile")?{rows:[profile]}:
    {rows:[{vin:car.vin,body:car,cash_price:"10500.00"}],rowCount:1};}};
  const feed=await readCarGurusInventory(db,config);
  assert.equal(feed.rows[0][9],"10500.00");assert.match(queries[1],/NOT EXISTS.*inventory_status/);
  for(const blocked of [{country:"Canada"},{options:{cash:false}},{options:{pricing:false}}]) {
    profile=blocked;queries.length=0;assert.ok((await readCarGurusInventory(db,config)).blockers.length);assert.equal(queries.length,1);
  }
});
