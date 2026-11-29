import bcrypt from 'bcryptjs';
import { initialStudents } from '../data/students-seed.js';

const adminPasswordHash = bcrypt.hashSync(process.env.SEED_ADMIN_PASSWORD || 'Admin@123', 10);
const professorPasswordHash = bcrypt.hashSync(process.env.SEED_PROFESSOR_PASSWORD || 'Professor@123', 10);
const nowIso = () => new Date().toISOString().slice(0, 19).replace('T', ' ');
const todayDate = () => new Date().toISOString().slice(0, 10);

const state = {
  users: [
    {
      id: 1,
      name: 'Marina Oliveira',
      email: 'admin@monsenhor.edu.br',
      password_hash: adminPasswordHash,
      role: 'ADMINISTRADOR',
      active: 1,
      token_version: 1,
      created_at: nowIso(),
      updated_at: nowIso()
    },
    {
      id: 2,
      name: 'Carlos Henrique',
      email: 'professor@monsenhor.edu.br',
      password_hash: professorPasswordHash,
      role: 'PROFESSOR',
      active: 1,
      token_version: 1,
      created_at: nowIso(),
      updated_at: nowIso()
    }
  ],
  categories: [
    'Comportamento',
    'Conflito / Bullying',
    'Frequência / Atraso',
    'Saúde',
    'Material escolar',
    'Infraestrutura',
    'Outro'
  ].map((name, idx) => ({ id: idx + 1, name, active: 1 })),
  locations: [
    'Sala de aula',
    'Pátio',
    'Quadra esportiva',
    'Corredor',
    'Biblioteca',
    'Refeitório',
    'Entrada / Saída',
    'Outro'
  ].map((name, idx) => ({ id: idx + 1, name, active: 1 })),
  students: initialStudents.map((s, idx) => ({
    id: idx + 1,
    registration: s.registration,
    name: s.name,
    class_name: s.className,
    guardian_name: s.guardianName || null,
    guardian_phone: s.guardianPhone || null,
    active: 1,
    created_at: nowIso(),
    updated_at: nowIso()
  })),
  occurrences: [
    {
      id: 1,
      protocol: 'OC-DEMO-0001',
      occurrence_date: todayDate(),
      occurrence_time: '10:15',
      category_id: 1,
      location_id: 1,
      description:
        'Durante a atividade em grupo, houve uma discussão entre alunos. A situação foi interrompida e encaminhada para conversa individual.',
      status: 'EM_ANALISE',
      priority: 'MEDIA',
      created_by: 2,
      created_at: nowIso(),
      updated_at: nowIso()
    }
  ],
  occurrence_students: [{ occurrence_id: 1, student_id: 1 }],
  occurrence_updates: [
    {
      id: 1,
      occurrence_id: 1,
      observation: 'Registro encaminhado para avaliação da coordenação.',
      action_taken: null,
      previous_status: 'PENDENTE',
      new_status: 'EM_ANALISE',
      created_by: 1,
      created_at: nowIso()
    }
  ],
  notification_reads: [],
  audit_logs: []
};

function enrichOccurrence(o) {
  const cat = state.categories.find((c) => c.id === Number(o.category_id));
  const loc = state.locations.find((l) => l.id === Number(o.location_id));
  const user = state.users.find((u) => u.id === Number(o.created_by));
  return {
    id: o.id,
    protocol: o.protocol,
    occurrenceDate: o.occurrence_date,
    occurrenceTime: o.occurrence_time,
    description: o.description,
    status: o.status,
    priority: o.priority,
    categoryId: o.category_id,
    categoryName: cat?.name ?? 'Outro',
    locationId: o.location_id,
    locationName: loc?.name ?? 'Outro',
    createdBy: o.created_by,
    professorName: user?.name ?? 'Professor',
    createdAt: o.created_at,
    updatedAt: o.updated_at
  };
}

function filterOccurrencesBySql(sql, params) {
  let list = [...state.occurrences];
  let pIdx = 0;

  if (sql.includes('.created_by = ?') && !sql.includes('AND o.created_by = ?')) {
    const creatorId = Number(params[pIdx++]);
    list = list.filter((o) => Number(o.created_by) === creatorId);
  }

  if (sql.includes('o.protocol LIKE ? OR o.description LIKE ?')) {
    const rawLike = String(params[pIdx] ?? '').replace(/%/g, '').toLowerCase();
    pIdx += 4;
    list = list.filter((o) => {
      if (o.protocol.toLowerCase().includes(rawLike) || o.description.toLowerCase().includes(rawLike)) {
        return true;
      }
      const stIds = state.occurrence_students
        .filter((os) => os.occurrence_id === o.id)
        .map((os) => os.student_id);
      return state.students.some(
        (s) =>
          stIds.includes(s.id) &&
          (s.name.toLowerCase().includes(rawLike) || s.registration.toLowerCase().includes(rawLike))
      );
    });
  }

  if (sql.includes('o.status = ?') && !sql.includes("o.status = 'ENCERRADA'")) {
    const st = String(params[pIdx++]);
    list = list.filter((o) => o.status === st);
  }

  if (sql.includes('o.priority = ?')) {
    const pr = String(params[pIdx++]);
    list = list.filter((o) => o.priority === pr);
  }

  if (sql.includes('o.category_id = ?')) {
    const cid = Number(params[pIdx++]);
    list = list.filter((o) => Number(o.category_id) === cid);
  } else if (sql.includes('c.name LIKE ?')) {
    const catLike = String(params[pIdx++] ?? '').replace(/%/g, '').toLowerCase();
    list = list.filter((o) => {
      const cat = state.categories.find((c) => c.id === o.category_id);
      return cat && cat.name.toLowerCase().includes(catLike);
    });
  }

  if (sql.includes('AND o.created_by = ?')) {
    const profId = Number(params[pIdx++]);
    list = list.filter((o) => Number(o.created_by) === profId);
  } else if (sql.includes('u.name LIKE ?')) {
    const profLike = String(params[pIdx++] ?? '').replace(/%/g, '').toLowerCase();
    list = list.filter((o) => {
      const u = state.users.find((usr) => usr.id === o.created_by);
      return u && u.name.toLowerCase().includes(profLike);
    });
  }

  if (sql.includes('st_os.student_id = ?')) {
    const sid = Number(params[pIdx++]);
    list = list.filter((o) =>
      state.occurrence_students.some((os) => os.occurrence_id === o.id && os.student_id === sid)
    );
  }

  if (sql.includes('class_s.class_name = ?')) {
    const cls = String(params[pIdx++]);
    list = list.filter((o) => {
      const stIds = state.occurrence_students
        .filter((os) => os.occurrence_id === o.id)
        .map((os) => os.student_id);
      return state.students.some((s) => stIds.includes(s.id) && s.class_name === cls);
    });
  }

  if (sql.includes('o.occurrence_date >= ?')) {
    const start = String(params[pIdx++]);
    list = list.filter((o) => o.occurrence_date >= start);
  }

  if (sql.includes('o.occurrence_date <= ?')) {
    const end = String(params[pIdx++]);
    list = list.filter((o) => o.occurrence_date <= end);
  }

  return list;
}

async function runQuery(rawSql, params = []) {
  const sql = rawSql.replace(/\s+/g, ' ').trim();

  // Health & schema checks
  if (sql === 'SELECT 1') return [[{ 1: 1 }], []];
  if (sql.startsWith('CREATE TABLE') || sql.startsWith('ALTER TABLE')) return [{ affectedRows: 0 }, []];
  if (sql.includes('information_schema.COLUMNS')) return [[{ COLUMN_NAME: 'token_version' }], []];
  if (sql === 'SELECT COUNT(*) AS userCount FROM users') return [[{ userCount: state.users.length }], []];
  if (sql === 'SELECT COUNT(*) AS studentCount FROM students') return [[{ studentCount: state.students.length }], []];

  // Auth login
  if (sql.includes('FROM users u WHERE u.email = ?')) {
    const email = String(params[0] ?? '').toLowerCase();
    const u = state.users.find((item) => item.email.toLowerCase() === email);
    if (!u) return [[], []];
    return [
      [
        {
          id: u.id,
          name: u.name,
          email: u.email,
          passwordHash: u.password_hash,
          role: u.role,
          active: u.active,
          tokenVersion: u.token_version
        }
      ],
      []
    ];
  }

  // Auth middleware & change-password
  if (sql.includes('FROM users WHERE id = ? AND role IN')) {
    const id = Number(params[0]);
    const u = state.users.find((item) => item.id === id);
    if (!u) return [[], []];
    return [
      [
        {
          id: u.id,
          name: u.name,
          email: u.email,
          role: u.role,
          active: u.active,
          tokenVersion: u.token_version
        }
      ],
      []
    ];
  }

  if (sql.includes('password_hash AS passwordHash, token_version AS tokenVersion FROM users WHERE id = ?')) {
    const id = Number(params[0]);
    const u = state.users.find((item) => item.id === id);
    if (!u) return [[], []];
    return [
      [
        {
          id: u.id,
          name: u.name,
          email: u.email,
          role: u.role,
          passwordHash: u.password_hash,
          tokenVersion: u.token_version
        }
      ],
      []
    ];
  }

  if (sql.startsWith('UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?')) {
    const [hash, id] = params;
    const u = state.users.find((item) => item.id === Number(id));
    if (u) {
      u.password_hash = hash;
      u.token_version += 1;
      u.updated_at = nowIso();
    }
    return [{ affectedRows: u ? 1 : 0 }, []];
  }

  // Audit logs
  if (sql.startsWith('INSERT INTO audit_logs')) {
    const [userId, action, entity, entityId, details] = params;
    const id = state.audit_logs.length + 1;
    state.audit_logs.push({
      id,
      user_id: Number(userId),
      action,
      entity,
      entity_id: entityId ? Number(entityId) : null,
      details: typeof details === 'string' ? details : JSON.stringify(details ?? {}),
      created_at: nowIso()
    });
    return [{ insertId: id, affectedRows: 1 }, []];
  }

  if (sql.includes('FROM audit_logs a INNER JOIN users u ON u.id = a.user_id')) {
    const rows = [...state.audit_logs]
      .sort((a, b) => b.id - a.id)
      .slice(0, 500)
      .map((a) => {
        const u = state.users.find((usr) => usr.id === a.user_id);
        return {
          id: a.id,
          action: a.action,
          entity: a.entity,
          entityId: a.entity_id,
          details: a.details,
          createdAt: a.created_at,
          userName: u?.name ?? 'Coordenação',
          userRole: u?.role ?? 'ADMINISTRADOR'
        };
      });
    return [rows, []];
  }

  // Metadata
  if (sql === 'SELECT id, name, active FROM categories WHERE active = TRUE ORDER BY name') {
    return [[...state.categories].filter((c) => Boolean(c.active)).sort((a, b) => a.name.localeCompare(b.name)), []];
  }
  if (sql === 'SELECT id, name, active FROM locations WHERE active = TRUE ORDER BY name') {
    return [[...state.locations].filter((l) => Boolean(l.active)).sort((a, b) => a.name.localeCompare(b.name)), []];
  }
  if (sql === 'SELECT id, name, active FROM categories ORDER BY active DESC, name') {
    return [[...state.categories].sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name)), []];
  }
  if (sql === 'SELECT id, name, active FROM locations ORDER BY active DESC, name') {
    return [[...state.locations].sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name)), []];
  }
  if (sql === 'SELECT DISTINCT class_name AS className FROM students WHERE active = TRUE ORDER BY class_name') {
    const classes = [...new Set(state.students.filter((s) => Boolean(s.active)).map((s) => s.class_name))].sort();
    return [classes.map((className) => ({ className })), []];
  }
  if (sql.startsWith('INSERT INTO categories')) {
    const name = String(params[0]).trim();
    let cat = state.categories.find((c) => c.name.toLowerCase() === name.toLowerCase());
    if (cat) {
      cat.active = 1;
      cat.name = name;
    } else {
      cat = { id: state.categories.length + 1, name, active: 1 };
      state.categories.push(cat);
    }
    return [{ insertId: cat.id, affectedRows: 1 }, []];
  }
  if (sql.startsWith('SELECT id, name, active FROM categories WHERE name = ?')) {
    const cat = state.categories.find((c) => c.name.toLowerCase() === String(params[0]).toLowerCase());
    return [cat ? [cat] : [], []];
  }
  if (sql.startsWith('SELECT id, name FROM categories WHERE id = ?') || sql.startsWith('SELECT id FROM categories WHERE id = ?')) {
    const id = Number(params[0]);
    const onlyActive = sql.includes('active = TRUE');
    const cat = state.categories.find((c) => c.id === id && (!onlyActive || Boolean(c.active)));
    return [cat ? [cat] : [], []];
  }
  if (sql.startsWith('UPDATE categories SET active = ? WHERE id = ?')) {
    const cat = state.categories.find((c) => c.id === Number(params[1]));
    if (cat) cat.active = params[0] ? 1 : 0;
    return [{ affectedRows: cat ? 1 : 0 }, []];
  }
  if (sql.startsWith('INSERT INTO locations')) {
    const name = String(params[0]).trim();
    let loc = state.locations.find((l) => l.name.toLowerCase() === name.toLowerCase());
    if (loc) {
      loc.active = 1;
      loc.name = name;
    } else {
      loc = { id: state.locations.length + 1, name, active: 1 };
      state.locations.push(loc);
    }
    return [{ insertId: loc.id, affectedRows: 1 }, []];
  }
  if (sql.startsWith('SELECT id, name, active FROM locations WHERE name = ?')) {
    const loc = state.locations.find((l) => l.name.toLowerCase() === String(params[0]).toLowerCase());
    return [loc ? [loc] : [], []];
  }
  if (sql.startsWith('SELECT id, name FROM locations WHERE id = ?') || sql.startsWith('SELECT id FROM locations WHERE id = ?')) {
    const id = Number(params[0]);
    const onlyActive = sql.includes('active = TRUE');
    const loc = state.locations.find((l) => l.id === id && (!onlyActive || Boolean(l.active)));
    return [loc ? [loc] : [], []];
  }
  if (sql.startsWith('UPDATE locations SET active = ? WHERE id = ?')) {
    const loc = state.locations.find((l) => l.id === Number(params[1]));
    if (loc) loc.active = params[0] ? 1 : 0;
    return [{ affectedRows: loc ? 1 : 0 }, []];
  }

  // Dashboard queries
  if (sql.includes('COUNT(*) AS allCount')) {
    const list = filterOccurrencesBySql(sql, params);
    return [
      [
        {
          allCount: list.length,
          pending: list.filter((o) => o.status === 'PENDENTE').length,
          analysis: list.filter((o) => o.status === 'EM_ANALISE').length,
          monitoring: list.filter((o) => o.status === 'EM_ACOMPANHAMENTO').length,
          closed: list.filter((o) => o.status === 'ENCERRADA').length,
          urgentOpen: list.filter((o) => o.status !== 'ENCERRADA' && ['ALTA', 'URGENTE'].includes(o.priority)).length
        }
      ],
      []
    ];
  }

  if (sql.includes('SELECT c.name, COUNT(*) AS total FROM occurrences o INNER JOIN categories c')) {
    const list = filterOccurrencesBySql(sql, params);
    const counts = new Map();
    for (const o of list) {
      const cat = state.categories.find((c) => c.id === o.category_id);
      const name = cat?.name ?? 'Outro';
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    const rows = [...counts.entries()]
      .map(([name, total]) => ({ name, total }))
      .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
    return [rows, []];
  }

  if (sql.includes('SELECT s.class_name AS name, COUNT(DISTINCT o.id) AS total')) {
    const list = filterOccurrencesBySql(sql, params);
    const counts = new Map();
    for (const o of list) {
      const stIds = state.occurrence_students.filter((os) => os.occurrence_id === o.id).map((os) => os.student_id);
      const classes = new Set(state.students.filter((s) => stIds.includes(s.id)).map((s) => s.class_name));
      for (const cls of classes) {
        counts.set(cls, (counts.get(cls) ?? 0) + 1);
      }
    }
    const rows = [...counts.entries()]
      .map(([name, total]) => ({ name, total }))
      .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name))
      .slice(0, 8);
    return [rows, []];
  }

  if (sql.includes("DATE_FORMAT(o.occurrence_date, '%Y-%m') AS monthKey")) {
    const list = filterOccurrencesBySql(sql, params);
    const counts = new Map();
    for (const o of list) {
      const mk = String(o.occurrence_date).slice(0, 7);
      counts.set(mk, (counts.get(mk) ?? 0) + 1);
    }
    const rows = [...counts.entries()].map(([monthKey, total]) => ({ monthKey, total }));
    return [rows, []];
  }

  if (sql.includes('SELECT o.priority, COUNT(*) AS total FROM occurrences o')) {
    const list = filterOccurrencesBySql(sql, params);
    const counts = new Map();
    for (const o of list) {
      counts.set(o.priority, (counts.get(o.priority) ?? 0) + 1);
    }
    return [[...counts.entries()].map(([priority, total]) => ({ priority, total })), []];
  }

  if (sql.includes('AVG(TIMESTAMPDIFF(HOUR, o.created_at, o.updated_at)) AS avgHours')) {
    return [[{ avgHours: 2.5 }], []];
  }

  if (sql === 'SELECT COUNT(*) AS total FROM students WHERE active = TRUE') {
    return [[{ total: state.students.filter((s) => Boolean(s.active)).length }], []];
  }

  if (sql === "SELECT COUNT(*) AS total FROM users WHERE role = 'PROFESSOR' AND active = TRUE") {
    return [[{ total: state.users.filter((u) => u.role === 'PROFESSOR' && Boolean(u.active)).length }], []];
  }

  // Attach students to occurrences
  if (sql.includes('SELECT os.occurrence_id AS occurrenceId, s.id, s.registration, s.name')) {
    const ids = params.map((id) => Number(id));
    const rows = [];
    for (const os of state.occurrence_students) {
      if (ids.includes(Number(os.occurrence_id))) {
        const s = state.students.find((st) => st.id === Number(os.student_id));
        if (s) {
          rows.push({
            occurrenceId: os.occurrence_id,
            id: s.id,
            registration: s.registration,
            name: s.name,
            className: s.class_name,
            guardianName: s.guardian_name,
            guardianPhone: s.guardian_phone
          });
        }
      }
    }
    rows.sort((a, b) => a.name.localeCompare(b.name));
    return [rows, []];
  }

  // Single occurrence by ID
  if (sql.includes('FROM occurrences o') && sql.includes('WHERE o.id = ?')) {
    const id = Number(params[0]);
    const o = state.occurrences.find((item) => item.id === id);
    if (!o) return [[], []];
    if (sql.includes('o.created_by = ?') && Number(o.created_by) !== Number(params[1])) {
      return [[], []];
    }
    return [[enrichOccurrence(o)], []];
  }

  // Occurrence updates by occurrence_id
  if (sql.includes('FROM occurrence_updates ou INNER JOIN users u ON u.id = ou.created_by WHERE ou.occurrence_id = ?')) {
    const occId = Number(params[0]);
    const rows = state.occurrence_updates
      .filter((u) => Number(u.occurrence_id) === occId)
      .sort((a, b) => b.id - a.id)
      .map((ou) => {
        const usr = state.users.find((u) => u.id === Number(ou.created_by));
        return {
          id: ou.id,
          observation: ou.observation,
          actionTaken: ou.action_taken,
          previousStatus: ou.previous_status,
          newStatus: ou.new_status,
          authorName: usr?.name ?? 'Coordenação',
          authorRole: usr?.role ?? 'ADMINISTRADOR',
          createdAt: ou.created_at
        };
      });
    return [rows, []];
  }

  // Student history occurrences
  if (sql.includes('INNER JOIN occurrence_students selected_os ON selected_os.occurrence_id = o.id WHERE selected_os.student_id = ?')) {
    const studentId = Number(params[0]);
    const occIds = state.occurrence_students
      .filter((os) => Number(os.student_id) === studentId)
      .map((os) => Number(os.occurrence_id));
    let list = state.occurrences.filter((o) => occIds.includes(o.id));
    if (sql.includes('o.created_by = ?')) {
      const creatorId = Number(params[1]);
      list = list.filter((o) => Number(o.created_by) === creatorId);
    }
    list.sort((a, b) => b.id - a.id);
    return [list.map(enrichOccurrence), []];
  }

  // Occurrences count & paginated list
  if (sql.includes('SELECT COUNT(DISTINCT o.id) AS total FROM occurrences o')) {
    const list = filterOccurrencesBySql(sql, params);
    return [[{ total: list.length }], []];
  }

  if (sql.includes('SELECT o.id, o.protocol, o.occurrence_date AS occurrenceDate')) {
    const list = filterOccurrencesBySql(sql, params).sort((a, b) => b.id - a.id);
    const limitMatch = sql.match(/LIMIT\s+(\d+)(?:\s+OFFSET\s+(\d+))?/i);
    const limit = limitMatch ? Number(limitMatch[1]) : list.length;
    const offset = limitMatch && limitMatch[2] ? Number(limitMatch[2]) : 0;
    return [list.slice(offset, offset + limit).map(enrichOccurrence), []];
  }

  // Create / Update Occurrence helpers
  if (sql.startsWith('SELECT COUNT(*) AS total FROM students WHERE active = TRUE AND id IN')) {
    const ids = params.map(Number);
    const total = state.students.filter((s) => Boolean(s.active) && ids.includes(s.id)).length;
    return [[{ total }], []];
  }
  if (sql.startsWith('SELECT id, active FROM students WHERE id IN')) {
    const ids = params.map(Number);
    return [state.students.filter((s) => ids.includes(s.id)).map((s) => ({ id: s.id, active: s.active })), []];
  }
  if (sql.startsWith('INSERT INTO occurrences')) {
    const [protocol, occurrenceDate, occurrenceTime, categoryId, locationId, description, priority, createdBy] = params;
    const id = state.occurrences.length + 1;
    state.occurrences.push({
      id,
      protocol,
      occurrence_date: occurrenceDate,
      occurrence_time: occurrenceTime,
      category_id: Number(categoryId),
      location_id: Number(locationId),
      description,
      status: 'PENDENTE',
      priority,
      created_by: Number(createdBy),
      created_at: nowIso(),
      updated_at: nowIso()
    });
    return [{ insertId: id, affectedRows: 1 }, []];
  }
  if (sql.startsWith('INSERT INTO occurrence_students')) {
    for (let i = 0; i < params.length; i += 2) {
      state.occurrence_students.push({
        occurrence_id: Number(params[i]),
        student_id: Number(params[i + 1])
      });
    }
    return [{ affectedRows: params.length / 2 }, []];
  }
  if (sql.startsWith('SELECT student_id AS studentId FROM occurrence_students WHERE occurrence_id = ?')) {
    const occId = Number(params[0]);
    return [
      state.occurrence_students.filter((os) => os.occurrence_id === occId).map((os) => ({ studentId: os.student_id })),
      []
    ];
  }
  if (sql.startsWith('DELETE FROM occurrence_students WHERE occurrence_id = ?')) {
    const occId = Number(params[0]);
    state.occurrence_students = state.occurrence_students.filter((os) => os.occurrence_id !== occId);
    return [{ affectedRows: 1 }, []];
  }
  if (sql.startsWith('UPDATE occurrences SET occurrence_date = ?')) {
    const [occurrenceDate, occurrenceTime, categoryId, locationId, description, priority, id] = params;
    const o = state.occurrences.find((item) => item.id === Number(id));
    if (o) {
      o.occurrence_date = occurrenceDate;
      o.occurrence_time = occurrenceTime;
      o.category_id = Number(categoryId);
      o.location_id = Number(locationId);
      o.description = description;
      o.priority = priority;
      o.updated_at = nowIso();
    }
    return [{ affectedRows: o ? 1 : 0 }, []];
  }
  if (sql.startsWith('SELECT id, protocol, status, created_by AS createdBy FROM occurrences WHERE id = ?')) {
    const o = state.occurrences.find((item) => item.id === Number(params[0]));
    return [o ? [{ id: o.id, protocol: o.protocol, status: o.status, createdBy: o.created_by }] : [], []];
  }
  if (sql.startsWith('INSERT INTO occurrence_updates')) {
    let occId, observation, actionTaken, prevStatus, newStatus, createdBy;
    if (params.length === 5) {
      [occId, observation, prevStatus, newStatus, createdBy] = params;
      actionTaken = null;
    } else {
      [occId, observation, actionTaken, prevStatus, newStatus, createdBy] = params;
    }
    const id = state.occurrence_updates.length + 1;
    state.occurrence_updates.push({
      id,
      occurrence_id: Number(occId),
      observation: observation || null,
      action_taken: actionTaken || null,
      previous_status: prevStatus,
      new_status: newStatus,
      created_by: Number(createdBy),
      created_at: nowIso()
    });
    return [{ insertId: id, affectedRows: 1 }, []];
  }
  if (sql.startsWith('UPDATE occurrences SET status = ? WHERE id = ?')) {
    const [st, id] = params;
    const o = state.occurrences.find((item) => item.id === Number(id));
    if (o) {
      o.status = st;
      o.updated_at = nowIso();
    }
    return [{ affectedRows: o ? 1 : 0 }, []];
  }

  // Students CRUD
  if (sql.includes('FROM students s') && sql.includes('GROUP BY s.id')) {
    if (sql.includes('WHERE s.id = ?')) {
      const id = Number(params[0]);
      const s = state.students.find((item) => item.id === id);
      if (!s) return [[], []];
      const occCount = state.occurrence_students.filter((os) => os.student_id === s.id).length;
      return [
        [
          {
            id: s.id,
            registration: s.registration,
            name: s.name,
            className: s.class_name,
            guardianName: s.guardian_name,
            guardianPhone: s.guardian_phone,
            active: s.active,
            occurrenceCount: occCount
          }
        ],
        []
      ];
    }

    let pIdx = 0;
    const isProf = sql.includes('o.created_by = ?');
    const profId = isProf ? Number(params[pIdx++]) : null;
    let list = [...state.students];

    if (sql.includes('s.active = TRUE')) {
      list = list.filter((s) => Boolean(s.active));
    }
    if (sql.includes('s.name LIKE ?')) {
      const like = String(params[pIdx] ?? '').replace(/%/g, '').toLowerCase();
      pIdx += 3;
      list = list.filter(
        (s) =>
          s.name.toLowerCase().includes(like) ||
          s.registration.toLowerCase().includes(like) ||
          s.class_name.toLowerCase().includes(like)
      );
    }
    if (sql.includes('s.class_name = ?')) {
      const cls = String(params[pIdx++]);
      list = list.filter((s) => s.class_name === cls);
    }

    list.sort((a, b) => a.name.localeCompare(b.name));
    const rows = list.slice(0, 2000).map((s) => {
      const occIds = state.occurrence_students.filter((os) => os.student_id === s.id).map((os) => os.occurrence_id);
      const count = isProf
        ? state.occurrences.filter((o) => occIds.includes(o.id) && o.created_by === profId).length
        : occIds.length;
      return {
        id: s.id,
        registration: s.registration,
        name: s.name,
        className: s.class_name,
        guardianName: s.guardian_name,
        guardianPhone: s.guardian_phone,
        active: s.active,
        occurrenceCount: count
      };
    });
    return [rows, []];
  }

  if (sql.startsWith('SELECT id, name FROM students WHERE registration = ?')) {
    const reg = String(params[0]).toUpperCase();
    const s = state.students.find((item) => item.registration.toUpperCase() === reg);
    return [s ? [{ id: s.id, name: s.name }] : [], []];
  }
  if (sql.startsWith('INSERT INTO students')) {
    const [registration, name, className, guardianName, guardianPhone] = params;
    const id = state.students.length + 1;
    state.students.push({
      id,
      registration,
      name,
      class_name: className,
      guardian_name: guardianName || null,
      guardian_phone: guardianPhone || null,
      active: 1,
      created_at: nowIso(),
      updated_at: nowIso()
    });
    return [{ insertId: id, affectedRows: 1 }, []];
  }
  if (sql.includes('FROM students WHERE id = ?')) {
    const id = Number(params[0]);
    const s = state.students.find((item) => item.id === id);
    if (!s) return [[], []];
    return [
      [
        {
          id: s.id,
          registration: s.registration,
          name: s.name,
          className: s.class_name,
          guardianName: s.guardian_name,
          guardianPhone: s.guardian_phone,
          active: s.active,
          occurrenceCount: 0
        }
      ],
      []
    ];
  }
  if (sql.startsWith('SELECT id FROM students WHERE registration = ? AND id != ?')) {
    const [reg, id] = params;
    const s = state.students.find((item) => item.registration.toUpperCase() === String(reg).toUpperCase() && item.id !== Number(id));
    return [s ? [{ id: s.id }] : [], []];
  }
  if (sql.startsWith('UPDATE students SET name = ?, registration = ?')) {
    const [name, registration, className, guardianName, guardianPhone, id] = params;
    const s = state.students.find((item) => item.id === Number(id));
    if (s) {
      s.name = name;
      s.registration = registration;
      s.class_name = className;
      s.guardian_name = guardianName;
      s.guardian_phone = guardianPhone;
      s.updated_at = nowIso();
    }
    return [{ affectedRows: s ? 1 : 0 }, []];
  }
  if (sql.startsWith('UPDATE students SET active = ? WHERE id = ?')) {
    const [active, id] = params;
    const s = state.students.find((item) => item.id === Number(id));
    if (s) s.active = active ? 1 : 0;
    return [{ affectedRows: s ? 1 : 0 }, []];
  }
  if (sql.startsWith('SELECT registration FROM students WHERE registration IN')) {
    const set = new Set(params.map((r) => String(r).toUpperCase()));
    return [
      state.students.filter((s) => set.has(s.registration.toUpperCase())).map((s) => ({ registration: s.registration })),
      []
    ];
  }
  if (sql.startsWith('UPDATE students SET name = ?, class_name = ?')) {
    const [name, className, guardianName, guardianPhone, registration] = params;
    const s = state.students.find((item) => item.registration.toUpperCase() === String(registration).toUpperCase());
    if (s) {
      s.name = name;
      s.class_name = className;
      if (guardianName) s.guardian_name = guardianName;
      if (guardianPhone) s.guardian_phone = guardianPhone;
      s.active = 1;
    }
    return [{ affectedRows: s ? 1 : 0 }, []];
  }

  // Teachers CRUD
  if (sql.includes("WHERE u.role = 'PROFESSOR' GROUP BY u.id")) {
    const rows = state.users
      .filter((u) => u.role === 'PROFESSOR')
      .map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        active: u.active,
        createdAt: u.created_at,
        occurrenceCount: state.occurrences.filter((o) => o.created_by === u.id).length
      }))
      .sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name));
    return [rows, []];
  }
  if (sql.startsWith('INSERT INTO users (name, email, password_hash, role, active, token_version)')) {
    const [name, email, passwordHash] = params;
    if (state.users.some((u) => u.email.toLowerCase() === String(email).toLowerCase())) {
      const err = new Error('Duplicate email');
      err.errno = 1062;
      throw err;
    }
    const id = state.users.length + 1;
    state.users.push({
      id,
      name,
      email,
      password_hash: passwordHash,
      role: 'PROFESSOR',
      active: 1,
      token_version: 1,
      created_at: nowIso(),
      updated_at: nowIso()
    });
    return [{ insertId: id, affectedRows: 1 }, []];
  }
  if (sql.includes('FROM users WHERE id = ?') || (sql.includes('FROM users u') && sql.includes('WHERE u.id = ?'))) {
    const id = Number(params[0]);
    const u = state.users.find((item) => item.id === id);
    if (!u) return [[], []];
    return [
      [
        {
          id: u.id,
          name: u.name,
          email: u.email,
          active: u.active,
          createdAt: u.created_at,
          occurrenceCount: state.occurrences.filter((o) => o.created_by === u.id).length
        }
      ],
      []
    ];
  }
  if (sql.startsWith('SELECT id FROM users WHERE email = ? AND id != ?')) {
    const [email, id] = params;
    const u = state.users.find((item) => item.email.toLowerCase() === String(email).toLowerCase() && item.id !== Number(id));
    return [u ? [{ id: u.id }] : [], []];
  }
  if (sql.startsWith('UPDATE users SET name = ?, email = ? WHERE id = ?')) {
    const [name, email, id] = params;
    const u = state.users.find((item) => item.id === Number(id));
    if (u) {
      u.name = name;
      u.email = email;
    }
    return [{ affectedRows: u ? 1 : 0 }, []];
  }
  if (sql.startsWith('UPDATE users SET active = ?')) {
    const [active, , id] = params;
    const u = state.users.find((item) => item.id === Number(id));
    if (u) {
      u.active = active ? 1 : 0;
      if (!active) u.token_version += 1;
    }
    return [{ affectedRows: u ? 1 : 0 }, []];
  }

  // Notifications
  if (sql.includes('SELECT o.id AS occurrenceId') && sql.includes('studentSummary')) {
    const rows = [...state.occurrences]
      .sort((a, b) => b.id - a.id)
      .slice(0, 20)
      .map((o) => {
        const cat = state.categories.find((c) => c.id === o.category_id);
        const loc = state.locations.find((l) => l.id === o.location_id);
        const usr = state.users.find((u) => u.id === o.created_by);
        const stIds = state.occurrence_students.filter((os) => os.occurrence_id === o.id).map((os) => os.student_id);
        const stSummary = state.students
          .filter((s) => stIds.includes(s.id))
          .map((s) => `${s.name} (${s.class_name})`)
          .join(', ');
        return {
          occurrenceId: o.id,
          protocol: o.protocol,
          status: o.status,
          priority: o.priority,
          createdAt: o.created_at,
          categoryName: cat?.name ?? 'Outro',
          locationName: loc?.name ?? 'Outro',
          authorName: usr?.name ?? 'Professor',
          authorRole: usr?.role ?? 'PROFESSOR',
          studentSummary: stSummary
        };
      });
    return [rows, []];
  }

  if (sql.includes('SELECT up.id AS updateId') && sql.includes("WHERE u.role = 'PROFESSOR'")) {
    const rows = state.occurrence_updates
      .filter((up) => {
        const u = state.users.find((usr) => usr.id === up.created_by);
        return u?.role === 'PROFESSOR';
      })
      .sort((a, b) => b.id - a.id)
      .slice(0, 15)
      .map((up) => {
        const o = state.occurrences.find((occ) => occ.id === up.occurrence_id);
        const cat = state.categories.find((c) => c.id === o?.category_id);
        const u = state.users.find((usr) => usr.id === up.created_by);
        return {
          updateId: up.id,
          occurrenceId: up.occurrence_id,
          observation: up.observation,
          actionTaken: up.action_taken,
          newStatus: up.new_status,
          createdAt: up.created_at,
          protocol: o?.protocol ?? 'OC-0000',
          priority: o?.priority ?? 'MEDIA',
          categoryName: cat?.name ?? 'Outro',
          authorName: u?.name ?? 'Professor'
        };
      });
    return [rows, []];
  }

  if (sql.includes('SELECT up.id AS updateId') && sql.includes("WHERE o.created_by = ? AND u.role = 'ADMINISTRADOR'")) {
    const profId = Number(params[0]);
    const rows = state.occurrence_updates
      .filter((up) => {
        const o = state.occurrences.find((occ) => occ.id === up.occurrence_id);
        const u = state.users.find((usr) => usr.id === up.created_by);
        return o?.created_by === profId && u?.role === 'ADMINISTRADOR';
      })
      .sort((a, b) => b.id - a.id)
      .slice(0, 20)
      .map((up) => {
        const o = state.occurrences.find((occ) => occ.id === up.occurrence_id);
        const cat = state.categories.find((c) => c.id === o?.category_id);
        const u = state.users.find((usr) => usr.id === up.created_by);
        return {
          updateId: up.id,
          occurrenceId: up.occurrence_id,
          observation: up.observation,
          actionTaken: up.action_taken,
          previousStatus: up.previous_status,
          newStatus: up.new_status,
          createdAt: up.created_at,
          protocol: o?.protocol ?? 'OC-0000',
          priority: o?.priority ?? 'MEDIA',
          categoryName: cat?.name ?? 'Outro',
          authorName: u?.name ?? 'Coordenação'
        };
      });
    return [rows, []];
  }

  if (sql === "SELECT COUNT(*) AS total FROM occurrences WHERE status = 'PENDENTE'") {
    return [[{ total: state.occurrences.filter((o) => o.status === 'PENDENTE').length }], []];
  }
  if (sql === "SELECT COUNT(*) AS total FROM occurrences WHERE created_by = ? AND status = 'PENDENTE'") {
    const uid = Number(params[0]);
    return [[{ total: state.occurrences.filter((o) => o.created_by === uid && o.status === 'PENDENTE').length }], []];
  }
  if (sql.startsWith('SELECT notification_key AS notificationKey FROM notification_reads WHERE user_id = ?')) {
    const uid = Number(params[0]);
    return [
      state.notification_reads.filter((nr) => nr.user_id === uid).map((nr) => ({ notificationKey: nr.notification_key })),
      []
    ];
  }
  if (sql.startsWith('INSERT IGNORE INTO notification_reads')) {
    for (let i = 0; i < params.length; i += 2) {
      const uid = Number(params[i]);
      const key = String(params[i + 1]);
      if (!state.notification_reads.some((nr) => nr.user_id === uid && nr.notification_key === key)) {
        state.notification_reads.push({ user_id: uid, notification_key: key, read_at: nowIso() });
      }
    }
    return [{ affectedRows: 1 }, []];
  }

  return [[], []];
}

export const memoryPool = {
  query: (sql, params) => runQuery(sql, params),
  execute: (sql, params) => runQuery(sql, params),
  async getConnection() {
    return {
      query: (sql, params) => runQuery(sql, params),
      execute: (sql, params) => runQuery(sql, params),
      beginTransaction: async () => {},
      commit: async () => {},
      rollback: async () => {},
      release: () => {}
    };
  },
  end: async () => {}
};
