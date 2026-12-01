import { Router } from "express";
import {
  createCategory,
  deleteCategory,
  getCategory,
  getCategories,
  updateCategory,
} from "../controllers/categoryController.js";
import requireAuth from "../middleware/requireAuth.js";
import {
  validateCategoryCreate,
  validateCategoryId,
  validateCategoryUpdate,
} from "../middleware/validation/category.js";

const router = Router();

router.get("/categories", requireAuth, getCategories);
router.get(
  "/categories/:categoryId",
  requireAuth,
  validateCategoryId,
  getCategory,
);
router.post("/categories", requireAuth, validateCategoryCreate, createCategory);
router.patch(
  "/categories/:categoryId",
  requireAuth,
  validateCategoryId,
  validateCategoryUpdate,
  /*
    #swagger.parameters['body'] = {
      in: 'body',
      required: true,
      schema: {
        name: 'Dining Out',
        color: '#FFA500',
        isActive: true
      }
    }
  */
  updateCategory,
);
router.delete(
  "/categories/:categoryId",
  requireAuth,
  validateCategoryId,
  deleteCategory,
);

export default router;
