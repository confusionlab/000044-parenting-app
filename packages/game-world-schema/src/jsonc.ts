import { parse } from "jsonc-parser";
import { z } from "zod";

export function parseJsoncDocument<T>(source: string, schema: z.ZodType<T>): T {
  const parsed = parse(source);
  return schema.parse(parsed);
}
