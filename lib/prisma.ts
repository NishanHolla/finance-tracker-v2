import { PrismaClient, Prisma } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
  prismaSchema: string | undefined;
};

function createClient() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set. Configure the root .env file.");
  }
  const pool = new Pool({ connectionString, connectionTimeoutMillis: 10000 });
  return new PrismaClient({ adapter: new PrismaPg(pool) });
}

// Development hot reload may retain a client generated before a schema change.
const schema=JSON.stringify(Prisma.dmmf.datamodel.models.map(model=>[model.name,model.fields.map(field=>[field.name,field.type])]));
const reusable=globalForPrisma.prismaSchema===schema?globalForPrisma.prisma:undefined;
export const prisma = reusable ?? createClient();
if (process.env.NODE_ENV !== "production") {
 if(globalForPrisma.prisma&&globalForPrisma.prisma!==prisma)void globalForPrisma.prisma.$disconnect();
 globalForPrisma.prisma=prisma;globalForPrisma.prismaSchema=schema;
}
