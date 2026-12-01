(() => {
  "use strict";
  const SIZE = 4;
  const GAME_KEY = "2048-lab-state-v1";
  const LEADERS_KEY = "2048-lab-leaders-v1";
  const $ = (id) => document.getElementById(id);
  const boardEl = $("board");
  let board = [];
  let score = 0;
  let best = 0;
  let history = [];
  let gameOver = false;
  let recordSaved = false;

  const emptyBoard = () => Array.from({ length: SIZE }, () => Array(SIZE).fill(0));
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const randomInt = (max) => Math.floor(Math.random() * max);

  function readJSON(key, fallback) {
    try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; }
    catch { return fallback; }
  }
  function saveState() {
    try {
      localStorage.setItem(GAME_KEY, JSON.stringify({ board, score, best, history, gameOver, recordSaved }));
    } catch (error) { console.warn("Не удалось сохранить игру:", error); }
  }
  function getLeaders() {
    const data = readJSON(LEADERS_KEY, []);
    return Array.isArray(data) ? data : [];
  }
  function saveLeaders(items) {
    try { localStorage.setItem(LEADERS_KEY, JSON.stringify(items)); }
    catch (error) { alert("Не удалось сохранить результат в localStorage."); }
  }

  function addRandomTiles(count) {
    for (let n = 0; n < count; n++) {
      const empty = [];
      board.forEach((row, r) => row.forEach((value, c) => { if (!value) empty.push([r, c]); }));
      if (!empty.length) return;
      const [r, c] = empty[randomInt(empty.length)];
      board[r][c] = Math.random() < 0.9 ? 2 : 4;
    }
  }

  function newGame() {
    board = emptyBoard(); score = 0; history = []; gameOver = false; recordSaved = false;
    addRandomTiles(1 + randomInt(3));
    $("gameOverlay").classList.add("hidden");
    $("recordForm").classList.remove("hidden");
    $("savedMessage").classList.add("hidden");
    render(); saveState();
  }

  function render() {
    boardEl.innerHTML = "";
    board.forEach((row, r) => row.forEach((value, c) => {
      const cell = document.createElement("div");
      cell.className = "cell"; cell.setAttribute("role", "gridcell");
      cell.setAttribute("aria-label", value ? String(value) : "Пустая клетка");
      if (value) {
        const tile = document.createElement("div");
        tile.className = "tile " + (value <= 2048 ? `tile-${value}` : "tile-super");
        tile.textContent = value;
        cell.appendChild(tile);
      }
      boardEl.appendChild(cell);
    }));
    $("score").textContent = score.toLocaleString("ru-RU");
    $("bestScore").textContent = best.toLocaleString("ru-RU");
    $("undoButton").disabled = history.length === 0 || gameOver;
    $("undoButton").style.opacity = $("undoButton").disabled ? ".45" : "1";
    $("mobileControls").classList.toggle("hidden", gameOver);
  }

  function collapseLine(line) {
    const compact = line.filter(Boolean);
    const result = [];
    let gained = 0;
    for (let i = 0; i < compact.length; i++) {
      if (compact[i] === compact[i + 1]) {
        const merged = compact[i] * 2;
        result.push(merged); gained += merged; i++;
      } else result.push(compact[i]);
    }
    while (result.length < SIZE) result.push(0);
    return { line: result, gained };
  }

  function move(direction) {
    if (gameOver) return;
    const before = clone(board);
    const oldScore = score;
    let gained = 0;
    const next = emptyBoard();

    for (let i = 0; i < SIZE; i++) {
      let line;
      if (direction === "left" || direction === "right") {
        line = [...board[i]];
        if (direction === "right") line.reverse();
      } else {
        line = board.map(row => row[i]);
        if (direction === "down") line.reverse();
      }
      const collapsed = collapseLine(line);
      gained += collapsed.gained;
      let output = collapsed.line;
      if ((direction === "right" || direction === "down")) output = [...output].reverse();
      for (let j = 0; j < SIZE; j++) {
        if (direction === "left" || direction === "right") next[i][j] = output[j];
        else next[j][i] = output[j];
      }
    }

    if (JSON.stringify(before) === JSON.stringify(next)) return;
    history.push({ board: before, score: oldScore });
    if (history.length > 100) history.shift();
    board = next; score += gained; best = Math.max(best, score);
    addRandomTiles(1 + randomInt(2));
    gameOver = !canMove();
    render();
    if (gameOver) showGameOver();
    saveState();
  }

  function canMove() {
    for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
      if (board[r][c] === 0) return true;
      if (c < SIZE - 1 && board[r][c] === board[r][c + 1]) return true;
      if (r < SIZE - 1 && board[r][c] === board[r + 1][c]) return true;
    }
    return false;
  }

  function undo() {
    if (!history.length || gameOver) return;
    const previous = history.pop();
    board = previous.board; score = previous.score; gameOver = false;
    render(); saveState();
  }

  function showGameOver() {
    $("finalScore").textContent = `Твой результат: ${score.toLocaleString("ru-RU")} очков`;
    $("gameOverlay").classList.remove("hidden");
    $("mobileControls").classList.add("hidden");
    $("undoButton").disabled = true;
  }

  function showLeaders() {
    const rows = $("leaderRows"); rows.innerHTML = "";
    const leaders = getLeaders().sort((a, b) => b.score - a.score).slice(0, 10);
    $("emptyLeaders").classList.toggle("hidden", leaders.length > 0);
    leaders.forEach((item, index) => {
      const tr = document.createElement("tr");
      [String(index + 1), item.name, Number(item.score).toLocaleString("ru-RU"), item.date].forEach(value => {
        const td = document.createElement("td"); td.textContent = value; tr.appendChild(td);
      });
      rows.appendChild(tr);
    });
    $("leadersModal").classList.remove("hidden");
    $("mobileControls").classList.add("hidden");
  }
  function closeLeaders() {
    $("leadersModal").classList.add("hidden");
    $("mobileControls").classList.toggle("hidden", gameOver);
  }

  $("recordForm").addEventListener("submit", (event) => {
    event.preventDefault();
    if (recordSaved) return;
    const name = $("playerName").value.trim().slice(0, 20);
    if (!name) { $("playerName").focus(); return; }
    const leaders = getLeaders();
    leaders.push({ name, score, date: new Date().toLocaleDateString("ru-RU") });
    leaders.sort((a, b) => b.score - a.score);
    saveLeaders(leaders.slice(0, 10));
    recordSaved = true;
    $("recordForm").classList.add("hidden");
    $("savedMessage").classList.remove("hidden");
    saveState();
  });

  $("newGameButton").addEventListener("click", newGame);
  $("restartFromOverlay").addEventListener("click", newGame);
  $("undoButton").addEventListener("click", undo);
  $("leadersButton").addEventListener("click", showLeaders);
  $("closeLeaders").addEventListener("click", closeLeaders);
  $("closeLeadersBottom").addEventListener("click", closeLeaders);
  $("leadersModal").addEventListener("click", (event) => { if (event.target === $("leadersModal")) closeLeaders(); });
  document.querySelectorAll("[data-direction]").forEach(button => button.addEventListener("click", () => move(button.dataset.direction)));

  document.addEventListener("keydown", (event) => {
    if (!$("leadersModal").classList.contains("hidden")) {
      if (event.key === "Escape") closeLeaders();
      return;
    }
    const directions = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };
    if (directions[event.key]) { event.preventDefault(); move(directions[event.key]); }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") { event.preventDefault(); undo(); }
  });

  let touchStart = null;
  boardEl.addEventListener("touchstart", event => {
    if (event.touches.length === 1) touchStart = [event.touches[0].clientX, event.touches[0].clientY];
  }, { passive: true });
  boardEl.addEventListener("touchend", event => {
    if (!touchStart || !event.changedTouches.length) return;
    const dx = event.changedTouches[0].clientX - touchStart[0];
    const dy = event.changedTouches[0].clientY - touchStart[1];
    touchStart = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 25) return;
    move(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : (dy > 0 ? "down" : "up"));
  }, { passive: true });

  function restore() {
    const saved = readJSON(GAME_KEY, null);
    if (saved && Array.isArray(saved.board) && saved.board.length === SIZE) {
      board = saved.board; score = Number(saved.score) || 0; best = Number(saved.best) || 0;
      history = Array.isArray(saved.history) ? saved.history : [];
      gameOver = Boolean(saved.gameOver); recordSaved = Boolean(saved.recordSaved);
      if (gameOver) {
        if (recordSaved) { $("recordForm").classList.add("hidden"); $("savedMessage").classList.remove("hidden"); }
        showGameOver();
      }
      render();
    } else newGame();
  }

  restore();
})();