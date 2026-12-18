/* 이슈앤픽 맛집 검색 — 정적 앱(GitHub Pages 호스팅 → 블로그 글에 iframe).
   데이터: data/places.json (사진·평점·메뉴는 확인된 것만, 미확인은 '미확인'으로 표시).
   거리·시간은 기준 동네에서 '직선거리 × 1.73분/km'로 계산한 추정값이다(지도 API 키 없음). */
(function () {
  "use strict";
  var MIN_PER_KM = 1.73;
  var DATA = [], DONGS = null, dongsLoading = null, IMG_BASE = "", CURATED = 0, base = { label: "시흥 배곧동", lat: 37.37243219, lng: 126.72450135 };
  var band = "all", textQ = "";
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function hav(a, b, c, d) {
    var R = 6371, p = Math.PI / 180;
    var x = Math.sin((c - a) * p / 2), y = Math.sin((d - b) * p / 2);
    var h = x * x + Math.cos(a * p) * Math.cos(c * p) * y * y;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function drive(r) { var km = hav(base.lat, base.lng, r.lat, r.lng); return { km: km, min: Math.round(km * MIN_PER_KM) }; }
  function price(pr) { return pr ? new Array(pr + 1).join("₩") : "가격대 미확인"; }
  function fmtTime(t) { return t.slice(0, 2) + ":" + t.slice(2); }
  function todayHours(r) {
    var idx = (new Date().getDay() + 6) % 7, h = r.h && r.h[idx];
    if (!h) return "오늘 영업시간 미확인";
    return "오늘 " + fmtTime(h[0]) + "–" + fmtTime(h[1]);
  }
  function naverUrl(r) { return "https://map.naver.com/p/search/" + encodeURIComponent(r.n + " " + (r.l || r.r)); }
  function kakaoUrl(r) { return "https://map.kakao.com/link/to/" + encodeURIComponent(r.n) + "," + r.lat + "," + r.lng; }
  function matchesText(r, q) {
    if (!q) return true;
    var hay = (r.n + " " + r.r + " " + (r.l || "") + " " + (r.a || "") + " " + r.c + " " + (r.m || []).join(" ")).toLowerCase();
    return q.toLowerCase().split(/\s+/).every(function (w) { return hay.indexOf(w) >= 0; });
  }

  function render() {
    var counts = { all: DATA.length, "30": 0, "60": 0, far: 0 };
    DATA.forEach(function (r) { var m = drive(r).min; if (m <= 30) counts["30"]++; if (m <= 60) counts["60"]++; else counts.far++; });
    $("cAll").textContent = counts.all + "곳"; $("c30").textContent = counts["30"] + "곳";
    $("c60").textContent = counts["60"] + "곳"; $("cFar").textContent = counts.far + "곳";
    $("baseLabel").textContent = base.label;
    var reg = $("region").value, cui = $("cuisine").value, sort = $("sort").value;
    var list = DATA.filter(function (r) {
      var m = drive(r).min;
      if (band === "30" && m > 30) return false;
      if (band === "60" && m > 60) return false;
      if (band === "far" && m <= 60) return false;
      if (reg && r.r !== reg) return false;
      if (cui && r.c !== cui) return false;
      return matchesText(r, textQ);
    });
    list.sort(function (a, b) {
      if (sort === "rate") return (b.rt || -1) - (a.rt || -1) || drive(a).km - drive(b).km;
      if (sort === "review") return (b.rv || -1) - (a.rv || -1) || drive(a).km - drive(b).km;
      return drive(a).km - drive(b).km || (a.src === "tourapi") - (b.src === "tourapi");
    });
    var totalList = list.length;
    if (list.length > 120) list = list.slice(0, 120);
    var bandLabel = { all: "전체", "30": "차로 30분 이내", "60": "차로 1시간 이내", far: "1시간 넘는 전국" }[band];
    $("count").innerHTML = "<b>" + esc(base.label) + "</b> 기준 · " + bandLabel + " · <b>" + list.length + "곳</b>" +
      (textQ ? " · ‘" + esc(textQ) + "’ 검색 결과" : "") +
      (totalList > list.length ? " · 가까운 " + list.length + "곳만 표시" : "");
    $("empty").hidden = list.length > 0;
    $("grid").innerHTML = list.map(function (r) {
      var d = drive(r);
      var dist = d.min <= 60 ? ("약 " + d.min + "분 · " + d.km.toFixed(0) + "km") : (d.km.toFixed(0) + "km");
      var rate = r.rt ? ("★ " + r.rt.toFixed(1) + (r.rv ? " (" + r.rv.toLocaleString() + ")" : "")) : "평점 미확인";
      var nophoto = '<div class="nophoto"><span class="big">' + esc(r.c) + '</span><span class="small">사진 미확인</span></div>';
      var imgUrl = r.img ? (/^https?:\/\//.test(r.img) ? r.img : IMG_BASE + r.img) : "";
      var photo = imgUrl ? '<img src="' + esc(imgUrl) + '" alt="' + esc(r.n) + ' 사진" loading="lazy">' : nophoto;
      var menus = (r.m && r.m.length)
        ? r.m.map(function (m) { return '<span class="menu">' + esc(m) + "</span>"; }).join("")
        : '<span class="menu none">대표 메뉴 미확인</span>';
      return '<article class="card"><div class="ph">' + photo +
        '<span class="badge dist">' + dist + "</span>" +
        '<span class="badge rate' + (r.rt ? "" : " none") + '">' + rate + "</span>" +
        '<div class="shade"><h2>' + esc(r.n) + '</h2><div class="meta">' + esc(r.r) + (r.l ? " · " + esc(r.l) : "") + " · " + esc(r.c) + " · " + price(r.pr) + "</div></div></div>" +
        '<div class="body"><div class="menus">' + menus + "</div>" +
        '<div class="info"><div><span class="lab">주소</span>' + esc(r.a || "미확인") + "</div>" +
        '<div><span class="lab">영업</span>' + todayHours(r) + (r.p ? " · " + esc(r.p) : "") + "</div></div>" +
        '<div class="links"><a class="a-naver" target="_blank" rel="noopener" href="' + naverUrl(r) + '">네이버지도</a>' +
        '<a class="a-kakao" target="_blank" rel="noopener" href="' + kakaoUrl(r) + '">카카오맵 길찾기</a></div></div></article>';
    }).join("");
  }

  function normDong(s) { return s.replace(/\d+/g, "").replace(/\s+/g, ""); }
  function findDong(q) {
    var nq = normDong(q);
    if (nq.length < 2) return null;
    var hits = DATA.filter(function (r) { return normDong(r.l || "") === nq || normDong(r.a || "").indexOf(nq) >= 0; });
    if (!hits.length) return null;
    var lat = 0, lng = 0;
    hits.forEach(function (r) { lat += r.lat; lng += r.lng; });
    return { label: q, region: hits[0].r, lat: lat / hits.length, lng: lng / hits.length, count: hits.length };
  }
  function setBand(b) {
    band = b;
    document.querySelectorAll(".pill").forEach(function (p) { p.setAttribute("aria-pressed", p.dataset.band === b ? "true" : "false"); });
  }
  function fill(id, values) {
    values.forEach(function (x) { var o = document.createElement("option"); o.value = x; o.textContent = x; $(id).appendChild(o); });
  }
  function uniq(key) { var out = []; DATA.forEach(function (r) { if (out.indexOf(r[key]) < 0) out.push(r[key]); }); return out; }

  /* 동네 좌표표(법정동 5천여 곳)는 처음 검색할 때 한 번만 불러온다. 못 불러와도 맛집 주소 기반 검색은 동작 */
  function loadDongs() {
    if (DONGS) return Promise.resolve(DONGS);
    if (!dongsLoading) {
      dongsLoading = fetch("data/dongs.json").then(function (r) { if (!r.ok) throw 0; return r.json(); })
        .then(function (j) { DONGS = j; return j; }).catch(function () { dongsLoading = null; return []; });
    }
    return dongsLoading;
  }
  function useBase(b, label) {
    base = { label: label || b.label, lat: b.lat, lng: b.lng };
    textQ = ""; $("q").value = ""; setBand("60"); $("choices").hidden = true; $("choices").innerHTML = "";
    $("notice").textContent = base.label + " 기준으로 바꿨어요. 차로 1시간 이내 맛집부터 보여드립니다.";
    render();
  }
  function search() {
    var q = $("q").value.trim();
    $("choices").hidden = true;
    if (!q) { textQ = ""; render(); return; }
    loadDongs().then(function (dongs) {
      var res = window.IPResolve.resolve(dongs, q, 8);
      var words = q.split(/\s+/), place = findDong(words[words.length - 1]);   /* 좌표표에 없는 동(예: 서울 명동)은 등록된 맛집 주소로 */
      if (place) place.label = q;
      if (res.status === "ok") { useBase(res.base); return; }
      if (res.status === "many" && place && words.length === 1) {
        res.options.unshift({ label: place.region + " " + q + " (등록 맛집 기준)", sido: "", lat: place.lat, lng: place.lng });
      }
      if (res.status === "many") {
        textQ = ""; render();
        $("notice").textContent = "‘" + q + "’ 동네가 " + res.total + "곳 있어요. 시·구를 골라 주세요(또는 ‘시흥 배곧동’처럼 시·구를 앞에 쓰세요).";
        $("choices").innerHTML = res.options.map(function (o, i) { return '<button type="button" class="chip" data-i="' + i + '">' + esc((o.sido ? o.sido + " " : "") + o.label) + "</button>"; }).join("");
        $("choices").hidden = false;
        $("choices").onclick = function (ev) {
          var t = ev.target; if (t && t.dataset && t.dataset.i != null) useBase(res.options[+t.dataset.i]);
        };
        return;
      }
      if (place) {
        useBase(place);
      } else {
        textQ = q; setBand("all");
        $("notice").textContent = "‘" + q + "’ 동네를 찾지 못해, 맛집 이름·메뉴로 검색한 결과예요(동 이름만 써 보세요. 예: 배곧동). 기준 동네는 " + base.label + " 그대로입니다.";
        render();
      }
    });
  }

  function wire() {
    $("searchForm").addEventListener("submit", function (e) { e.preventDefault(); search(); });
    $("q").addEventListener("input", function () { if (!$("q").value.trim()) { textQ = ""; render(); } });
    document.querySelectorAll(".chip").forEach(function (ch) {
      ch.addEventListener("click", function () { $("q").value = ch.dataset.dong; $("searchForm").dispatchEvent(new Event("submit", { cancelable: true })); });
    });
    document.querySelectorAll(".pill").forEach(function (p) { p.addEventListener("click", function () { setBand(p.dataset.band); render(); }); });
    ["region", "cuisine", "sort"].forEach(function (id) { $(id).addEventListener("change", render); });
    /* 사진 주소가 깨지면(원본 서버 문제) 지어내지 않고 '사진 미확인'으로 대체 */
    $("grid").addEventListener("error", function (e) {
      var t = e.target;
      if (t && t.tagName === "IMG") {
        var d = document.createElement("div"); d.className = "nophoto";
        d.innerHTML = '<span class="big">' + esc(t.alt.replace(/ 사진$/, "")) + '</span><span class="small">사진 미확인</span>';
        t.parentNode.replaceChild(d, t);
      }
    }, true);
  }

  function keyOf(r) { return r.n.replace(/\s+/g, "") + "|" + r.lat.toFixed(3) + "|" + r.lng.toFixed(3); }
  function mergePlaces(extra) {
    var seen = {};
    DATA.forEach(function (r) { seen[keyOf(r)] = 1; });
    extra.forEach(function (r) { if (!seen[keyOf(r)]) { seen[keyOf(r)] = 1; DATA.push(r); } });
  }
  function refreshMeta() {
    var withPhoto = DATA.filter(function (r) { return r.img; }).length;
    var withRate = DATA.filter(function (r) { return r.rt; }).length;
    var withMenu = DATA.filter(function (r) { return r.m && r.m.length; }).length;
    $("sub").innerHTML = "동네에서 찾거나, 여행하면서 볼 수 있게 정리한 맛집 " + DATA.length.toLocaleString() + "곳입니다.<br>기준 동네를 바꾸면 차로 30분·1시간 이내 맛집이 다시 계산돼요.";
    $("foot").innerHTML = "거리와 운전 시간은 기준 동네에서 직선거리로 계산한 추정값이라 실제 길찾기와 다를 수 있습니다.<br>" +
      "동네 좌표: 행정안전부 법정동 코드·국토지리정보원 브이월드 경계 중심점(공공누리 제1유형, swuhalee/korea-regions-with-coords 가공)이며 동 전체의 대략적 중심입니다.<br>" +
      "확인된 맛집 " + CURATED + "곳은 사진·평점·대표 메뉴까지 정리했고, 전국 맛집 기본 정보(이름·주소·좌표·전화·사진)는 한국관광공사 TourAPI 국문 관광정보 서비스에서 가져옵니다. " +
      "확인되지 않은 항목은 ‘미확인’으로 표시했습니다. 전체 " + DATA.length.toLocaleString() + "곳 중 사진이 확인된 곳 " + withPhoto.toLocaleString() +
      "곳, 평점 " + withRate + "곳, 대표 메뉴 " + withMenu + "곳이며, 없는 정보를 임의로 채우지 않았어요.";
    ["region", "cuisine"].forEach(function (id) {
      var sel = $(id), cur = sel.value;
      while (sel.options.length > 1) sel.remove(1);
      fill(id, uniq(id === "region" ? "r" : "c").filter(Boolean).sort());
      sel.value = cur;
    });
  }
  function loadRegions() {
    /* 전국 데이터(data/regions/)가 있으면 병합, 없거나 비어 있으면 큐레이션만으로 동작 */
    return fetch("data/regions/index.json", { cache: "no-cache" })
      .then(function (r) { if (!r.ok) throw 0; return r.json(); })
      .then(function (man) {
        return Promise.all((man.regions || []).map(function (rg) {
          return fetch("data/regions/" + rg.file, { cache: "no-cache" })
            .then(function (r) { return r.ok ? r.json() : { places: [] }; })
            .then(function (j) { mergePlaces(j.places || []); })
            .catch(function () {});
        }));
      })
      .then(function () { refreshMeta(); render(); })
      .catch(function () {});
  }
  function init(j) {
    DATA = j.places || []; IMG_BASE = j.img_base || ""; CURATED = DATA.length;
    refreshMeta();
    wire(); render();
    loadRegions();
  }

  fetch("data/places.json", { cache: "no-cache" }).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(init).catch(function () {
    $("count").textContent = "맛집 데이터를 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.";
  });
})();
