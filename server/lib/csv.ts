/** Utilitários CSV (RFC 4180 simplificado) — sem dependências externas. */

export function detectDelimiter(text: string): string {
  const firstLine = text.replace(/^\uFEFF/, '').split(/\r?\n/).find((line) => line.trim().length > 0) ?? ''
  const counts: Record<string, number> = {
    ';': (firstLine.match(/;/g) ?? []).length,
    ',': (firstLine.match(/,/g) ?? []).length,
    '\t': (firstLine.match(/\t/g) ?? []).length,
  }
  let best = ','
  let bestCount = 0
  for (const delimiter of [';', ',', '\t']) {
    if (counts[delimiter] > bestCount) {
      best = delimiter
      bestCount = counts[delimiter]
    }
  }
  return best
}

/** Converte texto CSV numa matriz de células, respeitando aspas e quebras de linha internas. */
export function parseCsv(text: string, delimiter?: string): string[][] {
  const input = text.replace(/^\uFEFF/, '')
  const sep = delimiter ?? detectDelimiter(input)
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let inQuotes = false
  let i = 0

  const pushCell = () => {
    row.push(cell)
    cell = ''
  }
  const pushRow = () => {
    pushCell()
    // Ignora linhas completamente vazias
    if (row.some((value) => value.trim().length > 0)) rows.push(row)
    row = []
  }

  while (i < input.length) {
    const ch = input[i]
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          cell += '"'
          i += 2
          continue
        }
        inQuotes = false
        i += 1
        continue
      }
      cell += ch
      i += 1
      continue
    }

    if (ch === '"') {
      if (cell.length === 0) {
        inQuotes = true
      } else {
        cell += ch
      }
      i += 1
      continue
    }
    if (ch === sep) {
      pushCell()
      i += 1
      continue
    }
    if (ch === '\r') {
      if (input[i + 1] === '\n') i += 1
      pushRow()
      i += 1
      continue
    }
    if (ch === '\n') {
      pushRow()
      i += 1
      continue
    }
    cell += ch
    i += 1
  }

  if (cell.length > 0 || row.length > 0) pushRow()
  return rows
}

function escapeCell(value: string, delimiter: string): string {
  const text = value ?? ''
  const needsQuotes =
    text.includes('"') ||
    text.includes('\n') ||
    text.includes('\r') ||
    text.includes(delimiter) ||
    /^\s|\s$/.test(text)
  if (needsQuotes) return `"${text.replace(/"/g, '""')}"`
  return text
}

/** Gera CSV com BOM UTF-8 (abre corretamente no Excel) e delimitador configurável. */
export function toCsv(rows: Array<Array<string | number | null | undefined>>, delimiter = ';', bom = true): string {
  const body = rows
    .map((row) =>
      row
        .map((value) => escapeCell(value === null || value === undefined ? '' : String(value), delimiter))
        .join(delimiter),
    )
    .join('\r\n')
  return `${bom ? '\uFEFF' : ''}${body}\r\n`
}
