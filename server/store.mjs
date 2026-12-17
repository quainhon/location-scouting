import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { PHOTO_PATH } from '../shared/photos.mjs';
import { validVideos, VIDEO_CHUNK_BYTES } from '../shared/videos.mjs';
import { ACTIVITY_TYPES } from '../shared/itinerary.mjs';

export function validate(state) {
  const fail = (message) => { throw Object.assign(new Error(message), { status: 400 }); };
  const string = (v) => typeof v === 'string' && v.length <= 20000;
  const strings = (v) => Array.isArray(v) && v.every(string);
  const id = (v) => string(v) && v.length > 0 && v.length < 160;
  const date = (v) => string(v) && Number.isFinite(Date.parse(v));
  const url = (v) => { try { return ['https:', 'http:'].includes(new URL(v).protocol); } catch { return false; } };
  const unique = (list) => new Set(list).size === list.length;
  if (!state || !Number.isInteger(state.revision) || !Array.isArray(state.locations) || !Array.isArray(state.tours)) fail('Dữ liệu workspace không hợp lệ.');
  if ([...state.locations,...state.tours].some(v => !v || typeof v !== 'object')) fail('Bản ghi không hợp lệ.');
  if (!unique(state.locations.map(l => l.id)) || !unique(state.tours.map(t => t.id))) fail('ID trùng lặp.');
  const allChildIds = { photos: [], videos: [], checklist: [], history: [], stops: [], days: [], activities: [] };
  for (const l of state.locations) {
    if (!validVideos(l.videos)) fail('Video phải là clip đã tải lên, tối đa 15 giây và 4 clip/spot.');
    for (const v of l.videos || []) allChildIds.videos.push(v.id);
    if (!id(l.id) || !id(l.code) || !string(l.name) || !l.name.trim() || !['active','archived'].includes(l.status)) fail('Địa điểm không hợp lệ.');
    if (!l.coordinates || !Number.isFinite(l.coordinates.lat) || Math.abs(l.coordinates.lat)>90 || !Number.isFinite(l.coordinates.lng) || Math.abs(l.coordinates.lng)>180) fail('Tọa độ không hợp lệ.');
    for (const key of ['region','description','scouting_notes','best_time_to_shoot']) if (!string(l[key])) fail(`Trường ${key} không hợp lệ.`);
    if (!strings(l.camera_angles) || !strings(l.tags) || typeof l.drone_permitted !== 'boolean' || !date(l.created_at) || !date(l.updated_at)) fail('Chi tiết địa điểm không hợp lệ.');
    if (!['not_scouted','candidate','scouted','approved'].includes(l.scouting_status) || !string(l.access)) fail('Trạng thái khảo sát không hợp lệ.');
    const d = l.drive_reference;
    if (!d || !Number.isInteger(d.asset_count) || d.asset_count < 0 || (d.folder_id !== undefined && !string(d.folder_id)) || (d.folder_url && (!url(d.folder_url) || new URL(d.folder_url).hostname !== 'drive.google.com')) || (d.last_synced_at && !date(d.last_synced_at))) fail('Liên kết Drive không hợp lệ.');
    for (const key of ['photos','checklist','history']) {
      if (!Array.isArray(l[key])) fail(`Thiếu ${key}.`);
      for (const item of l[key]) {
        if (!item || typeof item !== 'object') fail('Chi tiết không hợp lệ.');
        if (!id(item.id)) fail('ID chi tiết không hợp lệ.');
        allChildIds[key].push(item.id);
        if (key === 'photos' && (!(url(item.url) || PHOTO_PATH.test(item.url)) || !string(item.caption))) fail('Ảnh phải có URL http/https hoặc ảnh đã tải lên hợp lệ.');
        if (key === 'checklist' && (!string(item.label) || !item.label.trim() || typeof item.done !== 'boolean')) fail('Checklist không hợp lệ.');
        if (key === 'history' && (!date(item.at) || !string(item.action))) fail('Lịch sử không hợp lệ.');
      }
    }
  }
  const locations = new Set(state.locations.map(l => l.id));
  for (const t of state.tours) {
    if (!id(t.id) || !id(t.code) || !string(t.title) || !t.title.trim() || !string(t.description) || !string(t.production_week) || !strings(t.assigned_crew) || !date(t.created_at) || !date(t.updated_at) || !['draft','planning','approved','completed','archived'].includes(t.status) || !Array.isArray(t.stops)) fail('Tour không hợp lệ.');
    if (t.target_date && (!date(t.target_date) || !/^\d{4}-\d{2}-\d{2}$/.test(t.target_date))) fail('Ngày tour không hợp lệ.');
    if (t.stops.some(s => !s || typeof s !== 'object')) fail('Điểm dừng không hợp lệ.');
    if (!unique(t.stops.map(s => s.location_id))) fail('Một địa điểm chỉ được xuất hiện một lần trong tour.');
    t.stops.forEach((s, i) => {
      if (!id(s.id) || s.tour_id !== t.id || !locations.has(s.location_id) || s.stop_order !== i + 1 || !Number.isInteger(s.planned_duration_minutes) || s.planned_duration_minutes < 0 || !string(s.focus_scenes) || !['scheduled','arrived','filmed','skipped'].includes(s.status)) fail('Điểm dừng không hợp lệ.');
      if (s.notes !== undefined && !string(s.notes)) fail('Ghi chú không hợp lệ.');
      if (s.target_arrival_time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(s.target_arrival_time)) fail('Giờ đến không hợp lệ.');
      for (const k of ['ai_suggested','approved_by_human']) if (s[k] !== undefined && typeof s[k] !== 'boolean') fail('Cờ xác nhận không hợp lệ.');
      if (s.ai_suggested && !s.approved_by_human) fail('Điểm AI đề xuất cần được xác nhận.');
      allChildIds.stops.push(s.id);
    });
    const days = t.days ?? [];
    if (!Array.isArray(days) || days.some(d => !d || typeof d !== 'object')) fail('Ngày lịch trình không hợp lệ.');
    const dayIds = new Set();
    days.forEach((d, i) => {
      if (!id(d.id) || d.tour_id !== t.id || d.day_order !== i + 1 || !string(d.title) || !d.title.trim()) fail('Ngày lịch trình không hợp lệ.');
      dayIds.add(d.id);
      allChildIds.days.push(d.id);
    });
    const activities = t.activities ?? [];
    if (!Array.isArray(activities) || activities.some(a => !a || typeof a !== 'object')) fail('Hoạt động lịch trình không hợp lệ.');
    const seqByDay = new Map();
    for (const a of activities) {
      if (!id(a.id) || !dayIds.has(a.tour_day_id) || !ACTIVITY_TYPES.includes(a.activity_type) || !string(a.title) || !a.title.trim()) fail('Hoạt động lịch trình không hợp lệ.');
      if (a.location_id !== undefined && !id(a.location_id)) fail('Liên kết địa điểm trong lịch trình không hợp lệ.');
      if (a.tour_stop_id !== undefined && !id(a.tour_stop_id)) fail('Liên kết điểm dừng trong lịch trình không hợp lệ.');
      if (!string(a.start_time) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(a.start_time)) fail('Giờ bắt đầu không hợp lệ.');
      if (!Number.isInteger(a.duration_minutes) || a.duration_minutes < 0 || !Number.isInteger(a.sequence) || a.sequence < 1) fail('Thời lượng hoặc thứ tự hoạt động không hợp lệ.');
      if (a.notes !== undefined && !string(a.notes)) fail('Ghi chú hoạt động không hợp lệ.');
      const list = seqByDay.get(a.tour_day_id) || [];
      list.push(a.sequence);
      seqByDay.set(a.tour_day_id, list);
      allChildIds.activities.push(a.id);
    }
    for (const seqs of seqByDay.values()) {
      const sorted = [...seqs].sort((x, y) => x - y);
      if (sorted.some((v, idx) => v !== idx + 1)) fail('Thứ tự hoạt động trong ngày không liên tục.');
    }
  }
  for (const ids of Object.values(allChildIds)) if (!unique(ids)) fail('ID chi tiết trùng lặp.');
}

export function openStore(filename) {
  const db = new DatabaseSync(filename);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  db.exec(readFileSync(new URL('../database/schema.sql', import.meta.url), 'utf8'));
  db.exec(readFileSync(new URL('../database/contacts.sql', import.meta.url), 'utf8'));
  function read() {
    const locations = db.prepare('SELECT * FROM scout_locations ORDER BY created_at, id').all().map(row => {
      const { latitude, longitude, ...l } = row;
      for (const k of ['camera_angles','tags','drive_reference']) l[k] = JSON.parse(l[k]);
      l.coordinates = { lat: latitude, lng: longitude }; l.drone_permitted = !!l.drone_permitted;
      l.videos = db.prepare('SELECT id,url,caption,duration FROM location_videos WHERE location_id=? ORDER BY position').all(l.id);
      l.photos = db.prepare('SELECT id,url,caption FROM location_photos WHERE location_id=? ORDER BY position').all(l.id);
      l.checklist = db.prepare('SELECT id,label,done FROM location_checklist WHERE location_id=? ORDER BY position').all(l.id).map(c => ({...c, done: !!c.done}));
      l.history = db.prepare('SELECT id,at,action FROM location_history WHERE location_id=? ORDER BY at DESC,id').all(l.id);
      return l;
    });
    const tours = db.prepare('SELECT * FROM tours ORDER BY created_at,id').all().map(t => {
      const days = db.prepare('SELECT id,tour_id,day_order,title FROM tour_days WHERE tour_id=? ORDER BY day_order').all(t.id);
      const activities = days.length
        ? db.prepare(`SELECT a.id,a.tour_day_id,a.activity_type,a.title,a.location_id,a.tour_stop_id,a.start_time,a.duration_minutes,a.sequence,a.notes FROM itinerary_activities a JOIN tour_days d ON d.id=a.tour_day_id WHERE d.tour_id=? ORDER BY d.day_order,a.sequence`).all(t.id).map(a => ({ ...a, location_id: a.location_id ?? undefined, tour_stop_id: a.tour_stop_id ?? undefined, notes: a.notes ?? undefined }))
        : [];
      return { ...t, target_date: t.target_date ?? undefined, assigned_crew: JSON.parse(t.assigned_crew), stops: db.prepare('SELECT * FROM tour_stops WHERE tour_id=? ORDER BY stop_order').all(t.id).map(s => ({...s, notes:s.notes ?? undefined, target_arrival_time:s.target_arrival_time ?? undefined, ai_suggested:!!s.ai_suggested, approved_by_human:!!s.approved_by_human})), days, activities };
    });
    return { revision: db.prepare('SELECT revision FROM workspace_meta').get().revision, locations, tours };
  }
  const upsert = (table, row) => {
    const keys = Object.keys(row);
    db.prepare(`INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')}) ON CONFLICT(id) DO UPDATE SET ${keys.filter(k => k !== 'id').map(k => `${k}=excluded.${k}`).join(',')}`).run(...Object.values(row).map(v => v === undefined ? null : v));
  };
  function write(state) {
    validate(state);
    db.exec('BEGIN IMMEDIATE');
    try {
      const previous = read();
      if (state.revision !== previous.revision) throw Object.assign(new Error('Dữ liệu đã thay đổi ở cửa sổ khác. Tải lại trước khi lưu.'), {status:409});
      state = { ...state, locations: state.locations.map(l => l.videos === undefined ? { ...l, videos: previous.locations.find(old => old.id === l.id)?.videos || [] } : l) };
      validate(state);
      db.exec('DELETE FROM itinerary_activities; DELETE FROM tour_days; DELETE FROM tour_stops; DELETE FROM location_videos; DELETE FROM location_photos; DELETE FROM location_checklist; DELETE FROM location_history;');
      const retainedTours = new Set(state.tours.map(t => t.id));
      for (const tour of previous.tours) if (!retainedTours.has(tour.id)) db.prepare('DELETE FROM tours WHERE id=?').run(tour.id);
      const retainedLocations = new Set(state.locations.map(l => l.id));
      for (const location of previous.locations) if (!retainedLocations.has(location.id)) db.prepare('DELETE FROM scout_locations WHERE id=?').run(location.id);
      for (const l of state.locations) {
        const row = {};
        for (const k of ['id','code','name','region','description','scouting_notes','best_time_to_shoot','status','scouting_status','access','created_at','updated_at']) row[k] = l[k];
        Object.assign(row, { latitude:l.coordinates.lat, longitude:l.coordinates.lng, drone_permitted:Number(l.drone_permitted) });
        for (const k of ['camera_angles','tags','drive_reference']) row[k] = JSON.stringify(l[k]);
        upsert('scout_locations', row);
        (l.videos || []).forEach((v,i) => upsert('location_videos', { id:v.id, location_id:l.id, position:i, url:v.url, caption:v.caption, duration:v.duration }));
        l.photos.forEach((p,i) => upsert('location_photos', { id:p.id, location_id:l.id, position:i, url:p.url, caption:p.caption }));
        l.checklist.forEach((c,i) => upsert('location_checklist', { id:c.id, location_id:l.id, position:i, label:c.label, done:Number(c.done) }));
        l.history.forEach(h => upsert('location_history', { id:h.id, location_id:l.id, at:h.at, action:h.action }));
      }
      for (const t of state.tours) {
        const row = {};
        for (const k of ['id','code','title','description','status','production_week','target_date','created_at','updated_at']) row[k] = t[k];
        row.assigned_crew = JSON.stringify(t.assigned_crew); upsert('tours', row);
        for (const s of t.stops) {
          const stop = {};
          for (const k of ['id','tour_id','location_id','stop_order','target_arrival_time','planned_duration_minutes','focus_scenes','notes','status']) stop[k] = s[k];
          stop.ai_suggested = Number(!!s.ai_suggested); stop.approved_by_human = Number(!!s.approved_by_human); upsert('tour_stops',stop);
        }
        for (const d of t.days || []) {
          upsert('tour_days', { id: d.id, tour_id: t.id, day_order: d.day_order, title: d.title });
        }
        for (const a of t.activities || []) {
          upsert('itinerary_activities', {
            id: a.id,
            tour_day_id: a.tour_day_id,
            activity_type: a.activity_type,
            title: a.title,
            location_id: a.location_id ?? null,
            tour_stop_id: a.tour_stop_id ?? null,
            start_time: a.start_time,
            duration_minutes: a.duration_minutes,
            sequence: a.sequence,
            notes: a.notes ?? null,
          });
        }
      }
      db.exec('UPDATE workspace_meta SET revision=revision+1; COMMIT');
      return read();
    } catch (error) { db.exec('ROLLBACK'); throw error; }
  }
  const photos = {
    async get(id) { return db.prepare('SELECT bytes FROM scout_photo_assets WHERE id=?').get(id)?.bytes ?? null; },
    async put(id, bytes) { db.prepare('INSERT OR IGNORE INTO scout_photo_assets (id,bytes,created_at) VALUES (?,?,?)').run(id, bytes, new Date().toISOString()); },
  };
  const videos = {
    async get(id) {
      const asset = db.prepare('SELECT mime,duration,size FROM scout_video_assets WHERE id=?').get(id);
      if (!asset) return null;
      const bytes = new Uint8Array(asset.size);
      for (const chunk of db.prepare('SELECT position,bytes FROM scout_video_chunks WHERE asset_id=? ORDER BY position').all(id)) bytes.set(chunk.bytes, chunk.position * VIDEO_CHUNK_BYTES);
      return { ...asset, bytes };
    },
    async put(id, asset) {
      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare('INSERT OR IGNORE INTO scout_video_assets (id,mime,duration,size,created_at) VALUES (?,?,?,?,?)').run(id,asset.mime,asset.duration,asset.bytes.length,new Date().toISOString());
        for (let at=0; at<asset.bytes.length; at+=VIDEO_CHUNK_BYTES) db.prepare('INSERT OR IGNORE INTO scout_video_chunks (asset_id,position,bytes) VALUES (?,?,?)').run(id,at/VIDEO_CHUNK_BYTES,asset.bytes.slice(at,at+VIDEO_CHUNK_BYTES));
        db.exec('COMMIT');
      } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  };
  const directory = {
    prepare(sql) {
      const statement = db.prepare(sql);
      const bind = (...args) => ({
        bind,
        first: () => statement.get(...args),
        all: () => ({ results: statement.all(...args) }),
      });
      return bind();
    },
    batch(statements) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const results = statements.map(statement => statement.all());
        db.exec('COMMIT');
        return results;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  };
  return { read, write, photos, videos, directory, close: () => db.close() };
}
