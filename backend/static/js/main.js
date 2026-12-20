/* Physics Hub: all interactive demos. Each block only runs if its elements exist on the page. */
(function () {
  "use strict";

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function sig(n, digits) {
    if (!isFinite(n)) return "n/a";
    if (n === 0) return "0";
    var a = Math.abs(n);
    if (a >= 1e6 || a < 1e-3) return n.toExponential((digits || 3) - 1);
    return String(parseFloat(n.toPrecision(digits || 4)));
  }

  function fillSelect(sel, items) {
    items.forEach(function (it, i) {
      var o = document.createElement("option");
      o.value = i;
      o.textContent = it;
      sel.appendChild(o);
    });
  }

  /* ---------- Space: weight on other worlds ---------- */
  var BODIES = [
    { name: "Mercury", g: 3.70 },
    { name: "Venus", g: 8.87 },
    { name: "Earth", g: 9.81 },
    { name: "Moon", g: 1.62 },
    { name: "Mars", g: 3.71 },
    { name: "Jupiter", g: 24.79 },
    { name: "Saturn", g: 10.44 },
    { name: "Uranus", g: 8.87 },
    { name: "Neptune", g: 11.15 },
    { name: "Sun", g: 274 }
  ];

  var pwMass = $("#pw-mass");
  if (pwMass) {
    var pwBody = $("#pw-body");
    fillSelect(pwBody, BODIES.map(function (b) { return b.name; }));
    pwBody.value = 2;
    var pwUpdate = function () {
      var m = parseFloat(pwMass.value);
      var b = BODIES[pwBody.value];
      var out = $("#pw-out");
      if (!(m > 0)) { out.textContent = "Enter a mass greater than 0."; $("#pw-table").innerHTML = ""; return; }
      out.textContent = "On " + b.name + " you would weigh " + sig(m * b.g, 4) + " N (g = " + b.g + " m/s²).";
      var rows = BODIES.map(function (x) {
        return "<tr><td>" + x.name + "</td><td>" + x.g + "</td><td>" + sig(m * x.g, 4) + "</td></tr>";
      }).join("");
      $("#pw-table").innerHTML =
        "<table><thead><tr><th>Body</th><th>g (m/s²)</th><th>Weight (N)</th></tr></thead><tbody>" + rows + "</tbody></table>";
    };
    pwMass.addEventListener("input", pwUpdate);
    pwBody.addEventListener("change", pwUpdate);
    pwUpdate();
  }

  /* ---------- Space: orbit animation ---------- */
  var orbitCanvas = $("#orbit-canvas");
  if (orbitCanvas) {
    var ctx = orbitCanvas.getContext("2d");
    var PLANETS = [
      { name: "Mercury", a: 0.387, color: "#b8b8b8", r: 3 },
      { name: "Venus", a: 0.723, color: "#e8c37a", r: 4 },
      { name: "Earth", a: 1.0, color: "#5cc8ff", r: 4 },
      { name: "Mars", a: 1.524, color: "#ff7a5c", r: 3.5 },
      { name: "Jupiter", a: 5.203, color: "#d9a066", r: 7 }
    ];
    var cx = orbitCanvas.width / 2, cy = orbitCanvas.height / 2;
    var maxR = orbitCanvas.width / 2 - 14;
    var years = 0, last = null;
    var speed = $("#orbit-speed");
    var yearsOut = $("#orbit-years");

    $("#orbit-table").innerHTML =
      "<table><thead><tr><th>Planet</th><th>Distance a (AU)</th><th>Period T = a<sup>1.5</sup> (years)</th></tr></thead><tbody>" +
      PLANETS.map(function (p) {
        return "<tr><td>" + p.name + "</td><td>" + p.a + "</td><td>" + sig(Math.pow(p.a, 1.5), 3) + "</td></tr>";
      }).join("") + "</tbody></table>";

    var drawOrbits = function () {
      ctx.clearRect(0, 0, orbitCanvas.width, orbitCanvas.height);
      ctx.fillStyle = "#ffd166";
      ctx.beginPath(); ctx.arc(cx, cy, 8, 0, Math.PI * 2); ctx.fill();
      PLANETS.forEach(function (p) {
        var R = (p.a / 5.203) * maxR;
        ctx.strokeStyle = "rgba(154,166,199,0.3)";
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
        var T = Math.pow(p.a, 1.5);
        var ang = (2 * Math.PI * years) / T;
        ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(cx + R * Math.cos(ang), cy + R * Math.sin(ang), p.r, 0, Math.PI * 2); ctx.fill();
      });
      yearsOut.textContent = "Time elapsed: " + years.toFixed(2) + " years";
    };

    var tick = function (ts) {
      if (last === null) last = ts;
      var dt = (ts - last) / 1000;
      last = ts;
      years += dt * parseFloat(speed.value);
      drawOrbits();
      requestAnimationFrame(tick);
    };
    drawOrbits();
    requestAnimationFrame(tick);
  }

  /* ---------- Space: escape velocity ---------- */
  var evBody = $("#ev-body");
  if (evBody) {
    var G = 6.674e-11;
    var EV = [
      { name: "Moon", M: 7.342e22, R: 1.737e6 },
      { name: "Mars", M: 6.417e23, R: 3.390e6 },
      { name: "Earth", M: 5.972e24, R: 6.371e6 },
      { name: "Jupiter", M: 1.898e27, R: 6.9911e7 },
      { name: "Sun", M: 1.989e30, R: 6.957e8 }
    ];
    fillSelect(evBody, EV.map(function (b) { return b.name; }));
    evBody.value = 2;
    var evUpdate = function () {
      var b = EV[evBody.value];
      var v = Math.sqrt((2 * G * b.M) / b.R);
      $("#ev-out").textContent =
        "Escape velocity from " + b.name + ": " + sig(v / 1000, 4) + " km/s (" + sig(v * 3.6, 4) + " km/h).";
    };
    evBody.addEventListener("change", evUpdate);
    evUpdate();
  }

  /* ---------- Class physics: projectile ---------- */
  var pjCanvas = $("#pj-canvas");
  if (pjCanvas) {
    var pctx = pjCanvas.getContext("2d");
    var pjRaf = null;

    var launch = function () {
      var v = parseFloat($("#pj-v").value);
      var deg = parseFloat($("#pj-a").value);
      var g = parseFloat($("#pj-g").value);
      var out = $("#pj-out");
      if (!(v > 0) || !(deg > 0 && deg < 90)) { out.textContent = "Use a speed above 0 and an angle between 1 and 89."; return; }
      var th = (deg * Math.PI) / 180;
      var T = (2 * v * Math.sin(th)) / g;
      var R = (v * v * Math.sin(2 * th)) / g;
      var H = (v * v * Math.pow(Math.sin(th), 2)) / (2 * g);
      out.textContent = "Flight time " + sig(T, 3) + " s, range " + sig(R, 3) + " m, maximum height " + sig(H, 3) + " m.";

      var pad = 30;
      var W = pjCanvas.width, Hh = pjCanvas.height;
      var scale = Math.min((W - 2 * pad) / R, (Hh - 2 * pad) / H);
      var X = function (x) { return pad + x * scale; };
      var Y = function (y) { return Hh - pad - y * scale; };

      if (pjRaf) cancelAnimationFrame(pjRaf);
      var start = null;
      var step = function (ts) {
        if (start === null) start = ts;
        var t = Math.min((ts - start) / 1000, T);
        pctx.clearRect(0, 0, W, Hh);
        pctx.strokeStyle = "#2a3560";
        pctx.beginPath(); pctx.moveTo(pad, Hh - pad); pctx.lineTo(W - pad, Hh - pad); pctx.stroke();
        pctx.strokeStyle = "rgba(92,200,255,0.5)";
        pctx.setLineDash([5, 5]);
        pctx.beginPath();
        for (var i = 0; i <= 100; i++) {
          var tt = (T * i) / 100;
          var x = v * Math.cos(th) * tt;
          var y = v * Math.sin(th) * tt - 0.5 * g * tt * tt;
          if (i === 0) pctx.moveTo(X(x), Y(y)); else pctx.lineTo(X(x), Y(y));
        }
        pctx.stroke();
        pctx.setLineDash([]);
        var bx = v * Math.cos(th) * t;
        var by = v * Math.sin(th) * t - 0.5 * g * t * t;
        pctx.fillStyle = "#ffb454";
        pctx.beginPath(); pctx.arc(X(bx), Y(Math.max(by, 0)), 7, 0, Math.PI * 2); pctx.fill();
        if (t < T) pjRaf = requestAnimationFrame(step);
      };
      pjRaf = requestAnimationFrame(step);
    };

    $("#pj-go").addEventListener("click", launch);
    launch();
  }

  /* ---------- Class physics: solve a = b x c ---------- */
  $$("form.solver").forEach(function (form) {
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var out = form.nextElementSibling;
      var inputs = {};
      $$("input", form).forEach(function (inp) { inputs[inp.dataset.role] = inp; });
      var names = form.dataset.names.split(",");
      var units = form.dataset.units.split(",");
      var order = ["a", "b", "c"];
      var vals = {};
      var empty = [];
      order.forEach(function (k) {
        var raw = inputs[k].value.trim();
        if (raw === "") empty.push(k); else vals[k] = parseFloat(raw);
      });
      if (empty.length !== 1) { out.textContent = "Fill in exactly two boxes and leave one empty."; return; }
      var k = empty[0];
      var res;
      if (k === "a") res = vals.b * vals.c;
      else if (k === "b") { if (vals.c === 0) { out.textContent = "Cannot divide by zero."; return; } res = vals.a / vals.c; }
      else { if (vals.b === 0) { out.textContent = "Cannot divide by zero."; return; } res = vals.a / vals.b; }
      if (!isFinite(res)) { out.textContent = "Please enter valid numbers."; return; }
      inputs[k].value = sig(res, 6);
      var idx = order.indexOf(k);
      var msg = names[idx] + " = " + sig(res, 4) + " " + units[idx].replace("&sup2;", "²").replace("&Omega;", "Ω");
      if (form.dataset.power === "1") {
        var V = k === "a" ? res : vals.a;
        var I = k === "b" ? res : vals.b;
        if (isFinite(V) && isFinite(I)) msg += ". Power = V x I = " + sig(V * I, 4) + " W";
      }
      out.textContent = msg;
    });
  });

  /* ---------- Electronics: resistor colour code ---------- */
  var rcB1 = $("#rc-b1");
  if (rcB1) {
    var DIGITS = [
      ["Black", "#000000"], ["Brown", "#7b4a1e"], ["Red", "#d62828"], ["Orange", "#f77f00"], ["Yellow", "#fcd800"],
      ["Green", "#2a9d3c"], ["Blue", "#1d4ed8"], ["Violet", "#7e3ff2"], ["Grey", "#808080"], ["White", "#f4f4f4"]
    ];
    var MULTS = DIGITS.map(function (d, i) { return { name: d[0], color: d[1], mult: Math.pow(10, i) }; });
    MULTS.push({ name: "Gold", color: "#d4af37", mult: 0.1 });
    MULTS.push({ name: "Silver", color: "#c0c0c0", mult: 0.01 });
    var TOLS = [
      { name: "Gold (5%)", color: "#d4af37", tol: 5 },
      { name: "Silver (10%)", color: "#c0c0c0", tol: 10 },
      { name: "Brown (1%)", color: "#7b4a1e", tol: 1 },
      { name: "Red (2%)", color: "#d62828", tol: 2 },
      { name: "Green (0.5%)", color: "#2a9d3c", tol: 0.5 },
      { name: "Blue (0.25%)", color: "#1d4ed8", tol: 0.25 },
      { name: "Violet (0.1%)", color: "#7e3ff2", tol: 0.1 }
    ];
    var rcB2 = $("#rc-b2"), rcB3 = $("#rc-b3"), rcB4 = $("#rc-b4");
    fillSelect(rcB1, DIGITS.map(function (d, i) { return d[0] + " (" + i + ")"; }));
    fillSelect(rcB2, DIGITS.map(function (d, i) { return d[0] + " (" + i + ")"; }));
    fillSelect(rcB3, MULTS.map(function (m) { return m.name + " (x" + m.mult + ")"; }));
    fillSelect(rcB4, TOLS.map(function (t) { return t.name; }));
    rcB1.value = 2; rcB2.value = 2; rcB3.value = 1; rcB4.value = 0;

    var fmtOhm = function (r) {
      if (r >= 1e6) return sig(r / 1e6, 4) + " MΩ";
      if (r >= 1e3) return sig(r / 1e3, 4) + " kΩ";
      return sig(r, 4) + " Ω";
    };

    var rcUpdate = function () {
      var d1 = parseInt(rcB1.value, 10), d2 = parseInt(rcB2.value, 10);
      var m = MULTS[rcB3.value], t = TOLS[rcB4.value];
      $("#rc-s1").style.background = DIGITS[d1][1];
      $("#rc-s2").style.background = DIGITS[d2][1];
      $("#rc-s3").style.background = m.color;
      $("#rc-s4").style.background = t.color;
      var r = (d1 * 10 + d2) * m.mult;
      $("#rc-out").textContent = "Resistance: " + fmtOhm(r) + " ±" + t.tol + "%";
    };
    [rcB1, rcB2, rcB3, rcB4].forEach(function (s) { s.addEventListener("change", rcUpdate); });
    rcUpdate();
  }

  /* ---------- Electronics: LED resistor ---------- */
  var ledVs = $("#led-vs");
  if (ledVs) {
    var E12 = [1.0, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2];
    var nextE12 = function (r) {
      var dec = Math.pow(10, Math.floor(Math.log10(r)));
      for (var k = 0; k < 2; k++) {
        for (var i = 0; i < E12.length; i++) {
          var val = E12[i] * dec * Math.pow(10, k);
          if (val >= r * 0.9999) return val;
        }
      }
      return r;
    };
    var ledUpdate = function () {
      var vs = parseFloat(ledVs.value), vf = parseFloat($("#led-vf").value), mA = parseFloat($("#led-i").value);
      var out = $("#led-out");
      if (!(mA > 0) || !isFinite(vs) || !isFinite(vf)) { out.textContent = "Enter valid numbers."; return; }
      if (vs <= vf) { out.textContent = "The supply voltage must be higher than the LED forward voltage."; return; }
      var I = mA / 1000;
      var R = (vs - vf) / I;
      var std = nextE12(R);
      var P = I * I * std;
      out.textContent = "Calculated R = " + sig(R, 4) + " Ω. Use the next standard value, " + sig(std, 3) +
        " Ω (E12). It dissipates about " + sig(P * 1000, 3) + " mW.";
    };
    ["#led-vs", "#led-vf", "#led-i"].forEach(function (id) { $(id).addEventListener("input", ledUpdate); });
    ledUpdate();
  }

  /* ---------- Electronics: series and parallel ---------- */
  var spIn = $("#sp-in");
  if (spIn) {
    var spUpdate = function () {
      var vals = spIn.value.split(",").map(function (s) { return parseFloat(s.trim()); }).filter(function (n) { return isFinite(n); });
      var out = $("#sp-out");
      if (vals.length < 1 || vals.some(function (n) { return n <= 0; })) { out.textContent = "Enter positive values separated by commas."; return; }
      var series = vals.reduce(function (a, b) { return a + b; }, 0);
      var par = 1 / vals.reduce(function (a, b) { return a + 1 / b; }, 0);
      out.textContent = "Series: " + sig(series, 5) + " Ω. Parallel: " + sig(par, 5) + " Ω.";
    };
    spIn.addEventListener("input", spUpdate);
    spUpdate();
  }

  /* ---------- Project: V-I observations ---------- */
  var obsTable = $("#obs-table");
  if (obsTable) {
    var tbody = $("tbody", obsTable);
    var KEY = "physicshub-observations";
    var oc = $("#obs-canvas"), octx = oc.getContext("2d");

    var save = function () {
      try {
        var rows = $$("tr", tbody).map(function (tr) {
          var i = $$("input", tr);
          return [i[0].value, i[1].value];
        });
        localStorage.setItem(KEY, JSON.stringify(rows));
      } catch (e) { /* storage may be blocked; the page still works */ }
    };

    var readPoints = function () {
      var pts = [];
      $$("tr", tbody).forEach(function (tr) {
        var i = $$("input", tr);
        var v = parseFloat(i[0].value), c = parseFloat(i[1].value);
        if (isFinite(v) && isFinite(c)) pts.push({ v: v, i: c });
      });
      return pts;
    };

    var renumber = function () {
      $$("tr", tbody).forEach(function (tr, n) { $("td", tr).textContent = n + 1; });
    };

    var addRow = function (v, c) {
      var tr = document.createElement("tr");
      tr.innerHTML = '<td></td><td><input type="number" step="any"></td><td><input type="number" step="any"></td>';
      var ins = $$("input", tr);
      ins[0].value = v === undefined ? "" : v;
      ins[1].value = c === undefined ? "" : c;
      ins.forEach(function (inp) { inp.addEventListener("input", function () { save(); draw(); }); });
      tbody.appendChild(tr);
      renumber();
    };

    var draw = function () {
      var pts = readPoints();
      var W = oc.width, H = oc.height, pad = 46;
      octx.clearRect(0, 0, W, H);
      var out = $("#obs-out");
      if (pts.length < 2) {
        out.textContent = "Enter at least two readings to see the graph.";
        octx.fillStyle = "#9aa6c7"; octx.font = "14px system-ui";
        octx.fillText("Your V-I graph will appear here", pad, H / 2);
        return;
      }
      var maxI = Math.max.apply(null, pts.map(function (p) { return p.i; }));
      var maxV = Math.max.apply(null, pts.map(function (p) { return p.v; }));
      if (!(maxI > 0) || !(maxV > 0)) { out.textContent = "Readings must be positive numbers."; return; }
      var X = function (i) { return pad + (i / maxI) * (W - pad - 20); };
      var Y = function (v) { return H - pad - (v / maxV) * (H - pad - 20); };

      octx.strokeStyle = "#5a6694"; octx.lineWidth = 1;
      octx.beginPath(); octx.moveTo(pad, 14); octx.lineTo(pad, H - pad); octx.lineTo(W - 14, H - pad); octx.stroke();
      octx.fillStyle = "#9aa6c7"; octx.font = "13px system-ui";
      octx.fillText("Current I (A)", W / 2 - 30, H - 10);
      octx.save(); octx.translate(14, H / 2 + 30); octx.rotate(-Math.PI / 2); octx.fillText("Voltage V (V)", 0, 0); octx.restore();
      octx.fillText("0", pad - 12, H - pad + 16);
      octx.fillText(sig(maxI, 3), W - 50, H - pad + 16);
      octx.fillText(sig(maxV, 3), 6, 24);

      var sxy = 0, sxx = 0;
      pts.forEach(function (p) { sxy += p.v * p.i; sxx += p.i * p.i; });
      var R = sxy / sxx;
      octx.strokeStyle = "#5cc8ff"; octx.lineWidth = 2;
      octx.beginPath(); octx.moveTo(X(0), Y(0));
      var endI = maxI, endV = R * maxI;
      if (endV > maxV) { endV = maxV; endI = maxV / R; }
      octx.lineTo(X(endI), Y(endV)); octx.stroke();

      octx.fillStyle = "#ffb454";
      pts.forEach(function (p) { octx.beginPath(); octx.arc(X(p.i), Y(p.v), 5, 0, Math.PI * 2); octx.fill(); });
      out.textContent = "Best-fit resistance R = " + sig(R, 4) + " Ω (from " + pts.length + " readings).";
    };

    var saved = [];
    try { saved = JSON.parse(localStorage.getItem(KEY) || "[]"); } catch (e) { saved = []; }
    if (saved.length) saved.forEach(function (r) { addRow(r[0], r[1]); });
    else for (var n = 0; n < 5; n++) addRow();

    $("#obs-add").addEventListener("click", function () { addRow(); save(); });
    $("#obs-clear").addEventListener("click", function () {
      tbody.innerHTML = "";
      for (var k = 0; k < 5; k++) addRow();
      save(); draw();
    });
    draw();
  }

  /* ---------- Quiz ---------- */
  var quizBox = $("#quiz-box");
  if (quizBox) {
    var ALL = JSON.parse($("#quiz-data").textContent);
    var randomQuizButton = $("#random-quiz-button");
    var list = [], idx = 0, score = 0, answered = false;

    var esc = function (s) {
      var d = document.createElement("div");
      d.textContent = s;
      return d.innerHTML;
    };

    var startRandom = function () {
      var pool = ALL.filter(function (q) {
        return q && typeof q.q === "string" && Array.isArray(q.options) && q.options.length === 4 &&
          Number.isInteger(q.answer) && q.answer >= 0 && q.answer < 4 &&
          typeof q.explain === "string";
      });
      if (pool.length < 10) {
        quizBox.textContent = "This quiz needs 10 valid questions, but only " + pool.length + " are available. Please try again later.";
        return;
      }
      for (var i = pool.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var question = pool[i];
        pool[i] = pool[j];
        pool[j] = question;
      }
      list = pool.slice(0, 10);
      idx = 0; score = 0; answered = false;
      show();
    };

    var show = function () {
      if (idx >= list.length) {
        var total = 10;
        var incorrect = total - score;
        var pct = Math.round((score / total) * 100);
        var message = pct === 100 ? "Perfect score! Excellent work." : pct >= 80 ? "Great job! You have a strong grasp of these topics." :
          pct >= 60 ? "Good effort! A little more practice will help." : "Keep practicing—you’ll improve with every quiz.";
        quizBox.innerHTML = "<h2>Quiz Results</h2><p>Total questions: " + total + "</p><p>Correct answers: " + score +
          "</p><p>Incorrect answers: " + incorrect + "</p><p class='result'>Final score: " + score + "/" + total +
          "</p><p>Percentage score: " + pct + "%</p><p class='explain'>" + message +
          "</p><button class='btn small' id='again'>Play Again</button>";
        $("#again").addEventListener("click", function () {
          startRandom();
        });
        return;
      }
      var q = list[idx];
      answered = false;
      quizBox.innerHTML =
        "<div class='q-meta'>Question " + (idx + 1) + " of " + list.length + " | Score " + score + "</div>" +
        "<p class='q-text'>" + esc(q.q) + "</p><div class='opts'>" +
        q.options.map(function (o, i) { return "<button class='opt' data-i='" + i + "'><strong>" + String.fromCharCode(65 + i) + ".</strong> " + esc(o) + "</button>"; }).join("") +
        "</div><div id='q-after'></div>";
      $$(".opt", quizBox).forEach(function (btn) {
        btn.addEventListener("click", function () {
          if (answered) return;
          answered = true;
          var pick = parseInt(btn.dataset.i, 10);
          $$(".opt", quizBox).forEach(function (b) {
            b.disabled = true;
            if (parseInt(b.dataset.i, 10) === q.answer) b.classList.add("right");
          });
          if (pick === q.answer) score++; else btn.classList.add("wrong");
          var correctText = "<p class='" + (pick === q.answer ? "result" : "explain") + "'>" +
            (pick === q.answer ? "Correct!" : "Incorrect.") + " Correct answer: " + String.fromCharCode(65 + q.answer) +
            ". " + esc(q.options[q.answer]) + "</p>";
          $("#q-after").innerHTML = correctText + "<p class='explain'>" + esc(q.explain) + "</p><button class='btn small' id='next'>" +
            (idx + 1 < list.length ? "Next Question" : "Show Final Results") + "</button>";
          $("#next").addEventListener("click", function () { idx++; show(); });
        });
      });
    };

    if (randomQuizButton) randomQuizButton.addEventListener("click", startRandom);
  }
})();
