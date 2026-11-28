import {randomInt} from 'node:crypto';
export function generateUserId() {
  const n = randomInt(100000,1000000);
  return `RB-USER-${n}`;
}

export function generateMatchId() {
  const letters = Array.from({ length: 3 })
    .map(() => String.fromCharCode(65 + randomInt(26)))
    .join('');
  const numbers = randomInt(100,1000);
  return `${letters}-${numbers}`;
}

export function generateNumericOtp(length = 6) {
  let code = '';
  for (let i = 0; i < length; i += 1) {
    code += randomInt(10).toString();
  }
  return code;
}
