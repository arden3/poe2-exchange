import { test } from "node:test";
import assert from "node:assert/strict";
import { seal, unlock } from "./site/vault.mjs";

test("encrypted browser record requires the original passphrase", async () => {
  const token = "github_pat_dashboard_test",
    phrase = "testing-only-separate-passphrase";
  const raw = await seal(token, "phrase", phrase);
  assert.ok(!raw.includes(token) && !raw.includes(phrase));
  assert.equal(await unlock(raw, phrase), token);
  await assert.rejects(unlock(raw, "wrong"));
  await assert.rejects(seal(token, "phrase", "short"));
  const a = JSON.parse(raw),
    b = JSON.parse(await seal(token, "phrase", phrase));
  for (const field of ["salt", "iv", "data"])
    assert.notEqual(a[field], b[field]);
  await assert.rejects(unlock(JSON.stringify({ ...a, data: b.data }), phrase));
});
test("unsupported record formats fail closed", async () => {
  await assert.rejects(unlock('{"mode":"plaintext"}', "test"));
});
