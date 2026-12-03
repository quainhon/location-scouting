import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const testRoot = fileURLToPath(new URL('../.tmp/', import.meta.url));
mkdirSync(testRoot, {recursive:true});
import { join } from 'node:path';
import { openStore } from './store.mjs';
import { photoResponse } from '../shared/photos.mjs';
const at='2026-10-02T10:00:00.000Z';
function fixture(){return {revision:0,locations:[{id:'test-location',code:'TEST-001',name:'Test fixture only',region:'',coordinates:{lat:14,lng:109},description:'',scouting_notes:'',camera_angles:[],best_time_to_shoot:'',drone_permitted:false,drive_reference:{asset_count:0},tags:[],status:'active',scouting_status:'candidate',access:'',photos:[],checklist:[{id:'check-1',label:'Verify access',done:false}],history:[{id:'history-1',at,action:'Created'}],created_at:at,updated_at:at}],tours:[{id:'test-tour',code:'TEST-TOUR',title:'Test tour',description:'',status:'planning',production_week:'',assigned_crew:[],stops:[{id:'test-stop',tour_id:'test-tour',location_id:'test-location',stop_order:1,planned_duration_minutes:30,focus_scenes:'',status:'scheduled'}],created_at:at,updated_at:at}]};}
test('fresh database is empty, SQL schema runs, and edits survive reopening',()=>{
 const folder=mkdtempSync(join(testRoot,'scout-test-'));let store;
 try{const filename=join(folder,'test.sqlite');store=openStore(filename);assert.deepEqual(store.read(),{revision:0,locations:[],tours:[]});const saved=store.write(fixture());assert.equal(saved.revision,1);store.close();store=openStore(filename);assert.equal(store.read().locations[0].name,'Test fixture only');assert.equal(store.read().tours[0].stops[0].planned_duration_minutes,30);}finally{store?.close();rmSync(folder,{recursive:true,force:true});}
});
test('removing a stop preserves location, archive and restore preserve checklist',()=>{
 const store=openStore(':memory:');try{let s=store.write(fixture());s.tours[0].stops=[];s=store.write(s);assert.equal(s.locations.length,1);s.locations[0].status='archived';s=store.write(s);assert.equal(s.locations[0].checklist.length,1);s.locations[0].status='active';s.locations[0].checklist[0].done=true;s=store.write(s);assert.equal(s.locations[0].checklist[0].done,true);}finally{store.close();}
});
test('stale revisions and invalid data are rejected; permanent location deletion is transactional',()=>{
 const store=openStore(':memory:');try{const saved=store.write(fixture());assert.throws(()=>store.write(fixture()),/cửa sổ khác/);let invalid=structuredClone(saved);invalid.locations[0].coordinates.lat=91;assert.throws(()=>store.write(invalid),/Tọa độ/);invalid=structuredClone(saved);invalid.tours[0].stops[0].location_id='missing';assert.throws(()=>store.write(invalid),/Điểm dừng/);assert.deepEqual(store.read(),saved);saved.tours[0].stops=[];saved.locations=[];const deleted=store.write(saved);assert.equal(deleted.locations.length,0);assert.equal(deleted.tours[0].stops.length,0);assert.deepEqual(store.read(),deleted);}finally{store.close();}
});
test('unsafe URLs and duplicate IDs are rejected; SQL failure rolls back the transaction',()=>{
 const store=openStore(':memory:');try{const saved=store.write(fixture());let invalid=structuredClone(saved);invalid.locations[0].photos=[{id:'p',url:'javascript:alert(1)',caption:''}];assert.throws(()=>store.write(invalid),/http/);invalid=structuredClone(saved);invalid.locations[0].checklist.push(invalid.locations[0].checklist[0]);assert.throws(()=>store.write(invalid),/trùng lặp/);invalid=structuredClone(saved);invalid.locations.push({...invalid.locations[0],id:'second',checklist:[],history:[]});assert.throws(()=>store.write(invalid),/UNIQUE/);assert.deepEqual(store.read(),saved);}finally{store.close();}
});

test('uploaded photo bytes and references survive reopening, edits, and archive/restore', async () => {
 const folder=mkdtempSync(join(testRoot,'scout-photo-test-')); let store;
 try {
  const filename=join(folder,'photos.sqlite'); store=openStore(filename);
  const bytes=new Uint8Array([255,216,255,224,1,2,255,217]);
  const id=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(b=>b.toString(16).padStart(2,'0')).join('');
  const url=`/api/photos/${id}`;
  const upload=await photoResponse(new Request(`http://localhost${url}`,{method:'PUT',headers:{'Content-Type':'image/jpeg'},body:bytes}),id,store.photos);
  assert.equal(upload.status,200);
  let state=fixture(); state.locations[0].photos=[{id:'uploaded-photo',url,caption:'Field photo'}];
  state=store.write(state); store.close(); store=openStore(filename);
  assert.deepEqual(store.read().locations[0].photos,state.locations[0].photos);
  assert.deepEqual(new Uint8Array(await store.photos.get(id)),bytes);
  state.locations[0].status='archived'; state=store.write(state);
  state.locations[0].status='active'; state=store.write(state);
  assert.equal(state.locations[0].photos[0].url,url);
  assert.deepEqual(new Uint8Array(await store.photos.get(id)),bytes);
  state.locations[0].photos[0].url='/api/photos/../../secret';
  assert.throws(()=>store.write(state),/http/);
 } finally {store?.close();rmSync(folder,{recursive:true,force:true});}
});


test('video chunks and spot metadata survive reopening, edits and archive; deletion removes associations', async () => {
 const folder=mkdtempSync(join(testRoot,'scout-video-test-'));let store;
 try {
  const filename=join(folder,'videos.sqlite');store=openStore(filename);
  const bytes=new Uint8Array(1000040);bytes[0]=24;bytes[1000039]=77;
  const id=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(b=>b.toString(16).padStart(2,'0')).join('');
  await store.videos.put(id,{bytes,mime:'video/mp4',duration:15});
  let state=fixture();state.locations[0].videos=[{id:'saved-video',url:'/api/videos/'+id,caption:'Test clip',duration:15}];
  state=store.write(state);store.close();store=openStore(filename);
  assert.deepEqual((await store.videos.get(id)).bytes,bytes);
  state=store.read();assert.equal(state.locations[0].videos[0].duration,15);
  state.locations[0].status='archived';state=store.write(state);state.locations[0].status='active';state.locations[0].scouting_notes='Updated notes';state=store.write(state);
  assert.equal(state.locations[0].videos.length,1);assert.deepEqual((await store.videos.get(id)).bytes,bytes);
  delete state.locations[0].videos;state.locations[0].scouting_notes='Legacy client edit';state=store.write(state);assert.equal(state.locations[0].videos.length,1);
  const invalid=structuredClone(state);invalid.locations[0].videos[0].duration=16;assert.throws(()=>store.write(invalid),/Video/);
  state.locations=[];state.tours[0].stops=[];state=store.write(state);assert.equal(state.locations.length,0);
  assert.deepEqual((await store.videos.get(id)).bytes,bytes);
 }finally{store?.close();rmSync(folder,{recursive:true,force:true});}
});

test('tour days and itinerary activities persist across reopening and validate constraints', () => {
 const folder=mkdtempSync(join(testRoot,'scout-itinerary-test-'));let store;
 try {
  const filename=join(folder,'itinerary.sqlite');store=openStore(filename);
  let state=fixture();
  state.tours[0].days=[{id:'day-1',tour_id:state.tours[0].id,day_order:1,title:'Day 1'}];
  state.tours[0].activities=[
   {id:'act-1',tour_day_id:'day-1',activity_type:'stay',title:'Base camp',start_time:'06:00',duration_minutes:30,sequence:1,notes:'Check gear'},
   {id:'act-2',tour_day_id:'day-1',activity_type:'location',title:'Spot 1',location_id:state.locations[0].id,start_time:'06:30',duration_minutes:60,sequence:2},
  ];
  state=store.write(state);store.close();store=openStore(filename);
  const reopened=store.read();
  assert.equal(reopened.tours[0].days.length,1);
  assert.equal(reopened.tours[0].activities.length,2);
  assert.equal(reopened.tours[0].activities[0].notes,'Check gear');
  assert.equal(reopened.tours[0].activities[1].location_id,state.locations[0].id);

  const invalidType=structuredClone(reopened);
  invalidType.tours[0].activities[0].activity_type='invalid';
  assert.throws(()=>store.write(invalidType),/Hoạt động/);

  const invalidTime=structuredClone(reopened);
  invalidTime.tours[0].activities[0].start_time='25:99';
  assert.throws(()=>store.write(invalidTime),/Giờ bắt đầu/);

  // Removing itinerary activities leaves ScoutLocation and TourStop intact
  reopened.tours[0].activities=[];
  const afterRemove=store.write(reopened);
  assert.equal(afterRemove.locations.length,1);
  assert.equal(afterRemove.tours[0].stops.length,1);
 }finally{store?.close();rmSync(folder,{recursive:true,force:true});}
});
