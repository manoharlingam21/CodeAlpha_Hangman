"""Hangman Game Web Application - Flask Backend.

Manages game state in Flask sessions, validates letter guesses,
provides hints, and tracks score and winning streaks.
"""

import os
import random
from flask import Flask, jsonify, render_template, request, session

app = Flask(__name__)
# Secret key for signing Flask session cookies
app.secret_key = os.environ.get("FLASK_SECRET_KEY", "hangman-dev-secret-key-2026")

# Exactly 5 predefined words as required
WORDS = ["PYTHON", "APPLE", "SCHOOL", "COMPUTER", "CODING"]
MAX_ATTEMPTS = 6


def start_new_game(preserve_stats: bool = True) -> dict:
    """Initialize a fresh Hangman round and store its state in the Flask session.

    Args:
        preserve_stats: When True, keeps existing score and streak across rounds.

    Returns:
        The public game state dictionary for the frontend.
    """
    previous_word = session.get("word")
    candidates = [w for w in WORDS if w != previous_word] or WORDS
    chosen_word = random.choice(candidates)

    if not preserve_stats:
        session["score"] = 0
        session["streak"] = 0
    else:
        session.setdefault("score", 0)
        session.setdefault("streak", 0)

    session["word"] = chosen_word
    session["correct_letters"] = []
    session["incorrect_letters"] = []
    session["hint_used"] = False
    session["status"] = "playing"  # "playing" | "won" | "lost"
    session.modified = True

    return build_game_state("New game started! Pick a letter to begin.")


def ensure_game_initialized() -> None:
    """Ensure the Flask session contains a valid active game state."""
    if "word" not in session or session.get("word") not in WORDS:
        start_new_game(preserve_stats=False)


def build_game_state(message: str = "") -> dict:
    """Build a JSON-safe representation of the current game state.

    Hides the secret word while the round is in progress and reveals it
    only after the player wins or loses.
    """
    word = session["word"]
    correct = session.get("correct_letters", [])
    incorrect = session.get("incorrect_letters", [])
    status = session.get("status", "playing")
    attempts_left = max(0, MAX_ATTEMPTS - len(incorrect))

    masked_word = [ch if ch in correct else "_" for ch in word]
    revealed_count = sum(1 for ch in masked_word if ch != "_")
    total_letters = len(word)
    progress_percent = round((revealed_count / total_letters) * 100) if total_letters else 0

    state = {
        "masked_word": masked_word,
        "word_length": total_letters,
        "correct_letters": correct,
        "incorrect_letters": incorrect,
        "attempts_left": attempts_left,
        "max_attempts": MAX_ATTEMPTS,
        "status": status,
        "score": session.get("score", 0),
        "streak": session.get("streak", 0),
        "hint_available": (not session.get("hint_used", False)) and status == "playing",
        "revealed_count": revealed_count,
        "progress_percent": progress_percent,
        "message": message,
    }

    if status in ("won", "lost"):
        state["answer"] = word

    return state


def update_end_of_round_status() -> str:
    """Check whether the current round has been won or lost and update stats.

    Returns:
        A status message describing the outcome, or an empty string if still playing.
    """
    word = session["word"]
    correct = set(session.get("correct_letters", []))
    incorrect = session.get("incorrect_letters", [])

    if all(ch in correct for ch in word):
        session["status"] = "won"
        attempts_left = MAX_ATTEMPTS - len(incorrect)
        session["streak"] = session.get("streak", 0) + 1
        # Award win bonus + remaining-attempt bonus
        session["score"] = session.get("score", 0) + 50 + (attempts_left * 10)
        session.modified = True
        return f"Congratulations! You guessed the word {word}!"

    if len(incorrect) >= MAX_ATTEMPTS:
        session["status"] = "lost"
        session["streak"] = 0
        session.modified = True
        return f"Game Over! The correct word was {word}."

    return ""


@app.route("/")
def index():
    """Render the main Hangman Game page and initialize session state if needed."""
    ensure_game_initialized()
    return render_template("index.html", initial_state=build_game_state())


@app.route("/api/state", methods=["GET"])
def get_state():
    """Return the current game state from the Flask session."""
    ensure_game_initialized()
    return jsonify(build_game_state())


@app.route("/api/guess", methods=["POST"])
def guess_letter():
    """Validate and process a single letter guess from the player."""
    ensure_game_initialized()

    if session.get("status") != "playing":
        return jsonify(build_game_state("This round has ended. Click Restart Game to play again.")), 400

    data = request.get_json(silent=True) or {}
    raw_letter = data.get("letter", "")

    if not isinstance(raw_letter, str):
        return jsonify({"error": "Invalid input. Please enter a single letter A-Z."}), 400

    letter = raw_letter.strip().upper()
    if len(letter) != 1 or not ("A" <= letter <= "Z"):
        return jsonify({"error": "Invalid input. Please enter a single letter A-Z."}), 400

    correct = session.get("correct_letters", [])
    incorrect = session.get("incorrect_letters", [])

    if letter in correct or letter in incorrect:
        return jsonify({"error": f"You already guessed '{letter}'. Try another letter!"}), 400

    word = session["word"]
    if letter in word:
        correct.append(letter)
        session["correct_letters"] = correct
        session["score"] = session.get("score", 0) + 10
        session.modified = True
        end_msg = update_end_of_round_status()
        msg = end_msg or f"Nice! '{letter}' is in the word."
    else:
        incorrect.append(letter)
        session["incorrect_letters"] = incorrect
        session.modified = True
        end_msg = update_end_of_round_status()
        msg = end_msg or f"Oops! '{letter}' is not in the word."

    return jsonify(build_game_state(msg))


@app.route("/api/hint", methods=["POST"])
def use_hint():
    """Reveal one unguessed letter from the hidden word if a hint is available."""
    ensure_game_initialized()

    if session.get("status") != "playing":
        return jsonify({"error": "Hints are only available while playing."}), 400

    if session.get("hint_used", False):
        return jsonify({"error": "Hint already used for this round."}), 400

    word = session["word"]
    correct = session.get("correct_letters", [])
    remaining_letters = sorted({ch for ch in word if ch not in correct})

    if not remaining_letters:
        return jsonify({"error": "No letters left to reveal."}), 400

    hint_letter = random.choice(remaining_letters)
    correct.append(hint_letter)
    session["correct_letters"] = correct
    session["hint_used"] = True
    session.modified = True

    end_msg = update_end_of_round_status()
    msg = end_msg or f"Hint used! Revealed letter '{hint_letter}'."
    return jsonify(build_game_state(msg))


@app.route("/api/restart", methods=["POST"])
def restart_game():
    """Start a new round with a newly selected random word."""
    ensure_game_initialized()
    state = start_new_game(preserve_stats=True)
    return jsonify(state)


if __name__ == "__main__":
    app.run(debug=True)
