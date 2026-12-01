import Category from "../../models/Category.js";

export async function validateCategoryReference(req, res, next) {
  const { categoryId } = req.body ?? {};
  if (categoryId === undefined || categoryId === null) return next();
  try {
    const category = await Category.exists({
      _id: categoryId,
      userId: req.user._id,
    });

    if (!category) {
      return res.status(404).json({ error: "Category not found." });
    }
  } catch (error) {
    console.error("Could not verify category:", error);
    return res.status(500).json({ error: "Could not verify category." });
  }

  next();
}
