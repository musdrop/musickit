/**
 * 生成一个测试用的单声道正弦波 WAV。
 *
 * 用途：证明采样注册链路是否真的接通（能否被发现、解码、注册并被渲染）。
 */

import { writeFileSync } from 'node:fs';

const sampleRate = 48000;
const duration = 0.3;
const frequency = 440;
const frames = Math.floor(sampleRate * duration);

const data = Buffer.alloc(frames * 2);
for (let i = 0; i < frames; i++) {
  const v = Math.sin((2 * Math.PI * frequency * i) / sampleRate) * 0.5;
  data.writeInt16LE(Math.round(v * 32767), i * 2);
}

const header = Buffer.alloc(44);
header.write('RIFF', 0);
header.writeUInt32LE(36 + data.length, 4);
header.write('WAVE', 8);
header.write('fmt ', 12);
header.writeUInt32LE(16, 16);
header.writeUInt16LE(1, 20); // PCM
header.writeUInt16LE(1, 22); // mono
header.writeUInt32LE(sampleRate, 24);
header.writeUInt32LE(sampleRate * 2, 28);
header.writeUInt16LE(2, 32);
header.writeUInt16LE(16, 34);
header.write('data', 36);
header.writeUInt32LE(data.length, 40);

const out = process.argv[2];
if (!out) throw new Error('usage: node make-test-wav.mjs <output.wav>');
writeFileSync(out, Buffer.concat([header, data]));
process.stdout.write(`wrote ${out} (${44 + data.length} bytes)\n`);
