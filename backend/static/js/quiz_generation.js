(function () {
  "use strict";
  var form = document.getElementById("quiz-generator-form");
  var results = document.getElementById("generated-quiz");
  if (!form || !results) return;
  var status = document.getElementById("quiz-generator-status");
  var button = document.getElementById("generate-quiz-button");
  var questions = [];
  var answers = [];
  var current = 0;
  var lastRequest = null;

  function node(tag, className, text) {
    var element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }
  function validateQuiz(data, count) {
    return data && Array.isArray(data.questions) && data.questions.length === count && data.questions.every(function (q) {
      return q && typeof q.question === "string" && q.question.trim() && Array.isArray(q.options) && q.options.length === 4 &&
        q.options.every(function (option) { return typeof option === "string" && option.trim(); }) &&
        Number.isInteger(q.answer_index) && q.answer_index >= 0 && q.answer_index < 4 &&
        typeof q.explanation === "string" && q.explanation.trim();
    });
  }
  function generate(request) {
    lastRequest = request;
    button.disabled = true;
    button.textContent = "Generating…";
    status.textContent = "Creating your quiz. This may take a few seconds.";
    results.hidden = true;
    fetch("/api/quiz/generate/", {
      method: "POST",
      headers: {"Content-Type": "application/json", "X-CSRFToken": form.querySelector("[name=csrfmiddlewaretoken]").value},
      body: JSON.stringify(request)
    }).then(function (response) {
      return response.json().then(function (data) {
        if (!response.ok) throw new Error(data.error || "Quiz generation failed. Try again.");
        if (!validateQuiz(data, request.count)) throw new Error("The generated quiz was incomplete. Please try again.");
        return data;
      });
    }).then(function (data) {
      questions = data.questions;
      answers = new Array(questions.length).fill(null);
      current = 0;
      results.hidden = false;
      status.textContent = "Quiz ready: " + data.topic + " · " + data.difficulty;
      renderQuestion();
    }).catch(function (error) {
      status.textContent = error.message || "Could not generate the quiz. Please try again.";
    }).finally(function () {
      button.disabled = false;
      button.textContent = "Generate Quiz";
    });
  }
  function renderQuestion() {
    results.replaceChildren();
    var q = questions[current];
    results.appendChild(node("p", "quiz-progress", "Question " + (current + 1) + " of " + questions.length + " · " + answers.filter(function (x) { return x !== null; }).length + " answered"));
    results.appendChild(node("h3", "quiz-question", q.question));
    var options = node("div", "quiz-generated-options");
    q.options.forEach(function (option, index) {
      var label = node("label", "quiz-generated-option");
      var radio = document.createElement("input");
      radio.type = "radio";
      radio.name = "generated-answer";
      radio.value = String(index);
      radio.checked = answers[current] === index;
      radio.addEventListener("change", function () { answers[current] = index; renderQuestion(); });
      label.appendChild(radio);
      label.appendChild(node("span", "", option));
      options.appendChild(label);
    });
    results.appendChild(options);
    var nav = node("div", "quiz-generated-nav");
    var previous = node("button", "btn small ghost", "Previous");
    previous.type = "button";
    previous.disabled = current === 0;
    previous.addEventListener("click", function () { current--; renderQuestion(); });
    nav.appendChild(previous);
    var next = node("button", "btn small", current === questions.length - 1 ? "Finish quiz" : "Next");
    next.type = "button";
    next.disabled = answers[current] === null;
    next.addEventListener("click", function () {
      if (current < questions.length - 1) { current++; renderQuestion(); }
      else renderSummary();
    });
    nav.appendChild(next);
    results.appendChild(nav);
  }
  function renderSummary() {
    results.replaceChildren();
    var correct = answers.reduce(function (total, answer, index) { return total + (answer === questions[index].answer_index ? 1 : 0); }, 0);
    var incorrect = questions.length - correct;
    results.appendChild(node("h2", "", "Quiz complete"));
    results.appendChild(node("p", "quiz-final-score", "Score: " + correct + " / " + questions.length));
    results.appendChild(node("p", "", "Correct: " + correct + " · Incorrect: " + incorrect));
    questions.forEach(function (q, index) {
      var review = node("article", "quiz-review-item");
      review.appendChild(node("h3", "", (index + 1) + ". " + q.question));
      review.appendChild(node("p", "", (answers[index] === q.answer_index ? "Correct" : "Your answer: " + q.options[answers[index]]) + " · Correct answer: " + q.options[q.answer_index]));
      review.appendChild(node("p", "quiz-review-explanation", q.explanation));
      results.appendChild(review);
    });
    var retry = node("button", "btn small", "Try Again");
    retry.type = "button";
    retry.addEventListener("click", function () { if (lastRequest) generate(lastRequest); });
    results.appendChild(retry);
  }
  form.addEventListener("submit", function (event) {
    event.preventDefault();
    var topic = document.getElementById("quiz-topic-search").value.trim();
    if (!topic) { status.textContent = "Enter a physics topic to generate a quiz."; return; }
    generate({topic: topic, difficulty: document.getElementById("quiz-difficulty").value, count: Number(document.getElementById("quiz-count").value)});
  });
})();
