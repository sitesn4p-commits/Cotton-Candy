# Cotton Candy Event Deco

Full-stack event styling and hire platform with a React + TypeScript client, Express/NodeJS API, MySQL and Cloudinary uploads.

## Run locally

1. Copy `server/.env.example` to `server/.env` and add `MYSQL_URL`, `CLOUDINARY_URL`, `JWT_SECRET`, `ADMIN_EMAIL` and `ADMIN_PASSWORD`.
2. Copy `client/.env.example` to `client/.env` if the API is not hosted at `http://localhost:5000/api`.
3. Create the MySQL database and import `server/sql/schema.sql` so the API can save requests and website content.
4. Run `npm install` from this folder.
5. Run `npm run dev`.

The customer site runs at `http://localhost:5173`. The private admin workspace is at `/manage-cotton-candy/sign-in`; it is intentionally not linked in the public site and uses the configured admin email and password.

## Vercel API and Render static-site deployment

The production architecture deploys the Express/NodeJS API from `server` to Vercel. Render hosts the public Vite
website and the dedicated admin workspace as separate free static sites. The website domain is
`https://cottoncandydeco.com.au`. Persistent data uses a MySQL-compatible TiDB Cloud Starter cluster through
`MYSQL_URL`; import `server/sql/schema.sql` into the cluster. Follow `docs/vercel-mysql-deployment.md` for deployment
and environment setup.

## Admin content

The admin workspace has separate pages for services, hire items, categories, customer request statuses, contact messages, gallery images/videos, promotions and home hero images. All administrator uploads are stored in Cloudinary.

## Admin mobile and desktop apps

The dedicated admin workspace runs in the browser and is also packaged as a native Android app. The admin UI does not show a browser install action; use the Android APK when an installed mobile app is required.

The repository also contains native wrappers:

- Android Capacitor project: `client/android`
- Windows Tauri project: `client/src-tauri`

See `docs/admin-apps.md` for admin PWA installation and Web Push setup, plus the existing Android wrapper and Windows installer commands.
