// ------------------------------ 상태 ------------------------------
const state = {
  view: "all", // "all" | "trash" | "notebook" | "tag"
  notebookId: null,
  tag: null,
  search: "",
  notebooks: [],
  notes: [],
  currentNote: null,
};

const $ = (sel) => document.querySelector(sel);
const api = async (url, options) => {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (res.status === 401) {
    location.href = "/login.html"; // 세션 만료 → 로그인 화면
    throw new Error("인증이 필요합니다.");
  }
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || res.statusText);
  return res.status === 204 ? null : res.json();
};

// ------------------------------ 노트북 ------------------------------
async function loadNotebooks() {
  state.notebooks = await api("/api/notebooks");
  renderNotebooks();
  renderNotebookSelect();
}

function renderNotebooks() {
  const ul = $("#notebook-list");
  ul.innerHTML = "";
  for (const nb of state.notebooks) {
    const li = document.createElement("li");
    li.dataset.id = nb.id;
    li.classList.toggle(
      "active",
      state.view === "notebook" && state.notebookId === nb.id
    );
    li.innerHTML = `<span>📓 ${escapeHtml(nb.name)}</span><span class="count">${nb.note_count}</span>`;
    li.onclick = () => selectNotebook(nb.id);
    li.ondblclick = () => renameNotebook(nb);
    ul.appendChild(li);
  }
}

function renderNotebookSelect() {
  const sel = $("#note-notebook");
  sel.innerHTML = '<option value="">노트북 없음</option>';
  for (const nb of state.notebooks) {
    const opt = document.createElement("option");
    opt.value = nb.id;
    opt.textContent = nb.name;
    sel.appendChild(opt);
  }
  if (state.currentNote) sel.value = state.currentNote.notebook_id || "";
}

async function renameNotebook(nb) {
  const name = prompt("노트북 이름 변경:", nb.name);
  if (name && name.trim() && name.trim() !== nb.name) {
    await api(`/api/notebooks/${nb.id}`, {
      method: "PUT",
      body: JSON.stringify({ name: name.trim() }),
    });
    await loadNotebooks();
  }
}

$("#add-notebook").onclick = async () => {
  const name = prompt("새 노트북 이름:");
  if (name && name.trim()) {
    await api("/api/notebooks", {
      method: "POST",
      body: JSON.stringify({ name: name.trim() }),
    });
    await loadNotebooks();
  }
};

// ------------------------------ 태그 ------------------------------
async function loadTags() {
  const tags = await api("/api/tags");
  const ul = $("#tag-list");
  ul.innerHTML = "";
  for (const t of tags) {
    const li = document.createElement("li");
    li.classList.toggle("active", state.view === "tag" && state.tag === t.name);
    li.innerHTML = `<span>${escapeHtml(t.name)}</span><span class="count">${t.count}</span>`;
    li.onclick = () => selectTag(t.name);
    ul.appendChild(li);
  }
}

// ------------------------------ 뷰 선택 ------------------------------
function setActiveNav() {
  document.querySelectorAll(".nav-item").forEach((b) => {
    b.classList.toggle("active", b.dataset.view === state.view);
  });
}

document.querySelectorAll(".nav-item").forEach((btn) => {
  btn.onclick = () => {
    state.view = btn.dataset.view;
    state.notebookId = null;
    state.tag = null;
    refresh();
  };
});

function selectNotebook(id) {
  state.view = "notebook";
  state.notebookId = id;
  state.tag = null;
  refresh();
}

function selectTag(name) {
  state.view = "tag";
  state.tag = name;
  state.notebookId = null;
  refresh();
}

function contextLabel() {
  if (state.view === "all") return "모든 노트";
  if (state.view === "trash") return "🗑️ 휴지통";
  if (state.view === "tag") return `# ${state.tag}`;
  const nb = state.notebooks.find((n) => n.id === state.notebookId);
  return nb ? `📓 ${nb.name}` : "노트";
}

// ------------------------------ 노트 목록 ------------------------------
async function loadNotes() {
  const params = new URLSearchParams();
  if (state.view === "trash") params.set("trashed", "1");
  if (state.view === "notebook") params.set("notebook", state.notebookId);
  if (state.view === "tag") params.set("tag", state.tag);
  if (state.search) params.set("q", state.search);
  state.notes = await api("/api/notes?" + params.toString());
  renderNotes();
}

function renderNotes() {
  $("#notelist-title").textContent = contextLabel();
  const ul = $("#note-list");
  ul.innerHTML = "";
  if (!state.notes.length) {
    ul.innerHTML = '<div class="empty-list">노트가 없습니다.</div>';
    return;
  }
  for (const note of state.notes) {
    const li = document.createElement("li");
    li.dataset.id = note.id;
    li.classList.toggle("active", state.currentNote?.id === note.id);
    const preview = stripHtml(note.preview || "");
    li.innerHTML = `
      <div class="note-card-title">${escapeHtml(note.title) || "(제목 없음)"}</div>
      <div class="note-card-preview">${escapeHtml(preview) || "내용 없음"}</div>
      <div class="note-card-meta">${formatDate(note.updated_at)}${
      note.tags ? " · " + escapeHtml(note.tags.split(",").join(", ")) : ""
    }</div>`;
    li.onclick = () => openNote(note.id);
    ul.appendChild(li);
  }
}

// ------------------------------ 에디터 ------------------------------
let saveTimer = null;
let dirty = false;

async function openNote(id) {
  await flushSave(); // 다른 노트로 넘어가기 전에 저장
  state.currentNote = await api(`/api/notes/${id}`);
  renderEditor();
  renderNotes(); // 활성 표시 갱신
}

function renderEditor() {
  const note = state.currentNote;
  if (!note) {
    $("#editor-pane").classList.add("hidden");
    $("#empty-state").classList.remove("hidden");
    return;
  }
  $("#empty-state").classList.add("hidden");
  $("#editor-pane").classList.remove("hidden");

  $("#note-title").value = note.title || "";
  $("#note-content").innerHTML = note.content || "";
  $("#note-tags").value = note.tags || "";
  renderNotebookSelect();
  $("#note-notebook").value = note.notebook_id || "";

  const trashed = note.is_trashed === 1;
  $("#restore-note").classList.toggle("hidden", !trashed);
  $("#delete-note").title = trashed ? "영구 삭제" : "휴지통으로 이동";
  setSaveStatus("");
}

function markDirty() {
  dirty = true;
  setSaveStatus("편집 중...");
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushSave, 800);
}

async function flushSave() {
  clearTimeout(saveTimer);
  if (!dirty || !state.currentNote) return;
  const note = state.currentNote;
  const payload = {
    title: $("#note-title").value,
    content: $("#note-content").innerHTML,
    tags: $("#note-tags").value,
    notebook_id: $("#note-notebook").value || null,
  };
  Object.assign(note, payload);
  dirty = false;
  await api(`/api/notes/${note.id}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
  setSaveStatus("✓ 저장됨");
  // 목록 미리보기/태그/카운트 갱신
  await Promise.all([loadNotes(), loadNotebooks(), loadTags()]);
}

function setSaveStatus(text) {
  $("#save-status").textContent = text;
}

// 입력 이벤트 → 자동 저장
["#note-title", "#note-content", "#note-tags"].forEach((sel) => {
  $(sel).addEventListener("input", markDirty);
});
$("#note-notebook").addEventListener("change", markDirty);

// 새 노트
$("#new-note").onclick = async () => {
  await flushSave();
  const note = await api("/api/notes", {
    method: "POST",
    body: JSON.stringify({
      notebook_id: state.view === "notebook" ? state.notebookId : null,
      tags: state.view === "tag" ? state.tag : "",
    }),
  });
  state.currentNote = note;
  if (state.view === "trash") {
    state.view = "all";
    setActiveNav();
  }
  await loadNotes();
  renderEditor();
  $("#note-title").focus();
};

// 삭제 / 복원
$("#delete-note").onclick = async () => {
  const note = state.currentNote;
  if (!note) return;
  if (note.is_trashed === 1) {
    if (!confirm("이 노트를 영구적으로 삭제할까요?")) return;
    await api(`/api/notes/${note.id}?permanent=1`, { method: "DELETE" });
  } else {
    await api(`/api/notes/${note.id}`, { method: "DELETE" });
  }
  state.currentNote = null;
  renderEditor();
  refresh();
};

$("#restore-note").onclick = async () => {
  const note = state.currentNote;
  if (!note) return;
  await api(`/api/notes/${note.id}`, {
    method: "PUT",
    body: JSON.stringify({ is_trashed: 0 }),
  });
  state.currentNote = null;
  renderEditor();
  refresh();
};

// ------------------------------ 리치 텍스트 툴바 ------------------------------
$(".toolbar").addEventListener("click", (e) => {
  const btn = e.target.closest("button");
  if (!btn) return;
  e.preventDefault();
  const cmd = btn.dataset.cmd;
  let val = btn.dataset.val || null;
  if (cmd === "createLink") {
    val = prompt("링크 URL:");
    if (!val) return;
  }
  $("#note-content").focus();
  document.execCommand(cmd, false, val);
  markDirty();
});

// ------------------------------ 검색 ------------------------------
let searchTimer = null;
$("#search").addEventListener("input", (e) => {
  clearTimeout(searchTimer);
  const v = e.target.value.trim();
  searchTimer = setTimeout(() => {
    state.search = v;
    loadNotes();
  }, 300);
});

// 페이지 이탈 직전 저장 시도
window.addEventListener("beforeunload", () => {
  if (dirty && state.currentNote) {
    navigator.sendBeacon?.(
      `/api/notes/${state.currentNote.id}`,
      new Blob(
        [
          JSON.stringify({
            title: $("#note-title").value,
            content: $("#note-content").innerHTML,
            tags: $("#note-tags").value,
          }),
        ],
        { type: "application/json" }
      )
    );
  }
});

// ------------------------------ 유틸 ------------------------------
function refresh() {
  setActiveNav();
  return Promise.all([loadNotebooks(), loadTags(), loadNotes()]);
}

function escapeHtml(str) {
  return String(str ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[c]));
}

function stripHtml(html) {
  const tmp = document.createElement("div");
  tmp.innerHTML = html;
  return tmp.textContent || "";
}

function formatDate(s) {
  if (!s) return "";
  // SQLite datetime은 UTC. 로컬로 변환.
  const d = new Date(s.replace(" ", "T") + "Z");
  if (isNaN(d)) return s;
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  return sameDay
    ? d.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString("ko-KR", { year: "2-digit", month: "2-digit", day: "2-digit" });
}

// ------------------------------ 로그아웃 ------------------------------
async function initAuthUI() {
  try {
    const { authEnabled } = await api("/api/me");
    if (authEnabled) $("#logout").classList.remove("hidden");
  } catch {
    /* 401이면 api()가 이미 로그인 화면으로 보냄 */
  }
}

$("#logout").onclick = async () => {
  await api("/api/logout", { method: "POST" });
  location.href = "/login.html";
};

// ------------------------------ 시작 ------------------------------
initAuthUI();
refresh();
