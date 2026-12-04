import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual
} from "node:crypto";

const COOKIE_NAME = "career_admin";
const SESSION_SECONDS = 12 * 60 * 60;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 5;

function digest(value) {
  return createHash("sha256").update(value).digest();
}

function cookieValue(cookieHeader) {
  const entry = String(cookieHeader || "")
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${COOKIE_NAME}=`));
  return entry ? entry.slice(COOKIE_NAME.length + 1) : "";
}

export function createAdminAuth({
  passwordProvider = () => process.env.ADMIN_PASSWORD,
  now = Date.now
} = {}) {
  const failedAttempts = new Map();
  const sessions = new Map();
  const sessionKey = randomBytes(32);

  function signature(payload) {
    return createHmac("sha256", sessionKey)
      .update(payload)
      .digest("base64url");
  }

  function isAuthenticated(req) {
    const password = passwordProvider();
    if (typeof password !== "string" || password.length < 12) return false;
    const parts = cookieValue(req.headers.cookie).split(".");
    if (parts.length !== 3) return false;

    const [expiresText, nonce, receivedSignature] = parts;
    const expires = Number(expiresText);
    const nowSeconds = Math.floor(now() / 1000);
    if (
      !Number.isSafeInteger(expires) ||
      expires <= nowSeconds ||
      expires > nowSeconds + SESSION_SECONDS + 60 ||
      !/^[a-f0-9]{32}$/.test(nonce || "")
    ) {
      return false;
    }

    if (sessions.get(nonce) !== expires) return false;
    const expected = Buffer.from(signature(`${expiresText}.${nonce}`), "base64url");
    const received = Buffer.from(receivedSignature || "", "base64url");
    return received.length === expected.length && timingSafeEqual(received, expected);
  }

  function login(password, clientId = "local") {
    const configuredPassword = passwordProvider();
    if (typeof configuredPassword !== "string" || configuredPassword.length < 12) {
      return {
        ok: false,
        status: 503,
        code: "ADMIN_AUTH_NOT_CONFIGURED",
        error: "Set a unique ADMIN_PASSWORD of at least 12 characters in .env, then restart the app."
      };
    }

    const timestamp = now();
    const nowSeconds = Math.floor(timestamp / 1000);
    for (const [nonce, expires] of sessions) {
      if (expires <= nowSeconds) sessions.delete(nonce);
    }
    for (const [key, record] of failedAttempts) {
      if (timestamp - record.startedAt >= ATTEMPT_WINDOW_MS) failedAttempts.delete(key);
    }

    const attempts = failedAttempts.get(clientId);
    if (attempts && timestamp - attempts.startedAt < ATTEMPT_WINDOW_MS &&
      attempts.count >= MAX_FAILED_ATTEMPTS) {
      return {
        ok: false,
        status: 429,
        code: "ADMIN_LOGIN_RATE_LIMITED",
        error: "Too many incorrect attempts. Wait 15 minutes before trying again."
      };
    }

    const matches = typeof password === "string" &&
      timingSafeEqual(digest(password), digest(configuredPassword));
    if (!matches) {
      const current = attempts && timestamp - attempts.startedAt < ATTEMPT_WINDOW_MS
        ? attempts
        : { startedAt: timestamp, count: 0 };
      current.count += 1;
      failedAttempts.set(clientId, current);
      return {
        ok: false,
        status: 401,
        code: "ADMIN_LOGIN_FAILED",
        error: "That password did not match. Try again."
      };
    }

    failedAttempts.delete(clientId);
    const expires = Math.floor(timestamp / 1000) + SESSION_SECONDS;
    const nonce = randomBytes(16).toString("hex");
    sessions.set(nonce, expires);
    const payload = `${expires}.${nonce}`;
    const token = `${payload}.${signature(payload)}`;
    return {
      ok: true,
      cookie: `${COOKIE_NAME}=${token}; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age=${SESSION_SECONDS}`
    };
  }

  function clearCookie() {
    return `${COOKIE_NAME}=; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT`;
  }

  function logout(req) {
    const [, nonce] = cookieValue(req.headers.cookie).split(".");
    if (nonce) sessions.delete(nonce);
    return clearCookie();
  }

  return { isAuthenticated, login, logout };
}
