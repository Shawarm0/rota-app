import { Router } from "express";
import * as userController from "../controllers/user.controller.js";
import { authenticate } from "../middleware/auth.js";
import { authorize } from "../middleware/authorize.js";
import { validate } from "../middleware/validate.js";
import { auditLog } from "../middleware/auditLog.js";
import { createUserSchema, updateUserSchema, changePasswordSchema, resetPasswordSchema, updateProfileSchema, deleteOwnAccountSchema } from "../validation/user.schema.js";

const router = Router();

router.use(authenticate);

router.post(
  "/",
  authorize("SYSTEM_ADMIN", "MANAGER", "ASSISTANT_MANAGER"),
  validate(createUserSchema),
  auditLog("CREATE", "User"),
  userController.createUser,
);

router.get("/", authorize("SYSTEM_ADMIN", "MANAGER", "ASSISTANT_MANAGER"), userController.listUsers);

// Anyone's own profile and calendar feed (before /:id so "me" isn't read as an id)
router.patch("/me", validate(updateProfileSchema), userController.updateProfile);
router.post("/me/calendar-feed", userController.enableCalendarFeed);
router.delete("/me/calendar-feed", userController.disableCalendarFeed);
// Deleting their own account: what it would do, then doing it (with their password)
router.get("/me/deletion", userController.accountDeletionInfo);
router.delete("/me", validate(deleteOwnAccountSchema), userController.deleteOwnAccount);

router.get("/:id", userController.getUser);

router.patch(
  "/:id",
  authorize("MANAGER", "SYSTEM_ADMIN", "ASSISTANT_MANAGER"),
  validate(updateUserSchema),
  auditLog("UPDATE", "User"),
  userController.updateUser,
);

router.post(
  "/:id/disable",
  authorize("MANAGER", "SYSTEM_ADMIN", "ASSISTANT_MANAGER"),
  auditLog("DISABLE", "User"),
  userController.disableUser,
);

router.post(
  "/:id/enable",
  authorize("MANAGER", "SYSTEM_ADMIN", "ASSISTANT_MANAGER"),
  auditLog("ENABLE", "User"),
  userController.enableUser,
);

router.delete(
  "/:id",
  authorize("SYSTEM_ADMIN"),
  auditLog("DELETE", "User"),
  userController.deleteUser,
);

// Ends every signed-in session (phone, laptop…); they sign in again with their password
router.post(
  "/:id/sign-out",
  authorize("SYSTEM_ADMIN"),
  auditLog("SIGN_OUT", "User"),
  userController.signOutEverywhere,
);

router.post(
  "/:id/reset-password",
  authorize("MANAGER", "SYSTEM_ADMIN", "ASSISTANT_MANAGER"),
  validate(resetPasswordSchema),
  auditLog("RESET_PASSWORD", "User"),
  userController.resetPassword,
);

router.post(
  "/change-password",
  validate(changePasswordSchema),
  userController.changePassword,
);

export default router;
