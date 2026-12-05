/* =====================================================================
   View Expense Form — Team Expenses → Paid (approvers: Gajanan)

   window.SRExpenseForm.open(requestId, { api, fileUrl })
     api(path)     -> Promise of the server's JSON (logbook-tasks.js srApi)
     fileUrl(path) -> absolute URL of a stored attachment

   A read-only statement of ONE Advance Expense Request, built only from what
   the server has saved for that request, through two existing endpoints:
     * api/get_advance_request.php?id=  the request itself (employee, trip,
       Flight / Train / Bus, Boarding & Lodging, Local Travelling, the saved
       subtotals and total), its tickets ("attachments") and Boarding &
       Lodging / Local Travelling bills ("bills"), approvals and payment;
     * api/get_expense_report.php?id=   the expenses drawn against it
       (date-wise) and their total.
     * api/get_advance_settlement.php?request_id=  its settlement: advance
       issued, the employee's total actual spend (entered in Upload Bills),
       the remaining balance / outstanding amount and where it was carried.
   Every answer must name the same request id, or nothing from it is shown.
   It writes nothing, and is separate from "View All Bills" (paid-bills.js):
   the bills uploaded after payment are not read here (only their count).

   Actions: Close, Download PDF (html2pdf, A4), Print (A4, same layout).
   ===================================================================== */
(function () {
  "use strict";
  if (window.SRExpenseForm) return;

  var PDF_LIB = [
    "https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js",
    "https://cdn.jsdelivr.net/npm/html2pdf.js@0.10.1/dist/html2pdf.bundle.min.js",
  ];
  var SELF_SRC = (document.currentScript && document.currentScript.src) || "";
  var DASH = "—";

  // ---------------- formatting ----------------
  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function num(v) { var x = Number(v); return isFinite(x) ? x : 0; }
  function has(v) { return v != null && String(v).trim() !== ""; }
  function txt(v) { return has(v) ? esc(String(v).trim()) : DASH; }
  function money(v) {
    var x = num(v), s = Math.abs(x).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return (x < 0 ? "−" : "") + "₹" + s;
  }
  function moneyOrDash(v) { return num(v) ? money(v) : DASH; }
  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function fmtDate(v) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || ""));
    return m && +m[2] >= 1 && +m[2] <= 12 ? m[3] + " " + MON[+m[2] - 1] + " " + m[1] : txt(v);
  }
  function fmtDateTime(v) {
    var m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(String(v || ""));
    return m ? fmtDate(v) + ", " + m[4] + ":" + m[5] : fmtDate(v);
  }
  function tripDays(a, b) {
    var x = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(a || "")), y = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(b || ""));
    if (!x || !y) return null;
    var d = Math.round((Date.UTC(+y[1], +y[2] - 1, +y[3]) - Date.UTC(+x[1], +x[2] - 1, +x[3])) / 86400000) + 1;
    return d > 0 ? d : null;
  }
  function cap(s) { s = String(s || ""); return s.charAt(0).toUpperCase() + s.slice(1); }

  // ---------------- icons (inline, stroke) ----------------
  function ic(d) {
    return '<svg class="ef-ic" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + "</svg>";
  }
  var I = {
    user: ic('<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>'),
    route: ic('<circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M8 19h7a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h7"/>'),
    wallet: ic('<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M16 14.5h2"/>'),
    plane: ic('<path d="M10.5 13.5 3 11l1.5-1.5 7 1L16 6c1-1 3-1.5 3.5-1S19 7.5 18 8.5L13.5 13l1 7L13 21.5l-2.5-7.5"/>'),
    train: ic('<rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 11h14M9 21l1.5-4M15 21l-1.5-4"/><circle cx="9" cy="14" r=".8"/><circle cx="15" cy="14" r=".8"/>'),
    bus: ic('<rect x="4" y="3" width="16" height="15" rx="2.5"/><path d="M4 10h16M7 21v-3M17 21v-3"/><circle cx="8" cy="14" r=".8"/><circle cx="16" cy="14" r=".8"/>'),
    bed: ic('<path d="M3 18V7M3 14h18v4M21 14v-2a3 3 0 0 0-3-3h-7v5"/><circle cx="7" cy="11" r="1.6"/>'),
    car: ic('<path d="M5 16l1.5-5A2 2 0 0 1 8.4 9.5h7.2a2 2 0 0 1 1.9 1.5L19 16"/><rect x="3" y="15" width="18" height="4" rx="1.5"/><circle cx="7.5" cy="19" r="1.2"/><circle cx="16.5" cy="19" r="1.2"/>'),
    list: ic('<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r=".9"/><circle cx="4.5" cy="12" r=".9"/><circle cx="4.5" cy="18" r=".9"/>'),
    check: ic('<path d="M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>'),
    file: ic('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>'),
    close: ic('<path d="M6 6l12 12M18 6L6 18"/>'),
    down: ic('<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>'),
    print: ic('<path d="M7 9V4h10v5"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v6H7z"/>'),
  };

  // ---------------- statement ----------------
  function badge(kind, label) { return '<span class="ef-badge ef-' + kind + '">' + esc(label) + "</span>"; }
  function decisionBadge(d) {
    return d === "approved" ? badge("ok", "Approved") : d === "rejected" ? badge("bad", "Rejected") : badge("warn", "Pending");
  }
  function kv(label, value, cls) {
    return '<div class="ef-kv' + (cls ? " " + cls : "") + '"><span class="ef-k">' + esc(label) + '</span><span class="ef-v">' + value + "</span></div>";
  }
  function section(icon, title, body, sub) {
    return '<section class="ef-sec"><div class="ef-sec-h ef-avoid">' + icon + "<h2>" + esc(title) + "</h2>" +
      (sub ? '<span class="ef-sec-sub">' + sub + "</span>" : "") + "</div>" + body + "</section>";
  }
  function files(list, fileUrl, label) {
    if (!list.length) return '<span class="ef-none">No files uploaded</span>';
    return list.map(function (a, i) {
      var p = String(a.file_path || ""), ext = (/\.([a-z0-9]+)(\?|$)/i.exec(p) || [])[1] || "";
      var name = a.file_name || (label + (list.length > 1 ? " " + (i + 1) : ""));
      return '<a class="ef-file" href="' + esc(fileUrl(p)) + '" target="_blank" rel="noopener">' + I.file +
        "<span>" + esc(name) + "</span>" + (ext ? "<em>" + esc(ext.toUpperCase()) + "</em>" : "") + "</a>";
    }).join("");
  }

  // Expense rows of the report sorted into the request's categories
  // (Boarding / Lodging / Travelling); whatever is not clearly one of them is
  // Miscellaneous, so the categories always add up to the report's total.
  var CAT = [
    ["boarding", /board|food|meal|breakfast|lunch|dinner/i],
    ["lodging", /lodg|stay|hotel|room|accommodation/i],
    ["travel", /travel|car\b|bike|taxi|cab|auto|bus|train|flight|air|fuel|petrol|diesel|\bkm\b|vehicle|toll|parking|metro|rail/i],
  ];
  function rowRejected(x) { return /reject/i.test(String(x.status || x.payment_status || "")); }
  function catOf(x) {
    var s = (x.category || "") + " " + (x.category ? "" : (x.description || "")), hit = null;
    for (var i = 0; i < CAT.length; i++) {
      if (CAT[i][1].test(s)) { if (hit) return "misc"; hit = CAT[i][0]; }
    }
    return hit || "misc";
  }

  function entriesLabel(list) {
    var rej = list.filter(rowRejected).length, n = list.length - rej;
    return n + " entr" + (n === 1 ? "y" : "ies") + (rej ? " \u00B7 " + rej + " rejected, not counted" : "");
  }

  function build(req, rep, fileUrl, st) {
    var a = req.approval || {}, paid = a.paid || null;
    var set = st && st.settlement ? st.settlement : null;   // api/get_advance_settlement.php
    var settled = !!(set && set.paid && set.actual_spend != null);
    var expenses = rep && Array.isArray(rep.expenses) ? rep.expenses : null;
    var actual = rep ? num(rep.expenses_total) : null;
    var received = paid ? num(paid.amount) : 0;
    var requested = num(req.total_advance_requested);
    var balance = actual == null ? null : received - actual;
    var payable = actual == null ? null : Math.max(0, actual - received);
    var days = tripDays(req.date_from, req.date_to);
    var company = (rep && rep.company && rep.company.name) || "";

    // ---- header
    var approvalLabel = a.final_label || cap(req.status) || DASH;
    var apprKind = /reject/i.test(approvalLabel) || req.status === "rejected" || a.final_status === "rejected" ? "bad" : (a.final_status === "fully_approved" || a.final_status === "legacy_approved" || paid ? "ok" : "warn");
    // approval on its own (payment is shown separately)
    var apprText = apprKind === "bad" ? "Rejected" : apprKind === "ok" ? "Approved" : approvalLabel;
    var head = '<header class="ef-head ef-avoid">' +
      '<div class="ef-head-l"><div class="ef-eyebrow">' + (company ? esc(company) + " · " : "") + "Advance Expense Request &amp; Settlement</div>" +
        "<h1>" + txt(req.employee_name) + "</h1>" +
        '<div class="ef-head-purpose">' + txt(req.purpose_of_travel) + "</div>" +
        '<div class="ef-head-route">' + I.route + "<span>" + txt(req.travel_from) + " → " + txt(req.travel_to) + "</span>" +
          "<span class=\"ef-dot\">·</span><span>" + fmtDate(req.date_from) + " – " + fmtDate(req.date_to) + (days ? " (" + days + " day" + (days === 1 ? "" : "s") + ")" : "") + "</span></div></div>" +
      '<div class="ef-head-r"><div class="ef-reqno-k">Request ID</div><div class="ef-reqno">' + txt(req.request_no) + "</div>" +
        '<div class="ef-head-badges">' + badge(apprKind, apprText) + (paid ? badge("ok", "Paid" + (paid.on ? " · " + fmtDate(paid.on) : "")) : badge("warn", "Not paid")) + "</div>" +
        '<div class="ef-head-date">Form date ' + fmtDate(req.created_at) + "</div></div>" +
      "</header>";

    // ---- summary cards
    var balLabel, balKind;
    if (balance == null) { balLabel = "Not available"; balKind = "muted"; }
    else if (Math.abs(balance) < 0.005) { balLabel = "Fully settled"; balKind = "ok"; }
    else if (balance > 0) { balLabel = money(balance) + " to be returned by employee"; balKind = "warn"; }
    else { balLabel = money(-balance) + " payable to employee"; balKind = "bad"; }
    var cin = set ? num(set.carried_in) : 0;
    var cards = settled ? settleCards() : '<div class="ef-kpis ef-avoid">' +
      kpi("blue", "Advance Requested", money(requested), "Total estimate") +
      kpi(paid ? "green" : "grey", "Advance Received", paid ? money(received) : money(0), paid ? "Paid " + fmtDate(paid.on) : "Not paid yet") +
      kpi("navy", "Total Actual Expenses", actual == null ? DASH : money(actual), expenses ? entriesLabel(expenses) : "Not available") +
      kpi(balKind === "bad" ? "red" : balKind === "warn" ? "amber" : balKind === "ok" ? "green" : "grey", "Balance (Advance − Actual)", balance == null ? DASH : money(balance), balLabel) +
      kpi(payable ? "red" : "green", "Payable to Employee", payable == null ? DASH : money(payable), payable ? "Due to employee" : (payable == null ? "Not available" : "Nothing due")) +
      "</div>";
    function kpi(tone, label, value, sub) {
      return '<div class="ef-kpi ef-t-' + tone + '"><div class="ef-kpi-k">' + esc(label) + '</div><div class="ef-kpi-v">' + value + '</div><div class="ef-kpi-s">' + esc(sub) + "</div></div>";
    }
    // Once the employee has entered the total actual spend: the settlement's figures.
    function settleCards() {
      var b = num(set.balance), fwd = carriedText();
      var kind = b > 0.005 ? "green" : b < -0.005 ? "red" : "green";
      return '<div class="ef-kpis ef-avoid">' +
        kpi("blue", "Advance Requested", money(requested), cin ? "Travel " + money(set.travel_total) + (cin > 0 ? " − leftover " : " + overspent ") + money(Math.abs(cin)) : "Total estimate") +
        kpi("green", "Advance Issued", money(set.advance_issued), set.paid_on ? "Paid " + fmtDate(set.paid_on) : "Paid") +
        kpi("navy", "Total Actual Expenses", money(set.actual_spend), "Entered by the employee") +
        kpi(kind, b < -0.005 ? "Outstanding Amount" : "Remaining Balance", money(Math.abs(b)), b > 0.005 ? "Leftover with the employee" : b < -0.005 ? "Overspent by the employee" : "Fully settled") +
        kpi(Math.abs(b) < 0.005 ? "grey" : kind, "Balance Carried Forward", Math.abs(b) < 0.005 ? DASH : signedMoney(b), fwd) +
        "</div>";
    }
    function signedMoney(v) { v = num(v); return (v > 0.005 ? "+" : v < -0.005 ? "−" : "") + money(Math.abs(v)); }
    function carriedText() {
      var out = set.carried_out_list || [], open = num(set.open_balance);
      var parts = out.map(function (c) { return "to " + c.request_no + " (" + c.state_label + ")"; });
      if (Math.abs(open) >= 0.005) parts.push((out.length ? signedMoney(open) + " " : "") + "to the employee's next request");
      return parts.length ? parts.join("; ") : "Nothing to carry forward";
    }

    // ---- A. employee & trip
    var emp = '<div class="ef-card ef-info ef-avoid"><div class="ef-grid">' +
      kv("Employee Name", txt(req.employee_name)) + kv("Employee ID / Code", txt(req.employee_code)) +
      kv("Designation", txt(req.designation)) + kv("Department", txt(req.department)) +
      kv("Purpose of Travel", txt(req.purpose_of_travel), "ef-wide") +
      kv("Travel From", txt(req.travel_from)) + kv("Travel To", txt(req.travel_to)) +
      kv("Trip Start Date", fmtDate(req.date_from)) + kv("Trip End Date", fmtDate(req.date_to)) +
      kv("Total Days", days ? String(days) : DASH) + kv("Form Date", fmtDate(req.created_at)) +
      "</div></div>";

    // ---- B. financial summary: requested breakdown + estimate vs actual
    var breakdown = '<div class="ef-card ef-avoid"><h3>Advance requested</h3><table class="ef-t ef-t-kv"><tbody>' +
      "<tr><td>Out-station Travelling</td><td class=\"ef-r\">" + money(req.outstation_subtotal) + "</td></tr>" +
      "<tr><td>Boarding &amp; Lodging</td><td class=\"ef-r\">" + money(req.boarding_subtotal) + "</td></tr>" +
      "<tr><td>Local Travelling Allowance</td><td class=\"ef-r\">" + money(req.local_travel_subtotal) + "</td></tr>" +
      (cin ? (set.carried_in_list || []).map(function (c) {
        return '<tr><td class="' + (c.amount > 0 ? "ef-pos" : "ef-neg") + '">Previous ' + (c.amount > 0 ? "Leftover" : "Overspent") + " Adjustment" +
          '<span class="ef-small">from ' + esc(c.request_no) + '</span></td><td class="ef-r ' + (c.amount > 0 ? "ef-pos" : "ef-neg") + '">' + (c.amount > 0 ? "−" : "+") + money(Math.abs(c.amount)) + "</td></tr>";
      }).join("") : "") +
      '<tr class="ef-total"><td>' + (cin ? "Net Advance Requested" : "Total Advance Requested") + '</td><td class="ef-r">' + money(requested) + "</td></tr></tbody></table></div>";
    var est = { boarding: num(req.food_amount), lodging: num(req.lodging_amount), travel: num(req.outstation_subtotal) + num(req.local_travel_subtotal), misc: 0 };
    var act = null;
    if (expenses && actual != null) {
      act = { boarding: 0, lodging: 0, travel: 0, misc: 0 };
      expenses.forEach(function (x) { if (!rowRejected(x)) act[catOf(x)] += num(x.amount); });
      var known = act.boarding + act.lodging + act.travel;
      if (known <= actual + 0.005) act.misc = actual - known;
    }
    var catRows = [["boarding", "Boarding (Food & Meals)"], ["lodging", "Lodging (Stay)"], ["travel", "Travelling"], ["misc", "Miscellaneous"]];
    var estTotal = 0, actTotal = 0;
    var vs = '<div class="ef-card ef-avoid"><h3>Estimate vs actual</h3><div class="ef-scroll"><table class="ef-t"><thead><tr><th>Category</th><th class="ef-r">Estimated</th><th class="ef-r">Actual</th><th class="ef-r">Variance</th></tr></thead><tbody>' +
      catRows.map(function (c) {
        var e = est[c[0]], x = act ? act[c[0]] : null;
        estTotal += e; if (x != null) actTotal += x;
        var v = x == null ? null : x - e;
        return "<tr><td>" + esc(c[1]) + '</td><td class="ef-r">' + moneyOrDash(e) + '</td><td class="ef-r">' + (x == null ? DASH : moneyOrDash(x)) +
          '</td><td class="ef-r' + (v > 0.005 ? " ef-neg" : "") + '">' + (v == null || (!e && !x) ? DASH : money(v)) + "</td></tr>";
      }).join("") +
      '<tr class="ef-total"><td>Total</td><td class="ef-r">' + money(estTotal) + '</td><td class="ef-r">' + (act ? money(actTotal) : DASH) +
        '</td><td class="ef-r' + (act && actTotal - estTotal > 0.005 ? " ef-neg" : "") + '">' + (act ? money(actTotal - estTotal) : DASH) + "</td></tr>" +
      "</tbody></table></div>" + (rep ? "" : '<p class="ef-note">The expenses drawn against this request could not be loaded, so actual figures are not shown.</p>') + "</div>";
    // Expense settlement (separate from View All Bills: only the bills' count is shown)
    var settleBox = "";
    if (set) {
      var sb = set.balance == null ? null : num(set.balance), bills = st.bills || {};
      var tone = sb == null ? "" : sb > 0.005 ? " ef-pos" : sb < -0.005 ? " ef-neg" : "";
      settleBox = '<div class="ef-card ef-avoid ef-settle"><h3>Expense settlement</h3><table class="ef-t ef-t-kv"><tbody>' +
        '<tr><td>Advance Requested</td><td class="ef-r">' + money(set.advance_requested) + "</td></tr>" +
        (cin ? "<tr><td>Previous balance adjusted in this request" + '<span class="ef-small">' + (set.carried_in_list || []).map(function (c) {
          return esc(c.request_no) + ": " + (c.amount > 0 ? "leftover " : "overspent ") + money(Math.abs(c.amount));
        }).join("; ") + '</span></td><td class="ef-r ' + (cin > 0 ? "ef-pos" : "ef-neg") + '">' + signedMoney(cin) + "</td></tr>" : "") +
        "<tr><td>Advance Issued</td><td class=\"ef-r\">" + (set.paid ? money(set.advance_issued) + (set.paid_on ? '<span class="ef-small">' + fmtDate(set.paid_on) + "</span>" : "") : "Not paid yet") + "</td></tr>" +
        "<tr><td>Total Actual Expenses<span class=\"ef-small\">Entered by the employee in Upload Bills" + (set.settlement_updated_at ? " · updated " + esc(fmtDateTime(set.settlement_updated_at)) : "") + "</span></td>" +
          '<td class="ef-r">' + (set.actual_spend == null ? "Not entered yet" : money(set.actual_spend)) + "</td></tr>" +
        '<tr class="ef-total"><td class="' + tone.trim() + '">' + (sb != null && sb < -0.005 ? "Outstanding Amount (overspent)" : "Remaining Balance" + (sb != null && sb > 0.005 ? " (leftover)" : "")) +
          (cin ? '<span class="ef-small">Advance issued ' + signedMoney(cin) + " previous balance − actual expenses</span>" : '<span class="ef-small">Advance issued − actual expenses</span>') + "</td>" +
          '<td class="ef-r' + tone + '">' + (sb == null ? DASH : Math.abs(sb) < 0.005 ? money(0) + " · settled" : signedMoney(sb)) + "</td></tr>" +
        (sb != null ? "<tr><td>Balance carried forward</td><td class=\"ef-r\">" + esc(carriedText()) + "</td></tr>" : "") +
        "<tr><td>Expense bills uploaded</td><td class=\"ef-r\">" + num(bills.bills) + " bill" + (num(bills.bills) === 1 ? "" : "s") +
          (num(bills.files) !== num(bills.bills) ? " · " + num(bills.files) + " files" : "") + '<span class="ef-small">See View All Bills</span></td></tr>' +
        "</tbody></table></div>";
    }
    var fin = cards + settleBox + '<div class="ef-two">' + breakdown + vs + "</div>";

    // ---- C. out-station travelling
    var atts = Array.isArray(req.attachments) ? req.attachments : [];
    var modes = [["flight", "Flight", I.plane], ["train", "Train", I.train], ["bus", "Bus", I.bus]].filter(function (m) {
      var s = m[0];
      return has(req[s + "_ticket_no"]) || has(req[s + "_from"]) || has(req[s + "_to"]) || has(req[s + "_class"]) || num(req[s + "_amount"]) > 0 ||
        atts.some(function (x) { return x.section === s; });
    });
    var travel = modes.length ? '<div class="ef-modes">' + modes.map(function (m) {
      var s = m[0];
      return '<div class="ef-card ef-mode ef-avoid"><div class="ef-mode-h">' + m[2] + "<strong>" + m[1] + '</strong><span class="ef-mode-amt">' + money(req[s + "_amount"]) + "</span></div>" +
        '<div class="ef-mode-route">' + txt(req[s + "_from"]) + " <span>→</span> " + txt(req[s + "_to"]) + "</div>" +
        '<div class="ef-grid ef-grid-3">' + kv("Ticket / Fare No.", txt(req[s + "_ticket_no"])) + kv("Class / Category", txt(req[s + "_class"])) + kv("Actual Amount", money(req[s + "_amount"])) + "</div>" +
        '<div class="ef-files"><span class="ef-k">Ticket attachments</span>' + files(atts.filter(function (x) { return x.section === s; }), fileUrl, "Ticket") + "</div></div>";
    }).join("") + "</div>" : '<p class="ef-empty">No out-station travel in this request.</p>';
    travel += '<div class="ef-subtotal ef-avoid"><span>Out-station Travelling subtotal</span><strong>' + money(req.outstation_subtotal) + "</strong></div>";

    // ---- D. boarding & lodging
    var bills = Array.isArray(req.bills) ? req.bills : [];
    var bl = '<div class="ef-card ef-avoid"><div class="ef-grid ef-grid-4">' +
      kv("Designation", txt(req.designation)) + kv("Daily Lodging Limit", money(req.daily_lodging_limit)) +
      kv("Daily Food Limit", money(req.daily_food_limit)) + kv("Outstation Days", has(req.days_boarding_lodging) ? esc(req.days_boarding_lodging) : DASH) +
      kv("Lodging Amount", money(req.lodging_amount)) + kv("Food Amount", money(req.food_amount)) + "</div>" +
      '<div class="ef-files"><span class="ef-k">Boarding &amp; Lodging bills</span>' + files(bills.filter(function (b) { return b.section === "boarding_lodging"; }), fileUrl, "Bill") + "</div>" +
      '<div class="ef-subtotal"><span>Boarding &amp; Lodging subtotal</span><strong>' + money(req.boarding_subtotal) + "</strong></div></div>";

    // ---- E. local travelling
    var own = req.own_vehicle_used === "yes";
    var lt = '<div class="ef-card ef-avoid"><div class="ef-grid ef-grid-4">' +
      kv("TA Per Day", money(req.ta_per_day)) + kv("TA Days", has(req.days_local_travel) ? esc(req.days_local_travel) : DASH) +
      kv("TA Amount", money(req.ta_amount)) +
      kv("Own Vehicle Used", own ? badge("info", "Yes") + ' <span class="ef-small">' + esc(num(req.km_travelled)) + " km × " + money(req.own_vehicle_rate) + " = " + money(req.own_vehicle_amount) + "</span>" : "No") +
      kv("Taxi Total", money(req.taxi_amount)) + kv("Rented Vehicle Total", money(req.rented_amount)) + kv("Auto Total", money(req.auto_amount)) +
      kv("Local Travelling Notes", txt(req.local_travel_note), "ef-wide") + "</div>" +
      '<div class="ef-files"><span class="ef-k">Local Travelling bills</span>' + files(bills.filter(function (b) { return b.section === "local_travel"; }), fileUrl, "Bill") + "</div>" +
      '<div class="ef-subtotal"><span>Local Travelling subtotal</span><strong>' + money(req.local_travel_subtotal) + "</strong></div></div>";

    // ---- F. date-wise / task-wise expenses
    var dw;
    if (!expenses) dw = '<p class="ef-empty">The expenses drawn against this request could not be loaded.</p>';
    else if (!expenses.length) dw = '<p class="ef-empty">No date-wise expenses have been recorded against this request.</p>';
    else {
      dw = '<div class="ef-scroll"><table class="ef-t ef-t-dw"><thead><tr><th>Sr.</th><th>Date</th><th>Task / Activity</th><th>Category</th><th>Description / Details</th>' +
        '<th class="ef-r">Estimated</th><th class="ef-r">Actual</th><th class="ef-r">Variance</th><th>Bill / Receipt No.</th><th>Notes / Remarks</th></tr></thead><tbody>' +
        expenses.map(function (x, i) {
          var e = x.estimated_amount != null && x.estimated_amount !== "" ? num(x.estimated_amount) : null, amt = num(x.amount);
          var st = String(x.status || ""), rej = rowRejected(x);
          var stKind = rej ? "bad" : /paid|approv/i.test(st) ? "ok" : "warn";
          return '<tr class="ef-avoid' + (rej ? " ef-rej" : "") + '"><td>' + (i + 1) + '</td><td class="ef-nowrap">' + fmtDate(x.date || x.expense_date) + "</td><td>" + txt(x.task || x.activity || x.purpose) +
            "</td><td>" + txt(x.category) + "</td><td>" + txt(x.description) + '</td><td class="ef-r">' + (e == null ? DASH : money(e)) +
            '</td><td class="ef-r">' + money(amt) + '</td><td class="ef-r">' + (e == null ? DASH : money(amt - e)) + "</td><td>" + txt(x.bill_no || x.receipt_no) +
            "</td><td>" + (has(x.notes || x.remarks) ? txt(x.notes || x.remarks) + "<br>" : "") + (st ? badge(stKind, cap(st) + (x.status_by ? " · " + x.status_by : "")) : DASH) + "</td></tr>";
        }).join("") +
        '<tr class="ef-total"><td colspan="6">Total actual expenses (excl. rejected)</td><td class="ef-r">' + money(actual) + "</td><td colspan=\"3\"></td></tr>" +
        "</tbody></table></div>";
    }

    // ---- G. approval & payment
    var slots = Array.isArray(a.approvals) ? a.approvals : [];
    var key = function (v) { return String(v || "").toLowerCase().replace(/^(mr|mrs|ms|dr)\.?\s+/, "").replace(/[^a-z0-9]/g, ""); };
    var mk = key(req.reporting_manager);
    var mgrSlot = mk ? slots.filter(function (x) { return key(x.label) === mk || key(x.by) === mk; })[0] : null;
    var appr = '<div class="ef-two">' +
      '<div class="ef-card ef-avoid"><h3>Approvals</h3>' +
        '<div class="ef-step"><div class="ef-step-k">Employee (submitted)</div><div class="ef-step-v">' + txt(req.employee_name) + '<span class="ef-small">Submitted electronically · ' + fmtDateTime(req.created_at) + "</span></div>" + badge("info", "Submitted") + "</div>" +
        '<div class="ef-step"><div class="ef-step-k">Reporting Manager</div><div class="ef-step-v">' + txt(req.reporting_manager) +
          (mgrSlot ? '<span class="ef-small">' + (mgrSlot.at ? fmtDateTime(mgrSlot.at) : "Not decided yet") + "</span>" : '<span class="ef-small">No separate approval recorded</span>') +
          "</div>" + (mgrSlot ? decisionBadge(mgrSlot.decision) : "") + "</div>" +
        slots.map(function (x) {
          return '<div class="ef-step"><div class="ef-step-k">' + esc(x.label || "Approver") + (x.required ? "" : " (optional)") + '</div><div class="ef-step-v">' + txt(x.by || (x.decision !== "pending" ? x.label : "")) +
            '<span class="ef-small">' + (x.at ? fmtDateTime(x.at) : "Not decided yet") + (x.remarks ? " · “" + esc(x.remarks) + "”" : "") + "</span></div>" + decisionBadge(x.decision) + "</div>";
        }).join("") +
        '<div class="ef-step ef-step-final"><div class="ef-step-k">Approval status</div><div class="ef-step-v">' + esc(apprText) +
          (a.fully_approved_at ? '<span class="ef-small">Fully approved · ' + fmtDateTime(a.fully_approved_at) + "</span>" : "") + "</div>" + badge(apprKind, apprKind === "ok" ? "Approved" : apprKind === "bad" ? "Rejected" : "Pending") + "</div>" +
      "</div>" +
      '<div class="ef-card ef-avoid"><h3>Accounts / Finance — Payment</h3>' +
        (paid ? '<div class="ef-paybox"><span>Amount paid</span><strong>' + money(paid.amount) + "</strong>" + badge("ok", "Paid") + "</div>" : '<div class="ef-paybox ef-paybox-warn"><span>Payment</span><strong>Not paid</strong>' + badge("warn", "Pending") + "</div>") +
        '<div class="ef-grid ef-grid-2">' +
          kv("Payment Status", paid ? "Paid" : "Not paid") + kv("Payment Date", paid ? fmtDate(paid.on) : DASH) +
          kv("Payment Mode", paid ? txt(paid.mode) : DASH) + kv("Payment Reference", paid ? txt(paid.ref) : DASH) +
          kv("Marked as Paid By", paid ? txt(paid.by) : DASH) + kv("Recorded On", paid ? fmtDateTime(paid.at) : DASH) +
        "</div></div>" +
      "</div>";

    var foot = '<footer class="ef-foot">Generated from the Sales Report on ' + esc(fmtDateTime(nowStamp())) + " · " + txt(req.request_no) + " · Figures are as saved against this request.</footer>";

    return '<div class="efd">' + head +
      section(I.wallet, "Financial Summary", fin) +
      section(I.user, "Employee & Trip Details", emp) +
      section(I.plane, "Out-station Travelling", travel, modes.length ? esc(modes.map(function (m) { return m[1]; }).join(" · ")) : "") +
      section(I.bed, "Boarding & Lodging", bl) +
      section(I.car, "Local Travelling Allowance", lt) +
      section(I.list, "Date-wise / Task-wise Expenses", dw, expenses && expenses.length ? expenses.length + " entr" + (expenses.length === 1 ? "y" : "ies") : "") +
      section(I.check, "Approval & Payment", appr) +
      foot + "</div>";
  }
  function nowStamp() {
    var d = new Date(), p = function (x) { return (x < 10 ? "0" : "") + x; };
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes());
  }

  // ---------------- styles (document + viewer) ----------------
  var DOC_CSS =
    ".efd{--n:#0f2747;--b:#1d4ed8;--bl:#eef4fc;--ln:#dfe6f0;--ink:#1e293b;--mu:#64748b;--g:#15803d;--gb:#e7f6ec;--a:#b45309;--ab:#fdf3e1;--r:#b91c1c;--rb:#fdecec;--gr:#f5f7fa;" +
      "font-family:'IBM Plex Sans','Segoe UI',Roboto,Arial,sans-serif;color:var(--ink);font-size:13px;line-height:1.45;background:#fff;text-align:left;}" +
    ".efd *{box-sizing:border-box;}" +
    ".efd h1,.efd h2,.efd h3{margin:0;font-family:inherit;letter-spacing:0;text-transform:none;font-style:normal;}" +
    ".efd a{color:inherit;}" +
    ".efd .ef-ic{width:16px;height:16px;flex:none;vertical-align:-3px;}" +
    ".efd .ef-head{display:flex;justify-content:space-between;gap:18px;flex-wrap:wrap;background:linear-gradient(120deg,#0f2747 0%,#173a6b 100%);color:#fff;border-radius:12px;padding:20px 22px;}" +
    ".efd .ef-head-l{flex:1 1 320px;min-width:0;}" +
    ".efd .ef-eyebrow{font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:#a9c1e6;font-weight:600;}" +
    ".efd .ef-head h1{font-size:23px;font-weight:700;margin:4px 0 2px;color:#fff;line-height:1.2;}" +
    ".efd .ef-head-purpose{font-size:14px;color:#dbe7f8;margin-bottom:8px;word-break:break-word;}" +
    ".efd .ef-head-route{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:12.5px;color:#cfdcf1;}" +
    ".efd .ef-dot{opacity:.6;}" +
    ".efd .ef-head-r{text-align:right;flex:0 0 auto;}" +
    ".efd .ef-reqno-k{font-size:10.5px;letter-spacing:.06em;text-transform:uppercase;color:#a9c1e6;}" +
    ".efd .ef-reqno{font-size:19px;font-weight:700;font-family:'IBM Plex Mono',Consolas,monospace;color:#fff;}" +
    ".efd .ef-head-badges{display:flex;gap:6px;justify-content:flex-end;flex-wrap:wrap;margin:8px 0 6px;}" +
    ".efd .ef-head-date{font-size:12px;color:#cfdcf1;}" +
    ".efd .ef-badge{display:inline-block;padding:2px 9px;border-radius:999px;font-size:11.5px;font-weight:600;line-height:1.6;white-space:nowrap;border:1px solid transparent;}" +
    ".efd .ef-ok{background:var(--gb);color:var(--g);border-color:#bfe5cc;}" +
    ".efd .ef-warn{background:var(--ab);color:var(--a);border-color:#f3d9a8;}" +
    ".efd .ef-bad{background:var(--rb);color:var(--r);border-color:#f5c2c2;}" +
    ".efd .ef-info{background:var(--bl);}" +
    ".efd .ef-badge.ef-info{color:var(--b);border-color:#c9daf6;}" +
    ".efd .ef-sec{margin-top:20px;}" +
    ".efd .ef-sec-h{display:flex;align-items:center;gap:8px;color:var(--b);border-bottom:2px solid #e3ebf7;padding-bottom:6px;margin-bottom:10px;}" +
    ".efd .ef-sec-h h2{font-size:14.5px;font-weight:700;color:var(--n);}" +
    ".efd .ef-sec-sub{margin-left:auto;font-size:12px;color:var(--mu);}" +
    ".efd .ef-card{border:1px solid var(--ln);border-radius:10px;padding:14px;background:#fff;}" +
    ".efd .ef-card h3{font-size:12px;font-weight:700;color:var(--mu);text-transform:uppercase;letter-spacing:.05em;margin-bottom:8px;}" +
    ".efd .ef-card.ef-info{background:var(--bl);border-color:#d6e3f6;}" +
    ".efd .ef-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px 18px;}" +
    ".efd .ef-grid-2{grid-template-columns:repeat(2,minmax(0,1fr));}" +
    ".efd .ef-grid-3{grid-template-columns:repeat(3,minmax(0,1fr));}" +
    ".efd .ef-grid-4{grid-template-columns:repeat(4,minmax(0,1fr));}" +
    ".efd .ef-kv{display:flex;flex-direction:column;min-width:0;}" +
    ".efd .ef-kv.ef-wide{grid-column:1/-1;}" +
    ".efd .ef-k{font-size:11px;color:var(--mu);font-weight:500;text-transform:uppercase;letter-spacing:.04em;}" +
    ".efd .ef-v{font-size:13.5px;font-weight:600;color:var(--ink);word-break:break-word;}" +
    ".efd .ef-small{display:block;font-size:11.5px;color:var(--mu);font-weight:400;}" +
    ".efd .ef-kv .ef-small{display:inline;}" +
    ".efd .ef-kpis{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px;margin-bottom:12px;}" +
    ".efd .ef-kpi{border:1px solid var(--ln);border-radius:10px;padding:12px 12px 10px;border-top:4px solid var(--b);background:#fff;min-width:0;}" +
    ".efd .ef-kpi-k{font-size:11px;color:var(--mu);font-weight:600;text-transform:uppercase;letter-spacing:.04em;}" +
    ".efd .ef-kpi-v{font-size:19px;font-weight:700;margin:4px 0 2px;color:var(--n);font-variant-numeric:tabular-nums;white-space:nowrap;}" +
    ".efd .ef-kpi-s{font-size:11.5px;color:var(--mu);}" +
    ".efd .ef-t-blue{border-top-color:#1d4ed8;background:#f5f8fe;}" +
    ".efd .ef-t-navy{border-top-color:#0f2747;}" +
    ".efd .ef-t-green{border-top-color:#15803d;background:#f3fbf6;}.efd .ef-t-green .ef-kpi-v{color:#15803d;}" +
    ".efd .ef-t-amber{border-top-color:#d97706;background:#fffaf0;}.efd .ef-t-amber .ef-kpi-v{color:#b45309;}" +
    ".efd .ef-t-red{border-top-color:#b91c1c;background:#fff6f6;}.efd .ef-t-red .ef-kpi-v{color:#b91c1c;}" +
    ".efd .ef-t-grey{border-top-color:#94a3b8;background:var(--gr);}" +
    ".efd .ef-two{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;}" +
    ".efd .ef-scroll{overflow-x:auto;-webkit-overflow-scrolling:touch;}" +
    ".efd .ef-t{width:100%;border-collapse:collapse;font-size:12.5px;margin:0;background:transparent;}" +
    ".efd .ef-t th{background:#f1f5fb;color:var(--n);font-weight:600;font-size:11.5px;text-align:left;padding:7px 8px;border-bottom:1px solid var(--ln);white-space:nowrap;}" +
    ".efd .ef-t td{padding:7px 8px;border-bottom:1px solid #edf1f6;vertical-align:top;color:var(--ink);}" +
    ".efd .ef-t .ef-r{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap;}" +
    ".efd .ef-t .ef-nowrap{white-space:nowrap;}" +
    ".efd .ef-t .ef-neg{color:var(--r);}" +
    ".efd .ef-t .ef-pos{color:var(--g);}" +
    ".efd .ef-settle{margin-bottom:12px;}.efd .ef-settle .ef-t-kv td.ef-pos,.efd .ef-settle .ef-t-kv td.ef-neg{font-weight:700;}" +
    ".efd .ef-settle tr.ef-total td.ef-pos{color:var(--g);background:var(--gb);}.efd .ef-settle tr.ef-total td.ef-neg{color:var(--r);background:var(--rb);}" +
    ".efd .ef-t tr.ef-total td{font-weight:700;background:#eef4fc;color:var(--n);border-bottom:none;}" +
    ".efd .ef-t tr.ef-rej td{color:#94a3b8;}" +
    ".efd .ef-t-kv td:first-child{color:var(--mu);}" +
    ".efd .ef-t-dw{font-size:12px;min-width:860px;}" +
    ".efd .ef-t-dw td{word-break:break-word;}" +
    ".efd .ef-modes{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px;}" +
    ".efd .ef-mode-h{display:flex;align-items:center;gap:8px;color:var(--b);}" +
    ".efd .ef-mode-h strong{color:var(--n);font-size:14px;}" +
    ".efd .ef-mode-amt{margin-left:auto;font-weight:700;color:var(--n);font-variant-numeric:tabular-nums;}" +
    ".efd .ef-mode-route{font-size:15px;font-weight:600;margin:6px 0 10px;color:var(--ink);}" +
    ".efd .ef-mode-route span{color:var(--b);}" +
    ".efd .ef-files{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:12px;padding-top:10px;border-top:1px dashed var(--ln);}" +
    ".efd .ef-files .ef-k{width:100%;}" +
    ".efd .ef-file{display:inline-flex;align-items:center;gap:5px;border:1px solid #c9daf6;background:#f5f8fe;color:var(--b);border-radius:7px;padding:3px 8px;font-size:12px;font-weight:600;text-decoration:none;max-width:100%;}" +
    ".efd .ef-file span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:220px;}" +
    ".efd .ef-file em{font-style:normal;font-size:10px;color:var(--mu);}" +
    ".efd .ef-none{font-size:12px;color:var(--mu);}" +
    ".efd .ef-subtotal{display:flex;justify-content:space-between;align-items:center;margin-top:12px;padding:9px 12px;border-radius:8px;background:#eef4fc;color:var(--n);font-size:13px;}" +
    ".efd .ef-subtotal strong{font-size:15px;font-variant-numeric:tabular-nums;}" +
    ".efd .ef-empty{margin:0;padding:12px 14px;border-radius:8px;background:var(--gr);color:var(--mu);font-size:12.5px;}" +
    ".efd .ef-note{margin:8px 0 0;font-size:11.5px;color:var(--a);}" +
    ".efd .ef-step{display:flex;align-items:flex-start;gap:10px;padding:8px 0;border-bottom:1px solid #edf1f6;}" +
    ".efd .ef-step:last-child{border-bottom:none;}" +
    ".efd .ef-step-k{flex:0 0 132px;font-size:11.5px;color:var(--mu);font-weight:600;padding-top:1px;}" +
    ".efd .ef-step-v{flex:1;min-width:0;font-weight:600;word-break:break-word;}" +
    ".efd .ef-step-final{background:#f6f9fd;margin:4px -8px 0;padding:8px;border-radius:8px;}" +
    ".efd .ef-paybox{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:8px;background:var(--gb);margin-bottom:12px;}" +
    ".efd .ef-paybox span{font-size:12px;color:var(--mu);}" +
    ".efd .ef-paybox strong{font-size:18px;color:var(--g);margin-right:auto;font-variant-numeric:tabular-nums;}" +
    ".efd .ef-paybox-warn{background:var(--ab);}.efd .ef-paybox-warn strong{color:var(--a);}" +
    ".efd .ef-foot{margin-top:22px;padding-top:10px;border-top:1px solid var(--ln);font-size:11px;color:var(--mu);text-align:center;}" +
    // narrow screens
    "@media (max-width:860px){.efd .ef-kpis{grid-template-columns:repeat(3,minmax(0,1fr));}.efd .ef-grid-4{grid-template-columns:repeat(2,minmax(0,1fr));}}" +
    "@media (max-width:640px){.efd{font-size:12.5px;}.efd .ef-head{padding:16px;}.efd .ef-head-r{text-align:left;}.efd .ef-head-badges{justify-content:flex-start;}" +
      ".efd .ef-head h1{font-size:20px;}.efd .ef-kpis{grid-template-columns:repeat(2,minmax(0,1fr));}.efd .ef-two{grid-template-columns:1fr;}" +
      ".efd .ef-grid-3,.efd .ef-grid-2{grid-template-columns:repeat(2,minmax(0,1fr));}.efd .ef-step-k{flex-basis:104px;}.efd .ef-kpi-v{font-size:17px;}}" +
    "@media (max-width:380px){.efd .ef-kpis,.efd .ef-grid-4,.efd .ef-grid-3,.efd .ef-grid-2{grid-template-columns:1fr;}}" +
    // print / PDF: fixed A4 layout, colours kept, sections not split where avoidable
    ".efd.ef-paper{width:186mm;font-size:11.5px;}" +
    ".efd.ef-paper .ef-kpis{grid-template-columns:repeat(5,minmax(0,1fr));}" +
    // cards one under another on paper: page-break spacers must not land inside a grid
    ".efd.ef-paper .ef-two,.efd.ef-paper .ef-modes{display:block;}.efd.ef-paper .ef-two>*,.efd.ef-paper .ef-modes>*{margin-bottom:10px;}" +
    ".efd.ef-paper .ef-grid-4{grid-template-columns:repeat(4,minmax(0,1fr));}.efd.ef-paper .ef-grid-3{grid-template-columns:repeat(3,minmax(0,1fr));}" +
    ".efd.ef-paper .ef-head-r{text-align:right;}.efd.ef-paper .ef-head-badges{justify-content:flex-end;}" +
    ".efd.ef-paper .ef-kpi-v{font-size:15.5px;}.efd.ef-paper .ef-t-dw{min-width:0;font-size:10px;}.efd.ef-paper .ef-t-dw th{white-space:normal;overflow-wrap:normal;}" +
    ".efd.ef-paper .ef-t-dw td,.efd.ef-paper .ef-t-dw th{padding:5px 4px;}.efd.ef-paper .ef-t-dw td{overflow-wrap:anywhere;}" +
    ".efd.ef-paper .ef-scroll{overflow:visible;}" +
    ".efd.ef-paper,.efd.ef-paper *{-webkit-print-color-adjust:exact;print-color-adjust:exact;}" +
    ".efd.ef-paper .ef-avoid,.efd.ef-paper tr{break-inside:avoid;page-break-inside:avoid;}" +
    ".efd.ef-paper .ef-sec-h{break-after:avoid;page-break-after:avoid;}" +
    ".efd.ef-paper thead{display:table-header-group;}";

  var VIEW_CSS =
    "#ef-modal{position:fixed;inset:0;z-index:470;background:rgba(15,23,42,.55);display:flex;align-items:stretch;justify-content:center;padding:18px;}" +
    "#ef-modal .ef-panel{background:#eef2f7;width:100%;max-width:1040px;display:flex;flex-direction:column;border-radius:14px;overflow:hidden;box-shadow:0 18px 50px rgba(15,23,42,.35);}" +
    "#ef-modal .ef-bar{display:flex;align-items:center;gap:8px;padding:10px 14px;background:#fff;border-bottom:1px solid #dfe6f0;flex-wrap:wrap;}" +
    "#ef-modal .ef-bar-t{font-weight:700;color:#0f2747;font-size:15px;margin-right:auto;font-family:'IBM Plex Sans','Segoe UI',Arial,sans-serif;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}" +
    "#ef-modal .ef-btn{display:inline-flex;align-items:center;gap:6px;border:1px solid #cbd5e1;background:#fff;color:#0f2747;border-radius:8px;padding:7px 12px;font:600 13px 'IBM Plex Sans','Segoe UI',Arial,sans-serif;cursor:pointer;line-height:1.2;}" +
    "#ef-modal .ef-btn:hover{background:#f1f5fb;}" +
    "#ef-modal .ef-btn:disabled{opacity:.55;cursor:default;}" +
    "#ef-modal .ef-btn-p{background:#0f2747;border-color:#0f2747;color:#fff;}#ef-modal .ef-btn-p:hover{background:#173a6b;}" +
    "#ef-modal .ef-btn .ef-ic{width:16px;height:16px;}" +
    "#ef-modal .ef-body{flex:1;overflow:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;padding:18px;}" +
    "#ef-modal .ef-sheet{background:#fff;max-width:980px;margin:0 auto;border-radius:12px;padding:22px;border:1px solid #dfe6f0;}" +
    "#ef-modal .ef-msg{padding:40px 16px;text-align:center;color:#64748b;font:14px 'IBM Plex Sans','Segoe UI',Arial,sans-serif;}" +
    "#ef-modal .ef-msg.ef-err{color:#b91c1c;}" +
    "#ef-modal .ef-status{font:12.5px 'IBM Plex Sans','Segoe UI',Arial,sans-serif;color:#64748b;width:100%;}" +
    "#ef-modal .ef-status:empty{display:none;}" +
    "@media (max-width:640px){#ef-modal{padding:0;}#ef-modal .ef-panel{border-radius:0;}#ef-modal .ef-body{padding:10px;}#ef-modal .ef-sheet{padding:12px;border-radius:10px;}" +
      "#ef-modal .ef-btn{padding:7px 9px;}#ef-modal .ef-btn-l{display:none;}#ef-modal .ef-bar-t{width:100%;margin:0 0 4px;}}" +
    "body.ef-lock{overflow:hidden !important;}";

  function injectCss() {
    if (document.getElementById("ef-css")) return;
    var st = document.createElement("style");
    st.id = "ef-css";
    st.textContent = DOC_CSS + VIEW_CSS;
    document.head.appendChild(st);
  }
  function fontsHref() {
    return /\/assets\/js\/[^/]+$/.test(SELF_SRC.split("?")[0]) ? SELF_SRC.split("?")[0].replace(/\/assets\/js\/[^/]+$/, "/assets/css/fonts.css") : "";
  }

  // ---------------- PDF & print ----------------
  var pdfLib = null;
  function loadPdfLib() {
    if (window.html2pdf) return Promise.resolve(window.html2pdf);
    if (pdfLib) return pdfLib;
    pdfLib = PDF_LIB.reduce(function (p, src) {
      return p.catch(function () {
        return new Promise(function (res, rej) {
          var s = document.createElement("script");
          s.src = src;
          s.onload = function () { window.html2pdf ? res(window.html2pdf) : rej(new Error("no html2pdf")); };
          s.onerror = function () { rej(new Error("load failed")); };
          document.head.appendChild(s);
        });
      });
    }, Promise.reject(new Error("start"))).catch(function () {
      pdfLib = null;
      throw new Error("Could not load the PDF tool — check your connection and try again.");
    });
    return pdfLib;
  }
  function fileName(req) { return "Expense_Form_" + String(req.request_no || req.id).replace(/[^A-Za-z0-9_-]+/g, "_") + ".pdf"; }

  function downloadPdf(cur, setStatus, btn) {
    btn.disabled = true;
    setStatus("Preparing PDF…");
    loadPdfLib().then(function (h2p) {
      var host = document.createElement("div");
      host.style.cssText = "position:fixed;left:-10000px;top:0;width:186mm;background:#fff;";
      host.innerHTML = cur.html.replace('<div class="efd">', '<div class="efd ef-paper">');
      document.body.appendChild(host);
      var el = host.firstChild;
      // the PDF renderer does not resolve currentColor in inline icons
      Array.prototype.forEach.call(el.querySelectorAll("svg.ef-ic"), function (svg) { svg.setAttribute("stroke", getComputedStyle(svg).color); });
      return h2p().set({
        margin: [12, 12, 12, 12],
        filename: fileName(cur.req),
        image: { type: "jpeg", quality: 0.96 },
        enableLinks: true,
        html2canvas: { scale: 2, useCORS: true, backgroundColor: "#ffffff", logging: false },
        jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
        pagebreak: { mode: ["css", "legacy"], avoid: [".ef-sec", ".ef-avoid", "tr"] },
      }).from(el).save().then(function () { document.body.removeChild(host); }, function (e) { document.body.removeChild(host); throw e; });
    }).then(function () { setStatus("PDF downloaded: " + fileName(cur.req)); }, function (e) {
      setStatus(e && e.message ? e.message : "Could not create the PDF. Please try again.", true);
    }).then(function () { btn.disabled = false; });
  }

  function printDoc(cur, setStatus) {
    var old = document.getElementById("ef-print-frame");
    if (old) old.parentNode.removeChild(old);
    var fr = document.createElement("iframe");
    fr.id = "ef-print-frame";
    fr.setAttribute("aria-hidden", "true");
    fr.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;";
    document.body.appendChild(fr);
    var fh = fontsHref();
    var html = '<!doctype html><html><head><meta charset="utf-8"><title>' + esc(fileName(cur.req).replace(/\.pdf$/, "")) + "</title>" +
      (fh ? '<link rel="stylesheet" href="' + esc(fh) + '">' : "") +
      "<style>@page{size:A4;margin:12mm}html,body{margin:0;background:#fff;}" + DOC_CSS + "</style></head><body>" +
      cur.html.replace('<div class="efd">', '<div class="efd ef-paper">') + "</body></html>";
    var w = fr.contentWindow, d = w.document;
    d.open(); d.write(html); d.close();
    var go = function () {
      try { w.focus(); w.print(); setStatus(""); }
      catch (e) { setStatus("Printing is blocked here. Use Download PDF instead.", true); }
    };
    // give the fonts a moment; print once
    var done = false, once = function () { if (!done) { done = true; go(); } };
    if (d.fonts && d.fonts.ready) d.fonts.ready.then(function () { setTimeout(once, 150); });
    setTimeout(once, 1200);
  }

  // ---------------- viewer ----------------
  var current = null;
  function close() {
    var m = document.getElementById("ef-modal");
    if (m) m.parentNode.removeChild(m);
    document.body.classList.remove("ef-lock");
    document.removeEventListener("keydown", onKey, true);
    current = null;
  }
  function onKey(e) { if (e.key === "Escape") { e.stopPropagation(); close(); } }

  function open(id, opts) {
    opts = opts || {};
    id = Number(id);
    var api = opts.api, fileUrl = opts.fileUrl || function (p) { return p; };
    if (!api || !id) return;
    injectCss();
    close();
    var m = document.createElement("div");
    m.id = "ef-modal";
    m.setAttribute("role", "dialog");
    m.setAttribute("aria-modal", "true");
    m.setAttribute("aria-label", "Expense form");
    m.innerHTML = '<div class="ef-panel"><div class="ef-bar"><div class="ef-bar-t">Expense Form' + (opts.requestNo ? " — " + esc(opts.requestNo) : "") + "</div>" +
      '<button type="button" class="ef-btn ef-btn-p" data-ef-pdf disabled>' + I.down + '<span class="ef-btn-l">Download PDF</span></button>' +
      '<button type="button" class="ef-btn" data-ef-print disabled>' + I.print + '<span class="ef-btn-l">Print</span></button>' +
      '<button type="button" class="ef-btn" data-ef-close>' + I.close + '<span class="ef-btn-l">Close</span></button>' +
      '<div class="ef-status" aria-live="polite"></div></div>' +
      '<div class="ef-body"><div class="ef-sheet"><div class="ef-msg">Loading the expense form…</div></div></div></div>';
    document.body.appendChild(m);
    document.body.classList.add("ef-lock");
    document.addEventListener("keydown", onKey, true);
    m.addEventListener("click", function (e) { if (e.target === m) close(); });
    var statusEl = m.querySelector(".ef-status");
    var setStatus = function (t, err) { statusEl.textContent = t || ""; statusEl.style.color = err ? "#b91c1c" : ""; };
    var pdfBtn = m.querySelector("[data-ef-pdf]"), printBtn = m.querySelector("[data-ef-print]");
    m.querySelector("[data-ef-close]").addEventListener("click", close);
    m.querySelector("[data-ef-close]").focus();
    pdfBtn.addEventListener("click", function () { if (current) downloadPdf(current, setStatus, pdfBtn); });
    printBtn.addEventListener("click", function () { if (current) printDoc(current, setStatus); });

    var token = {};
    m.__efToken = token;
    Promise.all([
      api("get_advance_request.php?id=" + id),
      api("get_expense_report.php?id=" + id).catch(function () { return null; }),
      api("get_advance_settlement.php?request_id=" + id).catch(function () { return null; }),
    ]).then(function (res) {
      if (!document.body.contains(m) || m.__efToken !== token) return;
      var req = res[0] && res[0].request;
      if (!req || Number(req.id) !== id) throw new Error("The expense form for this request could not be found.");
      var rep = res[1];
      // only the same request's report; never another one's figures
      if (rep && (!rep.request || Number(rep.request.id) !== id)) rep = null;
      var st = res[2];
      if (st && (!st.settlement || Number(st.settlement.request_id) !== id)) st = null;
      var html = build(req, rep, fileUrl, st);
      current = { req: req, html: html };
      m.querySelector(".ef-sheet").innerHTML = html;
      m.querySelector(".ef-bar-t").textContent = "Expense Form — " + (req.request_no || "") + (req.employee_name ? " · " + req.employee_name : "");
      pdfBtn.disabled = false; printBtn.disabled = false;
    }).catch(function (e) {
      if (!document.body.contains(m)) return;
      m.querySelector(".ef-sheet").innerHTML = '<div class="ef-msg ef-err">' + esc(e && e.message ? e.message : "Could not load the expense form.") + "</div>";
    });
  }

  window.SRExpenseForm = { open: open, close: close, _build: build };
})();
