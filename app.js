const STORAGE_KEY = "teacher-schedule-app-v1";
const BACKUP_KEY = "teacher-schedule-app-last-backup";
const START_HOUR = 7;
const END_HOUR = 22;
const SLOT_MINUTES = 10;
const SLOT_HEIGHT = 18;

const demoState = {
  orgs: ["星河教育", "启明托管", "个人家教"],
  students: ["小雨", "乐乐", "辰辰", "安安"],
  feeBook: {
    "星河教育|小雨": 120,
    "启明托管|乐乐": 100,
    "个人家教|辰辰": 160
  },
  lessons: [
    lesson("星河教育", "小雨", dateKey(new Date()), "15:00", 60, 120, "例课"),
    lesson("启明托管", "乐乐", dateKey(new Date()), "18:30", 80, 100, "")
  ]
};

let state = loadState();
let currentDate = startOfDay(new Date());
let activeView = "day";
let editingId = null;
let nameMode = "org";
let dragPayload = null;
let dragPreview = null;
let syncState = {
  status: "本机保存",
  lastSavedAt: null
};

const els = {
  todayLabel: byId("todayLabel"),
  todayBtn: byId("todayBtn"),
  nextPanel: byId("nextPanel"),
  syncPanel: byId("syncPanel"),
  tabs: [...document.querySelectorAll(".tab")],
  datePickerBtn: byId("datePickerBtn"),
  dateInput: byId("dateInput"),
  prevBtn: byId("prevBtn"),
  nextBtn: byId("nextBtn"),
  dayView: byId("dayView"),
  weekView: byId("weekView"),
  editView: byId("editView"),
  statsView: byId("statsView"),
  lessonDialog: byId("lessonDialog"),
  lessonForm: byId("lessonForm"),
  dialogTitle: byId("dialogTitle"),
  lessonOrg: byId("lessonOrg"),
  lessonStudent: byId("lessonStudent"),
  lessonDate: byId("lessonDate"),
  lessonStart: byId("lessonStart"),
  lessonDuration: byId("lessonDuration"),
  lessonFee: byId("lessonFee"),
  lessonNote: byId("lessonNote"),
  deleteLessonBtn: byId("deleteLessonBtn"),
  saveLessonBtn: byId("saveLessonBtn"),
  nameDialog: byId("nameDialog"),
  nameForm: byId("nameForm"),
  nameDialogTitle: byId("nameDialogTitle"),
  nameInput: byId("nameInput")
};

initApp();

async function initApp() {
  registerServiceWorker();
  render();
}

els.tabs.forEach(btn => btn.addEventListener("click", () => {
  activeView = btn.dataset.view;
  render();
}));

els.todayBtn.addEventListener("click", () => {
  currentDate = startOfDay(new Date());
  render();
});

els.prevBtn.addEventListener("click", () => {
  currentDate = addDays(currentDate, activeView === "week" ? -7 : -1);
  render();
});

els.nextBtn.addEventListener("click", () => {
  currentDate = addDays(currentDate, activeView === "week" ? 7 : 1);
  render();
});

els.datePickerBtn.addEventListener("click", () => {
  els.dateInput.value = dateKey(currentDate);
  els.dateInput.showPicker ? els.dateInput.showPicker() : els.dateInput.click();
});

els.dateInput.addEventListener("change", () => {
  currentDate = startOfDay(new Date(els.dateInput.value + "T00:00:00"));
  render();
});

els.lessonForm.addEventListener("submit", event => {
  event.preventDefault();
  const item = readLessonForm();
  const key = feeKey(item.org, item.student);
  if (item.fee !== "") {
    const feeValue = Number(item.fee);
    state.feeBook[key] = feeValue;
    state.lessons = state.lessons.map(existing => {
      if (existing.org === item.org && existing.student === item.student) {
        return { ...existing, fee: feeValue };
      }
      return existing;
    });
  }
  item.fee = item.fee === "" ? "" : Number(item.fee);

  if (editingId) {
    state.lessons = state.lessons.map(existing => existing.id === editingId ? { ...existing, ...item } : existing);
  } else {
    state.lessons.push({ id: crypto.randomUUID(), ...item });
  }
  saveState();
  els.lessonDialog.close();
  render();
});

els.deleteLessonBtn.addEventListener("click", () => {
  if (!editingId) return;
  state.lessons = state.lessons.filter(item => item.id !== editingId);
  saveState();
  els.lessonDialog.close();
  render();
});

els.nameForm.addEventListener("submit", event => {
  event.preventDefault();
  const name = els.nameInput.value.trim();
  if (!name) return;
  const list = nameMode === "org" ? state.orgs : state.students;
  if (!list.includes(name)) list.push(name);
  saveState();
  els.nameDialog.close();
  render();
});

function render() {
  els.todayLabel.textContent = formatFullDate(new Date());
  els.tabs.forEach(btn => btn.classList.toggle("active", btn.dataset.view === activeView));
  ["day", "week", "edit", "stats"].forEach(view => {
    els[`${view}View`].classList.toggle("active", activeView === view);
  });
  els.datePickerBtn.textContent = activeView === "week" ? formatWeekRange(currentDate) : formatFullDate(currentDate);
  renderNextLesson();
  renderSyncPanel();
  renderDay();
  renderWeek();
  renderEdit();
  renderStats();
}

function renderSyncPanel() {
  const savedText = syncState.lastSavedAt ? `刚保存 ${formatClock(syncState.lastSavedAt)}` : "自动保存到本机";
  const backupText = backupStatusText();
  els.syncPanel.innerHTML = `
    <span>${savedText} · ${backupText}</span>
    <span class="sync-actions">
      <button class="mini-btn" id="exportBtn">备份</button>
      <button class="mini-btn" id="importBtn">恢复</button>
      <input id="importFile" type="file" accept="application/json" hidden>
    </span>
  `;
  byId("exportBtn").addEventListener("click", exportBackup);
  byId("importBtn").addEventListener("click", () => byId("importFile").click());
  byId("importFile").addEventListener("change", importBackup);
}

function renderNextLesson() {
  const now = new Date();
  const upcoming = state.lessons
    .map(item => ({ ...item, startAt: lessonStartDate(item) }))
    .filter(item => item.startAt >= now)
    .sort((a, b) => a.startAt - b.startAt)[0];

  if (!upcoming) {
    els.nextPanel.innerHTML = `<span class="eyebrow">下节课</span><strong>暂无待上课程</strong>`;
    return;
  }
  els.nextPanel.innerHTML = `
    <span class="eyebrow">下节课 · ${formatDateTime(upcoming.startAt)}</span>
    <strong>${escapeHtml(upcoming.org)} / ${escapeHtml(upcoming.student)}</strong>
    <p class="hint">${upcoming.start} · ${upcoming.duration} 分钟</p>
  `;
}

function renderDay() {
  const day = dateKey(currentDate);
  const lessons = sortedLessons().filter(item => item.date === day);
  els.dayView.innerHTML = `
    <div class="timeline-wrap">
      ${timelineHtml(lessons, false)}
    </div>
  `;
  bindLessonCards(els.dayView);
}

function renderWeek() {
  const start = startOfWeek(currentDate);
  const days = Array.from({ length: 7 }, (_, index) => addDays(start, index));
  els.weekView.innerHTML = `
    <div class="week-grid">
      ${days.map(day => weekDayHtml(day)).join("")}
    </div>
  `;
  bindLessonCards(els.weekView);
}

function renderEdit() {
  const day = dateKey(currentDate);
  const lessons = sortedLessons().filter(item => item.date === day);
  els.editView.innerHTML = `
    <div class="edit-layout">
      <section class="tool-panel">
        <div class="edit-header">
          <h2>拖动排课</h2>
          <button class="primary" id="addBlankLesson">新课程</button>
        </div>
        <p class="hint">先拖机构，再拖学生到时间轴；如果只拖其中一个，弹窗里可以补齐。时间按 10 分钟自动吸附。</p>
        <div class="add-row">
          <button class="ghost" id="addOrgBtn">新机构</button>
          <button class="ghost" id="addStudentBtn">新学生</button>
        </div>
      </section>
      <section class="tool-panel">
        <h3>机构</h3>
        <div class="palette">${state.orgs.map(name => libraryRow(name, "org")).join("")}</div>
      </section>
      <section class="tool-panel">
        <h3>学生</h3>
        <div class="palette">${state.students.map(name => libraryRow(name, "student")).join("")}</div>
      </section>
      <div class="timeline-wrap edit-target" id="editTimeline">
        ${timelineHtml(lessons, true)}
      </div>
    </div>
  `;
  byId("addBlankLesson").addEventListener("click", () => openLessonDialog(null, { date: day, start: "16:00" }));
  byId("addOrgBtn").addEventListener("click", () => openNameDialog("org"));
  byId("addStudentBtn").addEventListener("click", () => openNameDialog("student"));
  document.querySelectorAll("[data-delete-name]").forEach(btn => btn.addEventListener("click", () => deleteName(btn.dataset.kind, btn.dataset.deleteName)));
  bindPaletteDrag();
  bindTimelineDrop();
  bindLessonCards(els.editView);
}

function renderStats() {
  const defaultStart = dateKey(addDays(currentDate, -30));
  const defaultEnd = dateKey(currentDate);
  const prevStart = byId("statStart")?.value || defaultStart;
  const prevEnd = byId("statEnd")?.value || defaultEnd;
  const prevOrg = byId("statOrg")?.value || "all";

  els.statsView.innerHTML = `
    <section class="stat-card">
      <div class="stats-filters">
        <label>开始日期<input id="statStart" type="date" value="${prevStart}"></label>
        <label>结束日期<input id="statEnd" type="date" value="${prevEnd}"></label>
      </div>
      <label>机构
        <select id="statOrg">
          <option value="all">全部机构</option>
          ${state.orgs.map(org => `<option value="${escapeAttr(org)}"${org === prevOrg ? " selected" : ""}>${escapeHtml(org)}</option>`).join("")}
        </select>
      </label>
      <div id="statResult"></div>
    </section>
  `;
  ["statStart", "statEnd", "statOrg"].forEach(id => byId(id).addEventListener("input", updateStatsResult));
  updateStatsResult();
}

function updateStatsResult() {
  const start = byId("statStart").value;
  const end = byId("statEnd").value;
  const org = byId("statOrg").value;
  const lessons = state.lessons.filter(item => item.date >= start && item.date <= end && (org === "all" || item.org === org));
  const count = lessons.length;
  const money = lessons.reduce((sum, item) => sum + Number(item.fee || 0), 0);
  const byOrg = groupBy(lessons, item => item.org);
  byId("statResult").innerHTML = `
    <div class="stat-total">
      <div class="stat-number"><span class="hint">总课节</span><b>${count}</b></div>
      <div class="stat-number"><span class="hint">总收入</span><b>${money}</b></div>
    </div>
    ${Object.entries(byOrg).map(([name, items]) => {
      const orgMoney = items.reduce((sum, item) => sum + Number(item.fee || 0), 0);
      return `<div class="stat-line"><span>${escapeHtml(name)}</span><strong>${items.length} 节 · ${orgMoney} 元</strong></div>`;
    }).join("") || `<p class="empty">这个时间段还没有课程</p>`}
  `;
}

function timelineHtml(lessons, editable) {
  const totalSlots = ((END_HOUR - START_HOUR) * 60) / SLOT_MINUTES;
  const lines = Array.from({ length: END_HOUR - START_HOUR + 1 }, (_, index) => {
    const top = index * 6 * SLOT_HEIGHT;
    const hour = START_HOUR + index;
    return `<div class="hour-line" style="top:${top}px"></div><div class="hour-label" style="top:${top}px">${String(hour).padStart(2, "0")}:00</div>`;
  }).join("");
  const cards = lessons.map(item => lessonCardHtml(item, editable)).join("");
  const empty = lessons.length ? "" : `<p class="empty">今天还没有课程</p>`;
  return `<div class="timeline" style="height:${totalSlots * SLOT_HEIGHT}px">${lines}${cards}${empty}</div>`;
}

function lessonCardHtml(item, editable) {
  const top = minutesFromStart(item.start) / SLOT_MINUTES * SLOT_HEIGHT;
  const height = Math.max(34, item.duration / SLOT_MINUTES * SLOT_HEIGHT - 4);
  const meta = editable
    ? `${item.start} · ${item.duration} 分钟 · ${feeText(item.fee)}`
    : `${item.start} · ${item.duration} 分钟`;
  return `
    <article class="lesson-card" data-lesson-id="${item.id}" data-editable="${editable ? "1" : "0"}" style="top:${top}px;height:${height}px">
      <div class="title">${escapeHtml(item.org)} / ${escapeHtml(item.student)}</div>
      <div class="meta">${meta}</div>
    </article>
  `;
}

function weekDayHtml(day) {
  const key = dateKey(day);
  const lessons = sortedLessons().filter(item => item.date === key);
  return `
    <section class="week-day${key === dateKey(new Date()) ? " today" : ""}">
      <header>${weekdayName(day)}<br>${day.getMonth() + 1}/${day.getDate()}</header>
      ${lessons.map(item => `
        <div class="mini-lesson" data-lesson-id="${item.id}">
          <strong>${item.start}</strong><br>${escapeHtml(item.org)}<br>${escapeHtml(item.student)}
        </div>
      `).join("") || `<p class="hint">无课</p>`}
    </section>
  `;
}

function libraryRow(name, kind) {
  return `
    <div class="library-row">
      <button class="chip ${kind === "student" ? "student" : ""}" data-drag-kind="${kind}" data-name="${escapeAttr(name)}">${escapeHtml(name)}</button>
      <button class="chip-delete" data-kind="${kind}" data-delete-name="${escapeAttr(name)}" aria-label="删除">×</button>
    </div>
  `;
}

function bindLessonCards(root) {
  root.querySelectorAll("[data-lesson-id]").forEach(card => {
    card.addEventListener("click", () => {
      if (card.dataset.skipClick === "1") {
        card.dataset.skipClick = "0";
        return;
      }
      const item = state.lessons.find(lesson => lesson.id === card.dataset.lessonId);
      if (item) openLessonDialog(item);
    });
    if (card.dataset.editable === "1") bindLessonMove(card);
  });
}

function bindLessonMove(card) {
  let dragging = false;
  let startY = 0;
  let startTop = 0;
  card.addEventListener("pointerdown", event => {
    dragging = false;
    startY = event.clientY;
    startTop = Number.parseFloat(card.style.top) || 0;
    card.setPointerCapture(event.pointerId);
  });
  card.addEventListener("pointermove", event => {
    if (!card.hasPointerCapture(event.pointerId)) return;
    const delta = event.clientY - startY;
    if (Math.abs(delta) < 8 && !dragging) return;
    dragging = true;
    card.classList.add("dragging");
    const maxTop = ((END_HOUR - START_HOUR) * 60 / SLOT_MINUTES - 1) * SLOT_HEIGHT;
    const snapped = Math.max(0, Math.min(Math.round((startTop + delta) / SLOT_HEIGHT) * SLOT_HEIGHT, maxTop));
    card.style.top = `${snapped}px`;
  });
  card.addEventListener("pointerup", event => {
    if (!card.hasPointerCapture(event.pointerId)) return;
    card.releasePointerCapture(event.pointerId);
    card.classList.remove("dragging");
    if (!dragging) return;
    card.dataset.skipClick = "1";
    const item = state.lessons.find(lesson => lesson.id === card.dataset.lessonId);
    if (item) {
      const top = Number.parseFloat(card.style.top) || 0;
      item.start = minutesToTime(START_HOUR * 60 + Math.round(top / SLOT_HEIGHT) * SLOT_MINUTES);
      saveState();
      render();
    }
  });
}

function bindPaletteDrag() {
  document.querySelectorAll("[data-drag-kind]").forEach(chip => {
    chip.addEventListener("pointerdown", event => {
      dragPayload = { kind: chip.dataset.dragKind, name: chip.dataset.name };
      chip.classList.add("dragging");
      event.preventDefault();
      const cleanup = () => {
        chip.classList.remove("dragging");
        dragPayload = null;
        removePreview();
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
      };
      const move = e => showDropPreview(e.clientY);
      const up = e => {
        const drop = dropInfo(e.clientY);
        if (drop) {
          const draft = { date: dateKey(currentDate), start: minutesToTime(drop.minutes) };
          draft[dragPayload.kind] = dragPayload.name;
          openLessonDialog(null, draft);
        }
        cleanup();
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up, { once: true });
    });
  });
}

function bindTimelineDrop() {
  const timeline = byId("editTimeline");
  timeline.addEventListener("pointermove", event => showDropPreview(event.clientY));
}

function showDropPreview(clientY) {
  if (!dragPayload) return;
  const info = dropInfo(clientY);
  if (!info) {
    removePreview();
    return;
  }
  if (!dragPreview) {
    dragPreview = document.createElement("div");
    dragPreview.className = "drop-preview";
    byId("editTimeline").querySelector(".timeline").appendChild(dragPreview);
  }
  dragPreview.style.top = `${info.top}px`;
  dragPreview.style.height = `${SLOT_HEIGHT * 6 - 4}px`;
}

function dropInfo(clientY) {
  const timeline = byId("editTimeline")?.querySelector(".timeline");
  if (!timeline) return null;
  const rect = timeline.getBoundingClientRect();
  if (clientY < rect.top || clientY > rect.bottom) return null;
  const rawTop = clientY - rect.top;
  const slot = Math.max(0, Math.min(Math.round(rawTop / SLOT_HEIGHT), ((END_HOUR - START_HOUR) * 60) / SLOT_MINUTES - 1));
  return {
    top: slot * SLOT_HEIGHT,
    minutes: START_HOUR * 60 + slot * SLOT_MINUTES
  };
}

function removePreview() {
  dragPreview?.remove();
  dragPreview = null;
}

function openLessonDialog(item, draft = {}) {
  editingId = item?.id || null;
  fillSelect(els.lessonOrg, state.orgs);
  fillSelect(els.lessonStudent, state.students);
  const org = item?.org || draft.org || state.orgs[0] || "";
  const student = item?.student || draft.student || state.students[0] || "";
  els.dialogTitle.textContent = editingId ? "编辑课程" : "新课程";
  els.lessonOrg.value = org;
  els.lessonStudent.value = student;
  els.lessonDate.value = item?.date || draft.date || dateKey(currentDate);
  els.lessonStart.value = item?.start || draft.start || "16:00";
  els.lessonDuration.value = String(item?.duration || 60);
  els.lessonFee.value = item?.fee ?? state.feeBook[feeKey(org, student)] ?? "";
  els.lessonNote.value = item?.note || "";
  els.deleteLessonBtn.hidden = !editingId;
  els.lessonDialog.showModal();
  autoFeeOnPairChange();
}

function autoFeeOnPairChange() {
  const update = () => {
    const saved = state.feeBook[feeKey(els.lessonOrg.value, els.lessonStudent.value)];
    if (saved !== undefined && !editingId) els.lessonFee.value = saved;
  };
  els.lessonOrg.onchange = update;
  els.lessonStudent.onchange = update;
}

function readLessonForm() {
  return {
    org: els.lessonOrg.value,
    student: els.lessonStudent.value,
    date: els.lessonDate.value,
    start: snapTime(els.lessonStart.value),
    duration: Number(els.lessonDuration.value),
    fee: els.lessonFee.value,
    note: els.lessonNote.value.trim()
  };
}

function openNameDialog(mode) {
  nameMode = mode;
  els.nameDialogTitle.textContent = mode === "org" ? "新建机构" : "新建学生";
  els.nameInput.value = "";
  els.nameDialog.showModal();
  els.nameInput.focus();
}

function deleteName(kind, name) {
  if (kind === "org") state.orgs = state.orgs.filter(item => item !== name);
  if (kind === "student") state.students = state.students.filter(item => item !== name);
  saveState();
  render();
}

function fillSelect(select, items) {
  select.innerHTML = items.map(item => `<option value="${escapeAttr(item)}">${escapeHtml(item)}</option>`).join("");
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : structuredClone(demoState);
  } catch {
    return structuredClone(demoState);
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  syncState.lastSavedAt = new Date();
  syncState.status = "本机已保存";
}

function exportBackup() {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `动动排课备份-${dateKey(new Date())}.json`;
  link.click();
  URL.revokeObjectURL(url);
  localStorage.setItem(BACKUP_KEY, new Date().toISOString());
  renderSyncPanel();
}

async function importBackup(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const next = JSON.parse(await file.text());
    if (!next.lessons || !next.orgs || !next.students) throw new Error("备份格式不正确");
    state = next;
    saveState();
    localStorage.setItem(BACKUP_KEY, new Date().toISOString());
    render();
  } catch {
    alert("这个备份文件无法导入。");
  } finally {
    event.target.value = "";
  }
}

function backupStatusText() {
  const raw = localStorage.getItem(BACKUP_KEY);
  if (!raw) return "还没有备份";
  const date = new Date(raw);
  const days = Math.floor((Date.now() - date.getTime()) / 86400000);
  if (Number.isNaN(days)) return "还没有备份";
  if (days === 0) return "今天已备份";
  if (days <= 7) return `${days} 天前备份`;
  return `${days} 天没备份了`;
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

function lesson(org, student, date, start, duration, fee, note) {
  return { id: crypto.randomUUID(), org, student, date, start, duration, fee, note };
}

function sortedLessons() {
  return [...state.lessons].sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
}

function lessonStartDate(item) {
  return new Date(`${item.date}T${item.start}:00`);
}

function minutesFromStart(time) {
  return timeToMinutes(time) - START_HOUR * 60;
}

function timeToMinutes(time) {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

function minutesToTime(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function snapTime(time) {
  const minutes = timeToMinutes(time);
  const snapped = Math.round(minutes / SLOT_MINUTES) * SLOT_MINUTES;
  return minutesToTime(snapped);
}

function feeKey(org, student) {
  return `${org}|${student}`;
}

function feeText(fee) {
  return fee === "" || fee === undefined || fee === null ? "未填费用" : `${fee} 元`;
}

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date, days) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return startOfDay(next);
}

function startOfWeek(date) {
  const next = startOfDay(date);
  const day = next.getDay() || 7;
  next.setDate(next.getDate() - day + 1);
  return next;
}

function dateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function formatFullDate(date) {
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 ${weekdayName(date)}`;
}

function formatWeekRange(date) {
  const start = startOfWeek(date);
  const end = addDays(start, 6);
  return `${start.getMonth() + 1}/${start.getDate()} - ${end.getMonth() + 1}/${end.getDate()}`;
}

function formatDateTime(date) {
  return `${date.getMonth() + 1}/${date.getDate()} ${weekdayName(date)} ${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function formatClock(date) {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function weekdayName(date) {
  return ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][date.getDay()];
}

function groupBy(items, fn) {
  return items.reduce((map, item) => {
    const key = fn(item);
    map[key] = map[key] || [];
    map[key].push(item);
    return map;
  }, {});
}

function byId(id) {
  return document.getElementById(id);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  }[char]));
}

function escapeAttr(value) {
  return escapeHtml(value);
}
