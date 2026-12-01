import mongoose from "mongoose";

const rules = {
  name: [
    (value) => typeof value === "string" && value.trim() !== "",
    "Enter a category name.",
  ],
  color: [
    (value) => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value),
    "Use a six-digit hex color such as #64748B.",
  ],
  isActive: [
    (value) => typeof value === "boolean",
    "isActive must be true or false.",
  ],
};

function validateCategoryBody(editableFields, requiredFields = []) {
  return (req, res, next) => {
    const { body } = req;

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return res.status(400).json({ error: "Provide a JSON object." });
    }

    for (const field of requiredFields) {
      if (!Object.hasOwn(body, field)) {
        return res.status(400).json({ error: `${field} is required.` });
      }
    }

    const fields = editableFields.filter((field) => Object.hasOwn(body, field));

    if (fields.length === 0) {
      return res.status(400).json({ error: "Provide a field to update." });
    }

    for (const field of fields) {
      const [isValid, error] = rules[field];
      if (!isValid(body[field])) {
        return res.status(400).json({ error });
      }
    }

    next();
  };
}

export const validateCategoryCreate = validateCategoryBody(
  ["name", "color"],
  ["name"],
);

export const validateCategoryUpdate = validateCategoryBody([
  "name",
  "color",
  "isActive",
]);

export function validateCategoryId(req, res, next) {
  if (!mongoose.isObjectIdOrHexString(req.params.categoryId)) {
    return res.status(400).json({ error: "A valid categoryId is required." });
  }

  next();
}
