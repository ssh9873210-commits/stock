# 📈 골드 주식 게임

중학생 30~35명이 함께하는 주식 판단 게임입니다. 라운드마다 뉴스를 읽고 18개 기업의 주식을 사고팔며, 마감 후 뉴스에 따라 주가가 바뀌고 순위가 발표됩니다.

- 기획서: [docs/plan.md](docs/plan.md)
- 시나리오 70개: [docs/scenarios.md](docs/scenarios.md)

## 화면

| 파일 | 누가 | 하는 일 |
|---|---|---|
| `index.html` | 학생 | 입장 코드 + 닉네임으로 입장 |
| `play.html` | 학생 | 뉴스 보기, 사고팔기, 대출, 결과·해설·순위 |
| `host.html` | 진행자 | 게임 만들기, 뉴스 고르기, 타이머·마감, 결과 공개, 대출 켜기/끄기, 학생 내보내기 |

## 체험판 (아티팩트)

`artifact/index.html` 은 한 화면에서 진행자와 학생 화면을 오가며 해 보는 체험판입니다. 데이터는 화면 안에서만 유지되고, 🤖 가상 학생을 넣어 순위 경쟁을 미리 볼 수 있어요. 게시할 때는 이 파일을 `index.html` 로, `css/` 와 `js/` 는 같은 경로로 올립니다.

## 혼자 시험해 보기 (로컬 모드)

`js/config.js`의 Supabase 값이 비어 있으면 **로컬 모드**로 동작합니다. 같은 브라우저의 탭끼리만 연결돼요.

```bash
python3 -m http.server 8000
```

1. `http://localhost:8000/host.html` 을 열고 게임을 만듭니다.
2. 새 탭에서 `http://localhost:8000/index.html` 을 열고 코드와 닉네임으로 입장합니다.
3. 같은 브라우저에서 학생을 여러 명 만들려면 시크릿 창이나 다른 브라우저 프로필을 쓰세요 (같은 창의 탭은 같은 학생으로 인식돼요).

> 파일을 더블클릭해서 열면(file://) 동작하지 않아요. 꼭 위처럼 서버로 여세요.

## Supabase 연결 (여러 기기에서 함께하기)

1. [supabase.com](https://supabase.com) 에서 무료 프로젝트를 만듭니다 (지역: Northeast Asia (Seoul)).
2. **SQL Editor → New query** 에 `supabase/schema.sql` 전체를 붙여 넣고 **Run**. 마지막 결과에 `games`, `players` 두 줄이 보이면 성공입니다.
3. **Project Settings → API Keys** 에서 공개 키(`sb_publishable_…` 또는 Legacy 탭의 `anon` 키)를, **Data API** 에서 `Project URL` 을 복사해 `js/config.js` 에 넣습니다.
   - `secret` / `service_role` 키는 절대 넣지 마세요.
4. 다시 배포하면 진행자 화면 위쪽 표시가 **온라인**으로 바뀝니다.

- Supabase 라이브러리는 `js/vendor/supabase.js` 에 들어 있어 외부 CDN 없이 동작합니다.
- 태블릿이 잠들었다 깨도 다시 연결될 때와 20초마다 최신 상태를 다시 읽어 맞춥니다.
- 연결이 안 되면 화면 맨 위에 빨간 안내가 뜹니다.
- 무료 프로젝트는 일주일 동안 쓰지 않으면 일시 정지됩니다. 수업 전날 대시보드에서 확인하고, 멈춰 있으면 **Restore** 를 누르세요.

통신은 최소로 설계돼 있습니다: 게임 상태 1행을 모두가 실시간 구독하고, 학생은 입장 때와 매 라운드 마감 때만 한 번씩 보냅니다.

## GitHub Pages 배포

1. 저장소 **Settings → Pages** 에서 Source를 `Deploy from a branch`, 브랜치를 `claude/cool-hamilton-flcjx4`, 폴더는 `/ (root)` 로 두고 Save.
2. 몇 분 뒤 `https://<계정>.github.io/<저장소>/` 주소가 생깁니다.
   - 학생: `…/index.html` (진행자 화면 로비에 코드가 들어간 주소가 표시돼요)
   - 진행자: `…/host.html`

## 시나리오 고치기

`docs/scenarios.md` 를 고친 뒤 아래 명령으로 게임 데이터(`js/data/scenarios.js`)를 다시 만듭니다.

```bash
python3 tools/build_scenarios.py
```

기업 정보·초기 주가·배당은 `js/data/companies.js`, 계산 규칙(대출 이자, 최대 변동 폭 등)은 `js/engine.js` 맨 위에 있습니다.
