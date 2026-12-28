/**
 * SpendWise Main Application Controller
 * Handles UI interactions, View routing, State updates, Charts, 24th Statement Reconciliation Flow,
 * and Advance / Received Funds Management in Final Billing.
 */

// Application State
let appState = {
  currentMonth: localStorage.getItem("spendwise_selected_month") || "September 2026",
  currentTab: "dashboard",
  isBatchEditMode: false,
  settings: {},
  expenses: [],
  upiExpenses: [],
  payments: [],
  months: [],
  dashboardChart: null,
  personReportChart: null,
  monthlyTrendChart: null
};

// Initialization on DOM Ready
document.addEventListener("DOMContentLoaded", () => {
  StorageManager.init((status, data) => {
    updateMongoStatusBadge();
    if (status === 'connected' || status === 'realtime' || status === 'server_connected') {
      if (!appState.isBatchEditMode) {
        loadStateFromStorage();
        renderApp();
      }
    }
  });

  loadStateFromStorage();
  initLucide();
  initEventListeners();
  populateCategoryDropdowns();
  populateMonthDropdown();
  setupMongoConfigForm();
  updateMongoStatusBadge();
  renderApp();
});

function initLucide() {
  if (window.lucide) {
    window.lucide.createIcons();
  }
}

function loadStateFromStorage() {
  appState.settings = StorageManager.getSettings();
  appState.expenses = StorageManager.getExpenses();
  appState.upiExpenses = StorageManager.getUpiExpenses();
  appState.payments = StorageManager.getPayments();
  
  // Ensure current month and upcoming month (by 23rd) exist
  StorageManager.ensureCurrentAndUpcomingMonths(appState.settings);

  const rawMonths = StorageManager.getMonths();
  appState.months = typeof ExpenseCalculator !== 'undefined' && ExpenseCalculator.sortMonthsChronologically
    ? ExpenseCalculator.sortMonthsChronologically(rawMonths, true)
    : rawMonths;
  const savedMonth = localStorage.getItem("spendwise_selected_month");
  const todayISO = new Date().toISOString().split('T')[0];
  const todayCycle = typeof ExpenseCalculator !== 'undefined' && ExpenseCalculator.getCycleForDate
    ? ExpenseCalculator.getCycleForDate(todayISO, appState.settings.statementDay || 24)
    : null;

  if (savedMonth && (savedMonth === "ALL" || appState.months.includes(savedMonth))) {
    appState.currentMonth = savedMonth;
  } else if (todayCycle && appState.months.includes(todayCycle)) {
    appState.currentMonth = todayCycle;
  } else if (appState.months && appState.months.length > 0) {
    appState.currentMonth = appState.months[0];
  } else {
    appState.currentMonth = "September 2026";
  }
}

function saveStateToStorage() {
  StorageManager.saveExpenses(appState.expenses);
  StorageManager.saveUpiExpenses(appState.upiExpenses);
  StorageManager.savePayments(appState.payments);
  StorageManager.saveSettings(appState.settings);
  StorageManager.saveMonths(appState.months);
}

// Event Listeners Setup
function initEventListeners() {
  // Navigation Tabs
  document.querySelectorAll("[data-tab]").forEach(tabBtn => {
    tabBtn.addEventListener("click", () => {
      const tabName = tabBtn.getAttribute("data-tab");
      switchTab(tabName);
    });
  });

  // Global Month Selector
  const globalMonthSelect = document.getElementById("globalMonthSelect");
  if (globalMonthSelect) {
    globalMonthSelect.addEventListener("change", (e) => {
      if (e.target.value === "__NEW_MONTH__") {
        if (typeof openAddMonthModal === 'function') {
          openAddMonthModal();
        }
        globalMonthSelect.value = appState.currentMonth;
        return;
      }
      appState.currentMonth = e.target.value;
      localStorage.setItem("spendwise_selected_month", appState.currentMonth);
      renderApp();
    });
  }

  // Intercept __NEW_MONTH__ option in modal month selects
  [document.getElementById("expenseMonthInput"), document.getElementById("upiMonthInput"), document.getElementById("payMonthInput")].forEach(sel => {
    if (sel) {
      sel.addEventListener("change", (e) => {
        if (e.target.value === "__NEW_MONTH__") {
          if (typeof openAddMonthModal === 'function') {
            openAddMonthModal();
          }
          sel.value = appState.currentMonth;
        }
      });
    }
  });

  // Expense Search & Filters
  const searchInput = document.getElementById("expenseSearchInput");
  const personFilter = document.getElementById("expensePersonFilter");
  const catFilter = document.getElementById("expenseCategoryFilter");
  const typeFilter = document.getElementById("expenseTypeFilter");

  [searchInput, personFilter, catFilter, typeFilter].forEach(el => {
    if (el) {
      el.addEventListener("input", renderExpensesView);
      el.addEventListener("change", renderExpensesView);
    }
  });

  // UPI Search & Filters
  const upiSearchInput = document.getElementById("upiSearchInput");
  const upiPersonFilter = document.getElementById("upiPersonFilter");
  const upiPaidByFilter = document.getElementById("upiPaidByFilter");

  [upiSearchInput, upiPersonFilter, upiPaidByFilter].forEach(el => {
    if (el) {
      el.addEventListener("input", renderUpiView);
      el.addEventListener("change", renderUpiView);
    }
  });

  // Export CSV
  const exportCsvBtn = document.getElementById("exportExpensesCSVBtn");
  if (exportCsvBtn) {
    exportCsvBtn.addEventListener("click", () => {
      StorageManager.exportExpensesCSV(appState.currentMonth);
    });
  }

  // Batch Statement Edit Mode (Edit all in 1 go)
  const batchStatementEditBtn = document.getElementById("batchStatementEditBtn");
  if (batchStatementEditBtn) {
    batchStatementEditBtn.addEventListener("click", () => {
      appState.isBatchEditMode = !appState.isBatchEditMode;
      renderExpensesView();
    });
  }

  const cancelBatchEditBtn = document.getElementById("cancelBatchEditBtn");
  if (cancelBatchEditBtn) {
    cancelBatchEditBtn.addEventListener("click", () => {
      appState.isBatchEditMode = false;
      renderExpensesView();
    });
  }

  const batchFillSlipBtn = document.getElementById("batchFillSlipBtn");
  if (batchFillSlipBtn) {
    batchFillSlipBtn.addEventListener("click", () => {
      autoFillBatchPendingWithSlip();
    });
  }

  const saveBatchEditBtn = document.getElementById("saveBatchEditBtn");
  if (saveBatchEditBtn) {
    saveBatchEditBtn.addEventListener("click", () => {
      saveBatchStatementEdits();
    });
  }

  // Export UPI CSV
  const exportUpiCsvBtn = document.getElementById("exportUpiCSVBtn");
  if (exportUpiCsvBtn) {
    exportUpiCsvBtn.addEventListener("click", () => {
      StorageManager.exportUpiCSV(appState.currentMonth);
    });
  }

  // Modals Open/Close Setup
  setupExpenseModal();
  setupUpiModal();
  setupPaymentModal();
  setupAddMonthModal();
  setupImportModal();
  setupQuickStatementModal();
  setupSettingsForm();
  setupTrashListeners();
  setupNumericInputGuards();
}

/**
 * Universal Number & Decimal Input Keyboard Guard & Sanitizer
 * Enforces text fields with inputmode="decimal" to open phone number pad,
 * blocks non-numeric keystrokes, and sanitizes input in real-time.
 */
function setupNumericInputGuards() {
  // 1. Prevent invalid keystrokes before they hit the input
  document.addEventListener("keydown", (e) => {
    const target = e.target;
    if (!target || target.tagName !== "INPUT") return;
    const mode = target.getAttribute("inputmode");
    if (mode !== "decimal" && mode !== "numeric") return;

    // Standard navigation and editing keys
    const allowedKeys = [
      "Backspace", "Delete", "Tab", "Escape", "Enter",
      "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown",
      "Home", "End"
    ];
    if (allowedKeys.includes(e.key)) return;

    // Allow keyboard shortcuts (Ctrl+A, Ctrl+C, Ctrl+V, Ctrl+X, Ctrl+Z, Cmd+A, etc.)
    if (e.ctrlKey || e.metaKey) return;

    // Digits 0-9 are allowed
    if (/^[0-9]$/.test(e.key)) return;

    // Decimal point handling for decimal inputs
    if (mode === "decimal" && (e.key === "." || e.key === "," || e.key === "Decimal")) {
      const val = target.value || "";
      const selStart = target.selectionStart;
      const selEnd = target.selectionEnd;
      const hasSelection = selStart !== null && selEnd !== null && selStart !== selEnd;
      const selectedText = hasSelection ? val.substring(selStart, selEnd) : "";

      // Allow if there is no decimal point yet, or if the selection covers the existing decimal point
      if (!val.includes(".") || selectedText.includes(".")) {
        return;
      }
      e.preventDefault();
      return;
    }

    // Block any other key (letters, symbols, operators, minus signs)
    e.preventDefault();
  });

  // 2. Real-time input sanitizer (vital for mobile soft keyboards, voice typing, and clipboard paste)
  document.addEventListener("input", (e) => {
    const target = e.target;
    if (!target || target.tagName !== "INPUT") return;
    const mode = target.getAttribute("inputmode");
    if (mode === "decimal") {
      sanitizeDecimalInputField(target);
    } else if (mode === "numeric") {
      sanitizeIntegerInputField(target);
    }
  });

  // 3. Clear 0 on focus so user can immediately type their new number without 0 highlighting
  document.addEventListener("focus", (e) => {
    const target = e.target;
    if (!target || target.tagName !== "INPUT") return;
    const mode = target.getAttribute("inputmode");
    if (mode === "decimal" || mode === "numeric") {
      const val = (target.value || "").trim();
      if (val === "0" || val === "0.00" || val === "0.0" || val === "00") {
        target.value = "";
      }
    }
  }, true);

  // 4. Clean up edge cases on blur (e.g. solitary dot, trailing dot, leading dot)
  document.addEventListener("blur", (e) => {
    const target = e.target;
    if (!target || target.tagName !== "INPUT") return;
    if (target.getAttribute("inputmode") === "decimal") {
      let val = (target.value || "").trim();
      if (!val) return;

      let changed = false;
      if (val === ".") {
        val = "";
        changed = true;
      } else if (val.startsWith(".")) {
        val = "0" + val;
        changed = true;
      } else if (val.endsWith(".")) {
        val = val.slice(0, -1);
        changed = true;
      }

      if (changed) {
        target.value = val;
        target.dispatchEvent(new Event("input", { bubbles: true }));
      }
    }
  }, true);
}

function sanitizeDecimalInputField(el) {
  const val = el.value || "";
  if (!val) return;

  // Convert comma to period (common on some international mobile numeric keyboards)
  let cleaned = val.replace(/,/g, '.');

  // Strip all characters except digits and decimal point
  cleaned = cleaned.replace(/[^0-9.]/g, '');

  // Ensure only the first decimal point is kept
  const parts = cleaned.split('.');
  if (parts.length > 2) {
    cleaned = parts[0] + '.' + parts.slice(1).join('');
  }

  if (val !== cleaned) {
    const cursor = el.selectionStart;
    el.value = cleaned;
    if (cursor !== null) {
      const newPos = Math.min(cursor, cleaned.length);
      el.setSelectionRange(newPos, newPos);
    }
  }
}

function sanitizeIntegerInputField(el) {
  const val = el.value || "";
  if (!val) return;
  const cleaned = val.replace(/[^0-9]/g, '');
  if (val !== cleaned) {
    el.value = cleaned;
  }
}

function switchTab(tabName) {
  appState.currentTab = tabName;

  // Update Nav Tab button styles
  document.querySelectorAll("[data-tab]").forEach(btn => {
    if (btn.getAttribute("data-tab") === tabName) {
      btn.classList.add("active");
    } else {
      btn.classList.remove("active");
    }
  });

  // Switch visible sections
  const views = ["dashboard", "expenses", "upi", "tally", "payments", "reports", "settings", "trash"];
  views.forEach(v => {
    const el = document.getElementById(`view-${v}`);
    if (el) {
      if (v === tabName) {
        el.classList.remove("hidden");
      } else {
        el.classList.add("hidden");
      }
    }
  });

  // Re-render specific views if needed
  if (tabName === "reports") {
    renderReportsView();
  } else if (tabName === "tally") {
    renderTallyView();
  } else if (tabName === "expenses") {
    renderExpensesView();
  } else if (tabName === "upi") {
    renderUpiView();
  } else if (tabName === "payments") {
    renderPaymentsView();
  } else if (tabName === "dashboard") {
    renderDashboardView();
  } else if (tabName === "settings") {
    renderSettingsView();
  } else if (tabName === "trash") {
    renderTrashView();
  }

  initLucide();
}

function populateMonthDropdown() {
  const globalMonthSelect = document.getElementById("globalMonthSelect");
  const expenseMonthInput = document.getElementById("expenseMonthInput");
  const upiMonthInput = document.getElementById("upiMonthInput");
  const payMonthInput = document.getElementById("payMonthInput");

  if (!globalMonthSelect) return;

  const rawMonths = appState.months.length > 0 ? appState.months : ["September 2026", "August 2026", "July 2026"];
  const months = typeof ExpenseCalculator !== 'undefined' && ExpenseCalculator.sortMonthsChronologically
    ? ExpenseCalculator.sortMonthsChronologically(rawMonths, true)
    : rawMonths;
  appState.months = months;

  const savedMonth = localStorage.getItem("spendwise_selected_month");
  if (savedMonth && (savedMonth === "ALL" || months.includes(savedMonth))) {
    appState.currentMonth = savedMonth;
  } else if (!appState.currentMonth || (!months.includes(appState.currentMonth) && appState.currentMonth !== "ALL")) {
    appState.currentMonth = months[0];
  }

  const selectOptions = ["ALL", ...months];
  const globalOptionsHTML = selectOptions.map(m => {
    const label = m === "ALL" ? "All Months Combined" : m;
    return `<option value="${m}" ${m === appState.currentMonth ? "selected" : ""}>${label}</option>`;
  }).join("") + `<option value="__NEW_MONTH__" class="font-bold text-sky-700 bg-sky-50">➕ Add New Month...</option>`;

  globalMonthSelect.innerHTML = globalOptionsHTML;
  globalMonthSelect.value = appState.currentMonth;
  
  const formOptionsHTML = months.map(m => `<option value="${m}">${m}</option>`).join("") + `<option value="__NEW_MONTH__" class="font-bold text-sky-700 bg-sky-50">➕ Add New Month...</option>`;
  if (expenseMonthInput) {
    expenseMonthInput.innerHTML = formOptionsHTML;
    expenseMonthInput.value = appState.currentMonth === "ALL" ? months[0] : appState.currentMonth;
  }
  if (upiMonthInput) {
    upiMonthInput.innerHTML = formOptionsHTML;
    upiMonthInput.value = appState.currentMonth === "ALL" ? months[0] : appState.currentMonth;
  }
  if (payMonthInput) {
    payMonthInput.innerHTML = formOptionsHTML;
    payMonthInput.value = appState.currentMonth === "ALL" ? months[0] : appState.currentMonth;
  }

  const startMonthSelect = document.getElementById("settingsCarryoverStartMonth");
  if (startMonthSelect) {
    const curStart = appState.settings.carryoverStartMonth || "";
    const ascMonths = typeof ExpenseCalculator !== 'undefined' && ExpenseCalculator.sortMonthsChronologically
      ? ExpenseCalculator.sortMonthsChronologically(months, false)
      : months;
    startMonthSelect.innerHTML = `<option value="">All Months (From Beginning)</option>` + ascMonths.map(m => `<option value="${m}">${m}</option>`).join("");
    startMonthSelect.value = curStart;
  }
}

function populateCategoryDropdowns() {
  const catFilter = document.getElementById("expenseCategoryFilter");
  const catInput = document.getElementById("expenseCategoryInput");
  const upiCatInput = document.getElementById("upiCategoryInput");

  const categories = window.CATEGORIES || ["Fuel", "Food & Dining", "Travel", "Shopping", "Telecom & Utilities", "Fees & Charges", "General"];

  if (catFilter) {
    catFilter.innerHTML = `<option value="ALL">All Categories</option>` + categories.map(c => `<option value="${c}">${c}</option>`).join("");
  }
  if (catInput) {
    catInput.innerHTML = categories.map(c => `<option value="${c}">${c}</option>`).join("");
  }
  if (upiCatInput) {
    upiCatInput.innerHTML = categories.map(c => `<option value="${c}">${c}</option>`).join("");
  }
}

// Master Render
function renderApp() {
  populateMonthDropdown();
  updateHeaderLabels();
  updateTrashCountBadge();
  renderDashboardView();
  renderExpensesView();
  renderUpiView();
  renderTallyView();
  renderPaymentsView();
  if (appState.currentTab === "reports") {
    renderReportsView();
  }
  if (appState.currentTab === "trash") {
    renderTrashView();
  }
  initLucide();
}

function updateHeaderLabels() {
  const p1 = appState.settings.person1 || "Kitkat";
  const p2 = appState.settings.person2 || "Rashu";

  const thP1 = document.getElementById("thPerson1Share");
  const thP2 = document.getElementById("thPerson2Share");
  if (thP1) thP1.innerText = `${p1} Share`;
  if (thP2) thP2.innerText = `${p2} Share`;

  const thUpiP1 = document.getElementById("thUpiPerson1Share");
  const thUpiP2 = document.getElementById("thUpiPerson2Share");
  if (thUpiP1) thUpiP1.innerText = `${p1} Share`;
  if (thUpiP2) thUpiP2.innerText = `${p2} Share`;

  const upiP1Label = document.getElementById("upiPerson1Label");
  const upiP2Label = document.getElementById("upiPerson2Label");
  if (upiP1Label) upiP1Label.innerText = `${p1} UPI Share`;
  if (upiP2Label) upiP2Label.innerText = `${p2} UPI Share`;

  const payP1Label = document.getElementById("payPerson1Label");
  const payP2Label = document.getElementById("payPerson2Label");
  if (payP1Label) payP1Label.innerText = `${p1} → ${p2} Net Paid`;
  if (payP2Label) payP2Label.innerText = `${p2} Returns & Self Share`;

  const dashP1Label = document.getElementById("dashPerson1Label");
  const dashP2Label = document.getElementById("dashPerson2Label");
  if (dashP1Label) dashP1Label.innerText = `${p1} (Card + UPI)`;
  if (dashP2Label) dashP2Label.innerText = `${p2} (Card + UPI)`;

  const advBtnText = document.getElementById("quickRecordAdvanceBtnText");
  if (advBtnText) advBtnText.innerText = `${p1} → ${p2}`;

  const retBtnText = document.getElementById("quickRecordReturnBtnText");
  if (retBtnText) retBtnText.innerText = `${p2} → ${p1} (Return)`;

  const dirSel = document.getElementById("payDirectionInput");
  if (dirSel && dirSel.options.length >= 3) {
    dirSel.options[0].text = `${p1} → ${p2} (Share / Advance)`;
    dirSel.options[1].text = `${p2} → ${p1} (Return / Salary Refund)`;
    dirSel.options[2].text = `${p2} (Self Card Bill)`;
  }

  const coP1 = document.getElementById("settingsCarryoverP1Name");
  const coP2 = document.getElementById("settingsCarryoverP2Name");
  if (coP1) coP1.innerText = p1;
  if (coP2) coP2.innerText = p2;
}

function formatINR(val) {
  return (parseFloat(val) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatShortMonth(monthStr) {
  if (!monthStr || monthStr === "ALL") return "All Months";
  const parts = String(monthStr).trim().split(/\s+/);
  return parts.length >= 2 ? `${parts[0].slice(0, 3)} ${parts[1]}` : monthStr;
}

// =============================================================================
// DASHBOARD VIEW
// =============================================================================
function renderDashboardView() {
  const settlement = ExpenseCalculator.calculateSettlementWithCarryover(
    appState.expenses,
    appState.upiExpenses,
    appState.payments,
    appState.currentMonth,
    appState.settings,
    appState.months
  );
  const summary = settlement.card;
  const upi = settlement.upi;
  const cur = appState.settings.currencySymbol || "₹";
  const p1 = settlement.person1Name;
  const p2 = settlement.person2Name;
  const isAllMonths = appState.currentMonth === "ALL";
  const shortMonth = formatShortMonth(appState.currentMonth);

  // 1. Combined Total Card (Card + UPI + Separate Breakdown)
  const combinedTotalEl = document.getElementById("dashCombinedTotal");
  const combinedCardEl = document.getElementById("dashCombinedCardAmt");
  const combinedUpiEl = document.getElementById("dashCombinedUpiAmt");
  const combinedNonCardRow = document.getElementById("dashCombinedNonCardRow");
  const combinedNonCardAmt = document.getElementById("dashCombinedNonCardAmt");

  if (combinedTotalEl) combinedTotalEl.innerText = `${cur}${formatINR(settlement.grandCombinedSpend)}`;
  if (combinedCardEl) combinedCardEl.innerText = `${cur}${formatINR(summary.cardEffectiveSpend)}`;
  if (combinedUpiEl) combinedUpiEl.innerText = `${cur}${formatINR(upi.totalUpiSpend)}`;
  if (combinedNonCardRow && combinedNonCardAmt) {
    if (summary.nonCardTotalSpend > 0) {
      combinedNonCardRow.classList.remove("hidden");
      combinedNonCardAmt.innerText = `${cur}${formatINR(summary.nonCardTotalSpend)}`;
    } else {
      combinedNonCardRow.classList.add("hidden");
    }
  }

  // 2. Card Statement Total & Effective Card Spend
  document.getElementById("dashStatementTotal").innerText = `${cur}${formatINR(summary.cardStatementTotal)}`;

  const stmtSub = document.getElementById("dashStatementSubtext");
  if (stmtSub) {
    if (summary.cardFuelWaiverTotal > 0 || summary.cardRefundOnCardTotal > 0) {
      const parts = [];
      if (summary.cardFuelWaiverTotal > 0) parts.push(`-${cur}${summary.cardFuelWaiverTotal.toFixed(2)} waiver`);
      if (summary.cardRefundOnCardTotal > 0) parts.push(`-${cur}${summary.cardRefundOnCardTotal.toFixed(2)} card refund`);
      stmtSub.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-sky-500"></span><span>Net Billed (${cur}${formatINR(summary.cardStatementGross)} debits ${parts.join(' ')})</span>`;
    } else {
      stmtSub.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-sky-500"></span><span>Net billed on 24th statement</span>`;
    }
  }

  document.getElementById("dashEffectiveSpend").innerText = `${cur}${formatINR(summary.cardEffectiveSpend)}`;
  document.getElementById("dashFuelWaiverBadge").innerText = `-${cur}${summary.cardFuelWaiverTotal.toFixed(2)} Fuel Waiver`;

  let refundLabel = `-${cur}${summary.cardRefundTotal.toFixed(2)} Refund`;
  if (summary.cardRefundCashTotal > 0 && summary.cardRefundOnCardTotal > 0) {
    refundLabel = `-${cur}${summary.cardRefundTotal.toFixed(2)} Refund (${cur}${summary.cardRefundOnCardTotal.toFixed(0)} Card + ${cur}${summary.cardRefundCashTotal.toFixed(0)} Cash)`;
  } else if (summary.cardRefundCashTotal > 0) {
    refundLabel = `-${cur}${summary.cardRefundCashTotal.toFixed(2)} Cash Refund`;
  }
  document.getElementById("dashRefundBadge").innerText = refundLabel;

  // 3. Person 1 (Kitkat) Card: Combined Share + Card/UPI Separate + Carryover + Paid + Remaining
  document.getElementById("dashPerson1Share").innerText = `${cur}${formatINR(settlement.person1CombinedShare)}`;
  const p1CardBadge = document.getElementById("dashPerson1CardShare");
  const p1UpiBadge = document.getElementById("dashPerson1UpiShare");
  const p1NonCardBadge = document.getElementById("dashPerson1NonCardBadge");
  if (p1CardBadge) p1CardBadge.innerText = `Card: ${cur}${formatINR(summary.person1CardShare)}`;
  if (p1UpiBadge) p1UpiBadge.innerText = `UPI: ${cur}${formatINR(upi.person1UpiShare)}`;
  if (p1NonCardBadge) {
    if (summary.person1NonCardShare > 0) {
      p1NonCardBadge.classList.remove("hidden");
      p1NonCardBadge.innerText = `Other: ${cur}${formatINR(summary.person1NonCardShare)}`;
    } else {
      p1NonCardBadge.classList.add("hidden");
    }
  }

  const p1CarryRow = document.getElementById("dashPerson1CarryoverRow");
  const p1CarryLabel = document.getElementById("dashPerson1CarryoverLabel");
  const p1CarryVal = document.getElementById("dashPerson1Carryover");
  const p1PrevShort = settlement.person1CarryoverSourceMonth ? formatShortMonth(settlement.person1CarryoverSourceMonth) : "Prev";
  if (p1CarryRow && p1CarryLabel && p1CarryVal) {
    if (settlement.person1Carryover > 0) {
      p1CarryRow.classList.remove("hidden");
      p1CarryRow.className = "flex justify-between text-amber-700 font-semibold";
      p1CarryLabel.innerText = `Prev Due (${p1PrevShort}):`;
      p1CarryVal.innerText = `+${cur}${formatINR(settlement.person1Carryover)}`;
    } else if (settlement.person1Carryover < 0) {
      p1CarryRow.classList.remove("hidden");
      p1CarryRow.className = "flex justify-between text-emerald-700 font-semibold";
      p1CarryLabel.innerText = `Prev Advance (${p1PrevShort}):`;
      p1CarryVal.innerText = `-${cur}${formatINR(Math.abs(settlement.person1Carryover))}`;
    } else {
      p1CarryRow.classList.add("hidden");
    }
  }

  const p1PayableEl = document.getElementById("dashPerson1TotalPayable");
  if (p1PayableEl) p1PayableEl.innerText = `${cur}${formatINR(settlement.person1TotalPayable)}`;

  const p1PaidLabelEl = document.getElementById("dashPerson1PaidLabel");
  if (p1PaidLabelEl) p1PaidLabelEl.innerText = settlement.person2ReturnedToP1 > 0 ? `Given (${p1}→${p2}):` : `Paid So Far:`;
  document.getElementById("dashPerson1Paid").innerText = `${cur}${formatINR(settlement.person1Given)}`;

  const p1RetRow = document.getElementById("dashPerson1ReturnedRow");
  const p1RetLabel = document.getElementById("dashPerson1ReturnedLabel");
  const p1RetVal = document.getElementById("dashPerson1Returned");
  if (p1RetRow && p1RetVal) {
    if (settlement.person2ReturnedToP1 > 0) {
      p1RetRow.classList.remove("hidden");
      if (p1RetLabel) p1RetLabel.innerText = `Returned (${p2}→${p1}):`;
      p1RetVal.innerText = `-${cur}${formatINR(settlement.person2ReturnedToP1)}`;
    } else {
      p1RetRow.classList.add("hidden");
    }
  }

  const p1BalLabel = document.getElementById("dashPerson1BalanceLabel");
  const p1BalEl = document.getElementById("dashPerson1Balance");
  if (settlement.person1RemainingDue > 0) {
    if (p1BalLabel) p1BalLabel.innerText = `Due to ${p2}:`;
    p1BalEl.className = "font-mono text-sky-700 text-xs font-bold";
    p1BalEl.innerText = `${cur}${formatINR(settlement.person1RemainingDue)}`;
  } else if (settlement.person1RemainingDue < 0) {
    if (p1BalLabel) p1BalLabel.innerText = `Return from ${p2}:`;
    p1BalEl.className = "font-mono text-pink-700 text-xs font-bold";
    p1BalEl.innerText = `${cur}${formatINR(Math.abs(settlement.person1RemainingDue))}`;
  } else {
    if (p1BalLabel) p1BalLabel.innerText = "Settlement:";
    p1BalEl.className = "font-mono text-emerald-700 text-xs font-bold";
    p1BalEl.innerText = `${cur}0.00 ✓`;
  }

  // 4. Person 2 (Rashu) Card: Combined Share + Card/UPI Separate + Returns + Share Status
  document.getElementById("dashPerson2Share").innerText = `${cur}${formatINR(settlement.person2CombinedShare)}`;
  const p2CardBadge = document.getElementById("dashPerson2CardShare");
  const p2UpiBadge = document.getElementById("dashPerson2UpiShare");
  const p2NonCardBadge = document.getElementById("dashPerson2NonCardBadge");
  if (p2CardBadge) p2CardBadge.innerText = `Card: ${cur}${formatINR(summary.person2CardShare)}`;
  if (p2UpiBadge) p2UpiBadge.innerText = `UPI: ${cur}${formatINR(upi.person2UpiShare)}`;
  if (p2NonCardBadge) {
    if (summary.person2NonCardShare > 0) {
      p2NonCardBadge.classList.remove("hidden");
      p2NonCardBadge.innerText = `Other: ${cur}${formatINR(summary.person2NonCardShare)}`;
    } else {
      p2NonCardBadge.classList.add("hidden");
    }
  }

  const p2CarryRow = document.getElementById("dashPerson2CarryoverRow");
  const p2CarryLabel = document.getElementById("dashPerson2CarryoverLabel");
  const p2CarryVal = document.getElementById("dashPerson2Carryover");
  const p2PayableRow = document.getElementById("dashPerson2TotalPayableRow");
  const p2PayableEl = document.getElementById("dashPerson2TotalPayable");
  const p2PrevShort = settlement.person2CarryoverSourceMonth ? formatShortMonth(settlement.person2CarryoverSourceMonth) : "Prev";

  if (settlement.carryoverPerson2Enabled && settlement.person2Carryover !== 0 && p2CarryRow && p2CarryLabel && p2CarryVal) {
    p2CarryRow.classList.remove("hidden");
    if (settlement.person2Carryover > 0) {
      p2CarryRow.className = "flex justify-between text-amber-700 font-semibold";
      p2CarryLabel.innerText = `Prev Due (${p2PrevShort}):`;
      p2CarryVal.innerText = `+${cur}${formatINR(settlement.person2Carryover)}`;
    } else {
      p2CarryRow.className = "flex justify-between text-emerald-700 font-semibold";
      p2CarryLabel.innerText = `Prev Advance (${p2PrevShort}):`;
      p2CarryVal.innerText = `-${cur}${formatINR(Math.abs(settlement.person2Carryover))}`;
    }
    if (p2PayableRow && p2PayableEl) {
      p2PayableRow.classList.remove("hidden");
      p2PayableEl.innerText = `${cur}${formatINR(settlement.person2TotalPayable)}`;
    }
  } else {
    if (p2CarryRow) p2CarryRow.classList.add("hidden");
    if (p2PayableRow) p2PayableRow.classList.add("hidden");
  }

  document.getElementById("dashPerson2Paid").innerText = `${cur}${formatINR(settlement.person2Paid)}`;
  const p2RetRow = document.getElementById("dashPerson2ReturnedRow");
  const p2RetLabel = document.getElementById("dashPerson2ReturnedLabel");
  const p2RetVal = document.getElementById("dashPerson2Returned");
  if (p2RetRow && p2RetVal) {
    if (settlement.person2ReturnedToP1 > 0) {
      p2RetRow.classList.remove("hidden");
      if (p2RetLabel) p2RetLabel.innerText = `Returned to ${p1}:`;
      p2RetVal.innerText = `${cur}${formatINR(settlement.person2ReturnedToP1)}`;
    } else {
      p2RetRow.classList.add("hidden");
    }
  }

  const p2BalLabel = document.getElementById("dashPerson2BalanceLabel");
  const p2BalEl = document.getElementById("dashPerson2Balance");
  if (settlement.person1RemainingDue < 0) {
    if (p2BalLabel) p2BalLabel.innerText = `To Return (${p2}→${p1}):`;
    p2BalEl.className = "font-mono text-pink-700 text-xs font-bold";
    p2BalEl.innerText = `${cur}${formatINR(Math.abs(settlement.person1RemainingDue))}`;
  } else if (settlement.carryoverPerson2Enabled) {
    if (p2BalLabel) p2BalLabel.innerText = settlement.person2RemainingDue < 0 ? "Advance Credit:" : "Remaining Due:";
    p2BalEl.className = "font-mono text-pink-700 text-xs font-bold";
    p2BalEl.innerText = `${cur}${formatINR(Math.abs(settlement.person2RemainingDue))}`;
  } else {
    if (p2BalLabel) p2BalLabel.innerText = "Self Share (Bill Payer):";
    p2BalEl.className = "font-mono text-pink-700 text-xs font-bold";
    p2BalEl.innerText = `${cur}${formatINR(settlement.person2RemainingDue)}`;
  }

  document.getElementById("dashSelectedMonthBadge").innerText = isAllMonths ? "All Months Combined" : appState.currentMonth;

  // Cycle Reconciled Counter Progress & Dates
  const cycleDates = ExpenseCalculator.getCycleDates(appState.currentMonth, appState.settings);
  const cycleDatesLabel = document.getElementById("dashCycleDatesLabel");
  if (cycleDates && cycleDatesLabel) {
    cycleDatesLabel.innerText = `Statement: ${cycleDates.formattedStmtDate} | Card Due: ${cycleDates.formattedDueDate}`;
  } else if (cycleDatesLabel && isAllMonths) {
    cycleDatesLabel.innerText = `Statement: 24th of each month | Combined View`;
  }

  const monthTxs = isAllMonths ? appState.expenses : appState.expenses.filter(e => e.month === appState.currentMonth);
  const cardTxs = monthTxs.filter(e => (e.paymentType || "Card").toLowerCase() !== "non-card");
  const reconciledCardTxs = cardTxs.filter(e => (parseFloat(e.statementAmount) || 0) > 0);

  const countEl = document.getElementById("dashCycleReconciledCount");
  const barEl = document.getElementById("dashCycleProgressBar");
  if (countEl && barEl) {
    const total = cardTxs.length;
    const reconciled = reconciledCardTxs.length;
    countEl.innerText = `${reconciled} of ${total} updated on 24th`;
    const pct = total > 0 ? (reconciled / total) * 100 : 100;
    barEl.style.width = `${pct}%`;
  }

  // 5. Top Settlement & Partial Payment Tracker Banner (Kitkat -> Rashu)
  const monthBadgeEl = document.getElementById("settlementMonthBadge");
  const bannerTitleEl = document.getElementById("settlementBannerTitle");
  const bannerSubEl = document.getElementById("settlementSubText");
  const shareTitleEl = document.getElementById("bannerShareTitle");
  const shareValEl = document.getElementById("bannerMonthShare");
  const shareSubEl = document.getElementById("bannerMonthShareSub");
  const carryCardEl = document.getElementById("bannerCarryoverCard");
  const carryTitleEl = document.getElementById("bannerCarryoverTitle");
  const carryValEl = document.getElementById("bannerCarryoverVal");
  const carryLabelEl = document.getElementById("bannerCarryoverLabel");
  const paidTitleEl = document.getElementById("bannerPaidTitle");
  const paidValEl = document.getElementById("bannerPaidVal");
  const paidSubEl = document.getElementById("bannerPaidSub");
  const remCardEl = document.getElementById("bannerRemainingCard");
  const remTitleEl = document.getElementById("bannerRemainingTitle");
  const remValEl = document.getElementById("bannerRemainingVal");
  const remSubEl = document.getElementById("bannerRemainingSub");
  const progBarEl = document.getElementById("bannerProgressBar");
  const progPctEl = document.getElementById("bannerProgressPct");
  const progNoteEl = document.getElementById("bannerProgressNote");
  const instListEl = document.getElementById("bannerInstallmentsList");

  if (monthBadgeEl) monthBadgeEl.innerText = isAllMonths ? "All Months" : appState.currentMonth;
  if (bannerTitleEl) bannerTitleEl.innerText = `${p1} ↔ ${p2} Two-Way Settlement Tracker`;
  if (bannerSubEl) {
    bannerSubEl.innerText = `${p1}→${p2} payments & ${p2}→${p1} excess returns (on salary) both settle here and auto-carry to next month`;
  }

  if (shareTitleEl) shareTitleEl.innerText = isAllMonths ? `${p1}'s Total Share` : `${p1}'s ${shortMonth} Share`;
  if (shareValEl) shareValEl.innerText = `${cur}${formatINR(settlement.person1CombinedShare)}`;
  if (shareSubEl) {
    const parts = [`Card: ${cur}${formatINR(summary.person1CardShare)}`, `UPI: ${cur}${formatINR(upi.person1UpiShare)}`];
    if (summary.person1NonCardShare > 0) parts.push(`Other: ${cur}${formatINR(summary.person1NonCardShare)}`);
    shareSubEl.innerText = parts.join(" + ");
  }

  if (carryValEl && carryLabelEl && carryCardEl) {
    if (isAllMonths) {
      carryCardEl.className = "p-3 rounded-xl bg-white/95 border border-slate-200/90 shadow-2xs";
      if (carryTitleEl) carryTitleEl.innerText = "Prev Month Carryover";
      carryValEl.className = "text-base sm:text-lg font-extrabold font-mono text-slate-400 mt-0.5";
      carryValEl.innerText = `${cur}0.00`;
      carryLabelEl.innerText = "All months combined view";
    } else if (settlement.person1Carryover > 0) {
      carryCardEl.className = "p-3 rounded-xl bg-amber-50/80 border border-amber-300/90 shadow-2xs";
      if (carryTitleEl) carryTitleEl.innerText = `Carryover from ${p1PrevShort}`;
      carryValEl.className = "text-base sm:text-lg font-extrabold font-mono text-amber-800 mt-0.5";
      carryValEl.innerText = `+${cur}${formatINR(settlement.person1Carryover)}`;
      carryLabelEl.className = "text-[10px] text-amber-700 font-semibold mt-1 leading-tight";
      carryLabelEl.innerText = `${p1}→${p2} pending from ${settlement.person1CarryoverSourceMonth || 'prev month'}`;
    } else if (settlement.person1Carryover < 0) {
      carryCardEl.className = "p-3 rounded-xl bg-pink-50/80 border border-pink-300/90 shadow-2xs";
      if (carryTitleEl) carryTitleEl.innerText = `Credit from ${p1PrevShort}`;
      carryValEl.className = "text-base sm:text-lg font-extrabold font-mono text-pink-700 mt-0.5";
      carryValEl.innerText = `-${cur}${formatINR(Math.abs(settlement.person1Carryover))}`;
      carryLabelEl.className = "text-[10px] text-pink-700 font-semibold mt-1 leading-tight";
      carryLabelEl.innerText = `${p2} owes ${p1} from ${settlement.person1CarryoverSourceMonth || 'prev month'}`;
    } else {
      carryCardEl.className = "p-3 rounded-xl bg-white/95 border border-slate-200/90 shadow-2xs";
      if (carryTitleEl) carryTitleEl.innerText = "Prev Month Carryover";
      carryValEl.className = "text-base sm:text-lg font-extrabold font-mono text-slate-700 mt-0.5";
      carryValEl.innerText = `${cur}0.00`;
      carryLabelEl.className = "text-[10px] text-slate-500 font-medium mt-1 leading-tight";
      carryLabelEl.innerText = settlement.carryoverPerson1Enabled ? "No pending carryover" : "Carryover turned off";
    }
  }

  const twoWayTransfers = (isAllMonths
    ? appState.payments
    : appState.payments.filter(p => p.month === appState.currentMonth)
  ).filter(p => {
    const dir = ExpenseCalculator.getPaymentDirection(p, p1, p2);
    return (dir === "p1_to_p2" || dir === "p2_to_p1") && (parseFloat(p.amount) || 0) > 0;
  });

  if (paidTitleEl) paidTitleEl.innerText = `Net Settled (${p1} ↔ ${p2})`;
  if (paidValEl) paidValEl.innerText = `${settlement.person1Paid < 0 ? '-' : ''}${cur}${formatINR(Math.abs(settlement.person1Paid))}`;
  if (paidSubEl) {
    if (settlement.person2ReturnedToP1 > 0) {
      paidSubEl.innerText = `${p1}→${p2}: ${cur}${formatINR(settlement.person1Given)} | ${p2} Return: ${cur}${formatINR(settlement.person2ReturnedToP1)}`;
    } else if (twoWayTransfers.length === 0) {
      paidSubEl.innerText = `No transfers yet in ${shortMonth}`;
    } else {
      paidSubEl.innerText = `${twoWayTransfers.length} transfer${twoWayTransfers.length === 1 ? '' : 's'} in ${shortMonth}`;
    }
  }

  if (instListEl) {
    if (twoWayTransfers.length > 0) {
      instListEl.classList.remove("hidden");
      instListEl.classList.add("flex");
      instListEl.innerHTML = `<span class="text-slate-500 font-semibold">Transfers:</span>` + twoWayTransfers.map(pay => {
        const dir = ExpenseCalculator.getPaymentDirection(pay, p1, p2);
        const isRet = dir === "p2_to_p1";
        const cls = isRet
          ? "bg-pink-50 hover:bg-pink-100 text-pink-800 border-pink-200"
          : "bg-white hover:bg-emerald-50 text-emerald-800 border-emerald-200";
        const prefix = isRet ? `↩ ${p2}→${p1}` : `↑ ${p1}→${p2}`;
        return `<button type="button" onclick="editPayment('${pay.id}')" class="px-2 py-0.5 rounded-full ${cls} border font-mono font-semibold shadow-2xs transition" title="Click to edit transfer">${prefix} (${formatDisplayDate(pay.date)}): ${cur}${formatINR(pay.amount)}</button>`;
      }).join("");
    } else {
      instListEl.classList.add("hidden");
      instListEl.classList.remove("flex");
      instListEl.innerHTML = "";
    }
  }

  const totalPayable = settlement.person1TotalPayable;
  const remainingDue = settlement.person1RemainingDue;
  const nextMonthName = !isAllMonths ? ExpenseCalculator.getNextCycleMonthName(appState.currentMonth) : "Next Month";

  if (remValEl && remSubEl && remCardEl && remTitleEl) {
    if (remainingDue > 0) {
      remCardEl.className = "p-3 rounded-xl bg-sky-50/80 border border-sky-300/90 shadow-2xs";
      remTitleEl.innerText = `${p1} → ${p2} Baki (Due)`;
      remTitleEl.className = "text-[10px] font-bold uppercase tracking-wider text-sky-800";
      remValEl.className = "text-base sm:text-lg font-extrabold font-mono text-sky-900 mt-0.5";
      remValEl.innerText = `${cur}${formatINR(remainingDue)}`;
      remSubEl.innerText = `Payable ${cur}${formatINR(totalPayable)} − Net Settled ${cur}${formatINR(settlement.person1Paid)}`;
    } else if (remainingDue < 0) {
      remCardEl.className = "p-3 rounded-xl bg-pink-50/80 border border-pink-300/90 shadow-2xs";
      remTitleEl.innerText = `${p2} → ${p1} Return Baki`;
      remTitleEl.className = "text-[10px] font-bold uppercase tracking-wider text-pink-800";
      remValEl.className = "text-base sm:text-lg font-extrabold font-mono text-pink-800 mt-0.5";
      remValEl.innerText = `${cur}${formatINR(Math.abs(remainingDue))}`;
      remSubEl.innerText = `${p1} paid ${cur}${formatINR(Math.abs(remainingDue))} extra — ${p2} to return / carry`;
    } else {
      remCardEl.className = "p-3 rounded-xl bg-emerald-50/80 border border-emerald-300/90 shadow-2xs";
      remTitleEl.innerText = "Settlement Status";
      remTitleEl.className = "text-[10px] font-bold uppercase tracking-wider text-emerald-800";
      remValEl.className = "text-base sm:text-lg font-extrabold font-mono text-emerald-700 mt-0.5";
      remValEl.innerText = `${cur}0.00 ✓`;
      remSubEl.innerText = `Hisab Clear (${cur}${formatINR(totalPayable)} settled)`;
    }
  }

  if (progBarEl && progPctEl && progNoteEl) {
    let pct = 0;
    if (remainingDue === 0) {
      pct = 100;
    } else if (totalPayable > 0) {
      pct = Math.max(0, Math.min(100, (settlement.person1Paid / totalPayable) * 100));
    } else if (remainingDue < 0) {
      pct = 100;
    }
    progBarEl.style.width = `${pct.toFixed(1)}%`;
    progPctEl.innerText = remainingDue < 0 ? `Extra Paid (+${cur}${formatINR(Math.abs(remainingDue))})` : `${Math.round(pct)}% settled`;

    if (isAllMonths) {
      if (remainingDue > 0) {
        progNoteEl.innerText = `Overall ${cur}${formatINR(remainingDue)} pending from ${p1} to ${p2}.`;
      } else if (remainingDue < 0) {
        progNoteEl.innerText = `Overall ${cur}${formatINR(Math.abs(remainingDue))} extra with ${p2} — to return to ${p1}.`;
      } else {
        progNoteEl.innerText = `All months combined are 100% settled!`;
      }
    } else if (remainingDue > 0) {
      progNoteEl.innerText = settlement.carryoverPerson1Enabled
        ? `⏳ ${p1} owes ${p2} ${cur}${formatINR(remainingDue)} in ${shortMonth} — unpaid balance auto-adds to ${nextMonthName}.`
        : `⏳ ${p1} owes ${p2} ${cur}${formatINR(remainingDue)} for ${shortMonth}.`;
    } else if (remainingDue < 0) {
      progNoteEl.innerText = settlement.carryoverPerson1Enabled
        ? `↩ ${p1} paid ${cur}${formatINR(Math.abs(remainingDue))} extra — click "${p2} → ${p1} (Return)" when returning on salary, else carries as credit to ${nextMonthName}.`
        : `↩ ${p1} paid ${cur}${formatINR(Math.abs(remainingDue))} extra — ${p2} to return ${cur}${formatINR(Math.abs(remainingDue))}.`;
    } else {
      progNoteEl.innerText = `✅ ${appState.currentMonth} is 100% settled! ${cur}0.00 carries over to ${nextMonthName}.`;
    }
  }

  // Recent Transactions Table in Dashboard (sorted by date descending - newest first)
  const sortedMonthTxs = [...monthTxs].sort((a, b) => {
    const dateA = ExpenseCalculator.parseToISODate(a.date);
    const dateB = ExpenseCalculator.parseToISODate(b.date);
    return dateB.localeCompare(dateA);
  });
  const recentSlice = sortedMonthTxs.slice(0, 5);
  const recentTbody = document.getElementById("dashRecentTableBody");

  if (recentTbody) {
    recentTbody.innerHTML = recentSlice.map(tx => {
      const eff = ExpenseCalculator.calculateEffectiveAmount(tx);
      const isReconciled = (parseFloat(tx.statementAmount) || 0) > 0;
      return `
        <tr class="table-row-hover transition">
          <td class="px-5 py-3 text-slate-500 whitespace-nowrap">${formatDisplayDate(tx.date)}</td>
          <td class="px-5 py-3 font-medium text-slate-900">${tx.description}</td>
          <td class="px-5 py-3">
            <span class="badge ${getPersonBadgeClass(tx.usedBy)}">${tx.usedBy}</span>
          </td>
          <td class="px-5 py-3">
            <span class="badge ${tx.paymentType === 'Non-Card' ? 'bg-pink-50 text-pink-700 border-pink-200' : 'bg-sky-50 text-sky-700 border-sky-200'}">${tx.paymentType}</span>
          </td>
          <td class="px-5 py-3 text-right font-mono text-slate-700">${cur}${(tx.slipAmount || 0).toFixed(2)}</td>
          <td class="px-5 py-3 text-right font-mono text-slate-900">${tx.statementAmount ? `${cur}${tx.statementAmount.toFixed(2)}` : '-'}</td>
          <td class="px-5 py-3 text-right font-mono font-bold text-sky-700">${cur}${eff.toFixed(2)}</td>
          <td class="px-5 py-3 text-center">
            <span class="badge ${isReconciled ? 'bg-sky-50 text-sky-700 border-sky-200' : 'bg-amber-50 text-amber-700 border-amber-200'}">
              ${isReconciled ? '✓ Reconciled' : '⏳ Awaiting 24th'}
            </span>
          </td>
        </tr>
      `;
    }).join("");
  }

  renderDashboardChart();
}

function renderDashboardChart() {
  const ctx = document.getElementById("dashboardChart");
  if (!ctx) return;

  const breakdown = ExpenseCalculator.calculateCategoryBreakdown(appState.expenses, appState.currentMonth);

  if (appState.dashboardChart) {
    appState.dashboardChart.destroy();
  }

  const labels = breakdown.breakdown.map(b => b.category);
  const data = breakdown.breakdown.map(b => b.amount);
  const colors = ['#0284c7', '#ec4899', '#38bdf8', '#f472b6', '#a855f7', '#14b8a6', '#f59e0b', '#94a3b8'];

  appState.dashboardChart = new Chart(ctx.getContext("2d"), {
    type: "doughnut",
    data: {
      labels: labels,
      datasets: [{
        data: data,
        backgroundColor: colors,
        borderWidth: 2,
        borderColor: '#ffffff',
        hoverOffset: 4
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'right',
          labels: {
            color: '#334155',
            font: { size: 11, family: 'Plus Jakarta Sans', weight: '600' },
            padding: 12
          }
        },
        tooltip: {
          backgroundColor: '#0f172a',
          titleColor: '#ffffff',
          bodyColor: '#e2e8f0',
          padding: 10,
          borderColor: '#bae6fd',
          borderWidth: 1,
          callbacks: {
            label: (ctx) => ` ₹${ctx.parsed.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
          }
        }
      }
    }
  });
}

// =============================================================================
// EXPENSES VIEW
// =============================================================================
function renderExpensesView() {
  const tbody = document.getElementById("expensesTableBody");
  const tfoot = document.getElementById("expensesTableFooter");
  if (!tbody) return;

  const searchQuery = (document.getElementById("expenseSearchInput")?.value || "").toLowerCase();
  const personFilter = document.getElementById("expensePersonFilter")?.value || "ALL";
  const catFilter = document.getElementById("expenseCategoryFilter")?.value || "ALL";
  const typeFilter = document.getElementById("expenseTypeFilter")?.value || "ALL";
  const cur = appState.settings.currencySymbol || "₹";

  const monthExpenses = appState.expenses.filter(e => e.month === appState.currentMonth);

  const filtered = monthExpenses.filter(item => {
    const matchesSearch = (item.description || "").toLowerCase().includes(searchQuery) || (item.remarks || "").toLowerCase().includes(searchQuery);
    const matchesPerson = personFilter === "ALL" || (item.usedBy || "").toLowerCase() === personFilter.toLowerCase();
    const matchesCat = catFilter === "ALL" || (item.category || "").toLowerCase() === catFilter.toLowerCase();
    const matchesType = typeFilter === "ALL" || (item.paymentType || "").toLowerCase() === typeFilter.toLowerCase();
    return matchesSearch && matchesPerson && matchesCat && matchesType;
  });

  const batchBanner = document.getElementById("batchEditBanner");
  const batchBtn = document.getElementById("batchStatementEditBtn");
  const batchMonthBadge = document.getElementById("batchEditMonthBadge");
  if (batchBanner) {
    if (appState.isBatchEditMode) {
      batchBanner.classList.remove("hidden");
      if (batchMonthBadge) batchMonthBadge.innerText = appState.currentMonth === "ALL" ? "All Months" : appState.currentMonth;
      if (batchBtn) {
        batchBtn.className = "px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-xs font-semibold text-white rounded-xl shadow-xs transition flex items-center gap-1.5 ring-2 ring-indigo-400";
        batchBtn.innerHTML = `<i data-lucide="check" class="w-3.5 h-3.5"></i><span>Editing in 1 Go</span>`;
      }
    } else {
      batchBanner.classList.add("hidden");
      if (batchBtn) {
        batchBtn.className = "px-3.5 py-2 bg-indigo-50 hover:bg-indigo-100 text-xs font-semibold text-indigo-700 rounded-xl border border-indigo-200/80 shadow-xs transition flex items-center gap-1.5";
        batchBtn.innerHTML = `<i data-lucide="edit-3" class="w-3.5 h-3.5 text-indigo-600"></i><span>Edit All in 1 Go</span>`;
      }
    }
  }

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="12" class="px-6 py-12 text-center text-slate-500 text-xs">
          No expense transactions found matching the selected filters.
        </td>
      </tr>
    `;
    if (tfoot) tfoot.innerHTML = "";
    return;
  }

  let totalSlip = 0;
  let totalStmt = 0;
  let totalFuel = 0;
  let totalRefund = 0;
  let totalEffective = 0;
  let totalP1 = 0;
  let totalP2 = 0;

  const sorted = [...filtered].sort((a, b) => {
    return ExpenseCalculator.parseToISODate(a.date).localeCompare(ExpenseCalculator.parseToISODate(b.date));
  });

  const isBatch = appState.isBatchEditMode;
  const p1 = appState.settings.person1 || "Kitkat";
  const p2 = appState.settings.person2 || "Rashu";

  tbody.innerHTML = sorted.map(item => {
    const shares = ExpenseCalculator.calculateItemShares(item, p1, p2);
    
    totalSlip += parseFloat(item.slipAmount) || 0;
    totalStmt += parseFloat(item.statementAmount) || 0;
    totalFuel += parseFloat(item.fuelWaiver) || 0;
    totalRefund += parseFloat(item.refundAmount) || 0;
    totalEffective += shares.effectiveAmount;
    totalP1 += shares.person1Share;
    totalP2 += shares.person2Share;

    if (isBatch) {
      const slipVal = parseFloat(item.slipAmount) || 0;
      const stmtNum = parseFloat(item.statementAmount) || 0;
      const autoFuel = ExpenseCalculator.calculateAutoFuelWaiver(slipVal, stmtNum, item.category, item.description);
      const storedFuel = parseFloat(item.fuelWaiver) || 0;
      const initialFuel = storedFuel > 0 ? storedFuel : autoFuel;
      const isManualFuel = storedFuel > 0 && autoFuel > 0 && Math.abs(storedFuel - autoFuel) >= 0.02;

      const stmtVal = stmtNum > 0 ? item.statementAmount : '';
      const fuelVal = initialFuel > 0 ? (storedFuel > 0 ? storedFuel : autoFuel.toFixed(2)) : '';
      const refVal = (item.refundAmount && parseFloat(item.refundAmount) > 0) ? item.refundAmount : '';
      const slipPlaceholder = slipVal > 0 ? slipVal.toFixed(2) : '0.00';

      return `
        <tr data-exp-id="${item.id}" class="batch-edit-active-row transition border-b border-indigo-100/60">
          <td class="px-3 py-2 text-slate-500 whitespace-nowrap">${formatDisplayDate(item.date)}</td>
          <td class="px-3 py-2 font-semibold text-slate-900">
            ${item.description}
            ${ExpenseCalculator.isFuelTransaction(item) ? `<span class="ml-1 inline-block px-1.5 py-0.2 rounded text-[9px] font-bold bg-amber-50 text-amber-700 border border-amber-200">⛽ Fuel</span>` : ''}
            ${item.remarks ? `<div class="text-[10px] text-slate-500 font-normal mt-0.5">${item.remarks}</div>` : ''}
          </td>
          <td class="px-3 py-2 text-right font-mono text-slate-700 font-medium">${item.slipAmount ? `${cur}${item.slipAmount.toFixed(2)}` : '-'}</td>
          <td class="px-2 py-1.5 text-right">
            <input type="text" inputmode="decimal" data-field="statementAmount" data-id="${item.id}" value="${stmtVal}" placeholder="${slipPlaceholder}" class="batch-edit-input batch-stmt-input w-24 px-2 py-1 bg-white border border-slate-300 rounded-lg text-right text-xs font-mono font-semibold text-slate-900" autocomplete="off" />
          </td>
          <td class="px-2 py-1.5 text-right">
            <input type="text" inputmode="decimal" data-field="fuelWaiver" data-id="${item.id}" ${isManualFuel ? 'data-manual-override="true"' : ''} value="${fuelVal}" placeholder="0.00" class="batch-edit-input batch-fuel-input w-20 px-2 py-1 bg-white border border-slate-300 rounded-lg text-right text-xs font-mono font-semibold text-amber-600" autocomplete="off" />
          </td>
          <td class="px-2 py-1.5 text-right">
            <input type="text" inputmode="decimal" data-field="refundAmount" data-id="${item.id}" value="${refVal}" placeholder="0.00" class="batch-edit-input batch-ref-input w-20 px-2 py-1 bg-white border border-slate-300 rounded-lg text-right text-xs font-mono font-semibold text-teal-600" autocomplete="off" />
          </td>
          <td class="px-2 py-1.5 text-center">
            <select data-field="usedBy" data-id="${item.id}" class="batch-edit-input batch-usedby-select px-2 py-1 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-800">
              <option value="${p1}" ${item.usedBy === p1 ? 'selected' : ''}>${p1}</option>
              <option value="${p2}" ${item.usedBy === p2 ? 'selected' : ''}>${p2}</option>
              <option value="Both" ${item.usedBy === 'Both' ? 'selected' : ''}>Both</option>
            </select>
          </td>
          <td class="px-3 py-2 text-center">
            <span class="badge ${item.paymentType === 'Non-Card' ? 'bg-pink-50 text-pink-700 border-pink-200' : 'bg-sky-50 text-sky-700 border-sky-200'}">${item.paymentType}</span>
          </td>
          <td class="px-3 py-2 text-right font-mono font-bold text-sky-700 batch-effective-cell" data-id="${item.id}">${cur}${shares.effectiveAmount.toFixed(2)}</td>
          <td class="px-3 py-2 text-right font-mono font-semibold text-sky-700 batch-p1-cell" data-id="${item.id}">${cur}${shares.person1Share.toFixed(2)}</td>
          <td class="px-3 py-2 text-right font-mono font-semibold text-pink-700 batch-p2-cell" data-id="${item.id}">${cur}${shares.person2Share.toFixed(2)}</td>
          <td class="px-3 py-2 text-center whitespace-nowrap">
            <span class="text-[10px] text-indigo-600 font-semibold px-2 py-1 bg-indigo-50/80 rounded-md border border-indigo-100 flex items-center gap-1 justify-center">
              <i data-lucide="check" class="w-3 h-3 text-indigo-600"></i> Edit
            </span>
          </td>
        </tr>
      `;
    }

    return `
      <tr class="table-row-hover transition">
        <td class="px-4 py-3 text-slate-500 whitespace-nowrap">${formatDisplayDate(item.date)}</td>
        <td class="px-4 py-3 font-semibold text-slate-900">
          ${item.description}
          ${item.remarks ? `<div class="text-[10px] text-slate-500 font-normal mt-0.5">${item.remarks}</div>` : ''}
        </td>
        <td class="px-4 py-3 text-right font-mono text-slate-700">${item.slipAmount ? `${cur}${item.slipAmount.toFixed(2)}` : '-'}</td>
        <td class="px-4 py-3 text-right font-mono text-slate-900 font-medium">${item.statementAmount ? `${cur}${item.statementAmount.toFixed(2)}` : `<span class="bg-amber-50 text-amber-700 border border-amber-200 text-[10px] px-1.5 py-0.5 rounded font-medium">Pending 24th</span>`}</td>
        <td class="px-4 py-3 text-right font-mono text-amber-600 font-bold whitespace-nowrap">${item.fuelWaiver ? `${cur}${item.fuelWaiver.toFixed(2)}` : '-'}</td>
        <td class="px-4 py-3 text-right font-mono text-teal-600 font-bold whitespace-nowrap">
          ${item.refundAmount ? `${cur}${item.refundAmount.toFixed(2)}${(item.refundType || 'Card').toLowerCase() === 'cash' ? ' <span class="text-[9px] px-1 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 font-sans" title="Cash/UPI Refund (Not on Card Statement)">Cash</span>' : ''}` : '-'}
        </td>
        <td class="px-4 py-3 text-center">
          <span class="badge ${getPersonBadgeClass(item.usedBy)}">${item.usedBy}</span>
        </td>
        <td class="px-4 py-3 text-center">
          <span class="badge ${item.paymentType === 'Non-Card' ? 'bg-pink-50 text-pink-700 border-pink-200' : 'bg-sky-50 text-sky-700 border-sky-200'}">${item.paymentType}</span>
        </td>
        <td class="px-4 py-3 text-right font-mono font-bold text-sky-700">${cur}${shares.effectiveAmount.toFixed(2)}</td>
        <td class="px-4 py-3 text-right font-mono font-semibold text-sky-700">${cur}${shares.person1Share.toFixed(2)}</td>
        <td class="px-4 py-3 text-right font-mono font-semibold text-pink-700">${cur}${shares.person2Share.toFixed(2)}</td>
        <td class="px-4 py-3 text-center whitespace-nowrap">
          <button onclick="editExpense('${item.id}')" class="p-1.5 text-slate-400 hover:text-sky-600 transition hover:bg-sky-50 rounded-lg" title="Edit / Add Statement Details">
            <i data-lucide="edit-3" class="w-3.5 h-3.5"></i>
          </button>
          <button onclick="deleteExpense('${item.id}')" class="p-1.5 text-slate-400 hover:text-rose-600 transition hover:bg-rose-50 rounded-lg ml-1" title="Delete">
            <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
          </button>
        </td>
      </tr>
    `;
  }).join("");

  if (tfoot) {
    tfoot.innerHTML = `
      <tr>
        <td colspan="2" class="px-4 py-3.5 text-left uppercase text-[11px] tracking-wider text-slate-700 font-bold">Total (${filtered.length} items)</td>
        <td class="px-4 py-3.5 text-right font-mono text-slate-800">${cur}${totalSlip.toFixed(2)}</td>
        <td class="px-4 py-3.5 text-right font-mono text-slate-900 font-bold">${cur}${totalStmt.toFixed(2)}</td>
        <td class="px-4 py-3.5 text-right font-mono text-amber-600 font-bold">${cur}${totalFuel.toFixed(2)}</td>
        <td class="px-4 py-3.5 text-right font-mono text-teal-600 font-bold">${cur}${totalRefund.toFixed(2)}</td>
        <td colspan="2"></td>
        <td class="px-4 py-3.5 text-right font-mono font-bold text-sky-800">${cur}${totalEffective.toFixed(2)}</td>
        <td class="px-4 py-3.5 text-right font-mono font-bold text-sky-700">${cur}${totalP1.toFixed(2)}</td>
        <td class="px-4 py-3.5 text-right font-mono font-bold text-pink-700">${cur}${totalP2.toFixed(2)}</td>
        <td></td>
      </tr>
    `;
  }

  if (isBatch) {
    attachBatchInputListeners();
  }

  initLucide();
}

function attachBatchInputListeners() {
  const tbody = document.getElementById("expensesTableBody");
  if (!tbody) return;

  const inputs = tbody.querySelectorAll(".batch-edit-input");
  inputs.forEach(input => {
    input.addEventListener("input", handleBatchInputChange);
    input.addEventListener("change", handleBatchInputChange);
  });
}

function handleBatchInputChange(e) {
  const row = e.target.closest("tr[data-exp-id]");
  if (!row) return;

  const id = row.getAttribute("data-exp-id");
  const item = appState.expenses.find(x => x.id === id);
  if (!item) return;

  const p1 = appState.settings.person1 || "Kitkat";
  const p2 = appState.settings.person2 || "Rashu";
  const cur = appState.settings.currencySymbol || "₹";

  const stmtInput = row.querySelector('[data-field="statementAmount"]');
  const fuelInput = row.querySelector('[data-field="fuelWaiver"]');
  const refInput = row.querySelector('[data-field="refundAmount"]');
  const usedSelect = row.querySelector('[data-field="usedBy"]');
  const changedField = e.target.getAttribute("data-field");

  const stmtVal = stmtInput ? (parseFloat(stmtInput.value) || 0) : 0;

  // Track manual edits to Fuel Waiver vs auto-calculating when Statement Amount changes on Fuel rows
  if (changedField === "fuelWaiver" && fuelInput) {
    if (fuelInput.value.trim() === "") {
      delete fuelInput.dataset.manualOverride;
    } else {
      fuelInput.dataset.manualOverride = "true";
    }
  } else if (changedField === "statementAmount" && fuelInput && fuelInput.dataset.manualOverride !== "true") {
    const autoFuel = ExpenseCalculator.calculateAutoFuelWaiver(item.slipAmount, stmtVal, item.category, item.description);
    fuelInput.value = autoFuel > 0 ? autoFuel.toFixed(2) : '';
  }

  const fuelVal = fuelInput ? (parseFloat(fuelInput.value) || 0) : 0;
  const refVal = refInput ? (parseFloat(refInput.value) || 0) : 0;
  const usedVal = usedSelect ? usedSelect.value : (item.usedBy || "Both");

  const tempItem = {
    ...item,
    statementAmount: stmtVal,
    fuelWaiver: fuelVal,
    refundAmount: refVal,
    usedBy: usedVal
  };

  const shares = ExpenseCalculator.calculateItemShares(tempItem, p1, p2);

  const effCell = row.querySelector(".batch-effective-cell");
  const p1Cell = row.querySelector(".batch-p1-cell");
  const p2Cell = row.querySelector(".batch-p2-cell");

  if (effCell) effCell.innerText = `${cur}${shares.effectiveAmount.toFixed(2)}`;
  if (p1Cell) p1Cell.innerText = `${cur}${shares.person1Share.toFixed(2)}`;
  if (p2Cell) p2Cell.innerText = `${cur}${shares.person2Share.toFixed(2)}`;

  updateBatchFooterTotals();
}

function updateBatchFooterTotals() {
  const tbody = document.getElementById("expensesTableBody");
  const tfoot = document.getElementById("expensesTableFooter");
  if (!tbody || !tfoot) return;

  const cur = appState.settings.currencySymbol || "₹";
  const rows = tbody.querySelectorAll("tr[data-exp-id]");
  let totalSlip = 0, totalStmt = 0, totalFuel = 0, totalRefund = 0, totalEffective = 0, totalP1 = 0, totalP2 = 0;

  rows.forEach(r => {
    const id = r.getAttribute("data-exp-id");
    const item = appState.expenses.find(x => x.id === id);
    if (!item) return;

    const stmtVal = parseFloat(r.querySelector('[data-field="statementAmount"]')?.value) || 0;
    const fuelVal = parseFloat(r.querySelector('[data-field="fuelWaiver"]')?.value) || 0;
    const refVal = parseFloat(r.querySelector('[data-field="refundAmount"]')?.value) || 0;
    const usedVal = r.querySelector('[data-field="usedBy"]')?.value || item.usedBy || "Both";

    const shares = ExpenseCalculator.calculateItemShares({
      ...item,
      statementAmount: stmtVal,
      fuelWaiver: fuelVal,
      refundAmount: refVal,
      usedBy: usedVal
    }, appState.settings.person1, appState.settings.person2);

    totalSlip += parseFloat(item.slipAmount) || 0;
    totalStmt += stmtVal;
    totalFuel += fuelVal;
    totalRefund += refVal;
    totalEffective += shares.effectiveAmount;
    totalP1 += shares.person1Share;
    totalP2 += shares.person2Share;
  });

  tfoot.innerHTML = `
    <tr>
      <td colspan="2" class="px-4 py-3.5 text-left uppercase text-[11px] tracking-wider text-slate-700 font-bold">Total (${rows.length} items)</td>
      <td class="px-4 py-3.5 text-right font-mono text-slate-800">${cur}${totalSlip.toFixed(2)}</td>
      <td class="px-4 py-3.5 text-right font-mono text-slate-900 font-bold">${cur}${totalStmt.toFixed(2)}</td>
      <td class="px-4 py-3.5 text-right font-mono text-amber-600 font-bold">${cur}${totalFuel.toFixed(2)}</td>
      <td class="px-4 py-3.5 text-right font-mono text-teal-600 font-bold">${cur}${totalRefund.toFixed(2)}</td>
      <td colspan="2"></td>
      <td class="px-4 py-3.5 text-right font-mono font-bold text-sky-800">${cur}${totalEffective.toFixed(2)}</td>
      <td class="px-4 py-3.5 text-right font-mono font-bold text-sky-700">${cur}${totalP1.toFixed(2)}</td>
      <td class="px-4 py-3.5 text-right font-mono font-bold text-pink-700">${cur}${totalP2.toFixed(2)}</td>
      <td></td>
    </tr>
  `;
}

function autoFillBatchPendingWithSlip() {
  const tbody = document.getElementById("expensesTableBody");
  if (!tbody) return;

  const rows = tbody.querySelectorAll("tr[data-exp-id]");
  let count = 0;
  rows.forEach(r => {
    const id = r.getAttribute("data-exp-id");
    const item = appState.expenses.find(x => x.id === id);
    const stmtInput = r.querySelector('[data-field="statementAmount"]');
    if (item && stmtInput) {
      const val = parseFloat(stmtInput.value) || 0;
      if (val === 0 && (item.slipAmount || 0) > 0) {
        stmtInput.value = item.slipAmount.toFixed(2);
        stmtInput.dispatchEvent(new Event('input', { bubbles: true }));
        count++;
      }
    }
  });

  showToast(`Auto-filled ${count} pending items with their slip amount.`);
}

function saveBatchStatementEdits() {
  const tbody = document.getElementById("expensesTableBody");
  if (!tbody) return;

  const rows = tbody.querySelectorAll("tr[data-exp-id]");
  let count = 0;

  rows.forEach(r => {
    const id = r.getAttribute("data-exp-id");
    const item = appState.expenses.find(x => x.id === id);
    if (!item) return;

    const stmtInput = r.querySelector('[data-field="statementAmount"]');
    const fuelInput = r.querySelector('[data-field="fuelWaiver"]');
    const refInput = r.querySelector('[data-field="refundAmount"]');
    const usedSelect = r.querySelector('[data-field="usedBy"]');

    const newStmt = stmtInput ? (parseFloat(stmtInput.value) || 0) : item.statementAmount;
    const fuelRaw = fuelInput ? fuelInput.value.trim() : '';
    let newFuel = fuelRaw !== '' ? (parseFloat(fuelRaw) || 0) : 0;
    if (fuelRaw === '') {
      newFuel = ExpenseCalculator.calculateAutoFuelWaiver(item.slipAmount, newStmt, item.category, item.description);
    }
    const newRef = refInput ? (parseFloat(refInput.value) || 0) : item.refundAmount;
    const newUsed = usedSelect ? usedSelect.value : item.usedBy;

    if (item.statementAmount !== newStmt || item.fuelWaiver !== newFuel || item.refundAmount !== newRef || item.usedBy !== newUsed) {
      item.statementAmount = newStmt;
      item.fuelWaiver = newFuel;
      item.refundAmount = newRef;
      item.usedBy = newUsed;
      count++;
    }
  });

  // Save to LocalStorage and push full sync to MongoDB server
  StorageManager.saveExpenses(appState.expenses);
  if (typeof StorageManager.pushFullSyncToServer === 'function') {
    StorageManager.pushFullSyncToServer();
  }

  appState.isBatchEditMode = false;
  renderApp();
  showToast(`✅ Saved ${count} statement updates to database!`);
}

function showToast(message, type = 'success') {
  let toastContainer = document.getElementById("spendwiseToastContainer");
  if (!toastContainer) {
    toastContainer = document.createElement("div");
    toastContainer.id = "spendwiseToastContainer";
    toastContainer.className = "fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm pointer-events-none";
    document.body.appendChild(toastContainer);
  }

  const toast = document.createElement("div");
  toast.className = `pointer-events-auto flex items-center gap-2.5 px-4 py-3 rounded-2xl shadow-xl border text-xs font-semibold transform transition-all duration-300 translate-y-3 opacity-0 ${
    type === 'success' 
      ? 'bg-slate-900 text-white border-slate-700 shadow-slate-900/30' 
      : 'bg-rose-900 text-white border-rose-700 shadow-rose-900/30'
  }`;
  toast.innerHTML = `
    <div class="w-5 h-5 rounded-full ${type === 'success' ? 'bg-emerald-500' : 'bg-rose-500'} flex items-center justify-center shrink-0 text-white">
      <i data-lucide="${type === 'success' ? 'check' : 'alert-circle'}" class="w-3 h-3"></i>
    </div>
    <span>${message}</span>
  `;
  toastContainer.appendChild(toast);
  initLucide();

  setTimeout(() => {
    toast.classList.remove("translate-y-3", "opacity-0");
  }, 10);

  setTimeout(() => {
    toast.classList.add("translate-y-3", "opacity-0");
    setTimeout(() => {
      toast.remove();
    }, 300);
  }, 3500);
}

function getPersonBadgeClass(usedBy) {
  const p = (usedBy || "").toLowerCase();
  if (p === "kitkat") return "bg-sky-50 text-sky-700 border-sky-200/90 font-semibold";
  if (p === "rashu") return "bg-pink-50 text-pink-700 border-pink-200/90 font-semibold";
  return "bg-purple-50 text-purple-700 border-purple-200/90 font-semibold";
}

// =============================================================================
// UPI / BANK EXPENSES VIEW
// =============================================================================
function renderUpiView() {
  const tbody = document.getElementById("upiTableBody");
  const tfoot = document.getElementById("upiTableFooter");
  if (!tbody) return;

  const searchQuery = (document.getElementById("upiSearchInput")?.value || "").toLowerCase();
  const personFilter = document.getElementById("upiPersonFilter")?.value || "ALL";
  const paidByFilter = document.getElementById("upiPaidByFilter")?.value || "ALL";
  const cur = appState.settings.currencySymbol || "₹";
  const p1 = appState.settings.person1 || "Kitkat";
  const p2 = appState.settings.person2 || "Rashu";

  const upiSummary = ExpenseCalculator.calculateUpiMonthSummary(appState.upiExpenses, appState.currentMonth, appState.settings);
  const cycleDates = upiSummary.cycleDates || ExpenseCalculator.getCycleDates(appState.currentMonth, appState.settings);

  // Update Due Date Rule Banner
  const dueRuleDateEl = document.getElementById("upiDueRuleDate");
  const dueRuleCurMonthEl = document.getElementById("upiDueRuleCurrentMonth");
  const dueRuleNextMonthEl = document.getElementById("upiDueRuleNextMonth");
  const dueBadgeEl = document.getElementById("upiCycleDueBadge");
  const rolloverBadgeEl = document.getElementById("upiRolloverBadge");

  if (cycleDates) {
    if (dueRuleDateEl) dueRuleDateEl.innerText = cycleDates.formattedDueDate;
    if (dueRuleCurMonthEl) dueRuleCurMonthEl.innerText = appState.currentMonth;
    if (dueRuleNextMonthEl) dueRuleNextMonthEl.innerText = cycleDates.nextMonthName;
    if (dueBadgeEl) dueBadgeEl.innerText = `Due: ${cycleDates.formattedDueDate}`;
  }

  if (rolloverBadgeEl) {
    if (upiSummary.rolledOverToNextCount > 0) {
      rolloverBadgeEl.className = "px-3 py-1.5 rounded-xl text-xs font-semibold bg-amber-500/10 text-amber-300 border border-amber-500/30 flex items-center gap-1.5";
      rolloverBadgeEl.innerHTML = `<i data-lucide="corner-down-right" class="w-3.5 h-3.5 text-amber-400"></i><span>${upiSummary.rolledOverToNextCount} Rolled to ${cycleDates ? cycleDates.nextMonthName : 'Next Month'} (${cur}${upiSummary.rolledOverToNextTotal.toFixed(2)})</span>`;
    } else {
      rolloverBadgeEl.className = "px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-800 text-slate-400 border border-slate-700 flex items-center gap-1.5";
      rolloverBadgeEl.innerHTML = `<i data-lucide="check" class="w-3.5 h-3.5 text-emerald-400"></i><span>All Spends Settled in ${appState.currentMonth}</span>`;
    }
  }

  const totalEl = document.getElementById("upiTotalSpend");
  const p1El = document.getElementById("upiPerson1Share");
  const p2El = document.getElementById("upiPerson2Share");
  const badgeEl = document.getElementById("upiCountBadge");

  if (totalEl) totalEl.innerText = `${cur}${upiSummary.totalUpiSpend.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  if (p1El) p1El.innerText = `${cur}${upiSummary.person1UpiShare.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  if (p2El) p2El.innerText = `${cur}${upiSummary.person2UpiShare.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  if (badgeEl) badgeEl.innerText = `${upiSummary.count} transaction${upiSummary.count === 1 ? '' : 's'}`;

  // Get all UPI items related to this view (either logged for this month or settling in this month)
  const relatedItems = (appState.upiExpenses || []).filter(u => {
    if (appState.currentMonth === "ALL") return true;
    const sInfo = ExpenseCalculator.getUpiSettlementInfo(u, appState.settings);
    return u.month === appState.currentMonth || sInfo.settlementMonth === appState.currentMonth;
  });

  const filtered = relatedItems.filter(item => {
    const desc = (item.description || "").toLowerCase();
    const rem = (item.remarks || "").toLowerCase();
    const matchesSearch = desc.includes(searchQuery) || rem.includes(searchQuery);
    const matchesPerson = personFilter === "ALL" || (item.usedBy || "").toLowerCase() === personFilter.toLowerCase();
    const matchesPaidBy = paidByFilter === "ALL" || (item.paidBy || "").toLowerCase() === paidByFilter.toLowerCase();
    return matchesSearch && matchesPerson && matchesPaidBy;
  });

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="9" class="px-6 py-12 text-center text-slate-500 text-xs">
          No UPI / Bank transactions found matching the selected filters for ${appState.currentMonth}.
        </td>
      </tr>
    `;
    if (tfoot) tfoot.innerHTML = "";
    return;
  }

  let sumAmount = 0;
  let sumP1 = 0;
  let sumP2 = 0;

  const sortedUpi = [...filtered].sort((a, b) => {
    return ExpenseCalculator.parseToISODate(a.date).localeCompare(ExpenseCalculator.parseToISODate(b.date));
  });

  tbody.innerHTML = sortedUpi.map(item => {
    const settlementInfo = ExpenseCalculator.getUpiSettlementInfo(item, appState.settings);
    const shares = ExpenseCalculator.calculateUpiItemShares(item, p1, p2);
    
    // Only add to table footer sum if it settles in this active month
    const isSettlingHere = appState.currentMonth === "ALL" || settlementInfo.settlementMonth === appState.currentMonth;
    if (isSettlingHere) {
      sumAmount += shares.amount;
      sumP1 += shares.person1Share;
      sumP2 += shares.person2Share;
    }

    const settleBadge = settlementInfo.isRolledOver
      ? `<span class="badge bg-amber-50 text-amber-700 border border-amber-200" title="${settlementInfo.reason}">⏩ ${settlementInfo.settlementMonth}</span>`
      : `<span class="badge bg-emerald-50 text-emerald-700 border border-emerald-200" title="${settlementInfo.reason}">✓ ${settlementInfo.settlementMonth}</span>`;

    return `
      <tr class="table-row-hover transition ${settlementInfo.isRolledOver && item.month === appState.currentMonth ? 'opacity-90 bg-amber-50/50' : ''}">
        <td class="px-4 py-3 text-slate-500 whitespace-nowrap">${formatDisplayDate(item.date)}</td>
        <td class="px-4 py-3 font-semibold text-slate-900">
          ${item.description}
          ${item.remarks ? `<div class="text-[10px] text-slate-500 font-normal mt-0.5">${item.remarks}</div>` : ''}
          ${item.category ? `<span class="inline-block mt-1 px-1.5 py-0.5 text-[9px] rounded bg-slate-100 text-slate-600 border border-slate-200">${item.category}</span>` : ''}
        </td>
        <td class="px-4 py-3 text-right font-mono font-bold text-teal-600">${cur}${shares.amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
        <td class="px-4 py-3 text-center">
          <span class="badge ${getPersonBadgeClass(item.usedBy)}">${item.usedBy}</span>
        </td>
        <td class="px-4 py-3 text-center">
          <span class="badge ${item.paidBy === p2 ? 'bg-pink-50 text-pink-700 border-pink-200' : 'bg-sky-50 text-sky-700 border-sky-200'}">${item.paidBy || p2}</span>
        </td>
        <td class="px-4 py-3 text-center">
          ${settleBadge}
        </td>
        <td class="px-4 py-3 text-right font-mono text-sky-700 font-semibold">${shares.person1Share > 0 ? `${cur}${shares.person1Share.toFixed(2)}` : '-'}</td>
        <td class="px-4 py-3 text-right font-mono text-pink-700 font-semibold">${shares.person2Share > 0 ? `${cur}${shares.person2Share.toFixed(2)}` : '-'}</td>
        <td class="px-4 py-3 text-center whitespace-nowrap">
          <button onclick="editUpiExpense('${item.id}')" class="p-1.5 text-slate-400 hover:text-sky-600 transition hover:bg-sky-50 rounded-lg" title="Edit UPI Spend">
            <i data-lucide="edit-2" class="w-3.5 h-3.5"></i>
          </button>
          <button onclick="deleteUpiExpense('${item.id}')" class="p-1.5 text-slate-400 hover:text-rose-600 transition hover:bg-rose-50 rounded-lg ml-1" title="Delete UPI Spend">
            <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
          </button>
        </td>
      </tr>
    `;
  }).join("");

  if (tfoot) {
    tfoot.innerHTML = `
      <tr>
        <td class="px-4 py-3.5 uppercase tracking-wider text-slate-700 font-bold" colspan="2">Settled Cycle Totals</td>
        <td class="px-4 py-3.5 text-right font-mono font-bold text-teal-600">${cur}${sumAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
        <td class="px-4 py-3.5 text-center text-slate-500 font-medium" colspan="3">${filtered.length} items (${upiSummary.count} settling)</td>
        <td class="px-4 py-3.5 text-right font-mono font-bold text-sky-700">${cur}${sumP1.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
        <td class="px-4 py-3.5 text-right font-mono font-bold text-pink-700">${cur}${sumP2.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
        <td class="px-4 py-3.5"></td>
      </tr>
    `;
  }

  initLucide();
}

// =============================================================================
// STATEMENT TALLY / RECONCILIATION VIEW
// =============================================================================
function renderTallyView() {
  const tbody = document.getElementById("tallyTableBody");
  if (!tbody) return;

  const result = ReconciliationEngine.reconcileExpenses(appState.expenses, appState.currentMonth);
  const cur = appState.settings.currencySymbol || "₹";

  document.getElementById("tallyStatementTotal").innerText = `${cur}${result.totalStatement.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  document.getElementById("tallyFuelWaiver").innerText = `${cur}${result.totalFuelWaiver.toFixed(2)}`;
  document.getElementById("tallyRefund").innerText = `${cur}${result.totalRefund.toFixed(2)}`;
  document.getElementById("tallyEffectiveSpend").innerText = `${cur}${result.totalEffective.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  document.getElementById("tallyVariance").innerText = `${cur}${Math.abs(result.variance).toFixed(2)}`;

  const sortedTally = [...result.allCardExpenses].sort((a, b) => {
    return ExpenseCalculator.parseToISODate(a.date).localeCompare(ExpenseCalculator.parseToISODate(b.date));
  });

  tbody.innerHTML = sortedTally.map(item => {
    const slip = parseFloat(item.slipAmount) || 0;
    const stmt = parseFloat(item.statementAmount) || 0;
    const fuel = parseFloat(item.fuelWaiver) || 0;
    const ref = parseFloat(item.refundAmount) || 0;
    const eff = ExpenseCalculator.calculateEffectiveAmount(item);

    const isMatch = (stmt === slip && stmt > 0) || (stmt > 0 && Math.abs(stmt - slip - fuel) < 0.05);
    const isPending = stmt === 0;

    return `
      <tr class="table-row-hover transition">
        <td class="px-4 py-3 text-slate-500 whitespace-nowrap">${formatDisplayDate(item.date)}</td>
        <td class="px-4 py-3 font-semibold text-slate-900">${item.description}</td>
        <td class="px-4 py-3 text-right font-mono text-slate-700">${slip ? `${cur}${slip.toFixed(2)}` : '-'}</td>
        <td class="px-4 py-3 text-right font-mono text-slate-900 font-medium">${stmt ? `${cur}${stmt.toFixed(2)}` : `<span class="bg-amber-50 text-amber-700 border border-amber-200 text-[10px] px-1.5 py-0.5 rounded font-medium">Awaiting 24th</span>`}</td>
        <td class="px-4 py-3 text-right font-mono text-amber-600 font-bold">${(fuel + ref) > 0 ? `-${cur}${(fuel + ref).toFixed(2)}` : '-'}</td>
        <td class="px-4 py-3 text-right font-mono font-bold text-sky-700">${cur}${eff.toFixed(2)}</td>
        <td class="px-4 py-3 text-center">
          <span class="badge ${isPending ? 'bg-amber-50 text-amber-700 border-amber-200' : (isMatch ? 'bg-sky-50 text-sky-700 border-sky-200' : 'bg-pink-50 text-pink-700 border-pink-200')}">
            ${isPending ? '⏳ Awaiting 24th' : (isMatch ? '✓ Reconciled' : '⚡ Surcharge / Waiver')}
          </span>
        </td>
        <td class="px-4 py-3 text-right whitespace-nowrap">
          <button onclick="editExpense('${item.id}')" class="px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 transition text-[11px] font-semibold">
            Edit / Reconcile
          </button>
        </td>
      </tr>
    `;
  }).join("");

  initLucide();
}

// =============================================================================
// PAYMENT TRACKING & ADVANCE FUNDS VIEW
// =============================================================================
function renderPaymentsView() {
  const tbody = document.getElementById("paymentsTableBody");
  if (!tbody) return;

  const cur = appState.settings.currencySymbol || "₹";
  const p1 = appState.settings.person1 || "Kitkat";
  const p2 = appState.settings.person2 || "Rashu";
  const isAll = appState.currentMonth === "ALL";

  const settlement = ExpenseCalculator.calculateSettlementWithCarryover(
    appState.expenses,
    appState.upiExpenses,
    appState.payments,
    appState.currentMonth,
    appState.settings,
    appState.months
  );

  const monthPayments = isAll
    ? [...appState.payments]
    : appState.payments.filter(p => p.month === appState.currentMonth);

  const p1Total = settlement.person1Paid;
  const p2Returned = settlement.person2ReturnedToP1;
  const p2Total = settlement.person2Paid;

  document.getElementById("payPerson1Total").innerText = `${p1Total < 0 ? '-' : ''}${cur}${formatINR(Math.abs(p1Total))}`;
  document.getElementById("payPerson2Total").innerText = `${cur}${formatINR(p2Returned + p2Total)}`;
  document.getElementById("payGrandTotal").innerText = `${cur}${formatINR(settlement.person1Given + p2Returned + p2Total)}`;

  const p1PayableEl = document.getElementById("payPerson1Payable");
  const p1RemainingEl = document.getElementById("payPerson1Remaining");
  const p1RemainingLabelEl = document.getElementById("payPerson1RemainingLabel");
  const p1BadgeEl = document.getElementById("payPerson1StatusBadge");
  const p1ProgEl = document.getElementById("payPerson1ProgressBar");
  const p1NotesEl = document.getElementById("payPerson1Notes");
  const p2ShareEl = document.getElementById("payPerson2Share");
  const p2ReturnLabelEl = document.getElementById("payPerson2ReturnLabel");
  const p2ReturnValEl = document.getElementById("payPerson2ReturnVal");
  const p2NotesEl = document.getElementById("payPerson2Notes");
  const coInfoEl = document.getElementById("payCarryoverInfo");

  if (p1PayableEl) p1PayableEl.innerText = `${cur}${formatINR(settlement.person1TotalPayable)}`;
  if (p1NotesEl) {
    const parts = [];
    if (settlement.person1Given > 0 || p2Returned > 0) {
      parts.push(`Given: ${cur}${formatINR(settlement.person1Given)}`);
      if (p2Returned > 0) parts.push(`Returned: -${cur}${formatINR(p2Returned)}`);
    } else if (settlement.person1Carryover > 0) {
      parts.push(`Includes +${cur}${formatINR(settlement.person1Carryover)} from ${formatShortMonth(settlement.person1CarryoverSourceMonth)}`);
    } else if (settlement.person1Carryover < 0) {
      parts.push(`Includes -${cur}${formatINR(Math.abs(settlement.person1Carryover))} credit from ${formatShortMonth(settlement.person1CarryoverSourceMonth)}`);
    } else {
      parts.push(`Card (${cur}${formatINR(settlement.card.person1CardShare)}) + UPI (${cur}${formatINR(settlement.upi.person1UpiShare)})`);
    }
    p1NotesEl.innerText = parts.join(" • ");
  }
  if (p1RemainingEl && p1RemainingLabelEl) {
    if (settlement.person1RemainingDue > 0) {
      p1RemainingLabelEl.innerText = `${p1} → ${p2} Baki:`;
      p1RemainingEl.className = "font-mono text-sky-700";
      p1RemainingEl.innerText = `${cur}${formatINR(settlement.person1RemainingDue)}`;
    } else if (settlement.person1RemainingDue < 0) {
      p1RemainingLabelEl.innerText = `${p2} → ${p1} Return Baki:`;
      p1RemainingEl.className = "font-mono text-pink-700";
      p1RemainingEl.innerText = `${cur}${formatINR(Math.abs(settlement.person1RemainingDue))}`;
    } else {
      p1RemainingLabelEl.innerText = "Settlement Status:";
      p1RemainingEl.className = "font-mono text-emerald-700";
      p1RemainingEl.innerText = `${cur}0.00 ✓`;
    }
  }
  const pct = settlement.person1RemainingDue === 0 || settlement.person1RemainingDue < 0
    ? 100
    : (settlement.person1TotalPayable > 0 ? Math.max(0, Math.min(100, (p1Total / settlement.person1TotalPayable) * 100)) : 100);
  if (p1BadgeEl) p1BadgeEl.innerText = settlement.person1RemainingDue < 0 ? `Extra Paid` : `${Math.round(pct)}% settled`;
  if (p1ProgEl) p1ProgEl.style.width = `${pct.toFixed(1)}%`;

  if (p2ReturnLabelEl) p2ReturnLabelEl.innerText = `Returned to ${p1}:`;
  if (p2ReturnValEl) p2ReturnValEl.innerText = `${cur}${formatINR(p2Returned)}`;
  if (p2NotesEl) {
    p2NotesEl.innerText = `Returned: ${cur}${formatINR(p2Returned)} • Self Bill: ${cur}${formatINR(p2Total)}`;
  }
  if (p2ShareEl) p2ShareEl.innerText = `${cur}${formatINR(settlement.person2CombinedShare)}`;
  if (coInfoEl) {
    if (!isAll && settlement.person1RemainingDue > 0 && settlement.carryoverPerson1Enabled) {
      const nextM = ExpenseCalculator.getNextCycleMonthName(appState.currentMonth);
      coInfoEl.innerText = `${p1}→${p2} pending ${cur}${formatINR(settlement.person1RemainingDue)} auto-adds to ${nextM}.`;
    } else if (!isAll && settlement.person1RemainingDue < 0 && settlement.carryoverPerson1Enabled) {
      const nextM = ExpenseCalculator.getNextCycleMonthName(appState.currentMonth);
      coInfoEl.innerText = `${p2} owes ${p1} ${cur}${formatINR(Math.abs(settlement.person1RemainingDue))} — return now or auto-adjusts in ${nextM}.`;
    } else {
      coInfoEl.innerText = `Unpaid or extra balance carries forward automatically to next month.`;
    }
  }

  if (monthPayments.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="7" class="px-6 py-10 text-center text-slate-500 text-xs">
          No advance or settlement payments recorded for ${appState.currentMonth}.
        </td>
      </tr>
    `;
    return;
  }

  const sortedPayments = [...monthPayments].sort((a, b) => {
    return ExpenseCalculator.parseToISODate(b.date).localeCompare(ExpenseCalculator.parseToISODate(a.date));
  });

  tbody.innerHTML = sortedPayments.map(p => {
    const dir = ExpenseCalculator.getPaymentDirection(p, p1, p2);
    const isReturn = dir === "p2_to_p1";
    const dirBadge = isReturn
      ? `<span class="badge bg-pink-50 text-pink-700 border-pink-200 font-semibold">↩ ${p2} → ${p1} (Return)</span>`
      : (dir === "p1_to_p2"
        ? `<span class="badge bg-sky-50 text-sky-700 border-sky-200 font-semibold">↑ ${p1} → ${p2}</span>`
        : `<span class="badge bg-purple-50 text-purple-700 border-purple-200 font-semibold">${p2} (Self Share)</span>`);

    return `
      <tr class="table-row-hover transition ${isReturn ? 'bg-pink-50/30' : ''}">
        <td class="px-5 py-3.5 text-slate-500 whitespace-nowrap">${formatDisplayDate(p.date)}</td>
        <td class="px-5 py-3.5 text-slate-600">${p.month}</td>
        <td class="px-5 py-3.5">${dirBadge}</td>
        <td class="px-5 py-3.5 text-slate-700 font-medium">${p.paymentMethod || 'UPI / Transfer'}</td>
        <td class="px-5 py-3.5 text-slate-600">
          <span class="text-slate-900 font-semibold">${p.purpose || 'Payment'}</span>
          ${p.notes ? ` <span class="text-slate-400">(${p.notes})</span>` : ''}
        </td>
        <td class="px-5 py-3.5 text-right font-mono font-bold ${isReturn ? 'text-pink-600' : 'text-teal-600'}">${isReturn ? '↩ ' : ''}${cur}${parseFloat(p.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
        <td class="px-5 py-3.5 text-center whitespace-nowrap">
          <button onclick="editPayment('${p.id}')" class="p-1.5 text-slate-400 hover:text-sky-600 transition hover:bg-sky-50 rounded-lg" title="Edit">
            <i data-lucide="edit-2" class="w-3.5 h-3.5"></i>
          </button>
          <button onclick="deletePayment('${p.id}')" class="p-1.5 text-slate-400 hover:text-rose-600 transition hover:bg-rose-50 rounded-lg ml-1" title="Delete">
            <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
          </button>
        </td>
      </tr>
    `;
  }).join("");

  initLucide();
}

// =============================================================================
// REPORTS VIEW
// =============================================================================
function renderReportsView() {
  const settlement = ExpenseCalculator.calculateCombinedSettlement(appState.expenses, appState.upiExpenses, appState.payments, appState.currentMonth, appState.settings);
  const summary = settlement.card;
  const cur = appState.settings.currencySymbol || "₹";

  // Person Breakdown Chart
  const personCtx = document.getElementById("personReportChart");
  if (personCtx) {
    if (appState.personReportChart) appState.personReportChart.destroy();

    appState.personReportChart = new Chart(personCtx.getContext("2d"), {
      type: "bar",
      data: {
        labels: [settlement.person1Name, settlement.person2Name],
        datasets: [
          {
            label: 'Total Share (Card + UPI) (₹)',
            data: [settlement.person1CombinedShare, settlement.person2CombinedShare],
            backgroundColor: ['#0284c7', '#ec4899'],
            borderRadius: 8
          },
          {
            label: 'Advance & Payments Contributed (₹)',
            data: [settlement.person1Paid, settlement.person2Paid],
            backgroundColor: ['#38bdf8', '#f472b6'],
            borderRadius: 8
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { labels: { color: '#334155', font: { family: 'Plus Jakarta Sans', weight: '600' } } }
        },
        scales: {
          x: { ticks: { color: '#64748b' }, grid: { display: false } },
          y: { ticks: { color: '#64748b' }, grid: { color: 'rgba(226, 238, 247, 0.8)' } }
        }
      }
    });
  }

  // Month-Over-Month Multi-Cycle Chart
  const monthCtx = document.getElementById("monthlyTrendChart");
  if (monthCtx) {
    if (appState.monthlyTrendChart) appState.monthlyTrendChart.destroy();

    const chronologicalMonths = ExpenseCalculator.sortMonthsChronologically(appState.months, false); // Oldest to newest (left to right)
    const cardSpends = [];
    const stmtBilled = [];

    chronologicalMonths.forEach(m => {
      const sum = ExpenseCalculator.calculateMonthSummary(appState.expenses, appState.payments, m, appState.settings);
      cardSpends.push(sum.cardEffectiveSpend);
      stmtBilled.push(sum.cardStatementTotal);
    });

    appState.monthlyTrendChart = new Chart(monthCtx.getContext("2d"), {
      type: "line",
      data: {
        labels: chronologicalMonths,
        datasets: [
          {
            label: 'Effective Card Spend',
            data: cardSpends,
            borderColor: '#0284c7',
            backgroundColor: 'rgba(2, 132, 199, 0.10)',
            fill: true,
            tension: 0.3,
            borderWidth: 3
          },
          {
            label: 'Statement Billed',
            data: stmtBilled,
            borderColor: '#ec4899',
            borderDash: [5, 5],
            fill: false,
            tension: 0.3
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { labels: { color: '#334155', font: { family: 'Plus Jakarta Sans', weight: '600' } } }
        },
        scales: {
          x: { ticks: { color: '#64748b' }, grid: { display: false } },
          y: { ticks: { color: '#64748b' }, grid: { color: 'rgba(226, 238, 247, 0.8)' } }
        }
      }
    });
  }

  // Category Table
  const catTbody = document.getElementById("categoryReportTableBody");
  if (catTbody) {
    const catData = ExpenseCalculator.calculateCategoryBreakdown(appState.expenses, appState.currentMonth);
    catTbody.innerHTML = catData.breakdown.map(c => `
      <tr class="table-row-hover transition">
        <td class="px-5 py-3.5 font-semibold text-slate-900">${c.category}</td>
        <td class="px-5 py-3.5 text-right font-mono font-bold text-sky-700">${cur}${c.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
        <td class="px-5 py-3.5 text-right">
          <div class="flex items-center justify-end gap-2">
            <span class="font-mono text-slate-600">${c.percentage}%</span>
            <div class="w-16 bg-slate-200 rounded-full h-1.5 overflow-hidden">
              <div class="bg-gradient-to-r from-sky-500 to-pink-500 h-1.5 rounded-full" style="width: ${c.percentage}%"></div>
            </div>
          </div>
        </td>
      </tr>
    `).join("");
  }
}

// Date formatting helpers for calendar picker & unified display
function parseToISODate(dateStr) {
  if (!dateStr) return new Date().toISOString().split('T')[0];
  dateStr = String(dateStr).trim();
  
  // Excel serial number (e.g. 46227)
  if (/^\d{5}$/.test(dateStr)) {
    const serial = parseInt(dateStr, 10);
    const date = new Date((serial - 25569) * 86400 * 1000);
    return date.toISOString().split('T')[0];
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  
  // Try DD-MM-YYYY or D-M-YYYY or DD/MM/YYYY
  const dmyMatch = dateStr.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmyMatch) {
    const d = dmyMatch[1].padStart(2, '0');
    const m = dmyMatch[2].padStart(2, '0');
    const y = dmyMatch[3];
    return `${y}-${m}-${d}`;
  }

  // Try DD-MM-YY or D-M-YY or DD/MM/YY
  const dmyShortMatch = dateStr.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2})$/);
  if (dmyShortMatch) {
    const d = dmyShortMatch[1].padStart(2, '0');
    const m = dmyShortMatch[2].padStart(2, '0');
    const y = "20" + dmyShortMatch[3];
    return `${y}-${m}-${d}`;
  }

  // Try "07 Jul 26" or "24-Jul-26" or "07 Jul 2026" or "26 Aug 26"
  const monthMap = { jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06", jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12" };
  const textMatch = dateStr.match(/^(\d{1,2})[- ]([a-zA-Z]{3})[- ](\d{2,4})$/);
  if (textMatch) {
    const d = textMatch[1].padStart(2, '0');
    const m = monthMap[textMatch[2].toLowerCase()] || "01";
    let y = textMatch[3];
    if (y.length === 2) y = "20" + y;
    return `${y}-${m}-${d}`;
  }

  return new Date().toISOString().split('T')[0];
}

function formatDisplayDate(dateStr) {
  if (!dateStr) return '';
  dateStr = String(dateStr).trim();
  
  // If Month + Year header e.g. "Aug 2026"
  if (/^[A-Za-z]{3,9}\s+\d{4}$/.test(dateStr)) return dateStr;

  const iso = parseToISODate(dateStr);
  if (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    const [y, m, d] = iso.split('-');
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const mName = months[parseInt(m, 10) - 1] || m;
    return `${d} ${mName} ${y.slice(2)}`;
  }
  return dateStr;
}

// =============================================================================
// MODALS & FORMS
// =============================================================================
function setupExpenseModal() {
  const modal = document.getElementById("expenseModal");
  const card = document.getElementById("expenseModalCard");
  const openBtns = [
    document.getElementById("openAddExpenseBtn"), 
    document.getElementById("expenseAddBtn2"),
    document.getElementById("mobileAddExpenseBtn")
  ];
  const closeBtn = document.getElementById("closeExpenseModalBtn");
  const cancelBtn = document.getElementById("cancelExpenseModalBtn");
  const form = document.getElementById("expenseForm");

  const autoDetectExpenseCycle = () => {
    const rawDate = document.getElementById("expenseDateInput")?.value;
    if (!rawDate) return;
    const cycleMonth = ExpenseCalculator.getCycleForDate(rawDate, appState.settings.statementDay || 24);
    if (cycleMonth) {
      StorageManager.addMonthIfNew(cycleMonth);
      appState.months = StorageManager.getMonths();
      populateMonthDropdown();
      const monthInput = document.getElementById("expenseMonthInput");
      if (monthInput) monthInput.value = cycleMonth;
    }
  };

  const open = () => {
    document.getElementById("expenseModalTitle").innerText = "Log Daily Expense";
    form.reset();
    document.getElementById("editExpenseId").value = "";
    const todayISO = new Date().toISOString().split('T')[0];
    document.getElementById("expenseDateInput").value = todayISO;
    
    // Auto-detect matching statement cycle for today (e.g. 24th/25th Sep -> October 2026)
    const cycleMonth = ExpenseCalculator.getCycleForDate(todayISO, appState.settings.statementDay || 24);
    if (cycleMonth) {
      StorageManager.addMonthIfNew(cycleMonth);
      appState.months = StorageManager.getMonths();
      populateMonthDropdown();
      document.getElementById("expenseMonthInput").value = cycleMonth;
    } else {
      document.getElementById("expenseMonthInput").value = appState.currentMonth;
    }

    if (document.getElementById("expenseRefundTypeInput")) {
      document.getElementById("expenseRefundTypeInput").value = "Card";
    }
    const fuelElInit = document.getElementById("expenseFuelInput");
    if (fuelElInit) delete fuelElInit.dataset.manualOverride;
    if (typeof window._updateExpenseFuelAutoUI === 'function') {
      window._updateExpenseFuelAutoUI(false);
    }
    modal.classList.remove("hidden");
    setTimeout(() => {
      modal.classList.remove("opacity-0");
      card.classList.remove("scale-95");
    }, 10);
  };

  const dateEl = document.getElementById("expenseDateInput");
  if (dateEl) {
    dateEl.addEventListener("change", autoDetectExpenseCycle);
  }

  const close = () => {
    modal.classList.add("opacity-0");
    card.classList.add("scale-95");
    setTimeout(() => modal.classList.add("hidden"), 200);
  };

  openBtns.forEach(btn => { if (btn) btn.addEventListener("click", open); });
  if (closeBtn) closeBtn.addEventListener("click", close);
  if (cancelBtn) cancelBtn.addEventListener("click", close);

  modal.addEventListener("click", (e) => {
    if (e.target === modal) close();
  });

  const slipEl = document.getElementById("expenseSlipInput");
  const stmtEl = document.getElementById("expenseStmtInput");
  const fuelEl = document.getElementById("expenseFuelInput");
  const catEl = document.getElementById("expenseCategoryInput");
  const descEl = document.getElementById("expenseDescInput");
  const fuelHintEl = document.getElementById("expenseFuelAutoHint");

  const updateFuelHint = (isFuel, autoWaiver, isManual) => {
    if (!fuelHintEl) return;
    if (!isFuel) {
      fuelHintEl.classList.add("hidden");
      fuelHintEl.innerHTML = "";
      return;
    }
    const cur = appState.settings.currencySymbol || "₹";
    if (autoWaiver > 0) {
      fuelHintEl.classList.remove("hidden");
      if (isManual) {
        fuelHintEl.innerHTML = `
          <span>⛽ Difference (Stmt − Card Spend): <b>${cur}${autoWaiver.toFixed(2)}</b> (manual value set)</span>
          <button type="button" id="resetExpenseFuelAutoBtn" class="px-2 py-0.5 rounded bg-amber-100 hover:bg-amber-200 text-amber-900 text-[10px] font-bold transition">Auto-fill ${cur}${autoWaiver.toFixed(2)}</button>
        `;
        const resetBtn = document.getElementById("resetExpenseFuelAutoBtn");
        if (resetBtn && fuelEl) {
          resetBtn.addEventListener("click", () => {
            delete fuelEl.dataset.manualOverride;
            fuelEl.value = autoWaiver.toFixed(2);
            updateFuelHint(true, autoWaiver, false);
          });
        }
      } else {
        fuelHintEl.innerHTML = `<span>⛽ Auto-calculated Fuel Waiver: <b>${cur}${autoWaiver.toFixed(2)}</b> (Statement − Card Spend) • Editable</span>`;
      }
    } else {
      fuelHintEl.classList.add("hidden");
      fuelHintEl.innerHTML = "";
    }
  };

  window._updateExpenseFuelAutoUI = (preserveManual = false) => {
    if (!slipEl || !stmtEl || !fuelEl) return;
    const slip = parseFloat(slipEl.value) || 0;
    const stmt = parseFloat(stmtEl.value) || 0;
    const cat = catEl ? catEl.value : '';
    const desc = descEl ? descEl.value : '';
    const isFuel = ExpenseCalculator.isFuelTransaction(cat, desc);
    const autoWaiver = ExpenseCalculator.calculateAutoFuelWaiver(slip, stmt, cat, desc);
    const isManual = fuelEl.dataset.manualOverride === "true";

    if (!preserveManual && !isManual) {
      fuelEl.value = autoWaiver > 0 ? autoWaiver.toFixed(2) : '';
    }
    updateFuelHint(isFuel, autoWaiver, fuelEl.dataset.manualOverride === "true");
  };

  [slipEl, stmtEl, descEl].forEach(el => {
    if (el) el.addEventListener("input", () => window._updateExpenseFuelAutoUI(false));
  });
  if (catEl) {
    catEl.addEventListener("change", () => window._updateExpenseFuelAutoUI(false));
  }
  if (fuelEl) {
    fuelEl.addEventListener("input", () => {
      if (fuelEl.value.trim() === "") {
        delete fuelEl.dataset.manualOverride;
      } else {
        fuelEl.dataset.manualOverride = "true";
      }
      window._updateExpenseFuelAutoUI(true);
    });
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const id = document.getElementById("editExpenseId").value;
    const month = document.getElementById("expenseMonthInput").value;
    const rawDate = document.getElementById("expenseDateInput").value;
    const date = formatDisplayDate(rawDate);
    const description = document.getElementById("expenseDescInput").value;
    const slipAmount = parseFloat(document.getElementById("expenseSlipInput").value) || 0;
    const statementAmount = parseFloat(document.getElementById("expenseStmtInput").value) || 0;
    const fuelValRaw = document.getElementById("expenseFuelInput").value.trim();
    let fuelWaiver = fuelValRaw !== '' ? (parseFloat(fuelValRaw) || 0) : null;
    const refundAmount = parseFloat(document.getElementById("expenseRefundInput").value) || 0;
    const refundType = document.getElementById("expenseRefundTypeInput") ? document.getElementById("expenseRefundTypeInput").value : "Card";
    const usedBy = document.getElementById("expenseUsedByInput").value;
    const paymentType = document.getElementById("expenseTypeInput").value;
    const category = document.getElementById("expenseCategoryInput").value;
    const remarks = document.getElementById("expenseRemarksInput").value;

    const isFuel = ExpenseCalculator.isFuelTransaction(category, description);
    // If left blank (null) on a fuel transaction where statement exceeds slip, auto calculate waiver
    if (fuelWaiver === null) {
      fuelWaiver = ExpenseCalculator.calculateAutoFuelWaiver(slipAmount, statementAmount, category, description);
    }

    const payload = {
      id: id || `exp_${Date.now()}`,
      month,
      date,
      description,
      slipAmount,
      statementAmount,
      fuelWaiver,
      refundAmount,
      refundType,
      usedBy,
      paymentType,
      category: isFuel ? 'Fuel' : category,
      remarks
    };

    if (id) {
      const idx = appState.expenses.findIndex(x => x.id === id);
      if (idx !== -1) appState.expenses[idx] = payload;
    } else {
      appState.expenses.push(payload);
    }

    StorageManager.saveExpenseAsync(payload);
    StorageManager.addMonthIfNew(month);
    appState.months = StorageManager.getMonths();
    renderApp();
    close();
  });
}

function editExpense(id) {
  const item = appState.expenses.find(x => x.id === id);
  if (!item) return;

  document.getElementById("expenseModalTitle").innerText = "Edit / Update Statement Details";
  document.getElementById("editExpenseId").value = item.id;
  document.getElementById("expenseMonthInput").value = item.month;
  document.getElementById("expenseDateInput").value = parseToISODate(item.date);
  document.getElementById("expenseDescInput").value = item.description;
  document.getElementById("expenseSlipInput").value = (parseFloat(item.slipAmount) || 0) > 0 ? item.slipAmount : '';
  document.getElementById("expenseStmtInput").value = (parseFloat(item.statementAmount) || 0) > 0 ? item.statementAmount : '';

  const fuelEl = document.getElementById("expenseFuelInput");
  const autoWaiver = ExpenseCalculator.calculateAutoFuelWaiver(item.slipAmount, item.statementAmount, item.category, item.description);
  const storedFuel = parseFloat(item.fuelWaiver) || 0;
  if (fuelEl) {
    delete fuelEl.dataset.manualOverride;
    if (storedFuel > 0) {
      fuelEl.value = storedFuel;
      if (autoWaiver > 0 && Math.abs(storedFuel - autoWaiver) >= 0.02) {
        fuelEl.dataset.manualOverride = "true";
      }
    } else if (autoWaiver > 0) {
      fuelEl.value = autoWaiver.toFixed(2);
    } else {
      fuelEl.value = '';
    }
  }

  document.getElementById("expenseRefundInput").value = (parseFloat(item.refundAmount) || 0) > 0 ? item.refundAmount : '';
  if (document.getElementById("expenseRefundTypeInput")) {
    document.getElementById("expenseRefundTypeInput").value = item.refundType || 'Card';
  }
  document.getElementById("expenseUsedByInput").value = item.usedBy || 'Both';
  document.getElementById("expenseTypeInput").value = item.paymentType || 'Card';
  document.getElementById("expenseCategoryInput").value = item.category || 'General';
  document.getElementById("expenseRemarksInput").value = item.remarks || '';

  if (typeof window._updateExpenseFuelAutoUI === 'function') {
    window._updateExpenseFuelAutoUI(true);
  }

  const modal = document.getElementById("expenseModal");
  const card = document.getElementById("expenseModalCard");
  modal.classList.remove("hidden");
  setTimeout(() => {
    modal.classList.remove("opacity-0");
    card.classList.remove("scale-95");
  }, 10);
}

function deleteExpense(id) {
  if (confirm("Are you sure you want to delete this expense?")) {
    appState.expenses = appState.expenses.filter(x => x.id !== id);
    StorageManager.deleteExpenseAsync(id);
    renderApp();
  }
}

// =============================================================================
// UPI MODAL SETUP & ACTIONS
// =============================================================================
function setupUpiModal() {
  const modal = document.getElementById("upiModal");
  const card = document.getElementById("upiModalCard");
  const openBtns = [
    document.getElementById("openAddUpiBtn"),
    document.getElementById("openAddUpiBtn2"),
    document.getElementById("mobileAddUpiBtn")
  ];
  const closeBtn = document.getElementById("closeUpiModalBtn");
  const cancelBtn = document.getElementById("cancelUpiModalBtn");
  const form = document.getElementById("upiForm");
  const monthInput = document.getElementById("upiMonthInput");
  const dateInput = document.getElementById("upiDateInput");

  const updateNotice = () => {
    const month = monthInput?.value || appState.currentMonth;
    const rawDate = dateInput?.value;
    const noticeEl = document.getElementById("upiDueDateHelperNotice");
    const textEl = document.getElementById("upiDueDateHelperText");
    if (!noticeEl || !textEl) return;

    const dummyItem = { month, date: rawDate };
    const info = ExpenseCalculator.getUpiSettlementInfo(dummyItem, appState.settings);

    if (info.isRolledOver) {
      noticeEl.className = "p-2.5 rounded-xl bg-amber-950/40 border border-amber-500/30 text-[11px] text-amber-300 flex items-center gap-2";
      textEl.innerHTML = `<span class="font-bold">Rollover:</span> Date is after Card Due Date (${info.formattedDueDate}) ➔ Will settle in <b class="text-amber-200 underline">${info.settlementMonth}</b>.`;
    } else {
      noticeEl.className = "p-2.5 rounded-xl bg-emerald-950/40 border border-emerald-500/30 text-[11px] text-emerald-300 flex items-center gap-2";
      textEl.innerHTML = `<span class="font-bold">Settlement:</span> Date is on/before Card Due Date (${info.formattedDueDate}) ➔ Will settle in <b class="text-emerald-200 underline">${info.settlementMonth}</b>.`;
    }
  };

  if (monthInput) monthInput.addEventListener("change", updateNotice);
  if (dateInput) {
    dateInput.addEventListener("input", updateNotice);
    dateInput.addEventListener("change", updateNotice);
  }

  const autoDetectUpiCycle = () => {
    const rawDate = document.getElementById("upiDateInput")?.value;
    if (!rawDate) return;
    const cycleMonth = ExpenseCalculator.getCycleForDate(rawDate, appState.settings.statementDay || 24);
    if (cycleMonth) {
      StorageManager.addMonthIfNew(cycleMonth);
      appState.months = StorageManager.getMonths();
      populateMonthDropdown();
      const monthInput = document.getElementById("upiMonthInput");
      if (monthInput) monthInput.value = cycleMonth;
    }
  };

  const open = () => {
    form.reset();
    document.getElementById("editUpiId").value = "";
    const todayISO = new Date().toISOString().split('T')[0];
    document.getElementById("upiDateInput").value = todayISO;
    
    // Auto-detect matching statement cycle for today
    const cycleMonth = ExpenseCalculator.getCycleForDate(todayISO, appState.settings.statementDay || 24);
    if (cycleMonth) {
      StorageManager.addMonthIfNew(cycleMonth);
      appState.months = StorageManager.getMonths();
      populateMonthDropdown();
      document.getElementById("upiMonthInput").value = cycleMonth;
    } else {
      document.getElementById("upiMonthInput").value = appState.currentMonth;
    }
    
    // Set default usedBy and paidBy
    const usedBySelect = document.getElementById("upiUsedByInput");
    const paidBySelect = document.getElementById("upiPaidByInput");
    if (usedBySelect) usedBySelect.value = "Both";
    if (paidBySelect) paidBySelect.value = appState.settings.person2 || "Rashu";

    updateNotice();
    modal.classList.remove("hidden");
    setTimeout(() => {
      modal.classList.remove("opacity-0");
      card.classList.remove("scale-95");
      const descInput = document.getElementById("upiDescInput");
      if (descInput) descInput.focus();
    }, 10);
  };

  if (dateInput) {
    dateInput.addEventListener("change", () => {
      autoDetectUpiCycle();
      updateNotice();
    });
  }

  const close = () => {
    modal.classList.add("opacity-0");
    card.classList.add("scale-95");
    setTimeout(() => modal.classList.add("hidden"), 200);
  };

  openBtns.forEach(btn => {
    if (btn) btn.addEventListener("click", open);
  });
  if (closeBtn) closeBtn.addEventListener("click", close);
  if (cancelBtn) cancelBtn.addEventListener("click", close);

  modal.addEventListener("click", (e) => {
    if (e.target === modal) close();
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = document.getElementById("editUpiId").value;
    const month = document.getElementById("upiMonthInput").value;
    const rawDate = document.getElementById("upiDateInput").value;
    const date = formatDisplayDate(rawDate);
    const description = document.getElementById("upiDescInput").value.trim();
    const amount = parseFloat(document.getElementById("upiAmountInput").value) || 0;
    const usedBy = document.getElementById("upiUsedByInput").value;
    const paidBy = document.getElementById("upiPaidByInput").value;
    const category = document.getElementById("upiCategoryInput")?.value || "General";
    const remarks = document.getElementById("upiRemarksInput")?.value.trim() || "";

    const payload = {
      id: id || `upi_${Date.now()}`,
      month,
      date,
      description,
      amount,
      usedBy,
      paidBy,
      category,
      remarks
    };

    if (id) {
      const idx = appState.upiExpenses.findIndex(x => x.id === id);
      if (idx !== -1) {
        appState.upiExpenses[idx] = payload;
      } else {
        appState.upiExpenses.push(payload);
      }
    } else {
      appState.upiExpenses.push(payload);
    }

    StorageManager.saveUpiExpenseAsync(payload);
    StorageManager.addMonthIfNew(month);
    appState.months = StorageManager.getMonths();
    renderApp();
    close();
  });
}

function editUpiExpense(id) {
  const item = appState.upiExpenses.find(x => x.id === id);
  if (!item) return;

  document.getElementById("editUpiId").value = item.id;
  document.getElementById("upiMonthInput").value = item.month || appState.currentMonth;
  document.getElementById("upiDateInput").value = parseToISODate(item.date);
  document.getElementById("upiDescInput").value = item.description || "";
  document.getElementById("upiAmountInput").value = (parseFloat(item.amount) || 0) > 0 ? item.amount : "";
  document.getElementById("upiUsedByInput").value = item.usedBy || "Both";
  document.getElementById("upiPaidByInput").value = item.paidBy || "Rashu";
  
  const catInput = document.getElementById("upiCategoryInput");
  if (catInput) catInput.value = item.category || "General";
  
  const remInput = document.getElementById("upiRemarksInput");
  if (remInput) remInput.value = item.remarks || "";

  // Trigger notice update
  const noticeEl = document.getElementById("upiDueDateHelperNotice");
  const textEl = document.getElementById("upiDueDateHelperText");
  if (noticeEl && textEl) {
    const info = ExpenseCalculator.getUpiSettlementInfo(item, appState.settings);
    if (info.isRolledOver) {
      noticeEl.className = "p-2.5 rounded-xl bg-amber-950/40 border border-amber-500/30 text-[11px] text-amber-300 flex items-center gap-2";
      textEl.innerHTML = `<span class="font-bold">Rollover:</span> Date is after Card Due Date (${info.formattedDueDate}) ➔ Will settle in <b class="text-amber-200 underline">${info.settlementMonth}</b>.`;
    } else {
      noticeEl.className = "p-2.5 rounded-xl bg-emerald-950/40 border border-emerald-500/30 text-[11px] text-emerald-300 flex items-center gap-2";
      textEl.innerHTML = `<span class="font-bold">Settlement:</span> Date is on/before Card Due Date (${info.formattedDueDate}) ➔ Will settle in <b class="text-emerald-200 underline">${info.settlementMonth}</b>.`;
    }
  }

  const modal = document.getElementById("upiModal");
  const card = document.getElementById("upiModalCard");
  modal.classList.remove("hidden");
  setTimeout(() => {
    modal.classList.remove("opacity-0");
    card.classList.remove("scale-95");
  }, 10);
}

function deleteUpiExpense(id) {
  if (confirm("Are you sure you want to delete this UPI expense?")) {
    appState.upiExpenses = appState.upiExpenses.filter(x => x.id !== id);
    StorageManager.deleteUpiExpenseAsync(id);
    renderApp();
  }
}

// Quick 24th Statement Reconciler Modal
function setupQuickStatementModal() {
  const modal = document.getElementById("quickStatementModal");
  const card = document.getElementById("quickStatementModalCard");
  const openBtns = [document.getElementById("openQuickStatementModalBtn"), document.getElementById("openQuickStatementModalBtn2")];
  const closeBtn = document.getElementById("closeQuickStatementModalBtn");
  const saveBtn = document.getElementById("saveQuickStatementBtn");
  const autoFillBtn = document.getElementById("quickModalFillSlipBtn");
  const tbody = document.getElementById("quickStatementTableBody");

  const open = () => {
    renderQuickStatementTable();
    modal.classList.remove("hidden");
    setTimeout(() => {
      modal.classList.remove("opacity-0");
      card.classList.remove("scale-95");
    }, 10);
  };

  const close = () => {
    modal.classList.add("opacity-0");
    card.classList.add("scale-95");
    setTimeout(() => modal.classList.add("hidden"), 200);
  };

  openBtns.forEach(btn => { if (btn) btn.addEventListener("click", open); });
  if (closeBtn) closeBtn.addEventListener("click", close);

  modal.addEventListener("click", (e) => {
    if (e.target === modal) close();
  });

  if (autoFillBtn) {
    autoFillBtn.addEventListener("click", () => {
      const rows = tbody.querySelectorAll("tr[data-exp-id]");
      let count = 0;
      rows.forEach(r => {
        const id = r.getAttribute("data-exp-id");
        const tx = appState.expenses.find(x => x.id === id);
        const stmtInput = r.querySelector(".quick-stmt-input");
        if (tx && stmtInput) {
          const curVal = parseFloat(stmtInput.value) || 0;
          if (curVal === 0 && (tx.slipAmount || 0) > 0) {
            stmtInput.value = tx.slipAmount.toFixed(2);
            stmtInput.dispatchEvent(new Event("input", { bubbles: true }));
            count++;
          }
        }
      });
      showToast(`Auto-filled ${count} pending items in modal.`);
    });
  }

  // Live auto-calculate fuel waiver & effective amount inside Quick Statement Reconciler Modal
  if (tbody) {
    const handleQuickRowChange = (e) => {
      const target = e.target;
      const row = target.closest("tr[data-exp-id]");
      if (!row) return;
      const id = row.getAttribute("data-exp-id");
      const item = appState.expenses.find(x => x.id === id);
      if (!item) return;

      const cur = appState.settings.currencySymbol || "₹";
      const stmtInput = row.querySelector(".quick-stmt-input");
      const fuelInput = row.querySelector(".quick-fuel-input");
      const refInput = row.querySelector(".quick-ref-input");
      const effCell = row.querySelector(".quick-effective-cell");

      const stmtVal = parseFloat(stmtInput?.value) || 0;

      if (target.classList.contains("quick-fuel-input") && fuelInput) {
        if (fuelInput.value.trim() === "") {
          delete fuelInput.dataset.manualOverride;
        } else {
          fuelInput.dataset.manualOverride = "true";
        }
      } else if (target.classList.contains("quick-stmt-input") && fuelInput && fuelInput.dataset.manualOverride !== "true") {
        const autoFuel = ExpenseCalculator.calculateAutoFuelWaiver(item.slipAmount, stmtVal, item.category, item.description);
        fuelInput.value = autoFuel > 0 ? autoFuel.toFixed(2) : '';
      }

      const fuelVal = parseFloat(fuelInput?.value) || 0;
      const refVal = parseFloat(refInput?.value) || 0;
      const eff = ExpenseCalculator.calculateEffectiveAmount({
        ...item,
        statementAmount: stmtVal,
        fuelWaiver: fuelVal,
        refundAmount: refVal
      });
      if (effCell) effCell.innerText = `${cur}${eff.toFixed(2)}`;
    };
    tbody.addEventListener("input", handleQuickRowChange);
    tbody.addEventListener("change", handleQuickRowChange);
  }

  function renderQuickStatementTable() {
    const monthExpenses = appState.expenses.filter(e => e.month === appState.currentMonth && (e.paymentType || "Card").toLowerCase() !== "non-card");
    const cur = appState.settings.currencySymbol || "₹";

    if (monthExpenses.length === 0) {
      tbody.innerHTML = `<tr><td colspan="8" class="p-8 text-center text-slate-500 font-medium">No card transactions for this statement cycle.</td></tr>`;
      return;
    }

    const sorted = [...monthExpenses].sort((a, b) => {
      return ExpenseCalculator.parseToISODate(a.date).localeCompare(ExpenseCalculator.parseToISODate(b.date));
    });

    tbody.innerHTML = sorted.map(item => {
      const eff = ExpenseCalculator.calculateEffectiveAmount(item);
      const used = item.usedBy || 'Both';
      const p1 = appState.settings.person1 || "Kitkat";
      const p2 = appState.settings.person2 || "Rashu";
      const slipNum = parseFloat(item.slipAmount) || 0;
      const stmtNum = parseFloat(item.statementAmount) || 0;
      const autoFuel = ExpenseCalculator.calculateAutoFuelWaiver(slipNum, stmtNum, item.category, item.description);
      const storedFuel = parseFloat(item.fuelWaiver) || 0;
      const initialFuel = storedFuel > 0 ? storedFuel : autoFuel;
      const isManualFuel = storedFuel > 0 && autoFuel > 0 && Math.abs(storedFuel - autoFuel) >= 0.02;

      const stmtVal = stmtNum > 0 ? item.statementAmount : '';
      const fuelVal = initialFuel > 0 ? (storedFuel > 0 ? storedFuel : autoFuel.toFixed(2)) : '';
      const refVal = (item.refundAmount && parseFloat(item.refundAmount) > 0) ? item.refundAmount : '';
      const slipPlaceholder = slipNum > 0 ? slipNum.toFixed(2) : '0.00';

      return `
        <tr data-exp-id="${item.id}" class="hover:bg-slate-50/80 transition border-b border-slate-100">
          <td class="px-3 py-2 text-slate-500 whitespace-nowrap">${formatDisplayDate(item.date)}</td>
          <td class="px-3 py-2 text-slate-900 font-semibold">
            ${item.description}
            ${ExpenseCalculator.isFuelTransaction(item) ? `<span class="ml-1 inline-block px-1.5 py-0.2 rounded text-[9px] font-bold bg-amber-50 text-amber-700 border border-amber-200">⛽ Fuel</span>` : ''}
          </td>
          <td class="px-3 py-2 text-center">
            <select class="quick-usedby-select px-2 py-1 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 font-medium focus:outline-none focus:border-sky-500">
              <option value="${p1}" ${used === p1 ? 'selected' : ''}>${p1}</option>
              <option value="${p2}" ${used === p2 ? 'selected' : ''}>${p2}</option>
              <option value="Both" ${used === 'Both' ? 'selected' : ''}>Both</option>
            </select>
          </td>
          <td class="px-3 py-2 text-right font-mono text-slate-700 font-medium">${cur}${slipNum.toFixed(2)}</td>
          <td class="px-3 py-2 text-center">
            <input type="text" inputmode="decimal" value="${stmtVal}" placeholder="${slipPlaceholder}" class="quick-stmt-input w-24 px-2 py-1 bg-white border border-slate-300 rounded-lg text-right text-xs font-mono font-semibold text-slate-900 focus:outline-none focus:border-sky-500" autocomplete="off" />
          </td>
          <td class="px-3 py-2 text-center">
            <input type="text" inputmode="decimal" ${isManualFuel ? 'data-manual-override="true"' : ''} value="${fuelVal}" placeholder="0.00" class="quick-fuel-input w-20 px-2 py-1 bg-white border border-slate-300 rounded-lg text-right text-xs font-mono font-semibold text-amber-600 focus:outline-none focus:border-sky-500" autocomplete="off" />
          </td>
          <td class="px-3 py-2 text-center">
            <input type="text" inputmode="decimal" value="${refVal}" placeholder="0.00" class="quick-ref-input w-20 px-2 py-1 bg-white border border-slate-300 rounded-lg text-right text-xs font-mono font-semibold text-teal-600 focus:outline-none focus:border-sky-500" autocomplete="off" />
          </td>
          <td class="px-3 py-2 text-right font-mono font-bold text-sky-700 quick-effective-cell">${cur}${eff.toFixed(2)}</td>
        </tr>
      `;
    }).join("");
  }

  if (saveBtn) {
    saveBtn.addEventListener("click", () => {
      const rows = tbody.querySelectorAll("tr[data-exp-id]");
      let updatedCount = 0;
      rows.forEach(r => {
        const id = r.getAttribute("data-exp-id");
        const tx = appState.expenses.find(x => x.id === id);
        if (!tx) return;

        const usedByVal = r.querySelector(".quick-usedby-select")?.value || "Both";
        const stmtVal = parseFloat(r.querySelector(".quick-stmt-input")?.value) || 0;
        const fuelRaw = r.querySelector(".quick-fuel-input")?.value?.trim() || '';
        let fuelVal = fuelRaw !== '' ? (parseFloat(fuelRaw) || 0) : 0;
        if (fuelRaw === '') {
          fuelVal = ExpenseCalculator.calculateAutoFuelWaiver(tx.slipAmount, stmtVal, tx.category, tx.description);
        }
        const refVal = parseFloat(r.querySelector(".quick-ref-input")?.value) || 0;

        if (tx.usedBy !== usedByVal || tx.statementAmount !== stmtVal || tx.fuelWaiver !== fuelVal || tx.refundAmount !== refVal) {
          tx.usedBy = usedByVal;
          tx.statementAmount = stmtVal;
          tx.fuelWaiver = fuelVal;
          tx.refundAmount = refVal;
          updatedCount++;
        }
      });

      // Save to storage and push full sync to MongoDB Cloud
      StorageManager.saveExpenses(appState.expenses);
      if (typeof StorageManager.pushFullSyncToServer === 'function') {
        StorageManager.pushFullSyncToServer();
      }

      renderApp();
      close();
      showToast(`✅ Saved ${updatedCount} reconciliations to database!`);
    });
  }
}

// Payment & Advance Modal Setup
let updatePaymentModalBalancePreview = null;

function setupPaymentModal() {
  const modal = document.getElementById("paymentModal");
  const card = document.getElementById("paymentModalCard");
  const closeBtn = document.getElementById("closePaymentModalBtn");
  const cancelBtn = document.getElementById("cancelPaymentModalBtn");
  const form = document.getElementById("paymentForm");
  const purposeSelect = document.getElementById("payPurposeInput");
  const amountInput = document.getElementById("payAmountInput");
  const monthInput = document.getElementById("payMonthInput");
  const directionInput = document.getElementById("payDirectionInput");
  const personInput = document.getElementById("payPersonInput");
  const fillRemainingBtn = document.getElementById("fillRemainingPaymentBtn");

  const syncPersonWithDirection = () => {
    const dir = directionInput?.value || "p1_to_p2";
    const p1 = appState.settings.person1 || "Kitkat";
    const p2 = appState.settings.person2 || "Rashu";
    if (personInput) {
      personInput.value = dir === "p1_to_p2" ? p1 : p2;
    }
    const amtLabel = document.getElementById("payAmountLabel");
    if (amtLabel) {
      amtLabel.innerText = dir === "p2_to_p1" ? "Amount Returned (₹) *" : "Amount Received (₹) *";
    }
  };

  const updateBalancePreview = () => {
    syncPersonWithDirection();
    const selectedMonth = monthInput?.value || appState.currentMonth;
    const selectedDir = directionInput?.value || "p1_to_p2";
    const editId = document.getElementById("editPaymentId")?.value || "";
    const cur = appState.settings.currencySymbol || "₹";
    const p1 = appState.settings.person1 || "Kitkat";
    const p2 = appState.settings.person2 || "Rashu";

    // Exclude the payment currently being edited so preview reflects pre-edit state
    const paymentsForCalc = editId
      ? appState.payments.filter(p => p.id !== editId)
      : appState.payments;

    const s = ExpenseCalculator.calculateSettlementWithCarryover(
      appState.expenses,
      appState.upiExpenses,
      paymentsForCalc,
      selectedMonth,
      appState.settings,
      appState.months
    );

    const headerEl = document.getElementById("payModalStatusHeader");
    const payableEl = document.getElementById("payModalTotalPayable");
    const paidLabelEl = document.getElementById("payModalPaidLabel");
    const paidEl = document.getElementById("payModalPaidSoFar");
    const remLabelEl = document.getElementById("payModalRemainingLabel");
    const remEl = document.getElementById("payModalRemaining");
    const retBreakEl = document.getElementById("payModalReturnBreakdown");
    const hintEl = document.getElementById("payModalCarryoverHint");
    const boxEl = document.getElementById("paymentModalBalanceBox");

    if (selectedDir === "p2_self") {
      if (boxEl) boxEl.className = "p-3 rounded-xl bg-purple-50/70 border border-purple-200/90 text-[11px] space-y-1.5";
      if (headerEl) headerEl.innerText = `${p2} Self Share • ${selectedMonth}`;
      if (payableEl) payableEl.innerText = `${cur}${formatINR(s.person2TotalPayable)}`;
      if (paidLabelEl) paidLabelEl.innerText = "Self Logged";
      if (paidEl) paidEl.innerText = `${cur}${formatINR(s.person2Paid)}`;
      if (remLabelEl) remLabelEl.innerText = "Self Net";
      if (remEl) remEl.innerText = `${cur}${formatINR(s.person2RemainingDue)}`;
      if (retBreakEl) retBreakEl.classList.add("hidden");
      if (hintEl) hintEl.classList.add("hidden");
      if (fillRemainingBtn) {
        if (s.person2RemainingDue > 0) {
          fillRemainingBtn.classList.remove("hidden");
          fillRemainingBtn.setAttribute("data-remaining", s.person2RemainingDue.toFixed(2));
          fillRemainingBtn.innerText = `Fill (${cur}${formatINR(s.person2RemainingDue)})`;
        } else {
          fillRemainingBtn.classList.add("hidden");
        }
      }
      return;
    }

    const remaining = s.person1RemainingDue;
    if (boxEl) {
      boxEl.className = selectedDir === "p2_to_p1"
        ? "p-3 rounded-xl bg-pink-50/70 border border-pink-200/90 text-[11px] space-y-1.5"
        : "p-3 rounded-xl bg-sky-50/70 border border-sky-200/90 text-[11px] space-y-1.5";
    }
    if (headerEl) headerEl.innerText = `${p1} ↔ ${p2} • ${selectedMonth}`;
    if (payableEl) payableEl.innerText = `${cur}${formatINR(s.person1TotalPayable)}`;
    if (paidLabelEl) paidLabelEl.innerText = "Net Settled";
    if (paidEl) paidEl.innerText = `${s.person1Paid < 0 ? '-' : ''}${cur}${formatINR(Math.abs(s.person1Paid))}`;

    if (remLabelEl && remEl) {
      if (remaining > 0) {
        remLabelEl.innerText = `${p1} → ${p2} Baki`;
        remEl.className = "font-mono font-bold text-sky-800";
        remEl.innerText = `${cur}${formatINR(remaining)}`;
      } else if (remaining < 0) {
        remLabelEl.innerText = `${p2} → ${p1} Return Baki`;
        remEl.className = "font-mono font-bold text-pink-700";
        remEl.innerText = `${cur}${formatINR(Math.abs(remaining))}`;
      } else {
        remLabelEl.innerText = "Hisab Status";
        remEl.className = "font-mono font-bold text-emerald-700";
        remEl.innerText = `${cur}0.00 ✓`;
      }
    }

    if (retBreakEl) {
      if (s.person1Given > 0 || s.person2ReturnedToP1 > 0) {
        retBreakEl.classList.remove("hidden");
        retBreakEl.innerText = `${p1}→${p2} Given: ${cur}${formatINR(s.person1Given)} | ${p2}→${p1} Returned: ${cur}${formatINR(s.person2ReturnedToP1)}`;
      } else {
        retBreakEl.classList.add("hidden");
      }
    }

    if (hintEl) {
      if (s.person1Carryover > 0) {
        hintEl.classList.remove("hidden");
        hintEl.innerText = `Includes +${cur}${formatINR(s.person1Carryover)} unpaid from ${s.person1CarryoverSourceMonth || 'previous month'}.`;
      } else if (s.person1Carryover < 0) {
        hintEl.classList.remove("hidden");
        hintEl.innerText = `Includes -${cur}${formatINR(Math.abs(s.person1Carryover))} (${p2} owes ${p1}) from ${s.person1CarryoverSourceMonth || 'previous month'}.`;
      } else {
        hintEl.classList.add("hidden");
      }
    }

    if (fillRemainingBtn) {
      if (selectedDir === "p1_to_p2" && remaining > 0) {
        fillRemainingBtn.classList.remove("hidden");
        fillRemainingBtn.className = "px-2 py-0.5 rounded-md bg-sky-600 hover:bg-sky-500 text-white text-[10px] font-bold transition shadow-2xs";
        fillRemainingBtn.setAttribute("data-remaining", remaining.toFixed(2));
        fillRemainingBtn.innerText = `Fill Remaining (${cur}${formatINR(remaining)})`;
      } else if (selectedDir === "p2_to_p1" && remaining < 0) {
        const retAmt = Math.abs(remaining);
        fillRemainingBtn.classList.remove("hidden");
        fillRemainingBtn.className = "px-2 py-0.5 rounded-md bg-pink-600 hover:bg-pink-500 text-white text-[10px] font-bold transition shadow-2xs";
        fillRemainingBtn.setAttribute("data-remaining", retAmt.toFixed(2));
        fillRemainingBtn.innerText = `Fill Return (${cur}${formatINR(retAmt)})`;
      } else {
        fillRemainingBtn.classList.add("hidden");
      }
    }
  };

  updatePaymentModalBalancePreview = updateBalancePreview;

  if (monthInput) monthInput.addEventListener("change", updateBalancePreview);
  if (directionInput) {
    directionInput.addEventListener("change", () => {
      if (purposeSelect) {
        if (directionInput.value === "p2_to_p1") purposeSelect.value = "Salary Return / Excess Refund";
        else if (directionInput.value === "p2_self") purposeSelect.value = "Monthly Share Settlement";
        else if (purposeSelect.value === "Salary Return / Excess Refund") purposeSelect.value = "Part Payment / Transfer";
      }
      updateBalancePreview();
    });
  }
  if (fillRemainingBtn && amountInput) {
    fillRemainingBtn.addEventListener("click", () => {
      const rem = fillRemainingBtn.getAttribute("data-remaining");
      if (rem) amountInput.value = rem;
    });
  }

  const open = (mode = "p1_to_p2") => {
    form.reset();
    const editIdEl = document.getElementById("editPaymentId");
    if (editIdEl) editIdEl.value = "";

    const p1 = appState.settings.person1 || "Kitkat";
    const p2 = appState.settings.person2 || "Rashu";
    const targetDir = mode === "p2_to_p1" ? "p2_to_p1" : "p1_to_p2";

    const titleEl = document.getElementById("paymentModalTitle");
    if (titleEl) {
      titleEl.innerHTML = targetDir === "p2_to_p1"
        ? `<i data-lucide="undo-2" class="w-5 h-5 text-pink-600"></i> Return Money (${p2} → ${p1})`
        : `<i data-lucide="hand-coins" class="w-5 h-5 text-sky-600"></i> Record Payment (${p1} → ${p2})`;
    }

    const todayISO = new Date().toISOString().split('T')[0];
    document.getElementById("payDateInput").value = todayISO;

    const fallbackCycle = ExpenseCalculator.getCycleForDate(todayISO, appState.settings.statementDay || 24);
    const targetMonth = (appState.currentMonth && appState.currentMonth !== "ALL")
      ? appState.currentMonth
      : (fallbackCycle || appState.months[0]);

    if (targetMonth) {
      StorageManager.addMonthIfNew(targetMonth);
      appState.months = StorageManager.getMonths();
      populateMonthDropdown();
      if (monthInput) monthInput.value = targetMonth;
    }

    if (directionInput) directionInput.value = targetDir;
    if (purposeSelect) {
      purposeSelect.value = targetDir === "p2_to_p1"
        ? "Salary Return / Excess Refund"
        : "Part Payment / Transfer";
    }

    updateBalancePreview();
    initLucide();

    modal.classList.remove("hidden");
    setTimeout(() => {
      modal.classList.remove("opacity-0");
      card.classList.remove("scale-95");
      if (amountInput) amountInput.focus();
    }, 10);
  };

  const close = () => {
    modal.classList.add("opacity-0");
    card.classList.add("scale-95");
    setTimeout(() => modal.classList.add("hidden"), 200);
  };

  modal.addEventListener("click", (e) => {
    if (e.target === modal) close();
  });

  const quickAdvBtn = document.getElementById("quickRecordAdvanceBtn");
  const quickRetBtn = document.getElementById("quickRecordReturnBtn");
  const viewAllPayBtn = document.getElementById("viewAllPaymentsBtn");
  const payBtn2 = document.getElementById("openRecordPaymentModalBtn");
  const payReturnBtn = document.getElementById("openRecordReturnModalBtn");
  const mobilePayBtn = document.getElementById("mobileAddPaymentBtn");

  if (quickAdvBtn) quickAdvBtn.addEventListener("click", () => open("p1_to_p2"));
  if (quickRetBtn) quickRetBtn.addEventListener("click", () => open("p2_to_p1"));
  if (viewAllPayBtn) viewAllPayBtn.addEventListener("click", () => switchTab("payments"));
  if (payBtn2) payBtn2.addEventListener("click", () => open("p1_to_p2"));
  if (payReturnBtn) payReturnBtn.addEventListener("click", () => open("p2_to_p1"));
  if (mobilePayBtn) mobilePayBtn.addEventListener("click", () => open("p1_to_p2"));

  if (closeBtn) closeBtn.addEventListener("click", close);
  if (cancelBtn) cancelBtn.addEventListener("click", close);

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const editId = document.getElementById("editPaymentId")?.value || "";
    const month = document.getElementById("payMonthInput").value;
    const rawDate = document.getElementById("payDateInput").value;
    const date = formatDisplayDate(rawDate);
    const direction = directionInput ? directionInput.value : "p1_to_p2";
    const p1 = appState.settings.person1 || "Kitkat";
    const p2 = appState.settings.person2 || "Rashu";
    const person = direction === "p1_to_p2" ? p1 : p2;
    const amount = parseFloat(document.getElementById("payAmountInput").value) || 0;
    const purpose = document.getElementById("payPurposeInput").value;
    const paymentMethod = document.getElementById("payMethodInput").value;
    const notes = document.getElementById("payNotesInput").value;

    const payload = {
      id: editId || `pay_${Date.now()}`,
      month,
      date,
      direction,
      person,
      amount,
      purpose,
      paymentMethod,
      notes
    };

    if (editId) {
      const idx = appState.payments.findIndex(p => p.id === editId);
      if (idx !== -1) appState.payments[idx] = payload;
      else appState.payments.push(payload);
    } else {
      appState.payments.push(payload);
    }

    StorageManager.savePaymentAsync(payload);
    StorageManager.addMonthIfNew(month);
    appState.months = StorageManager.getMonths();
    renderApp();
    close();
    const cur = appState.settings.currencySymbol || '₹';
    const toastMsg = direction === "p2_to_p1"
      ? `↩ ${editId ? 'Updated' : 'Recorded'} return ${cur}${formatINR(amount)} (${p2} → ${p1}) for ${month}`
      : `✅ ${editId ? 'Updated' : 'Recorded'} ${cur}${formatINR(amount)} (${p1} → ${p2}) for ${month}`;
    showToast(toastMsg);
  });
}

function editPayment(id) {
  const item = appState.payments.find(p => p.id === id);
  if (!item) return;

  const p1 = appState.settings.person1 || "Kitkat";
  const p2 = appState.settings.person2 || "Rashu";
  const dir = ExpenseCalculator.getPaymentDirection(item, p1, p2);

  const modal = document.getElementById("paymentModal");
  const card = document.getElementById("paymentModalCard");
  const editIdEl = document.getElementById("editPaymentId");
  const titleEl = document.getElementById("paymentModalTitle");

  if (editIdEl) editIdEl.value = item.id;
  if (titleEl) {
    titleEl.innerHTML = `<i data-lucide="edit-2" class="w-5 h-5 text-sky-600"></i> Edit Transfer Entry`;
  }
  document.getElementById("payMonthInput").value = item.month || appState.currentMonth;
  document.getElementById("payDateInput").value = parseToISODate(item.date);
  if (document.getElementById("payDirectionInput")) {
    document.getElementById("payDirectionInput").value = dir;
  }
  document.getElementById("payPersonInput").value = item.person || p1;
  document.getElementById("payAmountInput").value = (parseFloat(item.amount) || 0) > 0 ? item.amount : "";
  if (document.getElementById("payPurposeInput") && item.purpose) {
    document.getElementById("payPurposeInput").value = item.purpose;
  }
  if (document.getElementById("payMethodInput") && item.paymentMethod) {
    document.getElementById("payMethodInput").value = item.paymentMethod;
  }
  document.getElementById("payNotesInput").value = item.notes || "";

  if (typeof updatePaymentModalBalancePreview === "function") {
    updatePaymentModalBalancePreview();
  }
  initLucide();

  modal.classList.remove("hidden");
  setTimeout(() => {
    modal.classList.remove("opacity-0");
    card.classList.remove("scale-95");
  }, 10);
}
window.editPayment = editPayment;

function deletePayment(id) {
  if (confirm("Are you sure you want to delete this payment record?")) {
    appState.payments = appState.payments.filter(p => p.id !== id);
    StorageManager.deletePaymentAsync(id);
    renderApp();
  }
}

// Statement Import Modal
function setupImportModal() {
  const modal = document.getElementById("importModal");
  const card = document.getElementById("importModalCard");
  const openBtn = document.getElementById("importStatementBtn");
  const closeBtn = document.getElementById("closeImportModalBtn");
  const cancelBtn = document.getElementById("cancelImportModalBtn");
  const fileInput = document.getElementById("statementFileInput");
  const dropZone = document.getElementById("dropZone");
  const importStatus = document.getElementById("importStatus");

  const open = () => {
    importStatus.classList.add("hidden");
    modal.classList.remove("hidden");
    setTimeout(() => {
      modal.classList.remove("opacity-0");
      card.classList.remove("scale-95");
    }, 10);
  };

  const close = () => {
    modal.classList.add("opacity-0");
    card.classList.add("scale-95");
    setTimeout(() => modal.classList.add("hidden"), 200);
  };

  if (openBtn) openBtn.addEventListener("click", open);
  if (closeBtn) closeBtn.addEventListener("click", close);
  if (cancelBtn) cancelBtn.addEventListener("click", close);

  if (dropZone && fileInput) {
    dropZone.addEventListener("click", () => fileInput.click());
    fileInput.addEventListener("change", (e) => {
      const file = e.target.files[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = (evt) => {
        try {
          const data = new Uint8Array(evt.target.result);
          const workbook = XLSX.read(data, { type: 'array' });
          const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
          const rows = XLSX.utils.sheet_to_json(firstSheet, { header: 1 });

          importStatus.classList.remove("hidden");
          importStatus.innerHTML = `<span class="text-emerald-400 font-semibold">✓ Successfully parsed statement sheet!</span> Found ${rows.length} rows.`;
        } catch (err) {
          importStatus.classList.remove("hidden");
          importStatus.innerHTML = `<span class="text-red-400">Error reading statement file: ${err.message}</span>`;
        }
      };
      reader.readAsArrayBuffer(file);
    });
  }
}

// Settings Form
function setupSettingsForm() {
  const form = document.getElementById("settingsForm");
  const person1Input = document.getElementById("settingsPerson1");
  const person2Input = document.getElementById("settingsPerson2");
  const currInput = document.getElementById("settingsCurrency");
  const stmtDayInput = document.getElementById("settingsStatementDay");
  const dueDayInput = document.getElementById("settingsPaymentDueDay");
  const coP1Input = document.getElementById("settingsCarryoverPerson1");
  const coP2Input = document.getElementById("settingsCarryoverPerson2");
  const coStartInput = document.getElementById("settingsCarryoverStartMonth");

  if (person1Input) person1Input.value = appState.settings.person1 || "Kitkat";
  if (person2Input) person2Input.value = appState.settings.person2 || "Rashu";
  if (currInput) currInput.value = appState.settings.currencySymbol || "₹";
  if (stmtDayInput) stmtDayInput.value = appState.settings.statementDay || 24;
  if (dueDayInput) dueDayInput.value = appState.settings.paymentDueDay || 13;
  if (coP1Input) coP1Input.checked = appState.settings.carryoverPerson1 !== false;
  if (coP2Input) coP2Input.checked = appState.settings.carryoverPerson2 === true;
  if (coStartInput) coStartInput.value = appState.settings.carryoverStartMonth || "";

  if (form) {
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      appState.settings.person1 = person1Input.value.trim() || "Kitkat";
      appState.settings.person2 = person2Input.value.trim() || "Rashu";
      appState.settings.currencySymbol = currInput.value.trim() || "₹";
      appState.settings.statementDay = parseInt(stmtDayInput.value, 10) || 24;
      appState.settings.paymentDueDay = parseInt(dueDayInput.value, 10) || 13;
      if (coP1Input) appState.settings.carryoverPerson1 = coP1Input.checked;
      if (coP2Input) appState.settings.carryoverPerson2 = coP2Input.checked;
      if (coStartInput) appState.settings.carryoverStartMonth = coStartInput.value || "";
      saveStateToStorage();
      renderApp();
      showToast("✅ Settings & Carryover rules updated!");
    });
  }

  // Backup buttons
  const exportBtn = document.getElementById("exportJSONBackupBtn");
  const importInput = document.getElementById("importJSONInput");
  const resetBtn = document.getElementById("resetToExcelBtn");

  if (exportBtn) {
    exportBtn.addEventListener("click", () => StorageManager.exportJSONBackup());
  }

  if (importInput) {
    importInput.addEventListener("change", (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (evt) => {
        const res = StorageManager.importJSONBackup(evt.target.result);
        if (res.success) {
          loadStateFromStorage();
          renderApp();
          alert("Backup restored successfully!");
        } else {
          alert("Failed to restore backup: " + res.error);
        }
      };
      reader.readAsText(file);
    });
  }

  if (resetBtn) {
    resetBtn.addEventListener("click", () => {
      if (confirm("Reset all data back to the exact initial Excel numbers (July & August 2026)?")) {
        StorageManager.resetToExcelData();
        loadStateFromStorage();
        renderApp();
        alert("Reset complete! Original Excel dataset loaded.");
      }
    });
  }
}

// =============================================================================
// ADD NEW MONTH CYCLE MODAL & MONTH MANAGEMENT
// =============================================================================
let openAddMonthModal = null;

function setupAddMonthModal() {
  const modal = document.getElementById("addMonthModal");
  const card = document.getElementById("addMonthModalCard");
  const openBtns = [
    document.getElementById("openAddMonthBtn"),
    document.getElementById("settingsAddMonthBtn")
  ];
  const closeBtn = document.getElementById("closeAddMonthModalBtn");
  const cancelBtn = document.getElementById("cancelAddMonthModalBtn");
  const form = document.getElementById("addMonthForm");
  const quickBtn = document.getElementById("quickAddSuggestedMonthBtn");
  const suggestedLabel = document.getElementById("suggestedMonthLabel");

  const monthSelect = document.getElementById("newMonthNameSelect");
  const yearSelect = document.getElementById("newMonthYearSelect");

  const rangeEl = document.getElementById("previewCycleRangeText");
  const stmtEl = document.getElementById("previewStmtDateText");
  const dueEl = document.getElementById("previewDueDateText");

  const updatePreview = () => {
    const m = monthSelect?.value || "October";
    const y = yearSelect?.value || "2026";
    const monthStr = `${m} ${y}`;

    const cycleInfo = ExpenseCalculator.getCycleDates(monthStr, appState.settings);
    const rangeInfo = ExpenseCalculator.getCycleRange(monthStr, appState.settings);

    if (rangeEl && rangeInfo) rangeEl.innerText = rangeInfo.rangeText;
    if (stmtEl && cycleInfo) stmtEl.innerText = cycleInfo.formattedStmtDate;
    if (dueEl && cycleInfo) dueEl.innerText = cycleInfo.formattedDueDate;
  };

  const getSuggestedMonth = () => {
    const latestExisting = appState.months && appState.months.length > 0 ? appState.months[0] : "September 2026";
    return ExpenseCalculator.getNextCycleMonthName(latestExisting);
  };

  const open = () => {
    const suggested = getSuggestedMonth();
    if (suggestedLabel) suggestedLabel.innerText = suggested;

    const parts = suggested.split(" ");
    if (monthSelect && parts[0]) monthSelect.value = parts[0];
    if (yearSelect && parts[1]) yearSelect.value = parts[1];

    updatePreview();

    modal.classList.remove("hidden");
    setTimeout(() => {
      modal.classList.remove("opacity-0");
      card.classList.remove("scale-95");
    }, 10);
  };

  openAddMonthModal = open;
  window.openAddMonthModal = open;

  const close = () => {
    modal.classList.add("opacity-0");
    card.classList.add("scale-95");
    setTimeout(() => modal.classList.add("hidden"), 200);
    populateMonthDropdown();
  };

  openBtns.forEach(btn => {
    if (btn) btn.addEventListener("click", open);
  });

  if (closeBtn) closeBtn.addEventListener("click", close);
  if (cancelBtn) cancelBtn.addEventListener("click", close);

  modal.addEventListener("click", (e) => {
    if (e.target === modal) close();
  });

  if (monthSelect) monthSelect.addEventListener("change", updatePreview);
  if (yearSelect) yearSelect.addEventListener("change", updatePreview);

  // Quick 1-click add suggested month
  if (quickBtn) {
    quickBtn.addEventListener("click", () => {
      const suggested = getSuggestedMonth();
      addNewMonthAndActivate(suggested);
      close();
    });
  }

  // Form submit custom month & year
  if (form) {
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const m = monthSelect.value;
      const y = yearSelect.value;
      const monthStr = `${m} ${y}`;
      addNewMonthAndActivate(monthStr);
      close();
    });
  }
}

function addNewMonthAndActivate(monthStr) {
  if (!monthStr || monthStr === "ALL" || monthStr === "__NEW_MONTH__") return;
  StorageManager.addMonthIfNew(monthStr);
  appState.months = StorageManager.getMonths();
  appState.currentMonth = monthStr;
  renderApp();
  alert(`✓ Statement Month "${monthStr}" created and selected! You can now log expenses for this cycle.`);
}

function selectMonthAndSwitch(monthName) {
  if (!monthName || monthName === "ALL") return;
  appState.currentMonth = monthName;
  localStorage.setItem("spendwise_selected_month", appState.currentMonth);
  renderApp();
}
window.selectMonthAndSwitch = selectMonthAndSwitch;

// Render billing cycles list in Settings tab
function renderSettingsView() {
  const coP1Input = document.getElementById("settingsCarryoverPerson1");
  const coP2Input = document.getElementById("settingsCarryoverPerson2");
  const coStartInput = document.getElementById("settingsCarryoverStartMonth");
  if (coP1Input) coP1Input.checked = appState.settings.carryoverPerson1 !== false;
  if (coP2Input) coP2Input.checked = appState.settings.carryoverPerson2 === true;
  if (coStartInput) coStartInput.value = appState.settings.carryoverStartMonth || "";

  const listEl = document.getElementById("settingsMonthsList");
  if (!listEl) return;

  const curMonth = appState.currentMonth;
  const stmtDay = appState.settings.statementDay || 24;
  const now = new Date();
  const currentCycleForToday = ExpenseCalculator.getCycleForDate(now.toISOString().split('T')[0], stmtDay);

  listEl.innerHTML = appState.months.map(m => {
    const range = ExpenseCalculator.getCycleRange(m, appState.settings);
    const cardCount = appState.expenses.filter(e => e.month === m).length;
    const upiCount = appState.upiExpenses.filter(u => u.month === m).length;
    const isSelected = m === curMonth;
    const isCurrentActiveCycle = m === currentCycleForToday;

    let badgeHtml = '';
    if (isSelected) {
      badgeHtml = `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-100 text-sky-700 border border-sky-300">Selected</span>`;
    } else if (isCurrentActiveCycle) {
      badgeHtml = `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700 border border-emerald-300">Active Cycle</span>`;
    }

    return `
      <div class="p-3.5 rounded-xl border ${isSelected ? 'border-sky-400 bg-sky-50/50 shadow-xs ring-1 ring-sky-400' : 'border-slate-200 bg-white shadow-xs'} flex flex-col justify-between gap-2.5 transition">
        <div class="flex items-center justify-between">
          <span class="font-bold text-slate-900 text-xs flex items-center gap-1.5">
            <i data-lucide="calendar" class="w-3.5 h-3.5 text-sky-600"></i>
            ${m}
          </span>
          ${badgeHtml}
        </div>
        <div class="text-[11px] text-slate-500 font-mono">
          ${range ? range.rangeText : ''}
        </div>
        <div class="flex items-center justify-between pt-2 border-t border-slate-100 text-[11px]">
          <span class="text-slate-500">${cardCount} Card · ${upiCount} UPI</span>
          <button onclick="selectMonthAndSwitch('${m}')" class="text-sky-600 hover:text-sky-800 font-semibold hover:underline cursor-pointer">
            ${isSelected ? 'Active View' : 'Select Month →'}
          </button>
        </div>
      </div>
    `;
  }).join("");

  initLucide();
}

// Update MongoDB Status Badge
async function updateMongoStatusBadge() {
  const settingsBadge = document.getElementById("settingsMongoStatusBadge");
  if (!settingsBadge) return;
  try {
    const res = await fetch("/api/status").catch(() => null);
    if (res && res.ok) {
      const data = await res.json();
      if (data.isMongoConnected) {
        settingsBadge.innerText = "🟢 MongoDB Connected (Live)";
        settingsBadge.className = "text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300";
      } else {
        settingsBadge.innerText = "🟡 Server Active (data/db.json)";
        settingsBadge.className = "text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300";
      }
    } else {
      settingsBadge.innerText = "⚪ Offline / Browser Mode";
      settingsBadge.className = "text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-300";
    }
  } catch (e) {
    settingsBadge.innerText = "⚪ Offline";
  }
}

function setupMongoConfigForm() {
  const form = document.getElementById("mongoConfigForm");
  const input = document.getElementById("mongoUriInput");
  const msg = document.getElementById("mongoStatusMsg");
  updateMongoStatusBadge();

  if (form) {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const uri = input?.value?.trim();
      if (!uri) return;

      const saveBtn = document.getElementById("saveMongoUriBtn");
      if (saveBtn) saveBtn.innerText = "Connecting...";

      try {
        const res = await fetch("/api/config/mongo", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ uri })
        });
        const data = await res.json();
        if (saveBtn) saveBtn.innerHTML = `<i data-lucide="plug-zap" class="w-3.5 h-3.5"></i><span>Connect Mongo</span>`;
        initLucide();

        if (msg) {
          msg.classList.remove("hidden");
          if (data.success) {
            msg.className = "p-3 rounded-xl text-xs font-medium border bg-emerald-50 border-emerald-200 text-emerald-800";
            msg.innerText = "✅ " + data.message;
          } else {
            msg.className = "p-3 rounded-xl text-xs font-medium border bg-red-50 border-red-200 text-red-800";
            msg.innerText = "⚠️ " + data.message;
          }
        }
        updateMongoStatusBadge();
      } catch (err) {
        if (saveBtn) saveBtn.innerHTML = `<i data-lucide="plug-zap" class="w-3.5 h-3.5"></i><span>Connect Mongo</span>`;
        initLucide();
        if (msg) {
          msg.classList.remove("hidden");
          msg.className = "p-3 rounded-xl text-xs font-medium border bg-red-50 border-red-200 text-red-800";
          msg.innerText = "⚠️ Connection error: " + err.message;
        }
      }
    });
  }
}

// Global scope helpers for onclick handlers
window.editExpense = editExpense;
window.deleteExpense = deleteExpense;
window.editUpiExpense = editUpiExpense;
window.deleteUpiExpense = deleteUpiExpense;
window.deletePayment = deletePayment;
window.updateMongoStatusBadge = updateMongoStatusBadge;

// =============================================================================
// TRASH & RECYCLE BIN VIEW (RESTORE DELETED ENTRIES)
// =============================================================================
let currentTrashFilter = 'ALL';

function updateTrashCountBadge() {
  const trash = typeof StorageManager !== 'undefined' && StorageManager.getTrash ? StorageManager.getTrash() : [];
  const badge = document.getElementById("trashCountBadge");
  if (badge) {
    if (trash.length > 0) {
      badge.innerText = trash.length;
      badge.classList.remove("hidden");
    } else {
      badge.classList.add("hidden");
    }
  }

  const cAll = document.getElementById("trashCountAll");
  const cCard = document.getElementById("trashCountCard");
  const cUpi = document.getElementById("trashCountUpi");
  const cPay = document.getElementById("trashCountPay");

  if (cAll) cAll.innerText = trash.length;
  if (cCard) cCard.innerText = trash.filter(t => t.type === 'Card').length;
  if (cUpi) cUpi.innerText = trash.filter(t => t.type === 'UPI').length;
  if (cPay) cPay.innerText = trash.filter(t => t.type === 'Payment').length;

  const restoreAllBtn = document.getElementById("restoreAllTrashBtn");
  const emptyBtn = document.getElementById("emptyTrashBtn");
  if (restoreAllBtn) restoreAllBtn.disabled = trash.length === 0;
  if (emptyBtn) emptyBtn.disabled = trash.length === 0;
}

function renderTrashView() {
  updateTrashCountBadge();
  const tbody = document.getElementById("trashTableBody");
  const emptyState = document.getElementById("trashEmptyState");
  if (!tbody) return;

  const trash = typeof StorageManager !== 'undefined' && StorageManager.getTrash ? StorageManager.getTrash() : [];
  const search = (document.getElementById("trashSearchInput")?.value || "").toLowerCase().trim();

  let filtered = trash;
  if (currentTrashFilter !== 'ALL') {
    filtered = filtered.filter(t => t.type === currentTrashFilter);
  }
  if (search) {
    filtered = filtered.filter(t => {
      const it = t.item || {};
      const str = `${it.description || ''} ${it.month || ''} ${it.notes || ''} ${it.usedBy || ''} ${it.paidBy || ''} ${it.person || ''}`.toLowerCase();
      return str.includes(search);
    });
  }

  if (filtered.length === 0) {
    tbody.innerHTML = "";
    if (emptyState) emptyState.classList.remove("hidden");
    return;
  }

  if (emptyState) emptyState.classList.add("hidden");

  const cur = appState.settings.currencySymbol || "₹";

  tbody.innerHTML = filtered.map(t => {
    const it = t.item || {};
    const typeBadge = t.type === 'Card'
      ? '<span class="badge bg-sky-50 text-sky-700 border-sky-200">💳 Card</span>'
      : (t.type === 'UPI'
        ? '<span class="badge bg-pink-50 text-pink-700 border-pink-200">📱 UPI</span>'
        : '<span class="badge bg-amber-50 text-amber-700 border-amber-200">💸 Payment</span>');

    const desc = it.description || it.notes || (t.type === 'Payment' ? `${it.person} Contribution` : 'Unnamed');
    let amt = 0;
    if (t.type === 'Card') amt = parseFloat(it.slipAmount) || parseFloat(it.statementAmount) || 0;
    else if (t.type === 'UPI') amt = parseFloat(it.amount) || 0;
    else if (t.type === 'Payment') amt = parseFloat(it.amount) || 0;

    const usedOrPaid = it.usedBy ? `Used by: ${it.usedBy}` : (it.paidBy ? `Paid by: ${it.paidBy}` : (it.person ? `By: ${it.person}` : '-'));
    
    // Format deleted date
    let delTimeStr = '';
    if (t.deletedAt) {
      const d = new Date(t.deletedAt);
      delTimeStr = d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) + ' ' + d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
    }

    return `
      <tr class="table-row-hover transition">
        <td class="px-4 py-3">${typeBadge}</td>
        <td class="px-4 py-3 text-slate-500 whitespace-nowrap">${formatDisplayDate(it.date)}</td>
        <td class="px-4 py-3 text-slate-700 font-semibold whitespace-nowrap">${it.month || '-'}</td>
        <td class="px-4 py-3 font-semibold text-slate-900">
          ${desc}
          ${it.remarks ? `<div class="text-[10px] text-slate-500 font-normal mt-0.5">${it.remarks}</div>` : ''}
        </td>
        <td class="px-4 py-3 text-right font-mono font-bold text-slate-900">${cur}${amt.toFixed(2)}</td>
        <td class="px-4 py-3 text-center text-slate-600">${usedOrPaid}</td>
        <td class="px-4 py-3 text-slate-400 text-[11px] whitespace-nowrap">${delTimeStr}</td>
        <td class="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
          <button onclick="restoreTrashItem('${t.trashId}')" class="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 transition text-xs font-semibold inline-flex items-center gap-1 active:scale-95" title="Restore back to app">
            <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i>
            <span>Restore</span>
          </button>
          <button onclick="deleteTrashPermanently('${t.trashId}')" class="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition" title="Delete forever">
            <i data-lucide="x" class="w-3.5 h-3.5"></i>
          </button>
        </td>
      </tr>
    `;
  }).join("");

  initLucide();
}

function restoreTrashItem(trashId) {
  const restored = StorageManager.restoreFromTrash(trashId);
  if (restored) {
    appState.expenses = StorageManager.getExpenses();
    appState.upiExpenses = StorageManager.getUpiExpenses();
    appState.payments = StorageManager.getPayments();
    renderApp();
    renderTrashView();
  }
}

function deleteTrashPermanently(trashId) {
  if (confirm("Delete this item permanently? This cannot be undone.")) {
    StorageManager.deleteFromTrashPermanently(trashId);
    renderTrashView();
  }
}

function setupTrashListeners() {
  const restoreAllBtn = document.getElementById("restoreAllTrashBtn");
  if (restoreAllBtn) {
    restoreAllBtn.addEventListener("click", () => {
      const count = StorageManager.restoreAllTrash();
      if (count > 0) {
        appState.expenses = StorageManager.getExpenses();
        appState.upiExpenses = StorageManager.getUpiExpenses();
        appState.payments = StorageManager.getPayments();
        renderApp();
        renderTrashView();
        alert(`Successfully restored ${count} item(s) back to active records!`);
      }
    });
  }

  const emptyBtn = document.getElementById("emptyTrashBtn");
  if (emptyBtn) {
    emptyBtn.addEventListener("click", () => {
      if (confirm("Are you sure you want to permanently empty the trash? All deleted items will be erased.")) {
        StorageManager.emptyTrash();
        renderTrashView();
      }
    });
  }

  const searchInput = document.getElementById("trashSearchInput");
  if (searchInput) {
    searchInput.addEventListener("input", () => {
      renderTrashView();
    });
  }

  const filterBtns = document.querySelectorAll(".trash-filter-btn");
  filterBtns.forEach(btn => {
    btn.addEventListener("click", () => {
      filterBtns.forEach(b => {
        b.classList.remove("bg-white", "text-slate-900", "shadow-xs", "font-semibold");
        b.classList.add("text-slate-600");
      });
      btn.classList.add("bg-white", "text-slate-900", "shadow-xs", "font-semibold");
      btn.classList.remove("text-slate-600");
      currentTrashFilter = btn.getAttribute("data-trash-filter") || 'ALL';
      renderTrashView();
    });
  });
}

window.restoreTrashItem = restoreTrashItem;
window.deleteTrashPermanently = deleteTrashPermanently;
window.renderTrashView = renderTrashView;
window.updateTrashCountBadge = updateTrashCountBadge;
