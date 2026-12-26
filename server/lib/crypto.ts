import crypto from 'node:crypto'

/** Identificador único (UUID v4). */
export function generateId(): string {
  return crypto.randomUUID()
}

/** Token criptograficamente seguro, imprevisível e seguro para URL (32 caracteres). */
export function generateToken(bytes = 24): string {
  return crypto.randomBytes(bytes).toString('base64url')
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex')
}

const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

/** Código de recuperação de acesso no formato XXXX-XXXX-XXXX-XXXX. */
export function generateRecoveryCode(): string {
  const groups: string[] = []
  for (let g = 0; g < 4; g += 1) {
    let group = ''
    for (let i = 0; i < 4; i += 1) {
      group += RECOVERY_ALPHABET[crypto.randomInt(0, RECOVERY_ALPHABET.length)]
    }
    groups.push(group)
  }
  return groups.join('-')
}

function scryptHash(secret: string, salt: string): string {
  return crypto.scryptSync(secret.normalize('NFKC'), salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex')
}

/** Gera hash scrypt com sal aleatório (para palavras-passe e códigos de recuperação). */
export function hashSecret(secret: string): { hash: string; salt: string } {
  const salt = crypto.randomBytes(16).toString('hex')
  return { hash: scryptHash(secret, salt), salt }
}

/** Comparação em tempo constante. */
export function verifySecret(secret: string, expectedHash: string, salt: string): boolean {
  try {
    const actual = Buffer.from(scryptHash(secret, salt), 'hex')
    const expected = Buffer.from(expectedHash, 'hex')
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected)
  } catch {
    return false
  }
}

/** Devolve uma mensagem de erro ou null se a palavra-passe for aceitável. */
export function passwordProblem(password: string): string | null {
  if (typeof password !== 'string') return 'Palavra-passe inválida.'
  if (password.length < 8) return 'A palavra-passe deve ter pelo menos 8 caracteres.'
  if (password.length > 200) return 'A palavra-passe é demasiado longa.'
  if (!/[A-Za-zÀ-ÿ]/.test(password) || !/\d/.test(password)) {
    return 'A palavra-passe deve conter letras e pelo menos um número.'
  }
  return null
}

/** Comparação de strings em tempo constante (tokens CSRF, etc.). */
export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a)
  const bb = Buffer.from(b)
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb)
}
