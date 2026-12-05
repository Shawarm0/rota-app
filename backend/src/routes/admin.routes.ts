import { Router } from "express";
import * as admin from "../controllers/admin.controller.js";
import { authenticate } from "../middleware/auth.js";
import { authorize } from "../middleware/authorize.js";
import { validate } from "../middleware/validate.js";
import { announceSchema, audienceSchema, cleanUpSchema, setRoleSchema, storeNameSchema } from "../validation/admin.schema.js";

// System admins only: every business, person and setting. Changes are logged by the controller, with names.
const router = Router();
router.use(authenticate, authorize("SYSTEM_ADMIN"));

router.get("/overview", admin.overview);
router.get("/activity", admin.activity);
router.get("/activity/actions", admin.activityActions);
router.get("/system", admin.system);
router.post("/system/clean-up", validate(cleanUpSchema), admin.cleanUp);

router.get("/businesses/:id", admin.businessDetail);
router.get("/businesses/:id/export", admin.exportBusiness);
router.post("/businesses/:id/stores", validate(storeNameSchema), admin.createStore);
router.post("/businesses/:id/sign-out", admin.signOutBusiness);
router.patch("/stores/:id", validate(storeNameSchema), admin.renameStore);
router.delete("/stores/:id", admin.deleteStore);

router.get("/users/:id", admin.personDetail);
router.patch("/users/:id/role", validate(setRoleSchema), admin.setRole);
router.post("/users/:id/sign-in-as", admin.signInAs);
router.delete("/sessions/:id", admin.endSession);

router.post("/announce/audience", validate(audienceSchema), admin.audienceSize);
router.post("/announce", validate(announceSchema), admin.announce);

export default router;
