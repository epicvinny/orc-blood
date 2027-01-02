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
const gridCode = source('tide_grid');
const code = gridCode + source('tide_source') + source('tide_step');
const foam = gridCode + source('tide_froth') + source('tide_source') + source('tide_foam');
const more = {
  hull:source('water_stir').match(/fn inside_hull[^]+?\n}/)[0] + '\n' +
    source('water_wet').match(/fn wash_share[^]+?\n}/)[0] + `
    @group(0) @binding(0) var<storage,read_write> white: array<vec4f>;
    @compute @workgroup_size(1)
    fn cs() {
      // Even a foaming wake under the planks must not show through.
      white[0] = vec4f(wash_share(0.0, 0.1, inside_hull(vec2f(0.0)) + 1.0),
                       wash_share(0.1, 0.1, inside_hull(vec2f(0.6, 0.79))),
                       wash_share(0.0, 0.1, inside_hull(vec2f(0.6, 0.81))),
                       wash_share(1.0, 1.0, 0.0));
    }`,
  sample:source('water_live').replace('@group(2) @binding(15)','@group(0) @binding(0)')+`
    @group(0) @binding(1) var<storage,read_write> shares: array<vec2f>;
    @compute @workgroup_size(1)
    fn cs(@builtin(global_invocation_id) id: vec3u) {
      let side = vec2f(f32(live.n-1)*live.cell);
      let inset = f32(id.x)-1.0;
      let near = vec2f(inset,side.y*0.5);
      let point = select(near,side-near,id.y>1u);
      let at = live.start+select(point,point.yx,id.y%2u==1u);
      shares[id.y*6u+id.x] = vec2f(live_at(at).share,live_damp(at).w);
    }`,
  chart:gridCode + source('tide_chart'),
  fill:gridCode + source('tide_fill'),
  draw:gridCode + source('tide_froth') + source('water_live').split('@group(2)')[0] + source('tide_draw'),
  plan:gridCode + source('tide_clock'),
  force:gridCode + 'const PI = 3.14159265;\n' +
    source('waves').replace('@group(2) @binding(0)','@group(0) @binding(1)') + source('tide_force'),
};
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
  const {answers:results,trailMetres,runUp} = await page.evaluate(async ({code,foam,n,tanks,more}) => {
    const adapter = await navigator.gpu.requestAdapter({powerPreference:'high-performance'});
    if (!adapter || adapter.info?.isFallbackAdapter) throw Error('A hardware WebGPU adapter is required.');
    const device = await adapter.requestDevice();
    const buffers = [];
    const textures = [];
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
      const grid = make(64,U.UNIFORM|U.COPY_DST);
      const shape = new Uint32Array(16);
      shape[4] = n;
      new Float32Array(shape.buffer)[5] = 0.0625;
      device.queue.writeBuffer(grid,0,shape);
      const state = make(bytes,U.STORAGE|U.COPY_DST|U.COPY_SRC);
      const trial = make(bytes,U.STORAGE);
      const rim = make(bytes,U.STORAGE|U.COPY_DST|U.COPY_SRC);
      device.queue.writeBuffer(rim,0,new Float32Array(n*n*4).fill(-1));
      const clock = make(16,U.STORAGE|U.COPY_DST);
      const floor = make(2*bytes,U.STORAGE|U.COPY_DST|U.COPY_SRC);
      const balance = make(bytes,U.STORAGE);
      const pour = make(bytes/2,U.STORAGE|U.COPY_SRC|U.COPY_DST);
      const sea = new Float32Array(n*n*8);
      for (let i=0;i<n*n;i++) sea[i*8+2] = 1;
      device.queue.writeBuffer(floor,0,sea);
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
            entries:[grid,state,trial,rim,clock,part,floor,balance].map((buffer,binding) => ({binding,resource:{buffer}}))});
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
        entries:[grid,state,clock,trail,balance,pour].map((buffer,binding) => ({binding,resource:{buffer}}))});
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
      // A chart with a fall, a bend and two exposed stones. Exercise
      // the real fresh-cell, body, integration, foam and output passes.
      async function kernel(source) {
        const module = device.createShaderModule({code:source});
        return device.createComputePipelineAsync({layout:'auto',compute:{module,entryPoint:'cs'}});
      }
      function run(pipe, buffers, size=n/8) {
        const group = device.createBindGroup({layout:pipe.getBindGroupLayout(0),
          entries:buffers.map((buffer,binding) => ({binding,resource:{buffer}}))});
        return encoder => {
          const pass = encoder.beginComputePass();
          pass.setPipeline(pipe);
          pass.setBindGroup(0,group);
          pass.dispatchWorkgroups(size,size);
          pass.end();
        };
      }
      const hull = make(16,U.STORAGE|U.COPY_SRC);
      const mask = device.createCommandEncoder();
      run(await kernel(more.hull),[hull],1)(mask);
      mask.copyBufferToBuffer(hull,0,read,0,16);
      device.queue.submit([mask.finish()]);
      await read.mapAsync(GPUMapMode.READ);
      const white = new Float32Array(read.getMappedRange()).slice(0,4);
      read.unmap();
      if (white.join() !== '0,0,1,0') throw Error('Foam inside, at the rim, outside and on deck: '+white);
      const water = make(65536,U.UNIFORM|U.COPY_DST);
      const past = make(bytes,U.STORAGE);
      const bodies = make(2*12*48,U.STORAGE|U.COPY_DST);
      const live = make(2*bytes+16,U.STORAGE|U.COPY_SRC);
      const picture = make(2*bytes,U.MAP_READ|U.COPY_DST);
      const push = run(await kernel(more.force),[grid,water,floor,state,rim,clock,past,bodies,pour]);
      const plan = run(await kernel(more.plan),[grid,clock],1);
      const trace = run(foaming,[grid,state,clock,trail,balance,pour]);
      const draw = run(await kernel(more.draw),[grid,state,rim,past,floor,live,trail,clock,pour]);
      function stage(part,finish) {
        const rule = make(16,U.UNIFORM|U.COPY_DST);
        const data = new Uint32Array([part,finish,0,0]);
        new Float32Array(data.buffer).set([0.034,7],2);
        device.queue.writeBuffer(rule,0,data);
        return run(pipeline,[grid,state,trial,rim,clock,rule,floor,balance],Math.ceil(n/15));
      }
      const rest = stage(0,2);
      const steps = Array.from({length:8},(_,i) => stage(i>>1,i%2));
      // Rasterise actual river vertices. A mapped vertex has a travel
      // time where an ordinary vertex has its speed. Check both axes
      // after the bed has turned the measured velocity into momentum.
      async function survey() {
        const T = GPUTextureUsage;
        function texture(format, size=[n,n]) {
          const t = device.createTexture({size,format,usage:T.RENDER_ATTACHMENT|T.TEXTURE_BINDING|T.COPY_DST});
          textures.push(t);
          return t;
        }
        const current = texture('rgba8unorm',[3,1,2]);
        const pixels = [153,51,0,0, 25,128,0,0, 102,204,0,0];
        device.queue.writeTexture({texture:current},new Uint8Array(pixels),{},[3,1]);
        const channel = texture('rgba16float');
        const mouth = texture('r16float');
        const bottom = texture('r16float',[1,1]);
        const basin = make(32,U.UNIFORM|U.COPY_DST);
        const module = device.createShaderModule({code:more.chart});
        const chart = await device.createRenderPipelineAsync({layout:'auto',
          vertex:{module,entryPoint:'vs',buffers:[{arrayStride:64,attributes:[0,1,2,3].map(
            shaderLocation => ({shaderLocation,offset:16*shaderLocation,format:'float32x4'}))}]},
          fragment:{module,entryPoint:'fs',targets:[channel,mouth].map(t => ({format:t.format}))}});
        const fill = await kernel(more.fill);
        const bind = (pipe,index,items) => device.createBindGroup({layout:pipe.getBindGroupLayout(index),
          entries:items.map((item,binding) => ({binding,resource:item.createView ? item.createView() : {buffer:item}}))});
        const vertices = [];
        const cases = [
          ['bend',0.3,0.4,0], ['eddy',0,1,0], ['mouth',-1,0,0.5], ['bad chart',1,0,0],
        ];
        for (let i=0;i<cases.length;i++) {
          const [,x,z,sea] = cases[i];
          for (const [u,v] of [[0,0],[1,0],[0,1],[1,0],[0,1],[1,1]]) {
            vertices.push((i+u)*n/32,2,v*n/8,1, x,z,0,51, (i+0.5)/3,0.5,0,i===3?1:-1, 0,0,sea,2);
          }
        }
        const verts = make(vertices.length*4,U.VERTEX|U.COPY_DST);
        device.queue.writeBuffer(verts,0,new Float32Array(vertices));
        const encoder = device.createCommandEncoder();
        const pass = encoder.beginRenderPass({colorAttachments:[channel,mouth].map(t =>
          ({view:t.createView(),loadOp:'clear',storeOp:'store'}))});
        pass.setPipeline(chart);
        pass.setBindGroup(0,bind(chart,0,[grid]));
        pass.setBindGroup(1,bind(chart,1,[current]));
        pass.setVertexBuffer(0,verts);
        pass.draw(vertices.length/16);
        pass.end();
        const compute = encoder.beginComputePass();
        compute.setPipeline(fill);
        compute.setBindGroup(0,bind(fill,0,[grid,bottom,channel,mouth,bottom,floor,basin]));
        compute.dispatchWorkgroups(n/8,n/8);
        compute.end();
        push(encoder);
        async function row(commands) {
          commands.copyBufferToBuffer(state,n*n*8,read,0,n*16);
          device.queue.submit([commands.finish()]);
          await read.mapAsync(GPUMapMode.READ);
          const result = new Float32Array(read.getMappedRange()).slice();
          read.unmap();
          return result;
        }
        const first = await row(encoder);
        for (let i=0;i<cases.length;i++) {
          const [name,x,z,sea] = cases[i];
          const a = (pixels[i*4]??0)*10/255-2, b = (pixels[i*4+1]??0)*8/255-4;
          const k = i===3 ? 0 : (1-sea)/Math.hypot(x,z);
          const j = (i+0.5)*n;
          const [h,mx,mz] = first.slice(j,j+3);
          if (!(Math.abs(h-(1.8-2*sea))<0.001 && Math.abs(mx/h-k*(a*x-b*z))<0.005 &&
                Math.abs(mz/h-k*(a*z+b*x))<0.005)) throw Error(name+' gave '+[h,mx/h,mz/h]);
        }
        // Corrupt just one column at a time. No neighbour should see it.
        const bad = [[NaN,0,0,0],[1,Infinity,0,0],[1,0,-Infinity,0],[1,0,0,NaN],[1,9,9,0],[1,-12.01,0,0]];
        for (let i=0;i<bad.length;i++) {
          device.queue.writeBuffer(state,n*n*8+(8+i)*16,new Float32Array(bad[i]));
        }
        const repair = device.createCommandEncoder();
        push(repair);
        const fixed = await row(repair);
        for (let i=0;i<bad.length;i++) {
          const j = (8+i)*4;
          if (!fixed.slice(j,j+4).every((x,k) => x===first[j+k])) throw Error('column '+i+' did not return to its chart');
        }
        // A bare bank can carry wash higher than the cut through a post.
        const coast = device.createCommandEncoder();
        coast.beginRenderPass({colorAttachments:[channel,mouth].map((t,i) => ({view:t.createView(),
          loadOp:'clear',storeOp:'store',clearValue:[i,0,0,0]}))}).end();
        device.queue.writeBuffer(basin,16,new Float32Array([-0.65]));
        const land = coast.beginComputePass();
        land.setPipeline(fill);
        land.setBindGroup(0,bind(fill,0,[grid,bottom,channel,mouth,bottom,floor,basin]));
        land.dispatchWorkgroups(n/8,n/8);
        land.end();
        coast.copyBufferToBuffer(floor,0,read,0,32);
        device.queue.submit([coast.finish()]);
        await read.mapAsync(GPUMapMode.READ);
        const bank = new Float32Array(read.getMappedRange());
        if (!(bank[0]>0.6 && bank[6]===1)) throw Error('The top of a bare bank cannot take wash');
        read.unmap();
      }
      const bed = new Float32Array(n*n*8);
      for (let y=0;y<n;y++) for (let x=0;x<n;x++) {
        const level = 4 - 0.001*x;
        const stone = (x-76)**2+(y-69)**2 < 35 || (x-114)**2+(y-107)**2 < 12;
        const h = stone ? -0.17 : 0.24 + 0.026*Math.sin(x*0.16+y*0.1);
        bed.set([level-h,level,0,0,x<90 ? 2.4 : 0.85,0.24*Math.sin(x/12),1,1],8*(x+y*n));
      }
      shape[2] = shape[3] = n;
      const values = new Float32Array(shape.buffer);
      values[5] = 0.125;
      values[7] = 1;
      device.queue.writeBuffer(grid,0,shape);
      device.queue.writeBuffer(clock,0,new Uint32Array(4));
      await survey();
      device.queue.writeBuffer(floor,0,bed);
      async function reach(start,length) {
        for (let i=0;i<length;i+=12) {
          const encoder = device.createCommandEncoder();
          if (start+i===0) rest(encoder);
          for (let j=i;j<Math.min(length,i+12);j++) {
            push(encoder);
            plan(encoder);
            for (const step of steps) step(encoder);
            trace(encoder);
          }
          if (i+12>=length) {
            draw(encoder);
            encoder.copyBufferToBuffer(live,16,picture,0,2*bytes);
          }
          device.queue.submit([encoder.finish()]);
        }
        await picture.mapAsync(GPUMapMode.READ);
        const p = new Uint32Array(picture.getMappedRange());
        let moved = 0, white = 0, air = 0, high = 0, low = 0, furthest = 0;
        const levels = new Float32Array(p.buffer);
        for (let j=0;j<n*n;j++) {
          high = Math.max(high,levels[j*4]);
          low = Math.min(low,levels[j*4]);
          if ((p[j*4]&0x7fffffff) || ((p[j*4+1]|p[j*4+2])&0x7fff7fff)) moved++;
          for (let k=0;k<4;k++) {
            const word = p[bytes/4+j*4+k];
            if ((word&255)>12) furthest = Math.max(furthest,(j%n+0.5)*values[5]);
            if (word&65535) white++;
            if (word&0xff0000) air++;
          }
        }
        picture.unmap();
        return {moved,white,air,high,low,furthest};
      }
      const still = await reach(0,600);
      if (still.moved || still.white || still.air) throw Error('A chart at rest changed '+JSON.stringify(still));
      shape[2] = shape[3] = 0;
      shape[11] = 1;
      device.queue.writeBuffer(grid,0,shape);
      device.queue.writeBuffer(bodies,0,new Float32Array([14.8,12.1,10,0.46,0,2.2,0.1,0.8]));
      const wake = await reach(600,12);
      if (!wake.moved || !wake.white || !wake.air) throw Error('A foot left no wake '+JSON.stringify(wake));
      shape[11] = 0;
      device.queue.writeBuffer(grid,0,shape);
      const faded = await reach(612,600);
      if (faded.white || faded.air) throw Error('Foam remained after ten seconds '+JSON.stringify(faded));
      // Both legs cross the current for a fifth of a second. The bow
      // rises and the hollow fills behind. The current takes the air on.
      const legs = new Float32Array(2*12*12);
      for (let i=0;i<12;i++) for (let k=0;k<2;k++) {
        legs.set([13.8+k*0.35,11+i/20,0.13,i===3?0.65:0,0,3],(i*2+k)*12);
      }
      device.queue.writeBuffer(bodies,0,legs);
      shape[13] = 1212;
      shape[12] = 1;
      device.queue.writeBuffer(grid,0,shape);
      const bow = await reach(1212,12);
      if (!(bow.high>0.01 && bow.low< -0.01 && bow.white>40 && bow.air>40)) throw Error('Weak bow '+JSON.stringify(bow));
      shape[12] = 0;
      device.queue.writeBuffer(grid,0,shape);
      const behind = await reach(1224,30);
      if (!(behind.furthest>bow.furthest && behind.air)) throw Error('Wake failed to travel '+JSON.stringify([bow,behind]));
      const gone = await reach(1254,570);
      if (gone.white || gone.air) throw Error('Both legs left permanent foam '+JSON.stringify(gone));
      // A fixed body in a two metre per second reach. Count only
      // fresh foam above 12/255, both on a cut and in steady flow.
      for (let i=0;i<n*n;i++) bed.set([-0.8,0,0,0,2,0,1,1],8*i);
      device.queue.writeBuffer(floor,0,bed);
      device.queue.writeBuffer(clock,0,new Uint32Array(4));
      shape[2] = shape[3] = n;
      shape[11] = 1;
      shape[13] = 0;
      device.queue.writeBuffer(grid,0,shape);
      device.queue.writeBuffer(bodies,0,new Float32Array([8,12,0,0.56,-2,0,0.15,0.6,0,0,0,-1]));
      const firstWake = await reach(0,100);
      shape[2] = shape[3] = 0;
      device.queue.writeBuffer(grid,0,shape);
      const steady = await reach(100,240);
      for (const plume of [firstWake,steady]) {
        const distance = plume.furthest-8;
        if (distance < 5 || distance > 8) throw Error('Foam trail in metres '+[firstWake.furthest-8,steady.furthest-8]);
      }
      shape[11] = 0;
      device.queue.writeBuffer(grid,0,shape);
      // A single tall cell should draw halfway to its four neighbours.
      // Read both buffers to make sure the step still gets the full peak.
      const mid = n*n/2+n/2;
      const spike = new Float32Array(4*n*n);
      spike[4*mid] = 0.032;
      device.queue.writeBuffer(state,0,spike);
      device.queue.writeBuffer(rim,0,new Float32Array(4*n*n));
      const peak = device.createCommandEncoder();
      draw(peak);
      peak.copyBufferToBuffer(live,16+(mid-1)*16,read,0,48);
      peak.copyBufferToBuffer(state,mid*16,read,48,16);
      device.queue.submit([peak.finish()]);
      await read.mapAsync(GPUMapMode.READ);
      const drawn = new Float32Array(read.getMappedRange());
      if (!(drawn[4]===drawn[12]/2 && drawn[0]===drawn[8] && drawn[0]===drawn[12]/8 &&
          drawn[12]===spike[4*mid])) throw Error('Drawing a peak changed its shape in the solve');
      read.unmap();
      // Both the water and the stain must vanish before the boundary
      // on all four sides. Exercise the samplers used by the picture.
      const sample = device.createCommandEncoder();
      const shares = make(4*6*8,U.STORAGE|U.COPY_SRC);
      const edges = await kernel(more.sample);
      const edgeGroup = device.createBindGroup({layout:edges.getBindGroupLayout(0),
        entries:[live,shares].map((buffer,binding) => ({binding,resource:{buffer}}))});
      const pass = sample.beginComputePass();
      pass.setPipeline(edges);
      pass.setBindGroup(0,edgeGroup);
      pass.dispatchWorkgroups(6,4);
      pass.end();
      sample.copyBufferToBuffer(shares,0,read,0,shares.size);
      device.queue.submit([sample.finish()]);
      await read.mapAsync(GPUMapMode.READ);
      const fade = new Float32Array(read.getMappedRange(),0,48);
      const expected = [0,0,0.15625,0.5,0.84375,1];
      if (!fade.every((x,i) => x===expected[(i>>1)%6])) throw Error('Edge of the patch is visible '+fade);
      read.unmap();
      // At a cut the breaker must advance from its earlier phase.
      // A thin film on dry land drains without a second uphill push.
      shape[13] = 0;
      device.queue.writeBuffer(grid,0,shape);
      const beach = new Float32Array(n*n*8);
      const wash = new Float32Array(n*n*4);
      for (let i=0;i<n*n;i++) {
        const bank = i%n<n/2;
        beach.set([bank?0.18:-0.2,0,1,bank?-0.2:0.6,0,0,1,0],i*8);
        wash[4*i] = bank?0.008:0.2;
        wash[4*i+3] = beach[8*i];
      }
      device.queue.writeBuffer(state,0,wash);
      device.queue.writeBuffer(floor,0,beach);
      device.queue.writeBuffer(water,0,new Float32Array([0,0.5,0,1]));
      device.queue.writeBuffer(water,14*16,new Float32Array([0.15,0.21,0.25,0.25]));
      async function film(tick) {
        device.queue.writeBuffer(clock,0,new Uint32Array([0,tick,0,0]));
        const encoder = device.createCommandEncoder();
        push(encoder);
        encoder.copyBufferToBuffer(state,n*n*8,read,0,n*8);
        encoder.copyBufferToBuffer(rim,n*n*8+n*8,read,n*8,n*8);
        device.queue.submit([encoder.finish()]);
        await read.mapAsync(GPUMapMode.READ);
        const a = new Float32Array(read.getMappedRange()).slice();
        read.unmap();
        return a;
      }
      const early = await film(0);
      const late = await film(60);
      if (!(late[0]<early[0] && early[0]<0.008 && late.some((x,i) => i>=n*2 && Math.abs(x-early[i])>0.04))) {
        throw Error('A stationary breaker or a stranded sheet');
      }
      // The upper part of a damp bank drains faster than the foot,
      // even after the crest is gone and both surfaces are bare.
      for (let i=0;i<n*n;i++) {
        beach[8*i] = i%2 ? 0.16 : 0.02;
        wash[4*i] = 0.0;
        wash[4*i+3] = beach[8*i];
      }
      device.queue.writeBuffer(floor,0,beach);
      device.queue.writeBuffer(state,0,wash);
      device.queue.writeBuffer(water,14*16,new Float32Array([0.0,0.0,0.25,0.0]));
      device.queue.writeBuffer(pour,0,new Float32Array(n*n*2).fill(1));
      const drain = device.createCommandEncoder();
      push(drain);
      drain.copyBufferToBuffer(pour,0,read,0,16);
      device.queue.submit([drain.finish()]);
      await read.mapAsync(GPUMapMode.READ);
      const damp = new Float32Array(read.getMappedRange()).slice(0,4);
      read.unmap();
      if (!(damp[3]<damp[1] && damp[1]<1 && damp[3]>0.98)) throw Error('Drying order '+damp);
      // One metre incident height on a 12 percent beach. Read the
      // column depth and the sign of the flux, before and after turn.
      for (let i=0;i<n*n;i++) {
        const inland = (i%n+0.5)*values[5];
        beach.set([0.12*inland,0,1,-inland/1.6,0,0,1,0],8*i);
        wash.set([0,0,0,0.12*inland],4*i);
      }
      values[10] = 1;
      device.queue.writeBuffer(grid,0,shape);
      device.queue.writeBuffer(floor,0,beach);
      device.queue.writeBuffer(state,0,wash);
      device.queue.writeBuffer(water,14*16,new Float32Array([0.30,0.42,0.25,0.07]));
      const surge = await film(0);
      // Keep the gauge covered through the turn. Read the flux
      // while the front still lies beyond the two-metre mark.
      await film(68);
      const ebb = await film(69);
      let runUp = 0;
      for (let i=0;i<n/2;i++) if (surge[4*i]>0.004) runUp = (i+0.5)*values[5];
      if (!(runUp>=3 && runUp<=6 && surge[65]>0 && ebb[65]<0)) {
        throw Error('Run in metres and flux before and after turn '+[runUp,surge[65],ebb[65]]);
      }
      // A low crest at the same gauge seeds sparse bubbles, well
      // below the rate of entrainment at a breaking front.
      const gauge = n*n/2+16;
      device.queue.writeBuffer(floor,32*gauge,new Float32Array([-0.04,0,1,0,0,0,1,0]));
      device.queue.writeBuffer(state,16*gauge,new Float32Array([0.04,0,0,-0.04]));
      device.queue.writeBuffer(water,14*16,new Float32Array([0.03,0.05,0.25,0.07]));
      await film(0);
      const skim = device.createCommandEncoder();
      skim.copyBufferToBuffer(pour,8*gauge,read,0,8);
      device.queue.submit([skim.finish()]);
      await read.mapAsync(GPUMapMode.READ);
      const rate = new Float32Array(read.getMappedRange())[0];
      read.unmap();
      if (!(rate>0 && rate<=1)) throw Error('Shallow foam rate '+rate);
      const error = await device.popErrorScope();
      if (error) throw Error(error.message);
      return {answers, trailMetres:[firstWake.furthest-8,steady.furthest-8],runUp};
    } finally {
      for (const t of textures) t.destroy();
      for (const b of buffers) b.destroy();
      device.destroy();
    }
  }, {code,foam,n,tanks,more});
  console.log('bend, eddy, mouth and damaged cells checked, chart unchanged for 600 steps, wake raised, foam and air gone in ten seconds');
  console.log('fresh foam after a cut and in steady flow, metres', ...trailMetres);
  console.log('run-up on a 12 percent beach, metres',runUp);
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
