// A made-up café with a few weeks of rotas, for Apple's App Review (and screenshots). Run it again to
// start the demo afresh, with dates moved up to today:
//
//   DATABASE_URL="<the database's URL>" npm run demo:seed
//
// It prints three logins (owner, store manager, staff member) sharing one password. That's random each
// run unless DEMO_PASSWORD is set. This repo is public, so no password is ever written here.
import crypto from "crypto";
import prisma from "../lib/db.js";
import { hashPassword } from "../lib/password.js";
import { ukNow } from "../lib/ukTime.js";
import { deleteBusiness } from "../services/business.service.js";

const BUSINESS_ID = "app-review-demo";
const BUSINESS_NAME = "Northside Café";

const DAY = 86_400_000;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY);

// A UK wall-clock time on a day, as an instant
function ukInstant(day: Date, time: string) {
  const guess = new Date(`${iso(day)}T${time}:00Z`);
  const { day: d, minutes } = ukNow(guess);
  const wall = new Date(`${d}T00:00:00Z`).getTime() + minutes * 60_000;
  return new Date(guess.getTime() - (wall - guess.getTime()));
}

async function main() {
  const password = process.env.DEMO_PASSWORD || `Demo-${crypto.randomBytes(4).toString("hex")}-${crypto.randomBytes(4).toString("hex")}`;
  if (password.length < 8) throw new Error("DEMO_PASSWORD must be at least 8 characters");
  const loginHash = await hashPassword(password);
  // Everyone else gets a password nobody knows
  const unusable = await hashPassword(crypto.randomBytes(24).toString("hex"));

  const existing = await prisma.business.findUnique({ where: { id: BUSINESS_ID } });
  if (existing) await deleteBusiness(BUSINESS_ID, existing.name);

  const business = await prisma.business.create({ data: { id: BUSINESS_ID, name: BUSINESS_NAME, rotaWeeks: 2 } });
  const market = await prisma.location.create({
    data: { name: "Market Street", businessId: business.id, staffTargets: [3, 3, 3, 3, 4, 5, 4], weeklyBudgetPence: 240_000 },
  });
  const river = await prisma.location.create({
    data: { name: "Riverside", businessId: business.id, staffTargets: [2, 2, 2, 2, 3, 4, 3], weeklyBudgetPence: 160_000 },
  });
  const cat = async (name: string, color: string, locationId: string) => prisma.category.create({ data: { name, color, businessId: business.id, locationId } });
  const marketBarista = await cat("Barista", "#6366F1", market.id);
  const marketKitchen = await cat("Kitchen", "#F59E0B", market.id);
  const riverBarista = await cat("Barista", "#6366F1", river.id);
  const riverFloor = await cat("Floor", "#10B981", river.id);

  for (const [name, startTime, endTime] of [
    ["Open", "07:00", "15:00"],
    ["Mid", "09:00", "17:00"],
    ["Close", "12:00", "20:00"],
  ]) {
    await prisma.shiftTemplate.create({ data: { name, startTime, endTime, businessId: business.id } });
  }

  type Person = { first: string; last: string; email: string; role: "OWNER" | "MANAGER" | "EMPLOYEE"; loc?: string; catId?: string; assistant?: boolean; login?: boolean; pence?: number };
  const people: Person[] = [
    { first: "Sam", last: "Patel", email: "demo.owner@example.com", role: "OWNER", login: true },
    { first: "Olivia", last: "Hughes", email: "demo.manager@example.com", role: "MANAGER", loc: market.id, login: true, pence: 1450 },
    { first: "Mia", last: "Clarke", email: "demo.staff@example.com", role: "EMPLOYEE", loc: market.id, catId: marketBarista.id, login: true, pence: 1221 },
    { first: "Jordan", last: "Lee", email: "jordan.lee@example.com", role: "EMPLOYEE", loc: river.id, catId: riverBarista.id, assistant: true, pence: 1300 },
    { first: "Noah", last: "Ahmed", email: "noah.ahmed@example.com", role: "EMPLOYEE", loc: market.id, catId: marketBarista.id, pence: 1221 },
    { first: "Ella", last: "Wright", email: "ella.wright@example.com", role: "EMPLOYEE", loc: market.id, catId: marketKitchen.id, pence: 1250 },
    { first: "Leo", last: "Murphy", email: "leo.murphy@example.com", role: "EMPLOYEE", loc: market.id, catId: marketKitchen.id, pence: 1221 },
    { first: "Grace", last: "Evans", email: "grace.evans@example.com", role: "EMPLOYEE", loc: market.id, catId: marketBarista.id, pence: 1221 },
    { first: "Harry", last: "Khan", email: "harry.khan@example.com", role: "EMPLOYEE", loc: river.id, catId: riverFloor.id, pence: 1221 },
    { first: "Ava", last: "Robinson", email: "ava.robinson@example.com", role: "EMPLOYEE", loc: river.id, catId: riverBarista.id, pence: 1221 },
    { first: "Oscar", last: "Bennett", email: "oscar.bennett@example.com", role: "EMPLOYEE", loc: river.id, catId: riverFloor.id, pence: 1221 },
  ];
  const taken = await prisma.user.findFirst({ where: { email: { in: people.map((p) => p.email) } }, select: { email: true } });
  if (taken) throw new Error(`${taken.email} already belongs to someone outside the demo business`);

  const today = ukNow().start;
  const yearStart = new Date(`${iso(today).slice(0, 4)}-01-01T00:00:00Z`);
  const users: Record<string, { id: string; loc: string | null }> = {};
  for (const p of people) {
    const u = await prisma.user.create({
      data: {
        email: p.email,
        passwordHash: p.login ? loginHash : unusable,
        firstName: p.first,
        lastName: p.last,
        role: p.role,
        isAssistantManager: !!p.assistant,
        businessId: business.id,
        locationId: p.loc ?? null,
        categoryId: p.catId ?? null,
        phone: p.login ? null : "07700 900" + String(100 + Object.keys(users).length * 7).slice(-3),
        ...(p.pence && { payRates: { create: { pencePerHour: p.pence, effectiveFrom: yearStart } } }),
      },
    });
    users[p.first] = { id: u.id, loc: p.loc ?? null };
  }

  // Rotas: the last two weeks and the next two, all published
  const dow = (today.getUTCDay() + 6) % 7;
  const thisMonday = addDays(today, -dow);
  const weekly: Record<string, ([string, string] | [])[]> = {
    // Monday first; empty means a day off
    Mia: [["09:00", "17:00"], [], ["07:00", "15:00"], ["12:00", "20:00"], [], ["09:00", "17:00"], ["08:00", "14:00"]],
    Olivia: [["07:00", "15:00"], ["07:00", "15:00"], [], ["09:00", "17:00"], ["07:00", "15:00"], ["09:00", "17:00"], []],
    Noah: [["12:00", "20:00"], ["12:00", "20:00"], ["12:00", "20:00"], [], ["12:00", "20:00"], [], ["10:00", "16:00"]],
    Ella: [["07:00", "15:00"], ["09:00", "17:00"], ["09:00", "17:00"], ["07:00", "15:00"], [], ["07:00", "15:00"], []],
    Leo: [[], ["12:00", "20:00"], ["12:00", "20:00"], ["12:00", "20:00"], ["12:00", "20:00"], ["12:00", "20:00"], []],
    Grace: [[], ["07:00", "15:00"], [], ["07:00", "15:00"], ["09:00", "17:00"], ["12:00", "20:00"], ["10:00", "16:00"]],
    Jordan: [["07:00", "15:00"], ["07:00", "15:00"], ["07:00", "15:00"], [], ["07:00", "15:00"], ["09:00", "17:00"], []],
    Harry: [["12:00", "20:00"], [], ["12:00", "20:00"], ["12:00", "20:00"], ["12:00", "20:00"], [], ["10:00", "16:00"]],
    Ava: [[], ["09:00", "17:00"], ["09:00", "17:00"], ["09:00", "17:00"], [], ["07:00", "15:00"], ["10:00", "16:00"]],
    Oscar: [["09:00", "17:00"], ["12:00", "20:00"], [], ["12:00", "20:00"], ["12:00", "20:00"], ["12:00", "20:00"], []],
  };
  const stores = [
    { loc: market, team: ["Mia", "Olivia", "Noah", "Ella", "Leo", "Grace"] },
    { loc: river, team: ["Jordan", "Harry", "Ava", "Oscar"] },
  ];
  const shiftsOf: Record<string, { id: string; date: Date; startTime: string; endTime: string; loc: string }[]> = {};
  const open: { rotaId: string; loc: string; date: Date; startTime: string; endTime: string }[] = [];
  for (const { loc, team } of stores) {
    for (const start of [addDays(thisMonday, -14), thisMonday]) {
      const rota = await prisma.rota.create({
        data: { businessId: business.id, locationId: loc.id, startDate: start, endDate: addDays(start, 13), status: "PUBLISHED" },
      });
      for (let i = 0; i < 14; i++) {
        const date = addDays(start, i);
        for (const name of team) {
          const slot = weekly[name][i % 7];
          if (slot.length === 0) continue;
          const s = await prisma.shift.create({
            data: { rotaId: rota.id, userId: users[name].id, date, startTime: slot[0], endTime: slot[1], location: loc.name },
          });
          (shiftsOf[name] ??= []).push({ id: s.id, date, startTime: slot[0], endTime: slot[1], loc: loc.id });
        }
        // A few open shifts coming up, for the shift pot
        if (date > today && [1, 4, 9].includes(i) && start.getTime() === thisMonday.getTime()) {
          open.push({ rotaId: rota.id, loc: loc.name, date, startTime: i === 4 ? "16:00" : "11:00", endTime: i === 4 ? "20:00" : "15:00" });
        }
      }
    }
  }
  // The next fortnight at Market Street, still being planned, for the rota builder
  const draft = await prisma.rota.create({
    data: { id: `${BUSINESS_ID}-draft`, businessId: business.id, locationId: market.id, startDate: addDays(thisMonday, 14), endDate: addDays(thisMonday, 27) },
  });
  for (let i = 0; i < 14; i++) {
    for (const name of stores[0].team) {
      const slot = weekly[name][(i + 1) % 7];
      if (slot.length === 0) continue;
      await prisma.shift.create({ data: { rotaId: draft.id, userId: users[name].id, date: addDays(draft.startDate, i), startTime: slot[0], endTime: slot[1], location: market.name } });
    }
  }
  for (const o of open) {
    await prisma.shift.create({ data: { rotaId: o.rotaId, date: o.date, startTime: o.startTime, endTime: o.endTime, location: o.loc, status: "AVAILABLE", notes: "Extra cover for a busy day" } });
  }

  // Hours: approved up to last Sunday, waiting for approval since then
  const nowMinutes = ukNow().minutes;
  const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  for (const [name, shifts] of Object.entries(shiftsOf)) {
    for (const s of shifts) {
      const done = s.date < today || (s.date.getTime() === today.getTime() && toMin(s.endTime) <= nowMinutes);
      if (!done) continue;
      const late = (s.id.charCodeAt(s.id.length - 1) % 4) - 1; // a minute or two either way
      const approved = s.date < thisMonday;
      await prisma.timeEntry.create({
        data: {
          userId: users[name].id,
          shiftId: s.id,
          locationId: s.loc,
          clockIn: new Date(ukInstant(s.date, s.startTime).getTime() + late * 60_000),
          clockOut: ukInstant(s.date, s.endTime),
          breakMinutes: toMin(s.endTime) - toMin(s.startTime) >= 360 ? 30 : 0,
          status: approved ? "APPROVED" : "PENDING",
          ...(approved && { approvedById: users.Olivia.id, approvedAt: addDays(s.date, 1) }),
        },
      });
    }
  }

  // Holidays: one each way for the staff login, and a request waiting for the manager
  const next = (name: string, after: number) => shiftsOf[name].find((s) => s.date >= addDays(today, after))!;
  const miaOff = next("Mia", 8);
  await prisma.holidayRequest.create({ data: { userId: users.Mia.id, date: miaOff.date, shiftId: miaOff.id, reason: "Family wedding", status: "APPROVED" } });
  const noahOff = next("Noah", 3);
  await prisma.holidayRequest.create({ data: { userId: users.Noah.id, date: noahOff.date, shiftId: noahOff.id, reason: "Dentist appointment", status: "PENDING" } });
  const ellaOff = next("Ella", 5);
  await prisma.holidayRequest.create({ data: { userId: users.Ella.id, date: ellaOff.date, shiftId: ellaOff.id, status: "PENDING" } });
  const graceOff = next("Grace", 2);
  await prisma.holidayRequest.create({ data: { userId: users.Grace.id, date: graceOff.date, shiftId: graceOff.id, reason: "Away for the weekend", status: "APPROVED" } });

  // A shift Leo would like someone to take
  await prisma.swapRequest.create({ data: { shiftId: next("Leo", 2).id, requesterId: users.Leo.id } });

  // When the staff login can and can't work
  await prisma.availability.createMany({
    data: [
      { userId: users.Mia.id, dayOfWeek: 1, kind: "UNAVAILABLE", note: "College" },
      { userId: users.Mia.id, dayOfWeek: 4, kind: "ONLY", startTime: "09:00", endTime: "17:00" },
      { userId: users.Noah.id, dayOfWeek: 6, kind: "ONLY", startTime: "10:00", endTime: "16:00" },
    ],
  });

  await prisma.notification.createMany({
    data: [
      { userId: users.Mia.id, title: "New rota published", body: `Your shifts for the next two weeks at Market Street are ready.`, data: { type: "ROTA_PUBLISHED" }, createdAt: addDays(thisMonday, -3) },
      { userId: users.Mia.id, title: "Holiday approved", body: "Olivia approved your day off.", data: { type: "HOLIDAY_APPROVED" }, read: false },
      { userId: users.Olivia.id, title: "Holiday request", body: "Noah Ahmed asked for a day off.", data: { type: "HOLIDAY_REQUEST" } },
      { userId: users.Sam.id, title: "Holiday request", body: "Ella Wright asked for a day off.", data: { type: "HOLIDAY_REQUEST" } },
    ],
  });

  console.log(`\n${BUSINESS_NAME} is ready, with rotas from ${iso(addDays(thisMonday, -14))} to ${iso(addDays(thisMonday, 13))}.\n`);
  console.log("Logins for App Review (all three share the password):");
  console.log("  Owner:          demo.owner@example.com");
  console.log("  Store manager:  demo.manager@example.com");
  console.log("  Staff member:   demo.staff@example.com");
  console.log(`  Password:       ${password}\n`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
