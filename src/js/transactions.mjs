import { getCategories } from "./expenseData.mjs";

async function loadCategoryOptions() {
  const select = document.querySelector("#categoryId");
  if (!select) return;

  try {
    const categories = await getCategories();

    for (const category of categories) {
      const option = document.createElement("option");
      option.value = category._id; // the real database id
      option.textContent = category.name;
      select.append(option);
    }
  } catch (error) {
    console.error("Could not load categories:", error);
  }
}

loadCategoryOptions();
