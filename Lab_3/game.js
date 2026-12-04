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
  let isAnimating = false;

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
    isAnimating = false;
    boardEl.querySelectorAll('[data-floating-tile="true"]').forEach(tile => tile.remove());
    board = emptyBoard(); score = 0; history = []; gameOver = false; recordSaved = false;
    addRandomTiles(1 + randomInt(3));
    $("gameOverlay").classList.add("hidden");
    $("recordForm").classList.remove("hidden");
    $("savedMessage").classList.add("hidden");
    render(); saveState();
  }

  function render() {
    boardEl.innerHTML = "";
    board.forEach((row) => row.forEach((value) => {
      const cell = document.createElement("div");
      cell.className = "cell";
      cell.setAttribute("role", "gridcell");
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

  // Animate visual copies over the board. The logical board is updated immediately,
  // while these copies travel from the old cells to the new cells. For merges,
  // both source tiles fly into the same destination and the merged tile appears last.
  function animateMove(transitions, oldRects) {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const duration = reduced ? 180 : 420;
    const boardRect = boardEl.getBoundingClientRect();
    // Keep a stable reference to the 16 grid cells: floating animation layers
    // are appended to #board while this loop runs and must not shift cell indexes.
    const cells = Array.from(boardEl.children).slice(0, SIZE * SIZE);
    const jobs = [];

    transitions.forEach(item => {
      const targetCell = cells[item.to[0] * SIZE + item.to[1]];
      const targetTile = targetCell?.querySelector(".tile");
      if (!targetTile) return;

      const targetRect = targetCell.getBoundingClientRect();
      const sources = item.sources
        .map(([r, c]) => ({ rect: oldRects.get(`${r}-${c}`) }))
        .filter(source => source.rect);
      const isMerge = item.sources.length === 2;
      const hasTravel = sources.some(source =>
        Math.abs(source.rect.left - targetRect.left) > 1 ||
        Math.abs(source.rect.top - targetRect.top) > 1
      );
      if (!hasTravel && !isMerge) return;

      targetTile.style.opacity = "0";
      const animations = [];
      sources.forEach((source, index) => {
        const floating = document.createElement("div");
        const sourceValue = isMerge ? item.value / 2 : item.value;
        floating.dataset.floatingTile = "true";
        floating.className = "tile " + (sourceValue <= 2048 ? `tile-${sourceValue}` : "tile-super");
        floating.textContent = sourceValue;
        const startX = source.rect.left - boardRect.left;
        const startY = source.rect.top - boardRect.top;
        const endX = targetRect.left - boardRect.left;
        const endY = targetRect.top - boardRect.top;
        Object.assign(floating.style, {
          position: "absolute",
          left: `${startX}px`,
          top: `${startY}px`,
          width: `${source.rect.width}px`,
          height: `${source.rect.height}px`,
          margin: "0",
          zIndex: "20",
          pointerEvents: "none",
          opacity: "1"
        });
        boardEl.appendChild(floating);

        // The two merging tiles converge on the same cell; the slight stagger
        // makes both partners perceptible instead of looking like an instant swap.
        const delay = isMerge && index === 1 && !reduced ? 35 : 0;
        const animation = floating.animate([
          { left: `${startX}px`, top: `${startY}px`, transform: "scale(1)", opacity: 1 },
          { left: `${endX}px`, top: `${endY}px`, transform: `scale(${isMerge ? 0.72 : 1})`, opacity: isMerge ? 0.35 : 1 }
        ], {
          duration,
          delay,
          easing: "cubic-bezier(.18,.72,.25,1)",
          fill: "forwards"
        });
        animations.push(animation);
        jobs.push(animation.finished.catch(() => {}));
        animation.onfinish = () => floating.remove();
      });

      Promise.all(animations.map(animation => animation.finished.catch(() => {}))).then(() => {
        targetTile.style.opacity = "1";
        if (isMerge && !reduced) {
          targetTile.animate(
            [
              { transform: "scale(.72)", filter: "brightness(1.12)" },
              { transform: "scale(1.16)", filter: "brightness(1.08)" },
              { transform: "scale(1)", filter: "brightness(1)" }
            ],
            { duration: 210, easing: "cubic-bezier(.2,.8,.2,1)" }
          );
        }
      });
    });

    Promise.all(jobs).then(() => {
      // Let the merged tile's pop finish before accepting the next keyboard move.
      window.setTimeout(() => { isAnimating = false; }, reduced ? 100 : 250);
    });
    if (!jobs.length) isAnimating = false;
  }

  function coordinate(lineIndex, position, direction) {
    if (direction === "left") return [lineIndex, position];
    if (direction === "right") return [lineIndex, SIZE - 1 - position];
    if (direction === "up") return [position, lineIndex];
    return [SIZE - 1 - position, lineIndex];
  }

  function collapseLine(line, lineIndex, direction) {
    const compact = [];
    line.forEach((value, index) => {
      if (value) compact.push({ value, source: coordinate(lineIndex, index, direction) });
    });
    const result = [];
    const animations = [];
    let gained = 0;
    for (let i = 0; i < compact.length; i++) {
      const first = compact[i];
      if (first.value === compact[i + 1]?.value) {
        const second = compact[i + 1];
        const merged = first.value * 2;
        const target = coordinate(lineIndex, result.length, direction);
        result.push(merged);
        animations.push({ value: merged, sources: [first.source, second.source], to: target });
        gained += merged;
        i++;
      } else {
        const target = coordinate(lineIndex, result.length, direction);
        result.push(first.value);
        animations.push({ value: first.value, sources: [first.source], to: target });
      }
    }
    while (result.length < SIZE) result.push(0);
    return { line: result, gained, animations };
  }

  function move(direction) {
    if (gameOver || isAnimating) return;
    const before = clone(board);
    const oldRects = new Map();
    Array.from(boardEl.children).forEach((cell, index) => {
      const tile = cell.querySelector(".tile");
      if (tile) oldRects.set(`${Math.floor(index / SIZE)}-${index % SIZE}`, tile.getBoundingClientRect());
    });
    const oldScore = score;
    let gained = 0;
    const next = emptyBoard();
    const animations = [];

    for (let i = 0; i < SIZE; i++) {
      const line = Array.from({ length: SIZE }, (_, position) => {
        const [r, c] = coordinate(i, position, direction);
        return board[r][c];
      });
      const collapsed = collapseLine(line, i, direction);
      gained += collapsed.gained;
      animations.push(...collapsed.animations);
      collapsed.line.forEach((value, position) => {
        const [r, c] = coordinate(i, position, direction);
        next[r][c] = value;
      });
    }

    if (JSON.stringify(before) === JSON.stringify(next)) return;
    isAnimating = true;
    history.push({ board: before, score: oldScore });
    if (history.length > 100) history.shift();
    board = next; score += gained; best = Math.max(best, score);
    // New tiles are added after the movement animation has been prepared.
    const previousBoard = clone(board);
    addRandomTiles(1 + randomInt(2));
    const spawned = [];
    board.forEach((row, r) => row.forEach((value, c) => {
      if (value && previousBoard[r][c] === 0) spawned.push([r, c]);
    }));
    gameOver = !canMove();
    render();
    animateMove(animations, oldRects);
    spawned.forEach(([r, c]) => {
      const tile = boardEl.children[r * SIZE + c]?.querySelector(".tile");
      if (tile) tile.animate(
        [{ opacity: 0, transform: "scale(.45)" }, { opacity: 1, transform: "scale(1)" }],
        { duration: 190, easing: "cubic-bezier(.2,.8,.2,1)" }
      );
    });
    if (gameOver) window.setTimeout(showGameOver, 360);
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
    if (!history.length || gameOver || isAnimating) return;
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