const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { readDailyReport } = require('./src/daily');
const { readBudget, injectBudgetAssets } = require('./src/budget');
const { injectFinanceNavigation } = require('./src/navigation');
const { monthlyReport } = require('./src/monthly');
const { pnlReport } = require('./src/pnl');
const {
  SESSION_TTL_MS,
  clearSessionCookie,
  hashToken,
  parseCookies,
  randomToken,
  sessionCookie,
  verifyPassword,
} = require("./src/auth");
const { sendDailySummaryToBitrix, sendMonthlySummaryToBitrix } = require("./src/bitrix");
const {
  addReference,
  createSession,
  createUser,
  deleteSession,
  disableUser,
  getSessionUser,
  getUserByLogin,
  listReferences,
  listUsers,
  log,
  openDatabase,
  publicUser,
  summarize,
  updateUser,
  upsertEntry,
  upsertPlan,
} = require("./src/database");

const PORT = Number(process.env.PORT || 3020);
const SESSION_SECRET = process.env.SESSION_SECRET || "local-dev-secret-change-in-production";
const PUBLIC_DIR = path.join(__dirname, "public");
const PRIVATE_DIR = process.env.FINANCE_PRIVATE_DIR || path.join(__dirname, 'private');
const DECEMBER_EXPENSES = '/cabinet/expenses/2026-12';
const db = openDatabase();

function reportMonth() {
  const date = new Date();
  date.setDate(date.getDate() - 1);
  return date.toISOString().slice(0, 7);
}

function isLastDayOfMonth(dateValue) {
  const [year, month, day] = String(dateValue || "").split("-").map(Number);
  if (!year || !month || !day) return false;
  return day === new Date(year, month, 0).getDate();
}

function alreadySentMonthlySummary(month) {
  const row = db
    .prepare(
      `
        SELECT id FROM audit_log
        WHERE entity = 'bitrix_monthly_summary'
          AND entity_id = ?
          AND action = 'send'
          AND json_extract(payload, '$.ok') = 1
        LIMIT 1
      `,
    )
    .get(month);
  return Boolean(row);
}

async function sendAndLogBitrixSummary(userId, summary) {
  const entityId = summary.latest_entry?.report_date || summary.totals?.last_date || summary.month;
  try {
    const result = await sendDailySummaryToBitrix(summary);
    const skipped = Boolean(result?.skipped);
    const payload = skipped
      ? { ok: false, skipped: true, reason: result.reason }
      : { ok: true, result: result?.result || result };
    log(db, userId, skipped ? "skip" : "send", "bitrix_notification", entityId, payload);
    return payload;
  } catch (error) {
    const payload = { ok: false, error: error.message };
    log(db, userId, "error", "bitrix_notification", entityId, payload);
    console.error(error.message);
    return payload;
  }
}

async function sendAndLogBitrixMonthlySummary(userId, summary) {
  const entityId = summary.month;
  if (alreadySentMonthlySummary(entityId)) {
    const payload = { ok: true, skipped: true, reason: "monthly_summary_already_sent" };
    log(db, userId, "skip", "bitrix_monthly_summary", entityId, payload);
    return payload;
  }
  try {
    const result = await sendMonthlySummaryToBitrix(summary);
    const skipped = Boolean(result?.skipped);
    const payload = skipped
      ? { ok: false, skipped: true, reason: result.reason }
      : { ok: true, result: result?.result || result };
    log(db, userId, skipped ? "skip" : "send", "bitrix_monthly_summary", entityId, payload);
    return payload;
  } catch (error) {
    const payload = { ok: false, error: error.message };
    log(db, userId, "error", "bitrix_monthly_summary", entityId, payload);
    console.error(error.message);
    return payload;
  }
}

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
};

function send(res, statusCode, body, headers = {}) {
  const payload = typeof body === "string" ? body : JSON.stringify(body);
  res.writeHead(statusCode, {
    "Content-Type": typeof body === "string" ? "text/plain; charset=utf-8" : "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(payload),
    ...headers,
  });
  res.end(payload);
}

function sendJson(res, statusCode, body, headers = {}) {
  send(res, statusCode, body, headers);
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) reject(Object.assign(new Error("Слишком большой запрос"), { statusCode: 413 }));
    });
    req.on("end", () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(Object.assign(new Error("Некорректный JSON"), { statusCode: 400 }));
      }
    });
    req.on("error", reject);
  });
}

function getCurrentUser(req) {
  const token = parseCookies(req.headers.cookie || "").finance_session;
  if (!token) return null;
  return getSessionUser(db, hashToken(token, SESSION_SECRET));
}

function requireAuth(req) {
  const user = getCurrentUser(req);
  if (!user) throw Object.assign(new Error("Требуется вход"), { statusCode: 401 });
  return user;
}

function requireRole(user, roles) {
  if (!roles.includes(user.role)) {
    throw Object.assign(new Error("Недостаточно прав"), { statusCode: 403 });
  }
}

function secureCookie(req) {
  return req.headers["x-forwarded-proto"] === "https";
}

async function handleApi(req, res, url) {
  if (req.method === "POST" && url.pathname === "/api/auth/login") {
    const body = await parseBody(req);
    const user = getUserByLogin(db, String(body.login || "").trim());
    if (!user || !verifyPassword(String(body.password || ""), user.salt, user.password_hash)) {
      return sendJson(res, 401, { error: "Неверный логин или пароль" });
    }
    const token = randomToken();
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
    createSession(db, hashToken(token, SESSION_SECRET), user.id, expiresAt);
    return sendJson(res, 200, { user: publicUser(user) }, { "Set-Cookie": sessionCookie(token, secureCookie(req)) });
  }

  if (req.method === "POST" && url.pathname === "/api/auth/logout") {
    const token = parseCookies(req.headers.cookie || "").finance_session;
    if (token) deleteSession(db, hashToken(token, SESSION_SECRET));
    return sendJson(res, 200, { ok: true }, { "Set-Cookie": clearSessionCookie() });
  }

  if (req.method === "GET" && url.pathname === "/api/auth/me") {
    return sendJson(res, 200, { user: publicUser(getCurrentUser(req)) });
  }

  const user = requireAuth(req);

  if(req.method==='GET' && url.pathname==='/api/cabinet/pnl'){
    requireRole(user,['owner','accountant','viewer']);
    return sendJson(res,200,pnlReport(PRIVATE_DIR,url.searchParams.get('month')||reportMonth()),{'Cache-Control':'no-store, private'});
  }

  if(req.method==='GET'&&url.pathname==='/api/cabinet/monthly'){
    requireRole(user,['owner','accountant','viewer']);
    return sendJson(res,200,monthlyReport(db,PRIVATE_DIR,url.searchParams.get('month')||reportMonth()),{'Cache-Control':'no-store, private'});
  }

  if (req.method === 'GET' && url.pathname === '/api/cabinet/budget') {
    requireRole(user, ['owner', 'accountant', 'viewer']);
    const month = url.searchParams.get('month') || new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow',year:'numeric',month:'2-digit'}).format(new Date());
    return sendJson(res, 200, {budget: readBudget(PRIVATE_DIR, month, user.role)}, {'Cache-Control':'no-store, private'});
  }

  if (req.method === 'GET' && url.pathname === '/api/cabinet/daily') {
    requireRole(user, ['owner', 'accountant', 'viewer']);
    const month = url.searchParams.get('month') || new Intl.DateTimeFormat('sv-SE', {timeZone:'Europe/Moscow',year:'numeric',month:'2-digit'}).format(new Date());
    return sendJson(res, 200, readDailyReport(db, month, url.searchParams.get('source') || 'bank', PRIVATE_DIR), {'Cache-Control':'no-store'});
  }

  if (req.method === "GET" && url.pathname === "/api/bootstrap") {
    const month = url.searchParams.get("month") || reportMonth();
    const payload = {
      user: publicUser(user),
      summary: summarize(db, month),
      references: listReferences(db),
    };
    if (user.role === "admin") payload.users = listUsers(db);
    return sendJson(res, 200, payload);
  }

  if (req.method === "GET" && url.pathname === "/api/users") {
    requireRole(user, ["admin"]);
    return sendJson(res, 200, { users: listUsers(db) });
  }

  if (req.method === "POST" && url.pathname === "/api/users") {
    requireRole(user, ["admin"]);
    const id = createUser(db, user.id, await parseBody(req));
    return sendJson(res, 201, { id });
  }

  const userDeleteMatch = url.pathname.match(/^\/api\/users\/(\d+)$/);
  if (req.method === "PUT" && userDeleteMatch) {
    requireRole(user, ["admin"]);
    const targetId = Number(userDeleteMatch[1]);
    const body = await parseBody(req);
    if (targetId === user.id && (body.active === false || body.active === "false" || body.role !== "admin")) {
      throw Object.assign(new Error("Нельзя удалить себя или снять с себя роль админа"), { statusCode: 400 });
    }
    updateUser(db, user.id, targetId, body);
    return sendJson(res, 200, { ok: true });
  }

  if (req.method === "DELETE" && userDeleteMatch) {
    requireRole(user, ["admin"]);
    const targetId = Number(userDeleteMatch[1]);
    if (targetId === user.id) throw Object.assign(new Error("Нельзя удалить самого себя"), { statusCode: 400 });
    disableUser(db, user.id, targetId);
    return sendJson(res, 200, { ok: true });
  }

  if (req.method === "POST" && url.pathname === "/api/plans") {
    requireRole(user, ["accountant", "admin"]);
    upsertPlan(db, user.id, await parseBody(req));
    return sendJson(res, 200, { ok: true });
  }

  if (req.method === "POST" && url.pathname === "/api/entries") {
    requireRole(user, ["accountant", "admin"]);
    const body = await parseBody(req);
    upsertEntry(db, user.id, body);
    const month = String(body.report_date || "").slice(0, 7) || reportMonth();
    const summary = summarize(db, month);
    const bitrix = await sendAndLogBitrixSummary(user.id, summary);
    const monthlyBitrix = isLastDayOfMonth(body.report_date) ? await sendAndLogBitrixMonthlySummary(user.id, summary) : null;
    return sendJson(res, 200, { ok: true, bitrix, monthlyBitrix });
  }

  if (req.method === "POST" && url.pathname === "/api/integrations/bitrix/test") {
    requireRole(user, ["accountant", "admin"]);
    const month = url.searchParams.get("month") || reportMonth();
    const bitrix = await sendAndLogBitrixSummary(user.id, summarize(db, month));
    return sendJson(res, 200, { ok: true, bitrix });
  }

  if (req.method === "POST" && url.pathname === "/api/references") {
    requireRole(user, ["accountant", "admin"]);
    const id = addReference(db, user.id, await parseBody(req));
    return sendJson(res, 201, { id });
  }

  sendJson(res, 404, { error: "Маршрут не найден" });
}

function serveStatic(req, res, url) {
  let filePath = url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname);
  filePath = path.normalize(filePath).replace(/^(\.\.[/\\])+/, "");
  const fullPath = path.join(PUBLIC_DIR, filePath);
  if (!fullPath.startsWith(PUBLIC_DIR)) return send(res, 403, "Forbidden");
  const showFinanceNavigation = fullPath === path.join(PUBLIC_DIR, 'index.html') &&
    ['owner','accountant','viewer'].includes(getCurrentUser(req)?.role);
  const staticHeaders = {
    "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
    Pragma: "no-cache",
    Expires: "0",
  };

  fs.readFile(fullPath, (err, content) => {
    if (err) {
      fs.readFile(path.join(PUBLIC_DIR, "index.html"), (indexErr, indexContent) => {
        if (indexErr) return send(res, 404, "Not found");
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", ...staticHeaders });
        res.end(indexContent);
      });
      return;
    }
    res.writeHead(200, { "Content-Type": mimeTypes[path.extname(fullPath)] || "application/octet-stream", ...staticHeaders });
    res.end(showFinanceNavigation ? injectFinanceNavigation(content.toString('utf8')) : content);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  try {
    const expenseRoute=/^\/cabinet\/expenses\/(20\d{2}-(?:0[1-9]|1[0-2]))$/.exec(url.pathname);
    const expenses = !!expenseRoute;
    const pnlRoute=/^\/cabinet\/pnl\/(20\d{2}-(?:0[1-9]|1[0-2]))$/.exec(url.pathname);
    const pnl=!!pnlRoute;
    const reviewKey = url.searchParams.get('review') || '';
    const reviewQuery = /^[a-z][a-z0-9-]{0,40}$/.test(reviewKey) ? '&review='+reviewKey : '';
    const requestedMonth = url.searchParams.get('month');
    const validMonth = /^20\d{2}-(0[1-9]|1[0-2])$/.test(requestedMonth || '');
    if ((url.pathname === '/cabinet' || expenses || pnl) && req.method === 'GET') {
      const user = getCurrentUser(req);
      if (!user) {
        const month = expenses ? expenseRoute[1] : requestedMonth;
        const next = pnl ? '/?month='+pnlRoute[1]+'&view=pnl' : expenses || (reviewQuery && validMonth) ? '/?month='+month+'&view=expenses'+reviewQuery : '/';
        res.writeHead(302, {Location: next, 'Cache-Control':'no-store'});
        res.end();
        return;
      }
      if (user.role === 'admin') {
        res.writeHead(403, {'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff'});
        res.end(fs.readFileSync(path.join(__dirname,'public','access-mode.html'),'utf8'));
        return;
      }
      requireRole(user, ['owner', 'accountant', 'viewer']);
      if(pnl && (pnlRoute[1]<'2026-01'||pnlRoute[1]>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow',year:'numeric',month:'2-digit'}).format(new Date())))throw Object.assign(new Error('Период вне доступного диапазона'),{statusCode:400});
      if(expenses){res.writeHead(302,{Location:'/cabinet?month='+expenseRoute[1]+reviewQuery+'#expenses','Cache-Control':'no-store'});res.end();return;}
      const file = expenses
        ? (user.role === 'owner' ? 'expenses-2026-12-owner.html' : 'expenses-2026-12-shared.html')
        : 'cabinet.html';
      const content = fs.readFileSync(pnl ? path.join(PUBLIC_DIR,'pnl-report.html') : path.join(PRIVATE_DIR, file), 'utf8');
      res.writeHead(200, {'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store, private','X-Frame-Options':'SAMEORIGIN','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin',
        'Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'self'; base-uri 'none'"});
      res.end(injectFinanceNavigation(pnl || expenses ? content : injectBudgetAssets(content)));
    } else if (url.pathname === '/' && ['owner','accountant','viewer'].includes(getCurrentUser(req)?.role) && !(url.searchParams.get('edit')==='1'&&getCurrentUser(req)?.role==='accountant')) {
      const month=url.searchParams.get('month'),period=/^20\d{2}-(0[1-9]|1[0-2])$/.test(month||'')?'?month='+month:'';
      const view=url.searchParams.get('view');
      const destination = view==='pnl' ? '/cabinet/pnl/'+(period?month:reportMonth()) : view==='expenses-2026-12' ? '/cabinet?month=2026-12'+reviewQuery+'#expenses' : view==='expenses'?'/cabinet'+(period||'?month='+reportMonth())+reviewQuery+'#expenses':'/cabinet'+period+'#daily';
      res.writeHead(302, {Location:destination, 'Cache-Control':'no-store'});res.end();
    } else if (url.pathname.startsWith("/api/")) {
      await handleApi(req, res, url);
    } else {
      serveStatic(req, res, url);
    }
  } catch (error) {
    const statusCode = error.statusCode || 500;
    sendJson(res, statusCode, { error: statusCode === 500 ? "Внутренняя ошибка сервера" : error.message });
    if (statusCode === 500) console.error(error);
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Finance dashboard listening on http://127.0.0.1:${PORT}`);
});
