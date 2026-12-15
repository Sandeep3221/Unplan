import { club, first, publicProfile } from "../../../../data";

// Server-rendered fixture pages use this loopback endpoint. Browser requests
// for account state are supplied by Playwright, and have no server-side provider.
export async function GET(_request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const key = (await params).path.join("/");
  const data = key === "experiences/forest-ride" ? first
    : key === "communities/foothills-cycling" ? club
    : key === "users/ananya" ? publicProfile
    : null;
  return data
    ? Response.json({ success: true, data })
    : Response.json({ success: false }, { status: 404 });
}
