"use strict";

const WarehouseSolver = (() => {
  function adjacency(names, edges) {
    const adj = Object.fromEntries(names.map(name => [name, []]));
    for (const [a, b] of edges) {
      adj[a].push(b);
      adj[b].push(a);
    }
    return adj;
  }

  function countConflicts(assign, edges) {
    return edges.filter(([a, b]) => assign[a] !== undefined && assign[a] === assign[b]).length;
  }

  function isForest(nodes, adj) {
    const remaining = new Set(nodes), seen = new Set();
    for (const root of nodes) {
      if (seen.has(root)) continue;
      const stack = [[root, null]];
      seen.add(root);
      while (stack.length) {
        const [node, parent] = stack.pop();
        for (const next of adj[node]) {
          if (!remaining.has(next) || next === parent) continue;
          if (seen.has(next)) return false;
          seen.add(next);
          stack.push([next, node]);
        }
      }
    }
    return true;
  }

  function findCutset(names, adj) {
    for (let size = 0; size <= names.length; size++) {
      let found = null;
      function choose(start, selected) {
        if (found) return;
        if (selected.length === size) {
          const cut = new Set(selected);
          if (isForest(names.filter(name => !cut.has(name)), adj)) found = selected.slice();
          return;
        }
        for (let i = start; i <= names.length - (size - selected.length); i++) {
          selected.push(names[i]);
          choose(i + 1, selected);
          selected.pop();
          if (found) return;
        }
      }
      choose(0, []);
      if (found) return found;
    }
    throw new Error("Không tìm được tập cắt chu trình.");
  }

  function exact(names, edges, zoneCount, branchLimit = 100000) {
    const adj = adjacency(names, edges);
    const cutset = findCutset(names, adj);
    const cut = new Set(cutset);
    const rest = names.filter(name => !cut.has(name));
    const colors = Array.from({ length: zoneCount }, (_, i) => i);
    const steps = [];
    let branches = 0, tried = 0, limited = false, result = null, details = null;
    const add = (title, description, assign = {}, focus = []) =>
      steps.push({ title, description, assign: Object.assign(Object.create(null), assign), focus: focus.slice() });
    add("Mô hình CSP", `${names.length} hóa chất, ${edges.length} cặp không tương thích, ${zoneCount} khu. Mỗi cặp nối với nhau phải ở khác khu.`);
    add("Tìm tập cắt chu trình", `Tập cắt nhỏ nhất S = {${cutset.join(", ") || "rỗng"}}. Bỏ S, phần còn lại là một rừng.`, {}, cutset);

    function solveForest(assigned) {
      const domains = Object.fromEntries(rest.map(name => [name, colors.filter(color =>
        !adj[name].some(other => assigned[other] === color))]));
      if (rest.some(name => domains[name].length === 0)) return null;
      const order = [], parent = Object.create(null), seen = new Set();
      for (const root of rest) {
        if (seen.has(root)) continue;
        const queue = [root];
        seen.add(root);
        parent[root] = null;
        for (let i = 0; i < queue.length; i++) {
          const node = queue[i];
          order.push(node);
          for (const next of adj[node]) {
            if (!cut.has(next) && !seen.has(next)) {
              seen.add(next);
              parent[next] = node;
              queue.push(next);
            }
          }
        }
      }
      const filtered = Object.fromEntries(rest.map(name => [name, domains[name].slice()]));
      for (const node of order.slice().reverse()) {
        const p = parent[node];
        if (p === null) continue;
        filtered[p] = filtered[p].filter(color => filtered[node].some(childColor => childColor !== color));
        if (filtered[p].length === 0) return null;
      }
      const solution = Object.assign(Object.create(null), assigned);
      for (const node of order) {
        const p = parent[node];
        const value = filtered[node].find(color => p === null || color !== solution[p]);
        if (value === undefined) return null;
        solution[node] = value;
      }
      return { solution, order, parent, domains };
    }

    const assigned = Object.create(null);
    function search(index) {
      if (index === cutset.length) {
        tried++;
        const solved = solveForest(assigned);
        if (solved) { result = solved.solution; details = solved; return true; }
        return false;
      }
      const name = cutset[index];
      for (const color of colors) {
        if (branches >= branchLimit) { limited = true; return false; }
        branches++;
        if (adj[name].some(other => assigned[other] === color)) continue;
        assigned[name] = color;
        if (search(index + 1)) return true;
        delete assigned[name];
        if (limited) return false;
      }
      return false;
    }
    search(0);

    if (result) {
      const partial = Object.assign(Object.create(null), Object.fromEntries(cutset.map(name => [name, result[name]])));
      add("Gán tập cắt", `Lần gán hợp lệ thứ ${tried}: ${cutset.map(name => `${name} → Khu ${result[name] + 1}`).join(", ") || "tập cắt rỗng"}.`, partial, cutset);
      const reduced = rest.filter(name => details.domains[name].length < zoneCount).length;
      add("Forward checking", `Loại khu của các hóa chất thuộc tập cắt khỏi miền của láng giềng. Có ${reduced} hóa chất bị thu hẹp miền.`, partial);
      add("Duyệt BFS", `Thứ tự duyệt rừng: ${details.order.join(" → ") || "không có đỉnh còn lại"}.`, partial);
      add("Lọc ngược DAC", "Duyệt từ lá về gốc, giữ một khu của cha nếu con còn ít nhất một khu khác. Không miền nào rỗng.", partial);
      for (const name of details.order) {
        partial[name] = result[name];
        const p = details.parent[name];
        add("Gán xuôi", `${name} → Khu ${result[name] + 1}${p === null ? " (gốc)" : `, khác khu của ${p}`}.`, partial, [name]);
      }
      add("Hoàn thành", `Đã kiểm tra ${edges.length} cặp đã nhập: không có xung đột theo mô hình.`, result);
    } else if (limited) {
      add("Chưa kết luận", `Đã đạt giới hạn ${branchLimit.toLocaleString("vi-VN")} nhánh. Chưa thể kết luận có nghiệm hay vô nghiệm.`);
    } else {
      add("Vô nghiệm", `Đã duyệt hết các cách gán tập cắt. Không tồn tại cách phân hợp lệ với ${zoneCount} khu.`);
    }
    return { steps, status: result ? "success" : limited ? "limited" : "unsatisfiable", cutset, branches, tried };
  }

  function anneal(names, edges, zoneCount, maxSteps, random = Math.random) {
    const steps = [];
    const assign = Object.fromEntries(names.map(name => [name, Math.floor(random() * zoneCount)]));
    let conflicts = countConflicts(assign, edges), best = conflicts, temperature = 2, attempted = 0;
    const add = (title, description, focus = []) => steps.push({
      title, description, assign: Object.assign(Object.create(null), assign), focus: focus.slice(), conflicts, best, temperature
    });
    add("Khởi tạo ngẫu nhiên", `Gán ngẫu nhiên một khu cho mỗi hóa chất. Ban đầu có ${conflicts} cặp xung đột.`);
    while (conflicts > 0 && attempted < maxSteps) {
      const name = names[Math.floor(random() * names.length)];
      const old = assign[name];
      const pick = Math.floor(random() * (zoneCount - 1));
      const next = pick >= old ? pick + 1 : pick;
      assign[name] = next;
      const candidate = countConflicts(assign, edges);
      const delta = candidate - conflicts;
      const probability = delta > 0 ? Math.exp(-delta / temperature) : 1;
      const accepted = delta <= 0 || random() < probability;
      if (accepted) conflicts = candidate;
      else assign[name] = old;
      attempted++;
      best = Math.min(best, conflicts);
      const deltaText = delta > 0 ? `+${delta}` : `${delta}`;
      const reason = delta > 0 ? ` Xác suất chấp nhận bước xấu: ${(probability * 100).toFixed(1)}%.` : "";
      add(`Bước thử ${attempted}`, `Thử chuyển ${name}: Khu ${old + 1} → Khu ${next + 1}; thay đổi xung đột Δ = ${deltaText}. ${accepted ? "Chấp nhận" : "Từ chối"}.${reason} Còn ${conflicts} xung đột.`, [name]);
      temperature *= 0.995;
    }
    const success = conflicts === 0;
    add(success ? "Hoàn thành" : "Hết giới hạn bước",
      success ? `Tìm được cách phân thỏa các ràng buộc đã nhập sau ${attempted} bước thử.` : `Còn ${conflicts} xung đột sau ${attempted} bước; tốt nhất đã gặp: ${best}. Lần chạy này chưa tìm được nghiệm, không chứng minh vô nghiệm.`);
    return { steps, status: success ? "success" : "not-found", attempted, best };
  }

  function annealWithRestarts(names, edges, zoneCount, maxSteps, maxAttempts = 3, random = Math.random) {
    const steps = [];
    let bestStep = null, attempts = 0, attempted = 0, status = "not-found";
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const run = anneal(names, edges, zoneCount, maxSteps, random);
      attempts = attempt;
      attempted += run.attempted;
      for (const step of run.steps) {
        if (!bestStep || step.conflicts < bestStep.conflicts) bestStep = { ...step, attempt };
        steps.push({ ...step, title: `Lần ${attempt}: ${step.title}`, attempt, best: bestStep.conflicts });
      }
      if (run.status === "success") {
        status = "success";
        break;
      }
    }
    if (status === "not-found") {
      steps.push({
        ...bestStep,
        title: "Phương án tốt nhất đã gặp",
        description: `Sau ${attempts} lần thử, phương án tốt nhất ở lần ${bestStep.attempt} còn ${bestStep.conflicts} cặp xung đột. Đây chưa phải nghiệm hợp lệ và không chứng minh vô nghiệm.`,
        best: bestStep.conflicts,
        focus: []
      });
    }
    return { steps, status, attempts, attempted, best: bestStep.conflicts };
  }

  function minimumZones(names, edges, min = 2, max = 6, branchLimit = 100000) {
    for (let zones = min; zones <= max; zones++) {
      const result = exact(names, edges, zones, branchLimit);
      if (result.status === "limited") return { status: "limited", zones };
      if (result.status === "success") return { status: "success", zones };
    }
    return { status: "not-found" };
  }

  return { adjacency, countConflicts, findCutset, isForest, exact, anneal, annealWithRestarts, minimumZones };
})();

if (typeof module !== "undefined" && module.exports) module.exports = WarehouseSolver;
