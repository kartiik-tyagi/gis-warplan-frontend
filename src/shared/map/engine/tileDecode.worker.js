self.onmessage = async (event) => {
  const { id, url } = event.data || {}
  if (!id || !url) {
    self.postMessage({ id, error: true })
    return
  }
  try {
    const response = await fetch(url, { credentials: 'omit' })
    if (!response.ok) {
      self.postMessage({ id, error: true })
      return
    }
    const blob = await response.blob()
    const bitmap = await createImageBitmap(blob)
    self.postMessage({ id, bitmap }, [bitmap])
  } catch {
    self.postMessage({ id, error: true })
  }
}
