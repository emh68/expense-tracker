import { dollarsToCents, formatCurrency } from "./currency.mjs";
import {
  createBudget,
  getAllExpenses,
  getBudgets,
  getCategories,
  updateBudget,
  createCategory,
  deleteBudget,
  updateCategory,
} from "./expenseData.mjs";

const dialog = document.getElementById("budget-dialog");
const form = document.getElementById("budget-form");
const select = document.getElementById("budget-category");
const amountInput = document.getElementById("budget-amount");
const errorText = document.getElementById("budget-form-error");
const monthPicker = document.getElementById("month-picker");
const nameField = document.getElementById("category-name-field");
const nameInput = document.getElementById("budget-category-name");

// null = we are adding a new budget; an object = we are editing that budget.
let editingBudget = null;

function updateNameField() {
  const creating = select.value === "__new__";
  const editingCategory = editingBudget && editingBudget.categoryId !== null;
  nameField.hidden = !(creating || editingCategory);
}
select.addEventListener("change", updateNameField);

// Small helper: put text into the element with this id.
function setText(id, text) {
  const element = document.getElementById(id);
  if (element) element.textContent = text;
}

// Build one <td> cell.
function makeCell(text, className) {
  const cell = document.createElement("td");
  cell.textContent = text;
  if (className) cell.className = className;
  return cell;
}

function renderBudgets(expenses, budgets, categories, month) {
  // 1. Keep only this month's expenses.
  //    expenseDate looks like "2026-12-03T00:00:00.000Z", so the first 7 characters are the month.
  const monthly = expenses.filter(
    (expense) => expense.expenseDate.slice(0, 7) === month,
  );

  // 2. Total spent this month (all categories).
  const spentTotal = monthly.reduce((sum, e) => sum + e.amountCents, 0);

  // 3. Spent per category: { categoryId: cents }
  const spentByCategory = {};
  for (const expense of monthly) {
    const id = String(expense.categoryId);
    spentByCategory[id] = (spentByCategory[id] || 0) + expense.amountCents;
  }

  // 4. Category id -> name, so we can show "Groceries" instead of an id.
  const names = new Map(categories.map((c) => [String(c._id), c.name]));

  // 5. The overall budget is the one with categoryId === null.
  const overall = budgets.find((budget) => budget.categoryId === null);

  // 6. Fill the 3 summary cards.
  setText(
    "overall-budget",
    overall ? formatCurrency(overall.amountCents) : "Not set",
  );
  setText("spent-total", formatCurrency(spentTotal));
  setText(
    "remaining-total",
    overall ? formatCurrency(overall.amountCents - spentTotal) : "—",
  );

  // Remaining turns red when we've spent more than the overall budget.
  const isOverBudget = Boolean(overall) && spentTotal > overall.amountCents;
  document
    .getElementById("remaining-total")
    .classList.toggle("over-budget", isOverBudget);

  // The Edit/Set link in the Overall card.
  const editOverallBtn = document.getElementById("edit-overall-btn");
  editOverallBtn.textContent = overall ? "Edit" : "Set";
  editOverallBtn.onclick = () => openBudgetDialog(overall); // overall is undefined if not set

  // 7. Fill the table: one row per category budget.
  const tbody = document.getElementById("budget-rows");
  tbody.replaceChildren();

  const categoryBudgets = budgets.filter(
    (budget) => budget.categoryId !== null,
  );

  if (categoryBudgets.length === 0) {
    const row = document.createElement("tr");
    const cell = makeCell("No category budgets for this month yet.");
    cell.colSpan = 5;
    row.append(cell);
    tbody.append(row);
    return;
  }

  for (const budget of categoryBudgets) {
    const id = String(budget.categoryId);
    const spent = spentByCategory[id] || 0;
    const remaining = budget.amountCents - spent;

    const row = document.createElement("tr");
    // The Edit button for this row.
    const editCell = document.createElement("td");
    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "link-btn";
    editBtn.textContent = "Edit";
    editBtn.addEventListener("click", () => openBudgetDialog(budget));

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "link-btn";
    deleteBtn.textContent = "Delete";
    deleteBtn.addEventListener("click", async () => {
      if (
        !confirm(`Delete the budget for ${names.get(id) || "this category"}?`)
      )
        return;
      try {
        await deleteBudget(budget._id);
        loadBudgets();
      } catch (error) {
        alert(error.message);
      }
    });
    editCell.append(editBtn, " ", deleteBtn);

    row.append(
      makeCell(names.get(id) || "Unknown category", "budget-name"),
      makeCell(formatCurrency(budget.amountCents)),
      makeCell(formatCurrency(spent)),
      makeCell(formatCurrency(remaining), remaining < 0 ? "over-budget" : ""),
      editCell,
    );
    tbody.append(row);
  }
}

// Run an async function; if it fails, wait briefly and try one more time.
async function withRetry(fn, delayMs = 500) {
  try {
    return await fn();
  } catch (error) {
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    return fn();
  }
}

async function loadBudgets() {
  const month = document.getElementById("month-picker").value;
  if (!month) return;

  try {
    // Ask the API for all three things at the same time.
    const [expenses, budgets, categories] = await withRetry(() =>
      Promise.all([getAllExpenses(), getBudgets(month), getCategories()]),
    );

    renderBudgets(expenses, budgets, categories, month);
  } catch (error) {
    console.error("Could not load budgets:", error);
    setText("overall-budget", "Couldn't load, refresh to retry");
    setText("spent-total", "—");
    setText("remaining-total", "—");
  }
}

// Opens the dialog. Pass a budget to edit it, or nothing to add a new one.
async function openBudgetDialog(budget = null) {
  editingBudget = budget;
  form.reset();
  nameInput.value = "";
  errorText.textContent = "";
  setText("budget-title", budget ? "Edit Budget" : "Add Budget");
  setText("budget-month-label", `For ${monthPicker.value}`);

  // Keep the first option ("Overall"), remove the rest, then reload categories.
  while (select.options.length > 2) select.remove(2);

  let categories = [];
  try {
    categories = await getCategories();
    for (const category of categories) {
      const option = document.createElement("option");
      option.value = category._id;
      option.textContent = category.name;
      select.append(option);
    }
  } catch (error) {
    errorText.textContent = "Could not load categories.";
  }

  if (budget) {
    // Edit mode: pre-fill the form and lock the category.
    select.value = budget.categoryId ?? ""; // null -> "" = the Overall option
    select.disabled = true;
    amountInput.value = budget.amountCents / 100; // cents -> dollars

    const category = categories.find((c) => c._id === budget.categoryId);
    nameInput.value = category ? category.name : "";
  } else {
    select.disabled = false;
  }

  updateNameField();
  dialog.showModal();
}

// Returns an error message if saving this amount would make the category
// budgets add up to more than the overall budget, otherwise null.
async function checkBudgetLimit(amountCents, isOverall) {
  const budgets = await getBudgets(monthPicker.value);
  const overall = budgets.find((b) => b.categoryId === null);

  // Sum of category budgets, leaving out the one being edited (it's being replaced).
  const otherCategoriesTotal = budgets
    .filter((b) => b.categoryId !== null && b._id !== editingBudget?._id)
    .reduce((sum, b) => sum + b.amountCents, 0);

  if (isOverall) {
    // Lowering the overall budget below what categories already use.
    if (amountCents < otherCategoriesTotal) {
      return `Overall budget can't be less than your category budgets (${formatCurrency(otherCategoriesTotal)}).`;
    }
    return null;
  }

  if (!overall) {
    return "Set an overall monthly budget before adding category budgets.";
  }

  const available = overall.amountCents - otherCategoriesTotal;
  if (amountCents > available) {
    return `This would exceed your overall budget. You have ${formatCurrency(Math.max(available, 0))} left to assign.`;
  }
  return null;
}

function initBudgetForm() {
  document
    .getElementById("add-budget-btn")
    .addEventListener("click", () => openBudgetDialog());

  document.getElementById("budget-cancel").addEventListener("click", () => {
    dialog.close();
  });
  document
    .getElementById("budget-close")
    .addEventListener("click", () => dialog.close());

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    errorText.textContent = "";

    try {
      const amountCents = dollarsToCents(amountInput.value);

      // Block budgets that push the category total past the overall budget.
      const isOverall = editingBudget
        ? editingBudget.categoryId === null
        : !select.value;
      const limitError = await checkBudgetLimit(amountCents, isOverall);
      if (limitError) {
        errorText.textContent = limitError;
        return;
      }

      // Work out which category this budget belongs to.
      let categoryId = select.value || null;
      const typedName = nameInput.value.trim();

      if (select.value === "__new__") {
        // Creating a brand-new category first.
        if (!typedName) {
          errorText.textContent = "Enter a category name.";
          return;
        }
        const created = await createCategory({ name: typedName });
        categoryId = created._id;
      } else if (
        editingBudget &&
        editingBudget.categoryId !== null &&
        typedName
      ) {
        // Editing: rename the category (the budget itself has no name).
        await updateCategory(editingBudget.categoryId, { name: typedName });
      }

      let saved;
      if (editingBudget) {
        saved = await updateBudget(editingBudget._id, { amountCents });
      } else {
        saved = await createBudget({
          month: monthPicker.value,
          categoryId,
          amountCents,
        });
      }

      // Show the new overall amount right away, without waiting for the reload.
      if (saved.categoryId === null) {
        setText("overall-budget", formatCurrency(saved.amountCents));
      }

      dialog.close();
      loadBudgets();
    } catch (error) {
      errorText.textContent = error.message;
    }
  });
}

function initBudgets() {
  const picker = document.getElementById("month-picker");

  // Default to the current month, e.g. "2026-12".
  const today = new Date();
  picker.value = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;

  // Reload whenever the user picks another month.
  picker.addEventListener("change", loadBudgets);
  initBudgetForm();
  loadBudgets();
}

initBudgets();
