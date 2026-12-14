(() => {
  "use strict";

  const get = id => document.getElementById(id);
  const selector = get("staff-ticket");
  const category = get("staff-rule-category");
  const receiptCategories = { ZX: "consultation", JY: "suggestion", BX: "repair", TS: "complaint" };
  const rows = new Map();
  const ruleTopic = node("select");
  const ruleCampus = node("select");
  const ruleSearch = node("input");
  const recommendation = node("div", "wf-recommendation");
  const resetScenario = button("重置条件", "quiet-button");
  const numberInput = node("input");
  const numberOutput = node("dl", "wf-decoder");
  const numberError = node("p", "field-error");
  const sample = get("staff-numbering").querySelector(".staff-number-example").textContent;
  const queue = node("ul", "wf-queue");
  const clearFilters = button("清空筛选", "quiet-button");
  const filterToggle = button("筛选", "button button-secondary wf-filter-toggle");
  const transfer = node("details", "wf-transfer");
  const preview = node("details", "wf-preview");
  const previewText = node("p");
  const previewStatus = node("strong");
  const previewEta = node("p", "field-help");
  const suggestAssisting = button("", "wf-apply-assistant");
  const queueEmpty = node("p", "wf-queue-empty");
  let context;
  let rules = [];
  let departments = [];

  function node(tag, className, text) {
    const item = document.createElement(tag);
    if (className) item.className = className;
    if (text !== undefined) item.textContent = text;
    return item;
  }

  function button(label, type = "button-secondary button") {
    const control = node("button", type, label);
    control.type = "button";
    return control;
  }

  function field(label, input, id) {
    const container = node("div", "field");
    const caption = node("label", "", label);
    input.id = id;
    caption.htmlFor = id;
    container.append(caption, input);
    return container;
  }

  function updateText(item, text) {
    if (item.textContent !== text) item.textContent = text;
  }

  function setupQueue() {
    const toolbar = get("staff-live-tools").querySelector(".staff-toolbar");
    const summary = node("div", "wf-queue-heading");
    const list = node("section", "wf-queue-panel");
    const layout = node("div", "wf-layout");
    const work = get("staff-handling").querySelector(".staff-workspace");
    const intake = get("intake-panel");
    get("staff-intro").hidden = true;
    get("staff-search").placeholder = "标题、回执号或归档号";
    get("staff-heading").after(intake);
    intake.querySelector("summary").textContent = "补录反馈";
    filterToggle.setAttribute("aria-expanded", "false");
    filterToggle.setAttribute("aria-controls", "staff-filter-category staff-filter-status staff-filter-department staff-refresh");
    toolbar.querySelector(".staff-search").after(filterToggle);
    filterToggle.addEventListener("click", () => {
      const expanded = filterToggle.getAttribute("aria-expanded") === "true";
      filterToggle.setAttribute("aria-expanded", String(!expanded));
    });
    selector.closest(".fields").hidden = true;
    list.setAttribute("aria-label", "反馈列表");
    summary.append(get("staff-list-message"), clearFilters);
    list.append(summary, queue, queueEmpty);
    work.before(layout);
    layout.append(list, work);
    queue.setAttribute("aria-label", "用上下方向键浏览反馈，按回车查看");
    queue.addEventListener("keydown", event => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const item = event.target.closest("li");
      if (!item) return;
      const destinations = {
        ArrowUp: item.previousElementSibling,
        ArrowDown: item.nextElementSibling,
        Home: queue.firstElementChild,
        End: queue.lastElementChild
      };
      if (!Object.hasOwn(destinations, event.key)) return;
      event.preventDefault();
      destinations[event.key]?.querySelector("button").focus();
    });
    clearFilters.addEventListener("click", () => {
      if (get("staff-refresh").disabled) return;
      for (const input of toolbar.querySelectorAll("input, select")) input.value = "";
      context.renderStaffList();
      get("staff-search").focus();
    });
    queue.addEventListener("click", event => {
      const row = event.target.closest("button");
      if (!row || selector.disabled) return;
      if (selector.value !== row.value) {
        selector.value = row.value;
        selector.dispatchEvent(new Event("change", { bubbles: true }));
        if (selector.value !== row.value) return;
        highlight(row.value);
      } else {
        context.renderStaffList();
      }
      if (window.matchMedia("(max-width: 760px)").matches && selector.value === row.value) {
        work.tabIndex = -1;
        work.focus({ preventScroll: true });
        work.scrollIntoView({ block: "start" });
      }
    });
  }

  function makeRow(id) {
    const item = node("li");
    const control = button("", "wf-ticket");
    const title = node("strong", "wf-ticket-title");
    const type = node("span", "wf-ticket-type");
    const state = node("span", "status-pill");
    const receipt = node("code", "", id);
    control.value = id;
    control.append(type, state, title, receipt);
    item.append(control);
    return { item, control, title, type, state };
  }

  function highlight(id) {
    const selected = rows.get(id)?.control;
    const last = queue.querySelector("[aria-current]");
    if (selected === last) return;
    last?.removeAttribute("aria-current");
    if (!selected) return;
    selected.setAttribute("aria-current", "true");
    const top = selected.offsetTop;
    const bottom = top + selected.offsetHeight;
    if (top < queue.scrollTop) queue.scrollTop = top;
    else if (bottom > queue.scrollTop + queue.clientHeight) queue.scrollTop = bottom - queue.clientHeight;
  }

  // The native select owns the current value, including edits outside the active filter.
  function list(records, selected, draft, unseen) {
    const entries = draft ? [draft, ...records] : records;
    const visible = new Set(entries.map(entry => entry.id));
    const focused = queue.contains(document.activeElement) ? document.activeElement : null;
    for (const [id, row] of rows) {
      if (visible.has(id)) continue;
      row.item.remove();
      rows.delete(id);
    }
    entries.forEach((entry, index) => {
      if (!rows.has(entry.id)) rows.set(entry.id, makeRow(entry.id));
      const row = rows.get(entry.id);
      const status = entry.status === "closed" || entry.department ? entry.status : "accepted";
      const type = context.categories[entry.category]?.label || entry.category;
      const hint = draft === entry ? "筛选外 · 草稿" : unseen.has(entry.id) ? "新反馈 · " + type : type;
      updateText(row.type, hint);
      updateText(row.title, entry.subject || "无标题反馈");
      updateText(row.state, status === "accepted" ? "待分派" : context.statuses[status]);
      if (row.state.dataset.status !== status) row.state.dataset.status = status;
      if (queue.children[index] !== row.item) queue.insertBefore(row.item, queue.children[index] || null);
    });
    highlight(selected);
    const filterCount = [...get("staff-live-tools").querySelectorAll("select")].filter(input => input.value).length;
    const filtered = filterCount > 0 || get("staff-search").value.trim() !== "";
    updateText(filterToggle, filterCount ? "筛选 · " + filterCount : "筛选");
    clearFilters.hidden = !filtered;
    queue.hidden = entries.length === 0;
    queueEmpty.hidden = entries.length > 0;
    updateText(queueEmpty, filtered ? "试试其他关键词，或清空筛选。" :
      context.staffDemo ? "点击「补录反馈」登记一条演示反馈。" : "读者提交后，反馈会自动出现在这里。");
    if (focused && focused !== document.activeElement) {
      const next = focused.isConnected ? focused : rows.get(selected)?.control || get("staff-search");
      next.focus({ preventScroll: true });
    }
  }

  function setupActions() {
    const assistant = get("staff-assisting");
    suggestAssisting.hidden = true;
    get("staff-assisting-field").append(suggestAssisting);
    suggestAssisting.addEventListener("click", () => {
      assistant.value = suggestAssisting.value;
      assistant.dispatchEvent(new Event("change", { bubbles: true }));
      assistant.focus();
    });
    assistant.addEventListener("change", () => {
      suggestAssisting.hidden = !suggestAssisting.value || assistant.value === suggestAssisting.value;
    });
    const assignment = get("staff-live-assign");
    assignment.before(transfer);
    transfer.append(node("summary", "", "转办其他部门"), assignment);
    const previewBody = node("div", "wf-preview-body");
    previewBody.append(previewStatus, previewText, previewEta);
    preview.append(node("summary", "", "预览读者看到的回复"), previewBody);
    get("staff-form").querySelector(".action-row").before(preview);
    for (const id of ["staff-status", "staff-eta", "staff-reply"]) {
      get(id).addEventListener("input", previewReply);
    }
  }

  function previewReply() {
    const status = get("staff-status").value;
    const reply = get("staff-reply").value.trim();
    const estimate = get("staff-eta").value.trim();
    const closing = status === "closed";
    get("staff-eta").closest(".field").hidden = closing;
    updateText(get("staff-save"), closing ? "发布回复并办结" : "保存办理进展");
    updateText(previewStatus, context.statuses[status] || "");
    updateText(previewText, reply || (closing ? "请填写办理结果。" : "尚未填写回复。"));
    previewEta.hidden = closing || !estimate;
    updateText(previewEta, estimate ? "预计周期 · " + estimate : "");
  }

  function ticket(record) {
    const assigned = Boolean(record?.department);
    transfer.hidden = !record || record.status === "closed";
    transfer.open = !assigned;
    transfer.querySelector("summary").hidden = !assigned;
    preview.open = false;
    if (!record) return;
    const assistant = get("staff-assisting");
    for (const option of assistant.options) option.disabled = Boolean(option.value && option.value === record.department);
    const suggested = record.suggestedAssisting;
    suggestAssisting.value = suggested && suggested !== record.department ? suggested : "";
    suggestAssisting.hidden = !suggestAssisting.value || assistant.value === suggested;
    suggestAssisting.textContent = "采用建议 · " + suggestAssisting.value;
    for (const option of get("staff-live-department").options) {
      option.disabled = Boolean(record.department && option.value === record.department);
    }
    // The main page populates the fields synchronously after selecting the ticket.
    queueMicrotask(() => {
      if (record.id !== selector.value) return;
      get("staff-detail").classList.toggle("wf-unassigned", !assigned && record.status !== "closed");
      if (/^(ZX|JY|BX|TS)-/.test(record.id)) {
        const identity = get("staff-detail").querySelector(".staff-ticket-identity dd");
        const explain = button("解析", "quiet-button wf-inspect");
        explain.setAttribute("aria-label", "解析此反馈编号");
        explain.addEventListener("click", () => {
          document.querySelector('[data-staff-page="numbering"]').click();
          decode(record.id);
          get("staff-numbering-heading").focus();
        });
        identity?.append(explain);
      }
      if (record.status !== "closed") {
        get("staff-action-hint").textContent = assigned ?
          "更新状态或撰写回复后保存。" : record.suggested ?
            "已带入建议首接部门，可按实际情况调整。" : "请核对反馈内容，选择办理部门。";
      }
      previewReply();
    });
  }

  function setupMatching() {
    const panel = get("staff-matching");
    const fields = panel.querySelector(".staff-rule-search");
    panel.querySelector(".staff-match-steps").remove();
    fields.className = "wf-scenario";
    fields.querySelector("label").remove();
    fields.append(field("事项类型", category, category.id), field("具体事项", ruleTopic, "wf-topic"),
      field("涉及馆区", ruleCampus, "wf-campus"), resetScenario);
    ruleCampus.add(new Option("全部馆区", ""));
    for (const [key, campus] of Object.entries(context.campuses)) {
      ruleCampus.add(new Option(campus.label, key));
    }
    ruleTopic.disabled = true;
    ruleCampus.disabled = true;
    ruleSearch.type = "search";
    ruleSearch.placeholder = "查找规则、部门或推荐依据";
    ruleSearch.disabled = true;
    resetScenario.disabled = true;
    ruleSearch.setAttribute("aria-label", ruleSearch.placeholder);
    ruleSearch.autocomplete = "off";
    const tools = node("div", "wf-rule-tools");
    fields.after(recommendation, tools);
    tools.append(get("staff-rules-status"), ruleSearch, get("staff-department-rules"));
    const dutyTable = get("staff-department-rules");
    dutyTable.querySelector("summary").textContent = "查看部门职责";
    category.addEventListener("change", () => {
      setTopics();
      ruleSearch.value = "";
    });
    ruleCampus.addEventListener("change", match);
    ruleTopic.addEventListener("change", match);
    ruleSearch.addEventListener("input", match);
    resetScenario.addEventListener("click", () => {
      category.value = ruleCampus.value = ruleSearch.value = "";
      setTopics();
      match();
      category.focus();
    });
  }

  function setTopics(value = "") {
    const selected = category.value;
    const fields = context.categories[selected]?.fields;
    const applicable = rules.filter(rule => rule.category === selected && rule.topic);
    const topics = new Set([...(fields?.[0]?.options || []), ...applicable.map(rule => rule.topic)]);
    if (value && value !== "*") topics.add(value);
    ruleTopic.replaceChildren(new Option("全部细分事项", ""), new Option("未选择具体事项", "*"));
    for (const topic of topics) ruleTopic.add(new Option(topic, topic));
    ruleTopic.disabled = !selected;
    ruleTopic.value = value;
  }

  function scenario(record) {
    category.value = record.category;
    ruleCampus.value = record.campus;
    setTopics(record.fields?.topic || record.fields?.equipment || "*");
    ruleSearch.value = "";
  }

  function showRecommendation(best, complete) {
    recommendation.replaceChildren();
    recommendation.classList.toggle("wf-resolved", Boolean(complete && best));
    if (complete) {
      if (!best) {
        recommendation.textContent = "没有匹配的规则，请核实事项与馆区后人工判断。";
        return;
      }
      const copy = node("div");
      const title = node("strong");
      title.append(node("span", "", "建议首接 · " + best.first));
      if (best.assisting) title.append(node("span", "", "协同 · " + best.assisting));
      copy.append(title, node("p", "", best.reason || "请结合部门职责核对分派。"));
      recommendation.append(node("span", "wf-rule-number", "规则 " + best.id), copy);
      return;
    }
    const useCase = rules.find(rule =>
      (!category.value || category.value === rule.category) && rule.topic &&
      (!ruleCampus.value || !rule.campus || rule.campus === ruleCampus.value));
    recommendation.append(node("p", "", "选择类型、题目和馆区试算分派。具体题目优先，同一题目优先匹配馆区。"));
    if (useCase) {
      const sampleButton = button("试算「" + useCase.topic + "」");
      sampleButton.addEventListener("click", () => {
        scenario({ category: useCase.category, campus: useCase.campus || ruleCampus.value || "jinnan",
          fields: { topic: useCase.topic } });
        match();
        category.focus();
      });
      recommendation.append(sampleButton);
    }
  }

  function ruleCells(rule) {
    return [
      [rule.id, context.categories[rule.category]?.label || rule.category],
      [rule.topic || "通用事项", context.campuses[rule.campus]?.label || "不限馆区"],
      [rule.first, rule.assisting ? "协同 · " + rule.assisting : "按需协同"],
      [rule.reason || "—"]
    ];
  }

  function match(event) {
    const topic = ruleTopic.value;
    const campus = ruleCampus.value;
    const complete = Boolean(category.value && topic && campus);
    const terms = ruleSearch.value.normalize("NFKC").trim().toLowerCase().split(/\s+/);
    const candidates = rules.filter(rule =>
      (!category.value || rule.category === category.value) &&
      (!topic || !rule.topic || rule.topic === topic) &&
      (!campus || !rule.campus || rule.campus === campus));
    // Mirror the server's topic-first ordering, before any keyword search.
    if (complete) candidates.sort((a, b) => Boolean(b.topic) - Boolean(a.topic) ||
      Boolean(b.campus) - Boolean(a.campus));
    if (event?.target !== ruleSearch) showRecommendation(candidates[0], complete);
    const table = node("table", "wf-rules");
    const headings = ["规则 / 类型", "事项 / 馆区", "建议首接 / 协同", "推荐依据"];
    const header = table.createTHead().insertRow();
    for (const label of headings) {
      const cell = node("th", "", label);
      cell.scope = "col";
      header.append(cell);
    }
    const body = table.createTBody();
    for (const rule of candidates) {
      const columns = ruleCells(rule);
      const searchable = columns.flat().join(" ").normalize("NFKC").toLowerCase();
      if (!terms.every(term => searchable.includes(term))) continue;
      const row = body.insertRow();
      if (complete && rule === candidates[0]) row.className = "wf-rule-best";
      columns.forEach(([title, detail], index) => {
        const cell = row.insertCell();
        cell.dataset.label = headings[index];
        cell.append(node("span", "", title));
        if (detail) cell.append(node("small", "", detail));
      });
    }
    const count = body.rows.length;
    const region = get("staff-rules");
    region.replaceChildren(table);
    region.hidden = count === 0;
    get("staff-rules-status").textContent = count ? "匹配规则 " + count + " 条" : "暂无符合条件的规则，请调整筛选。";
    resetScenario.disabled = !(category.value || campus || ruleSearch.value);
  }

  function setupNumbering() {
    const form = node("form", "wf-decode-form");
    numberInput.autocomplete = "off";
    numberInput.placeholder = sample;
    numberInput.maxLength = 40;
    numberInput.spellcheck = false;
    numberInput.setAttribute("aria-describedby", "wf-number-error");
    const inspect = button("解析编号", "button");
    inspect.type = "submit";
    const reset = button("使用示例", "quiet-button");
    form.append(field("四段式反馈编号", numberInput, "wf-receipt"), inspect, reset);
    numberError.id = "wf-number-error";
    numberError.setAttribute("role", "alert");
    numberOutput.setAttribute("aria-live", "polite");
    const panel = get("staff-numbering");
    panel.querySelector(".staff-number-example").replaceWith(form, numberError, numberOutput);
    panel.querySelector(".staff-number-segments").remove();
    const reference = node("section", "wf-code-reference");
    const codes = node("dl", "wf-codes");
    codes.id = "wf-department-codes";
    const types = node("dl", "wf-codes wf-category-codes");
    for (const [key, name] of Object.entries(receiptCategories)) {
      types.append(codeKey(key, context.categories[name].label));
    }
    reference.append(node("h3", "", "事项类型码"), types, node("h3", "", "建议首接部门码"), codes);
    const help = node("div");
    help.append(node("dt", "", "登记日期与流水"), node("dd", "",
      "月日按北京时间登记。同类型、同建议首接部门、同月日的流水跨年顺延。"));
    panel.querySelector(".staff-number-help").prepend(help);
    panel.querySelector(".staff-number-help").before(reference);
    form.addEventListener("submit", event => {
      event.preventDefault();
      decode(numberInput.value);
    });
    numberInput.addEventListener("input", () => {
      numberError.hidden = true;
      numberInput.removeAttribute("aria-invalid");
      if (/^(ZX|JY|BX|TS)[A-Z0-9]{2}\d{10}$/.test(compactReceipt(numberInput.value))) {
        decode(numberInput.value);
      } else {
        numberOutput.hidden = true;
        for (const caption of panel.querySelectorAll(".wf-identified")) caption.classList.remove("wf-identified");
      }
    });
    reset.addEventListener("click", () => decode(sample));
    decode(sample);
  }

  function codeKey(code, description) {
    const entry = node("div");
    entry.append(node("dt", "", code), node("dd", "", description));
    return entry;
  }

  function compactReceipt(value) {
    return value.normalize("NFKC").toUpperCase().replace(/[\s\p{Dash_Punctuation}−]/gu, "");
  }

  function decode(value) {
    const compact = compactReceipt(value);
    const parts = /^(ZX|JY|BX|TS)([A-Z0-9]{2})(\d{2})(\d{2})(\d{6})$/.exec(compact);
    let error;
    if (/^(DEMO|FK)/.test(compact)) error = "这是历史回执，可在反馈办理页按完整编号搜索。";
    else if (!parts) error = "请填写完整的四段式回执，例如 " + sample + "。";
    else {
      const date = new Date(Date.UTC(2000, Number(parts[3]) - 1, Number(parts[4])));
      if (date.getUTCMonth() + 1 !== Number(parts[3]) || date.getUTCDate() !== Number(parts[4])) {
        error = "请核对编号里的登记月日。";
      } else if (!Number(parts[5])) error = "本号段的流水从 000001 开始，请核对最后六位。";
    }
    numberError.hidden = !error;
    numberError.textContent = error || "";
    numberOutput.hidden = Boolean(error);
    for (const caption of document.querySelectorAll("#staff-numbering .wf-codes dt")) {
      caption.classList.toggle("wf-identified", !error && (caption.textContent === parts[1] || caption.textContent === parts[2]));
    }
    if (error) {
      numberInput.setAttribute("aria-invalid", "true");
      numberInput.focus();
      return;
    }
    numberInput.removeAttribute("aria-invalid");
    const [, type, dept, month, day, serial] = parts;
    const department = departments.find(entry => entry.receiptCode === dept);
    numberInput.value = [type, dept, month + day, serial].join("-");
    const decoded = [
      ["事项类型", type, context.categories[receiptCategories[type]].label],
      ["建议首接", dept, dept === "X0" ? "待核实" : department?.name || "待核对部门码"],
      ["登记月日", month + day, Number(month) + " 月 " + Number(day) + " 日"],
      ["号段流水", serial, "同前缀第 " + Number(serial) + " 件"]
    ];
    numberOutput.replaceChildren(...decoded.map(([name, code, meaning]) => {
      const column = node("div");
      const description = node("dd");
      description.append(node("code", "", code), node("span", "", meaning));
      column.append(node("dt", "", name), description);
      return column;
    }));
  }

  function setRules(data) {
    rules = data.rules;
    departments = data.departments;
    ruleCampus.disabled = false;
    ruleSearch.disabled = false;
    setTopics(ruleTopic.value);
    const codes = get("wf-department-codes");
    codes.replaceChildren();
    for (const dept of [...departments, { receiptCode: "X0", name: "待核实" }]) {
      if (!dept.receiptCode) continue;
      codes.append(codeKey(dept.receiptCode, dept.name));
    }
    if (!numberOutput.hidden && numberInput.value === sample) decode(sample);
  }

  window.staffWorkflow = {
    init(options) {
      context = options;
      setupQueue();
      setupActions();
      setupMatching();
      setupNumbering();
    },
    list, ticket, setRules, scenario, match
  };
})();
