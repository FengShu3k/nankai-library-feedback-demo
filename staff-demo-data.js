(() => {
  "use strict";

  // This page's examples are fictional. Department and routing references mirror the pilot seed rules.
  const departments = [
    ["读者服务一部", "R1", "中心馆借阅、入馆与座位预约咨询"],
    ["读者服务二部", "R2", "逸夫馆借阅、入馆与座位预约咨询"],
    ["读者服务岗", "R0", "馆区待核实和一般读者服务事项"],
    ["资源建设部", "ZY", "馆藏资源建设与荐购相关事项"],
    ["网络技术部", "WJ", "网络、自助设备及数据库访问故障排查"],
    ["信息咨询部", "XX", "资源检索咨询及数据库资源可用性核实"],
    ["馆舍设施联络岗", "SS", "核实馆内设备故障，联系维修"],
    ["综合办公室", "BG", "协调跨馆、馆外事项及归口争议"]
  ].map(([name, receiptCode, responsibility]) => ({ name, receiptCode, responsibility }));
  const departmentName = Object.fromEntries(departments.map(({ receiptCode, name }) => [receiptCode, name]));
  const routeRows = [
    ["consultation", "jinnan", "", "R1", "", "由津南馆区的读者服务部门核对本馆规则和服务情况。"],
    ["consultation", "balitai", "", "R2", "", "由八里台馆区的读者服务部门核对本馆规则和服务情况。"],
    ["consultation", "", "", "R0", "", "未匹配到专门事项或属地规则，由读者服务岗先核实问题。"],
    ["consultation", "", "数据库访问故障", "WJ", "XX", "由网络技术部排查登录和访问链路，信息咨询部协助核实资源可用性。"],
    ["consultation", "", "资源使用与检索", "XX", "", "问题涉及资源使用或检索方法，由信息咨询部提供指导。"],
    ["consultation", "jinnan", "开放时间与空间预约", "R1", "WJ", "由津南馆区读者服务部门答复预约规则，涉及系统异常时请技术部门协助。"],
    ["consultation", "balitai", "开放时间与空间预约", "R2", "WJ", "由八里台馆区读者服务部门答复预约规则，涉及系统异常时请技术部门协助。"],
    ["suggestion", "jinnan", "", "R1", "", "由津南馆区读者服务部门结合本馆服务安排评估建议。"],
    ["suggestion", "balitai", "", "R2", "", "由八里台馆区读者服务部门结合本馆服务安排评估建议。"],
    ["suggestion", "", "", "R0", "", "未匹配到专门事项或属地规则，由读者服务岗先核实建议涉及的服务。"],
    ["suggestion", "", "馆藏资源", "ZY", "", "建议涉及馆藏资源的选配或补充，由资源建设部评估。"],
    ["repair", "", "", "SS", "", "由馆舍设施联络岗先核实设备和位置，再按故障情况联系维修。"],
    ["repair", "", "网络 / 自助设备", "WJ", "", "网络连接或自助设备异常先由网络技术部定位故障。"],
    ["complaint", "jinnan", "", "R1", "", "由津南馆区读者服务部门核实本馆服务记录和现场情况。"],
    ["complaint", "balitai", "", "R2", "", "由八里台馆区读者服务部门核实本馆服务记录和现场情况。"],
    ["complaint", "", "", "R0", "", "馆区或具体事项尚需核实，由读者服务岗先了解情况。"],
    ["consultation", "jinnan", "图书遗失与赔偿", "R1", "", "由津南馆区读者服务部门说明遗失赔偿标准和办理流程。"],
    ["consultation", "balitai", "图书遗失与赔偿", "R2", "", "由八里台馆区读者服务部门说明遗失赔偿标准和办理流程。"],
    ["consultation", "", "馆际互借与文献传递", "XX", "", "馆际互借和文献获取涉及跨馆资源协调，由信息咨询部提供办理指引。"],
    ["repair", "", "照明 / 电源", "SS", "", "馆舍设施联络岗先核实灯具或供电位置，再联系维修。"],
    ["repair", "", "网络连接故障", "WJ", "", "由网络技术部核查所在位置的网络连接及覆盖情况。"],
    ["repair", "", "自助设备故障", "WJ", "", "由网络技术部根据设备编号和故障现象排查。"],
    ["complaint", "jinnan", "收费与赔偿争议", "R1", "BG", "由津南馆区读者服务部门先核对收费或赔偿记录，综合办公室协助处理争议。"],
    ["complaint", "balitai", "收费与赔偿争议", "R2", "BG", "由八里台馆区读者服务部门先核对收费或赔偿记录，综合办公室协助处理争议。"],
    ["complaint", "jinnan", "占座与阅览秩序", "R1", "SS", "由津南馆区读者服务部门核实现场情况，需要现场处置时请馆舍设施联络岗协助。"],
    ["complaint", "balitai", "占座与阅览秩序", "R2", "SS", "由八里台馆区读者服务部门核实现场情况，需要现场处置时请馆舍设施联络岗协助。"],
    ["complaint", "jinnan", "服务态度", "R1", "BG", "由津南馆区读者服务部门核实服务经过，综合办公室协助复核。"],
    ["complaint", "balitai", "服务态度", "R2", "BG", "由八里台馆区读者服务部门核实服务经过，综合办公室协助复核。"]
  ];
  const rules = routeRows.map(([category, campus, topic, first, assisting, reason], i) => ({
    id: i + 1, category, campus, topic, first: departmentName[first],
    assisting: departmentName[assisting] || null, reason
  }));

  const categoryCodes = new Map([
    ["consultation", "ZX"], ["suggestion", "JY"], ["repair", "BX"], ["complaint", "TS"]
  ]);
  const campuses = ["jinnan", "balitai", "unknown", "online"];
  const channels = ["电话", "邮件", "QQ", "座谈会", "问卷", "现场服务台", "其他"];
  const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  const publicNotes = Object.freeze({
    accepted: "已收到您的反馈。",
    processing: "馆员已更新办理进展。",
    coordinating: "馆员正在协调相关单位处理。",
    closed: "馆员已发布办理结果。"
  });
  const assignedNote = "馆员已分派这条反馈，正在处理。";
  const tickets = new Map();
  const counters = new Map();
  let ledger = 0;

  function failure(status, message) {
    throw Object.assign(new Error(message), { status });
  }

  function field(body, name, max, required = false) {
    const value = body[name] === undefined ? "" : body[name];
    if (typeof value !== "string" || value.trim().length > max || (required && !value.trim())) {
      failure(400, "请检查必填项和内容长度。");
    }
    return value.trim();
  }

  function localClock(at) {
    return new Date(+at + 8 * 60 * 60 * 1000).toISOString();
  }

  function matchRule(category, campus, topic) {
    function specificity(rule) {
      return (rule.topic ? 2 : 0) + (rule.campus ? 1 : 0);
    }
    return rules.filter(rule => rule.category === category && (!rule.campus || rule.campus === campus) &&
      (!rule.topic || rule.topic === topic)).sort((a, b) => specificity(b) - specificity(a))[0];
  }

  function issueReceipt(category, suggested, at) {
    const code = departments.find(dept => dept.name === suggested)?.receiptCode || "X0";
    const monthDay = localClock(at).slice(5, 10).replace("-", "");
    const prefix = [categoryCodes.get(category), code, monthDay].join("-");
    const sequence = (counters.get(prefix) || 0) + 1;
    counters.set(prefix, sequence);
    return prefix + "-" + String(sequence).padStart(6, "0");
  }

  function makeCode() {
    return Array.from(crypto.getRandomValues(new Uint8Array(10)), byte => alphabet[byte & 31])
      .join("").match(/.{1,4}/g).join("-");
  }

  function pushEvent(ticket, at, note, publicNote) {
    ticket.events.push({ status: ticket.status, at: at.toISOString(), note, publicNote });
  }

  function addTicket({ category, campus, source, description, subject, topic, location, occurredAt }, at) {
    const rule = matchRule(category, campus, topic);
    const number = ++ledger;
    const ticket = {
      id: issueReceipt(category, rule?.first, at), category, campus, subject, description, location,
      occurredAt, fields: topic ? { [category === "repair" ? "equipment" : "topic"]: topic } : {},
      status: "accepted", estimate: "", reply: "", source, department: "", first: "",
      suggested: rule?.first || "", suggestedAssisting: rule?.assisting || "", coordination: "",
      version: 1, internalNumber: "NK-" + localClock(at).slice(0, 4) + "-" + String(number).padStart(6, "0"),
      routingRuleId: rule?.id ?? null, routingReason: rule?.reason || "本条反馈未匹配到规则，请馆员核对后分派。",
      createdAt: at.toISOString(), ledger: number, queryCode: makeCode(), events: []
    };
    pushEvent(ticket, at, source + "已登记，等待馆员分派。", publicNotes.accepted);
    tickets.set(ticket.id, ticket);
    return ticket;
  }

  function seed() {
    const samples = [
      ["consultation", "online", "邮件", "校外访问数据库时认证失败", "数据库访问故障", "",
        "通过校外访问入口打开电子期刊时，页面提示身份认证失败。", "accepted"],
      ["repair", "jinnan", "网页表单", "中心馆三楼阅读灯无法开启", "照明 / 电源", "三楼东区 E12 座位",
        "点按阅读灯开关后没有亮，邻近座位的照明正常。", "accepted"],
      ["suggestion", "balitai", "问卷", "建议增加安静学习区指引", "学习空间与环境", "逸夫馆一楼入口",
        "希望入口标识明确安静学习区的位置。", "accepted"],
      ["complaint", "jinnan", "现场服务台", "预约座位上有物品无人认领", "占座与阅览秩序", "中心馆二楼南区",
        "在预约时间到达座位时发现桌上有物品，附近暂时无人认领。", "processing", "",
        "已登记座位号，正在核实情况。"],
      ["consultation", "balitai", "网页表单", "预约记录在移动端未显示", "开放时间与空间预约", "",
        "预约成功后，手机端仍未找到当日预约记录。", "coordinating", "预计下一个工作日更新进展",
        "正在核对预约记录，已请技术部门协助。"],
      ["suggestion", "jinnan", "座谈会", "建议增订数字人文类图书", "馆藏资源", "",
        "想了解是否可以补充面向本科生的数字人文入门书。", "processing", "", "已收到建议，正在核对馆藏。"],
      ["repair", "balitai", "电话", "逸夫馆自助借还机无法识别图书", "自助设备故障", "一楼入口右侧",
        "尝试扫描两本图书，屏幕均未显示识别结果。", "closed", "", "已完成设备检查并恢复借还功能。"],
      ["consultation", "online", "QQ", "咨询文献传递办理步骤", "馆际互借与文献传递", "",
        "需要查询校内馆藏之外的外文期刊文章，想了解办理步骤。", "closed", "",
        "可在图书馆馆际互借与文献传递服务页提交所需文献信息。"]
    ];
    const now = Date.now();
    samples.forEach(([category, campus, source, subject, topic, location, description, status, estimate, reply], i) => {
      const at = new Date(now - (i + 1) * 4 * 60 * 60 * 1000);
      const ticket = addTicket({
        category, campus, source, subject, topic, location, description, occurredAt: localClock(at).slice(0, 16)
      }, at);
      if (status === "accepted") return;
      ticket.status = "processing";
      ticket.department = ticket.first = ticket.suggested;
      ticket.version++;
      pushEvent(ticket, new Date(+at + 3_600_000), "已分派给" + ticket.department + "。", assignedNote);
      if (status === "coordinating") ticket.coordination = ticket.suggestedAssisting;
      ticket.status = status;
      ticket.estimate = estimate || "";
      ticket.reply = reply || "";
      ticket.version++;
      pushEvent(ticket, new Date(+at + 7_200_000), publicNotes[status], publicNotes[status]);
    });
  }

  function findTicket(id) {
    const ticket = tickets.get(id.trim().toUpperCase());
    if (!ticket) failure(404, "未找到这条反馈，请核对回执上的完整编号。");
    return ticket;
  }

  function ticketView(ticket, staff) {
    const { id, category, campus, subject, description, location, occurredAt, fields, status, estimate, reply } = ticket;
    const history = ticket.events.map(({ status, at, note, publicNote }) => ({
      status, at, note: staff ? note : publicNote
    }));
    const data = { id, category, campus, subject, description, location, occurredAt, fields: { ...fields },
      status, estimate, reply, history };
    if (staff) {
      const { source, department, first, suggested, suggestedAssisting, coordination, version,
        internalNumber, routingRuleId, routingReason } = ticket;
      Object.assign(data, { source, department, first, suggested, suggestedAssisting, coordination,
        version, internalNumber, routingRuleId, routingReason });
    }
    return data;
  }

  function listTickets() {
    return [...tickets.values()].sort((a, b) => (a.status === "closed") - (b.status === "closed") ||
      Boolean(a.department) - Boolean(b.department) || b.ledger - a.ledger)
      .map(({ id, subject, category, status, version, department, createdAt, internalNumber }) => ({
        id, subject, category, status, version, department: department || null, createdAt, internalNumber
      }));
  }

  function intake(body) {
    const category = field(body, "category", 20, true);
    const campus = field(body, "campus", 20, true);
    const source = field(body, "source", 20, true);
    if (!categoryCodes.has(category) || !campuses.includes(campus) || !channels.includes(source)) {
      failure(400, "请检查事项类型、馆区和来源渠道。");
    }
    const description = field(body, "description", 500, true);
    const topic = field(body, "topic", 60);
    const location = field(body, "location", 80);
    const occurredAt = field(body, "occurredAt", 16);
    if (occurredAt) {
      const date = new Date(occurredAt + ":00Z");
      if (!Number.isFinite(+date) || date.toISOString().slice(0, 16) !== occurredAt || occurredAt.slice(0, 4) < "1000") {
        failure(400, "请填写有效的发生时间。");
      }
    }
    const words = Array.from(description.replace(/\s+/g, " "));
    const subject = words.slice(0, 32).join("") + (words.length > 32 ? "…" : "");
    const ticket = addTicket({ category, campus, source, description, subject, topic, location,
      occurredAt: occurredAt || null }, new Date());
    return { ...ticketView(ticket, true), queryCode: ticket.queryCode };
  }

  function validDepartment(value) {
    if (!departments.some(({ name }) => value === name)) failure(400, "请选择有效的部门。");
    return value;
  }

  function patchTicket(ticket, body) {
    if (ticket.version !== body.version) failure(409, "这条反馈已被更新，请刷新列表后再操作。");
    if (ticket.status === "closed") failure(409, "这条反馈已办结。");
    let note, publicNote;
    if (body.action === "assign") {
      const department = validDepartment(field(body, "department", 60, true));
      if (department === ticket.department) failure(400, "当前办理部门已是所选部门。");
      note = (ticket.department ? "已转办至" : "已分派给") + department + "。";
      publicNote = assignedNote;
      ticket.first ||= department;
      ticket.department = department;
      if (ticket.coordination === department) ticket.coordination = "";
      ticket.status = "processing";
    } else if (body.action === "update") {
      if (!ticket.department) failure(400, "请先分派办理部门。");
      const status = field(body, "status", 15, true);
      if (!["processing", "coordinating", "closed"].includes(status)) failure(400, "请选择办理状态。");
      const estimate = field(body, "estimate", 100);
      const reply = field(body, "reply", 500);
      if (status === "closed" && !reply) failure(400, "请填写办理结果后再办结。");
      const assisting = field(body, "assisting", 60);
      const coordination = assisting ? validDepartment(assisting) : "";
      if (coordination === ticket.department) failure(400, "请为协同办理选择其他部门。");
      if (status === ticket.status && estimate === ticket.estimate && reply === ticket.reply &&
          coordination === ticket.coordination) {
        failure(400, "请先修改办理状态、协同部门、预计周期或回复。");
      }
      Object.assign(ticket, { status, estimate, reply, coordination });
      publicNote = publicNotes[status];
      note = publicNote + (assisting ? " 协同部门为" + assisting + "。" : "");
    } else {
      failure(400, "请选择分派或更新办理进度。");
    }
    ticket.version++;
    pushEvent(ticket, new Date(), note, publicNote);
    return ticketView(ticket, true);
  }

  function publicTicket(id) {
    return ticketView(findTicket(id), false);
  }

  function normalizeCode(value) {
    return typeof value === "string" ? value.normalize("NFKC").toUpperCase()
      .replace(/[\s\p{Dash_Punctuation}−]/gu, "").replace(/O/g, "0").replace(/[IL]/g, "1") : "";
  }

  async function request(path, method = "GET", body = {}, headers = {}) {
    if (path === "/staff/feedback") {
      if (method === "GET") return listTickets();
      if (method === "POST") return intake(body);
    }
    if (path === "/staff/departments" && method === "GET") {
      return { departments: departments.map(dept => ({ ...dept })), rules: rules.map(rule => ({ ...rule })) };
    }
    const match = /^\/(staff\/)?feedback\/([^/]+)$/.exec(path);
    if (match) {
      const id = decodeURIComponent(match[2]);
      if (match[1]) {
        if (method === "GET") return ticketView(findTicket(id), true);
        if (method === "PATCH") return patchTicket(findTicket(id), body);
      } else if (method === "GET") {
        const ticket = findTicket(id);
        const input = normalizeCode(headers["X-Feedback-Query-Code"]);
        if (!input) failure(400, "请输入回执上的查询码。");
        if (input !== normalizeCode(ticket.queryCode)) failure(404, "回执号或查询码不匹配，请核对后重试。");
        return ticketView(ticket, false);
      }
    }
    return failure(404, "此入口没有这项服务。");
  }

  seed();
  window.staffDemoData = Object.freeze({ request, publicTicket });
})();
