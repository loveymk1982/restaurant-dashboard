# 이슈앤픽 맛집 검색

블로그 글(https://issueandpick.blogspot.com/2026/12/3011.html)에 iframe으로 붙이는 정적 앱. 지도 API·키 없음.

- `data/places.json`: 54곳(MY FOOD ATLAS 검증 목록 / Meta 장소 데이터 2026-12-17 확인분). 미확인은 화면에 '미확인'으로 표시.
- 거리·시간은 기준 동네에서 직선거리 × 1.73분/km 추정값.
- 원본 소스·테스트는 비공개 저장소 blog-automation의 `restaurant-dashboard/`에서 관리하고 이 저장소로 복사합니다.

- `data/dongs.json`: 전국 법정동·읍·면 5,067곳 중심점(행정안전부 법정동 코드 + 국토지리정보원 브이월드 경계, 공공누리 제1유형, swuhalee/korea-regions-with-coords 가공). 동네 검색에 사용하며 지도 API·키는 쓰지 않음.
## 전국 데이터 (TourAPI)
- `scripts/sync_tourapi.py`: 한국관광공사 TourAPI 국문 관광정보 서비스(areaBasedList2, contentTypeId=39)로 전국 음식점 기본 정보(이름·주소·좌표·전화·사진)를 받아 `data/regions/<지역코드>.json` + `index.json`으로 저장. 키는 환경변수 `TOUR_API_KEY`로만 전달(코드·저장소에 넣지 않음).
- `docs/sync-tourapi-workflow.yml`: 매주 월요일 03:00 KST 자동 동기화 워크플로 원본, `secrets.TOUR_API_KEY` 사용, 변경 시 커밋. **주의: Muse GitHub App에 workflows 권한이 없어 `.github/workflows/`에 직접 못 넣었다. 병합 전/후 이 파일을 `.github/workflows/sync-tourapi.yml`로 옮겨야 주 1회 동기화가 켜진다.**
- 화면은 큐레이션 54곳(`data/places.json`, 사진·평점·메뉴 확인분)을 먼저 표시하고 전국 데이터를 병합한다(중복 시 큐레이션 우선). 지역 데이터가 없으면 54곳만으로 동작.
- TourAPI에 없는 평점·리뷰·메뉴·영업시간은 '미확인'으로 표시.
- 동기화 실패(오류 응답·빈 지역·부분 수신) 시 이전 `data/regions/` JSON을 그대로 유지하고 커밋하지 않는다. 임시 폴더에 전부 쓴 뒤 교체.
- 병합 후 첫 동기화: Actions → Sync TourAPI restaurants → Run workflow 수동 실행(`TOUR_API_KEY` 시크릿 필요). 그전까지 화면은 큐레이션 54곳만 표시.
- 테스트: `python3 scripts/test_sync_tourapi.py` (샘플 픽스처, 실제 API 호출 없음)
