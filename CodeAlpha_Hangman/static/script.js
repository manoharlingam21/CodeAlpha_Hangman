(() => {
  "use strict";

  const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

  const elements = {
    attemptsCounter: document.getElementById("attemptsCounter"),
    scoreCounter: document.getElementById("scoreCounter"),
    streakCounter: document.getElementById("streakCounter"),
    progressBarTrack: document.getElementById("progressBarTrack"),
    progressBarFill: document.getElementById("progressBarFill"),
    progressText: document.getElementById("progressText"),
    wordDisplay: document.getElementById("wordDisplay"),
    feedbackBanner: document.getElementById("feedbackBanner"),
    correctLettersList: document.getElementById("correctLettersList"),
    incorrectLettersList: document.getElementById("incorrectLettersList"),
    keyboardGrid: document.getElementById("keyboardGrid"),
    hintBtn: document.getElementById("hintBtn"),
    restartBtn: document.getElementById("restartBtn"),
    playAgainBtn: document.getElementById("playAgainBtn"),
    resultModal: document.getElementById("resultModal"),
    modalCard: document.getElementById("modalCard"),
    modalIcon: document.getElementById("modalIcon"),
    modalTitle: document.getElementById("modalTitle"),
    modalMessage: document.getElementById("modalMessage"),
    modalAnswer: document.getElementById("modalAnswer"),
    confettiLayer: document.getElementById("confettiLayer"),
    faceWon: document.getElementById("faceWon"),
    faceLost: document.getElementById("faceLost"),
  };

  let currentState = null;
  let isBusy = false;

  /**
   * Build the A-Z on-screen keyboard buttons once on page load.
   */
  function buildKeyboard() {
    elements.keyboardGrid.innerHTML = "";
    ALPHABET.forEach((letter) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "key-btn";
      btn.textContent = letter;
      btn.dataset.letter = letter;
      btn.setAttribute("aria-label", `Guess letter ${letter}`);
      btn.addEventListener("click", () => handleGuess(letter));
      elements.keyboardGrid.appendChild(btn);
    });
  }

  /**
   * Render the masked word slots (underscores or revealed letters).
   */
  function renderWord(state) {
    elements.wordDisplay.innerHTML = "";
    const answerChars = state.answer ? state.answer.split("") : null;

    state.masked_word.forEach((char, idx) => {
      const slot = document.createElement("div");
      slot.className = "letter-slot";

      if (char !== "_") {
        slot.textContent = char;
        slot.classList.add("revealed");
      } else if (state.status === "lost" && answerChars) {
        slot.textContent = answerChars[idx];
        slot.classList.add("missed-reveal");
      } else {
        slot.textContent = "_";
      }

      elements.wordDisplay.appendChild(slot);
    });
  }

  /**
   * Render the separate correct and incorrect letter chip lists.
   */
  function renderLetterLists(state) {
    renderChipList(elements.correctLettersList, state.correct_letters, "chip-correct");
    renderChipList(elements.incorrectLettersList, state.incorrect_letters, "chip-incorrect");
  }

  function renderChipList(container, letters, chipClass) {
    container.innerHTML = "";
    if (!letters || letters.length === 0) {
      const note = document.createElement("span");
      note.className = "empty-note";
      note.textContent = "None yet";
      container.appendChild(note);
      return;
    }

    letters.forEach((letter) => {
      const chip = document.createElement("span");
      chip.className = `chip ${chipClass}`;
      chip.textContent = letter;
      container.appendChild(chip);
    });
  }

  /**
   * Update the SVG hangman parts and win/lose facial expression.
   */
  function renderHangman(state) {
    const mistakes = state.incorrect_letters.length;
    for (let i = 0; i < 6; i += 1) {
      const part = document.getElementById(`part-${i}`);
      if (part) {
        part.classList.toggle("visible", i < mistakes);
      }
    }

    elements.faceWon.classList.toggle("visible", state.status === "won");
    elements.faceLost.classList.toggle("visible", state.status === "lost");
  }

  /**
   * Update keyboard button states (green for correct, red for incorrect, disabled when used or ended).
   */
  function renderKeyboard(state) {
    const correctSet = new Set(state.correct_letters);
    const incorrectSet = new Set(state.incorrect_letters);
    const roundEnded = state.status !== "playing";

    const buttons = elements.keyboardGrid.querySelectorAll(".key-btn");
    buttons.forEach((btn) => {
      const letter = btn.dataset.letter;
      btn.classList.remove("correct", "incorrect");

      if (correctSet.has(letter)) {
        btn.classList.add("correct");
        btn.disabled = true;
      } else if (incorrectSet.has(letter)) {
        btn.classList.add("incorrect");
        btn.disabled = true;
      } else {
        btn.disabled = roundEnded;
      }
    });
  }

  /**
   * Update the feedback banner text and visual tone.
   */
  function setFeedback(text, tone = "info") {
    elements.feedbackBanner.textContent = text;
    elements.feedbackBanner.className = `feedback-banner ${tone}`;
  }

  /**
   * Spawn lightweight confetti particles inside the winning modal.
   */
  function renderConfetti(show) {
    elements.confettiLayer.innerHTML = "";
    if (!show) return;

    const colors = ["#4ade80", "#38bdf8", "#fde047", "#f472b6", "#c084fc"];
    for (let i = 0; i < 24; i += 1) {
      const dot = document.createElement("span");
      dot.className = "confetti-dot";
      dot.style.left = `${(i * 4.2) % 100}%`;
      dot.style.background = colors[i % colors.length];
      dot.style.animationDelay = `${(i % 6) * 0.22}s`;
      dot.style.animationDuration = `${1.4 + (i % 4) * 0.3}s`;
      elements.confettiLayer.appendChild(dot);
    }
  }

  /**
   * Show or hide the end-of-round popup modal.
   */
  function renderModal(state) {
    if (state.status === "playing") {
      elements.resultModal.hidden = true;
      renderConfetti(false);
      return;
    }

    elements.modalCard.classList.remove("win-anim", "lose-anim");
    if (state.status === "won") {
      elements.modalIcon.textContent = "🎉";
      elements.modalTitle.textContent = "You Won!";
      elements.modalMessage.textContent = state.message || "Awesome job! You guessed the word.";
      elements.modalCard.classList.add("win-anim");
      renderConfetti(true);
    } else {
      elements.modalIcon.textContent = "💔";
      elements.modalTitle.textContent = "Game Over!";
      elements.modalMessage.textContent = state.message || "Out of attempts! Better luck next round.";
      elements.modalCard.classList.add("lose-anim");
      renderConfetti(false);
    }

    elements.modalAnswer.textContent = state.answer || "";
    elements.resultModal.hidden = false;
  }

  /**
   * Apply a full game state object from Flask to the UI.
   */
  function renderState(state, feedbackTone = "info") {
    currentState = state;

    elements.attemptsCounter.textContent = `${state.attempts_left}/${state.max_attempts}`;
    elements.scoreCounter.textContent = state.score;
    elements.streakCounter.textContent = state.streak;

    elements.progressBarFill.style.width = `${state.progress_percent}%`;
    elements.progressBarTrack.setAttribute("aria-valuenow", String(state.progress_percent));
    elements.progressText.textContent = `${state.progress_percent}%`;

    elements.hintBtn.disabled = !state.hint_available;

    renderWord(state);
    renderLetterLists(state);
    renderHangman(state);
    renderKeyboard(state);
    renderModal(state);

    if (state.message) {
      setFeedback(state.message, feedbackTone);
    }
  }

  /**
   * Send a POST request to the Flask backend and return parsed JSON.
   */
  async function postJson(url, payload = {}) {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || data.message || "Request failed.");
    }
    return data;
  }

  async function handleGuess(letter) {
    if (isBusy || !currentState || currentState.status !== "playing") return;

    const cleanLetter = String(letter).trim().toUpperCase();
    if (!/^[A-Z]$/.test(cleanLetter)) {
      setFeedback("Invalid input. Please choose a letter from A to Z.", "error");
      return;
    }

    if (
      currentState.correct_letters.includes(cleanLetter) ||
      currentState.incorrect_letters.includes(cleanLetter)
    ) {
      setFeedback(`You already guessed '${cleanLetter}'. Try another letter!`, "error");
      return;
    }

    isBusy = true;
    try {
      const prevCorrectCount = currentState.correct_letters.length;
      const nextState = await postJson("/api/guess", { letter: cleanLetter });
      const isCorrect = nextState.correct_letters.length > prevCorrectCount;
      const tone = nextState.status === "lost" ? "error" : isCorrect ? "success" : "error";
      renderState(nextState, tone);
    } catch (err) {
      setFeedback(err.message, "error");
    } finally {
      isBusy = false;
    }
  }

  async function handleHint() {
    if (isBusy || !currentState || !currentState.hint_available) return;

    isBusy = true;
    try {
      const nextState = await postJson("/api/hint");
      renderState(nextState, "success");
    } catch (err) {
      setFeedback(err.message, "error");
    } finally {
      isBusy = false;
    }
  }

  async function handleRestart() {
    if (isBusy) return;

    isBusy = true;
    try {
      const nextState = await postJson("/api/restart");
      renderState(nextState, "info");
    } catch (err) {
      setFeedback(err.message, "error");
    } finally {
      isBusy = false;
    }
  }

  function handlePhysicalKeyboard(event) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    if (event.key === "Enter" && currentState && currentState.status !== "playing") {
      handleRestart();
      return;
    }

    if (/^[a-zA-Z]$/.test(event.key)) {
      handleGuess(event.key.toUpperCase());
    }
  }

  function init() {
    buildKeyboard();

    const initialScript = document.getElementById("initial-state");
    if (initialScript) {
      const initialState = JSON.parse(initialScript.textContent);
      renderState(initialState, "info");
    }

    elements.hintBtn.addEventListener("click", handleHint);
    elements.restartBtn.addEventListener("click", handleRestart);
    elements.playAgainBtn.addEventListener("click", handleRestart);
    document.addEventListener("keydown", handlePhysicalKeyboard);
  }

  init();
})();
