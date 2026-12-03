(function () {
  "use strict";

  var $ = function (selector, root) { return (root || document).querySelector(selector); };
  var $$ = function (selector, root) { return Array.prototype.slice.call((root || document).querySelectorAll(selector)); };
  var csrfInput = $("input[name=csrfmiddlewaretoken]");
  var csrf = csrfInput ? csrfInput.value : "";
  var progressUrl = "/api/case-study/progress/";
  var activityUrl = "/api/case-study/activity/";
  var quizQuestions = JSON.parse($("#case-quiz-data").textContent);
  var questionForm = $("#case-quiz-form");
  var questionsRoot = $("#case-quiz-questions");

  async function postActivity(data) {
    var response = await fetch(activityUrl, {
      method: "POST",
      headers: {"Content-Type": "application/json", "X-CSRFToken": csrf},
      body: JSON.stringify(data)
    });
    var result = await response.json();
    if (!response.ok) throw new Error(result.error || "This learning activity could not be saved.");
    if (result.progress) renderProgress(result.progress);
    return result;
  }

  function setMetric(name, score, detail) {
    var card = $('.metric-card[data-metric="' + name + '"]');
    var value = $("[data-metric-value]", card);
    var bar = $("[data-metric-bar]", card);
    var track = $(".metric-track", card);
    var amount = score === null || score === undefined ? 0 : Math.max(0, Math.min(100, score));
    value.textContent = score === null || score === undefined ? "No data yet" : amount + "%";
    bar.style.width = amount + "%";
    track.setAttribute("aria-valuenow", String(amount));
    $("[data-metric-detail]", card).textContent = detail;
  }

  function renderProgress(data) {
    setMetric("understanding", data.understanding, data.understanding_detail);
    var levelDetail = ["Basic", "Applied", "Challenge"].map(function (level) {
      var item = data.difficulty[level];
      return level + " " + item.correct + "/" + item.total;
    }).join(" · ");
    var problemDetail = data.questions_answered
      ? data.questions_answered + " questions answered · " + levelDetail
      : "Try a Physics question to start your record.";
    setMetric("problem", data.problem_accuracy, problemDetail);
    var progressDetail = data.has_activity
      ? data.progress_completed + "/" + data.progress_total + " learning activities · " +
        data.lessons_completed + " lessons completed · " + data.animations_watched +
        " animations watched · " + data.experiments_completed + " experiments completed · " +
        (data.quiz_completed ? "quiz completed" : "quiz not completed")
      : "Open an incident story to begin your learning journey.";
    setMetric("progress", data.has_activity ? data.progress_percent : null, progressDetail);
    var trend = $("[data-metric-trend]", $('.metric-card[data-metric="problem"]'));
    trend.hidden = !data.trend;
    if (data.trend) {
      trend.textContent = data.trend.label;
      trend.dataset.direction = data.trend.change > 0 ? "up" : data.trend.change < 0 ? "down" : "steady";
    }

    Object.keys(data.completed_topics || {}).forEach(function (kind) {
      (data.completed_topics[kind] || []).forEach(function (topic) {
        if (kind === "lessons") markLessonComplete(topic);
        if (kind === "animations" || kind === "experiments") setDemoStatus(topic, "Complete · saved to your learning dashboard.");
      });
    });
    if (data.quiz_completed) $("#case-quiz-status").textContent = "Quiz completed · your progress is saved.";
  }

  function setDemoStatus(topic, message) {
    var status = $('[data-demo-status="' + topic + '"]');
    if (status) status.textContent = message;
  }

  function markLessonComplete(topic) {
    var button = $('[data-complete-lesson="' + topic + '"]');
    if (!button) return;
    button.disabled = true;
    button.textContent = "Concept lesson complete ✓";
    button.classList.add("is-complete");
  }

  async function loadProgress() {
    try {
      var response = await fetch(progressUrl, {headers: {"Accept": "application/json"}});
      if (!response.ok) throw new Error("Learning history is unavailable right now.");
      renderProgress(await response.json());
    } catch (error) {
      $$(".metric-detail").forEach(function (node) { node.textContent = "Your saved learning activity could not be loaded. Refresh to try again."; });
    }
  }

  $$("details[data-topic]").forEach(function (card) {
    var sent = false;
    card.addEventListener("toggle", async function () {
      if (!card.open || sent) return;
      sent = true;
      var topic = card.dataset.topic;
      var complete = $('[data-complete-lesson="' + topic + '"]');
      try {
        await postActivity({action: "lesson_opened", topic: topic});
        if (complete && !complete.classList.contains("is-complete")) complete.disabled = false;
      } catch (error) {
        sent = false;
        setDemoStatus(topic, error.message);
      }
    });
  });

  $$("[data-complete-lesson]").forEach(function (button) {
    button.addEventListener("click", async function () {
      button.disabled = true;
      var topic = button.dataset.completeLesson;
      try {
        await postActivity({action: "lesson_completed", topic: topic});
        markLessonComplete(topic);
      } catch (error) {
        button.disabled = false;
        setDemoStatus(topic, error.message);
      }
    });
  });

  async function saveDemonstration(topic) {
    try {
      await postActivity({action: "animation_watched", topic: topic});
      await postActivity({action: "experiment_completed", topic: topic});
      setDemoStatus(topic, "Demonstration complete · animation and experiment saved.");
    } catch (error) {
      setDemoStatus(topic, error.message);
    }
  }

  var busFrame = 0;
  function runBus(button) {
    if (busFrame) cancelAnimationFrame(busFrame);
    var bus = $("[data-bus]");
    var person = $("[data-passenger]");
    var caption = $("[data-bus-caption]");
    var status = $('[data-demo-status="newton"]');
    var start = performance.now();
    button.disabled = true;
    status.textContent = "The bus is moving, then braking…";
    function frame(now) {
      var elapsed = now - start;
      var busPhase = Math.min(1, elapsed / 1500);
      var passengerPhase = Math.max(0, Math.min(1, (elapsed - 1500) / 850));
      var busDistance = 175 * busPhase;
      bus.setAttribute("transform", "translate(" + busDistance.toFixed(1) + " 0)");
      person.setAttribute("transform", "translate(" + (busDistance + 80 * passengerPhase).toFixed(1) + " 0)");
      caption.textContent = elapsed < 1500 ? "The bus and passenger move together" :
        elapsed < 2350 ? "The bus stops · the passenger keeps moving" : "Inertia: motion continues until a force changes it";
      if (elapsed < 2350) busFrame = requestAnimationFrame(frame);
      else {
        busFrame = 0;
        button.disabled = false;
        status.textContent = "The bus stopped first. The passenger kept moving because of inertia.";
        saveDemonstration("newton");
      }
    }
    busFrame = requestAnimationFrame(frame);
  }

  var projectileSvg = $(".projectile-svg");
  var angleSlider = $("[data-angle]");
  var speedSlider = $("[data-speed]");
  var projectileBall = $("[data-projectile-ball]");
  var projectilePath = $("[data-projectile-path]");
  var projectileFrame = 0;

  function projectileModel() {
    var angle = Number(angleSlider.value) * Math.PI / 180;
    var speed = Number(speedSlider.value);
    var height = 10;
    var gravity = 9.81;
    var vx = speed * Math.cos(angle);
    var vy = speed * Math.sin(angle);
    var flight = (vy + Math.sqrt(vy * vy + 2 * gravity * height)) / gravity;
    var range = vx * flight;
    var peak = height + vy * vy / (2 * gravity);
    var xScale = Math.min(500 / range, 10);
    var yScale = 150 / peak;
    var originX = 164;
    var groundY = 258;
    function point(time) {
      var x = vx * time;
      var y = height + vy * time - .5 * gravity * time * time;
      return {x: originX + x * xScale, y: groundY - Math.max(0, y) * yScale};
    }
    var path = "";
    for (var index = 0; index <= 56; index += 1) {
      var p = point(flight * index / 56);
      path += (index ? " L" : "M") + p.x.toFixed(1) + " " + p.y.toFixed(1);
    }
    var initial = point(0);
    return {angle: angle, speed: speed, flight: flight, range: range, point: point, path: path, initial: initial, originX: originX, groundY: groundY, yScale: yScale};
  }

  function drawProjectile() {
    var model = projectileModel();
    projectilePath.setAttribute("d", model.path);
    projectileBall.setAttribute("cx", model.initial.x);
    projectileBall.setAttribute("cy", model.initial.y);
    $(".launch-building").setAttribute("y", String(model.initial.y));
    $(".launch-building").setAttribute("height", String(model.groundY - model.initial.y));
    $(".building-window").setAttribute("d", "M54 " + (model.initial.y + 18) + "h24v22H54zm39 0h24v22H93zm-39 36h24v22H54zm39 0h24v22H93");
    $("[data-velocity-vector]").setAttribute("d", "M164 " + model.initial.y + "l" + (68 * Math.cos(model.angle)).toFixed(1) + " " + (-68 * Math.sin(model.angle)).toFixed(1));
    $("[data-velocity-label]").setAttribute("y", String(model.initial.y - 39));
    $("[data-angle-output]").textContent = angleSlider.value + "°";
    $("[data-speed-output]").textContent = speedSlider.value + " m/s";
    $("[data-projectile-readout]").textContent = "Range ≈ " + model.range.toFixed(1) + " m · flight ≈ " + model.flight.toFixed(1) + " s";
    return model;
  }

  angleSlider.addEventListener("input", drawProjectile);
  speedSlider.addEventListener("input", drawProjectile);
  drawProjectile();

  function launchProjectile(button) {
    if (projectileFrame) cancelAnimationFrame(projectileFrame);
    var model = projectileModel();
    var status = $('[data-demo-status="projectile"]');
    var start = performance.now();
    button.disabled = true;
    status.textContent = "Following horizontal and vertical motion…";
    projectileBall.classList.add("is-moving");
    function frame(now) {
      var proportion = Math.min(1, (now - start) / 2600);
      var position = model.point(model.flight * proportion);
      projectileBall.setAttribute("cx", position.x.toFixed(1));
      projectileBall.setAttribute("cy", position.y.toFixed(1));
      if (proportion < 1) projectileFrame = requestAnimationFrame(frame);
      else {
        projectileFrame = 0;
        button.disabled = false;
        projectileBall.classList.remove("is-moving");
        status.textContent = "Landing point reached · range " + model.range.toFixed(1) + " m in " + model.flight.toFixed(1) + " s.";
        saveDemonstration("projectile");
      }
    }
    projectileFrame = requestAnimationFrame(frame);
  }

  var inductionFrame = 0;
  function moveInductionMagnet(button) {
    if (inductionFrame) cancelAnimationFrame(inductionFrame);
    var magnet = $("[data-magnet]");
    var needle = $("[data-meter-needle]");
    var caption = $("[data-induction-caption]");
    var status = $('[data-demo-status="induction"]');
    var start = performance.now();
    button.disabled = true;
    status.textContent = "The magnet is moving through the coil…";
    function frame(now) {
      var proportion = Math.min(1, (now - start) / 3000);
      var x = 90 + 340 * proportion;
      magnet.setAttribute("transform", "translate(" + x.toFixed(1) + " 0)");
      var needleAngle = Math.sin(proportion * Math.PI * 2) * Math.sin(proportion * Math.PI) * 42;
      var radians = (needleAngle - 90) * Math.PI / 180;
      needle.setAttribute("d", "M534 127l" + (25 * Math.cos(radians)).toFixed(1) + " " + (25 * Math.sin(radians)).toFixed(1));
      caption.textContent = proportion < .42 ? "Flux through the coil is increasing" :
        proportion < .58 ? "Near the centre · flux changes direction" :
        proportion < .94 ? "Flux through the coil is decreasing" : "Magnet exits · induced voltage returns to zero";
      if (proportion < 1) inductionFrame = requestAnimationFrame(frame);
      else {
        inductionFrame = 0;
        button.disabled = false;
        status.textContent = "The meter responded while magnetic flux changed, then settled as the magnet stopped.";
        saveDemonstration("induction");
      }
    }
    inductionFrame = requestAnimationFrame(frame);
  }

  $$("[data-run-demo]").forEach(function (button) {
    button.addEventListener("click", function () {
      if (button.dataset.runDemo === "newton") runBus(button);
      if (button.dataset.runDemo === "projectile") launchProjectile(button);
      if (button.dataset.runDemo === "induction") moveInductionMagnet(button);
    });
  });

  function renderQuiz() {
    quizQuestions.forEach(function (question, questionIndex) {
      var fieldset = document.createElement("fieldset");
      fieldset.className = "case-quiz-question";
      fieldset.id = "question-" + question.id;
      var legend = document.createElement("legend");
      var number = document.createElement("span");
      number.className = "question-number";
      number.textContent = String(questionIndex + 1).padStart(2, "0");
      var prompt = document.createElement("span");
      prompt.textContent = question.question;
      legend.append(number, prompt);
      var badge = document.createElement("span");
      badge.className = "difficulty-tag";
      badge.textContent = question.difficulty;
      fieldset.append(legend, badge);
      question.options.forEach(function (option, index) {
        var label = document.createElement("label");
        label.className = "quiz-option";
        label.dataset.optionIndex = String(index);
        var input = document.createElement("input");
        input.type = "radio";
        input.name = question.id;
        input.value = String(index);
        input.required = true;
        var marker = document.createElement("span");
        marker.className = "option-marker";
        var text = document.createElement("span");
        text.textContent = option;
        label.append(input, marker, text);
        fieldset.appendChild(label);
      });
      var explanation = document.createElement("p");
      explanation.className = "quiz-explanation";
      explanation.hidden = true;
      explanation.setAttribute("data-explanation", question.id);
      fieldset.appendChild(explanation);
      questionsRoot.appendChild(fieldset);
    });
  }

  function uuid() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") return window.crypto.randomUUID();
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (character) {
      var random = Math.random() * 16 | 0;
      return (character === "x" ? random : random & 3 | 8).toString(16);
    });
  }

  renderQuiz();
  questionForm.addEventListener("submit", async function (event) {
    event.preventDefault();
    if (!questionForm.reportValidity()) return;
    var answers = {};
    quizQuestions.forEach(function (question) {
      answers[question.id] = Number($('input[name="' + question.id + '"]:checked', questionForm).value);
    });
    var submit = $("#case-quiz-submit");
    var status = $("#case-quiz-status");
    submit.disabled = true;
    status.textContent = "Checking your answers and saving progress…";
    try {
      var result = await postActivity({action: "quiz_submit", topic: "newton", answers: answers, attempt_id: uuid()});
      result.results.forEach(function (item) {
        var fieldset = $("#question-" + item.id);
        $$(".quiz-option", fieldset).forEach(function (option) {
          var index = Number(option.dataset.optionIndex);
          if (index === item.correct_index) option.classList.add("is-correct");
          if (index === Number(answers[item.id]) && !item.correct) option.classList.add("is-incorrect");
          $("input", option).disabled = true;
        });
        var explanation = $("[data-explanation='" + item.id + "']", fieldset);
        explanation.hidden = false;
        explanation.textContent = item.explanation;
      });
      var resultBox = $("#case-quiz-results");
      resultBox.hidden = false;
      var heading = resultBox.querySelector("strong");
      if (!heading) {
        heading = document.createElement("strong");
        resultBox.appendChild(heading);
      }
      heading.textContent = "You answered " + result.correct + " out of " + result.total + " correctly.";
      status.textContent = "Your attempt is saved. Review the explanations, then try again whenever you’re ready.";
      var retry = document.createElement("button");
      retry.type = "button";
      retry.className = "chat-action quiz-retry";
      retry.textContent = "Try the quiz again";
      retry.addEventListener("click", function () {
        questionForm.reset();
        $$(".quiz-option", questionForm).forEach(function (option) {
          option.classList.remove("is-correct", "is-incorrect");
          $("input", option).disabled = false;
        });
        $$(".quiz-explanation", questionForm).forEach(function (node) { node.hidden = true; node.textContent = ""; });
        resultBox.hidden = true;
        retry.remove();
        status.textContent = "";
        questionForm.scrollIntoView({behavior: "smooth", block: "start"});
      });
      resultBox.appendChild(retry);
    } catch (error) {
      status.textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  });

  loadProgress();
})();
