import hangangPayScreens from '../assets/hangang-pay-screens.webp'

// 성능 수치는 PDF 1쪽, 한강페이 항목은 PDF의 문제 해결 제목과 '선 요약'을 옮긴 것이라, PDF가 바뀌면 이 파일의 문구도 함께 고친다.
const HANGANG_PAY_METRICS = [
  { label: '성공한 결제 응답', stat: 'p95', before: '13.9초', after: '1.74초', change: '87% 단축' },
  { label: '거절한 요청 응답', stat: '평균', before: '7.43초', after: '0.006초', change: '99.9% 단축' },
]

const HANGANG_PAY_FACTS = [
  ['기간', '2026.04.23 ~ 06.17 (8주) · 개선\u00a0~2026.12'],
  ['인원', '6명'],
  ['역할', 'Technical Leader, 결제·취소 도메인, 인프라'],
  ['기술', 'Java, Spring Boot, MySQL, Redis, RabbitMQ, Hyperledger Besu, Docker, Nginx, WireGuard'],
]

const HANGANG_PAY_WORK = [
  {
    title: '같은 결제가 두 번 실행되지 않게 하기',
    body: '결제를 시도와 실행으로 나누고 단계마다 키로 중복을 막았습니다. 같은 결제 번호로 동시에 온 실행 10건 중 1건만 처리됐습니다.',
  },
  {
    title: '버려진 결제를 안전하게 만료시키기',
    body: '결제창을 닫아 남은 결제를 10분 뒤 만료시킵니다. 상태 확인과 변경을 UPDATE 한 문장으로 합쳐, 그 순간 시작된 결제를 덮어쓰지 않게 했습니다.',
  },
  {
    title: '답을 받지 못한 결제를 끝까지 확정하기',
    body: '은행 응답이 끊기면 실패로 단정하지 않고 UNKNOWN으로 남깁니다. 1분마다 은행 기록을 조회해 성공이나 실패로 확정합니다.',
  },
  {
    title: '나눠서 취소해도 남은 금액을 지키기',
    body: '원 결제는 그대로 두고 취소마다 root(원 결제)와 prev(직전 성공 거래)를 남깁니다. 원 결제를 잠근 뒤 합계를 계산해, 동시에 취소해도 결제 금액을 넘지 않습니다.',
  },
  {
    title: '블록체인 반영을 분리하고 순서 지키기 (팀 공동 설계)',
    body: '은행 원장과 보낼 메시지를 한 트랜잭션에 저장하고, 지갑마다 순번대로 RabbitMQ에 발행합니다(아웃박스). 블록체인 확정을 기다리지 않고 응답하면서, 같은 사용자의 결제와 취소는 순서대로 반영됩니다.',
  },
  {
    title: '요청 제한으로도 줄지 않던 응답 시간을 87% 줄이기',
    body: '요청 제한을 켜도 응답 시간이 줄지 않아, 요청이 기다리는 곳을 따라가 원인 두 가지를 찾았습니다. 넘친 요청은 DB 커넥션을 기다리기 전에 거절하고, 지갑 하나를 잠글 때 표 전체가 잠기지 않게 고쳤습니다.',
  },
]

const EDUCATION = [
  ['2024.03 ~ 2026.08', '상명대학교 지능데이터융합학과 휴먼AI공학전공 졸업'],
  ['2025.12 ~ 2026.06', '우리 FIS 아카데미 클라우드 서비스 개발 6기 수료'],
]

/** PDF를 화면에 띄울 수 없는 환경(주로 모바일)에서 PDF 대신 보여주는 소개. */
export default function WebIntro({ pdfUrl }: { pdfUrl: string }) {
  return (
    <main className="intro">
      <section>
        <h1>결제 데이터가 어긋나지&nbsp;않게 만드는 백엔드 개발자</h1>
        <p className="intro-lead">
          기능이 동작하는 데서 멈추지 않고 왜 그렇게 동작하는지 확인합니다. 해결한 문제와 고민한 과정은 기록으로 남깁니다.
        </p>
        <a href={pdfUrl} target="_blank" rel="noopener noreferrer" className="btn-primary">포트폴리오 PDF 열기</a>
        <h2 className="intro-metrics-title">한강페이 성능 개선</h2>
        <dl className="intro-metrics">
          {HANGANG_PAY_METRICS.map(({ label, stat, before, after, change }) => (
            <div key={label}>
              <dt>{label} <small>{stat}</small></dt>
              <dd>{before} → <strong>{after}</strong></dd>
              <dd className="intro-change">{change}</dd>
            </div>
          ))}
        </dl>
        <p className="intro-note">
          한 가맹점에 초당 70건을 보낸 부하 시험입니다. 고치기 전과 뒤를 4코어 서버 한 대에서 같은 조건으로 쟀습니다.
        </p>
      </section>

      <section>
        <h2>한강페이</h2>
        <p className="intro-lead">예금토큰으로 결제하면 가맹점 정산이 동시에 이루어지는 QR 결제 플랫폼</p>
        <img
          src={hangangPayScreens}
          width={915}
          height={930}
          className="intro-screens"
          alt="한강페이 앱 화면 두 장. 35,000원을 입력한 결제 화면과, 오늘 매출과 최근 결제 내역이 보이는 가맹점 홈 화면"
        />
        <dl className="intro-facts">
          {HANGANG_PAY_FACTS.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <ul className="intro-work">
          {HANGANG_PAY_WORK.map(({ title, body }) => (
            <li key={title}>
              <h3>{title}</h3>
              <p>{body}</p>
            </li>
          ))}
        </ul>
        <a href="https://github.com/fluanceifi/hangang-pay/tree/dev" target="_blank" rel="noopener noreferrer" className="intro-link">
          GitHub에서 한강페이 코드 보기
        </a>
      </section>

      <section>
        <h2>학력과 교육</h2>
        <dl className="intro-education">
          {EDUCATION.map(([period, name]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{period}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section>
        <h2>연락처</h2>
        <ul className="intro-contact">
          <li><a href="mailto:gksrnr66@gmail.com" className="intro-link">gksrnr66@gmail.com</a></li>
          <li><a href="https://fluanceifi.tistory.com/" target="_blank" rel="noopener noreferrer" className="intro-link">기술 블로그</a></li>
        </ul>
      </section>
    </main>
  )
}
