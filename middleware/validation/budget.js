import mongoose from "mongoose";

export function validateBudgetCreate(req, res, next) {
  const { month, amountCents, categoryId = null } = req.body ?? {};

  if (!isValidMonth(month)) {
    return res.status(400).json({ error: "Month must be in YYYY-MM format." });
  }

  if (!Number.isSafeInteger(amountCents) || amountCents < 0) {
    return res.status(400).json({
      error: "amountCents must be a non-negative whole number of cents.",
    });
  }

  if (
    categoryId !== null &&
    (typeof categoryId !== "string" ||
      !mongoose.isObjectIdOrHexString(categoryId))
  ) {
    return res.status(400).json({ error: "A valid categoryId is required." });
  }

  next();
}

function isValidMonth(month) {
  return typeof month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(month);
}

export function validateBudgetMonth(req, res, next) {
  if (!isValidMonth(req.query.month)) {
    return res.status(400).json({ error: "Month must be in YYYY-MM format." });
  }

  next();
}

export function validateBudgetId(req, res, next) {
  if (!mongoose.isObjectIdOrHexString(req.params.budgetId)) {
    return res.status(400).json({ error: "A valid budgetId is required." });
  }

  next();
}

export function validateBudgetUpdate(req, res, next) {
  const { body } = req;

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return res.status(400).json({ error: "Provide a JSON object." });
  }

  const editableFields = ["month", "amountCents", "categoryId"];
  if (!editableFields.some((field) => Object.hasOwn(body, field))) {
    return res.status(400).json({
      error: "Provide month, amountCents, or categoryId to update.",
    });
  }

  if (Object.hasOwn(body, "month") && !isValidMonth(body.month)) {
    return res.status(400).json({ error: "Month must be in YYYY-MM format." });
  }

  if (
    Object.hasOwn(body, "amountCents") &&
    (!Number.isSafeInteger(body.amountCents) || body.amountCents < 0)
  ) {
    return res.status(400).json({
      error: "amountCents must be a non-negative whole number of cents.",
    });
  }

  if (
    Object.hasOwn(body, "categoryId") &&
    body.categoryId !== null &&
    (typeof body.categoryId !== "string" ||
      !mongoose.isObjectIdOrHexString(body.categoryId))
  ) {
    return res.status(400).json({ error: "A valid categoryId is required." });
  }

  next();
}
