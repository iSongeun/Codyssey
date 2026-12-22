// [13] 노션 4행 준비
// 플랫폼별 글 4개를 노션 「콘텐츠 결과물」 DB에 넣을 4개의 행으로 나눈다.

const { input } = $('입력 프롬프트 조립').first().json;
const { info } = $('JSON 파싱 · 글 프롬프트 조립').first().json;
const fileId = $('드라이브 업로드').first().json.id;
const imageUrl = `https://drive.google.com/file/d/${fileId}/view`;

const textOf = (nodeName) =>
  ($(nodeName).first().json.candidates?.[0]?.content?.parts || [])
    .map((p) => p.text || '')
    .join('')
    .trim();

const PLATFORMS = [
  ['X', 'X 글 생성'],
  ['스레드', '스레드 글 생성'],
  ['인스타그램', '인스타그램 글 생성'],
  ['블로그', '블로그 글 생성'],
];

// 노션 텍스트 속성은 칸 하나에 2,000자까지 들어간다.
const cut = (s) => String(s || '').slice(0, 1990);

return PLATFORMS.map(([platform, nodeName]) => {
  const body = textOf(nodeName);
  return {
    json: {
      title: `${info.productSummary} · ${platform}`,
      platform,
      body: cut(body),
      length: body.length,
      imageUrl,
      links: cut(input.links),
      memo: cut(input.memo),
      tone: input.tone,
      revenueType: info.revenueType,
      recommendType: info.recommendType,
      shops: info.shops,
      runId: String($execution.id),
    },
  };
});
