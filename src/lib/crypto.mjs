/**
 * Zero-dependency Web Crypto helpers (pure globalThis.crypto.subtle + TextEncoder + btoa/atob).
 * No `node:*` imports so this runs identically in Cloudflare Workers and Node.js.
 */

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toHex(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let out = "";
  for (let i = 0; i < arr.length; i++) {
    out += arr[i].toString(16).padStart(2, "0");
  }
  return out;
}

function toBase64(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < arr.length; i += chunk) {
    bin += String.fromCharCode(...arr.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function fromBase64(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function toBase64Url(bytes) {
  return toBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(b64u) {
  let b64 = b64u.replace(/-/g, "+").replace(/_/g, "/");
  const pad = b64.length % 4;
  if (pad === 2) b64 += "==";
  else if (pad === 3) b64 += "=";
  else if (pad === 1) throw new Error("Invalid base64url length");
  return fromBase64(b64);
}

function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function sha256Bytes(data) {
  const input = typeof data === "string" ? encoder.encode(data) : data;
  const buf = await globalThis.crypto.subtle.digest("SHA-256", input);
  return new Uint8Array(buf);
}

async function hmacBytes(algorithm, keyBytes, data) {
  const rawKey = typeof keyBytes === "string" ? encoder.encode(keyBytes) : keyBytes;
  const msg = typeof data === "string" ? encoder.encode(data) : data;
  const key = await globalThis.crypto.subtle.importKey(
    "raw",
    rawKey,
    { name: "HMAC", hash: algorithm },
    false,
    ["sign"]
  );
  const sig = await globalThis.crypto.subtle.sign("HMAC", key, msg);
  return new Uint8Array(sig);
}

/**
 * Compute lowercase hex SHA-256 digest of text (or Uint8Array).
 * @param {string | Uint8Array} text
 * @returns {Promise<string>}
 */
export async function sha256Hex(text) {
  return toHex(await sha256Bytes(text));
}

/**
 * Encrypt plaintext using AES-256-GCM with a key derived via SHA-256(secret).
 * Returns `${ivB64}:${ciphertextB64}`.
 * @param {string} secret
 * @param {string} plaintext
 * @returns {Promise<string>}
 */
export async function encryptValue(secret, plaintext) {
  const keyHash = await sha256Bytes(String(secret));
  const key = await globalThis.crypto.subtle.importKey(
    "raw",
    keyHash,
    { name: "AES-GCM" },
    false,
    ["encrypt"]
  );
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ct = await globalThis.crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoder.encode(String(plaintext))
  );
  return `${toBase64(iv)}:${toBase64(new Uint8Array(ct))}`;
}

/**
 * Decrypt `${ivB64}:${ciphertextB64}` produced by `encryptValue`. Returns null on failure.
 * @param {string} secret
 * @param {string} blob
 * @returns {Promise<string | null>}
 */
export async function decryptValue(secret, blob) {
  if (typeof blob !== "string") return null;
  const parts = blob.split(":");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  try {
    const iv = fromBase64(parts[0]);
    const ct = fromBase64(parts[1]);
    if (iv.length !== 12) return null;
    const keyHash = await sha256Bytes(String(secret));
    const key = await globalThis.crypto.subtle.importKey(
      "raw",
      keyHash,
      { name: "AES-GCM" },
      false,
      ["decrypt"]
    );
    const plain = await globalThis.crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ct);
    return decoder.decode(plain);
  } catch {
    return null;
  }
}

/**
 * Sign a payload with HMAC-SHA256, returning base64url `payload.sig`.
 * @param {string} secret
 * @param {string} payload
 * @returns {Promise<string>}
 */
export async function hmacSign(secret, payload) {
  const payloadB64 = toBase64Url(encoder.encode(String(payload)));
  const sig = await hmacBytes("SHA-256", String(secret), payloadB64);
  return `${payloadB64}.${toBase64Url(sig)}`;
}

/**
 * Verify a base64url `payload.sig` token in constant time and return decoded payload, or null.
 * @param {string} secret
 * @param {string} token
 * @returns {Promise<string | null>}
 */
export async function hmacVerify(secret, token) {
  if (typeof token !== "string") return null;
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0 || dotIdx !== token.lastIndexOf(".")) return null;

  const payloadB64 = token.slice(0, dotIdx);
  const sigB64 = token.slice(dotIdx + 1);
  if (!payloadB64 || !sigB64) return null;

  try {
    const providedSig = fromBase64Url(sigB64);
    const expectedSig = await hmacBytes("SHA-256", String(secret), payloadB64);
    if (!constantTimeEqual(providedSig, expectedSig)) return null;
    return decoder.decode(fromBase64Url(payloadB64));
  } catch {
    return null;
  }
}

function rfc3986Encode(str) {
  return encodeURIComponent(String(str)).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

/**
 * Build an RFC 5849 OAuth 1.0a HMAC-SHA1 Authorization header (e.g. for X API v2).
 * @param {object} opts
 * @returns {Promise<string>}
 */
export async function oauth1Header({
  method,
  url,
  consumerKey,
  consumerSecret,
  token,
  tokenSecret,
  extraParams = {},
}) {
  const parsed = new URL(url);
  const baseUrl = `${parsed.protocol}//${parsed.host}${parsed.pathname}`;

  const nonceBytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const oauthParams = {
    oauth_consumer_key: String(consumerKey),
    oauth_nonce: toHex(nonceBytes),
    oauth_signature_method: "HMAC-SHA1",
    oauth_timestamp: String(Math.floor(Date.now() / 1000)),
    oauth_version: "1.0",
  };
  if (token) {
    oauthParams.oauth_token = String(token);
  }

  // Collect all parameters for signature base string per RFC 5849 §3.4.1.3
  const sigPairs = [];
  for (const [k, v] of parsed.searchParams.entries()) {
    sigPairs.push([rfc3986Encode(k), rfc3986Encode(v)]);
  }
  for (const [k, v] of Object.entries(extraParams || {})) {
    if (v !== undefined && v !== null) {
      sigPairs.push([rfc3986Encode(k), rfc3986Encode(v)]);
    }
  }
  for (const [k, v] of Object.entries(oauthParams)) {
    sigPairs.push([rfc3986Encode(k), rfc3986Encode(v)]);
  }

  sigPairs.sort((a, b) => {
    if (a[0] < b[0]) return -1;
    if (a[0] > b[0]) return 1;
    if (a[1] < b[1]) return -1;
    if (a[1] > b[1]) return 1;
    return 0;
  });

  const paramString = sigPairs.map(([k, v]) => `${k}=${v}`).join("&");
  const baseString = `${String(method).toUpperCase()}&${rfc3986Encode(baseUrl)}&${rfc3986Encode(paramString)}`;
  const signingKey = `${rfc3986Encode(consumerSecret)}&${rfc3986Encode(tokenSecret || "")}`;

  const sigBytes = await hmacBytes("SHA-1", signingKey, baseString);
  const headerParams = {
    ...oauthParams,
    oauth_signature: toBase64(sigBytes),
  };
  for (const [k, v] of Object.entries(extraParams || {})) {
    if (k.startsWith("oauth_") && v !== undefined && v !== null) {
      headerParams[k] = String(v);
    }
  }

  const headerParts = Object.keys(headerParams)
    .sort()
    .map((k) => `${rfc3986Encode(k)}="${rfc3986Encode(headerParams[k])}"`);

  return `OAuth ${headerParts.join(", ")}`;
}

function canonicalUri(pathname) {
  const path = pathname || "/";
  return path
    .split("/")
    .map((seg) => rfc3986Encode(decodeURIComponent(seg)))
    .join("/");
}

function canonicalQuery(searchParams) {
  const pairs = [];
  for (const [k, v] of searchParams.entries()) {
    pairs.push([rfc3986Encode(k), rfc3986Encode(v)]);
  }
  pairs.sort((a, b) => {
    if (a[0] < b[0]) return -1;
    if (a[0] > b[0]) return 1;
    if (a[1] < b[1]) return -1;
    if (a[1] > b[1]) return 1;
    return 0;
  });
  return pairs.map(([k, v]) => `${k}=${v}`).join("&");
}

/**
 * Compute full AWS Signature Version 4 headers (including `x-amz-date`,
 * `x-amz-content-sha256`, `host`, and `Authorization`).
 * @param {object} opts
 * @returns {Promise<Record<string, string>>}
 */
export async function awsSigV4Headers({
  method,
  url,
  region,
  service,
  accessKeyId,
  secretAccessKey,
  body = "",
  headers = {},
}) {
  const parsed = new URL(url);
  const upperMethod = String(method).toUpperCase();

  // Normalize incoming headers
  const lowerHeaders = {};
  for (const [k, v] of Object.entries(headers || {})) {
    if (v !== undefined && v !== null) {
      lowerHeaders[k.toLowerCase()] = String(v).trim().replace(/\s+/g, " ");
    }
  }

  const amzDate =
    lowerHeaders["x-amz-date"] ||
    new Date().toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = await sha256Hex(body ?? "");

  lowerHeaders["host"] = lowerHeaders["host"] || parsed.host;
  lowerHeaders["x-amz-date"] = amzDate;
  lowerHeaders["x-amz-content-sha256"] = payloadHash;

  const sortedHeaderNames = Object.keys(lowerHeaders).sort();
  const canonicalHeaders = sortedHeaderNames
    .map((name) => `${name}:${lowerHeaders[name]}\n`)
    .join("");
  const signedHeaders = sortedHeaderNames.join(";");

  const canonicalRequest = [
    upperMethod,
    canonicalUri(parsed.pathname),
    canonicalQuery(parsed.searchParams),
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const canonicalHash = await sha256Hex(canonicalRequest);
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    canonicalHash,
  ].join("\n");

  const kDate = await hmacBytes("SHA-256", `AWS4${secretAccessKey}`, dateStamp);
  const kRegion = await hmacBytes("SHA-256", kDate, region);
  const kService = await hmacBytes("SHA-256", kRegion, service);
  const kSigning = await hmacBytes("SHA-256", kService, "aws4_request");
  const signature = toHex(await hmacBytes("SHA-256", kSigning, stringToSign));

  const authorization = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return {
    ...lowerHeaders,
    Authorization: authorization,
  };
}
