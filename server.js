import "dotenv/config";
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { db, initSchema } from "./db.js";
import {
  authEnabled,
  checkPassword,
  setSession,
  clearSession,
  isAuthed,
} from "./auth.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;
const loginPage = path.join(__dirname, "public", "login.html");

app.use(express.json({ limit: "5mb" }));

/* ------------------------------ 인증 ------------------------------ */

// 로그인 / 로그아웃 / 상태 (게이트 앞에 위치)
app.post("/api/login", (req, res) => {
  if (!authEnabled) return res.json({ ok: true });
  if (!checkPassword(req.body.password || "")) {
    return res.status(401).json({ error: "비밀번호가 올바르지 않습니다." });
  }
  setSession(req, res);
  res.json({ ok: true });
});

app.post("/api/logout", (req, res) => {
  clearSession(res);
  res.json({ ok: true });
});

app.get("/api/me", (req, res) => {
  res.json({ authEnabled, authed: isAuthed(req) });
});

// 인증 게이트: 통과하지 못하면 API는 401, 페이지는 로그인 화면.
app.use((req, res, next) => {
  if (isAuthed(req)) return next();
  if (req.path === "/login.html") return next();
  if (req.path.startsWith("/api/")) {
    return res.status(401).json({ error: "인증이 필요합니다." });
  }
  return res.sendFile(loginPage);
});

app.use(express.static(path.join(__dirname, "public")));

// 작은 헬퍼: 비동기 라우트 핸들러의 에러를 잡아 500으로 응답한다.
const wrap = (fn) => (req, res) =>
  Promise.resolve(fn(req, res)).catch((err) => {
    console.error(err);
    res.status(500).json({ error: err.message });
  });

/* ----------------------------- 노트북 ----------------------------- */

app.get(
  "/api/notebooks",
  wrap(async (_req, res) => {
    const { rows } = await db.execute(
      `SELECT nb.id, nb.name,
              (SELECT COUNT(*) FROM notes n
               WHERE n.notebook_id = nb.id AND n.is_trashed = 0) AS note_count
       FROM notebooks nb
       ORDER BY nb.created_at ASC, nb.id ASC`
    );
    res.json(rows);
  })
);

app.post(
  "/api/notebooks",
  wrap(async (req, res) => {
    const name = (req.body.name || "").trim();
    if (!name) return res.status(400).json({ error: "이름이 필요합니다." });
    const result = await db.execute({
      sql: "INSERT INTO notebooks (name) VALUES (?)",
      args: [name],
    });
    res.json({ id: Number(result.lastInsertRowid), name });
  })
);

app.put(
  "/api/notebooks/:id",
  wrap(async (req, res) => {
    const name = (req.body.name || "").trim();
    if (!name) return res.status(400).json({ error: "이름이 필요합니다." });
    await db.execute({
      sql: "UPDATE notebooks SET name = ? WHERE id = ?",
      args: [name, req.params.id],
    });
    res.json({ ok: true });
  })
);

app.delete(
  "/api/notebooks/:id",
  wrap(async (req, res) => {
    // 노트북을 지우면 그 안의 노트는 휴지통으로 보낸다.
    await db.execute({
      sql: "UPDATE notes SET is_trashed = 1, notebook_id = NULL WHERE notebook_id = ?",
      args: [req.params.id],
    });
    await db.execute({
      sql: "DELETE FROM notebooks WHERE id = ?",
      args: [req.params.id],
    });
    res.json({ ok: true });
  })
);

/* ------------------------------ 노트 ------------------------------ */

// 목록: ?notebook=ID | ?trashed=1 | ?q=검색어 | ?tag=태그
app.get(
  "/api/notes",
  wrap(async (req, res) => {
    const { notebook, trashed, q, tag } = req.query;
    const where = [];
    const args = [];

    if (trashed === "1") {
      where.push("is_trashed = 1");
    } else {
      where.push("is_trashed = 0");
      if (notebook) {
        where.push("notebook_id = ?");
        args.push(notebook);
      }
    }
    if (q) {
      where.push("(title LIKE ? OR content LIKE ?)");
      args.push(`%${q}%`, `%${q}%`);
    }
    if (tag) {
      where.push("(',' || tags || ',') LIKE ?");
      args.push(`%,${tag},%`);
    }

    const { rows } = await db.execute({
      sql: `SELECT id, notebook_id, title, tags, is_trashed, created_at, updated_at,
                   substr(content, 1, 200) AS preview
            FROM notes
            WHERE ${where.join(" AND ")}
            ORDER BY updated_at DESC, id DESC`,
      args,
    });
    res.json(rows);
  })
);

app.get(
  "/api/notes/:id",
  wrap(async (req, res) => {
    const { rows } = await db.execute({
      sql: "SELECT * FROM notes WHERE id = ?",
      args: [req.params.id],
    });
    if (!rows.length) return res.status(404).json({ error: "노트를 찾을 수 없습니다." });
    res.json(rows[0]);
  })
);

app.post(
  "/api/notes",
  wrap(async (req, res) => {
    const { notebook_id = null, title = "", content = "", tags = "" } = req.body;
    const result = await db.execute({
      sql: "INSERT INTO notes (notebook_id, title, content, tags) VALUES (?, ?, ?, ?)",
      args: [notebook_id, title, content, normalizeTags(tags)],
    });
    const { rows } = await db.execute({
      sql: "SELECT * FROM notes WHERE id = ?",
      args: [Number(result.lastInsertRowid)],
    });
    res.json(rows[0]);
  })
);

app.put(
  "/api/notes/:id",
  wrap(async (req, res) => {
    const fields = [];
    const args = [];
    for (const key of ["notebook_id", "title", "content", "tags", "is_trashed"]) {
      if (key in req.body) {
        fields.push(`${key} = ?`);
        args.push(key === "tags" ? normalizeTags(req.body[key]) : req.body[key]);
      }
    }
    if (!fields.length) return res.json({ ok: true });
    fields.push("updated_at = datetime('now')");
    args.push(req.params.id);
    await db.execute({
      sql: `UPDATE notes SET ${fields.join(", ")} WHERE id = ?`,
      args,
    });
    res.json({ ok: true });
  })
);

// 휴지통으로 이동(soft delete) 또는 영구 삭제(?permanent=1)
app.delete(
  "/api/notes/:id",
  wrap(async (req, res) => {
    if (req.query.permanent === "1") {
      await db.execute({ sql: "DELETE FROM notes WHERE id = ?", args: [req.params.id] });
    } else {
      await db.execute({
        sql: "UPDATE notes SET is_trashed = 1, updated_at = datetime('now') WHERE id = ?",
        args: [req.params.id],
      });
    }
    res.json({ ok: true });
  })
);

/* ------------------------------ 태그 ------------------------------ */

app.get(
  "/api/tags",
  wrap(async (_req, res) => {
    const { rows } = await db.execute(
      "SELECT tags FROM notes WHERE is_trashed = 0 AND tags <> ''"
    );
    const counts = new Map();
    for (const r of rows) {
      for (const t of String(r.tags).split(",").map((s) => s.trim()).filter(Boolean)) {
        counts.set(t, (counts.get(t) || 0) + 1);
      }
    }
    res.json([...counts.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name)));
  })
);

// 태그 문자열을 정리한다: 공백 제거, 중복 제거, 콤마 구분.
function normalizeTags(tags) {
  if (Array.isArray(tags)) tags = tags.join(",");
  return [...new Set(String(tags || "").split(",").map((s) => s.trim()).filter(Boolean))].join(",");
}

// SPA fallback
app.get("*", (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

initSchema()
  .then(() => {
    app.listen(PORT, () => console.log(`📝 Notepad running on http://localhost:${PORT}`));
  })
  .catch((err) => {
    console.error("DB 초기화 실패:", err);
    process.exit(1);
  });
