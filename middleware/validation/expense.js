import mongoose from "mongoose";

function isObjectId(value) {
  return typeof value === "string" && mongoose.isObjectIdOrHexString(value);
}

function isCalendarDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(value);
  return (
    Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}

const MAX_MERCHANT_LENGTH = 30;
const MAX_NOTES_LENGTH = 100;

function isNotFutureDate(value) {
  // Compared as YYYY-MM-DD strings against today's date (UTC).
  return value <= new Date().toISOString().slice(0, 10);
}

const rules = {
  categoryId: [isObjectId, "A valid categoryId is required."],
  expenseDate: [
    isCalendarDate,
    "Enter a real calendar date in YYYY-MM-DD format.",
  ],
  amountCents: [
    (value) => Number.isSafeInteger(value) && value > 0,
    "amountCents must be a positive whole number.",
  ],
  merchant: [
    (value) =>
      typeof value === "string" &&
      value.trim() !== "" &&
      value.length <= MAX_MERCHANT_LENGTH,
    `Enter a merchant name of up to ${MAX_MERCHANT_LENGTH} characters.`,
  ],
  notes: [
    (value) => typeof value === "string" && value.length <= MAX_NOTES_LENGTH,
    `notes must be a string of up to ${MAX_NOTES_LENGTH} characters.`,
  ],
};

// Extra checks that only run after the base rule for the field passes.
const extraRules = {
  expenseDate: [isNotFutureDate, "expenseDate cannot be in the future."],
};

function validateExpenseBody(requireAll) {
  return (req, res, next) => {
    const { body } = req;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return res.status(400).json({ error: "Provide a JSON object." });
    }

    const fields = Object.keys(rules).filter((field) =>
      Object.hasOwn(body, field),
    );

    if (requireAll) {
      for (const field of [
        "categoryId",
        "expenseDate",
        "amountCents",
        "merchant",
      ]) {
        if (!Object.hasOwn(body, field)) {
          return res.status(400).json({ error: `${field} is required.` });
        }
      }
    }

    if (fields.length === 0) {
      return res.status(400).json({ error: "Provide a field to update." });
    }

    for (const field of fields) {
      const [isValid, error] = rules[field];
      if (!isValid(body[field])) {
        return res.status(400).json({ error });
      }

      const extra = extraRules[field];
      if (extra && !extra[0](body[field])) {
        return res.status(400).json({ error: extra[1] });
      }
    }

    next();
  };
}

export const validateExpenseCreate = validateExpenseBody(true);
export const validateExpenseUpdate = validateExpenseBody(false);

export function validateExpenseId(req, res, next) {
  if (!isObjectId(req.params.expenseId)) {
    return res.status(400).json({ error: "A valid expenseId is required." });
  }

  next();
}
