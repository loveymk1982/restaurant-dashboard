# 이슈앤픽 맛집 검색

블로그 글(https://issueandpick.blogspot.com/2026/12/3011.html)에 iframe으로 붙이는 정적 앱. 지도 API·키 없음.

- `data/places.json`: 54곳(MY FOOD ATLAS 검증 목록 / Meta 장소 데이터 2026-12-17 확인분). 미확인은 화면에 '미확인'으로 표시.
- 거리·시간은 기준 동네에서 직선거리 × 1.73분/km 추정값.
- 원본 소스·테스트는 비공개 저장소 blog-automation의 `restaurant-dashboard/`에서 관리하고 이 저장소로 복사합니다.

- `data/dongs.json`: 전국 법정동·읍·면 5,067곳 중심점(행정안전부 법정동 코드 + 국토지리정보원 브이월드 경계, 공공누리 제1유형, swuhalee/korea-regions-with-coords 가공). 동네 검색에 사용하며 지도 API·키는 쓰지 않음.
