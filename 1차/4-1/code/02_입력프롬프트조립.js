// [2] 입력 프롬프트 조립
// 폼 응답을 정리하고, Gemini가 상품 페이지를 읽어 JSON으로 정리하도록 요청 본문을 만든다.

// 모델 이름은 여기서만 바꾸면 된다.
const CONFIG = {
  textModel: 'gemini-flash-latest',
  imageModel: 'gemini-3.1-flash-image-preview', // 나노 바나나 2
};

const f = $input.first().json;
const pick = (key) => String(f[key] ?? '').trim();

const input = {
  links: pick('상품 공유 링크'),
  memo: pick('메모'),
  nameAndPrice: pick('상품명 · 가격'),
  bought: pick('실제로 산 상품'),
  tone: pick('톤') || '내 말투',
  submittedAt: f.submittedAt || new Date().toISOString(),
};

if (!input.links) {
  throw new Error('상품 공유 링크가 비어 있어요.');
}

// [v3] 공유 링크(단축·큐레이터 링크)를 실제 상품 주소로 풀고, 상품 번호를 뽑는다.
// 글에는 원래 공유 링크를 그대로 쓴다(수수료·적립금이 이 링크에 붙기 때문).
const ID_PATTERNS = [
  [/musinsa\.com\/(?:app\/goods|products)\/(\d+)/, '무신사'],
  [/zigzag\.kr\/(?:catalog\/)?products\/(\d+)/, '지그재그'],
  [/29cm\.co\.kr\/(?:products|catalog)\/(\d+)/, '29cm'],
  [/coupang\.com\/vp\/products\/(\d+)/, '쿠팡'],
];

async function resolveLink(url) {
  let current = url;
  for (let hop = 0; hop < 5; hop++) {
    let res;
    try {
      res = await this.helpers.httpRequest({
        url: current,
        method: 'GET',
        disableFollowRedirect: true, // n8n 요청 옵션 이름 (리디렉트 주소를 직접 읽으려고)
        ignoreHttpStatusErrors: true,
        returnFullResponse: true,
        timeout: 8000,
        headers: { 'User-Agent': 'Mozilla/5.0' },
      });
    } catch (e) {
      break; // 막히면 지금까지 알아낸 주소를 쓴다
    }
    const location = res.headers?.location;
    if (!location || res.statusCode < 300 || res.statusCode >= 400) break;
    // n8n 코드 노드에는 URL 객체가 없어서 직접 합친다
    if (/^https?:\/\//.test(location)) current = location;
    else if (location.startsWith('//')) current = 'https:' + location;
    else current = (current.match(/^https?:\/\/[^/?#]+/) || [''])[0] + (location.startsWith('/') ? '' : '/') + location;
  }
  return current;
}

const links = input.links.split(/\s+/).filter((s) => /^https?:\/\//.test(s));
const lookups = [];
for (const original of links) {
  const resolved = await resolveLink.call(this, original);
  const clean = resolved.split(/[?#]/)[0]; // utm 등 추적 파라미터 제거
  let productId = '';
  let shop = '';
  for (const [re, name] of ID_PATTERNS) {
    const m = clean.match(re);
    if (m) { productId = m[1]; shop = name; break; }
  }
  lookups.push({ original, resolved: clean, shop, productId });
}
input.lookups = lookups;

const SYSTEM = `너는 의류 광고 콘텐츠 파이프라인의 '입력 정리' 담당이다. 상품 링크를 직접 열어 상품명, 특징, 디테일을 확인하고, 아래 형식의 JSON 하나만 출력한다. 설명이나 코드블록 표시는 쓰지 않는다.

상품 정보 찾는 순서
1. '조회용 주소'를 직접 열어 읽는다.
2. 페이지가 막혀 읽지 못하면 반드시 google_search 도구를 호출해 찾는다. 검색하지 않고 넘어가지 않는다. 검색어는 "[쇼핑몰] [상품 번호]"를 먼저 쓰고, '상품명 · 가격' 입력이 있으면 그것도 쓴다. 검색 결과는 같은 쇼핑몰의 같은 상품 번호를 가리키는 것만 믿는다.
3. '상품명 · 가격'과 메모에 적힌 내용은 언제나 사실로 쓴다. 검색 결과와 다르면 입력을 따른다.
4. 그래도 모르면 name을 "상품 n"으로 두고, 확인되지 않은 소재·가격·디테일은 지어내지 않는다. 가격은 '상품명 · 가격' 입력이나 검색으로 확인한 값만 쓰고, 둘 다 없으면 어디에도 가격을 쓰지 않는다.

규칙
- category: 상품들을 아우르는 짧은 카테고리 (예: 패딩, 니트, 울 코트, 데님 팬츠).
- shops: 링크 도메인으로 판별. zigzag → "지그재그", musinsa → "무신사", 29cm → "29cm", coupang → "쿠팡". 중복 제거.
- revenueType: 지그재그·무신사만 "파트너", 29cm·쿠팡만 "리워드", 섞이면 "혼합".
- productCount: 링크 개수(정수). recommendType: 1개면 "단독 추천", 2개 이상이면 "코디 큐레이션".
- products: 링크 순서대로. name(짧게 정리한 상품명), feature(핵심 특징), detail(눈에 띄는 디테일), matchItem(이 상품과 매치하기 좋은 코디 아이템, 네가 판단), shortDesc(인스타용 한 줄 설명 25자 이내), url(입력받은 링크 그대로).
- boughtProduct: '실제로 산 상품' 입력이 가리키는 상품의 name. 입력이 없으면 빈 문자열. 절대 추측해서 채우지 않는다.
- favoriteProduct: products 중 하나를 골라 name을 넣는다('제일 끌림' 문장용).
- productSummary: 노션 제목용 20자 이내 요약 (예: 겨울 패딩 3종 모음).
- disclosure: 파트너면 "이 글은 쇼핑 파트너스 활동의 일환으로, 구매 시 일정 수수료를 받을 수 있어요." 리워드면 "이 글의 추천 링크로 구매하시면 제게 적립금이 지급돼요." 혼합이면 두 문장을 이어 쓴다.
- imagePrompt: 대표 이미지용 영어 프롬프트. category와 상품들의 색감·계절감을 반영한 패션 에디토리얼 무드 사진. 반드시 포함: no text, no logos, no brand names, face not visible or cropped out, natural light, 4:5 vertical composition. 특정 상품을 그대로 재현하라는 표현은 쓰지 않는다.

출력 형식
{"category":"","shops":[],"revenueType":"","productCount":0,"recommendType":"","products":[{"name":"","feature":"","detail":"","matchItem":"","shortDesc":"","url":""}],"boughtProduct":"","favoriteProduct":"","productSummary":"","disclosure":"","imagePrompt":""}`;

const lookupText = lookups
  .map((l, i) => `${i + 1}. 공유 링크: ${l.original}\n   조회용 주소: ${l.resolved}\n   쇼핑몰: ${l.shop || '알 수 없음'} / 상품 번호: ${l.productId || '알 수 없음'}`)
  .join('\n');

const userText = `[상품 링크] (products의 url에는 '공유 링크'를 그대로 넣는다)
${lookupText}

[메모]
${input.memo}

[상품명 · 가격]
${input.nameAndPrice}

[실제로 산 상품]
${input.bought}`;

const body = {
  system_instruction: { parts: [{ text: SYSTEM }] },
  contents: [{ role: 'user', parts: [{ text: userText }] }],
  // 상품 페이지를 직접 읽고(url_context), 막히면 Google 검색(google_search)으로 찾게 한다 [v3]
  tools: [{ url_context: {} }, { google_search: {} }],
  generationConfig: { temperature: 0.2 },
};

return [{ json: { config: CONFIG, input, body } }];
