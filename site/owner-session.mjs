import { createOwner } from "./owner.mjs";
const storage = "poe2-exchange-owner-worker-v1";
const temporary = createOwner();
let worker;
// A cached page must not restore a page-only credential on Back.
window.addEventListener("pagehide", () => {
  temporary({ action: "clear" });
  worker?.port.close();
  worker = null;
});
function forget() {
  worker?.port.close();
  worker = null;
  try {
    sessionStorage.removeItem(storage);
  } catch {}
}
function open(name) {
  const client = new SharedWorker(
    new URL("./owner-worker.mjs", import.meta.url),
    { name, type: "module", extendedLifetime: true },
  );
  const pending = new Map();
  client.port.onmessage = ({ data }) => pending.get(data.id)?.(data);
  client.onerror = () => {
    for (const finish of pending.values()) finish({ failed: true });
  };
  client.send = (params) =>
    new Promise((resolve, reject) => {
      const id = crypto.randomUUID();
      const timer = setTimeout(
        () => finish({ failed: true }),
        ["dispatch", "status"].includes(params.action) ? 30000 : 5000,
      );
      function finish({ result, failed }) {
        pending.delete(id);
        clearTimeout(timer);
        if (failed)
          reject(
            Error(
              "Owner session unavailable. Check GitHub Actions before retrying an update.",
            ),
          );
        else resolve(result);
      }
      pending.set(id, finish);
      client.port.postMessage({ id, params });
    });
  return client;
}
export function canRemember() {
  try {
    return !!(
      window.SharedWorker &&
      crypto.randomUUID &&
      window.sessionStorage
    );
  } catch {
    return false;
  }
}
export async function owner(params) {
  if (params.action === "connect" && params.remember) {
    const name = crypto.randomUUID();
    try {
      worker = open(name);
      await worker.send({ action: "state" });
      sessionStorage.setItem(storage, name);
      return await worker.send(params);
    } catch {
      forget();
      throw Error(
        "This browser couldn't remember the session. Try connecting without Remember.",
      );
    }
  }
  if (!worker && params.action === "state" && canRemember()) {
    const name = sessionStorage.getItem(storage);
    if (name && /^[a-f0-9-]{36}$/.test(name)) {
      try {
        worker = open(name);
        await worker.send({ action: "state" });
      } catch {
        forget();
      }
    }
  }
  const result = await (worker ? worker.send(params) : temporary(params));
  if (!result.expires) forget();
  return { ...result, remembered: !!worker };
}
