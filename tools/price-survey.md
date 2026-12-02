# 가격표 다시 조사하기 (prices.js 갱신 절차)

`prices.js` 는 과천시와 안양 평촌 일대 식당의 1인 금액 어림값이다. 식당이 가격을 바꿔도 자동으로 따라오지 않으므로,
정해 둔 주기(3개월)마다 이 절차대로 다시 조사해서 파일을 통째로 바꾼다. 처음 조사: 2026-12-01.

## 지켜야 할 것

- 카카오맵 장소 페이지(`https://place.map.kakao.com/<장소번호>`)를 **브라우저로 열어서** 화면에 보이는 등록 메뉴만 읽는다.
  카카오 내부 API 를 직접 부르거나, 차단·로봇 확인(CAPTCHA) 을 우회하지 않는다. 차단되면 거기서 멈추고 사용자에게 알린다.
- 한 번에 페이지 3개까지만 동시에 열고, 한 곳 읽은 뒤 1.3초 쉰다.
- 범위는 아래 지역(과천시, 안양 평촌·평촌역·범계·범계역 검색 결과와 평촌역 반경 600m 전체)만이다. 사용자가 따로 말하지 않으면 지역을 넓히지 않는다.
- 앱에 저장하는 것은 장소번호, 1인 금액, 메뉴 이름·가격 2개까지다.
- `prices.js`, `sw.js`(캐시 이름), 필요하면 이 문서만 고친다. 다른 파일은 건드리지 않는다.
- 사용자 컴퓨터의 브라우저(Claude 데스크톱 앱의 내장 브라우저)가 연결되지 않으면 조사하지 말고, 연결이 안 됐다고만 알린다.

## 1. 식당 목록 모으기

내장 브라우저로 `https://vangvangva7-droid.github.io/matjip/` 를 열고(카카오 SDK 가 이미 올라와 있다) 아래를 실행한다.
앱이 쓰는 검색어와 같은 검색어로 장소번호를 모으고, 평촌역 주변은 구역을 나눠 빠짐없이 모은 뒤, 번호 목록을 주소 뒤에 붙여 카카오맵 장소 페이지로 넘어간다.

```js
const run=(q,o,max)=>new Promise(res=>{const ps=new kakao.maps.services.Places();let out=[];ps.keywordSearch(q,(d,s,pg)=>{if(s===kakao.maps.services.Status.OK){out=out.concat(d);if(pg.hasNextPage&&pg.current<max){pg.nextPage();return;}}res(out);},o);});
const KW=['맛집','한식','중식','중국집','일식','초밥','양식','파스타','아시아음식','쌀국수','분식'];
const REG=[['경기 과천시','과천시'],['경기 안양시 평촌','안양시'],['경기 안양시 평촌역','안양시'],['경기 안양시 범계','안양시'],['경기 안양시 범계역','안양시']];
const ids={};
for(const [place,must] of REG) for(const kw of KW){ const r=await run(place+' '+kw,{category_group_code:'FD6'},3);
  r.forEach(p=>{ const a=(p.address_name||'')+' '+(p.road_address_name||''); if(a.indexOf(must)<0) return; if(/카페|간식|디저트|제과|베이커리/.test(p.category_name.split('>')[1]||'')) return; ids[p.id]=1; }); }
// 평촌역 반경 600m 는 구역을 나눠 빠짐없이 모은다(카카오는 한 번에 45곳까지만 주므로, 45곳이 꽉 차면 넷으로 쪼갠다). 앱의 kArea 와 같은 방식.
const S=kakao.maps.services, ps=new S.Places();
const st=(await run('경기 안양시 평촌역',{category_group_code:'SW8'},1)).filter(p=>/^평촌역/.test(p.place_name))[0], C={lat:+st.y,lon:+st.x}, R=600;
const rectAll=(sw,ne)=>new Promise(res=>{ let out=[]; ps.categorySearch('FD6',(d,s,pg)=>{ if(s===S.Status.OK){ out=out.concat(d); if(pg.hasNextPage&&pg.current<3){ pg.nextPage(); return; } } res(out); },{bounds:new kakao.maps.LatLngBounds(new kakao.maps.LatLng(sw[0],sw[1]),new kakao.maps.LatLng(ne[0],ne[1]))}); });
const all={};
async function area(sw,ne,depth){ const r=await rectAll(sw,ne); r.forEach(p=>all[p.id]=p); if(r.length>=45&&depth<6){ const ml=(sw[0]+ne[0])/2, mg=(sw[1]+ne[1])/2; await Promise.all([area(sw,[ml,mg],depth+1),area([sw[0],mg],[ml,ne[1]],depth+1),area([ml,sw[1]],[ne[0],mg],depth+1),area([ml,mg],ne,depth+1)]); } }
const dLat=R/111320, dLon=R/(111320*Math.cos(C.lat*Math.PI/180));
await area([C.lat-dLat,C.lon-dLon],[C.lat+dLat,C.lon+dLon],0);
const far=p=>{const a=(+p.y-C.lat)*111320,b=(+p.x-C.lon)*111320*Math.cos(C.lat*Math.PI/180);return Math.sqrt(a*a+b*b)>R;};
Object.values(all).forEach(p=>{ if(far(p)) return; if(/카페|간식|디저트|제과|베이커리/.test(p.category_name.split('>')[1]||'')) return; ids[p.id]=1; });
const list=Object.keys(ids);
window.__go=()=>{ location.href='https://place.map.kakao.com/'+list[0]+'#q='+list.join(','); };
list.length   // 2026-12 에는 1,000곳 안팎(검색어로 820곳 + 평촌역 주변 전수로 더해진 180곳)
```

이어서 `setTimeout(()=>window.__go(),50)` 을 실행해 넘어간다.

## 2. 등록 메뉴 읽기 (카카오맵 장소 페이지에서)

같은 사이트 안의 숨은 iframe 으로 장소 페이지를 하나씩 열어 메뉴 이름과 가격을 읽는다. 탭이 뒤로 가면 매우 느려지므로 이 탭을 앞에 둔다.

```js
await new Promise(r=>setTimeout(r,2500));
const ids=((location.hash.match(/q=([\d,]+)/)||[])[1]||'').split(',').filter(Boolean);
localStorage.setItem('mj_q', ids.join(',')); localStorage.removeItem('mj_res'); history.replaceState(null,'',location.pathname);
window.__load=(id)=>new Promise(res=>{ const f=document.createElement('iframe'); f.style.cssText='position:fixed;left:-3000px;top:0;width:420px;height:900px;border:0'; f.src='/'+id+'#menuInfo'; document.body.appendChild(f); let n=0, seen=0; const t=setInterval(()=>{ n++; let d=null; try{ d=f.contentDocument; }catch(e){} const txt=d&&d.body?d.body.innerText:''; if(!seen && /장소 카테고리/.test(txt)) seen=n; const m=d?[...d.querySelectorAll('[class*=menu] li, .list_goods li')].map(e=>{const k=e.innerText.replace(/\s+/g,' ').match(/^(.*?)(\d[\d,]*)원/); return k?[k[1].replace(/사장님 추천 |AI 추천 |대표 /g,'').trim(), +k[2].replace(/,/g,'')]:null}).filter(Boolean):[]; if(m.length || (seen && n>=seen+5) || n>=20){ clearInterval(t); const title=d?d.title.split('|')[0].trim():''; const cat=(txt.match(/장소 카테고리\s*\n\s*(.+)/)||[])[1]||''; f.remove(); res({n:title,c:cat,m:m.slice(0,8),blocked:/로봇|비정상|captcha/i.test(txt)}); } }, 400); });
window.__res={}; window.__busy={}; window.__stop=false; window.__blocked=0; window.__doneW=0;
const worker=async(order)=>{ for(const id of order){ if(window.__stop) break; if(window.__res[id]||window.__busy[id]) continue; window.__busy[id]=1; let r; try{ r=await window.__load(id); }catch(e){ r={n:'',c:'',m:[]}; } if(r.blocked){ window.__blocked++; if(window.__blocked>=3){ window.__stop=true; break; } } window.__res[id]={n:r.n,c:r.c,m:r.m}; await new Promise(r=>setTimeout(r,1300)); } window.__doneW++; };
const h=Math.floor(ids.length/2);
worker(ids); worker(ids.slice().reverse()); worker(ids.slice(h).concat(ids.slice(0,h)));
'started '+ids.length
```

진행 확인: `JSON.stringify({done:Object.keys(window.__res).length, workersDone:window.__doneW, stop:window.__stop, blocked:window.__blocked})`.
`workersDone` 이 3 이면 끝이다(2026-12 에는 30~50분). `stop` 이 true 면 차단된 것이니 멈추고 알린다.
처음 3~4곳은 `await window.__load(id)` 로 따로 불러 메뉴가 제대로 읽히는지 먼저 본다(카카오맵 화면 구조가 바뀌면 선택자를 고쳐야 한다).

## 3. 1인 금액 정하기

아래 함수가 한 곳을 가격표 한 줄(`장소번호|1인 금액|메뉴 가격;메뉴 가격|나눠 계산 표시`)로 만든다.

- 술·음료·공깃밥·사리 같은 곁들임은 뺀다.
- 고깃집은 대표 고기 1인분, 나머지는 앞쪽 메뉴 3개의 가운데 값(3개가 안 되면 첫 메뉴).
- 여럿이 먹는 메뉴는 인원수로 나눈다: "N인" 표기, (소)2·(중)3·(대)4, 피자·치킨 2, 3만 원 이상 찜·전골·회 등은 값에 따라 2~4.

```js
window.__line=(id,r)=>{
 const DR=/(소주|맥주|음료|콜라|사이다|막걸리|공기밥|공깃밥|사리|추가|주류|하이볼|와인|청하|토핑|소스|포장|곱빼기|생수|탄산|에이드|커피|아메리카노|라떼|주스|쥬스|햇반|백세주|매화수|참이슬|처음처럼|카스|테라|진로|켈리|복분자|청주|사케|위스키|보틀|글라스|후라이|공기$|^밥$|스프라이트|환타|제로|병$|잔$|생맥|칵테일|어린이|아동|키즈|초등|미취학|유아|반찬|김치$|단무지|상차림|셋팅|세팅비)/;
 const cat=r.c||'';
 let it=r.m.filter(x=>x[1]>=3000&&x[1]<=300000&&!DR.test(x[0]));
 if(!it.length) it=r.m.filter(x=>x[1]>=1500&&x[1]<=300000&&!DR.test(x[0]));
 if(!it.length) return null;
 const SH=/(찜|전골|탕$|탕\s|족발|보쌈|회$|회\s|회\(|사시미|모둠|모듬|플래터|한판|통닭|치킨|닭갈비|샤브|스키야키|감자탕|해물|아구|아귀|낙지|조개|수육|탕수육|깐풍|유린|양장피|팔보채|라조|누룽지탕|세트|SET|set|파전|두루치기|곱창|막창|대창|닭도리|닭볶음|백숙|오리|마리|스페셜|무침|연포)/;
 const SHC=/(회|횟집|해물|조개|아구|찜|전골|족발|보쌈|닭요리|오리|치킨|닭갈비|감자탕|매운탕)/;
 const tier=pr=>pr>=60000?4:pr>=45000?3:2;
 const serv=(nm,pr)=>{ let m; if(/1\s*인/.test(nm)||(/인분/.test(nm)&&!/[2-9]\s*인분/.test(nm))) return 1;
  if((m=nm.match(/(\d{2,4})\s*g/i))) return +m[1]>=350?2:1;
  if((m=nm.match(/([2-9])\s*[~\-]\s*([2-9])\s*인/))) return (+m[1]+ +m[2])/2;
  if((m=nm.match(/([2-9])\s*인/))) return +m[1];
  if(/커플/.test(nm)) return 2;
  if(/반마리|정식|오마카세|코스/.test(nm)) return 1;
  if(/피자/.test(nm+cat)&&pr>=9000) return 2;
  if(pr>=22000){ if(/특대/.test(nm)) return 5; if(/[\(\[\s](대|大|L)[\)\]]?$|\((대|大)\)/.test(nm)) return 4; if(/[\(\[\s](중|中|M)[\)\]]?$|\((중|中)\)/.test(nm)) return 3; if(/[\(\[\s](소|小|S)[\)\]]?$|\((소|小)\)/.test(nm)) return 2; }
  if(/(치킨|통닭)/.test(cat)&&pr>=16000) return 2;
  if(/한\s*마리|1\s*마리/.test(nm)&&pr>=16000) return tier(pr);
  if(pr>=30000&&(SH.test(nm)||SHC.test(cat))) return tier(pr);
  return 1; };
 const MC=/(갈비|삼겹살|육류|고기|곱창|막창|장어|양꼬치|소고기|한우|돼지|숯불|구이|오리)/, MW=/(갈비|삼겹|목살|등심|안심|살치|갈매기|항정|가브리|차돌|한우|생고기|구이|로스|곱창|막창|대창|양꼬치|장어|특수부위|모듬|모둠|오겹|껍데기|닭발|주물럭|불고기)/;
 let p, fl='', show; const pp=x=>x[1]/serv(x[0],x[1]);
 if(MC.test(cat)){ const top=it.slice(0,6); const f=top.find(x=>MW.test(x[0])&&!/(탕$|찌개|냉면|국수|밥$|죽$)/.test(x[0]))||top.slice().sort((a,b)=>pp(b)-pp(a))[0]; p=pp(f); if(serv(f[0],f[1])>1) fl='1'; show=[f].concat(it.filter(x=>x!==f)).slice(0,3); }
 else { const top=it.slice(0,3); const v=top.map(pp).sort((a,b)=>a-b); p=top.length<3?pp(top[0]):v[1]; if(top.some(x=>serv(x[0],x[1])>1)) fl='1'; show=top; }
 p=Math.round(p/100)*100;
 const nm=s=>s.replace(/[|;\n"\\`$]/g,' ').replace(/\s+/g,' ').trim().slice(0,16).trim();
 return (id+'|'+p+'|'+show.slice(0,2).map(x=>nm(x[0])+' '+x[1]).join(';')+'|'+fl).replace(/\|$/,''); };
const r=window.__res;
window.__L=Object.keys(r).sort((a,b)=>a-b).map(i=>window.__line(i,r[i])).filter(Boolean).filter(l=>{const p=+l.split('|')[1]; return p>=1500&&p<=200000;});
window.__L.length
```

## 4. 줄을 작업 공간으로 옮기기

브라우저에서 작업 공간으로 파일을 바로 보낼 길이 없어서, 176줄씩 화면에 찍어 그대로 파일(`p1.txt`, `p2.txt` …)에 옮겨 적고 검산값으로 확인한다.

```js
const c=window.__L.slice(0,176);   // 다음은 slice(176,352) …
const cs=a=>({n:a.length, idsum:a.reduce((s,l)=>(s+ +l.split('|')[0])%1000000007,0), psum:a.reduce((s,l)=>s+ +l.split('|')[1],0), len:a.join('\n').length});
JSON.stringify(cs(c))+'\n'+c.join('\n')
```

옮겨 적은 파일마다 줄 수, 장소번호 합(1000000007 로 나눈 나머지), 금액 합, 글자 수(UTF-16 단위)가 같은지 확인한다.

## 5. 눈으로 보고 고치기

옮겨 적으면서 값이 이상한 줄을 찾는다. 2026-12 에 고친 유형:

- **빼기**: 접시당(회전초밥)·꼬치 한 개·100g 당(마라샹궈) 값만 있는 곳, 술만 등록된 바, 메뉴 이름이 깨진 곳.
- **고치기**(2026-12 조사 뒤 위 함수에 '정식·코스·오마카세는 1인' 규칙을 넣었으니 다음부터는 줄어든다): 1인 코스·오마카세인데 여럿이 먹는 메뉴로 잘못 나뉜 곳(값을 코스 1인 값으로), "1.5인분"·"1kg" 처럼 함수가 못 읽은 표기.

`tools/build_prices.py` 맨 위의 `DROP`, `FIX` 를 이번 조사에 맞게 바꾼 뒤 실행하면 `prices.js` 가 만들어진다. `PRICE_AT` 은 조사한 달로 바뀐다.

```
python3 tools/build_prices.py p1.txt p2.txt p3.txt p4.txt
node --check prices.js
```

`PRICE_AT` 이 `data.js` 의 `PXAT`('2026년 12월')와 다르면, `data.js` 에 손으로 적어 둔 과천 양식 35곳보다 가격표 값이 우선한다(다시 조사한 값이 더 새 값이므로).

## 6. 올리기

1. `sw.js` 의 `CACHE` 이름 숫자를 하나 올린다(예: `matjip-shell-v19` → `v20`).
2. 이전 `prices.js` 와 견줘 줄 수가 크게 줄지 않았는지(±15% 안), 금액이 크게 달라진 곳이 지나치게 많지 않은지 본다. 이상하면 올리지 말고 알린다.
3. 커밋하고 `main` 에 올린다. GitHub Pages 반영까지 1~2분.
4. `https://vangvangva7-droid.github.io/matjip/` 에서 과천시·평촌에 금액 상한을 걸어 가격이 붙는지 확인한다.
5. 사용자에게 한국어로 알린다: 확인한 곳 수, 가격이 들어간 곳 수, 지난번보다 값이 바뀐 곳 수, 뺀 곳과 이유.
