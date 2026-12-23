// Sizes in metres and shares of the traffic. `front` is front axle to front bumper; `main` keeps a type on bigger roads.
export const KINDS = [
  { name: 'suv', share: 40, len: 4.95, wid: 1.96, wb: 2.85, front: 0.92, height: 1.88, wheel: 0.4, lampY: 0.9, tailY: 0.93 },
  { name: 'saloon', share: 27, len: 4.8, wid: 1.84, wb: 2.78, front: 0.94, height: 1.45, wheel: 0.345, lampY: 0.66, tailY: 0.82 },
  { name: 'taxi', share: 9, len: 4.8, wid: 1.84, wb: 2.78, front: 0.94, height: 1.45, wheel: 0.345, lampY: 0.66, tailY: 0.82 },
  { name: 'pickup', share: 9, len: 5.3, wid: 1.88, wb: 3.1, front: 0.93, height: 1.82, wheel: 0.385, lampY: 0.86, tailY: 0.98 },
  { name: 'bus', share: 5, len: 10.4, wid: 2.5, wb: 5.2, front: 2.3, height: 3.05, wheel: 0.48, lampY: 0.72, tailY: 1.2, main: true },
  { name: 'moto', share: 9, len: 2.0, wid: 0.78, wb: 1.3, front: 0.33, height: 1.7, wheel: 0.3, lampY: 0.92, tailY: 0.74 },
];
