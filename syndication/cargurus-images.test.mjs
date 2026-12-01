import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import {webpJpeg,importedWebp,photoQueue} from "./cargurus-images.mjs";
const vin="1C4PJXDGXSW632189";
const url="https://vehicle-images.carscommerce.inc/1234-abcd/"+vin+"/"+"a".repeat(32)+".webp";
test("only matching published VIN paths on the inventory CDN enter the JPEG queue",()=>{
  assert.ok(importedWebp(url,vin));assert.ok(!importedWebp(url+"?next=other",vin));
  assert.ok(!importedWebp(url.replace("vehicle-images.carscommerce.inc","external.example"),vin));
  assert.ok(!importedWebp(url,"2C4RC1BG1VR599700"));
  const q=photoQueue();q.collect(vin,[url,url.replace("aaaa","bbbb")],new Map([[url,"hash"]]),false);
  assert.equal(q.needsMain,1);assert.deepEqual(q.batch(2),[url.replace("aaaa","bbbb")]);
});
test("source WebP is decoded into genuine JPEG bytes",async()=>{
  const source=await sharp({create:{width:30,height:20,channels:3,background:"red"}}).webp().toBuffer();
  const jpeg=await webpJpeg(new Response(source));assert.equal((await sharp(jpeg).metadata()).format,"jpeg");
  await assert.rejects(webpJpeg(new Response("invalid")),/Unexpected/);
});
