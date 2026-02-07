import initSqlJs from 'sql.js'
import { readFile, writeFile, mkdir } from 'fs/promises'
import { existsSync } from 'fs'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)
const DATA_DIR = join(__dirname, 'data')
const DB_FILE = join(DATA_DIR, 'bitjournal.db')

let db = null

export async function initDatabase() {
  const SQL = await initSqlJs()
  await mkdir(DATA_DIR, { recursive: true })
  
  if (existsSync(DB_FILE)) {
    const buffer = await readFile(DB_FILE)
    db = new SQL.Database(buffer)
  } else {
    db = new SQL.Database()
  }
  
  // Create tables
  db.run(`
    CREATE TABLE IF NOT EXISTS trades (
      id TEXT PRIMARY KEY,
      status TEXT NOT NULL CHECK(status IN ('OPEN', 'CLOSED')),
      pair TEXT NOT NULL,
      side TEXT NOT NULL CHECK(side IN ('LONG', 'SHORT')),
      leverage INTEGER NOT NULL,
      margin REAL NOT NULL,
      entry_price REAL NOT NULL,
      quantity REAL NOT NULL,
      contract_size REAL NOT NULL,
      open_timestamp INTEGER NOT NULL,
      close_timestamp INTEGER,
      total_fees REAL NOT NULL DEFAULT 0,
      realized_pnl REAL NOT NULL DEFAULT 0,
      notes TEXT DEFAULT ''
    )
  `)
  
  db.run(`
    CREATE TABLE IF NOT EXISTS trade_actions (
      id TEXT PRIMARY KEY,
      trade_id TEXT NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('OPEN', 'ADD', 'REDUCE', 'CLOSE')),
      price REAL NOT NULL,
      quantity REAL NOT NULL,
      timestamp INTEGER NOT NULL,
      fee REAL NOT NULL DEFAULT 0,
      fee_type TEXT,
      pnl REAL,
      notes TEXT,
      related_action_id TEXT,
      remaining_quantity REAL,
      FOREIGN KEY (trade_id) REFERENCES trades(id) ON DELETE CASCADE
    )
  `)

  try {
    db.run(`ALTER TABLE trade_actions ADD COLUMN fee_type TEXT`)
  } catch {}
  
  db.run(`CREATE INDEX IF NOT EXISTS idx_trade_actions_trade_id ON trade_actions(trade_id)`)
  
  await saveDatabase()
  return db
}

export async function saveDatabase() {
  if (db) {
    const data = db.export()
    const buffer = Buffer.from(data)
    await writeFile(DB_FILE, buffer)
  }
}

function rowToTrade(row) {
  return {
    id: row.id,
    status: row.status,
    pair: row.pair,
    side: row.side,
    leverage: row.leverage,
    margin: row.margin,
    entryPrice: row.entry_price,
    quantity: row.quantity,
    contractSize: row.contract_size,
    openTimestamp: row.open_timestamp,
    closeTimestamp: row.close_timestamp,
    totalFees: row.total_fees,
    realizedPnL: row.realized_pnl,
    notes: row.notes || '',
    history: []
  }
}

function rowToAction(row) {
  return {
    id: row.id,
    type: row.type,
    price: row.price,
    quantity: row.quantity,
    timestamp: row.timestamp,
    fee: row.fee,
    feeType: row.fee_type,
    pnl: row.pnl,
    notes: row.notes,
    relatedActionId: row.related_action_id,
    remainingQuantity: row.remaining_quantity
  }
}

export function getAllTrades() {
  const trades = db.exec(`SELECT * FROM trades ORDER BY open_timestamp DESC`)
  if (!trades.length) return []
  
  const result = []
  const columns = trades[0].columns
  
  for (const row of trades[0].values) {
    const tradeObj = {}
    columns.forEach((col, i) => tradeObj[col] = row[i])
    const trade = rowToTrade(tradeObj)
    
    const actions = db.exec(`SELECT * FROM trade_actions WHERE trade_id = ? ORDER BY timestamp`, [trade.id])
    if (actions.length) {
      const actionCols = actions[0].columns
      trade.history = actions[0].values.map(actionRow => {
        const actionObj = {}
        actionCols.forEach((col, i) => actionObj[col] = actionRow[i])
        return rowToAction(actionObj)
      })
    }
    result.push(trade)
  }
  return result
}

export function getTradeById(id) {
  const trades = db.exec(`SELECT * FROM trades WHERE id = ?`, [id])
  if (!trades.length || !trades[0].values.length) return null
  
  const columns = trades[0].columns
  const tradeObj = {}
  columns.forEach((col, i) => tradeObj[col] = trades[0].values[0][i])
  const trade = rowToTrade(tradeObj)
  
  const actions = db.exec(`SELECT * FROM trade_actions WHERE trade_id = ? ORDER BY timestamp`, [id])
  if (actions.length && actions[0].values.length) {
    const actionCols = actions[0].columns
    trade.history = actions[0].values.map(actionRow => {
      const actionObj = {}
      actionCols.forEach((col, i) => actionObj[col] = actionRow[i])
      return rowToAction(actionObj)
    })
  }
  return trade
}

export async function createTrade(trade) {
  db.run(`
    INSERT INTO trades (id, status, pair, side, leverage, margin, entry_price, quantity, contract_size, open_timestamp, close_timestamp, total_fees, realized_pnl, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `, [
    trade.id, trade.status, trade.pair, trade.side, trade.leverage,
    trade.margin, trade.entryPrice, trade.quantity, trade.contractSize,
    trade.openTimestamp, trade.closeTimestamp || null,
    trade.totalFees || 0, trade.realizedPnL || 0, trade.notes || ''
  ])
  
  if (trade.history && trade.history.length) {
    for (const action of trade.history) {
      db.run(`
        INSERT INTO trade_actions (id, trade_id, type, price, quantity, timestamp, fee, fee_type, pnl, notes, related_action_id, remaining_quantity)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [
        action.id, trade.id, action.type, action.price, action.quantity,
        action.timestamp, action.fee || 0, action.feeType || null, action.pnl || null, action.notes || null,
        action.relatedActionId || null, action.remainingQuantity ?? null
      ])
    }
  }
  
  await saveDatabase()
  return getTradeById(trade.id)
}

export async function updateTrade(id, trade) {
  db.run(`
    UPDATE trades SET
      status = ?, pair = ?, side = ?, leverage = ?, margin = ?,
      entry_price = ?, quantity = ?, contract_size = ?,
      open_timestamp = ?, close_timestamp = ?,
      total_fees = ?, realized_pnl = ?, notes = ?
    WHERE id = ?
  `, [
    trade.status, trade.pair, trade.side, trade.leverage, trade.margin,
    trade.entryPrice, trade.quantity, trade.contractSize,
    trade.openTimestamp, trade.closeTimestamp || null,
    trade.totalFees || 0, trade.realizedPnL || 0, trade.notes || '',
    id
  ])
  
  // Delete existing actions and re-insert
  db.run(`DELETE FROM trade_actions WHERE trade_id = ?`, [id])
  
  if (trade.history && trade.history.length) {
    for (const action of trade.history) {
      db.run(`
        INSERT INTO trade_actions (id, trade_id, type, price, quantity, timestamp, fee, fee_type, pnl, notes, related_action_id, remaining_quantity)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [
        action.id, id, action.type, action.price, action.quantity,
        action.timestamp, action.fee || 0, action.feeType || null, action.pnl || null, action.notes || null,
        action.relatedActionId || null, action.remainingQuantity ?? null
      ])
    }
  }
  
  await saveDatabase()
  return getTradeById(id)
}

export async function deleteTrade(id) {
  db.run(`DELETE FROM trade_actions WHERE trade_id = ?`, [id])
  db.run(`DELETE FROM trades WHERE id = ?`, [id])
  await saveDatabase()
}
