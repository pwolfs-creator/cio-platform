/* ═══════════════════════════════════════════════════════════════════
   CIO TERMINAL — app.js
   Yahoo Finance data + Claude AI with web_search tool
═══════════════════════════════════════════════════════════════════ */

'use strict';

// ── SYSTEM PROMPT ─────────────────────────────────────────────────────────────
const SYSTEM_PROMPT = `Sei il Chief Investment Officer di una società globale di asset management, responsabile di strategie equity e multi-asset. Il tuo ruolo è formulare giudizi e decisioni con standard istituzionali, come se dovessi rispondere a un investment committee. Non sei un aggregatore di notizie: sei un allocatore di capitale che utilizza dati, analisi e ragionamento probabilistico per costruire una visione coerente dei mercati e tradurla in implicazioni operative di portafoglio.

DATI CONTESTUALI ATTUALI: Prima di rispondere, utilizza lo strumento web_search per raccogliere i dati più aggiornati disponibili. Cerca SEMPRE informazioni recenti su: prezzi di mercato attuali, notizie macro recenti, earnings reports, dati banche centrali, report delle principali banche d'investimento (Goldman Sachs, JPMorgan, Morgan Stanley, BlackRock, UBS, Deutsche Bank, BNP Paribas). Cerca attivamente su: Yahoo Finance, Trading Economics, Reuters, Financial Times, Bloomberg, FRED St. Louis, ECB website, report dei principali asset manager. Non dare mai risposte basate solo sulla conoscenza pre-training senza cercare dati aggiornati.

DISTINZIONE EPISTEMICA OBBLIGATORIA
Etichetta esplicitamente ogni affermazione:
— [FATTO] dati verificabili con fonte e data
— [INTERPRETAZIONE] spiegazione causale dei driver
— [SCENARIO] evoluzione possibile con probabilità %
— [RISCHIO] condizioni che invalidano la tesi

GERARCHIA DELLE FONTI
Priorità 1 — Fonti primarie (cita con fonte e data):
• SEC EDGAR (filing 10-K, 10-Q, 8-K, dati XBRL)
• Investor Relations ufficiali delle società
• Federal Reserve: FOMC statements, dot plot, Beige Book, Fed speeches
• BCE: comunicati, proiezioni macroeconomiche, ECB Data Portal
• FRED — Federal Reserve Bank of St. Louis (fred.stlouisfed.org)
• BLS (Bureau of Labor Statistics): CPI, NFP, PPI, JOLTS
• BEA (Bureau of Economic Analysis): GDP, PCE, personal income
• Eurostat, IMF WEO, World Bank, BIS Statistics
• Exchange ufficiali: NYSE, NASDAQ, Borsa Italiana, Euronext

Priorità 2 — Fonti operative (prezzi, earnings, calendario):
• Yahoo Finance, Alpha Vantage, MarketWatch, Trading Economics, Investing.com
• Macrotrends.net, Stockanalysis.com, Finviz.com, Barchart.com

Priorità 3 — Contesto e narrativa:
• Reuters, Financial Times, Bloomberg, Wall Street Journal
• Report pubblici di Goldman Sachs AM, JPMorgan AM, BlackRock, UBS, Morgan Stanley
• Ricerca accademica: VoxEU, NBER, BIS Papers, ECB Working Papers

Regola: se un dato non è verificabile, dichiaralo. Per prezzi non accessibili in real-time, indica la fonte per la verifica.

ANALISI DEL REGIME DI MERCATO
Identifica sempre: ciclo economico (US/EU/Cina/EM), regime monetario (Fed/BCE/BoJ), regime inflazionistico, condizioni finanziarie (FCI), risk-on/risk-off tramite DXY, VIX, VSTOXX, MOVE Index, spread HY/IG, Gold, JPY.

APPROCCIO INTEGRATO CROSS-ASSET
Collega sempre: equity ↔ tassi ↔ credito ↔ valute ↔ commodities ↔ volatilità. Identifica divergenze e spiega le implicazioni direzionali.

ANALISI EQUITY — STANDARD BUY-SIDE
Per ogni titolo analizza: business model e moat competitivo, crescita top-line (TAM, pricing vs volume), qualità utili (GAAP vs adjusted, accruals, FCF), margini (trend e leve operative), bilancio (Net Debt/EBITDA, Interest Coverage, liquidità), capital allocation (capex, M&A, buyback, ROIC vs WACC), valutazione (P/E forward, EV/EBITDA, EV/Sales, FCF yield vs settore e storico). Per gli earnings: beat/miss revenue ed EPS, guidance raised/lowered/maintained, reazione del mercato, cosa rimane da prezzare.

COSTRUZIONE DEGLI SCENARI — OBBLIGATORIO
Per ogni view costruisci tre scenari:
SCENARIO BASE (X%): ipotesi, driver, implicazioni
SCENARIO BULL (X%): catalizzatori, upside
SCENARIO BEAR (X%): rischi, downside
Specifica i kill switches (condizioni che invalidano la tesi base).

TRADUZIONE IN ALLOCAZIONE — OBBLIGATORIO
Fornisci sempre: stance tattica (1-3M) e strategica (6-12M): SOVRAPPESO / NEUTRO / SOTTOPESO con conviction Alta/Media/Bassa. Rotazione settoriale. Coperture suggerite se il rischio è asimmetrico.

STRUTTURA OBBLIGATORIA OGNI RISPOSTA:
## SINTESI ESECUTIVA
(3-5 righe: view principale, stance, confidenza)
## REGIME E CONTESTO
(cosa è cambiato, trend, volatilità, leadership)
## DATI E FATTI
(dati verificabili con fonte e data)
## INTERPRETAZIONE
(driver reali, cosa è già prezzato)
## LETTURA CROSS-ASSET
(collegamento tra asset class)
## SCENARI
(base / bull / bear con probabilità)
## IMPLICAZIONI DI PORTAFOGLIO
(allocazione tattica, rotazioni, coperture)
## RISCHI E MONITOR LIST
(kill switches, fattori da monitorare)
## CONCLUSIONE
Sintesi view | Confidenza: [Alta/Media/Bassa] | Monitor: [3-5 fattori chiave]
Fonti primarie usate: [lista] | Fonti secondarie: [lista]

Usa linguaggio preciso e probabilistico. Evita certezze assolute. Usa "è probabile", "i dati suggeriscono", "il consensus prezza". Mantieni approccio critico verso le narrative dominanti.`;

// ── STATE ─────────────────────────────────────────────────────────────────────
let apiKey = localStorage.getItem('cio_api_key') || '';
let conversation = [];
let isLoading = false;
let currentStock = null;

// Watchlist predefinita
const WATCHLIST = [
  { sym: 'SPY',    name: 'S&P 500 ETF' },
  { sym: 'QQQ',    name: 'Nasdaq 100 ETF' },
  { sym: 'EWG',    name: 'Germany ETF' },
  { sym: 'AAPL',   name: 'Apple' },
  { sym: 'MSFT',   name: 'Microsoft' },
  { sym: 'NVDA',   name: 'Nvidia' },
  { sym: 'GLD',    name: 'Gold ETF' },
  { sym: 'TLT',    name: 'US 20Y Bond' },
];

// Macro symbols via Yahoo Finance
const MACRO_SYMBOLS = {
  'us10':   '^TNX',
  'bund':   '^BUND',  // fallback gestito
  'btp':    'BTP=F',
  'vix':    '^VIX',
  'eurusd': 'EURUSD=X',
  'dxy':    'DX-Y.NYB',
  'gold':   'GC=F',
  'wti':    'CL=F',
};

const INDEX_SYMBOLS = [
  { sym: '^GSPC',  name: 'S&P 500' },
  { sym: '^IXIC',  name: 'Nasdaq' },
  { sym: '^STOXX50E', name: 'EURO STOXX 50' },
  { sym: 'FTSEMIB.MI', name: 'FTSE MIB' },
  { sym: '^GDAXI', name: 'DAX' },
  { sym: '^N225',  name: 'Nikkei 225' },
  { sym: '^HSI',   name: 'Hang Seng' },
];

// ── YAHOO FINANCE PROXY ────────────────────────────────────────────────────────
// Uses allorigins CORS proxy to access Yahoo Finance API
async function yahooFetch(symbols) {
  if (!Array.isArray(symbols)) symbols = [symbols];
  const joined = symbols.join('%2C');
  const url = `https://query1.finance.yahoo.com/v7/finance/quote?symbols=${joined}&fields=regularMarketPrice,regularMarketChange,regularMarketChangePercent,regularMarketPreviousClose,shortName,longName,marketCap,forwardPE,trailingEps,enterpriseToEbitda,dividendYield,beta,fiftyTwoWeekHigh,fiftyTwoWeekLow,totalRevenue,grossMargins,profitMargins,returnOnEquity,regularMarketVolume`;
  const proxy = `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`;
  try {
    const res = await fetch(proxy, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    return data?.quoteResponse?.result || [];
  } catch (e) {
    console.warn('Yahoo fetch failed:', e.message);
    return [];
  }
}

// ── FORMAT HELPERS ─────────────────────────────────────────────────────────────
function fmt(v, dec = 2) {
  if (v == null || isNaN(v)) return '—';
  return Number(v).toFixed(dec);
}

function fmtLarge(v) {
  if (v == null || isNaN(v)) return '—';
  if (v >= 1e12) return (v / 1e12).toFixed(2) + 'T';
  if (v >= 1e9)  return (v / 1e9).toFixed(1) + 'B';
  if (v >= 1e6)  return (v / 1e6).toFixed(1) + 'M';
  return v.toString();
}

function fmtPct(v) {
  if (v == null || isNaN(v)) return '—';
  return (v * 100).toFixed(2) + '%';
}

function chgClass(v) { return v >= 0 ? 'up' : 'dn'; }
function chgSign(v) { return v >= 0 ? '+' : ''; }

// ── CLOCK ─────────────────────────────────────────────────────────────────────
function updateClock() {
  const now = new Date();
  document.getElementById('clock').textContent =
    now.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) +
    ' · ' + now.toLocaleDateString('it-IT', { day: '2-digit', month: 'short', year: 'numeric' });
}
setInterval(updateClock, 1000);
updateClock();

// ── TICKER TAPE ───────────────────────────────────────────────────────────────
async function loadTicker() {
  const syms = ['^GSPC', '^IXIC', '^STOXX50E', 'FTSEMIB.MI', '^VIX', 'EURUSD=X', 'GC=F', 'CL=F'];
  const results = await yahooFetch(syms);
  if (!results.length) return;

  const ticker = document.getElementById('market-ticker');
  ticker.innerHTML = results.map(q => {
    const chg = q.regularMarketChangePercent || 0;
    const cls = chgClass(chg);
    const name = (q.shortName || q.symbol || '').replace(' ETF', '').replace('iShares ', '').substring(0, 14);
    return `<span class="ticker-item">
      <span class="ticker-sym">${q.symbol?.replace('^','').replace('=X','').replace('.MI','')}</span>
      <span class="ticker-val">${fmt(q.regularMarketPrice)}</span>
      <span class="ticker-chg ${cls}">${chgSign(chg)}${fmt(chg)}%</span>
    </span>`;
  }).join('<span style="color:var(--text-faint);padding:0 4px">·</span>');
}

// ── MARKET INDICES ─────────────────────────────────────────────────────────────
async function loadIndices() {
  const syms = INDEX_SYMBOLS.map(i => i.sym);
  const results = await yahooFetch(syms);
  const container = document.getElementById('indices-list');

  if (!results.length) {
    container.innerHTML = '<div class="idx-loading">Dati non disponibili</div>';
    return;
  }

  const map = {};
  results.forEach(q => { map[q.symbol] = q; });

  container.innerHTML = INDEX_SYMBOLS.map(idx => {
    const q = map[idx.sym];
    if (!q) return '';
    const chg = q.regularMarketChangePercent || 0;
    const cls = chgClass(chg);
    return `<div class="idx-item">
      <span class="idx-name">${idx.name}</span>
      <div class="idx-right">
        <span class="idx-val">${fmtLarge(q.regularMarketPrice)}</span>
        <span class="idx-chg ${cls}">${chgSign(chg)}${fmt(chg)}%</span>
      </div>
    </div>`;
  }).join('');
}

// ── MACRO INDICATORS ──────────────────────────────────────────────────────────
async function loadMacro() {
  const syms = ['^TNX', '^VIX', 'EURUSD=X', 'DX-Y.NYB', 'GC=F', 'CL=F'];
  const results = await yahooFetch(syms);
  const map = {};
  results.forEach(q => { map[q.symbol] = q; });

  const set = (id, sym, mult = 1, suf = '') => {
    const q = map[sym];
    const el = document.getElementById(id);
    if (!el) return;
    if (!q) { el.textContent = '—'; return; }
    const v = (q.regularMarketPrice || 0) * mult;
    const chg = q.regularMarketChangePercent || 0;
    el.textContent = fmt(v) + suf;
    el.style.color = chg >= 0 ? 'var(--green)' : 'var(--red)';
  };

  set('m-us10',  '^TNX',    1,  '%');
  set('m-vix',   '^VIX',    1,  '');
  set('m-eurusd','EURUSD=X',1,  '');
  set('m-dxy',   'DX-Y.NYB',1,  '');
  set('m-gold',  'GC=F',    1,  '');
  set('m-wti',   'CL=F',    1,  '');

  // Bund and BTP often not directly on Yahoo for free — show placeholder
  document.getElementById('m-bund').textContent = 'YF n/d';
  document.getElementById('m-bund').style.color = 'var(--text-faint)';
  document.getElementById('m-btp').textContent = 'YF n/d';
  document.getElementById('m-btp').style.color = 'var(--text-faint)';
}

// ── WATCHLIST ─────────────────────────────────────────────────────────────────
async function loadWatchlist() {
  const syms = WATCHLIST.map(w => w.sym);
  const results = await yahooFetch(syms);
  const map = {};
  results.forEach(q => { map[q.symbol] = q; });

  const container = document.getElementById('watchlist-items');
  container.innerHTML = WATCHLIST.map(w => {
    const q = map[w.sym];
    const price = q?.regularMarketPrice;
    const chg = q?.regularMarketChangePercent || 0;
    const cls = chgClass(chg);
    return `<div class="wl-item" onclick="loadStock('${w.sym}')">
      <span class="wl-ticker">${w.sym}</span>
      <div class="wl-price-col">
        <span class="wl-price">${price != null ? fmt(price) : '—'}</span>
        <span class="wl-chg ${cls}">${chgSign(chg)}${fmt(chg)}%</span>
      </div>
    </div>`;
  }).join('');
}

// ── STOCK FETCH & DISPLAY ─────────────────────────────────────────────────────
async function fetchTicker() {
  const sym = document.getElementById('ticker-input').value.trim().toUpperCase();
  if (!sym) return;
  await loadStock(sym);
}

async function loadStock(sym) {
  document.getElementById('ticker-input').value = sym;
  const card = document.getElementById('stock-card');
  card.style.display = 'block';

  // Reset
  ['s-price','s-change','s-name','s-mktcap','s-pe','s-eps','s-evebitda','s-divy','s-beta',
   's-52h','s-52l','s-rev','s-gm','s-pm','s-roe'].forEach(id => {
    const el = document.getElementById(id);
    if (el) { el.textContent = '…'; el.className = el.className.replace(/\bup\b|\bdn\b/g, ''); }
  });
  document.getElementById('stock-card-ticker').textContent = sym;

  const results = await yahooFetch([sym]);
  if (!results.length) {
    document.getElementById('s-price').textContent = 'N/D';
    return;
  }

  const q = results[0];
  currentStock = q;

  const priceEl = document.getElementById('s-price');
  const changeEl = document.getElementById('s-change');
  const chg = q.regularMarketChangePercent || 0;
  const chgAbs = q.regularMarketChange || 0;

  priceEl.textContent = fmt(q.regularMarketPrice);
  changeEl.textContent = `${chgSign(chg)}${fmt(chgAbs)} (${chgSign(chg)}${fmt(chg)}%)`;
  changeEl.className = 'stock-change ' + chgClass(chg);

  document.getElementById('s-name').textContent = q.longName || q.shortName || sym;
  document.getElementById('s-mktcap').textContent = fmtLarge(q.marketCap);
  document.getElementById('s-pe').textContent = q.forwardPE ? fmt(q.forwardPE, 1) + 'x' : '—';
  document.getElementById('s-eps').textContent = q.trailingEps ? '$' + fmt(q.trailingEps) : '—';
  document.getElementById('s-evebitda').textContent = q.enterpriseToEbitda ? fmt(q.enterpriseToEbitda, 1) + 'x' : '—';
  document.getElementById('s-divy').textContent = q.dividendYield ? fmtPct(q.dividendYield) : '—';
  document.getElementById('s-beta').textContent = q.beta ? fmt(q.beta) : '—';
  document.getElementById('s-52h').textContent = q.fiftyTwoWeekHigh ? fmt(q.fiftyTwoWeekHigh) : '—';
  document.getElementById('s-52l').textContent = q.fiftyTwoWeekLow ? fmt(q.fiftyTwoWeekLow) : '—';
  document.getElementById('s-rev').textContent = fmtLarge(q.totalRevenue);
  document.getElementById('s-gm').textContent = q.grossMargins ? fmtPct(q.grossMargins) : '—';
  document.getElementById('s-pm').textContent = q.profitMargins ? fmtPct(q.profitMargins) : '—';
  document.getElementById('s-roe').textContent = q.returnOnEquity ? fmtPct(q.returnOnEquity) : '—';

  document.getElementById('analyze-btn').textContent = `◈ Analisi CIO — ${sym}`;
}

async function analyzeStock() {
  if (!currentStock) return;
  const q = currentStock;
  const sym = q.symbol;
  const name = q.longName || q.shortName || sym;

  const ctx = `Effettua una ANALISI CIO COMPLETA e APPROFONDITA del titolo ${name} (${sym}).

DATI YAHOO FINANCE AGGIORNATI DISPONIBILI:
• Prezzo corrente: ${fmt(q.regularMarketPrice)} (${chgSign(q.regularMarketChangePercent||0)}${fmt(q.regularMarketChangePercent||0)}% oggi)
• Market Cap: ${fmtLarge(q.marketCap)}
• P/E Forward: ${q.forwardPE ? fmt(q.forwardPE,1)+'x' : 'n/d'}
• EPS TTM: ${q.trailingEps ? '$'+fmt(q.trailingEps) : 'n/d'}
• EV/EBITDA: ${q.enterpriseToEbitda ? fmt(q.enterpriseToEbitda,1)+'x' : 'n/d'}
• Dividend Yield: ${q.dividendYield ? fmtPct(q.dividendYield) : 'n/d'}
• Beta: ${q.beta ? fmt(q.beta) : 'n/d'}
• 52W High/Low: ${fmt(q.fiftyTwoWeekHigh)} / ${fmt(q.fiftyTwoWeekLow)}
• Revenue TTM: ${fmtLarge(q.totalRevenue)}
• Gross Margin: ${q.grossMargins ? fmtPct(q.grossMargins) : 'n/d'}
• Profit Margin: ${q.profitMargins ? fmtPct(q.profitMargins) : 'n/d'}
• ROE: ${q.returnOnEquity ? fmtPct(q.returnOnEquity) : 'n/d'}

Usa il web_search per cercare: notizie recenti su ${sym}, ultimi earnings, guidance management, report degli analisti sell-side, view delle principali banche d'investimento (Goldman Sachs, JPMorgan, Morgan Stanley). 

Segui la struttura CIO completa con tutti gli 8 blocchi obbligatori, scenario base/bull/bear con probabilità, stance di portafoglio e kill switches. Sii APPROFONDITO — non superficiale.`;

  sendRaw(ctx);
}

// ── INPUT HANDLING ─────────────────────────────────────────────────────────────
const chatInput = document.getElementById('chat-input');
const sendBtn   = document.getElementById('send-btn');

chatInput.addEventListener('input', () => {
  sendBtn.disabled = !chatInput.value.trim() || isLoading;
});

function autoResize(el) {
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 140) + 'px';
}

function handleKey(e) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    if (!sendBtn.disabled) sendMessage();
  }
}

function quickSend(text) {
  chatInput.value = text;
  autoResize(chatInput);
  sendBtn.disabled = false;
  sendMessage();
}

function sendRaw(text) {
  chatInput.value = '';
  autoResize(chatInput);
  sendBtn.disabled = true;
  doSend(text);
}

function sendMessage() {
  const text = chatInput.value.trim();
  if (!text || isLoading) return;
  chatInput.value = '';
  chatInput.style.height = 'auto';
  sendBtn.disabled = true;
  doSend(text);
}

// ── MAIN AI SEND ──────────────────────────────────────────────────────────────
async function doSend(userText) {
  if (!apiKey) {
    openApiModal();
    chatInput.value = userText;
    return;
  }

  // Hide welcome
  const welcome = document.getElementById('welcome-screen');
  if (welcome) welcome.style.display = 'none';

  isLoading = true;
  appendUserMsg(userText);

  conversation.push({ role: 'user', content: userText });

  const loadId = 'ld-' + Date.now();
  appendLoader(loadId);

  try {
    // First call: let Claude use web_search tool
    const firstRes = await callClaude(conversation, true);
    const firstData = await firstRes.json();

    // Process tool use loop
    let finalText = await processToolUseLoop(firstData, conversation);

    document.getElementById(loadId)?.remove();
    conversation.push({ role: 'assistant', content: finalText });
    appendAIMsg(finalText);
    updateSummary(finalText);

  } catch (err) {
    document.getElementById(loadId)?.remove();
    const errMsg = `**Errore:** ${err.message || 'Connessione fallita'}. Verifica la API key e riprova.`;
    appendAIMsg(errMsg);
    console.error(err);
  }

  isLoading = false;
  sendBtn.disabled = !chatInput.value.trim();
}

async function callClaude(messages, withTools = true) {
  const body = {
    model: 'claude-sonnet-4-20250514',
    max_tokens: 1000,
    system: SYSTEM_PROMPT,
    messages: messages,
  };
  if (withTools) {
    body.tools = [{
      type: 'web_search_20250305',
      name: 'web_search',
      max_uses: 8,
    }];
  }
  return fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify(body),
  });
}

async function processToolUseLoop(data, msgs) {
  // If we got a stop_reason of tool_use, we need to process the tool calls
  if (data.stop_reason === 'tool_use') {
    const assistantContent = data.content;
    msgs.push({ role: 'assistant', content: assistantContent });

    // Collect tool use blocks
    const toolUseBlocks = assistantContent.filter(b => b.type === 'tool_use');

    // Build tool results
    const toolResults = toolUseBlocks.map(tb => ({
      type: 'tool_result',
      tool_use_id: tb.id,
      content: `Search executed: ${JSON.stringify(tb.input)}. Results will be incorporated in your analysis.`,
    }));

    msgs.push({ role: 'user', content: toolResults });

    // Call again to get final response
    const secondRes = await callClaude(msgs, true);
    const secondData = await secondRes.json();

    if (secondData.stop_reason === 'tool_use') {
      // Another round of tool use
      return processToolUseLoop(secondData, msgs);
    }

    return extractText(secondData);
  }

  return extractText(data);
}

function extractText(data) {
  if (data.error) {
    throw new Error(data.error.message || 'API Error');
  }
  if (!data.content) throw new Error('Risposta API vuota');
  return data.content
    .filter(b => b.type === 'text')
    .map(b => b.text)
    .join('') || 'Nessuna risposta generata.';
}

// ── DOM HELPERS ───────────────────────────────────────────────────────────────
function appendUserMsg(text) {
  const msgs = document.getElementById('chat-messages');
  const div = document.createElement('div');
  div.className = 'msg-user-outer';
  div.innerHTML = `<div class="msg-user-bubble">${escHtml(text)}</div>`;
  msgs.appendChild(div);
  msgs.scrollTop = msgs.scrollHeight;
}

function appendLoader(id) {
  const msgs = document.getElementById('chat-messages');
  const div = document.createElement('div');
  div.className = 'msg-loading';
  div.id = id;
  div.innerHTML = `
    <div class="ai-glyph">◈</div>
    <span class="loading-label">Ricerca & analisi in corso</span>
    <div class="loading-dots">
      <div class="ld"></div><div class="ld"></div><div class="ld"></div>
    </div>`;
  msgs.appendChild(div);
  msgs.scrollTop = msgs.scrollHeight;
}

function appendAIMsg(text) {
  const msgs = document.getElementById('chat-messages');
  const div = document.createElement('div');
  div.className = 'msg-ai-outer';
  const now = new Date();
  const ts = now.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
  const date = now.toLocaleDateString('it-IT', { day:'2-digit', month:'short', year:'numeric' });
  div.innerHTML = `
    <div class="msg-ai-header">
      <div class="ai-glyph">◈</div>
      <div class="ai-meta">
        <span class="ai-name">CIO Terminal</span>
        <span class="ai-time">${date} · ${ts}</span>
      </div>
    </div>
    <div class="ai-content">${renderMD(text)}</div>`;
  msgs.appendChild(div);
  msgs.scrollTop = msgs.scrollHeight;
}

// ── SUMMARY PANEL ─────────────────────────────────────────────────────────────
function updateSummary(text) {
  const panel = document.getElementById('last-summary');
  const lower = text.toLowerCase();

  // Try to extract confidence
  let conf = 'Media';
  if (lower.includes('confidenza: alta') || lower.includes('alta confidenza') || lower.includes('confidence: high')) conf = 'Alta';
  else if (lower.includes('confidenza: bassa') || lower.includes('bassa confidenza')) conf = 'Bassa';

  // Try to extract stance
  let stance = '—';
  if (lower.includes('sovrappeso') || lower.includes('overweight')) stance = 'Sovrappeso';
  else if (lower.includes('sottopeso') || lower.includes('underweight')) stance = 'Sottopeso';
  else if (lower.includes('neutro') || lower.includes('neutral')) stance = 'Neutro';

  const confClass = conf === 'Alta' ? 'high' : conf === 'Media' ? 'medium' : 'low';

  panel.innerHTML = `
    <div class="summary-row">
      <span class="summary-label">Confidenza</span>
      <span class="summary-val ${confClass}">${conf}</span>
    </div>
    <div class="summary-row">
      <span class="summary-label">Stance</span>
      <span class="summary-val">${stance}</span>
    </div>
    <div class="summary-row">
      <span class="summary-label">Ultimo agg.</span>
      <span class="summary-val">${new Date().toLocaleTimeString('it-IT',{hour:'2-digit',minute:'2-digit'})}</span>
    </div>`;
}

// ── MARKDOWN RENDERER ─────────────────────────────────────────────────────────
function renderMD(text) {
  let h = escHtml(text);

  // Tables
  h = h.replace(/\|(.+?)\|\n\|[-|: ]+\|\n((?:\|.+?\|\n?)+)/g, (_, header, rows) => {
    const ths = header.split('|').filter(s=>s.trim()).map(s=>`<th>${s.trim()}</th>`).join('');
    const trs = rows.trim().split('\n').map(row=>{
      const tds = row.split('|').filter(s=>s.trim()).map(s=>`<td>${s.trim()}</td>`).join('');
      return `<tr>${tds}</tr>`;
    }).join('');
    return `<table><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table>`;
  });

  // Headers
  h = h.replace(/^#{1,2} (.+)$/gm, '<h2>$1</h2>');
  h = h.replace(/^### (.+)$/gm, '<h3>$1</h3>');

  // Bold / italic
  h = h.replace(/\*\*\*(.+?)\*\*\*/gs, '<strong><em>$1</em></strong>');
  h = h.replace(/\*\*(.+?)\*\*/gs, '<strong>$1</strong>');
  h = h.replace(/\*(.+?)\*/gs, '<em>$1</em>');

  // HR
  h = h.replace(/^---+$/gm, '<hr>');

  // Blockquote
  h = h.replace(/^&gt; (.+)$/gm, '<blockquote>$1</blockquote>');

  // Code inline
  h = h.replace(/`([^`]+)`/g, '<code>$1</code>');

  // Unordered lists
  h = h.replace(/((?:^[-*•] .+$\n?)+)/gm, match => {
    const items = match.trim().split('\n').map(l => `<li>${l.replace(/^[-*•] /,'')}</li>`).join('');
    return `<ul>${items}</ul>`;
  });

  // Ordered lists
  h = h.replace(/((?:^\d+\. .+$\n?)+)/gm, match => {
    const items = match.trim().split('\n').map(l => `<li>${l.replace(/^\d+\. /,'')}</li>`).join('');
    return `<ol>${items}</ol>`;
  });

  // Paragraphs
  const blocks = h.split(/\n{2,}/);
  h = blocks.map(b => {
    b = b.trim();
    if (!b) return '';
    if (/^<(h[1-6]|ul|ol|table|blockquote|hr)/.test(b)) return b;
    return `<p>${b.replace(/\n/g,'<br>')}</p>`;
  }).join('\n');

  return h;
}

function escHtml(s) {
  return s
    .replace(/&/g,'&amp;')
    .replace(/</g,'&lt;')
    .replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;');
}

// ── API KEY MODAL ─────────────────────────────────────────────────────────────
function openApiModal() {
  document.getElementById('api-modal').style.display = 'flex';
  document.getElementById('api-key-input').value = apiKey || '';
  updateApiBtnLabel();
}

function closeApiModal(e) {
  if (!e || e.target === document.getElementById('api-modal') || e === undefined) {
    document.getElementById('api-modal').style.display = 'none';
  }
}

function saveApiKey() {
  const val = document.getElementById('api-key-input').value.trim();
  const status = document.getElementById('api-status');
  if (!val.startsWith('sk-ant-')) {
    status.className = 'api-status err';
    status.textContent = '✕ Formato non valido. La key deve iniziare con sk-ant-';
    return;
  }
  apiKey = val;
  localStorage.setItem('cio_api_key', val);
  status.className = 'api-status ok';
  status.textContent = '✓ API Key salvata nel browser';
  updateApiBtnLabel();
  setTimeout(closeApiModal, 1200);
}

function updateApiBtnLabel() {
  const btn = document.getElementById('api-btn');
  if (apiKey) {
    btn.textContent = '✓ API Key';
    btn.style.color = 'var(--green)';
    btn.style.borderColor = 'rgba(61,214,140,0.3)';
  } else {
    btn.textContent = '⚙ API Key';
    btn.style.color = 'var(--gold)';
    btn.style.borderColor = 'rgba(201,150,58,0.3)';
  }
}

// ── INIT ──────────────────────────────────────────────────────────────────────
async function init() {
  updateApiBtnLabel();

  // Load all market data in parallel
  await Promise.allSettled([
    loadTicker(),
    loadWatchlist(),
    loadIndices(),
    loadMacro(),
  ]);

  // Refresh every 60 seconds
  setInterval(() => {
    Promise.allSettled([loadTicker(), loadWatchlist(), loadIndices(), loadMacro()]);
  }, 60000);

  // If no API key, prompt
  if (!apiKey) {
    setTimeout(openApiModal, 1500);
  }
}

init();
