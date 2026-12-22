import { SamModel, AutoProcessor, RawImage, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.2.0/dist/transformers.min.js';

env.allowLocalModels = false;
env.backends.onnx.wasm.numThreads = 1;

const MODEL = 'Xenova/slimsam-77-uniform';
let model = null;
let processor = null;
let cachedEmbeddings = null;
let cachedInputs = null;
let origWidth = 0;
let origHeight = 0;

async function ensureModel(device) {
  const start = performance.now();
  const [m, p] = await Promise.all([
    SamModel.from_pretrained(MODEL, {
      device,
      dtype: device === 'webgpu' ? 'fp32' : 'q8',
      progress_callback: event => self.postMessage({ type: 'progress', event }),
    }),
    AutoProcessor.from_pretrained(MODEL),
  ]);
  return { m, p, seconds: (performance.now() - start) / 1000 };
}

self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'encode') {
      if (!model || !processor) {
        let gpu = false;
        try { gpu = !!(await navigator.gpu?.requestAdapter()); } catch {}
        try {
          const loaded = await ensureModel(gpu ? 'webgpu' : 'wasm');
          model = loaded.m; processor = loaded.p;
        } catch (error) {
          if (!gpu) throw error;
          self.postMessage({ type: 'fallback' });
          const loaded = await ensureModel('wasm');
          model = loaded.m; processor = loaded.p;
        }
      }
      const image = new RawImage(new Uint8ClampedArray(data.pixels), data.width, data.height, 4);
      origWidth = data.width;
      origHeight = data.height;
      cachedInputs = await processor(image);
      cachedEmbeddings = await model.get_image_embeddings(cachedInputs);
      self.postMessage({ type: 'encoded' });
      return;
    }

    if (data.type === 'segment') {
      if (!model || !processor || !cachedEmbeddings || !cachedInputs) {
        throw new Error('Image not encoded yet');
      }
      const { points, labels, width, height } = data;
      const input_points = [[points.map(([x, y]) => [x, y])]];
      const input_labels = [[labels]];
      const processed = await processor(undefined, {
        input_points,
        input_labels,
        original_sizes: cachedInputs.original_sizes,
        reshaped_input_sizes: cachedInputs.reshaped_input_sizes,
      });
      const outputs = await model({
        ...cachedEmbeddings,
        input_points: processed.input_points,
        input_labels: processed.input_labels,
      });
      const masks = await processor.post_process_masks(
        outputs.pred_masks,
        cachedInputs.original_sizes,
        cachedInputs.reshaped_input_sizes
      );
      // Pick the mask with highest IoU score
      const scores = outputs.iou_scores.data;
      let best = 0;
      for (let i = 1; i < scores.length; i++) if (scores[i] > scores[best]) best = i;
      const maskTensor = masks[0][0]; // [3, H, W]
      const stride = origWidth * origHeight;
      const offset = best * stride;
      const out = new Uint8Array(width * height);
      for (let y = 0; y < height; y++) {
        const sy = Math.min(origHeight - 1, Math.floor(y * origHeight / height));
        for (let x = 0; x < width; x++) {
          const sx = Math.min(origWidth - 1, Math.floor(x * origWidth / width));
          out[y * width + x] = maskTensor.data[offset + sy * origWidth + sx] ? 1 : 0;
        }
      }
      self.postMessage({ type: 'mask', mask: out, width, height, score: scores[best] }, [out.buffer]);
    }
  } catch (error) {
    self.postMessage({ type: 'error', message: error?.message || String(error) });
  }
};
