import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

function loadAccount(tokenResult) {
  const requests = [];
  const profile = { onboardingComplete: false, username: null };
  const source = readFileSync("src/services/account.ts", "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exports = {};
  const authClient = {
    getSession() {
      throw Error("A session token must never be used as an API JWT.");
    },
    async token() { return tokenResult; },
  };
  vm.runInNewContext(compiled, {
    exports,
    require(name) {
      if (name === "@/lib/auth/client") return { authClient };
      if (name === "@/lib/api") return { apiBaseUrl: "https://api.example.test/api/v1" };
      throw Error("Unexpected import " + name);
    },
    async fetch(url, options) {
      requests.push({ url, options });
      return { ok: true, json: async () => ({ success: true, data: profile }) };
    },
  });
  return { account: exports.account, requests, profile };
}

test("API uses the dedicated JWT and returns incomplete profiles for onboarding", async () => {
  const { account, requests, profile } = loadAccount({ data: { token: "signed.api.jwt" }, error: null });
  assert.equal(await account("/me"), profile);
  assert.equal(profile.onboardingComplete, false);
  assert.equal(requests[0].url, "https://api.example.test/api/v1/account/me");
  assert.equal(requests[0].options.headers.Authorization, "Bearer signed.api.jwt");
  assert.equal(requests[0].options.credentials, "omit");
  assert.equal(requests[0].options.cache, "no-store");
});

test("missing, opaque or failed JWT responses never reach the application API", async () => {
  for (const result of [
    { data: null, error: null },
    { data: { token: "opaque-session-token" }, error: null },
    { data: { token: "signed.api.jwt" }, error: { status: 401 } },
  ]) {
    const { account, requests } = loadAccount(result);
    await assert.rejects(account("/me"), /Your session is unavailable/);
    assert.equal(requests.length, 0);
  }
});

test("Discover redirects an incomplete profile to onboarding", async () => {
  const source = readFileSync("src/components/features/member-page.tsx", "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const redirects = [];
  const exports = {};
  let effect;
  vm.runInNewContext(compiled, {
    exports,
    require(name) {
      if (name === "react") return {
        useState: initial => [initial, () => {}],
        useEffect: callback => { effect = callback; },
      };
      if (name === "react/jsx-runtime") return { jsx: () => null, jsxs: () => null };
      if (name === "next/navigation") return { useRouter: () => ({ replace: path => redirects.push(path) }) };
      if (name === "@/services/account") return { account: async () => ({ onboardingComplete: false }) };
      return {};
    },
  });
  exports.MemberPage({ section: "discover" });
  const cleanup = effect();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(redirects, ["/onboarding"]);
  cleanup();
});
