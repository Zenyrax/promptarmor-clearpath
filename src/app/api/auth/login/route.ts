import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { jsonError, parseJsonBody } from "@/lib/http";
import { verifyPassword } from "@/lib/password";
import { createSession } from "@/lib/session";

const loginSchema = z.object({
  email: z
    .string("Email is required.")
    .trim()
    .toLowerCase()
    .pipe(z.email("Enter a valid email address.").max(254)),
  password: z
    .string("Password is required.")
    .min(1, "Password is required.")
    .max(1024),
});

export async function POST(request: Request) {
  const { data, error } = await parseJsonBody(request, loginSchema);
  if (error) return error;

  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.email, data.email))
    .limit(1);

  const valid = await verifyPassword(user?.passwordHash, data.password);
  if (!user || !valid) {
    // Same message for unknown email and wrong password.
    return jsonError(401, "Incorrect email or password.");
  }

  await createSession({ userId: user.id, role: user.role });
  return Response.json({
    user: { email: user.email, name: user.name, role: user.role },
  });
}
