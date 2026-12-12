-- 在 MySQL Workbench 打开本文件。先执行 USE，再选中想看的语句执行。
-- 直接执行整份脚本也可以，每条查询的结果分别显示在下方。
USE nankai_feedback_demo;

-- 看五张表和反馈主表的列。表之间的关系也可从下方的外键查询看到。
SHOW TABLES;
SHOW COLUMNS FROM feedback;

SELECT TABLE_NAME AS `来源表`,
       COLUMN_NAME AS `外键列`,
       REFERENCED_TABLE_NAME AS `关联表`,
       REFERENCED_COLUMN_NAME AS `关联列`
FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE
WHERE TABLE_SCHEMA = DATABASE()
  AND REFERENCED_TABLE_NAME IS NOT NULL
ORDER BY TABLE_NAME, COLUMN_NAME;

-- 1. 反馈总表。对照登记建议、实际首接和当前办理部门。
SELECT f.receipt AS `回执号`,
       f.title AS `反馈标题`,
       f.status AS `办理状态`,
       suggested.name AS `登记时建议首接`,
       first_department.name AS `实际首接`,
       COALESCE(current_department.name, '待分派') AS `当前办理部门`
FROM feedback AS f
LEFT JOIN departments AS suggested ON suggested.id = f.suggested_department_id
LEFT JOIN departments AS first_department ON first_department.id = f.first_department_id
LEFT JOIN departments AS current_department ON current_department.id = f.current_department_id
ORDER BY f.created_at DESC, f.id DESC
LIMIT 30;

-- 2. 从规则表关联部门表，查看是什么规则推荐了哪个部门。
SELECT r.id AS `规则号`,
       r.category AS `事项类型`,
       COALESCE(NULLIF(r.campus, ''), '全部馆区') AS `馆区`,
       COALESCE(NULLIF(r.topic, ''), '通用') AS `细分事项`,
       first_department.receipt_code AS `首接部门码`,
       first_department.name AS `建议首接`,
       assisting_department.name AS `建议协同`,
       r.reason AS `推荐依据`
FROM routing_rules AS r
JOIN departments AS first_department ON first_department.id = r.first_department_id
LEFT JOIN departments AS assisting_department ON assisting_department.id = r.assisting_department_id
ORDER BY r.id;

-- 3. 看一条反馈的办理时间线。把 DEMO-0001 换成自己的回执号即可查同样的记录。
SELECT f.receipt AS `回执号`,
       e.occurred_at AS `记录时间`,
       e.status AS `办理阶段`,
       from_department.name AS `转出部门`,
       to_department.name AS `承接部门`,
       e.public_note AS `对读者的说明`
FROM feedback_events AS e
JOIN feedback AS f ON f.id = e.feedback_id
LEFT JOIN departments AS from_department ON from_department.id = e.from_department_id
LEFT JOIN departments AS to_department ON to_department.id = e.to_department_id
WHERE f.receipt = 'DEMO-0001'
ORDER BY e.occurred_at, e.id;

-- 4. 练习分组统计。按事项类型看总量、待分派量和已办结量。
SELECT category AS `事项类型`,
       COUNT(*) AS `总量`,
       SUM(CASE WHEN current_department_id IS NULL AND status <> 'closed' THEN 1 ELSE 0 END)
         AS `待分派`,
       SUM(CASE WHEN status = 'closed' THEN 1 ELSE 0 END) AS `已办结`
FROM feedback
GROUP BY category
ORDER BY COUNT(*) DESC, category;

-- 5. 看各号段最后分配到几号。只登记了旧版样例时，这张表可以是空的。
SELECT prefix AS `编号前缀`,
       next_val AS `已发出的最新流水号`,
       CONCAT(prefix, '-', LPAD(next_val, 6, '0')) AS `该号段最近发出的回执`
FROM receipt_seq
ORDER BY prefix;
