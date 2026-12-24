# Cloudflare setup
1. Create D1 database named portal-db.
2. Add D1 binding DB to Worker portal, using its actual database ID. If deploying via Wrangler, add [[d1_databases]] with binding = "DB", database_name = "portal-db", database_id = actual ID to wrangler.toml.
3. Execute schema.sql against that D1 database.
4. Set CMS_PASSWORD as an ASCII secret in Cloudflare (never commit it).
5. Deploy with npx wrangler deploy or configure Workers Builds from this repository.
6. Check /api/content returns JSON, /cms requires Basic authentication (admin), and save/publish updates Home.

R2 upload and full runtime testing are pending.
