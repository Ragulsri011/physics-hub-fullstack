(function () {
  "use strict";

  var $ = function (sel) { return document.querySelector(sel); };
  var form = $("#tutor-form");
  if (!form) return;

  var questionBox = $("#tutor-question");
  var chatLog = $("#chat-log");
  var askButton = $("#ask-button");
  var createButton = $("#create-lesson");
  var lessonStatus = $("#lesson-status");
  var lessonSettings = $("#lesson-settings");
  var generationPanel = $("#generation-panel");
  var lessonPlayer = $("#lesson-player");
  var lessonEmpty = $("#lesson-empty");
  var finalVideo = $("#final-video");
  var stages = ["understanding", "planning", "scene_generation", "code_validation", "rendering", "narration", "audio_sync", "composing"];
  var languageTags = {en: "en-US", hi: "hi-IN", ta: "ta-IN", te: "te-IN", bn: "bn-IN", es: "es-ES", fr: "fr-FR", ar: "ar-SA"};
  var messages = [];
  var latestAnswer = "";
  var latestQuestion = "";
  var scenes = [];
  var sceneIndex = 0;
  var isPlaying = false;
  var storyboardTitle = "Animated lesson";
  var lessonId = "";
  var currentJobId = "";
  var pollTimer = null;
  var loadedLessonId = "";
  var loadedSceneCount = 0;
  var loadedSceneSignature = "";
  var loadedVideoUrl = "";

  function renderAnswer(body, answer) {
    var clean = String(answer).replace(/\\([#*_>])/g, "$1").replace(/\\\r?\n/g, "\n");
    var target = document.createElement("div");
    target.className = "message-answer formatted-answer";
    body.replaceWith(target);
    clean.split(/\r?\n/).forEach(function (line) {
      var text = line.trim();
      if (!text) return;
      var heading = /^#{1,3}\s/.test(text);
      if (heading) text = text.replace(/^#{1,3}\s*/, "");
      var paragraph = document.createElement(heading ? "h4" : "p");
      text.split(/(\*\*[^*]+\*\*)/g).forEach(function (part) {
        var match = part.match(/^\*\*(.+)\*\*$/);
        if (match) {
          var strong = document.createElement("strong");
          strong.textContent = match[1];
          paragraph.appendChild(strong);
        } else paragraph.appendChild(document.createTextNode(part));
      });
      target.appendChild(paragraph);
    });
    if (window.MathJax && window.MathJax.typesetPromise) window.MathJax.typesetPromise([target]).catch(function () {});
  }

  async function streamAnswer(data, onText) {
    var csrf = $("input[name=csrfmiddlewaretoken]").value;
    var response = await fetch("/api/ai-tutor/ask/", {
      method: "POST",
      headers: {"Content-Type": "application/json", "X-CSRFToken": csrf},
      body: JSON.stringify(data)
    });
    if (!response.ok) {
      var problem = await response.json();
      throw new Error(problem.error || "The request could not be completed.");
    }
    var reader = response.body.getReader();
    var decoder = new TextDecoder();
    var buffer = "";
    var answer = "";
    function handle(frame) {
      var type = "message", dataLines = [];
      frame.split(/\r?\n/).forEach(function (line) {
        if (line.indexOf("event:") === 0) type = line.slice(6).trim();
        if (line.indexOf("data:") === 0) dataLines.push(line.slice(5).trim());
      });
      if (!dataLines.length) return;
      var payload = JSON.parse(dataLines.join("\n"));
      if (type === "error") throw new Error(payload.error || "The AI response stopped.");
      if (type === "delta") {
        answer += payload.text || "";
        onText(answer);
      }
    }
    while (true) {
      var chunk = await reader.read();
      buffer += decoder.decode(chunk.value || new Uint8Array(), {stream: !chunk.done});
      var boundary;
      while ((boundary = /\r?\n\r?\n/.exec(buffer))) {
        var frame = buffer.slice(0, boundary.index);
        buffer = buffer.slice(boundary.index + boundary[0].length);
        handle(frame);
      }
      if (chunk.done) break;
    }
    if (buffer.trim()) handle(buffer);
    if (!answer.trim()) throw new Error("The tutor returned an empty answer. Please try again.");
    return answer;
  }

  function addMessage(role, text, pending) {
    var article = document.createElement("article");
    article.className = "chat-message " + (role === "user" ? "user-message" : "assistant-message");
    var avatar = document.createElement("span");
    avatar.className = "message-avatar";
    avatar.setAttribute("aria-hidden", "true");
    avatar.textContent = role === "user" ? "You" : "Φ";
    var bubble = document.createElement("div");
    bubble.className = "message-bubble";
    var name = document.createElement("strong");
    name.textContent = role === "user" ? "You" : "Physics Hub Tutor";
    var body = document.createElement("p");
    body.textContent = text;
    if (pending) body.className = "typing-dots";
    bubble.appendChild(name);
    bubble.appendChild(body);
    article.appendChild(avatar);
    article.appendChild(bubble);
    chatLog.appendChild(article);
    chatLog.scrollTop = chatLog.scrollHeight;
    return body;
  }

  async function postJson(url, data) {
    var csrf = $("input[name=csrfmiddlewaretoken]").value;
    var response = await fetch(url, {
      method: "POST",
      headers: {"Content-Type": "application/json", "X-CSRFToken": csrf},
      body: JSON.stringify(data)
    });
    var result = await response.json();
    if (!response.ok) throw new Error(result.error || "The request could not be completed.");
    return result;
  }

  var copyButton = $("#copy-answer");
  var regenerateButton = $("#regenerate-answer");
  var newChatButton = $("#new-chat");
  var clearChatButton = $("#clear-chat");
  var latestAnswerArticle = null;
  var welcomeText = "Hi! Ask me about forces, space, electricity, waves, or any physics idea you’re curious about.";

  async function cancelJobQuietly() {
    if (!currentJobId) return;
    try { await postJson("/api/ai-tutor/jobs/" + currentJobId + "/cancel/", {}); } catch (error) { /* The job may already be finished. */ }
  }

  function resetLesson() {
    if (pollTimer) window.clearTimeout(pollTimer);
    pollTimer = null;
    currentJobId = "";
    lessonId = "";
    loadedLessonId = "";
    loadedSceneCount = 0;
    loadedSceneSignature = "";
    loadedVideoUrl = "";
    storyboardTitle = "Animated lesson";
    scenes = [];
    sceneIndex = 0;
    stopNarration();
    lessonPlayer.hidden = true;
    lessonEmpty.hidden = false;
    generationPanel.hidden = true;
    $("#lesson-outline").hidden = true;
    $("#scene-tutor").hidden = true;
    $("#video-actions").hidden = true;
    finalVideo.hidden = true;
    finalVideo.pause();
    finalVideo.removeAttribute("src");
    $("#caption-track").removeAttribute("src");
    finalVideo.load();
    createButton.textContent = "Generate visual lesson ✦";
    createButton.disabled = !latestAnswer;
    lessonSettings.disabled = !latestAnswer;
    lessonStatus.textContent = "Your latest tutor answer can become a visual lesson.";
  }

  async function sendQuestion(question, showUser) {
    if (!question || askButton.disabled) return;
    if (currentJobId) await cancelJobQuietly();
    resetLesson();
    latestQuestion = question;
    latestAnswer = "";
    createButton.disabled = true;
    lessonSettings.disabled = true;
    copyButton.disabled = true;
    regenerateButton.disabled = true;
    lessonStatus.textContent = "The tutor is preparing an explanation.";
    if (showUser) {
      addMessage("user", question);
      messages.push({role: "user", content: question});
    }
    questionBox.value = "";
    if (messages.length > 12) messages = messages.slice(-12);
    var pending = addMessage("assistant", "Thinking through that…", true);
    latestAnswerArticle = pending.parentElement.parentElement;
    var streamedText = "";
    askButton.disabled = true;
    newChatButton.disabled = true;
    clearChatButton.disabled = true;
    askButton.textContent = "Thinking…";
    try {
      var answer = await streamAnswer({messages: messages}, function (text) {
        streamedText = text;
        pending.className = "";
        pending.textContent = text;
        chatLog.scrollTop = chatLog.scrollHeight;
      });
      renderAnswer(pending, answer);
      latestAnswer = answer;
      messages.push({role: "assistant", content: answer});
      if (messages.length > 12) messages = messages.slice(-12);
      createButton.disabled = false;
      lessonSettings.disabled = false;
      copyButton.disabled = false;
      regenerateButton.disabled = false;
      lessonStatus.textContent = "Choose a goal and format, then generate the visual lesson.";
    } catch (error) {
      pending.textContent = (streamedText ? streamedText + "\n\n" : "") + error.message;
      pending.className = "message-answer error-text";
      if (showUser) messages.pop();
    } finally {
      askButton.disabled = false;
      newChatButton.disabled = false;
      clearChatButton.disabled = false;
      askButton.innerHTML = 'Ask tutor <span aria-hidden="true">↗</span>';
      questionBox.focus();
    }
  }

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    sendQuestion(questionBox.value.trim(), true);
  });

  newChatButton.addEventListener("click", function () {
    if (currentJobId) cancelJobQuietly();
    messages = [];
    latestAnswer = "";
    latestQuestion = "";
    latestAnswerArticle = null;
    resetLesson();
    chatLog.replaceChildren();
    addMessage("assistant", welcomeText);
    copyButton.disabled = true;
    regenerateButton.disabled = true;
    questionBox.value = "";
  });
  clearChatButton.addEventListener("click", function () { newChatButton.click(); });

  copyButton.addEventListener("click", async function () {
    if (!latestAnswer) return;
    try {
      await navigator.clipboard.writeText(latestAnswer);
      copyButton.textContent = "Copied";
      setTimeout(function () { copyButton.textContent = "Copy answer"; }, 1400);
    } catch (error) {
      lessonStatus.textContent = "Clipboard access is unavailable in this browser.";
    }
  });

  regenerateButton.addEventListener("click", function () {
    if (!latestQuestion || askButton.disabled) return;
    if (messages.length && messages[messages.length - 1].role === "assistant") messages.pop();
    if (latestAnswerArticle && latestAnswerArticle.parentNode) latestAnswerArticle.remove();
    latestAnswerArticle = null;
    sendQuestion(latestQuestion, false);
  });

  questionBox.addEventListener("keydown", function (event) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      form.requestSubmit();
    }
  });

  document.querySelectorAll(".suggestion-chip").forEach(function (button) {
    button.addEventListener("click", function () {
      questionBox.value = button.textContent;
      questionBox.focus();
    });
  });

  var visualTemplates = {
    force: '<svg viewBox="0 0 600 300" role="presentation"><path class="svg-ground" d="M85 236H515"/><rect class="svg-block" x="205" y="145" width="105" height="86" rx="17"/><path class="svg-arrow" d="M310 185H468"/><path class="svg-arrow-head" d="M453 165L480 185L453 205"/><text class="svg-label" x="362" y="158">NET FORCE</text><path class="svg-motion" d="M128 205H178"/></svg>',
    projectile: '<svg viewBox="0 0 600 300" role="presentation"><path class="svg-axis" d="M78 245H540M82 245V48"/><path class="svg-trajectory" d="M92 225Q270 12 515 228"/><circle class="svg-projectile" r="11"><animateMotion dur="3.4s" repeatCount="indefinite" path="M92 225Q270 12 515 228"/></circle><path class="svg-vector" d="M200 147L266 121M200 147L201 196"/><text class="svg-label" x="264" y="117">vₓ</text><text class="svg-label coral" x="208" y="199">vᵧ</text></svg>',
    wave: '<svg viewBox="0 0 600 300" role="presentation"><path class="svg-axis" d="M55 155H550M300 35V265"/><path class="svg-wave" d="M55 155C105 45 155 45 205 155S305 265 355 155S455 45 505 155S555 265 605 155"/><circle class="svg-wave-dot" cx="205" cy="155" r="8"/><path class="svg-measure" d="M205 220H405M205 212V228M405 212V228"/><text class="svg-label" x="281" y="250">wavelength</text></svg>',
    orbit: '<svg viewBox="0 0 600 300" role="presentation"><ellipse class="svg-orbit" cx="300" cy="151" rx="215" ry="100"/><ellipse class="svg-orbit faint" cx="300" cy="151" rx="154" ry="68"/><circle class="svg-sun" cx="300" cy="151" r="30"/><g><circle class="svg-planet" r="12"><animateMotion dur="5.5s" repeatCount="indefinite" path="M85 151A215 100 0 1 1 515 151A215 100 0 1 1 85 151"/></circle></g><circle class="svg-star" cx="130" cy="76" r="3"/><circle class="svg-star" cx="472" cy="218" r="4"/></svg>',
    induction: '<svg viewBox="0 0 600 300" role="presentation"><g class="svg-coil"><ellipse cx="337" cy="151" rx="107" ry="65"/><ellipse cx="353" cy="151" rx="107" ry="65"/><ellipse cx="369" cy="151" rx="107" ry="65"/><ellipse cx="385" cy="151" rx="107" ry="65"/></g><rect class="svg-magnet" x="85" y="125" width="130" height="52" rx="11"/><text class="svg-label" x="111" y="158">N</text><text class="svg-label" x="172" y="158">S</text><path class="svg-field" d="M205 113Q259 77 306 102M205 190Q259 225 306 198"/><path class="svg-current" d="M364 65C434 47 472 93 475 137"/><path class="svg-current-head" d="M460 124L478 143L487 118"/><text class="svg-label" x="399" y="53">induced current</text></svg>',
    circuit: '<svg viewBox="0 0 600 300" role="presentation"><path class="svg-wire" d="M160 75H438V225H160Z"/><path class="svg-battery" d="M160 118V182M177 132V168"/><circle class="svg-bulb" cx="438" cy="150" r="28"/><path class="svg-filament" d="M421 150L431 138L440 162L451 145"/><circle class="svg-charge" r="6"><animateMotion dur="2.6s" repeatCount="indefinite" path="M160 88H425Q438 88 438 112V218H174Q160 218 160 198Z"/></circle><text class="svg-label" x="470" y="158">lamp</text></svg>',
    atom: '<svg viewBox="0 0 600 300" role="presentation"><ellipse class="svg-orbit" cx="300" cy="150" rx="188" ry="58"/><ellipse class="svg-orbit" cx="300" cy="150" rx="188" ry="58" transform="rotate(58 300 150)"/><ellipse class="svg-orbit" cx="300" cy="150" rx="188" ry="58" transform="rotate(-58 300 150)"/><circle class="svg-nucleus" cx="300" cy="150" r="21"/><circle class="svg-electron" r="10"><animateMotion dur="3.7s" repeatCount="indefinite" path="M112 150A188 58 0 1 1 488 150A188 58 0 1 1 112 150"/></circle></svg>',
    quantum: '<svg viewBox="0 0 600 300" role="presentation"><path class="svg-axis" d="M70 244H540M300 40V250"/><path class="svg-probability" d="M82 236C153 225 196 185 232 125C268 65 330 65 368 125C406 185 450 225 520 236"/><path class="svg-wave" d="M82 158C109 102 137 102 164 158S219 214 246 158S301 102 328 158S383 214 410 158S465 102 492 158"/><text class="svg-label" x="365" y="87">probability density</text></svg>',
    black_hole: '<svg viewBox="0 0 600 300" role="presentation"><ellipse class="svg-disk outer" cx="300" cy="155" rx="226" ry="61"/><ellipse class="svg-disk inner" cx="300" cy="155" rx="163" ry="36"/><circle class="svg-lens" cx="300" cy="150" r="82"/><circle class="svg-hole" cx="300" cy="150" r="55"/><circle class="svg-light" cx="300" cy="150" r="69"/></svg>',
    idea: '<svg viewBox="0 0 600 300" role="presentation"><path class="svg-connector" d="M300 145L153 80M300 145L451 80M300 145L300 244"/><circle class="svg-core" cx="300" cy="145" r="48"/><circle class="svg-node gold" cx="148" cy="78" r="24"/><circle class="svg-node coral" cx="456" cy="78" r="24"/><circle class="svg-node green" cx="300" cy="247" r="24"/><circle class="svg-pulse" cx="300" cy="145" r="65"/></svg>'
  };

  function renderOutline(plan, questions) {
    var root = $("#lesson-outline-content");
    root.replaceChildren();
    [["Learning objectives", plan.learning_objectives], ["Prerequisites", plan.prerequisites], ["Main concepts", plan.main_concepts], ["Real-world examples", plan.real_world_examples], ["Follow-up questions", questions]].forEach(function (section) {
      if (!Array.isArray(section[1]) || !section[1].length) return;
      var heading = document.createElement("h4");
      heading.textContent = section[0];
      root.appendChild(heading);
      var list = document.createElement("ul");
      section[1].forEach(function (item) {
        var li = document.createElement("li");
        li.textContent = item;
        list.appendChild(li);
      });
      root.appendChild(list);
    });
    if (plan.scientific_explanation) {
      var explanation = document.createElement("p");
      explanation.textContent = plan.scientific_explanation;
      root.appendChild(explanation);
    }
    $("#lesson-outline").hidden = false;
  }

  function renderScene() {
    if (!scenes.length) return;
    var scene = scenes[sceneIndex];
    lessonEmpty.hidden = true;
    lessonPlayer.hidden = false;
    $("#lesson-name").textContent = storyboardTitle;
    $("#scene-counter").textContent = "SCENE " + (sceneIndex + 1) + " / " + scenes.length;
    $("#scene-kicker").textContent = "SCENE " + String(sceneIndex + 1).padStart(2, "0") + " · " + formatTime(scene.timestamp_seconds || 0);
    $("#scene-title").textContent = scene.title;
    $("#scene-formula").textContent = scene.formula || "";
    $("#scene-narration").textContent = scene.narration;
    var visual = $("#scene-visual");
    var visualType = visualTemplates[scene.visual_type || scene.visual] ? (scene.visual_type || scene.visual) : "idea";
    visual.className = "physics-visual visual-" + visualType;
    visual.replaceChildren();
    visual.innerHTML = visualTemplates[visualType] || visualTemplates.idea;
    if (Array.isArray(scene.labels) && scene.labels.length) {
      var label = document.createElement("span");
      label.className = "visual-caption";
      label.textContent = scene.labels.slice(0, 3).join(" · ");
      visual.appendChild(label);
    }
    var progress = $("#scene-progress");
    progress.replaceChildren();
    scenes.forEach(function (_, i) {
      var dot = document.createElement("span");
      dot.className = "scene-dot" + (i === sceneIndex ? " current" : "") + (i < sceneIndex ? " complete" : "");
      progress.appendChild(dot);
    });
    $("#previous-scene").disabled = sceneIndex === 0;
    $("#next-scene").disabled = sceneIndex === scenes.length - 1;
  }

  function formatTime(seconds) {
    seconds = Math.max(0, Number(seconds) || 0);
    return Math.floor(seconds / 60) + ":" + String(Math.floor(seconds % 60)).padStart(2, "0");
  }

  function stopNarration() {
    isPlaying = false;
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    var button = $("#play-lesson");
    if (button) button.textContent = "▶ Play narration";
  }

  function speakScene() {
    if (!isPlaying || !scenes.length) return;
    renderScene();
    var utterance = new SpeechSynthesisUtterance(scenes[sceneIndex].narration);
    utterance.rate = 0.94;
    utterance.lang = languageTags[$("#lesson-language").value] || "en-US";
    utterance.onend = function () {
      if (!isPlaying) return;
      if (sceneIndex < scenes.length - 1) {
        sceneIndex += 1;
        speakScene();
      } else stopNarration();
    };
    utterance.onerror = stopNarration;
    window.speechSynthesis.speak(utterance);
  }

  function updateStages(job) {
    var currentIndex = stages.indexOf(job.stage);
    document.querySelectorAll("#generation-stages li").forEach(function (item) {
      var index = stages.indexOf(item.getAttribute("data-stage"));
      item.classList.toggle("done", job.status === "completed" || index < currentIndex);
      item.classList.toggle("current", job.status === "running" && index === currentIndex);
      item.classList.toggle("failed", job.status === "failed" && index === currentIndex);
    });
  }

  function showLesson(lesson) {
    if (!lesson) return;
    lessonId = lesson.id;
    storyboardTitle = lesson.title || lesson.topic || "Animated lesson";
    var incomingScenes = Array.isArray(lesson.scenes) ? lesson.scenes : [];
    var sceneSignature = incomingScenes.map(function (scene) { return scene.id + ":" + scene.duration_seconds; }).join("|");
    var sceneListChanged = loadedLessonId !== lesson.id || loadedSceneCount !== incomingScenes.length || loadedSceneSignature !== sceneSignature;
    if (sceneListChanged) {
      loadedLessonId = lesson.id;
      loadedSceneCount = incomingScenes.length;
      loadedSceneSignature = sceneSignature;
      scenes = incomingScenes;
      sceneIndex = 0;
    }
    if (scenes.length && sceneListChanged) {
      renderScene();
      $("#lesson-outline").hidden = false;
      renderOutline(lesson.plan || {}, lesson.follow_up_questions || []);
      $("#scene-tutor").hidden = false;
    }
    if (lesson.video_url && lesson.video_url !== loadedVideoUrl) {
      loadedVideoUrl = lesson.video_url;
      finalVideo.src = lesson.video_url;
      var track = $("#caption-track");
      track.src = lesson.captions_url || "";
      track.srclang = languageTags[$("#lesson-language").value] || "en";
      finalVideo.hidden = false;
      $("#download-video").href = lesson.video_url;
      $("#video-actions").hidden = false;
      finalVideo.load();
      $("#voice-note").textContent = "MP4 export includes scene-matched narration and captions.";
    }
  }

  async function pollJob(jobId) {
    if (!jobId || jobId !== currentJobId) return;
    try {
      var response = await fetch("/api/ai-tutor/jobs/" + jobId + "/", {headers: {"Accept": "application/json"}});
      var job = await response.json();
      if (!response.ok) throw new Error(job.error || "Could not read lesson status.");
      $("#job-status").textContent = job.message;
      updateStages(job);
      showLesson(job.lesson);
      if (job.status === "completed") {
        lessonStatus.textContent = "Your narrated lesson is ready to watch and download.";
        $("#cancel-job").hidden = true;
        createButton.disabled = false;
        createButton.textContent = "Generate another visual lesson ✦";
        lessonSettings.disabled = false;
        currentJobId = "";
        return;
      }
      if (job.status === "failed") {
        lessonStatus.textContent = job.error || job.message || "The lesson could not be completed.";
        $("#voice-note").textContent = job.lesson && job.lesson.scenes.length ? "The scene preview is ready. MP4 export needs the local render tools." : "No preview was created. Check the message above and try again.";
        $("#cancel-job").hidden = true;
        createButton.disabled = false;
        createButton.textContent = "Try generating again ✦";
        lessonSettings.disabled = false;
        currentJobId = "";
        return;
      }
      if (job.status === "cancelled") {
        lessonStatus.textContent = "Lesson generation was cancelled.";
        $("#cancel-job").hidden = true;
        createButton.disabled = false;
        createButton.textContent = "Generate visual lesson ✦";
        lessonSettings.disabled = false;
        currentJobId = "";
        return;
      }
      pollTimer = window.setTimeout(function () { pollJob(jobId); }, 1200);
    } catch (error) {
      lessonStatus.textContent = error.message;
      pollTimer = window.setTimeout(function () { pollJob(jobId); }, 2500);
    }
  }

  async function startLessonGeneration() {
    if (!latestAnswer || !latestQuestion || createButton.disabled) return;
    if (currentJobId) await cancelJobQuietly();
    resetLesson();
    createButton.disabled = true;
    createButton.textContent = "Starting lesson…";
    lessonSettings.disabled = true;
    generationPanel.hidden = false;
    lessonEmpty.hidden = true;
    $("#cancel-job").hidden = false;
    lessonStatus.textContent = "Starting the lesson worker…";
    try {
      var result = await postJson("/api/ai-tutor/video/", {
        topic: latestQuestion,
        answer: latestAnswer,
        objective: $("#lesson-objective").value,
        subject: $("#lesson-subject").value,
        audience: $("#lesson-audience").value,
        duration_minutes: Number($("#lesson-duration").value),
        language: $("#lesson-language").value,
        voice: $("#lesson-voice").value,
        aspect_ratio: $("#lesson-ratio").value,
        resolution: $("#lesson-resolution").value,
        quality: $("#lesson-quality").value
      });
      currentJobId = result.job_id;
      lessonStatus.textContent = "The backend is preparing the lesson. Progress updates will appear above.";
      createButton.textContent = "Lesson generation running…";
      pollJob(currentJobId);
    } catch (error) {
      generationPanel.hidden = true;
      lessonEmpty.hidden = false;
      lessonStatus.textContent = error.message;
      createButton.disabled = false;
      createButton.textContent = "Generate visual lesson ✦";
      lessonSettings.disabled = false;
    }
  }

  createButton.addEventListener("click", startLessonGeneration);
  $("#regenerate-lesson").addEventListener("click", startLessonGeneration);
  $("#cancel-job").addEventListener("click", async function () {
    if (!currentJobId) return;
    $("#cancel-job").disabled = true;
    $("#job-status").textContent = "Cancellation requested. The worker will stop at its next safe checkpoint.";
    try { await postJson("/api/ai-tutor/jobs/" + currentJobId + "/cancel/", {}); }
    catch (error) { lessonStatus.textContent = error.message; }
    finally { $("#cancel-job").disabled = false; }
  });

  $("#play-lesson").addEventListener("click", function () {
    if (isPlaying) {
      stopNarration();
      lessonStatus.textContent = "Narration paused. Press play to hear this scene again.";
      return;
    }
    if (!scenes.length) return;
    if (!("speechSynthesis" in window)) {
      lessonStatus.textContent = "This browser does not support spoken narration. Read the scene captions instead.";
      return;
    }
    isPlaying = true;
    $("#play-lesson").textContent = "Ⅱ Pause narration";
    speakScene();
  });

  $("#previous-scene").addEventListener("click", function () {
    stopNarration();
    if (sceneIndex > 0) { sceneIndex -= 1; renderScene(); }
  });
  $("#next-scene").addEventListener("click", function () {
    stopNarration();
    if (sceneIndex < scenes.length - 1) { sceneIndex += 1; renderScene(); }
  });

  $("#ask-scene-question").addEventListener("click", async function () {
    var input = $("#scene-question");
    var question = input.value.trim();
    if (!lessonId || !question) return;
    var button = $("#ask-scene-question");
    button.disabled = true;
    $("#scene-answer").textContent = "Checking the lesson and current scene…";
    try {
      var answer = await postJson("/api/ai-tutor/lessons/" + lessonId + "/ask/", {question: question, scene_order: scenes[sceneIndex].order});
      $("#scene-answer").textContent = answer.answer;
    } catch (error) {
      $("#scene-answer").textContent = error.message;
    } finally { button.disabled = false; }
  });
  $("#scene-question").addEventListener("keydown", function (event) {
    if (event.key === "Enter") { event.preventDefault(); $("#ask-scene-question").click(); }
  });

  var initialPrompt = new URLSearchParams(window.location.search).get("prompt");
  if (initialPrompt && initialPrompt.trim()) {
    questionBox.value = initialPrompt.trim().slice(0, 4000);
    window.setTimeout(function () { form.requestSubmit(); }, 0);
  }
})();
