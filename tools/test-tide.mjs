// Run the five sections of kit/plain/tide_tests.blood on the card.
// No game or assets. Read the middle row after the two-dimensional solve.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { once } from 'node:events';
import path from 'node:path';
import { launch } from '../cli/lib/browser.mjs';

const here = path.join(import.meta.dirname, '../kit/plain');
const source = name => fs.readFileSync(path.join(here, name + '.wgsl'), 'utf8');
const code = source('tide_grid') + source('tide_step');
const foam = source('tide_grid') + source('tide_froth') + source('tide_foam');
const gauges = fs.readFileSync(path.join(here, 'tide_tests.blood'), 'utf8');
const expected = new Map(Array.from(gauges.matchAll(/const TANK_([A-Z]+): .*? = \[(.*?)\]/g),
  ([,name,depths]) => [name.toLowerCase(),depths.split(',').map(Number)]));
const n = 192;
const tanks = [
  ['lake', 80, 0, i => { const z = i*37%31/32; return [Math.max(0,0.75-z),0,0,z]; }],
  ['mass', 96, 0.034, i => [i >= 86 && i < 106 ? 0.75 : 0.5,0,0,0]],
  ['dam', 180, 0, i => [i < 96 ? 1 : 0.25,0,0,0]],
  ['jump', 120, 0, i => [i < 96 ? 0.25 : 0.75,Math.sqrt(0.5*9.81*0.25*0.75),0,0]],
  ['slope', 960, 0.034, i => {
    const z = Math.max(-0.25,(i-105)*0.0125);
    const pulse = 0.14*Math.exp(-(((i-78)/7)**2));
    return [Math.max(0,pulse-z),pulse*Math.sqrt(0.25*9.81),0,z];
  }],
].map(([name,steps,rough,make]) => ({ name, steps, rough, row: Array.from({length:n},(_,i) => make(i)).flat() }));

const server = http.createServer((_, res) => res.end('<!doctype html>'));
server.listen(0, '127.0.0.1');
await once(server, 'listening');
let browser;
try {
  browser = await launch({card:true});
  const page = await browser.newPage();
  await page.goto('http://127.0.0.1:' + server.address().port);
  const results = await page.evaluate(async ({code,foam,n,tanks}) => {
    const adapter = await navigator.gpu.requestAdapter({powerPreference:'high-performance'});
    if (!adapter || adapter.info?.isFallbackAdapter) throw Error('A hardware WebGPU adapter is required.');
    const device = await adapter.requestDevice();
    const buffers = [];
    try {
      device.pushErrorScope('validation');
      const module = device.createShaderModule({code});
      const errors = (await module.getCompilationInfo()).messages.filter(m => m.type === 'error');
      if (errors.length) throw Error(errors.map(m => m.lineNum + ' ' + m.message).join('\n'));
      const pipeline = await device.createComputePipelineAsync({layout:'auto',compute:{module,entryPoint:'cs'}});
      const U = GPUBufferUsage;
      const make = (size,usage) => {
        const buffer = device.createBuffer({size,usage});
        buffers.push(buffer);
        return buffer;
      };
      const bytes = n*n*16;
      const grid = make(48,U.UNIFORM|U.COPY_DST);
      const shape = new Uint32Array(12);
      shape[4] = n;
      new Float32Array(shape.buffer)[5] = 0.0625;
      device.queue.writeBuffer(grid,0,shape);
      const state = make(bytes,U.STORAGE|U.COPY_DST|U.COPY_SRC);
      const trial = make(bytes,U.STORAGE);
      const rim = make(bytes,U.STORAGE|U.COPY_DST);
      device.queue.writeBuffer(rim,0,new Float32Array(n*n*4).fill(-1));
      const clock = make(16,U.STORAGE|U.COPY_DST);
      device.queue.writeBuffer(clock,0,new Uint32Array([0,0,4,0]));
      const read = make(n*16,U.MAP_READ|U.COPY_DST);
      const answers = {};
      for (const {name,steps,rough,row} of tanks) {
        const whole = new Float32Array(n*n*4);
        for (let y=0;y<n;y++) whole.set(row,y*n*4);
        device.queue.writeBuffer(state,0,whole);
        const groups = [0,1].map(finish => {
          const part = make(16,U.UNIFORM|U.COPY_DST);
          const data = new Uint32Array([0,finish,0,0]);
          new Float32Array(data.buffer).set([rough,7],2);
          device.queue.writeBuffer(part,0,data);
          return device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
            entries:[grid,state,trial,rim,clock,part].map((buffer,binding) => ({binding,resource:{buffer}}))});
        });
        for (let first=0;first<steps;first+=24) {
          const encoder = device.createCommandEncoder();
          for (let i=first;i<Math.min(first+24,steps);i++) {
            for (const group of groups) {
              const pass = encoder.beginComputePass();
              pass.setPipeline(pipeline);
              pass.setBindGroup(0,group);
              pass.dispatchWorkgroups(Math.ceil(n/15),Math.ceil(n/15));
              pass.end();
            }
          }
          const wash = name === 'slope' && first+24 === 360;
          const last = first+24 >= steps;
          if (last || wash) encoder.copyBufferToBuffer(state,n*n*8,read,0,n*16);
          device.queue.submit([encoder.finish()]);
          if (last || wash) {
            await read.mapAsync(GPUMapMode.READ);
            answers[wash ? 'wash' : name] = Array.from(new Float32Array(read.getMappedRange()));
            read.unmap();
          }
        }
      }
      // Clear still water, then a fast stream meeting a slower one.
      // Uniform advection by one fine cell should move its fresh foam
      // and leave both lace and bubbles in the same parcel.
      const frothModule = device.createShaderModule({code:foam});
      const foaming = await device.createComputePipelineAsync({layout:'auto',compute:{module:frothModule,entryPoint:'cs'}});
      const trail = make(2*bytes,U.STORAGE|U.COPY_SRC);
      const binding = device.createBindGroup({layout:foaming.getBindGroupLayout(0),
        entries:[grid,state,clock,trail].map((buffer,binding) => ({binding,resource:{buffer}}))});
      async function foamRow(layer, velocity) {
        const stream = new Float32Array(n*n*4);
        for (let i=0;i<n*n;i++) {
          stream[4*i] = 0.25;
          stream[4*i+1] = 0.25*velocity(i%n);
        }
        device.queue.writeBuffer(state,0,stream);
        device.queue.writeBuffer(clock,0,new Uint32Array([0,2,4,layer]));
        const encoder = device.createCommandEncoder();
        const pass = encoder.beginComputePass();
        pass.setPipeline(foaming);
        pass.setBindGroup(0,binding);
        pass.dispatchWorkgroups(n/8,n/8);
        pass.end();
        encoder.copyBufferToBuffer(trail,layer*bytes+n*n*8,read,0,n*16);
        device.queue.submit([encoder.finish()]);
        await read.mapAsync(GPUMapMode.READ);
        const row = Array.from(new Uint32Array(read.getMappedRange())).filter((_,i) => i%4 < 2);
        read.unmap();
        return row;
      }
      if ((await foamRow(0,() => 0)).some(x => x !== 0)) throw Error('still water made foam');
      const born = await foamRow(1,i => i < 96 ? 2.5 : 0);
      const next = await foamRow(0,() => 1.875);
      const front = row => row.findIndex(x => (x&2047) > 0);
      const at = front(next);
      if (front(born) < 0 || at !== front(born)+1 || !((next[at]>>11)&2047) || !(next[at]>>>22)) {
        throw Error('the jump must leave fresh foam, lace and air one fine cell downstream');
      }
      const error = await device.popErrorScope();
      if (error) throw Error(error.message);
      return answers;
    } finally {
      for (const b of buffers) b.destroy();
      device.destroy();
    }
  }, {code,foam,n,tanks});
  const h = name => results[name].filter((_,i) => i%4 === 0);
  for (const [name,row] of Object.entries(results)) {
    assert(row.every(Number.isFinite) && h(name).every(x => x >= 0),name);
    const wanted = expected.get(name);
    const err = Math.max(...[75,80,95,96,106,112,116,128].map((i,k) => Math.abs(h(name)[i]-wanted[k])));
    assert(err < 0.0005, name + ' differs by ' + err + ' m');
    console.log(name, 'largest difference in metres', err);
  }
  assert(Math.max(...results.lake.map((v,i) => Math.abs(v-tanks[0].row[i]))) < 0.00001);
  assert(Math.abs(h('mass').reduce((a,b) => a+b)-101) < 0.0001);
  const g = 9.81, c = Math.sqrt(g);
  let lo = 0.25, hi = 1;
  for (let k=0;k<30;k++) {
    const m = (lo+hi)/2;
    if ((m-0.25)*Math.sqrt(0.5*g*(4+1/m)) > 2*(c-Math.sqrt(g*m))) hi = m;
    else lo = m;
  }
  const u = 2*(c-Math.sqrt(g*lo));
  let error = 0, total = 0;
  for (let i=58;i<134;i++) {
    const s = (i-95.5)*0.0625/0.75;
    const exact = s < -c ? 1 : s < u-Math.sqrt(g*lo) ? ((2*c-s)/3)**2/g : s < u*lo/(lo-0.25) ? lo : 0.25;
    error += Math.abs(h('dam')[i]-exact);
    total += exact;
  }
  console.log('relative dam error',error/total,'jump',h('jump')[112],'wash and retreat',h('wash')[106],h('slope')[106]);
  assert(error/total < 0.03);
  assert(Math.abs(h('jump')[112]-0.75) < 0.01);
  assert(h('wash')[106] > 0.004 && h('slope')[106] < 0.004);
} finally {
  await browser?.close();
  server.close();
}
