/* Space page: NASA data cards and Gemini space tutor. */
(function () {
  "use strict";
  var $ = function (s) { return document.querySelector(s); };
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }
  async function get(url) {
    var r = await fetch(url), d = await r.json();
    if (!r.ok) throw new Error(d.error || "NASA data is temporarily unavailable.");
    return d;
  }
  function fail(root, error) { root.replaceChildren(el("p", "space-error", error.message)); }

  async function apod(refresh) {
    var root = $("#nasa-apod");
    try {
      var d = await get("/api/space/apod/" + (refresh ? "?refresh=1" : ""));
      if (Array.isArray(d)) d = d[0] || {};
      var layout = el("div", "apod-layout"), visual = el("div", "apod-visual"), copy = el("div", "apod-copy");
      if (d.image_url) {
        var img = el("img", "apod-image"); img.src = d.image_url; img.alt = d.title; img.loading = "lazy"; visual.appendChild(img);
      } else {
        visual.appendChild(el("p", "space-loading", "Open NASA’s feature to view today’s media."));
      }
      copy.append(el("div", "eyebrow", "ASTRONOMY PICTURE OF THE DAY · " + d.date),
        el("h3", "", d.title), el("p", "apod-explanation", d.explanation));
      if (d.copyright) copy.appendChild(el("small", "apod-credit", "Image credit: " + d.copyright));
      var link = el("a", "apod-source", "View on NASA ↗"); link.href = d.page_url; link.target = "_blank"; link.rel = "noopener noreferrer"; copy.appendChild(link);
      layout.append(visual, copy); root.replaceChildren(layout);
    } catch (e) { fail(root, e); }
  }
  async function asteroids(refresh) {
    var root = $("#nasa-asteroids");
    try {
      var d = await get("/api/space/asteroids/" + (refresh ? "?refresh=1" : ""));
      var list = el("div", "asteroid-cards");
      (d.items || []).forEach(function (a) {
        var card = el("article", "asteroid-item");
        card.appendChild(el("div", "asteroid-top", a.name + (a.hazard ? " · POTENTIALLY HAZARDOUS" : "")));
        card.appendChild(el("p", "", "Approach " + a.date + " · " + Math.round(a.km).toLocaleString() + " km · " + a.kps.toFixed(1) + " km/s"));
        card.appendChild(el("small", "", "Estimated diameter up to " + Math.round(a.diameter).toLocaleString() + " m"));
        if (a.url) { var link = el("a", "asteroid-link", "JPL record ↗"); link.href = a.url; link.target = "_blank"; link.rel = "noopener noreferrer"; card.appendChild(link); }
        list.appendChild(card);
      });
      root.replaceChildren(el("p", "asteroid-count", d.count + " tracked · " + d.start + " to " + d.end), list);
    } catch (e) { fail(root, e); }
  }
  async function epic(refresh) {
    var root = $("#nasa-epic");
    try {
      var d = await get("/api/space/epic/" + (refresh ? "?refresh=1" : ""));
      var img = el("img", "epic-image"); img.src = d.image_url; img.alt = d.caption; img.loading = "lazy";
      root.replaceChildren(img, el("small", "epic-date", d.date), el("p", "epic-caption", d.caption));
    } catch (e) { fail(root, e); }
  }

  var form = $("#space-search-form");
  if (form) {
    var query = $("#space-query"), button = $("#space-search-button"), status = $("#space-search-status");
    var answer = $("#space-answer");
    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      if (!query.value.trim() || button.disabled) return;
      button.disabled = true; status.textContent = "Asking Gemini…"; answer.hidden = true;
      try {
        var csrf = form.querySelector("[name=csrfmiddlewaretoken]");
        var response = await fetch("/api/space/ask/", {
          method: "POST", headers: {"Content-Type": "application/json", "X-CSRFToken": csrf ? csrf.value : ""},
          body: JSON.stringify({question: query.value.trim()})
        });
        var d = await response.json(); if (!response.ok) throw new Error(d.error || "Gemini could not answer right now.");
        var briefing = el("div", "space-answer-copy", d.answer);
        answer.replaceChildren(el("h3", "", "Your space briefing"), briefing, el("small", "answer-source", d.answer_source));
        answer.hidden = false;
        status.textContent = d.answer_source || "Gemini answered your question.";
      } catch (e) { status.textContent = e.message; }
      finally { button.disabled = false; }
    });
    document.querySelectorAll("[data-query]").forEach(function (b) {
      b.addEventListener("click", function () { query.value = b.dataset.query; form.requestSubmit(); });
    });
    document.querySelectorAll(".ask-topic").forEach(function (b) {
      b.addEventListener("click", function () {
        query.value = "Explain " + b.dataset.topic + " in simple words, step by step, with an example.";
        form.requestSubmit(); form.scrollIntoView({behavior: "smooth", block: "center"});
      });
    });
  }
  $("#apod-refresh").addEventListener("click", function () { apod(true); });
  $("#asteroid-refresh").addEventListener("click", function () { asteroids(true); });
  $("#epic-refresh").addEventListener("click", function () { epic(true); });
  apod(false); asteroids(false); epic(false);
}());
