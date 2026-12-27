/**
 * Resolves the string ID from a Mongoose document that may have been
 * serialised with either toJSON transform (_id → id) or without it (_id).
 * Use this anywhere you need the string ID of a conversation or message.
 */
export function resolveId(obj: any): string {
  return (obj?.id || obj?._id || "").toString()
}