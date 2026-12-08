/** Random identifiers and secrets, and the one-way hash secrets are stored as. */

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789"

/**
 * A random string from an alphabet without look-alikes (0/O, 1/l/I). Bytes
 * past the largest multiple of the alphabet's size are dropped, so every
 * character is equally likely.
 */
export function randomString(length: number): string {
  const limit = 256 - (256 % ALPHABET.length)
  let out = ""
  while (out.length < length) {
    for (const byte of crypto.getRandomValues(new Uint8Array(length * 2))) {
      if (byte < limit) out += ALPHABET[byte % ALPHABET.length]
      if (out.length === length) break
    }
  }
  return out
}

/** A public file id: 8 characters, about 46 bits. */
export const newFileId = () => randomString(8)

export const newDeviceId = () => crypto.randomUUID()

export const TOKEN_PREFIX = "sxf_"

/** A device's upload token: 40 characters, about 233 bits. */
export const newUploadToken = () => TOKEN_PREFIX + randomString(40)

/** The secret in a deletion link: 32 characters, about 186 bits. */
export const newDeleteToken = () => randomString(32)

export async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("")
}
