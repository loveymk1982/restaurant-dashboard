#!/usr/bin/env python3
"""한국관광공사 TourAPI(국문 관광정보 서비스) 음식점 전국 동기화.

- 환경변수 TOUR_API_KEY(공공데이터포털 인증키, 디코딩 키 권장)로
  areaBasedList2(contentTypeId=39 음식점)를 지역(areaCode)별로 받아
  data/regions/<code>.json 과 data/regions/index.json 으로 저장한다.
- 키는 코드·저장소에 넣지 않는다. GitHub Actions에서는 secrets.TOUR_API_KEY 사용.
- TourAPI에는 평점·리뷰·메뉴·영업시간이 없으므로 해당 필드는 비워 두고
  화면에서 '미확인'으로 표시한다. 없는 정보를 지어내지 않는다.

사용법:
  TOUR_API_KEY=... python3 scripts/sync_tourapi.py [--out data/regions]
"""
from __future__ import annotations

import argparse
import shutil
import tempfile
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.error
import urllib.request
from datetime import date
from pathlib import Path

API_URL = "https://apis.data.go.kr/B551011/KorService2/areaBasedList2"

# TourAPI areaCode → 화면 지역명 (기존 큐레이션 데이터의 지역 표기와 맞춤)
AREA_NAMES = {
    "1": "서울", "2": "인천", "3": "대전", "4": "대구", "5": "광주",
    "6": "부산", "7": "울산", "8": "세종", "31": "경기", "32": "강원",
    "33": "충청", "34": "충청", "35": "경상", "36": "경상", "37": "전라",
    "38": "전라", "39": "제주",
}

DONG_RE = re.compile(r"([가-힣0-9]+(?:동|읍|면|리))(?=\s|$)")


def extract_dong(addr: str) -> str:
    """주소에서 동/읍/면/리 토큰을 뽑는다. 없으면 빈 문자열."""
    m = DONG_RE.search(addr or "")
    return m.group(1) if m else ""


def to_place(item: dict, area_code: str) -> dict | None:
    """TourAPI item 1건을 화면 데이터 스키마(data/places.json 항목)로 변환."""
    name = (item.get("title") or "").strip()
    try:
        lng = float(item.get("mapx") or 0)
        lat = float(item.get("mapy") or 0)
    except (TypeError, ValueError):
        return None
    if not name or not lat or not lng:
        return None
    addr = " ".join(x for x in [(item.get("addr1") or "").strip(),
                                 (item.get("addr2") or "").strip()] if x)
    return {
        "n": name,
        "r": AREA_NAMES.get(area_code, ""),
        "l": extract_dong(addr),
        "a": addr,
        "p": (item.get("tel") or "").strip(),
        "c": "음식점",
        "lat": lat,
        "lng": lng,
        "pr": None,
        "rt": None,
        "rv": None,
        "h": [],
        "m": [],
        "img": (item.get("firstimage") or "").strip(),
        "src": "tourapi",
        "cid": str(item.get("contentid") or ""),
    }


class TourAPIError(RuntimeError):
    pass


def parse_response(payload: dict, area_code: str) -> tuple[list[dict], int, int]:
    """areaBasedList2 JSON 응답 → (장소 목록, totalCount, 원본 건수).

    resultCode가 정상(0000)이 아니면 예외를 던진다. 호출자는 이 경우
    기존 JSON을 건드리지 않아야 한다(실패 시 이전 데이터 유지).
    """
    resp = payload.get("response") or {}
    header = resp.get("header") or {}
    code = str(header.get("resultCode") or "")
    if code and code != "0000":
        raise TourAPIError(f"TourAPI 오류 {code}: {header.get('resultMsg') or ''}")
    body = resp.get("body") or {}
    total = int(body.get("totalCount") or 0)
    items = (body.get("items") or {}).get("item") or []
    if isinstance(items, dict):
        items = [items]
    places = [p for p in (to_place(it, area_code) for it in items) if p]
    return places, total, len(items)


def fetch_page(key: str, area_code: str, page: int, rows: int = 1000) -> dict:
    params = {
        "serviceKey": urllib.parse.unquote(key),  # 인코딩 키를 넣어도 이중 인코딩 방지
        "MobileOS": "ETC",
        "MobileApp": "issueandpick",
        "_type": "json",
        "contentTypeId": "39",
        "areaCode": area_code,
        "numOfRows": str(rows),
        "pageNo": str(page),
        "arrange": "A",
    }
    url = API_URL + "?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"User-Agent": "issueandpick-restaurant-sync"})
    last = None
    for attempt in range(5):
        try:
            with urllib.request.urlopen(req, timeout=90) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
            last = e
            if attempt < 4:
                time.sleep(2 ** attempt * 3)
    raise last


def fetch_area(key: str, area_code: str, fetch=fetch_page) -> list[dict]:
    places, total, fetched = [], None, 0
    page = 1
    while total is None or fetched < total:
        got, total, raw = parse_response(fetch(key, area_code, page), area_code)
        if not raw:
            break
        fetched += raw
        places.extend(got)
        page += 1
        time.sleep(0.2)  # 공공 API 예의상 간격
    if total and fetched < total:
        raise TourAPIError(f"지역 {area_code}: {fetched}/{total}건만 받아 중단(이전 데이터 유지)")
    # contentid 기준 중복 제거
    seen, out = set(), []
    for p in places:
        k = p["cid"] or (p["n"], round(p["lat"], 5), round(p["lng"], 5))
        if k in seen:
            continue
        seen.add(k)
        out.append(p)
    return out


def write_regions(out_dir: Path, by_area: dict[str, list[dict]], asof: str) -> dict:
    """임시 폴더에 전부 쓴 뒤 한 번에 교체한다. 중간 실패 시 이전 JSON 유지."""
    empty = [c for c, v in by_area.items() if not v]
    if empty:
        raise TourAPIError(f"빈 지역 {empty} — 이전 데이터 유지하고 중단")
    out_dir.parent.mkdir(parents=True, exist_ok=True)
    tmp = Path(tempfile.mkdtemp(prefix=".regions-", dir=out_dir.parent))
    try:
        regions = []
        for code in sorted(by_area, key=int):
            places = by_area[code]
            fname = f"{code}.json"
            (tmp / fname).write_text(
                json.dumps({"asof": asof, "source": "한국관광공사 TourAPI 국문 관광정보 서비스",
                            "area": code, "places": places}, ensure_ascii=False),
                encoding="utf-8")
            regions.append({"code": code, "name": AREA_NAMES.get(code, code),
                            "file": fname, "count": len(places)})
        manifest = {"asof": asof, "source": "한국관광공사 TourAPI 국문 관광정보 서비스",
                    "total": sum(r["count"] for r in regions), "regions": regions}
        (tmp / "index.json").write_text(
            json.dumps(manifest, ensure_ascii=False, indent=1), encoding="utf-8")
        backup = out_dir.with_name(out_dir.name + ".bak")
        if backup.exists():
            shutil.rmtree(backup)
        if out_dir.exists():
            out_dir.rename(backup)
        try:
            tmp.rename(out_dir)
        except Exception:
            if backup.exists() and not out_dir.exists():
                backup.rename(out_dir)
            raise
        if backup.exists():
            shutil.rmtree(backup)
        return manifest
    finally:
        if tmp.exists():
            shutil.rmtree(tmp)

def load_existing_region(out_dir: Path, area_code: str) -> list[dict]:
    """기존에 저장된 지역 JSON(data/regions/<code>.json)에서 장소 목록을 읽는다. 없으면 빈 리스트."""
    path = out_dir / f"{area_code}.json"
    if not path.exists():
        return []
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        places = data.get("places")
        return places if isinstance(places, list) else []
    except Exception:  # noqa: BLE001
        return []


def sync_all_areas(
    key: str,
    out_dir: Path,
    areas: dict[str, str] | None = None,
    fetch=fetch_page,
) -> tuple[dict[str, list[dict]], list[str]]:
    """전국 지역을 순회 동기화한다.

    - 개별 지역이 0건을 반환하거나 일시 오류가 나면 기존 지역 JSON이 있을 때 해당 지역만 기존 데이터로 유지한다.
    - 단, 신규 성공 지역이 전체의 절반 미만이면 API 키 오류·전체 장애로 간주해 예외를 던져 전체 데이터를 보호한다.
    """
    target_areas = areas or AREA_NAMES
    by_area: dict[str, list[dict]] = {}
    fallback_areas: list[str] = []
    fresh_ok = 0

    for code, name in target_areas.items():
        err_reason = ""
        got: list[dict] = []
        try:
            got = fetch_area(key, code, fetch=fetch)
            if not got:
                err_reason = "0건 반환"
        except Exception as exc:  # noqa: BLE001
            err_reason = str(exc)

        if got:
            by_area[code] = got
            fresh_ok += 1
            print(code, name, len(got))
            continue

        prev = load_existing_region(out_dir, code)
        if prev:
            by_area[code] = prev
            fallback_areas.append(code)
            print(f"[WARN] {code} {name}: {err_reason} → 기존 데이터 {len(prev)}건 유지", file=sys.stderr)
        else:
            raise TourAPIError(f"지역 {code}({name}) 실패({err_reason}) 및 기존 백업 없음")

    min_fresh = max(1, (len(target_areas) + 1) // 2)
    if fresh_ok < min_fresh:
        raise TourAPIError(
            f"신규 성공 지역 부족({fresh_ok}/{len(target_areas)}, 폴백 {fallback_areas}) — 전체 장애로 판단해 중단"
        )
    return by_area, fallback_areas


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="data/regions")
    args = ap.parse_args()
    key = os.environ.get("TOUR_API_KEY", "").strip()
    if not key:
        print("TOUR_API_KEY 환경변수가 없습니다. 공공데이터포털에서 키를 발급해 설정하세요.",
              file=sys.stderr)
        return 2
    out_dir = Path(args.out)
    # 전부 받아 검증한 뒤에만 쓴다 — 개별 지역 0건/오류는 기존 지역 유지, 전체 장애 시 이전 JSON 보존
    try:
        by_area, fallback_areas = sync_all_areas(key, out_dir)
        manifest = write_regions(out_dir, by_area, date.today().isoformat())
    except Exception as e:  # noqa: BLE001 - 실패 사유만 알리고 기존 데이터 보존
        print(f"동기화 실패, 이전 데이터 유지: {e}", file=sys.stderr)
        return 1
    if fallback_areas:
        print("fallback_preserved", ",".join(fallback_areas))
    print("total", manifest["total"])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
