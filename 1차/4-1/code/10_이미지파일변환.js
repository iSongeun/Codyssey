// [10] 이미지 파일 변환
// Gemini가 돌려준 base64 이미지를 드라이브에 올릴 수 있는 파일(binary)로 바꾼다.

const res = $input.first().json;
const parts = res.candidates?.[0]?.content?.parts || [];
const found = parts.find((p) => p.inlineData || p.inline_data);

if (!found) {
  throw new Error('이미지가 생성되지 않았어요: ' + JSON.stringify(res).slice(0, 300));
}

const img = found.inlineData || found.inline_data;
const mimeType = img.mimeType || img.mime_type || 'image/png';
const fileExtension = mimeType.split('/')[1] || 'png';
const fileName = `트랙C_대표이미지_${$now.setZone('Asia/Seoul').toFormat('yyyyMMdd_HHmmss')}.${fileExtension}`;

return [
  {
    json: { fileName, mimeType },
    binary: {
      data: { data: img.data, mimeType, fileName, fileExtension },
    },
  },
];
