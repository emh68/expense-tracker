import { Router } from "express";
import {
  createBudget,
  deleteBudget,
  getOneBudget,
  getBudgets,
  updateBudget,
} from "../controllers/budgetController.js";
import requireAuth from "../middleware/requireAuth.js";
import {
  validateBudgetCreate,
  validateBudgetMonth,
  validateBudgetId,
  validateBudgetUpdate,
} from "../middleware/validation/budget.js";
import { validateCategoryReference } from "../middleware/validation/categoryReference.js";

const router = Router();

router.post(
  "/budgets",
  requireAuth,
  validateBudgetCreate,
  validateCategoryReference,
  createBudget,
);
router.get("/budgets", requireAuth, validateBudgetMonth, getBudgets);
router.get("/budgets/:budgetId", requireAuth, validateBudgetId, getOneBudget);
router.patch(
  "/budgets/:budgetId",
  requireAuth,
  validateBudgetId,
  validateBudgetUpdate,
  validateCategoryReference,
  /*
    #swagger.parameters['body'] = {
      in: 'body',
      required: true,
      schema: {
        month: '2026-12',
        amountCents: 55000
      }
    }
  */
  updateBudget,
);
router.delete(
  "/budgets/:budgetId",
  requireAuth,
  validateBudgetId,
  deleteBudget,
);

export default router;
