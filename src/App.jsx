import { useEffect, useState } from 'react'

// 難度設定：cell 是每格大小（CSS）
const LEVELS = {
  easy: { name: '簡單', size: 15, mines: 30, cell: 'min(32px, calc((100vw - 60px) / 15))' },
  hard: { name: '困難', size: 30, mines: 150, cell: '22px' },
}
const LEVEL_KEY = 'minesweeper-level'

function loadLevel() {
  try {
    const saved = localStorage.getItem(LEVEL_KEY)
    if (saved && LEVELS[saved]) return saved
  } catch {
    // 無法使用 localStorage 時用預設
  }
  return 'hard'
}

function saveLevel(level) {
  try {
    localStorage.setItem(LEVEL_KEY, level)
  } catch {
    // 略過
  }
}

// 音效（public/sounds/）
const SOUNDS = {
  boom: new Audio(`${import.meta.env.BASE_URL}sounds/boom.mp3`),
  win: new Audio(`${import.meta.env.BASE_URL}sounds/win.mp3`),
}

function playSound(name) {
  const audio = SOUNDS[name]
  try {
    audio.currentTime = 0
    const p = audio.play()
    if (p) p.catch(() => {}) // 瀏覽器拒絕播放時安靜略過
  } catch {
    // 不支援音效時略過
  }
}

function neighbors(i, size) {
  const r = Math.floor(i / size)
  const c = i % size
  const list = []
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue
      const nr = r + dr
      const nc = c + dc
      if (nr >= 0 && nr < size && nc >= 0 && nc < size) list.push(nr * size + nc)
    }
  }
  return list
}

// 空白盤面（地雷在第一次點擊時才放）
function emptyBoard(size) {
  return Array.from({ length: size * size }, () => ({
    mine: false,
    adj: 0,
    open: false,
    flag: false,
  }))
}

// 放地雷：避開第一次點擊的格子與其周圍，保證第一下安全且能展開
function plantMines(board, safeIndex, size, mines) {
  const total = size * size
  const banned = new Set([safeIndex, ...neighbors(safeIndex, size)])
  const pool = []
  for (let i = 0; i < total; i++) if (!banned.has(i)) pool.push(i)
  for (let k = 0; k < mines; k++) {
    const j = k + Math.floor(Math.random() * (pool.length - k))
    ;[pool[k], pool[j]] = [pool[j], pool[k]]
    board[pool[k]].mine = true
  }
  for (let i = 0; i < total; i++) {
    board[i].adj = neighbors(i, size).filter((n) => board[n].mine).length
  }
}

// 翻開格子；數字 0 時向外擴散
function reveal(board, start, size) {
  const stack = [start]
  while (stack.length) {
    const i = stack.pop()
    const cell = board[i]
    if (cell.open || cell.flag) continue
    cell.open = true
    if (cell.adj === 0 && !cell.mine) {
      for (const n of neighbors(i, size)) if (!board[n].open) stack.push(n)
    }
  }
}

function formatTime(sec) {
  const m = String(Math.floor(sec / 60)).padStart(2, '0')
  const s = String(sec % 60).padStart(2, '0')
  return `${m}:${s}`
}

export default function App() {
  const [level, setLevel] = useState(loadLevel)
  const { size, mines, cell: cellSize } = LEVELS[level]
  const safeTotal = size * size - mines

  const [board, setBoard] = useState(() => emptyBoard(LEVELS[level].size))
  const [status, setStatus] = useState('ready') // ready | playing | won | lost
  const [seconds, setSeconds] = useState(0)
  const [flagMode, setFlagMode] = useState(false)
  const [boom, setBoom] = useState(-1) // 踩到的那顆地雷

  const opened = board.filter((c) => c.open && !c.mine).length
  const remaining = safeTotal - opened
  const flags = board.filter((c) => c.flag).length

  // 計時：第一次翻開開始，結束時停止
  useEffect(() => {
    if (status !== 'playing') return
    const t = setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => clearInterval(t)
  }, [status])

  function openCell(i) {
    if (status === 'won' || status === 'lost') return
    const cell = board[i]
    if (cell.open || cell.flag) return

    const next = board.map((c) => ({ ...c }))
    if (status === 'ready') {
      plantMines(next, i, size, mines)
      setStatus('playing')
    }

    if (next[i].mine) {
      finish(next, i)
      return
    }

    reveal(next, i, size)
    finish(next, -1)
  }

  // 點已翻開的數字：周圍旗數等於數字時，翻開周圍所有未插旗的格子
  function chord(i) {
    if (status !== 'playing') return
    const cell = board[i]
    if (!cell.open || cell.mine || cell.adj === 0) return
    const around = neighbors(i, size)
    const flagCount = around.filter((n) => board[n].flag).length
    if (flagCount !== cell.adj) return
    const targets = around.filter((n) => !board[n].open && !board[n].flag)
    if (targets.length === 0) return

    const next = board.map((c) => ({ ...c }))
    const hit = targets.find((n) => next[n].mine)
    if (hit !== undefined) {
      // 旗插錯了：翻到地雷就爆炸
      finish(next, hit)
      return
    }
    targets.forEach((n) => reveal(next, n, size))
    finish(next, -1)
  }

  // 套用翻牌結果：hit >= 0 表示踩到地雷，否則檢查是否勝利
  function finish(next, hit) {
    if (hit >= 0) {
      // 爆炸：顯示所有地雷
      next.forEach((c) => {
        if (c.mine) c.open = true
      })
      setBoom(hit)
      setBoard(next)
      setStatus('lost')
      playSound('boom')
      return
    }
    const won = next.filter((c) => c.open && !c.mine).length === safeTotal
    if (won) {
      // 勝利：自動把剩下的地雷插上旗
      next.forEach((c) => {
        if (c.mine) c.flag = true
      })
    }
    setBoard(next)
    if (won) {
      setStatus('won')
      playSound('win')
    }
  }

  function toggleFlag(i) {
    if (status === 'won' || status === 'lost') return
    if (board[i].open) return
    setBoard((prev) => prev.map((c, k) => (k === i ? { ...c, flag: !c.flag } : c)))
  }

  function handleClick(i) {
    if (board[i].open) chord(i) // 點數字（插旗模式下也可以）
    else if (flagMode) toggleFlag(i)
    else openCell(i)
  }

  function handleRightClick(e, i) {
    e.preventDefault()
    toggleFlag(i)
  }

  function restart(nextLevel = level) {
    setBoard(emptyBoard(LEVELS[nextLevel].size))
    setStatus('ready')
    setSeconds(0)
    setBoom(-1)
  }

  function changeLevel(nextLevel) {
    if (nextLevel === level) return
    setLevel(nextLevel)
    saveLevel(nextLevel)
    restart(nextLevel)
  }

  function cellContent(cell, i) {
    if (!cell.open) {
      if (cell.flag) return '🚩'
      return ''
    }
    if (cell.mine) return i === boom ? '💥' : '💣'
    return cell.adj || ''
  }

  const over = status === 'won' || status === 'lost'

  return (
    <main className="app">
      <h1>踩地雷</h1>

      <div className="levels" role="group" aria-label="難度">
        {Object.entries(LEVELS).map(([key, lv]) => (
          <button
            key={key}
            className={`level ${key === level ? 'active' : ''}`}
            onClick={() => changeLevel(key)}
            aria-pressed={key === level}
          >
            {lv.name}
            <small>
              {lv.size}×{lv.size}・{lv.mines} 雷
            </small>
          </button>
        ))}
      </div>

      <div className="stats">
        <span>剩餘未翻開：{remaining}</span>
        <span>地雷：{mines - flags}</span>
        <span>時間：{formatTime(seconds)}</span>
      </div>

      <div className="controls">
        <button
          className={`btn ghost ${flagMode ? 'active' : ''}`}
          onClick={() => setFlagMode((f) => !f)}
          aria-pressed={flagMode}
        >
          🚩 插旗模式：{flagMode ? '開' : '關'}
        </button>
        <button className="btn ghost" onClick={() => restart()}>
          重新開始
        </button>
      </div>
      <p className="hint">
        左鍵翻開，右鍵插旗（觸控裝置請用插旗模式）；點數字可一次翻開周圍未插旗的格子
      </p>

      <div className="board-wrap">
        <div
          className={`board ${level}`}
          style={{ '--cell': cellSize, gridTemplateColumns: `repeat(${size}, var(--cell))` }}
        >
          {board.map((cell, i) => {
            const wrongFlag = status === 'lost' && cell.flag && !cell.mine
            return (
              <button
                key={i}
                className={[
                  'cell',
                  cell.open ? 'open' : '',
                  cell.open && cell.mine ? 'mine' : '',
                  i === boom ? 'boom' : '',
                  wrongFlag ? 'wrong' : '',
                  cell.open && cell.adj ? `n${cell.adj}` : '',
                ].join(' ')}
                onClick={() => handleClick(i)}
                onContextMenu={(e) => handleRightClick(e, i)}
                disabled={over}
                aria-label={`第 ${Math.floor(i / size) + 1} 列第 ${(i % size) + 1} 行`}
              >
                {wrongFlag ? '❌' : cellContent(cell, i)}
              </button>
            )
          })}
        </div>
      </div>

      {over && (
        <div className="overlay">
          <div className="dialog">
            {status === 'won' ? (
              <>
                <h2>🎉 完成！</h2>
                <p>
                  {LEVELS[level].name}模式完成，用時 {formatTime(seconds)}
                </p>
              </>
            ) : (
              <>
                <h2>💥 爆炸了！</h2>
                <p>踩到地雷，還剩 {remaining} 格安全格未翻開</p>
              </>
            )}
            <button className="btn" onClick={() => restart()}>
              重新開始
            </button>
          </div>
        </div>
      )}
    </main>
  )
}
