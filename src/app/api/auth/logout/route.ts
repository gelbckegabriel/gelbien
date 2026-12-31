import { fromAnotherSite } from "@/server/context";
import { clearSession } from "@/server/session";

/**
 * Signs out of this browser. The login is only kept in its cookie, so with that gone it's over. Google isn't told:
 * revoking the token there takes the app's access away as a whole, which would sign out the user's other devices too.
 */
export async function POST(request: Request) {
  if (fromAnotherSite(request)) return Response.json({ error: "Bad request" }, { status: 400 });
  await clearSession();
  return Response.json({ ok: true });
}
