import {createHash} from "node:crypto";
import sharp from "sharp";

// This source uses content-addressed filenames. Only fetch known inventory CDN paths for the exact VIN.
export function importedWebp(source,vin) {
  if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) return false;
  const match=/^https:\/\/vehicle-images\.carscommerce\.inc\/[a-z0-9-]+\/([A-HJ-NPR-Z0-9]{17})\/[a-f0-9]{32}\.webp$/.exec(source);
  return match?.[1]===vin;
}

export function photoQueue(vins) {
  const listings=[];
  let needsMain=0;
  return {
    collect(vin,images,copies,hasPhoto) {
      if(vins && !vins.has(vin)) return;
      const missing=images.filter(u=>importedWebp(u,vin) && !copies?.has(u));
      if(!missing.length) return;
      if(!hasPhoto) needsMain++;
      listings.push({hasPhoto,missing});
    },
    get needsMain(){return needsMain;},
    batch(limit) {
      const groups=[...listings].sort((a,b)=>Number(a.hasPhoto)-Number(b.hasPhoto));
      const result=[];
      for(let index=0;result.length<limit && groups.some(g=>g.missing.length>index);index++) {
        for(const g of groups) if(g.missing[index] && result.length<limit) result.push(g.missing[index]);
      }
      return result;
    }
  };
}

export async function webpJpeg(response) {
  const limit=12*1024*1024;
  if(!response.ok || Number(response.headers.get("content-length") || 0)>limit) throw Error("Image unavailable or too large");
  const parts=[]; let bytes=0;
  for await(const chunk of response.body) {
    bytes+=chunk.length;
    if(bytes>limit) throw Error("Image exceeds size limit");
    parts.push(chunk);
  }
  const buffer=Buffer.concat(parts);
  if(buffer.toString("ascii",0,4)!=="RIFF" || buffer.toString("ascii",8,12)!=="WEBP") throw Error("Unexpected source image format");
  return sharp(buffer,{limitInputPixels:32000000}).rotate().resize({width:1600,height:1600,fit:"inside",withoutEnlargement:true}).flatten({background:"#fff"}).jpeg({quality:86}).toBuffer();
}

export async function prepareCarGurusPhotos(db,site,sources) {
  if(!sources.length) return 0;
  await db.query("CREATE TABLE IF NOT EXISTS public.cargurus_photo_copies(site text NOT NULL,source text NOT NULL,digest text NOT NULL,PRIMARY KEY(site,source),FOREIGN KEY(site,digest) REFERENCES public.vehicle_photo_assets(site,digest))");
  let saved=0;
  for(const source of sources) {
    let jpeg;
    try {
      jpeg=await webpJpeg(await fetch(source,{redirect:"error",signal:AbortSignal.timeout(6000)}));
    } catch {continue;}
    const hash=createHash("sha256").update(jpeg).digest("hex");
    await db.query("BEGIN");
    try {
      await db.query("INSERT INTO public.vehicle_photo_assets(site,digest,jpeg) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",[site,hash,jpeg]);
      await db.query("INSERT INTO public.cargurus_photo_copies VALUES($1,$2,$3) ON CONFLICT DO NOTHING",[site,source,hash]);
      await db.query("COMMIT");saved++;
    } catch(error) {await db.query("ROLLBACK");throw error;}
  }
  return saved;
}
