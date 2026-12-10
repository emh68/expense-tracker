import Chart from "chart.js/auto";
import { getAllExpenses, getBudgets, getCategories } from "./expenseData.mjs";
import { formatCurrency } from "./currency.mjs";
import { getCategoryColor } from "./categoryColors.mjs";
import { generateSpendingInsights } from "./ai.mjs";

const periodTop = document.getElementById("report-period-top");
const periodSelect = document.getElementById("report-period");
const categorySelect = document.getElementById("report-category");
const compareSelect = document.getElementById("report-compare");
const status = document.getElementById("report-status");
const exportButton = document.getElementById("export-report");

// AI card elements
const insightsButton = document.getElementById("generate-insights");
const aiStatus = document.getElementById("ai-status");
const aiOutput = document.getElementById("ai-insights-output");

let expenses = [];
let categories = [];
let budgetsByMonth = new Map();
let missingBudgetMonths = new Set();
let trendChart = null;
let categoryChart = null;
let reportRows = [];
let requestNumber = 0;

//Variables to manage AI functions -- represent the state of the AI feature
let insightsData = null; //Stores a snapshot of the current report to provide to AI.
let generatingInsights = false; //Prevents the user from starting multiple AI requests simultaneously.
let reportsReady = false; //Prevents AI from analyzing incomplete financial data.

function dateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function monthKey(date) {
  return dateKey(date).slice(0, 7);
}

function monthName(date) {
  return date.toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

function getBuckets(period) {
  const today = new Date();
  const current = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
  );
  const buckets = [];

  if (period === "week") {
    const monday = new Date(current);
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));

    for (
      const date = new Date(monday);
      date <= current;
      date.setDate(date.getDate() + 1)
    ) {
      buckets.push({
        label: date.toLocaleDateString("en-US", {
          weekday: "short",
          day: "numeric",
        }),
        fullLabel: date.toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
        }),
        start: dateKey(date),
        end: dateKey(date),
        monthly: false,
      });
    }
  } else if (period === "month") {
    const first = new Date(current.getFullYear(), current.getMonth(), 1);

    for (const start = new Date(first); start <= current; ) {
      const end = new Date(start);
      end.setDate(start.getDate() + (6 - ((start.getDay() + 6) % 7)));
      if (end > current) end.setTime(current.getTime());

      buckets.push({
        label: `${start.getDate()}–${end.getDate()}`,
        fullLabel: `${start.toLocaleDateString("en-US", { month: "short", day: "numeric" })}–${end.getDate()}, ${end.getFullYear()}`,
        start: dateKey(start),
        end: dateKey(end),
        monthly: false,
      });
      start.setDate(end.getDate() + 1);
    }
  } else {
    const count = Number(period);
    for (let index = count - 1; index >= 0; index--) {
      const start = new Date(
        current.getFullYear(),
        current.getMonth() - index,
        1,
      );
      const end =
        index === 0
          ? new Date(current)
          : new Date(start.getFullYear(), start.getMonth() + 1, 0);
      buckets.push({
        label: start.toLocaleDateString("en-US", { month: "short" }),
        fullLabel: monthName(start),
        start: dateKey(start),
        end: dateKey(end),
        monthly: true,
      });
    }
  }
  return buckets;
}

function monthsForBuckets(buckets) {
  const months = new Set();
  for (const bucket of buckets) {
    const start = new Date(`${bucket.start}T12:00:00`);
    const end = new Date(`${bucket.end}T12:00:00`);
    const date = new Date(start.getFullYear(), start.getMonth(), 1);
    while (date <= end) {
      months.add(monthKey(date));
      date.setMonth(date.getMonth() + 1);
    }
  }
  return [...months];
}

function budgetForMonth(month, selectedCategory) {
  if (missingBudgetMonths.has(month)) return null;
  const budgets = budgetsByMonth.get(month) || [];
  const budget = budgets.find((item) =>
    selectedCategory
      ? String(item.categoryId) === selectedCategory
      : item.categoryId == null,
  );
  return budget ? budget.amountCents : null;
}

function budgetForBucket(bucket, selectedCategory) {
  if (bucket.monthly)
    return budgetForMonth(bucket.start.slice(0, 7), selectedCategory);

  let total = 0;
  const first = new Date(`${bucket.start}T12:00:00`);
  const last = new Date(`${bucket.end}T12:00:00`);

  for (
    const date = new Date(first);
    date <= last;
    date.setDate(date.getDate() + 1)
  ) {
    const amount = budgetForMonth(monthKey(date), selectedCategory);
    if (amount === null) return null;
    const days = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
    total += amount / days;
  }
  return Math.round(total);
}

function setText(id, text) {
  document.getElementById(id).textContent = text;
}

function updateCategories() {
  const selected = categorySelect.value;
  categorySelect.replaceChildren(new Option("All Categories", ""));
  for (const category of categories) {
    categorySelect.add(new Option(category.name, String(category._id)));
  }
  categorySelect.value = selected;
}

function selectedExpenses(buckets) {
  const start = buckets[0].start;
  const end = buckets[buckets.length - 1].end;
  const category = categorySelect.value;
  return expenses.filter((expense) => {
    const date =
      typeof expense.expenseDate === "string"
        ? expense.expenseDate.slice(0, 10)
        : "";
    return (
      date >= start &&
      date <= end &&
      (!category || String(expense.categoryId) === category)
    );
  });
}

function getRows(buckets, currentExpenses) {
  return buckets.map((bucket) => {
    const group = currentExpenses.filter((expense) => {
      const day = expense.expenseDate.slice(0, 10);
      return day >= bucket.start && day <= bucket.end;
    });
    const spent = group.reduce((sum, expense) => sum + expense.amountCents, 0);
    return {
      label: bucket.fullLabel,
      shortLabel: bucket.label,
      spent,
      budget: budgetForBucket(bucket, categorySelect.value),
      count: group.length,
    };
  });
}

function renderCards(rows, currentExpenses, buckets) {
  const period = periodSelect.value;
  const total = currentExpenses.reduce(
    (sum, expense) => sum + expense.amountCents,
    0,
  );
  const monthly = !["week", "month"].includes(period);
  const numberOfDays = rows.reduce((days, row, index) => {
    const start = new Date(`${buckets[index].start}T12:00:00`);
    const end = new Date(`${buckets[index].end}T12:00:00`);
    return days + Math.round((end - start) / 86400000) + 1;
  }, 0);
  const divisor = monthly ? rows.length : numberOfDays;
  const highest = Math.max(0, ...rows.map((row) => row.spent));

  setText(
    "report-total-label",
    monthly ? `${period}-Month Spending` : "Period Spending",
  );
  setText(
    "report-average-label",
    monthly ? "Monthly Average" : "Daily Average",
  );
  setText(
    "report-highest-label",
    monthly
      ? "Highest Monthly Spending"
      : period === "week"
        ? "Highest Daily Spending"
        : "Highest Weekly Spending",
  );
  setText("report-total", formatCurrency(total));
  setText(
    "report-average",
    formatCurrency(Math.round(total / Math.max(1, divisor))),
  );
  setText("report-highest", formatCurrency(highest));
}

function renderTrends(rows) {
  if (trendChart) trendChart.destroy();
  const showBudget = compareSelect.value === "budget";
  const hasBudget = showBudget && rows.some((row) => row.budget !== null);

  document.getElementById("report-budget-legend").style.display = hasBudget
    ? "inline-flex"
    : "none";
  document.getElementById("report-budget-legend-label").textContent = [
    "week",
    "month",
  ].includes(periodSelect.value)
    ? "Budget Pace"
    : "Budget";

  const datasets = [
    {
      type: "bar",
      label: "Spending",
      data: rows.map((row) => row.spent / 100),
      backgroundColor: "#9333ea",
      borderRadius: 4,
      maxBarThickness: 44,
    },
  ];

  if (hasBudget) {
    datasets.push({
      type: "line",
      label: ["week", "month"].includes(periodSelect.value)
        ? "Budget Pace"
        : "Budget",
      data: rows.map((row) => (row.budget === null ? null : row.budget / 100)),
      borderColor: "#1d4ed8",
      backgroundColor: "#ffffff",
      pointRadius: 4,
      pointBorderWidth: 2,
      tension: 0,
      spanGaps: false,
    });
  }

  trendChart = new Chart(document.getElementById("report-trends-chart"), {
    type: "bar",
    data: { labels: rows.map((row) => row.shortLabel), datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (context) =>
              `${context.dataset.label}: ${formatCurrency(Math.round(context.parsed.y * 100))}`,
          },
        },
      },
      scales: {
        x: { grid: { display: false } },
        y: {
          beginAtZero: true,
          ticks: {
            callback: (value) => `$${Number(value).toLocaleString("en-US")}`,
          },
        },
      },
    },
  });
}

function renderCategories(currentExpenses) {
  if (categoryChart) categoryChart.destroy();
  const totals = new Map();
  for (const expense of currentExpenses) {
    const id = String(expense.categoryId);
    totals.set(id, (totals.get(id) || 0) + expense.amountCents);
  }

  const entries = [...totals.entries()].sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((sum, [, cents]) => sum + cents, 0);
  const legend = document.getElementById("report-category-legend");
  legend.replaceChildren();

  if (!entries.length) {
    const note = document.createElement("p");
    note.className = "report-empty";
    note.textContent = "No spending recorded for this period.";
    legend.append(note);
  }

  for (const [id, cents] of entries) {
    const category = categories.find((item) => String(item._id) === id);
    const row = document.createElement("div");
    row.className = "report-legend-row";
    const color = document.createElement("span");
    color.className = "report-color";
    color.style.backgroundColor = getCategoryColor(id, categories);
    const name = document.createElement("span");
    name.className = "report-legend-name";
    name.textContent = category?.name || "Unknown";
    const amount = document.createElement("span");
    amount.className = "report-legend-amount";
    amount.textContent = `${total ? ((cents / total) * 100).toFixed(1) : "0.0"}% · ${formatCurrency(cents)}`;
    row.append(color, name, amount);
    legend.append(row);
  }

  const centerLabel = {
    id: "reportCenterLabel",
    afterDraw(chart) {
      const { ctx, chartArea } = chart;
      if (total === 0) return;
      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "bold 17px Arial";
      ctx.fillStyle = "#1e293b";
      ctx.fillText(
        formatCurrency(total),
        (chartArea.left + chartArea.right) / 2,
        (chartArea.top + chartArea.bottom) / 2,
      );
      ctx.restore();
    },
  };

  categoryChart = new Chart(document.getElementById("report-category-chart"), {
    type: "doughnut",
    data: {
      labels: entries.map(
        ([id]) =>
          categories.find((c) => String(c._id) === id)?.name || "Unknown",
      ),
      datasets: [
        {
          data: entries.map(([, cents]) => cents / 100),
          backgroundColor: entries.map(([id]) =>
            getCategoryColor(id, categories),
          ),
          borderWidth: 0,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: "65%",
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (context) =>
              `${context.label}: ${formatCurrency(Math.round(context.parsed * 100))}`,
          },
        },
      },
    },
    plugins: [centerLabel],
  });
}

function renderTable(rows) {
  const showBudget = compareSelect.value === "budget";
  document.querySelectorAll(".report-budget-column").forEach((column) => {
    column.hidden = !showBudget;
  });
  setText(
    "report-table-title",
    periodSelect.value === "week"
      ? "Daily Spending Summary"
      : periodSelect.value === "month"
        ? "Weekly Spending Summary"
        : "Monthly Spending Summary",
  );
  setText(
    "report-row-heading",
    periodSelect.value === "week"
      ? "Day"
      : periodSelect.value === "month"
        ? "Week"
        : "Month",
  );

  const tbody = document.getElementById("report-rows");
  tbody.replaceChildren();

  for (const row of [...rows].reverse()) {
    const tr = document.createElement("tr");
    const values = [row.label, formatCurrency(row.spent)];
    if (showBudget) {
      values.push(row.budget === null ? "Not set" : formatCurrency(row.budget));
      values.push(
        row.budget === null
          ? "—"
          : `${formatCurrency(Math.abs(row.budget - row.spent))} ${row.spent > row.budget ? "over" : row.spent < row.budget ? "under" : "on budget"}`,
      );
    }
    values.push(String(row.count));
    for (const value of values) {
      const td = document.createElement("td");
      td.textContent = value;
      if (value.endsWith(" over")) td.className = "report-negative";
      if (value.endsWith(" under")) td.className = "report-positive";
      tr.append(td);
    }
    tbody.append(tr);
  }
  exportButton.disabled = !rows.length;
}

//AI
function buildInsightsData(rows, currentExpenses, buckets) {
  const categoryTotals = new Map();

  for (const expense of currentExpenses) {
    const categoryId = String(expense.categoryId);

    const previousTotal = categoryTotals.get(categoryId) || 0;

    categoryTotals.set(categoryId, previousTotal + expense.amountCents);
  }

  const totalSpent = rows.reduce((sum, row) => sum + row.spent, 0);

  const transactionCount = currentExpenses.length;

  const showBudget = compareSelect.value === "budget";

  const budgetComplete = showBudget && rows.every((row) => row.budget !== null);

  const totalBudget = budgetComplete
    ? rows.reduce((sum, row) => sum + row.budget, 0)
    : null;

  const spendingByCategory = [...categoryTotals.entries()]
    .map(([id, amount]) => {
      const category = categories.find((item) => String(item._id) === id);

      return {
        category: category?.name || "Unknown",
        amount: amount / 100,
        percentage:
          totalSpent > 0 ? Number(((amount / totalSpent) * 100).toFixed(1)) : 0,
      };
    })
    .sort((a, b) => b.amount - a.amount);

  return {
    reportingPeriod: periodSelect.selectedOptions[0].textContent,

    startDate: buckets[0].start,

    endDate: buckets[buckets.length - 1].end,

    categoryFilter: categorySelect.selectedOptions[0].textContent,

    currency: "USD",

    totalSpent: totalSpent / 100,

    transactionCount,

    totalBudget: totalBudget === null ? null : totalBudget / 100,

    budgetRemaining:
      totalBudget === null ? null : (totalBudget - totalSpent) / 100,

    budgetBasis: !showBudget
      ? "Budget comparison disabled"
      : ["week", "month"].includes(periodSelect.value)
        ? "Prorated monthly budget through the selected dates"
        : "Full monthly budgets, including the current partial month",

    spendingByCategory,

    spendingByPeriod: rows.map((row, index) => ({
      period: row.label,
      startDate: buckets[index].start,
      endDate: buckets[index].end,
      spending: row.spent / 100,
      budget: !showBudget || row.budget === null ? null : row.budget / 100,
      budgetRemaining:
        !showBudget || row.budget === null
          ? null
          : (row.budget - row.spent) / 100,
      transactions: row.count,
    })),
  };
}

function renderReports() {
  if (!reportsReady) return;

  const buckets = getBuckets(periodSelect.value);
  const currentExpenses = selectedExpenses(buckets);
  reportRows = getRows(buckets, currentExpenses);
  setText(
    "report-date-range",
    `${buckets[0].fullLabel} – ${buckets[buckets.length - 1].fullLabel}`,
  );
  renderCards(reportRows, currentExpenses, buckets);
  renderTrends(reportRows);
  renderCategories(currentExpenses);
  renderTable(reportRows);

  // Prepare the data for AI
  insightsData =
    currentExpenses.length > 0
      ? buildInsightsData(reportRows, currentExpenses, buckets)
      : null;

  // Clear insights from the previous report.
  aiOutput.textContent = "";

  aiStatus.textContent = insightsData
    ? ""
    : "No expenses available to analyze for this period.";

  insightsButton.disabled = generatingInsights || !insightsData;
}

async function loadReports() {
  const myRequest = ++requestNumber;
  reportsReady = false;
  insightsData = null;

  insightsButton.disabled = true;
  aiOutput.textContent = "";
  aiStatus.textContent = "Waiting for report data...";
  status.textContent = "Loading reports...";
  exportButton.disabled = true;
  try {
    const [loadedExpenses, loadedCategories] = await Promise.all([
      getAllExpenses(),
      getCategories(),
    ]);
    if (myRequest !== requestNumber) return;
    expenses = loadedExpenses;
    categories = loadedCategories;
    updateCategories();
    budgetsByMonth = new Map();
    missingBudgetMonths = new Set();

    const months = monthsForBuckets(getBuckets(periodSelect.value));
    for (const month of months) {
      try {
        budgetsByMonth.set(month, await getBudgets(month));
      } catch (error) {
        console.error(`Could not load budgets for ${month}:`, error);
        missingBudgetMonths.add(month);
      }
      if (myRequest !== requestNumber) return;
    }
    reportsReady = true;
    renderReports();
    status.textContent = missingBudgetMonths.size
      ? "Some budget information is unavailable. Spending figures are still shown."
      : "";
  } catch (error) {
    if (myRequest !== requestNumber) return;
    reportsReady = false;
    insightsData = null;
    insightsButton.disabled = true;
    aiStatus.textContent = "Report data could not be loaded.";
    console.error("Could not load reports:", error);
    status.textContent =
      "Could not load Reports. Check that the backend server is running, then refresh the page.";
  }
}

function exportReport() {
  const showBudget = compareSelect.value === "budget";
  const headers = ["Period", "Total Spent"];
  if (showBudget) headers.push("Budget", "Difference");
  headers.push("Transactions");

  const lines = [headers];
  for (const row of [...reportRows].reverse()) {
    const values = [row.label, (row.spent / 100).toFixed(2)];
    if (showBudget) {
      values.push(row.budget === null ? "" : (row.budget / 100).toFixed(2));
      values.push(
        row.budget === null ? "" : ((row.budget - row.spent) / 100).toFixed(2),
      );
    }
    values.push(String(row.count));
    lines.push(values);
  }

  const csv = lines
    .map((line) =>
      line.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(","),
    )
    .join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `expense-report-${periodSelect.value}-${dateKey(new Date())}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// AI event handler
async function handleGenerateInsights() {
  if (!insightsData || generatingInsights) {
    return;
  }

  const currentReport = insightsData;

  generatingInsights = true;

  insightsButton.disabled = true;
  insightsButton.textContent = "Generating...";

  aiStatus.textContent = "Initializing AI...";
  aiOutput.textContent = "";

  try {
    const response = await generateSpendingInsights(
      currentReport,
      (message) => {
        if (currentReport === insightsData) {
          aiStatus.textContent = message;
        }
      },
    );

    if (currentReport === insightsData) {
      aiOutput.textContent = response;
      aiStatus.textContent = "Analysis complete.";
    }
  } catch (error) {
    console.error("AI generation failed:", error);

    if (currentReport === insightsData) {
      aiStatus.textContent = error.message || "Could not generate AI insights.";
    }
  } finally {
    generatingInsights = false;

    insightsButton.disabled = !insightsData;
    insightsButton.textContent = "Generate Insights";
  }
}
periodTop.addEventListener("change", () => {
  periodSelect.value = periodTop.value;
  loadReports();
});
periodSelect.addEventListener("change", () => {
  periodTop.value = periodSelect.value;
  loadReports();
});
categorySelect.addEventListener("change", renderReports);
compareSelect.addEventListener("change", renderReports);
exportButton.addEventListener("click", exportReport);
insightsButton.addEventListener("click", handleGenerateInsights);
loadReports();
