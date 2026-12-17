/* 동네 이름 → 기준 좌표 변환 (지도 API·키 없음).
   dongs: [이름, 시군구, 시도 약칭, 위도, 경도] 배열(data/dongs.json, 법정동 읍·면·동 중심점).
   - 숫자·공백 제거: '배곧1동'·'배곧2동'·'배곧 동' → '배곧동'. 'ㅇㅇ'만 쓰면(배곧) '동'을 붙여서도 찾는다.
   - 앞 단어는 지역 힌트: '시흥 배곧동', '인천 부평동'.
   - 같은 이름이 여러 시군구에 있으면(중앙동 등) 고르게 한다. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.IPResolve = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  function norm(s) { return String(s || "").replace(/[\s·.\-]/g, "").replace(/\d+/g, ""); }
  function stripAdmin(h) { return h.replace(/(특별자치도|특별자치시|특별시|광역시|도)$/, ""); }

  function resolve(dongs, query, maxChoices) {
    var tokens = String(query || "").trim().split(/\s+/).filter(Boolean);
    if (!tokens.length) return { status: "none" };
    var typed = tokens[tokens.length - 1], hints = tokens.slice(0, -1);
    var key = norm(typed);
    if (key.length < 2) return { status: "none" };
    var alt = /[동읍면가]$/.test(key) ? null : key + "동";
    var groups = {}, order = [];
    for (var i = 0; i < dongs.length; i++) {
      var d = dongs[i], k = norm(d[0]);
      if (k !== key && k !== alt) continue;
      var hay = d[2] + d[1];
      var ok = hints.every(function (h) { var n = norm(h); return hay.indexOf(n) >= 0 || hay.indexOf(stripAdmin(n)) >= 0; });
      if (!ok) continue;
      var gk = d[2] + "|" + d[1];
      if (!groups[gk]) { groups[gk] = { sido: d[2], sigungu: d[1], name: d[0], lat: 0, lng: 0, n: 0 }; order.push(gk); }
      groups[gk].lat += d[3]; groups[gk].lng += d[4]; groups[gk].n++;
    }
    var list = order.map(function (g) {
      var x = groups[g];
      return { label: (x.sigungu || x.sido) + " " + x.name, sido: x.sido, lat: x.lat / x.n, lng: x.lng / x.n };
    });
    if (!list.length) return { status: "none" };
    if (list.length === 1) return { status: "ok", base: list[0] };
    return { status: "many", options: list.slice(0, maxChoices || 8), total: list.length };
  }
  return { resolve: resolve, norm: norm };
});
