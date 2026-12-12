const { readFile } = require("node:fs/promises");
const path = require("node:path");

async function setupDatabase(connection) {
  const schema = await readFile(path.join(__dirname, "schema.sql"), "utf8");
  const pilotRules = await readFile(path.join(__dirname, "pilot-rules.sql"), "utf8");

  // Older installations need the column before schema.sql backfills the default department codes.
  const [departmentTables] = await connection.query("SHOW TABLES LIKE 'departments'");
  if (departmentTables.length) {
    const [departmentColumns] = await connection.query("SHOW COLUMNS FROM departments");
    if (!departmentColumns.some(column => column.Field === "receipt_code")) {
      await connection.query(`
        ALTER TABLE departments ADD COLUMN receipt_code CHAR(2) CHARACTER SET ascii COLLATE ascii_bin NULL,
          ADD UNIQUE KEY uq_departments_receipt_code (receipt_code)`);
    }
  }
  await connection.query(schema);

  // Existing demo databases gain the fields in place. Older receipts keep a null query-code hash.
  const [ruleColumns] = await connection.query("SHOW COLUMNS FROM routing_rules");
  if (!ruleColumns.some(column => column.Field === "reason")) {
    await connection.query("ALTER TABLE routing_rules ADD COLUMN reason VARCHAR(240) NOT NULL DEFAULT ''");
  }
  const [feedbackColumns] = await connection.query("SHOW COLUMNS FROM feedback");
  const existing = new Set(feedbackColumns.map(column => column.Field));
  const changes = [];
  if (!existing.has("routing_rule_id")) {
    changes.push("ADD COLUMN routing_rule_id SMALLINT UNSIGNED NULL",
      "ADD CONSTRAINT fk_feedback_routing_rule FOREIGN KEY (routing_rule_id) REFERENCES routing_rules(id)");
  }
  if (!existing.has("routing_reason")) {
    changes.push("ADD COLUMN routing_reason VARCHAR(240) NOT NULL DEFAULT ''");
  }
  if (!existing.has("query_code_hash")) {
    changes.push("ADD COLUMN query_code_hash BINARY(32) NULL");
  }
  if (changes.length) await connection.query("ALTER TABLE feedback " + changes.join(", "));
  await connection.query(pilotRules);
}

module.exports = { setupDatabase };
