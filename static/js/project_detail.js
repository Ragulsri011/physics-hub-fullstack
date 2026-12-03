(function () {
  "use strict";

  var page = document.querySelector(".project-detail-page");
  if (!page) return;
  var csrfInput = document.querySelector("#project-csrf input[name=csrfmiddlewaretoken]");
  var tabs = Array.prototype.slice.call(document.querySelectorAll("[data-project-tab]"));
  var panels = Array.prototype.slice.call(document.querySelectorAll("[data-tab-panel]"));
  var completedTabs = [];
  try {
    completedTabs = JSON.parse(document.querySelector("#project-completed-tabs").textContent) || [];
  } catch (error) {
    completedTabs = [];
  }
  var activeTab = page.dataset.currentTab || "overview";
  var progressTimer = null;
  var chatMessages = [];

  function csrfToken() { return csrfInput ? csrfInput.value : ""; }

  function selectTab(name, markComplete) {
    if (!tabs.some(function (tab) { return tab.dataset.projectTab === name; })) name = "overview";
    activeTab = name;
    tabs.forEach(function (tab) {
      var active = tab.dataset.projectTab === name;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
    });
    panels.forEach(function (panel) { panel.hidden = panel.dataset.tabPanel !== name; });
    if (markComplete && completedTabs.indexOf(name) === -1) completedTabs.push(name);
    saveProgress();
  }

  async function saveProgress() {
    var checkedSteps = Array.prototype.slice.call(document.querySelectorAll(".project-step-check:checked"))
      .map(function (input) { return input.dataset.stepId; });
    try {
      var response = await fetch(page.dataset.progressUrl, {
        method: "POST",
        headers: {"Content-Type": "application/json", "X-CSRFToken": csrfToken()},
        body: JSON.stringify({current_tab: activeTab, completed_tabs: completedTabs, checked_steps: checkedSteps})
      });
      var data = await response.json();
      if (!response.ok) throw new Error(data.error || "Progress could not be saved.");
      var progress = Math.max(0, Math.min(100, Number(data.percent) || 0));
      document.querySelector("#project-progress-bar").style.width = progress + "%";
      document.querySelector(".project-progress-track").setAttribute("aria-valuenow", String(progress));
      document.querySelector("#project-progress-label").textContent = progress + "% complete · saved in this browser";
      document.querySelector(".project-progress-state").textContent = data.status.replace("_", " ");
    } catch (error) {
      document.querySelector("#project-progress-label").textContent = "Progress could not save. Reload to retry.";
    }
  }

  tabs.forEach(function (tab, index) {
    tab.addEventListener("click", function () { selectTab(tab.dataset.projectTab, true); });
    tab.addEventListener("keydown", function (event) {
      var targetIndex = index;
      if (event.key === "ArrowRight") targetIndex = (index + 1) % tabs.length;
      else if (event.key === "ArrowLeft") targetIndex = (index + tabs.length - 1) % tabs.length;
      else if (event.key === "Home") targetIndex = 0;
      else if (event.key === "End") targetIndex = tabs.length - 1;
      else return;
      event.preventDefault();
      tabs[targetIndex].focus();
      selectTab(tabs[targetIndex].dataset.projectTab, true);
    });
  });
  selectTab(activeTab, false);

  document.querySelectorAll(".project-step-check").forEach(function (input) {
    input.addEventListener("change", function () {
      window.clearTimeout(progressTimer);
      progressTimer = window.setTimeout(saveProgress, 100);
    });
  });

  var favoriteButton = document.querySelector("#project-detail-favorite");
  favoriteButton.addEventListener("click", async function () {
    var nextValue = favoriteButton.getAttribute("aria-pressed") !== "true";
    favoriteButton.disabled = true;
    try {
      var response = await fetch(page.dataset.favoriteUrl, {
        method: "POST",
        headers: {"Content-Type": "application/json", "X-CSRFToken": csrfToken()},
        body: JSON.stringify({favorite: nextValue})
      });
      var data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not update saved projects.");
      favoriteButton.setAttribute("aria-pressed", String(data.is_favorite));
      favoriteButton.classList.toggle("is-saved", data.is_favorite);
      favoriteButton.classList.toggle("ghost", !data.is_favorite);
      favoriteButton.textContent = data.is_favorite ? "♥ Saved" : "♡ Save project";
    } catch (error) {
      favoriteButton.textContent = error.message;
    } finally {
      favoriteButton.disabled = false;
    }
  });

  var resultsBody = document.querySelector("#project-results-body");
  var resultStatus = document.querySelector("#result-status");
  var resultCounter = 0;

  function addResultRow(values) {
    resultCounter += 1;
    var row = document.createElement("tr");
    var trial = document.createElement("td");
    trial.textContent = String(resultCounter);
    row.appendChild(trial);
    ["independent", "dependent", "observation"].forEach(function (field) {
      var cell = document.createElement("td");
      var input = document.createElement("input");
      input.type = "text";
      input.maxLength = field === "observation" ? 250 : 80;
      input.dataset.resultField = field;
      input.setAttribute("aria-label", field === "independent" ? "Independent variable reading for trial " + resultCounter : field === "dependent" ? "Dependent variable reading for trial " + resultCounter : "Observation for trial " + resultCounter);
      input.value = values && values[field] ? values[field] : "";
      cell.appendChild(input);
      row.appendChild(cell);
    });
    var action = document.createElement("td");
    var remove = document.createElement("button");
    remove.className = "remove-result-row";
    remove.type = "button";
    remove.textContent = "Remove";
    remove.setAttribute("aria-label", "Remove trial " + resultCounter);
    action.appendChild(remove);
    row.appendChild(action);
    resultsBody.appendChild(row);
  }

  function renderSavedRuns(records) {
    var list = document.querySelector("#saved-results-list");
    list.replaceChildren();
    if (!records.length) {
      var empty = document.createElement("p");
      empty.className = "note";
      empty.textContent = "No saved runs yet. Add a few measurements and save them above.";
      list.appendChild(empty);
      return;
    }
    records.forEach(function (record) {
      var article = document.createElement("article");
      article.className = "saved-result-run";
      var heading = document.createElement("strong");
      heading.textContent = record.title;
      var date = document.createElement("time");
      date.textContent = new Date(record.created_at).toLocaleString();
      article.append(heading, date);
      if (record.notes) {
        var notes = document.createElement("p");
        notes.textContent = record.notes;
        article.appendChild(notes);
      }
      if (record.data && record.data.length) {
        var summary = document.createElement("ul");
        record.data.slice(0, 8).forEach(function (row) {
          var item = document.createElement("li");
          item.textContent = Object.keys(row).map(function (key) { return key + ": " + row[key]; }).join(" · ");
          summary.appendChild(item);
        });
        article.appendChild(summary);
      }
      list.appendChild(article);
    });
  }

  async function loadSavedRuns() {
    try {
      var response = await fetch(page.dataset.resultsUrl, {headers: {"Accept": "application/json"}});
      var data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load saved results.");
      renderSavedRuns(data.results || []);
    } catch (error) {
      resultStatus.textContent = error.message;
    }
  }

  document.querySelector("#result-add-row").addEventListener("click", function () { addResultRow(); });
  resultsBody.addEventListener("click", function (event) {
    var remove = event.target.closest(".remove-result-row");
    if (remove) remove.closest("tr").remove();
  });
  document.querySelector("#result-save").addEventListener("click", async function () {
    var rows = Array.prototype.map.call(resultsBody.querySelectorAll("tr"), function (row) {
      var values = {};
      row.querySelectorAll("[data-result-field]").forEach(function (input) {
        if (input.value.trim()) values[input.dataset.resultField] = input.value.trim();
      });
      return values;
    }).filter(function (row) { return Object.keys(row).length > 0; });
    if (!rows.length) {
      resultStatus.textContent = "Add at least one measurement first.";
      return;
    }
    var button = document.querySelector("#result-save");
    button.disabled = true;
    resultStatus.textContent = "Saving…";
    try {
      var response = await fetch(page.dataset.resultsUrl, {
        method: "POST",
        headers: {"Content-Type": "application/json", "X-CSRFToken": csrfToken()},
        body: JSON.stringify({
          title: document.querySelector("#result-title").value,
          notes: document.querySelector("#result-notes").value,
          data: rows
        })
      });
      var data = await response.json();
      if (!response.ok) throw new Error(data.error || "Results could not be saved.");
      resultStatus.textContent = "Saved " + rows.length + " measurement" + (rows.length === 1 ? "" : "s") + ".";
      renderSavedRuns((await (await fetch(page.dataset.resultsUrl, {headers: {"Accept": "application/json"}})).json()).results || []);
      saveProgress();
    } catch (error) {
      resultStatus.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });
  for (var rowIndex = 0; rowIndex < 3; rowIndex += 1) addResultRow();
  loadSavedRuns();

  var chatForm = document.querySelector("#project-chat-form");
  var chatBox = document.querySelector("#project-chat-question");
  var chatLog = document.querySelector("#project-chat-log");
  var chatButton = document.querySelector("#project-chat-send");

  function addChatMessage(role, text) {
    var item = document.createElement("div");
    item.className = "project-chat-message " + role;
    var label = document.createElement("strong");
    label.textContent = role === "user" ? "You" : "Project assistant";
    var content = document.createElement("p");
    content.textContent = text;
    item.append(label, content);
    chatLog.appendChild(item);
    chatLog.scrollTop = chatLog.scrollHeight;
    return content;
  }

  async function askAssistant(question) {
    if (!question || chatButton.disabled) return;
    chatMessages.push({role: "user", content: question});
    addChatMessage("user", question);
    chatBox.value = "";
    chatButton.disabled = true;
    chatButton.textContent = "Thinking…";
    var pending = addChatMessage("assistant", "Reviewing the project guide…");
    try {
      var response = await fetch(page.dataset.assistantUrl, {
        method: "POST",
        headers: {"Content-Type": "application/json", "X-CSRFToken": csrfToken()},
        body: JSON.stringify({messages: chatMessages.slice(-10)})
      });
      var data = await response.json();
      if (!response.ok) throw new Error(data.error || "The project assistant could not respond.");
      pending.textContent = data.answer;
      chatMessages.push({role: "assistant", content: data.answer});
    } catch (error) {
      pending.textContent = error.message;
      pending.closest(".project-chat-message").classList.add("error-text");
      chatMessages.pop();
    } finally {
      chatButton.disabled = false;
      chatButton.textContent = "Ask assistant ↗";
      chatBox.focus();
    }
  }

  chatForm.addEventListener("submit", function (event) {
    event.preventDefault();
    askAssistant(chatBox.value.trim());
  });
  document.querySelectorAll("[data-assistant-suggestion]").forEach(function (button) {
    button.addEventListener("click", function () {
      chatBox.value = button.dataset.assistantSuggestion;
      chatBox.focus();
    });
  });
}());
