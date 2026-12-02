/* =====================================================================
   Advance Expense Request form: "Travelled by" Flight / Train / Bus picker
   (layout: assets/css/adv-form.css). Loaded after app.js.

   app.js draws one block of fields per travel type in #adv-travel-rows
   (renderAdvTravelRows) and always submits all three, with empty fields
   sent as before. This script only decides which of those blocks are on
   screen:
     * a block is shown while its button is selected; any combination can
       be selected (Flight + Train, ...);
     * opening a saved request selects every type that has details;
     * a viewed (read-only) request shows only the types it has.
   Nothing in app.js, the field names or the request it sends changes.
   Removing a type that has typed details asks first and then empties those
   fields (exactly as if the user had deleted them), so nothing hidden is
   ever submitted; a type with tickets already uploaded stays shown.
   ===================================================================== */
(function () {
  "use strict";
  var rows = document.getElementById("adv-travel-rows");
  var bar = document.getElementById("aef-mode-bar");
  var hint = document.getElementById("aef-mode-hint");
  if (!rows || !bar || !hint) return;

  var SECS = ["flight", "train", "bus"];
  var NAMES = { flight: "Flight", train: "Train", bus: "Bus" };
  var DEFAULT_HINT = "Select one or more — only the selected travel details are shown.";
  var selected = {};
  var note = "";

  function rowFor(sec) {
    var t = rows.querySelector(".adv-t-ticketno[data-sec='" + sec + "']");
    return t ? t.closest(".aef-travel-row") : null;
  }
  function fieldsOf(row) {
    return Array.prototype.slice.call(row.querySelectorAll("input:not([type=file])"));
  }
  function hasUploaded(row) { return !!row.querySelector(".attachment-link"); }
  function hasData(row) {
    if (hasUploaded(row)) return true;
    var file = row.querySelector("input[type=file]");
    if (file && file.files && file.files.length) return true;
    return fieldsOf(row).some(function (inp) {
      var v = (inp.value || "").trim();
      return inp.type === "number" ? Number(v) > 0 : v !== "";
    });
  }
  function isReadOnly() {
    var first = rows.querySelector("input");
    return !!(first && first.disabled);
  }
  function buttons() { return Array.prototype.slice.call(bar.querySelectorAll(".aef-mode")); }

  function apply() {
    var readOnly = isReadOnly();
    var shown = [];
    SECS.forEach(function (sec) {
      var row = rowFor(sec);
      if (!row) return;
      row.setAttribute("data-mode", sec);
      row.classList.toggle("aef-off", !selected[sec]);
      if (selected[sec]) shown.push(NAMES[sec]);
    });
    buttons().forEach(function (b) {
      var sec = b.getAttribute("data-mode");
      b.setAttribute("aria-pressed", selected[sec] ? "true" : "false");
      b.disabled = readOnly;
    });
    var text = note;
    if (!text) {
      if (readOnly) text = shown.length ? "" : "No out-station travel in this request.";
      else text = shown.length ? "Showing " + shown.join(" + ") + " details. Select again to remove." : DEFAULT_HINT;
    }
    hint.textContent = text;
    hint.classList.toggle("aef-mode-note", !!note);
  }

  // app.js re-draws the rows each time the form opens (new, edit or view).
  function reset() {
    selected = {};
    note = "";
    SECS.forEach(function (sec) {
      var row = rowFor(sec);
      selected[sec] = !!(row && hasData(row));
    });
    apply();
  }

  function clearRow(row) {
    fieldsOf(row).forEach(function (inp) {
      inp.value = "";
      inp.dispatchEvent(new Event("input", { bubbles: true }));   // app.js recalculates the totals
    });
    var file = row.querySelector("input[type=file]");
    if (file && file.files && file.files.length) {
      file.value = "";
      file.dispatchEvent(new Event("change", { bubbles: true })); // app.js drops the staged tickets
    }
  }

  bar.addEventListener("click", function (e) {
    var b = e.target.closest(".aef-mode");
    if (!b || b.disabled || isReadOnly()) return;
    var sec = b.getAttribute("data-mode");
    var row = rowFor(sec);
    if (!row) return;
    note = "";
    if (!selected[sec]) {
      selected[sec] = true;
      apply();
      var first = row.querySelector("input:not([type=file])");
      if (first) first.focus();
      return;
    }
    if (hasUploaded(row)) {
      note = NAMES[sec] + " has tickets already uploaded, so it stays shown.";
      apply();
      return;
    }
    if (hasData(row)) {
      if (!window.confirm("Remove the " + NAMES[sec] + " details you entered? They will not be submitted.")) return;
      clearRow(row);
    }
    selected[sec] = false;
    apply();
  });

  if (!window.MutationObserver) {   // very old browser: every travel type stays on screen, as before
    bar.style.display = "none";
    return;
  }
  new MutationObserver(reset).observe(rows, { childList: true });
  reset();
})();
