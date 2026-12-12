const { spawn, spawnSync } = require("node:child_process");
const { createHash, randomBytes } = require("node:crypto");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const readline = require("node:readline");
const { setTimeout: delay } = require("node:timers/promises");
const mysql = require("mysql2/promise");
const { setupDatabase } = require("./database-setup");

const instanceId = createHash("sha256").update(__dirname).digest("hex").slice(0, 10);
const directory = process.env.DEMO_DATA_DIR ? path.resolve(process.env.DEMO_DATA_DIR) :
  path.join(process.env.LOCALAPPDATA || os.homedir(), "nankai-feedback-demo", instanceId);
const data = path.join(directory, "data");
const log = path.join(directory, "mysql.log");
const settingsFile = path.join(directory, "instance.json");
const initFile = path.join(directory, "init.sql");
const host = "127.0.0.1";
const database = "nankai_feedback_demo";
const user = "nankai_feedback_app";
const workbenchUser = "nankai_feedback_view";
const binary = process.env.DEMO_MYSQLD || "mysqld";

function workbenchPassword() {
  const credentialsFile = path.join(directory, "workbench.json");
  if (!fs.existsSync(credentialsFile)) {
    try {
      fs.writeFileSync(credentialsFile, JSON.stringify({ password: randomBytes(24).toString("hex") }),
        { flag: "wx", mode: 0o600 });
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
  }
  const { password } = JSON.parse(fs.readFileSync(credentialsFile, "utf8"));
  if (!/^[a-f0-9]{48}$/.test(password)) throw new Error("Workbench 本机凭据文件格式不正确。");
  return password;
}

function openWorkbench(connection) {
  const installPath = path.join(process.env.ProgramFiles || "C:\\Program Files",
    "MySQL", "MySQL Workbench 8.0", "MySQLWorkbench.exe");
  if (!fs.existsSync(installPath)) throw new Error("未找到 MySQL Workbench，请用上面的地址手动连接。");
  const script = path.join(__dirname, "workbench-queries.sql");
  return new Promise((resolve, reject) => {
    const processHandle = spawn(installPath, ["--query", connection, "--script", script],
      { stdio: "ignore" });
    processHandle.once("error", reject);
    processHandle.once("spawn", () => {
      processHandle.unref();
      resolve();
    });
  });
}

function reserveWorkbenchWindow() {
  // Windows releases the pipe automatically if the helper is closed.
  const instance = createHash("sha256").update(directory.toLowerCase()).digest("hex").slice(0, 16);
  const pipe = "\\\\.\\pipe\\nankai-feedback-workbench-" + instance;
  return new Promise((resolve, reject) => {
    const marker = net.createServer(socket => socket.destroy());
    marker.once("error", error => {
      if (error.code === "EADDRINUSE") resolve(null);
      else reject(error);
    });
    marker.listen(pipe, () => {
      marker.unref();
      resolve(marker);
    });
  });
}

async function keepWorkbenchReady(settings, base, password) {
  const pool = mysql.createPool({
    host, port: settings.port, user: workbenchUser, password,
    ssl: { ca: fs.readFileSync(path.join(data, "ca.pem")) },
    connectionLimit: 1, connectTimeout: 2000
  });
  let check;
  async function checkConnection() {
    try {
      await pool.query("SELECT 1");
    } catch (error) {
      if (!["ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "PROTOCOL_CONNECTION_LOST"].includes(error.code)) {
        console.error("Workbench 数据库连通性检查失败（" + error.code + "）。");
        return;
      }
      try {
        const admin = await connectOrStart(settings, base);
        await admin.end();
      } catch (failure) {
        console.error("Workbench 数据库重连失败。", failure.message);
      }
    }
  }
  const timer = setInterval(() => {
    check ??= checkConnection().finally(() => { check = null; });
  }, 5000);
  const terminal = readline.createInterface({ input: process.stdin, output: process.stdout });
  console.log("使用 Workbench 时请保留此窗口。输入 P 后按回车可查看本机连接密码，输入 Q 可退出此窗口。");
  try {
    for await (const input of terminal) {
      const command = input.trim().toLowerCase();
      if (command === "q") break;
      if (command === "p") console.log("连接密码  " + password);
    }
  } finally {
    terminal.close();
    clearInterval(timer);
    await check;
    await pool.end();
  }
}

async function connect(settings) {
  const caFile = path.join(data, "ca.pem");
  return mysql.createConnection({
    host, port: settings.port, user: "root", password: settings.adminPassword,
    connectTimeout: 1000, multipleStatements: true, timezone: "Z",
    ...(fs.existsSync(caFile) && { ssl: { ca: fs.readFileSync(caFile) } })
  });
}

async function connectOrStart(settings, base) {
  let admin;
  try {
    admin = await connect(settings);
  } catch (error) {
    if (error.code !== "ECONNREFUSED") throw new Error("演示 MySQL 端口已被占用或当前实例无法登录，请查看 " + log);
  }
  if (!admin) {
    const options = [...base, "--port=" + settings.port, "--bind-address=" + host, "--mysqlx=OFF"];
    if (fs.existsSync(initFile)) options.push("--init-file=" + initFile);
    const processHandle = spawn(binary, options, { detached: true, stdio: "ignore", windowsHide: true });
    let stopped = false;
    processHandle.once("error", () => { stopped = true; });
    processHandle.once("exit", () => { stopped = true; });
    processHandle.unref();
    for (let attempt = 0; !stopped && !admin && attempt < 60; attempt++) {
      await delay(500);
      try {
        admin = await connect(settings);
      } catch (error) {
        if (error.code !== "ECONNREFUSED") break;
      }
    }
    if (!admin) throw new Error("独立 MySQL 实例无法启动，日志位置为 " + log);
  }
  return admin;
}

async function main() {
  const workbenchMode = process.argv.includes("--workbench");
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  if (!fs.existsSync(settingsFile)) {
    fs.writeFileSync(settingsFile, JSON.stringify({
      port: Number(process.env.DEMO_MYSQL_PORT || 3307),
      adminPassword: randomBytes(24).toString("hex"),
      appPassword: randomBytes(24).toString("hex")
    }), { flag: "wx", mode: 0o600 });
  }
  const settings = JSON.parse(fs.readFileSync(settingsFile, "utf8"));
  const base = ["--no-defaults", "--datadir=" + data, "--log-error=" + log];
  if (!fs.existsSync(path.join(data, "mysql"))) {
    const init = spawnSync(binary, [...base, "--initialize-insecure"], { windowsHide: true });
    if (init.error) throw new Error("找不到 mysqld。请将 MySQL Server 的 bin 目录加入 PATH。");
    if (init.status !== 0) throw new Error("MySQL 初始化失败，日志位置为 " + log);
    fs.writeFileSync(initFile, "ALTER USER 'root'@'localhost' IDENTIFIED BY '" +
      settings.adminPassword + "';\n", { mode: 0o600 });
  }

  const admin = await connectOrStart(settings, base);
  let viewerPassword;
  try {
    const [[identity]] = await admin.query("SELECT @@datadir AS directory");
    if (path.resolve(identity.directory).toLowerCase() !== path.resolve(data).toLowerCase()) {
      throw new Error("MySQL 数据目录与演示实例不匹配。");
    }
    fs.rmSync(initFile, { force: true });
    await admin.query("SET time_zone = '+00:00'");
    await admin.query("CREATE DATABASE IF NOT EXISTS nankai_feedback_demo CHARACTER SET utf8mb4");
    await admin.query("USE nankai_feedback_demo");
    await setupDatabase(admin);
    if (workbenchMode) {
      viewerPassword = workbenchPassword();
      await admin.query("CREATE USER IF NOT EXISTS 'nankai_feedback_view'@'127.0.0.1' IDENTIFIED BY ? REQUIRE SSL",
        [viewerPassword]);
      await admin.query("GRANT SELECT, SHOW VIEW ON nankai_feedback_demo.* TO 'nankai_feedback_view'@'127.0.0.1'");
    } else {
      await admin.query("CREATE USER IF NOT EXISTS 'nankai_feedback_app'@'127.0.0.1' IDENTIFIED BY ?", [settings.appPassword]);
      await admin.query("GRANT SELECT, INSERT, UPDATE ON nankai_feedback_demo.* TO 'nankai_feedback_app'@'127.0.0.1'");
    }
  } finally {
    await admin.end();
  }

  if (workbenchMode) {
    const connection = workbenchUser + "@" + host + ":" + settings.port;
    console.log("Workbench 只读连接  " + connection);
    console.log("默认库  " + database);
    if (process.argv.includes("--show-password")) console.log("连接密码  " + viewerPassword);
    const openEditor = process.argv.includes("--open-workbench");
    if (openEditor) await openWorkbench(connection);
    if (openEditor || process.argv.includes("--keep-open")) {
      await keepWorkbenchReady(settings, base, viewerPassword);
    }
    return;
  }

  let recovery;
  function recoverLocalDatabase() {
    recovery ??= connectOrStart(settings, base)
      .then(connection => connection.end())
      .catch(error => console.error("演示 MySQL 重连失败。", error.message))
      .finally(() => { recovery = null; });
  }

  await require("./server").start({
    host, port: settings.port, database, user, password: settings.appPassword,
    ssl: { ca: fs.readFileSync(path.join(data, "ca.pem")) }
  }, recoverLocalDatabase);
}

async function run() {
  const openEditor = process.argv.includes("--open-workbench");
  const interactive = process.argv.includes("--workbench") && (openEditor || process.argv.includes("--keep-open"));
  if (!interactive || process.platform !== "win32") {
    await main();
    return;
  }
  const reservation = await reserveWorkbenchWindow();
  if (!reservation) {
    if (openEditor && fs.existsSync(settingsFile)) {
      const { port } = JSON.parse(fs.readFileSync(settingsFile, "utf8"));
      await openWorkbench(workbenchUser + "@" + host + ":" + port);
    }
    return;
  }
  try {
    await main();
  } finally {
    reservation.close();
  }
}

run().catch(error => {
  console.error(error.sql ? "演示数据库初始化失败（" + error.code + "）。" : error.message);
  process.exitCode = 1;
});
