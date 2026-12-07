import {
  getCategories,
  addExpense,
  getAllExpenses,
  deleteExpense,
  updateExpense,
} from "./expenseData.mjs";
import { dollarsToCents, formatCurrency } from "./currency.mjs";
import { createIcons, Pencil, Trash } from "lucide";

const categoryList = document.getElementById("categoryId");
const dateInput = document.getElementById("expenseDate");
const amountInput = document.getElementById("expenseAmount");
const merchantInput = document.getElementById("merchant");
const notesInput = document.getElementById("notes");
const formMessage = document.getElementById("formMessage");
const expensesForm = document.getElementById("expenseForm");
const submitButton = expensesForm.querySelector("button[type='submit']");
let editingId = null;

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

    if (editingId) {
      await updateExpense({
        id: editingId,
        ...newExpense,
      });
      formMessage.textContent = "Expense updated!";
    } else {
      await addExpense(newExpense);
      formMessage.textContent = "Expense added successfully!";
    }

    expensesForm.reset();
    editingId = null;
    showHistory();
  } catch (error) {
    formMessage.textContent = error.message;
  } finally {
    submitButton.disabled = false;
    if (editingId) {
      submitButton.textContent = "Save Changes";
    } else {
      submitButton.textContent = "+ Add Expense";
    }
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
      const deleteBtn = document.createElement("button");
      const editBtn = document.createElement("button");

      editBtn.addEventListener("click", () => {
        editingId = expense._id;
        merchantInput.value = expense.merchant;
        notesInput.value = expense.notes;
        categoryList.value = expense.categoryId;
        amountInput.value = (expense.amountCents / 100).toFixed(2);
        dateInput.value = expense.expenseDate.slice(0, 10);
        submitButton.textContent = "Save Changes";
        expensesForm.scrollIntoView({ behavior: "smooth" });
      });

      deleteBtn.addEventListener("click", async () => {
        const approval = confirm("Want to delete this expense?");
        if (!approval) return;
        try {
          await deleteExpense(expense._id);
          showHistory();
        } catch (error) {
          console.log(error.message);
        }
      });
      const editIcon = document.createElement("i");
      const deleteIcon = document.createElement("i");

      editIcon.setAttribute("data-lucide", "pencil");
      deleteIcon.setAttribute("data-lucide", "trash");
      deleteBtn.setAttribute("aria-label", "Delete Expense");
      editBtn.setAttribute("aria-label", "Edit Expense");
      deleteBtn.append(deleteIcon);
      editBtn.append(editIcon);

      deleteBtn.className = "delete-btn";
      editBtn.className = "edit-btn";
      deleteBtn.type = "button";
      editBtn.type = "button";
      actionsCell.append(editBtn);
      actionsCell.append(deleteBtn);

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
    createIcons({
      icons: {
        Pencil,
        Trash,
      },
    });
  } catch (error) {
    console.log(error.message);
    hcount.textContent = error.message;
  }
}

showHistory();
