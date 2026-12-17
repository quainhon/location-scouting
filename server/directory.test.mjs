import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from './store.mjs';
import { directoryResponse } from '../shared/directory.mjs';

const lc = 'https://locationscout.quainhon.com', qncc = 'https://qncc.quainhon.com';
const draft = {name:'Liên hệ thử',category:'boat',phone:'0900000000',zalo:'test',notes:'Riêng',location_ids:['a','b','a']};
function setup(t) {
  const store = openStore(':memory:');
  t.after(() => store.close());
  const at = new Date().toISOString();
  const locations = ['a','b'].map(id => ({
    id,code:id,name:'Bến ' + id,region:'',coordinates:{lat:14,lng:109},description:'',scouting_notes:'Riêng',
    camera_angles:[],best_time_to_shoot:'',drone_permitted:false,drive_reference:{asset_count:0},tags:[],
    status:'active',scouting_status:'candidate',access:'',photos:[],checklist:[],history:[],created_at:at,updated_at:at
  }));
  store.write({revision:0,locations,tours:[]});
  async function call(path, method='GET', input, origin=lc, expected=200) {
    const r = await directoryResponse(new Request(lc+'/api/'+path,{
      method,headers:{ Origin: origin, 'Content-Type':'application/json' }, body:JSON.stringify(input)
    }),store.directory);
    const data = await r.json();
    assert.equal(r.status,expected,JSON.stringify(data));
    if (origin === qncc && r.ok) assert.equal(r.headers.get('Access-Control-Allow-Origin'),qncc);
    else if (origin !== qncc) assert.equal(r.headers.get('Access-Control-Allow-Origin'),null);
    return data;
  }
  return { store, call, create: () => call('directory','POST',draft,lc,201) };
}
test('LC writes one contact with multiple locations. QNCC gets only read projections', async t => {
  const { call, create, store } = setup(t);
  const before = store.read();
  const {id} = await create();
  const {contacts} = await call('contacts','GET',undefined,qncc);
  assert.equal(contacts.length,1);
  assert.deepEqual(contacts[0].location_ids.sort(),['a','b']);
  assert.equal(contacts[0].notes,undefined);
  assert.equal(contacts[0].revision,undefined);
  assert.equal((await call('directory/'+id)).notes,draft.notes);
  assert.deepEqual(await call('contacts/'+id,'GET',undefined,qncc), contacts[0]);
  assert.equal((await call('locations','GET',undefined,qncc)).locations[0].scouting_notes,undefined);
  assert.deepEqual(store.read(),before);
  await call('contacts','POST',draft,qncc,405);
  await call('contacts/'+id,'PUT',draft,qncc,405);
  await call('locations','DELETE',undefined,qncc,405);
  await call('directory','GET',undefined,qncc,403);
  await call('directory','POST',draft,qncc,403);
  await call('contacts','GET',undefined,'https://example.com',403);
});
test('Revision conflicts and deleted locations cannot partially overwrite contact links', async t => {
  const {call, create, store} = setup(t);
  const {id,revision} = await create();
  const path = 'directory/'+id;
  const updated = await call(path,'PUT',{...draft,revision,name:'Mới',location_ids:['a']});
  await call(path,'PUT',{...draft,revision},lc,409);
  await call(path,'PUT',{...draft,revision:updated.revision,location_ids:['bad']},lc,409);
  const saved = await call(path);
  assert.equal(saved.name,'Mới');
  assert.deepEqual(saved.location_ids,['a']);
  const workspace = store.read();
  workspace.locations[0].name = 'Bến mới';
  const next = store.write(workspace);
  assert.deepEqual((await call(path)).location_ids,['a']);
  next.locations.shift();
  store.write(next);
  assert.deepEqual((await call(path)).location_ids,[]);
  assert.equal((await call(path)).name,'Mới');
});
test('Archive retains ID, hides details, and supports restoration. Invalid payloads cannot create records', async t => {
  const {call,create} = setup(t);
  for(const input of [{name:' '},{category:'bad'},{location_ids:'bad'},{email:'invalid'}])
    await call('directory','POST',{...draft,...input},lc,400);
  assert.equal((await call('directory')).contacts.length,0);
  const {id,revision} = await create();
  const archived = await call('directory/'+id,'PUT',{...draft,revision,status:'archived'});
  assert.equal((await call('contacts')).contacts.length,0);
  assert.deepEqual(await call('contacts/'+id),{id,status:'archived'});
  await call('directory/'+id,'PUT',{...draft,revision:archived.revision,status:'active'});
  assert.equal((await call('contacts')).contacts[0].id,id);
  await call('contacts/nonexistent','GET',undefined,lc,404);
});
