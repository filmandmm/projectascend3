import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/build/pdf.mjs'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = workerUrl

export async function pdfText(file) {
  const loading = getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false })
  try {
    const pdf = await loading.promise
    if (pdf.numPages > 75) throw new Error('Choose a PDF with at most 75 pages.')
    const pages = []
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number)
      const content = await page.getTextContent()
      const text = content.items.map(item => 'str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : '').join('').trim()
      if (text) pages.push(`[Page ${number}]\n${text}`)
      page.cleanup()
    }
    if (!pages.length) throw new Error('This PDF has no selectable text. Paste a transcript or upload a text file.')
    return pages.join('\n\n')
  } finally {
    await loading.destroy()
  }
}
