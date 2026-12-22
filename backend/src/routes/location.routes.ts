import { Router } from "express";
import * as locationController from "../controllers/location.controller.js";
import { authenticate } from "../middleware/auth.js";
import { authorize } from "../middleware/authorize.js";
import { auditLog } from "../middleware/auditLog.js";
import { validate } from "../middleware/validate.js";
import { createLocationSchema, updateLocationSchema, staffTargetsSchema, storeRotaLengthSchema } from "../validation/location.schema.js";

const router = Router();

router.use(authenticate);

router.post(
  "/",
  authorize("OWNER"),
  validate(createLocationSchema),
  locationController.createLocation,
);

router.get("/", locationController.listLocations);

router.patch(
  "/:id",
  authorize("OWNER"),
  validate(updateLocationSchema),
  locationController.updateLocation,
);

// Managers of a store set how many people they want each day
router.put("/:id/targets", authorize("MANAGER"), validate(staffTargetsSchema), locationController.setStaffTargets);

// ...and how long its rotas are
router.put(
  "/:id/rota-length",
  authorize("MANAGER"),
  validate(storeRotaLengthSchema),
  auditLog("UPDATE", "Location"),
  locationController.setRotaLength,
);

router.delete(
  "/:id",
  authorize("OWNER"),
  locationController.deleteLocation,
);

export default router;
