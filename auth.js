import crypto from "node:crypto";

// APP_PASSWORD가 설정되어 있으면 인증을 켠다. 없으면 누구나 접근 가능(경고 출력).
const PASSWORD = process.env.APP_PASSWORD || "";
export const authEnabled = PASSWORD.length > 0;

// 세션 토큰: 비밀번호를 키로 한 HMAC. 비밀번호를 모르면 위조할 수 없다.
const SESSION_TOKEN = authEnabled
  ? crypto.createHmac("sha256", PASSWORD).update("notepad-session-v1").digest("hex")
  : "";

const COOKIE = "session";
const MAX_AGE = 1000 * 60 * 60 * 24 * 30; // 30일

// 타이밍 공격에 안전한 문자열 비교.
function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

export const checkPassword = (input) => authEnabled && safeEqual(input, PASSWORD);
const validToken = (t) => Boolean(t) && safeEqual(t, SESSION_TOKEN);

function parseCookies(header = "") {
  return Object.fromEntries(
    header
      .split(";")
      .map((c) => {
        const i = c.indexOf("=");
        return i < 0 ? null : [c.slice(0, i).trim(), c.slice(i + 1).trim()];
      })
      .filter(Boolean)
  );
}

export function setSession(req, res) {
  const https =
    req.secure || req.headers["x-forwarded-proto"] === "https";
  res.cookie(COOKIE, SESSION_TOKEN, {
    httpOnly: true,
    sameSite: "lax",
    secure: https,
    maxAge: MAX_AGE,
    path: "/",
  });
}

export function clearSession(res) {
  res.clearCookie(COOKIE, { path: "/" });
}

export function isAuthed(req) {
  if (!authEnabled) return true;
  return validToken(parseCookies(req.headers.cookie).session);
}
