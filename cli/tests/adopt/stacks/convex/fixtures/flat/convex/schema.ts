import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  tools: defineTable({
    ownerId: v.string(),
    name: v.string(),
    dailyFee: v.number(),
    retired: v.boolean(),
  })
    .index("by_owner", ["ownerId"])
    .index("by_name", ["name"]),
  loans: defineTable({
    toolId: v.id("tools"),
    borrowerId: v.string(),
    days: v.number(),
    fee: v.number(),
    dueAt: v.number(),
    returnedAt: v.optional(v.number()),
    late: v.optional(v.boolean()),
  })
    .index("by_borrower", ["borrowerId"])
    .index("by_tool", ["toolId"]),
  memberNotes: defineTable({
    memberId: v.string(),
    text: v.string(),
  }).index("by_member", ["memberId"]),
});
