import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";

export const fail = (status: 400 | 401 | 403 | 404 | 409 | 422, message: string) =>
  new HTTPException(status, { message });

/** Lê e valida o corpo JSON. Dados inválidos viram 400. */
export async function readBody<T extends z.ZodType>(c: Context, schema: T): Promise<z.infer<T>> {
  const raw: unknown = await c.req.json().catch(() => undefined);
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw fail(400, `Dados inválidos: ${issue?.path.join(".") || "corpo"}`);
  }
  return parsed.data;
}

/** Um id malformado é tratado como inexistente. */
export function uuidParam(c: Context, name: string): string {
  const parsed = z.guid().safeParse(c.req.param(name));
  if (!parsed.success) throw fail(404, "Não encontrado");
  return parsed.data;
}

export const nameField = z.string().trim().min(1).max(60);
