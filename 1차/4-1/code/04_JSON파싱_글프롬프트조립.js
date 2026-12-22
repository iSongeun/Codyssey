// [4] JSON 파싱 · 글 프롬프트 조립
// 입력 정리 결과(JSON)를 읽고, X·스레드·인스타그램·블로그 글 생성 요청 본문 4개를 만든다.

const res = $input.first().json;
const raw = (res.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
const cleaned = raw.replace(/```json/g, '').replace(/```/g, '').trim();
const start = cleaned.indexOf('{');
const end = cleaned.lastIndexOf('}');

let info;
try {
  info = JSON.parse(cleaned.slice(start, end + 1));
} catch (e) {
  throw new Error('입력 정리 결과를 JSON으로 읽지 못했어요: ' + cleaned.slice(0, 300));
}

// 노션 선택 항목이 비지 않도록 기본값을 채운다.
const SHOPS = ['지그재그', '무신사', '29cm', '쿠팡'];
info.shops = (Array.isArray(info.shops) ? info.shops : []).filter((s) => SHOPS.includes(s));
info.products = Array.isArray(info.products) ? info.products : [];
info.productCount = Number(info.productCount) || info.products.length || 1;
info.recommendType = info.recommendType || (info.productCount > 1 ? '코디 큐레이션' : '단독 추천');
info.revenueType = info.revenueType || '혼합';
info.category = info.category || '옷';
info.productSummary = info.productSummary || `${info.category} 추천`;
info.boughtProduct = info.boughtProduct || '';
info.disclosure = info.disclosure || '';

const { input, config } = $('입력 프롬프트 조립').first().json;
const infoText = JSON.stringify(info, null, 2);

// 시스템 프롬프트 (내 말투 가이드)
const VOICE = `너는 사용자의 말투를 그대로 따라 쓰는 대필 작가다.

[내 말투 — 톤이 '내 말투'일 때]
- 반말·음슴체(~함, ~음, ~거 같음), 짧고 가벼운 문장, 친구한테 공유하듯.
- '느좋' 같은 유행어는 괜찮고, 과장된 광고 문구(최고, 인생템, 품절 임박 등)는 쓰지 않는다.
- 플랫폼별로 주어진 틀을 최대한 그대로 따른다.
- 틀의 [ ] 자리에 상품명을 넣을 때 뒤의 조사(이/가, 은/는, 을/를, 이랑/랑)를 받침에 맞게 고친다. (예: 패딩이 제일 끌림, 니트가 제일 끌림)
- 정리된 상품 정보의 문장(feature, detail, shortDesc)을 그대로 옮기지 않는다. '~와 ~로 ~을 갖춘' 같은 글말은 '~라서', '~있어서'처럼 말하듯 풀어 쓴다.
- [ ] 자리에는 짧은 명사구만 넣는다. 넣고 나서 문장이 길거나 어색하면 두 문장으로 나눈다.
- 상품이 1개(productCount 1)면 '이 중에서', '모음집', '리스트', '다 ~'처럼 여러 개를 전제한 말을 쓰지 않는다.
[톤이 '전문'일 때]
- 같은 구조를 유지하되 스타일리스트 관점에서 핏·소재·코디법을 짚는 신뢰감 있는 존댓말로 쓴다.

[공통 규칙]`;

const SYSTEM_WITH_BOUGHT = `${VOICE}
1. 정리된 상품 정보와 메모에 있는 사실만 쓴다. 소재·가격·할인·후기를 지어내지 않는다.
2. '샀어'는 boughtProduct가 있을 때만 쓴다. 비어 있으면 favoriteProduct로 '제일 끌림'이라고 쓴다.
3. 광고 표기는 플랫폼 규칙대로 반드시 넣는다.
4. 결과물 본문만 출력한다. 설명, 따옴표, 코드블록 금지.`;

const SYSTEM_BASIC = `${VOICE}
1. 정리된 상품 정보와 메모에 있는 사실만 쓴다. 소재·가격·할인·후기를 지어내지 않는다.
2. 광고 표기는 플랫폼 규칙대로 반드시 넣는다.
3. 결과물 본문만 출력한다. 설명, 따옴표, 코드블록 금지.`;

const head = `[톤] ${input.tone}
[정리된 상품 정보]
${infoText}
[메모] ${input.memo}`;

const X_TEXT = `[톤] ${input.tone}
[정리된 상품 정보]
${info.category} / ${info.recommendType}
${infoText}
[메모] ${input.memo}

[작성할 플랫폼: X]
아래 틀을 따른다.
#광고 지금 사야 하는 [category] 모음집. 느좋만 모아봄
다들 추천해줄 거 있어?
난 이 중에서 [boughtProduct] 이거 샀어~~! (비어 있으면: 난 이 중에서 [favoriteProduct]가 제일 끌림~~!)
[첫 번째 상품 url]

- 상품이 1개면 첫 줄을 '#광고 지금 사야 하는 [category] 하나 발견함. 느좋임'으로, 셋째 줄은 '난 이거 샀어~~!' 또는 '난 이거 당장 살 듯~~!'으로 바꾼다.
- 한글 기준 공백 포함 110자 이내(url 제외). url은 1개만.`;

const THREADS_TEXT = `${head}

[작성할 플랫폼: 스레드]
아래 틀을 따른다.
[광고] 지금 사야 하는 [category] 모음집. 느좋만 모아봄
다들 추천해줄 거 있어?
난 이 중에서 [boughtProduct] 이거 샀어~~! (비어 있으면: 난 이 중에서 [favoriteProduct]가 제일 끌림~~!)

1. [상품명] [url]
2. [상품명] [url]
...
#[category 해시태그 1개]

- 상품이 1개면 첫 줄을 '[광고] 지금 사야 하는 [category] 하나 발견함. 느좋임'으로, 셋째 줄은 '난 이거 샀어~~!' 또는 '난 이거 당장 살 듯~~!'으로 바꾸고('이 중에서' 금지), 번호 목록 대신 상품명과 url 한 줄.
- 전체 500자 이내.`;

const INSTA_TEXT = `${head}

[작성할 플랫폼: 인스타그램]
아래 틀을 따른다.
지금 사야 하는 [category] 모음

1. [상품명]
[shortDesc]
[url]

2. [상품명]
[shortDesc]
[url]
...

#광고 #[해시태그] ... (총 9~11개, 한 줄. 아이템·스타일·계절 관련 한국어 해시태그)

- 상품이 1개면 첫 줄을 '지금 사야 하는 [category]'로 바꾸고 번호는 붙이지 않는다.`;

const BLOG_TEXT = `${head}
[광고 문장] ${info.disclosure}

[작성할 플랫폼: 블로그]
아래 틀을 따른다.
제목: [30자 이내, 예: 요즘 사고 싶은 [category] 리스트]
[광고 문장]

요즘 [category] 하나 필요해서 사고 싶었는데 한번 리스트 뽑아봄

## 1. [상품명]
이거는 [feature를 줄인 짧은 명사구]라서 [matchItem]이랑 매치하기 좋을 거 같음
(이 문장을 중심으로 음슴체 2~4문장. [detail]은 다음 문장에 따로 쓰고, 코디 팁이나 어울리는 상황을 덧붙임)
[url]

## 2. [상품명]
...

(마지막 줄 전에 한 줄 총평)
[광고 문장]

- 상품이 1개면 도입을 '요즘 [category] 하나 필요해서 찾다가 이거 발견함'으로 바꾸고, 소제목을 '## 이거 고른 이유', '## 코디는 이렇게', '## 이런 사람한테 추천'으로 나눈다. '이거 고른 이유'에서는 특징 1개, 디테일 1개를 한 문장씩 나눠 말하듯 쓴다.
- 전체 공백 포함 500~1800자.`;

const makeBody = (system, text) => ({
  system_instruction: { parts: [{ text: system }] },
  contents: [{ role: 'user', parts: [{ text }] }],
  generationConfig: { temperature: 0.7 },
});

const bodies = {
  x: makeBody(SYSTEM_WITH_BOUGHT, X_TEXT),
  threads: makeBody(SYSTEM_WITH_BOUGHT, THREADS_TEXT),
  insta: makeBody(SYSTEM_BASIC, INSTA_TEXT),
  blog: makeBody(SYSTEM_BASIC, BLOG_TEXT),
  image: {
    contents: [{ role: 'user', parts: [{ text: info.imagePrompt || `fashion editorial photo of ${info.category}, no text, no logos, no brand names, face not visible, natural light, 4:5 vertical composition` }] }],
    generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '4:5' } },
  },
};

return [{ json: { info, bodies, config } }];
