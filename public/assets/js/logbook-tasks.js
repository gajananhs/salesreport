/* ============================================================
   SALES REPORTER \u2014 Logbook tasks on the Task tab
   ------------------------------------------------------------
   Adds the Salesreport team's Logbook tasks (canaresonline.com/logbook)
   to the Task tab, and an Employee filter for GM / CEO.

   Loaded by every copy of the app \u2014 GitHub Pages, the server copy
   (canaresonline.com/Salesreport\u2026/index.php: one <script> line, see
   README) and canaresai.com's Sales Report \u2014 so they all show the same.

   How:
     * app.js loads the Task tab with api/get_tasks.php. This file wraps
       window.fetch and, for that call only, adds Logbook's tasks to the
       answer before app.js renders it. app.js itself is unchanged.
     * Logbook data: its own api/bootstrap.php (read-only; Logbook allows
       canaresonline.com and *.github.io), or SR_CONFIG.LOGBOOK_DATA when a
       host serves it itself (canaresai.com). Cached for 30 s, like Logbook.
     * Salesreport team = the marketing team in TEAM_NAMES (Ramji, Sunitha,
       Tejas, Mr. Mahesh, Vipin, Sukanya, Prem Kumar Singh, Mohanraj;
       SR_CONFIG.SALES_TEAM overrides it), matched to Sales Reporter accounts
       (get_members.php, GM / CEO) and Logbook users by name or Logbook name,
       ignoring capitals, "Mr." and spaces; a name also matches the one longer
       name it starts with ("Ramji" = "Ramji Pandey"). A Logbook task is shown
       when one of them is assigned to it or created it; nobody else's.
     * GM / CEO see the whole team, and an Employee list on the Task tab and
       the Expenses tab: picking a person shows that person's tasks (Sales
       Reporter + Logbook) and expenses (get_expenses.php?user_id=, which the
       server allows GM / CEO). Anyone else sees only their own.
     * Nothing is copied or written: each Logbook task appears once
       (id "lb_<Logbook id>"), old ones included, edits show at once.
       The cards are read-only here \u2014 the task is updated in Logbook.
     * Logbook unreachable \u2192 the Task tab is exactly as before.
   ============================================================ */
(function () {
  "use strict";
  if (!window.fetch || window.__srLogbookTasks) return;
  window.__srLogbookTasks = true;

  var cfg = window.SR_CONFIG || {};
  var SELF = (document.currentScript && document.currentScript.src) || "";

  // Full screen + readable text (assets/css/readable.css, next to this file):
  // index.html links it itself; the server copy gets it from here.
  (function () {
    if (!SELF || document.querySelector('link[href$="assets/css/readable.css"]')) return;
    var link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = SELF.replace(/assets\/js\/logbook-tasks\.js(\?.*)?$/, "assets/css/readable.css");
    document.head.appendChild(link);
  })();
  var LOGBOOK_DATA = cfg.LOGBOOK_DATA || "https://canaresonline.com/logbook/api/bootstrap.php";
  var CACHE_MS = 30000;
  var ASSIGNERS = { gm: 1, ceo: 1 };       // app.js isTaskAssignerRole()
  var nativeFetch = window.fetch.bind(window);
  // Where this file was loaded from (GitHub Pages, the ERP relay, …): paid-bills.js sits next to it.
  var SELF_SRC = (document.currentScript && document.currentScript.src) || "";

  var API_BASE = (cfg.SERVER || "") + "api/";
  // The marketing team shown under Employee (GM / CEO), and whose Logbook
  // tasks join the Task tab. SR_CONFIG.SALES_TEAM overrides it.
  var DEFAULT_TEAM = ["Ramji", "Sunitha", "Tejas", "Mr. Mahesh", "Vipin", "Sukanya", "Prem Kumar Singh", "Mohanraj"];
  var TEAM_NAMES = Array.isArray(cfg.SALES_TEAM) && cfg.SALES_TEAM.length ? cfg.SALES_TEAM : DEFAULT_TEAM;
  // Who approves rather than logs: their Expenses tab shows the team's
  // expenses to approve instead of the entry forms. SR_CONFIG.APPROVERS overrides.
  var APPROVERS = Array.isArray(cfg.APPROVERS) && cfg.APPROVERS.length ? cfg.APPROVERS : ["Gajanan"];

  var lbData = null, lbAt = 0;
  var people = null, peopleToken = null;  // TEAM_NAMES matched to Sales Reporter accounts
  var selected = "";                      // Employee filter: "" = everyone, else a person's key

  function norm(v) { return typeof v === "string" ? v.trim().toLowerCase() : ""; }
  // "Mr. Mahesh" -> "mahesh", "Ramji Pandey" -> "ramjipandey"
  function nameKey(v) { return norm(v).replace(/^(mr|mrs|ms|dr)\.?\s+/, "").replace(/[^a-z0-9]/g, ""); }
  // The person (from `list`) a name belongs to: same name, else the one name it starts with
  // ("Ramji Pandey" in Logbook is "Ramji" here).
  function personFor(list, name) {
    var k = nameKey(name);
    if (!k) return null;
    var exact = list.filter(function (pp) { return pp.keys.indexOf(k) !== -1; });
    if (exact.length) return exact[0];
    var pre = list.filter(function (pp) {
      return pp.keys.some(function (pk) { return pk.length >= 4 && (k.indexOf(pk) === 0 || pk.indexOf(k) === 0); });
    });
    return pre.length === 1 ? pre[0] : null;
  }
  function keysOf(arr) {
    var out = [];
    arr.forEach(function (v) { var k = nameKey(v); if (k && out.indexOf(k) === -1) out.push(k); });
    return out;
  }
  function selectedPerson() {
    if (!selected || !people) return null;
    return people.filter(function (pp) { return pp.key === selected; })[0] || null;
  }
  function read(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function viewer() { try { return JSON.parse(read("sr_user") || "null"); } catch (e) { return null; } }
  function safeId(v) { return String(v == null ? "" : v).replace(/[^A-Za-z0-9_\-]/g, ""); }
  function isAssigner(u) { return !!(u && ASSIGNERS[u.role]); }

  // ---------------- data ----------------
  function logbook() {
    if (lbData && Date.now() - lbAt < CACHE_MS) return Promise.resolve(lbData);
    var crossSite = /^https?:/i.test(LOGBOOK_DATA) && LOGBOOK_DATA.indexOf(location.origin + "/") !== 0;
    return nativeFetch(LOGBOOK_DATA, { credentials: crossSite ? "omit" : "same-origin", cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (j && Array.isArray(j.tasks)) { lbData = j; lbAt = Date.now(); }
        return lbData;
      })
      .catch(function () { return lbData; });
  }

  // TEAM_NAMES matched to the Sales Reporter's member list (GM / CEO may read it).
  function resolvePeople(members) {
    var accounts = members.map(function (m) { return { m: m, keys: keysOf([m.name, m.logbook_name]) }; });
    return TEAM_NAMES.map(function (name) {
      var acc = personFor(accounts, name);
      var m = acc && acc.m;
      return { key: nameKey(name), label: m ? m.name : name, id: m && m.id != null ? m.id : null,
               keys: keysOf([name].concat(m ? [m.name, m.logbook_name] : [])) };
    });
  }

  function team(u) {
    if (!isAssigner(u)) return Promise.resolve([{ key: nameKey(u.name), label: u.name, id: u.id, keys: keysOf([u.name, u.logbook_name]) }]);
    var token = read("sr_token") || "";
    if (people && peopleToken === token) return Promise.resolve(people);
    return nativeFetch(API_BASE + "get_members.php", { headers: { "X-Session-Token": token } })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        people = resolvePeople(j && j.ok && Array.isArray(j.members) ? j.members : []);
        peopleToken = token;
        fillEmployees();
        return people;
      })
      .catch(function () { return people || resolvePeople([]); });
  }

  function stateOf(t, doneIds) {
    if (t.completedAt || doneIds[t.status]) return "done";
    return t.updates && t.updates.length ? "in_progress" : "open";
  }

  // Logbook tasks assigned to or created by `team`, shaped like get_tasks.php rows.
  function teamTasks(lb, team, status) {
    var users = {}, statuses = {}, doneIds = {}, memberOf = {};
    (lb.users || []).forEach(function (u) { if (u && u.id) users[u.id] = u; });
    (lb.statuses || []).forEach(function (s) {
      if (!s || !s.id) return;
      statuses[s.id] = s;
      if (s.isDone || s.is_done) doneIds[s.id] = true;
    });
    Object.keys(users).forEach(function (id) {
      var m = personFor(team, users[id].name);
      if (m) memberOf[id] = m;
    });

    var out = [], seen = {};
    (lb.tasks || []).forEach(function (t) {
      if (!t || !t.id) return;
      var to = t.assignedTo, by = t.assignedBy;
      if (!memberOf[to] && !memberOf[by]) return;
      var id = "lb_" + safeId(t.id);
      if (seen[id]) return;
      seen[id] = true;
      var st = stateOf(t, doneIds);
      if (status && status !== st) return;
      var toName = (users[to] || {}).name || "", byName = (users[by] || {}).name || "";
      var ups = (t.updates || []).filter(Boolean), last = ups[ups.length - 1];
      var desc = (t.description || "").trim();
      if (last) {
        var note = "Latest update (" + (last.date || "") + ", " + (last.progressPct || 0) + "%)" + (last.note ? ": " + last.note : "");
        desc = desc ? desc + " \u2014 " + note : note;
      }
      var created = t.createdAt || "";
      var member = memberOf[to];
      out.push({
        id: id,
        source: "logbook",
        source_ref: String(t.id),
        title: t.title || "(untitled)",
        description: desc,
        status: st === "done" ? "done" : ((statuses[t.status] || {}).name || st),
        status_group: st,
        due_date: t.dueDate || null,
        assigned_to: member && member.id != null ? member.id : "lb_" + safeId(to),
        team_key: member ? member.key : null,
        assigned_to_name: toName,
        assigned_by_name: byName,
        assignment_reason: "Logbook \u2014 assigned by " + (byName || "?") + " to " + (toName || "?") + " on " + (created.slice(0, 10) || "?"),
        created_at: created,
        completed_at: t.completedAt || null,
      });
    });
    return out;
  }

  function newestFirst(a, b) {
    var x = String((a && a.created_at) || ""), y = String((b && b.created_at) || "");
    return x < y ? 1 : x > y ? -1 : 0;
  }

  // ---------------- get_tasks.php / get_expenses.php ----------------
  var TASKS = /(^|\/)api\/get_tasks\.php(\?[^#]*)?$/;
  var EXPENSES = /(^|\/)api\/get_expenses\.php(\?[^#]*)?$/;
  var VISITS = /(^|\/)api\/get_visits\.php(\?[^#]*)?$/;

  function json(obj) { return new Response(JSON.stringify(obj), { status: 200, headers: { "Content-Type": "application/json" } }); }

  // Expenses tab: with a person picked, the list shows THEIR expenses
  // (get_expenses.php takes user_id for GM / CEO; the server checks).
  function expensesFetch(url, input, init) {
    var pp = selectedPerson();
    if (!pp || !isAssigner(viewer()) || /[?&]user_id=/.test(url)) return nativeFetch(input, init);
    if (pp.id == null) {
      return Promise.resolve(json({ ok: true, expenses: [], advance_requests: [],
        totals: { km: 0, travel: 0, boarding: 0, lodging: 0, other: 0, total: 0, paid: 0, payable: 0 } }));
    }
    return nativeFetch(url + (url.indexOf("?") === -1 ? "?" : "&") + "user_id=" + encodeURIComponent(pp.id), init);
  }

  window.fetch = function (input, init) {
    var url = typeof input === "string" ? input : (input && input.url) || "";
    var get = !(init && init.method && init.method !== "GET");
    if (get && /(^|\/)api\/get_my_summary\.php/.test(url) && isApprover()) {
      setupApproverView();
      setTimeout(loadTeamHome, 0);                            // Home tab opened / refreshed
    }
    if (get && VISITS.test(url.split("#")[0]) && !/[?&]user_id=/.test(url) && isApprover()) {
      setupApproverView();
      setTimeout(loadTeamVisits, 0);                          // Visits tab opened / refreshed
    }
    if (get && EXPENSES.test(url.split("#")[0])) {
      if (!people && isAssigner(viewer())) team(viewer());   // fills the Employee lists
      if (isApprover()) setTimeout(loadTeamExpenses, 0);      // Expenses tab opened / refreshed
      return expensesFetch(url, input, init);
    }
    var p = nativeFetch(input, init);
    var m = TASKS.exec(url.split("#")[0]);
    if (!m || !get) return p;
    var q = new URLSearchParams((m[2] || "").slice(1));
    if (q.get("unassigned") || q.get("region")) return p;   // IndiaMART-only views

    return p.then(function (res) {
      if (!res.ok) return res;
      return res.clone().json().then(function (j) {
        var u = viewer();
        if (!j || !j.ok || !Array.isArray(j.tasks) || !u || !u.name) return res;
        var already = j.tasks.some(function (t) { return t && t.source === "logbook"; });
        return Promise.all([team(u), already ? null : logbook()]).then(function (r) {
          var tasks = j.tasks;
          if (r[1]) tasks = tasks.concat(teamTasks(r[1], r[0], q.get("status") || "")).sort(newestFirst);
          var pp = isAssigner(u) ? selectedPerson() : null;
          if (pp) tasks = tasks.filter(function (t) {
            return t.source === "logbook" ? t.team_key === pp.key : (pp.id != null && String(t.assigned_to) === String(pp.id));
          });
          j.tasks = tasks;
          return new Response(JSON.stringify(j), { status: res.status, statusText: res.statusText, headers: { "Content-Type": "application/json" } });
        });
      }).catch(function () { return res; });
    });
  };

  // ---------------- Employee filter (GM / CEO): Task tab + Expenses tab ----------------
  // One choice for both tabs: pick a person on either and the other follows.
  var FILTERS = [
    { id: "tasks-employee-filter", after: ["tasks-region-filter", "tasks-status-filter"], all: "All Employees",
      reload: "tasks-status-filter", needsAccount: false, tabsAfter: "#view-tasks > .app-header" },   // top of Tasks
    { id: "expense-employee-filter", after: ["expense-period"], all: "My expenses",
      reload: "expense-period", needsAccount: true },
    { id: "team-exp-employee-filter", after: ["sr-te-status"], all: "All employees",
      reload: "sr-te-status", needsAccount: true, tabsAtTopOf: "sr-team-exp" },   // above Advance requests
    { id: "team-home-employee-filter", after: ["sr-hs-period"], all: "All",
      reload: "sr-hs-period", needsAccount: true, tabsAtTopOf: "sr-team-home" },   // top of Home
    { id: "team-visit-employee-filter", after: ["sr-tv-period"], all: "All marketing team",
      reload: "sr-tv-period", needsAccount: true, tabsAtTopOf: "sr-team-visits" },   // top of Team Visits
  ];

  function fillEmployees() {
    var show = isAssigner(viewer());
    FILTERS.forEach(function (f) {
      var sel = document.getElementById(f.id);
      if (!sel) return;
      sel.classList.toggle("hidden", !show);
      if (!people) return;
      sel.innerHTML = "";
      var all = document.createElement("option");
      all.value = ""; all.textContent = f.all;
      sel.appendChild(all);
      people.forEach(function (pp) {
        var o = document.createElement("option");
        o.value = pp.key;
        o.textContent = pp.label + (pp.id == null ? " (no Sales Reporter account)" : "");
        if (f.needsAccount && pp.id == null) o.disabled = true;
        sel.appendChild(o);
      });
      sel.value = selectedPerson() ? selected : "";
    });
    if (!selectedPerson()) selected = "";
    renderTabs();
  }

  // The Employee choice as a row of name tabs (scrolls sideways on a phone,
  // wraps on wider screens). The <select> stays, hidden, as the state app.js
  // listeners and the reload logic above work from.
  function renderTabs() {
    var show = isAssigner(viewer()) && !!people;
    FILTERS.forEach(function (f) {
      var sel = document.getElementById(f.id);
      if (!sel) return;
      var barId = f.id + "-tabs";
      var bar = document.getElementById(barId);
      if (!bar) {
        bar = document.createElement("div");
        bar.id = barId;
        bar.className = "sr-person-tabs";
        bar.setAttribute("role", "tablist");
        var top = f.tabsAtTopOf && document.getElementById(f.tabsAtTopOf);
        var after = f.tabsAfter && document.querySelector(f.tabsAfter);
        if (top) top.insertAdjacentElement("afterbegin", bar);
        else if (after) after.insertAdjacentElement("afterend", bar);
        else (sel.closest("h3") || sel).insertAdjacentElement("afterend", bar);
      }
      sel.style.display = "none";
      bar.style.display = show ? "" : "none";
      if (!show) return;
      var cur = sel.value;
      bar.innerHTML = "";
      Array.prototype.forEach.call(sel.options, function (o) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "chip" + (o.value === cur ? " active" : "");
        b.setAttribute("role", "tab");
        b.setAttribute("aria-selected", o.value === cur ? "true" : "false");
        b.textContent = o.value === "" ? "All" : o.textContent.replace(/ \(no Sales Reporter account\)$/, "");
        if (o.disabled) { b.disabled = true; b.title = "No Sales Reporter account"; }
        b.addEventListener("click", function () {
          if (o.disabled || sel.value === o.value) return;
          sel.value = o.value;
          sel.dispatchEvent(new Event("change"));
        });
        bar.appendChild(b);
      });
    });
  }

  function addEmployeeFilters() {
    FILTERS.forEach(function (f) {
      if (document.getElementById(f.id)) return;
      var anchor = null;
      f.after.some(function (id) { anchor = document.getElementById(id); return !!anchor; });
      if (!anchor) return;
      var sel = document.createElement("select");
      sel.id = f.id;
      sel.className = "period-select hidden";
      sel.setAttribute("aria-label", "Employee");
      sel.innerHTML = '<option value="">' + f.all + "</option>";
      anchor.insertAdjacentElement("afterend", sel);
      sel.addEventListener("change", function () {
        selected = sel.value;
        FILTERS.forEach(function (g) { var o = document.getElementById(g.id); if (o && o !== sel) o.value = selectedPerson() && !(g.needsAccount && selectedPerson().id == null) ? selected : ""; });
        // app.js reloads each list on its period / status filter change.
        var r = document.getElementById(f.reload);
        if (r) r.dispatchEvent(new Event("change"));
        var day = document.getElementById("t-date"), panel = document.getElementById("e-today-panel");
        if (f.needsAccount && day && panel && !panel.classList.contains("hidden")) day.dispatchEvent(new Event("change"));
        renderTabs();
      });
    });
    fillEmployees();
    if (isAssigner(viewer()) && read("sr_token")) team(viewer());
  }

  // ---------------- Approver view (Gajanan): team expenses, no entry forms ----------------
  function isApprover() {
    var u = viewer();
    if (!isAssigner(u)) return false;
    var k = nameKey(u.name);
    return APPROVERS.some(function (n) { var a = nameKey(n); return a && (k === a || k.indexOf(a) === 0); });
  }
  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; });
  }
  function money(v) { return "\u20B9" + (Number(v) || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 }); }
  // "2026-12-01" -> "01 Dec 2026"; with time: "2026-12-02 11:15:00" -> "02 Dec 2026, 11:15". Anything else as given.
  function taDate(v, withTime) {
    var m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/.exec(String(v || ""));
    if (!m || +m[2] < 1 || +m[2] > 12) return v ? String(v) : "";
    var d = m[3] + " " + "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ")[+m[2] - 1] + " " + m[1];
    return withTime && m[4] ? d + ", " + m[4] + ":" + m[5] : d;
  }
  function srApi(path, body) {
    var opts = { headers: { "X-Session-Token": read("sr_token") || "", "Content-Type": "application/json" } };
    if (body) { opts.method = "POST"; opts.body = JSON.stringify(body); }
    return nativeFetch(API_BASE + path, opts).then(function (r) {
      return r.json().catch(function () { throw new Error("Server returned an invalid response"); });
    }).then(function (j) { if (!j || !j.ok) throw new Error((j && j.error) || "Request failed"); return j; });
  }

  var APPROVER_CSS =
    "body.sr-approver #view-expense > :not(.app-header):not(#sr-team-exp){display:none !important;}" +
    "body.sr-approver #view-visit > :not(.app-header):not(#sr-team-visits){display:none !important;}" +
    "#sr-team-exp .te-adv-meta{font-size:12.5px; margin-top:4px;}" +
    "body.sr-approver .sr-home-form{display:none !important;}" +
    "body.sr-approver #btn-adv-new, body.sr-approver #adv-list-view > h3.section-title, body.sr-approver #adv-req-list{display:none !important;}" +
    "#sr-team-exp .te-actions{display:flex; gap:8px; flex-wrap:wrap; margin-top:8px;}" +
    "#sr-team-exp .te-approve{border-color:var(--ok,#2F7A4F) !important; color:var(--ok,#2F7A4F) !important;}" +
    "#sr-team-exp .te-reject{border-color:var(--red,#B85450) !important; color:var(--red,#B85450) !important;}" +
    "#sr-team-exp .section-title{display:flex; gap:8px; align-items:center; flex-wrap:wrap;}" +
    // Advance expense requests: the request cards (scoped to #sr-ta-list)
    "#sr-ta-list{container-type:inline-size;}" +
    "#sr-ta-list.record-list:has(> .ta-card){border:none; background:transparent; padding:0; gap:10px;}" +
    "#sr-ta-list > .ta-card{position:relative; background:#fff; border:1px solid #dde4ee; border-left:4px solid var(--tc); border-radius:12px; padding:10px 14px 10px 16px; margin:0; --tc:#d97706;" +
      " box-shadow:0 1px 2px rgba(15,39,71,.04); transition:border-color .15s, box-shadow .15s;}" +
    "#sr-ta-list > .ta-card:last-child{border-bottom:1px solid #dde4ee;}" +
    "#sr-ta-list > .ta-card:hover{border-color:#c3cfe0; border-left-color:var(--tc); box-shadow:0 3px 10px rgba(15,39,71,.08);}" +
    "#sr-ta-list .ta-t-warn{--tc:#d97706; --tb:#fef5e7; --tx:#9a5b00;} #sr-ta-list .ta-t-ok{--tc:#16a34a; --tb:#e9f7ee; --tx:#15803d;}" +
    "#sr-ta-list .ta-t-paid{--tc:#15803d; --tb:#e3f4e9; --tx:#166534;} #sr-ta-list .ta-t-bad{--tc:#dc2626; --tb:#fdeeee; --tx:#b91c1c;}" +
    "#sr-ta-list .ta-head{display:flex; justify-content:space-between; align-items:flex-start; gap:6px 14px; flex-wrap:wrap;}" +
    "#sr-ta-list .ta-who{display:flex; align-items:baseline; gap:4px 10px; flex-wrap:wrap; min-width:0;}" +
    "#sr-ta-list .ta-no{font-family:'IBM Plex Mono',ui-monospace,Consolas,monospace; font-size:14.5px; font-weight:600; color:#0f2747; letter-spacing:.01em;}" +
    "#sr-ta-list .ta-emp{font-size:14.5px; font-weight:700; color:#1e293b; padding-left:10px; border-left:1px solid #d5dde8;}" +
    "#sr-ta-list .ta-sum{display:flex; align-items:center; gap:10px; margin-left:auto;}" +
    "#sr-ta-list .ta-badge{display:inline-block; padding:3px 10px; border-radius:999px; font-size:12px; font-weight:700; line-height:1.4; background:var(--tb); color:var(--tx); white-space:nowrap;}" +
    "#sr-ta-list .ta-amt{font-size:17px; font-weight:700; color:#0f2747; font-variant-numeric:tabular-nums; white-space:nowrap;}" +
    "#sr-ta-list .ta-grid{display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:6px 16px; margin-top:8px; padding-top:8px; border-top:1px solid #eef2f7;}" +
    "#sr-ta-list .ta-purpose{grid-column:1/-1;}" +
    "#sr-ta-list .ta-f{display:flex; flex-direction:column; min-width:0;}" +
    "#sr-ta-list .ta-k{font-size:10.5px; font-weight:600; color:#64748b; text-transform:uppercase; letter-spacing:.05em; line-height:1.3;}" +
    "#sr-ta-list .ta-v{font-size:13.5px; font-weight:600; color:#1e293b; line-height:1.35; overflow-wrap:anywhere;}" +
    "#sr-ta-list .ta-row{display:flex; align-items:center; flex-wrap:wrap; gap:8px 16px; margin-top:8px;}" +
    "#sr-ta-list .ta-appr{display:flex; align-items:center; flex-wrap:wrap; gap:6px;}" +
    "#sr-ta-list .ta-appr-k{font-size:10.5px; font-weight:600; color:#64748b; text-transform:uppercase; letter-spacing:.05em; margin-right:2px;}" +
    "#sr-ta-list .ta-ap{display:inline-flex; align-items:center; gap:5px; flex-wrap:wrap; font-size:12.5px; color:#334155; background:#fff; border:1px solid #e2e8f0; border-radius:999px; padding:1px 9px 1px 7px; line-height:1.6;}" +
    "#sr-ta-list .ta-ap i{width:8px; height:8px; border-radius:50%; background:#d97706; flex:none;}" +
    "#sr-ta-list .ta-ap b{font-weight:700; color:#1e293b;}" +
    "#sr-ta-list .ta-opt{color:#64748b;}" +
    "#sr-ta-list .ta-dec{font-weight:700;}" +
    "#sr-ta-list .ta-at{color:#64748b;}" +
    "#sr-ta-list .ta-ap-ok i{background:#16a34a;} #sr-ta-list .ta-ap-ok .ta-dec{color:#15803d;}" +
    "#sr-ta-list .ta-ap-warn .ta-dec{color:#b45309;}" +
    "#sr-ta-list .ta-ap-bad i{background:#dc2626;} #sr-ta-list .ta-ap-bad .ta-dec{color:#b91c1c;}" +
    "#sr-ta-list .ta-foot{display:flex; align-items:center; justify-content:flex-end; flex-wrap:wrap; gap:8px; margin-left:auto;}" +
    "#sr-ta-list .ta-foot .te-actions{margin:0;}" +
    "#sr-ta-list .ta-foot .te-adv-meta{margin:0; flex-basis:100%; text-align:right; font-size:12px; color:#64748b;}" +
    "#sr-ta-list .ta-foot .btn-small{display:inline-flex; align-items:center; height:30px; padding:0 12px; border-radius:8px; font-size:12.5px; font-weight:600;" +
      " background:#fff; color:#1d4ed8; border:1px solid #c7d7f3; cursor:pointer; transition:background .15s, border-color .15s; white-space:nowrap;}" +
    "#sr-ta-list .ta-foot .btn-small:hover{background:#eef4fd; border-color:#1d4ed8;}" +
    "#sr-ta-list .ta-foot .btn-small:disabled{opacity:.6; cursor:default;}" +
    "#sr-ta-list .ta-foot .te-approve{background:#15803d !important; color:#fff !important; border-color:#15803d !important;}" +
    "#sr-ta-list .ta-foot .te-approve:hover{background:#166534 !important;}" +
    "#sr-ta-list .ta-foot .te-reject{background:#fff !important; color:#b91c1c !important; border-color:#f1b7b7 !important;}" +
    "#sr-ta-list .ta-foot .te-reject:hover{background:#fdeeee !important; border-color:#b91c1c !important;}" +
    "#sr-ta-list .ta-foot [data-ta-form]{background:#1d4ed8; color:#fff; border-color:#1d4ed8;}" +
    "#sr-ta-list .ta-foot [data-ta-form]:hover{background:#1e40af; border-color:#1e40af;}" +
    "#sr-ta-list .ta-foot [data-ta-bill-remind]{color:#b45309; border-color:#f3d59f;}" +
    "#sr-ta-list .ta-foot [data-ta-bill-remind]:hover{background:#fef5e7; border-color:#b45309;}" +
    "@container (min-width:560px){#sr-ta-list .ta-grid{grid-template-columns:repeat(4,minmax(0,1fr));}}" +
    "@container (min-width:900px){#sr-ta-list .ta-grid{grid-template-columns:minmax(0,2.4fr) repeat(4,minmax(0,1fr));} #sr-ta-list .ta-purpose{grid-column:auto;}}" +
    "@container (max-width:420px){#sr-ta-list .ta-sum{width:100%; justify-content:space-between; margin-left:0;} #sr-ta-list .ta-emp{padding-left:0; border-left:none;}" +
      " #sr-ta-list .ta-foot{margin-left:0; justify-content:flex-start;} #sr-ta-list .ta-foot .te-adv-meta{text-align:left;}" +
      " #sr-ta-list .ta-appr{width:100%;} #sr-ta-list .ta-appr-k{flex-basis:100%;} #sr-ta-list .ta-ap{width:100%; border-radius:8px; padding:3px 9px 3px 8px;}}" +
    // Advance expense requests: status as colour-coded buttons (the <select> stays hidden as the state)
    "#sr-ta-statusbar{display:flex; gap:8px; flex-wrap:wrap; margin:2px 0 14px;}" +
    "#sr-ta-statusbar .sr-st{--c:#0f2747; --bg:#eef2f8; --bd:#cfd8e6; display:inline-flex; align-items:center; gap:7px; height:36px; padding:0 14px;" +
      " border-radius:999px; border:1px solid var(--bd); background:var(--bg); color:var(--c); font:inherit; font-size:13.5px; font-weight:600;" +
      " white-space:nowrap; cursor:pointer; transition:background .15s, border-color .15s, box-shadow .15s;}" +
    "#sr-ta-statusbar .sr-st::before{content:''; width:8px; height:8px; border-radius:50%; background:var(--c); opacity:.75;}" +
    "#sr-ta-statusbar .sr-st:hover{border-color:var(--c); box-shadow:0 1px 4px rgba(15,39,71,.12);}" +
    "#sr-ta-statusbar .sr-st.active{background:var(--c); border-color:var(--c); color:#fff; box-shadow:0 2px 6px rgba(15,39,71,.18);}" +
    "#sr-ta-statusbar .sr-st.active::before{background:#fff; opacity:1;}" +
    "#sr-ta-statusbar .sr-st-waiting{--c:#b45309; --bg:#fef5e7; --bd:#f3d59f;}" +
    "#sr-ta-statusbar .sr-st-all{--c:#0f2747; --bg:#eef2f8; --bd:#cfd8e6;}" +
    "#sr-ta-statusbar .sr-st-fully_approved{--c:#15803d; --bg:#e9f7ee; --bd:#b9e2c7;}" +
    "#sr-ta-statusbar .sr-st-paid{--c:#0e7490; --bg:#e6f6f9; --bd:#aadde6;}" +
    "#sr-ta-statusbar .sr-st-rejected{--c:#b91c1c; --bg:#fdeeee; --bd:#f3c3c3;}" +
    "@media (max-width:767px){#sr-ta-statusbar{flex-wrap:nowrap; overflow-x:auto; -webkit-overflow-scrolling:touch; scrollbar-width:none; padding:2px 2px 6px;}" +
      " #sr-ta-statusbar::-webkit-scrollbar{display:none;} #sr-ta-statusbar .sr-st{flex:0 0 auto; height:34px; padding:0 12px; font-size:13px;}}";

  function setupApproverView() {
    var on = isApprover();
    document.body.classList.toggle("sr-approver", on);
    [["view-expense", "Team Expenses"], ["view-visit", "Team Visits"]].forEach(function (x) {
      var h2 = document.querySelector("#" + x[0] + " .app-header h2");
      if (!h2) return;
      if (!h2.getAttribute("data-orig")) h2.setAttribute("data-orig", h2.textContent);
      h2.textContent = on ? x[1] : h2.getAttribute("data-orig");
    });
    if (on && !document.getElementById("sr-approver-css")) {
      var st = document.createElement("style");
      st.id = "sr-approver-css"; st.textContent = APPROVER_CSS;
      document.head.appendChild(st);
    }
    if (on) { markHomeForms(); setupTeamHome(); setupTeamVisits(); }
    var view = document.getElementById("view-expense");
    if (!view || !on || document.getElementById("sr-team-exp")) return;
    var box = document.createElement("div");
    box.id = "sr-team-exp";
    box.innerHTML =
      '<h3 class="section-title">Advance expense requests ' +
      '<select id="sr-ta-status" class="period-select" aria-label="Status">' +
      '<option value="waiting">Waiting for approval</option><option value="">All</option>' +
      '<option value="fully_approved">Approved \u2013 awaiting payment</option><option value="paid">Paid</option>' +
      '<option value="rejected">Rejected</option></select>' +
      '<button type="button" class="btn-small" id="sr-open-adv">Full details / PDF</button></h3>' +
      '<div id="sr-ta-list" class="record-list"><p class="empty-note">Loading\u2026</p></div>' +
      '<h3 class="section-title">Daily expenses ' +
      '<select id="sr-te-status" class="period-select" aria-label="Status">' +
      '<option value="submitted">Waiting for approval</option><option value="open">Open (not fully paid)</option>' +
      '<option value="">All</option><option value="approved">Approved</option><option value="partially_paid">Partially paid</option>' +
      '<option value="paid">Paid</option><option value="rejected">Rejected</option></select></h3>' +
      '<div class="total-bar" id="sr-te-totals"></div>' +
      '<div id="sr-te-list" class="record-list"><p class="empty-note">Loading\u2026</p></div>';
    var header = view.querySelector(".app-header");
    (header || view.firstChild).insertAdjacentElement(header ? "afterend" : "beforebegin", box);
    document.getElementById("sr-open-adv").addEventListener("click", function () {
      var b = document.getElementById("btn-open-advance-hub");
      if (b) b.click();
    });
    document.getElementById("sr-te-status").addEventListener("change", loadTeamExpenses);
    document.getElementById("sr-ta-status").addEventListener("change", loadTeamAdvances);
    addStatusButtons();
    addEmployeeFilters();
  }

  // Advance expense requests: the status choice as five colour-coded buttons,
  // between the Employee tabs and the list. The <select id="sr-ta-status">
  // stays (hidden) and holds the choice, so the filtering is unchanged: a
  // button sets its value and sends the same "change" the dropdown did.
  function addStatusButtons() {
    var sel = document.getElementById("sr-ta-status");
    if (!sel || document.getElementById("sr-ta-statusbar")) return;
    var LABELS = { waiting: "Waiting for Approval", "": "All", fully_approved: "Approved \u2013 Awaiting Payment", paid: "Paid", rejected: "Rejected" };
    var bar = document.createElement("div");
    bar.id = "sr-ta-statusbar";
    bar.setAttribute("role", "group");
    bar.setAttribute("aria-label", "Status");
    Array.prototype.forEach.call(sel.options, function (o) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "sr-st sr-st-" + (o.value || "all");
      b.setAttribute("data-ta-st", o.value);
      b.textContent = LABELS[o.value] || o.textContent;
      b.addEventListener("click", function () {
        if (sel.value === o.value) return;
        sel.value = o.value;
        sel.dispatchEvent(new Event("change"));
      });
      bar.appendChild(b);
    });
    var mark = function () {
      Array.prototype.forEach.call(bar.children, function (b) {
        var on = b.getAttribute("data-ta-st") === sel.value;
        b.classList.toggle("active", on);
        b.setAttribute("aria-pressed", on ? "true" : "false");
      });
    };
    sel.addEventListener("change", mark);
    mark();
    sel.style.display = "none";
    var h3 = sel.closest("h3");
    (h3 || sel).insertAdjacentElement("beforebegin", bar);
  }

  // ---- Home tab: no Daily Work Report form or Quick Actions (Log Visit / Expense / Plan) ----
  function markHomeForms() {
    var home = document.getElementById("view-home");
    if (!home) return;
    ["dw-worktype", "dw-rows-section"].forEach(function (id) { var el = document.getElementById(id); if (el) el.classList.add("sr-home-form"); });
    var qa = home.querySelector(".quick-actions");
    if (qa) qa.classList.add("sr-home-form");
    var head = home.querySelector(".app-header");                 // "Good evening, Gajanan" + role badge
    if (head) head.classList.add("sr-home-form");
    var stats = document.getElementById("home-stats");              // his own Today's Summary (all 0)
    if (stats) {
      stats.classList.add("sr-home-form");
      if (stats.previousElementSibling && stats.previousElementSibling.tagName === "H3") stats.previousElementSibling.classList.add("sr-home-form");
    }
    home.querySelectorAll("h3.section-title").forEach(function (h) {
      var t = (h.textContent || "").trim();
      if (/^Daily Work Report/i.test(t) || /^Quick Actions/i.test(t)) {
        h.classList.add("sr-home-form");
        var n = h.nextElementSibling;
        if (n && n.tagName === "P") n.classList.add("sr-home-form");   // "Pick how today's work is logged..."
      }
    });
  }

  // ---- Home tab: the team's summary (get_team_summary.php, GM/CEO) instead of his own ----
  var STATS = [["customers_visited", "Customers Visited", 0], ["dealers_visited", "Dealers Visited", 0],
    ["quotations_sent", "Quotations Sent", 0], ["orders_received", "Orders Received", 0],
    ["order_value", "Order Value Received", 1], ["payment_collected", "Payment Value Received", 1],
    ["total_km", "KM Travelled", 2], ["total_expenses", "Expenses", 1]];
  function statVal(v, kind) { return kind === 1 ? money(v) : kind === 2 ? String(Math.round(Number(v) || 0)) : String(Number(v) || 0); }

  function setupTeamHome() {
    var home = document.getElementById("view-home");
    if (!home || document.getElementById("sr-team-home")) return;
    var box = document.createElement("div");
    box.id = "sr-team-home";
    box.innerHTML =
      '<h3 class="section-title">Team Summary ' +
      '<select id="sr-hs-period" class="period-select" aria-label="Period">' +
      '<option value="daily">Today</option><option value="weekly">This Week</option><option value="monthly" selected>This Month</option>' +
      '<option value="last7">Last 7 Days</option><option value="lastweek">Last Week</option><option value="last30">Last 30 Days</option></select></h3>' +
      '<div class="stat-grid" id="sr-hs-stats"></div>' +
      '<h3 class="section-title">By person</h3>' +
      '<div id="sr-hs-list" class="record-list"><p class="empty-note">Loading\u2026</p></div>';
    var stats = document.getElementById("home-stats");
    var anchor = stats && stats.previousElementSibling && stats.previousElementSibling.tagName === "H3" ? stats.previousElementSibling : stats;
    if (anchor) anchor.insertAdjacentElement("beforebegin", box);
    else home.appendChild(box);
    document.getElementById("sr-hs-period").addEventListener("change", loadTeamHome);
    addEmployeeFilters();
  }

  var hsLoading = 0;
  function loadTeamHome() {
    var list = document.getElementById("sr-hs-list");
    if (!list || !isApprover()) return;
    var mine = ++hsLoading;
    var period = document.getElementById("sr-hs-period").value;
    Promise.all([team(viewer()), srApi("get_team_summary.php?period=" + encodeURIComponent(period))]).then(function (r) {
      if (mine !== hsLoading) return;
      var pp = selectedPerson();
      var members = (r[1].members || []).filter(function (m) { return !pp || (pp.id != null && String(m.id) === String(pp.id)); });
      var tot = pp ? (members[0] || {}) : (r[1].totals || {});
      document.getElementById("sr-hs-stats").innerHTML = STATS.map(function (s) {
        return '<div class="stat-card"><span class="stat-value">' + esc(statVal(tot[s[0]], s[2])) + '</span><span class="stat-label">' + s[1] + "</span></div>";
      }).join("");
      var active = members.filter(function (m) {
        return STATS.some(function (s) { return Number(m[s[0]]) > 0; }) || Number(m.total_visits) > 0;
      }).sort(function (a, b) { return (Number(b.total_visits) || 0) - (Number(a.total_visits) || 0); });
      if (!active.length) { list.innerHTML = '<p class="empty-note">No visits or expenses in this period.</p>'; return; }
      list.innerHTML = active.map(function (m) {
        return '<div class="record-card"><div class="rc-top"><span>' + esc(m.name) + "</span><span>" +
          (Number(m.total_visits) || 0) + " visit" + (Number(m.total_visits) === 1 ? "" : "s") + "</span></div>" +
          '<div class="rc-badges">' +
          '<span class="badge gray">Customers ' + (Number(m.customers_visited) || 0) + "</span>" +
          '<span class="badge gray">Dealers ' + (Number(m.dealers_visited) || 0) + "</span>" +
          (Number(m.quotations_sent) ? '<span class="badge">Quotes ' + m.quotations_sent + " \u00B7 " + money(m.quotation_value) + "</span>" : "") +
          (Number(m.orders_received) ? '<span class="badge green">Orders ' + m.orders_received + " \u00B7 " + money(m.order_value) + "</span>" : "") +
          (Number(m.payment_collected) ? '<span class="badge green">Payments ' + money(m.payment_collected) + "</span>" : "") +
          (Number(m.total_km) ? '<span class="badge gray">' + Math.round(m.total_km) + " km</span>" : "") +
          (Number(m.total_expenses) ? '<span class="badge gray">Expenses ' + money(m.total_expenses) + "</span>" : "") +
          "</div></div>";
      }).join("");
    }).catch(function (e) { if (mine === hsLoading) list.innerHTML = '<p class="empty-note">' + esc(e.message) + "</p>"; });
  }

  // ---- Visits tab: the marketing team's visits, no Log Visit form ----
  function setupTeamVisits() {
    var view = document.getElementById("view-visit");
    if (!view || document.getElementById("sr-team-visits")) return;
    var box = document.createElement("div");
    box.id = "sr-team-visits";
    box.innerHTML =
      '<h3 class="section-title">Visits ' +
      '<select id="sr-tv-period" class="period-select" aria-label="Period">' +
      '<option value="daily">Today</option><option value="weekly">This Week</option><option value="monthly">This Month</option>' +
      '<option value="last7">Last 7 Days</option><option value="lastweek">Last Week</option><option value="last30" selected>Last 30 Days</option></select></h3>' +
      '<div class="total-bar" id="sr-tv-totals"></div>' +
      '<div id="sr-tv-list" class="record-list"><p class="empty-note">Loading\u2026</p></div>';
    var header = view.querySelector(".app-header");
    (header || view.firstChild).insertAdjacentElement(header ? "afterend" : "beforebegin", box);
    document.getElementById("sr-tv-period").addEventListener("change", loadTeamVisits);
    addEmployeeFilters();
  }

  var tvLoading = 0;
  function loadTeamVisits() {
    var list = document.getElementById("sr-tv-list");
    if (!list || !isApprover()) return;
    var mine = ++tvLoading;
    var period = document.getElementById("sr-tv-period").value;
    team(viewer()).then(function (ppl) {
      var pp = selectedPerson();
      var who = (pp ? [pp] : ppl).filter(function (x) { return x.id != null; });
      return Promise.all(who.map(function (x) {
        return srApi("get_visits.php?period=" + encodeURIComponent(period) + "&user_id=" + encodeURIComponent(x.id))
          .then(function (d) { return (d.visits || []).map(function (v) { v.__who = v.user_name || x.label; return v; }); })
          .catch(function () { return []; });
      })).then(function (parts) {
        if (mine !== tvLoading) return;
        var rows = [].concat.apply([], parts).sort(function (a, b) {
          var x = String(a.visit_date || "") + String(a.created_at || ""), y = String(b.visit_date || "") + String(b.created_at || "");
          return x < y ? 1 : x > y ? -1 : 0;
        });
        var orders = 0, quotes = 0;
        rows.forEach(function (v) {
          if (Number(v.order_received)) orders += Number(v.order_value) || 0;
          if (Number(v.quotation_sent)) quotes += Number(v.quotation_value) || 0;
        });
        document.getElementById("sr-tv-totals").innerHTML = "<span>" + rows.length + " visit" + (rows.length === 1 ? "" : "s") + "</span><strong>" +
          (quotes ? "Quotes " + money(quotes) : "") + (quotes && orders ? " \u00B7 " : "") + (orders ? "Orders " + money(orders) : "") + "</strong>";
        if (!rows.length) { list.innerHTML = '<p class="empty-note">No visits in this period.</p>'; return; }
        list.innerHTML = rows.map(function (v) {
          var b = ['<span class="badge gray">' + esc(v.visit_type) + "</span>"];
          if (Number(v.quotation_sent)) b.push('<span class="badge">Quote ' + money(v.quotation_value) + "</span>");
          if (Number(v.order_received)) b.push('<span class="badge green">Order ' + money(v.order_value) + "</span>");
          if (Number(v.payment_collected)) b.push('<span class="badge green">Payment ' + money(v.payment_value) + "</span>");
          if (v.location) b.push('<span class="badge gray">\uD83D\uDCCD ' + esc(v.location) + "</span>");
          return '<div class="record-card">' +
            '<div class="rc-top"><span>' + esc(v.__who) + " \u00B7 " + esc(v.contact_name) + "</span><span>" + esc(v.visit_date) + "</span></div>" +
            '<div class="rc-sub">' + esc(v.purpose || "") + (v.notes ? " \u00B7 " + esc(v.notes) : "") + "</div>" +
            '<div class="rc-badges">' + b.join("") + "</div></div>";
        }).join("");
      });
    }).catch(function (e) { if (mine === tvLoading) list.innerHTML = '<p class="empty-note">' + esc(e.message) + "</p>"; });
  }

  // ---- Expenses tab: Advance Expense Requests with Approve / Reject ----
  // Everyone's requests (none waiting for approval may be hidden); the
  // Employee list narrows it to one person.
  // "View All Bills" on a paid request: bills the employee uploaded after
  // payment (assets/js/paid-bills.js; loaded here if the page lacks it).
  function openPaidBills(id) {
    if (window.SRPaidBills) { window.SRPaidBills.open(id, { onChange: loadTeamAdvances }); return; }
    var sc = document.createElement("script");
    sc.src = /\/logbook-tasks\.js(\?|$)/.test(SELF_SRC) ? SELF_SRC.replace(/logbook-tasks\.js.*$/, "paid-bills.js") : "assets/js/paid-bills.js";
    sc.onload = function () { if (window.SRPaidBills) window.SRPaidBills.open(id, { onChange: loadTeamAdvances }); };
    sc.onerror = function () { window.alert("Could not open the bills. Please reload the app."); };
    document.head.appendChild(sc);
  }

  // "View Expense Form" on a paid request: the whole saved Advance Expense
  // Request as a statement (assets/js/expense-form.js, loaded on first use).
  function srFileUrl(p) { p = String(p || ""); return /^(https?:|data:|blob:)/i.test(p) || !cfg.SERVER ? p : cfg.SERVER + p.replace(/^\/+/, ""); }
  function openExpenseForm(id, no) {
    var go = function () { window.SRExpenseForm.open(id, { api: srApi, fileUrl: srFileUrl, requestNo: no }); };
    if (window.SRExpenseForm) { go(); return; }
    var sc = document.createElement("script");
    sc.src = /\/logbook-tasks\.js(\?|$)/.test(SELF_SRC) ? SELF_SRC.replace(/logbook-tasks\.js.*$/, "expense-form.js") : "assets/js/expense-form.js";
    sc.onload = function () { if (window.SRExpenseForm) go(); };
    sc.onerror = function () { window.alert("Could not open the expense form. Please reload the app."); };
    document.head.appendChild(sc);
  }

  // Paid requests: how many bills each has (null = not known), for the
  // "Send Reminder to Upload Bills" button (shown while a request has none).
  function paidBillsSummary(data) {
    var anyPaid = (data.requests || []).some(function (r) { return r.approval && r.approval.paid; });
    if (!anyPaid) return Promise.resolve(null);
    return srApi("get_advance_paid_bills.php?summary=1").catch(function () { return null; });
  }
  function paidBillsActions(r, sum) {
    var n = sum && sum.counts ? Number(sum.counts[String(r.id)] || 0) : null;
    var at = sum && sum.reminded ? sum.reminded[String(r.id)] : "";
    return '<div class="te-actions"><button type="button" class="btn-small" data-ta-bills="' + r.id + '">View All Bills' + (n ? " (" + n + ")" : "") + "</button>" +
      '<button type="button" class="btn-small" data-ta-form="' + r.id + '" data-ta-form-no="' + esc(r.request_no || "") + '">View Expense Form</button>' +
      (n === 0 ? '<button type="button" class="btn-small" data-ta-bill-remind="' + r.id + '">Send Reminder to Upload Bills</button>' : "") + "</div>" +
      (n === 0 ? '<div class="te-adv-meta" data-ta-bill-note="' + r.id + '">No expense bills uploaded yet' + (at ? " \u00B7 last reminder " + esc(String(at).slice(0, 16)) : "") + "</div>" : "");
  }
  var billRemindBusy = {};
  function sendBillReminder(btn) {
    var id = Number(btn.getAttribute("data-ta-bill-remind"));
    if (billRemindBusy[id]) return;
    billRemindBusy[id] = true;
    btn.disabled = true; btn.textContent = "Sending\u2026";
    var note = document.querySelector('[data-ta-bill-note="' + id + '"]');
    srApi("remind_advance_paid_bills.php", { id: id }).then(function (d) {
      btn.textContent = "Reminder sent \u2713";
      if (note) { note.textContent = d.message || "Reminder email sent."; note.style.color = "var(--ok,#2F7A4F)"; }
      setTimeout(function () { btn.disabled = false; btn.textContent = "Send Reminder to Upload Bills"; }, 4000);
    }).catch(function (e) {
      btn.disabled = false; btn.textContent = "Send Reminder to Upload Bills";
      if (note) { note.textContent = e.message; note.style.color = "var(--red,#B85450)"; }
      else window.alert(e.message);
    }).then(function () { billRemindBusy[id] = false; });
  }

  var taLoading = 0;
  function loadTeamAdvances() {
    var list = document.getElementById("sr-ta-list");
    if (!list || !isApprover()) return;
    var mine = ++taLoading;
    var want = document.getElementById("sr-ta-status").value;
    var sum = null;
    srApi("get_advance_requests.php?all_pending=1").then(function (data) {
      return paidBillsSummary(data).then(function (s) { sum = s; return data; });
    }).then(function (data) {
      if (mine !== taLoading) return;
      var pp = selectedPerson();
      var rows = (data.requests || []).filter(function (r) {
        var a = r.approval || {}, fin = a.final_status || r.final_approval_status;
        if (pp && !(pp.id != null && String(r.user_id) === String(pp.id))) return false;
        if (want === "waiting") return r.status === "pending" && fin !== "rejected";
        if (want === "fully_approved") return fin === "fully_approved" && !a.paid;
        if (want === "paid") return !!a.paid;
        if (want === "rejected") return r.status === "rejected" || fin === "rejected";
        return true;
      });
      if (!rows.length) { list.innerHTML = '<p class="empty-note">No advance requests match this filter.</p>'; return; }
      list.innerHTML = rows.map(function (r) {
        var a = r.approval || {};
        // Card: header (request, employee, status, amount) · trip grid · approvals · actions.
        var tone = a.paid ? "paid" : (a.final_status === "fully_approved" || a.final_status === "legacy_approved") ? "ok" :
          (r.status === "rejected" || a.final_status === "rejected") ? "bad" : "warn";
        var field = function (k, v, cls) {
          return '<div class="ta-f' + (cls ? " " + cls : "") + '"><span class="ta-k">' + k + '</span><span class="ta-v">' + (v ? esc(v) : "\u2014") + "</span></div>";
        };
        var slots = (a.approvals || []).map(function (x) {
          var d = x.decision || "pending";
          return '<span class="ta-ap ta-ap-' + (d === "approved" ? "ok" : d === "rejected" ? "bad" : "warn") + '"><i></i><b>' + esc(x.label) + "</b>" +
            (x.required ? "" : '<span class="ta-opt">(optional)</span>') +
            '<span class="ta-dec">' + esc(d === "pending" ? "Pending" : d.charAt(0).toUpperCase() + d.slice(1)) + "</span>" +
            (d !== "pending" && x.at ? '<span class="ta-at">' + esc(taDate(x.at, true)) + "</span>" : "") + "</span>";
        }).join("");
        var actions = (a.can_approve || a.can_reject ? '<div class="te-actions">' +
            (a.can_approve ? '<button type="button" class="btn-small te-approve" data-ta-approve="' + r.id + '">Approve as ' + esc(a.my_slot_label || "") + "</button>" : "") +
            (a.can_reject ? '<button type="button" class="btn-small te-reject" data-ta-reject="' + r.id + '">Reject</button>' : "") + "</div>" : "") +
          (a.paid ? paidBillsActions(r, sum) : "");
        return '<div class="record-card ta-card ta-t-' + tone + '">' +
          '<div class="ta-head"><div class="ta-who"><span class="ta-no">' + esc(r.request_no) + '</span><span class="ta-emp">' + esc(r.employee_name) + "</span></div>" +
            '<div class="ta-sum"><span class="ta-badge">' + esc(a.final_label || r.status) + '</span><span class="ta-amt">' + money(r.total_advance_requested) + "</span></div></div>" +
          '<div class="ta-grid">' + field("Purpose of travel", r.purpose_of_travel, "ta-purpose") + field("From", r.travel_from) + field("To", r.travel_to) +
            field("Start date", taDate(r.date_from)) + field("End date", taDate(r.date_to)) + "</div>" +
          (slots || actions ? '<div class="ta-row">' + (slots ? '<div class="ta-appr"><span class="ta-appr-k">Approvals</span>' + slots + "</div>" : "") +
            (actions ? '<div class="ta-foot">' + actions + "</div>" : "") + "</div>" : "") +
          "</div>";
      }).join("");
      list.querySelectorAll("[data-ta-bills]").forEach(function (btn) {
        btn.addEventListener("click", function () { openPaidBills(Number(btn.getAttribute("data-ta-bills"))); });
      });
      list.querySelectorAll("[data-ta-form]").forEach(function (btn) {
        btn.addEventListener("click", function () { openExpenseForm(Number(btn.getAttribute("data-ta-form")), btn.getAttribute("data-ta-form-no") || ""); });
      });
      list.querySelectorAll("[data-ta-bill-remind]").forEach(function (btn) {
        btn.addEventListener("click", function () { sendBillReminder(btn); });
      });
      list.querySelectorAll("[data-ta-approve],[data-ta-reject]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var approve = btn.hasAttribute("data-ta-approve");
          var body = { id: Number(btn.getAttribute(approve ? "data-ta-approve" : "data-ta-reject")), status: approve ? "approved" : "rejected", remarks: "" };
          if (!approve) {
            var why = window.prompt("Reason for rejecting this Expenses Report:");
            if (!why || !why.trim()) return;
            body.remarks = why.trim();
          }
          btn.disabled = true;
          srApi("set_advance_request_status.php", body).then(function () { loadTeamAdvances(); }).catch(function (e) {
            window.alert(e.message); btn.disabled = false; loadTeamAdvances();
          });
        });
      });
    }).catch(function (e) { if (mine === taLoading) list.innerHTML = '<p class="empty-note">' + esc(e.message) + "</p>"; });
  }

  var teLoading = 0;
  function loadTeamExpenses() {
    var list = document.getElementById("sr-te-list");
    if (!list || !isApprover()) return;
    var mine = ++teLoading;
    loadTeamAdvances();
    team(viewer()).then(function (ppl) {
      var pp = selectedPerson();
      var status = document.getElementById("sr-te-status").value;
      var q = "get_team_expenses.php?status=" + encodeURIComponent(status) + (pp && pp.id != null ? "&user_id=" + encodeURIComponent(pp.id) : "");
      return srApi(q).then(function (data) {
        if (mine !== teLoading) return;
        // Everyone's (nothing waiting for approval may be hidden); the
        // Employee list narrows it to one person (user_id above).
        var rows = data.expenses || [];
        var total = 0, payable = 0;
        rows.forEach(function (r) { if (r.payment_status !== "rejected") { total += Number(r.total_amount) || 0; payable += Number(r.balance_payable) || 0; } });
        document.getElementById("sr-te-totals").innerHTML = "<span>" + rows.length + " expense" + (rows.length === 1 ? "" : "s") +
          "</span><strong>" + money(total) + (payable ? " \u00B7 to pay " + money(payable) : "") + "</strong>";
        if (!rows.length) { list.innerHTML = '<p class="empty-note">No expenses match this filter.</p>'; return; }
        list.innerHTML = rows.map(function (r) {
          var bills = (r.attachments || []).map(function (a, i) {
            return '<a class="attachment-link" href="' + esc(a) + '" target="_blank" rel="noopener">Bill' + (r.attachments.length > 1 ? " " + (i + 1) : "") + "</a>";
          }).join(" ");
          var st = r.payment_status;
          var actions = (st === "submitted" ? '<button type="button" class="btn-small te-approve" data-te-approve="' + r.id + '" data-te-ver="' + r.version + '">Approve</button>' : "") +
            (st === "submitted" || st === "approved" ? '<button type="button" class="btn-small te-reject" data-te-reject="' + r.id + '" data-te-ver="' + r.version + '">Reject</button>' : "");
          return '<div class="record-card">' +
            '<div class="rc-top"><span>' + esc(r.employee_name) + " \u00B7 " + money(r.total_amount) + "</span><span>" + esc(r.expense_date) + "</span></div>" +
            '<div class="rc-sub">' + esc(r.description || "") + (r.notes ? " \u00B7 " + esc(r.notes) : "") + (r.advance_request_no ? " \u00B7 " + esc(r.advance_request_no) : "") + "</div>" +
            '<div class="rc-badges"><span class="badge' + (st === "paid" || st === "approved" ? " green" : st === "rejected" ? " st-rejected" : " st-submitted") + '">' + esc(r.status_label || st) + "</span>" +
            (r.status_remarks ? '<span class="badge gray">' + esc(r.status_remarks) + "</span>" : "") + "</div>" +
            (bills ? '<div style="margin-top:6px;">' + bills + "</div>" : "") +
            (actions ? '<div class="te-actions">' + actions + "</div>" : "") +
            "</div>";
        }).join("");
        list.querySelectorAll("[data-te-approve],[data-te-reject]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            var approve = btn.hasAttribute("data-te-approve");
            var body = { id: Number(btn.getAttribute(approve ? "data-te-approve" : "data-te-reject")), if_version: Number(btn.getAttribute("data-te-ver")),
                         payment_status: approve ? "approved" : "rejected" };
            if (!approve) {
              var why = window.prompt("Reason for rejecting this expense:");
              if (!why || !why.trim()) return;
              body.remarks = why.trim();
            }
            btn.disabled = true;
            srApi("set_expense_status.php", body).then(function () { loadTeamExpenses(); }).catch(function (e) {
              window.alert(e.message); btn.disabled = false; loadTeamExpenses();
            });
          });
        });
      });
    }).catch(function (e) {
      if (mine === teLoading) list.innerHTML = '<p class="empty-note">' + esc(e.message) + "</p>";
    });
  }

  // ---------------- Expense errors that can't be missed ----------------
  // app.js writes a refused save into a small red line next to the Save
  // button (#expense-error, #t-error), easy to overlook: nothing is stored
  // then. Echo it as a pop-up that stays until dismissed, outline the field,
  // and when the employee has no Advance Expense Request yet (the server
  // refuses every expense then) say so above the form with a button.
  function openNewAdvance() {
    var hub = document.getElementById("btn-open-advance-hub");
    if (hub) hub.click();
    setTimeout(function () { var n = document.getElementById("btn-adv-new"); if (n) n.click(); }, 400);
  }
  function srAlert(msg, advance) {
    var box = document.getElementById("sr-alert");
    if (!box) {
      box = document.createElement("div");
      box.id = "sr-alert";
      box.setAttribute("role", "alertdialog");
      box.setAttribute("aria-live", "assertive");
      document.body.appendChild(box);
    }
    box.innerHTML = '<div class="sr-alert-card"><div class="sr-alert-title">Not saved</div><div class="sr-alert-msg"></div>' +
      '<div class="sr-alert-actions">' + (advance ? '<button type="button" class="btn-small sr-alert-new">+ New Advance Expense Request</button>' : "") +
      '<button type="button" class="btn-small sr-alert-ok">OK</button></div></div>';
    box.querySelector(".sr-alert-msg").textContent = msg;
    box.classList.add("show");
    box.querySelector(".sr-alert-ok").addEventListener("click", function () { box.classList.remove("show"); });
    var nb = box.querySelector(".sr-alert-new");
    if (nb) nb.addEventListener("click", function () { box.classList.remove("show"); openNewAdvance(); });
  }
  function watchExpenseErrors() {
    ["expense-error", "t-error"].forEach(function (id) {
      var el = document.getElementById(id);
      if (!el || el.getAttribute("data-sr-watch")) return;
      el.setAttribute("data-sr-watch", "1");
      new MutationObserver(function () {
        var msg = (el.textContent || "").trim();
        if (!msg) return;
        var advance = /advance/i.test(msg);
        var sel = document.getElementById("e-advance-select");
        if (advance && sel) {
          sel.classList.add("sr-field-error");
          sel.scrollIntoView({ block: "center", behavior: "smooth" });
        } else {
          el.scrollIntoView({ block: "center", behavior: "smooth" });
        }
        srAlert(msg, advance);
      }).observe(el, { childList: true, characterData: true, subtree: true });
    });
    var sel = document.getElementById("e-advance-select");
    if (sel && !sel.getAttribute("data-sr-watch")) {
      sel.setAttribute("data-sr-watch", "1");
      sel.addEventListener("change", function () { if (sel.value) sel.classList.remove("sr-field-error"); });
    }
    // No advance request yet: a clear box above the form, not a grey hint.
    var hint = document.getElementById("e-advance-hint");
    if (hint && !hint.getAttribute("data-sr-watch")) {
      hint.setAttribute("data-sr-watch", "1");
      var check = function () {
        var none = /No advance requests yet/i.test(hint.textContent || "");
        var box = document.getElementById("sr-adv-needed");
        if (none && !box) {
          box = document.createElement("div");
          box.id = "sr-adv-needed";
          box.innerHTML = "<strong>You can\u2019t save expenses yet.</strong> Every expense must be drawn against one of your " +
            "Advance Expense Requests, and you have none. Submit one first, then pick it in \u201CAdvance Expenses\u201D below." +
            '<div><button type="button" class="btn-small">+ New Advance Expense Request</button></div>';
          box.querySelector("button").addEventListener("click", openNewAdvance);
          var anchor = document.getElementById("btn-open-advance-hub");
          (anchor || hint).insertAdjacentElement("beforebegin", box);
        }
        if (box) box.style.display = none ? "" : "none";
      };
      new MutationObserver(check).observe(hint, { childList: true, characterData: true, subtree: true });
      check();
    }
  }

  // ---------------- read-only Logbook cards ----------------
  function markCards() {
    document.querySelectorAll('[data-taskid^="lb_"],[data-assign-lead^="lb_"]').forEach(function (el) {
      var card = el.closest(".record-card");
      if (!card) return;
      if (!card.getAttribute("data-logbook")) {
        card.setAttribute("data-logbook", "1");
        var badge = card.querySelector(".rc-badges .badge");
        if (badge) badge.textContent = "Logbook";
        var note = document.createElement("span");
        note.className = "rc-sub";
        note.textContent = " \u00B7 From Logbook \u2014 update it in Logbook";
        (el.parentNode || card).appendChild(note);
      }
      el.remove();
    });
  }

  function start() {
    setupApproverView();
    addEmployeeFilters();
    watchExpenseErrors();
    if (isApprover()) loadTeamHome();   // Home may already be showing when this script arrives
    markCards();
    new MutationObserver(markCards).observe(document.body, { childList: true, subtree: true });
    // Signing in / out happens without a page load: re-check who is viewing.
    window.addEventListener("storage", setupApproverView);
    document.addEventListener("click", function (e) {
      if (e.target && e.target.closest && e.target.closest('.tab-btn[data-view="expense"], .tab-btn[data-view="visit"], .tab-btn[data-view="home"]')) setupApproverView();
    }, true);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();

  // For tests.
  window.__srLogbookTasks = { teamTasks: teamTasks };
})();
