import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  mockDrivingReports?: Map<string, Record<string, unknown>>;
};

function createMockPrisma(): PrismaClient {
  console.warn("[AI Studio] Database not connected — using mock");
  const reports =
    globalForPrisma.mockDrivingReports ?? new Map<string, Record<string, unknown>>();
  globalForPrisma.mockDrivingReports = reports;

  const noOp = {
    findMany: async () => [],
    findFirst: async () => null,
    findUnique: async () => null,
    create: async (d: { data?: Record<string, unknown> }) => d?.data ?? {},
    update: async (d: { data?: Record<string, unknown> }) => d?.data ?? {},
    upsert: async (d: { create?: Record<string, unknown>; update?: Record<string, unknown> }) =>
      d?.create ?? d?.update ?? {},
    delete: async () => ({}),
  };

  const mockDrivingReport = {
    findMany: async () => Array.from(reports.values()),
    findFirst: async ({ where }: { where?: { educationNumber?: string } } = {}) => {
      if (where?.educationNumber) {
        return reports.get(where.educationNumber) ?? null;
      }
      return reports.values().next().value ?? null;
    },
    findUnique: async ({ where }: { where?: { educationNumber?: string } } = {}) => {
      if (where?.educationNumber) {
        return reports.get(where.educationNumber) ?? null;
      }
      return null;
    },
    create: async ({ data }: { data: Record<string, unknown> }) => {
      const now = new Date();
      const record = {
        id: crypto.randomUUID(),
        createdAt: now,
        updatedAt: now,
        ...data,
      };
      if (typeof data.educationNumber === "string") {
        reports.set(data.educationNumber, record);
      }
      return record;
    },
    update: async ({
      where,
      data,
    }: {
      where: { educationNumber?: string };
      data: Record<string, unknown>;
    }) => {
      const key = where.educationNumber;
      const existing = key ? reports.get(key) : undefined;
      const record = {
        ...(existing ?? {}),
        ...data,
        updatedAt: new Date(),
      };
      if (key) {
        reports.set(key, record);
      }
      return record;
    },
    upsert: async ({
      where,
      create,
      update,
    }: {
      where: { educationNumber: string };
      create: Record<string, unknown>;
      update: Record<string, unknown>;
    }) => {
      const existing = reports.get(where.educationNumber);
      const now = new Date();
      const record = existing
        ? { ...existing, ...update, updatedAt: now }
        : { id: crypto.randomUUID(), createdAt: now, updatedAt: now, ...create };
      reports.set(where.educationNumber, record);
      return record;
    },
    delete: async ({ where }: { where: { educationNumber?: string } }) => {
      const key = where.educationNumber;
      const existing = key ? reports.get(key) : undefined;
      if (key) reports.delete(key);
      return existing ?? {};
    },
  };

  return new Proxy(
    { drivingReport: mockDrivingReport },
    {
      get(target, prop) {
        if (prop in target) {
          return target[prop as keyof typeof target];
        }
        return noOp;
      },
    },
  ) as unknown as PrismaClient;
}

let prismaInstance: PrismaClient;
if (globalForPrisma.prisma) {
  prismaInstance = globalForPrisma.prisma;
} else if (!process.env.DATABASE_URL) {
  prismaInstance = createMockPrisma();
} else {
  try {
    prismaInstance = new PrismaClient();
  } catch {
    prismaInstance = createMockPrisma();
  }
}

export const prisma = prismaInstance;

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}