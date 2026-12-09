export const maxModelBytes = 32 * 1024 * 1024;
const maxTriangles = 500_000;
const modelColor = [.34, .77, .58];

export function surfaceNormal(a, b, c) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
  const length = Math.hypot(x, y, z);
  return length ? [x / length, y / length, z / length] : [0, 0, 1];
}

function writeVertex(mesh, index, point, normal, color) {
  for (const values of [point, normal, color]) {
    for (const value of values) mesh[index++] = value;
  }
}

function addTriangle(mesh, index, a, b, c, color) {
  const normal = surfaceNormal(a, b, c);
  writeVertex(mesh, index, a, normal, color);
  writeVertex(mesh, index + 9, b, normal, color);
  writeVertex(mesh, index + 18, c, normal, color);
}

function readPositions(buffer) {
  const binary = new DataView(buffer);
  if (binary.byteLength >= 84) {
    const count = binary.getUint32(80, true);
    const size = 84 + 50 * count;
    const header = new TextDecoder().decode(new Uint8Array(buffer, 0, 5)).toLowerCase();
    if (size === binary.byteLength || (size < binary.byteLength && header !== "solid")) {
      if (!count || count > maxTriangles) throw new Error("STL meshes must contain 1 to 500,000 triangles.");
      const positions = new Float32Array(count * 9);
      for (let face = 0; face < count; face++) {
        const offset = 96 + 50 * face;
        for (let index = 0; index < 9; index++) {
          positions[face * 9 + index] = binary.getFloat32(offset + index * 4, true);
        }
      }
      return positions;
    }
  }
  const ascii = new TextDecoder().decode(buffer);
  if (!/^\s*solid\b/i.test(ascii) || !/\bendsolid\b/i.test(ascii)) {
    throw new Error("This file could not be read as a binary or ASCII STL.");
  }
  const coordinates = [];
  const facetPattern = /\bfacet\s+normal\s+[^\r\n]*\s+outer\s+loop\s+([\s\S]*?)endloop\s+endfacet\b/gi;
  const number = "[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:e[+-]?\\d+)?";
  const vertexPattern = new RegExp("vertex\\s+(" + number + ")\\s+(" + number + ")\\s+(" + number + ")", "gi");
  for (const facet of ascii.matchAll(facetPattern)) {
    const vertices = [...facet[1].matchAll(vertexPattern)];
    if (vertices.length !== 3) throw new Error("An STL triangle is incomplete.");
    if (coordinates.length >= maxTriangles * 9) throw new Error("This STL exceeds 500,000 triangles.");
    for (const vertex of vertices) coordinates.push(Number(vertex[1]), Number(vertex[2]), Number(vertex[3]));
  }
  if (!coordinates.length || (ascii.match(/\bfacet\s+normal\b/gi)?.length ?? 0) !== coordinates.length / 9) {
    throw new Error("This ASCII STL contains missing or incomplete triangles.");
  }
  return Float32Array.from(coordinates);
}

function normalizePositions(positionArrays) {
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (const positions of positionArrays) {
    for (let index = 0; index < positions.length; index++) {
      const coordinate = positions[index];
      if (!Number.isFinite(coordinate)) throw new Error("The model contains invalid coordinates.");
      const axis = index % 3;
      low[axis] = Math.min(low[axis], coordinate);
      high[axis] = Math.max(high[axis], coordinate);
    }
  }
  const size = Math.max(...high.map((extent, index) => extent - low[index]));
  if (size <= 0 || !Number.isFinite(size)) throw new Error("The file does not contain a model with measurable dimensions.");
  const center = high.map((extent, index) => low[index] + (extent - low[index]) / 2);
  for (const positions of positionArrays) {
    for (let index = 0; index < positions.length; index++) {
      positions[index] = 2 * ((positions[index] - center[index % 3]) / size);
    }
  }
}

export function readStl(buffer) {
  if (buffer.byteLength > maxModelBytes) throw new Error("Choose a model up to 32 MB.");
  const positions = readPositions(buffer);
  normalizePositions([positions]);
  const triangles = positions.length / 9;
  const mesh = new Float32Array(triangles * 27);
  for (let index = 0; index < positions.length; index += 9) {
    addTriangle(mesh, index * 3, positions.subarray(index, index + 3),
      positions.subarray(index + 3, index + 6), positions.subarray(index + 6, index + 9), modelColor);
  }
  return { mesh, triangles };
}

export function readStepMesh(result) {
  if (!result.success) throw new Error("This file could not be read as STEP.");
  const parts = result.meshes.filter(part => part.index.array.length);
  const triangles = parts.reduce((count, part) => count + part.index.array.length / 3, 0);
  if (!triangles) throw new Error("This STEP file has no surfaces to display.");
  if (triangles > maxTriangles) throw new Error("This STEP model exceeds 500,000 triangles after conversion.");
  normalizePositions(parts.map(part => part.attributes.position.array));
  const mesh = new Float32Array(triangles * 27);
  let offset = 0;
  for (const part of parts) {
    const positions = part.attributes.position.array;
    const normals = part.attributes.normal?.array;
    const indices = part.index.array;
    const faces = part.brep_faces ?? [];
    let faceIndex = 0;
    for (let index = 0; index < indices.length; index += 3) {
      const triangle = index / 3;
      while (faces[faceIndex]?.last < triangle) faceIndex++;
      const face = faces[faceIndex];
      const faceColor = face?.first <= triangle ? face.color : undefined;
      const color = faceColor ?? part.color ?? modelColor;
      const vertices = [indices[index] * 3, indices[index + 1] * 3, indices[index + 2] * 3];
      const points = vertices.map(vertex => positions.slice(vertex, vertex + 3));
      const normal = surfaceNormal(points[0], points[1], points[2]);
      for (const [i, vertex] of vertices.entries()) {
        const smoothNormal = normals?.slice(vertex, vertex + 3);
        writeVertex(mesh, offset, points[i], smoothNormal ?? normal, color);
        offset += 9;
      }
    }
  }
  return { mesh, triangles };
}

const palette = {
  board: [.13, .62, .39], edge: [.12, .30, .23], dark: [.043, .06, .056],
  chip: [.11, .15, .137], chipSide: [.065, .087, .08], ink: [.68, .84, .68],
  gold: [.94, .72, .36], trace: [.31, .70, .43], pad: [.76, .61, .32],
  silver: [.63, .72, .66], cream: [.82, .77, .55], socket: [.20, .26, .23],
};

export function demoBoard() {
  const mesh = [];
  const triangle = (a, b, c, color) => addTriangle(mesh, mesh.length, a, b, c, color);
  function polygon(points, color) {
    for (let index = 1; index < points.length - 1; index++) {
      triangle(points[0], points[index], points[index + 1], color);
    }
  }
  function prism(outline, z, height, topColor, sideColor) {
    const bottom = outline.map(([x, y]) => [x, y, z]);
    const top = outline.map(([x, y]) => [x, y, z + height]);
    polygon(top, topColor);
    polygon([...bottom].reverse(), sideColor);
    for (let index = 0; index < top.length; index++) {
      const next = (index + 1) % top.length;
      polygon([bottom[index], bottom[next], top[next], top[index]], sideColor);
    }
  }
  function box(x, y, width, depth, z, height, top, sides = top) {
    const left = x - width / 2, right = x + width / 2;
    const low = y - depth / 2, high = y + depth / 2;
    prism([[left, low], [right, low], [right, high], [left, high]], z, height, top, sides);
  }
  function disc(x, y, radius, z, color, segments = 18) {
    polygon(Array.from({ length: segments }, (_, index) => {
      const angle = 2 * Math.PI * index / segments;
      return [x + radius * Math.cos(angle), y + radius * Math.sin(angle), z];
    }), color);
  }
  function trace(points, width, z, color) {
    for (let index = 1; index < points.length; index++) {
      const [ax, ay] = points[index - 1], [bx, by] = points[index];
      const length = Math.hypot(bx - ax, by - ay);
      const dx = (ay - by) / length * width / 2, dy = (bx - ax) / length * width / 2;
      polygon([[ax - dx, ay - dy, z], [bx - dx, by - dy, z],
        [bx + dx, by + dy, z], [ax + dx, ay + dy, z]], color);
    }
  }

  const outline = [[-.92, -.68], [.92, -.68], [1, -.60], [1, .60],
    [.92, .68], [-.92, .68], [-1, .60], [-1, -.60]];
  prism(outline, -.055, .064, palette.board, palette.edge);
  trace([...outline.map(([x, y]) => [x * .972, y * .96]), [-.92 * .972, -.68 * .96]], .007, .011, palette.trace);
  for (const x of [-.84, .84]) {
    for (const y of [-.53, .53]) {
      disc(x, y, .078, .012, palette.ink);
      disc(x, y, .064, .013, palette.gold);
      disc(x, y, .042, .014, palette.edge);
      disc(x, y, .033, .015, palette.dark);
    }
  }

  for (let index = 0; index < 9; index++) {
    const pinY = -.19 + .047 * index;
    const edgeY = -.46 + .091 * index;
    trace([[.18, pinY], [.32 + .026 * index, pinY], [.53 + .018 * index, edgeY], [.87, edgeY]],
      .009, .012, index % 3 ? palette.trace : palette.gold);
    box(.9, edgeY, .13, .042, .014, .008, palette.gold);
    const leftEdgeY = -.36 + .085 * index;
    trace([[-.26, pinY], [-.41 - .019 * index, pinY], [-.61, leftEdgeY], [-.73, leftEdgeY]], .008, .012, palette.trace);
    disc(-.72, leftEdgeY, .015, .014, palette.gold, 9);
  }
  for (let index = 0; index < 7; index++) {
    const x = -.24 + .062 * index;
    const offset = .13 + .027 * index;
    trace([[x, -.19], [x, -.33], [x - offset, -.53], [x - offset - .17, -.53]], .008, .012, palette.trace);
    trace([[x, .18], [x, .31], [x + offset, .49], [x + offset + .14, .49]], .008, .012, palette.trace);
  }
  box(-.055, 0, .52, .50, .012, .003, palette.dark);
  box(-.055, 0, .42, .41, .015, .087, palette.chip, palette.chipSide);
  box(-.055, 0, .34, .33, .102, .003, palette.socket, palette.chip);
  disc(-.17, .10, .023, .107, palette.ink, 12);
  box(-.041, -.006, .13, .010, .107, .001, palette.silver);
  box(-.065, -.033, .08, .008, .107, .001, palette.silver);
  for (let index = 0; index < 9; index++) {
    const offset = -.164 + index * .041;
    for (const side of [-1, 1]) {
      box(-.055 + side * .226, offset, .071, .018, .015, .019, palette.silver, palette.pad);
      box(-.055 + offset, side * .225, .018, .075, .015, .019, palette.silver, palette.pad);
    }
  }
  for (const [x, y] of [[-.60, .30], [-.56, -.29], [.40, -.26], [.50, .21], [.53, .09]]) {
    box(x, y, .152, .085, .015, .045, palette.chip, palette.chipSide);
    for (const side of [-1, 1]) {
      box(x + side * .066, y, .033, .073, .029, .033, palette.silver);
    }
  }
  for (let index = 0; index < 8; index++) {
    const x = -.65 + .113 * index;
    box(x, .55, .075, .066, .014, .006, palette.pad);
    disc(x, .55, .021, .023, palette.dark, 12);
    const y = -.43 + .11 * (index % 4);
    box(index < 4 ? .32 : -.42, y, .044, .026, .015, .024, palette.cream);
  }
  box(.29, -.54, .23, .19, .013, .087, palette.socket, palette.chipSide);
  box(.29, -.59, .16, .11, .099, .014, palette.silver, palette.chipSide);
  box(.29, -.631, .129, .035, .1, .015, palette.dark);
  trace([[.49, -.55], [.68, -.55], [.68, -.45]], .009, .013, palette.ink);
  trace([[.43, .34], [.66, .34], [.66, .41]], .008, .013, palette.ink);
  for (let index = 0; index < 5; index++) {
    box(.47 + index * .039, -.42, .019, .006, .015, .001, palette.ink);
  }
  return { mesh: Float32Array.from(mesh), triangles: mesh.length / 27 };
}
