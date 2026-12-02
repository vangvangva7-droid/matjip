/* 우리 맛집 순위 — 화면과 계산.
   기본 자료(data.js) + 카카오맵 실시간 검색 결과 + 이 기기에 저장한 내 평가를 합쳐 총점 순위를 만듭니다. */
(function () {
  'use strict';

  /* ---------- 작은 도구 ---------- */
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, attrs, kids) {
    var n = document.createElement(tag), k;
    if (attrs) for (k in attrs) {
      var v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'text') n.textContent = v;
      else if (k === 'class') n.className = v;
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v);
      else if (k === 'value') n.value = v;
      else if (k === 'checked') n.checked = !!v;
      else n.setAttribute(k, v === true ? '' : v);
    }
    (kids || []).forEach(function (c) { if (c != null) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function lsGet(k) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : null; } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 저장 못 해도 화면은 그대로 씀 */ } }
  function norm(s) { return String(s || '').toLowerCase().replace(/[\s·.,()\-&'"]/g, ''); }
  function won(n) { return Number(n).toLocaleString('ko-KR') + '원'; }
  function distM(a, b, c, d) {
    var R = 6371000, r = Math.PI / 180, x = (c - a) * r, y = (d - b) * r;
    var h = Math.sin(x / 2) * Math.sin(x / 2) + Math.cos(a * r) * Math.cos(c * r) * Math.sin(y / 2) * Math.sin(y / 2);
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function distText(m) { return m < 1000 ? Math.round(m / 10) * 10 + 'm' : (m / 1000).toFixed(1) + 'km'; }
  function sidoOf(s) {
    s = String(s || '').trim();
    if (/^충청북|^충북/.test(s)) return '충북'; if (/^충청남|^충남/.test(s)) return '충남';
    if (/^전라북|^전북/.test(s)) return '전북'; if (/^전라남|^전남/.test(s)) return '전남';
    if (/^경상북|^경북/.test(s)) return '경북'; if (/^경상남|^경남/.test(s)) return '경남';
    return s.slice(0, 2);
  }
  function httpsOnly(u) { return /^https:\/\//.test(String(u || '')) ? u : null; }

  /* ---------- 기준(가중치) ---------- */
  var MJ = window.MJ, PF = MJ.PF;
  var W0 = { value: 10, park: 0, kk: 5, rev: 10, revM: 50, nrk: 8, nrec: 3, nb: 0, mine: 0, star3: 50, star2: 40, star1: 30, bib: 25, a50: 40, a100: 30, rb3: 30, rb2: 25, rb1: 20, bk: 20 };
  var CRIT = [
    { head: '가성비' },
    { k: 'value', name: '가성비 좋음', desc: '가성비가 좋다고 확인되거나 내가 표시한 곳' },
    { head: '편의' },
    { k: 'park', name: '주차 가능', desc: '기본 0점: 표시만 하고 순위에는 넣지 않음. 차로 다니면 올려 보세요' },
    { head: '리뷰 평점 (구글·네이버·카카오·트립어드바이저·캐치테이블)' },
    { k: 'rev', name: '보정 평점 1점마다', desc: '보정 평점에서 3.0을 뺀 값에 곱합니다. 기본 10이면 4.5점은 15점, 5.0점은 20점' },
    { k: 'revM', name: '신뢰 기준 리뷰 수', desc: '리뷰가 이보다 적으면 평점을 기준 평점 4.0 쪽으로 당깁니다. 리뷰 1천 건과 1만 건은 둘 다 충분해 평점으로만 비교됩니다' },
    { head: '지도 검색 순서 (어느 지역이든 자동)' },
    { k: 'kk', name: '카카오맵 검색 1번째', desc: '카카오맵이 그 지역·요리 검색에서 먼저 보여 주는 15곳. 1번째가 이 점수이고 뒤로 갈수록 줄어듦. 카카오가 정한 순서라 맛의 평가는 아님' },
    { head: '네이버 조사 (조사해 둔 동네의 식당만 해당)' },
    { k: 'nrk', name: '네이버 리뷰 많은 순 1위', desc: '동네·요리별 지역 검색에서 리뷰가 많은 상위 5곳. 1위가 이 점수이고 한 순위 내려갈 때마다 5분의 1씩 줄어듦' },
    { k: 'nrec', name: '최근 블로그 후기 꾸준함', desc: '최근 90일의 월평균 후기 수가 10배 늘 때마다 더하는 점수(월 9건이면 1배). 짧은 기간에 후기가 몰린 곳은 제외' },
    { k: 'nb', name: '네이버 블로그 후기 수', desc: '후기가 10배 늘 때마다 더하는 점수(10건이면 1배, 100건 2배, 1,000건 3배). 기본 0점: 광고성 글이 섞여 있어 참고로만 보여 줌' },
    { k: 'mine', name: '내가 준 별 5개 1건마다', desc: '기본 0점: 내 별점은 기록만 하고 순위에는 넣지 않음' },
    { head: '공신력 있는 맛 평가 (여러 개면 모두 더함)' },
    { k: 'star3', name: '미쉐린 3스타', desc: '' },
    { k: 'star2', name: '미쉐린 2스타', desc: '' },
    { k: 'star1', name: '미쉐린 1스타', desc: '' },
    { k: 'bib', name: '미쉐린 빕 구르망', desc: '' },
    { k: 'a50', name: '아시아 50 베스트 1~50위', desc: '' },
    { k: 'a100', name: '아시아 50 베스트 51~100위', desc: '' },
    { k: 'rb3', name: '블루리본 3개', desc: '' },
    { k: 'rb2', name: '블루리본 2개', desc: '' },
    { k: 'rb1', name: '블루리본 1개', desc: '' },
    { k: 'bk', name: '백년가게', desc: '30년 넘은 가게 가운데 정부가 지정' }
  ];
  /* 빠른 선택: 기본값에서 몇 항목만 바꾼 묶음. 고른 뒤에도 숫자를 하나씩 자유롭게 바꿀 수 있음 */
  var AUTH = ['star3', 'star2', 'star1', 'bib', 'a50', 'a100', 'rb3', 'rb2', 'rb1', 'bk'];
  var PRESETS = [
    { id: 'base', name: '기본(균형)', set: {} },
    { id: 'value', name: '가성비 중시', set: { value: 40 } },
    { id: 'auth', name: '공신력 중시', mul: 2, keys: AUTH },
    { id: 'rating', name: '평점 중시', set: { rev: 30 } },
    { id: 'trend', name: '요즘 인기 중시', set: { nrk: 20, nrec: 10 } }
  ];
  function presetName() { var p = PRESETS.filter(function (x) { return x.id === store.preset; })[0]; return p ? p.name : '직접 조정'; }
  function applyPreset(p) {
    var w = Object.assign({}, W0), k;
    for (k in p.set || {}) w[k] = p.set[k];
    (p.keys || []).forEach(function (key) { w[key] = W0[key] * p.mul; });
    store.w = w; store.preset = p.id; save();
  }
  var store = lsGet('matjip.v1') || {};
  store.w = Object.assign({}, W0, store.w || {});
  store.custom = store.custom || [];
  store.my = store.my || {};
  if (!store.preset) store.preset = Object.keys(W0).every(function (k) { return store.w[k] === W0[k]; }) ? 'base' : 'custom';
  function save() { lsSet('matjip.v1', store); }

  function score(it) {
    var w = store.w, parts = [], total = 0;
    function add(label, pts) { if (!pts) return; pts = Math.round(pts * 100) / 100; parts.push({ label: label, pts: pts }); total += pts; }
    if (it.value) add('가성비 좋음', w.value);
    if (it.park === 'y') add('주차 가능', w.park);
    var e = MJ.revAdjust(it.pf, w.revM);
    if (e) add('리뷰 보정 평점 ' + e.adj.toFixed(2) + '점 (' + e.txt + ')', MJ.revPoints(e.adj, w.rev));
    if (it.kpos >= 1 && it.kpos <= 15) add('카카오맵 검색 ' + it.kpos + '번째', w.kk * (16 - it.kpos) / 15);
    var nv = it.nv;
    if (nv && nv.rk >= 1 && nv.rk <= 5) add('네이버 「' + nv.rq + '」 리뷰 많은 순 ' + nv.rk + '위', w.nrk * (6 - nv.rk) / 5);
    if (nv && nv.pm > 0 && !nv.burst) add('최근 블로그 후기 월 약 ' + nv.pm + '건', w.nrec * Math.log(1 + nv.pm) / Math.LN10);
    if (it.nb > 0 && w.nb) add('네이버 블로그 후기 약 ' + it.nb + '건', Math.log(it.nb) / Math.LN10 * w.nb);
    var n5 = (it.reviews || []).filter(function (r) { return r.s === 5; }).length;
    if (n5) add('내가 준 별 5개 ' + n5 + '건', n5 * w.mine);
    if (it.ms) add('미쉐린 ' + it.ms + '스타', w['star' + Math.min(3, it.ms)]);
    if (it.bib) add('미쉐린 빕 구르망', w.bib);
    if (it.a50) add('아시아 50 베스트 ' + it.a50 + '위', it.a50 <= 50 ? w.a50 : w.a100);
    if (it.rb) add('블루리본 ' + it.rb + '개', w['rb' + Math.min(3, it.rb)]);
    if (it.bk) add('백년가게', w.bk);
    store.custom.forEach(function (c) { if (it.cf && it.cf[c.id]) add(c.name, Number(c.pts) || 0); });
    return { total: Math.round(total * 100) / 100, parts: parts };
  }

  /* ---------- 영업 중 계산 (한국 시각 기준) ---------- */
  var DAYS = ['일', '월', '화', '수', '목', '금', '토'];
  function kstNow() {
    var p = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Seoul', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
    var o = {}; p.forEach(function (x) { o[x.type] = x.value; });
    return { d: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(o.weekday), m: (parseInt(o.hour, 10) % 24) * 60 + parseInt(o.minute, 10) };
  }
  function span(str) {
    var m = /^(\d{1,2}):(\d{2})\s*[-~]\s*(\d{1,2}):(\d{2})$/.exec(String(str || '').trim());
    if (!m) return null;
    var a = +m[1] * 60 + +m[2], b = +m[3] * 60 + +m[4];
    if (b <= a) b += 1440;
    return [a, b];
  }
  function hm(min) { min = ((min % 1440) + 1440) % 1440; return ('0' + Math.floor(min / 60)).slice(-2) + ':' + ('0' + min % 60).slice(-2); }
  function openStatus(h, t) {
    if (!h || (!h.def && !h.days)) return h && h.off && h.off.indexOf(t.d) >= 0 ? { code: 'off', text: '오늘 휴무' } : { code: 'unknown', text: '영업시간 미등록' };
    function dayStr(d) { if (h.off && h.off.indexOf(d) >= 0) return null; if (h.days && h.days[d] !== undefined) return h.days[d]; return h.def || null; }
    var ys = dayStr((t.d + 6) % 7), s = ys && span(ys);
    if (s && s[1] > 1440 && t.m < s[1] - 1440) return { code: 'open', text: '영업 중 · ' + hm(s[1]) + '까지' };
    var ds = dayStr(t.d); s = ds && span(ds);
    if (!s) return { code: 'off', text: '오늘 휴무' };
    if (t.m < s[0]) return { code: 'before', text: '영업 전 · ' + hm(s[0]) + ' 열림' };
    if (t.m >= s[1]) return { code: 'closed', text: '영업 종료' };
    var b = span(h.brDays && h.brDays[t.d] !== undefined ? h.brDays[t.d] : h.br);
    if (b && t.m >= b[0] && t.m < b[1]) return { code: 'break', text: '브레이크타임 · ' + hm(b[1]) + '까지' };
    return { code: 'open', text: '영업 중 · ' + hm(s[1]) + '까지' };
  }
  function hoursText(h) {
    if (!h) return '등록된 영업시간이 없습니다';
    var out = [];
    if (h.def) out.push('매일 ' + h.def.replace('-', '~'));
    if (h.days) Object.keys(h.days).forEach(function (d) { out.push(DAYS[d] + ' ' + (h.days[d] ? h.days[d].replace('-', '~') : '휴무')); });
    if (h.br) out.push('브레이크타임 ' + h.br.replace('-', '~'));
    if (h.brDays) Object.keys(h.brDays).forEach(function (d) { if (h.brDays[d]) out.push(DAYS[d] + ' 브레이크 ' + h.brDays[d].replace('-', '~')); });
    if (h.off && h.off.length) out.push(h.off.map(function (d) { return DAYS[d]; }).join('·') + '요일 휴무');
    if (h.note) out.push(h.note);
    return out.length ? out.join(' · ') : '등록된 영업시간이 없습니다';
  }

  /* ---------- 카카오맵 검색 (결과는 저장하지 않고 열 때마다 새로 받음) ---------- */
  var KAKAO_KEY = '2cc88daba4a267eff56ea8df96bf51eb', kakaoReady = null, kCache = {}, kPool = {};   /* kPool: 이번에 받아 본 식당(이름으로 찾기에서 비슷한 이름을 고를 때 씀, 저장하지 않음) */
  function loadKakao() {
    if (kakaoReady) return kakaoReady;
    kakaoReady = new Promise(function (res, rej) {
      var sc = document.createElement('script'), tm = setTimeout(function () { rej(new Error('kakao timeout')); }, 10000);
      sc.src = 'https://dapi.kakao.com/v2/maps/sdk.js?appkey=' + KAKAO_KEY + '&libraries=services&autoload=false'; sc.async = true;
      sc.onload = function () { try { window.kakao.maps.load(function () { clearTimeout(tm); res(window.kakao); }); } catch (e) { clearTimeout(tm); rej(e); } };
      sc.onerror = function () { clearTimeout(tm); rej(new Error('kakao sdk')); };
      document.head.appendChild(sc);
    });
    kakaoReady.catch(function () { kakaoReady = null; });
    return kakaoReady;
  }
  function kRun(kind, q, opts, maxPages) {
    var ck = [kind, q, opts.g || '', opts.loc ? opts.loc.lat.toFixed(4) + ',' + opts.loc.lon.toFixed(4) + ',' + opts.radius : '', opts.acc ? 'acc' : ''].join('|');
    if (kCache[ck]) return kCache[ck];
    var p = loadKakao().then(function (kakao) {
      return new Promise(function (res, rej) {
        var ps = new kakao.maps.services.Places(), out = [], S = kakao.maps.services.Status;
        var tm = setTimeout(function () { rej(new Error('kakao search timeout')); }, 12000), o = {};
        if (opts.g) o.category_group_code = opts.g;
        if (opts.loc) { o.location = new kakao.maps.LatLng(opts.loc.lat, opts.loc.lon); o.radius = opts.radius; if (!opts.acc) o.sort = kakao.maps.services.SortBy.DISTANCE; }
        function cb(data, status, pg) {
          if (status === S.OK) { out = out.concat(data || []); if (pg && pg.hasNextPage && pg.current < maxPages) { pg.nextPage(); return; } clearTimeout(tm); res(out); }
          else if (status === S.ZERO_RESULT) { clearTimeout(tm); res(out); }
          else { clearTimeout(tm); rej(new Error('kakao ' + status)); }
        }
        if (kind === 'cat') ps.categorySearch(q, cb, o); else ps.keywordSearch(q, cb, o);
      });
    });
    kCache[ck] = p;
    p.then(function (list) { list.forEach(function (x) { if (x && x.id) kPool[x.id] = x; }); }, function () { delete kCache[ck]; });
    return p;
  }
  /* 구역 전수 검색: 카카오는 한 번에 45곳까지만 주므로, 45곳이 꽉 차면 구역을 넷으로 쪼개 다시 찾는다.
     역을 골랐을 때(반경 600m)와 내 주변 1km 이내에서 쓴다. 그때그때 불러오며 저장하지 않는다. */
  var aCache = {}, AREA_R = 600;
  function kArea(code, c, radius) {
    var ck = [code, c.lat.toFixed(4), c.lon.toFixed(4), radius].join('|');
    if (aCache[ck]) return aCache[ck];
    var p = loadKakao().then(function (kakao) {
      var S = kakao.maps.services, ps = new S.Places(), all = {}, calls = 0;
      function rect(sw, ne) {
        return new Promise(function (res) {
          var out = [], tm = setTimeout(function () { res(out); }, 8000);
          ps.categorySearch(code, function (d, st, pg) {
            calls++;
            if (st === S.Status.OK) { out = out.concat(d || []); if (pg && pg.hasNextPage && pg.current < 3) { pg.nextPage(); return; } }
            clearTimeout(tm); res(out);
          }, { bounds: new kakao.maps.LatLngBounds(new kakao.maps.LatLng(sw[0], sw[1]), new kakao.maps.LatLng(ne[0], ne[1])) });
        });
      }
      function area(sw, ne, depth) {
        return rect(sw, ne).then(function (r) {
          r.forEach(function (x) { if (x && x.id) all[x.id] = x; });
          if (r.length < 45 || depth >= 6 || calls > 160) return null;
          var ml = (sw[0] + ne[0]) / 2, mg = (sw[1] + ne[1]) / 2;
          return Promise.all([area(sw, [ml, mg], depth + 1), area([sw[0], mg], [ml, ne[1]], depth + 1), area([ml, sw[1]], [ne[0], mg], depth + 1), area([ml, mg], ne, depth + 1)]);
        });
      }
      var dLat = radius / 111320, dLon = radius / (111320 * Math.cos(c.lat * Math.PI / 180));
      return area([c.lat - dLat, c.lon - dLon], [c.lat + dLat, c.lon + dLon], 0).then(function () {
        return Object.keys(all).map(function (id) { return all[id]; }).filter(function (x) { return distM(c.lat, c.lon, parseFloat(x.y), parseFloat(x.x)) <= radius; });
      });
    });
    aCache[ck] = p;
    p.then(function (list) { list.forEach(function (x) { kPool[x.id] = x; }); }, function () { delete aCache[ck]; });
    return p;
  }
  function kRegion(lat, lon) {
    return loadKakao().then(function (kakao) {
      return new Promise(function (res) {
        new kakao.maps.services.Geocoder().coord2RegionCode(lon, lat, function (r, status) {
          if (status !== kakao.maps.services.Status.OK || !r || !r.length) { res(null); return; }
          var x = r.filter(function (a) { return a.region_type === 'B'; })[0] || r[0];
          res({ sd: sidoOf(x.region_1depth_name), sg: String(x.region_2depth_name || '').split(' ')[0], dong: x.region_3depth_name || '' });
        });
      });
    });
  }

  /* ---------- 상태 ---------- */
  var PLACES = window.PLACES || [], REGIONS = window.REGIONS || {}, PRICES = window.PRICES || {}, CFIX = window.CUISINE_FIX || {};
  var CUISINES = ['전체', '한식', '중식', '일식', '양식', '아시안', '분식', '카페·디저트', '기타'];
  var QUERIES = {
    '전체': [{ kw: '맛집', g: 'FD6' }], '한식': [{ kw: '한식', g: 'FD6' }], '중식': [{ kw: '중식', g: 'FD6' }, { kw: '중국집', g: 'FD6' }],
    '일식': [{ kw: '일식', g: 'FD6' }, { kw: '초밥', g: 'FD6' }], '양식': [{ kw: '양식', g: 'FD6' }, { kw: '파스타', g: 'FD6' }],
    '아시안': [{ kw: '아시아음식', g: 'FD6' }, { kw: '쌀국수', g: 'FD6' }], '분식': [{ kw: '분식', g: 'FD6' }],
    '카페·디저트': [{ kw: '카페', g: 'CE7' }, { kw: '베이커리', g: 'FD6' }], '기타': [{ kw: '맛집', g: 'FD6' }]
  };
  var WIDE = ['한식', '중식', '일식', '양식', '아시안', '분식'];
  function cuisineOf(cat) {
    var seg = String(cat || '').split('>').map(function (s) { return s.trim(); }), s = seg[1] || seg[0] || '';
    if (/카페|간식|디저트|제과|베이커리/.test(s) || seg[0] === '카페') return '카페·디저트';
    if (s === '한식') return '한식'; if (s === '중식') return '중식'; if (s === '일식') return '일식'; if (s === '양식') return '양식';
    if (s === '아시아음식') return '아시안'; if (s === '분식') return '분식';
    return '기타';
  }
  var ui = lsGet('matjip.ui') || {};
  var state = {
    mode: ui.mode === 'near' ? 'near' : 'region',
    sd: REGIONS[ui.sd] ? ui.sd : '경기', sg: ui.sg != null ? ui.sg : '안양시', dg: ui.dg != null ? ui.dg : '평촌',
    cuisine: CUISINES.indexOf(ui.cuisine) >= 0 ? ui.cuisine : '전체',
    cap: ui.cap || 0, unkOpen: false, openOnly: false, parkOnly: false, radius: ui.radius || 1000, sort: ui.sort === 'dist' ? 'dist' : 'score',
    me: null, org: null, myReg: null, locMsg: '', locWarn: false, live: [], liveBusy: false, liveMsg: '', found: [], foundQ: '', foundMsg: '', foundBusy: false, listKey: '', listMax: 120, sug: null, sugBusy: false, tab: 'list', sel: null
  };
  if (state.sg && (REGIONS[state.sd] || []).indexOf(state.sg) < 0) state.sg = '';
  function saveUi() { lsSet('matjip.ui', { mode: state.mode, sd: state.sd, sg: state.sg, dg: state.dg, cuisine: state.cuisine, cap: state.cap === -1 ? capNow() : state.cap, radius: state.radius, sort: state.sort }); }
  var curLive = {}, curMiss = {}, kPos = {}, items = [], shown = [], unknown = [];   /* unknown: 금액 상한을 걸었을 때 가격을 몰라 따로 모아 둔 곳 */

  /* ---------- 기본 자료와 카카오 결과 맞추기 ---------- */
  function addrOf(p) { return (p.road_address_name || '') + ' ' + (p.address_name || ''); }
  function regionOk(cur, p) {
    var a = addrOf(p);
    if (sidoOf(p.address_name || p.road_address_name) !== cur.sd) return false;
    if (!cur.sg || cur.sg === '세종시') return true;
    if (a.indexOf(cur.sg) >= 0) return true;
    return (cur.sga || []).some(function (g) { return a.indexOf(g) >= 0; });
  }
  function findMatch(cur, list) {
    var nk = norm(cur.key || cur.n), ad = norm(cur.addr), c = list.filter(function (p) {
      var pn = norm(p.place_name);
      return pn.length >= 2 && (pn.indexOf(nk) >= 0 || nk.indexOf(pn) >= 0) && regionOk(cur, p);
    });
    if (!c.length) return null;
    if (ad) { var hit = c.filter(function (p) { return norm(addrOf(p)).indexOf(ad) >= 0; })[0]; if (hit) return hit; }
    if (cur.dg) { var d = c.filter(function (p) { return (addrOf(p) + p.place_name).indexOf(cur.dg.replace(/역$|학원가$/, '')) >= 0; })[0]; if (d) return d; }
    return ad && c.length > 1 ? null : c[0];
  }
  /* ── 식당 이름으로 찾기 ──
     카카오 검색은 글자가 정확히 맞아야 나온다(「가네키 이꼬」로는 「가네끼이코」가 안 나옴). 그래서 정확한 검색에 없으면
     이 지역에서 받아 본 식당 이름 가운데 된소리·거센소리·띄어쓰기만 다른 것을 골라 준다. */
  function fuzzyKey(s) {
    var CH = [0, 0, 2, 3, 3, 5, 6, 7, 7, 9, 9, 11, 12, 12, 12, 0, 3, 7, 18], JU = { 1: 5, 3: 7, 10: 15, 11: 15 }, out = '';
    String(s || '').toLowerCase().split('').forEach(function (ch) {
      var c = ch.charCodeAt(0);
      if (c >= 0xAC00 && c <= 0xD7A3) {
        var n = c - 0xAC00, cho = Math.floor(n / 588), jung = Math.floor((n % 588) / 28), jong = n % 28;
        out += String.fromCharCode(0xAC00 + (CH[cho] * 21 + (JU[jung] != null ? JU[jung] : jung)) * 28 + jong);
      } else if (/[a-z0-9]/.test(ch)) out += ch;
    });
    return out;
  }
  function lev1(a, b) {   /* 한 글자 차이(바뀜·빠짐·더해짐) 이내인지 */
    if (Math.abs(a.length - b.length) > 1) return false;
    var i = 0, j = 0, d = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { i++; j++; continue; }
      if (++d > 1) return false;
      if (a.length > b.length) i++; else if (a.length < b.length) j++; else { i++; j++; }
    }
    return d + (a.length - i) + (b.length - j) <= 1;
  }
  function nameLike(q, name) {
    var a = fuzzyKey(q), b = fuzzyKey(name);
    if (a.length < 2 || !b) return false;
    return b.indexOf(a) >= 0 || (b.length >= 3 && a.indexOf(b) >= 0) || (Math.min(a.length, b.length) >= 4 && lev1(a, b));
  }
  var findSeq = 0;
  function isFood(p) { return p && p.id && (p.category_group_code === 'FD6' || p.category_group_code === 'CE7' || /^(음식점|카페)/.test(String(p.category_name || ''))); }
  function findByName() {
    var q = $('inName').value.trim(), seq = ++findSeq;
    state.found = []; state.foundQ = q; state.foundMsg = ''; state.foundBusy = false;
    if (q.length < 2) { state.foundQ = ''; if (q) { state.foundQ = q; state.foundMsg = '두 글자 이상 넣어 주세요.'; } render(); return; }
    var useReg = state.mode === 'region' && !!state.sg, sd = state.sd, sg = state.sg, place = useReg ? [sd, sg === '세종시' ? '' : sg].filter(Boolean).join(' ') : '';
    function inReg(p) { return !useReg || (sidoOf(p.address_name || p.road_address_name) === sd && (sg === '세종시' || addrOf(p).indexOf(sg) >= 0)); }
    function safe(p) { return p.then(function (v) { return v; }, function () { return null; }); }
    function done(list, msg) { if (seq !== findSeq) return; state.found = list.slice(0, 8); state.foundBusy = false; state.foundMsg = msg || ''; render(); }
    function similar() { return Object.keys(kPool).map(function (id) { return kPool[id]; }).filter(function (p) { return isFood(p) && inReg(p) && nameLike(q, p.place_name); }); }
    state.foundBusy = true; render();
    var jobs = [safe(kRun('kw', q, state.mode === 'near' && state.org ? { loc: state.org, radius: 20000, acc: true } : {}, 1))];
    if (useReg) jobs.unshift(safe(kRun('kw', place + ' ' + q, {}, 1)));
    Promise.all(jobs).then(function (rs) {
      if (seq !== findSeq) return;
      if (rs.every(function (r) { return r === null; })) { done([], '카카오맵에 연결하지 못했습니다. 인터넷 연결을 확인한 뒤 다시 찾아 보세요.'); return; }
      var seen = {}, hit = [];
      rs.forEach(function (r, i) { (r || []).filter(isFood).forEach(function (p) { if (seen[p.id]) return; if (useReg && i === 0 && !inReg(p)) return; seen[p.id] = 1; hit.push(p); }); });
      similar().forEach(function (p) { if (!seen[p.id]) { seen[p.id] = 1; hit.push(p); } });
      if (hit.length || !useReg) { done(hit, hit.length ? '' : '카카오맵에서 「' + q + '」을(를) 찾지 못했습니다. 카카오맵에 등록된 이름대로 넣어 보세요.'); return; }
      /* 이 지역 식당을 더 받아 와서 비슷한 이름을 한 번 더 찾는다 */
      var more = [];
      Object.keys(QUERIES).forEach(function (c) { if (c !== '카페·디저트' && c !== '기타') QUERIES[c].forEach(function (x) { more.push(kRun('kw', place + ' ' + x.kw, { g: x.g }, 3)); }); });
      ((state.sug && state.sug.st || []).concat(state.sug && state.sug.dg || [])).slice(0, 16).forEach(function (n) { more.push(kRun('kw', place + ' ' + n + ' 맛집', { g: 'FD6' }, 3)); });
      Promise.all(more.map(safe)).then(function () {
        var sim = similar();
        done(sim, sim.length ? '' : sg + '에서 「' + q + '」과(와) 비슷한 이름을 찾지 못했습니다. 카카오맵에 등록된 이름대로 넣거나, 시·군·구를 바꿔서 찾아 보세요.');
      });
    });
  }
  function inScope(cur) {
    if (state.mode === 'near') {
      var r = state.myReg; if (!r) return false;
      if (cur.sd !== r.sd) return false;
      if (state.radius >= 5000 || !cur.sg) return true;
      return cur.sg === r.sg || (cur.sga || []).indexOf(r.sg) >= 0;
    }
    if (cur.sd !== state.sd) return false;
    if (state.sg && cur.sg !== state.sg && (cur.sga || []).indexOf(state.sg) < 0) return false;
    if (state.dg && !dgHit(cur)) return false;
    return true;
  }
  function dgHit(cur) {   /* '평촌역'·'관양동'처럼 역·동을 붙여 고른 이름도 조사해 둔 동네 이름('평촌')과 맞춘다 */
    var d = state.dg, k = d.length > 2 && /[역동]$/.test(d) ? d.slice(0, -1) : d;
    return (cur.dg || '').indexOf(k) >= 0 || cur.n.indexOf(d) >= 0 || (cur.addr || '').indexOf(d) >= 0;
  }
  function make(key, cur, lv) {
    var my = store.my[key] || {}, meta = my.meta || {}, it = { key: key, cur: cur, live: lv, my: my };
    it.name = cur ? cur.n : lv ? lv.place_name : meta.n || '이름 없음';
    it.c = my.c || (cur ? cur.c : lv ? (CFIX[lv.id] || cuisineOf(lv.category_name)) : meta.c || '기타');
    it.sd = cur ? cur.sd : lv ? sidoOf(lv.address_name || lv.road_address_name) : meta.sd || '';
    it.sg = cur ? cur.sg : lv ? (it.sd === '세종' ? '세종시' : String(lv.address_name || lv.road_address_name || '').split(' ')[1] || '') : meta.sg || '';
    it.dg = cur ? cur.dg : lv ? String(lv.address_name || '').split(' ').slice(2, 4).filter(function (s) { return /[동읍면가리]$/.test(s); })[0] || '' : meta.dg || '';
    var px = lv && PRICES[lv.id] || null;   /* 가격만 조사해 둔 식당(카카오맵 장소 번호로 맞춤) */
    it.price = my.price != null ? my.price : cur && cur.p != null ? cur.p : px ? px.p : null;
    it.cap = cur && cur.cap || null;
    it.pn = cur && cur.pn || (px ? px.pn + (px.auto ? ' — 카카오맵 등록 메뉴로 어림한 값, ' : ' — 카카오맵 등록 메뉴, ') + px.at + ' 확인' : '');
    it.menu = cur && cur.menu || (px && px.menu) || (lv ? String(lv.category_name || '').split('>').pop().trim() : '');
    it.park = my.park || (cur && cur.park) || ''; it.parkNote = my.park ? '내가 넣음' : (cur && cur.parkNote) || '';
    it.best = my.best || (cur && cur.best) || ''; it.bestNote = my.best ? '내가 넣음' : (cur && cur.bestNote) || '';
    it.value = my.value != null ? my.value : !!(cur && cur.v);
    it.ms = cur && cur.ms || 0; it.bib = !!(cur && cur.bib); it.rb = cur && cur.rb || 0; it.bk = !!(cur && cur.bk);
    it.pf = Object.assign({}, cur && cur.pf, my.pf); it.reviews = my.rv || []; it.cf = my.cf || {};
    it.hi = !!(cur && cur.hi);
    it.a50 = cur && cur.a50 || 0; it.nb = cur && cur.nb || 0; it.nv = cur && cur.nv || null;
    it.tags = (cur ? cur.t || [] : []).concat(my.tags || []);
    it.hours = my.h || (cur && cur.h) || null;
    it.kpos = lv && kPos[lv.id] || 0;
    it.lat = lv ? parseFloat(lv.y) : null; it.lon = lv ? parseFloat(lv.x) : null;
    if (!isFinite(it.lat) || !isFinite(it.lon)) { it.lat = it.lon = null; }
    it.dist = state.org && it.lat != null ? distM(state.org.lat, state.org.lon, it.lat, it.lon) : null;
    it.url = lv ? httpsOnly(String(lv.place_url || '').replace(/^http:/, 'https:')) : null;
    it.phone = lv ? String(lv.phone || '').replace(/[^0-9+\-() ]/g, '').slice(0, 24) : '';
    it.addr = lv ? String(lv.road_address_name || lv.address_name || '').slice(0, 90) : (cur && cur.addr ? [cur.sd, cur.sg, cur.addr].filter(Boolean).join(' ') : '');
    it.miss = !!(cur && !lv && curMiss[cur.id]);
    it.sc = score(it);
    return it;
  }
  function build() {
    var used = {}, out = [];
    PLACES.filter(inScope).forEach(function (cur) {
      var lv = curLive[cur.id] || findMatch(cur, state.live);
      if (lv) { curLive[cur.id] = lv; used[lv.id] = 1; }
      out.push(make(cur.id, cur, lv || null));
    });
    Object.keys(curLive).forEach(function (id) { used[curLive[id].id] = 1; });
    state.live.forEach(function (lv) { if (!used[lv.id]) { used[lv.id] = 1; out.push(make('k' + lv.id, null, lv)); } });
    /* 이름으로 찾은 식당: 지금 조건의 목록에 없는 곳은 따로(extra) 넣어 「이름으로 찾은 식당」에서만 보여 준다 */
    state.found.forEach(function (lv) {
      var ex = out.filter(function (i) { return i.live && i.live.id === lv.id; })[0];
      if (ex) { ex.found = true; return; }
      var cur = PLACES.filter(function (c) { return !!findMatch(c, [lv]); })[0] || null, key = cur ? cur.id : 'k' + lv.id, it = make(key, cur, lv), at = -1;
      out.forEach(function (i, n) { if (i.key === key) at = n; });
      it.found = true;
      if (at >= 0) out[at] = it; else { it.extra = true; out.push(it); }
    });
    items = out;
  }
  function byDist() { return state.sort === 'dist' && !!state.org; }
  function capNow() { return state.cap === -1 ? (parseInt($('inCap').value, 10) || 0) : state.cap; }
  var hiCut = 0;   /* 금액 상한 때문에 빠진 코스 위주 고가 식당 수 */
  function filtered() {
    var cap = capNow(), t = kstNow();
    hiCut = 0;
    return items.filter(function (it) {
      if (it.extra) return false;
      if (state.mode === 'near' && (it.dist == null || it.dist > state.radius)) return false;
      if (state.cuisine !== '전체' && it.c !== state.cuisine) return false;
      it.priceUnknown = false;
      if (cap > 0) {
        if (it.price != null) { if (it.price > cap) return false; }
        else if (!(it.cap && it.cap <= cap)) {
          if (it.hi && cap <= 100000) {                 /* 코스 위주의 고가 식당은 10만 원 이하 상한에서 제외 */
            if (!(state.mode === 'near' && (it.dist == null || it.dist > state.radius))) hiCut++;
            return false;
          }
          it.priceUnknown = true;                       /* 가격을 모르는 곳은 순위에 넣지 않고 따로 모은다 (render) */
        }
      }
      it.st = openStatus(it.hours, t);
      if (state.openOnly && it.st.code !== 'open') return false;
      if (state.parkOnly && it.park !== 'y') return false;
      return true;
    }).sort(function (a, b) {
      if (byDist()) {                       /* 가까운 순: 거리를 아는 곳이 먼저, 그 안에서 가까운 순 */
        if ((a.dist == null) !== (b.dist == null)) return a.dist == null ? 1 : -1;
        if (a.dist != null && a.dist !== b.dist) return a.dist - b.dist;
      }
      if (b.sc.total !== a.sc.total) return b.sc.total - a.sc.total;
      if (!!a.cur !== !!b.cur) return a.cur ? -1 : 1;
      if (a.dist != null && b.dist != null && a.dist !== b.dist) return a.dist - b.dist;
      return a.name.localeCompare(b.name, 'ko');
    });
  }

  /* ---------- 카카오에서 불러오기 ---------- */
  var liveSeq = 0, liveTimer = null;
  function refreshLive() { clearTimeout(liveTimer); liveTimer = setTimeout(doLive, 350); render(); }
  function doLive() {
    var seq = ++liveSeq, jobs = [], ranked = [], qs = QUERIES[state.cuisine] || QUERIES['전체'], code = state.cuisine === '카페·디저트' ? 'CE7' : 'FD6', areaJob = -1;
    state.live = []; kPos = {}; state.liveMsg = '';
    if (state.mode === 'region') {
      if (!state.sg && !state.dg) { state.liveBusy = false; state.liveMsg = '시·군·구를 고르거나 동네 이름을 넣으면 카카오맵에서 그 지역 식당을 함께 불러옵니다.'; render(); return; }
      var place = [state.sd, state.sg === '세종시' ? '' : state.sg, state.dg].filter(Boolean).join(' ');
      qs.forEach(function (q) { ranked.push(jobs.length); jobs.push(kRun('kw', place + ' ' + q.kw, { g: q.g }, 3)); });
      /* 카카오 검색은 한 번에 45곳까지만 준다. 「전체」는 요리 종류별 검색 결과도 합쳐 빠지는 식당을 줄인다 */
      if (state.cuisine === '전체') WIDE.forEach(function (c) { var q = QUERIES[c][0]; ranked.push(jobs.length); jobs.push(kRun('kw', place + ' ' + q.kw, { g: q.g }, 3)); });
      /* 역을 골랐으면 그 역 반경 600m 안의 음식점을 구역을 나눠 빠짐없이 불러온다 */
      if (/역$/.test(state.dg)) {
        var stName = state.dg; areaJob = jobs.length;
        jobs.push(kRun('kw', place, { g: 'SW8' }, 1).then(function (l) {
          var st = l.filter(function (p) { return String(p.place_name || '').split(' ')[0] === stName; })[0];
          return st ? kArea(code, { lat: parseFloat(st.y), lon: parseFloat(st.x) }, AREA_R) : [];
        }));
      }
    } else {
      if (!state.org) { state.liveBusy = false; render(); return; }
      var o = { loc: state.org, radius: state.radius };
      if (state.radius <= 1000) jobs.push(kArea(code, state.org, state.radius));   /* 1km 이내는 빠짐없이 */
      else if (state.cuisine === '전체') jobs.push(kRun('cat', 'FD6', o, 3));
      qs.forEach(function (q) { jobs.push(kRun('kw', q.kw, { g: q.g, loc: state.org, radius: state.radius }, 3)); });
      qs.forEach(function (q) { ranked.push(jobs.length); jobs.push(kRun('kw', q.kw, { g: q.g, loc: state.org, radius: state.radius, acc: true }, 1)); });
    }
    state.liveBusy = true; render();
    Promise.all(jobs.map(function (p) { return p.then(function (v) { return { ok: true, v: v }; }, function () { return { ok: false }; }); })).then(function (rs) {
      if (seq !== liveSeq) return;
      var seen = {}, out = [], okN = 0, pos = {};
      rs.forEach(function (r, ji) {
        if (!r.ok) return; okN++;
        var isRank = ranked.indexOf(ji) >= 0, n = 0;
        r.v.forEach(function (p) {
          if (!p || !p.id) return;
          if (state.mode === 'region') {
            var a = addrOf(p);
            if (sidoOf(p.address_name || p.road_address_name) !== state.sd) return;
            if (state.sg && state.sg !== '세종시' && a.indexOf(state.sg) < 0) return;
          }
          if (isRank && p && p.id) { n++; if (!pos[p.id] || n < pos[p.id]) pos[p.id] = n; }
          if (seen[p.id]) return;
          seen[p.id] = 1; out.push(p);
        });
      });
      state.live = out; kPos = pos; state.liveBusy = false;
      if (areaJob >= 0 && rs[areaJob].ok && rs[areaJob].v.length) state.liveMsg = state.dg + ' 반경 ' + AREA_R + 'm 안의 음식점은 카카오맵에 등록된 곳을 모두 불러왔습니다(' + rs[areaJob].v.length + '곳). 많으면 요리 종류나 「식당 이름으로 찾기」로 좁혀 보세요.';
      if (!okN) state.liveMsg = '카카오맵에 연결하지 못해 기본 자료만 보여 줍니다. 인터넷 연결을 확인한 뒤 조건을 다시 골라 보세요.';
      render();
      resolveCurated(seq);
    });
  }
  /* 기본 자료에 있는 식당의 위치·카카오맵 주소를 하나씩 확인 */
  function resolveCurated(seq) {
    var todo = PLACES.filter(function (c) { return inScope(c) && !curLive[c.id] && !curMiss[c.id]; }).slice(0, 40), i = 0;
    function next() {
      if (seq !== liveSeq || i >= todo.length) { if (i) render(); return; }
      var cur = todo[i++];
      kRun('kw', [cur.sg && cur.sg !== '세종시' ? cur.sg : cur.sd, cur.key || cur.n].join(' '), {}, 1).then(function (list) {
        var m = findMatch(cur, list);
        if (m) curLive[cur.id] = m; else curMiss[cur.id] = true;
      }, function () { /* 연결 실패는 '못 찾음'으로 치지 않음 */ }).then(function () { if (i % 6 === 0) render(); next(); });
    }
    next();
  }

  /* ---------- 내 위치 ---------- */
  function setLoc(text, warn) {
    state.locMsg = text; state.locWarn = !!warn;
    var note = $('nearNote'); note.textContent = text; note.className = 'note' + (warn ? ' warn' : ''); note.hidden = state.mode !== 'near' || !text;
    if (state.tab === 'map') mapNoteText();
  }
  /* 찾는 기준 자리를 정하고 그 주변을 불러옴 */
  function setOrigin(o) {
    state.org = o; fitKey = '';
    setLoc(o.map ? '지도에서 고른 자리 주변을 불러옵니다…' : '위치를 잡았습니다. 주변 식당을 불러옵니다…');
    kRegion(o.lat, o.lon).then(function (r) { state.myReg = r; }, function () { state.myReg = null; }).then(function () {
      var where = state.myReg ? [state.myReg.sd, state.myReg.sg, state.myReg.dong].filter(Boolean).join(' ') : '';
      setLoc((o.map ? '지도에서 고른 자리' : '현재 위치') + (where ? ': ' + where : ''));
      refreshLive();
    });
  }
  function gpsFix() {
    if (state.mode !== 'near') setMode('near');
    if (!navigator.geolocation) { setLoc('이 기기에서는 위치 기능을 쓸 수 없습니다.', true); return; }
    setLoc('위치를 잡는 중입니다…');
    navigator.geolocation.getCurrentPosition(function (pos) {
      state.me = { lat: pos.coords.latitude, lon: pos.coords.longitude };
      setOrigin({ lat: state.me.lat, lon: state.me.lon });
    }, function (e) {
      setLoc(e && e.code === 1 ? '위치 권한이 꺼져 있습니다. 휴대폰과 브라우저 설정에서 이 앱의 위치를 허용해 주세요.' : '위치를 잡지 못했습니다. 잠시 뒤 다시 눌러 주세요.', true);
    }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 });
  }

  /* ---------- 순위 화면 ---------- */
  function naverLinks(it) {
    var where = it.dg && it.dg.indexOf('·') < 0 ? it.dg : (it.sg || it.sd || ''), nq = encodeURIComponent((it.name + ' ' + where).trim());
    return { map: 'https://map.naver.com/p/search/' + nq, blog: 'https://search.naver.com/search.naver?where=blog&query=' + nq };
  }
  function badgeTags(it) {
    var b = [];
    if (it.ms) b.push('미쉐린 ' + it.ms + '스타'); if (it.bib) b.push('빕 구르망'); if (it.a50) b.push('아시아 50 베스트 ' + it.a50 + '위');
    if (it.nv && it.nv.rk) b.push('네이버 리뷰 많은 순 ' + it.nv.rk + '위');
    if (it.rb) b.push('블루리본 ' + it.rb + '개'); if (it.bk) b.push('백년가게');
    return b;
  }
  function priceText(it) {
    if (it.price != null) return '1인 ' + won(it.price) + '~';
    if (it.cap) return '1인 ' + won(it.cap) + ' 이하';
    return it.hi ? '코스 위주 고가' : '가격 미확인';
  }
  function render() {
    build(); shown = filtered();
    unknown = shown.filter(function (it) { return it.priceUnknown; }); shown = shown.filter(function (it) { return !it.priceUnknown; });
    var cap = capNow(), place = state.mode === 'near' ? (state.org && state.org.map ? '지도에서 고른 자리 ' : '내 주변 ') + (state.radius < 1000 ? state.radius + 'm' : state.radius / 1000 + 'km') : (state.dg || state.sg || state.sd);
    $('sumTitle').textContent = place + ' · ' + (state.cuisine === '전체' ? '모든 요리' : state.cuisine) + (cap > 0 ? ' · 1인 ' + won(cap) + ' 이하' : '') + (state.openOnly ? ' · 영업 중' : '') + (state.parkOnly ? ' · 주차 가능' : '') + (byDist() ? ' · 가까운 순' : '');
    $('sumCount').textContent = '조건에 맞는 ' + shown.length + '곳' + (unknown.length ? ' · 가격 미확인 ' + unknown.length + '곳은 따로' : '') + (items.length !== shown.length ? ' / 불러온 ' + items.length + '곳' : '');
    $('liveNote').textContent = state.liveBusy ? '카카오맵에서 식당을 불러오는 중입니다…' : state.sort === 'dist' && !state.org ? '가까운 순으로 보려면 「내 주변」에서 「내 위치 잡기」를 먼저 눌러 주세요. 지금은 점수 순입니다.' : state.liveMsg;
    $('liveNote').hidden = !$('liveNote').textContent;
    var ul = $('list'); ul.textContent = '';
    if (!shown.length) {
      var msg = state.mode === 'near' && !state.org ? '「내 위치 잡기」를 누르면 반경 안의 식당을 점수 순으로 보여 줍니다.' : state.liveBusy ? '불러오는 중입니다…' : (unknown.length ? '가격이 확인된 식당 가운데 1인 ' + won(cap) + ' 이하인 곳이 없습니다. 가격을 모르는 ' + unknown.length + '곳은 아래 「가격 미확인」에 따로 모아 두었습니다.' : '조건에 맞는 식당이 없습니다. 금액 상한이나 요리 종류를 넓혀 보세요.');
      var kids = [el('span', { text: msg })];
      if (state.mode === 'region') kids.push(el('a', { class: 'btn sm', href: 'https://map.naver.com/p/search/' + encodeURIComponent([state.sg, state.dg, state.cuisine === '전체' ? '' : state.cuisine, '맛집'].filter(Boolean).join(' ')), target: '_blank', rel: 'noopener', text: '네이버 지도에서 찾아보기' }));
      ul.appendChild(el('li', { class: 'empty' }, kids));
    }
    function card(it, ranked, no) {
      var meta = [it.c, it.dg || it.sg, it.dist != null ? distText(it.dist) : null, priceText(it)].filter(Boolean).join(' · ');
      var tags = badgeTags(it).map(function (b) { return el('span', { class: 'tag b', text: b }); });
      if (it.value) tags.push(el('span', { class: 'tag v', text: '가성비' }));
      if (it.park) tags.push(el('span', { class: 'tag ' + (it.park === 'y' ? 'pk' : 'npk'), text: it.park === 'y' ? '주차 가능' : '주차 불가' }));
      it.tags.slice(0, 2).forEach(function (t) { if (!/빕 구르망|백년가게|블루리본|50 베스트/.test(t)) tags.push(el('span', { class: 'tag', text: t })); });
      if (it.miss) tags.push(el('span', { class: 'tag', text: '카카오맵에서 못 찾음' }));
      return el('li', null, [el('button', { type: 'button', class: 'card', onclick: function () { openSheet(it.key); } }, [
        el('span', { class: 'rank' + (ranked ? '' : ' plain'), text: ranked ? String(no) : '–' }),
        el('h3', { text: it.name }),
        el('span', { class: 'score', text: it.sc.total.toFixed(it.sc.total % 1 ? 2 : 0).replace(/(\.\d)0$/, '$1') }, [el('small', { text: '점' })]),
        el('span', { class: 'meta' }, [meta + ' ', el('span', { class: 'pill st-' + it.st.code, text: it.st.text.split(' · ')[0] })]),
        it.best ? el('span', { class: 'meta', text: '인기 메뉴 · ' + it.best }) : it.menu ? el('span', { class: 'meta', text: (it.cur ? '대표 메뉴 · ' : '') + it.menu }) : null,
        tags.length ? el('span', { class: 'tags' }, tags) : null
      ])]);
    }
    /* 이름으로 찾은 식당: 지역·요리·금액 조건과 상관없이 맨 위에 따로 보여 준다 */
    var fb = $('foundBox'), fl = $('foundList'); fl.textContent = '';
    var fits = state.found.map(function (lv) { return items.filter(function (i) { return i.live && i.live.id === lv.id; })[0]; }).filter(Boolean);
    fb.hidden = !state.foundQ;
    if (state.foundQ) {
      $('foundTitle').textContent = state.foundBusy ? '「' + state.foundQ + '」 찾는 중…' : fits.length ? '이름으로 찾은 식당 ' + fits.length + '곳' : '찾은 식당이 없습니다';
      $('foundNote').textContent = state.foundMsg || (fits.length ? '「' + state.foundQ + '」(으)로 찾은 결과입니다. 아래 순위 목록의 지역·요리·금액 조건과는 상관없이 보여 줍니다.' : '');
      $('foundNote').hidden = !$('foundNote').textContent;
      fits.forEach(function (it) { it.st = openStatus(it.hours, kstNow()); it.rank = 0; fl.appendChild(card(it, false, 0)); });
    }
    var lk = [state.mode, state.sd, state.sg, state.dg, state.cuisine, cap, state.openOnly, state.parkOnly, state.sort, state.radius].join('|');
    if (lk !== state.listKey) { state.listKey = lk; state.listMax = 120; }
    var rank = 0;
    shown.slice(0, state.listMax).forEach(function (it) {
      var ranked = byDist() ? it.dist != null : it.sc.total > 0; if (ranked) rank++;
      it.rank = ranked ? rank : 0;
      ul.appendChild(card(it, ranked, rank));
    });
    $('btnMore').hidden = shown.length <= state.listMax;
    $('btnMore').textContent = '더 보기 (' + (shown.length - state.listMax) + '곳 남음)';
    /* 가격 미확인: 금액 상한을 걸면 가격을 모르는 곳은 순위에서 빼고 여기에 따로 모은다 */
    var ub = $('unkBox'), ul2 = $('unkList'); ul2.textContent = '';
    ub.hidden = !unknown.length;
    if (unknown.length) {
      $('btnUnk').textContent = '가격 미확인 ' + unknown.length + '곳 ' + (state.unkOpen ? '접기' : '보기');
      $('btnUnk').setAttribute('aria-expanded', String(state.unkOpen));
      $('unkNote').textContent = '가격을 몰라 1인 ' + won(cap) + ' 이하인지 알 수 없는 곳입니다. 순위에는 넣지 않았습니다. 식당을 눌러 가격을 확인하거나 직접 넣으면 순위 목록으로 옮겨집니다.';
      ul2.hidden = !state.unkOpen;
      if (state.unkOpen) unknown.slice(0, 120).forEach(function (it) { it.rank = 0; ul2.appendChild(card(it, false, 0)); });
    }
    var cutNow = hiCut;
    $('capNote').hidden = !(cap > 0);
    $('capNote').textContent = cap > 0 ? '가격이 확인된 곳 가운데 1인 ' + won(cap) + ' 이하인 ' + shown.length + '곳의 순위입니다.' + (unknown.length ? ' 가격을 모르는 ' + unknown.length + '곳은 순위에서 빼고 맨 아래 「가격 미확인」에 따로 모았습니다.' : '') + (cutNow ? ' 코스 요리 위주의 고가 식당 ' + cutNow + '곳은 뺐습니다.' : '') : '';
    $('critNow').textContent = '점수 기준: ' + presetName();
    $('dataNote').textContent = '조사해 둔 자료가 없는 지역은 카카오맵 검색 순서와 공신력 있는 평가만으로 순위가 매겨집니다. 식당을 눌러 평점·가성비·가격·주차를 넣으면 순위에 반영됩니다.';
    var t = kstNow(); $('stamp').textContent = DAYS[t.d] + ' ' + hm(t.m) + ' 기준';
    if (state.tab === 'map') drawMap();
  }

  /* ---------- 상세 화면 ---------- */
  function myOf(it) {
    var m = store.my[it.key];
    if (!m) m = store.my[it.key] = {};   /* 카카오 검색 결과는 저장하지 않음: 장소 ID(key)와 내가 넣은 값만 보관 */
    return m;
  }
  function numIn(label, val, attrs, onchange) {
    var inp = el('input', Object.assign({ type: 'number', inputmode: 'decimal', value: val == null ? '' : val }, attrs));
    inp.addEventListener('change', function () { onchange(inp.value === '' ? null : Number(inp.value)); });
    return el('label', { class: 'f' }, [label, inp]);
  }
  function openSheet(key) {
    state.sel = key; build();
    var it = items.filter(function (i) { return i.key === key; })[0];
    if (!it) { closeSheet(); return; }
    it.st = openStatus(it.hours, kstNow());
    $('shTitle').textContent = it.name;
    var body = $('shBody'); body.textContent = '';
    function sec(title, kids) { var s = el('section', { class: 'panel' }, [el('div', { class: 'sec' }, [el('h2', { text: title })])].concat(kids)); body.appendChild(s); return s; }
    function redo() { save(); openSheet(key); }

    /* 기본 정보 */
    var dl = el('dl', { class: 'kv' });
    function kv(k, v) { if (v == null || v === '') return; dl.appendChild(el('dt', { text: k })); dl.appendChild(typeof v === 'string' ? el('dd', { text: v }) : el('dd', null, [v])); }
    kv('지금', el('span', { class: 'pill st-' + it.st.code, text: it.st.text }));
    kv('영업시간', hoursText(it.hours));
    kv('요리', it.c);
    kv('주차', (it.park === 'y' ? '가능' : it.park === 'n' ? '불가' : '확인되지 않음') + (it.parkNote ? ' · ' + it.parkNote : ''));
    if (it.best) kv('인기 메뉴', it.best + (it.bestNote ? ' (' + it.bestNote + ')' : ''));
    if (it.menu) kv(it.cur ? '대표 메뉴' : '분류', it.menu);
    kv('가격', it.pn || (it.price != null ? '1인 ' + won(it.price) + '~' : it.cap ? '1인 ' + won(it.cap) + ' 이하' : '등록된 가격이 없습니다'));
    if (it.nb) kv('네이버 블로그', '후기 약 ' + it.nb.toLocaleString('ko-KR') + '건 (' + (window.DATA_ASOF || '') + ' 검색 기준, 광고성 글 포함)');
    if (it.nv) kv('네이버 조사', [it.nv.rk ? '「' + it.nv.rq + '」 리뷰 많은 순 ' + it.nv.rk + '위' : '', it.nv.pm && !it.nv.burst ? '최근 블로그 후기 월 약 ' + it.nv.pm + '건' : '', it.nv.memo || ''].filter(Boolean).join(' · ') + ' (' + (window.DATA_ASOF || '') + ' 기준)');
    kv('주소', it.addr);
    kv('전화', it.phone);
    if (it.dist != null) kv('거리', (state.org && state.org.map ? '지도에서 고른 자리에서 ' : '내 위치에서 ') + distText(it.dist));
    var links = [], q = encodeURIComponent(it.name + ' ' + (it.sg || it.sd));
    if (it.url) links.push(el('a', { class: 'btn pri', href: it.url, target: '_blank', rel: 'noopener', text: '카카오맵에서 보기' }));
    else links.push(el('a', { class: 'btn pri', href: 'https://map.kakao.com/?q=' + q, target: '_blank', rel: 'noopener', text: '카카오맵에서 찾기' }));
    if (it.lat != null) links.push(el('a', { class: 'btn', href: 'https://map.kakao.com/link/to/' + encodeURIComponent(it.name) + ',' + it.lat + ',' + it.lon, target: '_blank', rel: 'noopener', text: '길찾기' }));
    sec('식당 정보', [dl, el('div', { class: 'row' }, links),
      el('p', { class: 'note', text: '영업 여부는 등록된 영업시간과 지금 시각을 비교한 것입니다. 임시 휴무나 재료 소진은 반영되지 않으니, 헛걸음이 걱정되면 카카오맵이나 전화로 확인하세요.' }),
      it.miss ? el('p', { class: 'note warn', text: '카카오맵에서 이 이름의 식당을 찾지 못했습니다. 이름이 바뀌었거나 문을 닫았을 수 있습니다.' }) : null]);

    /* 네이버에서 직접 확인 */
    var nl = naverLinks(it);
    sec('네이버에서 직접 확인', [
      el('div', { class: 'row' }, [
        el('a', { class: 'btn nv grow', href: nl.map, target: '_blank', rel: 'noopener', text: '네이버 지도에서 평점·후기 보기' }),
        el('a', { class: 'btn grow', href: nl.blog, target: '_blank', rel: 'noopener', text: '네이버 블로그 후기 보기' })
      ]),
      el('p', { class: 'note', text: '네이버 지도에서는 방문자 리뷰와 평점, 지금 영업 중인지, 메뉴와 가격을 바로 볼 수 있습니다. 네이버 앱이 깔려 있으면 앱으로 열릴 수 있습니다.' })
    ]);

    /* 특징 */
    var tg = badgeTags(it).map(function (b) { return el('span', { class: 'tag b', text: b }); });
    if (it.value) tg.push(el('span', { class: 'tag v', text: '가성비' }));
    (it.cur ? it.cur.t || [] : []).forEach(function (t) { tg.push(el('span', { class: 'tag', text: t })); });
    (it.my.tags || []).forEach(function (t, i) {
      tg.push(el('button', { type: 'button', class: 'tag', title: '내가 넣은 특징 지우기', onclick: function () { myOf(it).tags.splice(i, 1); redo(); } }, [t + ' ✕']));
    });
    var tin = el('input', { type: 'text', maxlength: 30, placeholder: '예: 일본인 셰프가 운영', 'aria-label': '특징 추가' });
    function addTag() { var v = tin.value.trim(); if (!v) return; var m = myOf(it); (m.tags = m.tags || []).push(v); redo(); }
    tin.addEventListener('keydown', function (e) { if (e.key === 'Enter') addTag(); });
    var bin = el('input', { type: 'text', maxlength: 60, value: it.my.best || '', placeholder: it.best && !it.my.best ? it.best : '예: 꿔바로우, 굴짬뽕', 'aria-label': '인기 메뉴 직접 넣기' });
    bin.addEventListener('change', function () { var m = myOf(it), v = bin.value.trim(); if (v) m.best = v; else delete m.best; redo(); });
    var srcs = it.cur && it.cur.src ? el('ul', { class: 'src' }, it.cur.src.map(function (s) {
      var u = httpsOnly(s[1]); return el('li', null, [u ? el('a', { href: u, target: '_blank', rel: 'noopener', text: s[0] }) : s[0]]);
    })) : null;
    sec('특징', [tg.length ? el('div', { class: 'tags' }, tg) : el('p', { class: 'note', text: '아직 등록된 특징이 없습니다. 소개 글이나 후기에서 알게 된 점을 넣어 보세요.' }),
      el('div', { class: 'row' }, [el('div', { class: 'grow' }, [tin]), el('button', { type: 'button', class: 'btn', onclick: addTag, text: '특징 추가' })]),
      el('label', { class: 'f' }, ['가장 잘 팔리는 메뉴 (직접 넣기)', bin]),
      srcs ? el('p', { class: 'note', text: '출처' }) : null, srcs]);

    /* 점수 내역 */
    var tb = el('table', { class: 'parts' }, [el('tbody', null, it.sc.parts.map(function (p) {
      return el('tr', null, [el('td', { text: p.label }), el('td', { text: (p.pts > 0 ? '+' : '') + p.pts })]);
    }).concat([el('tr', { class: 'tot' }, [el('td', { text: '총점' }), el('td', { text: String(it.sc.total) })])]))]);
    sec('점수 내역', [it.sc.parts.length ? null : el('p', { class: 'note', text: '아직 해당하는 기준이 없습니다. 아래에서 평가를 넣어 보세요.' }), tb]);

    /* 내 평가 */
    var pick = 0, memo = el('input', { type: 'text', maxlength: 60, placeholder: '한 줄 메모 (선택)', 'aria-label': '리뷰 메모' });
    var starBtns = [1, 2, 3, 4, 5].map(function (n) {
      return el('button', { type: 'button', 'aria-label': '별 ' + n + '개', text: '★', onclick: function () { pick = n; starBtns.forEach(function (b, i) { b.className = i < n ? 'on' : ''; }); } });
    });
    var rvList = (it.my.rv || []).map(function (r, i) {
      return el('div', { class: 'rv' }, [el('span', { text: '★'.repeat(r.s) + ' ' + (r.m || '') + ' · ' + (r.d || '') }),
        el('button', { type: 'button', class: 'btn sm', text: '지우기', onclick: function () { myOf(it).rv.splice(i, 1); redo(); } })]);
    });
    var val = it.my.value;
    function vBtn(label, v) { return el('button', { type: 'button', 'aria-pressed': String(val === v || (v === undefined && val == null)), text: label, onclick: function () { var m = myOf(it); if (v === undefined) delete m.value; else m.value = v; redo(); } }); }
    sec('내 별점과 표시 (이 기기에 저장)', [
      el('div', { class: 'row' }, [el('div', { class: 'stars', role: 'group', 'aria-label': '별점 고르기' }, starBtns), el('div', { class: 'grow' }, [memo]),
        el('button', { type: 'button', class: 'btn pri', text: '리뷰 추가', onclick: function () {
          if (!pick) { memo.placeholder = '별점을 먼저 골라 주세요'; return; }
          var m = myOf(it); (m.rv = m.rv || []).push({ s: pick, m: memo.value.trim(), d: new Date().toISOString().slice(0, 10), ts: Date.now() }); redo();
        } })]),
      rvList.length ? el('div', null, rvList) : null,
      el('p', { class: 'note', text: '주차' }),
      el('div', { class: 'seg' }, [['자료대로', undefined], ['가능', 'y'], ['불가', 'n']].map(function (o) {
        return el('button', { type: 'button', 'aria-pressed': String(it.my.park === o[1] || (o[1] === undefined && !it.my.park)), text: o[0], onclick: function () { var m = myOf(it); if (o[1]) m.park = o[1]; else delete m.park; redo(); } });
      })),
      el('p', { class: 'note', text: '가성비' }),
      el('div', { class: 'seg' }, [vBtn('자료대로', undefined), vBtn('좋음', true), vBtn('아님', false)]),
      el('div', { class: 'row' }, [
        numIn('1인 금액(원)', it.my.price, { min: 0, step: 500, placeholder: it.cur && it.cur.p != null ? String(it.cur.p) : '예: 9000' }, function (v) { var m = myOf(it); if (v == null) delete m.price; else m.price = v; redo(); })
      ]),
      store.custom.length ? el('div', { class: 'row' }, store.custom.map(function (c) {
        return el('label', { class: 'check' }, [el('input', { type: 'checkbox', checked: !!(it.my.cf && it.my.cf[c.id]), onchange: function (e) { var m = myOf(it); m.cf = m.cf || {}; if (e.target.checked) m.cf[c.id] = 1; else delete m.cf[c.id]; redo(); } }), c.name + ' (' + c.pts + '점)']);
      })) : null
    ]);

    /* 구글·네이버·카카오 평점 */
    function pfSet(p, f, v) {
      var m = myOf(it); m.pf = m.pf || {}; var x = m.pf[p] = m.pf[p] || {};
      if (v == null) delete x[f]; else x[f] = f === 'r' ? Math.max(0, Math.min(5, v)) : Math.max(0, Math.round(v));
      if (x.r == null && x.n == null) delete m.pf[p];
      redo();
    }
    var est = MJ.revAdjust(it.pf, store.w.revM), LINKS = {
      g: 'https://www.google.com/maps/search/' + q, n: nl.map, k: it.url || 'https://map.kakao.com/?q=' + q,
      t: 'https://www.tripadvisor.co.kr/Search?q=' + encodeURIComponent(it.name), c: 'https://www.google.com/search?q=' + encodeURIComponent(it.name + ' 캐치테이블')
    };
    sec('리뷰 평점', [
      el('p', { class: 'note', text: '각 사이트에 보이는 평균 평점과 리뷰 수를 넣습니다. 리뷰 수로 가중 평균한 뒤 리뷰가 적은 곳은 기준 평점 4.0 쪽으로 당겨, 리뷰가 많다는 이유만으로 점수가 커지지 않게 합니다.' }),
    ].concat(PF.map(function (p) {
      var x = (it.my.pf && it.my.pf[p[0]]) || {}, base = (it.cur && it.cur.pf && it.cur.pf[p[0]]) || {};
      return el('div', { class: 'row' }, [
        numIn(p[1] + ' 평점', x.r, { min: 0, max: 5, step: 0.1, placeholder: base.r ? String(base.r) : '5점 만점' }, function (v) { pfSet(p[0], 'r', v); }),
        numIn(p[1] + ' 리뷰 수', x.n, { min: 0, step: 1, placeholder: base.n ? String(base.n) : '건' }, function (v) { pfSet(p[0], 'n', v); }),
        el('a', { class: 'btn sm', style: 'align-self:flex-end', href: LINKS[p[0]], target: '_blank', rel: 'noopener', text: '확인' })
      ]);
    })).concat([
      est ? el('p', { class: 'note', text: '리뷰 ' + est.n + '건 평균 ' + est.raw.toFixed(2) + '점 → 보정 평점 ' + est.adj.toFixed(2) + '점' }) : null
    ]));

    /* 영업시간 직접 넣기 */
    var h = it.my.h || {}, sp = span(h.def) || null, bp = span(h.br) || null;
    var tO = el('input', { type: 'time', value: sp ? hm(sp[0]) : '' }), tC = el('input', { type: 'time', value: sp ? hm(sp[1]) : '' });
    var bO = el('input', { type: 'time', value: bp ? hm(bp[0]) : '' }), bC = el('input', { type: 'time', value: bp ? hm(bp[1]) : '' });
    var offs = DAYS.map(function (d, i) { return el('input', { type: 'checkbox', checked: (h.off || []).indexOf(i) >= 0 }); });
    sec('영업시간 직접 넣기', [
      el('div', { class: 'row' }, [el('label', { class: 'f' }, ['여는 시각', tO]), el('label', { class: 'f' }, ['닫는 시각', tC])]),
      el('div', { class: 'row' }, [el('label', { class: 'f' }, ['브레이크 시작', bO]), el('label', { class: 'f' }, ['브레이크 끝', bC])]),
      el('div', { class: 'days' }, DAYS.map(function (d, i) { return el('label', null, [offs[i], d + ' 휴무']); })),
      el('div', { class: 'row' }, [
        el('button', { type: 'button', class: 'btn pri', text: '영업시간 저장', onclick: function () {
          if (!tO.value || !tC.value) { tO.focus(); return; }
          var nh = { def: tO.value + '-' + tC.value }; if (bO.value && bC.value) nh.br = bO.value + '-' + bC.value;
          var of = []; offs.forEach(function (c, i) { if (c.checked) of.push(i); }); if (of.length) nh.off = of;
          myOf(it).h = nh; redo();
        } }),
        it.my.h ? el('button', { type: 'button', class: 'btn', text: '내가 넣은 시간 지우기', onclick: function () { delete myOf(it).h; redo(); } }) : null
      ])
    ]);
    $('sheet').hidden = false;
  }
  function closeSheet() { $('sheet').hidden = true; state.sel = null; render(); }

  /* ---------- 지도 ---------- */
  var map = null, layer = null, fitKey = '', mapN = 0;
  function mapNoteText() {
    var note = $('mapNote');
    if (!window.L) { note.textContent = '지도 자료를 받지 못했습니다. 인터넷 연결을 확인해 주세요.'; return; }
    if (state.mode === 'near' && !state.org) { note.textContent = state.locMsg || '「내 위치 주변」을 누르면 반경 안의 식당을 지도에 순위 번호로 표시합니다.'; return; }
    if (state.liveBusy) { note.textContent = '식당을 불러오는 중입니다…'; return; }
    note.textContent = $('sumTitle').textContent + ' — 지도에 ' + mapN + '곳' + (shown.length > mapN ? ' (위치를 확인하지 못한 ' + (shown.length - mapN) + '곳은 순위 화면에)' : '') + '. 숫자는 ' + (byDist() ? '가까운 순서' : '순위') + ', 누르면 정보가 뜹니다.';
  }
  function popupFor(it) {
    return el('div', { class: 'pop' }, [
      el('b', { text: (it.rank ? it.rank + (byDist() ? '번째로 가까움 · ' : '위 ') : '') + it.name }),
      el('div', { text: [it.sc.total + '점', it.c, priceText(it)].join(' · ') }),
      el('div', null, [el('span', { class: 'pill st-' + it.st.code, text: it.st.text }), it.dist != null ? ' ' + distText(it.dist) : null]),
      it.best || it.menu ? el('div', { class: 'note', text: it.best ? '인기 메뉴 · ' + it.best : it.menu }) : null,
      el('div', { class: 'row' }, [
        el('button', { type: 'button', class: 'btn sm pri', text: '상세 보기', onclick: function () { openSheet(it.key); } }),
        el('a', { class: 'btn sm nv', href: naverLinks(it).map, target: '_blank', rel: 'noopener', text: '네이버 평점·후기' })
      ])
    ]);
  }
  function drawMap() {
    if (!window.L) { mapNoteText(); return; }
    if (!map) {
      map = L.map('map', { zoomControl: true }).setView([37.39, 126.96], 13);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).addTo(map);
    }
    map.invalidateSize();
    if (layer) map.removeLayer(layer);
    layer = L.layerGroup().addTo(map);
    var pts = []; mapN = 0;
    /* 순위가 낮은 것부터 그려서 높은 순위 표시가 위에 오게 함 */
    shown.slice(0, 80).reverse().forEach(function (it) {
      if (it.lat == null) return; mapN++;
      var mk = L.marker([it.lat, it.lon], { title: it.name, zIndexOffset: it.rank ? 1000 - it.rank : 0, icon: L.divIcon({ className: '', iconSize: [30, 30], iconAnchor: [4, 28], popupAnchor: [11, -26], html: '<div class="mk' + (it.rank ? '' : ' plain') + '">' + (it.rank || '·') + '</div>' }) });
      mk.bindPopup(function () { return popupFor(it); }, { maxWidth: 250, minWidth: 180 });
      mk.addTo(layer); pts.push([it.lat, it.lon]);
    });
    var near = state.mode === 'near' && state.org;
    if (near) L.circle([state.org.lat, state.org.lon], { radius: state.radius, color: '#1a73e8', weight: 1.5, fillOpacity: 0.05, interactive: false }).addTo(layer);
    if (near && state.org.map) L.circleMarker([state.org.lat, state.org.lon], { radius: 5, color: '#1a73e8', weight: 2, fillOpacity: 0.4, interactive: false }).addTo(layer);
    if (state.me) L.marker([state.me.lat, state.me.lon], { interactive: false, zIndexOffset: 2000, icon: L.divIcon({ className: '', iconSize: [18, 18], iconAnchor: [9, 9], html: '<div class="me"></div>' }) }).addTo(layer);
    /* 찾는 조건이 바뀌었을 때만 화면을 다시 맞춤: 지도를 살펴보는 중에 화면이 튀지 않게 */
    var key = near ? ['near', state.org.lat, state.org.lon, state.radius].join('|') : ['region', state.sd, state.sg, state.dg, state.cuisine].join('|');
    if (key !== fitKey) {
      if (near) { map.fitBounds(L.latLng(state.org.lat, state.org.lon).toBounds(state.radius * 2.1)); fitKey = key; }
      else if (pts.length) { map.fitBounds(pts, { padding: [36, 36], maxZoom: 16 }); fitKey = key; }
    }
    mapNoteText();
  }
  function setRadius(v) { state.radius = Number(v) || 1000; $('selRad').value = $('mapRad').value = String(state.radius); fitKey = ''; saveUi(); refreshLive(); }
  function setCuisine(c) {
    state.cuisine = c; $('mapCui').value = c;
    Array.prototype.forEach.call($('cuisines').children, function (b) { b.setAttribute('aria-pressed', String(b.textContent === c)); });
    saveUi(); refreshLive();
  }

  /* ---------- 홈 화면에 추가 (낚시 앱과 같은 방식) ---------- */
  var INST_KEY = 'matjip.install', deferredInstall = null;
  var standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  function installGuide() {
    var ua = navigator.userAgent || '';
    var ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    if (/KAKAOTALK|NAVER\(inapp|DaumApps|Instagram|FBAN|FBAV|Line\/|BAND\//i.test(ua)) return { lead: '지금은 카카오톡·네이버 같은 앱 안의 화면이라 홈 화면에 추가할 수 없습니다. 인터넷 브라우저로 다시 열어 주세요.',
      steps: [ios ? '화면 아래(또는 위)의 공유·메뉴 버튼을 누르고 “Safari로 열기”를 고릅니다.' : '화면 오른쪽 위 또는 아래의 메뉴(⋮)를 누르고 “다른 브라우저로 열기”(또는 “Chrome으로 열기”)를 고릅니다.',
        '메뉴가 안 보이면 아래 “앱 주소 복사”를 눌러 ' + (ios ? 'Safari' : 'Chrome이나 삼성 인터넷') + ' 주소창에 붙여 넣습니다.', '새로 열린 화면에서 “홈 화면에 추가”를 다시 누릅니다.'] };
    if (ios) return /CriOS|FxiOS|EdgiOS/.test(ua)
      ? { lead: '아이폰에서는 브라우저의 공유 메뉴로 추가합니다.', steps: ['주소창 오른쪽의 공유 버튼(네모에서 화살표가 나오는 모양)을 누릅니다.', '목록을 아래로 내려 “홈 화면에 추가”를 누릅니다.', '오른쪽 위 “추가”를 누릅니다.'] }
      : { lead: '아이폰 Safari에서는 공유 메뉴로 추가합니다.', steps: ['화면 아래 가운데의 공유 버튼(네모에서 화살표가 나오는 모양)을 누릅니다.', '목록을 아래로 내려 “홈 화면에 추가”를 누릅니다.', '오른쪽 위 “추가”를 누릅니다.'] };
    if (/SamsungBrowser/.test(ua)) return { lead: '삼성 인터넷에서는 메뉴에서 추가합니다.', steps: ['화면 아래 오른쪽의 메뉴(≡)를 누릅니다.', '“현재 페이지 추가”를 누른 뒤 “홈 화면”을 고릅니다.', '“추가”를 누릅니다. 주소창 오른쪽에 내려받기 모양 아이콘이 보이면 그것을 눌러도 됩니다.'] };
    if (/Android/.test(ua)) return { lead: 'Chrome에서는 메뉴에서 추가합니다.', steps: ['화면 오른쪽 위의 메뉴(⋮)를 누릅니다.', '“홈 화면에 추가” 또는 “앱 설치”를 누릅니다.', '“설치”(또는 “추가”)를 누릅니다.'] };
    return { lead: '컴퓨터에서는 브라우저의 설치 기능을 씁니다.', steps: ['주소창 오른쪽 끝의 설치 아이콘(모니터에 화살표 모양)을 누릅니다.', '아이콘이 없으면 브라우저 메뉴(⋮)에서 “앱 설치” 또는 “바로가기 만들기”를 고릅니다.'] };
  }
  function openInstHelp() {
    var g = installGuide(), body = $('shBody'), msg = el('span', { class: 'note', role: 'status' });
    state.sel = null; $('shTitle').textContent = '홈 화면에 추가하는 방법'; body.textContent = '';
    body.appendChild(el('section', { class: 'panel' }, [
      el('p', { text: g.lead, style: 'margin:0' }),
      el('ol', { style: 'margin:0;padding-left:22px;display:flex;flex-direction:column;gap:6px' }, g.steps.map(function (x) { return el('li', { text: x }); })),
      el('div', { class: 'row' }, [el('button', { type: 'button', class: 'btn', text: '앱 주소 복사', onclick: function () {
        var u = String(location.href).split('#')[0];
        function fail() { msg.textContent = '복사하지 못했습니다. 주소: ' + u; }
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(u).then(function () { msg.textContent = '주소를 복사했습니다.'; }, fail); else fail();
      } }), msg])
    ]));
    $('sheet').hidden = false;
  }
  function doInstall() {
    if (standalone) { $('instState').textContent = '이미 홈 화면 앱으로 열려 있습니다.'; return; }
    if (!deferredInstall) { openInstHelp(); return; }
    var ev = deferredInstall; deferredInstall = null;
    try {
      ev.prompt();
      ev.userChoice.then(function (r) { if (r && r.outcome === 'accepted') { $('install').hidden = true; lsSet(INST_KEY, 'done'); } }, function () {});
    } catch (e) { openInstHelp(); }
  }
  function initInstall() {
    window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferredInstall = e; });
    window.addEventListener('appinstalled', function () { deferredInstall = null; $('install').hidden = true; lsSet(INST_KEY, 'done'); $('instState').textContent = '홈 화면에 추가했습니다. 이제 아이콘을 눌러 바로 열 수 있습니다.'; });
    if (standalone) { $('instState').textContent = '이미 홈 화면 앱으로 열려 있습니다.'; $('btnInstall2').hidden = true; }
    else if (!lsGet(INST_KEY)) $('install').hidden = false;
    $('btnInstall').onclick = doInstall; $('btnInstall2').onclick = doInstall;
    $('btnInstallX').onclick = function () { $('install').hidden = true; lsSet(INST_KEY, 'x'); };
  }

  /* ---------- 점수 기준 화면 ---------- */
  function renderCrit() {
    var pz = $('presets'); pz.textContent = '';
    PRESETS.forEach(function (p) {
      pz.appendChild(el('button', { type: 'button', class: 'chip', 'aria-pressed': String(store.preset === p.id), text: p.name, onclick: function () { applyPreset(p); renderCrit(); } }));
    });
    $('presetNow').textContent = '지금 기준: ' + presetName();
    var box = $('critList'); box.textContent = '';
    CRIT.forEach(function (c) {
      if (c.head) { box.appendChild(el('h3', { class: 'chead', text: c.head })); return; }
      var id = 'w_' + c.k, inp = el('input', { type: 'number', id: id, step: '0.05', inputmode: 'decimal', value: store.w[c.k] });
      inp.addEventListener('change', function () { var v = Number(inp.value); store.w[c.k] = inp.value !== '' && isFinite(v) ? v : W0[c.k]; inp.value = store.w[c.k]; store.preset = 'custom'; save(); renderCrit(); });
      box.appendChild(el('label', { for: id }, [c.name, c.desc ? el('small', { text: c.desc }) : null]));
      box.appendChild(inp);
    });
    var cb = $('customList'); cb.textContent = '';
    store.custom.forEach(function (c, i) {
      var inp = el('input', { type: 'number', step: '0.1', value: c.pts, 'aria-label': c.name + ' 점수' });
      inp.addEventListener('change', function () { c.pts = Number(inp.value) || 0; save(); });
      cb.appendChild(el('label', null, [c.name, el('small', null, [el('button', { type: 'button', class: 'btn sm', text: '기준 삭제', onclick: function () { store.custom.splice(i, 1); save(); renderCrit(); } })])]));
      cb.appendChild(inp);
    });
  }

  /* 받은 자료에서 형식이 맞는 값만 골라 씀 */
  function cleanMy(b) {
    var o = {}, str = function (v, n) { return String(v == null ? '' : v).slice(0, n); };
    if (typeof b.value === 'boolean') o.value = b.value;
    if (typeof b.price === 'number' && isFinite(b.price) && b.price >= 0) o.price = b.price;
    if (b.pf && typeof b.pf === 'object') {
      o.pf = {};
      PF.forEach(function (p) { var x = b.pf[p[0]]; if (x && x.r > 0 && x.r <= 5 && x.n > 0 && isFinite(x.n)) o.pf[p[0]] = { r: Number(x.r), n: Math.round(Number(x.n)) }; });
    }
    if (Array.isArray(b.tags)) o.tags = b.tags.slice(0, 20).map(function (t) { return str(t, 30); }).filter(Boolean);
    if (b.h && typeof b.h === 'object' && span(b.h.def)) {
      o.h = { def: str(b.h.def, 11) };
      if (span(b.h.br)) o.h.br = str(b.h.br, 11);
      if (Array.isArray(b.h.off)) o.h.off = b.h.off.filter(function (d) { return d >= 0 && d <= 6; }).map(Number);
    }
    if (b.cf && typeof b.cf === 'object') { o.cf = {}; Object.keys(b.cf).slice(0, 30).forEach(function (k) { if (b.cf[k]) o.cf[str(k, 20)] = 1; }); }
    if (CUISINES.indexOf(b.c) >= 0) o.c = b.c;
    if (b.park === 'y' || b.park === 'n') o.park = b.park;
    if (typeof b.best === 'string' && b.best.trim()) o.best = str(b.best.trim(), 60);
    return o;
  }

  /* ---------- 화면 전환과 입력 ---------- */
  function showTab(t) {
    state.tab = t;
    [['list', 'vList', 'tList'], ['map', 'vMap', 'tMap'], ['crit', 'vCrit', 'tCrit'], ['data', 'vData', 'tData']].forEach(function (x) {
      $(x[1]).hidden = x[0] !== t; $(x[2]).setAttribute('aria-selected', String(x[0] === t));
    });
    if (t === 'crit') renderCrit();
    if (t === 'list' || t === 'map') render();
  }
  /* ── 동네·역 예시: 시·군·구를 고르면 카카오맵에서 그 지역의 역과 동네 이름을 받아 눌러서 고르게 한다 (그때그때 불러오며 저장하지 않음) ── */
  var sugSeq = 0, sugMore = {};
  function dongOf(p) {
    var a = String(p.address_name || '').split(' '), i;
    for (i = 1; i < a.length; i++) if (/^[가-힣0-9]+(동|읍|면|가)$/.test(a[i])) return a[i].replace(/(동)\d+가$/, '$1');
    return '';
  }
  function loadSug() {
    var seq = ++sugSeq, sd = state.sd, sg = state.sg;
    state.sug = null; state.sugBusy = false; sugMore = {};
    if (state.mode !== 'region' || !sg) { renderSug(); return; }
    var place = [sd, sg === '세종시' ? '' : sg].filter(Boolean).join(' '), st = [], dg = [], has = {};
    function add(list, name) { if (name && !has[name]) { has[name] = 1; list.push(name); } }
    function here(p) { return sidoOf(p.address_name || p.road_address_name) === sd && (sg === '세종시' || addrOf(p).indexOf(sg) >= 0); }
    function safe(p) { return p.then(function (v) { return v; }, function () { return null; }); }
    PLACES.forEach(function (p) {   /* 조사해 둔 식당에 적어 둔 동네 이름을 먼저 */
      if (p.sd !== sd || (p.sg !== sg && (p.sga || []).indexOf(sg) < 0) || !p.dg) return;
      p.dg.split('·').forEach(function (n) { n = n.trim(); add(/역$/.test(n) ? st : dg, n); });
    });
    state.sugBusy = true; renderSug();
    Promise.all([
      safe(kRun('kw', place + ' 지하철역', { g: 'SW8' }, 3)),
      safe(kRun('kw', place + ' 맛집', { g: 'FD6' }, 3)),
      safe(kRun('kw', place + ' 주민센터', { g: 'PO3' }, 2))
    ]).then(function (r) {
      if (seq !== sugSeq) return;
      (r[0] || []).filter(here).forEach(function (p) { var n = String(p.place_name || '').split(' ')[0]; if (/역$/.test(n)) add(st, n); });
      var cnt = {}, names = [];
      (r[1] || []).filter(here).forEach(function (p) { var d = dongOf(p); if (!d) return; if (!cnt[d]) { cnt[d] = 0; names.push(d); } cnt[d]++; });
      names.sort(function (a, b) { return cnt[b] - cnt[a]; }).forEach(function (d) { add(dg, d); });   /* 식당이 많은 동네부터 */
      (r[2] || []).filter(here).forEach(function (p) { add(dg, dongOf(p)); });
      state.sugBusy = false;
      state.sug = (r[0] || r[1] || r[2] || st.length || dg.length) ? { st: st, dg: dg } : null;
      renderSug();
    });
  }
  function sugPick(name) {
    state.dg = state.dg === name ? '' : name; $('inDg').value = state.dg;
    saveUi(); renderSug(); refreshLive();
  }
  function renderSug() {
    var box = $('dgSug'), s = state.sug, show = state.mode === 'region' && !!state.sg;
    box.textContent = ''; box.hidden = !show;
    if (!show) return;
    if (!s) { box.appendChild(el('p', { class: 'note', style: 'margin:0', text: state.sugBusy ? '이 지역의 역·동네 이름을 불러오는 중입니다…' : '역·동네 예시를 불러오지 못했습니다. 이름을 직접 써 넣어도 됩니다.' })); return; }
    if (!s.st.length && !s.dg.length) { box.appendChild(el('p', { class: 'note', style: 'margin:0', text: '이 지역은 보여 드릴 역·동네 예시가 없습니다. 이름을 직접 써 넣어도 됩니다.' })); return; }
    [['역', s.st, 'st'], ['동네', s.dg, 'dg']].forEach(function (g) {
      var all = g[1], LIM = 8; if (!all.length) return;
      var open = !!sugMore[g[2]], list = open ? all : all.slice(0, LIM);
      if (!open && state.dg && all.indexOf(state.dg) >= LIM) list = list.concat([state.dg]);
      var chips = list.map(function (n) {
        return el('button', { type: 'button', class: 'chip', 'aria-pressed': String(state.dg === n), text: n, onclick: function () { sugPick(n); } });
      });
      if (all.length > LIM) chips.push(el('button', { type: 'button', class: 'chip more', text: open ? '접기' : '더 보기 +' + (all.length - list.length), onclick: function () { sugMore[g[2]] = !open; renderSug(); } }));
      box.appendChild(el('div', { class: 'sugrow' }, [el('span', { class: 'suglab', text: g[0] }), el('div', { class: 'sugchips', role: 'group', 'aria-label': g[0] + ' 고르기' }, chips)]));
    });
  }
  function fillSg() {
    var s = $('selSg'); s.textContent = '';
    s.appendChild(el('option', { value: '', text: '전체' }));
    (REGIONS[state.sd] || []).forEach(function (g) { s.appendChild(el('option', { value: g, text: g })); });
    s.value = state.sg;
    var dl = $('dgList'), seen = {}; dl.textContent = '';
    PLACES.forEach(function (p) { if (p.sd === state.sd && (!state.sg || p.sg === state.sg) && p.dg && !seen[p.dg]) { seen[p.dg] = 1; dl.appendChild(el('option', { value: p.dg })); } });
  }
  function setMode(m) {
    state.mode = m;
    $('mRegion').setAttribute('aria-pressed', String(m === 'region')); $('mNear').setAttribute('aria-pressed', String(m === 'near'));
    $('rowRegion').hidden = m !== 'region'; $('rowNear').hidden = m !== 'near'; $('regionHint').hidden = m !== 'region';
    $('nearNote').hidden = m !== 'near' || !$('nearNote').textContent; fitKey = '';
    saveUi(); loadSug(); refreshLive();
  }
  function init() {
    var sd = $('selSd');
    Object.keys(REGIONS).forEach(function (k) { sd.appendChild(el('option', { value: k, text: k })); });
    sd.value = state.sd; fillSg(); $('inDg').value = state.dg; $('selRad').value = String(state.radius);
    var known = [0, 7000, 8000, 10000, 15000, 20000, 30000, 50000, 100000].indexOf(state.cap) >= 0;
    $('selCap').value = known ? String(state.cap) : '-1'; if (!known) { $('inCap').value = state.cap; state.cap = -1; }
    $('capWrap').hidden = state.cap !== -1;
    var cz = $('cuisines');
    CUISINES.forEach(function (c) {
      cz.appendChild(el('button', { type: 'button', class: 'chip', 'aria-pressed': String(c === state.cuisine), text: c, onclick: function () { setCuisine(c); } }));
      $('mapCui').appendChild(el('option', { value: c, text: c === '전체' ? '모든 요리' : c }));
    });
    sd.addEventListener('change', function () { state.sd = sd.value; state.sg = ''; state.dg = ''; $('inDg').value = ''; fillSg(); saveUi(); loadSug(); refreshLive(); });
    $('selSg').addEventListener('change', function () { state.sg = $('selSg').value; state.dg = ''; $('inDg').value = ''; fillSg(); saveUi(); loadSug(); refreshLive(); });
    $('inDg').addEventListener('change', function () { state.dg = $('inDg').value.trim(); saveUi(); renderSug(); refreshLive(); });
    $('selRad').addEventListener('change', function () { setRadius($('selRad').value); });
    $('mapRad').value = String(state.radius); $('mapCui').value = state.cuisine;
    $('mapRad').addEventListener('change', function () { setRadius($('mapRad').value); });
    $('mapCui').addEventListener('change', function () { setCuisine($('mapCui').value); });
    $('mapGps').onclick = gpsFix;
    $('mapHere').onclick = function () {
      if (!map) return;
      var c = map.getCenter();
      if (state.mode !== 'near') setMode('near');
      setOrigin({ lat: c.lat, lon: c.lng, map: true });
    };
    $('btnToMap').onclick = function () { showTab('map'); };
    $('selCap').addEventListener('change', function () { state.cap = Number($('selCap').value); $('capWrap').hidden = state.cap !== -1; saveUi(); render(); });
    $('inCap').addEventListener('input', function () { saveUi(); render(); });
    $('btnUnk').onclick = function () { state.unkOpen = !state.unkOpen; render(); };
    $('btnMore').onclick = function () { state.listMax += 120; render(); };
    $('btnName').onclick = findByName;
    $('inName').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); findByName(); } });
    $('btnNameClear').onclick = function () { findSeq++; $('inName').value = ''; state.found = []; state.foundQ = ''; state.foundMsg = ''; state.foundBusy = false; render(); };
    $('chkOpen').addEventListener('change', function () { state.openOnly = $('chkOpen').checked; render(); });
    $('chkPark').addEventListener('change', function () { state.parkOnly = $('chkPark').checked; render(); });
    $('selSort').value = state.sort;
    $('selSort').addEventListener('change', function () { state.sort = $('selSort').value === 'dist' ? 'dist' : 'score'; saveUi(); render(); });
    $('mRegion').onclick = function () { setMode('region'); };
    $('mNear').onclick = function () { setMode('near'); };
    $('btnGps').onclick = gpsFix;
    $('tList').onclick = function () { showTab('list'); }; $('tMap').onclick = function () { showTab('map'); };
    $('tCrit').onclick = function () { showTab('crit'); }; $('tData').onclick = function () { showTab('data'); };
    $('shClose').onclick = closeSheet;
    initInstall();
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('sheet').hidden) closeSheet(); });
    $('btnCritReset').onclick = function () { applyPreset(PRESETS[0]); renderCrit(); };
    $('btnToCrit').onclick = function () { showTab('crit'); };
    $('btnCAdd').onclick = function () {
      var n = $('inCName').value.trim(); if (!n) { $('inCName').focus(); return; }
      store.custom.push({ id: 'c' + Date.now().toString(36), name: n, pts: Number($('inCPts').value) || 0 }); $('inCName').value = ''; save(); renderCrit();
    };
    $('btnExport').onclick = function () {
      var txt = JSON.stringify({ app: 'matjip', v: 1, w: store.w, custom: store.custom, my: store.my }), msg = $('expMsg');
      function fallback() { $('taData').value = txt; $('taData').select(); msg.textContent = '아래 칸에 넣었습니다. 전체를 복사해 보내세요.'; }
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(function () { msg.textContent = '복사했습니다. 메신저에 붙여 넣어 보내세요.'; }, fallback); else fallback();
    };
    $('btnImport').onclick = function () {
      var msg = $('impMsg'), d;
      try { d = JSON.parse($('taData').value); } catch (e) { d = null; }
      if (!d || d.app !== 'matjip' || typeof d.my !== 'object') { msg.textContent = '이 앱에서 복사한 자료가 아닙니다. 처음부터 끝까지 붙여 넣었는지 확인해 주세요.'; return; }
      if (d.w) store.preset = 'custom';
      if (d.w) CRIT.forEach(function (c) { if (c.k && d.w[c.k] != null && isFinite(Number(d.w[c.k]))) store.w[c.k] = Number(d.w[c.k]); });
      (d.custom || []).forEach(function (c) { if (c && c.id && c.name && !store.custom.some(function (x) { return x.id === c.id; })) store.custom.push({ id: String(c.id), name: String(c.name).slice(0, 20), pts: Number(c.pts) || 0 }); });
      var n = 0;
      Object.keys(d.my).forEach(function (k) {
        var a = store.my[k] || {}, b = d.my[k] && typeof d.my[k] === 'object' ? d.my[k] : {}, rv = (a.rv || []).slice();
        (Array.isArray(b.rv) ? b.rv : []).forEach(function (r) { if (r && r.s >= 1 && r.s <= 5 && !rv.some(function (x) { return x.ts === r.ts; })) rv.push({ s: Math.round(Number(r.s)), m: String(r.m || '').slice(0, 60), d: String(r.d || '').slice(0, 10), ts: Number(r.ts) || Date.now() }); });
        store.my[k] = Object.assign({}, a, cleanMy(b), { rv: rv }); n++;
      });
      save(); msg.textContent = '식당 ' + n + '곳의 평가와 가중치를 불러왔습니다.';
    };
    $('aboutNote').textContent = '기본 자료는 ' + (window.DATA_ASOF || '') + ' 기준 ' + PLACES.length + '곳입니다. 미쉐린 가이드 2026, 아시아 50 베스트 레스토랑 2026, 블루리본, 백년가게, 식당 소개와 후기에서 확인된 내용만 넣었고, 식당마다 출처를 적어 두었습니다. 그 밖의 식당은 카카오맵에서 실시간으로 불러오며, 카카오가 주는 정보는 이름·분류·주소·전화·위치까지입니다. 별점·가격·영업시간은 카카오에서 받을 수 없어 직접 넣은 값을 씁니다. 가격과 영업시간은 바뀔 수 있습니다.';
    if (state.mode === 'near') setMode('near'); else { loadSug(); refreshLive(); }
    setInterval(function () { if ($('sheet').hidden && (state.tab === 'list')) render(); }, 60000);
    if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(function () {});
  }

  /* 시험용: 계산 함수만 꺼내 쓸 수 있게 둠 */
  window.__matjip = { score: score, openStatus: openStatus, span: span, findMatch: findMatch, cuisineOf: cuisineOf, sidoOf: sidoOf, store: store, state: state, render: render,
    openSheet: openSheet, list: function () { return shown; }, unknown: function () { return unknown; }, fuzzyKey: fuzzyKey, nameLike: nameLike };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
