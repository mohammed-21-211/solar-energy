// تنزيل ملف من المتصفح (DOM) — مفصول عن منطق CSV كي يبقى الأخير قابلاً للاختبار بلا DOM
export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
