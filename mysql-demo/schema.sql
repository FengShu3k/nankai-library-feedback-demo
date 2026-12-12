CREATE TABLE IF NOT EXISTS departments (
  id SMALLINT UNSIGNED PRIMARY KEY,
  name VARCHAR(60) NOT NULL UNIQUE,
  responsibility VARCHAR(180) NOT NULL,
  receipt_code CHAR(2) CHARACTER SET ascii COLLATE ascii_bin NULL,
  UNIQUE KEY uq_departments_receipt_code (receipt_code)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS routing_rules (
  id SMALLINT UNSIGNED PRIMARY KEY,
  category VARCHAR(20) NOT NULL,
  campus VARCHAR(20) NOT NULL DEFAULT '',
  topic VARCHAR(60) NOT NULL DEFAULT '',
  first_department_id SMALLINT UNSIGNED NOT NULL,
  assisting_department_id SMALLINT UNSIGNED NULL,
  reason VARCHAR(240) NOT NULL DEFAULT '',
  UNIQUE (category, campus, topic),
  FOREIGN KEY (first_department_id) REFERENCES departments(id),
  FOREIGN KEY (assisting_department_id) REFERENCES departments(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS feedback (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  receipt VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
  query_code_hash BINARY(32) NULL,
  category VARCHAR(20) NOT NULL,
  campus VARCHAR(20) NOT NULL,
  source VARCHAR(20) NOT NULL,
  title VARCHAR(100) NOT NULL,
  description VARCHAR(1000) NOT NULL,
  topic VARCHAR(60) NOT NULL DEFAULT '',
  location VARCHAR(80) NOT NULL DEFAULT '',
  occurred_at DATETIME NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  status ENUM('accepted','processing','coordinating','closed') NOT NULL DEFAULT 'accepted',
  routing_rule_id SMALLINT UNSIGNED NULL,
  routing_reason VARCHAR(240) NOT NULL DEFAULT '',
  suggested_department_id SMALLINT UNSIGNED NULL,
  suggested_assisting_department_id SMALLINT UNSIGNED NULL,
  first_department_id SMALLINT UNSIGNED NULL,
  current_department_id SMALLINT UNSIGNED NULL,
  assisting_department_id SMALLINT UNSIGNED NULL,
  estimate VARCHAR(100) NOT NULL DEFAULT '',
  reply VARCHAR(500) NOT NULL DEFAULT '',
  version INT UNSIGNED NOT NULL DEFAULT 1,
  CONSTRAINT fk_feedback_routing_rule FOREIGN KEY (routing_rule_id) REFERENCES routing_rules(id),
  FOREIGN KEY (suggested_department_id) REFERENCES departments(id),
  FOREIGN KEY (suggested_assisting_department_id) REFERENCES departments(id),
  FOREIGN KEY (first_department_id) REFERENCES departments(id),
  FOREIGN KEY (current_department_id) REFERENCES departments(id),
  FOREIGN KEY (assisting_department_id) REFERENCES departments(id),
  INDEX (current_department_id, status, created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS receipt_seq (
  prefix CHAR(10) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  next_val INT UNSIGNED NOT NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS feedback_events (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  feedback_id BIGINT UNSIGNED NOT NULL,
  occurred_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  status ENUM('accepted','processing','coordinating','closed') NOT NULL,
  from_department_id SMALLINT UNSIGNED NULL,
  to_department_id SMALLINT UNSIGNED NULL,
  internal_note VARCHAR(500) NOT NULL,
  public_note VARCHAR(240) NOT NULL,
  FOREIGN KEY (feedback_id) REFERENCES feedback(id),
  FOREIGN KEY (from_department_id) REFERENCES departments(id),
  FOREIGN KEY (to_department_id) REFERENCES departments(id),
  INDEX (feedback_id, id)
) ENGINE=InnoDB;

INSERT IGNORE INTO departments (id, name, responsibility) VALUES
  (1, '读者服务一部', '中心馆借阅、入馆与座位预约咨询'),
  (2, '读者服务二部', '逸夫馆借阅、入馆与座位预约咨询'),
  (3, '读者服务岗', '馆区待核实和一般读者服务事项'),
  (4, '资源建设部', '馆藏资源建设与荐购相关事项'),
  (5, '网络技术部', '网络、自助设备及数据库访问故障排查'),
  (6, '信息咨询部', '资源检索咨询及数据库资源可用性核实'),
  (7, '馆舍设施联络岗', '核实馆内设备故障，联系维修'),
  (8, '综合办公室', '协调跨馆、馆外事项及归口争议');

UPDATE departments AS dept
JOIN (
  SELECT 1 AS id, 'R1' AS code
  UNION ALL SELECT 2, 'R2'
  UNION ALL SELECT 3, 'R0'
  UNION ALL SELECT 4, 'ZY'
  UNION ALL SELECT 5, 'WJ'
  UNION ALL SELECT 6, 'XX'
  UNION ALL SELECT 7, 'SS'
  UNION ALL SELECT 8, 'BG'
) AS seed_codes ON seed_codes.id = dept.id
LEFT JOIN departments AS assigned
  ON assigned.receipt_code = CONVERT(seed_codes.code USING ascii) COLLATE ascii_bin
SET dept.receipt_code = seed_codes.code
WHERE dept.receipt_code IS NULL AND assigned.id IS NULL;

INSERT IGNORE INTO routing_rules
  (id, category, campus, topic, first_department_id, assisting_department_id) VALUES
  (1, 'consultation', 'jinnan', '', 1, NULL),
  (2, 'consultation', 'balitai', '', 2, NULL),
  (3, 'consultation', '', '', 3, NULL),
  (4, 'consultation', '', '数据库访问故障', 5, 6),
  (5, 'consultation', '', '资源使用与检索', 6, NULL),
  (6, 'consultation', 'jinnan', '开放时间与空间预约', 1, 5),
  (7, 'consultation', 'balitai', '开放时间与空间预约', 2, 5),
  (8, 'suggestion', 'jinnan', '', 1, NULL),
  (9, 'suggestion', 'balitai', '', 2, NULL),
  (10, 'suggestion', '', '', 3, NULL),
  (11, 'suggestion', '', '馆藏资源', 4, NULL),
  (12, 'repair', '', '', 7, NULL),
  (13, 'repair', '', '网络 / 自助设备', 5, NULL),
  (14, 'complaint', 'jinnan', '', 1, NULL),
  (15, 'complaint', 'balitai', '', 2, NULL),
  (16, 'complaint', '', '', 3, NULL);

INSERT IGNORE INTO feedback
  (receipt, category, campus, source, title, description, topic, location, occurred_at, created_at,
   status, suggested_department_id, first_department_id, current_department_id, reply)
VALUES
  ('DEMO-0001', 'repair', 'jinnan', '网页表单', '中心馆三楼东区阅读灯不亮',
   '三楼东区 E12 座位旁的阅读灯无法开启。', '照明 / 电源', '三楼东区 E12 座位旁',
   '2026-11-25 08:55:00', '2026-11-25 01:10:00', 'closed', 7, 7, 7,
   '已更换阅读灯并完成现场测试，该座位照明已恢复。');

INSERT INTO feedback_events (feedback_id, occurred_at, status, to_department_id, internal_note, public_note)
SELECT id, '2026-11-25 01:10:00', 'accepted', NULL, '网页登记', '已收到您的反馈。'
FROM feedback WHERE receipt = 'DEMO-0001'
  AND NOT EXISTS (SELECT 1 FROM feedback_events WHERE feedback_id = feedback.id);

INSERT INTO feedback_events (feedback_id, occurred_at, status, to_department_id, internal_note, public_note)
SELECT id, '2026-11-26 06:20:00', 'closed', 7, '现场测试完成', '维修已完成，馆员已发布办理结果。'
FROM feedback WHERE receipt = 'DEMO-0001'
  AND NOT EXISTS (SELECT 1 FROM feedback_events WHERE feedback_id = feedback.id AND status = 'closed');

INSERT IGNORE INTO feedback
  (receipt, category, campus, source, title, description, topic, suggested_department_id,
   suggested_assisting_department_id)
VALUES
  ('DEMO-0002', 'consultation', 'online', '邮件', '校外访问数据库提示登录失败',
   '读者在校外按说明登录，进入数据库后提示认证失败。', '数据库访问故障', 5, 6);

INSERT INTO feedback_events (feedback_id, status, internal_note, public_note)
SELECT id, 'accepted', '馆员已补录邮件反馈，等待分派。', '已收到您的反馈。'
FROM feedback WHERE receipt = 'DEMO-0002'
  AND NOT EXISTS (SELECT 1 FROM feedback_events WHERE feedback_id = feedback.id);
