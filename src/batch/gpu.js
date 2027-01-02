import { cornerShaders, cornerCoefficients } from './shaders.js';

// Each layer owns one context. Never attach a WebGL context to a DOM control.
export function createCornerGPU(canvas, degree, pieces=2) {
  const gl = canvas.getContext('webgl2', {
    alpha:true, premultipliedAlpha:true, antialias:false, depth:false, stencil:false,
    preserveDrawingBuffer:false
  });
  if (!gl || gl.isContextLost()) throw new Error('WebGL 2 unavailable');
  const source = cornerShaders(degree,pieces);
  const program = gl.createProgram(), buffer = gl.createBuffer();
  function dispose(releaseContext=false) {
    gl.deleteBuffer(buffer);
    gl.deleteProgram(program);
    if (releaseContext && !gl.isContextLost())
      gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  const dataFor=new WeakMap();
  let screen,center,edge,power,active=null,base=0;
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
    center=gl.getUniformLocation(program,'center');
    edge=gl.getUniformLocation(program,'edge[0]');
    power=gl.getUniformLocation(program,'power[0]');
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
    dispose(true);
    throw error;
  }
  let capacity = 0;
  return {
    draw(data,count,runs) {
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
      for(const {first,size,fit} of runs){
        if(active!==fit){
          if(!dataFor.has(fit))dataFor.set(fit,cornerCoefficients(degree,fit,pieces));
          const shape=dataFor.get(fit);
          gl.uniform2f(center,...fit.circleCenter);
          gl.uniform4fv(edge,shape.edge);
          gl.uniform2fv(power,shape.power);
          active=fit;
        }
        if (base!==first) {
          base=first;
          for (let j=0;j<4;j++) gl.vertexAttribPointer(j,4,gl.FLOAT,false,64,64*base+16*j);
        }
        gl.drawArraysInstanced(gl.TRIANGLES,0,6,size);
      }
    },
    dispose
  };
}
