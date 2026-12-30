# Original statement storage

## Supabase setup

Supabase Storage is the object-store service in your Supabase project. The database connection password alone is not a Storage API credential.

1. Open your Supabase project and get its HTTPS project URL and a server **secret key** from **Settings → API Keys**. Enter the values locally in the root `.env`; never paste the secret into chat or commit it.
2. Configure:

   ```dotenv
   SUPABASE_URL="https://YOUR_PROJECT.supabase.co"
   SUPABASE_SECRET_KEY="YOUR_SERVER_SECRET_KEY"
   SUPABASE_STATEMENTS_BUCKET="finance-statements"
   ```

3. Run `npm run storage:setup`. It creates a dedicated **private** bucket for PDFs up to 10 MB. If that bucket already exists and is private, it preserves its settings. It refuses a public bucket. Alternatively, create a private bucket with that name in Supabase Storage and allow `application/pdf` files up to 10 MB yourself.
4. Run `npm run db:generate` and `npm run db:migrate` for the metadata/provenance schema, then restart the app.

The legacy `SUPABASE_SERVICE_ROLE_KEY` environment name is accepted as a fallback, but a new server secret key is preferred. No `NEXT_PUBLIC_` key is needed for this feature. No browser upload/read policies or public bucket are needed: the local server handles Storage operations with its server key after checking the selected workspace. The metadata table has RLS enabled without anonymous policies.

Official references: [creating private buckets](https://supabase.com/docs/guides/storage/buckets/creating-buckets), [server-side API keys](https://supabase.com/docs/guides/getting-started/api-keys), [private access and signed links](https://supabase.com/docs/guides/storage/security/access-control).

## S3 access key alternative

If you have an **access key ID and secret access key**, use S3 mode instead of the API-key fields:

```dotenv
STATEMENT_STORAGE_MODE="s3"
SUPABASE_S3_ENDPOINT="https://YOUR_PROJECT.storage.supabase.co/storage/v1/s3"
SUPABASE_S3_REGION="YOUR_PROJECT_REGION"
SUPABASE_S3_ACCESS_KEY_ID="YOUR_ACCESS_KEY_ID"
SUPABASE_S3_SECRET_ACCESS_KEY="YOUR_SECRET_ACCESS_KEY"
SUPABASE_STATEMENTS_BUCKET="finance-statements"
```

Copy the endpoint and region from your project's Storage S3 connection settings. Do not guess the region. Enable S3 connections there if required. S3 mode does not need `SUPABASE_SECRET_KEY`. Run `npm run storage:setup`, then restart the app. Setup creates a missing bucket using S3 and verifies access. The app enforces PDF format and 10 MB maximum size; S3-created buckets do not receive the API mode's bucket-level MIME/size restrictions.

S3 does not expose Supabase's public/private flag as an ACL. The server and setup script read `storage.buckets` through the existing `DATABASE_URL` to verify the bucket is private, without modifying managed tables. That database must belong to the same Supabase project as the S3 endpoint and allow reading bucket metadata. Public or unverifiable buckets are refused. AWS SDK handles request signing and five-minute signed viewing links. Existing API-mode archives use the same project identity and remain accessible when switching connection modes within that project.

See [Supabase S3 compatibility](https://supabase.com/docs/guides/storage/s3/compatibility) for supported operations.

## What is stored where

- **Supabase Storage:** the original PDF bytes, unchanged, in a private bucket at a server-generated workspace/UUID path.
- **PostgreSQL `uploaded_statements`:** workspace owner, optional account, editable display name, original filename, bank/holdings type, storage project/bucket/object key, MIME type, byte size, SHA-256, optional period, upload state and timestamps.
- **Statement staging and transaction tables:** optional `sourceStatementId` links back to a retained bank original.

Renaming changes database metadata only, never the PDF or object key. Original filenames remain visible. Manually entered periods are descriptive metadata, not evidence that a statement period is complete or reconciled.

## Using the library

Open **Statements** in the sidebar. Upload originals without importing financial data, search by name, filter by account/type, rename files or set a period, and view/download the original PDF. Closed-account PDFs can still be retained. Account assignment is optional for storage-only uploads.

When parsing a bank/holdings PDF, enable **Keep the original PDF** and choose a display name. It is off by default. Storage must be configured before enabling it. If requested storage fails, parsing does not silently continue without the requested original. If storage succeeds but parsing fails, the original remains in the library for viewing; its amounts are not imported.

Bank imports made from a retained original carry its source ID into reviewed rows and ledger entries. Existing duplicate ledger entries with no original link can acquire their first source link when the original is retained on a later import. An existing original link is never replaced by a newer overlapping statement. Multiple source files can still have their own reviewed rows in the library.

The library reuses a byte-identical PDF for the same workspace/account/document type rather than creating another copy. Existing display names are preserved on reuse. Failed uploads can be retried by choosing the same PDF. Interrupted pending reservations can be retried after five minutes. These states avoid reporting a partially uploaded file as ready.

## Viewing and privacy

Viewing/download checks the workspace-owned metadata record and confirms the bucket is private, then issues a five-minute signed URL for that specific object. Signed links are temporary capabilities: anyone who receives one can use it until it expires. URLs are not persisted in the database. The browser's PDF viewer displays the original bytes; it is not a transcription or recreated image.

This remains a trusted local application without logins. A workspace selector is organizational separation, not public-hosting authentication. Keep the server on loopback until real authentication/authorization is added. Never expose the server secret key in browser code. Do not change an archive bucket to public.

Previous parser uploads were not retained and cannot be reconstructed from transaction rows. Existing local Audit attachments remain local; they are not silently sent to object storage. You can explicitly upload their original files into this library if desired. Configure the same Storage project when reopening existing archives. Copying or deleting objects manually outside the app can break their library links.

The setup command is the only explicit bucket-creation step. The application does not alter Supabase's managed `storage` tables through database migrations. Metadata migrations remain compatible with ordinary PostgreSQL.

## Browse originals with Cyberduck

Supabase requires a custom connection profile; it is not a built-in Cyberduck option.

1. Download [Supabase.cyberduckprofile](cyberduck/Supabase.cyberduckprofile) using GitHub's **Download raw file** button, or use the file in your local clone.
2. Open it in a text editor. Replace `YOUR_PROJECT_REF.storage.supabase.co` with the hostname from your Supabase S3 endpoint (without `https://` or `/storage/v1/s3`). Replace `YOUR_REGION` with the region shown in Storage settings. The profile already specifies HTTPS, port 443, the S3 context path, and path-style bucket addressing.
3. Save your personalized copy outside the repository. Right-click it in Finder → **Open With → Cyberduck** to import it. Restart Cyberduck if needed.
4. Select **Supabase Storage (S3)** and enter your S3 **Access Key ID** and **Secret Access Key**. These correspond to `SUPABASE_S3_ACCESS_KEY_ID` and `SUPABASE_S3_SECRET_ACCESS_KEY` in the app. API secret keys and personal access tokens are different credentials.
5. Connect and open the bucket configured as `SUPABASE_STATEMENTS_BUCKET` (default `finance-statements`).

The committed profile contains placeholders and no credentials. Keep the bucket private. Files uploaded directly through Cyberduck do not create application library records; use the app to archive statements. Renaming or deleting object keys in Cyberduck can break existing statement links.

Reference: [Supabase Cyberduck setup](https://supabase.com/partners/catalog/cyberduck).

## Supporting documents and taxes

The library also archives tax returns/acknowledgements, Form 16, AIS/TIS/26AS, challans, payslips, capital-gains reports, investment/deduction proofs, PF/pension statements, property/rental/sale records, insurance receipts, loan-interest certificates, business invoices, donation receipts and other supporting PDFs. These belong to the workspace without an account assignment. PDF-only and 10 MB limits remain. Credit-card originals can be saved against a credit-card account; reviewed card entries are stored separately and can enrich a linked bank bill. See [Credit-card statement detail](credit-card-statements.md). Supporting uploads are not parsed and do not create financial transactions or change tax inputs.

Apply migrations before uploading supporting document types. The Tax estimator currently provides manual marginal brackets, deductions, special-rate income, levies and paid-tax arithmetic. It does not automatically apply statutory jurisdiction-specific rules. Its inputs are not persisted and documents are not automatically read into it.
