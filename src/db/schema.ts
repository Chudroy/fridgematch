import {
  pgTable,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  doublePrecision,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";
import type { RecipeResult } from "@/lib/types";

// -----------------------------------------------------------------------------
// Better Auth Core Tables + FridgeMatch User Extensions
// -----------------------------------------------------------------------------

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  credits: integer("credits").notNull().default(5),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
});

export const accounts = pgTable("accounts", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", {
    withTimezone: true,
  }),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at", {
    withTimezone: true,
  }),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const verifications = pgTable("verifications", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// -----------------------------------------------------------------------------
// FridgeMatch Application Tables
// -----------------------------------------------------------------------------

export const searchCache = pgTable(
  "search_cache",
  {
    cacheKey: text("cache_key").primaryKey(),
    normalizedIngredients: jsonb("normalized_ingredients")
      .$type<string[]>()
      .notNull(),
    dietaryFilters: jsonb("dietary_filters").$type<string[]>().notNull(),
    results: jsonb("results").$type<RecipeResult[]>().notNull(),
    sourceProvider: text("source_provider").notNull(),
    aiProvider: text("ai_provider").notNull().default("openai"),
    hitCount: integer("hit_count").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("search_cache_expires_at_idx").on(table.expiresAt)]
);

export const savedRecipes = pgTable(
  "saved_recipes",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    recipeUrl: text("recipe_url").notNull(),
    title: text("title").notNull(),
    sourceDomain: text("source_domain").notNull(),
    rating: doublePrecision("rating"),
    cookTime: text("cook_time"),
    matchedIngredients: jsonb("matched_ingredients")
      .$type<string[]>()
      .notNull()
      .default([]),
    missingIngredients: jsonb("missing_ingredients")
      .$type<string[]>()
      .notNull()
      .default([]),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("saved_recipes_user_url_unique").on(
      table.userId,
      table.recipeUrl
    ),
    index("saved_recipes_user_id_idx").on(table.userId),
  ]
);

export const stripeEvents = pgTable("stripe_events", {
  eventId: text("event_id").primaryKey(),
  eventType: text("event_type").notNull(),
  userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
  creditsAdded: integer("credits_added").notNull().default(0),
  processedAt: timestamp("processed_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const rateLimits = pgTable(
  "rate_limits",
  {
    id: text("id").primaryKey(),
    ipHash: text("ip_hash").notNull(),
    windowTimestamp: timestamp("window_timestamp", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("rate_limits_ip_window_idx").on(table.ipHash, table.windowTimestamp),
  ]
);

export const schema = {
  users,
  sessions,
  accounts,
  verifications,
  searchCache,
  savedRecipes,
  stripeEvents,
  rateLimits,
};
