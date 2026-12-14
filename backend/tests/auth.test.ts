import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer, type Server } from "node:http";
import test from "node:test";
import { generateKeyPair, exportJWK, SignJWT } from "jose";
import { pino } from "pino";
import { createApp } from "../src/app.ts";

async function listen(server: Server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  return "http://127.0.0.1:" + address.port;
}

test("private routes enforce the Neon signing key, branch, expiry and verified email", async () => {
  const key = await generateKeyPair("EdDSA");
  const jwk = { ...await exportJWK(key.publicKey), alg: "EdDSA", kid: "unit-test" };
  const upstream = createServer((req, res) => {
    assert.equal(req.url, "/auth/.well-known/jwks.json");
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({keys:[jwk]}));
  });
  const origin = await listen(upstream);
  const api = createServer(createApp({ authUrl: origin + "/auth", logger: pino({level:"silent"}),
    corsOrigins: [], checkDatabase: async () => false }));
  try {
    const base = await listen(api);
    const other = await generateKeyPair("EdDSA");
    for (const [issuer, audience, expiry, verified, signingKey, status] of [
      [origin, origin, "5 min", true, key, 503],
      [origin, origin, "5 min", false, key, 403],
      [origin, origin, 1, true, key, 401],
      [origin + "/other", origin, "5 min", true, key, 401],
      [origin, origin + "/other", "5 min", true, key, 401],
      [origin, origin, "5 min", true, other, 401],
    ] as const) {
      const token = await new SignJWT({email:"member@example.test", emailVerified:verified})
        .setSubject("unit-test-member").setIssuer(issuer).setAudience(audience)
        .setExpirationTime(expiry).setProtectedHeader({alg:"EdDSA", kid:"unit-test"}).sign(signingKey.privateKey);
      const result = await fetch(base + "/api/v1/account/me", {headers:{Authorization:"Bearer " + token}});
      assert.equal(result.status, status);
    }
  } finally {
    api.closeAllConnections(); api.close();
    upstream.closeAllConnections(); upstream.close();
  }
});
