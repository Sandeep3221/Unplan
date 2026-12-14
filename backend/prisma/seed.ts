import "dotenv/config";
import { createPrismaClient } from "../src/lib/prisma.ts";

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
const db = createPrismaClient(process.env.DATABASE_URL);
const locations = [
  ["Kalimpong", "Kalimpong"], ["Darjeeling", "Darjeeling"], ["Kurseong", "Darjeeling"],
  ["Mirik", "Darjeeling"], ["Siliguri", "Darjeeling"],
];
const interests = ["Biking", "Trekking", "Music", "Camping", "Photography", "Travel",
  "Sports", "Fitness", "Technology", "Food", "Volunteering", "Social meetups"];
try {
  await db.$transaction([
    ...locations.map(([name, district]) => {
      const place = { name, district, state: "West Bengal", country: "India" };
      return db.location.upsert({ where: { name_district_state_country: place }, create: place, update: {} });
    }),
    ...interests.map((name) => {
      const slug = name.toLowerCase().replaceAll(" ", "-");
      return db.interest.upsert({ where: { slug }, create: { name, slug }, update: { name } });
    }),
  ]);
} finally {
  await db.$disconnect();
}
