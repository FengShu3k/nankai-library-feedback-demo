-- 课程演示的分派示例。首接与协同安排需由馆方确认。
-- 仅为仍符合出厂设置的规则补写理由，保留管理员已有的规则和说明。
UPDATE routing_rules AS r
JOIN (
  SELECT 1 AS id, 'consultation' AS category, 'jinnan' AS campus, '' AS topic,
         1 AS first_id, NULL AS assisting_id, '由津南馆区的读者服务部门核对本馆规则和服务情况。' AS reason
  UNION ALL SELECT 2, 'consultation', 'balitai', '', 2, NULL, '由八里台馆区的读者服务部门核对本馆规则和服务情况。'
  UNION ALL SELECT 3, 'consultation', '', '', 3, NULL, '未匹配到专门事项或属地规则，由读者服务岗先核实问题。'
  UNION ALL SELECT 4, 'consultation', '', '数据库访问故障', 5, 6, '由网络技术部排查登录和访问链路，信息咨询部协助核实资源可用性。'
  UNION ALL SELECT 5, 'consultation', '', '资源使用与检索', 6, NULL, '问题涉及资源使用或检索方法，由信息咨询部提供指导。'
  UNION ALL SELECT 6, 'consultation', 'jinnan', '开放时间与空间预约', 1, 5, '由津南馆区读者服务部门答复开放和预约规则，涉及系统异常时请技术部门协助。'
  UNION ALL SELECT 7, 'consultation', 'balitai', '开放时间与空间预约', 2, 5, '由八里台馆区读者服务部门答复开放和预约规则，涉及系统异常时请技术部门协助。'
  UNION ALL SELECT 8, 'suggestion', 'jinnan', '', 1, NULL, '由津南馆区读者服务部门结合本馆服务安排评估建议。'
  UNION ALL SELECT 9, 'suggestion', 'balitai', '', 2, NULL, '由八里台馆区读者服务部门结合本馆服务安排评估建议。'
  UNION ALL SELECT 10, 'suggestion', '', '', 3, NULL, '未匹配到专门事项或属地规则，由读者服务岗先核实建议涉及的服务。'
  UNION ALL SELECT 11, 'suggestion', '', '馆藏资源', 4, NULL, '建议涉及馆藏资源的选配或补充，由资源建设部评估。'
  UNION ALL SELECT 12, 'repair', '', '', 7, NULL, '由馆舍设施联络岗先核实设备和位置，再按故障情况联系维修。'
  UNION ALL SELECT 13, 'repair', '', '网络 / 自助设备', 5, NULL, '网络连接或自助设备异常先由网络技术部定位故障。'
  UNION ALL SELECT 14, 'complaint', 'jinnan', '', 1, NULL, '由津南馆区读者服务部门核实本馆服务记录和现场情况。'
  UNION ALL SELECT 15, 'complaint', 'balitai', '', 2, NULL, '由八里台馆区读者服务部门核实本馆服务记录和现场情况。'
  UNION ALL SELECT 16, 'complaint', '', '', 3, NULL, '馆区或具体事项尚需核实，由读者服务岗先了解情况。'
) AS seed ON r.id = seed.id AND r.category = seed.category AND r.campus = seed.campus AND r.topic = seed.topic
  AND r.first_department_id = seed.first_id AND r.assisting_department_id <=> seed.assisting_id
SET r.reason = seed.reason
WHERE r.reason = '';

INSERT IGNORE INTO routing_rules
  (id, category, campus, topic, first_department_id, assisting_department_id, reason)
VALUES
  (17, 'consultation', 'jinnan', '图书遗失与赔偿', 1, NULL, '由津南馆区读者服务部门说明遗失赔偿标准和办理流程。'),
  (18, 'consultation', 'balitai', '图书遗失与赔偿', 2, NULL, '由八里台馆区读者服务部门说明遗失赔偿标准和办理流程。'),
  (19, 'consultation', '', '馆际互借与文献传递', 6, NULL, '馆际互借和文献获取涉及跨馆资源协调，由信息咨询部提供办理指引。'),
  (20, 'repair', '', '照明 / 电源', 7, NULL, '馆舍设施联络岗先核实灯具或供电位置，再联系维修。'),
  (21, 'repair', '', '网络连接故障', 5, NULL, '由网络技术部核查所在位置的网络连接及覆盖情况。'),
  (22, 'repair', '', '自助设备故障', 5, NULL, '由网络技术部根据设备编号和故障现象排查。'),
  (23, 'complaint', 'jinnan', '收费与赔偿争议', 1, 8, '由津南馆区读者服务部门先核对收费或赔偿记录，综合办公室协助处理争议。'),
  (24, 'complaint', 'balitai', '收费与赔偿争议', 2, 8, '由八里台馆区读者服务部门先核对收费或赔偿记录，综合办公室协助处理争议。'),
  (25, 'complaint', 'jinnan', '占座与阅览秩序', 1, 7, '由津南馆区读者服务部门核实现场情况，需要现场处置时请馆舍设施联络岗协助。'),
  (26, 'complaint', 'balitai', '占座与阅览秩序', 2, 7, '由八里台馆区读者服务部门核实现场情况，需要现场处置时请馆舍设施联络岗协助。'),
  (27, 'complaint', 'jinnan', '服务态度', 1, 8, '由津南馆区读者服务部门核实服务经过，综合办公室协助复核。'),
  (28, 'complaint', 'balitai', '服务态度', 2, 8, '由八里台馆区读者服务部门核实服务经过，综合办公室协助复核。');

-- 已有演示单沿用当时命中的规则。真实台账的历史记录不做回填。
UPDATE feedback AS f
JOIN routing_rules AS r ON r.first_department_id = f.suggested_department_id
  AND r.assisting_department_id <=> f.suggested_assisting_department_id
SET f.routing_rule_id = r.id, f.routing_reason = r.reason
WHERE f.routing_rule_id IS NULL AND f.routing_reason = '' AND r.reason <> ''
  AND (
    (f.receipt = 'DEMO-0001' AND f.title = '中心馆三楼东区阅读灯不亮' AND r.id = 12
      AND f.category = 'repair' AND f.topic = '照明 / 电源'
      AND r.category = f.category AND r.campus = '' AND r.topic = '')
    OR
    (f.receipt = 'DEMO-0002' AND f.title = '校外访问数据库提示登录失败' AND r.id = 4
      AND f.category = 'consultation' AND f.topic = '数据库访问故障'
      AND r.category = f.category AND r.campus = '' AND r.topic = f.topic)
  );
