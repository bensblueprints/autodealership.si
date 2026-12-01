// Combined dealer and inventory CSV for the CarGurus inventory import.
export const carGurusColumns = [
  "DealerID","DealerName","DealerStreetAddress","DealerCity","DealerState","DealerZIP","DealerCRMEmail","DealerCRMEmailFormat",
  "VIN","StockNumber","Year","Make","Model","Trim","Price","Mileage","ImageURLs","ExteriorColor","DealerComments",
  "TransmissionType","InstalledOptions","MSRP","InteriorColor","MainImage","Certified","IsNew","Engine",
  "DealerPhoneNumber","DealerWebsiteURL","VehicleURL","BodyStyle","FuelType","Drivetrain"
];

export async function ensureCarGurusSettings(control) {
  await control.query('CREATE TABLE IF NOT EXISTS public.cargurus_syndication (site_id uuid PRIMARY KEY REFERENCES public.client_sites(id), dealer_id text NOT NULL, requested boolean NOT NULL DEFAULT false, last_attempt timestamptz, last_sent timestamptz, sent_rows integer, last_result text)');
  await control.query("ALTER TABLE public.cargurus_syndication ADD COLUMN IF NOT EXISTS crm_email text NOT NULL DEFAULT '', ADD COLUMN IF NOT EXISTS crm_format text NOT NULL DEFAULT ''");
}

const cgText = v => (typeof v === "string" || typeof v === "number") ? String(v).trim() : "";
const cgPresent = v => !!cgText(v) && !/^(?:unspecified|unknown|n\/a|not available|other\/unknown)$/i.test(cgText(v));
export const validCarGurusEmail = v => typeof v === "string" && v.length <= 254 && /^[^\s@,;<>\x00-\x1f]+@[^\s@,;<>\x00-\x1f]+\.[^\s@,;<>\x00-\x1f]+$/.test(v);
export const validCarGurusFormat = v => ["ADF","Human-readable"].includes(v);
export const carGurusDemo = {dealerId:"demo",dealerName:"AutoDealership.SI Demo",crmEmail:"demo-leads@example.invalid",crmFormat:"Human-readable",
  demoProfile:{street:"100 Example Lane",city:"Jefferson City",region:"MO",postal:"65109",country:"US"}};

function cgPhoto(raw,origin,copies) {
  if (typeof raw !== "string" || !/^(?:https?:\/\/|\/?assets\/vehicle-photos\/)/i.test(raw) || /[|\s\\]/.test(raw)) return "";
  const digest=copies?.get(raw);
  if (digest && /^[a-f0-9]{64}$/.test(digest)) return origin+"/assets/vehicle-photos/"+digest+".jpg";
  try {
    const u=new URL(raw,origin+"/");
    return !u.username && !u.password && /\.(?:jpe?g|png|gif)$/i.test(u.pathname) ? u.href : "";
  } catch { return ""; }
}

export function carGurusItem(car, {dealer,origin,importedPhotos=[],copies,collectPhotos}) {
  const issues = [], vin=cgText(car.vin).toUpperCase(), stock=cgText(car.stock);
  if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) issues.push("17-character VIN");
  if (!cgPresent(stock)) issues.push("Stock number");
  if (!/^(19|20)\d{2}$/.test(cgText(car.year))) issues.push("Model year");
  for (const [value,label] of [[car.make,"Make"],[car.model,"Model"],[car.trim,"Trim"],[car.color,"Exterior color"],
    [car.description,"Dealer comments"],[car.transmission,"Transmission type"]]) if (!cgPresent(value)) issues.push(label);
  const equipment=[...new Set([car.features,car.packages,car.dealerFactoryOptions].flatMap(v=>Array.isArray(v)?v:[]).map(cgText).filter(cgPresent))];
  if (!equipment.length) issues.push("Installed options");
  const condition=cgText(car.condition).toLowerCase();
  const certified=["certified","certified used","certified pre-owned","cpo"].includes(condition);
  if (!certified && !["used","pre-owned","new"].includes(condition)) issues.push("New or used condition");
  if (car.priceCurrency && cgText(car.priceCurrency).toUpperCase()!=="USD") issues.push("Price currency must be USD");
  if (!/^\d+$/.test(cgText(car.miles)) || !Number.isSafeInteger(Number(car.miles))) issues.push("Mileage in miles");
  if (!/^\d+(\.\d{1,2})?$/.test(cgText(car.price)) || !Number.isSafeInteger(Math.round(Number(car.price)*100)) || Number(car.price)<=0) issues.push("Positive cash price in USD");
  if (["yes","true"].includes(String(car.inTransit).toLowerCase()) || !["available","in stock","in-stock","on lot","listed online"].includes(cgText(car.status).toLowerCase())) issues.push("Available inventory status");
  const images=[car.image,...(Array.isArray(car.photos)?car.photos:[]),...importedPhotos].filter(u=>typeof u==="string" && u && !(car.imageType==="stock" && car.image===u));
  const ordered=[...new Set(images)];
  const photos=[...new Set(ordered.map(u=>cgPhoto(u,origin,copies)).filter(Boolean))];
  if (!issues.length && collectPhotos) collectPhotos(vin,ordered,copies,photos.length>0);
  if (!photos.length) issues.push("Vehicle photo in JPEG, PNG or GIF (or prepare an imported JPEG copy)");
  if (issues.length) return {vin,stock,issues};
  const values={...dealer,VIN:vin,StockNumber:stock,Year:car.year,Make:car.make,Model:car.model,Trim:car.trim,
    Price:Number(car.price).toFixed(2),Mileage:car.miles,ImageURLs:photos.join("|"),ExteriorColor:car.color,DealerComments:car.description,
    TransmissionType:car.transmission,InstalledOptions:equipment.join(" | "),MSRP:Number(car.msrp)>0 && Number.isFinite(Number(car.msrp))?Number(car.msrp).toFixed(2):"",
    InteriorColor:car.interior,MainImage:photos[0],Certified:certified?"Y":"N",IsNew:condition==="new"?"Y":"N",Engine:car.engine,
    DealerWebsiteURL:origin+"/",VehicleURL:origin+"/vehicle.html?stock="+vin,BodyStyle:car.body,FuelType:car.fuel,Drivetrain:car.drivetrain};
  return {row:carGurusColumns.map(k=>values[k])};
}

export function carGurusCsv(rows) {
  const cell = value => {
    let text = cgText(value).replace(/\u0000/g, "");
    if (/^[=@+\-]/.test(text)) text = "'" + text;
    return '"' + text.replace(/"/g,'""') + '"';
  };
  return [carGurusColumns,...rows].map(row => row.map(cell).join(",")).join("\r\n") + "\r\n";
}

export async function readCarGurusInventory(db,{origin,dealerId,dealerName,crmEmail,crmFormat,demoProfile,useDealerCash,gallery,collectPhotos}) {
  const settings=(await db.query("SELECT settings->'profile' AS profile,settings->'options' AS options,settings->>'dealerName' AS name FROM client_profile WHERE id=1")).rows[0] || {};
  const p=demoProfile || settings.profile || {};
  const dealer={DealerID:dealerId,DealerName:(demoProfile?dealerName:settings.name)||dealerName,DealerStreetAddress:p.street,DealerCity:p.city,
    DealerState:p.region,DealerZIP:p.postal,DealerCRMEmail:crmEmail,DealerCRMEmailFormat:crmFormat,DealerPhoneNumber:p.salesPhone};
  const blockers=[];
  if (p.country && !["us","usa","unitedstates","unitedstatesofamerica"].includes(cgText(p.country).toLowerCase().replace(/[^a-z]/g,""))) blockers.push("Only U.S. inventory in USD and miles is supported.");
  if (settings.options?.cash===false || settings.options?.pricing===false) blockers.push("Public cash pricing is disabled.");
  for(const [value,label] of [[dealer.DealerName,"dealership name"],[p.street,"street address"],[p.city,"city"],[p.region,"state"]])
    if(!cgPresent(value)) blockers.push("Set the "+label+" in Store settings.");
  if(!/^\d{5}(-\d{4})?$/.test(cgText(p.postal))) blockers.push("Set the U.S. ZIP code in Store settings.");
  if(!validCarGurusEmail(crmEmail)) blockers.push("Enter the dealer CRM lead email.");
  if(!validCarGurusFormat(crmFormat)) blockers.push("Select the CRM email format.");
  if(blockers.length) return {rows:[],excluded:[],blockers,total:0};
  const exists=(await db.query("SELECT to_regclass('public.cargurus_photo_copies') AS relation")).rows[0]?.relation;
  const copies=new Map(exists?(await db.query("SELECT source,digest FROM public.cargurus_photo_copies WHERE site=$1",[dealerId])).rows.map(r=>[r.source,r.digest]):[]);
  const cars = await db.query("SELECT c.vin,c.body, CASE WHEN $1 AND b.offer ? 'cash' THEN ((b.offer->>'cash')::numeric / 100)::numeric(16,2)::text ELSE c.body->>'price' END AS cash_price FROM client_cars c LEFT JOIN bhph_offers b ON b.vehicle=c.vin WHERE NOT EXISTS (SELECT 1 FROM inventory_status s WHERE s.vin=c.vin) ORDER BY c.vin",[useDealerCash]);
  const rows=[],excluded=[],galleries=new Map();
  for(const record of cars.rows) {
    const car={...record.body,vin:record.vin,price:record.cash_price};
    let importedPhotos=[];
    if(gallery && !car.galleryEdited && /^assets\/galleries\/[A-Za-z0-9]{2}\.json$/.test(car.galleryPath)) {
      if(!galleries.has(car.galleryPath)) galleries.set(car.galleryPath,await gallery(car.galleryPath));
      const photos=galleries.get(car.galleryPath)[car.vin];
      if(Array.isArray(photos)) importedPhotos=photos;
    }
    const result=carGurusItem(car,{dealer,origin,importedPhotos,copies,collectPhotos});
    if(result.row) rows.push(result.row); else excluded.push(result);
  }
  return {rows,excluded,blockers,total:cars.rowCount};
}
