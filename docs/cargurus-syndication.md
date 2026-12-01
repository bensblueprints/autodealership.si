# CarGurus inventory syndication

## Set up a U.S. rooftop

In **Dealer Dashboard → Store settings**, save the dealership name, street, city, state and ZIP code. In **Marketing → CarGurus inventory syndication**, enter the inbox that receives this dealer’s CRM leads and select **ADF** or **Human-readable**. Confirm the inbox accepts the selected format. This address is held in private syndication settings. Each dealer’s AutoDealership.SI site UUID is its permanent feed ID.

The manager can save the settings and download a review CSV before authorizing delivery. The dashboard identifies missing dealership information and lists vehicles that need attention by VIN or stock number. Edit a vehicle in Inventory to fill in dealer comments, installed features, trim, transmission, exterior color, mileage, price or photography. Setting authorization and clearing it affect future uploads. Coordinate removal of existing listings with the import team when disconnecting a dealer.

## Export contract

A file is a full snapshot for one rooftop. The header and data use the same CSV quoting and comma delimiters, UTF-8 encoding and CRLF record endings. Per the CarGurus specification, column names and order are flexible. The same serializer produces the review download and the scheduled file. An agreed destination ending in .csv.gz receives gzip-compressed CSV.

| Required data | Source |
| --- | --- |
| VIN, stock number, make, model, year, trim | Published inventory in this dealership’s PostgreSQL database |
| Price and mileage | Advertised USD cash price and odometer in miles. BHPH uses the cash price |
| Image URLs | Ordered, deduplicated vehicle gallery. Multiple URLs use a pipe separator |
| Exterior color, dealer comments, transmission, installed options | Listing color, description, transmission, features and recorded equipment packages |
| Dealer ID and name, street, city, state, ZIP | Immutable platform UUID and dealership profile |
| Dealer CRM email | Private feed settings, with a separate column for the accepted email format |

Available optional data includes MSRP, interior color, main image, certified and new flags (Y/N), engine, sales phone and dealer website. The first eligible gallery photo is the main image. The feed also supplies the vehicle detail URL. The platform skips drafts, sold and deleted records. Only available listings with the required data enter a feed. A sold-out lot produces a header-only CSV. If every remaining listing fails validation, the delivery job holds the last file for review. Confirm how CarGurus handles a completely empty lot before activation.

## Photos

JPEG, PNG and GIF gallery URLs can be exported directly. Uploaded vehicle photos are already JPEG. For imported WebP from the supported Cars Commerce inventory CDN, the worker checks the exact VIN and source path, decodes the bytes and stores a JPEG in the dealership's photo storage. Its URL includes a hash of the resulting bytes. Generated images support GET and HEAD and retain the showroom gallery order. For other unsupported sources, upload the original image through the vehicle editor so the showroom can store a JPEG copy. Verify the dealership has syndication rights to its photos.

The approved worker prepares up to 48 imported images per dealer per run, prioritizing vehicles without a usable photo. Newly prepared vehicles enter the same snapshot. For an initial bulk import the operator can set CARGURUS_PHOTO_BATCH in the sender container, up to 4,000 per dealer. The CarGurus image cache normally refreshes within 24 hours after file processing. Contact the import team if external photos change under the same URL.

## CarGurus approval

Support requires two fully onboarded, paying CarGurus dealers who want to use AutoDealership.SI as their feed provider. Supply their names and platform IDs, the primary and support contacts, U.S. market, inbox format per dealer and a sample. The demo export uses explicitly fictional dealership contact details and a non-deliverable CRM email. No dealer enrollment is implied.

CarGurus provides provider-specific credentials. Confirm the SFTP host, username, trusted host fingerprint, destination filenames, support for temporary upload then rename, the multi-photo separator and empty-snapshot handling. The support instructions specify SFTP port 2122. Notify dealers@cargurus.com after the first agreed upload and before changing a live feed layout. The receiver may move the file out of the upload directory within a minute. [CarGurus inventory import specification](https://www.cargurus.com/Cars/inventorylisting/feedFileRequirements.action)

## Operator setup after approval

1. Install this repositoryâ€™s `syndication/` application, `showroom/worker/cargurus-feed.mjs`, `showroom/web/assets/galleries/` and `deploy/compose.cargurus.yaml` under `/opt/autodealership-syndication`. Install the two `deploy/autodealership-cargurus.*` units into `/etc/systemd/system` and reload systemd. The timer should stay disabled until the provider accepts the file.
2. In the root-readable `/etc/autodealership/cargurus.env`, set `CARGURUS_DATABASE_URL` to the showroom control PostgreSQL connection URL and `CARGURUS_SECRETS_DIR` to a protected host directory. The database user must be able to read the approved dealer databases, create the photo cache table, save JPEG copies in the dealership database and update syndication status in the control database. The compose project uses the existing `apex-showroom_default` Docker network. The service image runs as UID 1000. Grant that user read access to the mounted provider config and credential only.
3. Inside the secret directory, create `provider.json` using the shape below. Use a private key file or a password file mounted under `/run/cargurus/`. Obtain the SSH SHA-256 host fingerprint directly from the provider. Port 2122 is fixed in the transport.
4. Set `providerApproved` to true only after review. Map each authorized local site UUID to the same platform UUID in the dealerId field and unique target filename. The site's manager must also opt in. Run one transfer with `systemctl start autodealership-cargurus.service` and confirm both the dashboard receipt and CarGurusâ€™ ingestion report. After acceptance, enable twice-daily delivery (06:00 and 18:00 UTC) with `systemctl enable --now autodealership-cargurus.timer`, or use the cadence specified by Support.
5. Monitor `journalctl -u autodealership-cargurus.service` and the dealer dashboard. A failed or overlapping run can be retried. The sender uploads to a distinct temporary filename and renames only after the file is complete. It never deletes the previous file to force a replacement.

```json
{
  "providerApproved": false,
  "host": "assigned-host.invalid",
  "username": "assigned-user",
  "hostFingerprint": "SHA256:REPLACE_WITH_PROVIDER_CONFIRMED_FINGERPRINT",
  "privateKeyFile": "/run/cargurus/identity",
  "dealers": [
    {
      "siteId": "11111111-1111-4111-8111-111111111111",
      "dealerId": "11111111-1111-4111-8111-111111111111",
      "file": "assigned-directory/assigned-name.csv"
    }
  ]
}
```

A dealer who opts out can still review their inventory locally. The job logs the site UUID and outcome only.
