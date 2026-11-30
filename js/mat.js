// Small maths for the studio: vectors, angles, quaternions and 4x4 matrices.
//
// The order of the rotations is the one three.js uses for 'XYZ': the matrix of
// a rotation is Rx * Ry * Rz, so a vector is turned about Z first, then about
// Y and last about X. The code the studio exports uses the same order, so a
// model looks the same in the studio and in the game (see tests/codegen.test.mjs).

export const RAD = Math.PI / 180;
export const DEG = 180 / Math.PI;

// ------------------------------------------------------------------ vectors

export const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul3 = (a, b) => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
export const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len3 = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm3 = (a) => {
  const l = len3(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

// ------------------------------------------------------------------ angles

/** The way from one angle in degrees to another, the short way round. */
export function angleStep(a, b) {
  return ((b - a + 540) % 360) - 180;
}

/** Angles in degrees, taking the short way round. */
export const lerpAngle = (a, b, t) => a + angleStep(a, b) * t;

/** A number in degrees, turned into the same range every time. */
export const wrapDeg = (d) => ((d % 360) + 540) % 360 - 180;

// -------------------------------------------------------------- quaternions

/** A quaternion [x, y, z, w] of Euler angles in degrees, order XYZ. */
export function quatOf([rx, ry, rz]) {
  const c1 = Math.cos((rx * RAD) / 2), s1 = Math.sin((rx * RAD) / 2);
  const c2 = Math.cos((ry * RAD) / 2), s2 = Math.sin((ry * RAD) / 2);
  const c3 = Math.cos((rz * RAD) / 2), s3 = Math.sin((rz * RAD) / 2);
  return [
    s1 * c2 * c3 + c1 * s2 * s3,
    c1 * s2 * c3 - s1 * c2 * s3,
    c1 * c2 * s3 + s1 * s2 * c3,
    c1 * c2 * c3 - s1 * s2 * s3,
  ];
}

/** The product of two quaternions: a turned by b. */
export function quatMul(a, b) {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}

/** The vector v, turned by the quaternion q. */
export function quatRotate(q, v) {
  const [x, y, z, w] = q;
  const tx = 2 * (y * v[2] - z * v[1]);
  const ty = 2 * (z * v[0] - x * v[2]);
  const tz = 2 * (x * v[1] - y * v[0]);
  return [
    v[0] + w * tx + (y * tz - z * ty),
    v[1] + w * ty + (z * tx - x * tz),
    v[2] + w * tz + (x * ty - y * tx),
  ];
}

/** Euler angles in degrees of a quaternion, order XYZ (the order three.js uses). */
export function eulerOf(q) {
  const [qx, qy, qz, qw] = q;
  // The turn, as a matrix: three.js keeps it column after column.
  const m11 = 1 - 2 * (qy * qy + qz * qz), m12 = 2 * (qx * qy - qz * qw), m13 = 2 * (qx * qz + qy * qw);
  const m21 = 2 * (qx * qy + qz * qw), m22 = 1 - 2 * (qx * qx + qz * qz), m23 = 2 * (qy * qz - qx * qw);
  const m31 = 2 * (qx * qz - qy * qw), m32 = 2 * (qy * qz + qx * qw), m33 = 1 - 2 * (qx * qx + qy * qy);
  const y = Math.asin(Math.max(-1, Math.min(1, m13)));
  let x;
  let z;
  if (Math.abs(m13) < 0.9999999) {
    x = Math.atan2(-m23, m33);
    z = Math.atan2(-m12, m11);
  } else {
    // The turn is straight up or straight down: only one angle is left.
    x = Math.atan2(m32, m22);
    z = 0;
  }
  return [x * DEG, y * DEG, z * DEG];
}

// ----------------------------------------------------------------- matrices

/** A 4x4 matrix, column after column, the way three.js keeps them. */
export const identity = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/** The matrix of a transform: first scale, then turn, then move. */
export function compose(pos, quat, scale) {
  const [x, y, z, w] = quat;
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2;
  const yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  const sx = scale[0], sy = scale[1], sz = scale[2];
  return [
    (1 - (yy + zz)) * sx, (xy + wz) * sx, (xz - wy) * sx, 0,
    (xy - wz) * sy, (1 - (xx + zz)) * sy, (yz + wx) * sy, 0,
    (xz + wy) * sz, (yz - wx) * sz, (1 - (xx + yy)) * sz, 0,
    pos[0], pos[1], pos[2], 1,
  ];
}

/** The matrix of a transform given as a place, angles in degrees and a size. */
export const composeEuler = (pos, rot, scale) => compose(pos, quatOf(rot), scale);

/** a times b: b is done first, then a. */
export function mulMat(a, b) {
  const out = new Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] = a[r] * b[c * 4]
        + a[4 + r] * b[c * 4 + 1]
        + a[8 + r] * b[c * 4 + 2]
        + a[12 + r] * b[c * 4 + 3];
    }
  }
  return out;
}

/** A point, put through a matrix. */
export function applyMat(m, p) {
  const [x, y, z] = p;
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ];
}

/** A direction, put through a matrix (the move part is left out). */
export function applyDir(m, v) {
  const [x, y, z] = v;
  return [
    m[0] * x + m[4] * y + m[8] * z,
    m[1] * x + m[5] * y + m[9] * z,
    m[2] * x + m[6] * y + m[10] * z,
  ];
}

/** The place, the turn and the size of a matrix. */
export function decompose(m) {
  const sx = Math.hypot(m[0], m[1], m[2]) || 1;
  const sy = Math.hypot(m[4], m[5], m[6]) || 1;
  const sz = Math.hypot(m[8], m[9], m[10]) || 1;
  // The turn on its own: the columns, made as long as one.
  const m11 = m[0] / sx, m12 = m[4] / sy, m13 = m[8] / sz;
  const m21 = m[1] / sx, m22 = m[5] / sy, m23 = m[9] / sz;
  const m31 = m[2] / sx, m32 = m[6] / sy, m33 = m[10] / sz;
  // A matrix is four quaternions; the one with the biggest part is the turn.
  const trace = m11 + m22 + m33;
  let q;
  if (trace > 0) {
    const s = 0.5 / Math.sqrt(trace + 1);
    q = [(m32 - m23) * s, (m13 - m31) * s, (m21 - m12) * s, 0.25 / s];
  } else if (m11 > m22 && m11 > m33) {
    const s = 2 * Math.sqrt(1 + m11 - m22 - m33);
    q = [0.25 * s, (m12 + m21) / s, (m13 + m31) / s, (m32 - m23) / s];
  } else if (m22 > m33) {
    const s = 2 * Math.sqrt(1 + m22 - m11 - m33);
    q = [(m12 + m21) / s, 0.25 * s, (m23 + m32) / s, (m13 - m31) / s];
  } else {
    const s = 2 * Math.sqrt(1 + m33 - m11 - m22);
    q = [(m13 + m31) / s, (m23 + m32) / s, 0.25 * s, (m21 - m12) / s];
  }
  const len = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return {
    pos: [m[12], m[13], m[14]],
    quat: [q[0] / len, q[1] / len, q[2] / len, q[3] / len],
    scale: [sx, sy, sz],
  };
}
