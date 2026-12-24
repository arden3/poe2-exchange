// One encrypted record for both games. The wrapping secret is never persisted here.
export const vaultId = "poe2-exchange-owner-vault-v1";
const text = new TextEncoder();
const random = (n) => crypto.getRandomValues(new Uint8Array(n));
const encode = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const decode = (str) => Uint8Array.from(atob(str), (c) => c.charCodeAt(0));
export function savedMode() {
  try {
    if (!canSave()) return "";
    const record = localStorage.getItem(vaultId);
    if (!record) return "";
    const mode = JSON.parse(record).mode;
    return ["passkey", "phrase"].includes(mode) ? mode : "invalid";
  } catch {
    return "invalid";
  }
}
export function canSave() {
  try {
    return !!(crypto.subtle && window.localStorage);
  } catch {
    return false;
  }
}
async function passkey(record, create) {
  const extensions = { prf: { eval: { first: decode(record.salt) } } };
  if (create) {
    const credential = await navigator.credentials.create({
      publicKey: {
        challenge: random(32),
        rp: { name: "Orb Ledger" },
        user: {
          id: random(32),
          name: "Orb Ledger owner",
          displayName: "Orb Ledger owner",
        },
        pubKeyCredParams: [
          { type: "public-key", alg: -7 },
          { type: "public-key", alg: -257 },
        ],
        authenticatorSelection: {
          residentKey: "preferred",
          userVerification: "required",
        },
        extensions,
        timeout: 90000,
      },
    });
    record.id = encode(credential.rawId);
  }
  // Test the actual unlock operation before saving, even if creation returned a PRF.
  const credential = await navigator.credentials.get({
    publicKey: {
      challenge: random(32),
      allowCredentials: [{ type: "public-key", id: decode(record.id) }],
      userVerification: "required",
      extensions,
      timeout: 90000,
    },
  });
  const secret = credential.getClientExtensionResults().prf?.results?.first;
  if (!secret)
    throw Error(
      "Passkey encryption is unavailable with this provider. Try a passphrase.",
    );
  return crypto.subtle.importKey("raw", secret, "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
}
async function wrappingKey(record, phrase, create) {
  if (record.mode === "passkey") return passkey(record, create);
  if (record.mode !== "phrase" || !phrase) throw Error("Passphrase required");
  const base = await crypto.subtle.importKey(
    "raw",
    text.encode(phrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      iterations: 600000,
      salt: decode(record.salt),
    },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
const cipher = (r) => ({
  name: "AES-GCM",
  iv: decode(r.iv),
  additionalData: text.encode(vaultId + "-" + r.mode),
});
export async function seal(token, mode, phrase) {
  if (mode === "phrase" && phrase.trim().length < 16)
    throw Error("Use a longer passphrase.");
  const record = { mode, salt: encode(random(32)), iv: encode(random(12)) };
  const key = await wrappingKey(record, phrase, true);
  record.data = encode(
    await crypto.subtle.encrypt(cipher(record), key, text.encode(token)),
  );
  return JSON.stringify(record);
}
export async function unlock(raw, phrase) {
  const record = JSON.parse(raw);
  const key = await wrappingKey(record, phrase, false);
  return new TextDecoder().decode(
    await crypto.subtle.decrypt(cipher(record), key, decode(record.data)),
  );
}
