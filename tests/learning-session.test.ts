import test from "node:test";
import assert from "node:assert/strict";
import { accessConfigured, checkPassword, createPasswordHash, createSession, safeLearningPath, sessionSeconds, validSession } from "../src/lib/learning-session";

test("learning password is salted, checked on the server and fails closed", () => {
  const hash = createPasswordHash("test-only-password");
  assert.notEqual(hash, createPasswordHash("test-only-password"));
  assert.ok(checkPassword("test-only-password", hash));
  for (const password of ["wrong", "", "x".repeat(129)]) assert.equal(checkPassword(password, hash), false);
  for (const invalid of [undefined, "", "invalid"]) {
    assert.equal(accessConfigured(invalid), false);
    assert.equal(checkPassword("test-only-password", invalid), false);
    assert.equal(validSession("token", invalid), false);
  }
  assert.throws(() => createPasswordHash(""));
});

test("learning sessions reject tampering, expiry and rotated passwords", () => {
  const hash = createPasswordHash("test-only-password");
  const now = Date.now(), token = createSession(hash, now);
  assert.ok(validSession(token, hash, now));
  assert.equal(validSession(token, hash, now + sessionSeconds * 1000), false);
  assert.equal(validSession(token, hash, now - 1000), false);
  assert.equal(validSession(token.replace(/.$/, token.endsWith("a") ? "b" : "a"), hash, now), false);
  assert.equal(validSession(token, createPasswordHash("test-only-password"), now), false);
  for (const invalid of [undefined, "", "x".repeat(200), "1234567890.nonce.signature"]) assert.equal(validSession(invalid, hash, now), false);
});

test("learning redirects only allow canonical learning routes", () => {
  for (const path of ["/learning/file/unit-test-file-000/", "/learning/folder/unit-test-folder-000/"]) assert.equal(safeLearningPath(path), path);
  assert.equal(safeLearningPath("/learning/abdominal-ultrasound-20260827/"), "/learning/abdominal-ultrasound-20260827/");
  for (const path of [undefined, "//example.com", "https://example.com", "/learning/../", "/learning/%2e%2e/", "/learning/\\evil", "/learning/test/?next=bad", "/learning/\r\n"]) assert.equal(safeLearningPath(path), "/learning/");
});
