import { FEATURES } from "./lib/features.js";
import prisma from "./lib/db.js";
import { hashPassword } from "./lib/password.js";

async function main() {
  const hash = await hashPassword("password123");

  const business = await prisma.business.upsert({
    where: { id: "demo-business" },
    update: {},
    create: {
      id: "demo-business",
      name: "Demo Business",
      features: [...FEATURES],
    },
  });

  const highSt = await prisma.location.upsert({
    where: { businessId_name: { businessId: business.id, name: "High Street" } },
    update: {},
    create: { id: "loc-high-street", name: "High Street", businessId: business.id },
  });

  const mallStore = await prisma.location.upsert({
    where: { businessId_name: { businessId: business.id, name: "Mall Store" } },
    update: {},
    create: { id: "loc-mall-store", name: "Mall Store", businessId: business.id },
  });

  // This repo is public, so the system admin never gets the demo password
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  if (adminPassword && adminPassword.length < 12) throw new Error("SEED_ADMIN_PASSWORD must be at least 12 characters");
  if (adminPassword) {
    await prisma.user.upsert({
      where: { email: "admin@rota.app" },
      update: {},
      create: {
        email: "admin@rota.app",
        passwordHash: await hashPassword(adminPassword),
        firstName: "System",
        lastName: "Admin",
        role: "SYSTEM_ADMIN",
      },
    });
  }

  await prisma.user.upsert({
    where: { email: "manager@rota.app" },
    update: {},
    create: {
      email: "manager@rota.app",
      passwordHash: hash,
      firstName: "Jane",
      lastName: "Manager",
      role: "OWNER",
      businessId: business.id,
    },
  });

  const employees = [
    { email: "alice@rota.app", firstName: "Alice", lastName: "Smith", locationId: highSt.id },
    { email: "bob@rota.app", firstName: "Bob", lastName: "Jones", locationId: highSt.id },
    { email: "charlie@rota.app", firstName: "Charlie", lastName: "Brown", locationId: mallStore.id },
  ];

  for (const emp of employees) {
    await prisma.user.upsert({
      where: { email: emp.email },
      update: { locationId: emp.locationId },
      create: {
        ...emp,
        passwordHash: hash,
        role: "EMPLOYEE",
        businessId: business.id,
      },
    });
  }

  console.log("Seed completed. The demo owner and employees have password: password123");
  if (!adminPassword) console.log("No system admin created. Set SEED_ADMIN_PASSWORD to create admin@rota.app.");
  console.log("Locations: High Street, Mall Store");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
