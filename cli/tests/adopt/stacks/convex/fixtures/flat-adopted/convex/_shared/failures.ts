import { ConvexError } from "convex/values";

export type Code = "SIGN_IN" | "NOT_YOURS" | "NOT_FOUND" | "ON_LOAN" | "BAD_INPUT";

export const fail = (code: Code, message: string) => new ConvexError({ code, message });
