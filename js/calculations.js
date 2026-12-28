/**
 * SpendWise Calculation Engine
 * Replicates Excel Formulas exactly:
 * - Effective Amount: =IF(D>0, D-F-E, IF(C>0, C-F-E, 0))
 * - Kitkat Share: =IF(G="Kitkat", I, IF(G="Both", I/2, 0))
 * - Rashu Share: =IF(G="Rashu", I, IF(G="Both", I/2, 0))
 * - Card Summary: SUMIFS with "<>Non-Card"
 * - Non-Card Summary: SUMIF with "Non-Card"
 * - Settlement: Share - Paid = Net Balance
 */

const ExpenseCalculator = {

  // Identify petrol / fuel transactions consistently across UI & calculations
  isFuelTransaction(txOrCategory, description = '') {
    let cat = '';
    let desc = '';
    if (txOrCategory && typeof txOrCategory === 'object') {
      cat = txOrCategory.category || '';
      desc = txOrCategory.description || '';
    } else {
      cat = txOrCategory || '';
      desc = description || '';
    }
    return cat === 'Fuel' || /petrol|fuel|filling|fuels|sharma|misrod|kanta|pump|diesel|bpcl|hpcl|iocl/i.test(desc);
  },

  // Auto-calculate fuel surcharge waiver when statement amount exceeds card slip spend
  calculateAutoFuelWaiver(slipAmount, statementAmount, category = '', description = '') {
    const slip = parseFloat(slipAmount) || 0;
    const stmt = parseFloat(statementAmount) || 0;
    if (!this.isFuelTransaction(category, description)) return 0;
    if (slip > 0 && stmt > slip) {
      return this.roundCurrency(stmt - slip);
    }
    return 0;
  },

  // Calculate Effective Amount for a single transaction (Col I)
  calculateEffectiveAmount(tx) {
    const slip = parseFloat(tx.slipAmount) || 0;
    const stmt = parseFloat(tx.statementAmount) || 0;
    let fuel = parseFloat(tx.fuelWaiver) || 0;
    const ref = parseFloat(tx.refundAmount) || 0;

    // For fuel/petrol transactions: if fuel waiver is missing/0 but statement exceeds slip amount,
    // the excess is the bank fuel surcharge. Auto-deduct so effective spend matches actual fuel price.
    if (this.isFuelTransaction(tx) && fuel === 0 && slip > 0 && stmt > slip) {
      fuel = stmt - slip;
    }

    let base = 0;
    if (stmt > 0) {
      base = stmt;
    } else if (slip > 0) {
      base = slip;
    }

    const effective = base - ref - fuel;
    return Math.max(0, effective);
  },

  // Calculate person shares for a single transaction (Cols J & K)
  calculateItemShares(tx, person1 = "Kitkat", person2 = "Rashu") {
    const effective = this.calculateEffectiveAmount(tx);
    const usedBy = (tx.usedBy || "Both").trim();

    let person1Share = 0;
    let person2Share = 0;

    if (usedBy.toLowerCase() === person1.toLowerCase()) {
      person1Share = effective;
      person2Share = 0;
    } else if (usedBy.toLowerCase() === person2.toLowerCase()) {
      person1Share = 0;
      person2Share = effective;
    } else if (usedBy.toLowerCase() === "both") {
      person1Share = effective / 2;
      person2Share = effective / 2;
    }

    return {
      effectiveAmount: effective,
      person1Share: person1Share,
      person2Share: person2Share
    };
  },

  // Determine transfer direction for a payment entry
  // 'p1_to_p2': Person 1 (Kitkat) paid Person 2 (Rashu)
  // 'p2_to_p1': Person 2 (Rashu) returned excess/salary refund back to Person 1 (Kitkat)
  // 'p2_self':  Person 2 (Rashu) logged her own share settlement
  getPaymentDirection(p, person1 = "Kitkat", person2 = "Rashu") {
    if (p && p.direction) {
      return p.direction;
    }
    const who = (p && p.person ? p.person : "").trim().toLowerCase();
    if (who === person1.toLowerCase()) return "p1_to_p2";
    return "p2_self";
  },

  // Calculate full month summary matching Excel cells O4:O23
  calculateMonthSummary(allExpenses, allPayments, currentMonth, settings = {}) {
    const person1 = settings.person1 || "Kitkat";
    const person2 = settings.person2 || "Rashu";

    // Filter for the selected month (or ALL)
    const monthExpenses = currentMonth === "ALL" ? allExpenses : allExpenses.filter(e => e.month === currentMonth);
    const monthPayments = currentMonth === "ALL" ? allPayments : allPayments.filter(p => p.month === currentMonth);

    // Differentiate Card vs Non-Card
    const cardExpenses = monthExpenses.filter(e => (e.paymentType || "Card").toLowerCase() !== "non-card");
    const nonCardExpenses = monthExpenses.filter(e => (e.paymentType || "Card").toLowerCase() === "non-card");

    // 1. 💳 Card Expenses
    let cardStatementTotal = 0;
    let cardFuelWaiverTotal = 0;
    let cardRefundTotal = 0;
    let cardRefundOnCardTotal = 0;
    let cardRefundCashTotal = 0;
    let cardEffectiveSpend = 0;
    let person1CardShare = 0;
    let person2CardShare = 0;

    cardExpenses.forEach(tx => {
      const stmt = parseFloat(tx.statementAmount) || 0;
      const fuel = parseFloat(tx.fuelWaiver) || 0;
      const ref = parseFloat(tx.refundAmount) || 0;
      const isCardRefund = (tx.refundType || "Card").toLowerCase() === "card";

      cardStatementTotal += stmt;
      cardFuelWaiverTotal += fuel;
      cardRefundTotal += ref;

      if (isCardRefund) {
        cardRefundOnCardTotal += ref;
      } else {
        cardRefundCashTotal += ref;
      }

      const shares = this.calculateItemShares(tx, person1, person2);
      cardEffectiveSpend += shares.effectiveAmount;
      person1CardShare += shares.person1Share;
      person2CardShare += shares.person2Share;
    });

    const cardStatementGross = cardStatementTotal;
    // Card refunds directly reduce the credit card statement balance; cash refunds do not
    const cardStatementNet = Math.max(0, cardStatementGross - cardFuelWaiverTotal - cardRefundOnCardTotal);

    // 2. 💳 Non-Card Expenses
    let nonCardTotalSpend = 0;
    let person1NonCardShare = 0;
    let person2NonCardShare = 0;

    nonCardExpenses.forEach(tx => {
      const shares = this.calculateItemShares(tx, person1, person2);
      nonCardTotalSpend += shares.effectiveAmount;
      person1NonCardShare += shares.person1Share;
      person2NonCardShare += shares.person2Share;
    });

    // 3. 💳 Final Settlement & Payments
    const person1TotalExpenseShare = person1CardShare + person1NonCardShare;
    const person2TotalExpenseShare = person2CardShare + person2NonCardShare;
    const grandTotalEffective = cardEffectiveSpend + nonCardTotalSpend;

    // Payments contributed (supports two-way Kitkat -> Rashu payments & Rashu -> Kitkat returns)
    const person1Given = monthPayments
      .filter(p => this.getPaymentDirection(p, person1, person2) === "p1_to_p2")
      .reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0);

    const person2ReturnedToP1 = monthPayments
      .filter(p => this.getPaymentDirection(p, person1, person2) === "p2_to_p1")
      .reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0);

    const person2SelfPaid = monthPayments
      .filter(p => this.getPaymentDirection(p, person1, person2) === "p2_self")
      .reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0);

    const person1Paid = this.roundCurrency(person1Given - person2ReturnedToP1);
    const person2Paid = this.roundCurrency(person2SelfPaid);

    const totalPaid = this.roundCurrency(person1Paid + person2Paid);

    // Next Month Balance (= Share - Payment)
    const person1Balance = person1TotalExpenseShare - person1Paid;
    const person2Balance = person2TotalExpenseShare - person2Paid;

    // Statement difference (Statement total vs recorded slip / effective total)
    const totalSlipRecorded = monthExpenses.reduce((sum, e) => sum + (parseFloat(e.slipAmount) || 0), 0);
    const statementDifference = cardStatementGross - cardEffectiveSpend - cardFuelWaiverTotal - cardRefundOnCardTotal;

    return {
      month: currentMonth,
      person1Name: person1,
      person2Name: person2,

      // Card Metrics
      cardStatementGross: cardStatementGross,
      cardStatementNet: cardStatementNet,
      cardStatementTotal: cardStatementNet,
      cardFuelWaiverTotal: cardFuelWaiverTotal,
      cardRefundTotal: cardRefundTotal,
      cardRefundOnCardTotal: cardRefundOnCardTotal,
      cardRefundCashTotal: cardRefundCashTotal,
      cardEffectiveSpend: cardEffectiveSpend,
      person1CardShare: person1CardShare,
      person2CardShare: person2CardShare,

      // Non-Card Metrics
      nonCardTotalSpend: nonCardTotalSpend,
      person1NonCardShare: person1NonCardShare,
      person2NonCardShare: person2NonCardShare,

      // Total Shares
      person1TotalExpenseShare: person1TotalExpenseShare,
      person2TotalExpenseShare: person2TotalExpenseShare,
      grandTotalEffective: grandTotalEffective,

      // Payments & Settlement
      person1Given: this.roundCurrency(person1Given),
      person2ReturnedToP1: this.roundCurrency(person2ReturnedToP1),
      person2SelfPaid: this.roundCurrency(person2SelfPaid),
      person1Paid: person1Paid,
      person2Paid: person2Paid,
      totalPaid: totalPaid,
      person1Balance: person1Balance,
      person2Balance: person2Balance,

      // Tally & Counts
      totalSlipRecorded: totalSlipRecorded,
      cardExpenseCount: cardExpenses.length,
      nonCardExpenseCount: nonCardExpenses.length,
      totalTransactionCount: monthExpenses.length
    };
  },

  // Sort months in chronological sequence (descending: newest first, e.g. Sep 2026 -> Aug 2026 -> Jul 2026)
  sortMonthsChronologically(monthsArray, descending = true) {
    const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    const uniqueMonths = Array.from(new Set((monthsArray || []).filter(Boolean)));

    return uniqueMonths.sort((a, b) => {
      const parse = (mStr) => {
        const parts = String(mStr).trim().split(/\s+/);
        const name = parts[0] || '';
        const year = parseInt(parts[1], 10) || 2026;
        const idx = monthNames.findIndex(m => m.toLowerCase().startsWith(name.toLowerCase().slice(0, 3)));
        return year * 100 + (idx !== -1 ? idx : 0);
      };

      const valA = parse(a);
      const valB = parse(b);

      return descending ? (valB - valA) : (valA - valB);
    });
  },

  // Parse month string e.g. "August 2026"
  parseMonthName(monthStr) {
    if (!monthStr || monthStr === "ALL") return null;
    const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    const parts = monthStr.trim().split(/\s+/);
    if (parts.length < 2) return null;
    const mName = parts[0];
    const year = parseInt(parts[1], 10);
    const mIdx = months.findIndex(m => m.toLowerCase().startsWith(mName.toLowerCase().slice(0, 3)));
    if (mIdx === -1 || isNaN(year)) return null;

    const nextDate = new Date(year, mIdx + 1, 1);
    const prevDate = new Date(year, mIdx - 1, 1);
    const nextMonthName = `${months[nextDate.getMonth()]} ${nextDate.getFullYear()}`;
    const prevMonthName = `${months[prevDate.getMonth()]} ${prevDate.getFullYear()}`;

    return {
      monthIndex: mIdx,
      monthName: months[mIdx],
      year: year,
      formatted: `${months[mIdx]} ${year}`,
      nextMonthName,
      prevMonthName
    };
  },

  // Get exact Card Statement Date & Card Payment Due Date for a cycle
  getCycleDates(monthStr, settings = {}) {
    const info = this.parseMonthName(monthStr);
    if (!info) return null;

    const stmtDay = parseInt(settings.statementDay, 10) || 24;
    const dueDay = parseInt(settings.paymentDueDay, 10) || 13;

    // Statement Date is stmtDay of the cycle month
    const stmtDateObj = new Date(info.year, info.monthIndex, stmtDay);
    const stmtDateISO = `${stmtDateObj.getFullYear()}-${String(stmtDateObj.getMonth() + 1).padStart(2, '0')}-${String(stmtDateObj.getDate()).padStart(2, '0')}`;

    // Payment Due Date is dueDay of the FOLLOWING month
    const dueDateObj = new Date(info.year, info.monthIndex + 1, dueDay);
    const dueDateISO = `${dueDateObj.getFullYear()}-${String(dueDateObj.getMonth() + 1).padStart(2, '0')}-${String(dueDateObj.getDate()).padStart(2, '0')}`;

    return {
      month: info.formatted,
      statementDay: stmtDay,
      paymentDueDay: dueDay,
      statementDateISO: stmtDateISO,
      dueDateISO: dueDateISO,
      formattedDueDate: this.formatDisplayDate(dueDateISO),
      formattedStmtDate: this.formatDisplayDate(stmtDateISO),
      nextMonthName: info.nextMonthName,
      prevMonthName: info.prevMonthName
    };
  },

  // Calculate the cycle date range (e.g. 25 Aug 26 to 24 Sep 26)
  getCycleRange(monthStr, settings = {}) {
    const info = this.parseMonthName(monthStr);
    if (!info) return null;

    const stmtDay = parseInt(settings.statementDay, 10) || 24;
    const startDay = stmtDay === 31 ? 1 : (stmtDay + 1);

    // Start date is previous month (stmtDay + 1)
    const startDateObj = new Date(info.year, info.monthIndex - 1, startDay);
    const startDateISO = `${startDateObj.getFullYear()}-${String(startDateObj.getMonth() + 1).padStart(2, '0')}-${String(startDateObj.getDate()).padStart(2, '0')}`;

    // End date is current cycle month stmtDay
    const endDateObj = new Date(info.year, info.monthIndex, stmtDay);
    const endDateISO = `${endDateObj.getFullYear()}-${String(endDateObj.getMonth() + 1).padStart(2, '0')}-${String(endDateObj.getDate()).padStart(2, '0')}`;

    return {
      startDateISO,
      endDateISO,
      formattedStart: this.formatDisplayDate(startDateISO),
      formattedEnd: this.formatDisplayDate(endDateISO),
      rangeText: `${this.formatDisplayDate(startDateISO)} to ${this.formatDisplayDate(endDateISO)}`
    };
  },

  // Determine which cycle month a transaction belongs to based on transaction date
  // e.g. If statementDay is 24, a transaction on 24th/25th Sep belongs to "October 2026" cycle
  getCycleForDate(dateStr, statementDay = 24) {
    const iso = this.parseToISODate(dateStr);
    if (!iso) return "September 2026";

    const [yStr, mStr, dStr] = iso.split('-');
    const year = parseInt(yStr, 10);
    const month = parseInt(mStr, 10) - 1; // 0-11
    const day = parseInt(dStr, 10);
    const stmtDay = parseInt(statementDay, 10) || 24;

    const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

    // On or after statement cutoff day (>= statementDay), transaction belongs to next cycle
    if (day >= stmtDay) {
      const targetDate = new Date(year, month + 1, 1);
      return `${monthNames[targetDate.getMonth()]} ${targetDate.getFullYear()}`;
    } else {
      const targetDate = new Date(year, month, 1);
      return `${monthNames[targetDate.getMonth()]} ${targetDate.getFullYear()}`;
    }
  },

  // Get next month cycle name after given month
  getNextCycleMonthName(monthStr) {
    const info = this.parseMonthName(monthStr);
    if (info) return info.nextMonthName;
    const now = new Date();
    const nextDate = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    return `${monthNames[nextDate.getMonth()]} ${nextDate.getFullYear()}`;
  },

  // Determine settlement month for a UPI expense based on its date & entered month
  getUpiSettlementInfo(item, settings = {}) {
    const enteredMonth = item.month || "August 2026";
    const cycleDates = this.getCycleDates(enteredMonth, settings);
    const itemDateISO = this.parseToISODate(item.date);

    if (!cycleDates || !itemDateISO) {
      return {
        settlementMonth: enteredMonth,
        isRolledOver: false,
        isBeforeDueDate: true,
        dueDateISO: cycleDates ? cycleDates.dueDateISO : '',
        formattedDueDate: cycleDates ? cycleDates.formattedDueDate : '',
        reason: 'Default'
      };
    }

    // Rule: if itemDateISO <= cycleDates.dueDateISO => Settles in enteredMonth
    // Else (itemDateISO > cycleDates.dueDateISO) => Rolls over to next month
    if (itemDateISO <= cycleDates.dueDateISO) {
      return {
        settlementMonth: enteredMonth,
        isRolledOver: false,
        isBeforeDueDate: true,
        dueDateISO: cycleDates.dueDateISO,
        formattedDueDate: cycleDates.formattedDueDate,
        reason: `Paid on ${this.formatDisplayDate(itemDateISO)} (<= Card Due Date ${cycleDates.formattedDueDate})`
      };
    } else {
      return {
        settlementMonth: cycleDates.nextMonthName,
        isRolledOver: true,
        isBeforeDueDate: false,
        dueDateISO: cycleDates.dueDateISO,
        formattedDueDate: cycleDates.formattedDueDate,
        reason: `Paid on ${this.formatDisplayDate(itemDateISO)} (> Card Due Date ${cycleDates.formattedDueDate}) -> Rolls over to ${cycleDates.nextMonthName}`
      };
    }
  },

  // Calculate shares for a single UPI item (matching UPI Excel sheet)
  calculateUpiItemShares(item, person1 = "Kitkat", person2 = "Rashu") {
    const amount = parseFloat(item.amount) || 0;
    const usedBy = (item.usedBy || "Both").trim();

    let person1Share = 0;
    let person2Share = 0;

    if (usedBy.toLowerCase() === person1.toLowerCase()) {
      person1Share = amount;
      person2Share = 0;
    } else if (usedBy.toLowerCase() === person2.toLowerCase()) {
      person1Share = 0;
      person2Share = amount;
    } else if (usedBy.toLowerCase() === "both") {
      person1Share = amount / 2;
      person2Share = amount / 2;
    }

    return {
      amount,
      person1Share,
      person2Share
    };
  },

  // Calculate full month summary for UPI expenses based on Card Payment Due Date
  calculateUpiMonthSummary(allUpiExpenses, currentMonth, settings = {}) {
    const person1 = settings.person1 || "Kitkat";
    const person2 = settings.person2 || "Rashu";
    const cycleDates = currentMonth !== "ALL" ? this.getCycleDates(currentMonth, settings) : null;

    let totalUpiSpend = 0;
    let person1UpiShare = 0;
    let person2UpiShare = 0;
    let settledItems = [];
    let rolledOverToNextCount = 0;
    let rolledOverToNextTotal = 0;

    (allUpiExpenses || []).forEach(item => {
      const settlementInfo = this.getUpiSettlementInfo(item, settings);
      
      // If filtering for a specific month, include items whose settlementMonth is currentMonth
      const isSettlingInThisMonth = currentMonth === "ALL" || settlementInfo.settlementMonth === currentMonth;

      if (isSettlingInThisMonth) {
        const shares = this.calculateUpiItemShares(item, person1, person2);
        totalUpiSpend += shares.amount;
        person1UpiShare += shares.person1Share;
        person2UpiShare += shares.person2Share;
        settledItems.push({ ...item, settlementInfo, shares });
      }

      // If item was originally logged for currentMonth but rolled over to next
      if (currentMonth !== "ALL" && item.month === currentMonth && settlementInfo.isRolledOver) {
        rolledOverToNextCount++;
        rolledOverToNextTotal += (parseFloat(item.amount) || 0);
      }
    });

    return {
      month: currentMonth,
      totalUpiSpend,
      person1UpiShare,
      person2UpiShare,
      count: settledItems.length,
      settledItems,
      rolledOverToNextCount,
      rolledOverToNextTotal,
      cycleDates
    };
  },

  // Calculate combined master settlement: Card Share + UPI Share - Advance/Payments
  calculateCombinedSettlement(allCardExpenses, allUpiExpenses, allPayments, currentMonth, settings = {}) {
    const cardSummary = this.calculateMonthSummary(allCardExpenses, allPayments, currentMonth, settings);
    const upiSummary = this.calculateUpiMonthSummary(allUpiExpenses, currentMonth, settings);

    const person1 = settings.person1 || "Kitkat";
    const person2 = settings.person2 || "Rashu";

    const person1CombinedShare = cardSummary.person1TotalExpenseShare + upiSummary.person1UpiShare;
    const person2CombinedShare = cardSummary.person2TotalExpenseShare + upiSummary.person2UpiShare;
    const grandCombinedSpend = cardSummary.grandTotalEffective + upiSummary.totalUpiSpend;

    const person1FinalDue = person1CombinedShare - cardSummary.person1Paid;
    const person2FinalDue = person2CombinedShare - cardSummary.person2Paid;

    return {
      month: currentMonth,
      person1Name: person1,
      person2Name: person2,

      // Card Breakdown
      card: cardSummary,

      // UPI Breakdown
      upi: upiSummary,

      // Combined Totals
      grandCombinedSpend,
      person1CombinedShare,
      person2CombinedShare,

      // Paid / Advance & Returns
      person1Given: cardSummary.person1Given,
      person2ReturnedToP1: cardSummary.person2ReturnedToP1,
      person2SelfPaid: cardSummary.person2SelfPaid,
      person1Paid: cardSummary.person1Paid,
      person2Paid: cardSummary.person2Paid,
      totalPaid: cardSummary.totalPaid,

      // Final Net Balances
      person1FinalDue,
      person2FinalDue
    };
  },

  // Round currency cleanly to avoid -0.00 or floating-point noise
  roundCurrency(val) {
    const rounded = Math.round((parseFloat(val) || 0) * 100) / 100;
    return Math.abs(rounded) < 0.005 ? 0 : rounded;
  },

  // Calculate combined settlement WITH chronological month-to-month carryover
  calculateSettlementWithCarryover(allCardExpenses, allUpiExpenses, allPayments, targetMonth, settings = {}, knownMonths = []) {
    const baseTarget = this.calculateCombinedSettlement(allCardExpenses, allUpiExpenses, allPayments, targetMonth, settings);
    const enableP1 = settings.carryoverPerson1 !== false; // Default ON (Kitkat pays Rashu)
    const enableP2 = settings.carryoverPerson2 === true;  // Default OFF (Rashu is bill payer)
    const startMonth = (settings.carryoverStartMonth || "").trim();

    if (!targetMonth || targetMonth === "ALL") {
      return {
        ...baseTarget,
        carryoverPerson1Enabled: enableP1,
        carryoverPerson2Enabled: enableP2,
        carryoverStartMonth: startMonth,
        person1Carryover: 0,
        person1CarryoverSourceMonth: null,
        person1TotalPayable: this.roundCurrency(baseTarget.person1CombinedShare),
        person1RemainingDue: this.roundCurrency(baseTarget.person1FinalDue),
        person1History: [],
        person2Carryover: 0,
        person2CarryoverSourceMonth: null,
        person2TotalPayable: this.roundCurrency(baseTarget.person2CombinedShare),
        person2RemainingDue: this.roundCurrency(baseTarget.person2FinalDue),
        person2History: []
      };
    }

    // Collect all known months across expenses, UPI (including rollover target), payments & month list
    const monthSet = new Set((knownMonths || []).filter(m => m && m !== "ALL"));
    monthSet.add(targetMonth);
    (allCardExpenses || []).forEach(e => { if (e && e.month && e.month !== "ALL") monthSet.add(e.month); });
    (allPayments || []).forEach(p => { if (p && p.month && p.month !== "ALL") monthSet.add(p.month); });
    (allUpiExpenses || []).forEach(u => {
      if (u && u.month && u.month !== "ALL") monthSet.add(u.month);
      const sInfo = this.getUpiSettlementInfo(u, settings);
      if (sInfo && sInfo.settlementMonth && sInfo.settlementMonth !== "ALL") monthSet.add(sInfo.settlementMonth);
    });

    const sortedMonths = this.sortMonthsChronologically(Array.from(monthSet), false); // Oldest -> Newest
    const targetIdx = sortedMonths.indexOf(targetMonth);
    let startIdx = 0;
    if (startMonth) {
      const foundStart = sortedMonths.indexOf(startMonth);
      if (foundStart !== -1) startIdx = foundStart;
    }

    let runningP1 = 0;
    let runningP2 = 0;
    let p1History = [];
    let p2History = [];
    let p1Carryover = 0;
    let p2Carryover = 0;
    let p1SourceMonth = null;
    let p2SourceMonth = null;

    for (let i = 0; i <= targetIdx; i++) {
      const m = sortedMonths[i];
      const mBase = m === targetMonth
        ? baseTarget
        : this.calculateCombinedSettlement(allCardExpenses, allUpiExpenses, allPayments, m, settings);

      if (i < startIdx) {
        runningP1 = 0;
        runningP2 = 0;
        continue;
      }

      const p1In = enableP1 ? this.roundCurrency(runningP1) : 0;
      const p2In = enableP2 ? this.roundCurrency(runningP2) : 0;

      const p1TotalPayable = this.roundCurrency(mBase.person1CombinedShare + p1In);
      const p2TotalPayable = this.roundCurrency(mBase.person2CombinedShare + p2In);

      const p1Closing = this.roundCurrency(p1TotalPayable - mBase.person1Paid);
      const p2Closing = this.roundCurrency(p2TotalPayable - mBase.person2Paid);

      if (m === targetMonth) {
        p1Carryover = p1In;
        p2Carryover = p2In;
        p1SourceMonth = p1History.length > 0 ? p1History[p1History.length - 1].month : null;
        p2SourceMonth = p2History.length > 0 ? p2History[p2History.length - 1].month : null;
        break;
      }

      p1History.push({
        month: m,
        share: this.roundCurrency(mBase.person1CombinedShare),
        carryoverIn: p1In,
        totalPayable: p1TotalPayable,
        paid: this.roundCurrency(mBase.person1Paid),
        closingBalance: p1Closing
      });
      p2History.push({
        month: m,
        share: this.roundCurrency(mBase.person2CombinedShare),
        carryoverIn: p2In,
        totalPayable: p2TotalPayable,
        paid: this.roundCurrency(mBase.person2Paid),
        closingBalance: p2Closing
      });

      runningP1 = p1Closing;
      runningP2 = p2Closing;
    }

    const person1TotalPayable = this.roundCurrency(baseTarget.person1CombinedShare + p1Carryover);
    const person1RemainingDue = this.roundCurrency(person1TotalPayable - baseTarget.person1Paid);
    const person2TotalPayable = this.roundCurrency(baseTarget.person2CombinedShare + p2Carryover);
    const person2RemainingDue = this.roundCurrency(person2TotalPayable - baseTarget.person2Paid);

    return {
      ...baseTarget,
      carryoverPerson1Enabled: enableP1,
      carryoverPerson2Enabled: enableP2,
      carryoverStartMonth: startMonth,

      person1Carryover: p1Carryover,
      person1CarryoverSourceMonth: p1SourceMonth,
      person1TotalPayable: person1TotalPayable,
      person1RemainingDue: person1RemainingDue,
      person1History: p1History,

      person2Carryover: p2Carryover,
      person2CarryoverSourceMonth: p2SourceMonth,
      person2TotalPayable: person2TotalPayable,
      person2RemainingDue: person2RemainingDue,
      person2History: p2History
    };
  },

  // Category-wise summary calculation
  calculateCategoryBreakdown(allExpenses, currentMonth) {
    const monthExpenses = currentMonth === "ALL" 
      ? allExpenses 
      : allExpenses.filter(e => e.month === currentMonth);

    const categories = {};
    let total = 0;

    monthExpenses.forEach(tx => {
      const cat = tx.category || "General";
      const eff = this.calculateEffectiveAmount(tx);
      categories[cat] = (categories[cat] || 0) + eff;
      total += eff;
    });

    const breakdown = Object.keys(categories).map(cat => ({
      category: cat,
      amount: categories[cat],
      percentage: total > 0 ? ((categories[cat] / total) * 100).toFixed(1) : 0
    }));

    return { total, breakdown };
  },

  // Parse any date string / serial to YYYY-MM-DD
  parseToISODate(dateStr) {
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
  },

  // Format any date to DD Mon YY (e.g. 26 Aug 26, 02 Sep 26)
  formatDisplayDate(dateStr) {
    if (!dateStr) return '';
    dateStr = String(dateStr).trim();
    
    // If Month + Year header e.g. "Aug 2026"
    if (/^[A-Za-z]{3,9}\s+\d{4}$/.test(dateStr)) return dateStr;

    const iso = this.parseToISODate(dateStr);
    if (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso)) {
      const [y, m, d] = iso.split('-');
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const mName = months[parseInt(m, 10) - 1] || m;
      return `${d} ${mName} ${y.slice(2)}`;
    }
    return dateStr;
  }
};

// Export to window
window.ExpenseCalculator = ExpenseCalculator;
window.formatDisplayDate = (d) => ExpenseCalculator.formatDisplayDate(d);
window.parseToISODate = (d) => ExpenseCalculator.parseToISODate(d);
