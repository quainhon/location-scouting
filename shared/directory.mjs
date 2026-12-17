const qncc = 'https://qncc.quainhon.com';
const categories = ['host', 'boat', 'workshop', 'other'];
const summary = 'id,name,category,phone,zalo,email,status,updated_at';
const ids = '(SELECT json_group_array(location_id) FROM contact_locations WHERE contact_id=contacts.id) AS location_ids';
const record = row => ({ ...row, location_ids: JSON.parse(row.location_ids) });

function check(condition, message = 'Thông tin liên hệ chưa hợp lệ.', status = 400) {
  if (!condition) throw Object.assign(new Error(message), { status });
}

async function save(db, request, id) {
  check(request.headers.get('content-type')?.split(';')[0] === 'application/json', 'Cần dữ liệu JSON.', 415);
  const raw = await request.text();
  check(raw.length <= 32000, 'Dữ liệu quá dài.', 413);
  const input = JSON.parse(raw);
  check(input && typeof input === 'object' && !Array.isArray(input));
  const field = (key, max) => {
    const value = input[key] ?? '';
    check(typeof value === 'string' && value.length <= max && !value.includes('\0'));
    return value.trim();
  };
  const name = field('name', 160), category = field('category', 16);
  const email = field('email', 254);
  check(name && categories.includes(category), 'Hãy nhập tên và chọn nhóm.');
  check(!email || /^[^\s@]+@[^\s@]+$/.test(email), 'Email chưa đúng.');
  const links = input.location_ids;
  check(Array.isArray(links) && links.length <= 100 && links.every(s => typeof s === 'string' && s && s.length < 160));
  const locations = JSON.stringify([...new Set(links)]);
  const status = input.status ?? 'active';
  check(['active','archived'].includes(status));
  const key = id || crypto.randomUUID(), revision = crypto.randomUUID();
  const values = [name, category, field('phone', 48), field('zalo', 120), email, field('notes', 4000), status, revision, new Date().toISOString()];
  const valid = 'NOT EXISTS (SELECT value FROM json_each(?) EXCEPT SELECT id FROM scout_locations)';
  const write = id
    ? db.prepare('UPDATE contacts SET name=?,category=?,phone=?,zalo=?,email=?,notes=?,status=?,revision=?,updated_at=? WHERE id=? AND revision=? AND ' + valid + ' RETURNING id')
        .bind(...values, key, field('revision', 64), locations)
    : db.prepare('INSERT INTO contacts (id,name,category,phone,zalo,email,notes,status,revision,updated_at) SELECT ?,?,?,?,?,?,?,?,?,? WHERE ' + valid + ' RETURNING id')
        .bind(key, ...values, locations);
  // Only the winner of the revision check can change links in this transaction.
  const guard = 'EXISTS (SELECT 1 FROM contacts WHERE id=? AND revision=?)';
  const [result] = await db.batch([
    write,
    db.prepare('DELETE FROM contact_locations WHERE contact_id=? AND ' + guard).bind(key, key, revision),
    db.prepare('INSERT INTO contact_locations SELECT ?,value FROM json_each(?) WHERE ' + guard).bind(key, locations, key, revision),
  ]);
  check(result.results.length === 1, 'Liên hệ hoặc địa điểm đã thay đổi. Hãy tải lại trước khi lưu.', 409);
  return { id: key, revision };
}

export async function directoryResponse(request, db) {
  const { origin, pathname } = new URL(request.url);
  const caller = request.headers.get('Origin');
  const headers = new Headers({ 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'private, no-store', Vary:'Origin' });
  const reply = (status, data) => Response.json(data, { status, headers });
  try {
    const route = /^\/api\/(contacts|locations|directory)(?:\/([a-zA-Z0-9_-]{1,160}))?$/.exec(pathname);
    check(route, 'Không tìm thấy.', 404);
    const [, resource, id] = route;
    const internal = resource === 'directory';
    if (caller && caller !== origin) {
      check(!internal && caller === qncc && origin === 'https://locationscout.quainhon.com', 'Không có quyền truy cập.', 403);
      headers.set('Access-Control-Allow-Origin', qncc);
      headers.set('Access-Control-Allow-Credentials', 'true');
    }
    if (request.method !== 'GET') {
      check(internal && request.method === (id ? 'PUT' : 'POST'), 'Chỉ hỗ trợ đọc.', 405);
      check(caller === origin, 'Chỉ sửa được trong Location Scout.', 403);
      return reply(id ? 200 : 201, await save(db, request, id));
    }
    if (resource === 'locations') {
      check(!id, 'Không tìm thấy.', 404);
      const { results } = await db.prepare("SELECT id,code,name,region,status FROM scout_locations WHERE status='active' ORDER BY name").all();
      return reply(200, { locations: results });
    }
    const columns = summary + (internal ? ',notes,revision' : '') + ',' + ids;
    const select = 'SELECT ' + columns + ' FROM contacts';
    if (id) {
      const row = await db.prepare(select + ' WHERE id=?').bind(id).first();
      check(row, 'Không tìm thấy liên hệ.', 404);
      if (!internal && row.status === 'archived') return reply(200, { id, status: row.status });
      return reply(200, record(row));
    }
    const { results } = await db.prepare(select + (internal ? '' : " WHERE status='active'") + ' ORDER BY name').all();
    const contacts = results.map(record);
    if (!internal) return reply(200, { contacts });
    const locations = await db.prepare('SELECT id,code,name,region,status FROM scout_locations ORDER BY name').all();
    return reply(200, { contacts, locations: locations.results });
  } catch (error) {
    if (error instanceof SyntaxError) return reply(400, { error: 'JSON không hợp lệ.' });
    if (error.status >= 400 && error.status < 500) return reply(error.status, { error: error.message });
    return reply(500, { error: 'Không thể mở hoặc lưu danh bạ.' });
  }
}
