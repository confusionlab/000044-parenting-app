import { customAlphabet } from "nanoid";

const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const generate = customAlphabet(alphabet, 12);

export function createStableId(prefix: string): string {
  return `${prefix}_${generate()}`;
}

export function createInviteCode(): string {
  return customAlphabet("ABCDEFGHJKLMNPQRSTUVWXYZ23456789", 8)();
}
