import { test } from "node:test";
import assert from "node:assert/strict";
import { createOwner, lifetime } from "./site/owner.mjs";
const connect = { action: "connect", key: "github_pat_unit_test" };
const dispatch = { action: "dispatch", game: "poe1", span: "72" };
test("worker limits dispatches and status requests without returning credentials", async (t) => {
  const calls = [];
  const owner = createOwner(async (url, options) => {
    calls.push({ url, options });
    return Response.json({
      workflow_run_id: 123,
      status: "completed",
      conclusion: "success",
      ignored: connect.key,
    });
  });
  t.after(() => owner({ action: "clear" }));
  assert.deepEqual(await owner(dispatch), { expires: 0 });
  const { expires } = await owner(connect);
  assert.deepEqual(await owner({ action: "state" }), { expires });
  await assert.rejects(owner({ ...dispatch, game: "other" }));
  await assert.rejects(owner({ ...dispatch, span: "all" }));
  await assert.rejects(owner({ action: "status", runId: 123 }));
  assert.equal(calls.length, 0);
  assert.deepEqual(await owner(dispatch), { expires, runId: 123 });
  assert.equal(
    calls[0].url,
    "https://api.github.com/repos/arden3/poe2-exchange/actions/workflows/update.yml/dispatches",
  );
  assert.equal(calls[0].options.redirect, "error");
  assert.equal(calls[0].options.headers.Authorization, "Bearer " + connect.key);
  assert.deepEqual(JSON.parse(calls[0].options.body), {
    ref: "main",
    inputs: { game: "poe1", history: "72" },
  });
  assert.deepEqual(await owner({ action: "status", runId: 123 }), {
    expires,
    status: "completed",
    conclusion: "success",
  });
  await owner({ action: "clear" });
  assert.deepEqual(await owner(dispatch), { expires: 0 });
  assert.equal(calls.length, 2);
});
test("expiry prevents dispatch even when a background timer is delayed", async (t) => {
  let now = 1000;
  t.mock.method(Date, "now", () => now);
  const owner = createOwner(() => assert.fail("expired token used"));
  t.after(() => owner({ action: "clear" }));
  assert.deepEqual(await owner(connect), { expires: now + lifetime });
  now += lifetime;
  assert.deepEqual(await owner(dispatch), { expires: 0 });
});
test("GitHub authentication failure clears access", async (t) => {
  const owner = createOwner(async () => new Response(null, { status: 401 }));
  t.after(() => owner({ action: "clear" }));
  await owner(connect);
  assert.deepEqual(await owner(dispatch), { expires: 0, error: 401 });
  assert.deepEqual(await owner(dispatch), { expires: 0 });
});
