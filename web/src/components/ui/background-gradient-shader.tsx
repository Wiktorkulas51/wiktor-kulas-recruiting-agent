import { useEffect, useRef } from "react"
import { cn } from "@/lib/utils"

// Adapted from 21st.dev Background Gradient Shader (nikolas-sapa, id 33298):
// https://21st.dev/@nikolas-sapa/components/background-gradient-shader
// Drifts three token-derived colors through a slow domain-warped fbm flow field.
// Keeps DPR capped at 1.5, pauses when hidden, renders a single static frame for
// prefers-reduced-motion, and falls back to a static CSS gradient without WebGL.

export interface BackgroundGradientShaderProps {
  /** Flow speed multiplier. Lower values feel calmer and more architectural. */
  speed?: number
  /** Noise zoom: smaller reads as broader, softer color fields. */
  scale?: number
  className?: string
}

const VERT_SRC = `
attribute vec2 a_pos;
void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }
`

const FRAG_SRC = `
precision highp float;
uniform vec2 u_res;
uniform float u_time;
uniform float u_scale;
uniform vec3 u_c1;
uniform vec3 u_c2;
uniform vec3 u_c3;

float hash21(vec2 p) {
  p = fract(p * vec2(419.2, 371.9));
  p += dot(p, p + 19.19);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float sum = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 4; i++) {
    sum += amp * vnoise(p);
    p = p * 2.15 + 5.7;
    amp *= 0.52;
  }
  return sum;
}

void main() {
  vec2 uv = gl_FragCoord.xy / u_res;
  float aspect = u_res.x / max(u_res.y, 1.0);
  vec2 p = (uv - 0.5) * vec2(aspect, 1.0) * (2.2 * u_scale);
  p += vec2(u_time * 0.032, u_time * -0.02);

  vec2 warp = vec2(fbm(p + u_time * 0.045), fbm(p - u_time * 0.038 + 8.3));
  float t = fbm(p * 1.25 + warp * 1.4);
  t = clamp(0.5 + (t - 0.5) * 1.95, 0.0, 1.0);

  vec3 col = t < 0.5
    ? mix(u_c1, u_c2, smoothstep(0.0, 0.5, t))
    : mix(u_c2, u_c3, smoothstep(0.5, 1.0, t));

  gl_FragColor = vec4(col, 1.0);
}
`

type Rgb = [number, number, number]

function parseColor(raw: string): Rgb | null {
  const trimmed = raw.trim()
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(trimmed)
  if (hex) {
    let h = hex[1]
    if (h.length === 3) h = h.split("").map((c) => c + c).join("")
    const n = parseInt(h, 16)
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
  }
  const rgb = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i.exec(trimmed)
  if (rgb) {
    return [Number(rgb[1]) / 255, Number(rgb[2]) / 255, Number(rgb[3]) / 255]
  }
  return null
}

function mix3(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
}

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, src)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader)
    return null
  }
  return shader
}

export function BackgroundGradientShader({
  speed = 0.65,
  scale = 0.9,
  className,
}: BackgroundGradientShaderProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const speedRef = useRef(speed)
  speedRef.current = speed

  useEffect(() => {
    const container = containerRef.current
    const canvas = canvasRef.current
    if (!container || !canvas) return

    let gl: WebGLRenderingContext | null = null
    let program: WebGLProgram | null = null
    let vShader: WebGLShader | null = null
    let fShader: WebGLShader | null = null
    let buffer: WebGLBuffer | null = null
    let raf = 0
    let running = false
    // Offset initial time so the static frame (and first painted frame) sits on a balanced flow composition.
    const INITIAL_OFFSET_S = 14.5
    const startedAt = performance.now()
    let pausedAt = 0
    let w = 0
    let h = 0

    let uRes: WebGLUniformLocation | null = null
    let uTime: WebGLUniformLocation | null = null
    let uScale: WebGLUniformLocation | null = null
    let uC1: WebGLUniformLocation | null = null
    let uC2: WebGLUniformLocation | null = null
    let uC3: WebGLUniformLocation | null = null

    let c1: Rgb = [0.96, 0.97, 0.96]
    let c2: Rgb = [0.89, 0.93, 0.91]
    let c3: Rgb = [0.76, 0.86, 0.81]

    const darkMq = window.matchMedia("(prefers-color-scheme: dark)")

    const readColors = () => {
      const cs = getComputedStyle(document.documentElement)
      const isDark = darkMq.matches
      const canvasCol =
        parseColor(cs.getPropertyValue("--color-canvas")) ?? (isDark ? [0.07, 0.08, 0.08] : [0.965, 0.969, 0.965])
      const surfaceCol =
        parseColor(cs.getPropertyValue("--color-surface")) ?? (isDark ? [0.106, 0.122, 0.114] : [1, 1, 1])
      const washCol =
        parseColor(cs.getPropertyValue("--color-brand-wash")) ?? (isDark ? [0.114, 0.173, 0.145] : [0.886, 0.929, 0.91])
      const brandCol =
        parseColor(cs.getPropertyValue("--color-brand")) ?? (isDark ? [0.486, 0.769, 0.635] : [0.122, 0.353, 0.271])

      if (isDark) {
        // Low-contrast deep neutral charcoal drifting gently into pine mist.
        c1 = canvasCol
        c2 = mix3(surfaceCol, washCol, 0.75)
        c3 = mix3(washCol, brandCol, 0.22)
      } else {
        // Soft architectural paper drifting gently into pale forest sage.
        c1 = mix3(surfaceCol, canvasCol, 0.55)
        c2 = mix3(canvasCol, washCol, 0.92)
        c3 = mix3(washCol, brandCol, 0.2)
      }
    }
    readColors()

    const setup = (): boolean => {
      try {
        gl = canvas.getContext("webgl", {
          alpha: false,
          antialias: false,
          depth: false,
          stencil: false,
          powerPreference: "low-power",
        }) as WebGLRenderingContext | null
      } catch {
        gl = null
      }
      if (!gl) return false

      vShader = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC)
      fShader = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC)
      if (!vShader || !fShader) {
        teardown()
        return false
      }

      program = gl.createProgram()
      if (!program) {
        teardown()
        return false
      }
      gl.attachShader(program, vShader)
      gl.attachShader(program, fShader)
      gl.linkProgram(program)
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        teardown()
        return false
      }
      gl.useProgram(program)

      buffer = gl.createBuffer()
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW)

      const loc = gl.getAttribLocation(program, "a_pos")
      gl.enableVertexAttribArray(loc)
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)

      uRes = gl.getUniformLocation(program, "u_res")
      uTime = gl.getUniformLocation(program, "u_time")
      uScale = gl.getUniformLocation(program, "u_scale")
      uC1 = gl.getUniformLocation(program, "u_c1")
      uC2 = gl.getUniformLocation(program, "u_c2")
      uC3 = gl.getUniformLocation(program, "u_c3")
      return true
    }

    const teardown = () => {
      if (!gl) return
      if (buffer) gl.deleteBuffer(buffer)
      if (program) gl.deleteProgram(program)
      if (vShader) gl.deleteShader(vShader)
      if (fShader) gl.deleteShader(fShader)
      buffer = program = vShader = fShader = null
      gl = null
    }

    const applyViewportUniforms = () => {
      if (!gl || !program) return
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.uniform2f(uRes, canvas.width, canvas.height)
      gl.uniform1f(uScale, scale)
    }

    const applyColorUniforms = () => {
      if (!gl || !program) return
      gl.uniform3f(uC1, c1[0], c1[1], c1[2])
      gl.uniform3f(uC2, c2[0], c2[1], c2[2])
      gl.uniform3f(uC3, c3[0], c3[1], c3[2])
    }

    const draw = (nowMs: number) => {
      if (!gl || !program || w <= 0 || h <= 0) return
      const elapsed = ((nowMs - startedAt) / 1000) * speedRef.current + INITIAL_OFFSET_S
      gl.uniform1f(uTime, elapsed)
      gl.drawArrays(gl.TRIANGLES, 0, 6)
    }

    // 30 fps is indistinguishable from 60 fps for a slow ambient backdrop and halves GPU work.
    const FRAME_INTERVAL_MS = 1000 / 30
    let lastDrawMs = 0
    const loop = (t: number) => {
      if (t - lastDrawMs >= FRAME_INTERVAL_MS) {
        lastDrawMs = t
        draw(t)
      }
      raf = requestAnimationFrame(loop)
    }

    const wake = () => {
      if (running) return
      running = true
      raf = requestAnimationFrame(loop)
    }

    const sleep = () => {
      cancelAnimationFrame(raf)
      running = false
    }

    const resize = () => {
      const rect = container.getBoundingClientRect()
      if (rect.width < 2 || rect.height < 2) return
      w = rect.width
      h = rect.height
      // Cap DPR at 1.5 so high-density displays stay smooth and cool.
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      applyViewportUniforms()
      draw(pausedAt || performance.now())
    }

    if (!setup()) {
      // No WebGL: hide canvas so the container's static CSS gradient fallback remains visible.
      canvas.hidden = true
      return
    }
    canvas.hidden = false
    applyColorUniforms()

    const ro = new ResizeObserver(resize)
    ro.observe(container)
    resize()

    const motionMq = window.matchMedia("(prefers-reduced-motion: reduce)")
    let reduced = motionMq.matches

    const applyMode = () => {
      if (reduced || document.hidden) {
        pausedAt = performance.now()
        sleep()
        draw(pausedAt)
      } else {
        wake()
      }
    }

    const onMotionChange = () => {
      reduced = motionMq.matches
      applyMode()
    }
    motionMq.addEventListener("change", onMotionChange)
    applyMode()

    const onVisibility = () => {
      if (document.hidden) sleep()
      else if (!reduced) wake()
    }
    document.addEventListener("visibilitychange", onVisibility)

    const onThemeChange = () => {
      readColors()
      applyColorUniforms()
      draw(pausedAt || performance.now())
    }
    darkMq.addEventListener("change", onThemeChange)

    const themeObserver = new MutationObserver(onThemeChange)
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] })

    const onLost = (event: Event) => {
      event.preventDefault()
      sleep()
    }
    const onRestored = () => {
      if (setup()) {
        applyColorUniforms()
        resize()
        applyMode()
      }
    }
    canvas.addEventListener("webglcontextlost", onLost)
    canvas.addEventListener("webglcontextrestored", onRestored)

    return () => {
      ro.disconnect()
      motionMq.removeEventListener("change", onMotionChange)
      document.removeEventListener("visibilitychange", onVisibility)
      darkMq.removeEventListener("change", onThemeChange)
      themeObserver.disconnect()
      canvas.removeEventListener("webglcontextlost", onLost)
      canvas.removeEventListener("webglcontextrestored", onRestored)
      sleep()
      teardown()
    }
  }, [scale])

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className={cn("bg-shader-fallback pointer-events-none overflow-hidden", className)}
    >
      <canvas ref={canvasRef} className="block size-full" />
    </div>
  )
}
