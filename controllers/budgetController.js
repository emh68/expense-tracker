import Budget from "../models/Budget.js";

export async function createBudget(req, res) {
  const userId = req.user._id;
  const { month, amountCents, categoryId = null } = req.body ?? {};
  try {
    const budget = await Budget.create({
      userId,
      month,
      categoryId,
      amountCents,
    });
    return res.status(201).json(budget);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        error: "A budget already exists for that month and category.",
      });
    }

    if (error.name === "ValidationError") {
      return res.status(400).json({ error: "Invalid budget details." });
    }
    console.error("Could not create budget:", error);
    return res.status(500).json({ error: "Could not create budget." });
  }
}

export async function getBudgets(req, res) {
  const userId = req.user._id;
  const { month } = req.query;

  try {
    const budgets = await Budget.find({ userId, month });
    return res.status(200).json(budgets);
  } catch (error) {
    console.error("Could not retrieve budgets:", error);
    return res.status(500).json({ error: "Could not retrieve budgets." });
  }
}

export async function getOneBudget(req, res) {
  const userId = req.user._id;
  const { budgetId } = req.params;

  try {
    const budget = await Budget.findOne({ userId, _id: budgetId });
    if (!budget) {
      return res.status(404).json({ error: "Budget not found." });
    }

    return res.status(200).json(budget);
  } catch (error) {
    console.error("Could not retrieve budget:", error);
    return res.status(500).json({ error: "Could not retrieve budget." });
  }
}

export async function updateBudget(req, res) {
  const { budgetId } = req.params;
  const userId = req.user._id;
  const body = req.body ?? {};
  const updates = {};

  for (const field of ["month", "amountCents", "categoryId"]) {
    if (Object.hasOwn(body, field)) {
      updates[field] = body[field];
    }
  }

  try {
    const budget = await Budget.findOneAndUpdate(
      { _id: budgetId, userId },
      { $set: updates },
      { returnDocument: "after", runValidators: true },
    );

    if (!budget) {
      return res.status(404).json({ error: "Budget not found." });
    }

    return res.status(200).json(budget);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        error: "A budget already exists for that month and category.",
      });
    }

    if (error.name === "ValidationError" || error.name === "CastError") {
      return res.status(400).json({ error: "Invalid budget details." });
    }

    console.error("Could not update budget:", error);
    return res.status(500).json({ error: "Could not update budget." });
  }
}

export async function deleteBudget(req, res) {
  const { budgetId } = req.params;
  const userId = req.user._id;

  try {
    const result = await Budget.deleteOne({ _id: budgetId, userId });

    if (result.deletedCount === 0) {
      return res.status(404).json({ error: "Budget not found." });
    }

    return res.status(200).json({ message: "Budget deleted successfully" });
  } catch (error) {
    console.error("Could not delete budget:", error);
    return res.status(500).json({ error: "Could not delete budget." });
  }
}
