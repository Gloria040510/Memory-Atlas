import { palettes, type Lens, type Stage, type Theme } from './types';
import { otherLanguage, words, type Language } from './words';

export const formats = [
  { label: 'WebM · VP9', mime: 'video/webm;codecs=vp9,opus', ext: 'webm' },
  { label: 'WebM · VP8', mime: 'video/webm;codecs=vp8,opus', ext: 'webm' },
  { label: 'MP4', mime: 'video/mp4', ext: 'mp4' },
  { label: 'WebM', mime: 'video/webm', ext: 'webm' },
];
export const supportedFormats = () => typeof MediaRecorder === 'undefined' ? [] : formats.filter(f => MediaRecorder.isTypeSupported(f.mime));
export const dimensions = (lens: Lens, poster: boolean, aspect: number) => {
  const ratio = lens === 'portrait' ? 9 / 16 : lens === 'landscape' ? 16 / 9 : aspect;
  const long = poster ? 2560 : 1280;
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
  return ratio >= 1 ? [long, even(long / ratio)] as const : [even(long * ratio), long] as const;
};
export function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

type Composition = { language: Language; theme: Theme; stage: Stage; memory?: string; camera?: HTMLCanvasElement | HTMLVideoElement; corner: string; cutout: boolean };
const serif = '"Cormorant Garamond Variable", Georgia, "Noto Serif SC", "Songti SC", SimSun, "Microsoft YaHei", serif';
function lines(ctx: CanvasRenderingContext2D, text: string, width: number, wrapLongTokens = false) {
  const rows: string[] = [];
  for (const line of text.split('\n')) {
    let current = '';
    const tokens = line.match(/[^\s\p{Script=Han}]+|\p{Script=Han}|\s+/gu) ?? [];
    const segments = wrapLongTokens ? tokens.flatMap(token => ctx.measureText(token).width > width ? [...token] : [token]) : tokens;
    for (const token of segments) {
      if (current && ctx.measureText(current + token).width > width && token.trim()) {
        rows.push(current.trim());
        current = '';
      }
      current += token;
    }
    rows.push(current.trim());
  }
  return rows;
}

export function paintComposition(ctx: CanvasRenderingContext2D, gl: HTMLCanvasElement, options: Composition) {
  const { width: w, height: h } = ctx.canvas;
  const palette = palettes[options.theme];
  const ratio = Math.min(w / gl.width, h / gl.height);
  const dw = gl.width * ratio, dh = gl.height * ratio;
  ctx.fillStyle = palette.background;
  ctx.fillRect(0, 0, w, h);
  const aura = ctx.createRadialGradient(w * .5, h * .52, 0, w * .50, h * .54, h * .68);
  aura.addColorStop(0, palette.aura);
  aura.addColorStop(1, palette.background);
  ctx.fillStyle = aura;
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(gl, (w - dw) / 2, (h - dh) / 2, dw, dh);

  if (options.camera) {
    const source = options.camera;
    const video = source instanceof HTMLVideoElement;
    const sw = video ? source.videoWidth : source.width, sh = video ? source.videoHeight : source.height;
    if (sw && sh) {
      const cw = Math.min(w * .26, h * .23), ch = cw * .75, padding = Math.min(w, h) * .039;
      const x = options.corner.includes('right') ? w - cw - padding : padding;
      const y = options.corner.includes('bottom') ? h - ch - padding : padding;
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, y, cw, ch, cw * .085);
      ctx.clip();
      if (!options.cutout) { ctx.fillStyle = '#121a16'; ctx.fillRect(x, y, cw, ch); }
      const scale = Math.max(cw / sw, ch / sh);
      ctx.translate(x + cw / 2, y + ch / 2);
      ctx.scale(-1, 1);
      ctx.drawImage(source, -sw * scale / 2, -sh * scale / 2, sw * scale, sh * scale);
      ctx.restore();
    }
  }

  if (options.memory || options.stage === 'ending') {
    const unit = Math.min(w, h);
    const { language } = options;
    const main = options.memory || words[language].closing;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = palette.white;
    ctx.shadowColor = palette.background;
    ctx.shadowBlur = unit * .033;
    const fontSize = unit * (options.memory ? .063 : language === 'zh-CN' ? .038 : .047);
    ctx.font = `500 ${fontSize}px ${serif}`;
    const mainRows = lines(ctx, main, w * .83);
    const y = options.memory ? h * .54 - (mainRows.length - 1) * fontSize * .54 : h * .79;
    mainRows.forEach((row, i) => ctx.fillText(row, w * .5, y + i * fontSize * 1.08, w * .86));
    if (!options.memory) {
      let subtitleY = y + mainRows.length * fontSize * 1.08;
      for (const [index, subtitleLanguage] of [language, otherLanguage[language]].entries()) {
        const sub = unit * (index === 0 ? .028 : .022);
        ctx.font = `${subtitleLanguage === 'en' ? 'italic ' : ''}${sub}px ${serif}`;
        for (const row of lines(ctx, words[subtitleLanguage].question, w * .82)) {
          ctx.fillText(row, w * .5, subtitleY, w * .86);
          subtitleY += sub * 1.5;
        }
      }
    }
    ctx.shadowBlur = 0;
  }
}

export function paintLetter(canvas: HTMLCanvasElement, tree: HTMLCanvasElement, memories: string[], language: Language, theme: Theme, date: Date) {
  const copy = words[language].keepsake;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Letter canvas is unavailable');
  const width = 1360, inset = 106, lineHeight = 68;
  const treeTop = 254, treeHeight = 644, bodyTop = 972;
  const memoryFont = `500 42px ${serif}`;
  ctx.font = memoryFont;
  const paragraphs = memories.map(memory => lines(ctx, memory, width - inset * 2 - 49, true));
  const textHeight = paragraphs.reduce((height, rows) => height + rows.length * lineHeight + 26, 0);
  canvas.width = width;
  canvas.height = bodyTop + 170 + textHeight + 200;

  const paper = ctx.createLinearGradient(0, 0, width, canvas.height);
  paper.addColorStop(0, '#fcf3e0');
  paper.addColorStop(1, '#e4d1af');
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, width, canvas.height);
  ctx.strokeStyle = '#aa885a';
  ctx.lineWidth = 2;
  ctx.strokeRect(37, 37, width - 74, canvas.height - 74);
  ctx.strokeStyle = '#bfa681';
  ctx.lineWidth = 1;
  ctx.strokeRect(47, 47, width - 94, canvas.height - 94);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#86613c';
  ctx.font = `600 32px ${serif}`;
  ctx.fillText('DEAR DECEMBER', width / 2, 99);
  ctx.fillStyle = '#2e291f';
  ctx.font = `600 70px ${serif}`;
  ctx.fillText(copy.title, width / 2, 162, width - inset * 2);
  ctx.fillStyle = '#675136';
  ctx.font = `500 29px ${serif}`;
  ctx.fillText(new Intl.DateTimeFormat(language, { dateStyle: 'long' }).format(date), width / 2, 218);

  ctx.fillStyle = palettes[theme].background;
  ctx.fillRect(inset, treeTop, width - inset * 2, treeHeight);
  ctx.drawImage(tree, inset, treeTop, width - inset * 2, treeHeight);
  ctx.strokeStyle = '#aa885a';
  ctx.lineWidth = 2;
  ctx.strokeRect(inset - 4, treeTop - 4, width - inset * 2 + 8, treeHeight + 8);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#2e291f';
  ctx.font = `650 50px ${serif}`;
  ctx.fillText(copy.salutation, inset, bodyTop);
  ctx.fillStyle = '#675136';
  ctx.font = `500 36px ${serif}`;
  ctx.fillText(copy.introduction, inset, bodyTop + 82, width - inset * 2);

  let y = bodyTop + 170;
  for (const rows of paragraphs) {
    ctx.fillStyle = '#87633c';
    ctx.font = `34px ${serif}`;
    ctx.fillText('✧', inset, y + 5);
    ctx.fillStyle = '#2e291f';
    ctx.font = memoryFont;
    for (const row of rows) {
      ctx.fillText(row, inset + 48, y);
      y += lineHeight;
    }
    y += 26;
  }
  ctx.fillStyle = '#87633c';
  ctx.font = `italic 500 47px ${serif}`;
  ctx.fillText(copy.signoff, inset, y + 49);
}

export function makeRecording(width: number, height: number, format: typeof formats[number], audio: MediaStreamTrack | undefined, done: (blob?: Blob) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false })!;
  const stream = canvas.captureStream(30);
  if (audio) stream.addTrack(audio.clone());
  let recorder: MediaRecorder;
  try { recorder = new MediaRecorder(stream, { mimeType: format.mime, videoBitsPerSecond: 6_000_000 }); }
  catch (error) { stream.getTracks().forEach(track => track.stop()); throw error; }
  const chunks: Blob[] = [];
  recorder.ondataavailable = ({ data }) => { if (data.size) chunks.push(data); };
  let failed = false;
  recorder.onerror = () => { failed = true; };
  recorder.onstop = () => {
    stream.getTracks().forEach(track => track.stop());
    done(!failed && chunks.length ? new Blob(chunks, { type: recorder.mimeType }) : undefined);
  };
  try { recorder.start(600); }
  catch (error) { stream.getTracks().forEach(track => track.stop()); throw error; }
  return { ctx, stop: () => { if (recorder.state !== 'inactive') recorder.stop(); } };
}
