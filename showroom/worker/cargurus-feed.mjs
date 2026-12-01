// Proposed provider layout. Confirm headers, multi-photo separator and replacement semantics with CarGurus.
export const carGurusColumns = [
  "DealerID", "VIN", "StockNumber", "Year", "Make", "Model", "Trim", "Condition",
  "Certified", "Price", "Mileage", "BodyStyle", "ExteriorColor", "InteriorColor",
  "Transmission", "Engine", "FuelType", "Drivetrain", "PhotoURLs", "VehicleURL"
];

export async function ensureCarGurusSettings(control) {
  await control.query('CREATE TABLE IF NOT EXISTS public.cargurus_syndication (site_id uuid PRIMARY KEY REFERENCES public.client_sites(id), dealer_id text NOT NULL, requested boolean NOT NULL DEFAULT false, last_attempt timestamptz, last_sent timestamptz, sent_rows integer, last_result text)');
}

const cgText = v => (typeof v === "string" || typeof v === "number") ? String(v).trim() : "";
const cgPresent = v => cgText(v) && !/^(?:unspecified|unknown|n\/a|not available)$/i.test(cgText(v));
export const validCarGurusId = id => typeof id === "string" && /^[a-z0-9][a-z0-9_-]{0,63}$/i.test(id);

function cgPhoto(raw, origin) {
  if (typeof raw !== "string" || !/^(?:https?:\/\/|\/?assets\/vehicle-photos\/)/i.test(raw)) return "";
  try {
    const u = new URL(raw, origin + "/");
    return !u.username && !u.password && !raw.includes("|") ? u.href : "";
  } catch { return ""; }
}

export function carGurusItem(car, {dealerId, origin, importedPhotos = []}) {
  const issues = [];
  const vin = cgText(car.vin).toUpperCase();
  const stock = cgText(car.stock);
  if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) issues.push("17-character VIN");
  if (!cgPresent(stock)) issues.push("Stock number");
  if (!/^(19|20)\d{2}$/.test(cgText(car.year))) issues.push("Model year");
  if (!cgPresent(car.make)) issues.push("Make");
  if (!cgPresent(car.model)) issues.push("Model");
  const condition = cgText(car.condition).toLowerCase();
  const certified = ["certified", "certified used", "certified pre-owned", "cpo"].includes(condition);
  const used = certified || ["used", "pre-owned"].includes(condition);
  if (!used && condition !== "new") issues.push("New or used condition");
  if (car.priceCurrency && cgText(car.priceCurrency).toUpperCase() !== "USD") issues.push("Price currency must be USD");
  if (!/^\d+$/.test(cgText(car.miles)) || !Number.isSafeInteger(Number(car.miles))) issues.push("Mileage in miles");
  if (!/^\d+(\.\d{1,2})?$/.test(cgText(car.price)) || !Number.isSafeInteger(Math.round(Number(car.price)*100)) || Number(car.price) <= 0) issues.push("Positive cash price in USD");
  if (["yes","true"].includes(cgText(String(car.inTransit)).toLowerCase()) || !["available","in stock","in-stock","on lot","listed online"].includes(cgText(car.status).toLowerCase())) issues.push("Available inventory status");
  if (issues.length) return {vin, stock, issues};
  const images = car.imageType === "stock" ? [] : [car.image, ...(Array.isArray(car.photos) ? car.photos : []), ...importedPhotos];
  const photos = [...new Set(images.map(url => cgPhoto(url,origin)).filter(Boolean))];
  return {row: [dealerId, vin, stock, car.year, car.make, car.model, car.trim, used ? "Used" : "New",
    certified ? "Yes" : "No", Number(car.price).toFixed(2), car.miles, car.body, car.color, car.interior,
    car.transmission, car.engine, car.fuel, car.drivetrain, photos.join("|"), origin + "/vehicle.html?stock=" + vin]};
}

export function carGurusCsv(rows) {
  const cell = value => {
    let text = cgText(value).replace(/\u0000/g, "");
    if (/^[=@+\-]/.test(text)) text = "'" + text;
    return '"' + text.replace(/"/g,'""') + '"';
  };
  return [carGurusColumns,...rows].map(row => row.map(cell).join(",")).join("\r\n") + "\r\n";
}

export async function readCarGurusInventory(db, {origin, dealerId, useDealerCash, gallery}) {
  const profile = (await db.query("SELECT settings->'profile'->>'country' AS country,settings->'options' AS options FROM client_profile WHERE id=1")).rows[0] || {};
  const country = cgText(profile.country).toLowerCase().replace(/[^a-z]/g,"");
  const blockers = [];
  if (country && !["us","usa","unitedstates","unitedstatesofamerica"].includes(country)) blockers.push("Only U.S. inventory in USD and miles is supported.");
  if (profile.options?.cash === false || profile.options?.pricing === false) blockers.push("Public cash pricing is disabled.");
  if (blockers.length) return {rows:[], excluded:[], blockers, total:0};
  const cars = await db.query("SELECT c.vin,c.body, CASE WHEN $1 AND b.offer ? 'cash' THEN ((b.offer->>'cash')::numeric / 100)::numeric(16,2)::text ELSE c.body->>'price' END AS cash_price FROM client_cars c LEFT JOIN bhph_offers b ON b.vehicle=c.vin WHERE NOT EXISTS (SELECT 1 FROM inventory_status s WHERE s.vin=c.vin) ORDER BY c.vin",[useDealerCash]);
  const rows = [], excluded = [], galleries = new Map();
  for (const record of cars.rows) {
    const car = {...record.body, vin:record.vin, price:record.cash_price};
    let importedPhotos = [];
    if (gallery && !car.galleryEdited && /^assets\/galleries\/[A-Za-z0-9]{2}\.json$/.test(car.galleryPath)) {
      if (!galleries.has(car.galleryPath)) galleries.set(car.galleryPath, await gallery(car.galleryPath));
      const photos = galleries.get(car.galleryPath)[car.vin];
      if (Array.isArray(photos)) importedPhotos = photos;
    }
    const result = carGurusItem(car,{origin,dealerId,importedPhotos});
    if (result.row) rows.push(result.row);
    else excluded.push(result);
  }
  return {rows,excluded,blockers,total:cars.rowCount};
}
