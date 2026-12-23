import http2 from "node:http2";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import logger from "./logger.js";

// Apple's push service (APNs), for notifications to the Rota iOS app. Signs in with a key (.p8) made on
// the Apple Developer site. Without one, iPhones simply get no notifications from the app.

export type ApnsEnv = "sandbox" | "production";

const ORIGINS: Record<ApnsEnv, string> = {
  sandbox: "https://api.sandbox.push.apple.com",
  production: "https://api.push.apple.com",
};

// Railway variables can't hold line breaks, so the key may arrive with them written as \n
const signingKey = env.APNS_KEY?.replace(/\\n/g, "\n");
export const apnsEnabled = Boolean(signingKey && env.APNS_KEY_ID && env.APNS_TEAM_ID);

// Apple wants a fresh token at most hourly and turns one away if it's renewed more than every 20 minutes
let token: { value: string; madeAt: number } | null = null;
function authToken() {
  if (!token || Date.now() - token.madeAt > 40 * 60_000) {
    token = {
      value: jwt.sign({}, signingKey!, { algorithm: "ES256", issuer: env.APNS_TEAM_ID, keyid: env.APNS_KEY_ID }),
      madeAt: Date.now(),
    };
  }
  return token.value;
}

// One connection per service, kept open as Apple asks, and opened again when it drops
const connections = new Map<string, http2.ClientHttp2Session>();
function connection(origin: string) {
  const existing = connections.get(origin);
  if (existing && !existing.closed && !existing.destroyed) return existing;
  const conn = http2.connect(origin);
  conn.on("error", (err) => {
    logger.warn({ err }, "APNs connection failed");
    conn.destroy();
  });
  conn.on("goaway", () => conn.close());
  conn.on("close", () => {
    if (connections.get(origin) === conn) connections.delete(origin);
  });
  // Doesn't keep the server running on its own
  conn.unref();
  connections.set(origin, conn);
  return conn;
}

export interface ApnsAlert {
  title: string;
  body: string;
  // Apple groups notifications with the same thread together
  thread?: string;
  // Extra fields the app reads when it's tapped, such as the page to open
  data?: Record<string, unknown>;
}

export interface ApnsResult {
  status: number;
  reason?: string;
}

export function sendApns(deviceToken: string, environment: ApnsEnv, alert: ApnsAlert): Promise<ApnsResult> {
  const payload = {
    aps: {
      alert: { title: alert.title, body: alert.body },
      sound: "default",
      ...(alert.thread && { "thread-id": alert.thread }),
      // Wakes the app briefly too, so its widget can catch up
      "content-available": 1,
    },
    ...alert.data,
  };
  return new Promise((resolve, reject) => {
    const req = connection(env.APNS_URL ?? ORIGINS[environment]).request({
      ":method": "POST",
      ":path": `/3/device/${deviceToken}`,
      authorization: `bearer ${authToken()}`,
      "apns-topic": env.APNS_BUNDLE_ID,
      "apns-push-type": "alert",
      "apns-priority": "10",
      // Kept for a day if the phone is off, like web push
      "apns-expiration": String(Math.floor(Date.now() / 1000) + 24 * 60 * 60),
    });
    let status = 0;
    let body = "";
    req.setEncoding("utf8");
    req.on("response", (headers) => {
      status = Number(headers[":status"]);
    });
    req.on("data", (chunk: string) => {
      body += chunk;
    });
    req.on("end", () => {
      let reason: string | undefined;
      try {
        reason = body ? (JSON.parse(body) as { reason?: string }).reason : undefined;
      } catch {
        // Not JSON: the status says enough
      }
      resolve({ status, reason });
    });
    req.on("error", reject);
    req.setTimeout(10_000, () => {
      req.close(http2.constants.NGHTTP2_CANCEL);
      reject(new Error("APNs took too long to answer"));
    });
    req.end(JSON.stringify(payload));
  });
}

// The token is from the other service (an Xcode build's token sent to the App Store one, or the reverse)
export const wrongService = (r: ApnsResult) => r.status === 400 && r.reason === "BadDeviceToken";
// The app was deleted or notifications reset: the token will never work again
export const tokenGone = (r: ApnsResult) => r.status === 410 || (r.status === 400 && r.reason === "BadDeviceToken");
