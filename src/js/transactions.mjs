import { getCategories, addExpense } from "./expenseData.mjs";
import { dollarsToCents } from "./currency.mjs";

const categoryList = document.getElementById("categoryId");
const dateInput = document.getElementById("expenseDate");
const amountInput = document.getElementById("expenseAmount");
const merchantInput = document.getElementById("merchant");
const notesInput = document.getElementById("notes");
const formMessage = document.getElementById("formMessage");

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

const expensesForm = document.getElementById("expenseForm");

expensesForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const newExpense = {
      expenseDate: dateInput.value,
      amountCents: dollarsToCents(amountInput.value),
      categoryId: categoryList.value,
      merchant: merchantInput.value,
      notes: notesInput.value,
    };
    await addExpense(newExpense);
    formMessage.textContent = "Expense was added!";
    expensesForm.reset();
  } catch (error) {
    formMessage.textContent = error.message;
  }
});
