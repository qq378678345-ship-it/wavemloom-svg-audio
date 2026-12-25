// dsp/wav.ts —— 极简 RIFF/WAVE 解析（PCM 16-bit 单声道），返回归一化浮点样本 x[n] = int16[n] / 32768
export interface WavData {
  sampleRate: number;
  bits: number;
  channels: number;
  /** 归一化样本，范围 [-1, 1) */
  samples: Float64Array;
}

export class WavError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WavError';
  }
}

export function parseWav(buffer: ArrayBuffer): WavData {
  const view = new DataView(buffer);
  const u8 = new Uint8Array(buffer);
  const ascii = (at: number, len: number): string => {
    let s = '';
    for (let i = 0; i < len; i++) s += String.fromCharCode(u8[at + i] ?? 0);
    return s;
  };
  if (buffer.byteLength < 44) throw new WavError('文件过短：不足 44 字节，不是合法 WAV');
  if (ascii(0, 4) !== 'RIFF' || ascii(8, 4) !== 'WAVE') throw new WavError('缺少 RIFF/WAVE 标识');

  let pos = 12;
  let fmt: { format: number; channels: number; sampleRate: number; bits: number } | null = null;
  let dataAt = -1;
  let dataLen = -1;
  while (pos + 8 <= buffer.byteLength) {
    const id = ascii(pos, 4);
    const size = view.getUint32(pos + 4, true);
    const body = pos + 8;
    if (id === 'fmt ') {
      if (size < 16) throw new WavError('fmt 块过短');
      fmt = {
        format: view.getUint16(body, true),
        channels: view.getUint16(body + 2, true),
        sampleRate: view.getUint32(body + 4, true),
        bits: view.getUint16(body + 14, true),
      };
    } else if (id === 'data') {
      dataAt = body;
      dataLen = Math.min(size, buffer.byteLength - body);
    }
    pos = body + size + (size % 2);
  }
  if (!fmt) throw new WavError('缺少 fmt 块');
  if (dataAt < 0) throw new WavError('缺少 data 块');
  if (fmt.format !== 1) throw new WavError(`仅支持未压缩 PCM（format=1），收到 ${fmt.format}`);
  if (fmt.bits !== 16) throw new WavError(`仅支持 16-bit PCM，收到 ${fmt.bits}`);
  if (fmt.channels !== 1) throw new WavError(`仅支持单声道，收到 ${fmt.channels} 声道`);
  if (fmt.sampleRate <= 0) throw new WavError('采样率非法');
  if (dataLen < 2) throw new WavError('data 块为空');

  const n = dataLen >> 1;
  const samples = new Float64Array(n);
  for (let i = 0; i < n; i++) samples[i] = view.getInt16(dataAt + i * 2, true) / 32768;
  return { sampleRate: fmt.sampleRate, bits: fmt.bits, channels: fmt.channels, samples };
}
