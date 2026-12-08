# Vercel website + NodeJS API + MySQL

This is the production deployment path for Cotton Candy. The earlier cPanel screenshot is not part of this setup.

## Architecture

```text
One Vercel project
├── client service  -> React/Vite public website and admin workspace
└── server service  -> Express/NodeJS API at /api/*
External MySQL provider -> shared persistent database
Cloudinary              -> uploaded images and videos
```

Vercel can deploy the existing Express application as a Node.js Function. The API now exports the Express app for
Vercel and only calls `listen()` for local development. The API uses a MySQL connection pool through `MYSQL_URL`.

Vercel does not provide the MySQL database itself. Create a MySQL database with a provider that accepts secure
external/serverless connections, such as PlanetScale or Railway, and keep the connection string in Vercel environment
variables. Do not use the cPanel MySQL from the supplied screenshot; that plan states that remote MySQL access is not
available, so Vercel cannot reach it.

## Database setup

1. Create the external MySQL database and user.
2. Import `server/sql/schema.sql` using the provider's SQL console or MySQL client.
3. Keep the database credentials private. Do not commit them to `.env` files.

## Deploy the project

Import this repository as one Vercel project. The root `vercel.json` defines the `client` and `server` services and
routes `/api/*` to the Express service. Do not set the Vercel Root Directory to `client` or `server` for this
multi-service deployment.

Set these Production environment variables in the Vercel project:

```text
MYSQL_URL=mysql://...
JWT_SECRET=long-random-secret
ADMIN_EMAIL=your-admin-email
ADMIN_PASSWORD=your-admin-password
CLOUDINARY_URL=cloudinary://...
CLIENT_URLS=https://your-project.vercel.app
ADMIN_CLIENT_URL=https://your-project.vercel.app
SERVER_URL=https://your-project.vercel.app
VITE_API_URL=/api
VITE_WEBSITE_URL=https://your-project.vercel.app
```

Set the Resend variables too if customer/admin email notifications are required. Keep Web Push private keys only in
the API project.

Verify:

```text
https://your-project.vercel.app/api/health
```

Expected response:

```json
{"status":"ok","database":"mysql"}
```

Vercel uses the client service configuration to build the Vite app and preserve React Router deep links. The admin
workspace is available at `/manage-cotton-candy` in the same deployment; it is intentionally not linked from the
public navigation.

## Verification order

1. Check `/api/health`.
2. Open the public Vercel URL and verify the home page and API-backed collections.
3. Sign in at `/manage-cotton-candy/sign-in` using the API environment credentials.
4. Create one test category and offering from admin.
5. Submit one test enquiry and confirm it appears in admin.
6. Verify Cloudinary upload and email configuration separately.

No external database account is created by the repository changes. The MySQL provider must be connected by the account
owner, and the Vercel project must be imported from the repository.
