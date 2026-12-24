import { createOwner } from "./owner.mjs";
const command = createOwner();
self.onconnect = ({ ports: [port] }) => {
  port.onmessage = async ({ data: { id, params } }) => {
    try {
      port.postMessage({ id, result: await command(params) });
    } catch {
      port.postMessage({ id, failed: true });
    }
  };
};
