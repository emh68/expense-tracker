import {
  createCategory,
  getCategories,
  updateCategory,
} from "./expenseData.mjs";

const list = document.getElementById("category-list");
const form = document.getElementById("category-form");
const nameInput = document.getElementById("category-name");
const colorInput = document.getElementById("category-color");
const hexLabel = document.getElementById("category-hex");
const activeInput = document.getElementById("category-active");
const editorTitle = document.getElementById("editor-title");
const errorText = document.getElementById("category-error");

// null = adding a new category; an object = editing that category.
let editing = null;

// Fill the form for a category, or reset it for a new one.
function startEditing(category = null) {
  editing = category;
  errorText.textContent = "";
  editorTitle.textContent = category ? "Edit Category" : "New Category";
  nameInput.value = category ? category.name : "";
  colorInput.value = category ? category.color : "#64748b";
  activeInput.checked = category ? category.isActive : true;
  hexLabel.textContent = colorInput.value.toUpperCase();
  nameInput.focus();
}

function renderCategories(categories) {
  list.replaceChildren();

  for (const category of categories) {
    const item = document.createElement("li");

    const swatch = document.createElement("span");
    swatch.className = "category-swatch";
    swatch.style.backgroundColor = category.color;

    const name = document.createElement("span");
    name.className = "category-name";
    name.textContent = category.name;

    const status = document.createElement("span");
    status.className = "category-status";
    status.textContent = category.isActive ? "Active" : "Inactive";

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "link-btn";
    editBtn.textContent = "Edit";
    editBtn.addEventListener("click", () => startEditing(category));

    item.append(swatch, name, status, editBtn);
    list.append(item);
  }
}

async function loadCategories() {
  try {
    renderCategories(await getCategories());
  } catch (error) {
    list.textContent = "Could not load categories.";
  }
}

colorInput.addEventListener("input", () => {
  hexLabel.textContent = colorInput.value.toUpperCase();
});

document
  .getElementById("add-category-btn")
  .addEventListener("click", () => startEditing());

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  errorText.textContent = "";

  const name = nameInput.value.trim();
  if (!name) {
    errorText.textContent = "Enter a category name.";
    return;
  }

  try {
    if (editing) {
      await updateCategory(editing._id, {
        name,
        color: colorInput.value,
        isActive: activeInput.checked,
      });
    } else {
      await createCategory({ name, color: colorInput.value });
    }

    startEditing(); // reset the form to "New Category"
    loadCategories();
  } catch (error) {
    errorText.textContent = error.message;
  }
});

loadCategories();
