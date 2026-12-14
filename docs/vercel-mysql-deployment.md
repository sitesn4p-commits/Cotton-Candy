# Cotton Candy deployment

Deploy the Express API as a Vercel project and deploy the public website and admin workspace as separate Render static sites. MySQL-compatible persistent data is hosted separately on TiDB Cloud Starter.

## Architecture

```text
Public website     -> Render static site -> cottoncandydeco.com.au
Admin workspace    -> Render static site -> private admin route on its onrender.com URL
Express API        -> Vercel Node.js Function
MySQL-compatible DB -> TiDB Cloud Starter
Uploaded media     -> Cloudinary
```

Render static sites are free on the Hobby plan. The Vercel project uses the `server` directory as its Root Directory; Vercel detects `server/src/index.ts` as an Express application. The API's Vercel config selects the Singapore function region (`sin1`) to keep it near the database and visitors. Do not use the former Vercel multi-service configuration.

## Create the database

1. Create a MySQL-compatible Starter cluster in TiDB Cloud.
2. Import `server/sql/schema.sql` in the cluster's SQL editor.
3. Copy the cluster connection details into the Vercel API project's `MYSQL_URL` environment variable. Keep the password private and do not add it to source control.
4. Use the TLS-enabled connection string supplied by TiDB Cloud. The API enables verified TLS automatically for TiDB Cloud endpoints.

The free Starter plan currently includes up to 5 GiB of row storage, 5 GiB of columnar storage, and 50 million Request Units (RUs) per month. When a free quota is exceeded, new connections can be rejected until the quota resets or the plan changes. Check the provider's current limits before launch.

## Deploy the API on Vercel

Import this repository as a new Vercel project and configure:

- Root Directory: `server`
- Framework preset: Express (or let Vercel detect it)
- Production branch: `main`

Set these Production environment variables in Vercel:

```text
MYSQL_URL=<TiDB TLS connection string>
JWT_SECRET=<long random secret>
ADMIN_EMAIL=<administrator email>
ADMIN_PASSWORD=<administrator password>
CLIENT_URLS=https://cottoncandydeco.com.au,https://www.cottoncandydeco.com.au,https://<public-site>.onrender.com
ADMIN_CLIENT_URL=https://<admin-site>.onrender.com
WEBSITE_URL=https://cottoncandydeco.com.au
CLOUDINARY_URL=<Cloudinary URL>
```

`CLOUDINARY_URL` is required for admin image and video uploads. Admin uploads use short-lived, server-signed Cloudinary requests so the media file goes directly from the browser to Cloudinary instead of through the Vercel Function request-size limit.

Add `RESEND_API_KEY` and `EMAIL_FROM` if email notifications are required. Add the Web Push VAPID variables if admin push notifications are required. These are optional integrations; database, JWT, admin credentials, and Cloudinary are needed for a fully working admin workspace.

The configured API production URL is `https://cotton-candy-event-deco-api.vercel.app/api`.

## Deploy the static sites on Render

Create a Render Blueprint from this repository's `render.yaml`. It declares two free static sites:

- `cotton-candy-event-deco-site` builds the public website.
- `cotton-candy-event-deco-admin` builds the dedicated admin application.

The public and admin static sites both point `VITE_API_URL` to `https://cotton-candy-event-deco-api.vercel.app/api` in `render.yaml`.

Add `cottoncandydeco.com.au` as the custom domain on the public Render static site. The domain's current DNS records already point the root domain and `www` to the public Render site; keep the existing MX and TXT email records. Do not point the domain to the API or admin site.

## Verify the deployment

1. Open `https://<vercel-api>.vercel.app/api/health`; it should report an available MySQL connection.
2. Open `https://cottoncandydeco.com.au` and verify the public pages and API-backed content.
3. Open the admin site's Render URL and sign in using the API environment credentials.
4. Verify booking/contact writes, admin data, and media uploads. Email and push notifications require their optional provider credentials.
