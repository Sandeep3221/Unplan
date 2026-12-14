import { auth } from "@/lib/auth/server";

function unavailable() {
  return Response.json({ message: "Sign-in is temporarily unavailable." }, { status: 503 });
}

export const { GET, POST, PUT, PATCH, DELETE } = auth?.handler() ?? {
  GET: unavailable, POST: unavailable, PUT: unavailable, PATCH: unavailable, DELETE: unavailable,
};
