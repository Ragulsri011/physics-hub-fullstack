(function () {
  const select = document.querySelector('#coach-chip');
  if (!select) return;
  const guides = {
    arduino: {
      title: 'Arduino Uno · LED on D13',
      connect: ['Add an Arduino Uno, one red LED, a 220 Ω resistor, and a 5 V supply. The starter circuit on the canvas already places these parts.', 'Connect supply + to the Uno 5V pin and supply − to GND. Keep the power off while changing wires.', 'Connect D13 to one end of the 220 Ω resistor.', 'Connect the other resistor end to LED A (anode, the + side).', 'Connect LED K (cathode, the − side) to GND. The resistor must stay in series with the LED.'],
      use: ['Select Arduino Uno and choose the D13 digital pin for the example LED.', 'In setup(), set pinMode(13, OUTPUT). In loop(), use digitalWrite(13, HIGH) to turn the pin on.', 'Use digitalWrite(13, LOW) to turn it off. Add delay(1000) between changes to make a one-second blink.', 'Start the local circuit simulation to see the simple DC path and estimated LED current. This page does not compile or execute the sketch.']
    },
    esp32: {
      title: 'ESP32 DevKit · GPIO LED',
      connect: ['Add an ESP32, LED, and 220 Ω resistor. Use the board’s 3V3 rail; ESP32 GPIO pins are not 5 V tolerant.', 'Connect GPIO 2 (D2) to one end of the resistor.', 'Connect the other resistor end to LED A (anode).', 'Connect LED K (cathode) to GND on the ESP32.', 'Use 3V3 and GND for sensor power. Never connect 5 V to an ESP32 GPIO.'],
      use: ['In your ESP32 sketch, set GPIO 2 as OUTPUT with pinMode(2, OUTPUT).', 'Use digitalWrite(2, HIGH) and digitalWrite(2, LOW) to control the LED.', 'Upload/run ESP32 firmware in a compatible ESP32 simulator or board. The local Physics Hub canvas only models the basic LED circuit path.']
    },
    ne555: {
      title: 'NE555 · astable blinking circuit',
      connect: ['Place the NE555 notch upward. Pin labels run down the left side (1–4) and up the right side (8–5).', 'Connect pin 1 GND to ground, pin 8 VCC to +5 V, and pin 4 RESET to +5 V.', 'Join pins 2 TRIG and 6 THR. Connect a timing capacitor from this joined node to GND.', 'Connect resistor R1 from pin 8 VCC to pin 7 DIS. Connect resistor R2 from pin 7 DIS to the joined pins 2/6.', 'Pin 3 OUT is the blinking output. Connect it through a 220 Ω resistor and LED to GND. Pin 5 CTRL can use a 10 nF capacitor to GND.'],
      use: ['The 555 repeatedly charges and discharges the capacitor through R1 and R2.', 'When the capacitor voltage crosses the internal thresholds, the output at pin 3 changes state.', 'A common estimate is f ≈ 1.44 / ((R1 + 2R2) × C). Use Ω and farads to get hertz.', 'Start with a low-voltage 5 V supply and check the IC pinout notch before wiring.']
    },
    '74hc595': {
      title: '74HC595 · serial-to-parallel outputs',
      connect: ['Power the chip: pin 16 VCC to +5 V and pin 8 GND to ground.', 'Keep it enabled: pin 13 OE to GND, and pin 10 SRCLR to +5 V.', 'Connect Arduino D11 to SER (pin 14), D13 to SRCLK (pin 11), and D10 to RCLK (pin 12). Join Arduino GND to chip GND.', 'Connect output QA (pin 15) through a 220 Ω resistor to LED A; connect LED K to GND.', 'Keep all grounds common. Do not connect an LED output directly across the power rails.'],
      use: ['Send a byte to the register with shiftOut(dataPin, clockPin, MSBFIRST, value).', 'Pulse the latch pin RCLK after shifting; the QA–QH outputs then show the eight stored bits.', 'Use a separate series resistor for every LED output.', 'The local canvas exposes these named pins for wiring; it does not emulate the shift-register protocol.']
    },
    cd4017: {
      title: 'CD4017 · decade counter',
      connect: ['Connect pin 16 VCC to the supply and pin 8 GND to ground. Use a supply suitable for your specific CD4017 part.', 'Keep clock enable low: connect pin 13 CLK EN to GND.', 'Connect pin 14 CLK to a 555 output or a microcontroller clock signal.', 'Connect pin 15 RESET to GND for normal counting. A HIGH pulse resets the count to Q0.', 'Connect Q0 (pin 3), Q1 (pin 2), etc. to separate LEDs through individual 220–1k Ω resistors, with LED cathodes to GND.'],
      use: ['Each rising clock edge advances the active output from Q0 through Q9, then returns to Q0.', 'Only one Q output is HIGH at a time, so the outputs can sequence LEDs.', 'The carry output (pin 12) can cascade into another counter.', 'Check the datasheet for the exact manufacturer’s pinout and allowed supply range before building.']
    },
    lm35: {
      title: 'LM35 · analog temperature sensor',
      connect: ['Hold the flat face of the LM35 toward you with its leads pointing down. Check your exact package datasheet first.', 'Connect left pin +Vs to 5 V, center pin VOUT to Arduino A0, and right pin GND to ground.', 'Share GND between the sensor and Arduino. Do not swap +Vs and GND.', 'The output is about 10 mV per °C; the sensor output rises as temperature rises.'],
      use: ['Read the signal with analogRead(A0). On a 5 V, 10-bit Arduino Uno, voltage ≈ reading × 5 / 1023.', 'Convert to Celsius with temperatureC ≈ voltage × 100.', 'Example: 0.25 V corresponds to about 25 °C.', 'This workbench offers an adjustable LM35 teaching value, but does not model analog voltages or execute the Arduino code.']
    }
  };
  const output = document.querySelector('#chip-guide-output');
  const askForm = document.querySelector('#chip-ask-form');
  const askInput = document.querySelector('#chip-question');
  const askButton = document.querySelector('#chip-ask-button');
  let currentGuide = 'arduino';

  function showGuide(kind) {
    const guide = guides[select.value] || guides.arduino;
    currentGuide = select.value;
    const steps = guide[kind];
    output.replaceChildren();
    const heading = document.createElement('h3');
    heading.textContent = guide.title + (kind === 'connect' ? ' · Wiring steps' : ' · How to use it');
    const list = document.createElement('ol');
    steps.forEach(function (step) { const item = document.createElement('li'); item.textContent = step; list.appendChild(item); });
    output.append(heading, list);
  }

  document.querySelector('#teach-connect').addEventListener('click', function () { showGuide('connect'); });
  document.querySelector('#teach-use').addEventListener('click', function () { showGuide('use'); });
  select.addEventListener('change', function () { showGuide('connect'); });
  askForm.addEventListener('submit', async function (event) {
    event.preventDefault();
    const question = askInput.value.trim();
    if (!question || askButton.disabled) return;
    const chipName = (guides[select.value] || guides.arduino).title;
    output.replaceChildren();
    const status = document.createElement('p');
    status.className = 'coach-answer';
    status.textContent = 'Thinking about ' + chipName + '…';
    output.appendChild(status);
    askButton.disabled = true;
    try {
      const csrf = askForm.querySelector('[name=csrfmiddlewaretoken]').value;
      const response = await fetch('/api/ai-tutor/ask/', {
        method: 'POST',
        headers: {'Content-Type': 'application/json', 'X-CSRFToken': csrf},
        body: JSON.stringify({messages:[{role:'user',content:'I am learning in the Physics Hub Circuit Lab. The selected chip is '+chipName+'. Give a clear, safe, beginner-friendly answer with exact pin names. Question: '+question}]})
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'AI tutor is unavailable.');
      status.textContent = result.answer;
    } catch (error) {
      status.textContent = error.message + ' The built-in connection and usage lessons above are available offline.';
    } finally {
      askButton.disabled = false;
      askInput.value = '';
    }
  });
  document.querySelector('#teach-connect').click();
})();
