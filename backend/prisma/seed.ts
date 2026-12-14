import "dotenv/config";
import { createPrismaClient } from "../src/lib/prisma.ts";

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
const db = createPrismaClient(process.env.DATABASE_URL);
const locations = [
  ["Kalimpong", "Kalimpong"],
  ["Darjeeling", "Darjeeling"],
  ["Kurseong", "Darjeeling"],
  ["Mirik", "Darjeeling"],
  ["Siliguri", "Darjeeling"],
];
const interests = [
  "Biking",
  "Trekking",
  "Music",
  "Camping",
  "Photography",
  "Travel",
  "Sports",
  "Fitness",
  "Technology",
  "Food",
  "Volunteering",
  "Social meetups",
];
const categories = [
  {
    name: "Biking",
    slug: "biking",
    description: "Morning road climbs, gravel loops, and casual group cycling.",
    displayOrder: 1,
  },
  {
    name: "Adventure",
    slug: "adventure",
    description: "Ridge hikes, forest treks, camping trips, and outdoor exploration.",
    displayOrder: 2,
  },
  {
    name: "Music",
    slug: "music",
    description: "Acoustic veranda jams, listening circles, and open sessions.",
    displayOrder: 3,
  },
  {
    name: "Sports",
    slug: "sports",
    description: "Pickup football, badminton, running clubs, and outdoor games.",
    displayOrder: 4,
  },
  {
    name: "Social meetups",
    slug: "social-meetups",
    description: "Coffee chats, book exchanges, and casual neighborhood gatherings.",
    displayOrder: 5,
  },
  {
    name: "Photography",
    slug: "photography",
    description: "Golden-hour photo walks, street studies, and camera meetups.",
    displayOrder: 6,
  },
  {
    name: "Travel",
    slug: "travel",
    description: "Day trips, heritage walks, and weekend carpools to nearby towns.",
    displayOrder: 7,
  },
  {
    name: "Food",
    slug: "food",
    description: "Local tea tastings, market walks, and shared community meals.",
    displayOrder: 8,
  },
  {
    name: "Workshops",
    slug: "workshops",
    description: "Hands-on sketching, craft sessions, and peer skill sharing.",
    displayOrder: 9,
  },
  {
    name: "Local events",
    slug: "local-events",
    description: "Neighborhood screenings, flea markets, and cultural evenings.",
    displayOrder: 10,
  },
  {
    name: "Volunteering",
    slug: "volunteering",
    description: "Trail cleanups, community drives, and local civic projects.",
    displayOrder: 11,
  },
];

try {
  await db.$transaction([
    ...locations.map(([name, district]) => {
      const place = { name, district, state: "West Bengal", country: "India" };
      return db.location.upsert({
        where: { name_district_state_country: place },
        create: place,
        update: {},
      });
    }),
    ...interests.map((name) => {
      const slug = name.toLowerCase().replaceAll(" ", "-");
      return db.interest.upsert({
        where: { slug },
        create: { name, slug },
        update: { name },
      });
    }),
    ...categories.map((category) =>
      db.category.upsert({
        where: { slug: category.slug },
        create: { ...category, isActive: true },
        update: {
          name: category.name,
          description: category.description,
          displayOrder: category.displayOrder,
          isActive: true,
        },
      })
    ),
  ]);
} finally {
  await db.$disconnect();
}
