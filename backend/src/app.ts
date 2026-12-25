import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import pinoHttpModule from "pino-http";
const pinoHttp = pinoHttpModule as unknown as typeof pinoHttpModule.default;
import { IncomingMessage } from "http";
import { env } from "./config/env.js";
import logger from "./lib/logger.js";
import { generalLimiter } from "./middleware/rateLimiter.js";
import { errorHandler } from "./middleware/errorHandler.js";
import authRoutes from "./routes/auth.routes.js";
import healthRoutes from "./routes/health.routes.js";
import supportRoutes from "./routes/support.routes.js";
import userRoutes from "./routes/user.routes.js";
import rotaRoutes from "./routes/rota.routes.js";
import shiftRoutes from "./routes/shift.routes.js";
import holidayRoutes from "./routes/holiday.routes.js";
import notificationRoutes from "./routes/notification.routes.js";
import dashboardRoutes from "./routes/dashboard.routes.js";
import locationRoutes from "./routes/location.routes.js";
import categoryRoutes from "./routes/category.routes.js";
import businessRoutes from "./routes/business.routes.js";
import myBusinessRoutes from "./routes/myBusiness.routes.js";
import adminRoutes from "./routes/admin.routes.js";
import { availabilityRoutes, payRoutes, timeRoutes } from "./routes/time.routes.js";
import shiftTemplateRoutes from "./routes/shiftTemplate.routes.js";
import calendarRoutes from "./routes/calendar.routes.js";
import { photoRoutes, publicPhotoRoutes } from "./routes/photo.routes.js";
import appDeviceRoutes from "./routes/appDevice.routes.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: env.CORS_ORIGIN, credentials: true }));
app.use(cookieParser());
// Saving a rota sends every shift in it, which can pass the default 100kb
app.use(express.json({ limit: "1mb" }));
app.use(pinoHttp({ logger, autoLogging: { ignore: (req: IncomingMessage) => req.url === "/api/v1/health" } }));
// Profile pictures load in lists of people; each is fetched once and cached, so they skip the rate limit
app.use("/api/v1/photos/file", publicPhotoRoutes);
app.use("/api", generalLimiter);

app.use("/api/v1/health", healthRoutes);
app.use("/api/v1/support", supportRoutes);
app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/users", userRoutes);
app.use("/api/v1/rotas", rotaRoutes);
app.use("/api/v1/shifts", shiftRoutes);
app.use("/api/v1/holidays", holidayRoutes);
app.use("/api/v1/notifications", notificationRoutes);
app.use("/api/v1/devices", appDeviceRoutes);
app.use("/api/v1/dashboard", dashboardRoutes);
app.use("/api/v1/locations", locationRoutes);
app.use("/api/v1/categories", categoryRoutes);
app.use("/api/v1/businesses", businessRoutes);
app.use("/api/v1/business", myBusinessRoutes);
app.use("/api/v1/admin", adminRoutes);
app.use("/api/v1/availability", availabilityRoutes);
app.use("/api/v1/pay", payRoutes);
app.use("/api/v1/time", timeRoutes);
app.use("/api/v1/shift-templates", shiftTemplateRoutes);
app.use("/api/v1/calendar", calendarRoutes);
app.use("/api/v1/photos", photoRoutes);

app.use(errorHandler);

const clientDist = path.join(__dirname, "..", "public");
// Built files carry a hash of what's in them in their name, so a phone never needs to ask for one twice
app.use("/assets", express.static(path.join(clientDist, "assets"), { immutable: true, maxAge: "1y", fallthrough: true }));
app.use(express.static(clientDist));
app.use((_req, res) => {
  res.sendFile(path.join(clientDist, "index.html"));
});

export default app;
