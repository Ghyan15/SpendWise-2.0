import type { OpticalParams, ResolvedOpticalQuality } from './glassOpticsPhysics';

export interface GlassLensRenderFrame {
  /** Lens top-left relative to track origin in CSS px */
  x: number;
  y: number;
  w: number;
  h: number;
  scaleX: number;
  scaleY: number;
  opacity: number;
  lift: number;
  /** Virtual key light offset in normalized lens space (-1..1) */
  lightX: number;
  lightY: number;
  /** Fingertip position in normalized lens space (-1..1) */
  touchX: number;
  touchY: number;
  params: OpticalParams;
  isDark: boolean;
  glassTransparency: number; // 0..100
  /** Optional compositor-only compact contraction state (zero buffer resize / zero texture upload) */
  compact?: {
    scaleX: number;
    scaleY: number;
    iconShiftY: number;
    labelOpacity: number;
    labelShiftY: number;
    slotW: number;
  };
}

export interface TrackArtworkSource {
  trackW: number;
  trackH: number;
  isDark: boolean;
  glassTransparency: number;
  /** Optional custom painter (used by Settings live preview) */
  customPaint?: (ctx: CanvasRenderingContext2D, trackW: number, trackH: number, pad: number) => void;
  /** DOM track element & active controls for synchronized vector artwork capture */
  trackEl?: HTMLElement | null;
  destButtons?: Array<HTMLElement | null>;
  activeBtn?: HTMLElement | null;
  addBtn?: HTMLElement | null;
  activeColor?: string;
}

export const LENS_CANVAS_PAD_PX = 20;

const VERT_SRC = `#version 300 es
precision highp float;
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAG_SRC = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTex;
uniform sampler2D uLabelTex;
uniform vec2 uCanvasSize;       // CSS px (track + 2*pad)
uniform vec2 uLensCenter;       // CSS px in canvas space (top-left origin)
uniform vec2 uLensHalfSize;     // CSS px half width/height (post-deformation)
uniform float uMagnification;   // 1.04 - 1.16
uniform float uLensDistortion;  // convex profile blend
uniform float uEdgeDispPx;      // 2.0 - 5.0 CSS px
uniform float uDispersion;      // 0.0 - 0.012
uniform float uSpecular;        // primary upper reflection
uniform float uLowerRefl;       // opposing lower internal bounce
uniform float uFresnel;         // edge brightness
uniform float uTouchGlow;       // fingertip glow strength
uniform float uBevelRatio;      // bevel width relative to half minor axis
uniform float uLift;            // 0..1
uniform float uShadowScale;     // 1.0..1.65
uniform float uOpacity;         // 0..1
uniform float uIsDark;          // 0 or 1
uniform float uTransparency;    // 0..1
uniform float uCoreTintAlpha;   // coverage of synchronized artwork
uniform float uQualityEnhanced; // 1.0 enhanced, 0.0 standard
uniform vec2 uLightPos;         // normalized -1..1
uniform vec2 uTouchPos;         // normalized -1..1
uniform float uHasCompactMode;  // 1.0 when compact contraction coordinates are active
uniform float uCompactScaleX;   // 1.0 expanded -> ~0.87 compact
uniform float uCompactSlotW;    // expanded slot width in CSS px
uniform float uCompactIconShiftY;   // px downward shift to keep icon centered when compact
uniform float uCompactLabelOpacity; // 1.0 expanded -> 0.0 compact
uniform float uCompactLabelShiftY;  // subtle slide downward as label fades

// Exact rounded box signed distance function (negative inside)
float sdRoundedBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + vec2(r);
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

float band(float distancePx, float center, float width) {
  float d = (distancePx - center) / width;
  return exp(-d * d);
}

vec4 sampleArtwork(vec2 cssCoord) {
  if (uHasCompactMode < 0.5) {
    vec2 uv = clamp(cssCoord / uCanvasSize, vec2(0.001), vec2(0.999));
    vec4 base = texture(uTex, uv);
    vec4 lbl = texture(uLabelTex, uv);
    return vec4(mix(base.rgb, lbl.rgb, lbl.a), base.a);
  }
  float centerX = uCanvasSize.x * 0.5;
  float scaledSlotW = max(1.0, uCompactSlotW * uCompactScaleX);
  float slotIdx = floor(clamp((cssCoord.x - centerX) / scaledSlotW + 2.5, 0.0, 4.999));
  float shiftX = (slotIdx - 2.0) * uCompactSlotW * (uCompactScaleX - 1.0);
  vec2 iconUv = clamp(vec2(cssCoord.x - shiftX, cssCoord.y - uCompactIconShiftY) / uCanvasSize, vec2(0.001), vec2(0.999));
  vec4 base = texture(uTex, iconUv);
  if (uCompactLabelOpacity > 0.01) {
    vec2 lblUv = clamp(vec2(cssCoord.x - shiftX, cssCoord.y - uCompactLabelShiftY) / uCanvasSize, vec2(0.001), vec2(0.999));
    vec4 lbl = texture(uLabelTex, lblUv);
    base.rgb = mix(base.rgb, lbl.rgb, lbl.a * uCompactLabelOpacity);
  }
  return base;
}

void main() {
  // Top-left CSS pixel coordinate inside canvas
  vec2 pCss = vec2(vUv.x, 1.0 - vUv.y) * uCanvasSize;
  vec2 rel = pCss - uLensCenter;

  float minHalf = max(4.0, min(uLensHalfSize.x, uLensHalfSize.y));
  // Capsule radius is half the shorter *deformed* side. Recompute it
  // after every stretch so both ends remain semicircles throughout a drag.
  float effRadius = min(uLensHalfSize.x, uLensHalfSize.y);
  float sd = sdRoundedBox(rel, uLensHalfSize, effRadius);

  // Outside SDF: render soft physical elevation drop shadow only
  float shadowSpread = mix(8.0, 13.0, uLift) * uShadowScale;
  float shadowOffsetY = mix(2.0, 5.5, uLift);
  float sdShadow = sdRoundedBox(rel - vec2(0.0, shadowOffsetY), uLensHalfSize, effRadius);

  float aa = max(0.35, 0.7 * fwidth(sd));
  float insideMask = 1.0 - smoothstep(-aa, aa, sd);

  // Subtle shadow alpha outside the glass body
  float shFalloff = exp(-max(sdShadow, 0.0) / max(3.5, shadowSpread * 0.42));
  float shTint = 1.0 - smoothstep(0.0, shadowSpread, max(sdShadow, 0.0));
  vec3 shadowCol = mix(vec3(0.18, 0.10, 0.34), vec3(0.02, 0.01, 0.06), uIsDark);
  float shadowAlpha = shFalloff * shTint * mix(0.10, 0.18, uLift) * (1.0 - insideMask) * uOpacity;

  // Ambient subtle amethyst caustic tinted under shadow when lifted
  vec3 ambientGlowCol = mix(vec3(0.49, 0.32, 0.88), vec3(0.68, 0.56, 0.99), uIsDark);
  float glowRing = exp(-max(sd, 0.0) / 8.0) * uLift * (0.03 + 0.04 * uTransparency) * (1.0 - insideMask);

  if (insideMask <= 0.002 && shadowAlpha <= 0.002 && glowRing <= 0.002) {
    discard;
  }

  // The core has a smooth optical axis. Only use the rounded-box normal
  // within the bevel, where the nearest point on the rounded corner is unique.
  float inward = max(0.0, -sd);
  float bevel = min(0.92 * effRadius, minHalf * uBevelRatio);
  float wall = 1.0 - clamp(inward / max(1.0, bevel), 0.0, 1.0);
  vec2 core = max(vec2(0.0), uLensHalfSize - effRadius);
  vec2 arc = rel - clamp(rel, -core, core);
  vec2 normal = arc / max(length(arc), 0.001);
  float curvature = wall * wall;
  float sine = mix(0.96 * curvature, 0.985 * smoothstep(0.0, 1.0, wall), uLensDistortion);
  vec3 N = vec3(normal * sine, sqrt(1.0 - sine * sine));
  vec3 transmitted = refract(vec3(0.0, 0.0, -1.0), N, 1.0 / 1.48);
  float bend = length(transmitted.xy) / max(0.3, -transmitted.z);

  // Stretch the boundary independently of the typography. Limit lateral
  // movement on wide sidebar rows so the leading icon stays inside the lens.
  vec2 aspect = min(vec2(1.0), 1.75 * minHalf / uLensHalfSize);
  vec2 zoom = rel * (1.0 - 1.0 / uMagnification) * aspect;
  // Bend the artwork around the shoulder, then compress it at the rim.
  // The outermost rays pick up adjacent artwork as the lens crosses a tab.
  float depth = min(uEdgeDispPx, bevel * 0.35);
  vec2 shoulder = normal * depth * wall * (1.0 - wall);
  vec2 thinGlass = pCss - zoom - shoulder + bend * (zoom + normal * depth);

  // A shallow aspheric face meets a rolled shoulder. Project the refracted
  // ray through the local glass thickness onto the cached artwork plane.
  // The wall normal turns through a half circle at either end of the pill.
  vec2 uv = rel / uLensHalfSize;
  float dome = max(0.0, 1.0 - dot(uv, uv));
  float cap = smoothstep(0.02, 0.76, abs(normal.x));
  float thickness = bevel * (0.14 + 0.68 * N.z);
  vec2 ray = transmitted.xy * (thickness / max(0.3, -transmitted.z));
  vec2 bulge = rel * aspect * dome * (0.044 + 0.043 * dome);
  // Ease radial magnification near the shoulder, leaving the tangential
  // component intact. Stretch strokes around the ends as they pass.
  vec2 radial = normal * dot(normal, zoom);
  vec2 face = zoom + bulge - radial * (0.49 * smoothstep(0.0, 0.77, wall));
  vec2 across = smoothstep(vec2(0.40), vec2(0.94), abs(uv.yx));
  vec2 wrap = rel * aspect * across * vec2(0.13, 0.396) * smoothstep(0.0, 0.65, wall);
  wrap -= normal * dot(normal, wrap) * 0.46;
  wrap *= mix(0.46, 1.0, aspect.x);
  // At grazing angles the glass tapers away. Sweep back out to the
  // surrounding artwork in a narrow lip, compressing it along the rim.
  float lip = smoothstep(0.55, 1.09, wall);
  vec2 projected = ray * mix(0.32, 0.96, cap) - face;
  vec2 outside = normal * depth * (0.63 + 0.76 * cap);
  vec2 thickGlass = pCss + mix(projected, outside, lip) - wrap * (1.0 - 0.49 * lip);
  vec2 baseSample = mix(thinGlass, thickGlass, uLensDistortion);

  vec3 color = sampleArtwork(baseSample).rgb;
  // Lateral chromatic aberration follows the local glass normal. The
  // steep wall separates wavelengths more than the flat optical center.
  // Offsets are in CSS pixels on all display densities. Leave green sharp.
  float spectral = uQualityEnhanced * clamp(uDispersion / 0.012, 0.0, 1.0);
  // Cap the colored region at 7 CSS px even on a near-circular tablet
  // button, where the curved rim comes close to the corners of the icon.
  float rim = 1.0 - smoothstep(3.8, 7.0, inward);
  float spread = spectral * smoothstep(0.23, 0.80, wall) * rim;
  if (spread > 0.001) {
    float offset = min(2.3, 0.17 * bevel) * spread * (0.91 + 0.55 * bend);
    vec2 rayOffset = normal * offset;
    vec3 separated = vec3(sampleArtwork(baseSample + 0.84 * rayOffset).r,
                          color.g,
                          sampleArtwork(baseSample - rayOffset).b);
    // Keep fine lettering connected as it crosses the meniscus.
    color = mix(color, separated, 0.78);
  }

  // A narrow internal reflection borrows color from the opposite slope
  // of the local bevel, especially when passing the purple Add action.
  if (uQualityEnhanced > 0.5 && inward < 5.0) {
    vec2 reflectedUV = pCss + normal * (2.0 * inward + (0.5 + 0.85 * uLensDistortion) * depth);
    vec3 reflected = sampleArtwork(reflectedUV).rgb;
    float edgeLight = band(inward, 1.65, 1.25) * (0.05 + 0.33 * uLift);
    color = mix(color, reflected, edgeLight);
  }

  // A moving softbox and its opposite reflection follow the curved surface.
  // Vary their intensity along straight sections as well as around the caps.
  vec2 light = uLightPos + uTouchPos * (0.15 * uLift);
  vec2 key = normalize(vec2(light.x * 1.8 - 0.24, min(-0.12, light.y * 0.55 - 0.66)));
  vec2 facing = normal + 0.34 * uv;
  facing /= max(length(facing), 0.001);
  float alignment = dot(facing, key);
  float keyArc = smoothstep(0.35, 1.0, alignment);
  float returnArc = smoothstep(0.45, 1.0, -alignment);
  float spot = band(length(uv - light), 0.0, 0.58);
  float glint = band(inward, 0.92, 0.68);
  float reflection = band(inward, 2.45, 1.55);
  float fresnel = pow(1.0 - N.z, 3.0);
  float strength = (0.35 + 0.65 * uLift) * (0.6 + 0.4 * uTransparency);

  // Narrow internal shadow at grazing angles, edged by a silver highlight.
  vec3 rimShade = mix(vec3(0.26, 0.16, 0.48), vec3(0.018, 0.012, 0.05), uIsDark);
  float depthBand = band(inward, 2.75, 2.15) * (1.0 - 0.65 * keyArc);
  color = mix(color, rimShade, strength * (0.23 + 0.33 * uIsDark) * depthBand);
  color = mix(color, rimShade, (0.20 + 0.34 * strength) * band(inward, 0.12, 0.52));
  vec3 pearl = vec3(1.0, 0.99, 1.0);
  vec3 bounce = mix(vec3(0.76, 0.66, 1.0), vec3(0.61, 0.50, 0.98), uIsDark);
  float sideFlash = band(abs(uv.x), 0.93, 0.15) * band(uv.y, light.y * 0.65, 0.36);
  float shine = uSpecular * (glint * (0.22 + keyArc + sideFlash * 0.74) + reflection * (0.32 * keyArc + 0.42 * spot));
  shine += uFresnel * fresnel * (0.42 + keyArc);
  color = mix(color, pearl, min(0.97, shine));
  color = mix(color, bounce, uLowerRefl * returnArc * (1.8 * glint + 0.56 * reflection));
  color = mix(color, pearl, uTouchGlow * spot * wall * 0.36);

  // The inset reflection is deeper halfway along the straight edges.
  // It narrows around the end caps, opposite a fine transmitted glint.
  float arch = (1.0 - cap) * max(0.0, 1.0 - uv.x * uv.x);
  float inset = 1.40 + 2.85 * arch + 0.45 * alignment;
  float innerArc = band(inward, inset, 0.65 + 0.86 * arch);
  float contrast = uLensDistortion * strength;
  color = mix(color, rimShade * 0.52, contrast * innerArc *
              (0.23 + 0.55 * uIsDark) * (0.84 - 0.44 * alignment));
  float caustic = band(inward, inset + 1.16, 0.64);
  color = mix(color, pearl, contrast * caustic * (0.08 + 0.24 * keyArc + 0.12 * returnArc));

  // The reflected highlight also splits on smooth backgrounds. Sample
  // its curved band at three depths so the fringe travels with the light.
  if (spread > 0.001 && inward < 4.5) {
    float shift = 0.96 * spectral;
    float mid = band(inward, 1.72, 0.84);
    vec3 fringe = vec3(band(inward, 1.72 - shift, 0.84),
                       mid, band(inward, 1.72 + shift, 0.84));
    // Remove the achromatic component already contributed by the white glint.
    fringe -= vec3(dot(fringe, vec3(0.25, 0.50, 0.25)));
    float exposure = 0.13 + 0.18 * (keyArc + returnArc) + 0.13 * sideFlash;
    color = clamp(color + fringe * spread * exposure, 0.0, 1.0);
  }

  // Compose glass body cleanly with exterior drop shadow + lift glow
  float bodyAlpha = insideMask * uCoreTintAlpha * uOpacity;
  vec3 outColor = color * bodyAlpha + shadowCol * shadowAlpha + ambientGlowCol * glowRing * uOpacity;
  float outAlpha = clamp(bodyAlpha + shadowAlpha + glowRing * uOpacity, 0.0, 1.0);

  fragColor = vec4(outColor, outAlpha);
}
`;

let cachedSupport: boolean | null = null;

export function isWebGL2Available(): boolean {
  if (cachedSupport !== null) return cachedSupport;
  if (typeof document === 'undefined') return false;
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2', {
      alpha: true,
      antialias: true,
      depth: false,
      stencil: false,
      premultipliedAlpha: true,
    });
    cachedSupport = Boolean(gl);
    if (gl) {
      // Release probe context gently so browser context limits are never hit
      const ext = gl.getExtension('WEBGL_lose_context');
      ext?.loseContext();
    }
    return cachedSupport;
  } catch {
    cachedSupport = false;
    return false;
  }
}

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function parseSvgNumber(el: Element, attr: string, fallback = 0): number {
  const raw = el.getAttribute(attr);
  if (raw === null) return fallback;
  const n = Number.parseFloat(raw);
  return Number.isFinite(n) ? n : fallback;
}

function drawLucideSvgToCanvas(
  ctx: CanvasRenderingContext2D,
  svgEl: SVGSVGElement,
  destX: number,
  destY: number,
  destW: number,
  destH: number,
  color: string,
  strokeWidthOverride?: number
) {
  const vbRaw = svgEl.getAttribute('viewBox') || '0 0 24 24';
  const vb = vbRaw.split(/[\s,]+/).map(Number);
  const vbW = vb[2] || 24;
  const vbH = vb[3] || 24;
  const sx = destW / vbW;
  const sy = destH / vbH;
  const sw =
    strokeWidthOverride ?? (Number.parseFloat(svgEl.getAttribute('stroke-width') || '2') || 2);

  ctx.save();
  ctx.translate(destX, destY);
  ctx.scale(sx, sy);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = sw;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const children = svgEl.querySelectorAll('path,circle,rect,line,polyline,polygon,ellipse');
  for (let i = 0; i < children.length; i++) {
    const node = children[i];
    const tag = node.tagName.toLowerCase();
    if (tag === 'path') {
      const d = node.getAttribute('d');
      if (d) {
        const p2d = new Path2D(d);
        const fill = node.getAttribute('fill');
        if (fill && fill !== 'none') ctx.fill(p2d);
        ctx.stroke(p2d);
      }
    } else if (tag === 'circle') {
      ctx.beginPath();
      ctx.arc(
        parseSvgNumber(node, 'cx'),
        parseSvgNumber(node, 'cy'),
        parseSvgNumber(node, 'r'),
        0,
        Math.PI * 2
      );
      ctx.stroke();
    } else if (tag === 'ellipse') {
      ctx.beginPath();
      ctx.ellipse(
        parseSvgNumber(node, 'cx'),
        parseSvgNumber(node, 'cy'),
        parseSvgNumber(node, 'rx'),
        parseSvgNumber(node, 'ry'),
        0,
        0,
        Math.PI * 2
      );
      ctx.stroke();
    } else if (tag === 'rect') {
      const x = parseSvgNumber(node, 'x');
      const y = parseSvgNumber(node, 'y');
      const w = parseSvgNumber(node, 'width');
      const h = parseSvgNumber(node, 'height');
      const rx = parseSvgNumber(node, 'rx');
      drawRoundedRectPath(ctx, x, y, w, h, rx);
      ctx.stroke();
    } else if (tag === 'line') {
      ctx.beginPath();
      ctx.moveTo(parseSvgNumber(node, 'x1'), parseSvgNumber(node, 'y1'));
      ctx.lineTo(parseSvgNumber(node, 'x2'), parseSvgNumber(node, 'y2'));
      ctx.stroke();
    } else if (tag === 'polyline' || tag === 'polygon') {
      const pts = (node.getAttribute('points') || '')
        .trim()
        .split(/[\s,]+/)
        .map(Number)
        .filter((n) => Number.isFinite(n));
      if (pts.length >= 4) {
        ctx.beginPath();
        ctx.moveTo(pts[0], pts[1]);
        for (let k = 2; k < pts.length; k += 2) {
          ctx.lineTo(pts[k], pts[k + 1]);
        }
        if (tag === 'polygon') ctx.closePath();
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

interface UniformLocations {
  uTex: WebGLUniformLocation | null;
  uLabelTex: WebGLUniformLocation | null;
  uCanvasSize: WebGLUniformLocation | null;
  uLensCenter: WebGLUniformLocation | null;
  uLensHalfSize: WebGLUniformLocation | null;
  uMagnification: WebGLUniformLocation | null;
  uLensDistortion: WebGLUniformLocation | null;
  uEdgeDispPx: WebGLUniformLocation | null;
  uDispersion: WebGLUniformLocation | null;
  uSpecular: WebGLUniformLocation | null;
  uLowerRefl: WebGLUniformLocation | null;
  uFresnel: WebGLUniformLocation | null;
  uTouchGlow: WebGLUniformLocation | null;
  uBevelRatio: WebGLUniformLocation | null;
  uLift: WebGLUniformLocation | null;
  uShadowScale: WebGLUniformLocation | null;
  uOpacity: WebGLUniformLocation | null;
  uIsDark: WebGLUniformLocation | null;
  uTransparency: WebGLUniformLocation | null;
  uCoreTintAlpha: WebGLUniformLocation | null;
  uQualityEnhanced: WebGLUniformLocation | null;
  uLightPos: WebGLUniformLocation | null;
  uTouchPos: WebGLUniformLocation | null;
  uHasCompactMode: WebGLUniformLocation | null;
  uCompactScaleX: WebGLUniformLocation | null;
  uCompactSlotW: WebGLUniformLocation | null;
  uCompactIconShiftY: WebGLUniformLocation | null;
  uCompactLabelOpacity: WebGLUniformLocation | null;
  uCompactLabelShiftY: WebGLUniformLocation | null;
}

export class GlassWebGLRenderer {
  private canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private vbo: WebGLBuffer | null = null;
  private texture: WebGLTexture | null = null;
  private labelTexture: WebGLTexture | null = null;
  private artCanvas: HTMLCanvasElement;
  private artCtx: CanvasRenderingContext2D | null;
  private labelCanvas: HTMLCanvasElement;
  private labelCtx: CanvasRenderingContext2D | null;
  private uniforms: UniformLocations | null = null;
  private cssW = 0;
  private cssH = 0;
  private hasTexture = false;
  private contextLost = false;
  private onContextChange?: (lost: boolean) => void;
  private boundLost: (e: Event) => void;
  private boundRestored: () => void;

  constructor(canvas: HTMLCanvasElement, onContextChange?: (lost: boolean) => void) {
    this.canvas = canvas;
    this.onContextChange = onContextChange;
    this.artCanvas = document.createElement('canvas');
    this.artCtx = this.artCanvas.getContext('2d');
    this.labelCanvas = document.createElement('canvas');
    this.labelCtx = this.labelCanvas.getContext('2d');

    this.boundLost = (e: Event) => {
      e.preventDefault();
      this.contextLost = true;
      this.onContextChange?.(true);
    };
    this.boundRestored = () => {
      this.contextLost = false;
      this.initGl();
      this.onContextChange?.(false);
    };

    canvas.addEventListener('webglcontextlost', this.boundLost, false);
    canvas.addEventListener('webglcontextrestored', this.boundRestored, false);

    this.initGl();
  }

  public isReady(): boolean {
    return Boolean(this.gl && this.program && !this.contextLost);
  }

  public isContextLost(): boolean {
    return this.contextLost;
  }

  private initGl(): boolean {
    try {
      const gl = this.canvas.getContext('webgl2', {
        alpha: true,
        antialias: true,
        depth: false,
        stencil: false,
        premultipliedAlpha: true,
        powerPreference: 'low-power',
      });
      if (!gl) return false;
      this.gl = gl;

      const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
      const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
      if (!vs || !fs) {
        if (vs) gl.deleteShader(vs);
        if (fs) gl.deleteShader(fs);
        this.gl = null;
        return false;
      }

      const program = gl.createProgram();
      if (!program) {
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        this.gl = null;
        return false;
      }
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.linkProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        gl.deleteProgram(program);
        this.gl = null;
        return false;
      }
      this.program = program;

      const vao = gl.createVertexArray();
      const vbo = gl.createBuffer();
      if (!vao || !vbo) {
        if (vao) gl.deleteVertexArray(vao);
        if (vbo) gl.deleteBuffer(vbo);
        gl.deleteProgram(program);
        this.program = null;
        this.gl = null;
        return false;
      }
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
        gl.STATIC_DRAW
      );
      const posLoc = gl.getAttribLocation(program, 'aPos');
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
      gl.bindVertexArray(null);
      this.vao = vao;
      this.vbo = vbo;

      const tex = gl.createTexture();
      const labelTex = gl.createTexture();
      if (!tex || !labelTex) {
        if (tex) gl.deleteTexture(tex);
        if (labelTex) gl.deleteTexture(labelTex);
        gl.deleteBuffer(vbo);
        gl.deleteVertexArray(vao);
        gl.deleteProgram(program);
        this.vbo = null;
        this.vao = null;
        this.program = null;
        this.gl = null;
        return false;
      }
      for (const tObj of [tex, labelTex]) {
        gl.bindTexture(gl.TEXTURE_2D, tObj);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      }
      gl.bindTexture(gl.TEXTURE_2D, null);
      this.texture = tex;
      this.labelTexture = labelTex;

      this.uniforms = {
        uTex: gl.getUniformLocation(program, 'uTex'),
        uLabelTex: gl.getUniformLocation(program, 'uLabelTex'),
        uCanvasSize: gl.getUniformLocation(program, 'uCanvasSize'),
        uLensCenter: gl.getUniformLocation(program, 'uLensCenter'),
        uLensHalfSize: gl.getUniformLocation(program, 'uLensHalfSize'),
        uMagnification: gl.getUniformLocation(program, 'uMagnification'),
        uLensDistortion: gl.getUniformLocation(program, 'uLensDistortion'),
        uEdgeDispPx: gl.getUniformLocation(program, 'uEdgeDispPx'),
        uDispersion: gl.getUniformLocation(program, 'uDispersion'),
        uSpecular: gl.getUniformLocation(program, 'uSpecular'),
        uLowerRefl: gl.getUniformLocation(program, 'uLowerRefl'),
        uFresnel: gl.getUniformLocation(program, 'uFresnel'),
        uTouchGlow: gl.getUniformLocation(program, 'uTouchGlow'),
        uBevelRatio: gl.getUniformLocation(program, 'uBevelRatio'),
        uLift: gl.getUniformLocation(program, 'uLift'),
        uShadowScale: gl.getUniformLocation(program, 'uShadowScale'),
        uOpacity: gl.getUniformLocation(program, 'uOpacity'),
        uIsDark: gl.getUniformLocation(program, 'uIsDark'),
        uTransparency: gl.getUniformLocation(program, 'uTransparency'),
        uCoreTintAlpha: gl.getUniformLocation(program, 'uCoreTintAlpha'),
        uQualityEnhanced: gl.getUniformLocation(program, 'uQualityEnhanced'),
        uLightPos: gl.getUniformLocation(program, 'uLightPos'),
        uTouchPos: gl.getUniformLocation(program, 'uTouchPos'),
        uHasCompactMode: gl.getUniformLocation(program, 'uHasCompactMode'),
        uCompactScaleX: gl.getUniformLocation(program, 'uCompactScaleX'),
        uCompactSlotW: gl.getUniformLocation(program, 'uCompactSlotW'),
        uCompactIconShiftY: gl.getUniformLocation(program, 'uCompactIconShiftY'),
        uCompactLabelOpacity: gl.getUniformLocation(program, 'uCompactLabelOpacity'),
        uCompactLabelShiftY: gl.getUniformLocation(program, 'uCompactLabelShiftY'),
      };

      this.hasTexture = false;
      return true;
    } catch {
      const gl = this.gl;
      if (gl) {
        if (this.texture) gl.deleteTexture(this.texture);
        if (this.labelTexture) gl.deleteTexture(this.labelTexture);
        if (this.vbo) gl.deleteBuffer(this.vbo);
        if (this.vao) gl.deleteVertexArray(this.vao);
        if (this.program) gl.deleteProgram(this.program);
      }
      this.texture = null;
      this.labelTexture = null;
      this.vbo = null;
      this.vao = null;
      this.program = null;
      this.uniforms = null;
      this.gl = null;
      return false;
    }
  }

  /**
   * Synchronizes the single persistent offscreen artwork texture with the exact
   * DOM navigation surface, icons, labels, and optional + Add action button.
   * Called strictly on layout/theme/font/active-tab changes — NEVER per frame.
   */
  public syncArtworkTexture(source: TrackArtworkSource, quality: ResolvedOpticalQuality) {
    const gl = this.gl;
    const ctx = this.artCtx;
    if (!gl || !ctx || !this.texture || this.contextLost) return;
    if (source.trackW <= 0 || source.trackH <= 0) return;

    const dprCap = quality === 'enhanced' ? 2.0 : 1.5;
    const rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const nextDpr = Math.max(1, Math.min(dprCap, rawDpr));
    const cssW = Math.ceil(source.trackW + LENS_CANVAS_PAD_PX * 2);
    const cssH = Math.ceil(source.trackH + LENS_CANVAS_PAD_PX * 2);
    const pxW = Math.max(1, Math.round(cssW * nextDpr));
    const pxH = Math.max(1, Math.round(cssH * nextDpr));

    if (this.canvas.width !== pxW || this.canvas.height !== pxH) {
      this.canvas.width = pxW;
      this.canvas.height = pxH;
      this.canvas.style.width = `${cssW}px`;
      this.canvas.style.height = `${cssH}px`;
    }
    // Supersample the cached vector source, not the per-frame render target.
    // Bounded to MAX_ART_TEX_DIM so large sidebars never spike GPU memory on HiDPI displays.
    const desiredArtDpr = quality === 'enhanced' ? Math.min(3, Math.max(2, 1.35 * nextDpr)) : 1.75;
    const maxDimScale = Math.min(2048 / Math.max(1, cssW), 2048 / Math.max(1, cssH));
    const artDpr = Math.max(1, Math.min(desiredArtDpr, maxDimScale));
    const artW = Math.round(cssW * artDpr);
    const artH = Math.round(cssH * artDpr);
    if (this.artCanvas.width !== artW || this.artCanvas.height !== artH) {
      this.artCanvas.width = artW;
      this.artCanvas.height = artH;
    }
    if (this.labelCanvas.width !== artW || this.labelCanvas.height !== artH) {
      this.labelCanvas.width = artW;
      this.labelCanvas.height = artH;
    }
    this.cssW = cssW;
    this.cssH = cssH;

    ctx.setTransform(artW / cssW, 0, 0, artH / cssH, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const lCtx = this.labelCtx;
    if (lCtx) {
      lCtx.setTransform(artW / cssW, 0, 0, artH / cssH, 0, 0);
      lCtx.clearRect(0, 0, cssW, cssH);
      lCtx.imageSmoothingEnabled = true;
      lCtx.imageSmoothingQuality = 'high';
    }

    if (source.customPaint) {
      source.customPaint(ctx, source.trackW, source.trackH, LENS_CANVAS_PAD_PX);
    } else {
      const { isDark, trackW, trackH } = source;
      const t = Math.max(0, Math.min(1, source.glassTransparency / 100));

      // Fill synchronized Amethyst Glass backing plate matching the underlying nav surface
      const bgGrad = ctx.createLinearGradient(0, LENS_CANVAS_PAD_PX, 0, LENS_CANVAS_PAD_PX + trackH);
      if (isDark) {
        const baseA = 0.96 - t * 0.16;
        bgGrad.addColorStop(0, `rgba(45, 34, 80, ${baseA.toFixed(3)})`);
        bgGrad.addColorStop(0.55, `rgba(31, 23, 56, ${Math.min(1, baseA + 0.02).toFixed(3)})`);
        bgGrad.addColorStop(1, `rgba(24, 18, 45, ${Math.min(1, baseA + 0.04).toFixed(3)})`);
      } else {
        const baseA = 0.97 - t * 0.12;
        bgGrad.addColorStop(0, `rgba(255, 255, 255, ${baseA.toFixed(3)})`);
        bgGrad.addColorStop(0.55, `rgba(244, 239, 255, ${Math.min(1, baseA + 0.01).toFixed(3)})`);
        bgGrad.addColorStop(1, `rgba(234, 226, 254, ${Math.min(1, baseA + 0.02).toFixed(3)})`);
      }
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, cssW, cssH);

      // Subtle horizontally-symmetric Amethyst refraction wash so slot shifting during compact
      // bubble animation has zero visible gradient seam across whitespace boundaries.
      const wash = ctx.createRadialGradient(
        LENS_CANVAS_PAD_PX + trackW * 0.5,
        LENS_CANVAS_PAD_PX + trackH * 0.22,
        4,
        LENS_CANVAS_PAD_PX + trackW * 0.5,
        LENS_CANVAS_PAD_PX + trackH * 0.5,
        Math.max(trackW, trackH) * 0.68
      );
      if (isDark) {
        wash.addColorStop(0, 'rgba(185, 154, 255, 0.12)');
        wash.addColorStop(0.55, 'rgba(129, 140, 248, 0.06)');
        wash.addColorStop(1, 'rgba(26, 20, 46, 0.02)');
      } else {
        wash.addColorStop(0, 'rgba(112, 69, 217, 0.035)');
        wash.addColorStop(0.55, 'rgba(185, 154, 255, 0.06)');
        wash.addColorStop(1, 'rgba(255, 255, 255, 0.02)');
      }
      ctx.fillStyle = wash;
      ctx.fillRect(0, 0, cssW, cssH);

      const trackEl = source.trackEl;
      if (trackEl) {
        const trackRect = trackEl.getBoundingClientRect();
        const activeInk = source.activeColor || (isDark ? '#E5DBFF' : '#5A31BE');

        // Draw each destination button's exact SVG icon & computed label typography.
        // All destinations inside the moving lens texture are drawn at uniform active
        // weight & stroke so gliding never lags behind or snaps bold after settling.
        const buttons = source.destButtons || [];
        // Temporarily neutralize any live inline transforms (compact dock shifts,
        // proximity/emphasis scales) so uTex & uLabelTex ALWAYS capture exact 1.0x
        // unshifted resting coordinates and the shader never double-shifts them.
        const savedTransforms: Array<{ el: HTMLElement; val: string }> = [];
        for (const btn of buttons) {
          if (!btn) continue;
          const nodes = btn.querySelectorAll<HTMLElement>('[style*="transform"]');
          for (let i = 0; i < nodes.length; i++) {
            const node = nodes[i];
            if (node.style.transform) {
              savedTransforms.push({ el: node, val: node.style.transform });
              node.style.transform = 'none';
            }
          }
        }
        try {
        for (const btn of buttons) {
          if (!btn) continue;
          const ink = activeInk;

          const svg = btn.querySelector('svg');
          if (svg) {
            const sr = svg.getBoundingClientRect();
            const sx = sr.left - trackRect.left + LENS_CANVAS_PAD_PX;
            const sy = sr.top - trackRect.top + LENS_CANVAS_PAD_PX;
            if (sr.width > 0 && sr.height > 0) {
              drawLucideSvgToCanvas(
                ctx,
                svg,
                sx,
                sy,
                sr.width,
                sr.height,
                ink,
                2.28
              );
            }
          }

          // Label span: paint onto dedicated transparent labelCanvas so shader can smoothly
          // fade labels to 0 during compact bubble contraction with ZERO texture re-uploads.
          const labelTargetCtx = lCtx || ctx;
          const spans = btn.querySelectorAll('span');
          for (let i = 0; i < spans.length; i++) {
            const sp = spans[i];
            if (sp.querySelector('svg')) continue;
            if (sp.getAttribute('aria-hidden') === 'true') continue;
            if (sp.classList.contains('invisible') || sp.dataset.navSpacer === 'true') continue;
            if (sp.children.length > 0) continue;
            const text = (sp.textContent || '').trim();
            if (!text) continue;
            const lr = sp.getBoundingClientRect();
            if (lr.width <= 0 || lr.height <= 0) continue;
            const cs = window.getComputedStyle(sp);
            if (cs.visibility === 'hidden') continue;
            labelTargetCtx.save();
            labelTargetCtx.font = `600 ${cs.fontSize || '12px'} ${
              cs.fontFamily || 'Plus Jakarta Sans, sans-serif'
            }`;
            labelTargetCtx.fillStyle = ink;
            labelTargetCtx.textBaseline = 'middle';
            const align = cs.textAlign === 'center' || btn.classList.contains('flex-col') ? 'center' : 'left';
            labelTargetCtx.textAlign = align;
            const tx =
              align === 'center'
                ? lr.left - trackRect.left + LENS_CANVAS_PAD_PX + lr.width / 2
                : lr.left - trackRect.left + LENS_CANVAS_PAD_PX;
            const ty = lr.top - trackRect.top + LENS_CANVAS_PAD_PX + lr.height / 2 + 0.3;
            labelTargetCtx.fillText(text, tx, ty, lr.width + 6);
            labelTargetCtx.restore();
          }
        }
        } finally {
          for (let i = 0; i < savedTransforms.length; i++) {
            savedTransforms[i].el.style.transform = savedTransforms[i].val;
          }
        }

        // Draw center + Add button faithfully so dragging across it bends & magnifies the purple button!
        const addBtn = source.addBtn;
        if (addBtn) {
          const ar = addBtn.getBoundingClientRect();
          if (ar.width > 0 && ar.height > 0) {
            const ax = ar.left - trackRect.left + LENS_CANVAS_PAD_PX;
            const ay = ar.top - trackRect.top + LENS_CANVAS_PAD_PX;
            const acx = ax + ar.width / 2;
            const acy = ay + ar.height / 2;
            const r = Math.min(ar.width, ar.height) / 2;
            ctx.save();
            // Soft drop shadow halo
            ctx.beginPath();
            ctx.arc(acx, acy + 2, r, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(112, 69, 217, 0.28)';
            ctx.fill();
            // Amethyst circle gradient
            const btnGrad = ctx.createLinearGradient(ax, ay, ax, ay + ar.height);
            btnGrad.addColorStop(0, '#8056E8');
            btnGrad.addColorStop(1, '#5E34C4');
            ctx.beginPath();
            ctx.arc(acx, acy, r, 0, Math.PI * 2);
            ctx.fillStyle = btnGrad;
            ctx.fill();
            // Inner upper sheen
            ctx.strokeStyle = 'rgba(255,255,255,0.28)';
            ctx.lineWidth = 1.25;
            ctx.stroke();
            ctx.restore();

            const plusSvg = addBtn.querySelector('svg');
            if (plusSvg) {
              const psr = plusSvg.getBoundingClientRect();
              if (psr.width > 0 && psr.height > 0) {
                drawLucideSvgToCanvas(
                  ctx,
                  plusSvg,
                  psr.left - trackRect.left + LENS_CANVAS_PAD_PX,
                  psr.top - trackRect.top + LENS_CANVAS_PAD_PX,
                  psr.width,
                  psr.height,
                  '#FFFFFF',
                  2.5
                );
              }
            }
          }
        }
      }
    }

    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.artCanvas);
    if (this.labelTexture) {
      gl.bindTexture(gl.TEXTURE_2D, this.labelTexture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.labelCanvas);
    }
    gl.bindTexture(gl.TEXTURE_2D, null);
    this.hasTexture = true;
  }

  public render(frame: GlassLensRenderFrame): boolean {
    const gl = this.gl;
    const u = this.uniforms;
    if (!gl || !this.program || !this.vao || !this.texture || !u || !this.hasTexture || this.contextLost) {
      return false;
    }
    if (this.cssW <= 0 || this.cssH <= 0) return false;

    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    if (frame.opacity <= 0.005 || frame.w <= 0 || frame.h <= 0) {
      return true;
    }

    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.uniform1i(u.uTex, 0);
    if (this.labelTexture) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.labelTexture);
      gl.uniform1i(u.uLabelTex, 1);
    }

    const cx = frame.x + LENS_CANVAS_PAD_PX + frame.w / 2;
    const cy = frame.y + LENS_CANVAS_PAD_PX + frame.h / 2;
    const hw = (frame.w * frame.scaleX) / 2;
    const hh = (frame.h * frame.scaleY) / 2;

    gl.uniform2f(u.uCanvasSize, this.cssW, this.cssH);
    gl.uniform2f(u.uLensCenter, cx, cy);
    gl.uniform2f(u.uLensHalfSize, hw, hh);
    gl.uniform1f(u.uMagnification, frame.params.magnification);
    gl.uniform1f(u.uLensDistortion, frame.params.lensDistortion);
    gl.uniform1f(u.uEdgeDispPx, frame.params.edgeDisplacementPx);
    gl.uniform1f(u.uDispersion, frame.params.dispersionStrength);
    gl.uniform1f(u.uSpecular, frame.params.specularIntensity);
    gl.uniform1f(u.uLowerRefl, frame.params.lowerReflectionIntensity);
    gl.uniform1f(u.uFresnel, frame.params.fresnelIntensity);
    gl.uniform1f(u.uTouchGlow, frame.params.touchGlowIntensity);
    gl.uniform1f(u.uBevelRatio, frame.params.bevelRatio);
    gl.uniform1f(u.uLift, frame.lift);
    gl.uniform1f(u.uShadowScale, frame.params.shadowScale);
    gl.uniform1f(u.uOpacity, frame.opacity);
    gl.uniform1f(u.uIsDark, frame.isDark ? 1.0 : 0.0);
    gl.uniform1f(u.uTransparency, Math.max(0, Math.min(1, frame.glassTransparency / 100)));
    gl.uniform1f(u.uCoreTintAlpha, frame.params.coreTintAlpha);
    gl.uniform1f(u.uQualityEnhanced, frame.params.quality === 'enhanced' ? 1.0 : 0.0);
    gl.uniform2f(u.uLightPos, frame.lightX, frame.lightY);
    gl.uniform2f(u.uTouchPos, frame.touchX, frame.touchY);
    if (frame.compact && frame.compact.slotW > 0) {
      gl.uniform1f(u.uHasCompactMode, 1.0);
      gl.uniform1f(u.uCompactScaleX, frame.compact.scaleX);
      gl.uniform1f(u.uCompactSlotW, frame.compact.slotW);
      gl.uniform1f(u.uCompactIconShiftY, frame.compact.iconShiftY);
      gl.uniform1f(u.uCompactLabelOpacity, frame.compact.labelOpacity);
      gl.uniform1f(u.uCompactLabelShiftY, frame.compact.labelShiftY);
    } else {
      gl.uniform1f(u.uHasCompactMode, 0.0);
      gl.uniform1f(u.uCompactScaleX, 1.0);
      gl.uniform1f(u.uCompactSlotW, 1.0);
      gl.uniform1f(u.uCompactIconShiftY, 0.0);
      gl.uniform1f(u.uCompactLabelOpacity, 1.0);
      gl.uniform1f(u.uCompactLabelShiftY, 0.0);
    }

    // The canvas may span the entire sidebar. Shade only the moving lens
    // and shadow, keeping the full clear above so no old position remains.
    const sx = this.canvas.width / this.cssW;
    const sy = this.canvas.height / this.cssH;
    const rawLeft = Math.floor((cx - hw - 32) * sx);
    const rawBottom = Math.floor((this.cssH - cy - hh - 42) * sy);
    const rawRight = rawLeft + Math.ceil((hw * 2 + 64) * sx) + 2;
    const rawTop = rawBottom + Math.ceil((hh * 2 + 74) * sy) + 2;
    const left = Math.max(0, Math.min(this.canvas.width, rawLeft));
    const bottom = Math.max(0, Math.min(this.canvas.height, rawBottom));
    const scissorW = Math.max(0, Math.min(this.canvas.width, rawRight) - left);
    const scissorH = Math.max(0, Math.min(this.canvas.height, rawTop) - bottom);
    if (scissorW > 0 && scissorH > 0) {
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(left, bottom, scissorW, scissorH);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.disable(gl.SCISSOR_TEST);
    }
    gl.bindVertexArray(null);
    return true;
  }

  public dispose() {
    this.canvas.removeEventListener('webglcontextlost', this.boundLost);
    this.canvas.removeEventListener('webglcontextrestored', this.boundRestored);
    const gl = this.gl;
    if (gl) {
      if (this.texture) gl.deleteTexture(this.texture);
      if (this.labelTexture) gl.deleteTexture(this.labelTexture);
      if (this.vbo) gl.deleteBuffer(this.vbo);
      if (this.vao) gl.deleteVertexArray(this.vao);
      if (this.program) gl.deleteProgram(this.program);
      this.texture = null;
      this.labelTexture = null;
      this.vbo = null;
      this.vao = null;
      this.program = null;
      this.uniforms = null;
      this.gl = null;
    }
    this.hasTexture = false;
    this.cssW = 0;
    this.cssH = 0;
  }
}
