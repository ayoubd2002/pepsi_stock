import { parseSheet, type Cell, type ParsedSheet } from '../logic/excelImport'

export interface ImportSheet { name: string; parsed: ParsedSheet }

/** Read every sheet of an .xlsx file. The reader is loaded only when needed. */
export async function readWorkbook(file: File): Promise<ImportSheet[]> {
  const { default: readXlsxFile } = await import('read-excel-file/universal-single-thread')
  const sheets = await readXlsxFile(file)
  return sheets.map((s) => ({ name: s.sheet, parsed: parseSheet(s.data as Cell[][]) }))
}
