# Backend structure

Next.js route handlers under `app/api` validate requests and use services under `lib/services`. Prisma provides database access to PostgreSQL's `public` and `statements` schemas. The complete schema is in `prisma/schema.prisma`; SQL migrations are in `prisma/migrations`.

`lib/parsers` extracts and interprets PDFs in Node.js. Reviewed bank rows are staged with an account ID, then imported atomically. Bank transfer matching links observed ledger entries. Audit estimates and document attachments remain separate from transaction truth.

See [README](README.md) for setup and [API reference](backend-api.md) for supported endpoints.
