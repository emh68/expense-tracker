import { getCategories, addExpense, getAllExpenses } from "./expenseData.mjs";
import { dollarsToCents, formatCurrency } from "./currency.mjs";

const categoryList = document.getElementById("categoryId");
const dateInput = document.getElementById("expenseDate");
const amountInput = document.getElementById("expenseAmount");
const merchantInput = document.getElementById("merchant");
const notesInput = document.getElementById("notes");
const formMessage = document.getElementById("formMessage");
const expensesForm = document.getElementById("expenseForm");
const submitButton = expensesForm.querySelector("button[type='submit']");

/* Data for table */
const tbody = document.getElementById("tableBody");
const hcount = document.getElementById("historyCount");
const tablemessage = document.getElementById("emptyMessage");

async function showCategories() {
  try {
    const categories = await getCategories();

    for (const category of categories) {
      const option = document.createElement("option");
      option.value = category._id;
      option.textContent = category.name;
      categoryList.append(option);
    }
  } catch (error) {
    formMessage.textContent = error.message;
  }
}

showCategories();

expensesForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (submitButton.disabled) return;

  submitButton.disabled = true;
  submitButton.textContent = "Saving...";
  formMessage.textContent = "Saving expense...";

  try {
    const newExpense = {
      expenseDate: dateInput.value,
      amountCents: dollarsToCents(amountInput.value),
      categoryId: categoryList.value,
      merchant: merchantInput.value,
      notes: notesInput.value,
    };

    await addExpense(newExpense);

    formMessage.textContent = "Expense added successfully!";
    expensesForm.reset();
    showHistory();
  } catch (error) {
    formMessage.textContent = error.message;
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = "+ Add Expense";
  }
});

function formatDate(dateText) {
  return new Date(dateText).toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function makeCell(text) {
  const cell = document.createElement("td");
  cell.textContent = text;
  return cell;
}

async function showHistory() {
  try {
    const expenses = await getAllExpenses();
    const categories = await getCategories();
    tbody.innerHTML = ""; /* Clearing*/

    if (expenses.length === 0) {
      tablemessage.textContent = "No Transactions Yet";
      return;
    }

    tablemessage.textContent = "";

    for (const expense of expenses) {
      const category = categories.find(
        (item) => item._id === expense.categoryId,
      );
      const trow = document.createElement("tr");
      const dateCell = makeCell(formatDate(expense.expenseDate));
      const merchantCell = makeCell(expense.merchant);
      const categoryCell = makeCell(category?.name ?? "Unknown");
      const amountCell = makeCell(formatCurrency(expense.amountCents));
      const actionsCell = makeCell("");

      trow.append(
        dateCell,
        merchantCell,
        categoryCell,
        amountCell,
        actionsCell,
      );
      tbody.append(trow);
    }
    hcount.textContent = `Showing ${expenses.length} transactions`;
  } catch (error) {
    console.log(error.message);
    hcount.textContent = error.message;
  }
}

showHistory();
