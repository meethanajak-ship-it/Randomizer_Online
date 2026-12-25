/**
 * Lightweight Tilt-Shift Depth of Field + subtle diorama vignette ShaderPass
 * inspired by Octopath Traveler 2. Keeps the central horizontal band razor-sharp
 * while softly blurring the top and bottom edges without depth-buffer artifacts
 * on alphaTest HD-2D billboards.
 */
import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

const TiltShiftShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uFocusY: { value: 0.48 },
    uFocusBand: { value: 0.18 },
    uBlurAmount: { value: 2.2 },
    uVignette: { value: 0.24 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uFocusY;
    uniform float uFocusBand;
    uniform float uBlurAmount;
    uniform float uVignette;
    varying vec2 vUv;

    void main() {
      float dist = max(0.0, abs(vUv.y - uFocusY) - uFocusBand);
      float blurFactor = clamp(dist / (0.5 - uFocusBand), 0.0, 1.0);
      float radius = blurFactor * blurFactor * uBlurAmount;

      vec2 texel = 1.0 / uResolution;
      vec4 sum = texture2D(tDiffuse, vUv) * 0.28;

      if (radius > 0.05) {
        sum += texture2D(tDiffuse, vUv + vec2(-radius, -radius) * texel) * 0.09;
        sum += texture2D(tDiffuse, vUv + vec2( radius, -radius) * texel) * 0.09;
        sum += texture2D(tDiffuse, vUv + vec2(-radius,  radius) * texel) * 0.09;
        sum += texture2D(tDiffuse, vUv + vec2( radius,  radius) * texel) * 0.09;
        sum += texture2D(tDiffuse, vUv + vec2(-radius * 1.4, 0.0) * texel) * 0.09;
        sum += texture2D(tDiffuse, vUv + vec2( radius * 1.4, 0.0) * texel) * 0.09;
        sum += texture2D(tDiffuse, vUv + vec2(0.0, -radius * 1.4) * texel) * 0.09;
        sum += texture2D(tDiffuse, vUv + vec2(0.0,  radius * 1.4) * texel) * 0.09;
      } else {
        sum = texture2D(tDiffuse, vUv);
      }

      // Soft miniature vignette around screen corners.
      vec2 centered = vUv - 0.5;
      float vig = 1.0 - dot(centered, centered) * uVignette * 2.2;
      sum.rgb *= clamp(vig, 0.65, 1.0);

      gl_FragColor = sum;
    }
  `,
};

export function createTiltShiftPass(width: number, height: number): ShaderPass {
  const pass = new ShaderPass(TiltShiftShader);
  const resUniform = pass.uniforms['uResolution'];
  if (resUniform) {
    (resUniform.value as THREE.Vector2).set(Math.max(1, width), Math.max(1, height));
  }
  return pass;
}

export function resizeTiltShiftPass(pass: ShaderPass, width: number, height: number): void {
  const resUniform = pass.uniforms['uResolution'];
  if (resUniform) {
    (resUniform.value as THREE.Vector2).set(Math.max(1, width), Math.max(1, height));
  }
}

export function updateTiltShiftPass(
  pass: ShaderPass,
  blurAmount: number,
  vignette: number,
): void {
  const blurUniform = pass.uniforms['uBlurAmount'];
  if (blurUniform) {
    blurUniform.value = blurAmount;
  }
  const vigUniform = pass.uniforms['uVignette'];
  if (vigUniform) {
    vigUniform.value = vignette;
  }
}
