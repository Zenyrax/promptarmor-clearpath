import "server-only";
import { z } from "zod";

export function jsonError(status: number, message: string, details?: unknown) {
  return Response.json(
    details === undefined ? { error: message } : { error: message, details },
    { status },
  );
}

type ParseResult<T> =
  | { data: T; error?: undefined }
  | { data?: undefined; error: Response };

/** Reads and validates a JSON request body, or returns a 400 to send back. */
export async function parseJsonBody<T extends z.ZodType>(
  request: Request,
  schema: T,
): Promise<ParseResult<z.infer<T>>> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return { error: jsonError(400, "Request body must be valid JSON.") };
  }

  const result = schema.safeParse(body);
  if (!result.success) {
    return {
      error: jsonError(
        400,
        result.error.issues[0]?.message ?? "Invalid request.",
        z.flattenError(result.error).fieldErrors,
      ),
    };
  }
  return { data: result.data };
}
