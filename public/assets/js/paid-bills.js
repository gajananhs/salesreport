/* Sales Reporter — expense bills uploaded AFTER an Advance Expense Request is Paid.
 *
 * One window, used from three places:
 *   - the employee's own request list: "Upload Bills" (upload + view their bills);
 *   - Sukanya's Home → Paid list: "View All Bills";
 *   - Gajanan's Expenses → Team Expenses (Paid): "View All Bills".
 * What each person may see or upload is decided by the server
 * (api/get_advance_paid_bills.php, upload_advance_paid_bill.php,
 * advance_paid_bill_file.php); this file only shows what it is given.
 *
 * Bills are fetched with the session token and shown from blob: URLs, so the
 * files are never publicly reachable.
 */
(function () {
  "use strict";

  var cfg = window.SR_CONFIG || {};
  var API = (cfg.SERVER || "") + "api/";
  var TYPES = { pdf: 1, jpg: 1, jpeg: 1, png: 1 };
  var MAX_BYTES = 10 * 1024 * 1024;
  var EMPTY = "No expense bills uploaded yet.";

  var CSS =
    "#pb-modal{z-index:460;}" +
    "#pb-modal .modal-card{max-width:720px;}" +
    "#pb-modal .pb-who{font-size:13px;color:var(--muted,#5b6b7f);margin:0 0 10px;line-height:1.45;}" +
    "#pb-modal .pb-who strong{color:var(--ink,#16243a);}" +
    "#pb-modal .pb-sec{font-size:14px;font-weight:700;margin:14px 0 8px;}" +
    "#pb-modal .pb-bill{border:1px solid var(--line,#dbe3ea);border-radius:12px;padding:10px 12px;margin-bottom:8px;background:var(--panel,#fff);}" +
    "#pb-modal .pb-top{display:flex;justify-content:space-between;gap:10px;font-weight:600;}" +
    "#pb-modal .pb-meta{font-size:12.5px;color:var(--muted,#5b6b7f);margin-top:3px;word-break:break-word;}" +
    "#pb-modal .pb-acts{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;}" +
    "#pb-modal .pb-acts .btn-small{margin-top:0;}" +
    "#pb-modal .pb-total{font-weight:700;text-align:right;margin:4px 2px 0;}" +
    "#pb-modal .pb-empty{padding:14px;text-align:center;border:1px dashed var(--line,#dbe3ea);border-radius:12px;color:var(--muted,#5b6b7f);}" +
    "#pb-modal .pb-preview{margin-top:8px;border:1px solid var(--line,#dbe3ea);border-radius:10px;overflow:hidden;background:#f5f7fa;}" +
    "#pb-modal .pb-preview img{display:block;max-width:100%;margin:0 auto;}" +
    "#pb-modal .pb-preview iframe{display:block;width:100%;height:65vh;border:0;background:#fff;}" +
    "#pb-modal .pb-row{border:1px solid var(--line,#dbe3ea);border-radius:12px;padding:10px 12px;margin-bottom:8px;}" +
    "#pb-modal .pb-row .row-2{display:grid;grid-template-columns:1fr 1fr;gap:8px;}" +
    "#pb-modal .pb-row label{display:block;font-size:12.5px;margin:6px 0 3px;}" +
    "#pb-modal .pb-row input{width:100%;box-sizing:border-box;}" +
    "#pb-modal .pb-row-head{display:flex;justify-content:space-between;align-items:center;font-weight:600;font-size:13px;}" +
    "#pb-modal .pb-row-err{color:var(--red,#B85450);font-size:12.5px;margin:6px 0 0;}" +
    "#pb-modal .pb-row-ok{color:var(--ok,#2F7A4F);font-size:12.5px;margin:6px 0 0;}" +
    "#pb-modal .pb-msg{font-size:13px;margin:8px 0 0;}" +
    "#pb-modal .pb-fileitem{border-top:1px dashed var(--line,#dbe3ea);margin-top:8px;padding-top:6px;}" +
    "#pb-modal .pb-sel{margin-top:6px;}" +
    "#pb-modal .pb-sel-head{font-size:12.5px;font-weight:600;margin:2px 0 4px;}" +
    "#pb-modal .pb-sel-item{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12.5px;padding:5px 8px;border:1px solid var(--line,#dbe3ea);border-radius:8px;margin-bottom:4px;}" +
    "#pb-modal .pb-sel-item .btn-small{margin-top:0;padding:3px 8px;}" +
    "#pb-modal .pb-sel-name{word-break:break-all;}" +
    "#pb-modal .pb-sel-size{color:var(--muted,#5b6b7f);}" +
    "#pb-modal .pb-st{font-weight:600;}#pb-modal .pb-st.ok{color:var(--ok,#2F7A4F);}#pb-modal .pb-st.err{color:var(--red,#B85450);}" +
    "#pb-modal .pb-prog{height:8px;background:var(--line,#dbe3ea);border-radius:6px;overflow:hidden;margin-top:8px;}" +
    "#pb-modal .pb-prog-bar{height:100%;width:0;background:var(--ok,#2F7A4F);transition:width .2s;}" +
    "#pb-modal .pb-msg.err{color:var(--red,#B85450);}" +
    "#pb-modal .pb-msg.ok{color:var(--ok,#2F7A4F);}" +
    "@media (max-width:480px){#pb-modal .pb-row .row-2{grid-template-columns:1fr;}}" +
    // Expense Settlement Details (Upload Bills only)
    "#pb-modal .pb-settle{border:1px solid var(--line,#dbe3ea);border-left:4px solid var(--deep-2,#1B4688);border-radius:12px;padding:10px 12px;margin:0 0 6px;background:#F8FAFD;}" +
    "#pb-modal .pb-settle.pos{border-left-color:#1E7B45;}#pb-modal .pb-settle.neg{border-left-color:var(--red,#B85450);}" +
    "#pb-modal .pb-settle .pb-sec{margin:0 0 8px;}" +
    "#pb-modal .pb-set-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;align-items:start;}" +
    "#pb-modal .pb-set-cell label,#pb-modal .pb-set-k{display:block;font-size:11.5px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--muted,#5b6b7f);margin:0 0 4px;}" +
    "#pb-modal .pb-set-ro,#pb-modal .pb-set-cell input{display:block;width:100%;box-sizing:border-box;height:38px;padding:0 10px;border:1px solid var(--line,#dbe3ea);border-radius:8px;font-size:15px;font-weight:700;font-variant-numeric:tabular-nums;line-height:36px;}" +
    "#pb-modal .pb-set-ro{background:#EEF2F8;color:#42506A;}" +
    "#pb-modal .pb-set-cell input{background:#fff;color:var(--ink,#16243a);}" +
    "#pb-modal .pb-set-cell input[aria-invalid=true]{border-color:var(--red,#B85450);}" +
    "#pb-modal .pb-set-bal{font-size:20px;font-weight:700;font-variant-numeric:tabular-nums;line-height:1.2;color:var(--ink,#16243a);}" +
    "#pb-modal .pb-set-badge{display:inline-block;margin-top:4px;padding:3px 10px;border-radius:999px;font-size:12px;font-weight:700;letter-spacing:.03em;background:#E2E9F4;color:#2E4A70;}" +
    "#pb-modal .pos .pb-set-bal{color:#1E7B45;}#pb-modal .neg .pb-set-bal{color:var(--red,#B85450);}" +
    "#pb-modal .pb-set-badge.pos{background:#D5EEDD;color:#155C33;}#pb-modal .pb-set-badge.neg{background:#F4DEDD;color:#8E3A36;}" +
    "#pb-modal .pb-set-note{font-size:12.5px;color:var(--muted,#5b6b7f);margin:6px 0 0;line-height:1.45;}" +
    "#pb-modal .pb-set-note b{color:var(--ink,#16243a);}" +
    "#pb-modal .pb-set-acts{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:8px;}" +
    "@media (max-width:560px){#pb-modal .pb-set-grid{grid-template-columns:1fr;}}" +
    // settlement report email status (Upload Bills only)
    "#pb-modal .pb-notify{display:flex;align-items:center;gap:8px 10px;flex-wrap:wrap;margin:10px 0 2px;padding:8px 10px;border:1px solid #D2DCEA;border-radius:8px;background:#EEF3FA;color:#2E4A70;font-size:12.5px;line-height:1.45;}" +
    "#pb-modal .pb-notify.ok{background:#E3F2E8;border-color:#B9DEC6;color:#155C33;}" +
    "#pb-modal .pb-notify.err{background:#F8E6E5;border-color:#E8C3C1;color:#8E3A36;}" +
    "#pb-modal .pb-notify.warn{background:#FFF4DC;border-color:#EFD9A6;color:#6F4D0E;}" +
    "#pb-modal .pb-notify-txt{flex:1 1 240px;}" +
    "#pb-modal .pb-notify .btn-small{margin-top:0;white-space:nowrap;}";

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function money(v) { return "₹" + (Number(v) || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function size(n) { n = Number(n) || 0; return n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB"; }
  function dmy(d) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || "")); return m ? m[3] + "-" + m[2] + "-" + m[1] : esc(d); }
  function today() { var d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); }
  function token() { try { return localStorage.getItem("sr_token") || ""; } catch (e) { return ""; } }

  function call(path, opts) {
    opts = opts || {};
    var headers = { "X-Session-Token": token() };
    if (opts.json) headers["Content-Type"] = "application/json";
    return fetch(API + path, { method: opts.method || "GET", headers: headers, body: opts.body }).then(function (res) {
      return res.json().catch(function () { throw new Error("Server returned an invalid response"); }).then(function (j) {
        if (!j || !j.ok) throw new Error((j && j.error) || "Request failed");
        return j;
      });
    });
  }
  function fileBlob(id, download) {
    return fetch(API + "advance_paid_bill_file.php?id=" + encodeURIComponent(id) + (download ? "&download=1" : ""), {
      headers: { "X-Session-Token": token() }
    }).then(function (res) {
      if (res.ok) return res.blob();
      return res.json().catch(function () { return {}; }).then(function (j) { throw new Error(j.error || "Could not open the bill"); });
    });
  }

  var el = null, cur = null, urls = [], lastFocus = null;

  function freeUrls() { urls.forEach(function (u) { URL.revokeObjectURL(u); }); urls = []; }

  function build() {
    if (el) return el;
    if (!document.getElementById("pb-css")) {
      var st = document.createElement("style");
      st.id = "pb-css"; st.textContent = CSS;
      document.head.appendChild(st);
    }
    el = document.createElement("div");
    el.className = "modal-overlay hidden";
    el.id = "pb-modal";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.setAttribute("aria-labelledby", "pb-title");
    el.innerHTML =
      '<div class="modal-card">' +
      '<div class="modal-header"><h3 id="pb-title">Expense Bills</h3>' +
      '<button type="button" class="modal-close" id="pb-close" aria-label="Close">&times;</button></div>' +
      '<div class="modal-body" id="pb-body"></div>' +
      '<div class="modal-footer"><button type="button" class="btn-small" id="pb-close2">Close</button></div></div>';
    document.body.appendChild(el);
    el.addEventListener("click", function (e) { if (e.target === el) close(); });
    el.querySelector("#pb-close").addEventListener("click", close);
    el.querySelector("#pb-close2").addEventListener("click", close);
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && el && !el.classList.contains("hidden")) close(); });
    el.querySelector("#pb-body").addEventListener("click", onBodyClick);
    el.querySelector("#pb-body").addEventListener("change", onBodyChange);
    el.querySelector("#pb-body").addEventListener("input", onSettleInput);
    return el;
  }

  function close() {
    if (!el) return;
    el.classList.add("hidden");
    el.querySelector("#pb-body").innerHTML = "";
    freeUrls();
    cur = null;
    if (lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch (e) { /* gone */ } }
  }

  /** Opens the window for one Advance Expense Request. opts.onChange: called after a bill is uploaded. */
  function open(requestId, opts) {
    build();
    lastFocus = document.activeElement;
    freeUrls();
    cur = { id: Number(requestId), opts: opts || {}, data: null, settle: null, settleErr: "", draft: null, notify: null, notifyBusy: false };
    el.querySelector("#pb-title").textContent = "Expense Bills";
    el.querySelector("#pb-body").innerHTML = '<p class="empty-note">Loading…</p>';
    el.classList.remove("hidden");
    el.querySelector("#pb-close").focus();
    load();
  }

  function load(msg) {
    var mine = cur;
    call("get_advance_paid_bills.php?request_id=" + encodeURIComponent(mine.id)).then(function (d) {
      if (cur !== mine) return;
      mine.data = d;
      render(msg);
    }).catch(function (e) {
      if (cur !== mine) return;
      el.querySelector("#pb-body").innerHTML = '<p class="pb-msg err">' + esc(e.message) + "</p>";
    });
  }

  function fileHtml(b) {
    var isPdf = b.mime_type === "application/pdf";
    return '<div class="pb-fileitem" data-file="' + b.id + '">' +
      '<div class="pb-meta"><strong>' + (isPdf ? "PDF" : "Image") + "</strong> · " + esc(b.original_name) + " (" + size(b.file_size) + ")</div>" +
      '<div class="pb-acts"><button type="button" class="btn-small" data-pb-preview="' + b.id + '">Preview</button>' +
      '<button type="button" class="btn-small" data-pb-download="' + b.id + '">Download</button></div>' +
      '<div class="pb-preview hidden" id="pb-prev-' + b.id + '"></div></div>';
  }
  // One card per bill; a bill uploaded with several files lists each file
  // (files of one upload share "batch"; older bills have one file each).
  function groupBills(bills) {
    var groups = [], byKey = {};
    bills.forEach(function (b) {
      var k = b.batch || ("id" + b.id);
      if (!byKey[k]) { byKey[k] = { first: b, files: [] }; groups.push(byKey[k]); }
      byKey[k].files.push(b);
    });
    return groups;
  }
  function billHtml(g) {
    var b = g.first, n = g.files.length;
    return '<div class="pb-bill" data-bill="' + b.id + '">' +
      '<div class="pb-top"><span>' + esc(b.description) + "</span><span>" + money(b.bill_amount) + "</span></div>" +
      '<div class="pb-meta">Bill date: ' + dmy(b.bill_date) + " · " + n + " file" + (n === 1 ? "" : "s") + "</div>" +
      (b.remarks ? '<div class="pb-meta">Remarks: ' + esc(b.remarks) + "</div>" : "") +
      '<div class="pb-meta">Uploaded ' + esc(String(b.uploaded_at || "").slice(0, 16)) + "</div>" +
      g.files.map(fileHtml).join("") + "</div>";
  }

  function rowHtml(n) {
    return '<div class="pb-row" data-row="' + n + '">' +
      '<div class="pb-row-head"><span>Bill ' + n + "</span>" +
      '<button type="button" class="btn-small" data-pb-remove="' + n + '" style="margin-top:0;">Remove</button></div>' +
      '<label>Bill files (PDF, JPG, JPEG or PNG, up to 10 MB each — you can choose several)</label>' +
      '<input type="file" class="pb-file" multiple accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png">' +
      '<div class="pb-sel"></div>' +
      '<div class="row-2"><div><label>Bill amount (₹)</label><input type="number" class="pb-amt" min="0.01" step="0.01" inputmode="decimal"></div>' +
      '<div><label>Bill date</label><input type="date" class="pb-date" max="' + today() + '"></div></div>' +
      '<label>Description</label><input type="text" class="pb-desc" maxlength="255" placeholder="e.g. Hotel stay, taxi fare">' +
      '<label>Remarks (optional)</label><input type="text" class="pb-rem" maxlength="500">' +
      '<p class="pb-row-err hidden"></p></div>';
  }

  var rowSeq = 0;
  function render(msg) {
    var d = cur.data, r = d.request;
    el.querySelector("#pb-title").textContent = d.can_upload ? "Upload Bills" : "View All Bills";
    var html = '<p class="pb-who">Request ID: <strong>' + esc(r.request_no) + "</strong> · Employee: <strong>" + esc(r.employee_name) + "</strong>" +
      (r.paid ? "<br>Advance paid" + (r.paid_amount != null ? ": " + money(r.paid_amount) : "") + (r.paid_on ? " on " + dmy(r.paid_on) : "") : "") + "</p>";

    if (d.can_upload) {
      rowSeq = 1;
      html += '<div class="pb-settle" id="pb-settle"><p class="empty-note">Loading the settlement…</p></div>';
      html += '<div class="pb-sec">Upload actual expense bills</div>' +
        '<div id="pb-rows">' + rowHtml(1) + "</div>" +
        '<div class="pb-acts"><button type="button" class="btn-small" id="pb-add">+ Add another bill</button>' +
        '<button type="button" class="btn-primary" id="pb-upload" style="width:auto;margin:0;">Upload</button></div>' +
        '<div class="pb-prog hidden" id="pb-prog"><div class="pb-prog-bar"></div></div>' +
        '<p class="pb-msg hidden" id="pb-msg"></p>';
    }

    var groups = groupBills(d.bills);
    html += '<div class="pb-sec">Uploaded bills (' + groups.length + (groups.length !== d.bills.length ? " · " + d.bills.length + " files" : "") + ")</div>";
    html += d.bills.length
      ? groups.map(billHtml).join("") + '<div class="pb-total">Total of bills: ' + money(d.total) + "</div>"
      : '<div class="pb-empty">' + EMPTY + "</div>";
    el.querySelector("#pb-body").innerHTML = html;
    if (msg) setMsg(msg, "ok");
    // render(msg) gets a message only after an upload in which every file was saved
    if (d.can_upload) { if (cur.settle || cur.settleErr) { drawSettle(); loadNotify(!!msg); } else loadSettle(); }
  }

  // ---- Expense Settlement Details (Upload Bills): the employee's TOTAL actual
  // spend against the advance issued. The server (api/save_advance_settlement.php)
  // checks the amount and works out the balance; this only previews it.
  function amt(v) {
    v = Math.abs(Math.round((Number(v) || 0) * 100) / 100);
    return "₹" + v.toLocaleString("en-IN", { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 });
  }
  function signed(v) { return (v > 0.005 ? "+" : v < -0.005 ? "−" : "") + amt(v); }
  function spendValue(raw) {
    raw = String(raw == null ? "" : raw).replace(/[,₹\s]/g, "");
    if (raw === "") return { empty: true };
    if (!/^\d{1,10}(\.\d{1,2})?$/.test(raw)) return { err: "Enter the total actual spend as an amount in rupees, e.g. 8000 or 8000.50." };
    var v = Math.round(parseFloat(raw) * 100) / 100;
    if (v > 10000000) return { err: "The total actual spend cannot be more than ₹1,00,00,000." };
    return { v: v };
  }
  function loadSettle() {
    var mine = cur;
    call("get_advance_settlement.php?request_id=" + encodeURIComponent(mine.id)).then(function (d) {
      if (cur !== mine) return;
      mine.settle = d.settlement; mine.canEdit = !!d.can_edit; mine.settleErr = "";
      drawSettle();
      loadNotify(false);
    }).catch(function (e) {
      if (cur !== mine) return;
      mine.settleErr = e.message || "Could not load the settlement.";
      drawSettle();
    });
  }
  function drawSettle(msg, kind) {
    var box = el.querySelector("#pb-settle");
    if (!box || !cur) return;
    var f = cur.settle;
    if (!f) {
      box.className = "pb-settle";
      box.innerHTML = '<div class="pb-sec">Expense Settlement Details</div><p class="pb-msg err">' + esc(cur.settleErr) +
        ' <button type="button" class="btn-small" id="pb-set-retry" style="margin-top:0;">Try again</button></p>';
      return;
    }
    var val = cur.draft != null ? cur.draft : (f.actual_spend == null ? "" : String(f.actual_spend));
    var hasIn = Math.abs(f.carried_in || 0) >= 0.005;
    var html = '<div class="pb-sec">Expense Settlement Details</div>' +
      '<div class="pb-set-grid">' +
      '<div class="pb-set-cell"><span class="pb-set-k">Advance Issued</span><div class="pb-set-ro" aria-readonly="true">' + amt(f.advance_issued) + "</div></div>" +
      '<div class="pb-set-cell"><label for="pb-set-spend">Total Actual Spend (₹)</label>' +
      '<input type="text" id="pb-set-spend" inputmode="decimal" autocomplete="off" maxlength="16" placeholder="e.g. 8000" value="' + esc(val) + '"' + (cur.canEdit ? "" : " disabled") + "></div>" +
      '<div class="pb-set-cell" aria-live="polite"><span class="pb-set-k">Balance</span><div class="pb-set-bal" id="pb-set-bal"></div><span class="pb-set-badge" id="pb-set-badge"></span></div>' +
      "</div>" +
      '<p class="pb-set-note">' + (hasIn
        ? "Balance = Advance Issued " + amt(f.advance_issued) + " + previous balance <b>" + signed(f.carried_in) + "</b> (" +
          f.carried_in_list.map(function (c) { return esc(c.request_no); }).join(", ") + ") − Total Actual Spend."
        : "Balance = Advance Issued − Total Actual Spend.") +
      " Enter the total actual amount spent for this request; you can update it later, e.g. after uploading more bills." +
      (cur.data && cur.data.bills && cur.data.bills.length ? " Total of the bills uploaded so far: <b>" + money(cur.data.total) + "</b>." : "") + "</p>" +
      '<p class="pb-set-note" id="pb-set-fwd"></p>';
    if (cur.canEdit) {
      html += '<div class="pb-set-acts"><button type="button" class="btn-primary" id="pb-set-save" style="width:auto;margin:0;">Save Actual Spend</button>' +
        '<span class="pb-msg hidden" id="pb-set-msg" style="margin:0;"></span></div>';
    }
    if (f.settlement_updated_at) html += '<p class="pb-set-note">Last saved: ' + esc(String(f.settlement_updated_at).slice(0, 16)) + "</p>";
    if (cur.canEdit) html += '<div class="pb-notify hidden" id="pb-notify" role="status" aria-live="polite"></div>';
    box.innerHTML = html;
    previewSettle();
    if (msg) setSettleMsg(msg, kind);
    drawNotify();
  }
  function previewSettle() {
    var f = cur && cur.settle, box = el.querySelector("#pb-settle");
    if (!f || !box) return;
    var input = el.querySelector("#pb-set-spend"), p = spendValue(input ? input.value : "");
    var bal = el.querySelector("#pb-set-bal"), badge = el.querySelector("#pb-set-badge"), fwd = el.querySelector("#pb-set-fwd");
    if (input) input.setAttribute("aria-invalid", p.err ? "true" : "false");
    var kind = "", b = null;
    if (p.empty) { bal.textContent = "—"; badge.textContent = "Enter the total actual spend"; }
    else if (p.err) { bal.textContent = "—"; badge.textContent = "Check the amount"; }
    else {
      b = Math.round(((Number(f.advance_issued) || 0) + (Number(f.carried_in) || 0) - p.v) * 100) / 100;
      kind = b > 0.005 ? "pos" : b < -0.005 ? "neg" : "";
      bal.textContent = kind ? signed(b) : "₹0";
      badge.textContent = kind === "pos" ? amt(b) + " LEFTOVER" : kind === "neg" ? amt(b) + " OVERSPENT" : "FULLY SETTLED";
    }
    box.className = "pb-settle" + (kind ? " " + kind : "");
    badge.className = "pb-set-badge" + (kind ? " " + kind : "");
    // where the balance goes: what was already carried into a later request, and the rest
    var lines = [];
    var out = f.carried_out_list || [], outSum = 0;
    out.forEach(function (c) {
      outSum += Number(c.amount) || 0;
      lines.push(signed(c.amount) + " already carried forward to <b>" + esc(c.request_no) + "</b> (" + esc(c.state_label) + ").");
    });
    if (b != null) {
      var open = Math.round((b - outSum) * 100) / 100;
      if (Math.abs(open) >= 0.005) {
        lines.push("<b>" + signed(open) + "</b> " + (open > 0 ? "leftover" : "overspent") + " will be " + (open > 0 ? "deducted from" : "added to") +
          " your next Advance Expense Request automatically" + (out.length ? " (in addition to the amount already carried forward)" : "") + ".");
      }
    }
    if (p.err) lines.unshift('<span style="color:var(--red,#B85450);">' + esc(p.err) + "</span>");
    fwd.innerHTML = lines.join("<br>");
    fwd.classList.toggle("hidden", !lines.length);
  }
  function onSettleInput(e) {
    if (!cur || !e.target || e.target.id !== "pb-set-spend") return;
    cur.draft = e.target.value;
    setSettleMsg("", "");
    previewSettle();
  }
  function setSettleMsg(text, kind) {
    var m = el.querySelector("#pb-set-msg");
    if (!m) return;
    m.textContent = text;
    m.className = "pb-msg" + (kind ? " " + kind : "") + (text ? "" : " hidden");
  }
  var settleBusy = false;
  function saveSettle(btn) {
    if (settleBusy || !cur || !cur.settle) return;
    var p = spendValue(el.querySelector("#pb-set-spend").value);
    if (p.empty) { setSettleMsg("Enter the total actual amount spent.", "err"); return; }
    if (p.err) { setSettleMsg(p.err, "err"); return; }
    settleBusy = true; btn.disabled = true; btn.textContent = "Saving…";
    var mine = cur;
    call("save_advance_settlement.php", { method: "POST", json: true, body: JSON.stringify({ request_id: mine.id, actual_spend: p.v.toFixed(2) }) }).then(function (j) {
      if (cur !== mine) return;
      mine.settle = j.settlement; mine.draft = null;
      drawSettle(j.message || "Actual spend saved.", "ok");
      if (mine.opts.onSettle) { try { mine.opts.onSettle(j.settlement); } catch (e) { /* list refresh only */ } }
      // saved: email the settlement report (the server sends each version once)
      if (mine.data && mine.data.bills && mine.data.bills.length) sendReport(); else loadNotify(false);
    }).catch(function (e) {
      if (cur !== mine) return;
      setSettleMsg(e.message, "err");
    }).then(function () {
      settleBusy = false;
      if (cur !== mine) return;
      var b2 = el.querySelector("#pb-set-save");
      if (b2) { b2.disabled = false; b2.textContent = "Save Actual Spend"; }
    });
  }

  // ---- Settlement report email (api/send_advance_settlement_mail.php): emailed to
  // Admin / Accounts after "Save Actual Spend" succeeds, and once automatically
  // when an upload completes a report that was never sent. This line says
  // whether it went out and offers Send / Retry; the server builds the report
  // from the saved records and sends each version once per recipient.
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function when(v) {
    var m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(String(v || ""));
    return m ? m[3] + " " + MONTHS[Number(m[2]) - 1] + " " + m[1] + ", " + m[4] + ":" + m[5] : String(v || "");
  }
  function names(a) { a = a || []; return a.length <= 1 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]; }
  function loadNotify(auto, msg, kind) {
    var mine = cur;
    if (!mine || !mine.canEdit) return;
    call("send_advance_settlement_mail.php?request_id=" + encodeURIComponent(mine.id)).then(function (j) {
      if (cur !== mine) return;
      mine.notify = j.status;
      if (auto && j.status && j.status.state === "not_sent" && j.status.can_send) { sendReport(); return; }
      drawNotify(msg, kind);
    }, function () {
      if (cur !== mine) return;
      mine.notify = null;
      drawNotify(msg, kind);
    });
  }
  function drawNotify(msg, kind) {
    var box = el && el.querySelector("#pb-notify");
    if (!box || !cur) return;
    var s = cur.notify, txt = "", k = "", act = "", label = "";
    if (cur.notifyBusy) { txt = "Emailing the settlement report to Admin & Accounts…"; }
    else if (s) {
      if (s.state === "sent") { txt = "✓ Settlement report emailed to " + names(s.sent_to) + " on " + when(s.sent_at) + "."; k = "ok"; }
      else if (s.state === "failed") {
        txt = "Your bills and actual spend are saved, but the settlement report could not be emailed to " + s.failed + " of " + s.total +
          " recipient" + (s.total === 1 ? "" : "s") + (s.sent_to && s.sent_to.length ? " (it was sent to " + names(s.sent_to) + ")" : "") + ".";
        k = "err"; act = "send"; label = "Retry sending";
      } else if (s.state === "outdated") {
        txt = "Your bills or actual spend changed after the settlement report was emailed on " + when(s.last_sent_at) +
          ". Saving the Total Actual Spend emails the updated report.";
        k = "warn"; act = "send"; label = "Send updated report";
      } else if (s.state === "sending") { txt = "The settlement report is being emailed right now."; act = "check"; label = "Check again"; }
      else if (s.state === "not_sent") { txt = "The settlement report has not been emailed yet."; k = "warn"; act = "send"; label = "Send settlement report"; }
      else { txt = "✉ The settlement report is emailed to Admin & Accounts once the Total Actual Spend is saved and at least one bill is uploaded."; }
    }
    if (msg && !cur.notifyBusy) { txt = msg; k = kind || k; }
    if (!txt) { box.className = "pb-notify hidden"; box.innerHTML = ""; return; }
    box.className = "pb-notify" + (k ? " " + k : "");
    box.innerHTML = '<span class="pb-notify-txt">' + esc(txt) + "</span>" +
      (act && !cur.notifyBusy ? '<button type="button" class="btn-small" id="pb-notify-send" data-act="' + act + '">' + esc(label) + "</button>" : "");
  }
  function sendReport() {
    var mine = cur;
    if (!mine || mine.notifyBusy) return;
    mine.notifyBusy = true;
    drawNotify();
    call("send_advance_settlement_mail.php", { method: "POST", json: true, body: JSON.stringify({ request_id: mine.id }) }).then(function (j) {
      mine.notifyBusy = false;
      if (cur !== mine) return;
      if (j.status) mine.notify = j.status;
      drawNotify(j.message || "Settlement report emailed.", "ok");
    }, function (e) {
      mine.notifyBusy = false;
      if (cur !== mine) return;
      loadNotify(false, e.message || "The settlement report could not be emailed. Please try again.", "err");
    });
  }

  function setMsg(text, kind) {
    var m = el.querySelector("#pb-msg");
    if (!m) return;
    m.textContent = text;
    m.className = "pb-msg" + (kind ? " " + kind : "") + (text ? "" : " hidden");
  }

  function onBodyClick(e) {
    var b = e.target.closest("button");
    if (!b || !cur) return;
    if (b.id === "pb-add") {
      rowSeq++;
      el.querySelector("#pb-rows").insertAdjacentHTML("beforeend", rowHtml(rowSeq));
      return;
    }
    if (b.id === "pb-upload") { upload(b); return; }
    if (b.id === "pb-set-save") { saveSettle(b); return; }
    if (b.id === "pb-notify-send") { if (b.getAttribute("data-act") === "check") loadNotify(false); else sendReport(); return; }
    if (b.id === "pb-set-retry") { cur.settleErr = ""; el.querySelector("#pb-settle").innerHTML = '<p class="empty-note">Loading the settlement…</p>'; loadSettle(); return; }
    if (b.hasAttribute("data-pb-unsel")) {
      if (busy) return;
      var r0 = b.closest(".pb-row");
      r0._files.splice(Number(b.getAttribute("data-pb-unsel")), 1);
      drawSel(r0);
      return;
    }
    if (b.hasAttribute("data-pb-remove")) {
      if (busy) return;
      var row = b.closest(".pb-row"), rows = el.querySelectorAll("#pb-rows .pb-row");
      if (rows.length > 1) row.parentNode.removeChild(row);
      else row.outerHTML = rowHtml(rowSeq = 1);
      return;
    }
    if (b.hasAttribute("data-pb-preview")) { preview(Number(b.getAttribute("data-pb-preview")), b); return; }
    if (b.hasAttribute("data-pb-download")) { download(Number(b.getAttribute("data-pb-download")), b); }
  }

  // ---- files chosen for a bill (kept on the row, so the picker can be used again to add more)
  var MAX_FILES = 20;
  function onBodyChange(e) {
    var input = e.target;
    if (!input.classList || !input.classList.contains("pb-file") || busy) return;
    var row = input.closest(".pb-row");
    row._files = row._files || [];
    var bad = [];
    Array.prototype.forEach.call(input.files || [], function (f) {
      var ext = (f.name.split(".").pop() || "").toLowerCase();
      var why = !TYPES[ext] ? "only PDF, JPG, JPEG and PNG files can be uploaded" : f.size > MAX_BYTES ? "larger than 10 MB" : !f.size ? "the file is empty" : "";
      if (why) { bad.push(f.name + ": " + why); return; }
      if (row._files.some(function (x) { return x.file.name === f.name && x.file.size === f.size && x.file.lastModified === f.lastModified; })) return;
      if (row._files.length >= MAX_FILES) { bad.push(f.name + ": " + MAX_FILES + " files per bill at most"); return; }
      row._files.push({ file: f, status: "" });
    });
    input.value = "";
    drawSel(row);
    rowError(row, bad.length ? "Not added — " + bad.join("; ") : "");
  }
  function drawSel(row) {
    var box = row.querySelector(".pb-sel"), list = row._files || [];
    box.innerHTML = list.length
      ? '<div class="pb-sel-head">' + list.length + " file" + (list.length === 1 ? "" : "s") + " selected" + (row._batch ? " (more files for this bill — already saved: " + row._saved + ")" : "") + "</div>" +
        list.map(function (x, i) {
          var st = x.status === "ok" ? '<span class="pb-st ok">✓ Uploaded</span>'
            : x.status === "up" ? '<span class="pb-st">Uploading…</span>'
            : x.status ? '<span class="pb-st err">✗ ' + esc(x.status) + "</span>" : "";
          return '<div class="pb-sel-item"><span class="pb-sel-name">' + esc(x.file.name) + ' <span class="pb-sel-size">(' + size(x.file.size) + ")</span> " + st + "</span>" +
            (x.status === "ok" || x.status === "up" ? "" : '<button type="button" class="btn-small" data-pb-unsel="' + i + '" aria-label="Remove ' + esc(x.file.name) + '">Remove</button>') + "</div>";
        }).join("")
      : "";
  }

  function findBill(id) { return (cur.data.bills || []).filter(function (x) { return x.id === id; })[0]; }

  function preview(id, btn) {
    var box = el.querySelector("#pb-prev-" + id), bill = findBill(id);
    if (!box || !bill) return;
    if (!box.classList.contains("hidden")) { box.classList.add("hidden"); box.innerHTML = ""; btn.textContent = "Preview"; return; }
    btn.disabled = true;
    var mine = cur;
    fileBlob(id, false).then(function (blob) {
      if (cur !== mine) return;
      var u = URL.createObjectURL(blob.type ? blob : new Blob([blob], { type: bill.mime_type }));
      urls.push(u);
      box.innerHTML = bill.mime_type === "application/pdf"
        ? '<iframe title="' + esc(bill.original_name) + '" src="' + u + '"></iframe>' +
          '<div class="pb-acts" style="padding:6px 8px;"><a class="btn-small" href="' + u + '" target="_blank" rel="noopener" style="margin-top:0;">Open in a new tab</a></div>'
        : '<img alt="' + esc(bill.description) + '" src="' + u + '">';
      box.classList.remove("hidden");
      btn.textContent = "Hide preview";
    }).catch(function (e) { window.alert(e.message); }).then(function () { btn.disabled = false; });
  }

  function download(id, btn) {
    var bill = findBill(id);
    if (!bill) return;
    btn.disabled = true;
    fileBlob(id, true).then(function (blob) {
      var u = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = u; a.download = bill.original_name || "bill";
      document.body.appendChild(a); a.click(); a.parentNode.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
    }).catch(function (e) { window.alert(e.message); }).then(function () { btn.disabled = false; });
  }

  function rowError(row, text) {
    var p = row.querySelector(".pb-row-err");
    p.textContent = text || "";
    p.classList.toggle("hidden", !text);
  }

  function checkRow(row) {
    var files = (row._files || []).filter(function (x) { return x.status !== "ok"; });
    if (!files.length) return "Choose the bill file(s).";
    if (row._batch) return "";   // more files for a bill already saved: its details are kept
    var amt = row.querySelector(".pb-amt").value.trim(), date = row.querySelector(".pb-date").value;
    var desc = row.querySelector(".pb-desc").value.trim();
    if (!(Number(amt) > 0)) return "Enter the bill amount (more than 0).";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return "Enter the bill date.";
    if (date > today()) return "The bill date cannot be in the future.";
    if (!desc) return "Enter a description of the bill.";
    return "";
  }

  // Sends one FormData with upload progress. Resolves with the JSON answer.
  function send(fd, onProgress) {
    return new Promise(function (resolve, reject) {
      var x = new XMLHttpRequest();
      x.open("POST", API + "upload_advance_paid_bill.php");
      x.setRequestHeader("X-Session-Token", token());
      x.upload.onprogress = function (ev) { if (ev.lengthComputable) onProgress(ev.loaded); };
      x.onload = function () {
        var j = null;
        try { j = JSON.parse(x.responseText); } catch (e) { j = null; }
        if (j && j.ok) { resolve(j); return; }
        reject(new Error((j && j.error) || (x.status === 413 ? "The upload is too large. Please upload fewer files at a time." : "Server returned an invalid response")));
      };
      x.onerror = function () { reject(new Error("Network error — the files were not sent. Please try again.")); };
      x.send(fd);
    });
  }
  // A bill's files go in as few requests as possible: at most 8 files and
  // 20 MB per request (the server's limits); the first creates the bill.
  function chunks(list) {
    var out = [], cur0 = [], bytes = 0;
    list.forEach(function (x) {
      if (cur0.length && (cur0.length >= 8 || bytes + x.file.size > 20 * 1024 * 1024)) { out.push(cur0); cur0 = []; bytes = 0; }
      cur0.push(x); bytes += x.file.size;
    });
    if (cur0.length) out.push(cur0);
    return out;
  }
  function setProgress(done, total) {
    var p = el.querySelector("#pb-prog");
    if (!p) return;
    p.classList.toggle("hidden", !total);
    p.firstChild.style.width = (total ? Math.min(100, Math.round(done * 100 / total)) : 0) + "%";
    p.setAttribute("aria-label", "Upload progress " + (total ? Math.round(done * 100 / total) : 0) + "%");
  }

  var busy = false;
  function upload(btn) {
    if (busy) return;
    var rows = Array.prototype.slice.call(el.querySelectorAll("#pb-rows .pb-row"));
    var bad = 0;
    rows.forEach(function (row) { var err = checkRow(row); rowError(row, err); if (err) bad++; });
    if (bad) { setMsg("Please correct the highlighted bill" + (bad === 1 ? "" : "s") + ".", "err"); return; }
    busy = true; btn.disabled = true; setMsg("", "");
    var mine = cur, done = 0, failed = 0, totalBytes = 0, sentBytes = 0, nFiles = 0;
    rows.forEach(function (row) { row._files.forEach(function (x) { if (x.status !== "ok") { totalBytes += x.file.size; nFiles++; } }); });
    setProgress(0, totalBytes);
    var chain = Promise.resolve();
    rows.forEach(function (row) {
      var todo = row._files.filter(function (x) { return x.status !== "ok"; });
      chunks(todo).forEach(function (part) {
        chain = chain.then(function () {
          if (cur !== mine) return;
          if (!row._batch && row._stop) { part.forEach(function (x) { x.status = row._stop; failed++; }); drawSel(row); return; }
          btn.textContent = "Uploading " + (done + failed + 1) + "–" + Math.min(nFiles, done + failed + part.length) + " of " + nFiles + "…";
          part.forEach(function (x) { x.status = "up"; }); drawSel(row);
          var fd = new FormData(), base = sentBytes, partBytes = 0;
          fd.append("request_id", String(mine.id));
          if (row._batch) fd.append("batch", row._batch);
          else {
            fd.append("bill_amount", row.querySelector(".pb-amt").value.trim());
            fd.append("bill_date", row.querySelector(".pb-date").value);
            fd.append("description", row.querySelector(".pb-desc").value.trim());
            fd.append("remarks", row.querySelector(".pb-rem").value.trim());
          }
          part.forEach(function (x) { fd.append("bills[]", x.file, x.file.name); partBytes += x.file.size; });
          return send(fd, function (n) { setProgress(base + Math.min(n, partBytes), totalBytes); }).then(function (j) {
            row._batch = j.batch || row._batch;
            row._saved = (row._saved || 0) + (j.bills || []).length;
            (j.bills || []).forEach(function (b) { if (part[b.index]) { part[b.index].status = "ok"; done++; } });
            (j.failed || []).forEach(function (f) { if (part[f.index]) { part[f.index].status = f.error; failed++; } });
          }, function (e) {
            // the whole request failed (nothing of it was saved): every file of it is marked
            part.forEach(function (x) { x.status = e.message; failed++; });
            if (!row._batch) row._stop = e.message;   // the bill's details were refused: its other files would be too
          }).then(function () { sentBytes = base + partBytes; setProgress(sentBytes, totalBytes); drawSel(row); });
        });
      });
    });
    chain.then(function () {
      busy = false;
      if (cur !== mine) return;
      btn.disabled = false; btn.textContent = "Upload";
      setProgress(0, 0);
      if (done && mine.opts.onChange) { try { mine.opts.onChange(); } catch (e) { /* list refresh only */ } }
      if (!failed) { load(done + " file" + (done === 1 ? "" : "s") + " uploaded successfully."); return; }
      // keep only what still has to be sent; uploaded files leave the form
      rows.forEach(function (row) {
        row._stop = "";
        row._files = row._files.filter(function (x) { return x.status !== "ok"; });
        if (!row._files.length && row.parentNode) row.parentNode.removeChild(row);
        else if (row._batch) { Array.prototype.forEach.call(row.querySelectorAll(".pb-amt,.pb-date,.pb-desc,.pb-rem"), function (i) { i.disabled = true; }); drawSel(row); }
      });
      var m = (done ? done + " file" + (done === 1 ? "" : "s") + " uploaded, " : "") + failed + " could not be uploaded — see the files marked ✗ (remove them or try again).";
      setMsg(m, "err");
      if (done) {   // refresh the uploaded list but keep the failed files in the form
        var keep = el.querySelector("#pb-rows");
        call("get_advance_paid_bills.php?request_id=" + encodeURIComponent(mine.id)).then(function (d) {
          if (cur !== mine) return;
          mine.data = d;
          render();
          el.querySelector("#pb-rows").replaceWith(keep);
          setMsg(m, "err");
        }).catch(function () { /* the form stays as it is */ });
      }
    });
  }

  window.SRPaidBills = { open: open };

  /* Standalone Sales Reporter (canaresonline.com/Salesreport…/): its own
   * app.js draws My Advance Requests without the Upload Bills button. Its
   * loader sets SR_PAID_BILLS_STANDALONE before loading this file; then the
   * button is added to the user's own Paid requests in that list. The list's
   * requests are read again from api/get_advance_requests.php (the same call
   * the list makes) so only requests the server reports as Paid and as this
   * user's get the button; the server checks again on every upload. */
  function standaloneHook() {
    var me = 0;
    try { me = Number((JSON.parse(localStorage.getItem("sr_user") || "null") || {}).id) || 0; } catch (e) { me = 0; }
    var cache = { at: 0, paid: null }, pending = null, timer = 0;
    function paidIds() {
      if (cache.paid && Date.now() - cache.at < 30000) return Promise.resolve(cache.paid);
      if (pending) return pending;
      pending = call("get_advance_requests.php").then(function (d) {
        try { me = Number((JSON.parse(localStorage.getItem("sr_user") || "null") || {}).id) || me; } catch (e) { /* keep */ }
        var ids = {};
        (d.requests || []).forEach(function (r) {
          if (r.approval && r.approval.paid && me && Number(r.user_id) === me) ids[String(r.id)] = true;
        });
        cache = { at: Date.now(), paid: ids };
        return ids;
      }).then(function (x) { pending = null; return x; }, function (e) { pending = null; throw e; });
      return pending;
    }
    function decorate() {
      var list = document.getElementById("adv-req-list");
      if (!list) return;
      var views = list.querySelectorAll("[data-adv-view]");
      if (!views.length || list.querySelector("[data-adv-bills]")) return;
      paidIds().then(function (ids) {
        Array.prototype.forEach.call(list.querySelectorAll("[data-adv-view]"), function (v) {
          var id = v.getAttribute("data-adv-view");
          if (!ids[id] || v.parentNode.querySelector("[data-adv-bills]")) return;
          var b = document.createElement("button");
          b.className = "btn-small";
          b.setAttribute("data-adv-bills", id);
          b.title = "Upload the actual expense bills for this paid request";
          b.textContent = "Upload Bills";
          b.addEventListener("click", function () { open(Number(id), { onChange: function () { cache.at = 0; } }); });
          v.insertAdjacentElement("afterend", b);
        });
      }).catch(function () { /* list stays as it is */ });
    }
    var obs = new MutationObserver(function () { clearTimeout(timer); timer = setTimeout(decorate, 150); });
    function watch() {
      var list = document.getElementById("adv-req-list");
      if (!list) { setTimeout(watch, 1000); return; }
      obs.observe(list, { childList: true });
      decorate();
    }
    watch();
  }
  if (window.SR_PAID_BILLS_STANDALONE) standaloneHook();
})();
