export const courierRoute = [1, 0, 2, 1, 2, 0, 1, 0, 2, 2, 1, 0, 2, 0, 1, 2, 1, 0, 2, 1] as const;
export const courierDuration = 60_000;

export function replayCourier(proof: unknown, elapsed: number) {
  if (elapsed < courierDuration || !Array.isArray(proof) || proof.length !== courierRoute.length) return null;
  if (!proof.every((lane) => lane === null || lane === 0 || lane === 1 || lane === 2)) return null;
  return courierRoute.reduce<number>((score, lane, index) => score + Number(proof[index] === lane), 0);
}
