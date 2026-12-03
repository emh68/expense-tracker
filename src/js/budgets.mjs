import { dollarsToCents, formatCurrency } from "./currency.mjs";
import {
  createBudget,
  getAllExpenses,
  getBudgets,
  getCategories,
  updateBudget,
} from "./expenseData.mjs";

const dialog = document.getElementById("budget-dialog");
const form = document.getElementById("budget-form");
const select = document.getElementById("budget-category");
const amountInput = document.getElementById("budget-amount");
const errorText = document.getElementById("budget-form-error");
const monthPicker = document.getElementById("month-picker");

// null = we are adding a new budget; an object = we are editing that budget.
let editingBudget = null;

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
    editCell.append(editBtn);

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

async function loadBudgets() {
  const month = document.getElementById("month-picker").value;
  if (!month) return;

  try {
    // Ask the API for all three things at the same time.
    const [expenses, budgets, categories] = await Promise.all([
      getAllExpenses(),
      getBudgets(month),
      getCategories(),
    ]);

    renderBudgets(expenses, budgets, categories, month);
  } catch (error) {
    console.error("Could not load budgets:", error);
    setText("overall-budget", "Unavailable");
  }
}

// Opens the dialog. Pass a budget to edit it, or nothing to add a new one.
async function openBudgetDialog(budget = null) {
  editingBudget = budget;
  form.reset();
  errorText.textContent = "";
  setText("budget-title", budget ? "Edit Budget" : "Add Budget");
  setText("budget-month-label", `For ${monthPicker.value}`);

  // Keep the first option ("Overall"), remove the rest, then reload categories.
  while (select.options.length > 1) select.remove(1);

  try {
    const categories = await getCategories();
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
  } else {
    select.disabled = false;
  }

  dialog.showModal();
}

function initBudgetForm() {
  document
    .getElementById("add-budget-btn")
    .addEventListener("click", () => openBudgetDialog());

  document.getElementById("budget-cancel").addEventListener("click", () => {
    dialog.close();
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    errorText.textContent = "";

    try {
      const amountCents = dollarsToCents(amountInput.value);

      if (editingBudget) {
        await updateBudget(editingBudget._id, { amountCents });
      } else {
        await createBudget({
          month: monthPicker.value,
          categoryId: select.value || null,
          amountCents,
        });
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
