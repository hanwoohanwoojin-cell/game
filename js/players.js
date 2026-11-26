// Player roster data with distinct stats, kick styles, local portrait photos, and SVG fallbacks.

export function createFallbackAvatar(name, color = '#10b981') {
  const initials = name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2);
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${color}" />
          <stop offset="100%" stop-color="#0f172a" />
        </linearGradient>
      </defs>
      <rect width="200" height="200" fill="url(#g)" />
      <circle cx="100" cy="76" r="34" fill="rgba(255,255,255,0.22)" />
      <path d="M40 190 C44 136 70 120 100 120 C130 120 156 136 160 190 Z" fill="rgba(255,255,255,0.18)" />
      <text x="100" y="92" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="40" font-weight="900">${initials}</text>
    </svg>
  `.trim();
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

export const PLAYERS_BY_MODE = {
  freekick: [
    {
      id: 'juninho',
      name: '주니뉴 페르남부카누',
      engName: 'Juninho Pernambucano',
      country: '브라질 🇧🇷',
      photo: 'assets/players/juninho.jpg',
      accentColor: '#eab308',
      foot: 'right',
      kickStyle: 'knuckle',
      styleLabel: '무회전 낙차 킥',
      trait: '최고의 무회전 급낙하 궤적과 정교한 프리킥 정확도',
      accuracy: 97,
      power: 91,
      curve: 96,
      ovr: 96,
    },
    {
      id: 'beckham',
      name: '데이비드 베컴',
      engName: 'David Beckham',
      country: '잉글랜드 🏴󠁧󠁢󠁥󠁮󠁧󠁿',
      photo: 'assets/players/beckham.jpg',
      accentColor: '#38bdf8',
      foot: 'right',
      kickStyle: 'whip',
      styleLabel: '바나나 감아차기',
      trait: '수비벽을 완벽히 감아 도는 역대급 오른발 커브와 정확도',
      accuracy: 98,
      power: 86,
      curve: 99,
      ovr: 95,
    },
    {
      id: 'mihajlovic',
      name: '시니샤 미하일로비치',
      engName: 'Siniša Mihajlović',
      country: '세르비아 🇷🇸',
      photo: 'assets/players/mihajlovic.jpg',
      accentColor: '#ef4444',
      foot: 'left',
      kickStyle: 'power_curve',
      styleLabel: '왼발 캐논 커브',
      trait: '폭발적인 왼발 슈팅 파워와 날카로운 역회전 궤적',
      accuracy: 92,
      power: 97,
      curve: 94,
      ovr: 94,
    },
    {
      id: 'ronaldinho',
      name: '호나우지뉴',
      engName: 'Ronaldinho',
      country: '브라질 🇧🇷',
      photo: 'assets/players/ronaldinho.jpg',
      accentColor: '#22c55e',
      foot: 'right',
      kickStyle: 'dip',
      styleLabel: '마법의 칩 & 커브',
      trait: '수비벽 위로 부드럽게 넘어 떨어지는 예술적인 궤적',
      accuracy: 95,
      power: 85,
      curve: 97,
      ovr: 94,
    },
    {
      id: 'ronaldo_fk',
      name: '크리스티아누 호날두',
      engName: 'Cristiano Ronaldo',
      country: '포르투갈 🇵🇹',
      photo: 'assets/players/ronaldo.jpg',
      accentColor: '#f43f5e',
      foot: 'right',
      kickStyle: 'knuckle_power',
      styleLabel: '토마호크 무회전',
      trait: '압도적인 슈팅 파워와 골키퍼를 흔드는 강렬한 무회전 슛',
      accuracy: 89,
      power: 98,
      curve: 90,
      ovr: 95,
    },
  ],
  penalty: [
    {
      id: 'matthaus',
      name: '마테우스',
      engName: 'Lothar Matthäus',
      country: '독일 🇩🇪',
      photo: 'assets/players/matthaus.jpg',
      accentColor: '#f59e0b',
      foot: 'right',
      kickStyle: 'power',
      styleLabel: '강철 멘탈 강슛',
      trait: '흔들림 없는 침착함과 골망을 찢는 강력한 중거리성 PK',
      accuracy: 94,
      power: 95,
      curve: 84,
      ovr: 94,
    },
    {
      id: 'ronaldo_pk',
      name: '크리스티아누 호날두',
      engName: 'Cristiano Ronaldo',
      country: '포르투갈 🇵🇹',
      photo: 'assets/players/ronaldo.jpg',
      accentColor: '#f43f5e',
      foot: 'right',
      kickStyle: 'power',
      styleLabel: '폭발적 코너 강슛',
      trait: '골키퍼가 방향을 읽어도 막기 힘든 최상급 슈팅 파워',
      accuracy: 93,
      power: 98,
      curve: 88,
      ovr: 96,
    },
    {
      id: 'lewandowski',
      name: '로베르트 레반도프스키',
      engName: 'Robert Lewandowski',
      country: '폴란드 🇵🇱',
      photo: 'assets/players/lewandowski.jpg',
      accentColor: '#ef4444',
      foot: 'right',
      kickStyle: 'placed',
      styleLabel: '정밀 코스 공략',
      trait: '골키퍼의 움직임을 끝까지 보고 꽂아 넣는 최고 수준의 정확도',
      accuracy: 97,
      power: 90,
      curve: 85,
      ovr: 95,
    },
    {
      id: 'kane',
      name: '해리 케인',
      engName: 'Harry Kane',
      country: '잉글랜드 🏴󠁧󠁢󠁥󠁮󠁧󠁿',
      photo: 'assets/players/kane.jpg',
      accentColor: '#38bdf8',
      foot: 'right',
      kickStyle: 'placed_power',
      styleLabel: '완벽한 구석 킥',
      trait: '정확도와 파워의 완벽한 밸런스, 구석 상단을 노리는 정교함',
      accuracy: 98,
      power: 93,
      curve: 83,
      ovr: 96,
    },
    {
      id: 'shearer',
      name: '앨런 시어러',
      engName: 'Alan Shearer',
      country: '잉글랜드 🏴󠁧󠁢󠁥󠁮󠁧󠁿',
      photo: 'assets/players/shearer.jpg',
      accentColor: '#a855f7',
      foot: 'right',
      kickStyle: 'cannon',
      styleLabel: '대포알 상단 슛',
      trait: '압도적인 힘으로 골대 상단을 꿰뚫는 클래식 스트라이커 PK',
      accuracy: 90,
      power: 99,
      curve: 80,
      ovr: 94,
    },
  ],
};

export function applyImageWithFallback(imgEl, player) {
  const fallback = createFallbackAvatar(player.name, player.accentColor);
  imgEl.onerror = () => {
    imgEl.onerror = null;
    imgEl.src = fallback;
  };
  imgEl.src = player.photo || fallback;
}
