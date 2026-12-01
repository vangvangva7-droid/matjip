/* 화면 없이도 돌아가는 계산 묶음: 평점 보정, 구글 호출 한도 관리, 구글 검색과 식당 맞추기.
   브라우저에서는 window.MJ, 시험할 때는 module.exports 로 꺼내 씁니다. */
(function (root) {
  'use strict';

  /* ---------- 평점 보정 ---------- */
  var PF = [['g', '구글'], ['n', '네이버'], ['k', '카카오'], ['t', '트립어드바이저'], ['c', '캐치테이블']];
  var PRIOR_MEAN = 4.0;   // 리뷰가 적은 곳을 끌어당기는 기준 평점
  var BASE = 3.0;         // 이 평점 이하는 0점
  /* 여러 곳의 평점을 리뷰 수로 가중 평균한 뒤, 리뷰가 적을수록 기준 평점(4.0) 쪽으로 당깁니다.
     m 은 '이만큼 리뷰가 쌓여야 절반쯤 믿는다'는 기준 리뷰 수입니다. 리뷰 1천 건과 1만 건은 둘 다 충분히 많아 평점만으로 비교됩니다. */
  function revAdjust(pf, m) {
    var sumN = 0, sumRN = 0, txt = [];
    PF.forEach(function (p) {
      var x = pf && pf[p[0]];
      if (x && x.r > 0 && x.n > 0) { var r = Math.min(5, x.r); sumN += x.n; sumRN += r * x.n; txt.push(p[1] + ' ' + x.r + '점·' + x.n + '건'); }
    });
    if (!sumN) return null;
    m = m > 0 ? m : 0;
    return { raw: sumRN / sumN, n: sumN, adj: (sumRN + m * PRIOR_MEAN) / (sumN + m), txt: txt.join(', ') };
  }
  function revPoints(adj, w) { return Math.max(0, adj - BASE) * w; }

  /* 아래 구글 관련 기능(한도 관리·주변 검색·맞추기)은 지금 화면에서는 쓰지 않습니다.
     결제 카드 등록 없이 진행하기로 해서 꺼 두었고, 나중에 구글 키를 쓰게 되면 다시 연결할 수 있게 남겨 둡니다. */
  /* ---------- 구글 호출 한도 (이 기기 기준) ----------
     구글은 미국 서부 시각으로 달과 날을 나눕니다. 보내기 전에 먼저 1건을 세므로 실패한 호출도 쓴 것으로 칩니다(모자라게 세는 일이 없게). */
  function pacific(now, withDay) {
    var s = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now || new Date());
    return withDay ? s : s.slice(0, 7);
  }
  function Quota(get, set, clock) { this.get = get; this.set = set; this.clock = clock || function () { return new Date(); }; }
  Quota.prototype.state = function () {
    var now = this.clock(), o = this.get() || {}, mk = pacific(now, false), dk = pacific(now, true);
    if (o.m !== mk) o = { m: mk, n: 0 };
    if (o.blockedDay && o.blockedDay !== dk) delete o.blockedDay;
    o.n = Math.max(0, Math.floor(Number(o.n) || 0));
    return o;
  };
  Quota.prototype.used = function () { return this.state().n; };
  Quota.prototype.check = function (limit) {
    var o = this.state();
    if (!(limit > 0) || o.n >= limit) return { ok: false, reason: 'month', used: o.n };
    if (o.blockedDay) return { ok: false, reason: 'day', used: o.n };
    return { ok: true, used: o.n };
  };
  Quota.prototype.take = function (limit) {
    var c = this.check(limit); if (!c.ok) return c;
    var o = this.state(); o.n += 1; this.set(o);
    return { ok: true, used: o.n };
  };
  Quota.prototype.blockToday = function () { var o = this.state(); o.blockedDay = pacific(this.clock(), true); this.set(o); };

  /* ---------- 구글 주변 검색 ---------- */
  var TYPES = {
    '전체': ['restaurant'], '한식': ['korean_restaurant'], '중식': ['chinese_restaurant'],
    '일식': ['japanese_restaurant', 'sushi_restaurant', 'ramen_restaurant'],
    '양식': ['italian_restaurant', 'french_restaurant', 'american_restaurant', 'steak_house', 'pizza_restaurant'],
    '아시안': ['vietnamese_restaurant', 'thai_restaurant', 'indian_restaurant'],
    '분식': ['restaurant'], '카페·디저트': ['cafe', 'bakery'], '기타': ['restaurant']
  };
  /* 평점·리뷰 수·영업 여부·가격대는 모두 Nearby Search Enterprise 요금 항목 하나에 들어갑니다. 후기 글(reviews)은 다른 항목이라 요청하지 않습니다. */
  var FIELD_MASK = 'places.id,places.displayName,places.location,places.rating,places.userRatingCount,places.currentOpeningHours,places.priceLevel,places.googleMapsUri';
  var PRICE = { PRICE_LEVEL_INEXPENSIVE: '저렴', PRICE_LEVEL_MODERATE: '보통', PRICE_LEVEL_EXPENSIVE: '비쌈', PRICE_LEVEL_VERY_EXPENSIVE: '매우 비쌈' };
  function searchNearby(fetchFn, key, center, radius, cuisine) {
    var body = {
      includedTypes: TYPES[cuisine] || TYPES['전체'], maxResultCount: 20, rankPreference: 'POPULARITY', languageCode: 'ko', regionCode: 'KR',
      locationRestriction: { circle: { center: { latitude: center.lat, longitude: center.lon }, radius: Math.max(50, Math.min(50000, radius)) } }
    };
    return fetchFn('https://places.googleapis.com/v1/places:searchNearby', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': FIELD_MASK }, body: JSON.stringify(body)
    }).then(function (res) {
      if (res.status === 429) return { err: 'quota' };
      if (res.status === 400) return { err: 'request' };
      if (res.status === 401 || res.status === 403) return { err: 'key' };
      if (!res.ok) return { err: 'http' };
      return res.json().then(function (j) { return { places: parsePlaces(j) }; }, function () { return { err: 'http' }; });
    }, function () { return { err: 'net' }; });
  }
  function parsePlaces(j) {
    return ((j && j.places) || []).map(function (p) {
      var loc = p.location || {}, oh = p.currentOpeningHours || {};
      return {
        id: String(p.id || ''), name: String((p.displayName && p.displayName.text) || '').slice(0, 60),
        lat: Number(loc.latitude), lon: Number(loc.longitude),
        r: typeof p.rating === 'number' ? p.rating : null, n: typeof p.userRatingCount === 'number' ? p.userRatingCount : null,
        open: typeof oh.openNow === 'boolean' ? oh.openNow : null, price: PRICE[p.priceLevel] || '',
        uri: /^https:\/\//.test(String(p.googleMapsUri || '')) ? p.googleMapsUri : ''
      };
    }).filter(function (p) { return p.id && isFinite(p.lat) && isFinite(p.lon); });
  }

  /* ---------- 구글 결과를 화면의 식당과 맞추기 (가까우면서 이름이 닮은 것만) ---------- */
  /* 이름 비교용: 띄어 쓴 마지막 낱말이 '○○점'이면 지점 이름으로 보고 뗌 */
  function nameKey(s) {
    var t = String(s || '').trim().split(/\s+/);
    if (t.length > 1 && /점$/.test(t[t.length - 1])) t.pop();
    return t.join('').toLowerCase().replace(/[·.,()\-&'"]/g, '');
  }
  function distM(a, b, c, d) {
    var R = 6371000, r = Math.PI / 180, x = (c - a) * r, y = (d - b) * r;
    var h = Math.sin(x / 2) * Math.sin(x / 2) + Math.cos(a * r) * Math.cos(c * r) * Math.sin(y / 2) * Math.sin(y / 2);
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function similar(a, b) {
    a = nameKey(a); b = nameKey(b);
    if (a.length < 2 || b.length < 2) return false;
    return a.indexOf(b) >= 0 || b.indexOf(a) >= 0 || a.slice(0, 3) === b.slice(0, 3);
  }
  /* items: [{key,name,lat,lon}] → { key: 구글 장소 } */
  function matchPlaces(places, items) {
    var out = {}, taken = {};
    places.forEach(function (g) {
      var best = null, bd = 120;
      items.forEach(function (it) {
        if (it.lat == null || it.lon == null || taken[it.key]) return;
        var d = distM(g.lat, g.lon, it.lat, it.lon);
        if (d < bd && similar(g.name, it.name)) { bd = d; best = it; }
      });
      if (best) { taken[best.key] = 1; out[best.key] = g; }
    });
    return out;
  }

  var MJ = { PF: PF, PRIOR_MEAN: PRIOR_MEAN, BASE: BASE, revAdjust: revAdjust, revPoints: revPoints, pacific: pacific, Quota: Quota,
    TYPES: TYPES, FIELD_MASK: FIELD_MASK, searchNearby: searchNearby, parsePlaces: parsePlaces, matchPlaces: matchPlaces, nameKey: nameKey, similar: similar, distM: distM };
  root.MJ = MJ;
  if (typeof module !== 'undefined' && module.exports) module.exports = MJ;
})(typeof window !== 'undefined' ? window : globalThis);
