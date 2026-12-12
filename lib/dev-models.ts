import mongoose, { type Schema } from "mongoose";

/**
 * Development only: when a model file is edited, Next re-runs it with a new
 * schema, but Mongoose still holds the model compiled from the old one and
 * silently drops the new fields. Drop that stale model so the new schema is
 * used without restarting the dev server. Production never re-runs models.
 */
export function dropStaleModel(name: string, schema: Schema) {
  if (process.env.NODE_ENV === "production") return;
  const existing = mongoose.models[name];
  if (existing && existing.schema !== schema) mongoose.deleteModel(name);
}
