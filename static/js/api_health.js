/* Dashboard connection checks. Status values come from a live Django health check. */
(function () {
  "use strict";
  var root = document.getElementById("api-health");
  if (!root) return;

  var refreshButton = document.getElementById("api-health-refresh");
  var updated = document.getElementById("api-health-updated");
  var labels = {
    connected: "Connected",
    disconnected: "Disconnected",
    not_configured: "Not configured"
  };

  function showFailure(message) {
    root.querySelectorAll("[data-api-service]").forEach(function (card) {
      var status = card.querySelector("[data-api-status]");
      status.dataset.status = "disconnected";
      status.textContent = labels.disconnected;
      card.querySelector("[data-api-message]").textContent = message;
    });
    updated.textContent = "Could not read live service status.";
  }

  async function refresh() {
    refreshButton.disabled = true;
    updated.textContent = "Checking configured services…";
    try {
      var response = await fetch("/api/health", {
        headers: {"Accept": "application/json"},
        cache: "no-store"
      });
      var contentType = response.headers.get("content-type") || "";
      if (!contentType.toLowerCase().includes("application/json")) {
        throw new Error("Service check returned a non-JSON response (HTTP " + response.status + "). Try Refresh; if it continues, the server needs a redeploy.");
      }
      var payload = await response.json();
      if (!response.ok || !payload.services) {
        throw new Error("The health endpoint returned an invalid response.");
      }
      Object.keys(payload.services).forEach(function (name) {
        var service = payload.services[name];
        var card = root.querySelector('[data-api-service="' + name + '"]');
        if (!card) return;
        var status = card.querySelector("[data-api-status]");
        status.dataset.status = service.status || "disconnected";
        status.textContent = labels[service.status] || labels.disconnected;
        card.querySelector("[data-api-message]").textContent = service.message || "No status details were returned.";
      });
      var checkedAt = payload.checked_at ? new Date(payload.checked_at) : null;
      updated.textContent = checkedAt && !Number.isNaN(checkedAt.getTime())
        ? "Checked " + checkedAt.toLocaleTimeString()
        : "Live check complete.";
    } catch (error) {
      showFailure(error.message || "The health endpoint could not be reached.");
    } finally {
      refreshButton.disabled = false;
    }
  }

  refreshButton.addEventListener("click", refresh);
  refresh();
}());
