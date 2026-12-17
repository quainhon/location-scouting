import { useEffect, useState, type FormEvent } from 'react';
import { Anchor, ArrowLeft, Check, ChevronRight, Hammer, House, Mail, MapPin, Pencil, Phone, Plus, Search, UserRound } from 'lucide-react';

const groups = {
  host: ['Chủ nhà', House], boat: ['Chủ tàu', Anchor],
  workshop: ['Xưởng nghề', Hammer], other: ['Khác', UserRound],
} as const;
type Group = keyof typeof groups;
type Contact = {
  id: string; name: string; category: Group; phone: string; email: string; zalo: string;
  notes: string; location_ids: string[]; revision: string; status: 'active' | 'archived';
};
type Spot = { id: string; name: string; code: string; region: string; status: string };
type Data = { contacts: Contact[]; locations: Spot[] };
const fold = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/đ/g, 'd');
const groupKeys = Object.keys(groups) as Group[];
const home = '/contacts';
const link = (id: string) => home + '/' + encodeURIComponent(id);
const bySpot = (id: string) => home + '?location=' + encodeURIComponent(id);
const errorText = (error: unknown) => error instanceof Error ? error.message : 'Không kết nối được danh bạ.';
const matchSpot = (s: Spot, q: string) => fold([s.name, s.code, s.region].join(' ')).includes(fold(q.trim()));

async function api(path = '', options?: RequestInit) {
  const response = await fetch('/api/directory' + path, { cache: 'no-store', ...options });
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw new Error('Vui lòng tải lại trang để đăng nhập Location Scout.');
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Không thể tải danh bạ.');
  return result;
}

function Person({ contact }: { contact: Contact }) {
  const [label, Icon] = groups[contact.category];
  return <div className="person">
    <span className="portrait"><Icon size={24}/></span>
    <div><h2>{contact.name}</h2><small>{label}{contact.status === 'archived' && ' · Đã lưu trữ'}</small></div>
  </div>;
}

function List({ data, spot }: { data: Data; spot?: Spot }) {
  const [query, search] = useState('');
  const [group, filter] = useState('');
  const [archived, archive] = useState(false);
  const names = new Map(data.locations.map(s => [s.id, s.name]));
  const rows = data.contacts.filter(c => c.status === (archived ? 'archived' : 'active')
    && (!group || c.category === group) && (!spot || c.location_ids.includes(spot.id))
    && fold([c.name, c.phone, c.email, c.zalo, ...c.location_ids.map(id => names.get(id))].join(' ')).includes(fold(query.trim())))
    .sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  return <>
    <div className="dir-title"><h1>Danh bạ</h1>
      <a className="button primary" href={home + '/new' + (spot ? '?location=' + encodeURIComponent(spot.id) : '')}>
        <Plus size={19}/>Thêm liên hệ
      </a>
    </div>
    {spot && <div className="dir-location"><MapPin size={18}/>{spot.name}<a href={home}>Xem tất cả</a></div>}
    <div className="dir-search"><Search size={19}/><input type="search" aria-label="Tìm liên hệ" placeholder="Tên, điện thoại, địa điểm…" value={query} onChange={e => search(e.target.value)}/></div>
    <div className="dir-groups">
      <button aria-pressed={!group} onClick={() => filter('')}>Tất cả</button>
      {groupKeys.map(key => <button key={key} aria-pressed={group === key} onClick={() => filter(key)}>{groups[key][0]}</button>)}
    </div>
    <section className="dir-card">
      {rows.length === 0 && <p className="dir-empty">{query || group ? 'Không tìm thấy liên hệ.' : archived ? 'Chưa có liên hệ lưu trữ.' : 'Chưa có liên hệ.'}</p>}
      {rows.map(c => <a key={c.id} className="dir-row" href={link(c.id)}>
        <Person contact={c}/>
        <span>{c.location_ids.map(id => names.get(id)).join(' · ')}</span>
        <ChevronRight size={18}/>
      </a>)}
    </section>
    <button className="dir-archive" onClick={() => archive(!archived)}>{archived ? 'Về danh bạ' : 'Đã lưu trữ'}</button>
  </>;
}

function Profile({ contact: c, locations }: { contact: Contact; locations: Spot[] }) {
  return <section className="dir-card dir-single">
    <div className="dir-title"><Person contact={c}/><a className="button" href={link(c.id) + '/edit'}><Pencil size={16}/>Sửa</a></div>
    {c.phone && <a className="dir-info" href={'tel:' + c.phone.replace(/[^\d+]/g, '')}><Phone size={17}/>{c.phone}</a>}
    {c.zalo && <p className="dir-info">Zalo · {c.zalo}</p>}
    {c.email && <a className="dir-info" href={'mailto:' + encodeURIComponent(c.email).replace('%40','@')}><Mail size={17}/>{c.email}</a>}
    {!!c.location_ids.length && <><h3>Địa điểm</h3>{locations.filter(s => c.location_ids.includes(s.id)).map(s =>
      <a key={s.id} className="dir-info" href={bySpot(s.id)}><MapPin size={17}/>{s.name}{s.region && ' · ' + s.region}{s.status === 'archived' && ' · Đã lưu trữ'}</a>)}</>}
    {c.notes && <><h3>Ghi chú</h3><p className="dir-notes">{c.notes}</p></>}
  </section>;
}

function Editor({ contact, locations, spot }: { contact?: Contact; locations: Spot[]; spot?: Spot }) {
  const [ids, setIds] = useState(contact?.location_ids ?? (spot ? [spot.id] : []));
  const [query, search] = useState('');
  const [error, fail] = useState('');
  const [busy, setBusy] = useState(false);
  const [open, expand] = useState(false);
  const selected = locations.filter(s => ids.includes(s.id));
  const choices = locations.filter(s => !ids.includes(s.id) && s.status === 'active' && matchSpot(s, query));
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const values = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true); fail('');
    try {
      const saved = await api(contact ? '/' + contact.id : '', {
        method: contact ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...values, revision: contact?.revision, location_ids: ids, status: values.archive ? 'archived' : 'active' }),
      });
      window.location.replace(link(saved.id));
    } catch (err) { fail(errorText(err)); setBusy(false); }
  }
  return <form className="dir-card dir-single" onSubmit={save}>
    <h1>{contact ? 'Sửa liên hệ' : 'Thêm liên hệ'}</h1>
    <div className="dir-fields">
      <label>Tên người hoặc cơ sở<input name="name" required maxLength={160} defaultValue={contact?.name}/></label>
      <label>Nhóm<select name="category" defaultValue={contact?.category || 'other'}>
        {groupKeys.map(k => <option key={k} value={k}>{groups[k][0]}</option>)}
      </select></label>
      <label>Điện thoại<input type="tel" name="phone" maxLength={48} defaultValue={contact?.phone}/></label>
      <label>Zalo<input name="zalo" maxLength={120} defaultValue={contact?.zalo}/></label>
      <label className="dir-wide">Email<input type="email" name="email" maxLength={254} defaultValue={contact?.email}/></label>
    </div>
    <div className="dir-places">
      <button type="button" aria-expanded={open} onClick={() => expand(!open)}><MapPin size={17}/>Địa điểm ({ids.length})<ChevronRight size={16}/></button>
      {selected.map(s => <label key={s.id}><input type="checkbox" checked onChange={() => setIds(ids.filter(id => id !== s.id))}/>{s.name}{s.region && ' · ' + s.region}{s.status === 'archived' && ' · Đã lưu trữ'}</label>)}
      {open && <>
        <input type="search" aria-label="Tìm địa điểm" placeholder="Tên, mã hoặc khu vực…" value={query} onKeyDown={e => { if (e.key === 'Enter') e.preventDefault(); }} onChange={e => search(e.target.value)}/>
        <div className="dir-options">
          {!choices.length && <p>Không còn địa điểm phù hợp.</p>}
          {choices.map(s => <label key={s.id}><input type="checkbox" checked={false} onChange={() => setIds([...ids, s.id])}/>{s.name} · {s.region || s.code}</label>)}
        </div>
      </>}
    </div>
    <label>Ghi chú<textarea name="notes" rows={3} maxLength={4000} defaultValue={contact?.notes}/></label>
    {contact && <label className="dir-check"><input type="checkbox" name="archive" defaultChecked={contact.status === 'archived'}/>Lưu trữ liên hệ</label>}
    {error && <p role="alert">{error}</p>}
    <div className="dir-save">
      <a href={contact ? link(contact.id) : spot ? bySpot(spot.id) : home}>Hủy</a>
      <button className="primary" disabled={busy}><Check size={17}/>{busy ? 'Đang lưu…' : 'Lưu liên hệ'}</button>
    </div>
  </form>;
}

export function Directory() {
  const [data, setData] = useState<Data>();
  const [error, fail] = useState('');
  const [, , id, action, extra] = window.location.pathname.replace(/\/$/, '').split('/');
  const locationId = new URLSearchParams(window.location.search).get('location');
  const current = data?.contacts.find(c => c.id === id);
  const spot = data?.locations.find(s => s.id === locationId);
  const edit = action === 'edit' && current;
  useEffect(() => {
    let active = true;
    document.title = 'Danh bạ · Location Scout';
    api().then(d => { if (active) setData(d); }).catch(err => { if (active) fail(errorText(err)); });
    const restore = (e: PageTransitionEvent) => { if (e.persisted && !action && id !== 'new') window.location.reload(); };
    window.addEventListener('pageshow', restore);
    return () => { active = false; window.removeEventListener('pageshow', restore); };
  }, [action, id]);
  const invalid = extra !== undefined || (action && !edit) || (id && id !== 'new' && !current) || (locationId && !spot);
  return <main className="directory">
    <nav><a href={edit ? link(edit.id) : id || locationId ? home : '/'}><ArrowLeft size={19}/>{edit ? 'Hồ sơ' : id || locationId ? 'Danh bạ' : 'Location Scout'}</a></nav>
    {error ? <div role="alert">{error} <button onClick={() => window.location.reload()}>Tải lại</button></div>
      : !data ? <p>Đang mở danh bạ…</p>
      : invalid ? <p>Không tìm thấy liên hệ hoặc địa điểm.</p>
      : id === 'new' || edit ? <Editor contact={current} locations={data.locations} spot={spot}/>
      : current ? <Profile contact={current} locations={data.locations}/>
      : <List data={data} spot={spot}/>}
  </main>;
}
