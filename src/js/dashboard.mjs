import { formatCurrency } from "./currency.mjs";
import { getAllExpenses, getBudgets, getCategories } from "./expenseData.mjs";
import Chart from "chart.js/auto";
import { getCategoryColor } from "./categoryColors.mjs";
import { getTrendMonths, renderTrendsChart } from "./trends.mjs";

export function expensesForMonth(expenses, month) {
  return expenses.filter((expense) =>
    typeof expense.expenseDate === "string" &&
    expense.expenseDate.slice(0, 7) === month,
  );
}

export function spendingCents(expenses) {
  return expenses.reduce((total, expense) => total + expense.amountCents, 0);
}

export function spendingByCategory(expenses) {
  return expenses.reduce((totals, expense) => {
    const categoryId = expense.categoryId;
    totals[categoryId] = (totals[categoryId] || 0) + expense.amountCents;
    return totals;
  }, {});
}

let categoryChart = null;
export function renderCategoryChart(expenses, categories) {
  const container = document.getElementById("category-chart");
  if (!container) return;

  if (categoryChart) categoryChart.destroy();
  categoryChart = null;
  container.replaceChildren();

  const totals = spendingByCategory(expenses);
  const entries = Object.entries(totals).filter(([, cents]) => cents > 0).sort((a, b) => b[1] - a[1]);

  if (entries.length === 0) {
    container.textContent = "No spending data this month.";
    return;
  }

  const totalCents = entries.reduce((total, [, cents]) => total + cents, 0);
  const names = new Map(categories.map((category) => [
    String(category.id ?? category._id), category.name,
  ]));

  const chartArea = document.createElement("div");
  chartArea.className = "category-chart-visual";

  const canvas = document.createElement("canvas");
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Spending by category");
  chartArea.append(canvas);

  const legend = document.createElement("div");
  legend.className = "category-legend";

  for (const [id, cents] of entries) {
    const row = document.createElement("div");
    row.className = "category-legend-row";

    const swatch = document.createElement("span");
    swatch.className = "category-color-swatch";
    swatch.style.backgroundColor = getCategoryColor(id, categories);

    const name = document.createElement("span");
    name.className = "category-legend-name";
    name.textContent = names.get(id) || "Category unavailable";

    const percentage = document.createElement("span");
    percentage.className = "category-legend-percent";
    percentage.textContent = `${((cents / totalCents) * 100).toFixed(1)}%`;

    const amount = document.createElement("strong");
    amount.className = "category-legend-amount";
    amount.textContent = formatCurrency(cents);

    row.append(swatch, name, percentage, amount);
    legend.append(row);
  }

  container.append(chartArea, legend);
  const styles = getComputedStyle(document.documentElement);
  const textColor = styles.getPropertyValue("--text").trim();
  const secondaryTextColor = styles.getPropertyValue("--secondary-text").trim();
  const fontFamily = getComputedStyle(document.body).fontFamily;

  const centerText = {
    id: "categoryCenterText",
    afterDatasetsDraw(chart) {
      const { ctx, chartArea } = chart;
      const x = (chartArea.left + chartArea.right) / 2;
      const y = (chartArea.top + chartArea.bottom) / 2;

      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = textColor;
      ctx.font = `bold 18px ${fontFamily}`;
      ctx.fillText(formatCurrency(totalCents), x, y - 12);
      ctx.font = `12px ${fontFamily}`;
      ctx.fillStyle = secondaryTextColor;
      ctx.fillText("Total", x, y + 12);
      ctx.restore();
    },
  };

  categoryChart = new Chart(canvas, {
    type: "doughnut",
    data: {
      labels: entries.map(([id]) => names.get(id) || "Category unavailable"),
      datasets: [{
        data: entries.map(([, cents]) => cents),
        backgroundColor: entries.map(([id]) => getCategoryColor(id, categories)),
        borderWidth: 0,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: "65%",
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: "#172337",
          callbacks: {
            label: (context) => {
              const percent = ((context.parsed / totalCents) * 100).toFixed(1);
              return `${context.label}: ${formatCurrency(context.parsed)} (${percent}%)`;
            },
          },
        },
      },
    },
    plugins: [centerText],
  });
}

function setText(id, value) {
  const element = document.getElementById(id);
  if (element) element.textContent = value;
}

function makeTransactionRow(expense, categoryNames, categories) {
  const row = document.createElement("div");
  row.className = "transaction-row";

  const date = document.createElement("span");
  date.className = "recent-transaction-date";
  const expenseDate = new Date(`${expense.expenseDate.slice(0, 10)}T12:00:00`);
  date.textContent = expenseDate.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  const merchant = document.createElement("strong");
  merchant.className = "recent-transaction-merchant";
  merchant.textContent = expense.merchant;

  const category = document.createElement("span");
  category.className = "recent-transaction-category";
  category.textContent = categoryNames.get(String(expense.categoryId)) || "Category";

  const color = getCategoryColor(String(expense.categoryId), categories);
  category.style.color = `color-mix(in srgb, ${color} 75%, black)`;
  category.style.backgroundColor = color + "22";

  const amount = document.createElement("span");
  amount.className = "transaction-amount";
  amount.textContent = `-${formatCurrency(expense.amountCents)}`;

  row.append(date, merchant, category, amount);
  return row;
}

function renderRecentTransactions(expenses, categoryNames, categories) {
  const container = document.getElementById("recent-transactions");
  if (!container) return;
  container.replaceChildren();

  if (expenses.length === 0) {
    container.textContent = "No transactions this month.";
    return;
  }

  const heading = document.createElement("div");
  heading.className = "recent-transactions-heading";

  for (const label of ["Date", "Merchant", "Category", "Amount"]) {
    const column = document.createElement("span");
    column.textContent = label;
    heading.append(column);
  }

  container.append(heading);

  const recent = [...expenses]
    .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate))
    .slice(0, 10);

  recent.forEach((expense) =>
    container.append(makeTransactionRow(expense, categoryNames, categories)));
}

export function renderBudgets(budgets, categoryNames, categoryTotals, categories) {
  const container = document.getElementById("budget-progress");
  if (!container) return;
  container.replaceChildren();

  const sortBy = document.getElementById("budget-sort")?.value || "percent";

  // Sort category budgets according to the selected option.
  const categoryBudgets = budgets
    .filter((budget) => budget.categoryId != null)
    .sort((a, b) => {
      const spentA = categoryTotals[String(a.categoryId)] || 0;
      const spentB = categoryTotals[String(b.categoryId)] || 0;

      if (sortBy === "budget") {
        return b.amountCents - a.amountCents;
      }

      if (sortBy === "spent") {
        return spentB - spentA || b.amountCents - a.amountCents;
      }

      const percentA = a.amountCents > 0
        ? spentA / a.amountCents
        : spentA > 0 ? Infinity : 0;

      const percentB = b.amountCents > 0
        ? spentB / b.amountCents
        : spentB > 0 ? Infinity : 0;

      if (percentA !== percentB) {
        return percentA > percentB ? -1 : 1;
      }

      return b.amountCents - a.amountCents;
    });

  if (categoryBudgets.length === 0) {
    container.textContent = "No category budgets configured yet.";
    return;
  }

  for (const budget of categoryBudgets) {
    const categoryId = String(budget.categoryId);
    const spent = categoryTotals[categoryId] || 0;
    const percent = budget.amountCents > 0
      ? Math.round((spent / budget.amountCents) * 100)
      : 0;

    const row = document.createElement("div");
    row.className = "budget-row";

    const details = document.createElement("div");
    details.className = "budget-details";

    const label = document.createElement("strong");
    label.textContent = categoryNames.get(categoryId) || "Category";

    const amount = document.createElement("span");

    if (spent > budget.amountCents) {
      const spentAmount = document.createElement("span");
      spentAmount.className = "over-budget";
      spentAmount.textContent = formatCurrency(spent);
      amount.append(spentAmount, ` / ${formatCurrency(budget.amountCents)}`);
    } else {
      amount.textContent = `${formatCurrency(spent)} / ${formatCurrency(budget.amountCents)}`;
    }

    details.append(label, amount);

    const track = document.createElement("div");
    track.className = "budget-track";

    const fill = document.createElement("div");
    fill.className = "budget-fill";
    fill.style.width = `${Math.min(100, Math.max(0, percent))}%`;
    fill.style.backgroundColor = spent > budget.amountCents ? "var(--negative-amount)" : getCategoryColor(categoryId, categories);

    track.append(fill);

    const percentage = document.createElement("small");
    percentage.className = "budget-percentage";
    percentage.textContent = `${percent}% used`;
    if (spent > budget.amountCents) {
      percentage.classList.add("over-budget");
    }

    const progress = document.createElement("div");
    progress.className = "budget-progress-line";
    progress.append(track, percentage);

    row.append(details, progress);
    container.append(row);
  }
}

// Compare spending with the previous calendar month.
function renderSpendingChange(expenses, month, spent) {
  const indicator = document.getElementById("spending-change");
  if (!indicator) return;

  indicator.classList.remove("positive", "negative");
  indicator.textContent = "";

  const [year, monthNumber] = month.split("-").map(Number);
  const previousDate = new Date(year, monthNumber - 2, 1);
  const previousMonth = `${previousDate.getFullYear()}-${String(previousDate.getMonth() + 1).padStart(2, "0")}`;

  const previousSpent = spendingCents(expensesForMonth(expenses, previousMonth));

  if (previousSpent <= 0) {
    indicator.textContent = "No prior spending comparison";
    return;
  }

  const change = ((spent - previousSpent) / previousSpent) * 100;

  if (change > 0) {
    indicator.textContent = `▲ +${change.toFixed(1)}% vs. prior month`;
    indicator.classList.add("negative");
  } else if (change < 0) {
    indicator.textContent = `▼ −${Math.abs(change).toFixed(1)}% vs. prior month`;
    indicator.classList.add("positive");
  } else {
    indicator.textContent = "No change vs. prior month";
  }
}

// Display the percentage of the monthly budget remaining.
function renderBudgetRemainingPercent(overallBudget, spent) {
  const indicator = document.getElementById("budget-remaining-percent");
  if (!indicator) return;
  const remainingAmount = document.getElementById("remaining-budget");
  remainingAmount?.classList.toggle(
    "over-budget",
    Boolean(overallBudget && spent > overallBudget.amountCents)
  );

  indicator.classList.remove("positive", "negative");
  indicator.textContent = "";

  if (!overallBudget || overallBudget.amountCents <= 0) return;

  const remaining = overallBudget.amountCents - spent;
  const percent = Math.abs(remaining / overallBudget.amountCents) * 100;

  if (remaining < 0) {
    indicator.textContent = `${percent.toFixed(1)}% over budget`;
    indicator.classList.add("negative");
  } else if (remaining > 0) {
    indicator.textContent = `${percent.toFixed(1)}% remaining`;
    indicator.classList.add("positive");
  } else {
    indicator.textContent = "0.0% remaining";
  }
}

function renderDashboard(expenses, budgets, categories, month) {
  const monthly = expensesForMonth(expenses, month);
  const monthlyBudgets = budgets.filter((budget) => budget.month === month);
  const spent = spendingCents(monthly);
  const overallBudget = monthlyBudgets.find((budget) => budget.categoryId === null);
  const categoryNames = new Map(categories.map(({ id, _id, name }) => [String(id ?? _id), name]));
  const categoryTotals = spendingByCategory(monthly);

  setText("monthly-spending", formatCurrency(spent));
  setText("monthly-budget", overallBudget ? formatCurrency(overallBudget.amountCents) : "Not set");
  setText("remaining-budget", overallBudget ? formatCurrency(overallBudget.amountCents - spent) : "—");
  setText("transaction-count", String(monthly.length));
  renderSpendingChange(expenses, month, spent);
  renderBudgetRemainingPercent(overallBudget, spent);
  renderRecentTransactions(monthly, categoryNames, categories);
  renderBudgets(monthlyBudgets, categoryNames, categoryTotals, categories);

  const budgetSort = document.getElementById("budget-sort");
  if (budgetSort) {
    budgetSort.onchange = () => {
      renderBudgets(monthlyBudgets, categoryNames, categoryTotals, categories);
    };
  }

  renderCategoryChart(monthly, categories);
}

let trendExpenses = [];
let trendBudgets = new Map();
let trendBudgetsAvailable = false;
let trendRequest = 0;

async function updateTrends() {
  const period = document.getElementById("trend-period")?.value || "6";
  const request = ++trendRequest;

  if (trendBudgetsAvailable) {
    const months = getTrendMonths(period);
    const missing = months.filter((month) => !trendBudgets.has(month));
    const results = await Promise.allSettled(missing.map(getBudgets));

    if (request !== trendRequest) return;

    results.forEach((result, index) => {
      if (result.status === "fulfilled" && Array.isArray(result.value)) {
        trendBudgets.set(missing[index], result.value);
      }
    });
  }

  if (request === trendRequest) {
    renderTrendsChart(trendExpenses, trendBudgets, period);
  }
}

async function loadDashboard() {
  const month = document.getElementById("month-picker")?.value;
  if (!month) return;

  try {
    const [expensesResult, budgetsResult, categoriesResult] =
      await Promise.allSettled([
        getAllExpenses(),
        getBudgets(month),
        getCategories(),
      ]);

    if (expensesResult.status !== "fulfilled" ||
        !Array.isArray(expensesResult.value)) {
      throw new Error("Unable to load expenses.");
    }

    const budgetsLoaded = budgetsResult.status === "fulfilled" &&
      Array.isArray(budgetsResult.value);

    const categoriesLoaded = categoriesResult.status === "fulfilled" &&
      Array.isArray(categoriesResult.value);

    const expenses = expensesResult.value;
    const budgets = budgetsLoaded ? budgetsResult.value : [];
    const categories = categoriesLoaded ? categoriesResult.value : [];

    renderDashboard(expenses, budgets, categories, month);

    trendExpenses = expenses;
    trendBudgetsAvailable = budgetsLoaded;
    if (budgetsLoaded) {
      trendBudgets.set(month, budgets);
    } else {
      trendBudgets.clear();
    }
    updateTrends();

    if (!budgetsLoaded) {
      setText("monthly-budget", "Unavailable");
      setText("remaining-budget", "—");
      setText("budget-progress", "Budget data is not available yet.");
    }
  } catch (error) {
    ++trendRequest;
    trendExpenses = [];
    trendBudgetsAvailable = false;
    trendBudgets.clear();
    console.error("Unable to load dashboard:", error);

    setText("monthly-spending", "—");
    setText("monthly-budget", "Unavailable");
    setText("remaining-budget", "—");
    setText("transaction-count", "—");
    setText("spending-change", "");
    setText("budget-remaining-percent", "");
    setText("category-chart", "Dashboard data is unavailable until the API is connected.");
    setText("trends-chart", "Dashboard data is unavailable until the API is connected.");
    setText("recent-transactions", "Unable to load transactions.");
    setText("budget-progress", "Unable to load budgets.");
  }
}

function initDashboard() {
  const monthPicker = document.getElementById("month-picker");
  if (!monthPicker) return;
  const today = new Date();
  monthPicker.value = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
  monthPicker.addEventListener("change", loadDashboard);
  document.getElementById("trend-period")?.addEventListener("change", updateTrends);
  loadDashboard();
}

if (typeof document !== "undefined") initDashboard();
