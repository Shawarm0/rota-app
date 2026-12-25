import { Router } from "express";
import * as categoryController from "../controllers/category.controller.js";
import { authenticate } from "../middleware/auth.js";
import { authorize } from "../middleware/authorize.js";
import { requireFeature } from "../middleware/requireFeature.js";
import { validate } from "../middleware/validate.js";
import { createCategorySchema, personRolesSchema, roleNeedsSchema, updateCategorySchema } from "../validation/category.schema.js";

const router = Router();

router.use(authenticate, requireFeature("ROLES"));

router.post(
  "/",
  authorize("MANAGER"),
  validate(createCategorySchema),
  categoryController.createCategory,
);

// Roles are for the owner and store managers
router.get("/", authorize("MANAGER"), categoryController.listCategories);

router.patch(
  "/:id",
  authorize("MANAGER"),
  validate(updateCategorySchema),
  categoryController.updateCategory,
);

// How many of the role a store wants each day, and someone's roles
router.put("/:id/needs", authorize("MANAGER"), validate(roleNeedsSchema), categoryController.setNeeds);
router.put("/people/:userId", authorize("MANAGER"), validate(personRolesSchema), categoryController.setPersonRoles);

router.delete(
  "/:id",
  authorize("MANAGER"),
  categoryController.deleteCategory,
);

export default router;
