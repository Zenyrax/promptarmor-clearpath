import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users, type UserRole } from "@/db/schema";
import { jsonError } from "./http";
import { getSession } from "./session";

export type CurrentUser = {
  id: string;
  email: string;
  name: string;
  role: UserRole;
};

/**
 * The signed-in user, or null. The role comes from the database rather than
 * the cookie, so a deleted user or a changed role takes effect immediately.
 */
export const getOptionalUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await getSession();
  if (!session) return null;

  const [user] = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      role: users.role,
    })
    .from(users)
    .where(eq(users.id, session.userId))
    .limit(1);

  return user ?? null;
});

/** For pages: sends signed-out visitors to the login page. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getOptionalUser();
  if (!user) redirect("/login");
  return user;
}

/** For pages only one role may open: everyone else goes back to the table. */
export async function requireRole(role: UserRole): Promise<CurrentUser> {
  const user = await requireUser();
  if (user.role !== role) redirect("/reviews");
  return user;
}

type ApiAuthResult =
  | { user: CurrentUser; error?: undefined }
  | { user?: undefined; error: Response };

/** For route handlers: returns the user, or a 401/403 response to send back. */
export async function authenticateRequest(options?: {
  role?: UserRole;
}): Promise<ApiAuthResult> {
  const user = await getOptionalUser();
  if (!user) {
    return { error: jsonError(401, "You must be signed in.") };
  }
  if (options?.role && user.role !== options.role) {
    return { error: jsonError(403, "Your role cannot do this.") };
  }
  return { user };
}
