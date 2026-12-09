#!/usr/bin/env node
// 시연용 예시 데이터 생성기
// 사용: node supabase/seed/generate_demo.mjs [기준일 YYYY-MM-DD] > supabase/seed.sql
// 기준일(기본 2026-12-09) 3개월 전부터 기준일까지의 예시 기록과, 기준일 이후 3주의 예정 일정을 만든다.
// 같은 기준일이면 항상 같은 결과가 나온다 (고정 난수).
// 시연 전용. 실제 운영 DB에는 넣지 않는다.

const TODAY = process.argv[2] || '2026-12-09';

// ───────── 고정 난수 ─────────
let seed = 20261209;
function rnd() {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const chance = (p) => rnd() < p;
const uuid = () => {
  const h = [...Array(32)].map(() => Math.floor(rnd() * 16).toString(16));
  h[12] = '4'; h[16] = ((parseInt(h[16], 16) & 3) | 8).toString(16);
  const s = h.join('');
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
};

// ───────── 날짜 (KST) ─────────
const DAY = 86400000;
const kstDate = (s) => new Date(s + 'T00:00:00+09:00');
const today = kstDate(TODAY);
const start = new Date(today); start.setMonth(start.getMonth() - 3);
const ymd = (d) => new Date(d.getTime() + 9 * 3600000).toISOString().slice(0, 10);
const dow = (d) => new Date(d.getTime() + 9 * 3600000).getUTCDay(); // 0=일
const at = (d, hh, mm) => new Date(d.getTime() + (hh * 60 + mm) * 60000);
const iso = (d) => new Date(d.getTime() + 9 * 3600000).toISOString().slice(0, 19) + '+09:00';
const daysAgo = (d) => Math.round((today - kstDate(ymd(d))) / DAY);

// ───────── SQL 도우미 ─────────
const q = (v) => {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'number') return String(v);
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (Array.isArray(v)) return v.length ? `array[${v.map(q).join(',')}]::text[]` : `'{}'::text[]`;
  return `'${String(v).replace(/'/g, "''")}'`;
};
const out = [];
function insert(table, cols, rows) {
  for (let i = 0; i < rows.length; i += 200) {
    const chunk = rows.slice(i, i + 200);
    out.push(`insert into ${table} (${cols.join(', ')}) values\n` +
      chunk.map((r) => '  (' + cols.map((c) => q(r[c])).join(', ') + ')').join(',\n') + ';');
  }
}

// ───────── 그룹 ─────────
const places = {
  tancheon: { name: '학교 정문 → 탄천 산책로', lat: 37.4127, lng: 127.1265 },
  sanghui: { name: '학교 정문 → 상희공원', lat: 37.4142, lng: 127.1311 },
  station: { name: '야탑역 주변', lat: 37.4113, lng: 127.1286 },
  center: { name: '야탑유스센터 → 중앙공원', lat: 37.4098, lng: 127.1342 },
};
const groupDefs = [
  { name: '야탑초등학교', aliases: ['야탑초'], type: 'school', subs: ['4학년 1반', '4학년 2반', '4학년 3반', '4학년 4반'], place: ['tancheon', 'sanghui'], size: [24, 28], perMonth: 2 },
  { name: '하늘중학교', aliases: ['하늘중'], type: 'school', subs: ['1학년 1반', '1학년 2반', '1학년 3반'], place: ['station'], size: [26, 30], perMonth: 2 },
  { name: '야탑유스센터 동아리', aliases: ['유스센터 동아리'], type: 'club', subs: ['초록발자국', '지구지킴이'], place: ['center'], size: [8, 12], perMonth: 3 },
  { name: '탄천가족봉사단', aliases: ['가족봉사단'], type: 'family', subs: ['1팀', '2팀'], place: ['tancheon'], size: [6, 10], perMonth: 1, weekend: true },
  { name: '새싹지역아동센터', aliases: ['새싹센터'], type: 'institution', subs: [], place: ['center'], size: [10, 14], perMonth: 2 },
];
const groups = [], subgroups = [];
for (const g of groupDefs) {
  g.id = uuid();
  groups.push({ id: g.id, name: g.name, aliases: g.aliases, group_type: g.type, memo: '시연용 예시' });
  g.units = g.subs.length ? g.subs.map((s, i) => {
    const sg = { id: uuid(), group_id: g.id, name: s, sort_order: i + 1 };
    subgroups.push(sg);
    return { group: g, subgroup: sg };
  }) : [{ group: g, subgroup: null }];
}
const G = Object.fromEntries(groupDefs.map((g) => [g.name, g]));

// ───────── 쓰레기 종류 (참조 데이터와 같은 code) ─────────
const cats = ['cigarette', 'can', 'plastic', 'vinyl', 'general'];
const gramsPerItem = { cigarette: 0.4, can: 15, plastic: 18, vinyl: 6, general: 25 };
const catRef = (code) => `(select id from categories where code = '${code}')`;

// ───────── 회원 ─────────
const nickPool = ['초록발자국', '지구용사', '줍깅왕', '텀블러짱', '새벽산책', '탄천지킴이', '분리수거왕', '바다사랑', '나무늘보',
  '푸른하늘', '에코히어로', '걷는고래', '깨끗한길', '봄바람', '별빛산책', '플로깅러', '초록고양이', '햇살가득', '지구사랑단',
  '산책하는곰', '맑은바람', '숲속다람쥐', '친환경짱', '줍줍이', '탄소제로', '반짝이는별', '작은실천', '초록씨앗',
  '걸음마왕', '쓰담쓰담', '하늘다람쥐', '푸른지구', '도토리', '민들레씨', '꿈꾸는나무', '느린거북'];
const memberGroupPlan = [
  ...Array(12).fill('야탑초등학교'), ...Array(8).fill('하늘중학교'), ...Array(6).fill('야탑유스센터 동아리'),
  ...Array(2).fill('새싹지역아동센터'), ...Array(8).fill(null)];
const thisYear = today.getFullYear();
const members = [], memberGroups = [];
nickPool.forEach((nick, i) => {
  const gname = memberGroupPlan[i];
  const age = gname === '야탑초등학교' ? int(10, 11) : gname === '하늘중학교' ? int(13, 14)
    : gname === '새싹지역아동센터' ? int(9, 12) : gname ? int(13, 18) : pick([int(15, 19), int(25, 48)]);
  const joined = new Date(start.getTime() + (chance(0.8) ? int(0, 7) : int(8, 60)) * DAY + int(9, 20) * 3600000);
  const m = {
    id: uuid(), nickname: nick, gender: chance(0.5) ? 'male' : 'female', birth_year: thisYear - age,
    consent_version: '2026-12', created_at: iso(joined),
    guardian_consent_at: age < 14 ? iso(new Date(joined.getTime() + int(5, 600) * 60000)) : null,
    activity: pick([0.3, 0.6, 1, 1, 1.5, 2.5]), // 활동량 배율
    age, group: gname ? G[gname] : null, joined,
  };
  members.push(m);
  if (m.group) memberGroups.push({ member_id: m.id, group_id: m.group.id, joined_at: iso(joined) });
});
// 한 명은 소속을 옮긴 회원 (지난 기록은 이전 그룹에 남는 것을 시연)
const mover = members[30];
const moveDate = new Date(start.getTime() + 45 * DAY);
memberGroups.push({ member_id: mover.id, group_id: G['야탑유스센터 동아리'].id, joined_at: iso(mover.joined), left_at: iso(moveDate) });
memberGroups.push({ member_id: mover.id, group_id: G['하늘중학교'].id, joined_at: iso(moveDate) });
mover.groupBefore = G['야탑유스센터 동아리']; mover.group = G['하늘중학교']; mover.moveDate = moveDate;
const groupAt = (m, d) => (m.moveDate && d < m.moveDate ? m.groupBefore : m.group);

// ───────── 경로 ─────────
function makeRoute(p, startAt, minutes) {
  const pts = [];
  let lat = p.lat + (rnd() - 0.5) * 0.002, lng = p.lng + (rnd() - 0.5) * 0.002;
  let dir = rnd() * Math.PI * 2;
  const step = 15; // 초
  const speed = 0.45 + rnd() * 0.35; // m/s (줍느라 천천히)
  let t = startAt.getTime() / 1000;
  let gap = 0;
  const n = Math.floor((minutes * 60) / step);
  const gapAt = chance(0.06) ? int(20, n - 20) : -1;
  for (let i = 0; i < n; i++) {
    if (i === gapAt) { t += int(70, 180); gap++; }
    dir += (rnd() - 0.5) * 0.5;
    if (i % 40 === 39) dir += Math.PI * (0.6 + rnd() * 0.4); // 가끔 돌아섬
    const d = speed * step * (chance(0.15) ? 0.2 : 1);
    lat += (d * Math.cos(dir)) / 111320;
    lng += (d * Math.sin(dir)) / (111320 * Math.cos((lat * Math.PI) / 180));
    pts.push([+lat.toFixed(6), +lng.toFixed(6), Math.round(t), +(4 + rnd() * 10).toFixed(1)]);
    t += step;
  }
  return { pts, gap };
}
function distance(pts) {
  let s = 0;
  for (let i = 1; i < pts.length; i++) {
    if (pts[i][2] - pts[i - 1][2] > 60) continue; // 끊긴 구간은 더하지 않음
    const [a, b] = [pts[i - 1], pts[i]];
    const r = Math.PI / 180, dLat = (b[0] - a[0]) * r, dLng = (b[1] - a[1]) * r;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLng / 2) ** 2;
    s += 2 * 6371000 * Math.asin(Math.sqrt(h));
  }
  return Math.round(s);
}

// ───────── 상태 ─────────
const rejectReasons = ['사진에 쓰레기가 보이지 않아요', '같은 활동이 두 번 올라왔어요', '수업과 관계없는 기록이에요'];
function groupStatus(d) {
  const ago = daysAgo(d);
  if (ago <= 1) return chance(0.75) ? 'pending' : 'instructor_approved';
  if (ago <= 6) return chance(0.35) ? 'instructor_approved' : chance(0.4) ? 'pending' : 'approved';
  return chance(0.03) ? 'rejected' : 'approved';
}
function personalStatus(d) {
  const ago = daysAgo(d);
  if (ago <= 2) return 'pending';
  if (ago <= 6) return chance(0.5) ? 'pending' : 'approved';
  return chance(0.04) ? 'rejected' : 'approved';
}

// ───────── 기록 만들기 ─────────
const activities = [], counts = [], photos = [], schedules = [];
let photoNo = 0;
function addPhoto(a, takenAt) {
  const d = new Date(takenAt);
  const y = ymd(d).slice(0, 4), mo = ymd(d).slice(5, 7);
  const id = uuid();
  photos.push({ id, activity_id: a.id, storage_path: `activities/${y}/${mo}/${a.id}/${id}.jpg`,
    taken_at: iso(d), width: 1280, height: 960, bytes: int(140000, 260000) });
  photoNo++;
}
function plogging({ entry, group, subgroup, member, male, female, startAt, minutes, placeKey, scale, scheduleId }) {
  const id = uuid();
  const endAt = new Date(startAt.getTime() + minutes * 60000);
  const locationDenied = entry === 'personal' && chance(0.03);
  const route = locationDenied ? null : makeRoute(places[placeKey], startAt, minutes);
  const dist = route ? distance(route.pts) : 0;
  const people = entry === 'personal' ? 1 : male + female;
  const s = scale * (0.7 + rnd() * 0.6) * Math.sqrt(people) * (minutes / 50);
  const c = {
    cigarette: Math.round(int(8, 40) * s), can: Math.round(int(0, 4) * s * 0.6), plastic: Math.round(int(2, 10) * s),
    vinyl: Math.round(int(2, 10) * s), general: Math.round(int(2, 12) * s),
  };
  const totalItems = Object.values(c).reduce((x, y) => x + y, 0);
  let w = cats.reduce((x, k) => x + c[k] * gramsPerItem[k], 0) / 1000 * (0.85 + rnd() * 0.4);
  w = Math.min(99.99, Math.max(0.05, +w.toFixed(2)));
  const status = entry === 'personal' ? personalStatus(startAt) : groupStatus(startAt);
  const flags = [];
  const noPhoto = chance(0.03);
  if (noPhoto) flags.push('no_photo');
  if (route && route.gap) flags.push('gps_gap');
  if (dist === 0) flags.push('zero_distance');
  if (minutes < 5) flags.push('too_short');
  const a = {
    id, client_activity_id: uuid(), activity_type: 'plogging', entry_type: entry,
    group_id: group ? group.id : null, subgroup_id: subgroup ? subgroup.id : null, member_id: member ? member.id : null,
    male_count: entry === 'personal' ? null : male, female_count: entry === 'personal' ? null : female,
    started_at: iso(startAt), ended_at: iso(endAt),
    distance_m_client: route ? dist + int(-15, 15) : null, distance_m_server: route ? dist : null,
    route: route ? JSON.stringify(route.pts) : null, gps_gap_count: route ? route.gap : 0, location_denied: locationDenied,
    weight_kg_original: w, status, flags, schedule_id: scheduleId || null, photo_guide_mode: 'bag',
    consent_version: entry === 'personal' ? '2026-12' : '2026-12-group', app_version: '0.1.0', platform: 'android',
    submitted_at: iso(new Date(endAt.getTime() + int(1, 20) * 60000)),
  };
  review(a, status, startAt, entry);
  // 가끔 관리자가 고친 기록
  const editIt = status === 'approved' && chance(0.06);
  if (editIt) { a.edited = true; a.weight_kg_final = Math.max(0.05, +(w * (0.8 + rnd() * 0.15)).toFixed(2)); }
  activities.push(a);
  for (const k of cats) {
    counts.push({ activity_id: id, category_ref: k, original_count: c[k],
      final_count: editIt && k === 'cigarette' ? Math.max(0, c[k] - int(3, 10)) : null });
  }
  if (!noPhoto) addPhoto(a, endAt.getTime() - 30000);
  if (entry === 'group' && chance(0.25)) addPhoto(a, endAt.getTime() - 20000);
  return a;
}
function review(a, status, d, entry) {
  const t = (h) => iso(new Date(new Date(a.ended_at).getTime() + h * 3600000));
  if (entry !== 'personal' && status !== 'pending') {
    a.instructor_reviewed_at = t(int(2, 20));
  }
  if (status === 'approved' || status === 'rejected') {
    a.final_reviewed_at = t(int(24, 72));
  }
  if (status === 'rejected') a.reject_reason = pick(rejectReasons);
}

// 1) 그룹 수업: 하위 그룹마다 한 달에 perMonth번
const timeSlots = [[10, 0], [13, 0], [15, 30]];
const usedSlots = new Set();
for (const g of groupDefs) {
  for (const unit of g.units) {
    for (let m = 0; m < 4; m++) {
      const monthStart = new Date(start); monthStart.setMonth(start.getMonth() + m);
      for (let k = 0; k < g.perMonth; k++) {
        let d, slot, key, tries = 0;
        do {
          d = new Date(monthStart.getTime() + int(0, 29) * DAY);
          const w = dow(d);
          const okDay = g.weekend ? (w === 6) : (w >= 1 && w <= 5);
          slot = g.weekend ? [10, 0] : pick(timeSlots);
          key = ymd(d) + slot.join(':') + g.name;
          if (okDay && !usedSlots.has(key)) break;
        } while (++tries < 50);
        if (tries >= 50) continue;
        usedSlots.add(key);
        const sessionStart = at(kstDate(ymd(d)), slot[0], slot[1]);
        const future = kstDate(ymd(d)) > today;
        if (d < start) continue;
        if (ymd(d) === TODAY) continue; // 오늘 수업은 아래 2)에서 따로 만든다
        if (future && kstDate(ymd(d)) - today > 21 * DAY) continue;
        const sch = {
          id: uuid(), date: ymd(d), start_time: `${String(slot[0]).padStart(2, '0')}:${String(slot[1]).padStart(2, '0')}`,
          end_time: `${String(slot[0] + 1).padStart(2, '0')}:${String(slot[1] + 30).padStart(2, '0')}`.replace(':60', ':30'),
          group_id: g.id, subgroup_id: unit.subgroup ? unit.subgroup.id : null,
          place: places[pick(g.place)].name, memo: null,
        };
        if (slot[1] === 30) sch.end_time = `${String(slot[0] + 2).padStart(2, '0')}:00`;
        schedules.push(sch);
        if (future) continue;
        // 오늘 오후 수업은 아직 안 함
        if (ymd(d) === TODAY && slot[0] >= 13) continue;
        const size = int(g.size[0], g.size[1]);
        const teams = Math.max(1, Math.round(size / int(4, 6)));
        let left = size;
        const placeKey = Object.keys(places).find((k) => places[k].name === sch.place);
        for (let t = 0; t < teams; t++) {
          const n = t === teams - 1 ? left : Math.min(left - (teams - t - 1), int(3, 6));
          left -= n;
          if (n <= 0) continue;
          const male = int(0, n); const female = n - male;
          plogging({ entry: 'group', group: g, subgroup: unit.subgroup, male, female,
            startAt: new Date(sessionStart.getTime() + int(10, 20) * 60000), minutes: int(40, 65),
            placeKey, scale: 1, scheduleId: sch.id });
        }
      }
    }
  }
}

// 2) 오늘 수업 (시연 첫 화면용): 야탑초 4학년 2반 오전 수업, 모두 승인 대기
{
  const g = G['야탑초등학교'], sg = g.units[1].subgroup;
  const sch = { id: uuid(), date: TODAY, start_time: '10:00', end_time: '11:30', group_id: g.id, subgroup_id: sg.id,
    place: places.sanghui.name, memo: '시연용: 오늘 수업' };
  schedules.push(sch);
  schedules.push({ id: uuid(), date: TODAY, start_time: '13:00', end_time: '14:30', group_id: g.id,
    subgroup_id: g.units[2].subgroup.id, place: places.tancheon.name, memo: null });
  const teamSizes = [[3, 2], [2, 3], [3, 3], [2, 2], [3, 2]];
  teamSizes.forEach(([male, female], i) => {
    const a = plogging({ entry: 'group', group: g, subgroup: sg, male, female,
      startAt: at(today, 10, 12 + i), minutes: int(45, 60), placeKey: 'sanghui', scale: 1, scheduleId: sch.id });
    a.status = 'pending'; a.instructor_reviewed_at = null; a.final_reviewed_at = null; a.reject_reason = null;
    a.weight_kg_final = null; a.edited = false;
    if (i === 3) { a.flags = ['too_many']; } // 이상 표시 시연
  });
}

const dayBetween = (a, b) => kstDate(ymd(new Date(a.getTime() + rnd() * (b.getTime() - a.getTime()))));

// 3) 개인 플로깅: 주로 주말, 활동량에 따라
for (const m of members) {
  const n = Math.round(int(1, 5) * m.activity);
  for (let k = 0; k < n; k++) {
    let d = dayBetween(m.joined, today);
    if (chance(0.7)) { while (dow(d) !== 0 && dow(d) !== 6) d = new Date(d.getTime() + DAY); }
    if (kstDate(ymd(d)) > today || d < m.joined) continue;
    const startAt = at(kstDate(ymd(d)), int(7, 17), int(0, 59));
    const g = groupAt(m, startAt);
    plogging({ entry: 'personal', group: g, member: m, startAt, minutes: int(25, 80),
      placeKey: pick(Object.keys(places)), scale: 0.6 });
  }
}

// 4) 제로 레시피
const itemRef = (code) => `(select id from zero_recipe_items where code = '${code}')`;
const notes = { tumbler: ['카페에서 텀블러로!', '학교에 텀블러 챙겨 감', '물병 대신 텀블러', null, null],
  transit: ['버스 타고 등교!', '지하철로 학원 가기', '엄마 차 말고 버스', null, null] };
for (const m of members) {
  const n = Math.round(int(2, 14) * m.activity);
  for (let k = 0; k < n; k++) {
    const d = dayBetween(m.joined, today);
    const item = m.age < 12 ? (chance(0.7) ? 'tumbler' : 'transit') : pick(['tumbler', 'transit']);
    const t = at(kstDate(ymd(d)), item === 'transit' ? int(7, 9) : int(10, 18), int(0, 59));
    const status = personalStatus(t);
    const a = {
      id: uuid(), client_activity_id: uuid(), activity_type: 'zero_recipe', entry_type: 'personal',
      group_id: groupAt(m, t) ? groupAt(m, t).id : null, member_id: m.id,
      started_at: iso(t), ended_at: iso(t), item_code: item, note: pick(notes[item]), status, flags: [],
      consent_version: '2026-12', app_version: '0.1.0', platform: 'android',
      submitted_at: iso(new Date(t.getTime() + int(1, 5) * 60000)), gps_gap_count: 0, location_denied: false,
    };
    review(a, status, t, 'personal');
    activities.push(a);
    addPhoto(a, t.getTime() - 20000);
  }
}

// 5) 이달의 미션
const missions = [];
for (let m = 0; m < 5; m++) {
  const d = new Date(start); d.setDate(1); d.setMonth(start.getMonth() + m);
  const ym = ymd(d).slice(0, 7);
  const month = Number(ym.slice(5));
  const item = m % 2 === 0 ? 'tumbler' : 'transit';
  missions.push({ month: ym + '-01', item, title: item === 'tumbler' ? `${month}월은 텀블러 챙기기!` : `${month}월은 대중교통 타기!`, bonus_points: 5 });
}

// 회원 마지막 접속
for (const m of members) {
  const mine = activities.filter((a) => a.member_id === m.id).map((a) => a.submitted_at).sort();
  m.last_seen_at = mine.length ? mine[mine.length - 1] : m.created_at;
}

// ───────── 출력 ─────────
out.push(`-- 시연용 예시 데이터 (생성: supabase/seed/generate_demo.mjs ${TODAY})`);
out.push(`-- 기간: ${ymd(start)} ~ ${TODAY}, 예정 일정은 이후 3주`);
out.push(`-- 기록 ${activities.length}건 (플로깅 ${activities.filter((a) => a.activity_type === 'plogging').length}, 제로 레시피 ${activities.filter((a) => a.activity_type === 'zero_recipe').length}), 사진 ${photos.length}장, 일정 ${schedules.length}개, 회원 ${members.length}명`);
out.push('begin;');
insert('groups', ['id', 'name', 'aliases', 'group_type', 'memo'], groups);
insert('subgroups', ['id', 'group_id', 'name', 'sort_order'], subgroups);
insert('members', ['id', 'nickname', 'gender', 'birth_year', 'consent_version', 'guardian_consent_at', 'created_at', 'last_seen_at'], members);
insert('member_groups', ['member_id', 'group_id', 'joined_at', 'left_at'], memberGroups);
insert('schedules', ['id', 'date', 'start_time', 'end_time', 'group_id', 'subgroup_id', 'place', 'memo'], schedules);
out.push(...missions.map((m) =>
  `insert into monthly_missions (month, item_id, title, bonus_points) values (${q(m.month)}, ${itemRef(m.item)}, ${q(m.title)}, ${m.bonus_points});`));

const actCols = ['id', 'client_activity_id', 'activity_type', 'entry_type', 'group_id', 'subgroup_id', 'member_id',
  'male_count', 'female_count', 'started_at', 'ended_at', 'distance_m_client', 'distance_m_server', 'route', 'gps_gap_count',
  'location_denied', 'weight_kg_original', 'weight_kg_final', 'note', 'status', 'instructor_reviewed_at', 'final_reviewed_at',
  'reject_reason', 'edited', 'flags', 'schedule_id', 'photo_guide_mode', 'consent_version', 'app_version', 'platform', 'submitted_at'];
const plog = activities.filter((a) => a.activity_type === 'plogging').map((a) => ({ edited: false, ...a }));
insert('activities', actCols, plog);
for (let i = 0; i < activities.length; i += 200) {
  const chunk = activities.slice(i, i + 200).filter((a) => a.activity_type === 'zero_recipe');
  if (!chunk.length) continue;
  const cols = actCols.filter((c) => c !== 'zero_recipe_item_id');
  out.push(`insert into activities (${cols.join(', ')}, zero_recipe_item_id) values\n` +
    chunk.map((a) => '  (' + cols.map((c) => q(c === 'edited' ? false : a[c])).join(', ') + ', ' + itemRef(a.item_code) + ')').join(',\n') + ';');
}
for (let i = 0; i < counts.length; i += 500) {
  out.push('insert into activity_counts (activity_id, category_id, original_count, final_count) values\n' +
    counts.slice(i, i + 500).map((c) => `  (${q(c.activity_id)}, ${catRef(c.category_ref)}, ${c.original_count}, ${q(c.final_count)})`).join(',\n') + ';');
}
insert('activity_photos', ['id', 'activity_id', 'storage_path', 'taken_at', 'width', 'height', 'bytes'], photos);
out.push('commit;');
process.stdout.write(out.join('\n\n') + '\n');
