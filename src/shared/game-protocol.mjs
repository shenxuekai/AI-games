export const channel = 'youxia';
export const protocolVersion = 1;
export const maxScoreRequestBytes = 24 * 1024;
export const maxProofBytes = maxScoreRequestBytes - 256;

// A classic script so a single HTML file and an unpacked ZIP can both run offline.
export const sdkSource = `(() => {
  'use strict';
  const origin = new URLSearchParams(location.search).get('parentOrigin');
  let phase = 'init';

  function send(type, fields = {}) {
    if (parent !== window && origin && /^https?:\\/\\/[^/]+$/.test(origin)) {
      parent.postMessage({ channel: '${channel}', version: ${protocolVersion}, type, ...fields }, origin);
    }
  }

  window.Youzuoji = Object.freeze({
    ready() {
      if (phase !== 'init') throw new Error('ready 只能在初始化时调用一次');
      send('ready');
      phase = 'ready';
    },
    start() {
      if (phase !== 'ready') throw new Error('请先调用 ready 或结算上一局');
      send('started');
      phase = 'playing';
    },
    finish(value, proof) {
      if (phase !== 'playing') throw new Error('请先调用 start');
      if (!Number.isSafeInteger(value) || value < 0) throw new RangeError('成绩必须是非负安全整数');
      const fields = { value };
      if (proof !== undefined) {
        const json = JSON.stringify(proof);
        if (!json || !['[', '{'].includes(json[0]) || new TextEncoder().encode(json).length > ${maxProofBytes}) {
          throw new TypeError('proof 必须是 JSON 数组或对象，最多 ${maxProofBytes} 字节');
        }
        fields.proof = JSON.parse(json);
      }
      send('finished', fields);
      phase = 'ready';
    }
  });
})();`;
