import webpush from "web-push";
import prisma from "../lib/db.js";
import { env } from "../config/env.js";
import logger from "../lib/logger.js";
import { apnsEnabled, sendApns, tokenGone, wrongService, type ApnsEnv } from "../lib/apns.js";

// Only these notification types are sent to the phone. Everything else stays in-app only.
const PUSH_TYPES = new Set([
  "ROTA_PUBLISHED",
  "SHIFT_COVER",
  "SHIFT_ADDITIONAL",
  "SWAP_REQUEST",
  "SWAP_ACCEPTED",
  "SWAP_COMPLETED",
  "SWAP_REJECTED",
  "HOLIDAY_REQUEST",
  "HOLIDAY_APPROVED",
  "HOLIDAY_REJECTED",
  "CROSS_STORE_REQUEST",
  "CROSS_STORE_DECISION",
  "PASSWORD_RESET_REQUEST",
  "ANNOUNCEMENT",
]);

// The groups people can switch off in Settings, so one switch covers related notifications
export const ALERT_GROUPS: Record<string, string> = {
  ROTA_PUBLISHED: "ROTA",
  SHIFT_ADDITIONAL: "ROTA",
  SHIFT_COVER: "COVER",
  SWAP_REQUEST: "SWAP",
  SWAP_ACCEPTED: "SWAP",
  SWAP_COMPLETED: "SWAP",
  SWAP_REJECTED: "SWAP",
  HOLIDAY_REQUEST: "HOLIDAY",
  HOLIDAY_APPROVED: "HOLIDAY",
  HOLIDAY_REJECTED: "HOLIDAY",
  CROSS_STORE_REQUEST: "STAFF",
  CROSS_STORE_DECISION: "STAFF",
  PASSWORD_RESET_REQUEST: "ACCOUNT",
};
export const ALERT_GROUP_KEYS = ["ROTA", "COVER", "SWAP", "HOLIDAY", "STAFF", "ACCOUNT"] as const;

// Where tapping the notification takes the user
const PUSH_URLS: Record<string, string> = {
  ROTA_PUBLISHED: "/my-shifts",
  SHIFT_COVER: "/shift-pot",
  SHIFT_ADDITIONAL: "/my-shifts",
  SWAP_COMPLETED: "/my-shifts",
  HOLIDAY_APPROVED: "/holidays",
  HOLIDAY_REJECTED: "/holidays",
  CROSS_STORE_REQUEST: "/manager",
  CROSS_STORE_DECISION: "/calendar",
  PASSWORD_RESET_REQUEST: "/manager/employees",
  STAFF_LEFT: "/shift-pot",
};

const webPushEnabled = Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);

if (webPushEnabled) {
  webpush.setVapidDetails(env.VAPID_EMAIL, env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
}

export interface PushNotification {
  userId: string;
  title: string;
  body: string;
  data: { type: string; [key: string]: unknown };
}

export function getPublicKey() {
  return env.VAPID_PUBLIC_KEY;
}

export async function subscribe(userId: string, sub: { endpoint: string; keys: { p256dh: string; auth: string } }) {
  // A device can only belong to one user at a time (e.g. shared phone, different login)
  return prisma.pushToken.upsert({
    where: { endpoint: sub.endpoint },
    create: { userId, endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth },
    update: { userId, p256dh: sub.keys.p256dh, auth: sub.keys.auth },
  });
}

export async function unsubscribe(userId: string, endpoint: string) {
  return prisma.pushToken.deleteMany({ where: { userId, endpoint } });
}

// Fire-and-forget: never blocks or fails the request that triggered it.
// Goes to browsers (web push) and to phones with the iOS app (Apple's push service), whichever are set up.
export function sendPush(notifications: PushNotification[]) {
  if (!webPushEnabled && !apnsEnabled) return;
  const toSend = notifications.filter((n) => PUSH_TYPES.has(n.data.type));
  if (toSend.length === 0) return;

  void deliver(toSend).catch((err) => logger.error({ err }, "Push delivery failed"));
}

async function deliver(notifications: PushNotification[]) {
  const userIds = [...new Set(notifications.map((n) => n.userId))];
  const [tokens, phones, prefs] = await Promise.all([
    webPushEnabled ? prisma.pushToken.findMany({ where: { userId: { in: userIds } } }) : [],
    apnsEnabled
      ? prisma.appDevice.findMany({ where: { userId: { in: userIds }, apnsToken: { not: null } }, select: { id: true, userId: true, apnsToken: true, apnsEnv: true } })
      : [],
    prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, mutedAlerts: true } }),
  ]);
  // Skip alerts the person switched off; they still see them in the app
  const muted = new Map(prefs.map((p) => [p.id, new Set(p.mutedAlerts)]));
  const wanted = notifications.filter((n) => !muted.get(n.userId)?.has(ALERT_GROUPS[n.data.type] ?? ""));

  await Promise.all([
    ...wanted.flatMap((n) =>
      phones.filter((p) => p.userId === n.userId).map((p) => deliverToPhone(p.id, p.apnsToken!, (p.apnsEnv as ApnsEnv) ?? "production", n)),
    ),
    ...wanted.flatMap((n) =>
      tokens
        .filter((t) => t.userId === n.userId)
        .map(async (t) => {
          const payload = JSON.stringify({
            title: n.title,
            body: n.body,
            data: { ...n.data, url: PUSH_URLS[n.data.type] ?? "/notifications" },
          });
          try {
            await webpush.sendNotification(
              { endpoint: t.endpoint, keys: { p256dh: t.p256dh, auth: t.auth } },
              payload,
              { TTL: 60 * 60 * 24 },
            );
          } catch (err) {
            const status = (err as { statusCode?: number }).statusCode;
            if (status === 404 || status === 410) {
              await prisma.pushToken.delete({ where: { id: t.id } }).catch(() => {});
            } else {
              logger.warn({ err, userId: t.userId }, "Push send failed");
            }
          }
        }),
    ),
  ]);
}

// One notification to one phone with the iOS app
async function deliverToPhone(deviceId: string, token: string, environment: ApnsEnv, n: PushNotification) {
  const alert = {
    title: n.title,
    body: n.body,
    thread: ALERT_GROUPS[n.data.type] ?? n.data.type,
    data: { type: n.data.type, url: PUSH_URLS[n.data.type] ?? "/notifications" },
  };
  try {
    let result = await sendApns(token, environment, alert);
    // The phone guessed which of Apple's services its token is for and got it wrong: try the other once
    if (wrongService(result)) {
      const other: ApnsEnv = environment === "production" ? "sandbox" : "production";
      result = await sendApns(token, other, alert);
      if (result.status === 200) await prisma.appDevice.update({ where: { id: deviceId }, data: { apnsEnv: other } }).catch(() => {});
    }
    if (tokenGone(result)) {
      await prisma.appDevice.update({ where: { id: deviceId }, data: { apnsToken: null, apnsEnv: null } }).catch(() => {});
    } else if (result.status !== 200) {
      logger.warn({ status: result.status, reason: result.reason, userId: n.userId }, "iPhone notification refused");
    }
  } catch (err) {
    logger.warn({ err, userId: n.userId }, "iPhone notification failed");
  }
}
