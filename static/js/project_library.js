(function () {
  "use strict";

  var root = document.querySelector("#project-library");
  if (!root) return;

  var searchUrl = root.dataset.searchUrl;
  var form = document.querySelector("#project-filter-form");
  var results = document.querySelector("#project-results");
  var resultCount = document.querySelector("#project-result-count");
  var pagination = document.querySelector("#project-pagination");
  var previousButton = document.querySelector("#project-page-previous");
  var nextButton = document.querySelector("#project-page-next");
  var pageLabel = document.querySelector("#project-page-label");
  var favoritesButton = document.querySelector("#favorites-only");
  var csrfInput = document.querySelector("#project-csrf input[name=csrfmiddlewaretoken]");
  var currentPage = 1;
  var totalPages = 1;
  var favoritesOnly = false;
  var sequence = 0;
  var searchTimer = null;

  function csrfToken() { return csrfInput ? csrfInput.value : ""; }

  function projectCard(project) {
    var article = document.createElement("article");
    article.className = "project-card";
    var art = document.createElement("div");
    art.className = "project-art art-" + project.category_slug;
    var icon = document.createElement("span");
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = project.category_icon || "✦";
    var code = document.createElement("small");
    code.textContent = project.project_id;
    art.append(icon, code);

    var body = document.createElement("div");
    body.className = "project-card-content";
    var top = document.createElement("div");
    top.className = "project-card-top";
    var category = document.createElement("span");
    category.className = "project-category";
    category.textContent = project.category;
    var favorite = document.createElement("button");
    favorite.className = "favorite-button";
    favorite.type = "button";
    favorite.dataset.favoriteButton = "";
    favorite.dataset.slug = project.slug;
    favorite.setAttribute("aria-pressed", String(project.is_favorite));
    favorite.setAttribute("aria-label", project.is_favorite ? "Remove " + project.title + " from saved projects" : "Save " + project.title);
    favorite.textContent = project.is_favorite ? "♥" : "♡";
    top.append(category, favorite);

    var title = document.createElement("h3");
    title.textContent = project.title;
    var summary = document.createElement("p");
    summary.textContent = project.short_description;
    var meta = document.createElement("div");
    meta.className = "project-card-meta";
    [project.difficulty, "₹" + project.estimated_budget_inr, project.estimated_hours + " h"].forEach(function (text) {
      var tag = document.createElement("span");
      tag.textContent = text;
      meta.appendChild(tag);
    });
    var link = document.createElement("a");
    link.className = "btn small project-card-link";
    link.href = project.url;
    link.textContent = "View project ↗";
    body.append(top, title, summary, meta, link);
    article.append(art, body);
    return article;
  }

  async function loadProjects(page) {
    currentPage = page || 1;
    var requestSequence = ++sequence;
    var params = new URLSearchParams(new FormData(form));
    params.set("page", String(currentPage));
    if (favoritesOnly) params.set("favorites", "1");
    results.setAttribute("aria-busy", "true");
    try {
      var response = await fetch(searchUrl + "?" + params.toString(), {headers: {"Accept": "application/json"}});
      if (!response.ok) throw new Error("The project list could not be loaded.");
      var data = await response.json();
      if (requestSequence !== sequence) return;
      results.replaceChildren();
      if (!data.results.length) {
        var empty = document.createElement("div");
        empty.className = "project-empty";
        empty.innerHTML = '<span aria-hidden="true">⌕</span><h3>No matching projects yet</h3><p>Try a wider budget or clear one of the filters.</p>';
        results.appendChild(empty);
      } else {
        data.results.forEach(function (project) { results.appendChild(projectCard(project)); });
      }
      resultCount.textContent = data.total + (data.total === 1 ? " project" : " projects");
      totalPages = data.pages;
      pageLabel.textContent = "Page " + data.page + " of " + data.pages;
      pagination.hidden = data.pages <= 1;
      previousButton.disabled = data.page <= 1;
      nextButton.disabled = data.page >= data.pages;
    } catch (error) {
      if (requestSequence !== sequence) return;
      resultCount.textContent = error.message;
    } finally {
      if (requestSequence === sequence) results.removeAttribute("aria-busy");
    }
  }

  form.addEventListener("input", function (event) {
    if (event.target.id === "project-search") {
      window.clearTimeout(searchTimer);
      searchTimer = window.setTimeout(function () { loadProjects(1); }, 180);
    }
  });
  form.addEventListener("change", function () { loadProjects(1); });
  form.addEventListener("reset", function () {
    favoritesOnly = false;
    favoritesButton.setAttribute("aria-pressed", "false");
    favoritesButton.textContent = "♡ Saved projects";
    window.setTimeout(function () { loadProjects(1); }, 0);
  });
  favoritesButton.addEventListener("click", function () {
    favoritesOnly = !favoritesOnly;
    favoritesButton.setAttribute("aria-pressed", String(favoritesOnly));
    favoritesButton.textContent = favoritesOnly ? "♥ Saved only" : "♡ Saved projects";
    loadProjects(1);
  });
  previousButton.addEventListener("click", function () { if (currentPage > 1) loadProjects(currentPage - 1); });
  nextButton.addEventListener("click", function () { if (currentPage < totalPages) loadProjects(currentPage + 1); });

  root.addEventListener("click", async function (event) {
    var button = event.target.closest("[data-favorite-button]");
    if (!button) return;
    var isFavorite = button.getAttribute("aria-pressed") !== "true";
    button.disabled = true;
    try {
      var response = await fetch("/api/projects/" + encodeURIComponent(button.dataset.slug) + "/favorite/", {
        method: "POST",
        headers: {"Content-Type": "application/json", "X-CSRFToken": csrfToken()},
        body: JSON.stringify({favorite: isFavorite})
      });
      var data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not update your saved projects.");
      if (favoritesOnly && !data.is_favorite) {
        loadProjects(currentPage);
        return;
      }
      button.setAttribute("aria-pressed", String(data.is_favorite));
      button.setAttribute("aria-label", data.is_favorite ? "Remove project from saved projects" : "Save project");
      button.textContent = data.is_favorite ? "♥" : "♡";
      button.title = data.favorite_count + " students saved this project";
    } catch (error) {
      button.title = error.message;
    } finally {
      button.disabled = false;
    }
  });

  loadProjects(1);
}());
