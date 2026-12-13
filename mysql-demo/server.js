const { createHash, randomBytes, timingSafeEqual } = require("node:crypto");
const fs = require("node:fs");
const { BlockList } = require("node:net");
const { networkInterfaces } = require("node:os");
const path = require("node:path");
const express = require("express");
const mysql = require("mysql2/promise");

const categoryCodes = new Map([
  ["consultation", "ZX"], ["suggestion", "JY"], ["repair", "BX"], ["complaint", "TS"]
]);
const campuses = ["jinnan", "balitai", "unknown", "online"];
const channels = ["电话", "邮件", "QQ", "座谈会", "问卷", "现场服务台", "其他"];
const statuses = ["accepted", "processing", "coordinating", "closed"];
const structuredReceiptPattern = /^(ZX|JY|BX|TS)([A-Z0-9]{2})((?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01]))(\d{6})$/;
const queryCodeAlphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const unusedCodeHash = Buffer.alloc(32);

function compactCode(value) {
  return value.normalize("NFKC").toUpperCase().replace(/[\s\p{Dash_Punctuation}−]/gu, "");
}

function normalizeQueryCode(value) {
  if (typeof value !== "string" || value.length > 32) return null;
  const code = compactCode(value).replace(/O/g, "0").replace(/[IL]/g, "1");
  return code.length === 10 && [...code].every(character => queryCodeAlphabet.includes(character)) ? code : null;
}

function normalizeReceipt(value) {
  if (value.length > 40) return null;
  const input = compactCode(value);
  const structured = structuredReceiptPattern.exec(input);
  if (structured) return structured.slice(1).join("-");
  if (/^DEMO(?:000[12]|[A-F0-9]{16})$/.test(input)) return "DEMO-" + input.slice(4);
  if (!input.startsWith("FK")) return null;
  const characters = input.slice(2).replace(/O/g, "0").replace(/[IL]/g, "1");
  if (characters.length !== 12 || [...characters].some(character => !queryCodeAlphabet.includes(character))) return null;
  return "FK-" + characters.match(/.{4}/g).join("-");
}

function queryCodeHash(receipt, code) {
  return createHash("sha256").update(receipt).update(":").update(code).digest();
}

function internalNumber(row) {
  return "NK-" + row.registration_year + "-" + row.ledger_sequence.padStart(6, "0");
}

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function field(body, name, max, required = false) {
  const raw = body[name];
  if (!required && raw === undefined) return "";
  if (typeof raw !== "string" || raw.trim().length > max || (required && !raw.trim())) {
    throw new RequestError(400, "请检查必填项和内容长度。");
  }
  return raw.trim();
}

function occurredAt(body, required) {
  const value = field(body, "occurredAt", 16, required);
  if (!value) return null;
  const parsed = new Date(value + ":00Z");
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value) || value.slice(0, 4) < "1000" ||
      !Number.isFinite(+parsed) || parsed.toISOString().slice(0, 16) !== value) {
    throw new RequestError(400, "请填写有效的发生时间。");
  }
  return value.replace("T", " ") + ":00";
}

async function transaction(pool, work) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await work(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback().catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
}

async function loadTicket(connection, receipt, staff = false) {
  // Acquire a consistent view of the record and its timeline with one InnoDB transaction.
  const [[row]] = await connection.execute(`
    SELECT f.*, DATE_FORMAT(f.occurred_at, '%Y-%m-%dT%H:%i') AS occurred_text,
      YEAR(f.created_at + INTERVAL 8 HOUR) AS registration_year, CAST(f.id AS CHAR) AS ledger_sequence,
      suggested.name AS suggested, first.name AS first_name,
      current_dept.name AS current_name, assisting.name AS assisting,
      suggested_assisting.name AS suggested_assisting
    FROM feedback f
    LEFT JOIN departments suggested ON suggested.id = f.suggested_department_id
    LEFT JOIN departments first ON first.id = f.first_department_id
    LEFT JOIN departments current_dept ON current_dept.id = f.current_department_id
    LEFT JOIN departments assisting ON assisting.id = f.assisting_department_id
    LEFT JOIN departments suggested_assisting ON suggested_assisting.id = f.suggested_assisting_department_id
    WHERE f.receipt = ?`, [receipt]);
  if (!row) throw new RequestError(404, "未找到这条反馈，请核对回执上的完整编号。");
  const [history] = await connection.execute(`
    SELECT status, occurred_at AS at, ${staff ? "internal_note" : "public_note"} AS note
    FROM feedback_events WHERE feedback_id = ? ORDER BY id`, [row.id]);
  return {
    id: row.receipt, category: row.category, campus: row.campus, subject: row.title,
    description: row.description, location: row.location, occurredAt: row.occurred_text,
    fields: row.topic ? { [row.category === "repair" ? "equipment" : "topic"]: row.topic } : {},
    status: row.status, estimate: row.estimate, reply: row.reply, history,
    ...(staff && {
      source: row.source, department: row.current_name || "", first: row.first_name || "",
      suggested: row.suggested || "", suggestedAssisting: row.suggested_assisting || "",
      coordination: row.assisting || "", version: row.version, internalNumber: internalNumber(row),
      routingRuleId: row.routing_rule_id, routingReason: row.routing_reason
    })
  };
}

async function issueReceipt(connection, category, departmentCode) {
  const [[clock]] = await connection.query(`
    SELECT UTC_TIMESTAMP(3) AS registered_at,
      DATE_FORMAT(UTC_TIMESTAMP(3) + INTERVAL 8 HOUR, '%m%d') AS month_day`);
  const prefix = [categoryCodes.get(category), departmentCode, clock.month_day].join("-");
  await connection.execute(`
    INSERT INTO receipt_seq (prefix, next_val) VALUES (?, LAST_INSERT_ID(1))
    ON DUPLICATE KEY UPDATE next_val = LAST_INSERT_ID(next_val + 1)`, [prefix]);
  const [[row]] = await connection.query("SELECT LAST_INSERT_ID() AS serial");
  const serial = Number(row.serial);
  if (!Number.isSafeInteger(serial) || serial < 1 || serial > 999999) {
    throw new RequestError(503, "该号段已用完，请联系馆员。");
  }
  return { receipt: prefix + "-" + String(serial).padStart(6, "0"), registeredAt: clock.registered_at };
}

async function addFeedback(connection, body, intake) {
  const category = field(body, "category", 20, true);
  const campus = field(body, "campus", 20, true);
  const source = intake ? field(body, "source", 20, true) : "网页表单";
  if (!categoryCodes.has(category) || !campuses.includes(campus) || (!intake && campus === "unknown") ||
      (intake && !channels.includes(source))) {
    throw new RequestError(400, "请检查事项类型、馆区和来源渠道。");
  }
  const description = field(body, "description", 500, true);
  const topic = field(body, "topic", 60);
  const location = field(body, "location", 80);
  const time = occurredAt(body, !intake);
  const words = Array.from(description.replace(/\s+/g, " "));
  const title = words.slice(0, 32).join("") + (words.length > 32 ? "…" : "");
  const [[rule]] = await connection.execute(`
    SELECT r.id, r.campus, r.topic, r.reason, r.first_department_id, r.assisting_department_id, d.receipt_code
    FROM routing_rules r JOIN departments d ON d.id = r.first_department_id
    WHERE r.category = ? AND r.campus IN ('', ?) AND r.topic IN ('', ?)
    ORDER BY (r.topic <> '') DESC, (r.campus <> '') DESC LIMIT 1`, [category, campus, topic]);
  const reason = rule?.reason || (rule ?
    (rule.topic ? "已匹配细分事项「" + rule.topic + "」。" :
      rule.campus ? "按所选馆区的默认规则受理。" : "按该类事项的通用规则受理。") :
    "本条反馈未匹配到规则，请馆员核对后分派。");
  const departmentCode = /^[A-Z0-9]{2}$/.test(rule?.receipt_code || "") ? rule.receipt_code : "X0";
  const { receipt, registeredAt } = await issueReceipt(connection, category, departmentCode);
  const code = Array.from(randomBytes(10), byte => queryCodeAlphabet[byte & 31]).join("");
  const [result] = await connection.execute(`
    INSERT INTO feedback (receipt, category, campus, source, title, description, topic, location,
      occurred_at, created_at, suggested_department_id, suggested_assisting_department_id,
      routing_rule_id, routing_reason, query_code_hash)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  [receipt, category, campus, source, title, description, topic, location, time, registeredAt,
    rule?.first_department_id ?? null, rule?.assisting_department_id ?? null, rule?.id ?? null, reason,
    queryCodeHash(receipt, code)]);
  await connection.execute(`
    INSERT INTO feedback_events (feedback_id, status, internal_note, public_note)
    VALUES (?, 'accepted', ?, '已收到您的反馈。')`, [result.insertId, source + "已登记，等待馆员分派。"]);
  const ticket = await loadTicket(connection, receipt, intake);
  return { ...ticket, queryCode: code.match(/.{1,4}/g).join("-") };
}

async function loadReaderTicket(connection, receipt, suppliedCode) {
  if (structuredReceiptPattern.test(compactCode(receipt))) {
    const code = normalizeQueryCode(suppliedCode);
    if (!code) throw new RequestError(400, "请输入回执上的查询码。");
    const [[verification]] = await connection.execute(
      "SELECT query_code_hash FROM feedback WHERE receipt = ?", [receipt]);
    const stored = verification?.query_code_hash;
    if (!timingSafeEqual(queryCodeHash(receipt, code), stored || unusedCodeHash) || !stored) {
      throw new RequestError(404, "回执号或查询码不匹配，请核对后重试。");
    }
  }
  return loadTicket(connection, receipt);
}

async function departmentId(connection, name) {
  const [[department]] = await connection.execute("SELECT id FROM departments WHERE name = ?", [name]);
  if (!department) throw new RequestError(400, "请选择有效的部门。");
  return department.id;
}

async function updateFeedback(connection, receipt, body) {
  const [[current]] = await connection.execute("SELECT * FROM feedback WHERE receipt = ? FOR UPDATE", [receipt]);
  if (!current) throw new RequestError(404, "未找到这条反馈。");
  if (current.version !== body.version) throw new RequestError(409, "这条反馈已被更新，请刷新列表后再操作。");
  if (current.status === "closed") throw new RequestError(409, "这条反馈已办结。");

  let { current_department_id: assigned, first_department_id: first, assisting_department_id: assisting,
    status, estimate, reply } = current;
  let note;
  let publicNote;
  if (body.action === "assign") {
    const department = field(body, "department", 60, true);
    assigned = await departmentId(connection, department);
    if (assigned === current.current_department_id) throw new RequestError(400, "当前办理部门已是所选部门。");
    if (assigned === assisting) assisting = null;
    first ??= assigned;
    status = "processing";
    note = (current.current_department_id ? "已转办至" : "已分派给") + department + "。";
    publicNote = "馆员已分派这条反馈，正在处理。";
  } else if (body.action === "update") {
    if (!assigned) throw new RequestError(400, "请先分派办理部门。");
    status = field(body, "status", 15, true);
    if (!statuses.includes(status) || status === "accepted") throw new RequestError(400, "请选择办理状态。");
    estimate = field(body, "estimate", 100);
    reply = field(body, "reply", 500);
    if (status === "closed" && !reply) throw new RequestError(400, "请填写办理结果后再办结。");
    const assistingName = field(body, "assisting", 60);
    assisting = assistingName ? await departmentId(connection, assistingName) : null;
    if (assisting === assigned) throw new RequestError(400, "请为协同办理选择其他部门。");
    if (status === current.status && estimate === current.estimate && reply === current.reply &&
        assisting === current.assisting_department_id) {
      throw new RequestError(400, "请先修改办理状态、协同部门、预计周期或回复。");
    }
    publicNote = {
      processing: "馆员已更新办理进展。", coordinating: "馆员正在协调相关单位处理。",
      closed: "馆员已发布办理结果。"
    }[status];
    note = publicNote + (assistingName ? " 协同部门为" + assistingName + "。" : "");
  } else {
    throw new RequestError(400, "请选择分派或更新办理进度。");
  }
  await connection.execute(`
    UPDATE feedback SET current_department_id = ?, first_department_id = ?, assisting_department_id = ?,
      status = ?, estimate = ?, reply = ?, version = version + 1 WHERE id = ?`,
  [assigned, first, assisting, status, estimate, reply, current.id]);
  await connection.execute(`
    INSERT INTO feedback_events (feedback_id, status, from_department_id, to_department_id, internal_note, public_note)
    VALUES (?, ?, ?, ?, ?, ?)`, [current.id, status, current.current_department_id, assigned, note, publicNote]);
  return loadTicket(connection, receipt, true);
}

const webHost = "127.0.0.1";

function phoneNetwork() {
  const requested = process.env.WEB_LAN_IP;
  if (!requested) return null;
  const privateAddress = /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/;
  const addresses = Object.values(networkInterfaces()).flat().filter(info =>
    info.family === "IPv4" && !info.internal && info.cidr && privateAddress.test(info.address));
  const selected = requested === "auto" && addresses.length === 1 ? addresses[0] :
    addresses.find(info => info.address === requested);
  if (!selected) {
    const available = addresses.map(info => info.address).join("、") || "无";
    throw new Error("请连接 Wi-Fi 或开启电脑热点，然后选择 WEB_LAN_IP。可用 IPv4 地址：" + available);
  }
  const clients = new BlockList();
  clients.addSubnet(selected.address, Number(selected.cidr.split("/")[1]), "ipv4");
  return { host: selected.address, clients };
}

function phoneInvitation(url) {
  if (!url) return "";
  const qr = require("qrcode-generator")(0, "M");
  qr.addData(url);
  qr.make();
  return `
    <button type="button" id="phone-invite" class="header-tool"
            aria-haspopup="dialog" aria-controls="phone-dialog">
      <svg class="ui-icon" aria-hidden="true"><use href="#ui-qr"/></svg>手机扫码
    </button>
    <dialog id="phone-dialog" class="service-dialog invite" aria-labelledby="phone-title">
      <div class="dialog-head">
        <h2 id="phone-title">扫码提交反馈</h2>
        <button type="button" class="dismiss" aria-label="关闭" data-dismiss>×</button>
      </div>
      <p>请先连接与电脑相同的 Wi-Fi 或热点。</p>
      <img class="phone-qr" src="${qr.createDataURL(10, 40)}" alt="手机读者反馈入口二维码">
      <code id="phone-url">${url}</code>
      <button class="button" type="button" id="copy-phone-url">复制手机网址</button>
      <p class="status-line" role="status" id="phone-copy-note"></p>
    </dialog>`;
}

function livePage(template, audience, readerUrl, phoneAccess, phoneUrl) {
  function removeSection(html, name) {
    return html.replace(new RegExp("<!-- " + name + ":start -->[\\s\\S]*?<!-- " + name + ":end -->"), "");
  }
  const html = template.replace('data-storage="memory"', 'data-storage="mysql"')
    .replace("connect-src 'none'", "connect-src 'self'")
    .replace("本页体验 · 请勿填写真实个人信息，刷新即清除本页记录。", "本机环境 · 请勿填写真实个人信息。");
  if (audience === "reader") {
    const readerPage = ["demo-nav", "staff-content", "staff-hero"].reduce(removeSection, html);
    return phoneAccess ? readerPage
      .replace('data-storage="mysql"', 'data-storage="mysql" data-phone-access="true"')
      .replace("本机环境 · 请勿填写真实个人信息。", "手机联机试用 · 请勿填写真实个人信息。") : readerPage;
  }
  return ["reader-nav", "reader-content", "reader-hero"].reduce(removeSection, html)
    .replace("script-src 'unsafe-inline'", "script-src 'self' 'unsafe-inline'")
    .replace("style-src 'unsafe-inline'", "style-src 'self' 'unsafe-inline'")
    .replace("</head>", '  <link rel="stylesheet" href="/staff-dashboard.css">\n  <link rel="stylesheet" href="/staff-workflow.css">\n</head>')
    .replace("<!-- dashboard-script -->", '<script src="/staff-dashboard.js"></script>\n  <script src="/staff-workflow.js"></script>')
    .replace("<!-- phone-invitation -->", () => phoneInvitation(phoneUrl))
    .replace('data-storage="mysql"', 'data-storage="mysql" data-reader-url="' + readerUrl + '"')
    .replace("<title>读者反馈", "<title>馆员工作台")
    .replace(">读者反馈</h1>", ">馆员工作台</h1>")
    .replace('<span aria-current="page">读者反馈</span>', '<span aria-current="page">馆员工作台</span>')
    .replace('class="hero-staff" hidden', 'class="hero-staff"')
    .replace("跳到读者反馈", "跳到馆员工作台")
    .replace('id="view-staff" aria-labelledby="staff-heading" hidden', 'id="view-staff" aria-labelledby="staff-heading"');
}

function createApp({ pool, port, host, clients, html, audience, recoverLocalDatabase }) {
  const app = express();
  app.disable("x-powered-by");
  const allowedHosts = [host + ":" + port];
  if (!clients) allowedHosts.push("localhost:" + port);
  const allowedOrigins = allowedHosts.map(name => "http://" + name);
  app.use((req, res, next) => {
    const origin = req.get("Origin");
    if (!allowedHosts.includes(req.get("Host")) || (origin && !allowedOrigins.includes(origin)) ||
        (clients && !clients.check(req.socket.remoteAddress, "ipv4"))) {
      return res.status(403).json({ error: "请从启动时显示的反馈网址打开。" });
    }
    res.set("Cache-Control", "no-store");
    next();
  });
  app.use(express.json({ limit: "24kb" }));
  app.get("/", (_req, res) => res.type("html").send(html));
  app.get("/index.html", (_req, res) => res.type("html").send(html));
  if (audience === "staff") {
    for (const asset of ["staff-dashboard.js", "staff-dashboard.css", "staff-workflow.js", "staff-workflow.css"]) {
      app.get("/" + asset, (_req, res) => res.sendFile(path.join(__dirname, asset)));
    }
  }
  app.use("/api", (req, _res, next) => {
    if ((req.method === "POST" || req.method === "PATCH") &&
        (!req.is("application/json") || !req.body || Array.isArray(req.body))) {
      return next(new RequestError(400, "请提交表单数据。"));
    }
    next();
  });
  app.param("receipt", (req, _res, next, value) => {
    const receipt = normalizeReceipt(value);
    if (!receipt) return next(new RequestError(404, "请核对回执上的完整编号。"));
    req.params.receipt = receipt;
    next();
  });
  if (audience === "reader") registerReaderRoutes(app, pool, Boolean(clients));
  else registerStaffRoutes(app, pool);
  app.use("/api", (_req, res) => res.status(404).json({ error: "此入口没有这项服务。" }));
  app.use((error, _req, res, _next) => {
    if (error instanceof RequestError) return res.status(error.status).json({ error: error.message });
    if (error.status === 400 || error.status === 413) {
      return res.status(error.status).json({ error: "表单内容无效或过长。" });
    }
    if (recoverLocalDatabase && ["ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "PROTOCOL_CONNECTION_LOST"].includes(error.code)) {
      recoverLocalDatabase();
    }
    console.error(error.code || error.name);
    res.status(503).json({ error: "暂时无法连接反馈台账，请稍后重试。" });
  });
  return app;
}

function registerReaderRoutes(app, pool, phoneAccess) {
  app.post("/api/feedback", async (req, res) => res.status(201).json(
    await transaction(pool, connection => addFeedback(connection, req.body, false))));
  app.get("/api/feedback/:receipt", async (req, res) => {
    const receipt = req.params.receipt;
    if (phoneAccess && !structuredReceiptPattern.test(compactCode(receipt))) {
      throw new RequestError(404, "手机试用入口请使用新回执上的反馈编号和查询码。");
    }
    res.json(await transaction(pool, connection =>
      loadReaderTicket(connection, receipt, req.get("X-Feedback-Query-Code"))));
  });
}

function registerStaffRoutes(app, pool) {
  app.get("/api/staff/feedback", async (_req, res) => {
    const [tickets] = await pool.query(`
      SELECT f.receipt AS id, f.title AS subject, f.category, f.status, f.version, d.name AS department,
        f.created_at AS createdAt, YEAR(f.created_at + INTERVAL 8 HOUR) AS registration_year,
        CAST(f.id AS CHAR) AS ledger_sequence
      FROM feedback f LEFT JOIN departments d ON d.id = f.current_department_id
      ORDER BY f.status = 'closed', f.current_department_id IS NOT NULL, f.id DESC`);
    res.json(tickets.map(({ registration_year, ledger_sequence, ...ticket }) => ({
      ...ticket, internalNumber: internalNumber({ registration_year, ledger_sequence })
    })));
  });
  app.get("/api/staff/departments", async (_req, res) => {
    const [departments] = await pool.query("SELECT name, responsibility, receipt_code AS receiptCode FROM departments ORDER BY id");
    const [rules] = await pool.query(`
      SELECT r.id, r.category, r.campus, r.topic, r.reason, d.name AS first, a.name AS assisting
      FROM routing_rules r JOIN departments d ON d.id = r.first_department_id
      LEFT JOIN departments a ON a.id = r.assisting_department_id ORDER BY r.id`);
    res.json({ departments, rules });
  });
  app.post("/api/staff/feedback", async (req, res) => res.status(201).json(
    await transaction(pool, connection => addFeedback(connection, req.body, true))));
  app.get("/api/staff/feedback/:receipt", async (req, res) => res.json(
    await transaction(pool, connection => loadTicket(connection, req.params.receipt, true))));
  app.patch("/api/staff/feedback/:receipt", async (req, res) => res.json(
    await transaction(pool, connection => updateFeedback(connection, req.params.receipt, req.body))));
}

async function start(options, recoverLocalDatabase) {
  const readerPort = Number(process.env.WEB_PORT || 8787);
  const staffPort = Number(process.env.STAFF_PORT || 8788);
  if (readerPort === staffPort || ![readerPort, staffPort].every(port => Number.isInteger(port) && port > 0 && port <= 65535)) {
    throw new Error("WEB_PORT 和 STAFF_PORT 必须是不同的有效端口。");
  }
  const template = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const readerUrl = "http://" + webHost + ":" + readerPort;
  const phone = phoneNetwork();
  const phoneUrl = phone ? "http://" + phone.host + ":" + readerPort + "/" : "";
  const pool = mysql.createPool({
    ...options, timezone: "Z", charset: "utf8mb4", connectionLimit: 5, connectTimeout: 5000
  });
  pool.on("connection", connection => connection.query("SET time_zone = '+00:00'"));
  const listeners = [];
  try {
    await pool.query("SELECT 1 FROM feedback LIMIT 1");
    const sites = [
      { audience: "reader", host: webHost, port: readerPort },
      { audience: "staff", host: webHost, port: staffPort }
    ];
    if (phone) sites.push({ audience: "reader", ...phone, port: readerPort });
    for (const { audience, host, port, clients } of sites) {
      const html = livePage(template, audience, readerUrl, Boolean(clients), phoneUrl);
      const app = createApp({ pool, port, host, clients, html, audience, recoverLocalDatabase });
      const server = await new Promise((resolve, reject) => {
        const listener = app.listen(port, host, error => error ? reject(error) : resolve(listener));
      });
      listeners.push(server);
    }
  } catch (error) {
    for (const server of listeners) server.close();
    await pool.end();
    throw error;
  }
  console.log("读者反馈已启动 " + readerUrl);
  console.log("馆员工作台已启动 http://" + webHost + ":" + staffPort);
  if (phoneUrl) console.log("手机反馈入口（连接同一网络） " + phoneUrl);
  return listeners;
}

module.exports = { start };

if (require.main === module) {
  start({
    host: process.env.DB_HOST || "127.0.0.1",
    port: Number(process.env.DB_PORT || 3306),
    database: process.env.DB_NAME || "nankai_feedback_demo",
    user: process.env.DB_USER || "nankai_feedback_app",
    password: process.env.DB_PASSWORD,
    ssl: process.env.DB_SSL_CA ? { ca: fs.readFileSync(process.env.DB_SSL_CA) } : undefined
  }).catch(error => {
    console.error("启动失败（" + (error.code || error.name) + "）。请检查 MySQL 连接设置和库表。");
    process.exit(1);
  });
}
