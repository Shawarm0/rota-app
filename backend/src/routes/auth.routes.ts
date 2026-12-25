import { Router } from "express";
import * as authController from "../controllers/auth.controller.js";
import { validate } from "../middleware/validate.js";
import { authenticate } from "../middleware/auth.js";
import { authorize } from "../middleware/authorize.js";
import { loginLimiter, forgotPasswordLimiter } from "../middleware/rateLimiter.js";
import { loginSchema, loginCodeSchema, codeSchema, passwordSchema, refreshSchema, forgotPasswordSchema } from "../validation/auth.schema.js";

const router = Router();

router.post("/login", loginLimiter, validate(loginSchema), authController.login);
router.post("/login/code", loginLimiter, validate(loginCodeSchema), authController.loginCode);
router.post("/two-step", authenticate, authorize("SYSTEM_ADMIN"), validate(passwordSchema), authController.twoStepStart);
router.post("/two-step/confirm", authenticate, authorize("SYSTEM_ADMIN"), validate(codeSchema), authController.twoStepConfirm);
router.post("/two-step/off", authenticate, authorize("SYSTEM_ADMIN"), validate(passwordSchema), authController.twoStepOff);
router.get("/open", authController.open);
router.get("/banners", authenticate, authController.banners);
router.post("/refresh", validate(refreshSchema), authController.refresh);
// Validated because a missing token would match, and delete, every session
router.post("/logout", validate(refreshSchema), authController.logout);
router.get("/me", authenticate, authController.me);
router.post("/forgot-password", forgotPasswordLimiter, validate(forgotPasswordSchema), authController.forgotPassword);

export default router;
