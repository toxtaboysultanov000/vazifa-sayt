"use strict";

/* ========== 1. SOZLAMALAR VA HOLAT ========== */
const STORAGE_KEY = "taskflow-data";

const DEFAULT_CATEGORIES = [
  { id: "work", name: "Ish", color: "#5b4be0" },
  { id: "study", name: "O‘qish", color: "#2563eb" },
  { id: "personal", name: "Shaxsiy", color: "#db2777" },
  { id: "health", name: "Sog‘liq", color: "#16a34a" },
];

const PRIORITY_NAMES = { low: "Past", medium: "O‘rta", high: "Yuqori" };

const VIEW_TITLES = {
  dashboard: "Dashboard",
  all: "Barcha vazifalar",
  today: "Bugungi vazifalar",
  planned: "Rejalashtirilgan",
  important: "Muhim vazifalar",
  done: "Bajarilganlar",
  categories: "Kategoriyalar",
  settings: "Sozlamalar",
};

/* Har bir bo‘lim qaysi vazifalarni ko‘rsatishi */
const VIEW_FILTERS = {
  all: () => true,
  // Bugun: bugun tugaydigan yoki boshlangan, hali bajarilmagan (kechikkanlar ham) vazifalar
  today: (t) => t.due === todayISO() || (!t.done && t.start <= todayISO()),
  // Rejalashtirilgan: hali boshlanmagan vazifalar
  planned: (t) => !t.done && t.start > todayISO(),
  important: (t) => t.important,
  done: (t) => t.done,
};

let state = loadState();
let currentView = "dashboard";
let editingId = null;
let confirmAction = null;

/* ========== 2. YORDAMCHI FUNKSIYALAR ========== */
const $ = (selector) => document.querySelector(selector);

// Sana mahalliy vaqt bo‘yicha (toISOString UTC beradi, shuning uchun ishlatilmaydi)
function todayISO() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function formatDate(iso) {
  const [y, m, d] = iso.split("-");
  return `${d}.${m}.${y}`;
}

function makeId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

// Foydalanuvchi matnini HTML ichiga xavfsiz qo‘yish
function escapeHTML(text) {
  const map = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  return String(text).replace(/[&<>"']/g, (ch) => map[ch]);
}

const isOverdue = (t) => !t.done && t.due < todayISO();

function getCategory(id) {
  return state.categories.find((c) => c.id === id) || { name: "Kategoriyasiz", color: "#9ca3af" };
}

/* ========== 3. LOCAL STORAGE ========== */
function loadState() {
  const fallback = {
    tasks: [],
    categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
    theme: window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light",
    userName: "",
  };
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && Array.isArray(saved.tasks) && Array.isArray(saved.categories)) {
      return { ...fallback, ...saved };
    }
  } catch (error) {
    console.warn("Saqlangan ma’lumotni o‘qib bo‘lmadi:", error);
  }
  return fallback;
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (error) {
    console.warn("Saqlashda xato:", error);
    showToast("⚠️ Ma’lumot saqlanmadi: brauzer xotirasi yopiq yoki to‘lgan");
  }
}

// O‘zgarishdan keyin: saqlash va ekranni yangilash
function commit(message) {
  render();
  if (message) showToast(message);
  saveState();
}

/* ========== 4. CHIZISH (RENDER) ========== */
function render() {
  const isTaskView = currentView in VIEW_FILTERS;

  $("#dashboardView").hidden = currentView !== "dashboard";
  $("#tasksView").hidden = !isTaskView;
  $("#categoriesView").hidden = currentView !== "categories";
  $("#settingsView").hidden = currentView !== "settings";
  $("#pageTitle").textContent = VIEW_TITLES[currentView];

  document.querySelectorAll("#nav button").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === currentView);
  });
  document.querySelectorAll("[data-count]").forEach((el) => {
    el.textContent = state.tasks.filter(VIEW_FILTERS[el.dataset.count]).length;
  });

  renderDashboard();
  if (isTaskView) renderTaskList();
  if (currentView === "categories") renderCategories();
}

function renderDashboard() {
  const total = state.tasks.length;
  const done = state.tasks.filter((t) => t.done).length;
  const overdue = state.tasks.filter(isOverdue).length;
  const percent = total ? Math.round((done / total) * 100) : 0;

  $("#welcome").textContent = state.userName ? `Xush kelibsiz, ${state.userName}! 👋` : "Xush kelibsiz! 👋";

  const days = ["Yakshanba", "Dushanba", "Seshanba", "Chorshanba", "Payshanba", "Juma", "Shanba"];
  $("#todayDate").textContent = `Bugun: ${days[new Date().getDay()]}, ${formatDate(todayISO())}`;

  $("#statTotal").textContent = total;
  $("#statDone").textContent = done;
  $("#statActive").textContent = total - done - overdue; // kechikkanlar alohida sanaladi
  $("#statOverdue").textContent = overdue;
  $("#percent").textContent = `${percent}%`;
  $("#progressBar").style.width = `${percent}%`;
  $("#progress").setAttribute("aria-valuenow", percent);

  const recent = [...state.tasks].sort((a, b) => b.createdAt - a.createdAt).slice(0, 5);
  $("#recentList").innerHTML = recent.length
    ? recent.map(taskCard).join("")
    : emptyState("Hali vazifa yo‘q", "Birinchi vazifangizni qo‘shing.", true);
}

function taskCard(task) {
  const category = getCategory(task.category);
  const status = task.done
    ? '<span class="badge success">Bajarilgan</span>'
    : isOverdue(task)
      ? '<span class="badge overdue">Kechikkan</span>'
      : '<span class="badge">Jarayonda</span>';

  return `
    <article class="card task ${task.done ? "done" : ""}" data-id="${escapeHTML(task.id)}" style="--cat:${escapeHTML(category.color)}">
      <label class="check" style="margin:0">
        <input type="checkbox" data-action="toggle" ${task.done ? "checked" : ""} aria-label="Bajarildi deb belgilash">
      </label>
      <div class="task-body">
        <h4>${escapeHTML(task.title)}</h4>
        ${task.description ? `<p>${escapeHTML(task.description)}</p>` : ""}
        <div class="meta">
          <span class="badge"><i class="dot"></i>${escapeHTML(category.name)}</span>
          <span class="badge ${task.priority}">${PRIORITY_NAMES[task.priority]}</span>
          <span class="badge">📅 ${formatDate(task.start)} – ${formatDate(task.due)}</span>
          ${status}
        </div>
      </div>
      <div class="task-actions">
        <button class="icon-btn star ${task.important ? "on" : ""}" data-action="important" aria-pressed="${task.important}" aria-label="Muhim deb belgilash" title="Muhim">${task.important ? "★" : "☆"}</button>
        <button class="icon-btn" data-action="edit" aria-label="Tahrirlash" title="Tahrirlash">✏️</button>
        <button class="icon-btn" data-action="delete" aria-label="O‘chirish" title="O‘chirish">🗑️</button>
      </div>
    </article>`;
}

function emptyState(title, text, withButton) {
  return `
    <div class="empty">
      <div>📭</div>
      <h3>${title}</h3>
      <p>${text}</p>
      ${withButton ? '<button class="btn primary" data-action="add">＋ Vazifa qo‘shish</button>' : ""}
    </div>`;
}

function renderTaskList() {
  const query = $("#search").value.trim().toLowerCase();
  const category = $("#filterCategory").value;
  const priority = $("#filterPriority").value;
  const status = $("#filterStatus").value;
  const sort = $("#sort").value;

  const sorters = {
    dueAsc: (a, b) => a.due.localeCompare(b.due),
    dueDesc: (a, b) => b.due.localeCompare(a.due),
    newest: (a, b) => b.createdAt - a.createdAt,
    oldest: (a, b) => a.createdAt - b.createdAt,
  };

  const inView = state.tasks.filter(VIEW_FILTERS[currentView]);
  const list = inView
    .filter((t) => t.title.toLowerCase().includes(query))
    .filter((t) => !category || t.category === category)
    .filter((t) => !priority || t.priority === priority)
    .filter((t) => !status || (status === "done") === t.done)
    .sort(sorters[sort]);

  $("#resultCount").textContent = `${list.length} ta vazifa`;

  if (list.length) {
    $("#taskList").innerHTML = list.map(taskCard).join("");
  } else if (inView.length) {
    $("#taskList").innerHTML = emptyState("Hech narsa topilmadi", "Qidiruv yoki filtrlarni o‘zgartirib ko‘ring.", false);
  } else {
    $("#taskList").innerHTML = emptyState("Bu bo‘lim bo‘sh", "Hozircha bu yerda vazifa yo‘q.", true);
  }
}

function renderCategories() {
  $("#categoryGrid").innerHTML = state.categories
    .map((c) => {
      const count = state.tasks.filter((t) => t.category === c.id).length;
      return `
        <article class="card category" data-id="${escapeHTML(c.id)}" style="--cat:${escapeHTML(c.color)}">
          <button class="category-open" data-action="open">
            <strong><i class="dot"></i>${escapeHTML(c.name)}</strong>
            <span class="muted">${count} ta vazifa</span>
          </button>
          <button class="icon-btn" data-action="remove" aria-label="Kategoriyani o‘chirish">🗑️</button>
        </article>`;
    })
    .join("");
}

// Kategoriya ro‘yxatlarini (filtr va forma) to‘ldirish
function fillCategorySelects() {
  const options = state.categories
    .map((c) => `<option value="${escapeHTML(c.id)}">${escapeHTML(c.name)}</option>`)
    .join("");
  const filter = $("#filterCategory");
  const selected = filter.value;
  filter.innerHTML = `<option value="">Toifa: barchasi</option>${options}`;
  filter.value = state.categories.some((c) => c.id === selected) ? selected : "";
  $("#taskForm").elements.category.innerHTML = options;
}

/* ========== 5. MODAL, TASDIQLASH, TOAST ========== */
function openTaskModal(task) {
  const form = $("#taskForm");
  const fields = form.elements;
  form.reset();
  clearErrors();
  editingId = task ? task.id : null;
  $("#modalTitle").textContent = task ? "Vazifani tahrirlash" : "Yangi vazifa";

  if (task) {
    for (const key of ["title", "description", "category", "priority", "start", "due"]) {
      fields[key].value = task[key];
    }
    // Kategoriyasi o‘chirilgan bo‘lsa, birinchisi tanlanadi
    if (!fields.category.value && state.categories[0]) fields.category.value = state.categories[0].id;
  } else {
    fields.priority.value = "medium";
    fields.start.value = todayISO();
    fields.due.value = todayISO();
  }
  $("#taskModal").showModal();
  fields.title.focus();
}

function clearErrors() {
  document.querySelectorAll("[data-error]").forEach((el) => (el.textContent = ""));
  document.querySelectorAll(".invalid").forEach((el) => el.classList.remove("invalid"));
}

function validateTask(data) {
  const errors = {};
  if (!data.title) errors.title = "Vazifa nomini kiriting";
  if (!data.category) errors.category = "Avval kategoriya qo‘shing";
  if (!data.start) errors.start = "Sanani tanlang";
  if (!data.due) errors.due = "Muddatni tanlang";
  else if (data.start && data.due < data.start) errors.due = "Muddat boshlanish sanasidan oldin bo‘lmasin";
  return errors;
}

function handleTaskSubmit(event) {
  event.preventDefault();
  const form = event.target;
  const data = Object.fromEntries(new FormData(form));
  data.title = data.title.trim();
  data.description = data.description.trim();

  clearErrors();
  const errors = validateTask(data);
  const keys = Object.keys(errors);
  if (keys.length) {
    keys.forEach((key) => {
      form.querySelector(`[data-error="${key}"]`).textContent = errors[key];
      form.elements[key].classList.add("invalid");
    });
    form.elements[keys[0]].focus();
    return;
  }

  const existing = state.tasks.find((t) => t.id === editingId);
  if (existing) {
    Object.assign(existing, data);
  } else {
    state.tasks.push({ ...data, id: makeId(), done: false, important: false, createdAt: Date.now() });
  }
  $("#taskModal").close();
  commit(existing ? "✏️ Vazifa yangilandi" : "✅ Vazifa qo‘shildi");
}

function askConfirm(text, action, buttonText = "Ha, o‘chirish") {
  confirmAction = action;
  $("#confirmText").textContent = text;
  $("#confirmYes").textContent = buttonText;
  $("#confirmModal").showModal();
}

function showToast(message) {
  const toast = document.createElement("div");
  toast.className = "toast";
  toast.textContent = message;
  $("#toasts").append(toast);
  setTimeout(() => toast.remove(), 3000);
}

/* ========== 6. HARAKATLAR ========== */
function handleTaskAction(action, id) {
  const task = state.tasks.find((t) => t.id === id);
  if (!task) return;

  if (action === "toggle") {
    task.done = !task.done;
    commit(task.done ? "🎉 Vazifa bajarildi" : "↩️ Vazifa jarayonga qaytarildi");
  } else if (action === "important") {
    task.important = !task.important;
    commit(task.important ? "⭐ Muhimlarga qo‘shildi" : "Muhimlardan olib tashlandi");
  } else if (action === "edit") {
    openTaskModal(task);
  } else if (action === "delete") {
    askConfirm(`“${task.title}” vazifasi o‘chirilsinmi?`, () => {
      state.tasks = state.tasks.filter((t) => t.id !== id);
      commit("🗑️ Vazifa o‘chirildi");
    });
  }
}

function resetFilters() {
  ["#search", "#filterCategory", "#filterPriority", "#filterStatus"].forEach((s) => ($(s).value = ""));
}

function setView(view) {
  currentView = view;
  resetFilters();
  toggleMenu(false);
  render();
  window.scrollTo(0, 0);
}

function toggleMenu(open) {
  $("#sidebar").classList.toggle("open", open);
  $("#menuBtn").setAttribute("aria-expanded", open);
}

function applyTheme() {
  document.documentElement.dataset.theme = state.theme;
  $("#themeBtn").textContent = state.theme === "dark" ? "☀️" : "🌙";
}

function toggleTheme() {
  state.theme = state.theme === "dark" ? "light" : "dark";
  applyTheme();
  saveState();
}

/* ========== 7. HODISALAR ========== */
function bindEvents() {
  $("#nav").addEventListener("click", (e) => {
    const button = e.target.closest("button[data-view]");
    if (button) setView(button.dataset.view);
  });
  $("#menuBtn").addEventListener("click", () => toggleMenu(!$("#sidebar").classList.contains("open")));
  $("#overlay").addEventListener("click", () => toggleMenu(false));
  document.addEventListener("keydown", (e) => e.key === "Escape" && toggleMenu(false));

  $("#addBtn").addEventListener("click", () => openTaskModal());
  $("#themeBtn").addEventListener("click", toggleTheme);
  $("#themeSettingBtn").addEventListener("click", toggleTheme);

  // Kartalardagi tugmalar (event delegation)
  $("main").addEventListener("click", (e) => {
    const target = e.target.closest("[data-action]");
    if (!target) return;
    const { action } = target.dataset;
    if (action === "add") return openTaskModal();
    const taskEl = target.closest(".task");
    if (taskEl && action !== "toggle") handleTaskAction(action, taskEl.dataset.id);
  });
  $("main").addEventListener("change", (e) => {
    if (e.target.dataset.action === "toggle") {
      handleTaskAction("toggle", e.target.closest(".task").dataset.id);
    }
  });

  $("#search").addEventListener("input", renderTaskList);
  ["#filterCategory", "#filterPriority", "#filterStatus", "#sort"].forEach((s) =>
    $(s).addEventListener("change", renderTaskList)
  );

  $("#taskForm").addEventListener("submit", handleTaskSubmit);
  document.querySelectorAll("[data-close]").forEach((btn) =>
    btn.addEventListener("click", () => $("#taskModal").close())
  );

  $("#confirmNo").addEventListener("click", () => $("#confirmModal").close());
  $("#confirmYes").addEventListener("click", () => {
    $("#confirmModal").close();
    if (confirmAction) confirmAction();
    confirmAction = null;
  });

  // Kategoriyalar
  $("#categoryForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const name = $("#categoryName").value.trim();
    if (!name) return showToast("Kategoriya nomini kiriting");
    if (state.categories.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
      return showToast("Bunday kategoriya allaqachon bor");
    }
    state.categories.push({ id: makeId(), name, color: $("#categoryColor").value });
    $("#categoryName").value = "";
    fillCategorySelects();
    commit("🏷️ Kategoriya qo‘shildi");
  });

  $("#categoryGrid").addEventListener("click", (e) => {
    const target = e.target.closest("[data-action]");
    if (!target) return;
    const id = target.closest(".category").dataset.id;

    if (target.dataset.action === "open") {
      setView("all");
      $("#filterCategory").value = id;
      renderTaskList();
    } else {
      askConfirm(`“${getCategory(id).name}” kategoriyasi o‘chirilsinmi? Vazifalar o‘chmaydi.`, () => {
        state.categories = state.categories.filter((c) => c.id !== id);
        fillCategorySelects();
        commit("Kategoriya o‘chirildi");
      });
    }
  });

  // Sozlamalar
  $("#userName").addEventListener("input", (e) => {
    state.userName = e.target.value.trim();
    renderDashboard();
    saveState();
  });
  $("#clearBtn").addEventListener("click", () => {
    if (!state.tasks.length) return showToast("Tozalash uchun vazifa yo‘q");
    askConfirm(`Barcha ${state.tasks.length} ta vazifa o‘chirilsinmi?`, () => {
      state.tasks = [];
      commit("🧹 Barcha vazifalar tozalandi");
    });
  });

  // Boshqa oynada o‘zgarsa yoki yangi kun boshlansa, ekran yangilanadi
  window.addEventListener("storage", (e) => {
    if (e.key !== STORAGE_KEY) return;
    state = loadState();
    applyTheme();
    fillCategorySelects();
    render();
  });
  document.addEventListener("visibilitychange", () => !document.hidden && render());
}

/* ========== 8. ISHGA TUSHIRISH ========== */
applyTheme();
fillCategorySelects();
$("#userName").value = state.userName;
bindEvents();
render();
