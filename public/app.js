(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var els = {
    form: $("filter-form"), search: $("search"), domain: $("domain"), mode: $("mode"),
    results: $("results"), count: $("count"), empty: $("empty"), error: $("error"),
    errorText: $("error-text"), retry: $("retry"), pager: $("pager"), prev: $("prev"),
    next: $("next"), pageInfo: $("page-info"),
    dialog: $("apply-dialog"), applyForm: $("apply-form"), applyTitle: $("apply-title"),
    applySub: $("apply-sub"), formStatus: $("form-status"), submit: $("apply-submit"),
    cancel: $("apply-cancel"), success: $("apply-success"), done: $("apply-done"), noteCount: $("a-note-count")
  };

  var PAGE_SIZE = 9;
  var state = { page: 1, q: "", domain: "", mode: "" };
  var items = [];          // current page of internships
  var applied = {};        // internship ids applied to in this session
  var controller = null;   // cancels stale list requests
  var currentInternship = null;
  var lastFocus = null;

  // Escape text before putting it into HTML (prevents XSS from API data).
  function esc(s) {
    var d = document.createElement("div");
    d.textContent = String(s);
    return d.innerHTML;
  }

  // ---------- API helper ----------
  // Returns parsed JSON or throws an Error with .status, .code, .details.
  function api(path, options) {
    return fetch(path, options).then(function (res) {
      if (res.status === 204) return null;
      return res.json().catch(function () { return {}; }).then(function (body) {
        if (!res.ok) {
          var e = (body && body.error) || {};
          var err = new Error(e.message || "Request failed (" + res.status + ")");
          err.status = res.status; err.code = e.code; err.details = e.details || [];
          throw err;
        }
        return body;
      });
    });
  }

  // ---------- List: loading / error / empty / data ----------
  function showSkeleton() {
    els.results.setAttribute("aria-busy", "true");
    els.results.hidden = false;
    els.empty.hidden = true; els.error.hidden = true; els.pager.hidden = true;
    els.count.textContent = "Loading internships…";
    var html = "";
    for (var i = 0; i < 6; i++) html += '<article class="card skeleton" aria-hidden="true"><div class="sk sk-s"></div><div class="sk sk-l"></div><div class="sk sk-m"></div><div class="sk sk-m"></div></article>';
    els.results.innerHTML = html;
  }

  function cardHTML(it) {
    var skills = (it.skills || []).map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("");
    var done = applied[it.id];
    return '<article class="card" aria-labelledby="t' + it.id + '">' +
      '<p class="badge">' + esc(it.domain) + "</p>" +
      '<h2 id="t' + it.id + '">' + esc(it.title) + "</h2>" +
      '<p class="company">' + esc(it.company) + "</p>" +
      '<p class="desc">' + esc(it.description) + "</p>" +
      '<ul class="skills" aria-label="Skills">' + skills + "</ul>" +
      '<dl class="meta">' +
        "<div><dt>Mode</dt><dd>" + esc(it.mode) + "</dd></div>" +
        "<div><dt>Location</dt><dd>" + esc(it.location) + "</dd></div>" +
        "<div><dt>Stipend</dt><dd>₹" + Number(it.stipend).toLocaleString("en-IN") + "/mo</dd></div>" +
        "<div><dt>Duration</dt><dd>" + Number(it.duration_months) + " months</dd></div>" +
      "</dl>" +
      '<button class="btn" type="button" data-apply="' + Number(it.id) + '"' + (done ? " disabled" : "") +
      ' aria-label="' + (done ? "Applied to " : "Apply to ") + esc(it.title) + " at " + esc(it.company) + '">' + (done ? "Applied ✓" : "Apply") + "</button>" +
      "</article>";
  }

  function load() {
    if (controller) controller.abort();
    controller = new AbortController();
    var thisController = controller;
    showSkeleton();

    var p = new URLSearchParams({ page: state.page, limit: PAGE_SIZE });
    if (state.q) p.set("q", state.q);
    if (state.domain) p.set("domain", state.domain);
    if (state.mode) p.set("mode", state.mode);

    return api("/api/internships?" + p.toString(), { signal: thisController.signal }).then(function (body) {
      items = body.data;
      var m = body.meta;
      els.results.setAttribute("aria-busy", "false");
      els.results.innerHTML = items.map(cardHTML).join("");
      els.results.hidden = items.length === 0;
      els.empty.hidden = items.length !== 0;
      els.pager.hidden = m.totalPages <= 1;
      els.prev.disabled = m.page <= 1;
      els.next.disabled = m.page >= m.totalPages;
      els.pageInfo.textContent = "Page " + m.page + " of " + m.totalPages;
      els.count.textContent = m.total + (m.total === 1 ? " internship found" : " internships found");
    }).catch(function (err) {
      if (err.name === "AbortError") return; // a newer request replaced this one
      els.results.setAttribute("aria-busy", "false");
      els.results.hidden = true; els.pager.hidden = true; els.empty.hidden = true;
      els.count.textContent = "";
      els.errorText.textContent = err.status === 429
        ? "Too many requests. Please wait a few minutes and try again."
        : err.status ? err.message : "We can't reach the server. Check your connection and try again.";
      els.error.hidden = false;
      els.retry.focus();
    });
  }

  function loadDomains() {
    api("/api/domains").then(function (body) {
      body.data.forEach(function (d) {
        var o = document.createElement("option");
        o.value = d; o.textContent = d;   // textContent: safe
        els.domain.appendChild(o);
      });
    }).catch(function () { /* filter still works without the list */ });
  }

  // ---------- Filters ----------
  var timer;
  els.search.addEventListener("input", function () {
    clearTimeout(timer);
    timer = setTimeout(function () { state.q = els.search.value.trim(); state.page = 1; load(); }, 300);
  });
  els.domain.addEventListener("change", function () { state.domain = els.domain.value; state.page = 1; load(); });
  els.mode.addEventListener("change", function () { state.mode = els.mode.value; state.page = 1; load(); });
  els.form.addEventListener("submit", function (e) { e.preventDefault(); });
  els.form.addEventListener("reset", function () {
    setTimeout(function () { state = { page: 1, q: "", domain: "", mode: "" }; load(); }, 0);
  });
  els.retry.addEventListener("click", load);
  els.prev.addEventListener("click", function () { if (state.page > 1) { state.page--; load().then(scrollTop); } });
  els.next.addEventListener("click", function () { state.page++; load().then(scrollTop); });
  function scrollTop() { els.results.focus({ preventScroll: true }); window.scrollTo({ top: 0, behavior: "smooth" }); }

  // ---------- Application form ----------
  var fields = {
    full_name: { input: $("a-name"), err: $("a-name-err") },
    email: { input: $("a-email"), err: $("a-email-err") },
    phone: { input: $("a-phone"), err: $("a-phone-err") },
    cover_note: { input: $("a-note"), err: $("a-note-err") }
  };

  // Same rules as the server (src/validate.js). The server is still the source of truth.
  function validate(v) {
    var e = {};
    var name = v.full_name.trim().replace(/\s+/g, " ");
    if (name.length < 2 || name.length > 80) e.full_name = "Full name must be 2-80 characters";
    else if (!/^[\p{L}\p{M}'. -]+$/u.test(name)) e.full_name = "Use letters, spaces, apostrophes, dots and hyphens only";
    var email = v.email.trim();
    if (!email) e.email = "Email is required";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) e.email = "Enter a valid email address";
    var phone = v.phone.replace(/[\s-]/g, "");
    if (phone && !/^\+?\d{10,15}$/.test(phone)) e.phone = "Phone must be 10-15 digits (optional + prefix)";
    var note = v.cover_note.trim();
    if (note.length < 10 || note.length > 1000) e.cover_note = "Cover note must be 10-1000 characters";
    return e;
  }

  function setFieldError(name, msg) {
    var f = fields[name]; if (!f) return;
    f.err.textContent = msg || "";
    if (msg) f.input.setAttribute("aria-invalid", "true"); else f.input.removeAttribute("aria-invalid");
  }
  function clearErrors() {
    Object.keys(fields).forEach(function (n) { setFieldError(n, ""); });
    els.formStatus.hidden = true; els.formStatus.textContent = "";
  }
  function showStatus(msg) { els.formStatus.textContent = msg; els.formStatus.hidden = false; }

  function openApply(id, trigger) {
    currentInternship = items.filter(function (i) { return i.id === id; })[0];
    if (!currentInternship) return;
    lastFocus = trigger;
    els.applyForm.reset(); clearErrors();
    els.noteCount.textContent = "0";
    els.applyForm.hidden = false; els.success.hidden = true;
    els.applyTitle.textContent = "Apply: " + currentInternship.title;
    els.applySub.textContent = currentInternship.company + " · " + currentInternship.mode + " · " + currentInternship.location;
    els.dialog.showModal();
    fields.full_name.input.focus();
  }
  function closeApply() { if (els.dialog.open) els.dialog.close(); }

  els.results.addEventListener("click", function (e) {
    var b = e.target.closest("button[data-apply]");
    if (b) openApply(Number(b.getAttribute("data-apply")), b);
  });
  els.cancel.addEventListener("click", closeApply);
  els.done.addEventListener("click", closeApply);
  els.dialog.addEventListener("close", function () {
    if (lastFocus && document.body.contains(lastFocus)) lastFocus.focus();
  });
  els.dialog.addEventListener("click", function (e) { if (e.target === els.dialog) closeApply(); }); // click on backdrop
  fields.cover_note.input.addEventListener("input", function () { els.noteCount.textContent = fields.cover_note.input.value.length; });
  Object.keys(fields).forEach(function (n) {
    fields[n].input.addEventListener("input", function () { setFieldError(n, ""); });
  });

  els.applyForm.addEventListener("submit", function (e) {
    e.preventDefault();
    clearErrors();
    var values = {
      full_name: fields.full_name.input.value, email: fields.email.input.value,
      phone: fields.phone.input.value, cover_note: fields.cover_note.input.value
    };
    var errs = validate(values);
    var keys = Object.keys(errs);
    if (keys.length) {
      keys.forEach(function (k) { setFieldError(k, errs[k]); });
      showStatus("Please fix " + keys.length + (keys.length === 1 ? " field" : " fields") + " and try again.");
      fields[keys[0]].input.focus();
      return;
    }

    els.submit.disabled = true;
    els.submit.textContent = "Submitting…";
    var payload = {
      internship_id: currentInternship.id, full_name: values.full_name.trim(), email: values.email.trim(),
      phone: values.phone.trim() || undefined, cover_note: values.cover_note.trim()
    };

    api("/api/applications", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload)
    }).then(function () {
      applied[currentInternship.id] = true;
      els.applyForm.hidden = true; els.success.hidden = false;
      els.done.focus();
      var btn = els.results.querySelector('button[data-apply="' + currentInternship.id + '"]');
      if (btn) { btn.disabled = true; btn.textContent = "Applied ✓"; }
    }).catch(function (err) {
      if (err.status === 400 && err.details && err.details.length) {
        // Server-side validation errors are shown next to the fields.
        var first;
        err.details.forEach(function (d) { if (fields[d.field]) { setFieldError(d.field, d.message); first = first || d.field; } });
        showStatus(err.message);
        if (first) fields[first].input.focus();
      } else if (err.status === 409) {
        showStatus("You have already applied to this internship with this email.");
      } else if (err.status === 429) {
        showStatus("Too many attempts. Please wait a few minutes and try again.");
      } else if (err.status) {
        showStatus("Something went wrong (" + err.status + "). Please try again.");
      } else {
        showStatus("We can't reach the server. Check your connection and try again.");
      }
    }).then(function () {
      els.submit.disabled = false;
      els.submit.textContent = "Submit application";
    });
  });

  // "/" focuses search; Escape closes the dialog natively.
  document.addEventListener("keydown", function (e) {
    var tag = (document.activeElement && document.activeElement.tagName) || "";
    if (e.key === "/" && tag !== "INPUT" && tag !== "SELECT" && tag !== "TEXTAREA" && !els.dialog.open) {
      e.preventDefault(); els.search.focus();
    }
  });

  loadDomains();
  load();
})();
