#!/usr/bin/env python3
"""sync_tourapi 파싱·저장 로직 테스트 (실제 API 호출 없음, 샘플 픽스처 사용).

실행: python3 scripts/test_sync_tourapi.py
"""
import json
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import sync_tourapi as s

SAMPLE = {
    "response": {"header": {"resultCode": "0000", "resultMsg": "OK"},
                 "body": {"numOfRows": 1000, "pageNo": 1, "totalCount": 3,
                          "items": {"item": [
                              {"contentid": "111", "title": "공화춘",
                               "addr1": "인천광역시 중구 북성동 차이나타운로 43",
                               "addr2": "", "tel": "032-000-0000",
                               "mapx": "126.618", "mapy": "37.476",
                               "firstimage": "https://example.com/a.jpg"},
                              {"contentid": "222", "title": "좌표없는집",
                               "addr1": "서울특별시 중구 명동 1", "mapx": "", "mapy": ""},
                              {"contentid": "333", "title": "성심당",
                               "addr1": "대전광역시 중구 은행동 대종로480번길 15",
                               "addr2": "1층", "tel": "", "mapx": "127.427", "mapy": "36.327",
                               "firstimage": ""},
                          ]}}}
}


def main():
    places, total, raw = s.parse_response(SAMPLE, "2")
    assert raw == 3, raw
    assert total == 3, total
    assert len(places) == 2, places  # 좌표 없는 항목 제외
    p = places[0]
    assert p["n"] == "공화춘" and p["r"] == "인천" and p["l"] == "북성동", p
    assert p["rt"] is None and p["m"] == [] and p["src"] == "tourapi", p
    assert abs(p["lat"] - 37.476) < 1e-9 and abs(p["lng"] - 126.618) < 1e-9, p

    # 페이징·중복 제거 (가짜 fetch)
    pages = {1: SAMPLE, 2: SAMPLE}
    got = s.fetch_area("KEY", "2", fetch=lambda k, a, pg: pages[pg])
    assert len(got) == 2, got  # 같은 contentid 중복 제거

    # 저장·매니페스트
    with tempfile.TemporaryDirectory() as td:
        man = s.write_regions(Path(td) / "regions", {"2": places, "3": places}, "2026-12-17")
        assert man["total"] == 4 and man["regions"][0]["file"] == "2.json", man
        saved = json.loads((Path(td) / "regions" / "2.json").read_text(encoding="utf-8"))
        assert saved["places"][0]["n"] == "공화춘"
        idx = json.loads((Path(td) / "regions" / "index.json").read_text(encoding="utf-8"))
        assert idx["asof"] == "2026-12-17"

    # 실패 시 이전 JSON 유지: 빈 지역이면 예외 + 기존 파일 그대로
    with tempfile.TemporaryDirectory() as td:
        out = Path(td) / "regions"
        s.write_regions(out, {"2": places}, "2026-12-17")
        before = (out / "index.json").read_text(encoding="utf-8")
        try:
            s.write_regions(out, {"2": []}, "2026-12-18")
            raise AssertionError("빈 지역인데 통과함")
        except s.TourAPIError:
            pass
        assert (out / "index.json").read_text(encoding="utf-8") == before
    # 오류 응답은 예외
    try:
        s.parse_response({"response": {"header": {"resultCode": "30", "resultMsg": "SERVICE_KEY_IS_NOT_REGISTERED_ERROR"}}}, "1")
        raise AssertionError("오류 응답인데 통과함")
    except s.TourAPIError:
        pass

    assert s.extract_dong("경기도 시흥시 배곧2동 123") == "배곧2동"
    assert s.extract_dong("") == ""

    # 개별 지역 0건(예: 세종 areaCode=8) 또는 일시 오류 시 기존 해당 지역 데이터 유지 + 나머지 정상 갱신
    empty_resp = {"response": {"header": {"resultCode": "0000", "resultMsg": "OK"},
                               "body": {"numOfRows": 1000, "pageNo": 1, "totalCount": 0, "items": ""}}}
    with tempfile.TemporaryDirectory() as td:
        out = Path(td) / "regions"
        s.write_regions(out, {"1": places, "2": places, "8": [places[0]]}, "2026-12-19")
        areas_3 = {"1": "서울", "2": "인천", "8": "세종"}

        def fake_fetch(_k, area_code, _pg):
            if area_code == "8":
                return empty_resp
            return SAMPLE

        by_area, fallback = s.sync_all_areas("KEY", out, areas=areas_3, fetch=fake_fetch)
        assert fallback == ["8"], fallback
        assert len(by_area["8"]) == 1 and by_area["8"][0]["n"] == "공화춘"
        assert len(by_area["1"]) == 2 and len(by_area["2"]) == 2
        man2 = s.write_regions(out, by_area, "2026-12-21")
        assert man2["total"] == 5, man2

        # 과반 이상 실패(전체 장애) 시에는 안전 중단
        def fake_all_fail(_k, area_code, _pg):
            if area_code in ("1", "8"):
                return empty_resp
            return SAMPLE

        try:
            s.sync_all_areas("KEY", out, areas=areas_3, fetch=fake_all_fail)
            raise AssertionError("과반 실패인데 통과함")
        except s.TourAPIError:
            pass

    print("OK: sync_tourapi 테스트 통과")


if __name__ == "__main__":
    main()
