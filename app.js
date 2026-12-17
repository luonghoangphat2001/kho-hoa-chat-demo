"use strict";

const STORAGE_KEY = "chemical-warehouse.local.v3";
const COLORS = ["#4c91dc", "#e7a847", "#66b584", "#b687d1", "#e77575", "#52b7ba"];
const CHEMICALS = [
  "Axit clohidric", "Natri hydroxit", "Axit nitric", "Axit axetic", "Axeton",
  "Etanol", "Hydro peroxit", "Isopropanol", "Glycerol",
  "Axit sunfuric", "Natri hypoclorit", "Amoniac dung dịch"
];
const LEGACY_SAMPLE_ITEMS = [
  [[0, 10, "L"], [1, 5, "kg"], [4, 6, "L"]],
  [[2, 4, "L"], [5, 12, "L"], [8, 8, "kg"]],
  [[3, 10, "L"], [6, 5, "L"], [7, 8, "L"]],
  [[0, 20, "L"], [4, 10, "L"], [8, 5, "kg"]],
  [[1, 15, "kg"], [5, 10, "L"], [7, 6, "L"]],
  [[2, 3, "L"], [3, 8, "L"], [8, 12, "kg"]],
  [[4, 6, "L"], [5, 18, "L"], [6, 4, "L"]],
  [[0, 8, "L"], [2, 5, "L"], [7, 10, "L"]],
  [[1, 7, "kg"], [3, 12, "L"], [6, 3, "L"]],
  [[4, 5, "L"], [7, 12, "L"], [8, 10, "kg"]]
];
const RULE_PAIRS = [
  [0, 1], [0, 2], [1, 2], [1, 3], [2, 3], [2, 4], [2, 5], [3, 6],
  [4, 6], [5, 6], [2, 7], [6, 7], [2, 8], [6, 8],
  [1, 9], [4, 9], [5, 9], [6, 9], [9, 10], [9, 11],
  [0, 10], [2, 10], [3, 10], [10, 11],
  [0, 11], [2, 11], [3, 11], [6, 11]
];
const UNITS = ["kg", "g", "L", "mL", "chai", "can", "thùng"];
const PAGE_META = {
  overview: ["Tổng quan kho", "Theo dõi đơn nhập và hàng đã ghi nhận"],
  orders: ["Nhận hàng", "Theo dõi xử lý đơn, lịch kho và chuyển vào tồn kho"],
  inventory: ["Tồn kho", "Tổng hợp số lượng theo hóa chất và đơn vị"],
  chemicals: ["Danh mục hóa chất", "Quản lý danh mục dùng trong đơn nhập"],
  rules: ["Quy tắc kho", "Các cặp cần tách khu theo hồ sơ đã được xác minh"],
  activity: ["Lịch sử thao tác", "Nhật ký hoạt động được lưu trên thiết bị"]
};
const $ = id => document.getElementById(id);
let storageReady = true;
let storageError = "";
let needsInitialSave = false;
let sampleMigrationMessage = "";
let state;
let selectedOrderId = null;

function makeId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function makeSampleOrders() {
  const samples = [
    {
      supplier: "Demo Cycle Cutset · |S|=2, 6 chất (2 khu vô nghiệm / 3 khu có nghiệm)",
      items: [[0, 8, "L"], [1, 7, "kg"], [9, 5, "L"], [10, 6, "L"], [11, 5, "L"], [5, 12, "L"]]
    },
    {
      supplier: "Demo Đồ thị dày · |S|=3, 8 chất (3 khu vô nghiệm / 4 khu có nghiệm)",
      items: [[0, 6, "L"], [1, 8, "kg"], [2, 4, "L"], [3, 5, "L"], [6, 3, "L"], [9, 6, "L"], [10, 5, "L"], [11, 4, "L"]]
    },
    {
      supplier: "Demo Toàn kho 12 chất · |S|=4 (3 khu vô nghiệm / 4 khu có nghiệm)",
      items: CHEMICALS.map((_, index) => [index, index + 1, index % 2 === 0 ? "kg" : "L"])
    }
  ];
  return samples.map(({ supplier, items }, index) => {
    const id = `A${index + 3}-HCBQ`;
    return {
      id,
      supplier,
      createdAt: new Date().toISOString(),
      status: "draft",
      lines: items.map(([chemical, quantity, unit], lineIndex) => ({
        id: `${id}-${lineIndex + 1}`,
        chemical: CHEMICALS[chemical],
        quantity,
        unit
      })),
      plan: null,
      receivedAt: null
    };
  });
}

function addSampleOrders(target) {
  const existingIds = new Set(target.orders.map(order => order.id.toLocaleLowerCase("vi-VN")));
  const availableChemicals = new Set(target.chemicals);
  let added = 0;
  let missing = 0;
  for (const [index, order] of makeSampleOrders().entries()) {
    const legacyId = `mau-${String(index + 1).padStart(2, "0")}`;
    if (existingIds.has(order.id.toLocaleLowerCase("vi-VN")) || existingIds.has(legacyId)) continue;
    if (!order.lines.every(line => availableChemicals.has(line.chemical))) {
      missing++;
      continue;
    }
    target.orders.push(order);
    added++;
  }
  return { added, missing };
}

function updateOldSampleOrders(target) {
  const existingIds = new Set(target.orders.map(order => order.id.toLocaleLowerCase("vi-VN")));
  let updated = 0;
  let skipped = 0;
  for (const [index, replacement] of makeSampleOrders().entries()) {
    const legacyId = `MAU-${String(index + 1).padStart(2, "0")}`;
    const orderIndex = target.orders.findIndex(order => order.id === legacyId);
    if (orderIndex === -1) continue;
    const order = target.orders[orderIndex];
    const originalLines = LEGACY_SAMPLE_ITEMS[index];
    const unchanged = order.status === "draft" && !order.plan && !order.receivedAt && !order.warehouseDate &&
      order.supplier === "Đơn mẫu · nhà cung cấp chưa khai báo" &&
      order.lines.length === originalLines.length &&
      order.lines.every((line, lineIndex) => {
        const [chemical, quantity, unit] = originalLines[lineIndex];
        return line.id === `${legacyId}-${lineIndex + 1}` && line.chemical === CHEMICALS[chemical] &&
          line.quantity === quantity && line.unit === unit;
      });
    if (!unchanged || existingIds.has(replacement.id.toLocaleLowerCase("vi-VN")) ||
        !replacement.lines.every(line => target.chemicals.includes(line.chemical))) {
      skipped++;
      continue;
    }
    replacement.createdAt = order.createdAt;
    target.orders[orderIndex] = replacement;
    existingIds.add(replacement.id.toLocaleLowerCase("vi-VN"));
    updated++;
  }
  return { updated, skipped };
}

function initialState() {
  const rules = RULE_PAIRS.map(([a, b]) => ({
    a: CHEMICALS[a],
    b: CHEMICALS[b],
    source: "Dữ liệu tham khảo ban đầu · cần xác minh SDS"
  }));
  return {
    version: 1,
    sampleOrdersInitialized: true,
    sampleOrdersVersion: 2,
    chemicals: CHEMICALS.slice(),
    rules,
    orders: [
      {
        id: "A1-HCBQ",
        supplier: "Demo Tree-CSP · Đồ thị cây 5 chất (|S|=0 · cần 2 khu)",
        createdAt: new Date().toISOString(),
        status: "draft",
        lines: [
          { id: "A1-1", chemical: CHEMICALS[3], quantity: 10, unit: "L" },
          { id: "A1-2", chemical: CHEMICALS[6], quantity: 5, unit: "L" },
          { id: "A1-3", chemical: CHEMICALS[7], quantity: 8, unit: "L" },
          { id: "A1-4", chemical: CHEMICALS[1], quantity: 4, unit: "kg" },
          { id: "A1-5", chemical: CHEMICALS[8], quantity: 3, unit: "kg" }
        ],
        plan: null,
        receivedAt: null
      },
      {
        id: "A2-HCBQ",
        supplier: "Demo TT7 vs SA · Chu trình tam giác 6 chất (|S|=1 · 2 khu vô nghiệm / 3 khu có nghiệm)",
        createdAt: new Date().toISOString(),
        status: "draft",
        lines: [
          { id: "A2-1", chemical: CHEMICALS[1], quantity: 15, unit: "kg" },
          { id: "A2-2", chemical: CHEMICALS[2], quantity: 4, unit: "L" },
          { id: "A2-3", chemical: CHEMICALS[3], quantity: 8, unit: "L" },
          { id: "A2-4", chemical: CHEMICALS[4], quantity: 6, unit: "L" },
          { id: "A2-5", chemical: CHEMICALS[5], quantity: 12, unit: "L" },
          { id: "A2-6", chemical: CHEMICALS[7], quantity: 6, unit: "L" }
        ],
        plan: null,
        receivedAt: null
      },
      ...makeSampleOrders()
    ],
    activity: []
  };
}

function isValidState(value) {
  return value && value.version === 1 &&
    Array.isArray(value.chemicals) &&
    value.chemicals.every(item => typeof item === "string") &&
    Array.isArray(value.rules) &&
    value.rules.every(rule => rule && typeof rule.a === "string" && typeof rule.b === "string") &&
    Array.isArray(value.orders) &&
    value.orders.every(order => order && typeof order.id === "string" &&
      typeof order.status === "string" && Array.isArray(order.lines) &&
      (order.warehouseDate === undefined || order.warehouseDate === null ||
        typeof order.warehouseDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(order.warehouseDate)) &&
      order.lines.every(line => line && typeof line.chemical === "string" &&
        Number.isFinite(line.quantity) && typeof line.unit === "string")) &&
    Array.isArray(value.activity);
}

function loadState() {
  let saved;
  try {
    saved = localStorage.getItem(STORAGE_KEY);
  } catch (error) {
    storageReady = false;
    storageError = `Không đọc được dữ liệu lưu cục bộ: ${error.message}`;
    return initialState();
  }
  if (saved === null) {
    needsInitialSave = true;
    return initialState();
  }
  try {
    const parsed = JSON.parse(saved);
    if (!isValidState(parsed)) throw new Error("Cấu trúc dữ liệu không hợp lệ.");
    if (parsed.sampleOrdersVersion !== 2) {
      const { skipped } = updateOldSampleOrders(parsed);
      parsed.sampleOrdersVersion = 2;
      needsInitialSave = true;
      if (skipped) {
        sampleMigrationMessage = `Giữ nguyên ${skipped} đơn mẫu đã thay đổi hoặc không thể cập nhật.`;
      }
    }
    if (parsed.sampleOrdersInitialized !== true) {
      const { missing } = addSampleOrders(parsed);
      parsed.sampleOrdersInitialized = true;
      needsInitialSave = true;
      if (missing) {
        sampleMigrationMessage += `${sampleMigrationMessage ? " " : ""}${missing} đơn mẫu chưa được thêm vì thiếu hóa chất trong danh mục.`;
      }
    }
    return parsed;
  } catch (error) {
    storageReady = false;
    storageError = `Dữ liệu lưu cục bộ bị lỗi, chưa thể ghi đè: ${error.message}`;
    return initialState();
  }
}

function saveState() {
  if (!storageReady) {
    showMessage(storageError || "Không thể ghi dữ liệu cục bộ.", false);
    return false;
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch (error) {
    storageError = `Không lưu được dữ liệu trên trình duyệt: ${error.message}`;
    showMessage(storageError, false);
    return false;
  }
}

function showMessage(text, success) {
  $("message").textContent = text;
  $("message").classList.toggle("ok", Boolean(success));
}

function recordActivity(text) {
  state.activity.unshift({
    at: new Date().toISOString(),
    text
  });
  if (state.activity.length > 200) state.activity.length = 200;
}

function commit(text, success = true) {
  recordActivity(text);
  const saved = saveState();
  renderAll();
  if (saved) showMessage(text, success);
}

function el(tag, text = "", className = "") {
  const node = document.createElement(tag);
  if (text !== "") node.textContent = text;
  if (className) node.className = className;
  return node;
}

function button(text, handler, className = "button secondary small") {
  const node = el("button", text, className);
  node.type = "button";
  node.addEventListener("click", handler);
  return node;
}

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString("vi-VN");
}

function dateInputValue(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatDateInput(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return "—";
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString("vi-VN");
}

function statusLabel(order) {
  if (order.status === "received") return ["Đã vào kho", "received"];
  if (order.status === "scheduled") return ["Đã lên lịch", "scheduled"];
  if (order.status === "planned" && order.plan && order.plan.status === "success") return ["Chờ kho chốt ngày", "ready"];
  return ["Chờ xử lý", "draft"];
}

function setPage(page) {
  const active = PAGE_META[page] ? page : "overview";
  for (const id of Object.keys(PAGE_META)) {
    $(id).hidden = id !== active;
  }
  $("pageSwitcher").value = active;
  for (const link of document.querySelectorAll(".sidebar nav a")) {
    if (link.hash === `#${active}`) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  $("pageTitle").textContent = PAGE_META[active][0];
  $("pageSubtitle").textContent = PAGE_META[active][1];
}

function goTo(page) {
  if (window.location.hash === `#${page}`) setPage(page);
  else window.location.hash = page;
}

function clearPlans() {
  for (const order of state.orders) {
    if (order.status !== "received") {
      order.plan = null;
      order.status = "draft";
      order.warehouseDate = null;
    }
  }
}

function renderDashboard() {
  const pending = state.orders.filter(order => order.status === "draft").length;
  const ready = state.orders.filter(order => order.status === "planned" || order.status === "scheduled").length;
  const lots = state.orders.filter(order => order.status === "received").reduce((total, order) => total + order.lines.length, 0);
  $("statPending").textContent = pending;
  $("statReady").textContent = ready;
  $("statLots").textContent = lots;
  const body = $("recentOrders");
  body.replaceChildren();
  const recent = state.orders.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 6);
  if (!recent.length) {
    body.appendChild(emptyRow(4, "Chưa có đơn nhập. Tạo đơn để bắt đầu."));
    return;
  }
  for (const order of recent) {
    const row = el("tr");
    const code = el("td");
    code.append(el("span", order.id, "row-title"), el("span", formatDate(order.createdAt), "row-sub"));
    const supplier = el("td", order.supplier || "Chưa khai báo");
    const count = el("td", `${order.lines.length} mặt hàng`);
    const status = el("td");
    const [label, style] = statusLabel(order);
    status.appendChild(el("span", label, `status ${style}`));
    row.append(code, supplier, count, status);
    row.tabIndex = 0;
    row.style.cursor = "pointer";
    row.addEventListener("click", () => openOrder(order.id));
    body.appendChild(row);
  }
}

function emptyRow(columns, text) {
  const row = el("tr");
  const cell = el("td", text, "empty");
  cell.colSpan = columns;
  row.appendChild(cell);
  return row;
}

function openOrder(id) {
  selectedOrderId = id;
  $("orderSearch").value = "";
  $("orderStatusFilter").value = "all";
  goTo("orders");
  renderOrders();
}

function renderOrders() {
  const query = $("orderSearch").value.trim().toLocaleLowerCase("vi-VN");
  const statusFilter = $("orderStatusFilter").value;
  const sorted = state.orders.slice().sort((a, b) =>
    a.id.localeCompare(b.id, "vi", { numeric: true }) || b.createdAt.localeCompare(a.createdAt));
  const visible = sorted.filter(order => {
    const matchesText = `${order.id} ${order.supplier || ""}`.toLocaleLowerCase("vi-VN").includes(query);
    return matchesText && (statusFilter === "all" || order.status === statusFilter);
  });
  const selected = visible.find(order => order.id === selectedOrderId) || visible[0];
  if (selected) selectedOrderId = selected.id;
  $("orderCount").textContent = visible.length === sorted.length
    ? `${sorted.length} đơn`
    : `${visible.length} / ${sorted.length} đơn`;
  $("orderDraftCount").textContent = state.orders.filter(order => order.status === "draft").length;
  $("orderPlannedCount").textContent = state.orders.filter(order => order.status === "planned").length;
  $("orderScheduledCount").textContent = state.orders.filter(order => order.status === "scheduled").length;
  $("orderReceivedCount").textContent = state.orders.filter(order => order.status === "received").length;
  const list = $("orderList");
  list.replaceChildren();
  for (const order of visible) {
    const item = el("button", "", `order-item${order.id === selectedOrderId ? " selected" : ""}`);
    item.type = "button";
    const left = el("span");
    const meta = `${order.lines.length} mặt hàng · ${order.supplier || "Chưa có nhà cung cấp"}${order.warehouseDate ? ` · Lịch ${formatDateInput(order.warehouseDate)}` : ""}`;
    left.append(el("strong", order.id), el("small", meta));
    const [label, style] = statusLabel(order);
    item.append(left, el("span", label, `status ${style}`));
    item.addEventListener("click", () => {
      selectedOrderId = order.id;
      renderOrders();
    });
    list.appendChild(item);
  }
  if (!visible.length) {
    const emptyText = sorted.length ? "Không tìm thấy đơn phù hợp với điều kiện lọc." : "Chưa có đơn nhập. Tạo đơn để bắt đầu.";
    list.appendChild(el("div", emptyText, "empty"));
    $("orderDetail").replaceChildren(el("div", emptyText, "empty"));
    return;
  }
  renderOrderDetail(selected);
}

function appendPlan(order, parent) {
  if (!order.plan) return;
  const plan = order.plan;
  const successful = plan.status === "success";
  const summary = el("div", "", `plan-summary ${successful ? "good" : "bad"}`);
  const title = successful
    ? "Phương án xếp khu đã sẵn sàng"
    : plan.status === "unsatisfiable"
      ? "Chưa thể xếp khu theo quy tắc hiện tại"
      : plan.status === "inconsistent"
        ? "Cần rà soát phương án xếp khu"
        : "Chưa có phương án xếp khu hợp lệ";
  const description = plan.message || (successful
    ? `Đã sắp xếp ${Object.keys(plan.assignment || {}).length} mặt hàng vào ${plan.zoneCount} khu theo quy tắc kho đã khai báo. Hãy rà soát từng khu và xác nhận ngày kho dự kiến.`
    : plan.status === "unsatisfiable"
      ? `Các mặt hàng hiện chưa thể được xếp vào ${plan.zoneCount} khu theo quy tắc kho. Hãy tăng số khu khả dụng hoặc rà soát lại quy tắc và danh sách mặt hàng.`
      : plan.status === "inconsistent"
        ? "Kết quả phân khu cần được kiểm tra lại. Chưa thể lên lịch nhận hàng; vui lòng rà soát danh sách mặt hàng và quy tắc kho."
        : "Chưa tìm được phương án phân khu hợp lệ. Hãy kiểm tra số khu, danh sách mặt hàng và quy tắc kho, sau đó thử lại.");
  summary.append(el("strong", title));
  summary.append(el("p", description));
  if (successful) {
    const zones = el("div", "", "zone-list");
    for (let index = 0; index < plan.zoneCount; index++) {
      const chemicals = Object.entries(plan.assignment)
        .filter(([, zone]) => zone === index)
        .map(([chemical]) => chemical);
      const box = el("div", "", "zone-box");
      box.style.setProperty("--zone", COLORS[index % COLORS.length]);
      box.append(el("strong", `Khu ${index + 1}`), el("p", chemicals.join(", ") || "Không có mặt hàng"));
      zones.appendChild(box);
    }
    summary.appendChild(zones);
  }
  parent.appendChild(summary);
  if (Array.isArray(plan.stages) && plan.stages.length) {
    const stagesBox = el("div", "", "algorithm-stages");
    stagesBox.appendChild(el("h4", "Chi tiết thuật toán đã chạy"));
    for (const stage of plan.stages) {
      const item = el("div", "", "algorithm-stage");
      const head = el("div", "", "algorithm-stage-head");
      head.append(el("strong", stage.title), el("span", stage.result, `status ${stage.status}`));
      item.append(head, el("p", stage.detail));
      stagesBox.appendChild(item);
    }
    parent.appendChild(stagesBox);
  }
}

function renderOrderDetail(order) {
  const panel = $("orderDetail");
  panel.replaceChildren();
  const editable = order.status === "draft" || order.status === "planned";
  const head = el("div", "", "card-head");
  const heading = el("div");
  const [label, style] = statusLabel(order);
  heading.append(el("h3", order.id), el("p", `${order.supplier || "Chưa khai báo nhà cung cấp"} · Tạo ngày ${formatDate(order.createdAt)}`));
  head.append(heading, el("span", label, `status ${style}`));
  panel.appendChild(head);

  const table = el("div", "", "table-wrap order-lines");
  const tableEl = el("table");
  const thead = el("thead"), header = el("tr");
  for (const title of ["Hóa chất", "Số lượng", ""]) header.appendChild(el("th", title));
  thead.appendChild(header);
  const tbody = el("tbody");
  if (!order.lines.length) tbody.appendChild(emptyRow(3, "Chưa có mặt hàng trong đơn."));
  for (const line of order.lines) {
    const row = el("tr");
    row.append(el("td", line.chemical), el("td", `${line.quantity} ${line.unit}`));
    const action = el("td");
    if (editable) {
      action.appendChild(button("Xóa", () => {
        order.lines = order.lines.filter(item => item.id !== line.id);
        order.plan = null;
        order.status = "draft";
        order.warehouseDate = null;
        $("orderSearch").value = "";
        $("orderStatusFilter").value = "all";
        commit(`Xóa ${line.chemical} khỏi đơn ${order.id}.`);
      }, "button danger small"));
    }
    row.appendChild(action);
    tbody.appendChild(row);
  }
  tableEl.append(thead, tbody);
  table.appendChild(tableEl);
  panel.appendChild(table);

  if (editable) {
    const addTitle = el("h4", "Thêm mặt hàng");
    addTitle.style.margin = "17px 0 9px";
    panel.appendChild(addTitle);
    const form = el("form", "", "inline-form");
    const chemicalField = el("div", "", "field");
    chemicalField.append(el("label", "Hóa chất"));
    const chemical = el("select");
    chemical.required = true;
    for (const name of state.chemicals) chemical.add(new Option(name, name));
    chemicalField.appendChild(chemical);
    const quantityField = el("div", "", "field");
    quantityField.append(el("label", "Số lượng"));
    const quantity = el("input");
    quantity.type = "number";
    quantity.min = "0.001";
    quantity.step = "any";
    quantity.required = true;
    quantity.placeholder = "0";
    quantityField.appendChild(quantity);
    const unitField = el("div", "", "field");
    unitField.append(el("label", "Đơn vị"));
    const unit = el("select");
    for (const option of UNITS) unit.add(new Option(option, option));
    unitField.appendChild(unit);
    const submit = el("button", "＋ Thêm", "button");
    submit.type = "submit";
    form.append(chemicalField, quantityField, unitField, submit);
    form.addEventListener("submit", event => {
      event.preventDefault();
      const amount = Number(quantity.value);
      if (!Number.isFinite(amount) || amount <= 0) return showMessage("Số lượng phải lớn hơn 0.", false);
      const existing = order.lines.find(line => line.chemical === chemical.value && line.unit === unit.value);
      if (existing) existing.quantity += amount;
      else order.lines.push({ id: makeId("line"), chemical: chemical.value, quantity: amount, unit: unit.value });
      order.plan = null;
      order.status = "draft";
      order.warehouseDate = null;
      $("orderSearch").value = "";
      $("orderStatusFilter").value = "all";
      commit(`Thêm ${chemical.value} (${amount} ${unit.value}) vào đơn ${order.id}.`);
    });
    panel.appendChild(form);
    if (state.chemicals.length === 0) {
      chemical.disabled = true;
      submit.disabled = true;
      panel.appendChild(el("p", "Thêm hóa chất vào danh mục trước khi nhập dòng hàng.", "helper-text"));
    }

    const plannerBox = el("section", "", "planner-box");
    plannerBox.appendChild(el("h4", "Chọn thuật toán & lập phương án phân khu"));
    const planControls = el("div", "", "form-grid");
    const algorithmField = el("div", "", "field full");
    algorithmField.append(el("label", "Thuật toán xếp khu"));
    const algorithmSelect = el("select");
    algorithmSelect.id = "detailAlgorithm";
    algorithmSelect.add(new Option("Thuật toán 7 · CSP Đồ thị ràng buộc (Cycle Cutset + Tree-CSP)", "exact"));
    algorithmSelect.add(new Option("Thuật toán 1 · Simulated Annealing (Tôi luyện mô phỏng)", "sa"));
    algorithmSelect.value = order.plan && order.plan.algorithm === "sa" ? "sa" : "exact";
    algorithmField.appendChild(algorithmSelect);
    const zoneField = el("div", "", "field");
    zoneField.append(el("label", "Số khu khả dụng"));
    const zoneSelect = el("select");
    zoneSelect.id = "detailZones";
    for (let count = 2; count <= 6; count++) zoneSelect.add(new Option(`${count} khu`, String(count)));
    zoneSelect.value = String(order.plan && order.plan.zoneCount || 3);
    zoneField.appendChild(zoneSelect);
    const stepField = el("div", "", "field");
    stepField.append(el("label", "Giới hạn bước SA (mỗi lần thử)"));
    const stepsInput = el("input");
    stepsInput.id = "detailSteps";
    stepsInput.type = "number";
    stepsInput.min = "1";
    stepsInput.max = "5000";
    stepsInput.value = String((order.plan && order.plan.maxSteps) || 1000);
    stepField.appendChild(stepsInput);
    const syncAlgorithmFields = () => {
      stepField.hidden = algorithmSelect.value !== "sa";
    };
    syncAlgorithmFields();
    algorithmSelect.addEventListener("change", syncAlgorithmFields);
    planControls.append(algorithmField, zoneField, stepField);
    plannerBox.appendChild(planControls);

    const planActions = el("div", "", "form-actions");
    const planButton = el("button", order.plan ? "Tính lại phương án" : "Lập phương án xếp khu", "button");
    planButton.type = "button";
    planButton.disabled = order.lines.length === 0;
    planButton.addEventListener("click", () => createStoragePlan(order));
    planActions.appendChild(planButton);
    plannerBox.appendChild(planActions);
    panel.appendChild(plannerBox);
  } else if (order.status === "received") {
    panel.appendChild(el("p", `Đã ghi nhận nhập kho ngày ${formatDate(order.receivedAt)}.`, "plan-summary good"));
  }

  appendPlan(order, panel);
  if (order.status === "planned" && order.plan && order.plan.status === "success") {
    appendTransferScheduler(order, panel);
  } else if (order.status === "scheduled") {
    appendScheduledTransfer(order, panel);
  }
  if (editable) {
    const remove = button("Xóa đơn", () => {
      if (!window.confirm(`Xóa đơn ${order.id}?`)) return;
      state.orders = state.orders.filter(item => item.id !== order.id);
      selectedOrderId = state.orders[0] ? state.orders[0].id : null;
      commit(`Xóa đơn ${order.id}.`);
    }, "button danger small");
    remove.style.marginTop = "13px";
    panel.appendChild(remove);
  }
}

function appendTransferScheduler(order, panel) {
  const workflow = el("section", "", "transfer-panel");
  workflow.append(
    el("h4", "Chờ bộ phận kho chốt ngày"),
    el("p", "Phương án đã hợp lệ. Ghi ngày dự kiến chuyển vào kho để theo dõi; ứng dụng offline chưa xác thực danh tính người duyệt.")
  );
  const field = el("div", "", "field");
  const label = el("label", "Ngày kho dự kiến");
  label.htmlFor = "warehouseTransferDate";
  const dateInput = el("input");
  dateInput.id = "warehouseTransferDate";
  dateInput.type = "date";
  dateInput.min = dateInputValue();
  dateInput.value = order.warehouseDate || dateInputValue();
  field.append(label, dateInput);
  workflow.appendChild(field);
  const actions = el("div", "", "form-actions");
  actions.appendChild(button("Ghi nhận ngày kho", () => scheduleTransfer(order), "button"));
  workflow.appendChild(actions);
  panel.appendChild(workflow);
}

function appendScheduledTransfer(order, panel) {
  const isDue = Boolean(order.warehouseDate) && order.warehouseDate <= dateInputValue();
  const workflow = el("section", "", `transfer-panel${isDue ? " due" : ""}`);
  workflow.append(
    el("h4", isDue ? "Đến ngày chuyển vào kho" : "Đã lên lịch chuyển vào kho"),
    el("p", isDue
      ? `Ngày kho dự kiến: ${formatDateInput(order.warehouseDate)}. Kiểm tra hàng thực nhận trước khi chuyển vào tồn kho.`
      : `Ngày kho dự kiến: ${formatDateInput(order.warehouseDate)}. Chỉ có thể chuyển vào tồn kho từ ngày này.`)
  );
  if (isDue) {
    const confirmation = el("label", "", "confirm-row");
    const checkbox = el("input");
    checkbox.type = "checkbox";
    checkbox.id = "safetyConfirmed";
    const text = el("span", "Đã đối chiếu hàng thực nhận, nhãn/SDS và quy định lưu kho của cơ sở.");
    confirmation.append(checkbox, text);
    workflow.appendChild(confirmation);
  }
  const actions = el("div", "", "form-actions");
  const receive = button(
    isDue ? "Chuyển vào tồn kho" : `Chuyển vào kho từ ${formatDateInput(order.warehouseDate)}`,
    () => receiveOrder(order),
    "button"
  );
  receive.disabled = !isDue;
  actions.appendChild(receive);
  actions.appendChild(button("Ngưng chuyển giao", () => stopTransfer(order), "button danger"));
  workflow.appendChild(actions);
  panel.appendChild(workflow);
}

function scheduleTransfer(order) {
  if (order.status !== "planned" || !order.plan || order.plan.status !== "success") {
    return showMessage("Chỉ có thể lên lịch cho đơn đã có phương án hợp lệ.", false);
  }
  const date = $("warehouseTransferDate").value;
  const parsedDate = new Date(`${date}T00:00:00`);
  if (!date || Number.isNaN(parsedDate.getTime()) || dateInputValue(parsedDate) !== date) {
    return showMessage("Hãy chọn ngày kho hợp lệ.", false);
  }
  if (date < dateInputValue()) return showMessage("Ngày kho dự kiến không được ở quá khứ.", false);
  order.warehouseDate = date;
  order.status = "scheduled";
  $("orderSearch").value = "";
  $("orderStatusFilter").value = "all";
  commit(`Đã ghi nhận ngày kho dự kiến ${formatDateInput(date)} cho đơn ${order.id}.`);
}

function stopTransfer(order) {
  if (order.status !== "scheduled") return;
  const confirmed = window.confirm(
    `Ngưng chuyển giao đơn ${order.id}? Đơn sẽ quay về Chờ xử lý và cần lập lại phương án. Vì chưa vào kho nên tồn kho không thay đổi.`
  );
  if (!confirmed) return;
  order.status = "draft";
  order.plan = null;
  order.warehouseDate = null;
  $("orderSearch").value = "";
  $("orderStatusFilter").value = "all";
  commit(`Đã ngưng chuyển giao đơn ${order.id}; đơn quay về Chờ xử lý.`);
}

function buildStoragePlan(names, edges, zoneCount, algorithm, maxSteps = 1000) {
  const mode = algorithm === "sa" ? "sa" : "exact";
  if (mode === "exact") {
    const exact = WarehouseSolver.exact(names, edges, zoneCount);
    const exactAssignment = exact.status === "success"
      ? { ...exact.steps[exact.steps.length - 1].assign }
      : null;
    const exactVerified = exact.status !== "success" ||
      (names.every(name => exactAssignment[name] !== undefined) &&
        WarehouseSolver.countConflicts(exactAssignment, edges) === 0);
    const exactStage = {
      title: "Thuật toán 7 · Cycle Cutset + Tree-CSP",
      status: exact.status === "success" && exactVerified ? "ready" : "draft",
      result: exact.status === "success"
        ? exactVerified ? "Có nghiệm" : "Lỗi xác minh"
        : exact.status === "unsatisfiable" ? "Vô nghiệm" : "Chưa kết luận",
      detail: exact.status === "success" && !exactVerified
        ? "Thuật toán báo có nghiệm nhưng phương án không vượt qua kiểm tra lại toàn bộ hóa chất và quy tắc. Không thể dùng phương án này."
        : exact.status === "success"
        ? `Tìm thấy cách phân khu hợp lệ sau ${exact.branches} nhánh; tập cắt có ${exact.cutset.length} hóa chất.`
        : exact.status === "unsatisfiable"
          ? `Đã duyệt hết ${exact.branches} nhánh và chứng minh không có cách phân hợp lệ với ${zoneCount} khu theo các quy tắc đã nhập.`
          : `Đạt giới hạn sau ${exact.branches} nhánh; chưa thể kết luận có nghiệm hay vô nghiệm.`
    };
    const plan = {
      algorithm: "exact",
      zoneCount,
      assignment: {},
      status: exact.status,
      method: "Thuật toán 7 · Cycle Cutset + Tree-CSP",
      message: "",
      stages: [exactStage],
      conflicts: exact.status === "success" && exactVerified ? 0 : null
    };
    if (exact.status === "success") {
      if (exactVerified) {
        plan.assignment = exactAssignment;
        plan.message = `Thuật toán 7 đã sắp xếp ${names.length} mặt hàng vào ${zoneCount} khu (0 xung đột). Hãy rà soát từng khu và xác nhận ngày kho dự kiến.`;
      } else {
        plan.status = "inconsistent";
        plan.method = "Cần rà soát dữ liệu";
        plan.message = "Kết quả phân khu cần được kiểm tra lại. Chưa thể lên lịch nhận hàng; vui lòng rà soát danh sách mặt hàng và quy tắc kho.";
      }
    } else if (exact.status === "unsatisfiable") {
      plan.message = `Thuật toán 7 chứng minh không thể xếp ${names.length} mặt hàng vào ${zoneCount} khu theo quy tắc hiện tại. Hãy tăng số khu khả dụng hoặc rà soát lại quy tắc.`;
    } else {
      plan.status = "limited";
      plan.message = `Thuật toán 7 đạt giới hạn nhánh khi xếp ${names.length} mặt hàng vào ${zoneCount} khu. Bạn có thể chuyển sang Simulated Annealing để thử tìm phương án.`;
    }
    return plan;
  }

  const annealing = WarehouseSolver.annealWithRestarts(names, edges, zoneCount, maxSteps);
  const annealingAssignment = { ...annealing.steps[annealing.steps.length - 1].assign };
  const annealingVerified = annealing.status === "success" &&
    names.every(name => annealingAssignment[name] !== undefined) &&
    WarehouseSolver.countConflicts(annealingAssignment, edges) === 0;
  const annealingStage = {
    title: "Thuật toán 1 · Simulated Annealing",
    status: annealingVerified ? "ready" : "draft",
    result: annealing.status === "success"
      ? annealingVerified ? "Có nghiệm" : "Lỗi xác minh"
      : "Chưa tìm được",
    detail: annealing.status === "success" && !annealingVerified
      ? "SA báo tìm được nghiệm nhưng phương án không vượt qua kiểm tra lại toàn bộ hóa chất và quy tắc."
      : annealing.status === "success"
      ? `Bắt đầu bằng gán khu ngẫu nhiên rồi thử chuyển từng hóa chất. Tìm được phương án không còn xung đột sau ${annealing.attempts} lần thử, ${annealing.attempted} bước.`
      : `Bắt đầu bằng gán khu ngẫu nhiên rồi thử chuyển từng hóa chất. Đã thử ${annealing.attempts} lần, ${annealing.attempted} bước; phương án tốt nhất còn ${annealing.best} cặp xung đột. SA không chứng minh vô nghiệm.`
  };
  const plan = {
    algorithm: "sa",
    zoneCount,
    maxSteps,
    assignment: annealingVerified ? annealingAssignment : {},
    status: annealingVerified ? "success" : (annealing.status === "success" ? "inconsistent" : "limited"),
    method: "Thuật toán 1 · Simulated Annealing",
    message: "",
    stages: [annealingStage],
    conflicts: annealing.best
  };
  if (annealingVerified) {
    plan.message = `Simulated Annealing đã sắp xếp ${names.length} mặt hàng vào ${zoneCount} khu (0 xung đột). Hãy rà soát từng khu và xác nhận ngày kho dự kiến.`;
  } else if (annealing.status === "success") {
    plan.method = "Cần rà soát dữ liệu";
    plan.message = "Kết quả phân khu của SA cần được kiểm tra lại. Chưa thể lên lịch nhận hàng; vui lòng rà soát danh sách mặt hàng và quy tắc kho.";
  } else {
    plan.message = `Simulated Annealing chưa tìm được phương án 0 xung đột cho ${names.length} mặt hàng trong ${zoneCount} khu (tốt nhất còn ${annealing.best} xung đột). Hãy tăng số khu hoặc thử chạy lại.`;
  }
  return plan;
}

function createStoragePlan(order) {
  const zoneCount = Number($("detailZones").value);
  const algorithm = $("detailAlgorithm") && $("detailAlgorithm").value === "sa" ? "sa" : "exact";
  let maxSteps = 1000;
  if (algorithm === "sa") {
    maxSteps = Number($("detailSteps").value);
    if (!Number.isInteger(maxSteps) || maxSteps < 1 || maxSteps > 5000) {
      return showMessage("Giới hạn bước SA phải là số nguyên từ 1 đến 5000.", false);
    }
  }
  const names = [...new Set(order.lines.map(line => line.chemical))];
  const selected = new Set(names);
  const edges = state.rules
    .filter(rule => selected.has(rule.a) && selected.has(rule.b))
    .map(rule => [rule.a, rule.b]);
  const plan = buildStoragePlan(names, edges, zoneCount, algorithm, maxSteps);
  order.plan = plan;
  order.status = plan.status === "success" ? "planned" : "draft";
  order.warehouseDate = null;
  $("orderSearch").value = "";
  $("orderStatusFilter").value = "all";
  commit(`Lập phương án cho đơn ${order.id}: ${plan.message}`, plan.status === "success");
}

function receiveOrder(order) {
  if (order.status !== "scheduled" || !order.warehouseDate) {
    return showMessage("Đơn cần có ngày kho dự kiến trước khi chuyển vào tồn kho.", false);
  }
  if (order.warehouseDate > dateInputValue()) {
    return showMessage(`Chỉ có thể chuyển đơn vào kho từ ${formatDateInput(order.warehouseDate)}.`, false);
  }
  if (!order.plan || order.plan.status !== "success") return showMessage("Cần có phương án hợp lệ trước khi xác nhận nhận hàng.", false);
  if (!$("safetyConfirmed") || !$("safetyConfirmed").checked) return showMessage("Hãy xác nhận đã kiểm tra SDS, nhãn và quy định lưu kho trước khi ghi nhận.", false);
  order.status = "received";
  order.receivedAt = new Date().toISOString();
  $("orderSearch").value = "";
  $("orderStatusFilter").value = "all";
  commit(`Ghi nhận đơn ${order.id} đã nhập kho.`);
}

function renderInventory() {
  const query = $("inventorySearch").value.trim().toLocaleLowerCase("vi-VN");
  const tbody = $("inventoryRows");
  tbody.replaceChildren();
  const lots = [];
  for (const order of state.orders) {
    if (order.status !== "received") continue;
    for (const line of order.lines) {
      lots.push({ order, line, zone: order.plan && order.plan.assignment[line.chemical] });
    }
  }
  const filtered = lots.filter(({ order, line }) =>
    `${order.id} ${line.chemical}`.toLocaleLowerCase("vi-VN").includes(query));
  if (!filtered.length) {
    tbody.appendChild(emptyRow(4, lots.length ? "Không có mặt hàng khớp tìm kiếm." : "Chưa có lô nào được xác nhận nhận hàng."));
    return;
  }
  const totals = new Map();
  for (const lot of filtered) {
    const key = `${lot.line.chemical}\u0000${lot.line.unit}`;
    const total = totals.get(key) || {
      chemical: lot.line.chemical,
      unit: lot.line.unit,
      quantity: 0,
      lots: []
    };
    total.quantity += lot.line.quantity;
    total.lots.push(lot);
    totals.set(key, total);
  }
  const formatter = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 10 });
  const sortedTotals = [...totals.values()].sort((a, b) =>
    a.chemical.localeCompare(b.chemical, "vi") || a.unit.localeCompare(b.unit, "vi"));
  for (const total of sortedTotals) {
    const row = el("tr");
    row.append(el("td", total.chemical), el("td", `${formatter.format(total.quantity)} ${total.unit}`), el("td", `${total.lots.length} lô`));
    const detailCell = el("td");
    const details = el("details", "", "lot-details");
    details.appendChild(el("summary", "Xem các lô"));
    const list = el("ul", "", "lot-details-list");
    total.lots
      .sort((a, b) => (b.order.receivedAt || "").localeCompare(a.order.receivedAt || ""))
      .forEach(({ order, line, zone }) => {
        const zoneLabel = zone === undefined ? "Chưa gán khu" : `Khu ${zone + 1}`;
        list.appendChild(el("li", `${order.id} · ${formatter.format(line.quantity)} ${line.unit} · ${zoneLabel} · ${formatDate(order.receivedAt)}`));
      });
    details.appendChild(list);
    detailCell.appendChild(details);
    row.appendChild(detailCell);
    tbody.appendChild(row);
  }
}

function renderChemicals() {
  $("chemicalCount").textContent = `${state.chemicals.length} hóa chất`;
  const tbody = $("chemicalRows");
  tbody.replaceChildren();
  if (!state.chemicals.length) {
    tbody.appendChild(emptyRow(3, "Danh mục đang trống."));
    return;
  }
  for (const chemical of state.chemicals) {
    const usage = state.orders.filter(order => order.lines.some(line => line.chemical === chemical)).length;
    const row = el("tr");
    row.append(el("td", chemical), el("td", `${usage} đơn`));
    const action = el("td");
    const remove = button("Xóa", () => {
      if (usage) return showMessage("Không thể xóa chất đang được tham chiếu trong đơn nhập.", false);
      if (!window.confirm(`Xóa ${chemical} khỏi danh mục?`)) return;
      state.chemicals = state.chemicals.filter(item => item !== chemical);
      state.rules = state.rules.filter(rule => rule.a !== chemical && rule.b !== chemical);
      clearPlans();
      commit(`Xóa hóa chất ${chemical} khỏi danh mục.`);
    }, "button danger small");
    remove.disabled = usage > 0;
    action.appendChild(remove);
    row.appendChild(action);
    tbody.appendChild(row);
  }
  renderRuleSelectors();
}

function renderRuleSelectors() {
  for (const id of ["ruleA", "ruleB"]) {
    const select = $(id);
    const previous = select.value;
    select.replaceChildren();
    for (const chemical of state.chemicals) select.add(new Option(chemical, chemical));
    if (state.chemicals.includes(previous)) select.value = previous;
  }
  if (state.chemicals.length > 1 && $("ruleA").value === $("ruleB").value) $("ruleB").selectedIndex = 1;
  $("ruleA").disabled = state.chemicals.length < 2;
  $("ruleB").disabled = state.chemicals.length < 2;
  $("ruleForm").querySelector("button[type=submit]").disabled = state.chemicals.length < 2;
}

function renderRules() {
  $("ruleCount").textContent = `${state.rules.length} quy tắc`;
  const tbody = $("ruleRows");
  tbody.replaceChildren();
  if (!state.rules.length) {
    tbody.appendChild(emptyRow(3, "Chưa có quy tắc. Không có quy tắc không đồng nghĩa là tương thích."));
    return;
  }
  state.rules.forEach((rule, index) => {
    const row = el("tr");
    row.append(el("td", `${rule.a} — ${rule.b}`), el("td", rule.source || "Người dùng khai báo"));
    const action = el("td");
    action.appendChild(button("Xóa", () => {
      state.rules.splice(index, 1);
      clearPlans();
      commit(`Xóa quy tắc ${rule.a} — ${rule.b}.`);
    }, "button danger small"));
    row.appendChild(action);
    tbody.appendChild(row);
  });
}

function renderActivity() {
  const list = $("activityRows");
  list.replaceChildren();
  if (!state.activity.length) {
    list.appendChild(el("li", "Chưa có thao tác nào được ghi."));
    return;
  }
  for (const item of state.activity) {
    list.appendChild(el("li", `${new Date(item.at).toLocaleString("vi-VN")} · ${item.text}`));
  }
}

function renderAll() {
  renderDashboard();
  renderOrders();
  renderInventory();
  renderChemicals();
  renderRules();
  renderActivity();
}

function startNewOrder() {
  $("orderSearch").value = "";
  $("orderStatusFilter").value = "all";
  renderOrders();
  $("orderForm").hidden = false;
  $("orderCode").value = "";
  $("supplier").value = "";
  goTo("orders");
  $("orderCode").focus();
}

function exportBackup() {
  try {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = el("a");
    link.href = url;
    link.download = `kho-hoa-chat-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    showMessage("Đã tải bản sao lưu dữ liệu.", true);
  } catch (error) {
    showMessage(`Không tạo được bản sao lưu: ${error.message}`, false);
  }
}

state = loadState();
selectedOrderId = state.orders[0] ? state.orders[0].id : null;

window.addEventListener("hashchange", () => {
  setPage(window.location.hash.slice(1));
});
setPage(window.location.hash.slice(1));
$("pageSwitcher").addEventListener("change", event => goTo(event.target.value));

$("newOrder").addEventListener("click", startNewOrder);
$("addSampleOrders").addEventListener("click", () => {
  const { added, missing } = addSampleOrders(state);
  const detail = missing ? ` ${missing} đơn chưa được thêm vì thiếu hóa chất trong danh mục.` : "";
  if (!added) {
    return showMessage(`Không có đơn mẫu mới để thêm.${detail}`, false);
  }
  $("orderSearch").value = "";
  $("orderStatusFilter").value = "all";
  commit(`Đã thêm ${added} đơn mẫu vào danh sách.${detail}`);
});
$("quickNewOrder").addEventListener("click", startNewOrder);
$("quickOrders").addEventListener("click", () => goTo("orders"));
$("quickInventory").addEventListener("click", () => goTo("inventory"));
$("quickRules").addEventListener("click", () => goTo("rules"));
$("orderSearch").addEventListener("input", renderOrders);
$("orderStatusFilter").addEventListener("change", renderOrders);

$("orderForm").addEventListener("submit", event => {
  event.preventDefault();
  const id = $("orderCode").value.trim();
  if (!id) return showMessage("Nhập mã đơn trước khi tạo.", false);
  if (state.orders.some(order => order.id.toLocaleLowerCase("vi-VN") === id.toLocaleLowerCase("vi-VN"))) {
    return showMessage("Mã đơn đã tồn tại.", false);
  }
  const order = {
    id,
    supplier: $("supplier").value.trim(),
    createdAt: new Date().toISOString(),
    status: "draft",
    lines: [],
    plan: null,
    receivedAt: null,
    warehouseDate: null
  };
  state.orders.push(order);
  selectedOrderId = order.id;
  $("orderForm").hidden = true;
  commit(`Tạo đơn nhập ${order.id}.`);
});

$("chemicalForm").addEventListener("submit", event => {
  event.preventDefault();
  const name = $("chemicalName").value.trim();
  if (!name || name.length > 60) return showMessage("Tên hóa chất phải có từ 1 đến 60 ký tự.", false);
  if (state.chemicals.some(item => item.toLocaleLowerCase("vi-VN") === name.toLocaleLowerCase("vi-VN"))) {
    return showMessage("Hóa chất đã có trong danh mục.", false);
  }
  state.chemicals.push(name);
  $("chemicalName").value = "";
  commit(`Thêm hóa chất ${name} vào danh mục.`);
});

$("ruleForm").addEventListener("submit", event => {
  event.preventDefault();
  const a = $("ruleA").value, b = $("ruleB").value;
  if (!a || !b || a === b) return showMessage("Chọn hai hóa chất khác nhau.", false);
  const duplicate = state.rules.some(rule =>
    (rule.a === a && rule.b === b) || (rule.a === b && rule.b === a));
  if (duplicate) return showMessage("Quy tắc này đã tồn tại.", false);
  state.rules.push({ a, b, source: "Người dùng khai báo · cần xác minh" });
  clearPlans();
  commit(`Thêm quy tắc tách khu ${a} — ${b}.`);
});

$("inventorySearch").addEventListener("input", renderInventory);

$("exportData").addEventListener("click", exportBackup);
$("importButton").addEventListener("click", () => $("importFile").click());
$("importFile").addEventListener("change", async event => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    const imported = JSON.parse(await file.text());
    if (!isValidState(imported)) throw new Error("Tệp không đúng định dạng sao lưu của ứng dụng.");
    if (!window.confirm("Khôi phục sẽ thay thế toàn bộ dữ liệu hiện tại trên trình duyệt. Tiếp tục?")) return;
    state = imported;
    storageReady = true;
    storageError = "";
    selectedOrderId = state.orders[0] ? state.orders[0].id : null;
    if (saveState()) {
      renderAll();
      showMessage("Đã khôi phục bản sao lưu.", true);
    }
  } catch (error) {
    showMessage(`Không khôi phục được bản sao lưu: ${error.message}`, false);
  } finally {
    event.target.value = "";
  }
});

renderAll();
if (storageError) showMessage(storageError, false);
else if (needsInitialSave && saveState() && sampleMigrationMessage) showMessage(sampleMigrationMessage, false);
