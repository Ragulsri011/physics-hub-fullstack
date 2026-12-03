export type PhysicsInputs = {
  motorRpm: number;
  mass: number;
  gravity: number;
  velocity: [number, number, number];
  pitch: number;
  roll: number;
  yaw: number;
};

export type PhysicsReadout = {
  thrust: number;
  drag: number;
  weight: number;
  netForce: number;
  acceleration: number;
  torque: number;
  pitchTorque: number;
  rollTorque: number;
  yawTorque: number;
  angularAcceleration: number;
  momentum: number;
  kineticEnergy: number;
  electricalPower: number;
  current: number;
  rpm: number;
};

const AIR_DENSITY = 1.225;
const DRAG_COEFFICIENT = 0.9;
const FRONTAL_AREA = 0.035;
const THRUST_COEFFICIENT = 2.9e-8; // Approximate N / rpm² per rotor.
const PROP_RADIUS = 0.092;
const ROTOR_COUNT = 4;
const ARM_LENGTH = 0.225;
const BATTERY_VOLTAGE = 14.8;

export function evaluateDronePhysics(input: PhysicsInputs): PhysicsReadout {
  const rpm = Math.max(0, input.motorRpm);
  const mass = Math.max(0.1, input.mass);
  const weight = mass * input.gravity;
  const thrust = ROTOR_COUNT * THRUST_COEFFICIENT * rpm ** 2;
  const speed = Math.hypot(...input.velocity);
  const drag = 0.5 * AIR_DENSITY * DRAG_COEFFICIENT * FRONTAL_AREA * speed ** 2;
  const verticalDrag = Math.sign(input.velocity[1]) * drag;
  const verticalThrust = thrust * Math.cos(input.pitch * Math.PI / 180) * Math.cos(input.roll * Math.PI / 180);
  const netForce = verticalThrust - weight - verticalDrag;
  const acceleration = netForce / mass;
  const pitchTorque = thrust * ARM_LENGTH * 0.5 * input.pitch / 30;
  const rollTorque = thrust * ARM_LENGTH * 0.5 * input.roll / 30;
  const yawTorque = thrust * 0.012 * input.yaw / 30;
  const torque = Math.hypot(pitchTorque, rollTorque, yawTorque);
  const inertia = mass * ARM_LENGTH ** 2 * 0.5;
  const angularAcceleration = inertia ? torque / inertia : 0;
  const momentum = mass * speed;
  const kineticEnergy = 0.5 * mass * speed ** 2;
  const diskArea = ROTOR_COUNT * Math.PI * PROP_RADIUS ** 2;
  const idealInducedPower = thrust > 0
    ? thrust ** 1.5 / Math.sqrt(2 * AIR_DENSITY * diskArea)
    : 0;
  const electricalPower = idealInducedPower / 0.55;

  return {
    thrust, drag, weight, netForce, acceleration, torque, pitchTorque, rollTorque, yawTorque, angularAcceleration,
    momentum, kineticEnergy, electricalPower,
    current: electricalPower / BATTERY_VOLTAGE,
    rpm,
  };
}
