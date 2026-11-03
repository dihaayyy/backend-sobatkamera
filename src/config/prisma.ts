import pkg from "@prisma/client";
const { PrismaClient } = pkg;

const prisma = new PrismaClient({
  transactionOptions: { maxWait: 10_000, timeout: 15_000 },
});

export default prisma;
