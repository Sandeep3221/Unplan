import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.ts";

export function createPrismaClient(databaseUrl: string) {
  const adapter = new PrismaPg({
    connectionString: databaseUrl,
    // A suspended Neon compute needs time to wake before it accepts the first connection.
    connectionTimeoutMillis: 10_000,
    query_timeout: 10_000,
    // Opening a TLS connection takes several round trips, so keep idle ones between visits.
    idleTimeoutMillis: 5 * 60_000,
    keepAlive: true,
  });

  return new PrismaClient({ adapter, transactionOptions: { maxWait: 5_000, timeout: 15_000 } });
}
