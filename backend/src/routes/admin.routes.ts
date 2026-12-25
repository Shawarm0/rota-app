import { Router } from "express";
import * as admin from "../controllers/admin.controller.js";
import { decideBookingSchema } from "../validation/holiday.schema.js";
import { authenticate } from "../middleware/auth.js";
import { authorize } from "../middleware/authorize.js";
import { validate } from "../middleware/validate.js";
import { announceSchema, audienceSchema, bannerSchema, bulkSchema, businessPlanSchema, cleanUpSchema, closureSchema, notesSchema, pauseSchema, paymentSchema, planSchema, setRoleSchema, storeNameSchema } from "../validation/admin.schema.js";

// System admins only: every business, person and setting. Changes are logged by the controller, with names.
const router = Router();
router.use(authenticate, authorize("SYSTEM_ADMIN"));

router.get("/overview", admin.overview);
router.get("/search", admin.search);
router.get("/plans", admin.plans);
router.post("/plans", validate(planSchema), admin.createPlan);
router.put("/plans/:id", validate(planSchema), admin.updatePlan);
router.delete("/plans/:id", admin.deletePlan);
router.put("/businesses/:id/plan", validate(businessPlanSchema), admin.setBusinessPlan);
router.post("/businesses/:id/payments", validate(paymentSchema), admin.addPayment);
router.delete("/payments/:id", admin.deletePayment);
router.get("/bin", admin.bin);
router.post("/bin/:kind(people|businesses)/:id/restore", admin.restore);
router.delete("/bin/:kind(people|businesses)/:id", admin.deleteForGood);
router.get("/status", admin.status);
router.post("/banners", validate(bannerSchema), admin.createBanner);
router.put("/banners/:id", validate(bannerSchema), admin.updateBanner);
router.delete("/banners/:id", admin.deleteBanner);
router.put("/closure", validate(closureSchema), admin.setClosure);
router.post("/users/:id/two-step/off", admin.turnOffTwoStep);
router.get("/waiting", admin.waiting);
router.post("/holidays/decide", validate(decideBookingSchema), admin.decideHoliday);
router.post("/shifts/:id/request-cover", admin.requestCover);
router.get("/activity", admin.activity);
router.get("/activity/actions", admin.activityActions);
router.get("/system", admin.system);
router.post("/system/clean-up", validate(cleanUpSchema), admin.cleanUp);

router.get("/businesses/:id", admin.businessDetail);
router.get("/businesses/:id/export", admin.exportBusiness);
router.post("/businesses/:id/stores", validate(storeNameSchema), admin.createStore);
router.post("/businesses/:id/sign-out", admin.signOutBusiness);
router.put("/businesses/:id/paused", validate(pauseSchema), admin.setPaused);
router.put("/businesses/:id/notes", validate(notesSchema), admin.setNotes);
router.patch("/stores/:id", validate(storeNameSchema), admin.renameStore);
router.delete("/stores/:id", admin.deleteStore);

router.get("/people/last-used", admin.lastUsed);
router.post("/people/bulk", validate(bulkSchema), admin.bulk);
router.get("/users/:id", admin.personDetail);
router.patch("/users/:id/role", validate(setRoleSchema), admin.setRole);
router.post("/users/:id/sign-in-as", admin.signInAs);
router.delete("/sessions/:id", admin.endSession);

router.get("/announce/reads", admin.announcementReads);
router.post("/announce/audience", validate(audienceSchema), admin.audienceSize);
router.post("/announce", validate(announceSchema), admin.announce);

export default router;
