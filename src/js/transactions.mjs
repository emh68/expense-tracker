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
const cancelEdit = document.getElementById("cancelEdit");
const editTitle = document.getElementById("formTitle");

/*Table Filter Sections*/
const searchInput = document.getElementById("searchInput");
const filterCategory = document.getElementById("filterCategory");
const dateRange = document.getElementById("dateRange");
const sortBy = document.getElementById("sortBy");
const filterToggle = document.getElementById("filtersToggle");
const wrapper = document.getElementById("extraFilters");

let editingId = null;
let allExpenses = [];
let allCategories = [];

/* Data for table */
const tbody = document.getElementById("tableBody");
const hcount = document.getElementById("historyCount");
const tablemessage = document.getElementById("emptyMessage");

function stopEditing() {
  editingId = null;
  expensesForm.reset();
  expensesForm.classList.remove("editing");
  document.body.classList.remove("edit-mode");
  editTitle.textContent = "Add Expense";
  cancelEdit.hidden = true;
  submitButton.textContent = "+ Add Expense";
}

filterToggle.addEventListener("click", () => {
  const isOn = wrapper.classList.toggle("is-open");
  filterToggle.setAttribute("aria-expanded", isOn);
});

async function showCategories() {
  try {
    const categories = await getCategories();

    for (const category of categories) {
      const filterOptions = document.createElement("option");
      filterOptions.value = category._id;
      filterOptions.textContent = category.name;
      filterCategory.append(filterOptions);
      if (!category.isActive) continue;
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

    stopEditing();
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

function renderHistory() {
  tbody.innerHTML = ""; /* Clearing*/
  const searchText = searchInput.value.toLowerCase();
  const range = dateRange.value;
  const cutoff = new Date();
  if (range === "month") {
    cutoff.setDate(1);
  } else if (range === "3" || range === "6") {
    cutoff.setMonth(cutoff.getMonth() - Number(range));
  }
  const cutoffText = cutoff.toLocaleDateString("en-CA");
  const visible = allExpenses.filter((expense) => {
    const matchesSearch =
      expense.merchant.toLowerCase().includes(searchText) ||
      (expense.notes ?? "").toLowerCase().includes(searchText);
    const matchesCategory =
      filterCategory.value === "" ||
      expense.categoryId === filterCategory.value;
    const matchesDate =
      range === "all" || expense.expenseDate.slice(0, 10) >= cutoffText;
    return matchesSearch && matchesCategory && matchesDate;
  });

  if (sortBy.value === "newest") {
    visible.sort((a, b) => b.expenseDate.localeCompare(a.expenseDate));
  } else if (sortBy.value === "oldest") {
    visible.sort((a, b) => a.expenseDate.localeCompare(b.expenseDate));
  } else if (sortBy.value === "high") {
    visible.sort((a, b) => b.amountCents - a.amountCents);
  } else if (sortBy.value === "low") {
    visible.sort((a, b) => a.amountCents - b.amountCents);
  }

  if (visible.length === 0) {
    hcount.textContent = `Showing ${visible.length} transactions`;
    tablemessage.textContent = "No Transactions Yet";
    return;
  }

  tablemessage.textContent = "";

  for (const expense of visible) {
    const category = allCategories.find(
      (item) => item._id === expense.categoryId,
    );

    const trow = document.createElement("tr");
    const dateCell = makeCell(formatDate(expense.expenseDate));
    const merchantCell = makeCell(expense.merchant);
    const categoryCell = makeCell("");
    const amountCell = makeCell(formatCurrency(expense.amountCents));
    const actionsCell = makeCell("");
    const color = category?.color ?? "#64748b";
    const pill = document.createElement("span");
    pill.className = "category-pill";
    pill.textContent = category?.name ?? "Unknown";
    pill.style.color = color;
    pill.style.backgroundColor = color + "22";
    categoryCell.append(pill);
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
      formMessage.textContent = `Editing "${expense.merchant}". Change the fields and click Save Changes`;
      expensesForm.classList.add("editing");
      expensesForm.scrollIntoView({ behavior: "smooth", block: "start" });
      merchantInput.focus({ preventScroll: true });
      document.body.classList.add("edit-mode");
      editTitle.textContent = "Edit Expense";
      cancelEdit.hidden = false;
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

    trow.append(dateCell, merchantCell, categoryCell, amountCell, actionsCell);
    tbody.append(trow);
  }
  hcount.textContent = `Showing ${visible.length} transactions`;
  createIcons({
    icons: {
      Pencil,
      Trash,
    },
  });
}

searchInput.addEventListener("input", renderHistory);
filterCategory.addEventListener("change", renderHistory);
dateRange.addEventListener("change", renderHistory);
sortBy.addEventListener("change", renderHistory);
cancelEdit.addEventListener("click", () => {
  stopEditing();
  formMessage.textContent = "";
});

async function showHistory() {
  try {
    allExpenses = await getAllExpenses();
    allCategories = await getCategories();
    renderHistory();
  } catch (error) {
    console.log(error.message);
    hcount.textContent = error.message;
  }
}

showHistory();
