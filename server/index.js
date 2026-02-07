import express from 'express'
import cors from 'cors'
import { randomUUID } from 'crypto'
import { initDatabase, getAllTrades, getTradeById, createTrade, updateTrade, deleteTrade } from './db.js'

// Price API configuration
const PRICE_API_BASE = 'https://api.freecryptoapi.com/v1'
const PRICE_API_KEY = '660bbdl2xkp89f3uet08'

const app = express()
// 允许所有来源的跨域请求（支持移动端访问）
app.use(cors({
  origin: true,
  credentials: true
}))
app.use(express.json())

// Initialize database before starting server
let dbReady = false

app.get('/api/health', (_, res) => {
  res.json({ status: dbReady ? 'ok' : 'initializing' })
})

app.get('/api/trades', (_, res) => {
  try {
    const trades = getAllTrades()
    res.json(trades)
  } catch (error) {
    console.error('Error getting trades:', error)
    res.status(500).json({ error: 'database_error' })
  }
})

app.get('/api/trades/:id', (req, res) => {
  try {
    const trade = getTradeById(req.params.id)
    if (!trade) return res.status(404).json({ error: 'not_found' })
    res.json(trade)
  } catch (error) {
    console.error('Error getting trade:', error)
    res.status(500).json({ error: 'database_error' })
  }
})

app.post('/api/trades', async (req, res) => {
  try {
    const body = req.body || {}
    const id = body.id || randomUUID()
    const now = Date.now()
    const trade = { ...body, id, openTimestamp: body.openTimestamp ?? now }
    const saved = await createTrade(trade)
    res.status(201).json(saved)
  } catch (error) {
    console.error('Error creating trade:', error)
    res.status(500).json({ error: 'database_error' })
  }
})

app.put('/api/trades/:id', async (req, res) => {
  try {
    const existing = getTradeById(req.params.id)
    if (!existing) return res.status(404).json({ error: 'not_found' })
    const updated = await updateTrade(req.params.id, { ...existing, ...req.body, id: req.params.id })
    res.json(updated)
  } catch (error) {
    console.error('Error updating trade:', error)
    res.status(500).json({ error: 'database_error' })
  }
})

app.delete('/api/trades/:id', async (req, res) => {
  try {
    const existing = getTradeById(req.params.id)
    if (!existing) return res.status(404).json({ error: 'not_found' })
    await deleteTrade(req.params.id)
    res.json({ ok: true })
  } catch (error) {
    console.error('Error deleting trade:', error)
    res.status(500).json({ error: 'database_error' })
  }
})

// 服务端价格缓存 - 60秒有效期，防止客户端频繁刷新浪费 API
const priceCache = new Map()
const CACHE_TTL = 60 * 1000 // 60秒

function getCachedPrices(symbols) {
  const now = Date.now()
  const cached = {}
  const needFetch = []
  
  symbols.forEach(symbol => {
    const entry = priceCache.get(symbol)
    if (entry && now - entry.timestamp < CACHE_TTL) {
      cached[symbol] = { ...entry.data, fromCache: true }
    } else {
      needFetch.push(symbol)
    }
  })
  
  return { cached, needFetch }
}

function setCachedPrices(results) {
  const now = Date.now()
  Object.entries(results).forEach(([symbol, data]) => {
    if (!data.error) {
      priceCache.set(symbol, { data, timestamp: now })
    }
  })
}

// Price API endpoint - fetch real-time prices with server-side caching
// API 支持用 + 分隔多个符号一次请求，如 BTC+ETH+SOL
app.get('/api/prices', async (req, res) => {
  try {
    const symbolsParam = req.query.symbols
    if (!symbolsParam) {
      return res.status(400).json({ error: 'symbols parameter required' })
    }

    // 支持 + 或 , 分隔符号
    const symbols = symbolsParam.split(/[+,]/).map(s => s.trim().toUpperCase()).filter(s => s)
    
    // 检查缓存
    const { cached, needFetch } = getCachedPrices(symbols)
    
    // 如果所有符号都有缓存，直接返回
    if (needFetch.length === 0) {
      console.log(`[Cache HIT] All ${symbols.length} symbols from cache`)
      return res.json(cached)
    }
    
    console.log(`[Cache] ${Object.keys(cached).length} from cache, ${needFetch.length} need fetch: ${needFetch.join(', ')}`)
    
    const results = { ...cached }

    // 只请求需要获取的符号
    const symbolsQuery = needFetch.join('+')
    
    try {
      const response = await fetch(`${PRICE_API_BASE}/getData?symbol=${symbolsQuery}`, {
        headers: {
          'Authorization': `Bearer ${PRICE_API_KEY}`
        }
      })

      if (!response.ok) {
        throw new Error(`API error: ${response.status}`)
      }

      const data = await response.json()
      
      // API 返回格式: { status: "success", symbols: [...] }
      const items = data.symbols || []
      const freshResults = {}
      
      items.forEach(item => {
        const symbol = item.symbol?.toUpperCase()
        if (symbol) {
          const price = parseFloat(item.last) || 0
          const changePercent = parseFloat(item.daily_change_percentage) || 0
          freshResults[symbol] = {
            symbol: symbol,
            price: price,
            change24h: 0,
            changePercent24h: changePercent,
            lastUpdated: Date.now(),
            fromCache: false
          }
          results[symbol] = freshResults[symbol]
        }
      })

      // 缓存新获取的价格
      setCachedPrices(freshResults)

      // 标记未返回的符号为错误
      needFetch.forEach(s => {
        if (!results[s]) {
          results[s] = { symbol: s, error: 'Not found' }
        }
      })

    } catch (error) {
      console.error('Failed to fetch prices:', error.message)
      // API 失败时，尝试返回过期缓存
      needFetch.forEach(s => {
        const stale = priceCache.get(s)
        if (stale) {
          results[s] = { ...stale.data, fromCache: true, stale: true }
        } else {
          results[s] = { symbol: s, error: error.message }
        }
      })
    }

    res.json(results)
  } catch (error) {
    console.error('Error fetching prices:', error)
    res.status(500).json({ error: 'price_fetch_error' })
  }
})

// 缓存状态 API（调试用）
app.get('/api/prices/cache', (req, res) => {
  const stats = {
    size: priceCache.size,
    ttl: CACHE_TTL,
    symbols: []
  }
  
  const now = Date.now()
  priceCache.forEach((value, key) => {
    const age = Math.floor((now - value.timestamp) / 1000)
    stats.symbols.push({
      symbol: key,
      price: value.data.price,
      age: `${age}s`,
      valid: age < CACHE_TTL / 1000
    })
  })
  
  res.json(stats)
})

const port = process.env.PORT ? Number(process.env.PORT) : 4000

// Start server after database is ready
initDatabase().then(() => {
  dbReady = true
  // 监听所有网络接口 (0.0.0.0)，允许移动端通过局域网 IP 访问
  app.listen(port, '0.0.0.0', () => {
    console.log(`Server running on port ${port} with SQLite database`)
    console.log(`Local: http://localhost:${port}`)
    console.log(`Network: http://0.0.0.0:${port} (use your computer's IP for mobile access)`)
  })
}).catch(err => {
  console.error('Failed to initialize database:', err)
  process.exit(1)
})
