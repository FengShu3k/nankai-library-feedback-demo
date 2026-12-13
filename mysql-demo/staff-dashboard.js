(() => {
  const metrics = [
    { key: "unassigned", label: "待分派", filter: { department: "unassigned" },
      icon: "M4 4h16l2 10v5a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1v-5L4 4ZM2 14h6l1.5 3h5l1.5-3h6M12 7v6m-3-3 3 3 3-3" },
    { key: "processing", label: "处理中", filter: { status: "processing" },
      icon: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 6.5V12l4 2.5" },
    { key: "coordinating", label: "待协同", filter: { status: "coordinating" },
      icon: "M3 7h17m-4-4 4 4-4 4M21 17H4m4-4-4 4 4 4" },
    { key: "closed", label: "已办结", filter: { status: "closed" },
      icon: "M20.7 9.5a9 9 0 1 1-4.9-5.7M8 11.5l4 4 9-10" }
  ];
  const categoryLabels = {
    consultation: "日常咨询",
    suggestion: "意见建议",
    repair: "设施报修",
    complaint: "服务投诉"
  };
  const statusLabels = Object.fromEntries(metrics.map(({ key, label }) => [key, label]));
  const registeredDate = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false
  });
  const percentage = new Intl.NumberFormat("zh-CN", { style: "percent", maximumFractionDigits: 1 });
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

  function setText(node, text) {
    if (node.textContent !== text) node.textContent = text;
  }

  function attribute(node, name, value) {
    if (node.getAttribute(name) !== value) node.setAttribute(name, value);
  }

  function vector(tag, attrs) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
    return node;
  }

  function icon(path, className = "dashboard-icon") {
    const svg = vector("svg", {
      class: className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor",
      "stroke-width": "1.8", "stroke-linejoin": "round", "stroke-linecap": "round",
      "aria-hidden": "true"
    });
    svg.append(vector("path", { d: path }));
    return svg;
  }

  function arrow() {
    return icon("m9 6 6 6-6 6", "dashboard-arrow");
  }

  function mountMetrics(view) {
    const cards = element("section", "dashboard-metrics");
    cards.setAttribute("aria-label", "反馈办理状态与占比");
    view.metrics = new Map();
    for (const { key, label, filter, icon: path } of metrics) {
      const card = button("dashboard-metric", () => view.openItem(filter));
      card.dataset.status = key;
      const symbol = element("span", "dashboard-symbol");
      symbol.append(icon(path));
      const count = element("strong", "dashboard-metric-count", "0");
      const share = element("span", "dashboard-share");
      const track = element("span", "dashboard-track");
      track.setAttribute("aria-hidden", "true");
      const fill = element("span", "dashboard-fill");
      track.append(fill);
      card.append(symbol, element("span", "dashboard-metric-label", label), arrow(), count, share, track);
      view.metrics.set(key, { card, count, label, share, fill });
      cards.append(card);
    }
    return cards;
  }

  function mountQueue(view) {
    const queue = element("section", "dashboard-block dashboard-tasks");
    queue.setAttribute("aria-labelledby", "dashboard-queue-heading");
    const header = element("div", "dashboard-section-title");
    const title = element("h3", "", "待办反馈");
    title.id = "dashboard-queue-heading";
    view.pendingCount = element("span", "dashboard-pending-count");
    title.append(view.pendingCount);
    const actions = element("div", "dashboard-queue-actions");
    view.order = button("dashboard-order", () => {
      view.newestFirst = !view.newestFirst;
      updateQueue(view);
    });
    view.orderText = element("span");
    view.order.append(icon("M3 5h10M3 10h7M3 15h4M18 4v16m-4-4 4 4 4-4"), view.orderText);
    const all = button("dashboard-all", () => view.openItem({ status: "open" }));
    all.append("查看全部", arrow());
    all.setAttribute("aria-label", "查看全部未办结反馈");
    actions.append(view.order, all);
    header.append(title, actions);
    view.queue = element("ul", "dashboard-queue");
    view.empty = element("div", "dashboard-empty");
    view.emptyText = element("p");
    view.empty.append(icon("M3 5h18v14H3zM3 13h5l2 3h4l2-3h5M8 9h8"), view.emptyText);
    queue.append(header, view.queue, view.empty);
    return queue;
  }

  function mountChart(view) {
    const panel = element("section", "dashboard-block dashboard-breakdown");
    panel.setAttribute("aria-labelledby", "dashboard-chart-heading");
    const header = element("div", "dashboard-section-title");
    const title = element("h3", "", "事项分布");
    title.id = "dashboard-chart-heading";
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
    header.append(title, scope);

    const chart = element("div", "dashboard-chart");
    const ring = element("div", "dashboard-ring");
    const plot = vector("svg", { viewBox: "0 0 120 120", "aria-hidden": "true", fill: "none" });
    const circle = { cx: "60", cy: "60", r: "48", "stroke-width": "15" };
    plot.append(vector("circle", { ...circle, class: "dashboard-ring-base" }));
    const center = element("div", "dashboard-center");
    view.chartCount = element("strong");
    view.chartLabel = element("span");
    center.append(view.chartCount, view.chartLabel);
    ring.append(plot, center);

    const legend = element("ul", "dashboard-legend");
    view.slices = new Map();
    for (const [key, label] of Object.entries(categoryLabels)) {
      const openCategory = () => view.openItem({ category: key, status: view.scope });
      const slice = vector("circle", {
        ...circle, class: "dashboard-slice", "data-category": key,
        pathLength: "100", transform: "rotate(-90 60 60)"
      });
      slice.addEventListener("click", openCategory);
      plot.append(slice);
      const row = element("li");
      const control = button("dashboard-category", openCategory);
      control.dataset.category = key;
      const value = element("strong", "dashboard-category-count");
      const share = element("span", "dashboard-share");
      control.append(element("span", "dashboard-dot"), element("span", "", label), value, share, arrow());
      row.append(control);
      legend.append(row);
      view.slices.set(key, { label, slice, control, value, share });
      for (const node of [slice, control]) {
        node.addEventListener("pointerenter", () => highlightChart(view, key));
        node.addEventListener("pointerleave", () => highlightChart(view));
      }
      control.addEventListener("focus", () => highlightChart(view, key));
      control.addEventListener("blur", () => highlightChart(view));
    }
    chart.append(ring, legend);
    panel.append(header, chart);
    return panel;
  }

  function mount(root) {
    const view = { root, rows: new Map(), scope: "", newestFirst: false };
    const heading = element("h2", "sr-only", "工作台概览");
    const details = element("div", "dashboard-details");
    details.append(mountQueue(view), mountChart(view));
    root.replaceChildren(heading, mountMetrics(view), details);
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

  function highlightChart(view, key = "") {
    view.highlight = key;
    const selected = view.slices.get(key);
    setText(view.chartCount, String(selected ? selected.amount : view.chartTotal));
    setText(view.chartLabel, selected?.label || (view.scope ? "未办结" : "累计登记"));
    for (const { slice, control } of view.slices.values()) {
      slice.classList.toggle("is-dimmed", !!selected && selected.slice !== slice);
      control.classList.toggle("is-highlighted", selected?.control === control);
    }
  }

  function updateChart(view) {
    const records = view.scope ? view.pending : view.entries;
    view.chartTotal = records.length;
    for (const [filter, toggle] of view.scopes) {
      attribute(toggle, "aria-pressed", String(filter === view.scope));
    }
    const counts = Object.fromEntries(Object.keys(categoryLabels).map(key => [key, 0]));
    for (const entry of records) {
      if (Object.hasOwn(counts, entry.category)) counts[entry.category]++;
    }
    let offset = 0;
    for (const [key, item] of view.slices) {
      const { slice, control, value, share, label } = item;
      item.amount = counts[key];
      const fraction = records.length ? item.amount / records.length : 0;
      const percent = records.length ? percentage.format(fraction) : "—";
      const length = fraction * 100;
      // A narrow gap separates categories without hiding small, non-zero slices.
      const gap = fraction === 1 ? 0 : Math.min(0.8, length / 6);
      attribute(slice, "stroke-dasharray", (length - gap) + " 100");
      attribute(slice, "stroke-dashoffset", String(-offset - gap / 2));
      attribute(slice, "visibility", item.amount ? "visible" : "hidden");
      offset += length;
      setText(value, String(item.amount));
      setText(share, percent);
      const scopeLabel = view.scope ? "未办结" : "全部";
      attribute(control, "aria-label", "查看" + scopeLabel + label + "，" + item.amount + " 条，占比 " + percent);
    }
    highlightChart(view, view.highlight);
  }

  function createQueueRow(view, entry) {
    const item = element("li", "dashboard-queue-item");
    const control = button("dashboard-ticket", () => view.openItem({ id: entry.id }));
    const title = element("span", "dashboard-ticket-title");
    const meta = element("span", "dashboard-ticket-meta");
    const details = element("span");
    const identity = element("span", "dashboard-identity");
    meta.append(details, identity);
    const status = element("span", "status-pill");
    const text = element("span", "dashboard-ticket-copy");
    text.append(title, meta);
    control.append(text, status, arrow());
    item.append(control);
    return { item, title, details, identity, status };
  }

  function updateQueue(view) {
    const focused = document.activeElement;
    const wasInQueue = view.queue.contains(focused);
    const pending = view.pending;
    setText(view.pendingCount, pending.length + " 条");
    view.order.hidden = pending.length < 2;
    attribute(view.order, "data-sort", view.newestFirst ? "descending" : "ascending");
    setText(view.orderText, view.newestFirst ? "最新优先" : "最早优先");
    attribute(view.order, "title", view.newestFirst ? "改为最早登记优先" : "改为最新登记优先");
    view.queue.hidden = pending.length === 0;
    view.empty.hidden = pending.length > 0;
    setText(view.emptyText, view.entries.length ? "所有反馈均已办结" : "暂无待办反馈");
    const shown = new Set();
    const visible = view.newestFirst ? pending.slice(-queueLimit).reverse() : pending.slice(0, queueLimit);
    for (const [index, entry] of visible.entries()) {
      shown.add(entry.id);
      if (!view.rows.has(entry.id)) view.rows.set(entry.id, createQueueRow(view, entry));
      const row = view.rows.get(entry.id);
      const currentStage = stage(entry);
      const time = timeValue(entry);
      const meta = [categoryLabels[entry.category], entry.department,
        Number.isFinite(time) && registeredDate.format(time)].filter(Boolean);
      setText(row.title, entry.subject || "无标题反馈");
      setText(row.details, meta.join(" · "));
      setText(row.identity, entry.internalNumber || entry.id);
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
    if ((wasInQueue && document.activeElement !== focused) || (focused === view.order && view.order.hidden)) {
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
      const key = stage(entry);
      if (Object.hasOwn(byStatus, key)) byStatus[key]++;
      if (entry.status !== "closed") pending.push(entry);
    }
    for (const [key, { card, count, label, share, fill }] of dashboard.metrics) {
      const amount = byStatus[key];
      const ratio = entries.length ? amount / entries.length : 0;
      const percent = entries.length ? percentage.format(ratio) : "—";
      setText(count, String(amount));
      setText(share, percent);
      const width = ratio * 100 + "%";
      if (fill.style.width !== width) fill.style.width = width;
      card.classList.toggle("has-pending", key === "unassigned" && amount > 0);
      const caption = key === "closed" ? "办结率" : "占总数";
      attribute(card, "aria-label", label + " " + amount + " 条，" + caption + percent + "，查看反馈");
      attribute(share, "title", caption + " " + percent);
    }
    dashboard.pending = pending.sort((a, b) => timeValue(a) - timeValue(b) || a.id.localeCompare(b.id));
    updateQueue(dashboard);
    updateChart(dashboard);
  };
})();
