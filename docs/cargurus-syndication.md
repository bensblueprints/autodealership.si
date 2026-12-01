# CarGurus inventory syndication

## Dealer dashboard

Open **Marketing → CarGurus inventory syndication**. The dashboard shows the eligible count and the stock number or VIN and reason for each excluded vehicle. A dealer manager can download a review CSV before connecting a CarGurus account. The preview uses `SAMPLE-DEALER` until the manager supplies the dealer ID. The shared demo supports sample downloads only.

For a U.S. dealership, enter the dealer ID supplied by CarGurus and authorize delivery. The operator must also approve that exact dealership and destination. Clearing the authorization stops future transfers. To disconnect an active dealer, coordinate removal of its last file and listings with CarGurus. A successful file delivery records a timestamp and count. CarGurus controls when listings appear.

## What is exported

Each full snapshot represents one rooftop. The exporter reads published vehicle records in that rooftop’s PostgreSQL database, or its isolated schema for older accounts. It omits sold vehicles, deleted vehicles, drafts, and listings without the required sale details. A sold-out lot can send a header-only file. If all remaining inventory fails validation, the worker holds the previous feed and the dealer can correct the listed issues. Check the receiving system’s removal and empty-file behavior during onboarding.

This adapter supports U.S. inventory, cash prices in USD and odometer readings in miles. For Buy Here Pay Here listings it uses the advertised cash price. It never substitutes a down payment or installment. Disabling public cash/pricing blocks delivery. Photo URLs follow gallery order where available. Source stock imagery is omitted. Dealer staff should check that they have photo syndication rights.

The proposed review layout has 20 columns, quoted UTF-8 CSV fields and CRLF line endings. Its columns are dealer ID, VIN, stock number, model year, make, model, trim, condition, certified flag, cash price, miles, body style, exterior and interior colors, transmission, engine, fuel, drivetrain, ordered photo URLs and vehicle detail URL. Photos currently use a pipe separator. The exact names and order are defined once in `showroom/worker/cargurus-feed.mjs` for both review and scheduled files.

## Provider review

CarGurus Support requires two fully onboarded dealer partners who are paying CarGurus dealers and intend to use this provider. Confirm their consent and identities before submitting a sample as their inventory. Provide the primary contact’s name, email and phone, a support email and phone, the U.S. market and the sample CSV. A demo sample illustrates the format only. Registration and SFTP delivery are pending until Support approves the provider.

Request the official column mapping, photo separator, sample acceptance, snapshot and zero-inventory handling, dealer IDs, SFTP hostname, username, trusted host key fingerprint, credentials, assigned filenames/directories, and agreed cadence. Confirm that uploading a temporary file and renaming it to the final name is supported. Apply any mapping changes to the common exporter and repeat review. Canadian inventory requires a separate implementation and photo-source review. [CarGurus feed file requirements](https://www.cargurus.com/Cars/inventorylisting/feedFileRequirements.action)

## Operator setup after approval

1. Install this repository’s `syndication/` application, `showroom/worker/cargurus-feed.mjs`, `showroom/web/assets/galleries/` and `deploy/compose.cargurus.yaml` under `/opt/autodealership-syndication`. Install the two `deploy/autodealership-cargurus.*` units into `/etc/systemd/system` and reload systemd. The timer should stay disabled until the provider accepts the file.
2. In the root-readable `/etc/autodealership/cargurus.env`, set `CARGURUS_DATABASE_URL` to the showroom control PostgreSQL connection URL and `CARGURUS_SECRETS_DIR` to a protected host directory. The database user must be able to read the approved dealer databases and update syndication status in the control database. The compose project uses the existing `apex-showroom_default` Docker network. The service image runs as UID 1000. Grant that user read access to the mounted provider config and credential only.
3. Inside the secret directory, create `provider.json` using the shape below. Use a private key file or a password file mounted under `/run/cargurus/`. Obtain the SSH SHA-256 host fingerprint directly from the provider. Port 2122 is fixed in the transport.
4. Set `providerApproved` to true only after review. Map each authorized local site UUID to its assigned CarGurus dealer ID and unique target filename. The site's manager must also opt in. Run one transfer with `systemctl start autodealership-cargurus.service` and confirm both the dashboard receipt and CarGurus’ ingestion report. After acceptance, enable hourly delivery with `systemctl enable --now autodealership-cargurus.timer`, or use the cadence specified by Support.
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
      "dealerId": "REPLACE_WITH_ASSIGNED_ID",
      "file": "assigned-directory/assigned-name.csv"
    }
  ]
}
```

A dealer who opts out can still review their inventory locally. Changing their dealer ID requires a matching change to the operator mapping. The job logs the site UUID and outcome only.
