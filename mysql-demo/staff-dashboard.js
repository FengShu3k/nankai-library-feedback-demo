(() => {
  const metrics = [
    { key: "unassigned", label: "待分派", filter: { department: "unassigned" } },
    { key: "processing", label: "处理中", filter: { status: "processing" } },
    { key: "coordinating", label: "待协同", filter: { status: "coordinating" } },
    { key: "closed", label: "已办结", filter: { status: "closed" } }
  ];
  const categoryLabels = {
    consultation: "日常咨询",
    suggestion: "意见建议",
    repair: "设施报修",
    complaint: "服务投诉"
  };
  const statusLabels = Object.fromEntries(metrics.map(({ key, label }) => [key, label]));
  const registeredDate = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  });
  const queueLimit = 5;
  let dashboard;

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function button(className, action) {
    const node = element("button", className);
    node.type = "button";
    node.addEventListener("click", action);
    return node;
  }

  function arrow() {
    const node = element("span", "dashboard-arrow", "›");
    node.setAttribute("aria-hidden", "true");
    return node;
  }

  function setText(node, text) {
    if (node.textContent !== text) node.textContent = text;
  }

  function mount(root) {
    const view = { root, rows: new Map(), scope: "", entries: [] };
    const intro = element("div", "dashboard-intro");
    const total = element("p", "dashboard-total");
    view.total = element("strong", "");
    total.append(element("span", "", "累计登记"), view.total, element("span", "", "条"));
    intro.append(element("h2", "", "工作台概览"), total);

    const status = element("section", "dashboard-status");
    status.setAttribute("aria-labelledby", "dashboard-status-heading");
    const statusHeading = element("h3", "", "办理分布");
    statusHeading.id = "dashboard-status-heading";
    const statusTitle = element("div", "dashboard-section-title");
    view.completion = element("p", "dashboard-caption");
    statusTitle.append(statusHeading, view.completion);
    const distribution = element("div", "dashboard-distribution");
    distribution.setAttribute("aria-hidden", "true");
    const cards = element("div", "dashboard-metrics");
    view.metrics = new Map();
    for (const { key, label, filter } of metrics) {
      const card = button("dashboard-metric", () => view.openItem(filter));
      card.dataset.status = key;
      const count = element("strong", "dashboard-metric-count", "0");
      const segment = element("span", "dashboard-segment");
      segment.dataset.status = key;
      card.append(element("span", "dashboard-metric-label", label), count, arrow());
      view.metrics.set(key, { card, count, label, segment });
      distribution.append(segment);
      cards.append(card);
    }
    status.append(statusTitle, distribution, cards);

    const details = element("div", "dashboard-details");
    const queue = element("section", "dashboard-block");
    queue.setAttribute("aria-labelledby", "dashboard-queue-heading");
    const queueHeading = element("h3", "", "待办反馈");
    queueHeading.id = "dashboard-queue-heading";
    view.queueSummary = element("p", "dashboard-caption");
    view.queue = element("ul", "dashboard-queue");
    view.empty = element("p", "dashboard-empty", "当前没有待办反馈。");
    queue.append(queueHeading, view.queueSummary, view.queue, view.empty);

    const breakdown = element("section", "dashboard-block");
    breakdown.setAttribute("aria-labelledby", "dashboard-chart-heading");
    const chartHeading = element("h3", "", "事项分布");
    chartHeading.id = "dashboard-chart-heading";
    const chartTitle = element("div", "dashboard-section-title dashboard-chart-title");
    const scope = element("div", "dashboard-scope");
    scope.setAttribute("role", "group");
    scope.setAttribute("aria-label", "分布范围");
    view.scopes = new Map();
    for (const [filter, label] of [["", "全部"], ["open", "未办结"]]) {
      const toggle = button("", () => {
        view.scope = filter;
        updateChart(view);
      });
      toggle.textContent = label;
      view.scopes.set(filter, toggle);
      scope.append(toggle);
    }
    chartTitle.append(chartHeading, scope);
    view.chartSummary = element("p", "dashboard-caption");
    const chart = element("ul", "dashboard-chart");
    view.bars = new Map();
    for (const [key, label] of Object.entries(categoryLabels)) {
      const row = element("li", "");
      const control = button("dashboard-bar-row", () => view.openItem({
        category: key, ...(view.scope ? { status: view.scope } : {})
      }));
      const track = element("span", "dashboard-bar-track");
      track.setAttribute("aria-hidden", "true");
      const bar = element("span", "dashboard-bar");
      const value = element("span", "dashboard-bar-value", "0 条");
      track.append(bar);
      control.append(element("span", "dashboard-bar-label", label), track, value, arrow());
      row.append(control);
      chart.append(row);
      view.bars.set(key, { bar, value, control, label });
    }
    breakdown.append(chartTitle, view.chartSummary, chart);
    details.append(queue, breakdown);
    root.replaceChildren(intro, status, details);
    return view;
  }

  function stage(entry) {
    if (entry.status === "closed") return "closed";
    return entry.department ? entry.status : "unassigned";
  }

  function timeValue(entry) {
    const time = Date.parse(entry.createdAt);
    return Number.isFinite(time) ? time : Infinity;
  }

  function updateChart(view) {
    const records = view.scope === "open" ? view.entries.filter(entry => entry.status !== "closed") : view.entries;
    const byCategory = Object.fromEntries(Object.keys(categoryLabels).map(key => [key, 0]));
    for (const entry of records) {
      if (Object.hasOwn(byCategory, entry.category)) byCategory[entry.category]++;
    }
    setText(view.chartSummary, (view.scope === "open" ? "未办结" : "累计登记") + " " + records.length + " 条");
    for (const [filter, toggle] of view.scopes) {
      const pressed = String(filter === view.scope);
      if (toggle.getAttribute("aria-pressed") !== pressed) toggle.setAttribute("aria-pressed", pressed);
    }
    for (const [key, { bar, value, control, label }] of view.bars) {
      const amount = byCategory[key];
      const ratio = records.length ? Math.round(amount / records.length * 100) : 0;
      if (bar.style.width !== ratio + "%") bar.style.width = ratio + "%";
      setText(value, String(amount) + " 条");
      const accessibleName = label + "，" + amount + " 条，占 " + ratio + "%，查看反馈";
      if (control.getAttribute("aria-label") !== accessibleName) control.setAttribute("aria-label", accessibleName);
    }
  }

  function createQueueRow(view, entry) {
    const item = element("li", "dashboard-queue-item");
    const control = button("dashboard-ticket", () => view.openItem({ id: entry.id }));
    const title = element("span", "dashboard-ticket-title");
    const meta = element("span", "dashboard-ticket-meta");
    const status = element("span", "status-pill");
    const text = element("span", "dashboard-ticket-copy");
    text.append(title, meta);
    control.append(text, status, arrow());
    item.append(control);
    return { item, title, meta, status };
  }

  function updateQueue(view, pending) {
    const focused = document.activeElement;
    const wasInQueue = view.queue.contains(focused);
    setText(view.queueSummary, pending.length > queueLimit ? "按登记时间显示最早的 5 条" : "按登记时间从早到晚");
    view.queueSummary.hidden = pending.length === 0;
    view.queue.hidden = pending.length === 0;
    view.empty.hidden = pending.length > 0;
    const shown = new Set();
    for (const [index, entry] of pending.slice(0, queueLimit).entries()) {
      shown.add(entry.id);
      if (!view.rows.has(entry.id)) view.rows.set(entry.id, createQueueRow(view, entry));
      const row = view.rows.get(entry.id);
      const currentStage = stage(entry);
      const time = timeValue(entry);
      const meta = [entry.internalNumber || entry.id, categoryLabels[entry.category],
        Number.isFinite(time) && registeredDate.format(time), entry.department]
        .filter(Boolean);
      setText(row.title, entry.subject || "无标题反馈");
      setText(row.meta, meta.join(" · "));
      setText(row.status, statusLabels[currentStage] || "已登记");
      if (row.status.dataset.status !== currentStage) row.status.dataset.status = currentStage;
      if (view.queue.children[index] !== row.item) {
        view.queue.insertBefore(row.item, view.queue.children[index] || null);
      }
    }
    for (const [id, row] of view.rows) {
      if (shown.has(id)) continue;
      row.item.remove();
      view.rows.delete(id);
    }
    if (wasInQueue && document.activeElement !== focused) {
      const replacement = view.queue.contains(focused) ? focused : view.queue.querySelector("button");
      (replacement || view.metrics.get("unassigned").card).focus({ preventScroll: true });
    }
  }

  window.renderStaffDashboard = (entries, openItem) => {
    const root = document.getElementById("staff-dashboard");
    if (!root) return;
    if (dashboard?.root !== root) dashboard = mount(root);
    dashboard.openItem = openItem;
    dashboard.entries = entries;

    const byStatus = Object.fromEntries(metrics.map(({ key }) => [key, 0]));
    const pending = [];
    for (const entry of entries) {
      const currentStage = stage(entry);
      if (Object.hasOwn(byStatus, currentStage)) byStatus[currentStage]++;
      if (entry.status !== "closed") pending.push(entry);
    }

    setText(dashboard.total, String(entries.length));
    setText(dashboard.completion, entries.length ? "办结率 " + Math.round(byStatus.closed / entries.length * 100) + "%" : "暂无反馈");
    for (const [key, { card, count, label, segment }] of dashboard.metrics) {
      const amount = String(byStatus[key]);
      setText(count, amount);
      const accessibleName = label + " " + amount + " 条，查看反馈";
      if (card.getAttribute("aria-label") !== accessibleName) card.setAttribute("aria-label", accessibleName);
      segment.hidden = byStatus[key] === 0;
      if (segment.style.flexGrow !== amount) segment.style.flexGrow = amount;
    }

    pending.sort((a, b) => timeValue(a) - timeValue(b) || a.id.localeCompare(b.id));
    updateQueue(dashboard, pending);
    updateChart(dashboard);
  };
})();
