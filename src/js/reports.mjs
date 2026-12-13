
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

// Variables to manage AI functions -- represent the state of the AI feature
let insightsData = null; // Stores a snapshot of the current report to provide to AI.
let generatingInsights = false; // Prevents the user from starting multiple AI requests simultaneously.
let reportsReady = false; // Prevents AI from analyzing incomplete financial data.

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

function getBuckets(period, includeFuture = false) {
  const today = new Date();
  const current = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const buckets = [];
  const weekStart = typeof localStorage !== "undefined" && localStorage.getItem("weekStart") === "sunday" ? 0 : 1;

  if (period === "week") {
    const firstDay = new Date(current);
    firstDay.setDate(current.getDate() - (current.getDay() - weekStart + 7) % 7);
    const lastDay = new Date(firstDay);
    lastDay.setDate(firstDay.getDate() + 6);
    const last = includeFuture ? lastDay : current;

    for (const date = new Date(firstDay); date <= last; date.setDate(date.getDate() + 1)) {
      buckets.push({
        label: `${date.toLocaleDateString("en-US", { weekday: "short" })} ${date.getDate()}`,
        fullLabel: date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
        start: dateKey(date),
        end: dateKey(date),
        monthly: false,
      });
    }
  } else if (period === "month") {
    const first = new Date(current.getFullYear(), current.getMonth(), 1);
    const last = includeFuture
      ? new Date(current.getFullYear(), current.getMonth() + 1, 0)
      : current;

    for (const start = new Date(first); start <= last;) {
      const end = new Date(start);
      const daysToWeekEnd = 6 - (start.getDay() - weekStart + 7) % 7;
      end.setDate(start.getDate() + daysToWeekEnd);
      if (end > last) end.setTime(last.getTime());

      buckets.push({
        label: start.getDate() === end.getDate()
          ? `${start.toLocaleDateString("en-US", { month: "short" })} ${start.getDate()}`
          : `${start.toLocaleDateString("en-US", { month: "short" })} ${start.getDate()}–${end.getDate()}`,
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
      const start = new Date(current.getFullYear(), current.getMonth() - index, 1);
      const end = index === 0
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
    selectedCategory ? String(item.categoryId) === selectedCategory : item.categoryId == null
  );
  return budget ? budget.amountCents : null;
}

function budgetForBucket(bucket, selectedCategory) {
  if (bucket.monthly) return budgetForMonth(bucket.start.slice(0, 7), selectedCategory);

  let total = 0;
  const first = new Date(`${bucket.start}T12:00:00`);
  const last = new Date(`${bucket.end}T12:00:00`);

  for (const date = new Date(first); date <= last; date.setDate(date.getDate() + 1)) {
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
    const date = typeof expense.expenseDate === "string" ? expense.expenseDate.slice(0, 10) : "";
    return date >= start && date <= end &&
      (!category || String(expense.categoryId) === category);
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

function getPreviousSpending(buckets, period) {
  const start = new Date(`${buckets[0].start}T12:00:00`);
  const end = new Date(start);
  end.setDate(end.getDate() - 1);

  if (period === "week") {
    start.setDate(start.getDate() - 7);
  } else {
    const months = period === "month" ? 1 : Number(period);
    start.setMonth(start.getMonth() - months);
  }

  const previousExpenses = selectedExpenses([{
    start: dateKey(start),
    end: dateKey(end),
  }]);

  return previousExpenses.reduce((sum, expense) =>
    sum + expense.amountCents, 0);
}

function renderSpendingChange(total, previous, period) {
  const indicator = document.getElementById("report-total-change");

  indicator.classList.remove("positive", "negative");

  if (previous <= 0) {
    indicator.textContent = "No prior spending comparison";
    return;
  }

  const change = (total - previous) / previous * 100;
  const label = period === "week" ? "prior week" :
    period === "month" ? "prior month" : "prior period";

  indicator.classList.toggle("positive", change < 0);
  indicator.classList.toggle("negative", change > 0);

  if (change === 0) {
    indicator.textContent = `0.0% vs. ${label}`;
  } else {
    indicator.textContent =
      `${change > 0 ? "▲ +" : "▼ −"}${Math.abs(change).toFixed(1)}% vs. ${label}`;
  }
}

function renderBudgetComparison(amountId, indicatorId, spent, target, label) {
  const amount = document.getElementById(amountId);
  const indicator = document.getElementById(indicatorId);

  amount.classList.remove("over-budget");
  indicator.classList.remove("positive", "negative");
  indicator.textContent = "";

  if (compareSelect.value !== "budget") return;

  if (target === null) {
    indicator.textContent = "Budget comparison unavailable";
    return;
  }

  const difference = spent - target;

  amount.classList.toggle("over-budget", difference > 0);
  indicator.classList.toggle("negative", difference > 0);
  indicator.classList.toggle("positive", difference < 0);

  if (difference === 0) {
    indicator.textContent = `On ${label}`;
  } else if (target <= 0) {
    indicator.textContent = `Above ${label}`;
  } else {
    const percent = Math.abs(difference / target * 100).toFixed(1);

    indicator.textContent = difference > 0
      ? `▲ ${percent}% above ${label}`
      : `▼ ${percent}% below ${label}`;
  }
}

function renderCards(rows, currentExpenses, buckets) {
  const period = periodSelect.value;
  const total = currentExpenses.reduce((sum, expense) => sum + expense.amountCents, 0);
  const monthly = !["week", "month"].includes(period);

  const numberOfDays = rows.reduce((days, row, index) => {
    const start = new Date(`${buckets[index].start}T12:00:00`);
    const end = new Date(`${buckets[index].end}T12:00:00`);
    return days + Math.round((end - start) / 86400000) + 1;
  }, 0);

  const divisor = monthly ? rows.length : numberOfDays;
  const average = total / Math.max(1, divisor);
  const highest = rows.reduce((max, row) =>
    row.spent > max.spent ? row : max);

  setText("report-total-label", monthly ? `${period}-Month Spending` :
    period === "week" ? "Weekly Spending" : "Monthly Spending");

  setText("report-average-label", monthly ? "Monthly Average" : "Daily Average");

  setText("report-highest-label", monthly ? "Highest Monthly Spending" :
    period === "week" ? "Highest Daily Spending" : "Highest Weekly Spending");

  setText("report-total", formatCurrency(total));
  setText("report-average", formatCurrency(Math.round(average)));
  setText("report-highest", formatCurrency(highest.spent));

  const previous = getPreviousSpending(buckets, period);
  renderSpendingChange(total, previous, period);

  const totalBudget = monthly
    ? rows.every((row) => row.budget !== null)
      ? rows.reduce((sum, row) => sum + row.budget, 0)
      : null
    : budgetForBucket({
        start: buckets[0].start,
        end: buckets[buckets.length - 1].end,
        monthly: false,
      }, categorySelect.value);

  const averageBudget = totalBudget === null
    ? null
    : totalBudget / Math.max(1, divisor);

  renderBudgetComparison(
    "report-average",
    "report-average-change",
    average,
    averageBudget,
    monthly ? "monthly target" : "daily target"
  );

  renderBudgetComparison(
    "report-highest",
    "report-highest-change",
    highest.spent,
    highest.budget,
    monthly ? "monthly target" :
      period === "week" ? "daily target" : "weekly target"
  );
}

function renderTargetSummary(rows, buckets) {
  const period = periodSelect.value;
  const summary = document.getElementById("report-target-summary");

  summary.hidden = compareSelect.value !== "budget" ||
    !["week", "month"].includes(period);

  if (summary.hidden) return;

  const spent = rows.reduce((sum, row) => sum + row.spent, 0);

  const target = budgetForBucket({
    start: buckets[0].start,
    end: buckets[buckets.length - 1].end,
    monthly: false,
  }, categorySelect.value);

  const difference = document.getElementById("report-target-difference");
  const note = document.getElementById("report-target-note");

  difference.classList.remove("positive", "negative");

  setText("report-target-spent", formatCurrency(spent));
  note.hidden = target !== null;

  if (target === null) {
    setText("report-target-budget", "Unavailable");
    setText("report-target-status", "Difference");
    difference.textContent = "—";
    note.textContent = "A budget is required for all elapsed dates to calculate your spending target.";
    return;
  }

  const remaining = target - spent;

  setText("report-target-budget", formatCurrency(target));
  setText("report-target-status", remaining < 0
    ? "Above Target"
    : remaining > 0 ? "Below Target" : "On Target");

  difference.textContent = formatCurrency(Math.abs(remaining));
  difference.classList.toggle("positive", remaining > 0);
  difference.classList.toggle("negative", remaining < 0);
}

function renderTrends(rows) {
  if (trendChart) trendChart.destroy();
  const showBudget = compareSelect.value === "budget";
  const hasBudget = showBudget && rows.some((row) => row.budget !== null);
  const period = periodSelect.value;
  const budgetLabel = period === "week"
    ? "Daily Budget Target"
    : period === "month"
      ? "Weekly Budget Target"
      : "Budget";

  const firstBudget = rows.findIndex((row) => row.budget !== null);
  const lastBudget = rows.findLastIndex((row) => row.budget !== null);

  const hasBudgetGap = hasBudget && firstBudget !== -1 && rows.slice(firstBudget, lastBudget + 1).some((row) => row.budget === null);
  document.getElementById("report-budget-gap-note").hidden = !hasBudgetGap;
  const targetNote = document.getElementById("report-budget-target-note");

  targetNote.hidden = !hasBudget ||
    !["week", "month"].includes(period);

  targetNote.textContent = period === "week"
    ? "Daily targets are calculated by dividing the monthly budget by the number of days in the month."
    : "Weekly targets are calculated from the daily budget allocation for each date range.";

  document.getElementById("report-budget-legend").style.display = hasBudget ? "inline-flex" : "none";
  document.getElementById("report-budget-legend-label").textContent = budgetLabel;

  const datasets = [{
    type: "bar",
    label: "Spending",
    data: rows.map((row) => row.spent === null ? null : row.spent / 100),
    backgroundColor: "#9333ea",
    borderRadius: 4,
    maxBarThickness: 44,
    order: 2,
  }];

  if (hasBudget) {
    datasets.push({
      type: "line",
      label: budgetLabel,
      data: rows.map((row) => row.budget === null ? null : row.budget / 100),
      borderColor: "#1d4ed8",
      backgroundColor: "#ffffff",
      pointRadius: 4,
      pointBorderWidth: 2,
      tension: 0,
      order: 1,
      spanGaps: true,
      segment: {
        borderDash: (context) =>
          rows.slice(context.p0DataIndex, context.p1DataIndex + 1)
            .some((row) => row.budget === null)
            ? [6, 5]
            : [],
      },
    });
  }

  const spendingLabels = {
    id: "reportSpendingLabels",
    afterDatasetsDraw(chart) {
      const { ctx, chartArea } = chart;
      const bars = chart.getDatasetMeta(0).data;
      const styles = getComputedStyle(document.documentElement);
      const fontFamily = getComputedStyle(document.body).fontFamily;
      const showAll = rows.length <= 7 && chartArea.width >= 520;
      const lastSpending = rows.findLastIndex((row) => row.spent > 0);

      ctx.save();
      ctx.font = `600 11px ${fontFamily}`;
      ctx.fillStyle = styles.getPropertyValue("--trend-spending").trim();
      ctx.strokeStyle = styles.getPropertyValue("--white").trim();
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.lineWidth = 3;
      ctx.lineJoin = "round";

      bars.forEach((bar, index) => {
        if (!showAll && index !== lastSpending) return;
        if (!rows[index].spent) return;

        const label = formatCurrency(rows[index].spent);
        const halfWidth = ctx.measureText(label).width / 2;
        const x = Math.max(chartArea.left + halfWidth,
          Math.min(bar.x, chartArea.right - halfWidth));
        const y = bar.y - 8;

        ctx.strokeText(label, x, y);
        ctx.fillText(label, x, y);
      });

      ctx.restore();
    },
  };

  trendChart = new Chart(document.getElementById("report-trends-chart"), {
    type: "bar",
    data: { labels: rows.map((row) => row.shortLabel), datasets },
    plugins: [spendingLabels],
    options: {
      responsive: true,
      maintainAspectRatio: false,
      layout: {
        padding: {
          top: 20,
        },
      },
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
        x: {
          grid: { display: false },
          ticks: {
            callback: function (value) {
              const label = this.getLabelForValue(value);

              if (period === "month" && this.chart.width < 450) {
                return label.split(" ");
              }

              return label;
            },
          },
        },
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
    const percent = document.createElement("span");
    percent.className = "report-legend-percent";
    percent.textContent = `${total ? (cents / total * 100).toFixed(1) : "0.0"}%`;
    const amount = document.createElement("span");
    amount.className = "report-legend-amount";
    amount.textContent = formatCurrency(cents);

    row.append(color, name, percent, amount);
    legend.append(row);
  }

  const centerLabel = {
    id: "reportCenterLabel",
    afterDatasetsDraw(chart) {
      const { ctx, chartArea } = chart;
      if (total === 0) return;

      const x = (chartArea.left + chartArea.right) / 2;
      const y = (chartArea.top + chartArea.bottom) / 2;
      const styles = getComputedStyle(document.documentElement);
      const fontFamily = getComputedStyle(document.body).fontFamily;

      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      ctx.font = `700 18px ${fontFamily}`;
      ctx.fillStyle = styles.getPropertyValue("--text").trim();
      ctx.fillText(formatCurrency(total), x, y - 6);

      ctx.font = `400 12px ${fontFamily}`;
      ctx.fillStyle = styles.getPropertyValue("--secondary-text").trim();
      ctx.fillText("Total", x, y + 18);

      ctx.restore();
    },
  };

  categoryChart = new Chart(document.getElementById("report-category-chart"), {
    type: "doughnut",
    data: {
      labels: entries.map(([id]) => categories.find((c) => String(c._id) === id)?.name || "Unknown"),
      datasets: [{
        data: entries.map(([, cents]) => cents / 100),
        backgroundColor: entries.map(([id]) => getCategoryColor(id, categories)),
        borderWidth: 0,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: "64%",
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: "#172337",
          callbacks: {
            label: (context) => {
              const cents = Math.round(context.parsed * 100);
              const percent = total ? (cents / total * 100).toFixed(1) : "0.0";

              return `${formatCurrency(cents)} (${percent}%)`;
            },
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
  setText("report-table-title", periodSelect.value === "week" ? "Daily Spending Summary" :
    periodSelect.value === "month" ? "Weekly Spending Summary" : "Monthly Spending Summary");
  setText("report-row-heading", periodSelect.value === "week" ? "Day" :
    periodSelect.value === "month" ? "Week" : "Month");

  const tbody = document.getElementById("report-rows");
  tbody.replaceChildren();

  for (const row of [...rows].reverse()) {
    const tr = document.createElement("tr");
    const values = [row.label, formatCurrency(row.spent)];
    if (showBudget) {
      values.push(row.budget === null ? "Not set" : formatCurrency(row.budget));
      values.push(row.budget === null ? "—" :
        `${formatCurrency(Math.abs(row.budget - row.spent))} ${row.spent > row.budget ? "over" : row.spent < row.budget ? "under" : "on budget"}`);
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

// Clear previous AI results without removing the HTML elements.
function clearInsights() {
  aiOutput.hidden = true;
  document.getElementById("ai-budget-summary").hidden = true;
  document.getElementById("ai-insights-period").textContent = "";
  document.getElementById("ai-spending-insight").textContent = "";
  document.getElementById("ai-category-insight").textContent = "";
  document.getElementById("ai-recommendation").textContent = "";
  document.getElementById("ai-download-progress").hidden = true;
  document.getElementById("ai-download-progress").value = 0;
}

// AI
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

  const start = buckets[0].start;
  const end = buckets[buckets.length - 1].end;

  // Calculate overall spending for the same reporting period without the category filter.
  const allExpenses = expenses.filter((expense) => {
    const date = typeof expense.expenseDate === "string" ? expense.expenseDate.slice(0, 10) : "";
    return date >= start && date <= end;
  });

  const overallSpent = allExpenses.reduce((sum, expense) => sum + expense.amountCents, 0);

  // Determine how much of the reporting period has configured budgets.
  const budgetRows = showBudget ? rows.filter((row) => row.budget !== null) : [];
  const configuredBudget = budgetRows.reduce((sum, row) => sum + row.budget, 0);

  const failedPeriods = showBudget ? buckets.filter((bucket) =>
    monthsForBuckets([bucket]).some((month) => missingBudgetMonths.has(month))).length : 0;

  const totalBudget = budgetComplete ? configuredBudget : null;

  const spendingByCategory = [...categoryTotals.entries()]
    .map(([id, amount]) => {
      const category = categories.find((item) => String(item._id) === id);

      return {
        category: category?.name || "Unknown",
        amount: amount / 100,
        percentage: totalSpent > 0 ? Number(((amount / totalSpent) * 100).toFixed(1)) : 0,
      };
    })
    .sort((a, b) => b.amount - a.amount);

  return {
    reportingPeriod: periodSelect.selectedOptions[0].textContent,
    startDate: start,
    endDate: end,
    categoryFilter: categorySelect.selectedOptions[0]?.textContent || "All Categories",
    categorySelected: Boolean(categorySelect.value),
    currency: "USD",
    totalSpent: totalSpent / 100,
    transactionCount,
    overallSpent: overallSpent / 100,
    overallTransactionCount: allExpenses.length,
    categoryShare: overallSpent > 0
      ? Number((totalSpent / overallSpent * 100).toFixed(1))
      : null,
    showBudget,
    configuredBudget: showBudget ? configuredBudget / 100 : null,
    budgetPeriods: budgetRows.length,
    totalPeriods: rows.length,
    failedPeriods,
    periodUnit: periodSelect.value === "week" ? "days" :
      periodSelect.value === "month" ? "weeks" : "months",
    totalBudget: totalBudget === null ? null : totalBudget / 100,
    budgetRemaining: totalBudget === null ? null : (totalBudget - totalSpent) / 100,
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
      budgetRemaining: !showBudget || row.budget === null
        ? null
        : (row.budget - row.spent) / 100,
      transactions: row.count,
    })),
  };
}

function renderReports() {
  if (!reportsReady) return;
  const categoryName = categorySelect.selectedOptions[0]?.textContent || "All Categories";
  setText("report-selected-category", `Category: ${categoryName}`);

  const buckets = getBuckets(periodSelect.value);
  const currentExpenses = selectedExpenses(buckets);
  reportRows = getRows(buckets, currentExpenses);
  renderCards(reportRows, currentExpenses, buckets);
  renderTargetSummary(reportRows, buckets);
  const chartBuckets = getBuckets(periodSelect.value, true);
  const start = new Date(`${chartBuckets[0].start}T12:00:00`);
  const end = new Date(`${chartBuckets[chartBuckets.length - 1].end}T12:00:00`);
  const dateOptions = { month: "short", day: "numeric", year: "numeric" };

  setText("report-date-range",
    `${start.toLocaleDateString("en-US", dateOptions)} – ${end.toLocaleDateString("en-US", dateOptions)}`);
  const today = dateKey(new Date());

  const chartRows = getRows(chartBuckets, currentExpenses).map((row, index) => ({
    ...row,
    spent: chartBuckets[index].start > today ? null : row.spent,
  }));

  renderTrends(chartRows);
  renderCategories(currentExpenses);
  renderTable(reportRows);

  // Prepare the data for AI
  insightsData = currentExpenses.length > 0
    ? buildInsightsData(reportRows, currentExpenses, buckets)
    : null;

  // Clear insights from the previous report.
  clearInsights();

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
  clearInsights();
  aiStatus.textContent = "Waiting for report data...";
  status.textContent = "Loading reports...";
  exportButton.disabled = true;
  try {
    const [loadedExpenses, loadedCategories] = await Promise.all([getAllExpenses(), getCategories()]);
    if (myRequest !== requestNumber) return;
    expenses = loadedExpenses;
    categories = loadedCategories;
    updateCategories();
    budgetsByMonth = new Map();
    missingBudgetMonths = new Set();

    const months = monthsForBuckets(getBuckets(periodSelect.value, true));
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
    status.textContent = "Could not load Reports. Check that the backend server is running, then refresh the page.";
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
      values.push(row.budget === null ? "" : ((row.budget - row.spent) / 100).toFixed(2));
    }
    values.push(String(row.count));
    lines.push(values);
  }

  const csv = lines.map((line) => line.map((value) =>
    `"${String(value).replaceAll("\"", "\"\"")}"`).join(",")).join("\r\n");
  const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `expense-report-${periodSelect.value}-${dateKey(new Date())}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}


// Prepare verified financial observations for AI to evaluate.
function buildInsightOptions(report) {
  const money = (amount) => formatCurrency(Math.round(amount * 100));
  const share = (amount, total) =>
    (Math.round(amount * 100) / Math.round(total * 100) * 100).toFixed(1);

  const count = report.transactionCount;
  const scope = report.categorySelected ? `${report.categoryFilter} spending` : "Recorded spending";

  const spending = {
    total: `${scope} totaled ${money(report.totalSpent)} across ${count} ${count === 1 ? "transaction" : "transactions"}.`,
  };

  const categories = {};

  const recommendation = {
    review: "Review recorded expenses for recurring or unusual costs when planning future spending.",
    plan: "Plan ahead for irregular expenses while allowing for necessary costs.",
  };

  // Identify spending patterns within the selected reporting period.
  const periods = report.spendingByPeriod;
  const activePeriods = periods.filter((row) => row.transactions > 0).length;
  const highest = periods.reduce((max, row) => row.spending > max.spending ? row : max);

  spending.peak = `${scope} was highest in ${highest.period} at ${money(highest.spending)}.`;

  if (periods.length > 1) {
    spending.frequency = `${scope} was recorded in ${activePeriods} of ${periods.length} ${report.periodUnit} in the selected report.`;

    if (report.totalSpent > 0 && highest.spending >= 0 && highest.spending <= report.totalSpent) {
      spending.concentration = `${highest.period} accounted for ${share(highest.spending, report.totalSpent)}% of ${report.categorySelected ? scope : "recorded spending"}, totaling ${money(highest.spending)}.`;
    }

    recommendation.peak = `Review the expenses recorded in ${highest.period} to help plan for similar costs.`;
  }

  // Rank categories using their actual spending amounts.
  const ranked = [...report.spendingByCategory].sort((a, b) => b.amount - a.amount);
  const largest = ranked[0];

  if (report.categorySelected) {
    categories.selected = `${report.categoryFilter} had ${count} ${count === 1 ? "transaction" : "transactions"} totaling ${money(report.totalSpent)} during the selected period.`;

    if (report.overallSpent > 0 && report.totalSpent >= 0 && report.totalSpent <= report.overallSpent) {
      categories.share = `${report.categoryFilter} accounted for ${share(report.totalSpent, report.overallSpent)}% of the ${money(report.overallSpent)} in overall recorded spending during the selected period.`;
    }

    if (count > 1) {
      categories.average = `The average ${report.categoryFilter} transaction was ${money(report.totalSpent / count)}.`;
    }

    recommendation.category = `Review ${report.categoryFilter} expenses for recurring or irregular costs and plan for similar future expenses.`;

  } else if (largest) {
    const rank = ranked.length > 1 && ranked[1].amount === largest.amount
      ? "one of the highest-spending categories" : "the highest-spending category";

    categories.largest = `${largest.category} was ${rank} at ${money(largest.amount)}.`;

    if (report.totalSpent > 0 && largest.amount >= 0 && largest.amount <= report.totalSpent) {
      categories.largest = `${largest.category} was ${rank} at ${money(largest.amount)} (${share(largest.amount, report.totalSpent)}% of recorded spending).`;
    }

    if (ranked.length > 1) {
      const second = ranked[1];
      const combined = (Math.round(largest.amount * 100) + Math.round(second.amount * 100)) / 100;

      categories.combined = `The two highest-spending categories, ${largest.category} and ${second.category}, totaled ${money(combined)}.`;

      if (report.totalSpent > 0 && combined >= 0 && combined <= report.totalSpent) {
        categories.combined = `The two highest-spending categories, ${largest.category} and ${second.category}, totaled ${money(combined)} (${share(combined, report.totalSpent)}% of recorded spending).`;
      }
    }

    recommendation.category = `Review ${largest.category} expenses when planning future spending, allowing for necessary costs.`;
  }

  if (Object.keys(categories).length === 0) {
    categories.total = "No category breakdown is available for this report.";
  }

  // Include budget observations only when comparison is enabled.
  if (report.showBudget) {
    if (report.totalBudget !== null) {
      const remaining = report.budgetRemaining;
      const basis = report.budgetBasis === "Prorated monthly budget through the selected dates"
        ? "allocated budget pace" : "budget";

      spending.budget = remaining === 0
        ? `Spending matches the ${basis} for the selected report.`
        : `Spending is ${money(Math.abs(remaining))} ${remaining < 0 ? "over" : "under"} the ${basis}.`;

      recommendation.monitor = "Review spending against the available budget when planning upcoming expenses.";

      if (remaining < 0) {
        recommendation.adjust = "Review upcoming optional purchases and adjust spending plans where practical, while preserving necessary expenses.";
      }
    } else if (report.failedPeriods === 0) {
      recommendation.coverage = "Consider setting spending limits for periods without configured budgets.";
    }
  }

  return { spending, categories, recommendation };
}


// Display the AI insights and calculated budget information.
function renderInsights(insights, report) {
  const summary = document.getElementById("ai-budget-summary");
  const budgetStatus = document.getElementById("ai-budget-status");
  const progress = document.getElementById("ai-budget-progress");
  const fill = document.getElementById("ai-budget-fill");

  const budgetPace = report.budgetBasis === "Prorated monthly budget through the selected dates";

  const start = new Date(`${report.startDate}T12:00:00`);
  const end = new Date(`${report.endDate}T12:00:00`);
  const dateOptions = { month: "short", day: "numeric", year: "numeric" };
  const startLabel = start.toLocaleDateString("en-US", dateOptions);
  const endLabel = end.toLocaleDateString("en-US", dateOptions);

  setText("ai-insights-period",
    `${report.reportingPeriod} · ${startLabel} – ${endLabel} · ${report.categoryFilter}`);

  setText("ai-total-spent", formatCurrency(Math.round(report.totalSpent * 100)));

  setText("ai-budget-label", "Budget");
  setText("ai-budget-status-label", "Budget Status");
  setText("ai-budget-detail", "");
  setText("ai-budget-status-detail", "");
  setText("ai-budget-percentage", "");

  budgetStatus.classList.remove("report-negative", "report-positive");
  fill.classList.remove("ai-progress-over");
  fill.style.width = "0%";
  progress.hidden = true;

  // Budget comparison is disabled.
  if (!report.showBudget) {
    setText("ai-total-budget", "—");
    budgetStatus.textContent = "Disabled";

    setText("ai-budget-percentage",
      "Budget comparison is disabled for this report.");

  // Complete budget information is available.
  } else if (report.totalBudget !== null) {
    const remaining = report.budgetRemaining;
    const overBudget = remaining < 0;

    setText("ai-total-budget", formatCurrency(Math.round(report.totalBudget * 100)));

    setText("ai-budget-detail", budgetPace
      ? "Allocated budget pace"
      : "Monthly budgets");

    budgetStatus.textContent = formatCurrency(Math.round(Math.abs(remaining) * 100));

    setText("ai-budget-status-detail", remaining === 0
      ? budgetPace ? "On budget pace" : "On budget"
      : overBudget
        ? budgetPace ? "Over budget pace" : "Over budget"
        : budgetPace ? "Under budget pace" : "Under budget");

    budgetStatus.classList.toggle("report-negative", overBudget);
    budgetStatus.classList.toggle("report-positive", remaining > 0);

    if (report.totalBudget > 0) {
      const used = report.totalSpent / report.totalBudget * 100;

      fill.style.width = `${Math.min(100, Math.max(0, used))}%`;
      fill.classList.toggle("ai-progress-over", overBudget);

      setText("ai-budget-percentage",
        `${used.toFixed(1)}% of ${budgetPace ? "allocated budget pace" : "budget"} used`);

      progress.hidden = false;
    }

  // Only some periods have complete budget information.
  } else if (report.budgetPeriods > 0) {
    setText("ai-total-budget", formatCurrency(Math.round(report.configuredBudget * 100)));

    setText("ai-budget-detail", budgetPace
      ? "Available budget pace"
      : "Configured budgets");

    budgetStatus.textContent =
      `${report.budgetPeriods} of ${report.totalPeriods} ${report.periodUnit}`;

    setText("ai-budget-status-detail", "Partial coverage");

    setText("ai-budget-percentage", report.failedPeriods > 0
      ? "Some budget data could not be loaded. A complete budget comparison is unavailable."
      : "Some periods have incomplete or missing budgets. A complete budget comparison is unavailable.");

  // No complete budget information is available.
  } else {
    setText("ai-total-budget", report.failedPeriods > 0
      ? "Unavailable"
      : "Not set");

    budgetStatus.textContent = "Not available";

    setText("ai-budget-percentage", report.failedPeriods > 0
      ? "Some budget data could not be loaded."
      : "No complete budget information is available for the selected periods.");
  }

  summary.hidden = false;

  setText("ai-spending-insight", insights.spending);
  setText("ai-category-insight", insights.categories);
  setText("ai-recommendation", insights.recommendation);

  aiOutput.hidden = false;
}

// AI event handler
async function handleGenerateInsights() {
  if (!insightsData || generatingInsights) {
    return;
  }

  const currentReport = insightsData;
  const downloadProgress = document.getElementById("ai-download-progress");

  generatingInsights = true;

  insightsButton.disabled = true;
  insightsButton.textContent = "Generating...";

  clearInsights();
  aiStatus.textContent = "Initializing AI...";

    try {
    const reportForAI = {
      ...currentReport,
      insightOptions: buildInsightOptions(currentReport),
    };

    const response = await generateSpendingInsights(
      reportForAI,
      (message, percentage) => {
        if (currentReport === insightsData) {
          aiStatus.textContent = message;

          downloadProgress.hidden = typeof percentage !== "number";

          if (typeof percentage === "number") {
            downloadProgress.value = percentage;
          }
        }
      },
    );

    if (currentReport === insightsData) {
      renderInsights(response, currentReport);
      aiStatus.textContent = "";
    }
  } catch (error) {
    console.error("AI generation failed:", error);

    if (currentReport === insightsData) {
      clearInsights();
      aiStatus.textContent = error.message || "Could not generate AI insights.";
    }
  } finally {
    generatingInsights = false;
    downloadProgress.hidden = true;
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
