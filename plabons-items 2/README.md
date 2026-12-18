# Plabon's Items

Static HTML/JavaScript store using Supabase. No build step, no packages to install.

## Layout
- `public/`: the website (this is all Netlify publishes)
- `supabase/migrations/`: SQL to run in order
  - `..01_buyer_orders.sql` (was `buyer_update.sql`)
  - `..02_banners.sql` (was `banner_update.sql`)
- `netlify.toml`: deployment settings

## Environment variables
None. The Supabase URL and publishable key are in `public/supabase.js`; they are meant to be public, and database policies protect the data. Never commit a `service_role`/secret key, database password or Google client secret. Adding Netlify variables would have no effect without a build step.

## Supabase setup
1. Back up the database (schema and data).
2. In SQL Editor, run migration 01, then 02. They delete no tables or rows, but they enable row level security and add or replace policies on `collections`, `products`, `site_settings` and storage. The admin account `pkplabon121@gmail.com` must already exist under Authentication > Users.
3. Authentication > URL Configuration: set the Site URL to your Netlify address and add it to Redirect URLs.
4. Authentication > Providers: keep Email on; for Google, add a Google Cloud client ID and secret, and give Google the callback URL Supabase shows.

## GitHub
Create an empty private repository, then from this folder:

    git init
    git add .
    git commit -m "Initial import"
    git branch -M main
    git remote add origin https://github.com/YOUR-NAME/plabons-items.git
    git push -u origin main

## Netlify
Add new project > Import an existing project > GitHub > choose the repository. Branch `main`, build command empty, publish directory `public`. Each push to `main` then deploys. If you already have a Netlify project, link the repository to it so the address stays the same.

Deploy previews use the same live database, so test carefully.

## Check after deploying
- Products, collections, logo and contact links load.
- Sign up, verify, log in, log out, reset password, Google login.
- A buyer submits an order; it shows in My Orders.
- Admin changes its status, opens a screenshot, adds and deletes a product and a banner.
- A buyer cannot see another buyer's orders.
