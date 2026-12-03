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
    "#pb-modal .pb-msg.err{color:var(--red,#B85450);}" +
    "#pb-modal .pb-msg.ok{color:var(--ok,#2F7A4F);}" +
    "@media (max-width:480px){#pb-modal .pb-row .row-2{grid-template-columns:1fr;}}";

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
    cur = { id: Number(requestId), opts: opts || {}, data: null };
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

  function billHtml(b) {
    var isPdf = b.mime_type === "application/pdf";
    return '<div class="pb-bill" data-bill="' + b.id + '">' +
      '<div class="pb-top"><span>' + esc(b.description) + "</span><span>" + money(b.bill_amount) + "</span></div>" +
      '<div class="pb-meta">Bill date: ' + dmy(b.bill_date) + " · " + (isPdf ? "PDF" : "Image") + " · " + esc(b.original_name) + " (" + size(b.file_size) + ")</div>" +
      (b.remarks ? '<div class="pb-meta">Remarks: ' + esc(b.remarks) + "</div>" : "") +
      '<div class="pb-meta">Uploaded ' + esc(String(b.uploaded_at || "").slice(0, 16)) + "</div>" +
      '<div class="pb-acts"><button type="button" class="btn-small" data-pb-preview="' + b.id + '">Preview</button>' +
      '<button type="button" class="btn-small" data-pb-download="' + b.id + '">Download</button></div>' +
      '<div class="pb-preview hidden" id="pb-prev-' + b.id + '"></div></div>';
  }

  function rowHtml(n) {
    return '<div class="pb-row" data-row="' + n + '">' +
      '<div class="pb-row-head"><span>Bill ' + n + "</span>" +
      '<button type="button" class="btn-small" data-pb-remove="' + n + '" style="margin-top:0;">Remove</button></div>' +
      '<label>Bill file (PDF, JPG, JPEG or PNG, up to 10 MB)</label>' +
      '<input type="file" class="pb-file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png">' +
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
      html += '<div class="pb-sec">Upload actual expense bills</div>' +
        '<div id="pb-rows">' + rowHtml(1) + "</div>" +
        '<div class="pb-acts"><button type="button" class="btn-small" id="pb-add">+ Add another bill</button>' +
        '<button type="button" class="btn-primary" id="pb-upload" style="width:auto;margin:0;">Upload</button></div>' +
        '<p class="pb-msg hidden" id="pb-msg"></p>';
    }

    html += '<div class="pb-sec">Uploaded bills (' + d.bills.length + ")</div>";
    html += d.bills.length
      ? d.bills.map(billHtml).join("") + '<div class="pb-total">Total of bills: ' + money(d.total) + "</div>"
      : '<div class="pb-empty">' + EMPTY + "</div>";
    el.querySelector("#pb-body").innerHTML = html;
    if (msg) setMsg(msg, "ok");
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
    if (b.hasAttribute("data-pb-remove")) {
      var row = b.closest(".pb-row"), rows = el.querySelectorAll("#pb-rows .pb-row");
      if (rows.length > 1) row.parentNode.removeChild(row);
      else row.outerHTML = rowHtml(rowSeq = 1);
      return;
    }
    if (b.hasAttribute("data-pb-preview")) { preview(Number(b.getAttribute("data-pb-preview")), b); return; }
    if (b.hasAttribute("data-pb-download")) { download(Number(b.getAttribute("data-pb-download")), b); }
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
    var f = row.querySelector(".pb-file").files[0];
    var amt = row.querySelector(".pb-amt").value.trim(), date = row.querySelector(".pb-date").value;
    var desc = row.querySelector(".pb-desc").value.trim();
    if (!f) return "Choose the bill file.";
    var ext = (f.name.split(".").pop() || "").toLowerCase();
    if (!TYPES[ext]) return "Only PDF, JPG, JPEG and PNG files can be uploaded.";
    if (f.size > MAX_BYTES) return "The file is too large (10 MB at most).";
    if (!f.size) return "The file is empty.";
    if (!(Number(amt) > 0)) return "Enter the bill amount (more than 0).";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return "Enter the bill date.";
    if (date > today()) return "The bill date cannot be in the future.";
    if (!desc) return "Enter a description of the bill.";
    return "";
  }

  var busy = false;
  function upload(btn) {
    if (busy) return;
    var rows = Array.prototype.slice.call(el.querySelectorAll("#pb-rows .pb-row"));
    var bad = 0;
    rows.forEach(function (row) { var err = checkRow(row); rowError(row, err); if (err) bad++; });
    if (bad) { setMsg("Please correct the highlighted bill" + (bad === 1 ? "" : "s") + ".", "err"); return; }
    busy = true; btn.disabled = true; btn.textContent = "Uploading…"; setMsg("", "");
    var mine = cur, done = 0, failed = 0;
    var chain = Promise.resolve();
    rows.forEach(function (row) {
      chain = chain.then(function () {
        if (cur !== mine) return;
        var fd = new FormData();
        fd.append("request_id", String(mine.id));
        fd.append("bill", row.querySelector(".pb-file").files[0]);
        fd.append("bill_amount", row.querySelector(".pb-amt").value.trim());
        fd.append("bill_date", row.querySelector(".pb-date").value);
        fd.append("description", row.querySelector(".pb-desc").value.trim());
        fd.append("remarks", row.querySelector(".pb-rem").value.trim());
        return call("upload_advance_paid_bill.php", { method: "POST", body: fd }).then(function () {
          done++;
          row.parentNode.removeChild(row);   // uploaded: only failed bills stay in the form
        }, function (e) { failed++; rowError(row, e.message); });
      });
    });
    chain.then(function () {
      busy = false;
      if (cur !== mine) return;
      btn.disabled = false; btn.textContent = "Upload";
      if (done && mine.opts.onChange) { try { mine.opts.onChange(); } catch (e) { /* list refresh only */ } }
      if (!failed) { load(done + " bill" + (done === 1 ? "" : "s") + " uploaded successfully."); return; }
      setMsg((done ? done + " uploaded, " : "") + failed + " could not be uploaded — see the message under each bill.", "err");
      if (done) {   // refresh the uploaded list but keep the failed rows in the form
        var keep = el.querySelector("#pb-rows");
        call("get_advance_paid_bills.php?request_id=" + encodeURIComponent(mine.id)).then(function (d) {
          if (cur !== mine) return;
          mine.data = d;
          var m = el.querySelector("#pb-msg").textContent;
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
