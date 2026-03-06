/**
 * pi-sudoku — classic 9x9 Sudoku puzzle. /sudoku [easy|medium|hard]
 * Carmack: no fluff, tight loop, pure logic.
 */
import type { ExtensionAPI } from "@mariozechner/pi-coding-agent";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";

const SAVE_DIR = join(homedir(), ".pi", "sudoku");
const SAVE_FILE = join(SAVE_DIR, "save.json");
const RST = "\x1b[0m", B = "\x1b[1m", D = "\x1b[2m";
const CYAN = "\x1b[36m", GREEN = "\x1b[32m", YELLOW = "\x1b[33m", RED = "\x1b[31m", MAGENTA = "\x1b[35m", WHITE = "\x1b[37m";
const BG_SEL = "\x1b[44m", BG_ERR = "\x1b[41;37m", BG_HL = "\x1b[48;5;236m";

interface SaveData { solved: number; bestTime: Record<string, number> }
function loadSave(): SaveData { try { if (existsSync(SAVE_FILE)) return JSON.parse(readFileSync(SAVE_FILE, "utf-8")); } catch {} return { solved: 0, bestTime: {} }; }
function saveSave(d: SaveData) { try { mkdirSync(SAVE_DIR, { recursive: true }); writeFileSync(SAVE_FILE, JSON.stringify(d)); } catch {} }

// ── Generator (backtracking + removal) ──────────────────────────────────────
function shuffle<T>(a: T[]): T[] { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; }

function isValid(grid: number[], pos: number, num: number): boolean {
  const r = (pos / 9) | 0, c = pos % 9;
  for (let i = 0; i < 9; i++) { if (grid[r * 9 + i] === num || grid[i * 9 + c] === num) return false; }
  const br = (r / 3 | 0) * 3, bc = (c / 3 | 0) * 3;
  for (let dr = 0; dr < 3; dr++) for (let dc = 0; dc < 3; dc++) if (grid[(br + dr) * 9 + bc + dc] === num) return false;
  return true;
}

function solve(grid: number[]): boolean {
  const empty = grid.indexOf(0);
  if (empty === -1) return true;
  for (const n of shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9])) {
    if (isValid(grid, empty, n)) { grid[empty] = n; if (solve(grid)) return true; grid[empty] = 0; }
  }
  return false;
}

function countSolutions(grid: number[], limit = 2): number {
  const empty = grid.indexOf(0);
  if (empty === -1) return 1;
  let count = 0;
  for (let n = 1; n <= 9; n++) {
    if (isValid(grid, empty, n)) { grid[empty] = n; count += countSolutions(grid, limit); grid[empty] = 0; if (count >= limit) return count; }
  }
  return count;
}

function generate(difficulty: string): { puzzle: number[]; solution: number[] } {
  const grid = new Array(81).fill(0);
  solve(grid);
  const solution = [...grid];
  const cells = shuffle(Array.from({ length: 81 }, (_, i) => i));
  const remove = difficulty === "easy" ? 35 : difficulty === "hard" ? 55 : 45;
  let removed = 0;
  for (const pos of cells) {
    if (removed >= remove) break;
    const backup = grid[pos];
    grid[pos] = 0;
    const test = [...grid];
    if (countSolutions(test) === 1) { removed++; } else { grid[pos] = backup; }
  }
  return { puzzle: grid, solution };
}

// ── Themes ──────────────────────────────────────────────────────────────────
const THEMES: Record<string, { name: string; given: string; user: string; sel: string; err: string; border: string; bg: string }> = {
  classic:  { name: "Classic",  given: WHITE,  user: CYAN,    sel: BG_SEL,  err: BG_ERR, border: D, bg: "" },
  neon:     { name: "Neon",     given: MAGENTA, user: GREEN,  sel: "\x1b[45m", err: BG_ERR, border: MAGENTA, bg: "" },
  ocean:    { name: "Ocean",    given: "\x1b[34m", user: CYAN, sel: "\x1b[46;30m", err: BG_ERR, border: "\x1b[34m", bg: "" },
  fire:     { name: "Fire",     given: YELLOW, user: RED,     sel: "\x1b[43;30m", err: BG_ERR, border: RED, bg: "" },
  mono:     { name: "Mono",     given: WHITE,  user: D,       sel: "\x1b[47;30m", err: BG_ERR, border: D, bg: "" },
};
const themeKeys = Object.keys(THEMES);

export default function piSudoku(pi: ExtensionAPI) {
  pi.registerCommand("sudoku", {
    description: "Play Sudoku. /sudoku [easy|medium|hard]",
    execute: async (ctx, args) => {
      if (!ctx.hasUI) { ctx.ui.notify("Sudoku requires interactive mode", "error"); return; }

      const diff = ["easy", "medium", "hard"].includes(args.trim().toLowerCase()) ? args.trim().toLowerCase() : "medium";
      const { puzzle, solution } = generate(diff);
      const board = [...puzzle];
      const given = new Set(puzzle.map((v, i) => v > 0 ? i : -1).filter(i => i >= 0));
      let cx = 0, cy = 0; // cursor
      let themeIdx = 0;
      let notes = new Array(81).fill(null).map(() => new Set<number>());
      let noteMode = false;
      let startTime = Date.now();
      let won = false;
      let errors = 0;
      const save = loadSave();

      await ctx.ui.custom((tui: any, _t: any, _k: any, done: (v: undefined) => void) => {
        let version = 0;
        let timer: ReturnType<typeof setInterval> | null = setInterval(() => { version++; tui.requestRender(); }, 1000);

        function handleInput(data: string) {
          if (data === "q" || data === "Q" || data === "\x03") { if (timer) clearInterval(timer); done(undefined); return; }
          if (won) return;

          const key = data;
          // Arrow keys (ANSI sequences)
          if (key === "\x1b[A" || key === "k" || key === "w") { cy = Math.max(0, cy - 1); }
          else if (key === "\x1b[B" || key === "j" || key === "s") { cy = Math.min(8, cy + 1); }
          else if (key === "\x1b[C" || key === "l" || key === "d") { cx = Math.min(8, cx + 1); }
          else if (key === "\x1b[D" || key === "h" || key === "a") { cx = Math.max(0, cx - 1); }
          else if (key === "n" || key === "N") { noteMode = !noteMode; }
          else if (key === "t" || key === "T") { themeIdx = (themeIdx + 1) % themeKeys.length; }
          else if (key === "\x7f" || key === "\b" || key === "0" || key === " ") {
            const pos = cy * 9 + cx;
            if (!given.has(pos)) { board[pos] = 0; notes[pos].clear(); }
          }
          else if (key >= "1" && key <= "9") {
            const pos = cy * 9 + cx;
            const num = parseInt(key);
            if (!given.has(pos)) {
              if (noteMode) {
                if (notes[pos].has(num)) notes[pos].delete(num); else notes[pos].add(num);
              } else {
                board[pos] = num;
                notes[pos].clear();
                if (num !== solution[pos]) errors++;
                // Check win
                if (board.every((v, i) => v === solution[i])) {
                  won = true;
                  if (timer) clearInterval(timer);
                  const elapsed = ((Date.now() - startTime) / 1000) | 0;
                  save.solved++;
                  if (!save.bestTime[diff] || elapsed < save.bestTime[diff]) save.bestTime[diff] = elapsed;
                  saveSave(save);
                }
              }
            }
          }
          version++; tui.requestRender();
        }

        function render(width: number): string[] {
          const th = THEMES[themeKeys[themeIdx]];
          const lines: string[] = [];
          const elapsed = ((Date.now() - startTime) / 1000) | 0;
          const min = (elapsed / 60) | 0, sec = elapsed % 60;

          lines.push("");
          lines.push(`  ${B}S U D O K U${RST}  ${D}${diff}${RST}  ${D}${min}:${String(sec).padStart(2, "0")}${RST}  ${noteMode ? `${YELLOW}[NOTES]${RST}` : ""}  ${D}${th.name}${RST}`);
          lines.push("");

          // Board
          const hLine = `  ${th.border}╔═══╤═══╤═══╦═══╤═══╤═══╦═══╤═══╤═══╗${RST}`;
          const hMid =  `  ${th.border}╟───┼───┼───╫───┼───┼───╫───┼───┼───╢${RST}`;
          const hThk =  `  ${th.border}╠═══╪═══╪═══╬═══╪═══╪═══╬═══╪═══╪═══╣${RST}`;
          const hBot =  `  ${th.border}╚═══╧═══╧═══╩═══╧═══╧═══╩═══╧═══╧═══╝${RST}`;

          lines.push(hLine);
          for (let r = 0; r < 9; r++) {
            if (r > 0 && r % 3 === 0) lines.push(hThk);
            else if (r > 0) lines.push(hMid);

            let row = `  ${th.border}║${RST}`;
            for (let c = 0; c < 9; c++) {
              if (c > 0 && c % 3 === 0) row += `${th.border}║${RST}`;
              else if (c > 0) row += `${th.border}│${RST}`;

              const pos = r * 9 + c;
              const val = board[pos];
              const isCursor = r === cy && c === cx;
              const isGiven = given.has(pos);
              const isError = val > 0 && val !== solution[pos];
              const isHighlight = val > 0 && board[cy * 9 + cx] > 0 && val === board[cy * 9 + cx] && !isCursor;

              let cell: string;
              if (val > 0) {
                let color = isGiven ? th.given : th.user;
                let bg = isCursor ? th.sel : isError ? th.err : isHighlight ? BG_HL : th.bg;
                cell = `${bg}${color}${B} ${val} ${RST}`;
              } else if (notes[pos].size > 0) {
                // Show first note tiny
                const n = [...notes[pos]].sort().join("");
                const bg = isCursor ? th.sel : th.bg;
                cell = `${bg}${D}${n.slice(0, 3).padStart(2).padEnd(3)}${RST}`;
              } else {
                const bg = isCursor ? th.sel : th.bg;
                cell = `${bg}   ${RST}`;
              }
              row += cell;
            }
            row += `${th.border}║${RST}`;
            lines.push(row);
          }
          lines.push(hBot);

          lines.push("");
          if (won) {
            lines.push(`  ${GREEN}${B}🎉 SOLVED! ${min}:${String(sec).padStart(2, "0")} | Errors: ${errors}${RST}`);
            lines.push(`  ${D}Solved: ${save.solved} | Best ${diff}: ${save.bestTime[diff] ? `${(save.bestTime[diff] / 60 | 0)}:${String(save.bestTime[diff] % 60).padStart(2, "0")}` : "—"}${RST}`);
          } else {
            const remaining = board.filter((v, i) => v === 0 || v !== solution[i]).length;
            lines.push(`  ${D}Remaining: ${remaining} | Errors: ${errors}${RST}`);
          }
          lines.push(`  ${D}←↑↓→/WASD move | 1-9 place | 0/⌫ clear | N notes | T theme | Q quit${RST}`);
          lines.push("");

          return lines;
        }

        return { handleInput, render, invalidate() {}, dispose() { if (timer) clearInterval(timer); }, get version() { return version; } };
      });
    },
  });
}
