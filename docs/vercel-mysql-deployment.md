# Vercel deployment

Deploy the API, public website, and admin workspace as three Vercel projects connected to the same GitHub repository.
The API and both frontend projects deploy independently from the `main` branch. MySQL-compatible data is hosted on
TiDB Cloud Starter, and uploaded media is stored in Cloudinary.

## Architecture

```text
Public website      -> Vercel static deployment -> https://cottoncandydeco.com.au
Admin workspace     -> Vercel static deployment -> dedicated .vercel.app URL
Express API         -> Vercel Node.js Function  -> https://cotton-candy-event-deco-api.vercel.app
MySQL-compatible DB -> TiDB Cloud Starter
Uploaded media      -> Cloudinary
```

## Create the database

1. Create a MySQL-compatible Starter cluster in TiDB Cloud.
2. Import `server/sql/schema.sql` in the cluster's SQL editor.
3. Copy the TLS-enabled connection string into the API project's `MYSQL_URL` environment variable. Keep the password
   private and never add it to source control.
4. The API enables verified TLS automatically for TiDB Cloud endpoints.

Check TiDB Cloud's current free-tier quotas before launch. The database is an external service; Vercel does not host
the MySQL data.

## Create the API project

Import the repository into Vercel and create a project with:

- Project name: `cotton-candy-event-deco-api`
- Root Directory: `server`
- Production branch: `main`
- Region: Singapore (`sin1`), configured in `server/vercel.json`

Add these Production environment variables in the API project:

```text
MYSQL_URL=<TiDB TLS connection string>
JWT_SECRET=<long random secret>
ADMIN_EMAIL=<administrator email>
ADMIN_PASSWORD=<administrator password>
CLIENT_URLS=https://cottoncandydeco.com.au,https://www.cottoncandydeco.com.au,https://<admin-project>.vercel.app
ADMIN_CLIENT_URL=https://<admin-project>.vercel.app
WEBSITE_URL=https://cottoncandydeco.com.au
CLOUDINARY_URL=<Cloudinary URL>
```

`CLOUDINARY_URL` is required for admin image and video uploads. Uploads use a short-lived server signature and send
media directly from the browser to Cloudinary, avoiding the Vercel Function request-size limit.

Add `RESEND_API_KEY` and `EMAIL_FROM` if email notifications are required. Add the Web Push VAPID variables if admin
push notifications are required.

## Create the public website project

Import the same GitHub repository again and configure:

- Project name: `cotton-candy-event-deco-site`
- Root Directory: repository root (`.`)
- Build Command: `npm run build --workspace client`
- Output Directory: `client/dist`
- Production branch: `main`
- Production environment variables:

```text
VITE_API_URL=https://cotton-candy-event-deco-api.vercel.app/api
VITE_WEBSITE_URL=https://cottoncandydeco.com.au
```

The repository-root `vercel.json` rewrites SPA routes to `index.html`, so direct links and refreshes on public pages
continue to work.

## Create the admin project

Import the same GitHub repository a third time and configure:

- Project name: `cotton-candy-event-deco-admin`
- Root Directory: repository root (`.`)
- Build Command: `npm run build:admin --workspace client`
- Output Directory: `client/dist`
- Production branch: `main`
- Production environment variables:

```text
VITE_API_URL=https://cotton-candy-event-deco-api.vercel.app/api
VITE_APP_MODE=admin
VITE_WEBSITE_URL=https://cottoncandydeco.com.au
```

Use the admin project's generated `.vercel.app` URL as `ADMIN_CLIENT_URL` and add it to the API's `CLIENT_URLS`. The
admin is a separate frontend deployment; admin data and actions remain protected by API authentication.

## Connect the custom domain

Add `cottoncandydeco.com.au` and `www.cottoncandydeco.com.au` to the public website project in Vercel. Use the exact
DNS values displayed by that project's Domains page. At the domain registrar, update only the apex website A record
and the `www` CNAME record. Keep existing MX, TXT, DKIM, SPF, DMARC, and nameserver records unchanged so email and
domain verification continue to work.

## Verify deployment

1. Visit `https://cotton-candy-event-deco-api.vercel.app/api/health`; a working database returns `status: "ok"` and
   `database: "mysql"`.
2. Open the public custom domain, refresh nested pages, and confirm API-backed content loads.
3. Open the admin project's Vercel URL, sign in, and verify categories, services, requests, and media uploads.
4. Verify both the apex and `www` domain in Vercel, then enable HTTPS after DNS validation completes.
