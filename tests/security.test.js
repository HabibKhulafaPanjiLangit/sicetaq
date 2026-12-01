import test from "node:test";
import assert from "node:assert/strict";
import { hashSecret, HttpError, requireSameOrigin, verifySecret, verifySetupToken } from "../lib/server.js";

test("secret hashes verify without storing plaintext", async () => {
  const secret = "012345";
  const encoded = await hashSecret(secret);
  assert.notEqual(encoded, secret);
  assert.match(encoded, /^scrypt\$32768\$/);
  assert.equal(await verifySecret(secret, encoded), true);
  assert.equal(await verifySecret("wrong", encoded), false);
  assert.equal(await verifySecret(secret, "invalid"), false);
});

test("setup token must be configured and compared exactly", () => {
  const original = process.env.SICETAQ_SETUP_TOKEN;
  try {
    delete process.env.SICETAQ_SETUP_TOKEN;
    assert.throws(() => verifySetupToken("guess"), (error) => error instanceof HttpError && error.status === 503);
    process.env.SICETAQ_SETUP_TOKEN = "a".repeat(32);
    assert.equal(verifySetupToken("a".repeat(32)), true);
    assert.equal(verifySetupToken("b".repeat(32)), false);
  } finally {
    if (original === undefined) delete process.env.SICETAQ_SETUP_TOKEN;
    else process.env.SICETAQ_SETUP_TOKEN = original;
  }
});

test("mutating requests reject cross-origin origins", () => {
  assert.throws(
    () => requireSameOrigin({ headers: { origin: "https://attacker.example", host: "sicetaq.example" } }),
    (error) => error instanceof HttpError && error.status === 403
  );
  assert.doesNotThrow(() => requireSameOrigin({
    headers: { origin: "https://sicetaq.example", host: "sicetaq.example" }
  }));
});
