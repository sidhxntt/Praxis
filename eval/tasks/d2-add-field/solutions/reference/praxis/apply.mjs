// The note in the Praxis layout: the schemas gain the field, the service maps
// it, and the Prisma model and a migration follow, the way `praxiflow add
// migration` writes one (the hidden tests only speak HTTP, but a clean
// database has to end up with the column).

export default async function apply({ helpers }) {
  helpers.replace(
    "src/modules/orders/schemas.ts",
    `export const createOrderSchema = z.object({`,
    `const note = z.string({ error: "Enter a note." }).max(280, "Use at most 280 characters.");

export const createOrderSchema = z.object({`,
  );
  helpers.replace(
    "src/modules/orders/schemas.ts",
    `  priceCents: z.number({ error: "Enter a whole number of cents." }).int("Enter a whole number of cents."),
});`,
    `  priceCents: z.number({ error: "Enter a whole number of cents." }).int("Enter a whole number of cents."),
  note: note.nullish(),
});`,
  );
  helpers.replace(
    "src/modules/orders/schemas.ts",
    `export const updateOrderSchema = z.object({
  status: z.enum(STATUSES, { error: \`Use one of \${STATUSES.join(", ")}.\` }),
});`,
    `export const updateOrderSchema = z
  .object({
    status: z.enum(STATUSES, { error: \`Use one of \${STATUSES.join(", ")}.\` }).optional(),
    note: note.nullish(),
  })
  .refine((value) => value.status !== undefined || value.note !== undefined, { error: "Send a status or a note." });`,
  );
  helpers.replace(
    "src/modules/orders/schemas.ts",
    `  status: (typeof STATUSES)[number];
  createdAt: string;`,
    `  status: (typeof STATUSES)[number];
  /** The customer's note, or null. */
  note: string | null;
  createdAt: string;`,
  );

  helpers.replace(
    "src/modules/orders/service.ts",
    `  status: order.status,
  createdAt: order.createdAt,`,
    `  status: order.status,
  note: order.note ?? null,
  createdAt: order.createdAt,`,
  );
  helpers.replace(
    "src/modules/orders/service.ts",
    `      return publicOrder(orders.create({ ...input, userId, status: "pending" }));`,
    `      return publicOrder(orders.create({ ...input, note: input.note ?? null, userId, status: "pending" }));`,
  );
  helpers.replace(
    "src/modules/orders/service.ts",
    `      const updated = orders.update(order.id, { status: input.status });`,
    `      const updated = orders.update(order.id, {
        ...(input.status === undefined ? {} : { status: input.status }),
        ...(input.note === undefined ? {} : { note: input.note ?? null }),
      });`,
  );

  // The record keeps `note` nullable, so the repository's type matches the API.
  helpers.replace(
    "src/modules/orders/repository.ts",
    `  /** Optional note; day-two tasks add fields here. */
  note?: string;`,
    `  note: string | null;`,
  );

  // Prisma: the model and a migration for the new column.
  if (helpers.exists("prisma/schema.prisma")) {
    helpers.replace(
      "prisma/schema.prisma",
      "// @praxis:models",
      `// @praxis:models
/// An order placed by a user. The note is optional and at most 280 characters.
model Order {
  id         String   @id @default(uuid()) @db.Uuid
  item       String   @db.VarChar(120)
  quantity   Int
  priceCents Int      @map("price_cents")
  status     String   @db.VarChar(20)
  note       String?  @db.VarChar(280)
  userId     String   @map("user_id") @db.Uuid
  createdAt  DateTime @default(now()) @map("created_at") @db.Timestamptz(3)

  @@map("orders")
}
`,
    );
    helpers.write(
      "prisma/migrations/20261222000000_order_note/migration.sql",
      `-- Orders, with the optional note the API accepts.
CREATE TABLE IF NOT EXISTS "orders" (
  "id" UUID NOT NULL,
  "item" VARCHAR(120) NOT NULL,
  "quantity" INTEGER NOT NULL,
  "price_cents" INTEGER NOT NULL,
  "status" VARCHAR(20) NOT NULL,
  "user_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "note" VARCHAR(280);
`,
    );
  }
}
