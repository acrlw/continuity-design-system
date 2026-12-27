import { cornerShaders } from './shaders.js';

// Each layer owns one context. Never attach a WebGL context to a DOM control.
export function createCornerGPU(canvas, degree, fit) {
  const gl = canvas.getContext('webgl2', {
    alpha:true, premultipliedAlpha:true, antialias:false, depth:false, stencil:false,
    preserveDrawingBuffer:false
  });
  if (!gl || gl.isContextLost()) throw new Error('WebGL 2 unavailable');
  const source = cornerShaders(degree,fit);
  const program = gl.createProgram(), buffer = gl.createBuffer();
  function dispose(releaseContext=false) {
    gl.deleteBuffer(buffer);
    gl.deleteProgram(program);
    if (releaseContext && !gl.isContextLost())
      gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  let screen;
  try {
    for (const [kind,code] of [[gl.VERTEX_SHADER,source.vertex],[gl.FRAGMENT_SHADER,source.fragment]]) {
      const shader = gl.createShader(kind);
      gl.shaderSource(shader,code);
      gl.compileShader(shader);
      gl.attachShader(program,shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) {
      const logs = (gl.getAttachedShaders(program) || []).map(s=>gl.getShaderInfoLog(s));
      throw new Error([gl.getProgramInfoLog(program),...logs].filter(Boolean).join('\n') || 'WebGL program unavailable');
    }
    gl.useProgram(program);
    gl.uniform4fv(gl.getUniformLocation(program,'edge[0]'),new Float32Array(source.edge));
    gl.uniform2fv(gl.getUniformLocation(program,'power[0]'),new Float32Array(source.power));
    screen = gl.getUniformLocation(program,'screen');
    gl.disable(gl.DITHER);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    for (let i=0; i<4; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i,4,gl.FLOAT,false,64,16*i);
      gl.vertexAttribDivisor(i,1);
    }
  } catch (error) {
    dispose();
    throw error;
  }
  let capacity = 0;
  return {
    draw(data,count) {
      if (gl.isContextLost()) throw new Error('WebGL context lost');
      if (gl.drawingBufferWidth !== canvas.width || gl.drawingBufferHeight !== canvas.height)
        throw new RangeError('WebGL drawing buffer is smaller than the requested layer');
      gl.viewport(0,0,canvas.width,canvas.height);
      gl.uniform2f(screen,canvas.width,canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (!count) return;
      if (capacity < data.byteLength) {
        capacity = data.byteLength;
        gl.bufferData(gl.ARRAY_BUFFER,capacity,gl.DYNAMIC_DRAW);
      }
      gl.bufferSubData(gl.ARRAY_BUFFER,0,data,0,count*16);
      gl.drawArraysInstanced(gl.TRIANGLES,0,6,count);
    },
    dispose
  };
}
