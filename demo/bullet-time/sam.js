let worker = null;
let encodedKey = null;

function ensureWorker() {
  if (!worker) worker = new Worker(new URL('./sam-worker.js', import.meta.url), { type: 'module' });
  return worker;
}

export function encodeSamImage(canvas, key, onProgress) {
  if (encodedKey === key && worker) return Promise.resolve();
  const w = ensureWorker();
  const width = canvas.width;
  const height = canvas.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const pixels = ctx.getImageData(0, 0, width, height).data.slice().buffer;
  return new Promise((resolve, reject) => {
    const onMessage = ({ data }) => {
      if (data.type === 'progress' || data.type === 'fallback') {
        onProgress?.(data);
        return;
      }
      w.removeEventListener('message', onMessage);
      if (data.type === 'encoded') { encodedKey = key; resolve(); }
      else reject(new Error(data.message || 'SlimSAM encode failed'));
    };
    w.addEventListener('message', onMessage);
    w.postMessage({ type: 'encode', pixels, width, height }, [pixels]);
  });
}

export function segmentSamPoints(points, labels, width, height) {
  const w = ensureWorker();
  return new Promise((resolve, reject) => {
    const onMessage = ({ data }) => {
      if (data.type === 'progress' || data.type === 'fallback') return;
      w.removeEventListener('message', onMessage);
      if (data.type === 'mask') resolve(data.mask);
      else reject(new Error(data.message || 'SlimSAM segment failed'));
    };
    w.addEventListener('message', onMessage);
    w.postMessage({ type: 'segment', points, labels, width, height });
  });
}

export function disposeSam() {
  if (worker) { worker.terminate(); worker = null; }
  encodedKey = null;
}
