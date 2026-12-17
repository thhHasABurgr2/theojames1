import { demoBoard, maxModelBytes, readStl } from "./mesh.mjs?v=2";

const perspectiveDepth = .24;
const vertexSource = [
  "attribute vec3 position, normal, color;",
  "uniform mat3 rotation;",
  "uniform vec2 scale;",
  "varying vec3 shade;",
  "void main() {",
  "  vec3 p = rotation * position;",
  "  vec3 n = normalize(rotation * normal);",
  "  float diffuse = max(dot(n, normalize(vec3(-0.35, 0.52, 1.0))), 0.0);",
  "  shade = color * (0.52 + 0.52 * diffuse);",
  "  gl_Position = vec4(p.xy * scale, -p.z * 0.35, 1.0 - p.z * " + perspectiveDepth + ");",
  "}",
].join("\n");
const fragmentSource = [
  "precision mediump float;",
  "varying vec3 shade;",
  "void main() { gl_FragColor = vec4(shade, 1.0); }",
].join("\n");

function webGlRenderer(gl) {
  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  }

  const program = gl.createProgram();
  const vertexShader = compile(gl.VERTEX_SHADER, vertexSource);
  const fragmentShader = compile(gl.FRAGMENT_SHADER, fragmentSource);
  gl.attachShader(program, vertexShader);
  gl.attachShader(program, fragmentShader);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.deleteShader(vertexShader);
  gl.deleteShader(fragmentShader);
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  for (const [index, name] of ["position", "normal", "color"].entries()) {
    const location = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, 3, gl.FLOAT, false, 36, index * 12);
  }

  const rotationLocation = gl.getUniformLocation(program, "rotation");
  const scaleLocation = gl.getUniformLocation(program, "scale");
  gl.enable(gl.DEPTH_TEST);
  gl.clearColor(0, 0, 0, 0);
  let vertices = 0;
  return {
    load(model) {
      gl.bufferData(gl.ARRAY_BUFFER, model.mesh, gl.STATIC_DRAW);
      vertices = model.triangles * 3;
    },
    draw(width, height, rotation, scale) {
      gl.viewport(0, 0, width, height);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniformMatrix3fv(rotationLocation, false, rotation);
      gl.uniform2f(scaleLocation, 2 * scale / width, 2 * scale / height);
      gl.drawArrays(gl.TRIANGLES, 0, vertices);
    },
  };
}

function canvasRenderer(context) {
  let mesh;
  return {
    load(model) {
      if (model.triangles > 50_000) throw new Error("This browser needs WebGL to open a mesh above 50,000 triangles.");
      mesh = model.mesh;
    },
    draw(width, height, rotation, scale) {
      function rotate(x, y, z) {
        return [
          rotation[0] * x + rotation[3] * y + rotation[6] * z,
          rotation[1] * x + rotation[4] * y + rotation[7] * z,
          rotation[2] * x + rotation[5] * y + rotation[8] * z,
        ];
      }
      const faces = [];
      for (let i = 0; i < mesh.length; i += 27) {
        const normal = rotate(mesh[i + 3], mesh[i + 4], mesh[i + 5]);
        const points = [i, i + 9, i + 18].map(index => rotate(mesh[index], mesh[index + 1], mesh[index + 2]));
        const shade = .52 + .52 * Math.max(0, -.295 * normal[0] + .439 * normal[1] + .846 * normal[2]);
        const color = [6, 7, 8].map(index => Math.round(mesh[i + index] * shade * 255));
        const depth = points.reduce((sum, point) => sum + point[2], 0) / 3;
        faces.push({ points, color, depth });
      }
      faces.sort((a, b) => a.depth - b.depth);
      context.clearRect(0, 0, width, height);
      for (const { points, color } of faces) {
        context.beginPath();
        for (const [x, y, z] of points) {
          const perspective = scale / (1 - z * perspectiveDepth);
          context.lineTo(width / 2 + x * perspective, height / 2 - y * perspective);
        }
        context.closePath();
        context.fillStyle = "rgb(" + color.join(" ") + ")";
        context.fill();
      }
    },
  };
}

function readStep(buffer, signal) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const worker = new Worker(new URL("./step-worker.js?v=2", import.meta.url));
    const timeout = setTimeout(() => finish(new Error("STEP conversion took too long. Try a smaller model.")), 50_000);
    const abort = () => finish(signal.reason);

    function finish(error, model) {
      clearTimeout(timeout);
      signal.removeEventListener("abort", abort);
      worker.terminate();
      if (error) reject(error);
      else resolve(model);
    }

    signal.addEventListener("abort", abort, { once: true });
    worker.onmessage = ({ data }) => finish(data.error ? new Error(data.error) : null, data.model);
    worker.onerror = () => finish(new Error("The browser could not start the STEP importer."));
    try {
      worker.postMessage(buffer, [buffer]);
    } catch (error) {
      finish(error);
    }
  });
}

function modelFormat(filename) {
  if (/\.stl$/i.test(filename)) return "STL";
  if (/\.(?:step|stp)$/i.test(filename)) return "STEP";
  return null;
}

function projectedRadius(mesh) {
  let maxSquaredRadius = 0;
  for (let index = 0; index < mesh.length; index += 9) {
    const x = mesh[index], y = mesh[index + 1], z = mesh[index + 2];
    maxSquaredRadius = Math.max(maxSquaredRadius, x * x + y * y + z * z);
  }
  // Project the enclosing sphere so the entire model fits at any initial orientation.
  return Math.sqrt(maxSquaredRadius / (1 - perspectiveDepth ** 2 * maxSquaredRadius));
}

const initialPose = { angle: -.47, tilt: .68, zoom: 1 };
const demoStatus = "Try an STL or STEP file. Files stay on your device.";

function rotationMatrix(angle, tilt) {
  const c = Math.cos(angle), s = Math.sin(angle);
  const p = Math.cos(tilt), q = Math.sin(tilt);
  return new Float32Array([c, p * s, q * s, -s, p * c, q * c, 0, -q, p]);
}

function makeRenderer(canvas) {
  const gl = canvas.getContext("webgl", { alpha: true, antialias: true });
  const context = gl || canvas.getContext("2d");
  if (!context) throw new Error("The browser could not create a graphics context.");
  return { gl, renderer: gl ? webGlRenderer(gl) : canvasRenderer(context) };
}

async function fetchModelBuffer(url, signal) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error("The portfolio model could not be opened.");
  if (Number(response.headers.get("Content-Length")) > maxModelBytes) {
    throw new Error("Choose a model up to 32 MB.");
  }
  return response.arrayBuffer();
}

function readModel(buffer, format, signal) {
  if (buffer.byteLength > maxModelBytes) throw new Error("Choose a model up to 32 MB.");
  return format === "STEP" ? readStep(buffer, signal) : readStl(buffer);
}

async function readHostedModel(url, previewMesh, format, signal) {
  if (previewMesh && typeof DecompressionStream === "function") {
    try {
      const response = await fetch(previewMesh, { signal });
      if (!response.ok) throw new Error("The prepared model could not be opened.");
      const stream = response.body.pipeThrough(new DecompressionStream("gzip"));
      const buffer = await new Response(stream).arrayBuffer();
      const triangles = buffer.byteLength / (27 * Float32Array.BYTES_PER_ELEMENT);
      if (!Number.isInteger(triangles) || triangles < 1 || triangles > 500_000) {
        throw new Error("The prepared model contains invalid geometry.");
      }
      return { mesh: new Float32Array(buffer), triangles };
    } catch (error) {
      if (signal.aborted) throw error;
      console.warn("Prepared model unavailable. Opening the CAD file.", error);
    }
  }
  return readModel(await fetchModelBuffer(url, signal), format, signal);
}

export async function drawBoardThumbnail(canvas, path, previewMesh) {
  const url = new URL(path, document.baseURI);
  const format = modelFormat(url.pathname);
  if (!format) throw new Error("The board needs an STL or STEP file.");
  const signal = AbortSignal.timeout(55_000);
  const model = await readHostedModel(url, previewMesh, format, signal);
  const { renderer } = makeRenderer(canvas);
  const { width, height } = canvas;
  renderer.load(model);
  renderer.draw(width, height, rotationMatrix(initialPose.angle, initialPose.tilt),
    Math.min(width, height) * .44 / projectedRadius(model.mesh));
}

function runViewer(view, { modelUrl, modelName = "Portfolio PCB", previewMesh }) {
  const canvas = view.querySelector("#board");
  const viewport = view.querySelector("#viewport");
  const input = view.querySelector("#stl-input");
  const openButton = view.querySelector("#open-stl");
  const demoButton = view.querySelector("#show-demo");
  const name = view.querySelector("#model-name");
  const kind = view.querySelector("#viewer-kind");
  const status = view.querySelector("#viewer-status");
  const graphics = makeRenderer(canvas);
  const { gl } = graphics;
  let { renderer } = graphics;
  let { angle, tilt, zoom } = initialPose;
  let raf = 0, importController;
  const pointers = new Map();
  const gain = 1.15;
  const demo = modelUrl ? null : demoBoard();
  let currentModel, modelRadius;

  function announce(message, error = false) {
    status.textContent = message;
    status.classList.toggle("error", error);
  }

  function frame() {
    raf = 0;
    if (!currentModel) return;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(canvas.clientWidth * pixelRatio));
    const height = Math.max(1, Math.round(canvas.clientHeight * pixelRatio));
    if (width !== canvas.width) canvas.width = width;
    if (height !== canvas.height) canvas.height = height;
    const fit = currentModel === demo
      ? Math.min(width * .39, height * .51)
      : Math.min(width, height) * .41 / modelRadius;
    renderer.draw(width, height, rotationMatrix(angle, tilt), fit * zoom);
  }

  function schedule() {
    if (!raf) raf = requestAnimationFrame(frame);
  }

  function changeZoom(multiplier) {
    zoom = Math.min(3.25, Math.max(.36, zoom * multiplier));
    schedule();
  }

  function reset() {
    ({ angle, tilt, zoom } = initialPose);
    schedule();
  }

  function applyModel(model, label, tag, message) {
    renderer.load(model);
    currentModel = model;
    modelRadius = projectedRadius(model.mesh);
    name.textContent = label;
    kind.textContent = tag;
    demoButton.hidden = !demo || model === demo;
    announce(message);
    reset();
  }

  function showDemo() {
    importController?.abort();
    applyModel(demo, "Sample PCB", "Demo model", demoStatus);
  }

  async function loadModel(getModel, filename, message, tag) {
    importController?.abort();
    importController = new AbortController();
    const { signal } = importController;
    announce(message);
    try {
      const model = await getModel(signal);
      if (signal.aborted) return;
      const count = new Intl.NumberFormat().format(model.triangles);
      applyModel(model, filename, tag, count + (model.triangles === 1 ? " triangle" : " triangles"));
    } catch (error) {
      if (!signal.aborted) announce(error.message, true);
    }
  }

  function openFile(file) {
    if (!file) return;
    const format = modelFormat(file.name);
    if (!format) {
      importController?.abort();
      announce("Choose a file ending in .stl, .step, or .stp.", true);
      return;
    }
    if (file.size > maxModelBytes) {
      importController?.abort();
      announce("Choose a model up to 32 MB.", true);
      return;
    }
    const message = format === "STEP" ? "Converting STEP for preview…" : "Opening STL…";
    void loadModel(async signal => {
      const buffer = await file.arrayBuffer();
      signal.throwIfAborted();
      return readModel(buffer, format, signal);
    }, file.name, message, "Local " + format);
  }

  function pointerDistance() {
    const [a, b] = pointers.values();
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  canvas.addEventListener("pointerdown", event => {
    if (event.button !== 0 || pointers.size >= 2) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", event => {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    const pinching = pointers.size === 2;
    const distance = pinching ? pointerDistance() : 0;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pinching) {
      if (distance > 0) changeZoom(pointerDistance() / distance);
    } else {
      angle -= (event.clientX - previous.x) * .008;
      tilt += (event.clientY - previous.y) * .009;
      schedule();
    }
  });
  for (const event of ["pointerup", "pointercancel", "lostpointercapture"]) {
    canvas.addEventListener(event, ({ pointerId }) => pointers.delete(pointerId));
  }
  canvas.addEventListener("wheel", event => {
    event.preventDefault();
    const factor = event.deltaMode === 1 ? 18 : event.deltaMode === 2 ? 180 : 1;
    changeZoom(Math.exp(-event.deltaY * factor * .0014));
  }, { passive: false });
  canvas.addEventListener("keydown", event => {
    switch (event.key) {
      case "ArrowLeft": angle += .14; break;
      case "ArrowRight": angle -= .14; break;
      case "ArrowUp": tilt -= .14; break;
      case "ArrowDown": tilt += .14; break;
      case "+": case "=": changeZoom(gain); break;
      case "-": changeZoom(1 / gain); break;
      case "Home": case "0": reset(); break;
      default: return;
    }
    event.preventDefault();
    schedule();
  });
  for (const button of viewport.querySelectorAll("[data-view]")) {
    button.addEventListener("click", () => {
      if (button.dataset.view === "reset") reset();
      else changeZoom(button.dataset.view === "in" ? gain : 1 / gain);
    });
  }
  canvas.addEventListener("webglcontextlost", event => {
    event.preventDefault();
    announce("The 3D view was interrupted. Waiting for graphics to recover.", true);
  });
  canvas.addEventListener("webglcontextrestored", () => {
    renderer = webGlRenderer(gl);
    if (currentModel) {
      renderer.load(currentModel);
      announce(currentModel === demo ? demoStatus : "3D view restored.");
      schedule();
    }
  });
  openButton.addEventListener("click", () => input.click());
  input.addEventListener("change", () => {
    openFile(input.files[0]);
    input.value = "";
  });
  demoButton.addEventListener("click", () => {
    showDemo();
    openButton.focus();
  });
  viewport.addEventListener("dragover", event => {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    viewport.classList.add("drag-over");
  });
  viewport.addEventListener("dragleave", () => viewport.classList.remove("drag-over"));
  viewport.addEventListener("drop", event => {
    event.preventDefault();
    viewport.classList.remove("drag-over");
    openFile(event.dataTransfer.files[0]);
  });
  new ResizeObserver(schedule).observe(canvas);
  if (modelUrl) {
    const url = new URL(modelUrl, document.baseURI);
    const format = modelFormat(url.pathname);
    if (format) {
      void loadModel(signal => readHostedModel(url, previewMesh, format, signal),
        modelName, "Loading board model…", "Portfolio model");
    } else {
      announce("The portfolio model needs an STL or STEP file.", true);
    }
  } else showDemo();
}

export function mountViewer(view, options = {}) {
  try {
    runViewer(view, options);
  } catch (error) {
    console.error(error);
    view.querySelector("#viewer-status").textContent = "The 3D viewer is unavailable in this browser.";
    for (const button of view.querySelectorAll("button")) button.disabled = true;
  }
}
